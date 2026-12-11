import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { createBiomeManager } from './engine/biomes.js';
import { createCharacterManager, OUTFIT_SWATCHES, clearGroupChildren } from './engine/character.js';
import { createShowcaseCorridor } from './engine/sceneBuilder.js';
import { createSkyEnvironment } from './engine/skyEnvironment.js';

const HERO_RADIUS = 0.42;
const HERO_MOVE_SPEED = 5.4;
const EXIT_TRIGGER_DIST = 1.35;

/**
 * Resolves circle-vs-AABB wall collision cleanly with axis separation for smooth wall sliding.
 */
function resolveCircleColliders(pos, radius, colliders) {
  for (const box of colliders) {
    const closestX = Math.max(box.minX, Math.min(pos.x, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(pos.z, box.maxZ));
    const dx = pos.x - closestX;
    const dz = pos.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq);
      if (dist > 1e-5) {
        const push = radius - dist;
        pos.x += (dx / dist) * push;
        pos.z += (dz / dist) * push;
      } else {
        // Fallback push toward nearest face if centered inside box
        const penLeft = Math.abs(pos.x - box.minX);
        const penRight = Math.abs(box.maxX - pos.x);
        const penTop = Math.abs(pos.z - box.minZ);
        const penBot = Math.abs(box.maxZ - pos.z);
        const minPen = Math.min(penLeft, penRight, penTop, penBot);
        if (minPen === penLeft) pos.x = box.minX - radius;
        else if (minPen === penRight) pos.x = box.maxX + radius;
        else if (minPen === penTop) pos.z = box.minZ - radius;
        else pos.z = box.maxZ + radius;
      }
    }
  }
}

/**
 * Clamps the follow camera ray so walls never occlude the hero.
 */
function clampCameraToCorridor(targetPos, desiredCamPos, colliders, margin = 0.38) {
  const dir = desiredCamPos.clone().sub(targetPos);
  const fullDist = dir.length();
  if (fullDist < 0.01) return desiredCamPos;
  dir.divideScalar(fullDist);

  let safeDist = fullDist;
  const step = 0.14;
  const probe = new THREE.Vector3();

  for (let d = step; d <= fullDist; d += step) {
    probe.copy(targetPos).addScaledVector(dir, d);
    if (probe.y > 3.18) continue;
    let blocked = false;
    for (const box of colliders) {
      if (
        probe.x >= box.minX - margin &&
        probe.x <= box.maxX + margin &&
        probe.z >= box.minZ - margin &&
        probe.z <= box.maxZ + margin
      ) {
        blocked = true;
        break;
      }
    }
    if (blocked) {
      safeDist = Math.max(1.2, d - step);
      break;
    }
  }
  return targetPos.clone().addScaledVector(dir, safeDist);
}

function lerpAngle(current, target, alpha) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

async function boot() {
  const canvas = document.getElementById('viewport');
  const hudDock = document.getElementById('hudDock');
  const collapseBtn = document.getElementById('collapseBtn');
  const statusBadge = document.getElementById('statusBadge');

  const fpsReadout = document.getElementById('fpsReadout');
  const callsReadout = document.getElementById('callsReadout');
  const trisReadout = document.getElementById('trisReadout');
  const groundReadout = document.getElementById('groundReadout');
  const animReadout = document.getElementById('animReadout');

  const fogBtn = document.getElementById('fogToggleBtn');
  const graphicsBtn = document.getElementById('graphicsToggleBtn');
  const cameraBtn = document.getElementById('cameraToggleBtn');
  const resetHeroBtn = document.getElementById('resetHeroBtn');
  const swatchRow = document.getElementById('swatchRow');

  // Load verified asset manifest
  const manifestRes = await fetch('./assets/manifest.json');
  if (!manifestRes.ok) {
    throw new Error(`Failed to load manifest.json (${manifestRes.status})`);
  }
  const manifest = await manifestRes.json();

  // Renderer setup (single persistent WebGL context across High/Low preset toggles)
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
    56,
    window.innerWidth / Math.max(1, window.innerHeight),
    0.1,
    120
  );

  // OrbitControls for Inspect mode
  const orbitControls = new OrbitControls(camera, canvas);
  orbitControls.enableDamping = true;
  orbitControls.dampingFactor = 0.08;
  orbitControls.minDistance = 1.5;
  orbitControls.maxDistance = 8.0;
  orbitControls.maxPolarAngle = Math.PI * 0.48;
  orbitControls.enabled = false;

  // Postprocessing pipeline (used on High preset)
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.34,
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
  const corridor = await createShowcaseCorridor({ scene, manifest, biomeManager });

  // Hero container & Fog-of-War torch light
  const heroGroup = new THREE.Group();
  heroGroup.position.copy(corridor.startPosition);
  scene.add(heroGroup);

  const heroAnchor = new THREE.Group();
  heroGroup.add(heroAnchor);

  const heroTorchLight = new THREE.PointLight(0xff9b48, 0, 9.5, 1.55);
  heroTorchLight.position.set(0, 1.65, 0.45);
  heroGroup.add(heroTorchLight);

  // State
  const state = {
    biome: 'dungeon',
    heroId: 'knight',
    outfitColor: OUTFIT_SWATCHES[0].hex,
    cameraMode: 'follow', // 'follow' | 'inspect'
    graphicsPreset: 'high', // 'high' | 'low'
    fogOfWar: false,
    manualAnimOverride: null,
    reachedPortal: false,
    heroFacingYaw: Math.PI / 2,
    followCamYaw: Math.PI / 2
  };

  let activeHero = null;
  let loadRequestId = 0;

  // Initialize curated color swatches UI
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
      syncHudSelection();
    });
    swatchRow.appendChild(btn);
  }

  async function selectHero(heroId) {
    const reqId = ++loadRequestId;
    statusBadge.textContent = `Loading ${heroId}...`;
    const nextHero = await characterManager.createHero(heroId, state.outfitColor);
    if (reqId !== loadRequestId) {
      nextHero.dispose();
      return;
    }

    clearGroupChildren(heroAnchor);
    if (activeHero) {
      activeHero.dispose();
    }

    activeHero = nextHero;
    activeHero.root.rotation.y = state.heroFacingYaw;
    heroAnchor.add(activeHero.root);
    state.heroId = heroId;

    const targetAnim = state.manualAnimOverride || (state.reachedPortal ? 'victory' : 'idle');
    activeHero.play(targetAnim, 0.05, true);

    groundReadout.textContent = `y=${activeHero.groundedMinY.toFixed(3)}m`;
    animReadout.textContent = activeHero.getState();
    statusBadge.textContent = `${manifest.biomes[state.biome].label} • ${activeHero.label}`;
    syncHudSelection();
  }

  function selectBiome(biomeId) {
    state.biome = biomeId;
    corridor.applyBiome(biomeId);
    const cfg = biomeManager.getConfig(biomeId);
    heroTorchLight.color.setHex(cfg.heroTorchColor);
    if (activeHero) {
      statusBadge.textContent = `${manifest.biomes[biomeId].label} • ${activeHero.label}`;
    }
    syncHudSelection();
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
    graphicsBtn.textContent = `Graphics: ${state.graphicsPreset === 'high' ? 'High' : 'Low'}`;
    graphicsBtn.classList.toggle('is-active', state.graphicsPreset === 'high');
  }

  function setFogOfWar(enabled) {
    state.fogOfWar = Boolean(enabled);
    biomeManager.setFogOfWar(state.fogOfWar);
    heroTorchLight.intensity = state.fogOfWar ? 7.5 : 0;
    fogBtn.textContent = `Fog of War (Torch): ${state.fogOfWar ? 'On' : 'Off'}`;
    fogBtn.classList.toggle('is-active', state.fogOfWar);
  }

  function setCameraMode(mode) {
    state.cameraMode = mode === 'inspect' ? 'inspect' : 'follow';
    if (state.cameraMode === 'inspect') {
      orbitControls.enabled = true;
      orbitControls.target.set(heroGroup.position.x, 1.0, heroGroup.position.z);
      // Position Inspect camera in front-diagonal of hero to show face, armor, and outfit tint
      const frontDir = new THREE.Vector3(
        Math.sin(state.heroFacingYaw),
        0,
        Math.cos(state.heroFacingYaw)
      );
      const rightDir = new THREE.Vector3(frontDir.z, 0, -frontDir.x);
      const desired = heroGroup.position.clone()
        .addScaledVector(frontDir, 2.3)
        .addScaledVector(rightDir, 1.2);
      desired.y = 1.65;
      const safePos = clampCameraToCorridor(orbitControls.target, desired, corridor.colliders, 0.35);
      camera.position.copy(safePos);
      orbitControls.update();
    } else {
      orbitControls.enabled = false;
    }
    cameraBtn.textContent = `Camera: ${state.cameraMode === 'follow' ? 'Follow' : 'Inspect'}`;
    cameraBtn.classList.toggle('is-active', state.cameraMode === 'inspect');
  }

  function resetHeroToStart() {
    heroGroup.position.copy(corridor.startPosition);
    state.heroFacingYaw = Math.PI / 2;
    state.followCamYaw = Math.PI / 2;
    state.reachedPortal = false;
    state.manualAnimOverride = null;
    if (activeHero) {
      activeHero.root.rotation.y = state.heroFacingYaw;
      activeHero.play('idle', 0.2);
      animReadout.textContent = 'idle';
    }
    if (state.cameraMode === 'inspect') {
      orbitControls.target.set(heroGroup.position.x, 1.0, heroGroup.position.z);
    }
    statusBadge.textContent = `${manifest.biomes[state.biome].label} • ${activeHero ? activeHero.label : ''}`;
    syncHudSelection();
  }

  function syncHudSelection() {
    document.querySelectorAll('[data-biome]').forEach((el) => {
      el.classList.toggle('is-active', el.dataset.biome === state.biome);
    });
    document.querySelectorAll('[data-hero]').forEach((el) => {
      el.classList.toggle('is-active', el.dataset.hero === state.heroId);
    });
    document.querySelectorAll('[data-anim]').forEach((el) => {
      const current = state.manualAnimOverride || (activeHero ? activeHero.getState() : 'idle');
      el.classList.toggle('is-active', el.dataset.anim === current);
    });
    document.querySelectorAll('.swatch-btn').forEach((el) => {
      el.classList.toggle('is-active', el.dataset.color.toLowerCase() === state.outfitColor.toLowerCase());
    });
  }

  // Wire HUD buttons
  document.querySelectorAll('[data-biome]').forEach((btn) => {
    btn.addEventListener('click', () => selectBiome(btn.dataset.biome));
  });
  document.querySelectorAll('[data-hero]').forEach((btn) => {
    btn.addEventListener('click', () => selectHero(btn.dataset.hero));
  });
  document.querySelectorAll('[data-anim]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const anim = btn.dataset.anim;
      state.manualAnimOverride = anim;
      if (activeHero) {
        activeHero.play(anim, 0.2, true);
        animReadout.textContent = activeHero.getState();
      }
      syncHudSelection();
    });
  });

  fogBtn.addEventListener('click', () => setFogOfWar(!state.fogOfWar));
  graphicsBtn.addEventListener('click', () => {
    applyGraphicsPreset(state.graphicsPreset === 'high' ? 'low' : 'high');
  });
  cameraBtn.addEventListener('click', () => {
    setCameraMode(state.cameraMode === 'follow' ? 'inspect' : 'follow');
  });
  resetHeroBtn.addEventListener('click', resetHeroToStart);

  collapseBtn.addEventListener('click', () => {
    const collapsed = hudDock.classList.toggle('is-collapsed');
    collapseBtn.textContent = collapsed ? 'Expand' : 'Collapse';
    collapseBtn.setAttribute('aria-expanded', String(!collapsed));
  });

  // Keyboard input state
  const keys = new Set();
  window.addEventListener('keydown', (e) => {
    const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea') return;
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      e.preventDefault();
      keys.add(k);
    }
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.key.toLowerCase());
  });
  window.addEventListener('blur', () => keys.clear());

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    applyGraphicsPreset(state.graphicsPreset);
  });

  // Boot initial world & hero (preload other heroes quietly in background after initial mount)
  applyGraphicsPreset('high');
  setFogOfWar(false);
  selectBiome('dungeon');
  await selectHero('knight');

  // Set initial Follow camera cleanly behind Start rune
  const initTarget = new THREE.Vector3(heroGroup.position.x + 1.0, 1.05, heroGroup.position.z);
  camera.position.set(heroGroup.position.x - 1.35, 2.2, heroGroup.position.z);
  camera.lookAt(initTarget);

  characterManager.preloadAll().catch(() => {});

  // Expose minimal read-only state hook for automated inspection in Phase 3/4 tests
  window.__MAZEQUEST_DEBUG__ = {
    getState: () => ({
      biome: state.biome,
      heroId: state.heroId,
      heroMeshCount: heroAnchor.children.length,
      outfitColor: state.outfitColor,
      cameraMode: state.cameraMode,
      graphicsPreset: state.graphicsPreset,
      fogOfWar: state.fogOfWar,
      reachedPortal: state.reachedPortal,
      heroPosition: {
        x: Number(heroGroup.position.x.toFixed(3)),
        y: Number(heroGroup.position.y.toFixed(3)),
        z: Number(heroGroup.position.z.toFixed(3))
      },
      groundedMinY: activeHero ? Number(activeHero.groundedMinY.toFixed(4)) : null,
      animState: activeHero ? activeHero.getState() : null,
      fps: Number(fpsSmoothed.toFixed(1)),
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles
    })
  };

  // Main render loop
  let prevTime = performance.now();
  let fpsAccumTime = 0;
  let fpsFrames = 0;
  let fpsSmoothed = 60;

  const camForward = new THREE.Vector3();
  const camRight = new THREE.Vector3();
  const moveVec = new THREE.Vector3();
  const followLookTarget = new THREE.Vector3();

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, Math.max(0.0001, (now - prevTime) / 1000));
    prevTime = now;
    const elapsed = now / 1000;

    // Movement input
    const fwdInput = (keys.has('w') || keys.has('arrowup') ? 1 : 0) -
      (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
    const sideInput = (keys.has('d') || keys.has('arrowright') ? 1 : 0) -
      (keys.has('a') || keys.has('arrowleft') ? 1 : 0);

    const isMoving = fwdInput !== 0 || sideInput !== 0;

    if (isMoving && activeHero) {
      state.manualAnimOverride = null;

      camera.getWorldDirection(camForward);
      camForward.y = 0;
      if (camForward.lengthSq() < 1e-5) camForward.set(1, 0, 0);
      camForward.normalize();
      camRight.set(-camForward.z, 0, camForward.x);

      moveVec.set(0, 0, 0)
        .addScaledVector(camForward, fwdInput)
        .addScaledVector(camRight, sideInput);

      if (moveVec.lengthSq() > 1e-5) {
        moveVec.normalize();
        heroGroup.position.x += moveVec.x * HERO_MOVE_SPEED * dt;
        heroGroup.position.z += moveVec.z * HERO_MOVE_SPEED * dt;
        resolveCircleColliders(heroGroup.position, HERO_RADIUS, corridor.colliders);

        const targetYaw = Math.atan2(moveVec.x, moveVec.z);
        state.heroFacingYaw = lerpAngle(state.heroFacingYaw, targetYaw, 1 - Math.exp(-14 * dt));
        activeHero.root.rotation.y = state.heroFacingYaw;
      }

      // Check exit portal trigger
      const distToExit = Math.hypot(
        heroGroup.position.x - corridor.exitPosition.x,
        heroGroup.position.z - corridor.exitPosition.z
      );
      if (distToExit <= EXIT_TRIGGER_DIST) {
        if (!state.reachedPortal) {
          state.reachedPortal = true;
          statusBadge.textContent = 'Portal Reached • Victory';
        }
        activeHero.play('victory', 0.2);
      } else {
        if (state.reachedPortal && distToExit > EXIT_TRIGGER_DIST + 0.4) {
          state.reachedPortal = false;
          statusBadge.textContent = `${manifest.biomes[state.biome].label} • ${activeHero.label}`;
        }
        activeHero.play('run', 0.16);
      }
      syncHudSelection();
    } else if (activeHero && !state.manualAnimOverride) {
      const idleOrVictory = state.reachedPortal ? 'victory' : 'idle';
      if (activeHero.getState() !== idleOrVictory) {
        activeHero.play(idleOrVictory, 0.22);
        syncHudSelection();
      }
    }

    if (activeHero) {
      activeHero.update(dt);
      animReadout.textContent = activeHero.getState();
    }

    // Update corridor lights, portal vortex, and ambient particles
    corridor.update(dt, elapsed);
    biomeManager.updateParticles(dt, elapsed);
    skyEnvironment.update(dt, elapsed, {
      biomeId: state.biome,
      timeOfDay: 'day',
      camera,
      focusPos: heroGroup.position,
      graphicsPreset: state.graphicsPreset
    });

    // Camera update
    if (state.cameraMode === 'inspect') {
      orbitControls.target.lerp(
        followLookTarget.set(heroGroup.position.x, 1.0, heroGroup.position.z),
        1 - Math.exp(-10 * dt)
      );
      orbitControls.update();
    } else {
      // Smoothly swing follow camera around the L-corner when entering Leg 2
      const desiredCornerYaw = heroGroup.position.z > 5.8 ? 0 : Math.PI / 2;
      state.followCamYaw = lerpAngle(state.followCamYaw, desiredCornerYaw, 1 - Math.exp(-3.5 * dt));

      const lookAheadX = Math.sin(state.followCamYaw);
      const lookAheadZ = Math.cos(state.followCamYaw);

      const target = followLookTarget.set(
        heroGroup.position.x + lookAheadX * 1.1,
        1.08,
        heroGroup.position.z + lookAheadZ * 1.1
      );
      const idealCam = new THREE.Vector3(
        heroGroup.position.x - lookAheadX * 2.6,
        2.25,
        heroGroup.position.z - lookAheadZ * 2.6
      );
      const safeCam = clampCameraToCorridor(
        new THREE.Vector3(heroGroup.position.x, 1.15, heroGroup.position.z),
        idealCam,
        corridor.colliders,
        0.38
      );
      camera.position.lerp(safeCam, 1 - Math.exp(-7.5 * dt));
      camera.lookAt(target);
    }

    // Render frame and measure telemetry
    renderer.info.reset();
    if (state.graphicsPreset === 'high') {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }

    fpsAccumTime += dt;
    fpsFrames += 1;
    if (fpsAccumTime >= 0.25) {
      fpsSmoothed = fpsFrames / fpsAccumTime;
      fpsReadout.textContent = `${Math.round(fpsSmoothed)}`;
      callsReadout.textContent = `${renderer.info.render.calls}`;
      trisReadout.textContent = `${renderer.info.render.triangles.toLocaleString()}`;
      fpsAccumTime = 0;
      fpsFrames = 0;
    }
  }

  requestAnimationFrame(animate);
}

boot().catch((err) => {
  console.error('Look Test boot failed:', err);
  const badge = document.getElementById('statusBadge');
  if (badge) {
    badge.textContent = `Error: ${err.message}`;
  }
});
