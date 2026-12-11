import * as THREE from 'three';
import { CELL_SIZE } from './mazeRenderer.js';

const LAYER_COLORS = {
  bfs: new THREE.Color('#7C9CBF'),
  dfs: new THREE.Color('#C08A72'),
  both: new THREE.Color('#8FAB9A'),
  optimal: new THREE.Color('#7C9CBF'),
  playerStrip: new THREE.Color('#C08A72'),
  playerNode: new THREE.Color('#E8E6E1')
};

const VISITED_CODE = {
  none: 0,
  bfs: 1,
  dfs: 2,
  both: 3
};

const PATH_LAYER_ORDER = ['optimal', 'bfs', 'dfs', 'player'];

function createVisitedTileTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, size, size);

  // Subtle translucent fill so stone/jungle/ice floor detail remains visible
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.fillRect(4, 4, size - 8, size - 8);

  // Inner soft vignette towards the border
  const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.14, size * 0.5, size * 0.5, size * 0.68);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.0)');
  grad.addColorStop(0.75, 'rgba(255, 255, 255, 0.18)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0.45)');
  ctx.fillStyle = grad;
  ctx.fillRect(4, 4, size - 8, size - 8);

  // Crisp inner glowing frame
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.lineWidth = 5;
  ctx.strokeRect(5.5, 5.5, size - 11, size - 11);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getLayerIndex(layer) {
  const idx = PATH_LAYER_ORDER.indexOf(layer);
  return idx >= 0 ? idx : 0;
}

/**
 * Instanced 3D search-wave and path-comparison overlay attached to the active Maze Stage.
 * Uses THREE.InstancedMesh pools so 5x5..20x20 overlays stay within <= 3 draw calls.
 */
export function createPathVisualizer({ parentGroup, cellSize = CELL_SIZE }) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'maze-path-visualizer';
  if (parentGroup) {
    parentGroup.add(rootGroup);
  }

  const visitedTex = createVisitedTileTexture();
  const visitedGeo = new THREE.PlaneGeometry(cellSize * 0.84, cellSize * 0.84);
  visitedGeo.rotateX(-Math.PI / 2);

  const visitedMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: visitedTex,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });

  const nodeGeo = new THREE.CylinderGeometry(0.21, 0.27, 0.036, 8);
  const stripGeo = new THREE.BoxGeometry(1, 0.026, 1);

  const pathMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    depthWrite: true,
    toneMapped: false
  });

  let rows = 0;
  let cols = 0;
  let cellCount = 0;

  let visitedMesh = null;
  let pathNodeMesh = null;
  let pathStripMesh = null;

  let visitedState = new Uint8Array(0);
  let visitedScale = new Float32Array(0);
  const activePopIndices = new Set();
  let activeVisitedCount = 0;

  const pathLayers = new Map(); // layer -> Array<{ row, col }>
  let pathCapacity = 0;
  let animElapsed = 0;

  const dummy = new THREE.Object3D();
  const tempColor = new THREE.Color();

  function disposeMeshes() {
    if (visitedMesh) {
      rootGroup.remove(visitedMesh);
      visitedMesh.dispose();
      visitedMesh = null;
    }
    if (pathNodeMesh) {
      rootGroup.remove(pathNodeMesh);
      pathNodeMesh.dispose();
      pathNodeMesh = null;
    }
    if (pathStripMesh) {
      rootGroup.remove(pathStripMesh);
      pathStripMesh.dispose();
      pathStripMesh = null;
    }
  }

  function applyVisitedTransform(idx, scaleVal) {
    if (!visitedMesh) return;
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const cx = (c + 0.5) * cellSize;
    const cz = (r + 0.5) * cellSize;

    if (scaleVal <= 0) {
      dummy.position.set(cx, -1, cz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0, 0, 0);
    } else {
      dummy.position.set(cx, 0.012, cz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(scaleVal, 1, scaleVal);
    }
    dummy.updateMatrix();
    visitedMesh.setMatrixAt(idx, dummy.matrix);
  }

  function getVisitedColorForCode(code) {
    if (code === VISITED_CODE.bfs) return LAYER_COLORS.bfs;
    if (code === VISITED_CODE.dfs) return LAYER_COLORS.dfs;
    return LAYER_COLORS.both;
  }

  function initForMaze(maze) {
    const nextRows = Math.max(1, Number(maze?.rows) || 10);
    const nextCols = Math.max(1, Number(maze?.cols) || 10);
    const nextCellCount = nextRows * nextCols;

    if (nextRows === rows && nextCols === cols && visitedMesh && pathNodeMesh && pathStripMesh) {
      clearAll();
      return;
    }

    disposeMeshes();

    rows = nextRows;
    cols = nextCols;
    cellCount = nextCellCount;
    pathCapacity = Math.max(128, cellCount * 4);

    visitedState = new Uint8Array(cellCount);
    visitedScale = new Float32Array(cellCount);
    activePopIndices.clear();
    activeVisitedCount = 0;
    pathLayers.clear();

    visitedMesh = new THREE.InstancedMesh(visitedGeo, visitedMat, cellCount);
    visitedMesh.name = 'path-vis-visited-tiles';
    visitedMesh.frustumCulled = false;
    visitedMesh.visible = false;

    pathNodeMesh = new THREE.InstancedMesh(nodeGeo, pathMat, pathCapacity);
    pathNodeMesh.name = 'path-vis-node-markers';
    pathNodeMesh.frustumCulled = false;
    pathNodeMesh.count = 0;
    pathNodeMesh.visible = false;

    pathStripMesh = new THREE.InstancedMesh(stripGeo, pathMat, pathCapacity);
    pathStripMesh.name = 'path-vis-strip-links';
    pathStripMesh.frustumCulled = false;
    pathStripMesh.count = 0;
    pathStripMesh.visible = false;

    tempColor.setRGB(1, 1, 1);
    for (let i = 0; i < cellCount; i++) {
      applyVisitedTransform(i, 0);
      visitedMesh.setColorAt(i, tempColor);
    }
    visitedMesh.instanceMatrix.needsUpdate = true;
    if (visitedMesh.instanceColor) visitedMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < pathCapacity; i++) {
      pathNodeMesh.setColorAt(i, tempColor);
      pathStripMesh.setColorAt(i, tempColor);
    }
    if (pathNodeMesh.instanceColor) pathNodeMesh.instanceColor.needsUpdate = true;
    if (pathStripMesh.instanceColor) pathStripMesh.instanceColor.needsUpdate = true;

    rootGroup.add(visitedMesh, pathNodeMesh, pathStripMesh);
  }

  function setVisitedTile(row, col, layer) {
    if (!visitedMesh) return;
    if (row < 0 || row >= rows || col < 0 || col >= cols) return;

    const idx = row * cols + col;
    const prevCode = visitedState[idx];
    const nextCode = VISITED_CODE[layer] ?? VISITED_CODE.none;

    if (nextCode === VISITED_CODE.none) {
      if (prevCode !== VISITED_CODE.none) {
        visitedState[idx] = VISITED_CODE.none;
        visitedScale[idx] = 0;
        activePopIndices.delete(idx);
        activeVisitedCount = Math.max(0, activeVisitedCount - 1);
        applyVisitedTransform(idx, 0);
        visitedMesh.instanceMatrix.needsUpdate = true;
        visitedMesh.visible = activeVisitedCount > 0;
      }
      return;
    }

    if (prevCode === VISITED_CODE.none) {
      activeVisitedCount += 1;
      visitedScale[idx] = 0.45;
      activePopIndices.add(idx);
      applyVisitedTransform(idx, 0.45);
      visitedMesh.instanceMatrix.needsUpdate = true;
    }

    visitedState[idx] = nextCode;
    visitedMesh.setColorAt(idx, getVisitedColorForCode(nextCode));
    if (visitedMesh.instanceColor) {
      visitedMesh.instanceColor.needsUpdate = true;
    }
    visitedMesh.visible = activeVisitedCount > 0;
  }

  function getLayerColors(layer) {
    if (layer === 'player') {
      return {
        strip: LAYER_COLORS.playerStrip,
        node: LAYER_COLORS.playerNode
      };
    }
    const c = LAYER_COLORS[layer] || LAYER_COLORS.bfs;
    return { strip: c, node: c };
  }

  function rebuildPathInstances() {
    if (!pathNodeMesh || !pathStripMesh) return;

    const activeEntries = [];
    for (const layerName of PATH_LAYER_ORDER) {
      const cells = pathLayers.get(layerName);
      if (cells && cells.length > 0) {
        activeEntries.push({ layer: layerName, cells });
      }
    }
    for (const [layerName, cells] of pathLayers.entries()) {
      if (!PATH_LAYER_ORDER.includes(layerName) && cells && cells.length > 0) {
        activeEntries.push({ layer: layerName, cells });
      }
    }

    if (activeEntries.length === 0) {
      pathNodeMesh.count = 0;
      pathStripMesh.count = 0;
      pathNodeMesh.visible = false;
      pathStripMesh.visible = false;
      return;
    }

    const multiLayer = activeEntries.length > 1;
    let nodeIdx = 0;
    let stripIdx = 0;

    for (let entryPos = 0; entryPos < activeEntries.length; entryPos++) {
      const { layer, cells } = activeEntries[entryPos];
      const colors = getLayerColors(layer);

      const isLargeGrid = Math.max(rows, cols) > 30;
      let lateralOffset = 0;
      let yOffset = 0.032;
      let stripWidth = isLargeGrid ? 0.56 : 0.34;
      let nodeScale = isLargeGrid ? 1.35 : 1.0;

      if (multiLayer) {
        const orderSlot = entryPos === 0 ? -1 : 1;
        const spread = activeEntries.length === 2
          ? orderSlot * 0.25
          : ((entryPos / Math.max(1, activeEntries.length - 1)) * 2 - 1) * 0.30;
        lateralOffset = spread;
        yOffset = 0.028 + getLayerIndex(layer) * 0.008;
        stripWidth = isLargeGrid ? 0.36 : 0.22;
        nodeScale = isLargeGrid ? 1.15 : 0.82;
      }

      const seenNodes = new Set();
      const seenEdges = new Set();

      for (let i = 0; i < cells.length; i++) {
        const cur = cells[i];
        if (!cur || cur.row < 0 || cur.row >= rows || cur.col < 0 || cur.col >= cols) {
          continue;
        }
        const curKey = `${cur.row},${cur.col}`;

        if (!seenNodes.has(curKey) && nodeIdx < pathCapacity) {
          seenNodes.add(curKey);
          const nx = (cur.col + 0.5) * cellSize + lateralOffset;
          const nz = (cur.row + 0.5) * cellSize + lateralOffset;

          dummy.position.set(nx, yOffset + 0.018, nz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(nodeScale, 1, nodeScale);
          dummy.updateMatrix();
          pathNodeMesh.setMatrixAt(nodeIdx, dummy.matrix);
          pathNodeMesh.setColorAt(nodeIdx, colors.node);
          nodeIdx++;
        }

        if (i + 1 < cells.length) {
          const nxt = cells[i + 1];
          if (!nxt || nxt.row < 0 || nxt.row >= rows || nxt.col < 0 || nxt.col >= cols) {
            continue;
          }
          if (cur.row === nxt.row && cur.col === nxt.col) {
            continue;
          }
          const nxtKey = `${nxt.row},${nxt.col}`;
          const edgeKey = curKey < nxtKey ? `${curKey}|${nxtKey}` : `${nxtKey}|${curKey}`;

          if (!seenEdges.has(edgeKey) && stripIdx < pathCapacity) {
            seenEdges.add(edgeKey);
            const x0 = (cur.col + 0.5) * cellSize + lateralOffset;
            const z0 = (cur.row + 0.5) * cellSize + lateralOffset;
            const x1 = (nxt.col + 0.5) * cellSize + lateralOffset;
            const z1 = (nxt.row + 0.5) * cellSize + lateralOffset;

            const dx = x1 - x0;
            const dz = z1 - z0;
            const segLen = Math.hypot(dx, dz);
            const yaw = Math.atan2(dx, dz);

            dummy.position.set((x0 + x1) * 0.5, yOffset + 0.013, (z0 + z1) * 0.5);
            dummy.rotation.set(0, yaw, 0);
            dummy.scale.set(stripWidth, 1, segLen + stripWidth * 0.45);
            dummy.updateMatrix();
            pathStripMesh.setMatrixAt(stripIdx, dummy.matrix);
            pathStripMesh.setColorAt(stripIdx, colors.strip);
            stripIdx++;
          }
        }
      }
    }

    pathNodeMesh.count = nodeIdx;
    pathStripMesh.count = stripIdx;
    pathNodeMesh.visible = nodeIdx > 0;
    pathStripMesh.visible = stripIdx > 0;

    pathNodeMesh.instanceMatrix.needsUpdate = true;
    pathStripMesh.instanceMatrix.needsUpdate = true;
    if (pathNodeMesh.instanceColor) pathNodeMesh.instanceColor.needsUpdate = true;
    if (pathStripMesh.instanceColor) pathStripMesh.instanceColor.needsUpdate = true;
  }

  function setPathCells(positions, layer = 'bfs') {
    if (!pathNodeMesh || !pathStripMesh) return;
    if (!Array.isArray(positions) || positions.length === 0) {
      pathLayers.delete(layer);
    } else {
      pathLayers.set(layer, positions.map((p) => ({ row: p.row, col: p.col })));
    }
    rebuildPathInstances();
  }

  function clearAll() {
    if (visitedMesh) {
      visitedState.fill(VISITED_CODE.none);
      visitedScale.fill(0);
      activePopIndices.clear();
      activeVisitedCount = 0;
      for (let i = 0; i < cellCount; i++) {
        applyVisitedTransform(i, 0);
      }
      visitedMesh.instanceMatrix.needsUpdate = true;
      visitedMesh.visible = false;
    }

    pathLayers.clear();
    if (pathNodeMesh && pathStripMesh) {
      pathNodeMesh.count = 0;
      pathStripMesh.count = 0;
      pathNodeMesh.visible = false;
      pathStripMesh.visible = false;
    }
  }

  function update(dt) {
    animElapsed += dt;

    if (visitedMesh && activePopIndices.size > 0) {
      const step = dt / 0.16;
      const done = [];
      for (const idx of activePopIndices) {
        const nextScale = Math.min(1.0, visitedScale[idx] + step);
        visitedScale[idx] = nextScale;
        applyVisitedTransform(idx, nextScale);
        if (nextScale >= 1.0) {
          done.push(idx);
        }
      }
      for (let i = 0; i < done.length; i++) {
        activePopIndices.delete(done[i]);
      }
      visitedMesh.instanceMatrix.needsUpdate = true;
    }

    if (visitedMesh && visitedMesh.visible) {
      visitedMat.opacity = 0.76 + Math.sin(animElapsed * 2.8) * 0.08;
    }
    if ((pathNodeMesh && pathNodeMesh.visible) || (pathStripMesh && pathStripMesh.visible)) {
      pathMat.opacity = 0.86 + Math.sin(animElapsed * 3.4) * 0.08;
    }
  }

  function getStats() {
    let bfsVisited = 0;
    let dfsVisited = 0;
    let overlapVisited = 0;
    for (let i = 0; i < visitedState.length; i++) {
      const s = visitedState[i];
      if (s === VISITED_CODE.bfs) bfsVisited++;
      else if (s === VISITED_CODE.dfs) dfsVisited++;
      else if (s === VISITED_CODE.both) overlapVisited++;
    }
    return {
      rows,
      cols,
      activeVisitedCount,
      bfsVisited,
      dfsVisited,
      overlapVisited,
      pathNodeCount: pathNodeMesh ? pathNodeMesh.count : 0,
      pathStripCount: pathStripMesh ? pathStripMesh.count : 0
    };
  }

  function dispose() {
    clearAll();
    disposeMeshes();
    visitedGeo.dispose();
    visitedMat.dispose();
    visitedTex.dispose();
    nodeGeo.dispose();
    stripGeo.dispose();
    pathMat.dispose();
    if (rootGroup.parent) {
      rootGroup.parent.remove(rootGroup);
    }
  }

  return {
    rootGroup,
    initForMaze,
    setVisitedTile,
    setPathCells,
    clearAll,
    update,
    getStats,
    dispose
  };
}
