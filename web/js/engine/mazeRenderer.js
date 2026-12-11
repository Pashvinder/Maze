import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const CELL_SIZE = 3.0;
export const WALL_HEIGHT = 3.0;

const BODY_HEIGHT = WALL_HEIGHT - 0.16;
const PLINTH_HEIGHT = 0.22;
const LIP_HEIGHT = 0.09;
const CAP_HEIGHT = 0.14;
const TORCH_POOL_SIZE = 5;
const MAX_TORCH_INSTANCES = 180;
const MIN_TORCH_SPACING = CELL_SIZE * 1.55;
const PORTAL_SCALE = 0.70;
const PORTAL_FIT_RATIO = PORTAL_SCALE / 0.72;

function getGridChar(grid, r, c) {
  const row = grid[r];
  if (typeof row === 'string') {
    return row.charAt(c);
  }
  return row[c];
}

function normalizeGrid(grid) {
  return grid.map((row) => {
    if (typeof row === 'string') {
      return row.split('');
    }
    return row.slice();
  });
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutQuad(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function createSwirlSprite() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.65)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPortalDiscTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const cx = 128;
  const cy = 128;

  const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 122);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.35, 'rgba(220, 245, 255, 0.65)');
  grad.addColorStop(0.75, 'rgba(180, 220, 255, 0.28)');
  grad.addColorStop(1, 'rgba(180, 220, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
  ctx.lineWidth = 3;
  for (let arm = 0; arm < 5; arm++) {
    ctx.beginPath();
    const baseAngle = (arm / 5) * Math.PI * 2;
    for (let t = 0; t <= 42; t++) {
      const ratio = t / 42;
      const r = 10 + ratio * 105;
      const a = baseAngle + ratio * 3.1;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Instanced 3D maze renderer supporting arbitrary 5x5..100x100 grids, single UV-tiled floor plane,
 * Living Maze wall animations, pooled torch PointLights, Hint Beacon, and Java-synced Fog of War.
 */
export async function createMazeRenderer({ scene, manifest, biomeManager }) {
  const gltfLoader = new GLTFLoader();

  const torchUrl = manifest.props.torch.model.startsWith('/')
    ? `.${manifest.props.torch.model}`
    : manifest.props.torch.model;
  const portalUrl = manifest.props.portalArch.model.startsWith('/')
    ? `.${manifest.props.portalArch.model}`
    : manifest.props.portalArch.model;

  const [torchGltf, portalGltf] = await Promise.all([
    gltfLoader.loadAsync(torchUrl),
    gltfLoader.loadAsync(portalUrl)
  ]);

  let torchSourceMesh = null;
  torchGltf.scene.traverse((obj) => {
    if (!torchSourceMesh && obj.isMesh) {
      torchSourceMesh = obj;
    }
  });
  if (!torchSourceMesh) {
    throw new Error('prop-torch.glb contains no mesh geometry.');
  }

  const torchMaterial = torchSourceMesh.material.clone();
  torchMaterial.roughness = Math.max(torchMaterial.roughness ?? 0.75, 0.6);

  const rootGroup = new THREE.Group();
  rootGroup.name = 'maze-world-root';
  scene.add(rootGroup);

  const archGroup = new THREE.Group();
  archGroup.name = 'maze-instanced-arch';
  rootGroup.add(archGroup);

  const propsGroup = new THREE.Group();
  propsGroup.name = 'maze-props';
  rootGroup.add(propsGroup);

  // Reusable shared geometries and materials for props & markers
  const portalDiscTex = createPortalDiscTexture();
  const swirlSprite = createSwirlSprite();

  const flameGeo = new THREE.ConeGeometry(0.11, 0.28, 8);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });

  // Start Floor Rune
  const startGroup = new THREE.Group();
  const startOuterGeo = new THREE.RingGeometry(0.72, 0.84, 36);
  startOuterGeo.rotateX(-Math.PI / 2);
  const startInnerGeo = new THREE.RingGeometry(0.42, 0.48, 28);
  startInnerGeo.rotateX(-Math.PI / 2);
  const runeMat = new THREE.MeshBasicMaterial({
    color: 0xe6953a,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide
  });
  const startOuter = new THREE.Mesh(startOuterGeo, runeMat);
  startOuter.position.y = 0.016;
  const startInner = new THREE.Mesh(startInnerGeo, runeMat);
  startInner.position.y = 0.018;
  startGroup.add(startOuter, startInner);
  propsGroup.add(startGroup);

  // Hint Beacon
  const hintGroup = new THREE.Group();
  hintGroup.visible = false;
  const hintOuterGeo = new THREE.RingGeometry(0.68, 0.88, 32);
  hintOuterGeo.rotateX(-Math.PI / 2);
  const hintInnerGeo = new THREE.RingGeometry(0.36, 0.47, 4);
  hintInnerGeo.rotateX(-Math.PI / 2);
  const hintBeaconGeo = new THREE.OctahedronGeometry(0.22, 0);
  const hintRingMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const hintBeaconMat = new THREE.MeshStandardMaterial({
    color: 0xffe49e,
    emissive: 0xffbe3d,
    emissiveIntensity: 2.2,
    roughness: 0.2
  });
  const hintOuter = new THREE.Mesh(hintOuterGeo, hintRingMat);
  hintOuter.position.y = 0.025;
  const hintInner = new THREE.Mesh(hintInnerGeo, hintRingMat);
  hintInner.position.y = 0.028;
  const hintBeacon = new THREE.Mesh(hintBeaconGeo, hintBeaconMat);
  hintBeacon.position.y = 0.82;
  hintGroup.add(hintOuter, hintInner, hintBeacon);
  propsGroup.add(hintGroup);

  // Exit Portal Arch
  const portalGroup = new THREE.Group();
  propsGroup.add(portalGroup);

  const portalArch = portalGltf.scene.clone(true);
  portalArch.scale.setScalar(PORTAL_SCALE);
  portalArch.traverse((o) => {
    if (o.name === 'wall_doorway_door') {
      o.visible = false;
    }
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = true;
    }
  });
  portalGroup.add(portalArch);

  const discRadius = 0.63 * PORTAL_FIT_RATIO;
  const ringRadius = 0.65 * PORTAL_FIT_RATIO;
  const portalCenterY = 0.98 * PORTAL_FIT_RATIO;

  const portalBackGeo = new THREE.CircleGeometry(discRadius + 0.01, 32);
  const portalBackMat = new THREE.MeshBasicMaterial({
    color: 0x05070b,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide
  });
  const portalBack = new THREE.Mesh(portalBackGeo, portalBackMat);
  portalBack.position.set(0, portalCenterY, -0.02);
  portalGroup.add(portalBack);

  const portalDiscGeo = new THREE.CircleGeometry(discRadius, 32);
  const portalDiscMat = new THREE.MeshBasicMaterial({
    color: 0xffb347,
    map: portalDiscTex,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const portalDisc = new THREE.Mesh(portalDiscGeo, portalDiscMat);
  portalDisc.position.set(0, portalCenterY, -0.04);
  portalGroup.add(portalDisc);

  const portalRingGeo = new THREE.TorusGeometry(ringRadius, 0.035, 10, 36);
  const portalRingMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a8,
    emissive: 0xffa833,
    emissiveIntensity: 2.3,
    roughness: 0.2
  });
  const portalRing = new THREE.Mesh(portalRingGeo, portalRingMat);
  portalRing.position.set(0, portalCenterY, -0.04);
  portalGroup.add(portalRing);

  const SWIRL_COUNT = 44;
  const swirlPos = new Float32Array(SWIRL_COUNT * 3);
  const swirlData = [];
  for (let i = 0; i < SWIRL_COUNT; i++) {
    const angle = (i / SWIRL_COUNT) * Math.PI * 2;
    const radius = 0.14 + Math.random() * (discRadius * 0.68);
    swirlData.push({ angle, radius, speed: 1.1 + Math.random() * 1.4 });
    swirlPos[i * 3] = Math.cos(angle) * radius;
    swirlPos[i * 3 + 1] = portalCenterY + Math.sin(angle) * radius;
    swirlPos[i * 3 + 2] = -0.07;
  }
  const swirlGeo = new THREE.BufferGeometry();
  swirlGeo.setAttribute('position', new THREE.BufferAttribute(swirlPos, 3));
  const swirlMat = new THREE.PointsMaterial({
    color: 0xfff0c2,
    map: swirlSprite,
    size: 0.12,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const swirlPoints = new THREE.Points(swirlGeo, swirlMat);
  portalGroup.add(swirlPoints);

  const portalLight = new THREE.PointLight(0xffb347, 4.8, 9.5, 1.6);
  portalLight.position.set(0, 1.25, -0.75);
  portalGroup.add(portalLight);

  // Fixed PointLight pool (5 nearest wall torches + 1 player torch light)
  const torchLights = [];
  for (let i = 0; i < TORCH_POOL_SIZE; i++) {
    const light = new THREE.PointLight(0xff8c38, 0, 11.5, 1.65);
    rootGroup.add(light);
    torchLights.push({
      light,
      seed: i * 2.17 + 0.5,
      intensity: 0
    });
  }

  const playerTorchLight = new THREE.PointLight(0xff9b48, 1.8, 8.5, 1.55);
  playerTorchLight.position.set(0, 1.85, 0);
  rootGroup.add(playerTorchLight);

  // Active maze state
  let activeBiomeId = 'dungeon';
  let activeCfg = biomeManager.getConfig(activeBiomeId);
  let graphicsPreset = 'high';

  let rows = 0;
  let cols = 0;
  let grid = [];
  let startCell = { row: 0, col: 0 };
  let exitCell = { row: 0, col: 0 };
  let portalWallDir = null; // { dr, dc }

  let floorGeo = null;
  let floorMat = null;
  let floorClonedTextures = [];
  let wallGeo = null;
  let trimGeo = null;
  let capGeo = null;

  let floorMesh = null;
  let fogMaskGeo = null;
  let fogMaskMat = null;
  let fogMaskTex = null;
  let fogMaskMesh = null;
  let fogMaskData = new Uint8Array(0);
  let wallMesh = null;
  let trimMesh = null;
  let capMesh = null;
  let torchMesh = null;
  let flameMesh = null;

  let perimeterCells = [];
  let perimeterCount = 0;
  let torchMounts = [];
  let wallAnimations = new Map(); // cellIdx -> { r, c, fromY, toY, progress, duration, hideOnEnd }
  let wallYOffsets = new Float32Array(0);

  // Fog of War & player context state
  let fogOfWarEnabled = false;
  let fogRadius = 2;
  let visibleCells = null;
  const exploredCells = new Set();
  let interiorCellVis = new Float32Array(0);
  let perimeterCellVis = new Float32Array(0);
  let torchVis = new Float32Array(0);
  let fogDirty = false;
  let allCellsCleanWhite = true;
  let currentCameraMode = 'follow';
  let currentFogDensity = activeCfg.fogDensityNormal;
  let playerWorldPos = new THREE.Vector3(1.5, 0, 1.5);
  let playerGridPos = { row: 0, col: 0 };

  const dummy = new THREE.Object3D();
  const tempColor = new THREE.Color();
  const dirOffset = new THREE.Vector3();
  const nearestIdx = new Int32Array(TORCH_POOL_SIZE);
  const nearestDist = new Float32Array(TORCH_POOL_SIZE);
  let lastShadowMode = '';
  let lastShadowRows = -1;
  let lastShadowCols = -1;
  let lastShadowX = Number.NaN;
  let lastShadowZ = Number.NaN;
  let lastShadowSpan = -1;
  let lastShadowFar = -1;

  function disposeFloorResources() {
    if (floorMat) {
      floorMat.dispose();
      floorMat = null;
    }
    for (let i = 0; i < floorClonedTextures.length; i++) {
      floorClonedTextures[i].dispose();
    }
    floorClonedTextures = [];
  }

  function createTiledFloorMaterial(baseFloorMat, tileCols, tileRows) {
    disposeFloorResources();
    const cloned = baseFloorMat.clone();
    const texKeys = ['map', 'normalMap', 'roughnessMap'];
    for (let i = 0; i < texKeys.length; i++) {
      const k = texKeys[i];
      if (baseFloorMat[k]) {
        const tex = baseFloorMat[k].clone();
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(tileCols, tileRows);
        tex.needsUpdate = true;
        cloned[k] = tex;
        floorClonedTextures.push(tex);
      }
    }
    cloned.needsUpdate = true;
    floorMat = cloned;
    return floorMat;
  }

  function clearArchitecture() {
    if (floorMesh) {
      archGroup.remove(floorMesh);
      floorGeo.dispose();
      floorMesh = null;
      floorGeo = null;
    }
    disposeFloorResources();
    if (fogMaskMesh) {
      archGroup.remove(fogMaskMesh);
      fogMaskGeo.dispose();
      fogMaskMat.dispose();
      fogMaskTex.dispose();
      fogMaskMesh = null;
      fogMaskGeo = null;
      fogMaskMat = null;
      fogMaskTex = null;
      fogMaskData = new Uint8Array(0);
    }
    if (wallMesh) {
      archGroup.remove(wallMesh);
      wallMesh.dispose();
      wallGeo.dispose();
      wallMesh = null;
      wallGeo = null;
    }
    if (trimMesh) {
      archGroup.remove(trimMesh);
      trimMesh.dispose();
      trimGeo.dispose();
      trimMesh = null;
      trimGeo = null;
    }
    if (capMesh) {
      archGroup.remove(capMesh);
      capMesh.dispose();
      capGeo.dispose();
      capMesh = null;
      capGeo = null;
    }
    if (torchMesh) {
      propsGroup.remove(torchMesh);
      torchMesh.dispose();
      torchMesh = null;
    }
    if (flameMesh) {
      propsGroup.remove(flameMesh);
      flameMesh.dispose();
      flameMesh = null;
    }
    lastShadowMode = '';
    lastShadowSpan = -1;
    wallAnimations.clear();
  }

  function setWallSlotTransform(slotIndex, cx, cz, yOffset, hidden) {
    if (hidden) {
      dummy.position.set(cx, -WALL_HEIGHT - 4, cz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0, 0, 0);
      dummy.updateMatrix();
      wallMesh.setMatrixAt(slotIndex, dummy.matrix);
      trimMesh.setMatrixAt(slotIndex, dummy.matrix);
      if (capMesh) capMesh.setMatrixAt(slotIndex, dummy.matrix);
      return;
    }

    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);

    dummy.position.set(cx, BODY_HEIGHT * 0.5 + 0.04 + yOffset, cz);
    dummy.updateMatrix();
    wallMesh.setMatrixAt(slotIndex, dummy.matrix);

    dummy.position.set(cx, yOffset, cz);
    dummy.updateMatrix();
    trimMesh.setMatrixAt(slotIndex, dummy.matrix);
    if (capMesh) capMesh.setMatrixAt(slotIndex, dummy.matrix);
  }

  function isWallOrOut(r, c) {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return true;
    return grid[r][c] === '#';
  }

  function isOpenCell(r, c) {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return false;
    return grid[r][c] !== '#';
  }

  function updatePortalPlacement() {
    const candidates = [
      { dr: -1, dc: 0, rotY: 0, offX: 0, offZ: 1.02 },           // Approach from North (-Z), back at South (+Z)
      { dr: 0, dc: -1, rotY: Math.PI / 2, offX: 1.02, offZ: 0 }, // Approach from West (-X), back at East (+X)
      { dr: 1, dc: 0, rotY: Math.PI, offX: 0, offZ: -1.02 },     // Approach from South (+Z), back at North (-Z)
      { dr: 0, dc: 1, rotY: -Math.PI / 2, offX: -1.02, offZ: 0 } // Approach from East (+X), back at West (-X)
    ];

    let chosen = null;
    for (const cand of candidates) {
      if (isOpenCell(exitCell.row + cand.dr, exitCell.col + cand.dc) &&
          isWallOrOut(exitCell.row - cand.dr, exitCell.col - cand.dc)) {
        chosen = cand;
        break;
      }
    }

    if (!chosen) {
      for (const cand of candidates) {
        if (isOpenCell(exitCell.row + cand.dr, exitCell.col + cand.dc)) {
          chosen = { ...cand, offX: 0, offZ: 0 };
          break;
        }
      }
    }

    if (!chosen) {
      chosen = { dr: -1, dc: 0, rotY: 0, offX: 0, offZ: 0 };
    }

    const ex = (exitCell.col + 0.5) * CELL_SIZE;
    const ez = (exitCell.row + 0.5) * CELL_SIZE;
    portalGroup.position.set(ex + chosen.offX, 0, ez + chosen.offZ);
    portalGroup.rotation.y = chosen.rotY;

    // Back wall direction (where portal leans) so torches skip that exact wall face
    portalWallDir = (chosen.offX !== 0 || chosen.offZ !== 0)
      ? { wr: exitCell.row - chosen.dr, wc: exitCell.col - chosen.dc }
      : null;
  }

  function rebuildTorchMounts() {
    if (!torchMesh || !flameMesh) return;

    const mounts = [];
    const maxTorches = torchMesh.instanceMatrix.count;
    const interiorCount = rows * cols;
    const densityScale = interiorCount > 625 ? Math.sqrt(interiorCount / 220) : 1;
    const minSpacing = MIN_TORCH_SPACING * densityScale;
    const minDistSq = minSpacing * minSpacing;
    const strideMod = interiorCount > 625 ? Math.max(2, Math.round(densityScale * 1.4)) : 2;

    function isNearExisting(x, z) {
      for (let i = 0; i < mounts.length; i++) {
        const dx = mounts[i].x - x;
        const dz = mounts[i].z - z;
        if (dx * dx + dz * dz < minDistSq) {
          return true;
        }
      }
      return false;
    }

    function isPortalWall(wr, wc) {
      if (!portalWallDir) return false;
      return wr === portalWallDir.wr && wc === portalWallDir.wc;
    }

    function tryAddMountForCell(r, c, forceAllow) {
      if (mounts.length >= maxTorches) return;
      if (grid[r][c] === '#') return;

      const faces = [
        {
          wr: r - 1, wc: c,
          x: (c + 0.5) * CELL_SIZE,
          z: r * CELL_SIZE + 0.04,
          rotY: 0
        },
        {
          wr: r, wc: c - 1,
          x: c * CELL_SIZE + 0.04,
          z: (r + 0.5) * CELL_SIZE,
          rotY: Math.PI / 2
        },
        {
          wr: r + 1, wc: c,
          x: (c + 0.5) * CELL_SIZE,
          z: (r + 1) * CELL_SIZE - 0.04,
          rotY: Math.PI
        },
        {
          wr: r, wc: c + 1,
          x: (c + 1) * CELL_SIZE - 0.04,
          z: (r + 0.5) * CELL_SIZE,
          rotY: -Math.PI / 2
        }
      ];

      for (let f = 0; f < faces.length; f++) {
        if (mounts.length >= maxTorches) break;
        const face = faces[f];
        if (!isWallOrOut(face.wr, face.wc)) continue;
        if (r === exitCell.row && c === exitCell.col && isPortalWall(face.wr, face.wc)) continue;
        if (!forceAllow && ((r + c + f) % strideMod) !== 0) continue;
        if (isNearExisting(face.x, face.z)) continue;

        const forwardX = Math.sin(face.rotY);
        const forwardZ = Math.cos(face.rotY);
        mounts.push({
          cellR: r,
          cellC: c,
          x: face.x,
          y: 1.85,
          z: face.z,
          rotY: face.rotY,
          flameX: face.x + forwardX * 0.52,
          flameY: 1.85 + 0.72,
          flameZ: face.z + forwardZ * 0.52,
          lightX: face.x + forwardX * 0.65,
          lightY: 1.85 + 0.55,
          lightZ: face.z + forwardZ * 0.65,
          seed: mounts.length * 1.73
        });
      }
    }

    // Prioritize Start cell so the opening vista always feels lit
    tryAddMountForCell(startCell.row, startCell.col, true);

    // Deterministic rhythmic scan over open cells, spaced cleanly across up to 100x100 grids
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (mounts.length >= maxTorches) break;
        if (r === startCell.row && c === startCell.col) continue;
        tryAddMountForCell(r, c, false);
      }
      if (mounts.length >= maxTorches) break;
    }

    torchMounts = mounts;
    torchMesh.count = mounts.length;
    flameMesh.count = mounts.length;
    torchVis = new Float32Array(mounts.length);

    for (let i = 0; i < mounts.length; i++) {
      const m = mounts[i];
      dummy.position.set(m.x, m.y, m.z);
      dummy.rotation.set(0, m.rotY, 0);
      dummy.scale.setScalar(1.22);
      dummy.updateMatrix();
      torchMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(m.flameX, m.flameY, m.flameZ);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      flameMesh.setMatrixAt(i, dummy.matrix);

      const v = fogOfWarEnabled ? getCellVisibilityTarget(m.cellR, m.cellC) : 1.0;
      torchVis[i] = v;
      tempColor.setRGB(v, v, v);
      torchMesh.setColorAt(i, tempColor);
      flameMesh.setColorAt(i, tempColor);
    }

    torchMesh.instanceMatrix.needsUpdate = true;
    flameMesh.instanceMatrix.needsUpdate = true;
    if (torchMesh.instanceColor) torchMesh.instanceColor.needsUpdate = true;
    if (flameMesh.instanceColor) flameMesh.instanceColor.needsUpdate = true;
    fogDirty = true;
  }

  function buildMaze(mazeData, opts = {}) {
    if (!mazeData || !mazeData.grid || !mazeData.grid.length) {
      throw new Error('Invalid mazeData passed to buildMaze.');
    }

    clearArchitecture();
    exploredCells.clear();
    hintGroup.visible = false;

    grid = normalizeGrid(mazeData.grid);
    rows = mazeData.rows || grid.length;
    cols = mazeData.cols || grid[0].length;
    startCell = mazeData.start ? { row: mazeData.start.row, col: mazeData.start.col } : { row: 0, col: 0 };
    exitCell = mazeData.end ? { row: mazeData.end.row, col: mazeData.end.col } : { row: rows - 1, col: cols - 1 };

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const ch = grid[r][c];
        if (ch === 'S') startCell = { row: r, col: c };
        if (ch === 'E') exitCell = { row: r, col: c };
      }
    }

    // Build 1-cell outer perimeter coordinate list
    perimeterCells = [];
    for (let c = -1; c <= cols; c++) {
      perimeterCells.push({ r: -1, c });
      perimeterCells.push({ r: rows, c });
    }
    for (let r = 0; r < rows; r++) {
      perimeterCells.push({ r, c: -1 });
      perimeterCells.push({ r, c: cols });
    }
    perimeterCount = perimeterCells.length;

    const interiorCount = rows * cols;
    const totalWallCapacity = perimeterCount + interiorCount;

    const materials = biomeManager.getMaterials(activeBiomeId);

    // 1. Single UV-tiled floor plane spanning the full maze footprint (cuts up to 10,000 instances!)
    const mazeWidth = cols * CELL_SIZE;
    const mazeDepth = rows * CELL_SIZE;
    floorGeo = new THREE.PlaneGeometry(mazeWidth, mazeDepth);
    floorGeo.rotateX(-Math.PI / 2);
    createTiledFloorMaterial(materials.floorMat, cols, rows);
    floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(mazeWidth * 0.5, 0, mazeDepth * 0.5);
    floorMesh.receiveShadow = true;

    // Smooth Fog-of-War floor mask texture (1 draw call for arbitrary 5x5..100x100 mazes)
    fogMaskData = new Uint8Array(interiorCount * 4);
    for (let i = 0; i < interiorCount; i++) {
      fogMaskData[i * 4] = 8;
      fogMaskData[i * 4 + 1] = 10;
      fogMaskData[i * 4 + 2] = 14;
      fogMaskData[i * 4 + 3] = 0;
    }
    fogMaskTex = new THREE.DataTexture(fogMaskData, cols, rows, THREE.RGBAFormat);
    fogMaskTex.magFilter = THREE.LinearFilter;
    fogMaskTex.minFilter = THREE.LinearFilter;
    fogMaskTex.wrapS = THREE.ClampToEdgeWrapping;
    fogMaskTex.wrapT = THREE.ClampToEdgeWrapping;
    fogMaskTex.flipY = false;
    fogMaskTex.needsUpdate = true;

    fogMaskGeo = new THREE.PlaneGeometry(mazeWidth, mazeDepth);
    fogMaskGeo.rotateX(-Math.PI / 2);
    fogMaskMat = new THREE.MeshBasicMaterial({
      map: fogMaskTex,
      transparent: true,
      depthWrite: false
    });
    fogMaskMesh = new THREE.Mesh(fogMaskGeo, fogMaskMat);
    fogMaskMesh.position.set(mazeWidth * 0.5, 0.005, mazeDepth * 0.5);
    fogMaskMesh.renderOrder = 1;
    fogMaskMesh.visible = false;

    // 2. Wall bodies, plinths, and cornice caps (perimeter + interior slots)
    wallGeo = new THREE.BoxGeometry(CELL_SIZE, BODY_HEIGHT, CELL_SIZE);
    wallMesh = new THREE.InstancedMesh(wallGeo, materials.wallMat, totalWallCapacity);
    wallMesh.castShadow = graphicsPreset === 'high';
    wallMesh.receiveShadow = true;
    wallMesh.frustumCulled = false;

    const plinthGeo = new THREE.BoxGeometry(CELL_SIZE + 0.08, PLINTH_HEIGHT, CELL_SIZE + 0.08);
    plinthGeo.translate(0, PLINTH_HEIGHT * 0.5 + 0.002, 0);
    const lipGeo = new THREE.BoxGeometry(CELL_SIZE + 0.14, LIP_HEIGHT, CELL_SIZE + 0.14);
    lipGeo.translate(0, 2.865, 0);
    trimGeo = mergeGeometries([plinthGeo, lipGeo], false);
    plinthGeo.dispose();
    lipGeo.dispose();

    trimMesh = new THREE.InstancedMesh(trimGeo, materials.trimMat, totalWallCapacity);
    trimMesh.castShadow = false;
    trimMesh.receiveShadow = true;
    trimMesh.frustumCulled = false;

    capGeo = new THREE.BoxGeometry(CELL_SIZE + 0.08, CAP_HEIGHT, CELL_SIZE + 0.08);
    capGeo.translate(0, 2.91 + CAP_HEIGHT * 0.5, 0);
    capMesh = new THREE.InstancedMesh(capGeo, materials.capMat, totalWallCapacity);
    capMesh.castShadow = false;
    capMesh.receiveShadow = true;
    capMesh.frustumCulled = false;

    interiorCellVis = new Float32Array(interiorCount);
    perimeterCellVis = new Float32Array(perimeterCount);
    wallYOffsets = new Float32Array(interiorCount);
    allCellsCleanWhite = true;

    tempColor.setRGB(1, 1, 1);

    for (let i = 0; i < perimeterCount; i++) {
      const { r, c } = perimeterCells[i];
      const cx = (c + 0.5) * CELL_SIZE;
      const cz = (r + 0.5) * CELL_SIZE;
      setWallSlotTransform(i, cx, cz, 0, false);
      perimeterCellVis[i] = 1.0;
      wallMesh.setColorAt(i, tempColor);
      trimMesh.setColorAt(i, tempColor);
      capMesh.setColorAt(i, tempColor);
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const slot = perimeterCount + idx;
        const cx = (c + 0.5) * CELL_SIZE;
        const cz = (r + 0.5) * CELL_SIZE;

        const isWall = grid[r][c] === '#';
        setWallSlotTransform(slot, cx, cz, 0, !isWall);
        wallYOffsets[idx] = isWall ? 0 : -WALL_HEIGHT - 0.25;
        interiorCellVis[idx] = 1.0;
        wallMesh.setColorAt(slot, tempColor);
        trimMesh.setColorAt(slot, tempColor);
        capMesh.setColorAt(slot, tempColor);
      }
    }

    wallMesh.instanceMatrix.needsUpdate = true;
    trimMesh.instanceMatrix.needsUpdate = true;
    capMesh.instanceMatrix.needsUpdate = true;
    if (wallMesh.instanceColor) wallMesh.instanceColor.needsUpdate = true;
    if (trimMesh.instanceColor) trimMesh.instanceColor.needsUpdate = true;
    if (capMesh.instanceColor) capMesh.instanceColor.needsUpdate = true;

    archGroup.add(floorMesh, fogMaskMesh, wallMesh, trimMesh, capMesh);

    // 3. Instanced wall torches & flame tips (capped cleanly for huge mazes)
    const maxTorches = Math.min(MAX_TORCH_INSTANCES, Math.max(48, Math.ceil(interiorCount * 0.45)));
    torchMesh = new THREE.InstancedMesh(torchSourceMesh.geometry, torchMaterial, maxTorches);
    torchMesh.castShadow = false;
    torchMesh.receiveShadow = true;
    torchMesh.frustumCulled = false;

    flameMesh = new THREE.InstancedMesh(flameGeo, flameMat, maxTorches);
    flameMesh.castShadow = false;
    flameMesh.receiveShadow = false;
    flameMesh.frustumCulled = false;

    tempColor.setRGB(1, 1, 1);
    for (let i = 0; i < maxTorches; i++) {
      torchMesh.setColorAt(i, tempColor);
      flameMesh.setColorAt(i, tempColor);
    }

    propsGroup.add(torchMesh, flameMesh);

    // Place Start Rune & Exit Portal
    startGroup.position.set((startCell.col + 0.5) * CELL_SIZE, 0, (startCell.row + 0.5) * CELL_SIZE);
    updatePortalPlacement();
    rebuildTorchMounts();

    // Update ambient particle bounds to span the full maze
    biomeManager.setParticleBounds({
      minX: 0,
      maxX: cols * CELL_SIZE,
      minY: 0.25,
      maxY: WALL_HEIGHT + 0.9,
      minZ: 0,
      maxZ: rows * CELL_SIZE
    });

    playerGridPos = { row: startCell.row, col: startCell.col };
    playerWorldPos.set((startCell.col + 0.5) * CELL_SIZE, 0, (startCell.row + 0.5) * CELL_SIZE);

    if (opts.visibleCells !== undefined || opts.fogOfWar !== undefined) {
      setFogOfWar(Boolean(opts.fogOfWar), opts.visibleCells || null, opts.fogRadius ?? 2);
    } else {
      fogDirty = true;
    }

    syncShadowFrustum();
    applyBiome(activeBiomeId);
  }

  /**
   * Smoothly animates added walls rising from -wallHeight to 0 and removed walls
   * sinking beneath the floor inside the existing InstancedMesh.
   */
  function updateGrid(nextGridRaw) {
    if (!nextGridRaw || !wallMesh || !trimMesh) return { added: [], removed: [] };

    const nextGrid = normalizeGrid(nextGridRaw);
    const added = [];
    const removed = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wasWall = grid[r][c] === '#';
        const isWall = nextGrid[r][c] === '#';
        if (wasWall === isWall) continue;

        const idx = r * cols + c;
        const slot = perimeterCount + idx;
        const cx = (c + 0.5) * CELL_SIZE;
        const cz = (r + 0.5) * CELL_SIZE;

        if (!wasWall && isWall) {
          added.push({ row: r, col: c });
          const startY = -WALL_HEIGHT;
          wallYOffsets[idx] = startY;
          setWallSlotTransform(slot, cx, cz, startY, false);
          wallAnimations.set(idx, {
            r,
            c,
            fromY: startY,
            toY: 0,
            progress: 0,
            duration: 0.55,
            hideOnEnd: false
          });
        } else {
          removed.push({ row: r, col: c });
          const startY = wallYOffsets[idx];
          wallAnimations.set(idx, {
            r,
            c,
            fromY: startY,
            toY: -WALL_HEIGHT - 0.25,
            progress: 0,
            duration: 0.55,
            hideOnEnd: true
          });
        }
      }
    }

    grid = nextGrid;
    if (added.length > 0 || removed.length > 0) {
      wallMesh.instanceMatrix.needsUpdate = true;
      trimMesh.instanceMatrix.needsUpdate = true;
      if (capMesh) capMesh.instanceMatrix.needsUpdate = true;
      updatePortalPlacement();
      rebuildTorchMounts();
    }

    return { added, removed };
  }

  function applyBiome(biomeId) {
    activeBiomeId = biomeId;
    const { config, materials } = biomeManager.setBiome(biomeId);
    activeCfg = config;

    if (floorMesh && cols > 0 && rows > 0) {
      floorMesh.material = createTiledFloorMaterial(materials.floorMat, cols, rows);
    }
    if (wallMesh) wallMesh.material = materials.wallMat;
    if (trimMesh) trimMesh.material = materials.trimMat;
    if (capMesh) capMesh.material = materials.capMat;

    flameMat.color.setHex(config.torchColor);
    runeMat.color.setHex(config.runeColor);
    portalDiscMat.color.setHex(config.portalColor);
    portalRingMat.color.setHex(config.portalCoreColor);
    portalRingMat.emissive.setHex(config.portalColor);
    swirlMat.color.setHex(config.portalCoreColor);
    portalLight.color.setHex(config.portalColor);
    playerTorchLight.color.setHex(config.heroTorchColor);

    for (let i = 0; i < torchLights.length; i++) {
      torchLights[i].light.color.setHex(config.torchColor);
      torchLights[i].light.distance = config.torchDistance;
      torchLights[i].light.decay = config.torchDecay;
    }

    biomeManager.setFogOfWar(fogOfWarEnabled);
  }

  function recordVisibleCells(visGrid) {
    if (!visGrid) return;
    for (let r = 0; r < rows; r++) {
      if (!visGrid[r]) continue;
      for (let c = 0; c < cols; c++) {
        if (visGrid[r][c]) {
          exploredCells.add(`${r},${c}`);
        }
      }
    }
  }

  function setFogOfWar(enabled, nextVisibleCells = undefined, nextFogRadius = 2) {
    fogOfWarEnabled = Boolean(enabled);
    fogRadius = nextFogRadius;
    if (nextVisibleCells !== undefined) {
      visibleCells = nextVisibleCells;
    }
    if (fogOfWarEnabled && visibleCells) {
      recordVisibleCells(visibleCells);
    }
    biomeManager.setFogOfWar(fogOfWarEnabled);
    fogDirty = true;
  }

  function updatePlayerContext(worldPos, gridPos, nextVisibleCells = undefined, cameraMode = 'follow') {
    if (worldPos) {
      playerWorldPos.copy(worldPos);
    }
    if (gridPos) {
      playerGridPos = { row: gridPos.row, col: gridPos.col };
    }
    if (nextVisibleCells !== undefined) {
      visibleCells = nextVisibleCells;
      if (fogOfWarEnabled && visibleCells) {
        recordVisibleCells(visibleCells);
      }
    }
    currentCameraMode = cameraMode;
    fogDirty = true;
  }

  function setGraphicsPreset(preset) {
    graphicsPreset = preset === 'low' ? 'low' : 'high';
    if (wallMesh) {
      wallMesh.castShadow = graphicsPreset === 'high';
    }
    // On Low preset keep 1 nearest wall torch light + player torch + portal light
    // so shader PointLight loop drops from 7 lights to 3 lights
    const activeTorchCount = graphicsPreset === 'high' ? TORCH_POOL_SIZE : 1;
    for (let i = 0; i < torchLights.length; i++) {
      torchLights[i].light.visible = i < activeTorchCount;
    }
  }
  function showHint(row, col) {
    hintGroup.position.set((col + 0.5) * CELL_SIZE, 0, (row + 0.5) * CELL_SIZE);
    hintGroup.visible = true;
  }

  function clearHint() {
    hintGroup.visible = false;
  }

  function syncShadowFrustum() {
    const dirLight = biomeManager.getDirLight();
    if (!dirLight || rows === 0 || cols === 0) return;

    const dirPos = activeCfg.dirPosition;
    const isOverview = currentCameraMode === 'overview' || currentCameraMode === 'flyover';
    const isLargeMaze = rows > 20 || cols > 20;
    const usePlayerCentered = isLargeMaze || !isOverview;
    const modeKey = usePlayerCentered ? (isOverview ? 'large-overview' : 'follow') : 'overview';

    if (!usePlayerCentered) {
      if (lastShadowMode === modeKey && lastShadowRows === rows && lastShadowCols === cols) {
        return;
      }
      const cx = cols * CELL_SIZE * 0.5;
      const cz = rows * CELL_SIZE * 0.5;
      const span = Math.max(rows, cols) * CELL_SIZE * 0.65;
      const far = 70;
      dirLight.target.position.set(cx, 0, cz);
      dirLight.position.set(cx + dirPos[0], dirPos[1] * 1.4, cz + dirPos[2]);
      dirLight.target.updateMatrixWorld();

      if (lastShadowSpan !== span || lastShadowFar !== far) {
        dirLight.shadow.camera.left = -span;
        dirLight.shadow.camera.right = span;
        dirLight.shadow.camera.top = span;
        dirLight.shadow.camera.bottom = -span;
        dirLight.shadow.camera.far = far;
        dirLight.shadow.camera.updateProjectionMatrix();
        lastShadowSpan = span;
        lastShadowFar = far;
      }

      lastShadowMode = modeKey;
      lastShadowRows = rows;
      lastShadowCols = cols;
      lastShadowX = cx;
      lastShadowZ = cz;
    } else {
      const movedX = Math.abs(playerWorldPos.x - lastShadowX);
      const movedZ = Math.abs(playerWorldPos.z - lastShadowZ);
      if (lastShadowMode === modeKey && movedX < 0.025 && movedZ < 0.025) {
        return;
      }
      const span = isLargeMaze && isOverview ? 32 : 18;
      const far = 56;
      dirLight.target.position.set(playerWorldPos.x, 0, playerWorldPos.z);
      dirLight.position.set(playerWorldPos.x + dirPos[0], dirPos[1], playerWorldPos.z + dirPos[2]);
      dirLight.target.updateMatrixWorld();

      if (lastShadowSpan !== span || lastShadowFar !== far) {
        dirLight.shadow.camera.left = -span;
        dirLight.shadow.camera.right = span;
        dirLight.shadow.camera.top = span;
        dirLight.shadow.camera.bottom = -span;
        dirLight.shadow.camera.far = far;
        dirLight.shadow.camera.updateProjectionMatrix();
        lastShadowSpan = span;
        lastShadowFar = far;
      }

      lastShadowMode = modeKey;
      lastShadowRows = rows;
      lastShadowCols = cols;
      lastShadowX = playerWorldPos.x;
      lastShadowZ = playerWorldPos.z;
    }
  }

  function getCellVisibilityTarget(r, c) {
    if (!fogOfWarEnabled) return 1.0;
    if (visibleCells && visibleCells[r] && visibleCells[r][c] !== undefined) {
      if (visibleCells[r][c]) return 1.0;
    } else {
      const d = Math.max(Math.abs(r - playerGridPos.row), Math.abs(c - playerGridPos.col));
      if (d <= fogRadius) return 1.0;
    }
    if (exploredCells.has(`${r},${c}`)) {
      return 0.28;
    }
    return 0.06;
  }

  function getPerimeterVisibilityTarget(r, c) {
    if (!fogOfWarEnabled) return 1.0;
    const clampedR = Math.max(0, Math.min(rows - 1, r));
    const clampedC = Math.max(0, Math.min(cols - 1, c));
    const d = Math.max(Math.abs(r - playerGridPos.row), Math.abs(c - playerGridPos.col));
    if (d <= fogRadius) return 1.0;
    if (exploredCells.has(`${clampedR},${clampedC}`)) return 0.25;
    return 0.06;
  }

  function updateFogVisuals(dt, elapsed) {
    if (!floorMesh || !wallMesh || !trimMesh) return;

    const alpha = Math.min(1, 1 - Math.exp(-8.5 * dt));

    // Smooth scene FogExp2 density without swallowing huge 100x100 overview mazes
    let targetDensity;
    if (currentCameraMode === 'overview' || currentCameraMode === 'flyover') {
      const mazeSpan = Math.max(30, Math.max(rows, cols) * CELL_SIZE);
      targetDensity = fogOfWarEnabled
        ? Math.min(0.011, 0.48 / mazeSpan)
        : Math.min(0.006, 0.36 / mazeSpan);
    } else {
      targetDensity = fogOfWarEnabled ? 0.044 : activeCfg.fogDensityNormal;
    }
    currentFogDensity += (targetDensity - currentFogDensity) * alpha;
    if (scene.fog) {
      scene.fog.density = currentFogDensity;
    }

    // Tighten or relax player torch light
    playerTorchLight.position.set(playerWorldPos.x, 1.9, playerWorldPos.z);
    const targetPlayerIntensity = fogOfWarEnabled ? 7.6 : 1.75;
    const targetPlayerDist = fogOfWarEnabled ? (fogRadius + 0.9) * CELL_SIZE : 8.5;
    playerTorchLight.intensity += (targetPlayerIntensity - playerTorchLight.intensity) * alpha;
    playerTorchLight.distance += (targetPlayerDist - playerTorchLight.distance) * alpha;

    // Exit portal visibility under Fog of War
    const exitVis = getCellVisibilityTarget(exitCell.row, exitCell.col);
    const portalBase = 4.6 + Math.sin(elapsed * 3.4) * 0.6;
    portalLight.intensity = fogOfWarEnabled ? portalBase * (exitVis > 0.5 ? 1.0 : 0.12) : portalBase;

    if (fogMaskMesh) {
      fogMaskMesh.visible = fogOfWarEnabled;
    }

    if (!fogDirty) return;
    if (!fogOfWarEnabled && allCellsCleanWhite) {
      fogDirty = false;
      return;
    }

    let anyStillChanging = false;
    let floorChanged = false;
    let wallsChanged = false;
    let flamesChanged = false;
    let allWhiteNow = !fogOfWarEnabled;

    for (let i = 0; i < perimeterCount; i++) {
      const { r, c } = perimeterCells[i];
      const target = getPerimeterVisibilityTarget(r, c);
      const cur = perimeterCellVis[i];
      const next = Math.abs(target - cur) < 0.004 ? target : cur + (target - cur) * alpha;
      if (next !== cur) {
        perimeterCellVis[i] = next;
        tempColor.setRGB(next, next, next);
        wallMesh.setColorAt(i, tempColor);
        trimMesh.setColorAt(i, tempColor);
        if (capMesh) capMesh.setColorAt(i, tempColor);
        wallsChanged = true;
      }
      if (Math.abs(target - next) >= 0.004) anyStillChanging = true;
      if (next < 0.999) allWhiteNow = false;
    }

    for (let r = 0; r < rows; r++) {
      const flippedRowOffset = (rows - 1 - r) * cols;
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const target = getCellVisibilityTarget(r, c);
        const cur = interiorCellVis[idx];
        const next = Math.abs(target - cur) < 0.004 ? target : cur + (target - cur) * alpha;
        if (next !== cur) {
          interiorCellVis[idx] = next;
          tempColor.setRGB(next, next, next);
          const slot = perimeterCount + idx;
          wallMesh.setColorAt(slot, tempColor);
          trimMesh.setColorAt(slot, tempColor);
          if (capMesh) capMesh.setColorAt(slot, tempColor);
          wallsChanged = true;

          if (fogMaskTex) {
            const pIdx = (flippedRowOffset + c) * 4;
            fogMaskData[pIdx + 3] = Math.max(0, Math.min(255, Math.round((1.0 - next) * 255)));
            floorChanged = true;
          }
        }
        if (Math.abs(target - next) >= 0.004) anyStillChanging = true;
        if (next < 0.999) allWhiteNow = false;
      }
    }

    if (flameMesh && torchMesh) {
      for (let i = 0; i < torchMounts.length; i++) {
        const m = torchMounts[i];
        const target = getCellVisibilityTarget(m.cellR, m.cellC);
        const cur = torchVis[i];
        const next = Math.abs(target - cur) < 0.004 ? target : cur + (target - cur) * alpha;
        if (next !== cur) {
          torchVis[i] = next;
          tempColor.setRGB(next, next, next);
          torchMesh.setColorAt(i, tempColor);
          flameMesh.setColorAt(i, tempColor);
          flamesChanged = true;
        }
        if (Math.abs(target - next) >= 0.004) anyStillChanging = true;
        if (next < 0.999) allWhiteNow = false;
      }
    }

    if (floorChanged && fogMaskTex) fogMaskTex.needsUpdate = true;
    if (wallsChanged) {
      if (wallMesh.instanceColor) wallMesh.instanceColor.needsUpdate = true;
      if (trimMesh.instanceColor) trimMesh.instanceColor.needsUpdate = true;
      if (capMesh && capMesh.instanceColor) capMesh.instanceColor.needsUpdate = true;
    }
    if (flamesChanged) {
      if (torchMesh.instanceColor) torchMesh.instanceColor.needsUpdate = true;
      if (flameMesh.instanceColor) flameMesh.instanceColor.needsUpdate = true;
    }

    allCellsCleanWhite = allWhiteNow && !anyStillChanging;
    fogDirty = anyStillChanging;
  }

  function updateTorchPool(dt, elapsed, torchLightMultiplier = 1.0) {
    if (torchMounts.length === 0) {
      for (let i = 0; i < torchLights.length; i++) {
        torchLights[i].light.intensity = 0;
      }
      return;
    }

    // Select the nearest TORCH_POOL_SIZE torches around the player (zero heap allocations)
    let foundCount = 0;
    for (let i = 0; i < torchMounts.length; i++) {
      const m = torchMounts[i];
      const dx = m.lightX - playerWorldPos.x;
      const dz = m.lightZ - playerWorldPos.z;
      const distSq = dx * dx + dz * dz;

      if (foundCount < TORCH_POOL_SIZE) {
        let pos = foundCount;
        while (pos > 0 && nearestDist[pos - 1] > distSq) {
          nearestDist[pos] = nearestDist[pos - 1];
          nearestIdx[pos] = nearestIdx[pos - 1];
          pos--;
        }
        nearestDist[pos] = distSq;
        nearestIdx[pos] = i;
        foundCount++;
      } else if (distSq < nearestDist[TORCH_POOL_SIZE - 1]) {
        let pos = TORCH_POOL_SIZE - 1;
        while (pos > 0 && nearestDist[pos - 1] > distSq) {
          nearestDist[pos] = nearestDist[pos - 1];
          nearestIdx[pos] = nearestIdx[pos - 1];
          pos--;
        }
        nearestDist[pos] = distSq;
        nearestIdx[pos] = i;
      }
    }

    const activePoolLimit = graphicsPreset === 'high' ? torchLights.length : 1;
    const maxRange = activeCfg.torchDistance + 3.5;
    for (let p = 0; p < torchLights.length; p++) {
      const poolItem = torchLights[p];
      if (p < activePoolLimit && p < foundCount) {
        const m = torchMounts[nearestIdx[p]];
        const dist = Math.sqrt(nearestDist[p]);
        const rangeFade = Math.max(0, Math.min(1, 1 - (dist - activeCfg.torchDistance * 0.75) / (maxRange - activeCfg.torchDistance * 0.75)));
        const fogMult = fogOfWarEnabled
          ? (getCellVisibilityTarget(m.cellR, m.cellC) > 0.5 ? 0.45 : 0)
          : 1.0;

        const flicker = Math.sin(elapsed * 7.5 + poolItem.seed) * 0.11 +
          Math.sin(elapsed * 13.7 + poolItem.seed * 1.9) * 0.07;
        const mult = activeCfg.id === 'dungeon' ? (1 + flicker) : (1 + flicker * 0.45);
        const targetInt = activeCfg.torchIntensity * mult * rangeFade * fogMult * torchLightMultiplier;

        poolItem.light.position.set(m.lightX, m.lightY, m.lightZ);
        poolItem.light.intensity = targetInt;
      } else {
        poolItem.light.intensity = 0;
      }
    }

    // Subtle flame flicker via direct Y-scale column write into instanceMatrix (High preset only)
    if (graphicsPreset === 'high' && flameMesh && torchMounts.length > 0) {
      const matArr = flameMesh.instanceMatrix.array;
      for (let i = 0; i < torchMounts.length; i++) {
        matArr[i * 16 + 5] = 1 + Math.sin(elapsed * 11 + torchMounts[i].seed) * 0.16;
      }
      flameMesh.instanceMatrix.needsUpdate = true;
    }
  }

  function updateWallAnimations(dt) {
    if (wallAnimations.size === 0 || !wallMesh || !trimMesh) return;

    const finished = [];
    for (const [idx, anim] of wallAnimations.entries()) {
      anim.progress = Math.min(1, anim.progress + dt / anim.duration);
      const eased = anim.hideOnEnd ? easeInOutQuad(anim.progress) : easeOutCubic(anim.progress);
      const yOffset = anim.fromY + (anim.toY - anim.fromY) * eased;
      wallYOffsets[idx] = yOffset;

      const slot = perimeterCount + idx;
      const cx = (anim.c + 0.5) * CELL_SIZE;
      const cz = (anim.r + 0.5) * CELL_SIZE;
      const hideNow = anim.hideOnEnd && anim.progress >= 1;
      setWallSlotTransform(slot, cx, cz, yOffset, hideNow);

      if (anim.progress >= 1) {
        finished.push(idx);
      }
    }

    for (const idx of finished) {
      wallAnimations.delete(idx);
    }

    wallMesh.instanceMatrix.needsUpdate = true;
    trimMesh.instanceMatrix.needsUpdate = true;
    if (capMesh) capMesh.instanceMatrix.needsUpdate = true;
  }

  function update(dt, elapsed, torchLightMultiplier = 1.0) {
    updateWallAnimations(dt);
    updateTorchPool(dt, elapsed, torchLightMultiplier);
    updateFogVisuals(dt, elapsed);
    syncShadowFrustum();

    // Rotate start rune rings
    startInner.rotation.z -= dt * 0.5;
    startOuter.rotation.z += dt * 0.22;

    // Pulse Hint Beacon
    if (hintGroup.visible) {
      const pulse = 1 + Math.sin(elapsed * 4.5) * 0.12;
      hintOuter.scale.set(pulse, 1, pulse);
      hintInner.rotation.z += dt * 1.4;
      hintBeacon.rotation.y += dt * 2.2;
      hintBeacon.position.y = 0.82 + Math.sin(elapsed * 3.8) * 0.12;
    }

    // Animate Exit Portal vortex
    portalDisc.rotation.z -= dt * 1.35;
    const pArr = swirlGeo.attributes.position.array;
    for (let i = 0; i < SWIRL_COUNT; i++) {
      const d = swirlData[i];
      d.angle += dt * d.speed;
      pArr[i * 3] = Math.cos(d.angle) * d.radius;
      pArr[i * 3 + 1] = portalCenterY + Math.sin(d.angle) * d.radius;
      pArr[i * 3 + 2] = -0.07 + Math.sin(elapsed * 2 + i) * 0.06;
    }
    swirlGeo.attributes.position.needsUpdate = true;
  }

  function getCellCenter(row, col, out = null) {
    const x = (col + 0.5) * CELL_SIZE;
    const z = (row + 0.5) * CELL_SIZE;
    if (out) {
      return out.set(x, 0, z);
    }
    return new THREE.Vector3(x, 0, z);
  }

  function getMazeMetrics() {
    return {
      rows,
      cols,
      cellSize: CELL_SIZE,
      wallHeight: WALL_HEIGHT,
      width: (cols + 2) * CELL_SIZE,
      depth: (rows + 2) * CELL_SIZE,
      centerX: cols * CELL_SIZE * 0.5,
      centerZ: rows * CELL_SIZE * 0.5,
      startCell: { ...startCell },
      exitCell: { ...exitCell }
    };
  }

  function isWallAt(row, col) {
    return isWallOrOut(row, col);
  }

  function dispose() {
    clearArchitecture();
    flameGeo.dispose();
    flameMat.dispose();
    torchMaterial.dispose();
    startOuterGeo.dispose();
    startInnerGeo.dispose();
    runeMat.dispose();
    hintOuterGeo.dispose();
    hintInnerGeo.dispose();
    hintBeaconGeo.dispose();
    hintRingMat.dispose();
    hintBeaconMat.dispose();
    portalBackGeo.dispose();
    portalBackMat.dispose();
    portalDiscGeo.dispose();
    portalDiscMat.dispose();
    portalRingGeo.dispose();
    portalRingMat.dispose();
    swirlGeo.dispose();
    swirlMat.dispose();
    portalDiscTex.dispose();
    swirlSprite.dispose();
  }

  return {
    rootGroup,
    buildMaze,
    updateGrid,
    applyBiome,
    setFogOfWar,
    setGraphicsPreset,
    updatePlayerContext,
    showHint,
    clearHint,
    update,
    getCellCenter,
    getMazeMetrics,
    isWallAt,
    hasTexturedWallCaps: () => Boolean(capMesh && capMesh.material && capMesh.material.map),
    dispose
  };
}
