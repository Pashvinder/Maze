import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clearGroupChildren } from './character.js';

const PEDESTAL_TOP_Y = 0.48;
const SHOWCASE_PARTICLE_BOUNDS = {
  minX: -5.5,
  maxX: 5.5,
  minY: 0.25,
  maxY: 4.4,
  minZ: -5.5,
  maxZ: 5.5
};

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
 * Manages switching the single Three.js canvas between:
 *  - 'showcase': Lit architectural pedestal & biome chamber for Main Menu & Hero Customization
 *  - 'maze': Full 3D maze renderer + player controller for gameplay & solver preview
 */
export async function createStageController({
  scene,
  camera,
  domElement,
  manifest,
  biomeManager,
  mazeRenderer,
  playerController
}) {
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

  const showcaseGroup = new THREE.Group();
  showcaseGroup.name = 'showcase-stage-root';
  scene.add(showcaseGroup);

  const disposableGeos = [];
  const disposableMats = [];
  const disposableTex = [];

  // Grounded stone floor slab
  const floorGeo = new THREE.CylinderGeometry(11.5, 11.8, 0.24, 32);
  const floorMesh = new THREE.Mesh(floorGeo, biomeManager.getMaterials('dungeon').floorMat);
  floorMesh.position.y = -0.12;
  floorMesh.receiveShadow = true;
  showcaseGroup.add(floorMesh);
  disposableGeos.push(floorGeo);

  // Subtle concentric floor border ring
  const floorRingGeo = new THREE.RingGeometry(2.35, 2.52, 48);
  floorRingGeo.rotateX(-Math.PI / 2);
  const floorRingMat = new THREE.MeshBasicMaterial({
    color: 0xe6953a,
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide
  });
  const floorRing = new THREE.Mesh(floorRingGeo, floorRingMat);
  floorRing.position.y = 0.01;
  showcaseGroup.add(floorRing);
  disposableGeos.push(floorRingGeo);
  disposableMats.push(floorRingMat);

  // Architectural stepped stone pedestal
  const basePlinthGeo = new THREE.CylinderGeometry(1.68, 1.84, 0.22, 8);
  const basePlinth = new THREE.Mesh(basePlinthGeo, biomeManager.getMaterials('dungeon').trimMat);
  basePlinth.position.y = 0.11;
  basePlinth.castShadow = true;
  basePlinth.receiveShadow = true;
  showcaseGroup.add(basePlinth);
  disposableGeos.push(basePlinthGeo);

  // Turntable top tier (rotates with hero during Screen 1 drag)
  const turntableGroup = new THREE.Group();
  turntableGroup.name = 'hero-turntable-group';
  showcaseGroup.add(turntableGroup);

  const daisGeo = new THREE.CylinderGeometry(1.32, 1.46, 0.24, 8);
  const daisMesh = new THREE.Mesh(daisGeo, biomeManager.getMaterials('dungeon').trimMat);
  daisMesh.position.y = 0.34;
  daisMesh.castShadow = true;
  daisMesh.receiveShadow = true;
  turntableGroup.add(daisMesh);
  disposableGeos.push(daisGeo);

  const daisCapGeo = new THREE.CylinderGeometry(1.22, 1.26, 0.04, 8);
  const daisCapMesh = new THREE.Mesh(daisCapGeo, biomeManager.getMaterials('dungeon').floorMat);
  daisCapMesh.position.y = 0.46;
  daisCapMesh.receiveShadow = true;
  turntableGroup.add(daisCapMesh);
  disposableGeos.push(daisCapGeo);

  // Glowing pedestal rune ring
  const runeOuterGeo = new THREE.RingGeometry(0.86, 0.96, 36);
  runeOuterGeo.rotateX(-Math.PI / 2);
  const runeInnerGeo = new THREE.RingGeometry(0.56, 0.61, 28);
  runeInnerGeo.rotateX(-Math.PI / 2);
  const runeMat = new THREE.MeshBasicMaterial({
    color: 0xe6953a,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide
  });
  const runeOuter = new THREE.Mesh(runeOuterGeo, runeMat);
  runeOuter.position.y = PEDESTAL_TOP_Y + 0.005;
  const runeInner = new THREE.Mesh(runeInnerGeo, runeMat);
  runeInner.position.y = PEDESTAL_TOP_Y + 0.006;
  turntableGroup.add(runeOuter, runeInner);
  disposableGeos.push(runeOuterGeo, runeInnerGeo);
  disposableMats.push(runeMat);

  // Hero anchor sitting flush on pedestal top
  const heroAnchor = new THREE.Group();
  heroAnchor.position.set(0, PEDESTAL_TOP_Y, 0);
  turntableGroup.add(heroAnchor);

  // Background architectural columns + biome sconces
  const pillarBodyGeo = new THREE.BoxGeometry(0.88, 3.2, 0.88);
  const pillarPlinthGeo = new THREE.BoxGeometry(1.04, 0.26, 1.04);
  const pillarCapGeo = new THREE.BoxGeometry(1.08, 0.22, 1.08);
  disposableGeos.push(pillarBodyGeo, pillarPlinthGeo, pillarCapGeo);

  const flameGeo = new THREE.ConeGeometry(0.11, 0.28, 8);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
  const stoneBracketGeo = new THREE.BoxGeometry(0.24, 0.26, 0.34);
  const cageGeo = new THREE.CylinderGeometry(0.14, 0.11, 0.3, 6, 1, true);
  const jungleCrystalGeo = new THREE.OctahedronGeometry(0.12, 0);
  const vineRingGeo = new THREE.TorusGeometry(0.17, 0.025, 6, 16);
  const iceBowlGeo = new THREE.CylinderGeometry(0.2, 0.1, 0.16, 6);
  const iceShardGeo = new THREE.ConeGeometry(0.08, 0.3, 5);
  disposableGeos.push(flameGeo, stoneBracketGeo, cageGeo, jungleCrystalGeo, vineRingGeo, iceBowlGeo, iceShardGeo);

  const darkStoneMat = new THREE.MeshStandardMaterial({ color: 0x3b443a, roughness: 0.88 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x24282c, roughness: 0.55, metalness: 0.7 });
  const jungleCrystalMat = new THREE.MeshStandardMaterial({
    color: 0x6dffb3,
    emissive: 0x3aff91,
    emissiveIntensity: 2.1,
    roughness: 0.2
  });
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x2f6b3c, roughness: 0.8 });
  const iceSlateMat = new THREE.MeshStandardMaterial({ color: 0x4b637c, roughness: 0.45, metalness: 0.25 });
  const frostCrystalMat = new THREE.MeshStandardMaterial({
    color: 0x99ecff,
    emissive: 0x4dd7ff,
    emissiveIntensity: 2.2,
    roughness: 0.15
  });
  disposableMats.push(flameMat, darkStoneMat, ironMat, jungleCrystalMat, vineMat, iceSlateMat, frostCrystalMat);

  const biomeProps = {
    dungeon: new THREE.Group(),
    jungle: new THREE.Group(),
    ice: new THREE.Group()
  };
  showcaseGroup.add(biomeProps.dungeon, biomeProps.jungle, biomeProps.ice);

  const pillarWallMeshes = [];
  const pillarTrimMeshes = [];
  const pillarCapMeshes = [];
  const sconceLights = [];
  const animatedNodes = [];

  const pillarCoords = [
    { x: -2.65, z: -3.1, rotY: 0.16 },
    { x: 2.65, z: -3.1, rotY: -0.16 }
  ];

  pillarCoords.forEach((p, idx) => {
    const pGroup = new THREE.Group();
    pGroup.position.set(p.x, 0, p.z);
    pGroup.rotation.y = p.rotY;

    const body = new THREE.Mesh(pillarBodyGeo, biomeManager.getMaterials('dungeon').wallMat);
    body.position.y = 1.72;
    body.castShadow = true;
    body.receiveShadow = true;

    const plinth = new THREE.Mesh(pillarPlinthGeo, biomeManager.getMaterials('dungeon').trimMat);
    plinth.position.y = 0.13;
    plinth.receiveShadow = true;

    const cap = new THREE.Mesh(pillarCapGeo, biomeManager.getMaterials('dungeon').capMat);
    cap.position.y = 3.43;
    cap.receiveShadow = true;

    pGroup.add(body, plinth, cap);
    showcaseGroup.add(pGroup);
    pillarWallMeshes.push(body);
    pillarTrimMeshes.push(plinth);
    pillarCapMeshes.push(cap);

    // Sconce world anchor on front face of each pillar
    const sx = p.x + Math.sin(p.rotY) * 0.46;
    const sz = p.z + Math.cos(p.rotY) * 0.46;

    // Dungeon torch
    const dNode = new THREE.Group();
    dNode.position.set(sx, 2.05, sz);
    dNode.rotation.y = p.rotY;
    const torchClone = torchGltf.scene.clone(true);
    torchClone.scale.setScalar(1.22);
    dNode.add(torchClone);
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(0, 0.72, 0.52);
    dNode.add(flame);
    biomeProps.dungeon.add(dNode);
    animatedNodes.push({ node: flame, type: 'flame', seed: idx * 2.1 });

    // Jungle crystal lantern
    const jNode = new THREE.Group();
    jNode.position.set(sx, 2.05, sz);
    jNode.rotation.y = p.rotY;
    const jBracket = new THREE.Mesh(stoneBracketGeo, darkStoneMat);
    jBracket.position.set(0, 0.1, 0.16);
    const jVine = new THREE.Mesh(vineRingGeo, vineMat);
    jVine.position.set(0, 0.02, 0.36);
    jVine.rotation.x = Math.PI / 2;
    const jCage = new THREE.Mesh(cageGeo, ironMat);
    jCage.position.set(0, -0.14, 0.36);
    const jCrystal = new THREE.Mesh(jungleCrystalGeo, jungleCrystalMat);
    jCrystal.position.set(0, -0.14, 0.36);
    jNode.add(jBracket, jVine, jCage, jCrystal);
    biomeProps.jungle.add(jNode);
    animatedNodes.push({ node: jCrystal, type: 'crystal', seed: idx * 1.9 });

    // Ice frost brazier
    const iNode = new THREE.Group();
    iNode.position.set(sx, 2.05, sz);
    iNode.rotation.y = p.rotY;
    const iBracket = new THREE.Mesh(stoneBracketGeo, iceSlateMat);
    iBracket.position.set(0, -0.05, 0.16);
    const iBowl = new THREE.Mesh(iceBowlGeo, iceSlateMat);
    iBowl.position.set(0, 0.02, 0.36);
    const shardGroup = new THREE.Group();
    shardGroup.position.set(0, 0.14, 0.36);
    const s1 = new THREE.Mesh(iceShardGeo, frostCrystalMat);
    s1.position.set(0, 0.08, 0);
    const s2 = new THREE.Mesh(iceShardGeo, frostCrystalMat);
    s2.scale.setScalar(0.75);
    s2.position.set(-0.08, 0.02, 0.04);
    s2.rotation.z = 0.35;
    const s3 = new THREE.Mesh(iceShardGeo, frostCrystalMat);
    s3.scale.setScalar(0.72);
    s3.position.set(0.08, 0.02, -0.03);
    s3.rotation.z = -0.35;
    shardGroup.add(s1, s2, s3);
    iNode.add(iBracket, iBowl, shardGroup);
    biomeProps.ice.add(iNode);

    const pLight = new THREE.PointLight(0xff8c38, 5.0, 11.5, 1.6);
    pLight.position.set(sx + Math.sin(p.rotY) * 0.65, 2.55, sz + Math.cos(p.rotY) * 0.65);
    showcaseGroup.add(pLight);
    sconceLights.push({ light: pLight, seed: idx * 2.5 });
  });

  // Subtle neutral front-3/4 key fill so hero armor & outfit color read clearly
  const heroFillLight = new THREE.PointLight(0xfff4e6, 2.1, 10, 1.4);
  heroFillLight.position.set(1.8, 2.55, 3.2);
  showcaseGroup.add(heroFillLight);

  // Background Exit Portal Arch framing the chamber
  const portalGroup = new THREE.Group();
  portalGroup.position.set(0, 0, -4.15);
  showcaseGroup.add(portalGroup);

  const portalArch = portalGltf.scene.clone(true);
  portalArch.scale.setScalar(0.84);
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

  const portalDiscTex = createPortalDiscTexture();
  const swirlSprite = createSwirlSprite();
  disposableTex.push(portalDiscTex, swirlSprite);

  const fitRatio = 0.84 / 0.72;
  const portalCenterY = 0.98 * fitRatio;
  const discRadius = 0.63 * fitRatio;
  const ringRadius = 0.65 * fitRatio;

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
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const portalDisc = new THREE.Mesh(portalDiscGeo, portalDiscMat);
  portalDisc.position.set(0, portalCenterY, -0.04);
  portalGroup.add(portalDisc);

  const portalRingGeo = new THREE.TorusGeometry(ringRadius, 0.036, 10, 36);
  const portalRingMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a8,
    emissive: 0xffa833,
    emissiveIntensity: 2.1,
    roughness: 0.2
  });
  const portalRing = new THREE.Mesh(portalRingGeo, portalRingMat);
  portalRing.position.set(0, portalCenterY, -0.04);
  portalGroup.add(portalRing);

  const SWIRL_COUNT = 36;
  const swirlPos = new Float32Array(SWIRL_COUNT * 3);
  const swirlData = [];
  for (let i = 0; i < SWIRL_COUNT; i++) {
    const angle = (i / SWIRL_COUNT) * Math.PI * 2;
    const radius = 0.14 + Math.random() * (discRadius * 0.68);
    swirlData.push({ angle, radius, speed: 1.0 + Math.random() * 1.2 });
    swirlPos[i * 3] = Math.cos(angle) * radius;
    swirlPos[i * 3 + 1] = portalCenterY + Math.sin(angle) * radius;
    swirlPos[i * 3 + 2] = -0.06;
  }
  const swirlGeo = new THREE.BufferGeometry();
  swirlGeo.setAttribute('position', new THREE.BufferAttribute(swirlPos, 3));
  const swirlMat = new THREE.PointsMaterial({
    color: 0xfff0c2,
    map: swirlSprite,
    size: 0.11,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const swirlPoints = new THREE.Points(swirlGeo, swirlMat);
  portalGroup.add(swirlPoints);

  const portalLight = new THREE.PointLight(0xffb347, 4.2, 10, 1.5);
  portalLight.position.set(0, 1.4, 0.6);
  portalGroup.add(portalLight);

  disposableGeos.push(portalBackGeo, portalDiscGeo, portalRingGeo, swirlGeo);
  disposableMats.push(portalBackMat, portalDiscMat, portalRingMat, swirlMat);

  // Stage & interactive turntable state
  let stageMode = 'showcase'; // 'showcase' | 'maze'
  let showcaseBehavior = 'orbit'; // 'orbit' | 'turntable'
  let activeBiomeId = 'dungeon';
  let activeCfg = biomeManager.getConfig('dungeon');
  let activeHero = null;
  let heroLoadRequestId = 0;
  let flourishTimer = null;
  let flourishToken = 0;

  let turntableYaw = 0.18;
  let turntableTargetYaw = 0.18;
  let isDragging = false;
  let activePointerId = null;
  let lastPointerX = 0;

  const camDesiredPos = new THREE.Vector3(0.4, 2.0, 5.0);
  const camDesiredLook = new THREE.Vector3(-0.7, 1.32, 0);
  const currentLook = new THREE.Vector3(-0.7, 1.32, 0);

  function syncShowcaseLighting() {
    if (stageMode !== 'showcase') return;
    biomeManager.setFogOfWar(false);
    const dirLight = biomeManager.getDirLight();
    if (dirLight) {
      const dp = activeCfg.dirPosition;
      dirLight.target.position.set(0, 0.8, 0);
      dirLight.position.set(dp[0] * 0.65, dp[1] * 0.75, dp[2] * 0.65);
      const span = 7.5;
      dirLight.shadow.camera.left = -span;
      dirLight.shadow.camera.right = span;
      dirLight.shadow.camera.top = span;
      dirLight.shadow.camera.bottom = -span;
      dirLight.shadow.camera.far = 36;
      dirLight.target.updateMatrixWorld();
      dirLight.shadow.camera.updateProjectionMatrix();
    }
    if (scene.fog) {
      scene.fog.density = 0.022;
    }
  }

  function applyBiome(biomeId) {
    activeBiomeId = biomeId;
    const { config, materials } = biomeManager.setBiome(biomeId);
    activeCfg = config;

    floorMesh.material = materials.floorMat;
    daisCapMesh.material = materials.floorMat;
    daisMesh.material = materials.trimMat;
    basePlinth.material = materials.trimMat;

    for (const m of pillarWallMeshes) m.material = materials.wallMat;
    for (const m of pillarTrimMeshes) m.material = materials.trimMat;
    for (const m of pillarCapMeshes) m.material = materials.capMat || materials.trimMat;

    biomeProps.dungeon.visible = biomeId === 'dungeon';
    biomeProps.jungle.visible = biomeId === 'jungle';
    biomeProps.ice.visible = biomeId === 'ice';

    runeMat.color.setHex(config.runeColor);
    floorRingMat.color.setHex(config.runeColor);
    flameMat.color.setHex(config.torchColor);

    portalDiscMat.color.setHex(config.portalColor);
    portalRingMat.color.setHex(config.portalCoreColor);
    portalRingMat.emissive.setHex(config.portalColor);
    swirlMat.color.setHex(config.portalCoreColor);
    portalLight.color.setHex(config.portalColor);

    for (const item of sconceLights) {
      item.light.color.setHex(config.torchColor);
      item.light.distance = config.torchDistance;
      item.light.decay = config.torchDecay;
    }

    if (stageMode === 'showcase') {
      syncShowcaseLighting();
    } else {
      mazeRenderer.applyBiome(biomeId);
    }
  }

  function beginHeroLoad() {
    heroLoadRequestId += 1;
    return heroLoadRequestId;
  }

  function attachHeroToActiveStage() {
    clearGroupChildren(heroAnchor);
    if (!activeHero) {
      playerController.setHero(null);
      return;
    }
    if (stageMode === 'showcase') {
      if (activeHero.root.parent === playerController.heroGroup) {
        playerController.setHero(null);
      }
      activeHero.root.quaternion.identity();
      activeHero.root.rotation.set(0, 0, 0);
      heroAnchor.add(activeHero.root);
    } else {
      playerController.setHero(activeHero);
    }
  }

  function setHero(heroInstance, { flourish = false, requestId = null } = {}) {
    if (requestId !== null && requestId !== heroLoadRequestId) {
      if (heroInstance && typeof heroInstance.dispose === 'function') {
        heroInstance.dispose();
      }
      return false;
    }

    const prevHero = activeHero;
    if (flourishTimer) {
      clearTimeout(flourishTimer);
      flourishTimer = null;
    }
    flourishToken++;

    clearGroupChildren(heroAnchor);
    playerController.setHero(null);

    if (prevHero && prevHero !== heroInstance && typeof prevHero.dispose === 'function') {
      prevHero.dispose();
    }

    activeHero = heroInstance || null;
    attachHeroToActiveStage();

    if (activeHero && stageMode === 'showcase') {
      if (flourish) {
        const myToken = flourishToken;
        activeHero.play('victory', 0.12, true);
        flourishTimer = setTimeout(() => {
          flourishTimer = null;
          if (myToken === flourishToken && activeHero && stageMode === 'showcase') {
            activeHero.play('idle', 0.28);
          }
        }, 1350);
      } else {
        activeHero.play('idle', 0.12, true);
      }
    }
    return true;
  }

  function setMode(nextMode, options = {}) {
    const normalized = nextMode === 'maze' ? 'maze' : 'showcase';
    const prevMode = stageMode;
    stageMode = normalized;

    if (normalized === 'showcase') {
      showcaseBehavior = options.behavior === 'turntable' ? 'turntable' : 'orbit';
      showcaseGroup.visible = true;
      mazeRenderer.rootGroup.visible = false;
      playerController.heroGroup.visible = false;

      if (prevMode !== 'showcase' || options.resetYaw) {
        turntableTargetYaw = 0.16;
        if (options.snap) {
          turntableYaw = turntableTargetYaw;
        }
      }

      biomeManager.setParticleBounds(SHOWCASE_PARTICLE_BOUNDS);
      applyBiome(activeBiomeId);
      attachHeroToActiveStage();
      if (activeHero && prevMode !== 'showcase') {
        activeHero.play('idle', 0.12, true);
      }

      if (options.snap) {
        const wide = window.innerWidth >= 900;
        const targetX = wide ? -0.78 : 0;
        const camX = showcaseBehavior === 'turntable' ? 0.55 + targetX * 0.2 : 0.7;
        const camZ = showcaseBehavior === 'turntable' ? 4.35 : 5.05;
        const camY = showcaseBehavior === 'turntable' ? 1.84 : 2.02;
        camera.position.set(camX, camY, camZ);
        currentLook.set(targetX, 1.32, 0);
        camera.lookAt(currentLook);
      }
    } else {
      isDragging = false;
      activePointerId = null;
      if (domElement) {
        domElement.style.cursor = 'default';
      }
      if (flourishTimer) {
        clearTimeout(flourishTimer);
        flourishTimer = null;
      }
      flourishToken++;

      showcaseGroup.visible = false;
      mazeRenderer.rootGroup.visible = true;
      playerController.heroGroup.visible = true;

      const m = mazeRenderer.getMazeMetrics();
      if (m && m.rows > 0 && m.cols > 0) {
        biomeManager.setParticleBounds({
          minX: 0,
          maxX: m.cols * m.cellSize,
          minY: 0.25,
          maxY: m.wallHeight + 0.9,
          minZ: 0,
          maxZ: m.rows * m.cellSize
        });
      }
      attachHeroToActiveStage();
    }
  }

  function setShowcaseBehavior(behavior) {
    showcaseBehavior = behavior === 'turntable' ? 'turntable' : 'orbit';
    if (!isDragging && domElement) {
      domElement.style.cursor = (stageMode === 'showcase' && showcaseBehavior === 'turntable') ? 'grab' : 'default';
    }
  }

  // Interactive mouse-drag turntable rotation on Screen 1
  function onPointerDown(e) {
    if (stageMode !== 'showcase' || showcaseBehavior !== 'turntable') return;
    if (e.button !== undefined && e.button !== 0) return;
    isDragging = true;
    activePointerId = e.pointerId;
    lastPointerX = e.clientX;
    if (domElement) {
      domElement.style.cursor = 'grabbing';
      if (domElement.setPointerCapture) {
        try {
          domElement.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if synthetic event
        }
      }
    }
  }

  function onPointerMove(e) {
    if (!isDragging || stageMode !== 'showcase' || showcaseBehavior !== 'turntable') return;
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    const dx = e.clientX - lastPointerX;
    lastPointerX = e.clientX;
    turntableTargetYaw += dx * 0.011;
  }

  function onPointerUp(e) {
    if (!isDragging) return;
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    isDragging = false;
    activePointerId = null;
    if (domElement) {
      domElement.style.cursor = (stageMode === 'showcase' && showcaseBehavior === 'turntable') ? 'grab' : 'default';
      if (domElement.releasePointerCapture) {
        try {
          domElement.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
      }
    }
  }

  if (domElement) {
    domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  }

  function update(dt, elapsed, torchLightMultiplier = 1.0) {
    if (stageMode === 'maze') {
      playerController.update(dt);
      mazeRenderer.update(dt, elapsed, torchLightMultiplier);
      biomeManager.updateParticles(dt, elapsed);
      return;
    }

    // Showcase Stage update
    if (activeHero) {
      activeHero.update(dt);
    }

    // Smooth turntable rotation (gentle reset toward 3/4 stance on non-turntable screens)
    if (showcaseBehavior !== 'turntable') {
      turntableTargetYaw = 0.16;
    }
    turntableYaw += (turntableTargetYaw - turntableYaw) * (1 - Math.exp(-12 * dt));
    turntableGroup.rotation.y = turntableYaw;

    // Pedestal rune rotation
    runeInner.rotation.z -= dt * 0.45;
    runeOuter.rotation.z += dt * 0.2;

    // Flicker showcase sconce lights & flames/crystals
    for (const item of sconceLights) {
      const n = Math.sin(elapsed * 7.2 + item.seed) * 0.11 + Math.sin(elapsed * 13.1 + item.seed * 1.8) * 0.07;
      const mult = activeCfg.id === 'dungeon' ? (1 + n) : (1 + n * 0.45);
      item.light.intensity = activeCfg.torchIntensity * mult * torchLightMultiplier;
    }

    for (const anim of animatedNodes) {
      if (anim.type === 'flame') {
        const s = 1 + Math.sin(elapsed * 11 + anim.seed) * 0.15;
        anim.node.scale.set(1, s, 1);
      } else if (anim.type === 'crystal') {
        anim.node.rotation.y += dt * 0.9;
        anim.node.position.y = -0.14 + Math.sin(elapsed * 2.2 + anim.seed) * 0.03;
      }
    }

    // Portal vortex animation
    portalDisc.rotation.z -= dt * 1.25;
    portalLight.intensity = 4.0 + Math.sin(elapsed * 3.1) * 0.6;
    const pArr = swirlGeo.attributes.position.array;
    for (let i = 0; i < SWIRL_COUNT; i++) {
      const d = swirlData[i];
      d.angle += dt * d.speed;
      pArr[i * 3] = Math.cos(d.angle) * d.radius;
      pArr[i * 3 + 1] = portalCenterY + Math.sin(d.angle) * d.radius;
      pArr[i * 3 + 2] = -0.06 + Math.sin(elapsed * 2 + i) * 0.05;
    }
    swirlGeo.attributes.position.needsUpdate = true;

    biomeManager.updateParticles(dt, elapsed);

    // Camera framing: slow smooth orbit on Main Menu/backdrops vs crisp fixed inspect on Hero turntable
    const wide = window.innerWidth >= 900;
    const targetX = wide ? -0.78 : 0;

    if (showcaseBehavior === 'turntable') {
      camDesiredLook.set(targetX, 1.32, 0);
      camDesiredPos.set(0.55 + targetX * 0.2, 1.84, 4.35);
    } else {
      const orbitAngle = Math.sin(elapsed * 0.22) * 0.42 + 0.16;
      const radius = 5.05;
      camDesiredLook.set(targetX, 1.34, 0);
      camDesiredPos.set(
        Math.sin(orbitAngle) * radius + targetX * 0.3,
        2.02 + Math.sin(elapsed * 0.35) * 0.1,
        Math.cos(orbitAngle) * radius
      );
    }

    const camAlpha = 1 - Math.exp(-5.5 * dt);
    camera.position.lerp(camDesiredPos, camAlpha);
    currentLook.lerp(camDesiredLook, camAlpha);
    camera.lookAt(currentLook);
  }

  function dispose() {
    if (flourishTimer) clearTimeout(flourishTimer);
    if (domElement) {
      domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    }
    for (const g of disposableGeos) g.dispose();
    for (const m of disposableMats) m.dispose();
    for (const t of disposableTex) t.dispose();
  }

  return {
    showcaseGroup,
    setMode,
    setShowcaseBehavior,
    getMode: () => stageMode,
    getBehavior: () => showcaseBehavior,
    getTurntableYaw: () => turntableYaw,
    setTurntableYaw: (yaw) => {
      turntableTargetYaw = yaw;
      turntableYaw = yaw;
    },
    applyBiome,
    beginHeroLoad,
    setHero,
    getHeroAnchorCount: () => heroAnchor.children.length,
    getCurrentLoadRequestId: () => heroLoadRequestId,
    update,
    dispose
  };
}
