import * as THREE from 'three';
import { clearGroupChildren } from './character.js';

function computeYaw(fromCell, toCell) {
  if (!fromCell || !toCell) return 0;
  const dc = toCell.col - fromCell.col;
  const dr = toCell.row - fromCell.row;
  if (dc === 0 && dr === 0) return 0;
  return Math.atan2(dc, dr);
}

function pickInitialYaw(mazeRenderer, cell) {
  if (!cell) return 0;
  if (!mazeRenderer.isWallAt(cell.row, cell.col + 1)) return Math.PI / 2;
  if (!mazeRenderer.isWallAt(cell.row + 1, cell.col)) return 0;
  if (!mazeRenderer.isWallAt(cell.row - 1, cell.col)) return Math.PI;
  if (!mazeRenderer.isWallAt(cell.row, cell.col - 1)) return -Math.PI / 2;
  return 0;
}

function createRunnerRing(hexColor) {
  const geo = new THREE.RingGeometry(0.42, 0.58, 28);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: hexColor,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.04;
  return { mesh, geo, mat };
}

/**
 * 3D BFS vs DFS Head-to-Head Race Controller.
 * Advances both search waves in lockstep, immediately launches each 3D runner onto its
 * solved path once its exploration completes, and keeps shared cells separated cleanly.
 */
export function createRaceController({
  api,
  mazeRenderer,
  pathVisualizer,
  playerController,
  characterManager,
  minimap,
  callbacks = {}
}) {
  const raceGroup = new THREE.Group();
  raceGroup.name = 'race-runners-group';
  mazeRenderer.rootGroup.add(raceGroup);

  const STEP_DURATION = 0.24; // seconds per cell at 1x
  const UP_AXIS = new THREE.Vector3(0, 1, 0);
  const BFS_OFFSET = -0.42;
  const DFS_OFFSET = 0.42;

  let active = false;
  let paused = false;
  let speed = 1;
  let raceToken = 0;
  let currentMaze = null;
  let raceData = null;

  let waveAccum = 0;
  let waveRate = 18;
  let activeStepDuration = STEP_DURATION;
  let lastTickAlgo = 'DFS';

  // Per-cell bitmask: 1 = bfs, 2 = dfs, 3 = both
  let visitedMask = new Uint8Array(0);
  let rows = 0;
  let cols = 0;

  let bfsRunner = null;
  let dfsRunner = null;

  const tempFromPos = new THREE.Vector3();
  const tempToPos = new THREE.Vector3();
  const targetQuat = new THREE.Quaternion();

  function createRunnerState(role, colorHex, offset) {
    return {
      role,
      colorHex,
      offset,
      hero: null,
      ring: null,
      visitedOrder: [],
      path: [],
      visitedIdx: 0,
      pathStep: 0,
      pathT: 0,
      status: 'Exploring', // 'Exploring' | 'Sprinting' | 'Finished'
      worldPos: new THREE.Vector3(),
      yaw: 0,
      floatRow: 0,
      floatCol: 0
    };
  }

  function disposeRunners() {
    raceToken++;
    for (const runner of [bfsRunner, dfsRunner]) {
      if (!runner) continue;
      if (runner.hero) {
        if (runner.hero.root.parent === raceGroup) {
          raceGroup.remove(runner.hero.root);
        }
        runner.hero.dispose();
      }
      if (runner.ring) {
        if (runner.ring.mesh.parent === raceGroup) {
          raceGroup.remove(runner.ring.mesh);
        }
        runner.ring.geo.dispose();
        runner.ring.mat.dispose();
      }
    }
    bfsRunner = null;
    dfsRunner = null;
    clearGroupChildren(raceGroup);
    raceGroup.visible = false;
  }

  function markVisitedCell(row, col, bit) {
    if (row < 0 || row >= rows || col < 0 || col >= cols) return;
    const idx = row * cols + col;
    const nextMask = visitedMask[idx] | bit;
    if (nextMask === visitedMask[idx]) return;
    visitedMask[idx] = nextMask;

    const layer = nextMask === 3 ? 'both' : nextMask === 1 ? 'bfs' : 'dfs';
    pathVisualizer.setVisitedTile(row, col, layer);
    minimap.updateState({ addVisitedTile: { row, col, layer } });
  }

  function positionRunnerAtCell(runner, cell, yaw) {
    if (!runner || !cell) return;
    mazeRenderer.getCellCenter(cell.row, cell.col, runner.worldPos);
    runner.worldPos.x += runner.offset;
    runner.worldPos.z += runner.offset;
    runner.floatRow = cell.row;
    runner.floatCol = cell.col;
    runner.yaw = yaw;

    if (runner.hero) {
      runner.hero.root.position.copy(runner.worldPos);
      targetQuat.setFromAxisAngle(UP_AXIS, yaw);
      runner.hero.root.quaternion.copy(targetQuat);
    }
    if (runner.ring) {
      runner.ring.mesh.position.set(runner.worldPos.x, 0.04, runner.worldPos.z);
    }
  }

  function getSnapshot() {
    const makeRunnerSnap = (r) => {
      if (!r) {
        return {
          status: 'Idle',
          visitedCount: 0,
          totalVisited: 0,
          currentStep: 0,
          totalSteps: 0
        };
      }
      const totalSteps = Math.max(0, r.path.length - 1);
      const currentStep = r.status === 'Exploring'
        ? 0
        : r.status === 'Finished'
          ? totalSteps
          : Math.min(totalSteps, r.pathStep + 1);
      return {
        status: r.status,
        visitedCount: r.visitedIdx,
        totalVisited: r.visitedOrder.length,
        currentStep,
        totalSteps
      };
    };

    const complete = Boolean(
      bfsRunner && dfsRunner &&
      bfsRunner.status === 'Finished' &&
      dfsRunner.status === 'Finished'
    );

    return {
      active,
      paused,
      speed,
      complete,
      bfs: makeRunnerSnap(bfsRunner),
      dfs: makeRunnerSnap(dfsRunner),
      shortestPathCount: raceData?.shortestPathCount ?? 0,
      raceData
    };
  }

  function emitStateChange() {
    if (callbacks.onStateChange) {
      callbacks.onStateChange(getSnapshot());
    }
  }

  function syncMinimapPathsAndActors() {
    const paths = [];
    if (bfsRunner && bfsRunner.status !== 'Exploring' && bfsRunner.path.length > 1) {
      paths.push({ cells: bfsRunner.path, color: '#7C9CBF', widthScale: 0.16 });
    }
    if (dfsRunner && dfsRunner.status !== 'Exploring' && dfsRunner.path.length > 1) {
      paths.push({ cells: dfsRunner.path, color: '#C08A72', widthScale: 0.16, dashed: true });
    }

    const actors = [];
    if (bfsRunner) {
      actors.push({
        row: bfsRunner.floatRow,
        col: bfsRunner.floatCol,
        yaw: bfsRunner.yaw,
        color: '#7C9CBF'
      });
    }
    if (dfsRunner) {
      actors.push({
        row: dfsRunner.floatRow,
        col: dfsRunner.floatCol,
        yaw: dfsRunner.yaw,
        color: '#C08A72'
      });
    }

    minimap.updateState({ paths, actors });
  }

  function beginRunnerSprint(runner) {
    if (runner.path.length < 2) {
      runner.status = 'Finished';
      if (runner.hero) runner.hero.play('victory', 0.16);
      return;
    }

    runner.status = 'Sprinting';
    runner.pathStep = 0;
    runner.pathT = 0;
    pathVisualizer.setPathCells(runner.path, runner.role);

    const yaw = computeYaw(runner.path[0], runner.path[1]);
    positionRunnerAtCell(runner, runner.path[0], yaw);
    if (runner.hero) {
      runner.hero.play('run', 0.14);
    }
  }

  function resetRaceTimeline({ snapCamera = true } = {}) {
    if (!currentMaze || !bfsRunner || !dfsRunner) return;

    visitedMask.fill(0);
    pathVisualizer.initForMaze(currentMaze);
    pathVisualizer.clearAll();

    waveAccum = 0;
    paused = false;

    const startCell = currentMaze.start || { row: 0, col: 0 };
    const defaultYaw = pickInitialYaw(mazeRenderer, startCell);

    for (const runner of [bfsRunner, dfsRunner]) {
      runner.visitedIdx = 0;
      runner.pathStep = 0;
      runner.pathT = 0;
      runner.status = 'Exploring';
      const firstYaw = runner.path.length >= 2 ? computeYaw(runner.path[0], runner.path[1]) : defaultYaw;
      positionRunnerAtCell(runner, runner.path[0] || startCell, firstYaw);
      if (runner.hero) {
        runner.hero.play('idle', 0.1, true);
      }
    }

    playerController.heroGroup.visible = false;
    playerController.setExternalMode(true);
    if (snapCamera) {
      playerController.setCameraMode('overview');
    }
    playerController.syncExternalPose({
      worldPos: bfsRunner.worldPos,
      cell: startCell,
      yaw: bfsRunner.yaw,
      snapCamera
    });

    minimap.resetSession({
      maze: currentMaze,
      playerPos: startCell,
      fogOfWar: false
    });
    syncMinimapPathsAndActors();
    minimap.render(0);

    if (bfsRunner.visitedOrder.length === 0) beginRunnerSprint(bfsRunner);
    if (dfsRunner.visitedOrder.length === 0) beginRunnerSprint(dfsRunner);

    emitStateChange();
  }

  async function startRace({ maze, heroId = 'knight', raceData: prefetchedData = null }) {
    stop();

    const token = ++raceToken;
    const bfsHeroId = heroId || 'knight';
    const dfsHeroId = bfsHeroId === 'knight' ? 'ranger' : 'knight';

    // Load both 3D runners simultaneously (and fetch /api/race if not already prefetched)
    const [data, bfsHero, dfsHero] = await Promise.all([
      prefetchedData ? Promise.resolve(prefetchedData) : api.raceMaze(),
      characterManager.createHero(bfsHeroId, '#7C9CBF'),
      characterManager.createHero(dfsHeroId, '#C08A72')
    ]);

    if (token !== raceToken) {
      bfsHero.dispose();
      dfsHero.dispose();
      return null;
    }

    active = true;
    currentMaze = maze;
    raceData = data || {};
    rows = Math.max(1, Number(maze?.rows) || 10);
    cols = Math.max(1, Number(maze?.cols) || 10);
    visitedMask = new Uint8Array(rows * cols);

    bfsRunner = createRunnerState('bfs', '#7C9CBF', BFS_OFFSET);
    bfsRunner.hero = bfsHero;
    bfsRunner.ring = createRunnerRing(0x7C9CBF);
    bfsRunner.visitedOrder = Array.isArray(raceData.bfs?.visitedOrder) ? raceData.bfs.visitedOrder : [];
    bfsRunner.path = Array.isArray(raceData.bfs?.path) ? raceData.bfs.path : [];

    dfsRunner = createRunnerState('dfs', '#C08A72', DFS_OFFSET);
    dfsRunner.hero = dfsHero;
    dfsRunner.ring = createRunnerRing(0xC08A72);
    dfsRunner.visitedOrder = Array.isArray(raceData.dfs?.visitedOrder) ? raceData.dfs.visitedOrder : [];
    dfsRunner.path = Array.isArray(raceData.dfs?.path) ? raceData.dfs.path : [];

    const maxVisited = Math.max(bfsRunner.visitedOrder.length, dfsRunner.visitedOrder.length, 1);
    waveRate = Math.max(10, maxVisited / 3.8);
    const maxPathSteps = Math.max(bfsRunner.path.length - 1, dfsRunner.path.length - 1, 1);
    activeStepDuration = maxPathSteps > 80 ? Math.max(0.012, Math.min(STEP_DURATION, 15.0 / maxPathSteps)) : STEP_DURATION;

    raceGroup.add(bfsRunner.hero.root, bfsRunner.ring.mesh, dfsRunner.hero.root, dfsRunner.ring.mesh);
    raceGroup.visible = true;

    resetRaceTimeline({ snapCamera: true });
    return getSnapshot();
  }

  function advanceRunnerSprint(runner, deltaSteps, dt) {
    if (!runner || runner.status !== 'Sprinting') return false;
    let changed = false;
    runner.pathT += deltaSteps;

    while (runner.pathT >= 1 && runner.pathStep < runner.path.length - 1) {
      runner.pathStep++;
      changed = true;
      if (runner.pathStep >= runner.path.length - 1) {
        runner.pathT = 0;
        runner.status = 'Finished';
        const endCell = runner.path[runner.path.length - 1];
        const prevCell = runner.path[runner.path.length - 2] || endCell;
        const yaw = computeYaw(prevCell, endCell);
        positionRunnerAtCell(runner, endCell, yaw);
        if (runner.hero) {
          runner.hero.play('victory', 0.18);
        }
        return true;
      }
      runner.pathT -= 1;
    }

    const from = runner.path[runner.pathStep];
    const to = runner.path[runner.pathStep + 1];
    mazeRenderer.getCellCenter(from.row, from.col, tempFromPos);
    mazeRenderer.getCellCenter(to.row, to.col, tempToPos);
    runner.worldPos.lerpVectors(tempFromPos, tempToPos, runner.pathT);
    runner.worldPos.x += runner.offset;
    runner.worldPos.z += runner.offset;
    runner.floatRow = from.row + (to.row - from.row) * runner.pathT;
    runner.floatCol = from.col + (to.col - from.col) * runner.pathT;
    runner.yaw = computeYaw(from, to);

    if (runner.hero) {
      runner.hero.root.position.copy(runner.worldPos);
      targetQuat.setFromAxisAngle(UP_AXIS, runner.yaw);
      runner.hero.root.quaternion.slerp(targetQuat, 1 - Math.exp(-16 * dt));
    }
    if (runner.ring) {
      runner.ring.mesh.position.set(runner.worldPos.x, 0.04, runner.worldPos.z);
    }
    return changed;
  }

  function skipToResult() {
    if (!active || !bfsRunner || !dfsRunner) return;

    while (bfsRunner.visitedIdx < bfsRunner.visitedOrder.length) {
      const cell = bfsRunner.visitedOrder[bfsRunner.visitedIdx++];
      markVisitedCell(cell.row, cell.col, 1);
    }
    while (dfsRunner.visitedIdx < dfsRunner.visitedOrder.length) {
      const cell = dfsRunner.visitedOrder[dfsRunner.visitedIdx++];
      markVisitedCell(cell.row, cell.col, 2);
    }

    for (const runner of [bfsRunner, dfsRunner]) {
      if (runner.path.length > 0) {
        pathVisualizer.setPathCells(runner.path, runner.role);
        runner.pathStep = Math.max(0, runner.path.length - 1);
        runner.pathT = 0;
        const endCell = runner.path[runner.path.length - 1];
        const prevCell = runner.path.length >= 2 ? runner.path[runner.path.length - 2] : endCell;
        positionRunnerAtCell(runner, endCell, computeYaw(prevCell, endCell));
      }
      runner.status = 'Finished';
      if (runner.hero) {
        runner.hero.play('victory', 0.14, true);
      }
    }

    syncMinimapPathsAndActors();
    minimap.render(0);
    emitStateChange();
    if (callbacks.onSkipToResult) {
      callbacks.onSkipToResult(getSnapshot());
    }
  }

  function setPaused(nextPaused) {
    if (!active) return;
    paused = Boolean(nextPaused);
    for (const runner of [bfsRunner, dfsRunner]) {
      if (runner && runner.hero && runner.status === 'Sprinting') {
        runner.hero.play(paused ? 'idle' : 'run', 0.14);
      }
    }
    emitStateChange();
  }

  function togglePaused() {
    setPaused(!paused);
    return paused;
  }

  function setSpeed(nextSpeed) {
    const val = Number(nextSpeed);
    if (val === 0.5 || val === 1 || val === 2 || val === 4) {
      speed = val;
      emitStateChange();
    }
    return speed;
  }

  function restart() {
    if (!active) return;
    resetRaceTimeline({ snapCamera: false });
  }

  function stop() {
    active = false;
    paused = false;
    currentMaze = null;
    raceData = null;
    disposeRunners();
    playerController.heroGroup.visible = true;
    playerController.setExternalMode(false);
  }

  function update(dt, elapsed) {
    if (!active || !bfsRunner || !dfsRunner) return;

    if (bfsRunner.hero) bfsRunner.hero.update(dt);
    if (dfsRunner.hero) dfsRunner.hero.update(dt);

    const bothFinished = bfsRunner.status === 'Finished' && dfsRunner.status === 'Finished';
    if (paused || bothFinished) {
      minimap.render(elapsed);
      return;
    }

    let stateChanged = false;

    // 1. Lockstep exploration wave ticks
    const anyExploring = bfsRunner.status === 'Exploring' || dfsRunner.status === 'Exploring';
    if (anyExploring) {
      waveAccum += dt * speed * waveRate;
      let bfsAdvanced = false;
      let dfsAdvanced = false;
      while (waveAccum >= 1 && (bfsRunner.status === 'Exploring' || dfsRunner.status === 'Exploring')) {
        waveAccum -= 1;

        if (bfsRunner.status === 'Exploring') {
          if (bfsRunner.visitedIdx < bfsRunner.visitedOrder.length) {
            const cell = bfsRunner.visitedOrder[bfsRunner.visitedIdx++];
            markVisitedCell(cell.row, cell.col, 1);
            bfsAdvanced = true;
            stateChanged = true;
          }
          if (bfsRunner.visitedIdx >= bfsRunner.visitedOrder.length) {
            beginRunnerSprint(bfsRunner);
            stateChanged = true;
          }
        }

        if (dfsRunner.status === 'Exploring') {
          if (dfsRunner.visitedIdx < dfsRunner.visitedOrder.length) {
            const cell = dfsRunner.visitedOrder[dfsRunner.visitedIdx++];
            markVisitedCell(cell.row, cell.col, 2);
            dfsAdvanced = true;
            stateChanged = true;
          }
          if (dfsRunner.visitedIdx >= dfsRunner.visitedOrder.length) {
            beginRunnerSprint(dfsRunner);
            stateChanged = true;
          }
        }
      }

      if ((bfsAdvanced || dfsAdvanced) && callbacks.onSearchTick) {
        let tickAlgo = 'BFS';
        if (bfsAdvanced && dfsAdvanced) {
          tickAlgo = lastTickAlgo === 'BFS' ? 'DFS' : 'BFS';
        } else if (dfsAdvanced) {
          tickAlgo = 'DFS';
        }
        lastTickAlgo = tickAlgo;
        callbacks.onSearchTick(tickAlgo);
      }
    }

    // 2. Independent head-to-head sprints along solved paths
    const deltaSteps = (dt * speed) / activeStepDuration;
    if (advanceRunnerSprint(bfsRunner, deltaSteps, dt)) {
      stateChanged = true;
    }
    if (advanceRunnerSprint(dfsRunner, deltaSteps, dt)) {
      stateChanged = true;
    }

    // Sync follow target to BFS runner
    const bfsCell = bfsRunner.path[Math.min(bfsRunner.path.length - 1, bfsRunner.pathStep)] || currentMaze.start;
    playerController.syncExternalPose({
      worldPos: bfsRunner.worldPos,
      cell: bfsCell,
      yaw: bfsRunner.yaw
    });

    syncMinimapPathsAndActors();
    minimap.render(elapsed);

    if (stateChanged) {
      emitStateChange();
    }

    if (bfsRunner.status === 'Finished' && dfsRunner.status === 'Finished') {
      if (callbacks.onComplete) {
        callbacks.onComplete(getSnapshot());
      }
    }
  }

  function dispose() {
    stop();
    if (raceGroup.parent) {
      raceGroup.parent.remove(raceGroup);
    }
  }

  return {
    startRace,
    skipToResult,
    setPaused,
    togglePaused,
    setSpeed,
    restart,
    stop,
    update,
    dispose,
    isActive: () => active,
    getSnapshot
  };
}
