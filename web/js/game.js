import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import * as api from './api.js';
import { createAppState } from './state.js';
import { createBiomeManager } from './engine/biomes.js';
import { createCharacterManager } from './engine/character.js';
import { createMazeRenderer, CELL_SIZE } from './engine/mazeRenderer.js';
import { createPathVisualizer } from './engine/pathVisualizer.js';
import { createPlaybackController } from './engine/playbackController.js';
import { createPlayerController } from './engine/playerController.js';
import { createRaceController } from './engine/raceController.js';
import { createStageController } from './engine/stageMode.js';
import { createSoundManager } from './engine/soundManager.js';
import { createSkyEnvironment } from './engine/skyEnvironment.js';
import { createMinimap } from './ui/minimap.js';
import { updateSoundToggleButton } from './ui/soundToggle.js';
import { updateTimeToggleButton } from './ui/timeToggle.js';
import { createScreenManager } from './ui/screenManager.js';
import { createMenuScreen } from './ui/menuScreen.js';
import { createHeroScreen } from './ui/heroScreen.js';
import { createSetupScreen } from './ui/setupScreen.js';
import { createModeScreen } from './ui/modeScreen.js';
import { createResultScreen } from './ui/resultScreen.js';
import { createStatsScreen } from './ui/statsScreen.js';

const WORLD_LABELS = {
  dungeon: 'Dungeon',
  jungle: 'Jungle',
  ice: 'Ice'
};

function formatTimer(seconds) {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

async function boot() {
  const canvas = document.getElementById('viewport');
  const minimapCanvas = document.getElementById('minimapCanvas');
  const minimapCoords = document.getElementById('minimapCoords');
  const minimapCard = document.getElementById('minimapCard');

  const playerWorldBadge = document.getElementById('playerWorldBadge');
  const modeMetaBadge = document.getElementById('modeMetaBadge');
  const stepsReadout = document.getElementById('stepsReadout');
  const timerReadout = document.getElementById('timerReadout');
  const hintsReadout = document.getElementById('hintsReadout');
  const wallShiftsCell = document.getElementById('wallShiftsCell');
  const shiftsReadout = document.getElementById('shiftsReadout');
  const fpsBadge = document.getElementById('fpsBadge');

  const timeHudBtn = document.getElementById('timeHudBtn');
  const soundHudBtn = document.getElementById('soundHudBtn');
  const controlsHudBtn = document.getElementById('controlsHudBtn');
  const hintBtn = document.getElementById('hintBtn');
  const cameraBtn = document.getElementById('cameraBtn');
  const pauseBtn = document.getElementById('pauseBtn');
  const gameControlsHint = document.getElementById('gameControlsHint');

  const solveHudPanel = document.getElementById('solveHudPanel');
  const solveAlgoTitle = document.getElementById('solveAlgoTitle');
  const solvePhaseBadge = document.getElementById('solvePhaseBadge');
  const solveVisitedReadout = document.getElementById('solveVisitedReadout');
  const solveStepReadout = document.getElementById('solveStepReadout');
  const solveDirectionFeed = document.getElementById('solveDirectionFeed');
  const solvePlayPauseBtn = document.getElementById('solvePlayPauseBtn');
  const solveSpeedBtns = Array.from(document.querySelectorAll('[data-solve-speed]'));
  const solveCameraBtn = document.getElementById('solveCameraBtn');
  const solveRestartBtn = document.getElementById('solveRestartBtn');
  const solveSkipBtn = document.getElementById('solveSkipBtn');
  const solveBackBtn = document.getElementById('solveBackBtn');

  const raceTelemetryBar = document.getElementById('raceTelemetryBar');
  const raceBfsStatus = document.getElementById('raceBfsStatus');
  const raceBfsVisited = document.getElementById('raceBfsVisited');
  const raceBfsPath = document.getElementById('raceBfsPath');
  const raceDfsStatus = document.getElementById('raceDfsStatus');
  const raceDfsVisited = document.getElementById('raceDfsVisited');
  const raceDfsPath = document.getElementById('raceDfsPath');

  const raceHudPanel = document.getElementById('raceHudPanel');
  const raceRoutesBadge = document.getElementById('raceRoutesBadge');
  const racePlayPauseBtn = document.getElementById('racePlayPauseBtn');
  const raceSpeedBtns = Array.from(document.querySelectorAll('[data-race-speed]'));
  const raceRestartBtn = document.getElementById('raceRestartBtn');
  const raceSkipBtn = document.getElementById('raceSkipBtn');
  const raceBackBtn = document.getElementById('raceBackBtn');

  const replayHudPanel = document.getElementById('replayHudPanel');
  const replayPhaseBadge = document.getElementById('replayPhaseBadge');
  const replayPlayerStep = document.getElementById('replayPlayerStep');
  const replayOptimalStep = document.getElementById('replayOptimalStep');
  const replayOptimalToggle = document.getElementById('replayOptimalToggle');
  const replayOptimalState = document.getElementById('replayOptimalState');
  const replayPlayPauseBtn = document.getElementById('replayPlayPauseBtn');
  const replaySpeedBtns = Array.from(document.querySelectorAll('[data-replay-speed]'));
  const replayCameraBtn = document.getElementById('replayCameraBtn');
  const replayRestartBtn = document.getElementById('replayRestartBtn');
  const replayBackBtn = document.getElementById('replayBackBtn');

  const compareHudPanel = document.getElementById('compareHudPanel');
  const compareRoutesBadge = document.getElementById('compareRoutesBadge');
  const comparePlayerSteps = document.getElementById('comparePlayerSteps');
  const compareOptimalSteps = document.getElementById('compareOptimalSteps');
  const compareGhostBtn = document.getElementById('compareGhostBtn');
  const compareBackBtn = document.getElementById('compareBackBtn');

  const pauseOverlay = document.getElementById('pauseOverlay');
  const pauseResumeBtn = document.getElementById('pauseResumeBtn');
  const pauseRestartBtn = document.getElementById('pauseRestartBtn');
  const pauseGraphicsBtn = document.getElementById('pauseGraphicsBtn');
  const pauseTimeBtn = document.getElementById('pauseTimeBtn');
  const pauseSoundBtn = document.getElementById('pauseSoundBtn');
  const pauseControlsBtn = document.getElementById('pauseControlsBtn');
  const pauseModeBtn = document.getElementById('pauseModeBtn');
  const pauseMenuBtn = document.getElementById('pauseMenuBtn');
  const pauseSensitivitySlider = document.getElementById('pauseSensitivitySlider');
  const pauseSensitivityValue = document.getElementById('pauseSensitivityValue');
  const pauseInvertYToggle = document.getElementById('pauseInvertYToggle');
  const cameraStartHint = document.getElementById('cameraStartHint');

  const controlsOverlay = document.getElementById('controlsOverlay');
  const controlsCloseBtn = document.getElementById('controlsCloseBtn');

  const loadingOverlay = document.getElementById('loadingOverlay');
  const loadingLabel = document.getElementById('loadingLabel');
  const toastBanner = document.getElementById('toastBanner');

  const screenMenuEl = document.getElementById('screenMenu');
  const screenHeroEl = document.getElementById('screenHero');
  const screenSetupEl = document.getElementById('screenSetup');
  const screenModeEl = document.getElementById('screenMode');
  const screenGameEl = document.getElementById('screenGame');
  const screenResultEl = document.getElementById('screenResult');
  const screenStatsEl = document.getElementById('screenStats');

  // Load verified local asset manifest
  const manifestRes = await fetch('./assets/manifest.json');
  if (!manifestRes.ok) {
    throw new Error(`Failed to load manifest.json (${manifestRes.status})`);
  }
  const manifest = await manifestRes.json();

  const appState = createAppState();
  const soundManager = createSoundManager({ appState });

  // Single persistent WebGLRenderer shared across all screens
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance'
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    52,
    window.innerWidth / Math.max(1, window.innerHeight),
    0.25,
    950
  );

  // Postprocessing pipeline for High preset
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.32,
    0.42,
    0.84
  );
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  const biomeManager = createBiomeManager({ renderer, scene, manifest });
  const skyEnvironment = createSkyEnvironment({ scene, biomeManager });
  const characterManager = createCharacterManager({ manifest });
  const mazeRenderer = await createMazeRenderer({ scene, manifest, biomeManager });
  const pathVisualizer = createPathVisualizer({
    parentGroup: mazeRenderer.rootGroup,
    cellSize: CELL_SIZE
  });
  const minimap = createMinimap({ canvas: minimapCanvas });

  let currentSession = null;
  let activeGameView = 'play'; // 'play' | 'solve' | 'race' | 'replay' | 'compare'
  let activeHero = null;
  let activeHint = null;
  let loadRequestId = 0;
  let toastTimer = null;
  let activePlayMs = 0;
  let isPaused = false;
  let isControlsOpen = false;
  let isOnGameScreen = false;
  let isTransitioning = false;
  let hintInFlight = false;
  let replayToggleInFlight = false;
  let lastMoveErrorToastMs = 0;
  let victoryDelayTimer = null;
  let lastRenderW = 0;
  let lastRenderH = 0;
  let lastRenderDpr = 0;
  let lastComposerW = 0;
  let lastComposerH = 0;
  let lastComposerDpr = 0;
  let lastDrawCalls = 0;
  let lastTriangles = 0;
  let fpsSmoothed = 60;
  let lastDirectionHighlight = -2;
  let solveDirectionItems = [];

  let cameraHintFadeTimer = null;
  let cameraHintHideTimer = null;
  function showCameraStartHint() {
    if (!cameraStartHint) return;
    if (cameraHintFadeTimer) clearTimeout(cameraHintFadeTimer);
    if (cameraHintHideTimer) clearTimeout(cameraHintHideTimer);
    cameraStartHint.classList.remove('is-hidden', 'is-fading');
    cameraHintFadeTimer = setTimeout(() => {
      cameraStartHint.classList.add('is-fading');
      cameraHintHideTimer = setTimeout(() => {
        cameraStartHint.classList.add('is-hidden');
      }, 850);
    }, 5000);
  }

  function showToast(message, durationMs = 2400) {
    toastBanner.textContent = message;
    toastBanner.classList.add('is-visible');
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(() => {
      toastBanner.classList.remove('is-visible');
      toastTimer = null;
    }, durationMs);
  }

  function updateHudTelemetry() {
    const { hero, world, mazeConfig, mode } = appState.state;
    const worldLabel = WORLD_LABELS[world] || 'Dungeon';
    playerWorldBadge.textContent = `${hero.name} • ${worldLabel}`;

    const diffLabel = mazeConfig.difficulty.charAt(0) + mazeConfig.difficulty.slice(1).toLowerCase();
    const dailyTag = mazeConfig.isDaily ? ' • Daily' : '';
    modeMetaBadge.textContent = `${mazeConfig.rows}x${mazeConfig.cols} ${diffLabel}${dailyTag}`;

    if (activeGameView !== 'play') {
      if (activeGameView === 'solve') {
        stepsReadout.textContent = solveStepReadout.textContent;
      } else if (activeGameView === 'replay') {
        stepsReadout.textContent = replayPlayerStep.textContent;
      } else if (activeGameView === 'compare') {
        stepsReadout.textContent = comparePlayerSteps.textContent;
      } else {
        stepsReadout.textContent = '--';
      }
      hintsReadout.textContent = '--';
      shiftsReadout.textContent = '0';
      wallShiftsCell.classList.add('is-hidden');
      pauseBtn.textContent = (activeGameView === 'replay' || activeGameView === 'compare')
        ? 'Back to Result (Esc)'
        : 'Mode Select (Esc)';
      return;
    }

    pauseBtn.textContent = 'Pause (Esc)';

    if (!currentSession) {
      stepsReadout.textContent = '0 / --';
      hintsReadout.textContent = '0';
      shiftsReadout.textContent = '0';
      minimapCoords.textContent = '(0, 0)';
    } else {
      stepsReadout.textContent = `${currentSession.steps} / ${currentSession.optimalSteps}`;
      hintsReadout.textContent = `${currentSession.hintsUsed}`;
      shiftsReadout.textContent = `${currentSession.wallShiftsCount}`;
      minimapCoords.textContent = `(${currentSession.playerPos.row}, ${currentSession.playerPos.col})`;
    }

    wallShiftsCell.classList.toggle('is-hidden', !mode.livingMaze);
  }

  const playerController = createPlayerController({
    camera,
    domElement: canvas,
    mazeRenderer,
    api,
    callbacks: {
      onCameraModeChange(camMode) {
        const label = camMode === 'overview' ? 'Overview' : 'Follow';
        cameraBtn.textContent = `Camera (C): ${label}`;
        cameraBtn.classList.toggle('is-active', camMode === 'overview');
        solveCameraBtn.textContent = `Camera: ${label}`;
        solveCameraBtn.classList.toggle('is-active', camMode === 'overview');
        replayCameraBtn.textContent = `Camera: ${label}`;
        replayCameraBtn.classList.toggle('is-active', camMode === 'overview');
      },
      onPointerLockExit() {
        if (
          screenManager.getCurrentScreen() === 'game' &&
          activeGameView === 'play' &&
          !isPaused &&
          !isControlsOpen &&
          (!currentSession || !currentSession.completed)
        ) {
          setPaused(true);
        }
      },
      onFlyoverSkip() {
        showToast('Flyover skipped', 1400);
      },
      onStepMove() {
        soundManager.playStep(appState.state.world);
      },
      onBlockedMove() {
        soundManager.playWallBump();
      },
      onMoveError(err) {
        const nowMs = performance.now();
        if (nowMs - lastMoveErrorToastMs > 2400) {
          lastMoveErrorToastMs = nowMs;
          showToast(`Move failed: ${err?.message || 'Server error'}`, 2800);
        }
      },
      onSessionUpdate(nextSession, moveResult) {
        currentSession = nextSession;
        if (moveResult && moveResult.moved && activeHint) {
          activeHint = null;
          mazeRenderer.clearHint();
        }
        updateHudTelemetry();
        minimap.updateState({
          session: currentSession,
          hintPos: activeHint,
          yaw: playerController.getFacingYaw()
        });
      },
      onWallShifted(nextSession) {
        soundManager.playWallShift();
        showToast(`The maze shifted (${nextSession.wallShiftsCount})`, 2400);
      },
      onSessionComplete(completedSession) {
        soundManager.playVictory();
        currentSession = completedSession;
        timerReadout.textContent = formatTimer(completedSession.elapsedSeconds || 0);
        updateHudTelemetry();
        appState.setLastResult(completedSession);
        playerController.setInputEnabled(false);

        if (victoryDelayTimer) {
          clearTimeout(victoryDelayTimer);
        }
        victoryDelayTimer = setTimeout(() => {
          victoryDelayTimer = null;
          if (screenManager.getCurrentScreen() === 'game') {
            screenManager.goTo('result');
          }
        }, 1200);
      }
    }
  });
  scene.add(playerController.heroGroup);
  playerController.setInputEnabled(false);

  const stageController = await createStageController({
    scene,
    camera,
    domElement: canvas,
    manifest,
    biomeManager,
    mazeRenderer,
    playerController
  });

  function buildSolveDirectionFeed(directions, algo) {
    solveDirectionFeed.innerHTML = '';
    solveDirectionItems = [];
    lastDirectionHighlight = -2;

    if (!Array.isArray(directions) || directions.length === 0) {
      const emptyLi = document.createElement('li');
      emptyLi.className = 'field-hint';
      emptyLi.textContent = '0 steps required.';
      solveDirectionFeed.appendChild(emptyLi);
      return;
    }

    const isDfs = String(algo).toUpperCase() === 'DFS';
    const frag = document.createDocumentFragment();
    for (let i = 0; i < directions.length; i++) {
      const li = document.createElement('li');
      li.className = `direction-step-item${isDfs ? ' is-dfs' : ''}`;
      li.textContent = `${i + 1}. ${directions[i]}`;
      frag.appendChild(li);
      solveDirectionItems.push(li);
    }
    solveDirectionFeed.appendChild(frag);
  }

  function syncSolveHud(snapshot) {
    if (!snapshot || snapshot.mode !== 'solve') return;

    const isDfs = snapshot.algo === 'DFS';
    solveAlgoTitle.textContent = snapshot.algo;

    const phaseLabel = snapshot.phase === 'exploring'
      ? 'Exploring'
      : snapshot.phase === 'traversing'
        ? 'Traversing Path'
        : 'Complete';

    solvePhaseBadge.textContent = phaseLabel;
    solvePhaseBadge.className = 'badge-pill';
    if (snapshot.phase === 'complete') {
      solvePhaseBadge.classList.add('is-complete');
    } else if (isDfs) {
      solvePhaseBadge.classList.add('is-dfs');
    } else {
      solvePhaseBadge.classList.add('is-bfs');
    }

    solveVisitedReadout.textContent = `${snapshot.visitedCount} / ${snapshot.totalVisited}`;
    solveStepReadout.textContent = `${snapshot.currentStep} / ${snapshot.totalSteps}`;
    stepsReadout.textContent = `${snapshot.currentStep} / ${snapshot.totalSteps}`;
    minimapCoords.textContent = `${snapshot.algo} • ${phaseLabel}`;

    solvePlayPauseBtn.textContent = snapshot.paused ? 'Play' : 'Pause';
    solveSpeedBtns.forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.solveSpeed) === snapshot.speed);
    });

    const activeIdx = snapshot.activeDirectionIndex;
    const isComplete = snapshot.phase === 'complete';
    for (let i = 0; i < solveDirectionItems.length; i++) {
      const item = solveDirectionItems[i];
      item.classList.toggle('is-active', !isComplete && i === activeIdx);
      item.classList.toggle('is-done', isComplete || (activeIdx >= 0 && i < activeIdx));
    }
    if (activeIdx !== lastDirectionHighlight) {
      lastDirectionHighlight = activeIdx;
      if (activeIdx >= 0 && solveDirectionItems[activeIdx]) {
        solveDirectionItems[activeIdx].scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }
  }

  function syncReplayHud(snapshot) {
    if (!snapshot || snapshot.mode !== 'replay') return;

    const isDone = snapshot.phase === 'complete';
    replayPhaseBadge.textContent = isDone ? 'Complete' : 'Replaying';
    replayPhaseBadge.className = `badge-pill ${isDone ? 'is-complete' : 'is-bfs'}`;

    replayPlayerStep.textContent = `${snapshot.playerStep} / ${snapshot.totalPlayerSteps}`;
    replayOptimalStep.textContent = snapshot.showOptimalGhost
      ? `${snapshot.optimalStep} / ${snapshot.totalOptimalSteps}`
      : '--';

    replayOptimalToggle.classList.toggle('is-active', Boolean(snapshot.showOptimalGhost));
    replayOptimalToggle.setAttribute('aria-pressed', String(Boolean(snapshot.showOptimalGhost)));
    replayOptimalState.textContent = snapshot.showOptimalGhost ? 'On' : 'Off';

    replayPlayPauseBtn.textContent = snapshot.paused ? 'Play' : 'Pause';
    replaySpeedBtns.forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.replaySpeed) === snapshot.speed);
    });

    stepsReadout.textContent = `${snapshot.playerStep} / ${snapshot.totalPlayerSteps}`;
    minimapCoords.textContent = snapshot.showOptimalGhost ? 'Dual Ghost' : 'Ghost Replay';
  }

  const playbackController = createPlaybackController({
    mazeRenderer,
    pathVisualizer,
    playerController,
    characterManager,
    minimap,
    callbacks: {
      onSearchTick(algo) {
        soundManager.playSearchTick(algo);
      },
      onStateChange(snapshot) {
        if (snapshot.mode === 'solve') {
          syncSolveHud(snapshot);
        } else if (snapshot.mode === 'replay') {
          syncReplayHud(snapshot);
        }
      },
      onComplete(snapshot) {
        if (snapshot.mode === 'solve') {
          soundManager.playVictory();
          syncSolveHud(snapshot);
          if (victoryDelayTimer) clearTimeout(victoryDelayTimer);
          victoryDelayTimer = setTimeout(() => {
            victoryDelayTimer = null;
            if (screenManager.getCurrentScreen() === 'game' && activeGameView === 'solve') {
              screenManager.goTo('result');
            }
          }, 1200);
        } else if (snapshot.mode === 'replay') {
          syncReplayHud(snapshot);
        }
      },
      onSkipToResult(snapshot) {
        if (snapshot.mode === 'solve') {
          soundManager.playVictory();
          syncSolveHud(snapshot);
          if (victoryDelayTimer) {
            clearTimeout(victoryDelayTimer);
            victoryDelayTimer = null;
          }
          if (screenManager.getCurrentScreen() === 'game') {
            screenManager.goTo('result');
          }
        }
      }
    }
  });

  function syncRaceHud(snapshot) {
    if (!snapshot) return;

    const bfs = snapshot.bfs || {};
    const dfs = snapshot.dfs || {};

    raceBfsStatus.textContent = bfs.status || 'Exploring';
    raceBfsStatus.className = `badge-pill ${bfs.status === 'Finished' ? 'is-complete' : 'is-bfs'}`;
    raceBfsVisited.textContent = `${bfs.visitedCount ?? 0} / ${bfs.totalVisited ?? 0}`;
    raceBfsPath.textContent = `${bfs.currentStep ?? 0} / ${bfs.totalSteps ?? 0} steps`;

    raceDfsStatus.textContent = dfs.status || 'Exploring';
    raceDfsStatus.className = `badge-pill ${dfs.status === 'Finished' ? 'is-complete' : 'is-dfs'}`;
    raceDfsVisited.textContent = `${dfs.visitedCount ?? 0} / ${dfs.totalVisited ?? 0}`;
    raceDfsPath.textContent = `${dfs.currentStep ?? 0} / ${dfs.totalSteps ?? 0} steps`;

    raceRoutesBadge.textContent = `Routes: ${snapshot.shortestPathCount ?? 0}`;
    racePlayPauseBtn.textContent = snapshot.paused ? 'Play' : 'Pause';
    raceSpeedBtns.forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.raceSpeed) === snapshot.speed);
    });

    stepsReadout.textContent = `B:${bfs.totalSteps ?? 0} D:${dfs.totalSteps ?? 0}`;
    minimapCoords.textContent = `BFS ${bfs.visitedCount ?? 0} • DFS ${dfs.visitedCount ?? 0}`;
  }

  const raceController = createRaceController({
    api,
    mazeRenderer,
    pathVisualizer,
    playerController,
    characterManager,
    minimap,
    callbacks: {
      onSearchTick(algo) {
        soundManager.playSearchTick(algo);
      },
      onStateChange: syncRaceHud,
      onComplete(snapshot) {
        soundManager.playVictory();
        syncRaceHud(snapshot);
        if (victoryDelayTimer) clearTimeout(victoryDelayTimer);
        victoryDelayTimer = setTimeout(() => {
          victoryDelayTimer = null;
          if (screenManager.getCurrentScreen() === 'game' && activeGameView === 'race') {
            screenManager.goTo('result');
          }
        }, 1200);
      },
      onSkipToResult(snapshot) {
        soundManager.playVictory();
        syncRaceHud(snapshot);
        if (victoryDelayTimer) {
          clearTimeout(victoryDelayTimer);
          victoryDelayTimer = null;
        }
        if (screenManager.getCurrentScreen() === 'game') {
          screenManager.goTo('result');
        }
      }
    }
  });

  const screenManager = createScreenManager({
    loadingOverlay,
    loadingLabel
  });

  function getTargetDpr(preset) {
    if (preset !== 'high') return 1;
    const maze = appState.state.currentMaze;
    const isMazeStage = stageController && stageController.getMode() === 'maze';
    const isLargeMaze = isMazeStage && maze && (maze.rows >= 15 || maze.cols >= 15);
    return Math.min(window.devicePixelRatio || 1, isLargeMaze ? 1.5 : 2);
  }

  function syncRendererResolution() {
    const preset = appState.state.graphicsPreset;
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    const dpr = getTargetDpr(preset);
    const maze = appState.state.currentMaze;
    const isMazeStage = stageController && stageController.getMode() === 'maze';
    const isLargeMaze = Boolean(isMazeStage && maze && (maze.rows >= 15 || maze.cols >= 15));
    biomeManager.setLargeMazeShadow(isLargeMaze);

    if (w !== lastRenderW || h !== lastRenderH || dpr !== lastRenderDpr) {
      lastRenderW = w;
      lastRenderH = h;
      lastRenderDpr = dpr;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
    }

    if (preset === 'high' && (w !== lastComposerW || h !== lastComposerH || dpr !== lastComposerDpr)) {
      lastComposerW = w;
      lastComposerH = h;
      lastComposerDpr = dpr;
      composer._pixelRatio = dpr;
      composer.setSize(w, h);
      // Run UnrealBloomPass at half resolution so 20x20 mazes maintain smooth 50-60 FPS
      const bloomW = Math.max(1, Math.floor((w * dpr) * 0.5));
      const bloomH = Math.max(1, Math.floor((h * dpr) * 0.5));
      bloomPass.setSize(bloomW, bloomH);
    }
  }

  function applyGraphicsPreset(preset) {
    const normalized = appState.setGraphicsPreset(preset);
    syncRendererResolution();

    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = normalized === 'high'
      ? THREE.PCFSoftShadowMap
      : THREE.BasicShadowMap;

    biomeManager.setGraphicsPreset(normalized);
    mazeRenderer.setGraphicsPreset(normalized);
    pauseGraphicsBtn.textContent = `Graphics: ${normalized === 'high' ? 'High' : 'Low'}`;
    pauseGraphicsBtn.classList.toggle('is-active', normalized === 'high');
  }

  async function selectHero(heroId, { flourish = false } = {}) {
    const reqId = ++loadRequestId;
    const stageReqId = stageController.beginHeroLoad();
    const mazeReqId = playerController.beginHeroLoad();
    appState.setHero({ modelId: heroId });

    const nextHero = await characterManager.createHero(heroId, appState.state.hero.outfitColor);
    if (reqId !== loadRequestId || stageReqId !== stageController.getCurrentLoadRequestId()) {
      nextHero.dispose();
      return;
    }

    const latestColor = appState.state.hero.outfitColor;
    if (latestColor && nextHero.getOutfitColor() !== latestColor) {
      nextHero.setOutfitColor(latestColor);
    }

    const oldHero = activeHero;
    const applied = stageController.setHero(nextHero, { flourish, requestId: stageReqId });
    if (!applied) {
      nextHero.dispose();
      return;
    }

    activeHero = nextHero;
    if (oldHero && oldHero !== activeHero) {
      oldHero.dispose();
    }
    if (stageController.getMode() === 'maze') {
      playerController.setHero(activeHero, { requestId: mazeReqId });
    }
  }

  function selectOutfitColor(hex) {
    const updated = appState.setHero({ outfitColor: hex });
    if (activeHero) {
      activeHero.setOutfitColor(updated.outfitColor);
    }
  }

  function syncSoundControls() {
    const muted = Boolean(appState.state.audio?.muted);
    updateSoundToggleButton(soundHudBtn, muted);
    updateSoundToggleButton(pauseSoundBtn, muted);
  }

  function syncTimeControls() {
    const timeOfDay = appState.state.timeOfDay || 'day';
    biomeManager.setTimeOfDay(timeOfDay);
    updateTimeToggleButton(timeHudBtn, timeOfDay);
    updateTimeToggleButton(pauseTimeBtn, timeOfDay);
    menuScreen.sync();
  }

  function toggleTimeOfDay({ showFeedback = false } = {}) {
    const nextTime = appState.toggleTimeOfDay();
    syncTimeControls();
    if (showFeedback) {
      showToast(`Sky: ${nextTime === 'night' ? 'Night' : 'Day'}`, 1400);
    }
  }

  function syncBiomeAmbience() {
    const inActiveGame = isOnGameScreen &&
      !isPaused &&
      stageController.getMode() === 'maze';
    soundManager.setBiomeAmbience(appState.state.world, inActiveGame);
  }

  function toggleSoundMuted({ showFeedback = false } = {}) {
    const nextMuted = soundManager.toggleMuted();
    syncSoundControls();
    if (!nextMuted) {
      soundManager.playUiClick();
    }
    if (showFeedback) {
      showToast(nextMuted ? 'Sound: Off' : 'Sound: On', 1300);
    }
  }

  function selectWorld(worldId) {
    const updated = appState.setWorld(worldId);
    stageController.applyBiome(updated);
    skyEnvironment.update(0.016, performance.now() / 1000, {
      biomeId: updated,
      timeOfDay: appState.state.timeOfDay,
      camera,
      focusPos: getSkyFocusPos(),
      graphicsPreset: appState.state.graphicsPreset,
      snap: true
    });
    updateHudTelemetry();
    syncBiomeAmbience();
  }

  function syncPlayerInputEnabled() {
    const inMaze = isOnGameScreen && !isPaused && !isControlsOpen;
    const playActive = inMaze &&
      activeGameView === 'play' &&
      (!currentSession || !currentSession.completed);
    playerController.setInputEnabled(playActive);
    playerController.setOrbitEnabled(inMaze);
  }

  function setControlsOpen(open) {
    isControlsOpen = Boolean(open);
    controlsOverlay.classList.toggle('is-hidden', !isControlsOpen);
    syncPlayerInputEnabled();
    syncBiomeAmbience();
  }

  function setPaused(paused) {
    if (screenManager.getCurrentScreen() !== 'game') {
      isPaused = false;
      pauseOverlay.classList.add('is-hidden');
      syncBiomeAmbience();
      return;
    }
    isPaused = Boolean(paused);
    pauseOverlay.classList.toggle('is-hidden', !isPaused);
    syncPlayerInputEnabled();
    syncBiomeAmbience();
  }

  function hideAllModeHuds() {
    solveHudPanel.classList.add('is-hidden');
    raceTelemetryBar.classList.add('is-hidden');
    raceHudPanel.classList.add('is-hidden');
    replayHudPanel.classList.add('is-hidden');
    compareHudPanel.classList.add('is-hidden');
  }

  async function launchPlaySession({ regenerate = false, playFlyover = true } = {}) {
    if (isTransitioning) return;
    isTransitioning = true;
    if (victoryDelayTimer) {
      clearTimeout(victoryDelayTimer);
      victoryDelayTimer = null;
    }
    playbackController.stop();
    raceController.stop();
    activeGameView = 'play';
    activeHint = null;
    mazeRenderer.clearHint();
    setPaused(false);
    hideAllModeHuds();
    minimapCard.classList.remove('is-hidden');
    hintBtn.classList.remove('is-hidden');
    gameControlsHint.classList.remove('is-hidden');

    screenManager.showLoading('Preparing 3D Maze...');
    try {
      const { hero, world, mazeConfig, mode } = appState.state;
      if (regenerate) {
        const gen = await api.generateMaze(mazeConfig.rows, mazeConfig.cols, mazeConfig.difficulty);
        appState.setCurrentMaze(gen);
      }

      const session = await api.startSession({
        playerName: hero.name,
        difficulty: mazeConfig.difficulty,
        fogOfWar: mode.fogOfWar,
        livingMaze: mode.livingMaze
      });

      currentSession = session;
      appState.setCurrentMaze(session.maze);
      activePlayMs = 0;
      timerReadout.textContent = '00:00';

      mazeRenderer.buildMaze(session.maze, {
        fogOfWar: session.fogOfWar,
        visibleCells: session.visibleCells,
        fogRadius: 2
      });
      mazeRenderer.applyBiome(world);
      pathVisualizer.initForMaze(session.maze);
      pathVisualizer.clearAll();

      await screenManager.goTo('game', { force: true });
      syncRendererResolution();
      playerController.setCameraMode('follow');
      playerController.syncSession(session, { playFlyover });
      syncPlayerInputEnabled();

      minimap.resetSession(session);
      minimap.updateState({
        session,
        hintPos: null,
        yaw: playerController.getFacingYaw()
      });
      updateHudTelemetry();
    } catch (err) {
      showToast(`Launch error: ${err.message}`, 3200);
    } finally {
      screenManager.hideLoading();
      isTransitioning = false;
    }
  }

  async function launchAutoSolve(algoOverride = null) {
    if (isTransitioning) return;
    isTransitioning = true;
    if (victoryDelayTimer) {
      clearTimeout(victoryDelayTimer);
      victoryDelayTimer = null;
    }
    playbackController.stop();
    raceController.stop();
    activeGameView = 'solve';
    activeHint = null;
    mazeRenderer.clearHint();
    setPaused(false);
    hideAllModeHuds();
    hintBtn.classList.add('is-hidden');
    gameControlsHint.classList.add('is-hidden');
    minimapCard.classList.remove('is-hidden');

    const algo = algoOverride || appState.state.mode.algo || 'BFS';
    const world = appState.state.world;
    screenManager.showLoading(`Solving Maze (${algo})...`);

    try {
      const maze = appState.state.currentMaze || await api.getMaze();
      appState.setCurrentMaze(maze);

      const res = await api.solveMaze(algo);
      const payload = { type: 'solve', algo, data: res };
      appState.setLastResult(payload);

      currentSession = null;
      timerReadout.textContent = '--:--';

      mazeRenderer.buildMaze(maze, { fogOfWar: false });
      mazeRenderer.applyBiome(world);

      await screenManager.goTo('game', { force: true });
      syncRendererResolution();

      buildSolveDirectionFeed(res.result?.directions || [], algo);
      const snapshot = playbackController.startAutoSolve({ maze, algo, solveData: res });
      syncSolveHud(snapshot);
      solveHudPanel.classList.remove('is-hidden');
      updateHudTelemetry();
    } catch (err) {
      showToast(`Auto Solve error: ${err.message}`, 3200);
    } finally {
      screenManager.hideLoading();
      isTransitioning = false;
    }
  }

  async function launchRace() {
    if (isTransitioning) return;
    isTransitioning = true;
    if (victoryDelayTimer) {
      clearTimeout(victoryDelayTimer);
      victoryDelayTimer = null;
    }
    playbackController.stop();
    raceController.stop();
    activeGameView = 'race';
    activeHint = null;
    mazeRenderer.clearHint();
    setPaused(false);
    hideAllModeHuds();
    hintBtn.classList.add('is-hidden');
    gameControlsHint.classList.add('is-hidden');
    minimapCard.classList.remove('is-hidden');

    const { hero, world } = appState.state;
    screenManager.showLoading('Starting BFS vs DFS Race...');

    try {
      const maze = appState.state.currentMaze || await api.getMaze();
      appState.setCurrentMaze(maze);
      const raceData = await api.raceMaze();

      currentSession = null;
      timerReadout.textContent = '--:--';

      mazeRenderer.buildMaze(maze, { fogOfWar: false });
      mazeRenderer.applyBiome(world);

      await screenManager.goTo('game', { force: true });
      syncRendererResolution();

      const snapshot = await raceController.startRace({
        maze,
        heroId: hero.modelId,
        raceData
      });
      if (snapshot) {
        appState.setLastResult({ type: 'race', data: snapshot.raceData });
        syncRaceHud(snapshot);
        raceTelemetryBar.classList.remove('is-hidden');
        raceHudPanel.classList.remove('is-hidden');
        updateHudTelemetry();
      }
    } catch (err) {
      showToast(`Race error: ${err.message}`, 3200);
    } finally {
      screenManager.hideLoading();
      isTransitioning = false;
    }
  }

  async function launchGhostReplay(session) {
    if (isTransitioning || !session || !session.maze) return;
    isTransitioning = true;
    if (victoryDelayTimer) {
      clearTimeout(victoryDelayTimer);
      victoryDelayTimer = null;
    }
    playbackController.stop();
    raceController.stop();
    activeGameView = 'replay';
    activeHint = null;
    mazeRenderer.clearHint();
    setPaused(false);
    hideAllModeHuds();
    hintBtn.classList.add('is-hidden');
    gameControlsHint.classList.add('is-hidden');
    minimapCard.classList.remove('is-hidden');

    const { hero, world } = appState.state;
    screenManager.showLoading('Loading Ghost Replay...');

    try {
      currentSession = null;
      timerReadout.textContent = formatTimer(session.elapsedSeconds || 0);

      mazeRenderer.buildMaze(session.maze, { fogOfWar: false });
      mazeRenderer.applyBiome(world);

      await screenManager.goTo('game', { force: true });
      syncRendererResolution();

      const snapshot = await playbackController.startGhostReplay({
        maze: session.maze,
        moveHistory: session.moveHistory || [],
        optimalPath: session.optimalPath || [],
        heroId: hero.modelId,
        showOptimal: false
      });

      syncReplayHud(snapshot);
      replayHudPanel.classList.remove('is-hidden');
      updateHudTelemetry();
    } catch (err) {
      showToast(`Ghost Replay error: ${err.message}`, 3200);
    } finally {
      screenManager.hideLoading();
      isTransitioning = false;
    }
  }

  async function launchCompare3D(session) {
    if (isTransitioning || !session || !session.maze) return;
    isTransitioning = true;
    if (victoryDelayTimer) {
      clearTimeout(victoryDelayTimer);
      victoryDelayTimer = null;
    }
    playbackController.stop();
    raceController.stop();
    activeGameView = 'compare';
    activeHint = null;
    mazeRenderer.clearHint();
    setPaused(false);
    hideAllModeHuds();
    hintBtn.classList.add('is-hidden');
    gameControlsHint.classList.add('is-hidden');
    minimapCard.classList.remove('is-hidden');

    const world = appState.state.world;
    screenManager.showLoading('Preparing 3D Comparison...');

    try {
      currentSession = null;
      timerReadout.textContent = formatTimer(session.elapsedSeconds || 0);

      mazeRenderer.buildMaze(session.maze, { fogOfWar: false });
      mazeRenderer.applyBiome(world);
      pathVisualizer.initForMaze(session.maze);
      pathVisualizer.clearAll();

      const optimalPath = Array.isArray(session.optimalPath) ? session.optimalPath : [];
      const moveHistory = Array.isArray(session.moveHistory) ? session.moveHistory : [];
      pathVisualizer.setPathCells(optimalPath, 'optimal');
      pathVisualizer.setPathCells(moveHistory, 'player');

      await screenManager.goTo('game', { force: true });
      syncRendererResolution();
      playerController.setPreviewOverview(session.maze);
      playerController.heroGroup.visible = false;

      minimap.resetSession({
        maze: session.maze,
        playerPos: session.maze.start,
        fogOfWar: false
      });
      minimap.updateState({
        paths: [
          { cells: optimalPath, color: '#7C9CBF', widthScale: 0.16 },
          { cells: moveHistory, color: '#C08A72', widthScale: 0.16, dashed: true }
        ],
        actors: []
      });
      minimap.render(0);

      const playerSteps = session.steps ?? Math.max(0, moveHistory.length - 1);
      const optimalSteps = session.optimalSteps ?? Math.max(0, optimalPath.length - 1);
      compareRoutesBadge.textContent = `Routes: ${session.shortestPathCount ?? '--'}`;
      comparePlayerSteps.textContent = `${playerSteps} steps`;
      compareOptimalSteps.textContent = `${optimalSteps} steps`;
      compareGhostBtn.disabled = moveHistory.length < 2;
      minimapCoords.textContent = '3D Compare';

      compareHudPanel.classList.remove('is-hidden');
      updateHudTelemetry();
    } catch (err) {
      showToast(`3D Comparison error: ${err.message}`, 3200);
    } finally {
      screenManager.hideLoading();
      isTransitioning = false;
    }
  }

  function launchCurrentMode() {
    const modeType = appState.state.mode.type;
    if (modeType === 'play') {
      return launchPlaySession({ regenerate: false, playFlyover: true });
    }
    if (modeType === 'solve') {
      return launchAutoSolve();
    }
    return launchRace();
  }

  async function triggerHint() {
    if (
      hintInFlight ||
      isControlsOpen ||
      screenManager.getCurrentScreen() !== 'game' ||
      isPaused ||
      activeGameView !== 'play' ||
      !currentSession ||
      currentSession.completed ||
      isTransitioning
    ) {
      return;
    }

    hintInFlight = true;
    hintBtn.disabled = true;
    try {
      const res = await api.requestHint();
      if (res && res.hint) {
        soundManager.playHint();
        activeHint = res.hint;
        currentSession.hintsUsed = res.hintsUsed;
        mazeRenderer.showHint(res.hint.row, res.hint.col);
        minimap.updateState({
          session: currentSession,
          hintPos: activeHint,
          yaw: playerController.getFacingYaw()
        });
        updateHudTelemetry();
        showToast(`Hint: move toward (${res.hint.row}, ${res.hint.col})`, 2200);
      }
    } catch (err) {
      showToast(`Hint unavailable: ${err.message}`, 2400);
    } finally {
      hintInFlight = false;
      hintBtn.disabled = false;
    }
  }

  const skyFocusVec = new THREE.Vector3();
  function getSkyFocusPos() {
    if (stageController && stageController.getMode() === 'maze') {
      if (playerController.getCameraMode() === 'overview') {
        const m = mazeRenderer.getMazeMetrics();
        return skyFocusVec.set(m.centerX || 0, 0, m.centerZ || 0);
      }
      return playerController.getWorldPosition();
    }
    return skyFocusVec.set(0, 0, 0);
  }

  // Instantiate screen controllers
  const menuScreen = createMenuScreen({
    container: screenMenuEl,
    appState,
    screenManager,
    api,
    onSelectWorld: selectWorld,
    onToggleGraphics: () => applyGraphicsPreset(appState.state.graphicsPreset === 'high' ? 'low' : 'high'),
    onToggleTimeOfDay: () => toggleTimeOfDay(),
    onToggleSound: () => toggleSoundMuted(),
    onOpenControls: () => setControlsOpen(true),
    showToast
  });

  const heroScreen = createHeroScreen({
    container: screenHeroEl,
    appState,
    screenManager,
    onSelectHero: selectHero,
    onSelectOutfitColor: selectOutfitColor,
    onSelectWorld: selectWorld
  });

  const setupScreen = createSetupScreen({
    container: screenSetupEl,
    appState,
    screenManager,
    api,
    onSelectWorld: selectWorld,
    showToast
  });

  const modeScreen = createModeScreen({
    container: screenModeEl,
    appState,
    screenManager,
    onLaunch: launchCurrentMode
  });

  const resultScreen = createResultScreen({
    container: screenResultEl,
    appState,
    screenManager,
    onReplaySameMaze: () => {
      appState.setMode({ type: 'play' });
      return launchPlaySession({ regenerate: false, playFlyover: false });
    },
    onWatchSolveAgain: (algo) => {
      appState.setMode({ type: 'solve', algo });
      return launchAutoSolve(algo);
    },
    onPlaySameMaze: () => {
      appState.setMode({ type: 'play' });
      return launchPlaySession({ regenerate: false, playFlyover: true });
    },
    onRunRace: () => {
      appState.setMode({ type: 'race' });
      return launchRace();
    },
    onStartGhostReplay: (session) => launchGhostReplay(session),
    onCompare3D: (session) => launchCompare3D(session)
  });

  const statsScreen = createStatsScreen({
    container: screenStatsEl,
    screenManager,
    api,
    showToast
  });

  // Register screens with router
  screenManager.register('menu', {
    element: screenMenuEl,
    onEnter(prevId) {
      playerController.setInputEnabled(false);
      stageController.setMode('showcase', { behavior: 'orbit', snap: prevId === null });
      syncRendererResolution();
      menuScreen.sync();
    }
  });

  screenManager.register('hero', {
    element: screenHeroEl,
    onEnter(prevId) {
      playerController.setInputEnabled(false);
      stageController.setMode('showcase', { behavior: 'turntable', resetYaw: prevId === 'menu' });
      syncRendererResolution();
      heroScreen.sync();
    }
  });

  screenManager.register('setup', {
    element: screenSetupEl,
    async onEnter() {
      playerController.setInputEnabled(false);
      stageController.setMode('showcase', { behavior: 'orbit' });
      syncRendererResolution();
      await setupScreen.onEnter();
    }
  });

  screenManager.register('mode', {
    element: screenModeEl,
    onEnter() {
      playerController.setInputEnabled(false);
      stageController.setMode('showcase', { behavior: 'orbit' });
      syncRendererResolution();
      modeScreen.sync();
    }
  });

  screenManager.register('game', {
    element: screenGameEl,
    onEnter() {
      isOnGameScreen = true;
      document.body.classList.add('is-game-screen');
      stageController.setMode('maze');
      syncRendererResolution();
      syncPlayerInputEnabled();
      updateHudTelemetry();
      syncBiomeAmbience();
      showCameraStartHint();
    },
    onLeave() {
      isOnGameScreen = false;
      document.body.classList.remove('is-game-screen');
      if (victoryDelayTimer) {
        clearTimeout(victoryDelayTimer);
        victoryDelayTimer = null;
      }
      playbackController.stop();
      raceController.stop();
      pathVisualizer.clearAll();
      hideAllModeHuds();
      setPaused(false);
      playerController.heroGroup.visible = true;
      playerController.setExternalMode(false);
      playerController.setInputEnabled(false);
      syncBiomeAmbience();
    }
  });

  screenManager.register('result', {
    element: screenResultEl,
    onEnter() {
      playerController.setInputEnabled(false);
      resultScreen.onEnter();
    }
  });

  screenManager.register('stats', {
    element: screenStatsEl,
    async onEnter(prevId) {
      playerController.setInputEnabled(false);
      if (stageController.getMode() !== 'maze') {
        stageController.setMode('showcase', { behavior: 'orbit' });
      }
      await statsScreen.onEnter(prevId);
    }
  });

  // Subtle tactile click for UI buttons
  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!btn || btn.disabled || btn.dataset.soundCustom === 'true') return;
    soundManager.playUiClick();
  });

  // Screen 4 HUD & Pause controls
  timeHudBtn.addEventListener('click', () => toggleTimeOfDay());
  soundHudBtn.addEventListener('click', () => toggleSoundMuted());
  controlsHudBtn.addEventListener('click', () => setControlsOpen(!isControlsOpen));
  hintBtn.addEventListener('click', triggerHint);
  cameraBtn.addEventListener('click', () => {
    if (isPaused) return;
    playerController.toggleCameraMode();
  });
  pauseBtn.addEventListener('click', () => {
    if (activeGameView === 'play') {
      setPaused(!isPaused);
    } else if (activeGameView === 'replay' || activeGameView === 'compare') {
      screenManager.goTo('result');
    } else {
      screenManager.goTo('mode');
    }
  });

  // Auto Solve HUD Controls
  solvePlayPauseBtn.addEventListener('click', () => {
    playbackController.togglePaused();
  });
  solveSpeedBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      playbackController.setSpeed(Number(btn.dataset.solveSpeed));
    });
  });
  solveCameraBtn.addEventListener('click', () => {
    playerController.toggleCameraMode();
  });
  solveRestartBtn.addEventListener('click', () => {
    if (victoryDelayTimer) {
      clearTimeout(victoryDelayTimer);
      victoryDelayTimer = null;
    }
    playbackController.restart();
  });
  solveSkipBtn.addEventListener('click', () => {
    playbackController.skipToResult();
  });
  solveBackBtn.addEventListener('click', () => {
    screenManager.goTo('mode');
  });

  // Race HUD Controls
  racePlayPauseBtn.addEventListener('click', () => {
    raceController.togglePaused();
  });
  raceSpeedBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      raceController.setSpeed(Number(btn.dataset.raceSpeed));
    });
  });
  raceRestartBtn.addEventListener('click', () => {
    if (victoryDelayTimer) {
      clearTimeout(victoryDelayTimer);
      victoryDelayTimer = null;
    }
    raceController.restart();
  });
  raceSkipBtn.addEventListener('click', () => {
    raceController.skipToResult();
  });
  raceBackBtn.addEventListener('click', () => {
    screenManager.goTo('mode');
  });

  // Ghost Replay HUD Controls
  replayOptimalToggle.addEventListener('click', async () => {
    if (replayToggleInFlight) return;
    replayToggleInFlight = true;
    replayOptimalToggle.disabled = true;
    try {
      const cur = playbackController.getSnapshot();
      const next = await playbackController.setShowOptimalGhost(!cur.showOptimalGhost);
      syncReplayHud(next);
    } finally {
      replayToggleInFlight = false;
      replayOptimalToggle.disabled = false;
    }
  });
  replayPlayPauseBtn.addEventListener('click', () => {
    playbackController.togglePaused();
  });
  replaySpeedBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      playbackController.setSpeed(Number(btn.dataset.replaySpeed));
    });
  });
  replayCameraBtn.addEventListener('click', () => {
    playerController.toggleCameraMode();
  });
  replayRestartBtn.addEventListener('click', () => {
    playbackController.restart();
  });
  replayBackBtn.addEventListener('click', () => {
    screenManager.goTo('result');
  });

  // 3D Compare HUD Controls
  compareGhostBtn.addEventListener('click', () => {
    const last = appState.state.lastResult;
    if (last && last.completed) {
      launchGhostReplay(last);
    }
  });
  compareBackBtn.addEventListener('click', () => {
    screenManager.goTo('result');
  });

  pauseResumeBtn.addEventListener('click', () => setPaused(false));
  pauseRestartBtn.addEventListener('click', () => launchPlaySession({ regenerate: false, playFlyover: false }));
  pauseGraphicsBtn.addEventListener('click', () => {
    applyGraphicsPreset(appState.state.graphicsPreset === 'high' ? 'low' : 'high');
  });
  pauseTimeBtn.addEventListener('click', () => toggleTimeOfDay());
  pauseSoundBtn.addEventListener('click', () => toggleSoundMuted());
  pauseControlsBtn.addEventListener('click', () => setControlsOpen(true));
  pauseModeBtn.addEventListener('click', () => {
    setPaused(false);
    screenManager.goTo('mode');
  });
  pauseMenuBtn.addEventListener('click', () => {
    setPaused(false);
    screenManager.goTo('menu');
  });

  // Mouse sensitivity & Invert Y settings (persisted in localStorage)
  const savedSens = Number(localStorage.getItem('mazequest_mouse_sensitivity'));
  const initialSens = Number.isFinite(savedSens) && savedSens >= 0.2 && savedSens <= 2.5 ? savedSens : 1.0;
  const initialInvertY = localStorage.getItem('mazequest_invert_y') === 'true';
  playerController.setMouseSensitivity(initialSens);
  playerController.setInvertY(initialInvertY);
  if (pauseSensitivitySlider) {
    pauseSensitivitySlider.value = String(initialSens);
    if (pauseSensitivityValue) pauseSensitivityValue.textContent = `${initialSens.toFixed(1)}x`;
    pauseSensitivitySlider.addEventListener('input', () => {
      const val = Number(pauseSensitivitySlider.value);
      playerController.setMouseSensitivity(val);
      if (pauseSensitivityValue) pauseSensitivityValue.textContent = `${val.toFixed(1)}x`;
      localStorage.setItem('mazequest_mouse_sensitivity', String(val));
    });
  }
  if (pauseInvertYToggle) {
    pauseInvertYToggle.checked = initialInvertY;
    pauseInvertYToggle.addEventListener('change', () => {
      const checked = Boolean(pauseInvertYToggle.checked);
      playerController.setInvertY(checked);
      localStorage.setItem('mazequest_invert_y', String(checked));
    });
  }

  controlsCloseBtn.addEventListener('click', () => setControlsOpen(false));
  controlsOverlay.addEventListener('click', (e) => {
    if (e.target === controlsOverlay) {
      setControlsOpen(false);
    }
  });

  // Global hotkeys (M, ?, Escape across app; H, C, Space in-game)
  window.addEventListener('keydown', (e) => {
    const target = e.target;
    const tag = target && target.tagName ? target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || (target && target.isContentEditable)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.repeat) return;

    const k = e.key.toLowerCase();
    if (e.key === '?') {
      e.preventDefault();
      setControlsOpen(!isControlsOpen);
      return;
    }
    if (k === 'm') {
      e.preventDefault();
      toggleSoundMuted({ showFeedback: true });
      return;
    }
    if (k === 't') {
      e.preventDefault();
      toggleTimeOfDay({ showFeedback: true });
      return;
    }
    if (k === 'escape' && isControlsOpen) {
      e.preventDefault();
      setControlsOpen(false);
      return;
    }

    if (screenManager.getCurrentScreen() !== 'game' || isControlsOpen) return;

    if (k === 'escape') {
      e.preventDefault();
      if (activeGameView === 'play') {
        setPaused(!isPaused);
      } else if (activeGameView === 'replay' || activeGameView === 'compare') {
        screenManager.goTo('result');
      } else {
        screenManager.goTo('mode');
      }
    } else if (!isPaused && k === 'h') {
      e.preventDefault();
      triggerHint();
    } else if (!isPaused && k === 'c') {
      e.preventDefault();
      playerController.toggleCameraMode();
    } else if (!isPaused && k === 'v') {
      e.preventDefault();
      const fp = playerController.toggleFirstPerson();
      showToast(fp ? 'First-person view' : 'Third-person view', 1400);
    } else if (!isPaused && k === 'r') {
      e.preventDefault();
      playerController.resetCameraBehindCharacter();
      showToast('Camera reset', 1200);
    } else if (!isPaused && k === ' ' && (activeGameView === 'solve' || activeGameView === 'race' || activeGameView === 'replay')) {
      e.preventDefault();
      if (activeGameView === 'solve' || activeGameView === 'replay') {
        playbackController.togglePaused();
      } else {
        raceController.togglePaused();
      }
    }
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    syncRendererResolution();
    minimap.markDirty();
    resultScreen.onResize();
  });

  // Boot single WebGLRenderer, Showcase Stage, saved Hero, and Main Menu
  appState.subscribe((_, topic) => {
    if (topic === 'audio') {
      syncSoundControls();
    } else if (topic === 'timeOfDay') {
      syncTimeControls();
    }
  });
  syncSoundControls();
  syncTimeControls();
  applyGraphicsPreset(appState.state.graphicsPreset);
  stageController.applyBiome(appState.state.world);
  skyEnvironment.update(0.016, 0, {
    biomeId: appState.state.world,
    timeOfDay: appState.state.timeOfDay,
    camera,
    focusPos: getSkyFocusPos(),
    graphicsPreset: appState.state.graphicsPreset,
    snap: true
  });
  await selectHero(appState.state.hero.modelId, { flourish: false });

  try {
    const initialMaze = await api.getMaze();
    appState.setCurrentMaze(initialMaze);
  } catch (err) {
    showToast(`Server check failed: ${err.message}`, 3200);
  }

  await screenManager.goTo('menu', { force: true });
  characterManager.preloadAll().catch(() => {});

  // Read-only debug hook for automated verification
  window.__MAZEQUEST_DEBUG__ = {
    getState: () => {
      const wp = playerController.getWorldPosition();
      return {
        screen: screenManager.getCurrentScreen(),
        stageMode: stageController.getMode(),
        stageBehavior: stageController.getBehavior(),
        turntableYaw: Number(stageController.getTurntableYaw().toFixed(3)),
        biome: appState.state.world,
        heroName: appState.state.hero.name,
        heroId: appState.state.hero.modelId,
        activeHeroId: activeHero ? activeHero.id : null,
        loadRequestId,
        heroAnchorCount: stageController.getHeroAnchorCount(),
        mazeHeroCount: playerController.heroGroup.children.length,
        heroMeshCount: stageController.getHeroAnchorCount() + playerController.heroGroup.children.length,
        outfitColor: appState.state.hero.outfitColor,
        graphicsPreset: appState.state.graphicsPreset,
        timeOfDay: appState.state.timeOfDay,
        wallCapHasTexture: mazeRenderer.hasTexturedWallCaps(),
        sky: skyEnvironment.getDebugInfo(),
        soundMuted: soundManager.isMuted(),
        soundVolume: soundManager.getVolume(),
        soundUnlocked: soundManager.isUnlocked(),
        isPaused,
        isControlsOpen,
        dpr: renderer.getPixelRatio(),
        memory: {
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures
        },
        mazeConfig: { ...appState.state.mazeConfig },
        mode: { ...appState.state.mode },
        cameraMode: playerController.getCameraMode(),
        cameraOrbit: playerController.getCameraOrbit(),
        flyoverActive: playerController.isFlyoverActive(),
        activeHint,
        session: currentSession ? {
          playerName: currentSession.playerName,
          playerPos: currentSession.playerPos,
          steps: currentSession.steps,
          optimalSteps: currentSession.optimalSteps,
          hintsUsed: currentSession.hintsUsed,
          wallShiftsCount: currentSession.wallShiftsCount,
          completed: currentSession.completed,
          score: currentSession.score,
          stars: currentSession.stars,
          fogOfWar: currentSession.fogOfWar,
          livingMazeEnabled: currentSession.livingMazeEnabled
        } : null,
        heroPosition: {
          x: Number(wp.x.toFixed(3)),
          y: Number(wp.y.toFixed(3)),
          z: Number(wp.z.toFixed(3))
        },
        animState: activeHero ? activeHero.getState() : null,
        activeGameView,
        minimapWindow: minimap.getWindowInfo(),
        playback: playbackController.getSnapshot(),
        race: raceController.getSnapshot(),
        pathVis: pathVisualizer.getStats(),
        fps: Number(fpsSmoothed.toFixed(1)),
        drawCalls: lastDrawCalls,
        triangles: lastTriangles
      };
    }
  };

  // Main render loop (single WebGLRenderer across all screens)
  let prevTime = performance.now();
  let fpsAccum = 0;
  let fpsFrames = 0;
  let lastMinimapX = -999;
  let lastMinimapZ = -999;
  let lastMinimapYaw = -999;

  function animate(now) {
    requestAnimationFrame(animate);
    const rawDt = Math.max(0.0001, (now - prevTime) / 1000);
    const dt = Math.min(0.05, rawDt);
    const skyDt = Math.min(0.35, rawDt);
    prevTime = now;
    const elapsed = now / 1000;
    const torchLightMult = skyEnvironment.getTorchMultiplier();

    if (stageController.getMode() === 'maze') {
      if (!isPaused) {
        stageController.update(dt, elapsed, torchLightMult);
        if (activeGameView === 'solve' || activeGameView === 'replay') {
          playbackController.update(dt, elapsed);
        } else if (activeGameView === 'race') {
          raceController.update(dt, elapsed);
        }
      } else {
        // Keep ambient maze atmosphere subtle without advancing player movement/timer
        mazeRenderer.update(0, elapsed, torchLightMult);
      }
      pathVisualizer.update(dt);

      if (activeGameView === 'play') {
        const wp = playerController.getWorldPosition();
        const yaw = playerController.getFacingYaw();
        if (
          Math.abs(wp.x - lastMinimapX) > 0.005 ||
          Math.abs(wp.z - lastMinimapZ) > 0.005 ||
          Math.abs(yaw - lastMinimapYaw) > 0.005
        ) {
          lastMinimapX = wp.x;
          lastMinimapZ = wp.z;
          lastMinimapYaw = yaw;
          minimap.updateState({
            yaw,
            playerCellFloat: {
              row: wp.z / CELL_SIZE - 0.5,
              col: wp.x / CELL_SIZE - 0.5
            }
          });
        }
        minimap.render(elapsed);

        if (
          screenManager.getCurrentScreen() === 'game' &&
          !isPaused &&
          currentSession &&
          !currentSession.completed
        ) {
          activePlayMs += dt * 1000;
          timerReadout.textContent = formatTimer(activePlayMs / 1000);
        }
      } else if (activeGameView === 'compare') {
        minimap.render(elapsed);
      }
    } else {
      stageController.update(dt, elapsed, torchLightMult);
    }

    skyEnvironment.update(skyDt, elapsed, {
      biomeId: appState.state.world,
      timeOfDay: appState.state.timeOfDay,
      camera,
      focusPos: getSkyFocusPos(),
      graphicsPreset: appState.state.graphicsPreset
    });

    renderer.info.reset();
    if (appState.state.graphicsPreset === 'high') {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
    lastDrawCalls = renderer.info.render.calls;
    lastTriangles = renderer.info.render.triangles;

    fpsAccum += dt;
    fpsFrames += 1;
    if (fpsAccum >= 0.25) {
      fpsSmoothed = fpsFrames / fpsAccum;
      fpsBadge.textContent = `${Math.round(fpsSmoothed)}`;
      fpsAccum = 0;
      fpsFrames = 0;
    }
  }

  requestAnimationFrame(animate);
}

boot().catch((err) => {
  console.error('MazeQuest 3D boot failed:', err);
  const toast = document.getElementById('toastBanner');
  if (toast) {
    toast.textContent = `Boot error: ${err.message}`;
    toast.classList.add('is-visible');
  }
});
