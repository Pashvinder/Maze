import * as THREE from 'three';
import { clearGroupChildren } from './character.js';
import { CELL_SIZE } from './mazeRenderer.js';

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

function createFootRing(hexColor) {
  const geo = new THREE.RingGeometry(0.46, 0.62, 28);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: hexColor,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.04;
  return { mesh, geo, mat };
}

/**
 * Unified 3D Playback Controller for:
 *  - Auto Solve (BFS / DFS): Animated Search Wave -> Illuminated Path -> 3D Hero Run
 *  - Ghost Replay: Translucent Player Ghost (+ optional Optimal BFS Ghost race)
 */
export function createPlaybackController({
  mazeRenderer,
  pathVisualizer,
  playerController,
  characterManager,
  minimap,
  callbacks = {}
}) {
  const replayGroup = new THREE.Group();
  replayGroup.name = 'playback-ghost-group';
  mazeRenderer.rootGroup.add(replayGroup);

  const STEP_DURATION = 0.28; // seconds per cell at 1x
  const UP_AXIS = new THREE.Vector3(0, 1, 0);

  let active = false;
  let mode = null; // 'solve' | 'replay'
  let phase = 'idle'; // 'exploring' | 'traversing' | 'replaying' | 'complete'
  let paused = false;
  let speed = 1;
  let currentMaze = null;

  // Auto Solve state
  let algo = 'BFS';
  let algoLayer = 'bfs';
  let solveData = null;
  let visitedOrder = [];
  let solvePath = [];
  let directions = [];
  let visitedIndex = 0;
  let waveAccum = 0;
  let waveRate = 16;
  let activeStepDuration = STEP_DURATION;
  let stepIndex = 0;
  let stepT = 0;

  // Ghost Replay state
  let replayToken = 0;
  let replayHeroId = 'knight';
  let moveHistory = [];
  let optimalPath = [];
  let showOptimalGhost = false;
  let playerGhost = null;
  let playerGhostRing = null;
  let optimalGhost = null;
  let optimalGhostRing = null;
  let replayPlayerStep = 0;
  let replayPlayerT = 0;
  let replayPlayerDone = false;
  let replayOptStep = 0;
  let replayOptT = 0;
  let replayOptDone = false;
  let replayPlayerYaw = 0;
  let replayOptYaw = 0;
  let replayElapsedSteps = 0;
  let replayStepDuration = STEP_DURATION;

  const tempWorldPos = new THREE.Vector3();
  const tempFromPos = new THREE.Vector3();
  const tempToPos = new THREE.Vector3();
  const tempQuat = new THREE.Quaternion();
  const playerGhostWorld = new THREE.Vector3();
  const optimalGhostWorld = new THREE.Vector3();

  function clearGhosts() {
    replayToken++;
    if (playerGhost) {
      if (playerGhost.root.parent === replayGroup) {
        replayGroup.remove(playerGhost.root);
      }
      playerGhost.dispose();
      playerGhost = null;
    }
    if (playerGhostRing) {
      if (playerGhostRing.mesh.parent) {
        playerGhostRing.mesh.parent.remove(playerGhostRing.mesh);
      }
      playerGhostRing.geo.dispose();
      playerGhostRing.mat.dispose();
      playerGhostRing = null;
    }
    if (optimalGhost) {
      if (optimalGhost.root.parent === replayGroup) {
        replayGroup.remove(optimalGhost.root);
      }
      optimalGhost.dispose();
      optimalGhost = null;
    }
    if (optimalGhostRing) {
      if (optimalGhostRing.mesh.parent) {
        optimalGhostRing.mesh.parent.remove(optimalGhostRing.mesh);
      }
      optimalGhostRing.geo.dispose();
      optimalGhostRing.mat.dispose();
      optimalGhostRing = null;
    }
    clearGroupChildren(replayGroup);
    replayGroup.visible = false;
  }

  function getSnapshot() {
    if (mode === 'solve') {
      const totalSteps = directions.length > 0 ? directions.length : Math.max(0, solvePath.length - 1);
      const currentMoveCount = phase === 'exploring'
        ? 0
        : phase === 'complete'
          ? totalSteps
          : Math.min(totalSteps, stepIndex + 1);
      const activeDirectionIndex = phase === 'traversing' && stepIndex < totalSteps
        ? stepIndex
        : -1;

      return {
        active,
        mode,
        algo,
        phase,
        paused,
        speed,
        visitedCount: visitedIndex,
        totalVisited: visitedOrder.length,
        currentStep: currentMoveCount,
        totalSteps,
        activeDirectionIndex,
        directions,
        solveData
      };
    }

    if (mode === 'replay') {
      const totalPlayerSteps = Math.max(0, moveHistory.length - 1);
      const totalOptimalSteps = Math.max(0, optimalPath.length - 1);
      const curPlayerStep = phase === 'complete' || replayPlayerDone
        ? totalPlayerSteps
        : Math.min(totalPlayerSteps, replayPlayerStep);
      const curOptStep = replayOptDone
        ? totalOptimalSteps
        : Math.min(totalOptimalSteps, replayOptStep);

      return {
        active,
        mode,
        phase,
        paused,
        speed,
        showOptimalGhost,
        playerStep: curPlayerStep,
        totalPlayerSteps,
        optimalStep: curOptStep,
        totalOptimalSteps,
        playerDone: replayPlayerDone,
        optimalDone: replayOptDone
      };
    }

    return { active: false, mode: null, phase: 'idle', paused: false, speed };
  }

  function emitStateChange() {
    if (callbacks.onStateChange) {
      callbacks.onStateChange(getSnapshot());
    }
  }

  function syncReplayActorToPath(actor, ring, pathArr, idx, t, yaw, outWorld, hasOffset, offsetDir) {
    if (!actor || !pathArr || pathArr.length === 0) {
      return { row: 0, col: 0, yaw };
    }
    const clampedIdx = Math.max(0, Math.min(pathArr.length - 1, idx));
    const cur = pathArr[clampedIdx];
    let nextYaw = yaw;

    if (clampedIdx + 1 < pathArr.length && t > 0) {
      const nxt = pathArr[clampedIdx + 1];
      mazeRenderer.getCellCenter(cur.row, cur.col, tempFromPos);
      mazeRenderer.getCellCenter(nxt.row, nxt.col, tempToPos);
      outWorld.lerpVectors(tempFromPos, tempToPos, t);
      nextYaw = computeYaw(cur, nxt);
    } else {
      mazeRenderer.getCellCenter(cur.row, cur.col, outWorld);
      if (clampedIdx + 1 < pathArr.length) {
        nextYaw = computeYaw(cur, pathArr[clampedIdx + 1]);
      }
    }

    if (hasOffset) {
      outWorld.x += offsetDir * 0.34;
      outWorld.z += offsetDir * 0.34;
    }

    actor.root.position.copy(outWorld);
    if (ring) {
      ring.mesh.position.set(outWorld.x, 0.04, outWorld.z);
    }
    tempQuat.setFromAxisAngle(UP_AXIS, nextYaw);
    actor.root.quaternion.copy(tempQuat);

    return {
      row: cur.row + (clampedIdx + 1 < pathArr.length ? (pathArr[clampedIdx + 1].row - cur.row) * t : 0),
      col: cur.col + (clampedIdx + 1 < pathArr.length ? (pathArr[clampedIdx + 1].col - cur.col) * t : 0),
      yaw: nextYaw
    };
  }

  function updateReplayMinimap(playerFloat, optFloat) {
    const actors = [];
    if (playerFloat) {
      actors.push({
        row: playerFloat.row,
        col: playerFloat.col,
        yaw: playerFloat.yaw,
        color: '#E8E6E1'
      });
    }
    if (showOptimalGhost && optFloat) {
      actors.push({
        row: optFloat.row,
        col: optFloat.col,
        yaw: optFloat.yaw,
        color: '#7C9CBF'
      });
    }

    const paths = [];
    if (showOptimalGhost && optimalPath.length > 1) {
      const optEnd = replayOptDone ? optimalPath.length : Math.min(optimalPath.length, replayOptStep + 2);
      paths.push({
        cells: optimalPath.slice(0, optEnd),
        color: '#7C9CBF',
        widthScale: 0.16
      });
    }
    if (moveHistory.length > 1) {
      const pEnd = replayPlayerDone ? moveHistory.length : Math.min(moveHistory.length, replayPlayerStep + 2);
      paths.push({
        cells: moveHistory.slice(0, pEnd),
        color: '#C08A72',
        widthScale: 0.16,
        dashed: true
      });
    }

    minimap.updateState({ paths, actors });
  }

  function resetSolveVisuals({ snapCamera = true } = {}) {
    pathVisualizer.initForMaze(currentMaze);
    pathVisualizer.clearAll();

    visitedIndex = 0;
    waveAccum = 0;
    stepIndex = 0;
    stepT = 0;
    paused = false;

    const startCell = solvePath[0] || currentMaze.start || { row: 0, col: 0 };
    const initialYaw = solvePath.length >= 2
      ? computeYaw(solvePath[0], solvePath[1])
      : pickInitialYaw(mazeRenderer, startCell);

    mazeRenderer.getCellCenter(startCell.row, startCell.col, tempWorldPos);
    playerController.heroGroup.visible = true;
    playerController.setExternalMode(true);
    if (snapCamera) {
      playerController.setCameraMode('overview');
    }
    playerController.syncExternalPose({
      worldPos: tempWorldPos,
      cell: startCell,
      yaw: initialYaw,
      animState: 'idle',
      snapCamera
    });

    minimap.resetSession({
      maze: currentMaze,
      playerPos: startCell,
      fogOfWar: false
    });
    minimap.updateState({
      actors: [{ row: startCell.row, col: startCell.col, yaw: initialYaw, color: '#E8E6E1' }]
    });
    minimap.render(0);

    if (visitedOrder.length === 0) {
      enterSolveTraversing();
    } else {
      phase = 'exploring';
      emitStateChange();
    }
  }

  function enterSolveTraversing() {
    phase = 'traversing';
    stepIndex = 0;
    stepT = 0;

    if (solvePath.length > 0) {
      pathVisualizer.setPathCells(solvePath, algoLayer);
      minimap.updateState({
        paths: [{
          cells: solvePath,
          color: algoLayer === 'dfs' ? '#C08A72' : '#7C9CBF'
        }]
      });
    }

    if (solvePath.length < 2) {
      finishAutoSolve();
      return;
    }

    const yaw = computeYaw(solvePath[0], solvePath[1]);
    mazeRenderer.getCellCenter(solvePath[0].row, solvePath[0].col, tempWorldPos);
    playerController.syncExternalPose({
      worldPos: tempWorldPos,
      cell: solvePath[0],
      yaw,
      animState: 'run'
    });
    emitStateChange();
  }

  function finishAutoSolve({ skipped = false } = {}) {
    phase = 'complete';
    const endCell = solvePath.length > 0
      ? solvePath[solvePath.length - 1]
      : (currentMaze.end || { row: 0, col: 0 });
    const prevCell = solvePath.length >= 2 ? solvePath[solvePath.length - 2] : endCell;
    const endYaw = solvePath.length >= 2 ? computeYaw(prevCell, endCell) : pickInitialYaw(mazeRenderer, endCell);

    mazeRenderer.getCellCenter(endCell.row, endCell.col, tempWorldPos);
    playerController.syncExternalPose({
      worldPos: tempWorldPos,
      cell: endCell,
      yaw: endYaw,
      animState: 'victory'
    });
    minimap.updateState({
      actors: [{ row: endCell.row, col: endCell.col, yaw: endYaw, color: '#E8E6E1' }]
    });
    minimap.render(0);
    emitStateChange();

    if (skipped && callbacks.onSkipToResult) {
      callbacks.onSkipToResult(getSnapshot());
    } else if (!skipped && callbacks.onComplete) {
      callbacks.onComplete(getSnapshot());
    }
  }

  function startAutoSolve({ maze, algo: targetAlgo = 'BFS', solveData: data }) {
    stop();
    clearGhosts();

    active = true;
    mode = 'solve';
    currentMaze = maze;
    algo = String(targetAlgo || 'BFS').toUpperCase() === 'DFS' ? 'DFS' : 'BFS';
    algoLayer = algo === 'DFS' ? 'dfs' : 'bfs';
    solveData = data || {};
    const result = solveData.result || {};
    visitedOrder = Array.isArray(result.visitedOrder) ? result.visitedOrder : [];
    solvePath = Array.isArray(result.path) ? result.path : [];
    directions = Array.isArray(result.directions) ? result.directions : [];
    waveRate = Math.max(10, visitedOrder.length / 3.8);
    const pathSteps = Math.max(1, solvePath.length - 1);
    activeStepDuration = pathSteps > 80 ? Math.max(0.015, Math.min(STEP_DURATION, 15.0 / pathSteps)) : STEP_DURATION;

    resetSolveVisuals({ snapCamera: true });
    return getSnapshot();
  }

  function skipToResult() {
    if (!active || mode !== 'solve') return;

    while (visitedIndex < visitedOrder.length) {
      const cell = visitedOrder[visitedIndex++];
      pathVisualizer.setVisitedTile(cell.row, cell.col, algoLayer);
      minimap.updateState({ addVisitedTile: { row: cell.row, col: cell.col, layer: algoLayer } });
    }
    if (solvePath.length > 0) {
      pathVisualizer.setPathCells(solvePath, algoLayer);
      minimap.updateState({
        paths: [{
          cells: solvePath,
          color: algoLayer === 'dfs' ? '#C08A72' : '#7C9CBF'
        }]
      });
    }

    finishAutoSolve({ skipped: true });
  }

  function syncReplayStateFromSteps({ snapCamera = false } = {}) {
    pathVisualizer.clearAll();
    const hasOffset = showOptimalGhost && optimalPath.length > 1;

    if (moveHistory.length > 0) {
      const pCount = replayPlayerDone ? moveHistory.length : Math.min(moveHistory.length, replayPlayerStep + 1);
      pathVisualizer.setPathCells(moveHistory.slice(0, pCount), 'player');
    }
    if (hasOffset) {
      const oCount = replayOptDone ? optimalPath.length : Math.min(optimalPath.length, replayOptStep + 1);
      pathVisualizer.setPathCells(optimalPath.slice(0, oCount), 'optimal');
    }

    const pFloat = syncReplayActorToPath(
      playerGhost,
      playerGhostRing,
      moveHistory,
      replayPlayerStep,
      replayPlayerDone ? 0 : replayPlayerT,
      replayPlayerYaw,
      playerGhostWorld,
      hasOffset,
      1
    );
    replayPlayerYaw = pFloat.yaw;

    let oFloat = null;
    if (optimalGhost) {
      optimalGhost.root.visible = showOptimalGhost;
      if (optimalGhostRing) optimalGhostRing.mesh.visible = showOptimalGhost;
      if (showOptimalGhost) {
        oFloat = syncReplayActorToPath(
          optimalGhost,
          optimalGhostRing,
          optimalPath,
          replayOptStep,
          replayOptDone ? 0 : replayOptT,
          replayOptYaw,
          optimalGhostWorld,
          hasOffset,
          -1
        );
        replayOptYaw = oFloat.yaw;
      }
    }

    const pCell = moveHistory[Math.min(moveHistory.length - 1, replayPlayerStep)] || currentMaze.start;
    playerController.syncExternalPose({
      worldPos: playerGhostWorld,
      cell: pCell,
      yaw: replayPlayerYaw,
      snapCamera
    });

    if (playerGhost) {
      playerGhost.play(replayPlayerDone ? 'victory' : (paused ? 'idle' : 'run'), 0.14);
    }
    if (optimalGhost && showOptimalGhost) {
      optimalGhost.play(replayOptDone ? 'victory' : (paused ? 'idle' : 'run'), 0.14);
    }

    updateReplayMinimap(pFloat, oFloat);
    minimap.render(0);
  }

  function resetReplayTimeline({ snapCamera = false } = {}) {
    replayElapsedSteps = 0;
    replayPlayerStep = 0;
    replayPlayerT = 0;
    replayPlayerDone = moveHistory.length < 2;
    replayOptStep = 0;
    replayOptT = 0;
    replayOptDone = optimalPath.length < 2;
    replayPlayerYaw = moveHistory.length >= 2 ? computeYaw(moveHistory[0], moveHistory[1]) : 0;
    replayOptYaw = optimalPath.length >= 2 ? computeYaw(optimalPath[0], optimalPath[1]) : 0;
    paused = false;
    phase = replayPlayerDone && (!showOptimalGhost || replayOptDone) ? 'complete' : 'replaying';

    syncReplayStateFromSteps({ snapCamera });
    emitStateChange();
  }

  async function ensureOptimalGhostLoaded() {
    if (optimalGhost || !currentMaze) return;
    const token = replayToken;
    const ghost = await characterManager.createHero(replayHeroId, null, {
      ghost: {
        color: 0xdce7f5,
        emissive: 0x7C9CBF,
        emissiveIntensity: 1.0,
        opacity: 0.56
      }
    });
    if (token !== replayToken || !active || mode !== 'replay') {
      ghost.dispose();
      return;
    }
    optimalGhost = ghost;
    optimalGhostRing = createFootRing(0x7C9CBF);
    replayGroup.add(optimalGhost.root, optimalGhostRing.mesh);
  }

  async function startGhostReplay({
    maze,
    moveHistory: history,
    optimalPath: optPath = [],
    heroId = 'knight',
    showOptimal = false
  }) {
    stop();
    clearGhosts();

    const token = ++replayToken;
    active = true;
    mode = 'replay';
    currentMaze = maze;
    replayHeroId = heroId || 'knight';
    moveHistory = Array.isArray(history) ? history.slice() : [];
    optimalPath = Array.isArray(optPath) ? optPath.slice() : [];
    const maxReplayLen = Math.max(moveHistory.length - 1, optimalPath.length - 1, 1);
    replayStepDuration = maxReplayLen > 80 ? Math.max(0.015, Math.min(STEP_DURATION, 15.0 / maxReplayLen)) : STEP_DURATION;
    showOptimalGhost = Boolean(showOptimal);
    if (speed < 1) speed = 1;

    pathVisualizer.initForMaze(maze);
    pathVisualizer.clearAll();

    playerController.heroGroup.visible = false;
    playerController.setExternalMode(true);
    playerController.setCameraMode('follow');

    const startCell = moveHistory[0] || maze.start || { row: 0, col: 0 };
    minimap.resetSession({
      maze,
      playerPos: startCell,
      fogOfWar: false
    });

    const ghost = await characterManager.createHero(replayHeroId, null, {
      ghost: {
        color: 0xf0e4dd,
        emissive: 0xC08A72,
        emissiveIntensity: 0.95,
        opacity: 0.60
      }
    });
    if (token !== replayToken || !active || mode !== 'replay') {
      ghost.dispose();
      return getSnapshot();
    }

    playerGhost = ghost;
    playerGhostRing = createFootRing(0xE8E6E1);
    replayGroup.add(playerGhost.root, playerGhostRing.mesh);
    replayGroup.visible = true;

    if (showOptimalGhost) {
      await ensureOptimalGhostLoaded();
      if (token !== replayToken || !active || mode !== 'replay') {
        return getSnapshot();
      }
    }

    resetReplayTimeline({ snapCamera: true });
    return getSnapshot();
  }

  async function setShowOptimalGhost(enabled) {
    if (!active || mode !== 'replay') return getSnapshot();
    showOptimalGhost = Boolean(enabled);

    if (showOptimalGhost && !optimalGhost) {
      await ensureOptimalGhostLoaded();
      if (!active || mode !== 'replay') return getSnapshot();
    }

    const maxOptIdx = Math.max(0, optimalPath.length - 1);
    if (optimalPath.length < 2 || replayElapsedSteps >= maxOptIdx) {
      replayOptStep = maxOptIdx;
      replayOptT = 0;
      replayOptDone = true;
    } else {
      replayOptStep = Math.floor(replayElapsedSteps);
      replayOptT = replayElapsedSteps - replayOptStep;
      replayOptDone = false;
    }

    if (phase === 'complete' && showOptimalGhost && !replayOptDone) {
      phase = 'replaying';
    } else if (replayPlayerDone && (!showOptimalGhost || replayOptDone)) {
      phase = 'complete';
    }

    if (!showOptimalGhost) {
      pathVisualizer.setPathCells([], 'optimal');
    }

    syncReplayStateFromSteps({ snapCamera: false });
    emitStateChange();
    return getSnapshot();
  }

  function setPaused(nextPaused) {
    if (!active) return;
    paused = Boolean(nextPaused);
    if (mode === 'solve' && phase === 'traversing') {
      playerController.syncExternalPose({ animState: paused ? 'idle' : 'run' });
    } else if (mode === 'replay') {
      if (playerGhost && !replayPlayerDone) {
        playerGhost.play(paused ? 'idle' : 'run', 0.14);
      }
      if (optimalGhost && showOptimalGhost && !replayOptDone) {
        optimalGhost.play(paused ? 'idle' : 'run', 0.14);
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
    if (!active || !currentMaze) return;
    if (mode === 'solve') {
      resetSolveVisuals({ snapCamera: false });
    } else if (mode === 'replay') {
      resetReplayTimeline({ snapCamera: false });
    }
  }

  function stop() {
    active = false;
    mode = null;
    phase = 'idle';
    paused = false;
    currentMaze = null;
    clearGhosts();
    playerController.heroGroup.visible = true;
    playerController.setExternalMode(false);
  }

  function updateAutoSolve(dt, elapsed) {
    if (paused || phase === 'complete') {
      minimap.render(elapsed);
      return;
    }

    if (phase === 'exploring') {
      waveAccum += dt * speed * waveRate;
      let changed = false;
      while (waveAccum >= 1 && visitedIndex < visitedOrder.length) {
        waveAccum -= 1;
        const cell = visitedOrder[visitedIndex++];
        pathVisualizer.setVisitedTile(cell.row, cell.col, algoLayer);
        minimap.updateState({ addVisitedTile: { row: cell.row, col: cell.col, layer: algoLayer } });
        changed = true;
      }

      if (visitedIndex >= visitedOrder.length) {
        if (changed && callbacks.onSearchTick) {
          callbacks.onSearchTick(algo);
        }
        enterSolveTraversing();
      } else if (changed) {
        if (callbacks.onSearchTick) {
          callbacks.onSearchTick(algo);
        }
        emitStateChange();
      }
      minimap.render(elapsed);
      return;
    }

    if (phase === 'traversing') {
      stepT += (dt * speed) / activeStepDuration;
      let stepChanged = false;

      while (stepT >= 1 && stepIndex < solvePath.length - 1) {
        stepIndex++;
        stepChanged = true;
        if (stepIndex >= solvePath.length - 1) {
          finishAutoSolve({ skipped: false });
          return;
        }
        stepT -= 1;
      }

      const from = solvePath[stepIndex];
      const to = solvePath[stepIndex + 1];
      mazeRenderer.getCellCenter(from.row, from.col, tempFromPos);
      mazeRenderer.getCellCenter(to.row, to.col, tempToPos);
      tempWorldPos.lerpVectors(tempFromPos, tempToPos, stepT);

      const yaw = computeYaw(from, to);
      playerController.syncExternalPose({
        worldPos: tempWorldPos,
        cell: from,
        yaw,
        animState: 'run'
      });

      minimap.updateState({
        actors: [{
          row: from.row + (to.row - from.row) * stepT,
          col: from.col + (to.col - from.col) * stepT,
          yaw,
          color: '#E8E6E1'
        }]
      });
      minimap.render(elapsed);

      if (stepChanged) {
        emitStateChange();
      }
    }
  }

  function updateGhostReplay(dt, elapsed) {
    if (playerGhost) {
      playerGhost.update(dt);
    }
    if (optimalGhost && showOptimalGhost) {
      optimalGhost.update(dt);
    }

    if (paused || phase === 'complete') {
      minimap.render(elapsed);
      return;
    }

    const deltaSteps = (dt * speed) / replayStepDuration;
    replayElapsedSteps += deltaSteps;
    let stateChanged = false;

    if (!replayPlayerDone && moveHistory.length >= 2) {
      replayPlayerT += deltaSteps;
      while (replayPlayerT >= 1 && replayPlayerStep < moveHistory.length - 1) {
        replayPlayerStep++;
        stateChanged = true;
        if (replayPlayerStep >= moveHistory.length - 1) {
          replayPlayerDone = true;
          replayPlayerT = 0;
          break;
        }
        replayPlayerT -= 1;
      }
      const trailEnd = replayPlayerDone ? moveHistory.length : Math.min(moveHistory.length, replayPlayerStep + 1);
      if (stateChanged || replayPlayerDone) {
        pathVisualizer.setPathCells(moveHistory.slice(0, trailEnd), 'player');
      }
    }

    if (showOptimalGhost && !replayOptDone && optimalPath.length >= 2) {
      replayOptT += deltaSteps;
      let optStepChanged = false;
      while (replayOptT >= 1 && replayOptStep < optimalPath.length - 1) {
        replayOptStep++;
        optStepChanged = true;
        if (replayOptStep >= optimalPath.length - 1) {
          replayOptDone = true;
          replayOptT = 0;
          break;
        }
        replayOptT -= 1;
      }
      const optTrailEnd = replayOptDone ? optimalPath.length : Math.min(optimalPath.length, replayOptStep + 1);
      if (optStepChanged || replayOptDone) {
        pathVisualizer.setPathCells(optimalPath.slice(0, optTrailEnd), 'optimal');
        stateChanged = true;
      }
    }

    const hasOffset = showOptimalGhost && optimalPath.length > 1;
    const pFloat = syncReplayActorToPath(
      playerGhost,
      playerGhostRing,
      moveHistory,
      replayPlayerStep,
      replayPlayerDone ? 0 : replayPlayerT,
      replayPlayerYaw,
      playerGhostWorld,
      hasOffset,
      1
    );
    replayPlayerYaw = pFloat.yaw;

    let oFloat = null;
    if (optimalGhost && showOptimalGhost) {
      oFloat = syncReplayActorToPath(
        optimalGhost,
        optimalGhostRing,
        optimalPath,
        replayOptStep,
        replayOptDone ? 0 : replayOptT,
        replayOptYaw,
        optimalGhostWorld,
        hasOffset,
        -1
      );
      replayOptYaw = oFloat.yaw;
      if (replayOptDone) {
        optimalGhost.play('victory', 0.2);
      }
    }

    if (playerGhost && replayPlayerDone) {
      playerGhost.play('victory', 0.2);
    }

    const pCell = moveHistory[Math.min(moveHistory.length - 1, replayPlayerStep)] || currentMaze.start;
    playerController.syncExternalPose({
      worldPos: playerGhostWorld,
      cell: pCell,
      yaw: replayPlayerYaw
    });

    updateReplayMinimap(pFloat, oFloat);
    minimap.render(elapsed);

    if (replayPlayerDone && (!showOptimalGhost || replayOptDone)) {
      if (phase !== 'complete') {
        phase = 'complete';
        stateChanged = true;
        if (callbacks.onComplete) {
          callbacks.onComplete(getSnapshot());
        }
      }
    }

    if (stateChanged) {
      emitStateChange();
    }
  }

  function update(dt, elapsed) {
    if (!active) return;
    if (mode === 'solve') {
      updateAutoSolve(dt, elapsed);
    } else if (mode === 'replay') {
      updateGhostReplay(dt, elapsed);
    }
  }

  function dispose() {
    stop();
    if (replayGroup.parent) {
      replayGroup.parent.remove(replayGroup);
    }
  }

  return {
    startAutoSolve,
    startGhostReplay,
    setShowOptimalGhost,
    skipToResult,
    setPaused,
    togglePaused,
    setSpeed,
    restart,
    stop,
    update,
    dispose,
    isActive: () => active,
    getMode: () => mode,
    getSnapshot
  };
}
