import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/**
 * Biome atmosphere, lighting, and particle configurations for MazeQuest 3D.
 */
export const BIOME_CONFIGS = {
  dungeon: {
    id: 'dungeon',
    label: 'Dungeon',
    subtitle: 'Torched Flagstone Vaults',
    backgroundColor: 0x0b0c10,
    fogColor: 0x0b0c10,
    fogDensityNormal: 0.032,
    fogDensityTorch: 0.125,
    envIntensity: 0.5,
    hemiSky: 0x4b5770,
    hemiGround: 0x261b14,
    hemiIntensity: 0.65,
    dirColor: 0x9bb2de,
    dirIntensity: 1.05,
    dirPosition: [10, 16, 8],
    torchColor: 0xff8c38,
    torchIntensity: 5.2,
    torchDistance: 11.5,
    torchDecay: 1.65,
    heroTorchColor: 0xff9b48,
    portalColor: 0xffb347,
    portalCoreColor: 0xfff0c2,
    runeColor: 0xe6953a,
    trimColor: 0x5c6068,
    capTint: 0xc2beb8,
    wallTint: 0xdad5ce,
    floorTint: 0xc5c2be,
    wallNormalScale: 1.15,
    floorNormalScale: 1.0,
    capNormalScale: 1.15,
    particleMode: 'rise',
    particleColor: 0xff9c45,
    particleSize: 0.09,
    particleSpeed: 0.55
  },
  jungle: {
    id: 'jungle',
    label: 'Jungle',
    subtitle: 'Overgrown Ruin Sanctum',
    backgroundColor: 0x0a1712,
    fogColor: 0x0a1712,
    fogDensityNormal: 0.028,
    fogDensityTorch: 0.115,
    envIntensity: 0.58,
    hemiSky: 0x7fd4a0,
    hemiGround: 0x26351f,
    hemiIntensity: 0.85,
    dirColor: 0xdaf2b3,
    dirIntensity: 1.35,
    dirPosition: [12, 18, 6],
    torchColor: 0x52ffa1,
    torchIntensity: 4.5,
    torchDistance: 11.0,
    torchDecay: 1.65,
    heroTorchColor: 0x9cff9e,
    portalColor: 0x3cf598,
    portalCoreColor: 0xd9ffec,
    runeColor: 0x58e694,
    trimColor: 0x4b5c49,
    capTint: 0xbfd0b6,
    wallTint: 0xd2dfd0,
    floorTint: 0xd8dfd0,
    wallNormalScale: 1.2,
    floorNormalScale: 1.05,
    capNormalScale: 1.2,
    particleMode: 'float',
    particleColor: 0xb6ff66,
    particleSize: 0.11,
    particleSpeed: 0.4
  },
  ice: {
    id: 'ice',
    label: 'Ice',
    subtitle: 'Carved Glacier Cavern',
    backgroundColor: 0x0a1522,
    fogColor: 0x0a1522,
    fogDensityNormal: 0.024,
    fogDensityTorch: 0.11,
    envIntensity: 0.88,
    hemiSky: 0xbde2ff,
    hemiGround: 0x39506a,
    hemiIntensity: 0.95,
    dirColor: 0xdeeffe,
    dirIntensity: 1.5,
    dirPosition: [9, 17, 11],
    torchColor: 0x54d8ff,
    torchIntensity: 4.9,
    torchDistance: 12.0,
    torchDecay: 1.6,
    heroTorchColor: 0x8be5ff,
    portalColor: 0x4dd7ff,
    portalCoreColor: 0xe3f9ff,
    runeColor: 0x6ce2ff,
    trimColor: 0x627c96,
    capTint: 0xdaf0ff,
    wallTint: 0xe2f2ff,
    floorTint: 0xdcebf7,
    wallNormalScale: 1.1,
    floorNormalScale: 0.85,
    capNormalScale: 1.05,
    particleMode: 'fall',
    particleColor: 0xe6f6ff,
    particleSize: 0.095,
    particleSpeed: 0.75
  }
};

/**
 * Generates a soft circular radial sprite texture on a local canvas for atmospheric points.
 */
function createParticleSprite() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.75)');
  grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.2)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates a reusable biome manager that caches PBR materials, configures PMREM reflections,
 * controls atmospheric lighting/fog, and updates ambient particles.
 */
export function createBiomeManager({ renderer, scene, manifest }) {
  const textureLoader = new THREE.TextureLoader();
  const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 4);

  // Subtle offline PBR environment reflection map
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  roomEnv.dispose();
  pmrem.dispose();

  const particleSprite = createParticleSprite();
  const materialCache = new Map();
  const loadedTextures = [];

  // Shared biome lights managed cleanly across biome & preset switches
  const hemiLight = new THREE.HemisphereLight(0x4b5770, 0x261b14, 0.65);
  const dirLight = new THREE.DirectionalLight(0x9bb2de, 1.05);
  dirLight.position.set(10, 16, 8);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(2048, 2048);
  dirLight.shadow.camera.near = 1;
  dirLight.shadow.camera.far = 45;
  const shadowSpan = 16;
  dirLight.shadow.camera.left = -shadowSpan;
  dirLight.shadow.camera.right = shadowSpan;
  dirLight.shadow.camera.top = shadowSpan;
  dirLight.shadow.camera.bottom = -shadowSpan;
  dirLight.shadow.bias = -0.0005;
  dirLight.shadow.normalBias = 0.02;

  const dirTarget = new THREE.Object3D();
  dirTarget.position.set(10, 0, 7);
  dirLight.target = dirTarget;

  scene.add(hemiLight, dirLight, dirTarget);

  // Atmospheric particle system
  const MAX_PARTICLES = 180;
  const particlePositions = new Float32Array(MAX_PARTICLES * 3);
  const particleSeeds = new Float32Array(MAX_PARTICLES);
  const particleBounds = { minX: 0.5, maxX: 22.5, minY: 0.2, maxY: 4.2, minZ: 0.5, maxZ: 15.5 };

  for (let i = 0; i < MAX_PARTICLES; i++) {
    particlePositions[i * 3] = particleBounds.minX + Math.random() * (particleBounds.maxX - particleBounds.minX);
    particlePositions[i * 3 + 1] = particleBounds.minY + Math.random() * (particleBounds.maxY - particleBounds.minY);
    particlePositions[i * 3 + 2] = particleBounds.minZ + Math.random() * (particleBounds.maxZ - particleBounds.minZ);
    particleSeeds[i] = Math.random() * Math.PI * 2;
  }

  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
  const particleMat = new THREE.PointsMaterial({
    color: 0xff9c45,
    map: particleSprite,
    size: 0.1,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true
  });
  const particlePoints = new THREE.Points(particleGeo, particleMat);
  particlePoints.frustumCulled = false;
  scene.add(particlePoints);

  let activeBiomeId = 'dungeon';
  let fogOfWarEnabled = false;
  let graphicsPreset = 'high';
  let largeMazeShadow = false;
  let timeOfDay = 'day';

  function loadTex(url, isColor, repeatX, repeatY) {
    const cleanUrl = url.startsWith('/') ? `.${url}` : url;
    const tex = textureLoader.load(cleanUrl);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = maxAnisotropy;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    loadedTextures.push(tex);
    return tex;
  }

  function getMaterials(biomeId) {
    if (materialCache.has(biomeId)) {
      return materialCache.get(biomeId);
    }
    const cfg = BIOME_CONFIGS[biomeId];
    const texPaths = manifest.biomes[biomeId].textures;

    const wallMap = loadTex(texPaths.wall.color, true, 1, 1);
    const wallNormal = loadTex(texPaths.wall.normal, false, 1, 1);
    const wallRoughness = loadTex(texPaths.wall.roughness, false, 1, 1);

    const floorMap = loadTex(texPaths.floor.color, true, 1, 1);
    const floorNormal = loadTex(texPaths.floor.normal, false, 1, 1);
    const floorRoughness = loadTex(texPaths.floor.roughness, false, 1, 1);

    const wallMat = new THREE.MeshStandardMaterial({
      color: cfg.wallTint,
      map: wallMap,
      normalMap: wallNormal,
      normalScale: new THREE.Vector2(cfg.wallNormalScale, cfg.wallNormalScale),
      roughnessMap: wallRoughness,
      roughness: biomeId === 'ice' ? 0.55 : 0.92,
      metalness: biomeId === 'ice' ? 0.08 : 0.02,
      envMapIntensity: cfg.envIntensity
    });

    const floorMat = new THREE.MeshStandardMaterial({
      color: cfg.floorTint,
      map: floorMap,
      normalMap: floorNormal,
      normalScale: new THREE.Vector2(cfg.floorNormalScale, cfg.floorNormalScale),
      roughnessMap: floorRoughness,
      roughness: biomeId === 'ice' ? 0.78 : 0.94,
      metalness: 0.02,
      envMapIntensity: cfg.envIntensity * 0.85
    });

    const trimMat = new THREE.MeshStandardMaterial({
      color: cfg.trimColor,
      map: wallMap,
      normalMap: wallNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: wallRoughness,
      roughness: biomeId === 'ice' ? 0.50 : 0.84,
      metalness: biomeId === 'ice' ? 0.10 : 0.05,
      envMapIntensity: cfg.envIntensity
    });

    // Dedicated PBR-textured wall top capstone material (carved stone slabs / mossy cobble / glacier ice)
    const useFloorForCap = biomeId === 'dungeon' || biomeId === 'jungle';
    const capMap = useFloorForCap ? floorMap : wallMap;
    const capNormal = useFloorForCap ? floorNormal : wallNormal;
    const capRoughness = useFloorForCap ? floorRoughness : wallRoughness;

    const capMat = new THREE.MeshStandardMaterial({
      color: cfg.capTint,
      map: capMap,
      normalMap: capNormal,
      normalScale: new THREE.Vector2(cfg.capNormalScale, cfg.capNormalScale),
      roughnessMap: capRoughness,
      roughness: biomeId === 'ice' ? 0.42 : 0.86,
      metalness: biomeId === 'ice' ? 0.08 : 0.03,
      envMapIntensity: cfg.envIntensity * 1.05
    });

    const bundle = { wallMat, floorMat, trimMat, capMat };
    materialCache.set(biomeId, bundle);
    return bundle;
  }

  function syncAtmosphere() {
    const cfg = BIOME_CONFIGS[activeBiomeId];
    scene.background = new THREE.Color(cfg.backgroundColor);

    const fogDensity = fogOfWarEnabled ? cfg.fogDensityTorch : cfg.fogDensityNormal;
    if (!scene.fog || !(scene.fog instanceof THREE.FogExp2)) {
      scene.fog = new THREE.FogExp2(cfg.fogColor, fogDensity);
    } else {
      scene.fog.color.setHex(cfg.fogColor);
      scene.fog.density = fogDensity;
    }

    hemiLight.color.setHex(cfg.hemiSky);
    hemiLight.groundColor.setHex(cfg.hemiGround);
    dirLight.color.setHex(cfg.dirColor);
    dirLight.position.set(cfg.dirPosition[0], cfg.dirPosition[1], cfg.dirPosition[2]);

    if (fogOfWarEnabled) {
      hemiLight.intensity = cfg.hemiIntensity * 0.16;
      dirLight.intensity = cfg.dirIntensity * 0.14;
      scene.environmentIntensity = graphicsPreset === 'high' ? cfg.envIntensity * 0.18 : 0;
    } else {
      hemiLight.intensity = cfg.hemiIntensity;
      dirLight.intensity = cfg.dirIntensity;
      scene.environmentIntensity = graphicsPreset === 'high' ? cfg.envIntensity : 0;
    }

    scene.environment = graphicsPreset === 'high' ? envTarget.texture : null;

    particleMat.color.setHex(cfg.particleColor);
    particleMat.size = cfg.particleSize;
    particleMat.opacity = fogOfWarEnabled ? 0.65 : 0.85;
    particleGeo.setDrawRange(0, graphicsPreset === 'high' ? MAX_PARTICLES : 40);
  }

  function setBiome(biomeId) {
    if (!BIOME_CONFIGS[biomeId]) {
      throw new Error(`Unknown biome: ${biomeId}`);
    }
    activeBiomeId = biomeId;
    syncAtmosphere();
    return {
      config: BIOME_CONFIGS[biomeId],
      materials: getMaterials(biomeId)
    };
  }

  function setFogOfWar(enabled) {
    fogOfWarEnabled = Boolean(enabled);
    syncAtmosphere();
  }

  function syncShadowResolution() {
    const targetShadowSize = graphicsPreset === 'low'
      ? 512
      : (largeMazeShadow ? 1024 : 2048);
    if (dirLight.shadow.mapSize.x !== targetShadowSize) {
      dirLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
      if (dirLight.shadow.map) {
        dirLight.shadow.map.dispose();
        dirLight.shadow.map = null;
      }
    }
  }

  function setGraphicsPreset(preset) {
    graphicsPreset = preset === 'low' ? 'low' : 'high';
    syncShadowResolution();
    syncAtmosphere();
  }

  function setLargeMazeShadow(isLarge) {
    const next = Boolean(isLarge);
    if (largeMazeShadow !== next) {
      largeMazeShadow = next;
      syncShadowResolution();
    }
  }

  function setParticleBounds(bounds) {
    Object.assign(particleBounds, bounds);
  }

  function updateParticles(dt, elapsed) {
    const cfg = BIOME_CONFIGS[activeBiomeId];
    const count = graphicsPreset === 'high' ? MAX_PARTICLES : 40;
    const pos = particleGeo.attributes.position.array;

    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      const seed = particleSeeds[i];

      if (cfg.particleMode === 'rise') {
        pos[idx + 1] += cfg.particleSpeed * dt * (0.7 + 0.4 * Math.sin(seed));
        pos[idx] += Math.sin(elapsed * 1.4 + seed) * 0.25 * dt;
        pos[idx + 2] += Math.cos(elapsed * 1.2 + seed) * 0.25 * dt;
        if (pos[idx + 1] > particleBounds.maxY) {
          pos[idx + 1] = particleBounds.minY;
          pos[idx] = particleBounds.minX + Math.random() * (particleBounds.maxX - particleBounds.minX);
          pos[idx + 2] = particleBounds.minZ + Math.random() * (particleBounds.maxZ - particleBounds.minZ);
        }
      } else if (cfg.particleMode === 'fall') {
        pos[idx + 1] -= cfg.particleSpeed * dt * (0.75 + 0.35 * Math.cos(seed));
        pos[idx] += Math.sin(elapsed * 1.1 + seed) * 0.32 * dt;
        pos[idx + 2] += Math.cos(elapsed * 0.9 + seed) * 0.22 * dt;
        if (pos[idx + 1] < particleBounds.minY) {
          pos[idx + 1] = particleBounds.maxY;
          pos[idx] = particleBounds.minX + Math.random() * (particleBounds.maxX - particleBounds.minX);
          pos[idx + 2] = particleBounds.minZ + Math.random() * (particleBounds.maxZ - particleBounds.minZ);
        }
      } else {
        // Gentle firefly drift in Jungle
        pos[idx] += Math.sin(elapsed * 0.9 + seed) * cfg.particleSpeed * dt;
        pos[idx + 1] += Math.sin(elapsed * 1.6 + seed * 2.1) * cfg.particleSpeed * 0.6 * dt;
        pos[idx + 2] += Math.cos(elapsed * 0.8 + seed * 1.3) * cfg.particleSpeed * dt;
        if (pos[idx + 1] < particleBounds.minY) pos[idx + 1] = particleBounds.minY + 0.2;
        if (pos[idx + 1] > particleBounds.maxY) pos[idx + 1] = particleBounds.maxY - 0.2;
      }
    }
    particleGeo.attributes.position.needsUpdate = true;
  }

  function dispose() {
    envTarget.dispose();
    particleSprite.dispose();
    particleGeo.dispose();
    particleMat.dispose();
    for (const tex of loadedTextures) {
      tex.dispose();
    }
    for (const bundle of materialCache.values()) {
      bundle.wallMat.dispose();
      bundle.floorMat.dispose();
      bundle.trimMat.dispose();
      if (bundle.capMat) bundle.capMat.dispose();
    }
    if (dirLight.shadow.map) {
      dirLight.shadow.map.dispose();
    }
  }

  return {
    getMaterials,
    getConfig: (id = activeBiomeId) => BIOME_CONFIGS[id],
    getDirLight: () => dirLight,
    getHemiLight: () => hemiLight,
    setBiome,
    setFogOfWar,
    isFogOfWar: () => fogOfWarEnabled,
    setTimeOfDay: (mode) => {
      timeOfDay = mode === 'night' ? 'night' : 'day';
    },
    getTimeOfDay: () => timeOfDay,
    getGraphicsPreset: () => graphicsPreset,
    setGraphicsPreset,
    setLargeMazeShadow,
    setParticleBounds,
    updateParticles,
    dispose
  };
}
