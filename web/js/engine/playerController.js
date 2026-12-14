import * as THREE from 'three';
import { clearGroupChildren } from './character.js';

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const STEP_DURATION = 0.32;
const PREFETCH_THRESHOLD = 0.72;
const BUMP_DURATION = 0.25;
const BUMP_COOLDOWN = 0.28;
const FLYOVER_DURATION = 1.95;

const MIN_PITCH_RAD = THREE.MathUtils.degToRad(-10);
const MAX_PITCH_RAD = THREE.MathUtils.degToRad(70);
const DEFAULT_PITCH_RAD = THREE.MathUtils.degToRad(44);
const MIN_FOLLOW_DIST = 3.5;
const MAX_FOLLOW_DIST = 18.0;
const DEFAULT_FOLLOW_DIST = 9.6;
const FIRST_PERSON_EYE_HEIGHT = 1.55;

const DIR_DELTAS = {
  UP: { dr: -1, dc: 0, dx: 0, dz: -1, yaw: Math.PI },
  DOWN: { dr: 1, dc: 0, dx: 0, dz: 1, yaw: 0 },
  LEFT: { dr: 0, dc: -1, dx: -1, dz: 0, yaw: -Math.PI / 2 },
  RIGHT: { dr: 0, dc: 1, dx: 1, dz: 0, yaw: Math.PI / 2 }
};

function keyToLocalAxis(key) {
  switch (key) {
    case 'w':
    case 'arrowup':
      return 'FWD';
    case 's':
    case 'arrowdown':
      return 'BACK';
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

function normalizeAngle(rad) {
  let a = rad % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function angleDiff(from, to) {
  return normalizeAngle(to - from);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Grid-synced player controller managing fluid cell-to-cell walking, 1-step input queue,
 * mouse camera orbit & scroll zoom, anti-clipping wall pullback, look-ahead & auto-align follow,
 * camera-relative WASD/Arrow movement, blocked-wall recoil + micro camera shake, and intro flyover.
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
  let orbitControlEnabled = true;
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

  let queuedLocalAxis = null;
  const heldLocalKeys = [];
  let lastMoveLocalAxis = 'FWD';
  let prefetchedPromise = null;
  let prefetchedResult = null;
  let prefetchedDir = null;

  // Blocked wall bump animation + micro camera shake
  let bumpTimer = 0;
  let bumpCooldown = 0;
  let bumpDx = 0;
  let bumpDz = 0;
  let bumpDir = null;
  let shakeTimer = 0;
  let shakeDx = 0;
  let shakeDz = 0;

  // Camera state (Follow Orbit + Overview Zoom + First-Person)
  let cameraMode = 'follow'; // 'follow' | 'overview'
  let firstPerson = false;
  let flyoverActive = false;
  let flyoverT = 0;

  let mouseSensitivity = 1.0;
  let invertY = false;
  let pointerLockSupported = Boolean(domElement && typeof domElement.requestPointerLock === 'function');
  let isPointerLocked = false;
  let suppressPointerLockPause = false;

  let camYaw = 0;
  let targetCamYaw = 0;
  let camPitch = DEFAULT_PITCH_RAD;
  let targetCamPitch = DEFAULT_PITCH_RAD;
  let camDist = DEFAULT_FOLLOW_DIST;
  let targetCamDist = DEFAULT_FOLLOW_DIST;
  let currentPullDist = DEFAULT_FOLLOW_DIST;
  let lookAheadX = 0;
  let lookAheadZ = 0;
  let manualOrbitCooldown = 0;

  let overviewZoom = 1.0;
  let targetOverviewZoom = 1.0;

  // Mouse orbit drag state
  let isDraggingOrbit = false;
  let orbitPointerId = null;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let dragAccumDist = 0;

  const currentLookTarget = new THREE.Vector3();
  const desiredCamPos = new THREE.Vector3();
  const desiredLookAt = new THREE.Vector3();
  const overviewCamPos = new THREE.Vector3();
  const overviewLookAt = new THREE.Vector3();
  const followCamPos = new THREE.Vector3();
  const followLookAt = new THREE.Vector3();
  const probeVec = new THREE.Vector3();
  const probeDir = new THREE.Vector3();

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
        activeHero.play('run', 0.12, true);
      } else {
        activeHero.play('idle', 0.14, true);
      }
    }
    return true;
  }

  function resolveCardinalFromCamForward(fx, fz, localAxis) {
    let fwdDir;
    let backDir;
    let leftDir;
    let rightDir;

    if (Math.abs(fz) >= Math.abs(fx)) {
      if (fz <= 0) {
        // Looking North (-Z)
        fwdDir = 'UP';
        backDir = 'DOWN';
        leftDir = 'LEFT';
        rightDir = 'RIGHT';
      } else {
        // Looking South (+Z)
        fwdDir = 'DOWN';
        backDir = 'UP';
        leftDir = 'RIGHT';
        rightDir = 'LEFT';
      }
    } else if (fx >= 0) {
      // Looking East (+X)
      fwdDir = 'RIGHT';
      backDir = 'LEFT';
      leftDir = 'UP';
      rightDir = 'DOWN';
    } else {
      // Looking West (-X)
      fwdDir = 'LEFT';
      backDir = 'RIGHT';
      leftDir = 'DOWN';
      rightDir = 'UP';
    }

    if (localAxis === 'FWD') return fwdDir;
    if (localAxis === 'BACK') return backDir;
    if (localAxis === 'LEFT') return leftDir;
    if (localAxis === 'RIGHT') return rightDir;
    return null;
  }

  function resolveDirection(localAxis) {
    if (!localAxis) return null;
    // Overview mode stays north-up screen-aligned
    if (cameraMode === 'overview') {
      return resolveCardinalFromCamForward(0, -1, localAxis);
    }
    // Follow mode projects camera's horizontal forward onto XZ plane
    const fx = -Math.sin(camYaw);
    const fz = -Math.cos(camYaw);
    return resolveCardinalFromCamForward(fx, fz, localAxis);
  }

  function isPhysicalWallCell(r, c, rows, cols) {
    if (r < -1 || r > rows || c < -1 || c > cols) return false;
    return mazeRenderer.isWallAt(r, c);
  }

  function computeSafeFollowDistance(lookOrigin, rawCamPos, rawDist) {
    const m = mazeRenderer.getMazeMetrics();
    const rows = m.rows || 10;
    const cols = m.cols || 10;
    const cellSize = m.cellSize || 3.0;
    const wallTop = (m.wallHeight || 3.0) + 0.22;
    const margin = 0.34;

    probeDir.subVectors(rawCamPos, lookOrigin);
    const fullDist = probeDir.length();
    if (fullDist < 0.05) return rawDist;
    probeDir.divideScalar(fullDist);

    let safeDist = fullDist;
    const step = 0.22;
    for (let d = 0.65; d <= fullDist; d += step) {
      probeVec.copy(lookOrigin).addScaledVector(probeDir, d);
      if (probeVec.y > wallTop) continue;

      const rMin = Math.floor((probeVec.z - margin) / cellSize);
      const rMax = Math.floor((probeVec.z + margin) / cellSize);
      const cMin = Math.floor((probeVec.x - margin) / cellSize);
      const cMax = Math.floor((probeVec.x + margin) / cellSize);

      let blocked = false;
      for (let r = rMin; r <= rMax && !blocked; r++) {
        for (let c = cMin; c <= cMax; c++) {
          if (isPhysicalWallCell(r, c, rows, cols)) {
            blocked = true;
            break;
          }
        }
      }
      if (blocked) {
        safeDist = Math.max(2.4, d - step);
        break;
      }
    }
    return safeDist;
  }

  function computeFollowPose(pos, outCam, outLook, dt = 0) {
    if (firstPerson) {
      const eyeY = FIRST_PERSON_EYE_HEIGHT;
      outCam.set(pos.x, eyeY, pos.z);
      const cosPitch = Math.cos(camPitch);
      const fwdX = -Math.sin(camYaw) * cosPitch;
      const fwdY = -Math.sin(camPitch);
      const fwdZ = -Math.cos(camYaw) * cosPitch;
      outLook.set(pos.x + fwdX * 4.0, eyeY + fwdY * 4.0, pos.z + fwdZ * 4.0);
      return;
    }

    const targetLookX = pos.x + lookAheadX;
    const targetLookY = 1.05;
    const targetLookZ = pos.z + lookAheadZ;
    outLook.set(targetLookX, targetLookY, targetLookZ);

    const horizDist = camDist * Math.cos(camPitch);
    const vertOffset = camDist * Math.sin(camPitch);
    const rawCamX = targetLookX + Math.sin(camYaw) * horizDist;
    const rawCamY = targetLookY + vertOffset;
    const rawCamZ = targetLookZ + Math.cos(camYaw) * horizDist;
    outCam.set(rawCamX, rawCamY, rawCamZ);

    const safeDist = computeSafeFollowDistance(outLook, outCam, camDist);
    if (dt > 0) {
      const pullAlpha = 1 - Math.exp(-14 * dt);
      currentPullDist += (safeDist - currentPullDist) * pullAlpha;
    } else {
      currentPullDist = safeDist;
    }

    if (currentPullDist < camDist - 0.02) {
      probeDir.subVectors(outCam, outLook).normalize();
      outCam.copy(outLook).addScaledVector(probeDir, currentPullDist);
    }
  }

  function computeOverviewPose(outCam, outLook) {
    const m = mazeRenderer.getMazeMetrics();
    const tanHalfV = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const tanHalfH = tanHalfV * Math.max(0.5, camera.aspect);
    const distV = (m.depth * 0.58) / tanHalfV;
    const distH = (m.width * 0.58) / tanHalfH;
    const baseDist = Math.max(distV, distH, 16);
    const dist = baseDist * overviewZoom;

    outCam.set(m.centerX, dist * 0.96, m.centerZ + dist * 0.22);
    outLook.set(m.centerX, 0, m.centerZ);
  }

  function snapCameraToCurrentMode() {
    camYaw = targetCamYaw;
    camPitch = targetCamPitch;
    camDist = targetCamDist;
    overviewZoom = targetOverviewZoom;
    lookAheadX = 0;
    lookAheadZ = 0;

    if (cameraMode === 'overview') {
      computeOverviewPose(desiredCamPos, desiredLookAt);
    } else {
      computeFollowPose(worldPos, desiredCamPos, desiredLookAt, 0);
    }
    camera.position.copy(desiredCamPos);
    currentLookTarget.copy(desiredLookAt);
    camera.lookAt(currentLookTarget);
  }

  function startFlyover() {
    flyoverActive = true;
    flyoverT = 0;
    cameraMode = 'follow';
    camYaw = 0;
    targetCamYaw = 0;
    camPitch = DEFAULT_PITCH_RAD;
    targetCamPitch = DEFAULT_PITCH_RAD;
    camDist = DEFAULT_FOLLOW_DIST;
    targetCamDist = DEFAULT_FOLLOW_DIST;
    currentPullDist = DEFAULT_FOLLOW_DIST;
    overviewZoom = 1.0;
    targetOverviewZoom = 1.0;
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
    computeFollowPose(worldPos, followCamPos, followLookAt, 0);
    if (instantSnap) {
      camera.position.lerp(followCamPos, 0.7);
      currentLookTarget.lerp(followLookAt, 0.7);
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
    if (nextMode === 'overview') {
      targetOverviewZoom = 1.0;
    }
    if (callbacks.onCameraModeChange) {
      callbacks.onCameraModeChange(cameraMode);
    }
    return cameraMode;
  }

  function setFirstPerson(enabled) {
    const next = Boolean(enabled);
    if (firstPerson === next) return;
    firstPerson = next;
    if (firstPerson && cameraMode !== 'follow') {
      setCameraMode('follow');
    }
    if (callbacks.onFirstPersonChange) {
      callbacks.onFirstPersonChange(firstPerson);
    }
  }

  function toggleFirstPerson() {
    setFirstPerson(!firstPerson);
    return firstPerson;
  }

  function resetCameraBehindCharacter() {
    if (flyoverActive) {
      skipFlyover(true);
    }
    if (cameraMode !== 'follow') {
      setCameraMode('follow');
    }
    targetCamYaw = normalizeAngle(facingYaw + Math.PI);
    targetCamPitch = DEFAULT_PITCH_RAD;
    targetCamDist = DEFAULT_FOLLOW_DIST;
    manualOrbitCooldown = 0;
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
    queuedLocalAxis = null;
    prefetchedPromise = null;
    prefetchedResult = null;
    prefetchedDir = null;
    bumpTimer = 0;
    bumpCooldown = 0;
    bumpDir = null;
    shakeTimer = 0;
    lookAheadX = 0;
    lookAheadZ = 0;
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
    manualOrbitCooldown = 0;
    camYaw = 0;
    targetCamYaw = 0;
    camPitch = DEFAULT_PITCH_RAD;
    targetCamPitch = DEFAULT_PITCH_RAD;
    camDist = DEFAULT_FOLLOW_DIST;
    targetCamDist = DEFAULT_FOLLOW_DIST;
    currentPullDist = DEFAULT_FOLLOW_DIST;
    overviewZoom = 1.0;
    targetOverviewZoom = 1.0;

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
    overviewZoom = 1.0;
    targetOverviewZoom = 1.0;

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
      activeHero.play('run', 0.12);
    }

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
    shakeTimer = 0.18;
    shakeDx = delta.dx;
    shakeDz = delta.dz;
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

  function getActiveHeldLocalAxis() {
    return heldLocalKeys.length > 0 ? heldLocalKeys[heldLocalKeys.length - 1] : null;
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

    const localAxis = keyToLocalAxis(k);
    if (!localAxis) return;

    e.preventDefault();
    if (flyoverActive) {
      skipFlyover(true);
    }

    lastMoveLocalAxis = localAxis;
    if (!heldLocalKeys.includes(localAxis)) {
      heldLocalKeys.push(localAxis);
    }

    if (session && session.completed) return;

    if (isMoving) {
      if (!e.repeat) {
        queuedLocalAxis = localAxis;
      }
      return;
    }

    const resolvedDir = resolveDirection(localAxis);

    // Allow immediate turn away from a blocked wall bump
    if (bumpTimer > 0 && resolvedDir !== bumpDir && !e.repeat) {
      bumpTimer = 0;
      bumpCooldown = 0;
      heroGroup.position.copy(worldPos);
    }

    if (!awaitingServer && bumpCooldown <= 0) {
      requestMove(resolvedDir, false);
    } else if (!e.repeat && waitingChain) {
      queuedLocalAxis = localAxis;
    }
  }

  function handleKeyUp(e) {
    const localAxis = keyToLocalAxis(e.key.toLowerCase());
    if (!localAxis) return;
    const idx = heldLocalKeys.indexOf(localAxis);
    if (idx !== -1) {
      heldLocalKeys.splice(idx, 1);
    }
  }

  function handleBlur() {
    heldLocalKeys.length = 0;
    queuedLocalAxis = null;
    isDraggingOrbit = false;
    orbitPointerId = null;
    if (domElement) {
      domElement.style.cursor = 'default';
    }
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      handleBlur();
    }
  }

  // Mouse Orbit & Scroll Wheel Zoom handlers on the 3D viewport canvas
  function canUseMazeMouseCamera() {
    return Boolean(orbitControlEnabled && (session || externalMode));
  }

  function applyLookDelta(dx, dy) {
    if (flyoverActive) {
      skipFlyover(true);
    }
    if (cameraMode === 'follow') {
      const sens = mouseSensitivity;
      const yawSens = 0.0045 * sens;
      const pitchSens = 0.0038 * sens * (invertY ? -1 : 1);
      targetCamYaw = normalizeAngle(targetCamYaw - dx * yawSens);
      targetCamPitch = Math.max(MIN_PITCH_RAD, Math.min(MAX_PITCH_RAD, targetCamPitch + dy * pitchSens));
      manualOrbitCooldown = 2.4;
    }
  }

  function exitPointerLock() {
    if (document.pointerLockElement === domElement && document.exitPointerLock) {
      suppressPointerLockPause = true;
      try {
        document.exitPointerLock();
      } catch {
        suppressPointerLockPause = false;
      }
    }
  }

  function handlePointerLockChange() {
    const locked = Boolean(domElement && document.pointerLockElement === domElement);
    const wasLocked = isPointerLocked;
    isPointerLocked = locked;
    if (domElement) {
      domElement.style.cursor = locked ? 'none' : 'default';
    }
    if (wasLocked && !locked) {
      if (suppressPointerLockPause) {
        suppressPointerLockPause = false;
      } else if (callbacks.onPointerLockExit) {
        callbacks.onPointerLockExit();
      }
    }
  }

  function handlePointerLockError() {
    pointerLockSupported = false;
    isPointerLocked = false;
  }

  function handlePointerDown(e) {
    if (!canUseMazeMouseCamera()) return;
    if (e.button !== 0 && e.button !== 2) return;

    if (pointerLockSupported && e.button === 0 && document.pointerLockElement !== domElement) {
      try {
        const res = domElement.requestPointerLock();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            pointerLockSupported = false;
          });
        }
        return;
      } catch {
        pointerLockSupported = false;
      }
    }

    isDraggingOrbit = true;
    orbitPointerId = e.pointerId;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    dragAccumDist = 0;

    if (domElement && domElement.setPointerCapture) {
      try {
        domElement.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic events
      }
    }
  }

  function handlePointerMove(e) {
    if (isPointerLocked) {
      if (!canUseMazeMouseCamera()) {
        exitPointerLock();
        return;
      }
      const dx = e.movementX || 0;
      const dy = e.movementY || 0;
      if (dx !== 0 || dy !== 0) {
        applyLookDelta(dx, dy);
      }
      return;
    }

    if (!isDraggingOrbit) return;
    if (orbitPointerId !== null && e.pointerId !== orbitPointerId) return;
    if (!canUseMazeMouseCamera()) {
      isDraggingOrbit = false;
      return;
    }

    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    dragAccumDist += Math.hypot(dx, dy);

    if (dragAccumDist > 4 && flyoverActive) {
      skipFlyover(true);
    }

    if (cameraMode === 'follow') {
      if (dragAccumDist > 2 && domElement) {
        domElement.style.cursor = 'grabbing';
      }
      applyLookDelta(dx, dy);
    }
  }

  function handlePointerUp(e) {
    if (!isDraggingOrbit) return;
    if (orbitPointerId !== null && e.pointerId !== orbitPointerId) return;
    const wasClickOnly = dragAccumDist <= 4;
    isDraggingOrbit = false;
    orbitPointerId = null;

    if (domElement) {
      domElement.style.cursor = 'default';
      if (domElement.releasePointerCapture) {
        try {
          domElement.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
      }
    }

    if (wasClickOnly && inputEnabled && flyoverActive) {
      skipFlyover(true);
    }
  }

  function handleContextMenu(e) {
    if (canUseMazeMouseCamera()) {
      e.preventDefault();
    }
  }

  function handleWheel(e) {
    if (!canUseMazeMouseCamera()) return;
    e.preventDefault();
    if (flyoverActive) {
      skipFlyover(true);
    }

    if (cameraMode === 'overview') {
      const factor = e.deltaY > 0 ? 1.12 : 1 / 1.12;
      targetOverviewZoom = Math.max(0.28, Math.min(1.85, targetOverviewZoom * factor));
    } else {
      const delta = Math.sign(e.deltaY) * Math.min(1.8, Math.max(0.65, Math.abs(e.deltaY) * 0.012));
      targetCamDist = Math.max(MIN_FOLLOW_DIST, Math.min(MAX_FOLLOW_DIST, targetCamDist + delta));
    }
  }

  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', handleBlur);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  document.addEventListener('pointerlockchange', handlePointerLockChange);
  document.addEventListener('pointerlockerror', handlePointerLockError);
  if (domElement) {
    domElement.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    domElement.addEventListener('contextmenu', handleContextMenu);
    domElement.addEventListener('wheel', handleWheel, { passive: false });
  }

  function updateCameraTracking(dt) {
    // Exponential damping for orbit yaw/pitch/distance & overview zoom
    const orbitAlpha = 1 - Math.exp(-16 * dt);
    camYaw = normalizeAngle(camYaw + angleDiff(camYaw, targetCamYaw) * orbitAlpha);
    camPitch += (targetCamPitch - camPitch) * orbitAlpha;
    camDist += (targetCamDist - camDist) * orbitAlpha;
    overviewZoom += (targetOverviewZoom - overviewZoom) * (1 - Math.exp(-12 * dt));

    if (manualOrbitCooldown > 0) {
      manualOrbitCooldown = Math.max(0, manualOrbitCooldown - dt);
    }

    // Subtle directional look-ahead in travel direction
    const activeMotion = isMoving || waitingChain || (externalMode && activeHero && activeHero.getState() === 'run');
    const goalAheadX = activeMotion ? Math.sin(facingYaw) * 0.65 : 0;
    const goalAheadZ = activeMotion ? Math.cos(facingYaw) * 0.65 : 0;
    const aheadAlpha = 1 - Math.exp(-6.5 * dt);
    lookAheadX += (goalAheadX - lookAheadX) * aheadAlpha;
    lookAheadZ += (goalAheadZ - lookAheadZ) * aheadAlpha;

    // Hide character body in first-person view
    heroGroup.visible = !(firstPerson && cameraMode === 'follow' && !flyoverActive);

    // Gentle auto-alignment drift behind hero when walking forward continuously without manual dragging
    if (
      cameraMode === 'follow' &&
      !firstPerson &&
      !flyoverActive &&
      !isDraggingOrbit &&
      !isPointerLocked &&
      manualOrbitCooldown <= 0 &&
      isMoving &&
      lastMoveLocalAxis === 'FWD'
    ) {
      const behindHeroYaw = normalizeAngle(facingYaw + Math.PI);
      const diff = angleDiff(targetCamYaw, behindHeroYaw);
      if (Math.abs(diff) < Math.PI * 0.24) {
        targetCamYaw = normalizeAngle(targetCamYaw + diff * (1 - Math.exp(-1.15 * dt)));
      }
    }

    if (shakeTimer > 0) {
      shakeTimer = Math.max(0, shakeTimer - dt);
    }

    if (flyoverActive) {
      flyoverT = Math.min(1, flyoverT + dt / FLYOVER_DURATION);
      const eased = easeInOutCubic(flyoverT);
      computeOverviewPose(overviewCamPos, overviewLookAt);
      computeFollowPose(worldPos, followCamPos, followLookAt, dt);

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
      computeFollowPose(heroGroup.position, desiredCamPos, desiredLookAt, dt);
      if (shakeTimer > 0) {
        const shakeMag = Math.sin((shakeTimer / 0.18) * Math.PI * 3) * (shakeTimer / 0.18) * 0.14;
        desiredCamPos.x += shakeDx * shakeMag;
        desiredCamPos.z += shakeDz * shakeMag;
        desiredLookAt.x += shakeDx * shakeMag * 0.5;
        desiredLookAt.z += shakeDz * shakeMag * 0.5;
      }
      const camAlpha = 1 - Math.exp(-11 * dt);
      camera.position.lerp(desiredCamPos, camAlpha);
      currentLookTarget.lerp(desiredLookAt, camAlpha);
      camera.lookAt(currentLookTarget);
    }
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
      updateCameraTracking(dt);
      return;
    }

    // 1. Update cell-to-cell walking interpolation & chaining
    if (isMoving) {
      moveT += dt / STEP_DURATION;

      // Prefetch 1 step ahead at 72% of current cell traversal
      if (moveT >= PREFETCH_THRESHOLD && !prefetchedPromise && !awaitingServer && session && !session.completed) {
        const nextLocal = queuedLocalAxis || getActiveHeldLocalAxis();
        if (nextLocal) {
          queuedLocalAxis = null;
          lastMoveLocalAxis = nextLocal;
          const nextDir = resolveDirection(nextLocal);
          if (nextDir) {
            prefetchNextMove(nextDir);
          }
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
          queuedLocalAxis = null;
          if (activeHero) {
            activeHero.play('victory', 0.2, true);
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
              activeHero.play('idle', 0.18);
            }
          });
        } else {
          const nextLocal = queuedLocalAxis || getActiveHeldLocalAxis();
          queuedLocalAxis = null;
          if (nextLocal) {
            lastMoveLocalAxis = nextLocal;
            const nextDir = resolveDirection(nextLocal);
            requestMove(nextDir, true);
          } else if (activeHero) {
            activeHero.play('idle', 0.18);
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
      const heldLocal = getActiveHeldLocalAxis();
      if (heldLocal && !flyoverActive) {
        lastMoveLocalAxis = heldLocal;
        const heldDir = resolveDirection(heldLocal);
        if (heldDir) {
          requestMove(heldDir, false);
        }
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

    // 4. Camera update (Intro Flyover vs Overview vs Dynamic Mouse Orbit Follow)
    updateCameraTracking(dt);
  }

  function dispose() {
    exitPointerLock();
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
    window.removeEventListener('blur', handleBlur);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    document.removeEventListener('pointerlockchange', handlePointerLockChange);
    document.removeEventListener('pointerlockerror', handlePointerLockError);
    if (domElement) {
      domElement.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      domElement.removeEventListener('contextmenu', handleContextMenu);
      domElement.removeEventListener('wheel', handleWheel);
    }
  }

  function setInputEnabled(enabled) {
    inputEnabled = Boolean(enabled);
    if (!inputEnabled) {
      heldLocalKeys.length = 0;
      queuedLocalAxis = null;
    }
  }

  function setOrbitEnabled(enabled) {
    orbitControlEnabled = Boolean(enabled);
    if (!orbitControlEnabled) {
      isDraggingOrbit = false;
      orbitPointerId = null;
      exitPointerLock();
      if (domElement) {
        domElement.style.cursor = 'default';
      }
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
    setFirstPerson,
    toggleFirstPerson,
    isFirstPerson: () => firstPerson,
    resetCameraBehindCharacter,
    setMouseSensitivity: (val) => {
      const n = Number(val);
      if (Number.isFinite(n) && n > 0) mouseSensitivity = n;
    },
    setInvertY: (val) => {
      invertY = Boolean(val);
    },
    exitPointerLock,
    setInputEnabled,
    setOrbitEnabled,
    resolveDirection,
    update,
    dispose,
    getCameraMode: () => cameraMode,
    getCameraOrbit: () => ({
      yaw: Number(camYaw.toFixed(4)),
      pitch: Number(camPitch.toFixed(4)),
      pitchDeg: Number(((camPitch * 180) / Math.PI).toFixed(1)),
      dist: Number(camDist.toFixed(3)),
      pullDist: Number(currentPullDist.toFixed(3)),
      overviewZoom: Number(overviewZoom.toFixed(3)),
      forwardCard: resolveDirection('FWD')
    }),
    isFlyoverActive: () => flyoverActive,
    isInputEnabled: () => inputEnabled,
    getFacingYaw: () => facingYaw,
    getWorldPosition: () => heroGroup.position,
    getCurrentCell: () => ({ ...currentCell }),
    getSession: () => session
  };
}
