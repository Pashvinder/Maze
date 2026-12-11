import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

/**
 * Curated outfit color presets displayed in the HUD and reusable in Phase 4.
 */
export const OUTFIT_SWATCHES = [
  { id: 'crimson', label: 'Crimson', hex: '#d3252a' },
  { id: 'emerald', label: 'Emerald', hex: '#149e63' },
  { id: 'cobalt', label: 'Cobalt', hex: '#2f6fed' },
  { id: 'amber', label: 'Amber Gold', hex: '#d98a1e' },
  { id: 'obsidian', label: 'Charcoal', hex: '#4b5563' },
  { id: 'teal', label: 'Glacier Teal', hex: '#128f9e' }
];

const TARGET_HERO_HEIGHT = 1.65;

/**
 * Converts a CSS hex string (#rrggbb) into 0-255 sRGB channel values.
 */
function parseHexRgb(hex) {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean;
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

/**
 * Computes perceived sRGB luminance for preserving vertical gradient shading inside atlas swatches.
 */
function srgbLuminance(r, g, b) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function clearGroupChildren(group) {
  if (!group) return;
  while (group.children.length > 0) {
    group.remove(group.children[0]);
  }
}

/**
 * Creates a character loader & controller manager backed by web/assets/manifest.json.
 */
export function createCharacterManager({ manifest }) {
  const gltfLoader = new GLTFLoader();
  const gltfCache = new Map();

  async function loadTemplate(heroId) {
    if (gltfCache.has(heroId)) {
      return gltfCache.get(heroId);
    }
    const cfg = manifest.characters[heroId];
    if (!cfg) {
      throw new Error(`Unknown hero id: ${heroId}`);
    }
    const url = cfg.model.startsWith('/') ? `.${cfg.model}` : cfg.model;
    const gltf = await gltfLoader.loadAsync(url);

    // Extract original atlas image pixels once per archetype for clean non-destructive recoloring
    let sourceCanvas = null;
    let sourcePixels = null;
    let baseTexture = null;

    gltf.scene.traverse((obj) => {
      if (!baseTexture && obj.isMesh && obj.material && obj.material.map && obj.material.map.image) {
        baseTexture = obj.material.map;
      }
    });

    if (baseTexture && baseTexture.image) {
      const img = baseTexture.image;
      const w = img.width || 1024;
      const h = img.height || 1024;
      sourceCanvas = document.createElement('canvas');
      sourceCanvas.width = w;
      sourceCanvas.height = h;
      const sctx = sourceCanvas.getContext('2d');
      sctx.drawImage(img, 0, 0, w, h);
      sourcePixels = sctx.getImageData(0, 0, w, h);
    }

    const entry = { cfg, gltf, sourceCanvas, sourcePixels, baseTexture };
    gltfCache.set(heroId, entry);
    return entry;
  }

  /**
   * Computes local bounds of a posed character rig, separating foot/body grounding from optional weapons.
   */
  function computeGroundedMetrics(modelRoot, cfg) {
    modelRoot.updateMatrixWorld(true);
    const bodyBox = new THREE.Box3();
    const fullBox = new THREE.Box3();
    const v = new THREE.Vector3();

    const showSet = new Set(cfg.accessories?.show || []);
    const hideSet = new Set(cfg.accessories?.hide || []);

    modelRoot.traverse((obj) => {
      if (!obj.isMesh || !obj.visible) return;
      const geom = obj.geometry;
      const posAttr = geom && geom.attributes && geom.attributes.position;
      if (!posAttr) return;

      const isWeaponOrProp = showSet.has(obj.name) || hideSet.has(obj.name);
      const targetBox = new THREE.Box3();

      for (let i = 0; i < posAttr.count; i++) {
        if (obj.isSkinnedMesh) {
          obj.getVertexPosition(i, v);
        } else {
          v.fromBufferAttribute(posAttr, i);
        }
        v.applyMatrix4(obj.matrixWorld);
        targetBox.expandByPoint(v);
      }

      fullBox.union(targetBox);
      if (!isWeaponOrProp) {
        bodyBox.union(targetBox);
      }
    });

    return bodyBox.isEmpty() ? fullBox : bodyBox;
  }

  /**
   * Instantiates an animated, grounded, customizable hero controller.
   * Supports an optional `ghost` config that shares the cached base texture without
   * allocating extra outfit canvases.
   */
  async function createHero(heroId, initialColorHex = null, options = {}) {
    const template = await loadTemplate(heroId);
    const { cfg, gltf, sourceCanvas, sourcePixels, baseTexture } = template;
    const ghostCfg = options && options.ghost ? options.ghost : null;

    const container = new THREE.Group();
    container.name = ghostCfg ? `ghost-${heroId}` : `hero-${heroId}`;

    const modelRoot = SkeletonUtils.clone(gltf.scene);
    container.add(modelRoot);

    // Clone materials per hero instance and configure accessory visibility + shadows
    const showSet = new Set(cfg.accessories?.show || []);
    const hideSet = new Set(cfg.accessories?.hide || []);
    const instanceMaterials = new Set();
    const materialMap = new Map();

    modelRoot.traverse((obj) => {
      if (hideSet.has(obj.name)) {
        obj.visible = false;
      } else if (showSet.has(obj.name)) {
        obj.visible = true;
      }

      if (obj.isMesh) {
        obj.castShadow = !ghostCfg;
        obj.receiveShadow = !ghostCfg;
        obj.frustumCulled = false;

        if (obj.material) {
          if (!materialMap.has(obj.material)) {
            const clonedMat = obj.material.clone();
            if (ghostCfg) {
              clonedMat.transparent = true;
              clonedMat.opacity = ghostCfg.opacity ?? 0.56;
              clonedMat.depthWrite = true;
              clonedMat.roughness = 0.35;
              clonedMat.metalness = 0.05;
              if (ghostCfg.color !== undefined) {
                clonedMat.color.setHex(ghostCfg.color);
              }
              if (ghostCfg.emissive !== undefined) {
                clonedMat.emissive.setHex(ghostCfg.emissive);
                clonedMat.emissiveIntensity = ghostCfg.emissiveIntensity ?? 0.9;
              }
            } else {
              clonedMat.roughness = Math.max(clonedMat.roughness ?? 0.75, 0.55);
              clonedMat.metalness = clonedMat.metalness ?? 0.08;
            }
            materialMap.set(obj.material, clonedMat);
            instanceMaterials.add(clonedMat);
          }
          obj.material = materialMap.get(obj.material);
        }
      }
    });

    // Prepare dedicated canvas texture for non-destructive outfit atlas recoloring
    let outfitCanvas = null;
    let outfitCtx = null;
    let outfitTexture = null;

    if (!ghostCfg && sourceCanvas && baseTexture) {
      outfitCanvas = document.createElement('canvas');
      outfitCanvas.width = sourceCanvas.width;
      outfitCanvas.height = sourceCanvas.height;
      outfitCtx = outfitCanvas.getContext('2d');
      outfitCtx.drawImage(sourceCanvas, 0, 0);

      outfitTexture = new THREE.CanvasTexture(outfitCanvas);
      outfitTexture.colorSpace = THREE.SRGBColorSpace;
      outfitTexture.flipY = baseTexture.flipY;
      outfitTexture.wrapS = baseTexture.wrapS;
      outfitTexture.wrapT = baseTexture.wrapT;
      outfitTexture.minFilter = baseTexture.minFilter;
      outfitTexture.magFilter = baseTexture.magFilter;
      outfitTexture.needsUpdate = true;

      for (const mat of instanceMaterials) {
        if (mat.map) {
          mat.map = outfitTexture;
          mat.needsUpdate = true;
        }
      }
    }

    // Build AnimationMixer & mapped actions from manifest.json
    const mixer = new THREE.AnimationMixer(modelRoot);
    const clipMap = new Map();
    for (const clip of gltf.animations) {
      clipMap.set(clip.name, clip);
    }

    const actions = {};
    for (const [stateKey, clipName] of Object.entries(cfg.animations)) {
      const clip = clipMap.get(clipName);
      if (clip) {
        const action = mixer.clipAction(clip);
        actions[stateKey] = action;
      }
    }

    // Evaluate Idle frame 0 before measuring bounds so feet rest flush at y = 0
    let activeState = 'idle';
    let activeAction = actions.idle || Object.values(actions)[0] || null;
    if (activeAction) {
      activeAction.reset().play();
      mixer.update(0);
    }

    const rawBox = computeGroundedMetrics(modelRoot, cfg);
    const rawHeight = Math.max(0.1, rawBox.max.y - rawBox.min.y);
    const scale = TARGET_HERO_HEIGHT / rawHeight;
    modelRoot.scale.setScalar(scale);
    modelRoot.position.set(0, -rawBox.min.y * scale, 0);
    modelRoot.updateMatrixWorld(true);

    // Measure final grounded bounds for verification & camera target sizing
    const groundedBox = computeGroundedMetrics(modelRoot, cfg);

    function play(stateName, fadeDuration = 0.22, forceRestart = false) {
      const nextAction = actions[stateName] || actions.idle;
      if (!nextAction) return;
      if (!forceRestart && activeState === stateName && activeAction === nextAction) {
        return;
      }

      const prevAction = activeAction;
      activeState = stateName;
      activeAction = nextAction;

      nextAction.enabled = true;
      nextAction.setEffectiveTimeScale(1);
      nextAction.setEffectiveWeight(1);
      nextAction.reset();
      nextAction.play();

      if (prevAction && prevAction !== nextAction) {
        prevAction.crossFadeTo(nextAction, fadeDuration, true);
      }
    }

    let currentOutfitHex = cfg.defaultColor;

    function setOutfitColor(hexColor) {
      currentOutfitHex = hexColor || cfg.defaultColor;
      if (!outfitCtx || !sourcePixels || !outfitTexture) return;

      const w = outfitCanvas.width;
      const h = outfitCanvas.height;
      const outData = new ImageData(new Uint8ClampedArray(sourcePixels.data), w, h);
      const src = sourcePixels.data;
      const dst = outData.data;

      const cols = cfg.tint?.atlasGrid?.cols || 8;
      const rows = cfg.tint?.atlasGrid?.rows || 4;
      const cellW = Math.floor(w / cols);
      const cellH = Math.floor(h / rows);
      const target = parseHexRgb(currentOutfitHex);

      for (const cell of cfg.tint?.cells || []) {
        const x0 = cell.col * cellW;
        const y0 = cell.row * cellH;
        const x1 = Math.min(w, x0 + cellW);
        const y1 = Math.min(h, y0 + cellH);
        const shade = cell.shade ?? 1.0;

        const cx = Math.min(w - 1, x0 + Math.floor(cellW * 0.45));
        const cy = Math.min(h - 1, y0 + Math.floor(cellH * 0.45));
        const cIdx = (cy * w + cx) * 4;
        const refLum = Math.max(24, srgbLuminance(src[cIdx], src[cIdx + 1], src[cIdx + 2]));

        for (let py = y0; py < y1; py++) {
          for (let px = x0; px < x1; px++) {
            const idx = (py * w + px) * 4;
            const lum = srgbLuminance(src[idx], src[idx + 1], src[idx + 2]);
            const rel = Math.max(0.32, Math.min(1.48, lum / refLum));

            // Keep crisp highlight shimmer where swatch gradient exceeds reference brightness
            const highlightMix = rel > 1.08 ? Math.min(0.28, (rel - 1.08) * 0.45) : 0;
            const mult = shade * rel;

            const rVal = target.r * mult * (1 - highlightMix) + 255 * highlightMix;
            const gVal = target.g * mult * (1 - highlightMix) + 255 * highlightMix;
            const bVal = target.b * mult * (1 - highlightMix) + 255 * highlightMix;

            dst[idx] = Math.max(0, Math.min(255, Math.round(rVal)));
            dst[idx + 1] = Math.max(0, Math.min(255, Math.round(gVal)));
            dst[idx + 2] = Math.max(0, Math.min(255, Math.round(bVal)));
            dst[idx + 3] = src[idx + 3];
          }
        }
      }

      outfitCtx.putImageData(outData, 0, 0);
      outfitTexture.needsUpdate = true;
    }

    if (initialColorHex) {
      setOutfitColor(initialColorHex);
    }

    let disposed = false;

    function update(dt) {
      if (disposed) return;
      mixer.update(dt);
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      for (const action of Object.values(actions)) {
        action.stop();
      }
      mixer.stopAllAction();
      mixer.uncacheRoot(modelRoot);
      if (container.parent) {
        container.parent.remove(container);
      }
      if (outfitTexture) {
        outfitTexture.dispose();
        outfitTexture = null;
      }
      for (const mat of instanceMaterials) {
        mat.dispose();
      }
      instanceMaterials.clear();
    }

    return {
      id: heroId,
      label: cfg.label,
      root: container,
      modelRoot,
      groundedMinY: groundedBox.min.y,
      groundedHeight: groundedBox.max.y - groundedBox.min.y,
      getState: () => activeState,
      getOutfitColor: () => currentOutfitHex,
      play,
      setOutfitColor,
      update,
      dispose
    };
  }

  return {
    createHero,
    preloadAll: async () => {
      await Promise.all(Object.keys(manifest.characters).map((id) => loadTemplate(id)));
    }
  };
}
