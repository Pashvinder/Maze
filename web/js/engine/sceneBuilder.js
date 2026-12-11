import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * L-shaped showcase corridor grid used for the Phase 3 Look Test.
 * '#' = wall, 'S' = start rune, '.' = corridor floor, 'A' = recessed alcove, 'E' = exit portal.
 */
export const SHOWCASE_GRID = [
  ['#', '#', '#', '#', '#', '#', '#', '#'],
  ['#', 'S', '.', '.', '.', '.', '.', '#'],
  ['#', '#', 'A', '#', '#', '#', '.', '#'],
  ['#', '#', '#', '#', '#', '#', '.', '#'],
  ['#', '#', '#', '#', '#', '#', 'E', '#'],
  ['#', '#', '#', '#', '#', '#', '#', '#']
];

export const CELL_SIZE = 3.0;
export const WALL_HEIGHT = 3.0;

/**
 * Generates a soft circular sprite texture for portal swirl particles.
 */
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

/**
 * Generates an alpha-masked swirling energy disc texture for the Exit Portal opening.
 */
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
 * Builds instanced maze geometry (floors, architectural walls, plinths, and cornice caps)
 * plus axis-aligned bounding boxes for sliding character collision.
 * Reusable directly in Phase 4 for arbitrary 2D maze grids.
 */
export function buildMazeArchitecture({ grid, materials, cellSize = CELL_SIZE, wallHeight = WALL_HEIGHT }) {
  const rows = grid.length;
  const cols = grid[0].length;

  const floorCoords = [];
  const wallCoords = [];
  const colliders = [];

  let startCell = { row: 1, col: 1 };
  let exitCell = { row: rows - 2, col: cols - 2 };
  let alcoveCell = null;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = grid[r][c];
      if (ch === '#') {
        wallCoords.push({ r, c });
        const minX = c * cellSize;
        const minZ = r * cellSize;
        colliders.push({
          minX,
          maxX: minX + cellSize,
          minZ,
          maxZ: minZ + cellSize
        });
      } else {
        floorCoords.push({ r, c });
        if (ch === 'S') startCell = { row: r, col: c };
        if (ch === 'E') exitCell = { row: r, col: c };
        if (ch === 'A') alcoveCell = { row: r, col: c };
      }
    }
  }

  const group = new THREE.Group();
  group.name = 'maze-architecture';

  const dummy = new THREE.Object3D();

  // 1. Floor tiles (each cell gets clean 1x1 PBR UVs)
  const floorGeo = new THREE.PlaneGeometry(cellSize, cellSize);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMesh = new THREE.InstancedMesh(floorGeo, materials.floorMat, floorCoords.length);
  floorMesh.receiveShadow = true;

  floorCoords.forEach(({ r, c }, idx) => {
    dummy.position.set((c + 0.5) * cellSize, 0, (r + 0.5) * cellSize);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    floorMesh.setMatrixAt(idx, dummy.matrix);
  });
  floorMesh.instanceMatrix.needsUpdate = true;
  group.add(floorMesh);

  // 2. Main textured wall bodies
  const bodyHeight = wallHeight - 0.14;
  const wallGeo = new THREE.BoxGeometry(cellSize, bodyHeight, cellSize);
  const wallMesh = new THREE.InstancedMesh(wallGeo, materials.wallMat, wallCoords.length);
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;

  // 3. Base plinth / skirting
  const plinthHeight = 0.22;
  const plinthGeo = new THREE.BoxGeometry(cellSize + 0.08, plinthHeight, cellSize + 0.08);
  const plinthMesh = new THREE.InstancedMesh(plinthGeo, materials.trimMat, wallCoords.length);
  plinthMesh.castShadow = true;
  plinthMesh.receiveShadow = true;

  // 4. Top stone cornice / trim cap
  const capHeight = 0.18;
  const capGeo = new THREE.BoxGeometry(cellSize + 0.12, capHeight, cellSize + 0.12);
  const capMesh = new THREE.InstancedMesh(capGeo, materials.capMat || materials.trimMat, wallCoords.length);
  capMesh.castShadow = true;
  capMesh.receiveShadow = true;

  wallCoords.forEach(({ r, c }, idx) => {
    const cx = (c + 0.5) * cellSize;
    const cz = (r + 0.5) * cellSize;

    dummy.position.set(cx, bodyHeight * 0.5 + 0.04, cz);
    dummy.updateMatrix();
    wallMesh.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(cx, plinthHeight * 0.5, cz);
    dummy.updateMatrix();
    plinthMesh.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(cx, wallHeight - capHeight * 0.5 + 0.04, cz);
    dummy.updateMatrix();
    capMesh.setMatrixAt(idx, dummy.matrix);
  });

  wallMesh.instanceMatrix.needsUpdate = true;
  plinthMesh.instanceMatrix.needsUpdate = true;
  capMesh.instanceMatrix.needsUpdate = true;

  group.add(wallMesh, plinthMesh, capMesh);

  function cellCenter(cell) {
    return new THREE.Vector3((cell.col + 0.5) * cellSize, 0, (cell.row + 0.5) * cellSize);
  }

  return {
    group,
    colliders,
    startCell,
    exitCell,
    alcoveCell,
    startPosition: cellCenter(startCell),
    exitPosition: cellCenter(exitCell),
    bounds: {
      minX: cellSize * 0.5,
      maxX: (cols - 0.5) * cellSize,
      minY: 0.25,
      maxY: wallHeight + 0.8,
      minZ: cellSize * 0.5,
      maxZ: (rows - 0.5) * cellSize
    },
    setMaterials(nextMaterials) {
      floorMesh.material = nextMaterials.floorMat;
      wallMesh.material = nextMaterials.wallMat;
      plinthMesh.material = nextMaterials.trimMat;
      capMesh.material = nextMaterials.capMat || nextMaterials.trimMat;
    },
    dispose() {
      floorGeo.dispose();
      wallGeo.dispose();
      plinthGeo.dispose();
      capGeo.dispose();
    }
  };
}

/**
 * Builds the complete L-shaped showcase corridor, biome-specific wall sconces,
 * start floor rune, and glowing Exit Portal arch.
 */
export async function createShowcaseCorridor({ scene, manifest, biomeManager }) {
  const gltfLoader = new GLTFLoader();
  const initialMats = biomeManager.getMaterials('dungeon');

  const arch = buildMazeArchitecture({
    grid: SHOWCASE_GRID,
    materials: initialMats,
    cellSize: CELL_SIZE,
    wallHeight: WALL_HEIGHT
  });
  scene.add(arch.group);
  biomeManager.setParticleBounds(arch.bounds);

  // Load CC0 props in parallel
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

  const propsGroup = new THREE.Group();
  propsGroup.name = 'corridor-props';
  scene.add(propsGroup);

  // Wall sconce mount locations along the L-shaped corridor
  const sconceMounts = [
    { pos: [1.5 * CELL_SIZE, 1.85, 1.0 * CELL_SIZE + 0.04], rotY: 0, hasLight: true },
    { pos: [3.5 * CELL_SIZE, 1.85, 1.0 * CELL_SIZE + 0.04], rotY: 0, hasLight: true },
    { pos: [2.5 * CELL_SIZE, 1.85, 3.0 * CELL_SIZE - 0.04], rotY: Math.PI, hasLight: false },
    { pos: [5.5 * CELL_SIZE, 1.85, 1.0 * CELL_SIZE + 0.04], rotY: 0, hasLight: true },
    { pos: [6.0 * CELL_SIZE + 0.04, 1.85, 2.5 * CELL_SIZE], rotY: Math.PI / 2, hasLight: false },
    { pos: [7.0 * CELL_SIZE - 0.04, 1.85, 3.5 * CELL_SIZE], rotY: -Math.PI / 2, hasLight: true }
  ];

  // Shared disposable geometries/materials for sculpted Jungle & Ice props + flame cones
  const sharedGeos = [];
  const sharedMats = [];

  const flameGeo = new THREE.ConeGeometry(0.11, 0.28, 8);
  sharedGeos.push(flameGeo);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
  sharedMats.push(flameMat);

  const stoneBracketGeo = new THREE.BoxGeometry(0.24, 0.28, 0.34);
  const cageGeo = new THREE.CylinderGeometry(0.14, 0.11, 0.32, 6, 1, true);
  const jungleCrystalGeo = new THREE.OctahedronGeometry(0.12, 0);
  const vineRingGeo = new THREE.TorusGeometry(0.17, 0.025, 6, 16);
  const iceBowlGeo = new THREE.CylinderGeometry(0.2, 0.1, 0.16, 6);
  const iceShardGeo = new THREE.ConeGeometry(0.08, 0.32, 5);
  sharedGeos.push(stoneBracketGeo, cageGeo, jungleCrystalGeo, vineRingGeo, iceBowlGeo, iceShardGeo);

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
  sharedMats.push(darkStoneMat, ironMat, jungleCrystalMat, vineMat, iceSlateMat, frostCrystalMat);

  const biomePropGroups = {
    dungeon: new THREE.Group(),
    jungle: new THREE.Group(),
    ice: new THREE.Group()
  };
  propsGroup.add(biomePropGroups.dungeon, biomePropGroups.jungle, biomePropGroups.ice);

  const sconceLights = [];
  const animatedPropNodes = [];

  sconceMounts.forEach((mount, idx) => {
    // Dungeon sconce (CC0 prop-torch.glb + glowing flame tip)
    const dNode = new THREE.Group();
    dNode.position.set(mount.pos[0], mount.pos[1], mount.pos[2]);
    dNode.rotation.y = mount.rotY;

    const torchClone = torchGltf.scene.clone(true);
    torchClone.scale.setScalar(1.22);
    torchClone.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    dNode.add(torchClone);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(0, 0.72, 0.52);
    dNode.add(flame);
    animatedPropNodes.push({ node: flame, type: 'flame', seed: idx * 1.7 });
    biomePropGroups.dungeon.add(dNode);

    // Jungle sconce (sculpted ruin lantern + glowing emerald crystal + vine ring)
    const jNode = new THREE.Group();
    jNode.position.set(mount.pos[0], mount.pos[1], mount.pos[2]);
    jNode.rotation.y = mount.rotY;

    const jBracket = new THREE.Mesh(stoneBracketGeo, darkStoneMat);
    jBracket.position.set(0, 0.1, 0.16);
    jBracket.castShadow = true;
    const jVine = new THREE.Mesh(vineRingGeo, vineMat);
    jVine.position.set(0, 0.02, 0.36);
    jVine.rotation.x = Math.PI / 2;
    const jCage = new THREE.Mesh(cageGeo, ironMat);
    jCage.position.set(0, -0.14, 0.36);
    const jCrystal = new THREE.Mesh(jungleCrystalGeo, jungleCrystalMat);
    jCrystal.position.set(0, -0.14, 0.36);
    jNode.add(jBracket, jVine, jCage, jCrystal);
    animatedPropNodes.push({ node: jCrystal, type: 'crystal', seed: idx * 2.1 });
    biomePropGroups.jungle.add(jNode);

    // Ice sconce (sculpted frost brazier + glowing cyan crystal shards)
    const iNode = new THREE.Group();
    iNode.position.set(mount.pos[0], mount.pos[1], mount.pos[2]);
    iNode.rotation.y = mount.rotY;

    const iBracket = new THREE.Mesh(stoneBracketGeo, iceSlateMat);
    iBracket.position.set(0, -0.05, 0.16);
    iBracket.castShadow = true;
    const iBowl = new THREE.Mesh(iceBowlGeo, iceSlateMat);
    iBowl.position.set(0, 0.02, 0.36);
    iBowl.castShadow = true;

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
    animatedPropNodes.push({ node: shardGroup, type: 'frost', seed: idx * 1.4 });
    biomePropGroups.ice.add(iNode);

    if (mount.hasLight) {
      const pLight = new THREE.PointLight(0xff8c38, 5.2, 11.5, 1.65);
      // Offset light cleanly in front of sconce along its local +Z
      const forward = new THREE.Vector3(0, 0.55, 0.65).applyAxisAngle(new THREE.Vector3(0, 1, 0), mount.rotY);
      pLight.position.set(
        mount.pos[0] + forward.x,
        mount.pos[1] + forward.y,
        mount.pos[2] + forward.z
      );
      propsGroup.add(pLight);
      sconceLights.push({ light: pLight, seed: idx * 2.3 });
    }
  });

  // Alcove focal pedestal at (2, 2) for architectural depth showcase
  const alcoveCell = arch.alcoveCell || { row: 2, col: 2 };
  const alcovePos = new THREE.Vector3(
    (alcoveCell.col + 0.5) * CELL_SIZE,
    0,
    (alcoveCell.row + 0.5) * CELL_SIZE
  );
  const plinthGeo = new THREE.CylinderGeometry(0.45, 0.55, 0.72, 8);
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x3b3e46, roughness: 0.75, metalness: 0.15 });
  const alcovePedestal = new THREE.Mesh(plinthGeo, plinthMat);
  alcovePedestal.position.set(alcovePos.x, 0.36, alcovePos.z);
  alcovePedestal.castShadow = true;
  alcovePedestal.receiveShadow = true;

  const relicGeo = new THREE.OctahedronGeometry(0.24, 0);
  const relicMat = new THREE.MeshStandardMaterial({
    color: 0xffaa44,
    emissive: 0xff8c22,
    emissiveIntensity: 1.9,
    roughness: 0.18,
    metalness: 0.25
  });
  const alcoveRelic = new THREE.Mesh(relicGeo, relicMat);
  alcoveRelic.position.set(alcovePos.x, 1.05, alcovePos.z);
  sharedGeos.push(plinthGeo, relicGeo);
  sharedMats.push(plinthMat, relicMat);
  propsGroup.add(alcovePedestal, alcoveRelic);

  // Add a collider for the alcove pedestal so hero walks around it cleanly
  arch.colliders.push({
    minX: alcovePos.x - 0.52,
    maxX: alcovePos.x + 0.52,
    minZ: alcovePos.z - 0.52,
    maxZ: alcovePos.z + 0.52
  });

  // Start Floor Rune at Start cell (1, 1)
  const startGroup = new THREE.Group();
  startGroup.position.copy(arch.startPosition);
  const outerRingGeo = new THREE.RingGeometry(0.72, 0.84, 36);
  outerRingGeo.rotateX(-Math.PI / 2);
  const innerRingGeo = new THREE.RingGeometry(0.42, 0.48, 28);
  innerRingGeo.rotateX(-Math.PI / 2);
  const runeMat = new THREE.MeshBasicMaterial({
    color: 0xe6953a,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide
  });
  const startOuter = new THREE.Mesh(outerRingGeo, runeMat);
  startOuter.position.y = 0.015;
  const startInner = new THREE.Mesh(innerRingGeo, runeMat);
  startInner.position.y = 0.016;
  startGroup.add(startOuter, startInner);
  propsGroup.add(startGroup);
  sharedGeos.push(outerRingGeo, innerRingGeo);
  sharedMats.push(runeMat);

  // Exit Portal Arch (CC0 prop-portal-arch.glb + glowing vortex disc + ring + swirl particles)
  const portalGroup = new THREE.Group();
  portalGroup.position.set(arch.exitPosition.x, 0, arch.exitPosition.z + 0.92);
  propsGroup.add(portalGroup);

  const portalArch = portalGltf.scene.clone(true);
  portalArch.scale.setScalar(0.72);
  portalArch.traverse((o) => {
    if (o.name === 'wall_doorway_door') {
      o.visible = false;
    }
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  portalGroup.add(portalArch);

  const portalDiscTex = createPortalDiscTexture();
  const swirlSprite = createSwirlSprite();

  const portalBackGeo = new THREE.CircleGeometry(0.64, 32);
  const portalBackMat = new THREE.MeshBasicMaterial({
    color: 0x05070b,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide
  });
  const portalBack = new THREE.Mesh(portalBackGeo, portalBackMat);
  portalBack.position.set(0, 0.98, -0.02);
  portalGroup.add(portalBack);

  const portalDiscGeo = new THREE.CircleGeometry(0.63, 32);
  const portalDiscMat = new THREE.MeshBasicMaterial({
    color: 0xffb347,
    map: portalDiscTex,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const portalDisc = new THREE.Mesh(portalDiscGeo, portalDiscMat);
  portalDisc.position.set(0, 0.98, -0.04);
  portalGroup.add(portalDisc);

  const portalRingGeo = new THREE.TorusGeometry(0.65, 0.036, 10, 36);
  const portalRingMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a8,
    emissive: 0xffa833,
    emissiveIntensity: 2.3,
    roughness: 0.2
  });
  const portalRing = new THREE.Mesh(portalRingGeo, portalRingMat);
  portalRing.position.set(0, 0.98, -0.04);
  portalGroup.add(portalRing);

  // Portal orbiting particle swirl
  const SWIRL_COUNT = 48;
  const swirlPos = new Float32Array(SWIRL_COUNT * 3);
  const swirlData = [];
  for (let i = 0; i < SWIRL_COUNT; i++) {
    const angle = (i / SWIRL_COUNT) * Math.PI * 2;
    const radius = 0.16 + Math.random() * 0.44;
    swirlData.push({ angle, radius, speed: 1.1 + Math.random() * 1.4, zOff: (Math.random() - 0.5) * 0.2 });
    swirlPos[i * 3] = Math.cos(angle) * radius;
    swirlPos[i * 3 + 1] = 0.98 + Math.sin(angle) * radius;
    swirlPos[i * 3 + 2] = -0.08 + swirlData[i].zOff;
  }
  const swirlGeo = new THREE.BufferGeometry();
  swirlGeo.setAttribute('position', new THREE.BufferAttribute(swirlPos, 3));
  const swirlMat = new THREE.PointsMaterial({
    color: 0xfff0c2,
    map: swirlSprite,
    size: 0.12,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const swirlPoints = new THREE.Points(swirlGeo, swirlMat);
  portalGroup.add(swirlPoints);

  const portalLight = new THREE.PointLight(0xffb347, 5.4, 9.5, 1.6);
  portalLight.position.set(0, 1.25, -0.75);
  portalGroup.add(portalLight);

  sharedGeos.push(portalBackGeo, portalDiscGeo, portalRingGeo, swirlGeo);
  sharedMats.push(portalBackMat, portalDiscMat, portalRingMat, swirlMat);

  let activeCfg = biomeManager.getConfig('dungeon');

  function applyBiome(biomeId) {
    const { config, materials } = biomeManager.setBiome(biomeId);
    activeCfg = config;
    arch.setMaterials(materials);

    biomePropGroups.dungeon.visible = biomeId === 'dungeon';
    biomePropGroups.jungle.visible = biomeId === 'jungle';
    biomePropGroups.ice.visible = biomeId === 'ice';

    for (const { light } of sconceLights) {
      light.color.setHex(config.torchColor);
      light.intensity = config.torchIntensity;
      light.distance = config.torchDistance;
      light.decay = config.torchDecay;
    }

    runeMat.color.setHex(config.runeColor);
    relicMat.color.setHex(config.portalColor);
    relicMat.emissive.setHex(config.torchColor);
    plinthMat.color.setHex(config.trimColor);

    portalDiscMat.color.setHex(config.portalColor);
    portalRingMat.color.setHex(config.portalCoreColor);
    portalRingMat.emissive.setHex(config.portalColor);
    swirlMat.color.setHex(config.portalCoreColor);
    portalLight.color.setHex(config.portalColor);
  }

  function update(dt, elapsed) {
    // Flicker / pulse sconce lights & flames/crystals
    for (const item of sconceLights) {
      const n = Math.sin(elapsed * 7.5 + item.seed) * 0.12 + Math.sin(elapsed * 13.7 + item.seed * 1.9) * 0.08;
      const mult = activeCfg.id === 'dungeon' ? (1 + n) : (1 + n * 0.45);
      item.light.intensity = activeCfg.torchIntensity * mult;
    }

    for (const prop of animatedPropNodes) {
      if (prop.type === 'flame') {
        const s = 1 + Math.sin(elapsed * 11 + prop.seed) * 0.15;
        prop.node.scale.set(1, s, 1);
      } else if (prop.type === 'crystal') {
        prop.node.rotation.y += dt * 0.9;
        prop.node.position.y = -0.14 + Math.sin(elapsed * 2.2 + prop.seed) * 0.03;
      }
    }

    // Rotate alcove relic & start rune
    alcoveRelic.rotation.y += dt * 1.1;
    alcoveRelic.position.y = 1.05 + Math.sin(elapsed * 2.1) * 0.06;
    startInner.rotation.z -= dt * 0.45;
    startOuter.rotation.z += dt * 0.2;

    // Animate Exit Portal vortex
    portalDisc.rotation.z -= dt * 1.35;
    portalLight.intensity = 5.0 + Math.sin(elapsed * 3.4) * 0.8;
    const pArr = swirlGeo.attributes.position.array;
    for (let i = 0; i < SWIRL_COUNT; i++) {
      const d = swirlData[i];
      d.angle += dt * d.speed;
      pArr[i * 3] = Math.cos(d.angle) * d.radius;
      pArr[i * 3 + 1] = 0.98 + Math.sin(d.angle) * d.radius;
      pArr[i * 3 + 2] = -0.08 + Math.sin(elapsed * 2 + i) * 0.08;
    }
    swirlGeo.attributes.position.needsUpdate = true;
  }

  applyBiome('dungeon');

  return {
    arch,
    startPosition: arch.startPosition,
    exitPosition: arch.exitPosition,
    colliders: arch.colliders,
    applyBiome,
    update,
    dispose() {
      arch.dispose();
      portalDiscTex.dispose();
      swirlSprite.dispose();
      for (const g of sharedGeos) g.dispose();
      for (const m of sharedMats) m.dispose();
    }
  };
}
