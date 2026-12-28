import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { HeadgearId, SkinId, TacticalKitId } from '../../types/blockForce';
import { getSkinSpec } from '../core/blockForceStore';
import {
  type BlockTexKind,
  attachHeadgearMeshes,
  createPixelBlockTexture,
} from '../world/blockForceScene';
import {
  createMinecraftHumanoid,
  createPlayerSkinTexture,
  ensureSkinImageLoaded,
  isSkinImageReady,
} from '../models/minecraftHumanoid';
import { ensureRealTexLoaded, isRealTexReady } from '../models/mcRealTextures';

const skinCache = new Map<SkinId, string>();
const helmCache = new Map<string, string>();
const kitFallbackCache = new Map<TacticalKitId, string>();
const kitRealCache = new Map<TacticalKitId, string>();

let sharedRenderer: THREE.WebGLRenderer | null = null;
let sharedEnvTex: THREE.Texture | null = null;

export function getSharedRenderer(width: number, height: number): THREE.WebGLRenderer | null {
  if (typeof document === 'undefined') return null;
  try {
    if (sharedRenderer && sharedRenderer.getContext().isContextLost()) {
      sharedEnvTex?.dispose();
      sharedEnvTex = null;
      sharedRenderer.dispose();
      sharedRenderer = null;
    }
    if (!sharedRenderer) {
      sharedRenderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'default',
      });
      sharedRenderer.outputColorSpace = THREE.SRGBColorSpace;
      sharedRenderer.toneMapping = THREE.ACESFilmicToneMapping;
      sharedRenderer.toneMappingExposure = 1.1;
      sharedRenderer.setPixelRatio(1);
    }
    sharedRenderer.setSize(width, height, false);
    return sharedRenderer;
  } catch {
    return null;
  }
}

export function getSharedRoomEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture | null {
  if (sharedRenderer !== renderer) {
    return null;
  }
  if (sharedEnvTex) return sharedEnvTex;
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    sharedEnvTex = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmrem.dispose();
    return sharedEnvTex;
  } catch {
    return null;
  }
}

export function getCachedSkinThumbnail(skinId: SkinId): string | null {
  return skinCache.get(skinId) ?? null;
}

function buildThumbnailLighting(scene: THREE.Scene): void {
  const hemi = new THREE.HemisphereLight('#d6ecff', '#4b5563', 1.15);
  scene.add(hemi);
  const key = new THREE.DirectionalLight('#fff6e0', 1.85);
  key.position.set(2.4, 3.6, 4.2);
  scene.add(key);
  const rim = new THREE.DirectionalLight('#8ec5ff', 0.9);
  rim.position.set(-2.6, 2.2, -2.5);
  scene.add(rim);
}

/**
 * Renders a crisp 3D portrait of the authentic Minecraft humanoid player model for a SkinId.
 * Uses a single shared offscreen WebGL renderer and caches the PNG data URL.
 */
export function renderSkinThumbnail(skinId: SkinId): string | null {
  const cached = skinCache.get(skinId);
  if (cached) return cached;

  const skin = getSkinSpec(skinId);
  if (!isSkinImageReady(skin)) {
    void ensureSkinImageLoaded(skin);
    return null;
  }

  const width = 160;
  const height = 210;
  const renderer = getSharedRenderer(width, height);
  if (!renderer) return null;

  const scene = new THREE.Scene();
  buildThumbnailLighting(scene);

  const skinTex = createPlayerSkinTexture(skin);
  const humanoid = createMinecraftHumanoid(skinTex, {
    castShadow: false,
    receiveShadow: false,
  });

  // Heroic 3/4 stance facing camera (+Z) with subtle arm/leg stride
  humanoid.root.rotation.y = Math.PI + 0.34;
  humanoid.leftLeg.rotation.x = 0.14;
  humanoid.rightLeg.rotation.x = -0.14;
  humanoid.rightArm.rotation.x = -0.16;
  humanoid.rightArm.rotation.z = 0.08;
  humanoid.leftArm.rotation.x = 0.12;
  humanoid.leftArm.rotation.z = -0.08;
  humanoid.head.rotation.y = -0.18;
  scene.add(humanoid.root);
  humanoid.eyes?.update({ dt: 0.05, lookX: -0.14, lookY: 0.04, alertness: 0.45 });

  const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 20);
  camera.position.set(0, 1.15, 4.0);
  camera.lookAt(0, 0.96, 0);

  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, camera);

  const url = renderer.domElement.toDataURL('image/png');
  skinCache.set(skinId, url);

  humanoid.dispose();
  skinTex.dispose();
  return url;
}

/**
 * Renders a crisp 3D close-up portrait of the player's actual head wearing a specific HeadgearId.
 */
export function renderHeadgearThumbnail(
  skinId: SkinId,
  headgearId: HeadgearId,
): string | null {
  const key = `${skinId}:${headgearId}`;
  const cached = helmCache.get(key);
  if (cached) return cached;

  const skin = getSkinSpec(skinId);
  if (!isSkinImageReady(skin)) {
    void ensureSkinImageLoaded(skin);
    return null;
  }

  const width = 148;
  const height = 148;
  const renderer = getSharedRenderer(width, height);
  if (!renderer) return null;

  const scene = new THREE.Scene();
  buildThumbnailLighting(scene);

  const skinTex = createPlayerSkinTexture(skin);
  const humanoid = createMinecraftHumanoid(skinTex, {
    castShadow: false,
    receiveShadow: false,
  });

  const extraGeos: THREE.BufferGeometry[] = [];
  const extraMats: THREE.Material[] = [];
  attachHeadgearMeshes(humanoid.head, headgearId, extraGeos, extraMats);

  humanoid.root.rotation.y = Math.PI + 0.4;
  humanoid.head.rotation.x = 0.04;
  scene.add(humanoid.root);
  humanoid.eyes?.update({ dt: 0.05, lookX: -0.16, lookY: 0.04, alertness: 0.45 });

  const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 20);
  camera.position.set(0, 1.72, 1.75);
  camera.lookAt(0, 1.62, 0);

  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, camera);

  const url = renderer.domElement.toDataURL('image/png');
  helmCache.set(key, url);

  extraGeos.forEach((g) => g.dispose());
  extraMats.forEach((m) => m.dispose());
  humanoid.dispose();
  skinTex.dispose();
  return url;
}

const KIT_REAL_KEYS: Partial<Record<TacticalKitId, string[]>> = {
  oak_planks: ['oak_planks'],
  cobblestone: ['cobblestone'],
  obsidian: ['obsidian'],
  tnt_charge: ['tnt_side', 'tnt_top'],
};

const KIT_FACE_KINDS: Partial<
  Record<TacticalKitId, { side: BlockTexKind; top: BlockTexKind }>
> = {
  oak_planks: { side: 'oak_planks', top: 'oak_planks' },
  cobblestone: { side: 'cobblestone', top: 'cobblestone' },
  obsidian: { side: 'obsidian', top: 'obsidian' },
  tnt_charge: { side: 'tnt_side', top: 'tnt_top' },
};

export function isBlockKitRealTexReady(kitId: TacticalKitId): boolean {
  const keys = KIT_REAL_KEYS[kitId];
  if (!keys) return true;
  return keys.every((key) => isRealTexReady(key));
}

function makeShadedFaceCanvas(
  source: HTMLCanvasElement,
  brightness: number,
): HTMLCanvasElement {
  const w = source.width || 16;
  const h = source.height || 16;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, 0, 0, w, h);

  if (Math.abs(brightness - 1) > 0.001) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      d[i] = Math.min(255, Math.round(d[i] * brightness));
      d[i + 1] = Math.min(255, Math.round(d[i + 1] * brightness));
      d[i + 2] = Math.min(255, Math.round(d[i + 2] * brightness));
    }
    ctx.putImageData(imgData, 0, 0);
  }
  return out;
}

function drawIsoVoxelPrism(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
  h: number,
  topColor: string,
  leftColor: string,
  rightColor: string,
): void {
  // Left face
  ctx.fillStyle = leftColor;
  ctx.beginPath();
  ctx.moveTo(cx - dx, cy - dy);
  ctx.lineTo(cx, cy);
  ctx.lineTo(cx, cy + h);
  ctx.lineTo(cx - dx, cy - dy + h);
  ctx.closePath();
  ctx.fill();

  // Right face
  ctx.fillStyle = rightColor;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + dx, cy - dy);
  ctx.lineTo(cx + dx, cy - dy + h);
  ctx.lineTo(cx, cy + h);
  ctx.closePath();
  ctx.fill();

  // Top face
  ctx.fillStyle = topColor;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 2 * dy);
  ctx.lineTo(cx + dx, cy - dy);
  ctx.lineTo(cx, cy);
  ctx.lineTo(cx - dx, cy - dy);
  ctx.closePath();
  ctx.fill();
}

/**
 * Renders a crisp 3D isometric Minecraft block or tactical grenade icon for a TacticalKitId.
 */
export function renderBlockKitThumbnail(kitId: TacticalKitId): string | null {
  if (typeof document === 'undefined') return null;

  if (kitId === 'frag_grenade' || kitId === 'flashbang') {
    const cached = kitRealCache.get(kitId);
    if (cached) return cached;

    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = false;

    const cx = size / 2;
    if (kitId === 'frag_grenade') {
      // Olive drab pineapple body + subtle waffle grooves + steel fuse collar & gold pin ring
      drawIsoVoxelPrism(ctx, cx, 60, 28, 15, 42, '#6c8459', '#4f6341', '#38472d');
      // Subtle pixel pineapple grid highlights on left/right faces
      ctx.fillStyle = 'rgba(20, 28, 16, 0.35)';
      ctx.fillRect(cx - 21, 66, 16, 3);
      ctx.fillRect(cx - 21, 78, 16, 3);
      ctx.fillRect(cx + 5, 66, 16, 3);
      ctx.fillRect(cx + 5, 78, 16, 3);
      // Gold band
      drawIsoVoxelPrism(ctx, cx, 50, 20, 10, 8, '#f0c659', '#d4a63f', '#9c7724');
      // Fuse cap
      drawIsoVoxelPrism(ctx, cx, 36, 13, 7, 10, '#8f96a0', '#676e78', '#4a5058');
      // Spoon lever on right
      ctx.fillStyle = '#aeb6bf';
      ctx.fillRect(cx + 12, 32, 8, 34);
      ctx.fillStyle = '#6c737c';
      ctx.fillRect(cx + 17, 34, 4, 34);
      // Pull ring on left
      ctx.strokeStyle = '#ffd24d';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx - 18, 32, 8, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Flashbang stun canister: metallic slate body + bright tactical sky-blue & white bands + fuse spoon
      drawIsoVoxelPrism(ctx, cx, 52, 23, 12, 52, '#c8d0d8', '#8d96a0', '#5f6770');
      // Sky-blue warning band
      drawIsoVoxelPrism(ctx, cx, 64, 24, 12.5, 13, '#7dd3fc', '#38bdf8', '#0284c7');
      // White flash stripe
      drawIsoVoxelPrism(ctx, cx, 82, 24, 12.5, 7, '#ffffff', '#dbe4ee', '#9eb0c2');
      // Top hexagonal fuse head
      drawIsoVoxelPrism(ctx, cx, 34, 14, 7, 12, '#9ca4ae', '#68707a', '#495058');
      // Side spoon & pin ring
      ctx.fillStyle = '#d1d8e0';
      ctx.fillRect(cx + 13, 30, 8, 38);
      ctx.fillStyle = '#757d87';
      ctx.fillRect(cx + 18, 32, 4, 38);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx - 17, 30, 8, 0, Math.PI * 2);
      ctx.stroke();
    }

    const url = canvas.toDataURL('image/png');
    kitRealCache.set(kitId, url);
    return url;
  }

  const realReady = isBlockKitRealTexReady(kitId);
  if (realReady) {
    const cachedReal = kitRealCache.get(kitId);
    if (cachedReal) return cachedReal;
  } else {
    for (const key of KIT_REAL_KEYS[kitId] ?? []) {
      ensureRealTexLoaded(key);
    }
    const cachedFallback = kitFallbackCache.get(kitId);
    if (cachedFallback) return cachedFallback;
  }

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const faces = KIT_FACE_KINDS[kitId] ?? { side: 'cobblestone', top: 'cobblestone' };
  const sideTex = createPixelBlockTexture(faces.side, 1);
  const topTex = faces.top === faces.side ? sideTex : createPixelBlockTexture(faces.top, 1);
  const sideCanvas = sideTex.image as HTMLCanvasElement;
  const topCanvas = topTex.image as HTMLCanvasElement;

  // Classic Minecraft isometric inventory lighting (extra slight lift on dark obsidian so it reads clearly)
  const lift = kitId === 'obsidian' ? 1.18 : 1.0;
  const topFace = makeShadedFaceCanvas(topCanvas, Math.min(1.25, 1.0 * lift));
  const leftFace = makeShadedFaceCanvas(sideCanvas, Math.min(1.1, 0.84 * lift));
  const rightFace = makeShadedFaceCanvas(sideCanvas, Math.min(0.95, 0.66 * lift));

  // True 3D orthographic isometric cube centered inside 128x128
  const cx = size / 2;
  const cy = size / 2;
  const dx = 44; // horizontal half-span
  const dy = 24; // diamond vertical half-span
  const h = 48; // vertical edge height

  const Tx = cx;
  const Ty = cy - 2 * dy;
  const Lx = cx - dx;
  const Ly = cy - dy;
  const Cx = cx;
  const Cy = cy;

  ctx.clearRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = false;

  // Draw Left face (front-left)
  ctx.save();
  ctx.setTransform(dx / 16, dy / 16, 0, h / 16, Lx, Ly);
  ctx.drawImage(leftFace, 0, 0, 16, 16);
  ctx.restore();

  // Draw Right face (front-right)
  ctx.save();
  ctx.setTransform(dx / 16, -dy / 16, 0, h / 16, Cx, Cy);
  ctx.drawImage(rightFace, 0, 0, 16, 16);
  ctx.restore();

  // Draw Top face last so seam between top & sides is razor-sharp
  ctx.save();
  ctx.setTransform(dx / 16, dy / 16, -dx / 16, dy / 16, Tx, Ty);
  ctx.drawImage(topFace, 0, 0, 16, 16);
  ctx.restore();

  const url = canvas.toDataURL('image/png');
  if (realReady) {
    kitRealCache.set(kitId, url);
    kitFallbackCache.delete(kitId);
  } else {
    kitFallbackCache.set(kitId, url);
  }

  sideTex.dispose();
  if (topTex !== sideTex) topTex.dispose();

  return url;
}

