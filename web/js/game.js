import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import * as api from './api.js';
import { createBiomeManager } from './engine/biomes.js';
import { createCharacterManager, OUTFIT_SWATCHES } from './engine/character.js';
import { createMazeRenderer, CELL_SIZE } from './engine/mazeRenderer.js';
import { createPlayerController } from './engine/playerController.js';
import { createMinimap } from './ui/minimap.js';

function formatTimer(seconds) {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function buildStarSvg(earned) {
  return `<svg class="star-icon${earned ? ' is-earned' : ''}" viewBox="0 0 24 24" fill="${earned ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
}

async function boot() {
  const canvas = document.getElementById('viewport');
  const minimapCanvas = document.getElementById('minimapCanvas');
  const minimapCoords = document.getElementById('minimapCoords');

  const modeMetaBadge = document.getElementById('modeMetaBadge');
  const stepsReadout = document.getElementById('stepsReadout');
  const timerReadout = document.getElementById('timerReadout');
  const hintsReadout = document.getElementById('hintsReadout');
  const wallShiftsCell = document.getElementById('wallShiftsCell');
  const shiftsReadout = document.getElementById('shiftsReadout');

  const hintBtn = document.getElementById('hintBtn');
  const cameraBtn = document.getElementById('cameraBtn');
  const newMazeBtn = document.getElementById('newMazeBtn');
  const optionsToggleBtn = document.getElementById('optionsToggleBtn');
  const optionsDrawer = document.getElementById('optionsDrawer');

  const sizeSlider = document.getElementById('sizeSlider');
  const sizeValueLabel = document.getElementById('sizeValueLabel');
  const swatchRow = document.getElementById('swatchRow');
  const fogToggleBtn = document.getElementById('fogToggleBtn');
  const livingToggleBtn = document.getElementById('livingToggleBtn');
  const graphicsToggleBtn = document.getElementById('graphicsToggleBtn');
  const restartBtn = document.getElementById('restartBtn');

  const fpsBadge = document.getElementById('fpsBadge');
  const callsReadout = document.getElementById('callsReadout');
  const trisReadout = document.getElementById('trisReadout');
  const toastBanner = document.getElementById('toastBanner');

  const victoryOverlay = document.getElementById('victoryOverlay');
  const victoryStars = document.getElementById('victoryStars');
  const victorySteps = document.getElementById('victorySteps');
  const victoryOptimal = document.getElementById('victoryOptimal');
  const victoryScore = document.getElementById('victoryScore');
  const victoryTime = document.getElementById('victoryTime');
  const victoryHints = document.getElementById('victoryHints');
  const playNewMazeBtn = document.getElementById('playNewMazeBtn');
  const replayMazeBtn = document.getElementById('replayMazeBtn');

  // Load verified local asset manifest
  const manifestRes = await fetch('./assets/manifest.json');
  if (!manifestRes.ok) {
    throw new Error(`Failed to load manifest.json (${manifestRes.status})`);
  }
  const manifest = await manifestRes.json();

  // Single persistent WebGLRenderer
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
    0.1,
    180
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
  const characterManager = createCharacterManager({ manifest });
  const mazeRenderer = await createMazeRenderer({ scene, manifest, biomeManager });
  const minimap = createMinimap({ canvas: minimapCanvas });

  const state = {
    rows: 10,
    cols: 10,
    difficulty: 'MEDIUM',
    biome: 'dungeon',
    heroId: 'knight',
    outfitColor: OUTFIT_SWATCHES[0].hex,
    fogOfWar: false,
    livingMaze: false,
    graphicsPreset: 'high'
  };

  let currentSession = null;
  let activeHero = null;
  let activeHint = null;
  let heroLoadToken = 0;
  let toastTimer = null;
  let sessionStartMs = performance.now();
  let lastDrawCalls = 0;
  let lastTriangles = 0;
  let fpsSmoothed = 60;
  let isTransitioning = false;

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
    const diffLabel = state.difficulty.charAt(0) + state.difficulty.slice(1).toLowerCase();
    modeMetaBadge.textContent = `${state.rows}x${state.cols} ${diffLabel}`;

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

    wallShiftsCell.classList.toggle('is-hidden', !state.livingMaze);
  }

  function showVictoryOverlay(session) {
    const stars = Math.max(0, Math.min(3, session.stars || 0));
    victoryStars.innerHTML = [1, 2, 3].map((n) => buildStarSvg(n <= stars)).join('');
    victorySteps.textContent = `${session.steps}`;
    victoryOptimal.textContent = `${session.optimalSteps}`;
    victoryScore.textContent = `${session.score}`;
    victoryTime.textContent = formatTimer(session.elapsedSeconds || 0);
    victoryHints.textContent = `${session.hintsUsed}`;
    victoryOverlay.classList.remove('is-hidden');
  }

  function hideVictoryOverlay() {
    victoryOverlay.classList.add('is-hidden');
  }

  const playerController = createPlayerController({
    camera,
    domElement: canvas,
    mazeRenderer,
    api,
    callbacks: {
      onCameraModeChange(mode) {
        cameraBtn.textContent = `Camera (C): ${mode === 'overview' ? 'Overview' : 'Follow'}`;
        cameraBtn.classList.toggle('is-active', mode === 'overview');
      },
      onFlyoverSkip() {
        showToast('Flyover skipped', 1400);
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
        showToast(`The maze shifted (${nextSession.wallShiftsCount})`, 2400);
      },
      onSessionComplete(completedSession) {
        currentSession = completedSession;
        timerReadout.textContent = formatTimer(completedSession.elapsedSeconds || 0);
        updateHudTelemetry();
        showVictoryOverlay(completedSession);
      }
    }
  });
  scene.add(playerController.heroGroup);

  function syncOptionsUi() {
    sizeSlider.value = String(state.rows);
    sizeValueLabel.textContent = `${state.rows} x ${state.cols}`;

    document.querySelectorAll('[data-size]').forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.size) === state.rows);
    });
    document.querySelectorAll('[data-difficulty]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.difficulty === state.difficulty);
    });
    document.querySelectorAll('[data-biome]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.biome === state.biome);
    });
    document.querySelectorAll('[data-hero]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.hero === state.heroId);
    });
    document.querySelectorAll('.swatch-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.color.toLowerCase() === state.outfitColor.toLowerCase());
    });

    fogToggleBtn.textContent = `Fog of War: ${state.fogOfWar ? 'On' : 'Off'}`;
    fogToggleBtn.classList.toggle('is-active', state.fogOfWar);

    livingToggleBtn.textContent = `Living Maze: ${state.livingMaze ? 'On' : 'Off'}`;
    livingToggleBtn.classList.toggle('is-active', state.livingMaze);

    graphicsToggleBtn.textContent = `Graphics: ${state.graphicsPreset === 'high' ? 'High' : 'Low'}`;
    graphicsToggleBtn.classList.toggle('is-active', state.graphicsPreset === 'high');
  }

  function applyGraphicsPreset(preset) {
    state.graphicsPreset = preset === 'low' ? 'low' : 'high';
    const dpr = state.graphicsPreset === 'high'
      ? Math.min(window.devicePixelRatio || 1, 2)
      : 1;

    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);

    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);

    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = state.graphicsPreset === 'high'
      ? THREE.PCFSoftShadowMap
      : THREE.BasicShadowMap;

    biomeManager.setGraphicsPreset(state.graphicsPreset);
    syncOptionsUi();
  }

  async function selectHero(heroId) {
    const token = ++heroLoadToken;
    const nextHero = await characterManager.createHero(heroId, state.outfitColor);
    if (token !== heroLoadToken) {
      nextHero.dispose();
      return;
    }

    const oldHero = activeHero;
    activeHero = nextHero;
    state.heroId = heroId;
    playerController.setHero(activeHero);

    if (oldHero) {
      oldHero.dispose();
    }
    syncOptionsUi();
  }

  function selectBiome(biomeId) {
    state.biome = biomeId;
    mazeRenderer.applyBiome(biomeId);
    syncOptionsUi();
  }

  async function startMazeGame({ regenerate = true, playFlyover = true } = {}) {
    if (isTransitioning) return;
    isTransitioning = true;
    hideVictoryOverlay();
    activeHint = null;
    mazeRenderer.clearHint();

    try {
      if (regenerate) {
        await api.generateMaze(state.rows, state.cols, state.difficulty);
      }

      const session = await api.startSession({
        playerName: 'Explorer',
        difficulty: state.difficulty,
        fogOfWar: state.fogOfWar,
        livingMaze: state.livingMaze
      });

      currentSession = session;
      sessionStartMs = performance.now();
      timerReadout.textContent = '00:00';

      mazeRenderer.buildMaze(session.maze, {
        fogOfWar: session.fogOfWar,
        visibleCells: session.visibleCells,
        fogRadius: 2
      });
      mazeRenderer.applyBiome(state.biome);

      playerController.syncSession(session, { playFlyover });
      minimap.resetSession(session);
      minimap.updateState({
        session,
        hintPos: null,
        yaw: playerController.getFacingYaw()
      });

      updateHudTelemetry();
      syncOptionsUi();
    } catch (err) {
      showToast(`Error: ${err.message}`, 3200);
    } finally {
      isTransitioning = false;
    }
  }

  async function triggerHint() {
    if (!currentSession || currentSession.completed || isTransitioning) return;
    try {
      const res = await api.requestHint();
      if (res && res.hint) {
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
    }
  }

  // Initialize curated outfit swatches
  swatchRow.innerHTML = '';
  for (const sw of OUTFIT_SWATCHES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch-btn';
    btn.title = sw.label;
    btn.dataset.color = sw.hex;
    btn.style.backgroundColor = sw.hex;
    btn.addEventListener('click', () => {
      state.outfitColor = sw.hex;
      if (activeHero) {
        activeHero.setOutfitColor(sw.hex);
      }
      syncOptionsUi();
    });
    swatchRow.appendChild(btn);
  }

  // Wire Top HUD & Drawer controls
  hintBtn.addEventListener('click', triggerHint);
  cameraBtn.addEventListener('click', () => playerController.toggleCameraMode());
  newMazeBtn.addEventListener('click', () => startMazeGame({ regenerate: true, playFlyover: true }));

  optionsToggleBtn.addEventListener('click', () => {
    const isCollapsed = optionsDrawer.classList.toggle('is-collapsed');
    optionsToggleBtn.setAttribute('aria-expanded', String(!isCollapsed));
    optionsToggleBtn.classList.toggle('is-active', !isCollapsed);
  });

  sizeSlider.addEventListener('input', () => {
    const val = Math.max(5, Math.min(20, Number(sizeSlider.value) || 10));
    sizeValueLabel.textContent = `${val} x ${val}`;
  });

  sizeSlider.addEventListener('change', () => {
    const val = Math.max(5, Math.min(20, Number(sizeSlider.value) || 10));
    state.rows = val;
    state.cols = val;
    startMazeGame({ regenerate: true, playFlyover: true });
  });

  document.querySelectorAll('[data-size]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = Number(btn.dataset.size) || 10;
      state.rows = val;
      state.cols = val;
      startMazeGame({ regenerate: true, playFlyover: true });
    });
  });

  document.querySelectorAll('[data-difficulty]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.difficulty = btn.dataset.difficulty;
      startMazeGame({ regenerate: true, playFlyover: true });
    });
  });

  document.querySelectorAll('[data-biome]').forEach((btn) => {
    btn.addEventListener('click', () => selectBiome(btn.dataset.biome));
  });

  document.querySelectorAll('[data-hero]').forEach((btn) => {
    btn.addEventListener('click', () => selectHero(btn.dataset.hero));
  });

  fogToggleBtn.addEventListener('click', async () => {
    state.fogOfWar = !state.fogOfWar;
    await startMazeGame({ regenerate: false, playFlyover: false });
    showToast(`Fog of War ${state.fogOfWar ? 'enabled' : 'disabled'}`, 1800);
  });

  livingToggleBtn.addEventListener('click', async () => {
    state.livingMaze = !state.livingMaze;
    await startMazeGame({ regenerate: false, playFlyover: false });
    showToast(
      state.livingMaze ? 'Living Maze enabled (shifts every 5 steps)' : 'Living Maze disabled',
      2200
    );
  });

  graphicsToggleBtn.addEventListener('click', () => {
    applyGraphicsPreset(state.graphicsPreset === 'high' ? 'low' : 'high');
  });

  restartBtn.addEventListener('click', () => {
    startMazeGame({ regenerate: false, playFlyover: false });
    showToast('Maze restarted', 1600);
  });

  playNewMazeBtn.addEventListener('click', () => {
    startMazeGame({ regenerate: true, playFlyover: true });
  });

  replayMazeBtn.addEventListener('click', () => {
    startMazeGame({ regenerate: false, playFlyover: false });
  });

  // Global game hotkeys (H, C, R)
  window.addEventListener('keydown', (e) => {
    const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.repeat) return;

    const k = e.key.toLowerCase();
    if (k === 'h') {
      e.preventDefault();
      triggerHint();
    } else if (k === 'c') {
      e.preventDefault();
      playerController.toggleCameraMode();
    } else if (k === 'r') {
      e.preventDefault();
      startMazeGame({ regenerate: false, playFlyover: false });
      showToast('Maze restarted', 1600);
    }
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    applyGraphicsPreset(state.graphicsPreset);
    minimap.markDirty();
  });

  // Boot initial world, hero, and 10x10 MEDIUM session with Intro Flyover
  applyGraphicsPreset('high');
  await selectHero('knight');
  await startMazeGame({ regenerate: true, playFlyover: true });
  characterManager.preloadAll().catch(() => {});

  // Read-only debug hook for automated verification
  window.__MAZEQUEST_DEBUG__ = {
    getState: () => {
      const wp = playerController.getWorldPosition();
      return {
        biome: state.biome,
        heroId: state.heroId,
        outfitColor: state.outfitColor,
        cameraMode: playerController.getCameraMode(),
        flyoverActive: playerController.isFlyoverActive(),
        graphicsPreset: state.graphicsPreset,
        fogOfWar: state.fogOfWar,
        livingMaze: state.livingMaze,
        rows: state.rows,
        cols: state.cols,
        difficulty: state.difficulty,
        activeHint,
        session: currentSession ? {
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
        fps: Number(fpsSmoothed.toFixed(1)),
        drawCalls: lastDrawCalls,
        triangles: lastTriangles
      };
    }
  };

  // Main render loop
  let prevTime = performance.now();
  let fpsAccum = 0;
  let fpsFrames = 0;
  let lastMinimapX = -999;
  let lastMinimapZ = -999;
  let lastMinimapYaw = -999;

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, Math.max(0.0001, (now - prevTime) / 1000));
    prevTime = now;
    const elapsed = now / 1000;

    playerController.update(dt);
    mazeRenderer.update(dt, elapsed);
    biomeManager.updateParticles(dt, elapsed);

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

    if (currentSession && !currentSession.completed) {
      timerReadout.textContent = formatTimer((now - sessionStartMs) / 1000);
    }

    renderer.info.reset();
    if (state.graphicsPreset === 'high') {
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
      fpsBadge.textContent = `${Math.round(fpsSmoothed)} FPS`;
      callsReadout.textContent = `${lastDrawCalls}`;
      trisReadout.textContent = `${lastTriangles.toLocaleString()}`;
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
