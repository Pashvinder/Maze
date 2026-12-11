import * as THREE from 'three';
import { clearGroupChildren } from './character.js';

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const STEP_DURATION = 0.34;
const PREFETCH_THRESHOLD = 0.78;
const BUMP_DURATION = 0.26;
const BUMP_COOLDOWN = 0.30;
const FLYOVER_DURATION = 2.0;

const DIR_DELTAS = {
  UP: { dr: -1, dc: 0, dx: 0, dz: -1, yaw: Math.PI },
  DOWN: { dr: 1, dc: 0, dx: 0, dz: 1, yaw: 0 },
  LEFT: { dr: 0, dc: -1, dx: -1, dz: 0, yaw: -Math.PI / 2 },
  RIGHT: { dr: 0, dc: 1, dx: 1, dz: 0, yaw: Math.PI / 2 }
};

function keyToDirection(key) {
  switch (key) {
    case 'w':
    case 'arrowup':
      return 'UP';
    case 's':
    case 'arrowdown':
      return 'DOWN';
    case 'a':
    case 'arrowleft':
      return 'LEFT';
    case 'd':
    case 'arrowright':
      return 'RIGHT';
    default:
      return null;
  }
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Grid-synced player controller managing fluid cell-to-cell walking, 1-step input queue,
 * blocked-wall recoil feedback, intro camera flyover, and Follow / Overview cameras.
 */
export function createPlayerController({
  camera,
  domElement,
  mazeRenderer,
  api,
  callbacks = {}
}) {
  const heroGroup = new THREE.Group();
  heroGroup.name = 'player-hero-group';

  let activeHero = null;
  let heroLoadRequestId = 0;
  let session = null;
  let sessionEpoch = 0;
  let inputEnabled = true;
  let externalMode = false;

  // Logical & visual position state
  let currentCell = { row: 0, col: 0 };
  const worldPos = new THREE.Vector3();
  const targetQuat = new THREE.Quaternion();
  let facingYaw = 0;

  // Step interpolation & 1-step input queue
  let isMoving = false;
  let awaitingServer = false;
  let waitingChain = false;
  let moveT = 0;
  const stepFromPos = new THREE.Vector3();
  const stepToPos = new THREE.Vector3();
  let stepToCell = { row: 0, col: 0 };
  let activeStepResult = null;

  let queuedDir = null;
  const heldDirs = [];
  let prefetchedPromise = null;
  let prefetchedResult = null;
  let prefetchedDir = null;

  // Blocked wall bump animation
  let bumpTimer = 0;
  let bumpCooldown = 0;
  let bumpDx = 0;
  let bumpDz = 0;
  let bumpDir = null;

  // Camera state
  let cameraMode = 'follow'; // 'follow' | 'overview'
  let flyoverActive = false;
  let flyoverT = 0;
  const currentLookTarget = new THREE.Vector3();
  const desiredCamPos = new THREE.Vector3();
  const desiredLookAt = new THREE.Vector3();
  const overviewCamPos = new THREE.Vector3();
  const overviewLookAt = new THREE.Vector3();
  const followCamPos = new THREE.Vector3();
  const followLookAt = new THREE.Vector3();

  function beginHeroLoad() {
    heroLoadRequestId += 1;
    return heroLoadRequestId;
  }

  function setHero(heroInstance, opts = {}) {
    if (opts && opts.requestId !== undefined && opts.requestId !== heroLoadRequestId) {
      if (heroInstance && typeof heroInstance.dispose === 'function') {
        heroInstance.dispose();
      }
      return false;
    }

    const prevHero = activeHero;
    clearGroupChildren(heroGroup);

    if (opts && opts.disposePrevious && prevHero && prevHero !== heroInstance && typeof prevHero.dispose === 'function') {
      prevHero.dispose();
    }

    activeHero = heroInstance || null;
    if (activeHero) {
      activeHero.root.quaternion.copy(targetQuat);
      heroGroup.add(activeHero.root);
      if (session && session.completed) {
        activeHero.play('victory', 0.1, true);
      } else if (isMoving || waitingChain) {
        activeHero.play('run', 0.1, true);
      } else {
        activeHero.play('idle', 0.1, true);
      }
    }
    return true;
  }

  function computeFollowPose(pos, outCam, outLook) {
    outCam.set(pos.x, 8.6, pos.z + 4.3);
    outLook.set(pos.x, 0.75, pos.z - 0.55);
  }

  function computeOverviewPose(outCam, outLook) {
    const m = mazeRenderer.getMazeMetrics();
    const tanHalfV = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const tanHalfH = tanHalfV * Math.max(0.5, camera.aspect);
    const distV = (m.depth * 0.58) / tanHalfV;
    const distH = (m.width * 0.58) / tanHalfH;
    const dist = Math.max(distV, distH, 16);

    outCam.set(m.centerX, dist * 0.96, m.centerZ + dist * 0.22);
    outLook.set(m.centerX, 0, m.centerZ);
  }

  function snapCameraToCurrentMode() {
    if (cameraMode === 'overview') {
      computeOverviewPose(desiredCamPos, desiredLookAt);
    } else {
      computeFollowPose(worldPos, desiredCamPos, desiredLookAt);
    }
    camera.position.copy(desiredCamPos);
    currentLookTarget.copy(desiredLookAt);
    camera.lookAt(currentLookTarget);
  }

  function startFlyover() {
    flyoverActive = true;
    flyoverT = 0;
    cameraMode = 'follow';
    computeOverviewPose(overviewCamPos, overviewLookAt);
    camera.position.copy(overviewCamPos);
    currentLookTarget.copy(overviewLookAt);
    camera.lookAt(currentLookTarget);
    if (callbacks.onCameraModeChange) {
      callbacks.onCameraModeChange(cameraMode);
    }
  }

  function skipFlyover(instantSnap = false) {
    if (!flyoverActive) return false;
    flyoverActive = false;
    computeFollowPose(worldPos, followCamPos, followLookAt);
    if (instantSnap) {
      camera.position.lerp(followCamPos, 0.65);
      currentLookTarget.lerp(followLookAt, 0.65);
      camera.lookAt(currentLookTarget);
    }
    if (callbacks.onFlyoverSkip) {
      callbacks.onFlyoverSkip();
    }
    return true;
  }

  function setCameraMode(mode) {
    const nextMode = mode === 'overview' ? 'overview' : 'follow';
    if (flyoverActive) {
      flyoverActive = false;
    }
    cameraMode = nextMode;
    if (callbacks.onCameraModeChange) {
      callbacks.onCameraModeChange(cameraMode);
    }
    return cameraMode;
  }

  function toggleCameraMode() {
    if (flyoverActive) {
      return setCameraMode('overview');
    }
    return setCameraMode(cameraMode === 'follow' ? 'overview' : 'follow');
  }

  function resetMovementState() {
    isMoving = false;
    awaitingServer = false;
    waitingChain = false;
    moveT = 0;
    activeStepResult = null;
    queuedDir = null;
    prefetchedPromise = null;
    prefetchedResult = null;
    prefetchedDir = null;
    bumpTimer = 0;
    bumpCooldown = 0;
    bumpDir = null;
  }

  function pickDefaultStartYaw(row, col) {
    if (!mazeRenderer.isWallAt(row, col + 1)) return DIR_DELTAS.RIGHT.yaw;
    if (!mazeRenderer.isWallAt(row + 1, col)) return DIR_DELTAS.DOWN.yaw;
    if (!mazeRenderer.isWallAt(row - 1, col)) return DIR_DELTAS.UP.yaw;
    if (!mazeRenderer.isWallAt(row, col - 1)) return DIR_DELTAS.LEFT.yaw;
    return 0;
  }

  function syncSession(nextSession, opts = {}) {
    sessionEpoch++;
    externalMode = false;
    session = nextSession;
    resetMovementState();

    const pos = session && session.playerPos ? session.playerPos : { row: 0, col: 0 };
    currentCell = { row: pos.row, col: pos.col };
    mazeRenderer.getCellCenter(currentCell.row, currentCell.col, worldPos);
    heroGroup.position.copy(worldPos);

    facingYaw = pickDefaultStartYaw(currentCell.row, currentCell.col);
    targetQuat.setFromAxisAngle(UP_AXIS, facingYaw);
    if (activeHero) {
      activeHero.root.quaternion.copy(targetQuat);
      activeHero.play(session && session.completed ? 'victory' : 'idle', 0.08, true);
    }

    mazeRenderer.updatePlayerContext(
      worldPos,
      currentCell,
      session ? session.visibleCells : null,
      cameraMode
    );

    if (opts.playFlyover) {
      startFlyover();
    } else {
      flyoverActive = false;
      snapCameraToCurrentMode();
    }
  }

  function setPreviewOverview(maze) {
    sessionEpoch++;
    externalMode = false;
    session = null;
    resetMovementState();
    inputEnabled = false;
    flyoverActive = false;
    cameraMode = 'overview';

    const start = maze && maze.start ? maze.start : { row: 0, col: 0 };
    currentCell = { row: start.row, col: start.col };
    mazeRenderer.getCellCenter(currentCell.row, currentCell.col, worldPos);
    heroGroup.position.copy(worldPos);

    facingYaw = pickDefaultStartYaw(currentCell.row, currentCell.col);
    targetQuat.setFromAxisAngle(UP_AXIS, facingYaw);
    if (activeHero) {
      activeHero.root.quaternion.copy(targetQuat);
      activeHero.play('idle', 0.08, true);
    }

    mazeRenderer.updatePlayerContext(worldPos, currentCell, null, 'overview');
    snapCameraToCurrentMode();
    if (callbacks.onCameraModeChange) {
      callbacks.onCameraModeChange(cameraMode);
    }
  }

  function setExternalMode(enabled) {
    externalMode = Boolean(enabled);
    if (externalMode) {
      sessionEpoch++;
      session = null;
      resetMovementState();
      inputEnabled = false;
      flyoverActive = false;
    }
  }

  function syncExternalPose({ worldPos: nextPos, cell, yaw, animState, snapCamera = false } = {}) {
    if (nextPos) {
      worldPos.copy(nextPos);
      heroGroup.position.copy(worldPos);
    }
    if (cell) {
      currentCell = { row: cell.row, col: cell.col };
    }
    if (yaw !== undefined) {
      facingYaw = yaw;
      targetQuat.setFromAxisAngle(UP_AXIS, facingYaw);
      if (snapCamera && activeHero) {
        activeHero.root.quaternion.copy(targetQuat);
      }
    }
    if (animState && activeHero) {
      activeHero.play(animState, 0.14);
    }
    mazeRenderer.updatePlayerContext(heroGroup.position, currentCell, null, cameraMode);
    if (snapCamera) {
      snapCameraToCurrentMode();
    }
  }

  function applyStepArrival(result) {
    if (!result || !result.session) return;
    const prevSession = session;
    session = result.session;
    currentCell = { row: session.playerPos.row, col: session.playerPos.col };

    if (result.wallShifted && session.maze && session.maze.grid) {
      mazeRenderer.updateGrid(session.maze.grid);
      if (callbacks.onWallShifted) {
        callbacks.onWallShifted(session);
      }
    }

    mazeRenderer.updatePlayerContext(
      worldPos,
      currentCell,
      session.visibleCells,
      flyoverActive ? 'flyover' : cameraMode
    );

    if (callbacks.onSessionUpdate) {
      callbacks.onSessionUpdate(session, result);
    }

    if ((!prevSession || !prevSession.completed) && session.completed) {
      resetMovementState();
      if (activeHero) {
        activeHero.play('victory', 0.22, true);
      }
      if (callbacks.onSessionComplete) {
        callbacks.onSessionComplete(session);
      }
    }
  }

  function startVisualStep(dir, moveResponse) {
    const nextSession = moveResponse.session;
    const nextPos = nextSession.playerPos;
    const delta = DIR_DELTAS[dir];

    stepFromPos.copy(worldPos);
    stepToCell = { row: nextPos.row, col: nextPos.col };
    mazeRenderer.getCellCenter(stepToCell.row, stepToCell.col, stepToPos);

    facingYaw = delta.yaw;
    targetQuat.setFromAxisAngle(UP_AXIS, facingYaw);

    activeStepResult = moveResponse;
    isMoving = true;
    waitingChain = false;
    moveT = 0;

    if (activeHero) {
      activeHero.play('run', 0.14);
    }

    // Update Living Maze / visibleCells / HUD cleanly as the step begins if desired,
    // while deferring completion & wallShift visual arrival? Wait:
    // Updating HUD steps immediately feels snappy; applying wallShifted on arrival or immediately:
    // Actually applying wallShifted immediately when moving onto step N*5 lets walls rise/sink
    // right as the player enters that 5th tile! Let's update grid & HUD immediately on move,
    // and trigger victory overlay + Cheer when the player finishes stepping onto the Exit tile!
    session = nextSession;
    currentCell = { row: nextPos.row, col: nextPos.col };
    if (moveResponse.wallShifted && nextSession.maze && nextSession.maze.grid) {
      mazeRenderer.updateGrid(nextSession.maze.grid);
      if (callbacks.onWallShifted) {
        callbacks.onWallShifted(nextSession);
      }
    }
    if (callbacks.onStepMove) {
      callbacks.onStepMove(nextSession, moveResponse);
    }
    if (callbacks.onSessionUpdate) {
      callbacks.onSessionUpdate(nextSession, moveResponse);
    }
  }

  function startWallBump(dir) {
    const delta = DIR_DELTAS[dir];
    if (!delta) return;

    facingYaw = delta.yaw;
    targetQuat.setFromAxisAngle(UP_AXIS, facingYaw);

    bumpDir = dir;
    bumpDx = delta.dx;
    bumpDz = delta.dz;
    bumpTimer = BUMP_DURATION;
    bumpCooldown = BUMP_COOLDOWN;
    isMoving = false;
    waitingChain = false;

    if (activeHero) {
      activeHero.play('idle', 0.14);
    }
    if (callbacks.onBlockedMove) {
      callbacks.onBlockedMove(dir, session);
    }
  }

  async function requestMove(dir, keepRunning = false) {
    if (!session || session.completed || awaitingServer) return;
    const epoch = sessionEpoch;
    awaitingServer = true;
    if (keepRunning && activeHero) {
      waitingChain = true;
      activeHero.play('run', 0.12);
    }

    try {
      const res = await api.movePlayer(dir);
      if (epoch !== sessionEpoch) return;
      awaitingServer = false;
      waitingChain = false;

      if (res && res.moved) {
        startVisualStep(dir, res);
      } else {
        if (res && res.session) {
          session = res.session;
          if (callbacks.onSessionUpdate) {
            callbacks.onSessionUpdate(session, res);
          }
        }
        startWallBump(dir);
      }
    } catch (err) {
      if (epoch !== sessionEpoch) return;
      awaitingServer = false;
      waitingChain = false;
      if (activeHero) {
        activeHero.play('idle', 0.18);
      }
      if (callbacks.onMoveError) {
        callbacks.onMoveError(err);
      }
    }
  }

  function prefetchNextMove(dir) {
    if (!session || session.completed || awaitingServer || prefetchedPromise) return;
    const epoch = sessionEpoch;
    prefetchedDir = dir;
    prefetchedResult = null;
    awaitingServer = true;

    prefetchedPromise = api.movePlayer(dir).then((res) => {
      if (epoch !== sessionEpoch) return null;
      awaitingServer = false;
      prefetchedResult = res;
      return res;
    }).catch((err) => {
      if (epoch !== sessionEpoch) return null;
      awaitingServer = false;
      prefetchedPromise = null;
      prefetchedResult = null;
      prefetchedDir = null;
      if (callbacks.onMoveError) {
        callbacks.onMoveError(err);
      }
      return null;
    });
  }

  function getActiveHeldDir() {
    return heldDirs.length > 0 ? heldDirs[heldDirs.length - 1] : null;
  }

  function handleKeyDown(e) {
    if (!inputEnabled || externalMode) return;
    const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    const k = e.key.toLowerCase();

    if (k === ' ' && flyoverActive) {
      e.preventDefault();
      skipFlyover(true);
      return;
    }

    const dir = keyToDirection(k);
    if (!dir) return;

    e.preventDefault();
    if (flyoverActive) {
      skipFlyover(true);
    }

    if (!heldDirs.includes(dir)) {
      heldDirs.push(dir);
    }

    if (session && session.completed) return;

    if (isMoving) {
      if (!e.repeat) {
        queuedDir = dir;
      }
      return;
    }

    // Allow immediate turn away from a blocked wall bump
    if (bumpTimer > 0 && dir !== bumpDir && !e.repeat) {
      bumpTimer = 0;
      bumpCooldown = 0;
      heroGroup.position.copy(worldPos);
    }

    if (!awaitingServer && bumpCooldown <= 0) {
      requestMove(dir, false);
    } else if (!e.repeat && waitingChain) {
      queuedDir = dir;
    }
  }

  function handleKeyUp(e) {
    const dir = keyToDirection(e.key.toLowerCase());
    if (!dir) return;
    const idx = heldDirs.indexOf(dir);
    if (idx !== -1) {
      heldDirs.splice(idx, 1);
    }
  }

  function handleBlur() {
    heldDirs.length = 0;
    queuedDir = null;
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      handleBlur();
    }
  }

  function handlePointerDown() {
    if (!inputEnabled) return;
    if (flyoverActive) {
      skipFlyover(true);
    }
  }

  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', handleBlur);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  if (domElement) {
    domElement.addEventListener('pointerdown', handlePointerDown);
  }

  function update(dt) {
    if (bumpCooldown > 0) {
      bumpCooldown = Math.max(0, bumpCooldown - dt);
    }

    if (externalMode) {
      if (activeHero) {
        activeHero.root.quaternion.slerp(targetQuat, 1 - Math.exp(-16 * dt));
        activeHero.update(dt);
      }
      mazeRenderer.updatePlayerContext(heroGroup.position, currentCell, null, cameraMode);
      if (cameraMode === 'overview') {
        computeOverviewPose(desiredCamPos, desiredLookAt);
        const camAlpha = 1 - Math.exp(-7.5 * dt);
        camera.position.lerp(desiredCamPos, camAlpha);
        currentLookTarget.lerp(desiredLookAt, camAlpha);
        camera.lookAt(currentLookTarget);
      } else {
        computeFollowPose(heroGroup.position, desiredCamPos, desiredLookAt);
        const camAlpha = 1 - Math.exp(-9.5 * dt);
        camera.position.lerp(desiredCamPos, camAlpha);
        currentLookTarget.lerp(desiredLookAt, camAlpha);
        camera.lookAt(currentLookTarget);
      }
      return;
    }

    // 1. Update cell-to-cell walking interpolation & chaining
    if (isMoving) {
      moveT += dt / STEP_DURATION;

      // Prefetch 1 step ahead at 78% of current cell traversal
      if (moveT >= PREFETCH_THRESHOLD && !prefetchedPromise && !awaitingServer && session && !session.completed) {
        const nextDir = queuedDir || getActiveHeldDir();
        if (nextDir) {
          queuedDir = null;
          prefetchNextMove(nextDir);
        }
      }

      if (moveT >= 1.0) {
        const overflowT = Math.min(0.45, moveT - 1.0);
        worldPos.copy(stepToPos);
        heroGroup.position.copy(worldPos);

        const finishedResult = activeStepResult;
        isMoving = false;
        moveT = 0;

        if (finishedResult && finishedResult.session && finishedResult.session.completed) {
          prefetchedPromise = null;
          prefetchedResult = null;
          prefetchedDir = null;
          queuedDir = null;
          if (activeHero) {
            activeHero.play('victory', 0.22, true);
          }
          if (callbacks.onSessionComplete) {
            callbacks.onSessionComplete(finishedResult.session);
          }
        } else if (prefetchedResult) {
          const res = prefetchedResult;
          const dir = prefetchedDir;
          prefetchedPromise = null;
          prefetchedResult = null;
          prefetchedDir = null;

          if (res.moved) {
            startVisualStep(dir, res);
            moveT = overflowT;
            worldPos.lerpVectors(stepFromPos, stepToPos, moveT);
            heroGroup.position.copy(worldPos);
          } else {
            if (res.session) {
              session = res.session;
              if (callbacks.onSessionUpdate) callbacks.onSessionUpdate(session, res);
            }
            startWallBump(dir);
          }
        } else if (prefetchedPromise) {
          // Waiting ~1ms for in-flight prefetched move; keep Running_A playing seamlessly
          waitingChain = true;
          const pendingPromise = prefetchedPromise;
          const pendingDir = prefetchedDir;
          const epoch = sessionEpoch;
          prefetchedPromise = null;
          prefetchedDir = null;

          pendingPromise.then((res) => {
            if (epoch !== sessionEpoch || !waitingChain) return;
            waitingChain = false;
            if (res && res.moved) {
              startVisualStep(pendingDir, res);
            } else if (res) {
              if (res.session) {
                session = res.session;
                if (callbacks.onSessionUpdate) callbacks.onSessionUpdate(session, res);
              }
              startWallBump(pendingDir);
            } else if (activeHero) {
              activeHero.play('idle', 0.2);
            }
          });
        } else {
          const nextDir = queuedDir || getActiveHeldDir();
          queuedDir = null;
          if (nextDir) {
            requestMove(nextDir, true);
          } else if (activeHero) {
            activeHero.play('idle', 0.22);
          }
        }
      } else {
        worldPos.lerpVectors(stepFromPos, stepToPos, moveT);
        heroGroup.position.copy(worldPos);
      }
    } else if (bumpTimer > 0) {
      // 2. Blocked move forward nudge + recoil
      bumpTimer = Math.max(0, bumpTimer - dt);
      const progress = 1 - bumpTimer / BUMP_DURATION;
      const offset = Math.sin(progress * Math.PI) * 0.30;
      heroGroup.position.set(
        worldPos.x + bumpDx * offset,
        0,
        worldPos.z + bumpDz * offset
      );
      if (bumpTimer === 0) {
        heroGroup.position.copy(worldPos);
      }
    } else if (inputEnabled && !waitingChain && !awaitingServer && bumpCooldown <= 0 && session && !session.completed) {
      // 3. Held key continuation when standing at cell center
      const held = getActiveHeldDir();
      if (held && !flyoverActive) {
        requestMove(held, false);
      }
    }

    // Smoothly slerp hero facing quaternion & advance mixer
    if (activeHero) {
      activeHero.root.quaternion.slerp(targetQuat, 1 - Math.exp(-16 * dt));
      activeHero.update(dt);
    }

    // Sync mazeRenderer context (torch pool, fog, shadows)
    mazeRenderer.updatePlayerContext(
      heroGroup.position,
      currentCell,
      session ? session.visibleCells : null,
      flyoverActive ? 'flyover' : cameraMode
    );

    // 4. Camera update (Intro Flyover vs Overview vs Follow)
    if (flyoverActive) {
      flyoverT = Math.min(1, flyoverT + dt / FLYOVER_DURATION);
      const eased = easeInOutCubic(flyoverT);
      computeOverviewPose(overviewCamPos, overviewLookAt);
      computeFollowPose(worldPos, followCamPos, followLookAt);

      camera.position.lerpVectors(overviewCamPos, followCamPos, eased);
      currentLookTarget.lerpVectors(overviewLookAt, followLookAt, eased);
      camera.lookAt(currentLookTarget);

      if (flyoverT >= 1) {
        flyoverActive = false;
      }
    } else if (cameraMode === 'overview') {
      computeOverviewPose(desiredCamPos, desiredLookAt);
      const camAlpha = 1 - Math.exp(-7.5 * dt);
      camera.position.lerp(desiredCamPos, camAlpha);
      currentLookTarget.lerp(desiredLookAt, camAlpha);
      camera.lookAt(currentLookTarget);
    } else {
      computeFollowPose(heroGroup.position, desiredCamPos, desiredLookAt);
      const camAlpha = 1 - Math.exp(-9.5 * dt);
      camera.position.lerp(desiredCamPos, camAlpha);
      currentLookTarget.lerp(desiredLookAt, camAlpha);
      camera.lookAt(currentLookTarget);
    }
  }

  function dispose() {
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
    window.removeEventListener('blur', handleBlur);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    if (domElement) {
      domElement.removeEventListener('pointerdown', handlePointerDown);
    }
  }

  function setInputEnabled(enabled) {
    inputEnabled = Boolean(enabled);
    if (!inputEnabled) {
      heldDirs.length = 0;
      queuedDir = null;
    }
  }

  return {
    heroGroup,
    beginHeroLoad,
    setHero,
    syncSession,
    setPreviewOverview,
    setExternalMode,
    syncExternalPose,
    startFlyover,
    skipFlyover,
    setCameraMode,
    toggleCameraMode,
    setInputEnabled,
    update,
    dispose,
    getCameraMode: () => cameraMode,
    isFlyoverActive: () => flyoverActive,
    isInputEnabled: () => inputEnabled,
    getFacingYaw: () => facingYaw,
    getWorldPosition: () => heroGroup.position,
    getCurrentCell: () => ({ ...currentCell }),
    getSession: () => session
  };
}
