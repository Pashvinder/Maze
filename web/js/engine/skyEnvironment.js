import * as THREE from 'three';

const SKY_THEMES = {
  dungeon: {
    day: {
      zenith: 0x3b526e,
      mid: 0x5c7694,
      horizon: 0x8ea4bd,
      ground: 0x262d36,
      skirt: 0x2d343d,
      sunGlow: 0xffe4b5,
      hemiSky: 0x9eb8d6,
      hemiGround: 0x3a322c,
      hemiIntensity: 0.92,
      dirColor: 0xfff0d6,
      dirIntensity: 1.55,
      cloudColor: 0xe6ecf2,
      cloudOpacity: 0.72
    },
    night: {
      zenith: 0x101826,
      mid: 0x182538,
      horizon: 0x26384f,
      ground: 0x141920,
      skirt: 0x171c23,
      sunGlow: 0x9bb8db,
      hemiSky: 0x536685,
      hemiGround: 0x231d19,
      hemiIntensity: 0.68,
      dirColor: 0xa6bee6,
      dirIntensity: 1.05,
      cloudColor: 0x3a4a5e,
      cloudOpacity: 0.42
    }
  },
  jungle: {
    day: {
      zenith: 0x2d6da3,
      mid: 0x5c9ac4,
      horizon: 0xa6cfd9,
      ground: 0x243828,
      skirt: 0x2a3f2d,
      sunGlow: 0xfff0c2,
      hemiSky: 0xa8deb8,
      hemiGround: 0x324228,
      hemiIntensity: 1.02,
      dirColor: 0xfff3cf,
      dirIntensity: 1.65,
      cloudColor: 0xf0f4ef,
      cloudOpacity: 0.78
    },
    night: {
      zenith: 0x0e1d26,
      mid: 0x162c36,
      horizon: 0x234247,
      ground: 0x131f19,
      skirt: 0x15221b,
      sunGlow: 0x92d4c2,
      hemiSky: 0x62a882,
      hemiGround: 0x1e2b1b,
      hemiIntensity: 0.78,
      dirColor: 0xb7d9c2,
      dirIntensity: 1.15,
      cloudColor: 0x334d4b,
      cloudOpacity: 0.42
    }
  },
  ice: {
    day: {
      zenith: 0x3e6fa3,
      mid: 0x73a2cf,
      horizon: 0xc2dced,
      ground: 0x3b4d5e,
      skirt: 0x455a6e,
      sunGlow: 0xfff8e6,
      hemiSky: 0xc7e5ff,
      hemiGround: 0x4b627a,
      hemiIntensity: 1.08,
      dirColor: 0xf2f7ff,
      dirIntensity: 1.72,
      cloudColor: 0xf2f6fa,
      cloudOpacity: 0.74
    },
    night: {
      zenith: 0x111f33,
      mid: 0x1a304a,
      horizon: 0x2a4966,
      ground: 0x162330,
      skirt: 0x192736,
      sunGlow: 0xa6dcff,
      hemiSky: 0x89b8de,
      hemiGround: 0x2d4157,
      hemiIntensity: 0.85,
      dirColor: 0xc2dff7,
      dirIntensity: 1.25,
      cloudColor: 0x3b5570,
      cloudOpacity: 0.46
    }
  }
};

function createGlowSpriteTexture(innerColor, outerColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.35, outerColor);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContrailTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0.75)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural Living Sky & Atmosphere controller:
 *  - Smooth gradient Sky Dome (zenith -> horizon -> ground) + distant Horizon Skirt
 *  - Smooth Day / Night cycle interpolation
 *  - 3D Sun + corona (Day), 3D Moon + halo & twinkling Starfield (Night)
 *  - Drifting stylized 3D cloud clusters
 *  - Animated wing-flapping bird flocks & distant cruising aircraft with contrails/beacons
 */
export function createSkyEnvironment({ scene, biomeManager }) {
  const envGroup = new THREE.Group();
  envGroup.name = 'living-sky-environment';
  scene.add(envGroup);

  // Camera-centered celestial dome group
  const domeGroup = new THREE.Group();
  domeGroup.name = 'sky-dome-group';
  envGroup.add(domeGroup);

  // World-space ambient flying objects group
  const aerialGroup = new THREE.Group();
  aerialGroup.name = 'sky-aerial-group';
  envGroup.add(aerialGroup);

  const disposableGeos = [];
  const disposableMats = [];
  const disposableTex = [];

  // 1. Procedural Sky Dome Shader
  const skyUniforms = {
    uZenithColor: { value: new THREE.Color(SKY_THEMES.dungeon.day.zenith) },
    uMidColor: { value: new THREE.Color(SKY_THEMES.dungeon.day.mid) },
    uHorizonColor: { value: new THREE.Color(SKY_THEMES.dungeon.day.horizon) },
    uGroundColor: { value: new THREE.Color(SKY_THEMES.dungeon.day.ground) },
    uCelestialDir: { value: new THREE.Vector3(0.45, 0.65, -0.6).normalize() },
    uCelestialGlow: { value: new THREE.Color(SKY_THEMES.dungeon.day.sunGlow) },
    uNightBlend: { value: 0.0 }
  };

  const skyGeo = new THREE.SphereGeometry(410, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenithColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uCelestialDir;
      uniform vec3 uCelestialGlow;
      uniform float uNightBlend;
      varying vec3 vWorldDir;
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;
        vec3 col;
        if (h >= 0.0) {
          float lowMix = smoothstep(0.0, 0.24, h);
          float highMix = smoothstep(0.18, 0.82, h);
          col = mix(uHorizonColor, uMidColor, lowMix);
          col = mix(col, uZenithColor, highMix);
        } else {
          float downMix = smoothstep(0.0, -0.35, h);
          col = mix(uHorizonColor, uGroundColor, downMix);
        }
        float sunDot = max(0.0, dot(dir, normalize(uCelestialDir)));
        float halo = pow(sunDot, mix(14.0, 26.0, uNightBlend)) * mix(0.38, 0.22, uNightBlend);
        float horizonRim = pow(sunDot, 4.0) * (1.0 - smoothstep(0.0, 0.45, abs(h))) * mix(0.24, 0.08, uNightBlend);
        col += uCelestialGlow * (halo + horizonRim);
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.renderOrder = -100;
  skyMesh.frustumCulled = false;
  domeGroup.add(skyMesh);
  disposableGeos.push(skyGeo);
  disposableMats.push(skyMat);

  // 2. Distant Horizon Terrain / Mist Skirt (eliminates empty black void below maze & showcase)
  const skirtUniforms = {
    uInnerColor: { value: new THREE.Color(SKY_THEMES.dungeon.day.skirt) },
    uHorizonColor: { value: new THREE.Color(SKY_THEMES.dungeon.day.horizon) }
  };
  const skirtGeo = new THREE.CircleGeometry(430, 48);
  skirtGeo.rotateX(-Math.PI / 2);
  const skirtMat = new THREE.ShaderMaterial({
    uniforms: skirtUniforms,
    depthWrite: true,
    fog: false,
    vertexShader: `
      varying vec2 vLocalXZ;
      void main() {
        vLocalXZ = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uInnerColor;
      uniform vec3 uHorizonColor;
      varying vec2 vLocalXZ;
      void main() {
        float dist = length(vLocalXZ);
        float mist = smoothstep(35.0, 340.0, dist);
        vec3 col = mix(uInnerColor, uHorizonColor, mist);
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const horizonMesh = new THREE.Mesh(skirtGeo, skirtMat);
  horizonMesh.position.set(0, -0.28, 0);
  horizonMesh.renderOrder = -90;
  horizonMesh.frustumCulled = false;
  envGroup.add(horizonMesh);
  disposableGeos.push(skirtGeo);
  disposableMats.push(skirtMat);

  // 3. 3D Sun & Corona (Day)
  const sunTex = createGlowSpriteTexture('rgba(255, 248, 224, 0.95)', 'rgba(255, 210, 140, 0.25)');
  disposableTex.push(sunTex);

  const sunGroup = new THREE.Group();
  sunGroup.name = 'sky-sun';
  const sunGeo = new THREE.SphereGeometry(13.5, 20, 16);
  const sunMat = new THREE.MeshBasicMaterial({ color: 0xfff4d4, fog: false });
  const sunSphere = new THREE.Mesh(sunGeo, sunMat);
  const sunGlowMat = new THREE.SpriteMaterial({
    map: sunTex,
    color: 0xffdf9e,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false
  });
  const sunGlow = new THREE.Sprite(sunGlowMat);
  sunGlow.scale.set(82, 82, 1);
  sunGroup.add(sunSphere, sunGlow);
  domeGroup.add(sunGroup);
  disposableGeos.push(sunGeo);
  disposableMats.push(sunMat, sunGlowMat);

  // 4. 3D Moon & Halo (Night)
  const moonTex = createGlowSpriteTexture('rgba(232, 242, 255, 0.85)', 'rgba(140, 175, 225, 0.22)');
  disposableTex.push(moonTex);

  const moonGroup = new THREE.Group();
  moonGroup.name = 'sky-moon';
  const moonGeo = new THREE.SphereGeometry(10.5, 20, 16);
  const moonMat = new THREE.MeshBasicMaterial({ color: 0xe8eef8, fog: false });
  const moonSphere = new THREE.Mesh(moonGeo, moonMat);
  const moonGlowMat = new THREE.SpriteMaterial({
    map: moonTex,
    color: 0xb0c9eb,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false
  });
  const moonGlow = new THREE.Sprite(moonGlowMat);
  moonGlow.scale.set(58, 58, 1);
  moonGroup.add(moonSphere, moonGlow);
  domeGroup.add(moonGroup);
  disposableGeos.push(moonGeo);
  disposableMats.push(moonMat, moonGlowMat);

  // 5. Twinkling Starfield (Night)
  const MAX_STARS = 440;
  const LOW_STARS = 140;
  const starPositions = new Float32Array(MAX_STARS * 3);
  const starColors = new Float32Array(MAX_STARS * 3);
  const starPalette = [
    new THREE.Color(0xeef4ff),
    new THREE.Color(0xcbdfff),
    new THREE.Color(0xfff0d9)
  ];
  for (let i = 0; i < MAX_STARS; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.06 + Math.random() * 0.94);
    const r = 382;
    starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPositions[i * 3 + 1] = r * Math.cos(phi);
    starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

    const c = starPalette[i % starPalette.length];
    const b = 0.65 + Math.random() * 0.35;
    starColors[i * 3] = c.r * b;
    starColors[i * 3 + 1] = c.g * b;
    starColors[i * 3 + 2] = c.b * b;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  const starMat = new THREE.PointsMaterial({
    size: 2.3,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false
  });
  const starPoints = new THREE.Points(starGeo, starMat);
  starPoints.name = 'sky-stars';
  starPoints.frustumCulled = false;
  domeGroup.add(starPoints);
  disposableGeos.push(starGeo);
  disposableMats.push(starMat);

  // 6. Drifting Stylized 3D Cloud Clusters
  const cloudGroup = new THREE.Group();
  cloudGroup.name = 'sky-clouds';
  domeGroup.add(cloudGroup);

  const cloudPuffGeo = new THREE.IcosahedronGeometry(1, 1);
  const cloudMat = new THREE.MeshBasicMaterial({
    color: 0xe6ecf2,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    fog: false
  });
  disposableGeos.push(cloudPuffGeo);
  disposableMats.push(cloudMat);

  const CLOUD_COUNT = 11;
  const LOW_CLOUDS = 5;
  const clouds = [];
  for (let i = 0; i < CLOUD_COUNT; i++) {
    const cluster = new THREE.Group();
    const puffCount = 3 + (i % 3);
    for (let p = 0; p < puffCount; p++) {
      const puff = new THREE.Mesh(cloudPuffGeo, cloudMat);
      const scaleXZ = 6.5 + ((i * 3 + p * 7) % 5) * 2.2;
      puff.scale.set(scaleXZ * 1.25, scaleXZ * 0.42, scaleXZ);
      puff.position.set((p - (puffCount - 1) * 0.5) * 6.5, (p % 2) * 1.6, ((p * 2) % 3 - 1) * 2.4);
      cluster.add(puff);
    }
    const angle = (i / CLOUD_COUNT) * Math.PI * 2 + (i % 2) * 0.35;
    const radius = 155 + (i % 4) * 38;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = 48 + (i % 5) * 16;
    cluster.position.set(x, y, z);
    cluster.rotation.y = Math.atan2(-x, -z);
    cloudGroup.add(cluster);
    clouds.push({
      node: cluster,
      x,
      y,
      z,
      speed: 1.6 + (i % 4) * 0.55
    });
  }

  // 7. Animated Gliding & Flapping Bird Flocks
  const birdFlockGroup = new THREE.Group();
  birdFlockGroup.name = 'sky-birds';
  aerialGroup.add(birdFlockGroup);

  const birdBodyGeo = new THREE.BoxGeometry(0.14, 0.10, 0.46);
  const birdWingGeo = new THREE.PlaneGeometry(0.46, 0.22);
  birdWingGeo.translate(0.23, 0, 0);
  birdWingGeo.rotateX(-Math.PI / 2);

  const birdDayMat = new THREE.MeshBasicMaterial({ color: 0x262c35, side: THREE.DoubleSide, fog: false });
  const birdNightMat = new THREE.MeshBasicMaterial({ color: 0x0f131a, side: THREE.DoubleSide, fog: false });
  disposableGeos.push(birdBodyGeo, birdWingGeo);
  disposableMats.push(birdDayMat, birdNightMat);

  const TOTAL_BIRDS = 14;
  const LOW_BIRDS = 6;
  const birds = [];
  for (let i = 0; i < TOTAL_BIRDS; i++) {
    const flockIdx = i % 3;
    const root = new THREE.Group();
    const body = new THREE.Mesh(birdBodyGeo, birdDayMat);
    const leftWingPivot = new THREE.Group();
    const rightWingPivot = new THREE.Group();
    const leftWing = new THREE.Mesh(birdWingGeo, birdDayMat);
    const rightWing = new THREE.Mesh(birdWingGeo, birdDayMat);
    rightWing.scale.x = -1;

    leftWingPivot.add(leftWing);
    rightWingPivot.add(rightWing);
    root.add(body, leftWingPivot, rightWingPivot);
    root.scale.setScalar(1.05 + (i % 3) * 0.22);
    birdFlockGroup.add(root);

    birds.push({
      index: i,
      flockIdx,
      root,
      body,
      leftWing,
      rightWing,
      leftWingPivot,
      rightWingPivot,
      orbitRadius: 20 + flockIdx * 11 + (i % 4) * 2.5,
      angularSpeed: (flockIdx % 2 === 0 ? 1 : -1) * (0.22 + flockIdx * 0.05),
      angleOffset: (i / TOTAL_BIRDS) * Math.PI * 2 + flockIdx * 1.4,
      heightOffset: (flockIdx * 4.5) + (i % 3) * 1.4,
      flapFreq: 7.2 + (i % 5) * 0.8,
      flapPhase: i * 1.37
    });
  }

  // 8. Distant High-Altitude Stylized Planes + Contrails + Nav Beacons
  const planeGroup = new THREE.Group();
  planeGroup.name = 'sky-planes';
  aerialGroup.add(planeGroup);

  const fuselageGeo = new THREE.CylinderGeometry(0.18, 0.14, 2.2, 8);
  fuselageGeo.rotateX(Math.PI / 2);
  const wingGeo = new THREE.BoxGeometry(2.7, 0.06, 0.56);
  const tailWingGeo = new THREE.BoxGeometry(0.95, 0.05, 0.32);
  const finGeo = new THREE.BoxGeometry(0.06, 0.45, 0.36);
  const beaconGeo = new THREE.SphereGeometry(0.14, 8, 8);
  const contrailGeo = new THREE.PlaneGeometry(0.5, 22);
  contrailGeo.rotateX(-Math.PI / 2);
  contrailGeo.translate(0, 0, -12.1);

  const contrailTex = createContrailTexture();
  disposableTex.push(contrailTex);

  const planeBodyMat = new THREE.MeshBasicMaterial({ color: 0xcbd2da, fog: false });
  const planeAccentMat = new THREE.MeshBasicMaterial({ color: 0x5c7591, fog: false });
  const contrailMat = new THREE.MeshBasicMaterial({
    map: contrailTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false
  });
  const redBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff5a5a, fog: false });
  const whiteBeaconMat = new THREE.MeshBasicMaterial({ color: 0xf4f7ff, fog: false });

  disposableGeos.push(fuselageGeo, wingGeo, tailWingGeo, finGeo, beaconGeo, contrailGeo);
  disposableMats.push(planeBodyMat, planeAccentMat, contrailMat, redBeaconMat, whiteBeaconMat);

  const TOTAL_PLANES = 2;
  const planes = [];
  for (let i = 0; i < TOTAL_PLANES; i++) {
    const root = new THREE.Group();
    const fuselage = new THREE.Mesh(fuselageGeo, planeBodyMat);
    const wing = new THREE.Mesh(wingGeo, planeBodyMat);
    wing.position.set(0, 0, 0.12);
    const tailWing = new THREE.Mesh(tailWingGeo, planeAccentMat);
    tailWing.position.set(0, 0.05, -0.88);
    const fin = new THREE.Mesh(finGeo, planeAccentMat);
    fin.position.set(0, 0.24, -0.88);

    const portBeacon = new THREE.Mesh(beaconGeo, redBeaconMat);
    portBeacon.position.set(-1.32, 0.05, 0.06);
    const tailBeacon = new THREE.Mesh(beaconGeo, whiteBeaconMat);
    tailBeacon.position.set(0, 0.46, -0.95);

    const contrail = new THREE.Mesh(contrailGeo, contrailMat);
    contrail.position.set(0, 0, 0);

    root.add(fuselage, wing, tailWing, fin, portBeacon, tailBeacon, contrail);
    root.scale.setScalar(1.35);
    planeGroup.add(root);

    planes.push({
      index: i,
      root,
      portBeacon,
      tailBeacon,
      contrail,
      radiusX: 118 + i * 44,
      radiusZ: 96 + i * 38,
      speed: i === 0 ? 0.085 : -0.068,
      phase: i * 2.4,
      heightOffset: i * 16
    });
  }

  // Reusable color interpolation helpers
  const tmpColorA = new THREE.Color();
  const tmpColorB = new THREE.Color();
  const sunDir = new THREE.Vector3();
  const moonDir = new THREE.Vector3();
  const prevPos = new THREE.Vector3();

  let nightBlend = 0; // 0 = full day, 1 = full night
  let initialized = false;
  let lastSunPos = new THREE.Vector3();

  function lerpThemeColors(biomeId, nightAmt) {
    const theme = SKY_THEMES[biomeId] || SKY_THEMES.dungeon;
    const d = theme.day;
    const n = theme.night;

    skyUniforms.uZenithColor.value.setHex(d.zenith).lerp(tmpColorB.setHex(n.zenith), nightAmt);
    skyUniforms.uMidColor.value.setHex(d.mid).lerp(tmpColorB.setHex(n.mid), nightAmt);
    skyUniforms.uHorizonColor.value.setHex(d.horizon).lerp(tmpColorB.setHex(n.horizon), nightAmt);
    skyUniforms.uGroundColor.value.setHex(d.ground).lerp(tmpColorB.setHex(n.ground), nightAmt);
    skyUniforms.uCelestialGlow.value.setHex(d.sunGlow).lerp(tmpColorB.setHex(n.sunGlow), nightAmt);
    skyUniforms.uNightBlend.value = nightAmt;

    skirtUniforms.uInnerColor.value.setHex(d.skirt).lerp(tmpColorB.setHex(n.skirt), nightAmt);
    skirtUniforms.uHorizonColor.value.copy(skyUniforms.uHorizonColor.value);

    // Sync scene.background & fog.color smoothly
    if (!scene.background || !(scene.background instanceof THREE.Color)) {
      scene.background = skyUniforms.uHorizonColor.value.clone();
    } else {
      scene.background.copy(skyUniforms.uHorizonColor.value);
    }
    if (scene.fog) {
      scene.fog.color.copy(skyUniforms.uHorizonColor.value);
    }

    cloudMat.color.setHex(d.cloudColor).lerp(tmpColorB.setHex(n.cloudColor), nightAmt);
    cloudMat.opacity = d.cloudOpacity + (n.cloudOpacity - d.cloudOpacity) * nightAmt;

    // Update hemisphere & directional lights based on biome + Day/Night + Fog of War
    const hemiLight = biomeManager.getHemiLight ? biomeManager.getHemiLight() : null;
    const dirLight = biomeManager.getDirLight ? biomeManager.getDirLight() : null;
    const fow = biomeManager.isFogOfWar ? biomeManager.isFogOfWar() : false;
    const cfg = biomeManager.getConfig(biomeId);

    if (hemiLight) {
      hemiLight.color.setHex(d.hemiSky).lerp(tmpColorB.setHex(n.hemiSky), nightAmt);
      hemiLight.groundColor.setHex(d.hemiGround).lerp(tmpColorB.setHex(n.hemiGround), nightAmt);
      const baseHemiInt = d.hemiIntensity + (n.hemiIntensity - d.hemiIntensity) * nightAmt;
      hemiLight.intensity = fow ? baseHemiInt * 0.18 : baseHemiInt;
    }

    if (dirLight) {
      dirLight.color.setHex(d.dirColor).lerp(tmpColorB.setHex(n.dirColor), nightAmt);
      const baseDirInt = d.dirIntensity + (n.dirIntensity - d.dirIntensity) * nightAmt;
      dirLight.intensity = fow ? baseDirInt * 0.16 : baseDirInt;
    }

    if (scene.environment !== null && cfg) {
      const envBase = cfg.envIntensity * (1.15 - 0.25 * nightAmt);
      scene.environmentIntensity = biomeManager.getGraphicsPreset && biomeManager.getGraphicsPreset() === 'high'
        ? (fow ? envBase * 0.2 : envBase)
        : 0;
    }
  }

  function update(dt, elapsed, {
    biomeId = 'dungeon',
    timeOfDay = 'day',
    camera = null,
    focusPos = null,
    graphicsPreset = 'high',
    snap = false
  } = {}) {
    const targetNight = timeOfDay === 'night' ? 1.0 : 0.0;
    if (!initialized || snap) {
      nightBlend = targetNight;
      initialized = true;
    } else {
      const alpha = 1 - Math.exp(-3.6 * Math.max(0.001, dt));
      nightBlend += (targetNight - nightBlend) * alpha;
      if (Math.abs(targetNight - nightBlend) < 0.002) {
        nightBlend = targetNight;
      }
    }

    const isLow = graphicsPreset === 'low';

    // Keep Sky Dome centered on camera position; horizon skirt centered horizontally below world
    if (camera) {
      domeGroup.position.copy(camera.position);
      horizonMesh.position.set(camera.position.x, -0.28, camera.position.z);
    }

    // Sun & Moon arc interpolation
    const sunElev = THREE.MathUtils.lerp(0.64, -0.26, nightBlend);
    const moonElev = THREE.MathUtils.lerp(-0.26, 0.66, nightBlend);
    const sunAz = 0.72 + Math.sin(elapsed * 0.015) * 0.08;
    const moonAz = sunAz + Math.PI;

    sunDir.set(
      Math.cos(sunElev) * Math.sin(sunAz),
      Math.sin(sunElev),
      -Math.cos(sunElev) * Math.cos(sunAz)
    ).normalize();
    moonDir.set(
      Math.cos(moonElev) * Math.sin(moonAz),
      Math.sin(moonElev),
      -Math.cos(moonElev) * Math.cos(moonAz)
    ).normalize();

    sunGroup.position.copy(sunDir).multiplyScalar(340);
    sunGroup.visible = sunDir.y > -0.08 && nightBlend < 0.96;
    sunGlowMat.opacity = Math.max(0, 0.74 * (1 - nightBlend * 1.15));

    moonGroup.position.copy(moonDir).multiplyScalar(340);
    moonGroup.visible = moonDir.y > -0.08 && nightBlend > 0.04;
    moonGlowMat.opacity = Math.max(0, 0.68 * Math.min(1, nightBlend * 1.2));

    skyUniforms.uCelestialDir.value.copy(nightBlend < 0.5 ? sunDir : moonDir);

    // Twinkling Starfield
    starGeo.setDrawRange(0, isLow ? LOW_STARS : MAX_STARS);
    const starVis = THREE.MathUtils.smoothstep(nightBlend, 0.22, 0.88);
    starPoints.visible = starVis > 0.01;
    if (starPoints.visible) {
      starMat.opacity = starVis * (0.76 + Math.sin(elapsed * 1.9) * 0.12);
      starPoints.rotation.y = elapsed * 0.004;
    }

    // Drifting Clouds
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      if (isLow && i >= LOW_CLOUDS) {
        c.node.visible = false;
        continue;
      }
      c.node.visible = true;
      c.x += c.speed * dt;
      if (c.x > 260) c.x = -260;
      c.node.position.set(c.x, c.y, c.z);
    }

    // Aerial focus center & altitude adaptation (stays visible in Showcase, Follow, and 100x100 Overview)
    const fx = focusPos ? focusPos.x : (camera ? camera.position.x : 0);
    const fz = focusPos ? focusPos.z : (camera ? camera.position.z : 0);
    const camY = camera ? camera.position.y : 12;
    const birdAltBase = Math.max(13.5, Math.min(camY * 0.54, 92));
    const planeAltBase = Math.max(32.0, Math.min(camY * 0.66, 138));

    // Animated Birds
    const activeBirdMat = nightBlend > 0.55 ? birdNightMat : birdDayMat;
    const birdLimit = isLow ? LOW_BIRDS : TOTAL_BIRDS;
    const isDeepNight = nightBlend > 0.72;
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      const allowedByPreset = i < birdLimit;
      const allowedAtNight = !isDeepNight || i < 3;
      b.root.visible = allowedByPreset && allowedAtNight;
      if (!b.root.visible) continue;

      if (b.body.material !== activeBirdMat) {
        b.body.material = activeBirdMat;
        b.leftWing.material = activeBirdMat;
        b.rightWing.material = activeBirdMat;
      }

      const angle = b.angleOffset + elapsed * b.angularSpeed;
      const nx = fx + Math.cos(angle) * b.orbitRadius;
      const nz = fz + Math.sin(angle) * b.orbitRadius;
      const ny = birdAltBase + b.heightOffset + Math.sin(elapsed * 1.1 + b.flapPhase) * 1.15;

      // Tangent heading along circular orbit
      const tx = -Math.sin(angle) * b.angularSpeed;
      const tz = Math.cos(angle) * b.angularSpeed;
      b.root.position.set(nx, ny, nz);
      b.root.rotation.y = Math.atan2(tx, tz);
      b.root.rotation.z = b.angularSpeed > 0 ? -0.18 : 0.18;

      // Smooth sinusoidal wing flap with occasional brief glide
      const glideMod = 0.65 + 0.35 * Math.sin(elapsed * 0.8 + b.flapPhase);
      const flap = Math.sin(elapsed * b.flapFreq + b.flapPhase) * 0.58 * glideMod;
      b.leftWingPivot.rotation.z = flap;
      b.rightWingPivot.rotation.z = -flap;
    }

    // Distant Cruising Planes
    const planeLimit = isLow ? 1 : TOTAL_PLANES;
    const contrailOpacity = Math.max(0, (1 - nightBlend) * 0.44);
    contrailMat.opacity = contrailOpacity;
    const navBlink = Math.sin(elapsed * 7.5) > 0.35;

    for (let i = 0; i < planes.length; i++) {
      const p = planes[i];
      p.root.visible = i < planeLimit;
      if (!p.root.visible) continue;

      const t = p.phase + elapsed * p.speed;
      const px = fx + Math.cos(t) * p.radiusX;
      const pz = fz + Math.sin(t) * p.radiusZ;
      const py = planeAltBase + p.heightOffset + Math.sin(elapsed * 0.45 + p.phase) * 1.8;

      const vx = -Math.sin(t) * p.radiusX * p.speed;
      const vz = Math.cos(t) * p.radiusZ * p.speed;

      p.root.position.set(px, py, pz);
      p.root.rotation.y = Math.atan2(vx, vz);
      p.root.rotation.z = p.speed > 0 ? -0.12 : 0.12;
      p.contrail.visible = contrailOpacity > 0.03;

      const showBeacon = nightBlend > 0.25 && navBlink;
      p.portBeacon.visible = showBeacon;
      p.tailBeacon.visible = showBeacon;
    }

    lerpThemeColors(biomeId, nightBlend);
  }

  function getTorchMultiplier() {
    const fow = biomeManager.isFogOfWar ? biomeManager.isFogOfWar() : false;
    if (fow) return 1.0;
    // Gently dim wall torches during bright daytime, full glow at night
    return 0.44 + 0.56 * nightBlend;
  }

  function getDebugInfo() {
    return {
      skyDomePresent: Boolean(skyMesh && skyMesh.parent),
      horizonSkirtPresent: Boolean(horizonMesh && horizonMesh.parent),
      sunVisible: sunGroup.visible,
      moonVisible: moonGroup.visible,
      starsVisible: starPoints.visible,
      nightBlend: Number(nightBlend.toFixed(3)),
      cloudCount: clouds.filter((c) => c.node.visible).length,
      birdCount: birds.filter((b) => b.root.visible).length,
      planeCount: planes.filter((p) => p.root.visible).length,
      sunY: Number(sunGroup.position.y.toFixed(2)),
      moonY: Number(moonGroup.position.y.toFixed(2)),
      firstBirdPos: birds[0] ? {
        x: Number(birds[0].root.position.x.toFixed(2)),
        y: Number(birds[0].root.position.y.toFixed(2)),
        z: Number(birds[0].root.position.z.toFixed(2))
      } : null,
      firstPlanePos: planes[0] ? {
        x: Number(planes[0].root.position.x.toFixed(2)),
        y: Number(planes[0].root.position.y.toFixed(2)),
        z: Number(planes[0].root.position.z.toFixed(2))
      } : null
    };
  }

  function dispose() {
    if (envGroup.parent) {
      envGroup.parent.remove(envGroup);
    }
    for (const g of disposableGeos) g.dispose();
    for (const m of disposableMats) m.dispose();
    for (const t of disposableTex) t.dispose();
  }

  return {
    envGroup,
    update,
    getTorchMultiplier,
    getDebugInfo,
    dispose
  };
}
