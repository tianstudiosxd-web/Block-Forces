import * as THREE from 'three';
import type { PrimaryWeaponId } from '../types/blockForce';
import {
  buildExtrudedLayerFromFaces,
  extractSkinPixelData,
  subscribeSkinTextureUpdates,
  type ExtrudedLayerFaceSpec,
  type SkinPixelData,
} from './minecraftHumanoid';

export const AK47_GEO_URL = '/assets/aistudio/ak47_geo_b9552318.json';
export const AK47_ANIM_URL = '/assets/aistudio/ak47.animation_65e1fec4.json';
export const AK47_TEX_URL = '/assets/aistudio/ak47_914136e0.png';

export const AWP_GEO_URL = '/assets/aistudio/ai_awp_geo_bd0666c6.json';
export const AWP_ANIM_URL = '/assets/aistudio/ai_awp.animation_ef21a9e2.json';
export const AWP_TEX_URL = '/assets/aistudio/ai_awp_f0c69db1.png';

const BEDROCK_UNIT_SCALE = 1 / 16;
const DEG2RAD = Math.PI / 180;

const DEFAULT_HIDDEN_BONES = new Set<string>([
  'mag_extended',
  'mag_extended2',
  'oem_stock_heavy',
  'oem_stock_tactical',
  'ar_stock_adapter',
  'mount',
]);

const AWP_HIDDEN_BONES = new Set<string>([
  'mag_extended',
]);

const ADDITIONAL_MAG_CLIPS = new Set<string>([
  'animation.ak47.reload',
  'animation.ak47.reload_ads',
]);

interface WeaponAssetConfig {
  geoUrl: string;
  animUrl: string;
  texUrl: string;
  animPrefix: string;
  hiddenBones: Set<string>;
  additionalMagClips: Set<string>;
  adsBoneOffset: Vec3Tuple;
  shellBoneName: string;
  shellStripBeforeZ: number | null;
  shellScale: number;
  shellPortOffset: Vec3Tuple;
  magCloneBoneName: string | null;
}

const WEAPON_ASSET_CONFIGS: Record<PrimaryWeaponId, WeaponAssetConfig> = {
  ak47: {
    geoUrl: AK47_GEO_URL,
    animUrl: AK47_ANIM_URL,
    texUrl: AK47_TEX_URL,
    animPrefix: 'ak47',
    hiddenBones: DEFAULT_HIDDEN_BONES,
    additionalMagClips: ADDITIONAL_MAG_CLIPS,
    adsBoneOffset: [0, 0, 0],
    shellBoneName: '762x2',
    // Strip the copper/yellow projectile tip (z <= -4.703) while safely keeping the hollow steel mouth (z >= -4.338)
    shellStripBeforeZ: -4.5,
    shellScale: 1,
    // Exact offset in shellBone local Bedrock units from shell pivot [-0.5, 9.15, 0.225] to AK-47 open ejection port window
    shellPortOffset: [0.42, 0.07, -0.645],
    magCloneBoneName: 'mag_standard',
  },
  awp: {
    geoUrl: AWP_GEO_URL,
    animUrl: AWP_ANIM_URL,
    texUrl: AWP_TEX_URL,
    animPrefix: 'ai_awp',
    hiddenBones: AWP_HIDDEN_BONES,
    additionalMagClips: new Set<string>(),
    // Center AI AWP iron sights dead-on the player crosshair (cancels +0.2 X residual between idle [3.23] and ads [-3.03])
    adsBoneOffset: [-0.2, 0.836, 0],
    shellBoneName: '86x5',
    shellStripBeforeZ: null,
    shellScale: 1,
    // Exact offset in shellBone local Bedrock units from shell pivot [-0.188, 7.938, 1.938] to AWP open port window
    shellPortOffset: [0.55, -0.1, 0.11],
    magCloneBoneName: null,
  },
};

type Vec3Tuple = [number, number, number];

interface BedrockPolyMesh {
  normalized_uvs?: boolean;
  positions: Vec3Tuple[];
  normals?: Vec3Tuple[];
  uvs: [number, number][];
  polys: Array<Array<[number, number, number]>>;
}

interface BedrockFaceUv {
  uv: [number, number];
  uv_size?: [number, number];
}

interface BedrockCube {
  origin: Vec3Tuple;
  size: Vec3Tuple;
  inflate?: number;
  pivot?: Vec3Tuple;
  rotation?: Vec3Tuple;
  uv: [number, number] | Partial<Record<'north' | 'south' | 'east' | 'west' | 'up' | 'down', BedrockFaceUv>>;
}

interface BedrockBoneDef {
  name: string;
  parent?: string;
  pivot?: Vec3Tuple;
  rotation?: Vec3Tuple;
  mirror?: boolean;
  cubes?: BedrockCube[];
  poly_mesh?: BedrockPolyMesh;
}

interface BedrockGeoFile {
  format_version?: string;
  'minecraft:geometry': Array<{
    description: {
      identifier?: string;
      texture_width: number;
      texture_height: number;
    };
    bones: BedrockBoneDef[];
  }>;
}

type RawKeyframeValue =
  | number
  | Vec3Tuple
  | {
      pre?: number | Vec3Tuple;
      post?: number | Vec3Tuple;
      lerp_mode?: 'linear' | 'catmullrom' | string;
    };

type RawChannel = number | Vec3Tuple | Record<string, RawKeyframeValue>;

interface BedrockBoneAnim {
  position?: RawChannel;
  rotation?: RawChannel;
  scale?: RawChannel;
}

interface BedrockSoundEffectEntry {
  effect?: string;
}

interface BedrockAnimClipDef {
  loop?: boolean | 'hold_on_last_frame';
  animation_length?: number;
  bones?: Record<string, BedrockBoneAnim>;
  sound_effects?: Record<string, BedrockSoundEffectEntry>;
}

interface BedrockAnimFile {
  format_version?: string;
  animations: Record<string, BedrockAnimClipDef>;
}

interface CompiledKeyframe {
  time: number;
  pre: Vec3Tuple;
  post: Vec3Tuple;
  lerpMode: 'linear' | 'catmullrom';
}

interface CompiledChannel {
  isStatic: boolean;
  staticVal: Vec3Tuple;
  keyframes: CompiledKeyframe[];
}

interface CompiledBoneAnim {
  position?: CompiledChannel;
  rotation?: CompiledChannel;
  scale?: CompiledChannel;
}

interface CompiledSoundCue {
  time: number;
  effect: string;
}

interface CompiledClip {
  name: string;
  loop: boolean | 'hold_on_last_frame';
  duration: number;
  bones: Map<string, CompiledBoneAnim>;
  soundEffects: CompiledSoundCue[];
}

interface CachedAk47Assets {
  geo: BedrockGeoFile['minecraft:geometry'][0];
  clips: Map<string, CompiledClip>;
  texture: THREE.Texture;
}

const cachedAssetsPromises = new Map<PrimaryWeaponId, Promise<CachedAk47Assets>>();

function parseMolangScalar(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string') {
    const scopeZeroMatch = val.match(/v\.scope\s*==\s*0\s*\)\s*\?\s*([+-]?\d*\.?\d+)/);
    if (scopeZeroMatch) return Number(scopeZeroMatch[1]) || 0;
    const direct = Number(val);
    return Number.isFinite(direct) ? direct : 0;
  }
  return 0;
}

function toVec3(val: number | Vec3Tuple | undefined, fallback: Vec3Tuple): Vec3Tuple {
  if (typeof val === 'number') return [val, val, val];
  if (typeof val === 'string') {
    const s = parseMolangScalar(val);
    return [s, s, s];
  }
  if (Array.isArray(val) && val.length >= 3) {
    return [parseMolangScalar(val[0]), parseMolangScalar(val[1]), parseMolangScalar(val[2])];
  }
  return fallback;
}

function compileChannel(raw: RawChannel | undefined, fallback: Vec3Tuple): CompiledChannel | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === 'number' || Array.isArray(raw)) {
    return {
      isStatic: true,
      staticVal: toVec3(raw, fallback),
      keyframes: [],
    };
  }
  const entries = Object.entries(raw)
    .map(([tStr, val]) => ({ time: Number(tStr), val }))
    .filter((e) => Number.isFinite(e.time))
    .sort((a, b) => a.time - b.time);

  if (entries.length === 0) return undefined;

  const keyframes: CompiledKeyframe[] = entries.map(({ time, val }) => {
    if (typeof val === 'number' || Array.isArray(val)) {
      const v = toVec3(val, fallback);
      return { time, pre: v, post: v, lerpMode: 'linear' };
    }
    const post = toVec3(val.post ?? val.pre, fallback);
    const pre = toVec3(val.pre ?? val.post, fallback);
    const lerpMode = val.lerp_mode === 'catmullrom' ? 'catmullrom' : 'linear';
    return { time, pre, post, lerpMode };
  });

  return {
    isStatic: false,
    staticVal: fallback,
    keyframes,
  };
}

function compileAnimations(file: BedrockAnimFile): Map<string, CompiledClip> {
  const map = new Map<string, CompiledClip>();
  for (const [name, def] of Object.entries(file.animations || {})) {
    const bones = new Map<string, CompiledBoneAnim>();
    let maxTime = typeof def.animation_length === 'number' ? def.animation_length : 0;

    for (const [boneName, ch] of Object.entries(def.bones || {})) {
      const compiled: CompiledBoneAnim = {
        position: compileChannel(ch.position, [0, 0, 0]),
        rotation: compileChannel(ch.rotation, [0, 0, 0]),
        scale: compileChannel(ch.scale, [1, 1, 1]),
      };
      for (const c of [compiled.position, compiled.rotation, compiled.scale]) {
        if (c && !c.isStatic && c.keyframes.length > 0) {
          const last = c.keyframes[c.keyframes.length - 1].time;
          if (last > maxTime) maxTime = last;
        }
      }
      if (compiled.position || compiled.rotation || compiled.scale) {
        bones.set(boneName, compiled);
      }
    }

    const soundEffects: CompiledSoundCue[] = [];
    for (const [tStr, cue] of Object.entries(def.sound_effects || {})) {
      const time = Number(tStr);
      if (Number.isFinite(time) && cue?.effect) {
        soundEffects.push({ time, effect: cue.effect });
      }
    }
    soundEffects.sort((a, b) => a.time - b.time);

    map.set(name, {
      name,
      loop: def.loop ?? false,
      duration: maxTime,
      bones,
      soundEffects,
    });
  }
  return map;
}

/**
 * Monotone-safe cubic Hermite tangent on one axis for segment [p1 -> p2] with neighbors p0, p3
 * and actual keyframe time spans dtPrev, dtCur, dtNext. Prevents overshoot/whiplash spikes
 * when keyframe spacing is uneven (e.g., 0.05s next to 0.20s).
 */
function smoothHermiteComponent(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  dtPrev: number,
  dtCur: number,
  dtNext: number,
  t: number,
): number {
  const secCur = (p2 - p1) / dtCur;
  // Weighted finite-difference tangents proportional to actual keyframe spans
  let m1 = dtPrev > 1e-6 ? (((p1 - p0) / dtPrev) * dtCur + secCur * dtPrev) / (dtPrev + dtCur) : secCur;
  let m2 = dtNext > 1e-6 ? (secCur * dtNext + ((p3 - p2) / dtNext) * dtCur) / (dtCur + dtNext) : secCur;

  // Fritsch-Carlson monotonicity clamp eliminates spline ringing/overshoot at peaks & reversals
  if (Math.abs(secCur) < 1e-6) {
    m1 = 0;
    m2 = 0;
  } else {
    if (m1 * secCur < 0) m1 = 0;
    if (m2 * secCur < 0) m2 = 0;
    const r1 = m1 / secCur;
    const r2 = m2 / secCur;
    const rSq = r1 * r1 + r2 * r2;
    if (rSq > 9) {
      const s = 3 / Math.sqrt(rSq);
      m1 *= s;
      m2 *= s;
    }
  }

  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  return h00 * p1 + h10 * (m1 * dtCur) + h01 * p2 + h11 * (m2 * dtCur);
}

function sampleChannel(ch: CompiledChannel, time: number, out: Vec3Tuple): Vec3Tuple {
  if (ch.isStatic) {
    out[0] = ch.staticVal[0];
    out[1] = ch.staticVal[1];
    out[2] = ch.staticVal[2];
    return out;
  }
  const kfs = ch.keyframes;
  const n = kfs.length;
  if (n === 0) return out;
  if (n === 1 || time === kfs[0].time) {
    out[0] = kfs[0].post[0];
    out[1] = kfs[0].post[1];
    out[2] = kfs[0].post[2];
    return out;
  }
  if (time < kfs[0].time) {
    out[0] = kfs[0].pre[0];
    out[1] = kfs[0].pre[1];
    out[2] = kfs[0].pre[2];
    return out;
  }
  if (time > kfs[n - 1].time) {
    out[0] = kfs[n - 1].post[0];
    out[1] = kfs[n - 1].post[1];
    out[2] = kfs[n - 1].post[2];
    return out;
  }
  if (time === kfs[n - 1].time) {
    out[0] = kfs[n - 1].pre[0];
    out[1] = kfs[n - 1].pre[1];
    out[2] = kfs[n - 1].pre[2];
    return out;
  }

  // Binary search for segment [i, i + 1]
  let lo = 0;
  let hi = n - 2;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (time < kfs[mid].time) hi = mid - 1;
    else if (time >= kfs[mid + 1].time && mid + 1 < n - 1) lo = mid + 1;
    else {
      lo = mid;
      break;
    }
  }
  const i = Math.max(0, Math.min(n - 2, lo));
  const k1 = kfs[i];
  const k2 = kfs[i + 1];
  const span = k2.time - k1.time;
  const t = span > 1e-6 ? Math.max(0, Math.min(1, (time - k1.time) / span)) : 0;

  if ((k1.lerpMode === 'catmullrom' || k2.lerpMode === 'catmullrom') && span > 1e-6) {
    const hasPrev = i > 0;
    const hasNext = i + 2 < n;
    const p0 = hasPrev ? kfs[i - 1].post : k1.post;
    const p1 = k1.post;
    const p2 = k2.pre;
    const p3 = hasNext ? kfs[i + 2].pre : k2.pre;
    const dtPrev = hasPrev ? Math.max(0, k1.time - kfs[i - 1].time) : 0;
    const dtNext = hasNext ? Math.max(0, kfs[i + 2].time - k2.time) : 0;
    out[0] = smoothHermiteComponent(p0[0], p1[0], p2[0], p3[0], dtPrev, span, dtNext, t);
    out[1] = smoothHermiteComponent(p0[1], p1[1], p2[1], p3[1], dtPrev, span, dtNext, t);
    out[2] = smoothHermiteComponent(p0[2], p1[2], p2[2], p3[2], dtPrev, span, dtNext, t);
  } else {
    out[0] = k1.post[0] + (k2.pre[0] - k1.post[0]) * t;
    out[1] = k1.post[1] + (k2.pre[1] - k1.post[1]) * t;
    out[2] = k1.post[2] + (k2.pre[2] - k1.post[2]) * t;
  }
  return out;
}

function dilateTransparentGutters(ctx: CanvasRenderingContext2D, w: number, h: number, passes = 4): void {
  const imgData = ctx.getImageData(0, 0, w, h);
  let src = new Uint8ClampedArray(imgData.data);
  let dst = new Uint8ClampedArray(imgData.data);

  for (let pass = 0; pass < passes; pass++) {
    let changed = false;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        if (src[idx + 3] >= 128) continue;

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let count = 0;

        // Check 4-connected neighbors first so edges bleed cleanly along pixel strips
        const cardinals = [
          [x - 1, y],
          [x + 1, y],
          [x, y - 1],
          [x, y + 1],
        ];
        for (let k = 0; k < 4; k++) {
          const nx = cardinals[k][0];
          const ny = cardinals[k][1];
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const nIdx = (ny * w + nx) * 4;
          if (src[nIdx + 3] >= 128) {
            rSum += src[nIdx];
            gSum += src[nIdx + 1];
            bSum += src[nIdx + 2];
            count++;
          }
        }

        if (count === 0) {
          const diagonals = [
            [x - 1, y - 1],
            [x + 1, y - 1],
            [x - 1, y + 1],
            [x + 1, y + 1],
          ];
          for (let k = 0; k < 4; k++) {
            const nx = diagonals[k][0];
            const ny = diagonals[k][1];
            if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
            const nIdx = (ny * w + nx) * 4;
            if (src[nIdx + 3] >= 128) {
              rSum += src[nIdx];
              gSum += src[nIdx + 1];
              bSum += src[nIdx + 2];
              count++;
            }
          }
        }

        if (count > 0) {
          dst[idx] = Math.round(rSum / count);
          dst[idx + 1] = Math.round(gSum / count);
          dst[idx + 2] = Math.round(bSum / count);
          dst[idx + 3] = 255;
          changed = true;
        }
      }
    }
    if (!changed) break;
    const swap = src;
    src = dst;
    dst = swap;
    dst.set(src);
  }

  imgData.data.set(src);
  ctx.putImageData(imgData, 0, 0);
}

function loadTexture(url: string): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        dilateTransparentGutters(ctx, w, h, 4);
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = true;
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.needsUpdate = true;
        resolve(tex);
        return;
      }

      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = true;
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      resolve(tex);
    };
    img.onerror = () => {
      const loader = new THREE.TextureLoader();
      loader.load(
        url,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.flipY = true;
          tex.magFilter = THREE.NearestFilter;
          tex.minFilter = THREE.NearestFilter;
          tex.generateMipmaps = false;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.needsUpdate = true;
          resolve(tex);
        },
        undefined,
        reject,
      );
    };
    img.src = url;
  });
}

async function fetchWeaponAssets(weaponId: PrimaryWeaponId): Promise<CachedAk47Assets> {
  const existing = cachedAssetsPromises.get(weaponId);
  if (existing) return existing;
  const cfg = WEAPON_ASSET_CONFIGS[weaponId];
  const promise = (async () => {
    const [geoRes, animRes, texture] = await Promise.all([
      fetch(cfg.geoUrl).then((r) => {
        if (!r.ok) throw new Error(`Failed to load ${cfg.geoUrl}`);
        return r.json() as Promise<BedrockGeoFile>;
      }),
      fetch(cfg.animUrl).then((r) => {
        if (!r.ok) throw new Error(`Failed to load ${cfg.animUrl}`);
        return r.json() as Promise<BedrockAnimFile>;
      }),
      loadTexture(cfg.texUrl),
    ]);

    const geo = geoRes['minecraft:geometry']?.[0];
    if (!geo) throw new Error('Invalid Bedrock geometry file');
    const clips = compileAnimations(animRes);
    return { geo, clips, texture };
  })();
  cachedAssetsPromises.set(weaponId, promise);
  return promise;
}

export function preloadWeaponAssets(weaponId: PrimaryWeaponId): void {
  void fetchWeaponAssets(weaponId).catch(() => {
    // Background preload only; game entry retries cleanly if needed
  });
}

function buildPolyMeshGeometry(
  pm: BedrockPolyMesh,
  pivot: Vec3Tuple,
  texW: number,
  texH: number,
  actualTexW = 256,
  actualTexH = 256,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const normUv = pm.normalized_uvs !== false;
  const invW = normUv ? 1 : 1 / texW;
  const invH = normUv ? 1 : 1 / texH;
  const [px, py, pz] = pivot;
  const insetU = 0.14 / Math.max(64, actualTexW);
  const insetV = 0.14 / Math.max(64, actualTexH);

  const getPos = (idx: number): Vec3Tuple => {
    const p = pm.positions[idx] ?? [0, 0, 0];
    // Mirror X to convert Bedrock entity coords into right-handed Three.js space
    return [-(p[0] - px), p[1] - py, p[2] - pz];
  };

  const getNorm = (idx: number): Vec3Tuple => {
    const n = pm.normals?.[idx];
    return n ? [-n[0], n[1], n[2]] : [0, 1, 0];
  };

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    uvMap: Map<number, [number, number]>,
    offsetX: number,
    offsetY: number,
    offsetZ: number,
  ) => {
    const tri = [a, b, c];
    for (let i = 0; i < 3; i++) {
      const t = tri[i];
      const pos = getPos(t[0]);
      const nrm = getNorm(t[1]);
      const uv = uvMap.get(t[2]) ?? [0, 0];
      positions.push(pos[0] + offsetX, pos[1] + offsetY, pos[2] + offsetZ);
      normals.push(nrm[0], nrm[1], nrm[2]);
      uvs.push(uv[0], uv[1]);
    }
  };

  // Track placed face planes & AABBs to nudge coplanar overlapping Blockbench parts apart cleanly
  const placedFaces: Array<{
    nx: number;
    ny: number;
    nz: number;
    d: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  }> = [];

  for (let i = 0; i < pm.polys.length; i++) {
    const poly = pm.polys[i];
    if (poly.length < 3) continue;

    // Inset each polygon's UV slightly toward its UV centroid so border triangles never sample neighbor UV islands
    let uMin = Infinity;
    let uMax = -Infinity;
    let vMin = Infinity;
    let vMax = -Infinity;
    for (let k = 0; k < poly.length; k++) {
      const rawUv = pm.uvs[poly[k][2]] ?? [0, 0];
      const u = rawUv[0] * invW;
      const v = rawUv[1] * invH;
      if (u < uMin) uMin = u;
      if (u > uMax) uMax = u;
      if (v < vMin) vMin = v;
      if (v > vMax) vMax = v;
    }
    const uMid = (uMin + uMax) * 0.5;
    const vMid = (vMin + vMax) * 0.5;
    const uHalf = (uMax - uMin) * 0.5;
    const vHalf = (vMax - vMin) * 0.5;
    const uShift = Math.min(insetU, uHalf * 0.28);
    const vShift = Math.min(insetV, vHalf * 0.28);

    const uvMap = new Map<number, [number, number]>();
    for (let k = 0; k < poly.length; k++) {
      const uvIdx = poly[k][2];
      const rawUv = pm.uvs[uvIdx] ?? [0, 0];
      let u = rawUv[0] * invW;
      let v = rawUv[1] * invH;
      if (uHalf > 1e-6) {
        u = u > uMid ? u - uShift : u < uMid ? u + uShift : u;
      }
      if (vHalf > 1e-6) {
        v = v > vMid ? v - vShift : v < vMid ? v + vShift : v;
      }
      uvMap.set(uvIdx, [u, v]);
    }

    // Align triangle winding to match exported normals so FrontSide shading is always outward & Z-fight free
    const p0 = getPos(poly[0][0]);
    const p1 = getPos(poly[1][0]);
    const p2 = getPos(poly[2][0]);
    const e1x = p1[0] - p0[0];
    const e1y = p1[1] - p0[1];
    const e1z = p1[2] - p0[2];
    const e2x = p2[0] - p0[0];
    const e2y = p2[1] - p0[1];
    const e2z = p2[2] - p0[2];
    const gx = e1y * e2z - e1z * e2y;
    const gy = e1z * e2x - e1x * e2z;
    const gz = e1x * e2y - e1y * e2x;
    const n0 = getNorm(poly[0][1]);
    const aligned = gx * n0[0] + gy * n0[1] + gz * n0[2] >= 0;

    // Compute geometric unit normal & plane distance for coplanar Z-fighting detection
    const gLen = Math.hypot(gx, gy, gz) || 1;
    let fnx = gx / gLen;
    let fny = gy / gLen;
    let fnz = gz / gLen;
    if (!aligned) {
      fnx = -fnx;
      fny = -fny;
      fnz = -fnz;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let k = 0; k < poly.length; k++) {
      const pt = getPos(poly[k][0]);
      if (pt[0] < minX) minX = pt[0];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[1] > maxY) maxY = pt[1];
      if (pt[2] < minZ) minZ = pt[2];
      if (pt[2] > maxZ) maxZ = pt[2];
      cx += pt[0];
      cy += pt[1];
      cz += pt[2];
    }
    cx /= poly.length;
    cy /= poly.length;
    cz /= poly.length;
    const planeD = fnx * cx + fny * cy + fnz * cz;

    let overlapLayers = 0;
    for (let fi = 0; fi < placedFaces.length; fi++) {
      const pf = placedFaces[fi];
      if (Math.abs(fnx * pf.nx + fny * pf.ny + fnz * pf.nz) < 0.995) continue;
      if (Math.abs(planeD - pf.d) > 0.015) continue;
      const eps = 0.015;
      if (maxX < pf.minX - eps || pf.maxX < minX - eps) continue;
      if (maxY < pf.minY - eps || pf.maxY < minY - eps) continue;
      if (maxZ < pf.minZ - eps || pf.maxZ < minZ - eps) continue;
      const ox = Math.min(maxX, pf.maxX) - Math.max(minX, pf.minX);
      const oy = Math.min(maxY, pf.maxY) - Math.max(minY, pf.minY);
      const oz = Math.min(maxZ, pf.maxZ) - Math.max(minZ, pf.minZ);
      const axes = (ox > 0.005 ? 1 : 0) + (oy > 0.005 ? 1 : 0) + (oz > 0.005 ? 1 : 0);
      if (axes >= 2) {
        overlapLayers++;
      }
    }

    const nudge = overlapLayers > 0 ? Math.min(4, overlapLayers) * 0.007 : 0;
    const offX = fnx * nudge;
    const offY = fny * nudge;
    const offZ = fnz * nudge;

    placedFaces.push({
      nx: fnx,
      ny: fny,
      nz: fnz,
      d: planeD + nudge,
      minX: minX + offX,
      maxX: maxX + offX,
      minY: minY + offY,
      maxY: maxY + offY,
      minZ: minZ + offZ,
      maxZ: maxZ + offZ,
    });

    if (poly.length === 4) {
      if (aligned) {
        pushTri(poly[0], poly[1], poly[2], uvMap, offX, offY, offZ);
        pushTri(poly[0], poly[2], poly[3], uvMap, offX, offY, offZ);
      } else {
        pushTri(poly[0], poly[2], poly[1], uvMap, offX, offY, offZ);
        pushTri(poly[0], poly[3], poly[2], uvMap, offX, offY, offZ);
      }
    } else if (poly.length === 3) {
      if (aligned) {
        pushTri(poly[0], poly[1], poly[2], uvMap, offX, offY, offZ);
      } else {
        pushTri(poly[0], poly[2], poly[1], uvMap, offX, offY, offZ);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

interface PlacedFace {
  nx: number;
  ny: number;
  nz: number;
  d: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

const _cubeQuat = new THREE.Quaternion();
const _cubeEuler = new THREE.Euler();
const _cubeVert = new THREE.Vector3();
const _cubeNorm = new THREE.Vector3();

function buildCubeGeometry(
  cube: BedrockCube,
  bonePivot: Vec3Tuple,
  texW: number,
  texH: number,
  actualTexW = 256,
  actualTexH = 256,
  placedFaces?: PlacedFace[],
  spaceOffset: Vec3Tuple = [0, 0, 0],
): THREE.BufferGeometry {
  const inf = cube.inflate ?? 0;
  const insetU = 0.14 / Math.max(64, actualTexW);
  const insetV = 0.14 / Math.max(64, actualTexH);
  const [ox, oy, oz] = cube.origin;
  const [sx, sy, sz] = cube.size;

  const x0 = -(ox + sx + inf - bonePivot[0]);
  const x1 = -(ox - inf - bonePivot[0]);
  const y0 = oy - inf - bonePivot[1];
  const y1 = oy + sy + inf - bonePivot[1];
  const z0 = oz - inf - bonePivot[2];
  const z1 = oz + sz + inf - bonePivot[2];

  const hasRot = Boolean(
    cube.rotation &&
      (Math.abs(cube.rotation[0]) > 1e-4 ||
        Math.abs(cube.rotation[1]) > 1e-4 ||
        Math.abs(cube.rotation[2]) > 1e-4),
  );
  let pivX = 0;
  let pivY = 0;
  let pivZ = 0;
  if (hasRot && cube.rotation) {
    const cp = cube.pivot ?? [0, 0, 0];
    pivX = -(cp[0] - bonePivot[0]);
    pivY = cp[1] - bonePivot[1];
    pivZ = cp[2] - bonePivot[2];
    // Canonical Blockbench/Bedrock-to-Three.js rotation conversion (X-mirrored): (-rx, -ry, +rz) in ZYX order
    _cubeEuler.set(
      -cube.rotation[0] * DEG2RAD,
      -cube.rotation[1] * DEG2RAD,
      cube.rotation[2] * DEG2RAD,
      'ZYX',
    );
    _cubeQuat.setFromEuler(_cubeEuler);
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const uvDict = Array.isArray(cube.uv) ? null : cube.uv;

  const getFaceUv = (
    face: 'north' | 'south' | 'east' | 'west' | 'up' | 'down',
  ): [number, number, number, number] | null => {
    if (Array.isArray(cube.uv)) {
      return [0, 0, 0, 0];
    }
    const fd = uvDict?.[face];
    if (!fd) return null;
    const [u, v] = fd.uv;
    const [du, dv] = fd.uv_size ?? [0, 0];
    if (Math.abs(du) < 1e-6 && Math.abs(dv) < 1e-6) return null;
    let u0 = u / texW;
    let u1 = (u + du) / texW;
    // flipY=true in Three.js means v=0 is bottom of PNG, whereas Bedrock cube UV starts at top-left
    let v0 = 1 - v / texH;
    let v1 = 1 - (v + dv) / texH;
    // Inset slightly toward the face UV center so half-pixel Bedrock atlases never bleed neighbor texels
    const uMid = (u0 + u1) * 0.5;
    const vMid = (v0 + v1) * 0.5;
    const uHalf = Math.abs(u1 - u0) * 0.5;
    const vHalf = Math.abs(v1 - v0) * 0.5;
    if (uHalf > 1e-6) {
      const su = Math.min(insetU, uHalf * 0.28);
      u0 += u0 < uMid ? su : -su;
      u1 += u1 < uMid ? su : -su;
    }
    if (vHalf > 1e-6) {
      const sv = Math.min(insetV, vHalf * 0.28);
      v0 += v0 < vMid ? sv : -sv;
      v1 += v1 < vMid ? sv : -sv;
    }
    return [u0, v0, u1, v1];
  };

  const addQuad = (
    p0: Vec3Tuple,
    p1: Vec3Tuple,
    p2: Vec3Tuple,
    p3: Vec3Tuple,
    n: Vec3Tuple,
    t0: [number, number],
    t1: [number, number],
    t2: [number, number],
    t3: [number, number],
  ) => {
    let nx = n[0];
    let ny = n[1];
    let nz = n[2];
    if (hasRot) {
      _cubeNorm.set(nx, ny, nz).applyQuaternion(_cubeQuat);
      nx = _cubeNorm.x;
      ny = _cubeNorm.y;
      nz = _cubeNorm.z;
    }

    // Rotate all 4 quad corners into bone-local space first so coplanar overlap checks are exact
    const corners: Vec3Tuple[] = [p0, p1, p2, p3];
    const rCorners: Vec3Tuple[] = new Array(4);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let cx = 0;
    let cy = 0;
    let cz = 0;

    for (let i = 0; i < 4; i++) {
      let vx = corners[i][0];
      let vy = corners[i][1];
      let vz = corners[i][2];
      if (hasRot) {
        _cubeVert.set(vx - pivX, vy - pivY, vz - pivZ).applyQuaternion(_cubeQuat);
        vx = _cubeVert.x + pivX;
        vy = _cubeVert.y + pivY;
        vz = _cubeVert.z + pivZ;
      }
      rCorners[i] = [vx, vy, vz];
      const wx = vx + spaceOffset[0];
      const wy = vy + spaceOffset[1];
      const wz = vz + spaceOffset[2];
      if (wx < minX) minX = wx;
      if (wx > maxX) maxX = wx;
      if (wy < minY) minY = wy;
      if (wy > maxY) maxY = wy;
      if (wz < minZ) minZ = wz;
      if (wz > maxZ) maxZ = wz;
      cx += wx;
      cy += wy;
      cz += wz;
    }
    cx *= 0.25;
    cy *= 0.25;
    cz *= 0.25;

    // Separate coplanar overlapping faces along their outward normal (same + opposite facing for DoubleSide)
    let nudge = 0;
    if (placedFaces) {
      const planeD = nx * cx + ny * cy + nz * cz;
      const step = 0.007;
      const minSep = 0.005;
      const matchingDs: number[] = [];
      for (let fi = 0; fi < placedFaces.length; fi++) {
        const pf = placedFaces[fi];
        const dot = nx * pf.nx + ny * pf.ny + nz * pf.nz;
        if (Math.abs(dot) < 0.995) continue;
        const refD = dot >= 0 ? pf.d : -pf.d;
        if (Math.abs(planeD - refD) > 0.14) continue;
        const eps = 0.015;
        if (maxX < pf.minX - eps || pf.maxX < minX - eps) continue;
        if (maxY < pf.minY - eps || pf.maxY < minY - eps) continue;
        if (maxZ < pf.minZ - eps || pf.maxZ < minZ - eps) continue;
        const ox = Math.min(maxX, pf.maxX) - Math.max(minX, pf.minX);
        const oy = Math.min(maxY, pf.maxY) - Math.max(minY, pf.minY);
        const oz = Math.min(maxZ, pf.maxZ) - Math.max(minZ, pf.minZ);
        const axes = (ox > 0.005 ? 1 : 0) + (oy > 0.005 ? 1 : 0) + (oz > 0.005 ? 1 : 0);
        if (axes >= 2) {
          matchingDs.push(refD);
        }
      }

      if (matchingDs.length > 0) {
        let bestK = 0;
        let bestDist = -1;
        for (let k = 0; k <= 16; k++) {
          const candD = planeD + k * step;
          let closest = Infinity;
          for (let mi = 0; mi < matchingDs.length; mi++) {
            const dist = Math.abs(candD - matchingDs[mi]);
            if (dist < closest) closest = dist;
          }
          if (closest >= minSep) {
            bestK = k;
            bestDist = closest;
            break;
          }
          if (closest > bestDist) {
            bestDist = closest;
            bestK = k;
          }
        }
        nudge = bestK * step;
      }

      placedFaces.push({
        nx,
        ny,
        nz,
        d: planeD + nudge,
        minX,
        maxX,
        minY,
        maxY,
        minZ,
        maxZ,
      });
    }

    const offX = nx * nudge;
    const offY = ny * nudge;
    const offZ = nz * nudge;
    const qIndices = [0, 1, 2, 0, 2, 3];
    const tcs: [number, number][] = [t0, t1, t2, t0, t2, t3];
    for (let i = 0; i < 6; i++) {
      const rv = rCorners[qIndices[i]];
      positions.push(rv[0] + offX, rv[1] + offY, rv[2] + offZ);
      normals.push(nx, ny, nz);
      uvs.push(tcs[i][0], tcs[i][1]);
    }
  };

  // Skip omitted faces so Bedrock models with partial UV maps (like AI AWP) never emit stretched (0,0) quads.
  // Triangle winding is strictly outward CCW in right-handed Three.js space.

  // north (-Z)
  {
    const f = getFaceUv('north');
    if (f) {
      const [u0, v0, u1, v1] = f;
      addQuad(
        [x1, y0, z0],
        [x0, y0, z0],
        [x0, y1, z0],
        [x1, y1, z0],
        [0, 0, -1],
        [u0, v1],
        [u1, v1],
        [u1, v0],
        [u0, v0],
      );
    }
  }
  // south (+Z)
  {
    const f = getFaceUv('south');
    if (f) {
      const [u0, v0, u1, v1] = f;
      addQuad(
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
        [0, 0, 1],
        [u0, v1],
        [u1, v1],
        [u1, v0],
        [u0, v0],
      );
    }
  }
  // mirrored +X (x1 = -ox) corresponds to Bedrock -X, which is the 'east' face
  {
    const f = getFaceUv('east');
    if (f) {
      const [u0, v0, u1, v1] = f;
      addQuad(
        [x1, y0, z1],
        [x1, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
        [1, 0, 0],
        [u1, v1],
        [u0, v1],
        [u0, v0],
        [u1, v0],
      );
    }
  }
  // mirrored -X (x0 = -(ox+sx)) corresponds to Bedrock +X, which is the 'west' face
  {
    const f = getFaceUv('west');
    if (f) {
      const [u0, v0, u1, v1] = f;
      addQuad(
        [x0, y0, z0],
        [x0, y0, z1],
        [x0, y1, z1],
        [x0, y1, z0],
        [-1, 0, 0],
        [u1, v1],
        [u0, v1],
        [u0, v0],
        [u1, v0],
      );
    }
  }
  // up (+Y)
  {
    const f = getFaceUv('up');
    if (f) {
      const [u0, v0, u1, v1] = f;
      addQuad(
        [x0, y1, z1],
        [x1, y1, z1],
        [x1, y1, z0],
        [x0, y1, z0],
        [0, 1, 0],
        [u1, v1],
        [u0, v1],
        [u0, v0],
        [u1, v0],
      );
    }
  }
  // down (-Y)
  {
    const f = getFaceUv('down');
    if (f) {
      const [u0, v0, u1, v1] = f;
      addQuad(
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y0, z1],
        [x0, y0, z1],
        [0, -1, 0],
        [u1, v0],
        [u0, v0],
        [u0, v1],
        [u1, v1],
      );
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Builds an FPS hand/arm cube mapped directly onto a standard 64x64 Minecraft player skin texture.
 * In ak47_geo arm cubes, y1 is the wrist/fist gripping the weapon and y0 is the shoulder end,
 * so side-face V coordinates place the bare hand pixels at y1 and the sleeve at y0.
 */
function buildSkinHandCubeGeometry(
  cube: BedrockCube,
  bonePivot: Vec3Tuple,
  uvOrigin: [number, number],
): THREE.BufferGeometry {
  const inf = cube.inflate ?? 0;
  const [ox, oy, oz] = cube.origin;
  const [sx, sy, sz] = cube.size;
  const [u, v] = uvOrigin;
  const texW = 64;
  const texH = 64;

  const x0 = -(ox + sx + inf - bonePivot[0]);
  const x1 = -(ox - inf - bonePivot[0]);
  const y0 = oy - inf - bonePivot[1];
  const y1 = oy + sy + inf - bonePivot[1];
  const z0 = oz - inf - bonePivot[2];
  const z1 = oz + sz + inf - bonePivot[2];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const epsU = 0.04 / 128;
  const epsV = 0.04 / 128;
  const uRect = (px: number, pw: number): [number, number] => [
    px / texW + epsU,
    (px + pw) / texW - epsU,
  ];
  const vRect = (py: number, ph: number): [number, number] => [
    1 - py / texH - epsV,
    1 - (py + ph) / texH + epsV,
  ];

  const addQuad = (
    p0: Vec3Tuple,
    p1: Vec3Tuple,
    p2: Vec3Tuple,
    p3: Vec3Tuple,
    n: Vec3Tuple,
    t0: [number, number],
    t1: [number, number],
    t2: [number, number],
    t3: [number, number],
  ) => {
    const verts: Vec3Tuple[] = [p0, p1, p2, p0, p2, p3];
    const tcs: [number, number][] = [t0, t1, t2, t0, t2, t3];
    for (let i = 0; i < 6; i++) {
      positions.push(verts[i][0], verts[i][1], verts[i][2]);
      normals.push(n[0], n[1], n[2]);
      uvs.push(tcs[i][0], tcs[i][1]);
    }
  };

  // Side strip V flipped so y0=shoulder (v+4) and y1=bare fist/wrist (v+16).
  // FPS arm bones are rolled ~180deg around Z (y1 forward, -Z thumb up), so +X is RightArm-palm / LeftArm-outer
  // and -X is RightArm-outer / LeftArm-palm — mirror X UV wrap so both palms & fingers face inward toward the gun.
  const [vShoulder, vHand] = vRect(v + 4, 12);

  // North (-Z, thumb/top side)
  {
    const [u0, u1] = uRect(u + 4, 4);
    addQuad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], [u0, vShoulder], [u1, vShoulder], [u1, vHand], [u0, vHand]);
  }
  // South (+Z, pinky/bottom side)
  {
    const [u0, u1] = uRect(u + 12, 4);
    addQuad([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [0, 0, 1], [u0, vShoulder], [u1, vShoulder], [u1, vHand], [u0, vHand]);
  }
  // Right (+X = RightArm inner palm [u+8..12] facing gun / LeftArm outer back [u+8..12] facing away)
  {
    const [u0, u1] = uRect(u + 8, 4);
    addQuad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], [u0, vShoulder], [u1, vShoulder], [u1, vHand], [u0, vHand]);
  }
  // Left (-X = RightArm outer back [u+0..4] facing away / LeftArm inner palm [u+0..4] facing gun)
  {
    const [u0, u1] = uRect(u, 4);
    addQuad([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [-1, 0, 0], [u0, vShoulder], [u1, vShoulder], [u1, vHand], [u0, vHand]);
  }
  // Up (+Y = fist/hand end cap) uses Minecraft bottom hand cap [u+8, v, 4, 4]
  {
    const [u0, u1] = uRect(u + 8, 4);
    const [vTop, vBot] = vRect(v, 4);
    addQuad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], [u0, vTop], [u1, vTop], [u1, vBot], [u0, vBot]);
  }
  // Down (-Y = shoulder end cap) uses Minecraft top shoulder cap [u+4, v, 4, 4]
  {
    const [u0, u1] = uRect(u + 4, 4);
    const [vTop, vBot] = vRect(v, 4);
    addQuad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], [0, -1, 0], [u0, vBot], [u1, vBot], [u1, vTop], [u0, vTop]);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

function buildSkinHand3DCubeGeometry(
  cube: BedrockCube,
  bonePivot: Vec3Tuple,
  uvOrigin: [number, number],
  pixels: SkinPixelData,
  boneName: string,
): THREE.BufferGeometry {
  const inf = cube.inflate ?? 0.25;
  const [ox, oy, oz] = cube.origin;
  const [sx, sy, sz] = cube.size;
  const [u, v] = uvOrigin;

  const bx0 = -(ox + sx - bonePivot[0]);
  const bx1 = -(ox - bonePivot[0]);
  const by0 = oy - bonePivot[1];
  const by1 = oy + sy - bonePivot[1];
  const bz0 = oz - bonePivot[2];
  const bz1 = oz + sz - bonePivot[2];

  const infZ = inf;
  const infX = Math.max(0.05, inf - 0.002);
  const infY = Math.max(0.05, inf - 0.004);

  const faces: ExtrudedLayerFaceSpec[] = [
    // North (-Z, thumb/top side)
    {
      origin: [bx0 - infZ, by0 - infZ, bz0],
      axisU: [1, 0, 0],
      axisV: [0, 1, 0],
      normal: [0, 0, -1],
      spanU: sx + 2 * infZ,
      spanV: sy + 2 * infZ,
      uv: [u + 4, v + 4, 4, 12],
      dOuter: infZ,
    },
    // South (+Z, pinky/bottom side)
    {
      origin: [bx1 + infZ, by0 - infZ, bz1],
      axisU: [-1, 0, 0],
      axisV: [0, 1, 0],
      normal: [0, 0, 1],
      spanU: sx + 2 * infZ,
      spanV: sy + 2 * infZ,
      uv: [u + 12, v + 4, 4, 12],
      dOuter: infZ,
    },
    // Right (+X)
    {
      origin: [bx1, by0 - infX, bz0 - infX],
      axisU: [0, 0, 1],
      axisV: [0, 1, 0],
      normal: [1, 0, 0],
      spanU: sz + 2 * infX,
      spanV: sy + 2 * infX,
      uv: [u + 8, v + 4, 4, 12],
      dOuter: infX,
    },
    // Left (-X)
    {
      origin: [bx0, by0 - infX, bz1 + infX],
      axisU: [0, 0, -1],
      axisV: [0, 1, 0],
      normal: [-1, 0, 0],
      spanU: sz + 2 * infX,
      spanV: sy + 2 * infX,
      uv: [u, v + 4, 4, 12],
      dOuter: infX,
    },
    // Up (+Y, fist/hand end cap)
    {
      origin: [bx0 - infY, by1, bz0 - infY],
      axisU: [1, 0, 0],
      axisV: [0, 0, 1],
      normal: [0, 1, 0],
      spanU: sx + 2 * infY,
      spanV: sz + 2 * infY,
      uv: [u + 8, v, 4, 4],
      dOuter: infY,
    },
    // Down (-Y, shoulder end cap)
    {
      origin: [bx0 - infY, by0, bz1 + infY],
      axisU: [1, 0, 0],
      axisV: [0, 0, -1],
      normal: [0, -1, 0],
      spanU: sx + 2 * infY,
      spanV: sz + 2 * infY,
      uv: [u + 4, v, 4, 4],
      dOuter: infY,
    },
  ];

  const key = pixels.cacheKey
    ? `fpshand|${pixels.cacheKey}|${boneName}|${u},${v}|${inf}`
    : undefined;
  return buildExtrudedLayerFromFaces(faces, pixels, 64, 64, key);
}

interface BoneNode {
  name: string;
  group: THREE.Group;
  restLocalPos: Vec3Tuple; // mirrored X
  restRotDeg: Vec3Tuple; // raw Bedrock degrees
}

export interface ClonedWeaponProp {
  mesh: THREE.Object3D;
  halfExtents: THREE.Vector3;
  restY: number;
  restRotX: number;
  restRotZ: number;
}

export interface WeaponRig {
  /** Which primary weapon ID this rig represents */
  weaponId: PrimaryWeaponId;
  /** Root group ready to mount in Three.js scene (already scaled by 1/16 and rotated to face -Z) */
  root: THREE.Group;
  /** World-queryable muzzle flash bone */
  muzzleBone: THREE.Object3D | null;
  /** Named animation clips available in the file */
  clipNames: string[];
  /** Play a one-shot or looping Bedrock clip layered on top of idle */
  playAction: (clipName: string, options?: { speed?: number; loop?: boolean }) => void;
  /** Stop the active action clip immediately and return to idle */
  stopAction: () => void;
  /** Current active action clip name (or null when idling) */
  getActiveAction: () => string | null;
  /** Set ADS blend factor 0 (hip) .. 1 (aiming down sights) */
  setAds: (weight: number) => void;
  /** Advance animations and apply bone transforms */
  update: (dt: number) => void;
  /** Get current world position of muzzle flash bone */
  getMuzzleWorldPosition: (target: THREE.Vector3) => THREE.Vector3;
  /** Get current world position of ejection port / shell bone */
  getShellWorldPosition: (target: THREE.Vector3) => boolean;
  /** Get exact world position & orientation of the weapon's open ejection port window */
  getShellWorldTransform: (posOut: THREE.Vector3, quatOut: THREE.Quaternion) => boolean;
  /** Get current world position of primary magazine bone */
  getMagWorldPosition: (target: THREE.Vector3) => boolean;
  /** Get exact world center & quaternion of the animated dropped magazine bone (additional_magazine / mag_standard2) */
  getDroppedMagWorldTransform: (posOut: THREE.Vector3, quatOut: THREE.Quaternion) => boolean;
  /** Hide/show the viewmodel's animated dropped magazine (used during seamless handoff to world physics) */
  setAdditionalMagHidden: (hidden: boolean) => void;
  /** Clone the weapon's exact real Bedrock spent bullet casing bone for Layer-0 world physics */
  cloneShellObject: () => ClonedWeaponProp | null;
  /** Clone the weapon's exact real Bedrock magazine bone for Layer-0 world physics (AK-47 only) */
  cloneMagObject: () => ClonedWeaponProp | null;
  /** Get current world positions of the exact in-game righthand and lefthand palm grips */
  getHandGripWorldPositions: (rightOut: THREE.Vector3, leftOut: THREE.Vector3) => boolean;
  /** Get current animation camera bone rotation offset (radians, XYZ applied as ZYX) */
  getCameraRotationOffset: (target: THREE.Vector3) => THREE.Vector3;
  /** Dispose instance geometries and material (never disposes shared cached texture) */
  dispose: () => void;
}

export type Ak47Rig = WeaponRig;

export interface LoadWeaponOptions {
  showHands?: boolean;
  scaleMultiplier?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  /** Optional 64x64 Minecraft player skin texture to dress FPS viewmodel arms */
  handTexture?: THREE.Texture;
  /** Called at the exact keyframe timestamps of Bedrock `sound_effects` */
  onSoundEffect?: (effectName: string, clipName: string, time: number) => void;
  /** Called when an active non-looping action is interrupted/cancelled before finishing */
  onActionInterrupted?: (prevClipName: string) => void;
}

export type LoadAk47Options = LoadWeaponOptions;

export async function loadAk47Rig(options: LoadWeaponOptions = {}): Promise<WeaponRig> {
  return loadWeaponRig('ak47', options);
}

export async function loadWeaponRig(
  weaponId: PrimaryWeaponId = 'ak47',
  options: LoadWeaponOptions = {},
): Promise<WeaponRig> {
  const {
    showHands = true,
    scaleMultiplier = 1,
    castShadow = false,
    receiveShadow = false,
    handTexture,
    onSoundEffect,
    onActionInterrupted,
  } = options;

  const cfg = WEAPON_ASSET_CONFIGS[weaponId];
  const { animPrefix } = cfg;
  const { geo, clips, texture } = await fetchWeaponAssets(weaponId);
  const texW = geo.description.texture_width || 128;
  const texH = geo.description.texture_height || 128;

  const texImg = texture.image as { width?: number; height?: number } | undefined;
  const actualTexW = texImg?.width || texW;
  const actualTexH = texImg?.height || texH;

  const material = new THREE.MeshStandardMaterial({
    map: texture,
    alphaTest: 0,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.56,
    metalness: 0.3,
  });

  const attachmentMaterial = material.clone();
  attachmentMaterial.polygonOffset = true;
  attachmentMaterial.polygonOffsetFactor = -1;
  attachmentMaterial.polygonOffsetUnits = -1;

  const bulletMaterial = material.clone();
  bulletMaterial.polygonOffset = true;
  bulletMaterial.polygonOffsetFactor = -2;
  bulletMaterial.polygonOffsetUnits = -2;

  const sightMaterial = material.clone();
  sightMaterial.polygonOffset = true;
  sightMaterial.polygonOffsetFactor = -3;
  sightMaterial.polygonOffsetUnits = -3;

  const handMaterial = handTexture
    ? new THREE.MeshStandardMaterial({
        map: handTexture,
        alphaTest: 0.5,
        transparent: false,
        side: THREE.DoubleSide,
        roughness: 0.82,
        metalness: 0.06,
      })
    : null;

  const geometries = new Set<THREE.BufferGeometry>();
  const handOverlayUpgrades: Array<{
    mesh: THREE.Mesh;
    cube: BedrockCube;
    pivot: Vec3Tuple;
    uvOrigin: [number, number];
    boneName: string;
  }> = [];
  const initialHandPixels = handTexture ? extractSkinPixelData(handTexture) : null;
  const root = new THREE.Group();
  root.name = `${weaponId}_root`;

  // Wrapper converts Bedrock idle rotation [0, -180, 0] + mirror X so the gun faces -Z in Three.js
  const wrapper = new THREE.Group();
  wrapper.name = `${weaponId}_bedrock_wrapper`;
  wrapper.rotation.y = Math.PI;
  wrapper.scale.setScalar(BEDROCK_UNIT_SCALE * scaleMultiplier);
  root.add(wrapper);

  const boneMap = new Map<string, BoneNode>();
  const rawPivots = new Map<string, Vec3Tuple>();
  // Shared rest-space face registry prevents coplanar Z-fighting across overlapping Bedrock cubes (e.g. AI AWP)
  const weaponPlacedFaces: PlacedFace[] = [];

  for (const bDef of geo.bones) {
    rawPivots.set(bDef.name, bDef.pivot ?? [0, 0, 0]);
  }

  // First pass: create groups
  for (const bDef of geo.bones) {
    const group = new THREE.Group();
    group.name = bDef.name;
    group.rotation.order = 'ZYX';

    const pivot = bDef.pivot ?? [0, 0, 0];
    const parentPivot = bDef.parent ? (rawPivots.get(bDef.parent) ?? [0, 0, 0]) : [0, 0, 0];
    const restLocalPos: Vec3Tuple = [
      -(pivot[0] - parentPivot[0]),
      pivot[1] - parentPivot[1],
      pivot[2] - parentPivot[2],
    ];
    const restRotDeg: Vec3Tuple = bDef.rotation ? [...bDef.rotation] : [0, 0, 0];

    group.position.set(restLocalPos[0], restLocalPos[1], restLocalPos[2]);
    // Exact Blockbench/Bedrock-to-Three.js rotation conversion: (-rx, -ry, +rz) in ZYX order
    group.rotation.set(
      -restRotDeg[0] * DEG2RAD,
      -restRotDeg[1] * DEG2RAD,
      restRotDeg[2] * DEG2RAD,
      'ZYX',
    );

    if (cfg.hiddenBones.has(bDef.name)) {
      group.visible = false;
    }
    if (!showHands && (bDef.name === 'lefthand' || bDef.name === 'righthand')) {
      group.visible = false;
    }

    if (bDef.poly_mesh) {
      const meshGeo = buildPolyMeshGeometry(bDef.poly_mesh, pivot, texW, texH, actualTexW, actualTexH);
      geometries.add(meshGeo);
      const isBulletBone = bDef.name === '762x2' || bDef.name === '762x4';
      const isAttachmentBone = bDef.name !== 'AK47' && !isBulletBone;
      const polyMat = isBulletBone ? bulletMaterial : isAttachmentBone ? attachmentMaterial : material;
      const mesh = new THREE.Mesh(meshGeo, polyMat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      group.add(mesh);
    }

    if (bDef.cubes) {
      const isRightHand = bDef.name === 'righthand_pos';
      const isLeftHand = bDef.name === 'lefthand_pos';
      const useSkinHand = Boolean(handMaterial && (isRightHand || isLeftHand));
      const isSightDot =
        bDef.name === 'fore_sight_illuminated' || bDef.name === 'rear_sight_illuminated';
      const isHidden = cfg.hiddenBones.has(bDef.name);
      const isMovingOrBulletBone =
        bDef.name === 'mag_standard' ||
        bDef.name === 'mag' ||
        bDef.name === 'bullet_in_barrel' ||
        bDef.name === 'bullet_in_bolt' ||
        bDef.name === 'bullet_in_mag' ||
        bDef.name.startsWith('86x') ||
        bDef.name.startsWith('762x');
      const bonePlacedFaces: PlacedFace[] | undefined =
        isRightHand || isLeftHand || isHidden
          ? undefined
          : isMovingOrBulletBone
            ? []
            : weaponPlacedFaces;
      const spaceOffset: Vec3Tuple = isMovingOrBulletBone
        ? [0, 0, 0]
        : [-pivot[0], pivot[1], pivot[2]];
      const cubeMat = useSkinHand ? handMaterial! : isSightDot ? sightMaterial : material;
      for (const cube of bDef.cubes) {
        const isOuter = (cube.inflate ?? 0) > 0;
        const uvOrigin: [number, number] = isRightHand
          ? isOuter
            ? [40, 32]
            : [40, 16]
          : isOuter
            ? [48, 48]
            : [32, 48];
        const cubeGeo = useSkinHand
          ? isOuter && initialHandPixels
            ? buildSkinHand3DCubeGeometry(cube, pivot, uvOrigin, initialHandPixels, bDef.name)
            : buildSkinHandCubeGeometry(cube, pivot, uvOrigin)
          : buildCubeGeometry(
              cube,
              pivot,
              texW,
              texH,
              actualTexW,
              actualTexH,
              bonePlacedFaces,
              spaceOffset,
            );
        geometries.add(cubeGeo);
        // Use DoubleSide material so all partial-shell and hollow Bedrock cubes (169+ in AI AWP) remain 100% solid
        const mesh = new THREE.Mesh(cubeGeo, cubeMat);
        mesh.castShadow = castShadow;
        mesh.receiveShadow = receiveShadow;
        group.add(mesh);
        if (useSkinHand && isOuter && !initialHandPixels) {
          handOverlayUpgrades.push({
            mesh,
            cube,
            pivot,
            uvOrigin,
            boneName: bDef.name,
          });
        }
      }
    }

    boneMap.set(bDef.name, { name: bDef.name, group, restLocalPos, restRotDeg });
  }

  let unsubHandSkin: (() => void) | null = null;
  if (handTexture && handOverlayUpgrades.length > 0) {
    unsubHandSkin = subscribeSkinTextureUpdates(() => {
      const pixels = extractSkinPixelData(handTexture);
      if (!pixels) return;
      for (const entry of handOverlayUpgrades) {
        const prevGeo = entry.mesh.geometry;
        const nextGeo = buildSkinHand3DCubeGeometry(
          entry.cube,
          entry.pivot,
          entry.uvOrigin,
          pixels,
          entry.boneName,
        );
        entry.mesh.geometry = nextGeo;
        geometries.delete(prevGeo);
        geometries.add(nextGeo);
        prevGeo.dispose();
      }
      handOverlayUpgrades.length = 0;
      unsubHandSkin?.();
      unsubHandSkin = null;
    });
  }

  // Second pass: parent bones cleanly
  for (const bDef of geo.bones) {
    const node = boneMap.get(bDef.name);
    if (!node) continue;
    if (bDef.parent && boneMap.has(bDef.parent)) {
      boneMap.get(bDef.parent)!.group.add(node.group);
    } else {
      wrapper.add(node.group);
    }
  }

  const additionalMagBone = boneMap.get('additional_magazine')?.group ?? null;
  if (additionalMagBone) additionalMagBone.visible = false;

  const muzzleBone = boneMap.get('muzzle_flash')?.group ?? boneMap.get('muzzle_pos')?.group ?? null;
  const shellBone = boneMap.get('shell')?.group ?? null;
  const magBone =
    boneMap.get('mag_standard')?.group ??
    boneMap.get('magazine')?.group ??
    boneMap.get('magzine')?.group ??
    null;
  const droppedMagBoneName = boneMap.has('mag_standard2')
    ? 'mag_standard2'
    : cfg.magCloneBoneName;
  const droppedMagBone =
    (droppedMagBoneName ? boneMap.get(droppedMagBoneName)?.group : null) ?? magBone;

  // Measure unscaled bone-local center of the magazine mesh so world handoff matches pixel-for-pixel
  const droppedMagLocalCenter = new THREE.Vector3();
  if (droppedMagBone) {
    const tmpBox = new THREE.Box3();
    const childBox = new THREE.Box3();
    let hasChild = false;
    for (const child of droppedMagBone.children) {
      if (child instanceof THREE.Mesh) {
        if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
        if (child.geometry.boundingBox) {
          childBox.copy(child.geometry.boundingBox);
          child.updateMatrix();
          childBox.applyMatrix4(child.matrix);
          if (!hasChild) {
            tmpBox.copy(childBox);
            hasChild = true;
          } else {
            tmpBox.union(childBox);
          }
        }
      }
    }
    if (hasChild) {
      tmpBox.getCenter(droppedMagLocalCenter);
    }
  }

  const extractPalmAnchor = (boneName: string): { bone: THREE.Object3D; local: THREE.Vector3 } | null => {
    const node = boneMap.get(boneName);
    const bDef = geo.bones.find((b) => b.name === boneName);
    if (!node || !bDef?.cubes?.length) return null;
    const baseCube = bDef.cubes.find((c) => !c.inflate) ?? bDef.cubes[0];
    const pivot = bDef.pivot ?? [0, 0, 0];
    const [ox, oy, oz] = baseCube.origin;
    const [sx, sy, sz] = baseCube.size;
    // In Blockbench FPS arm geometry, y1 is the wrist/palm end touching the gun; y0 + 11 centers inside the fist
    const palmY = Math.min(oy + sy, oy + 11) - pivot[1];
    const palmX = -((ox + sx * 0.5) - pivot[0]);
    const palmZ = oz + sz * 0.5 - pivot[2];
    return { bone: node.group, local: new THREE.Vector3(palmX, palmY, palmZ) };
  };

  const rightPalmAnchor = extractPalmAnchor('righthand_pos');
  const leftPalmAnchor = extractPalmAnchor('lefthand_pos');

  const idleClip = clips.get(`animation.${animPrefix}.idle`) ?? null;
  const adsClip = clips.get(`animation.${animPrefix}.ads`) ?? null;

  let activeClip: CompiledClip | null = null;
  let activeTime = 0;
  let activeSpeed = 1;
  let activeLoop = false;
  let nextCueIdx = 0;
  let idleTime = 0;
  let adsWeight = 0;

  // Crisp low-pass state for camera bone & ADS reload roott split (zero sluggish spring delay)
  let lastUpdateDt = 0.016;
  let smoothRoottRx = 0;
  let smoothRoottRy = 0;
  let smoothRoottRz = 0;
  let smoothCamRx = 0;
  let smoothCamRy = 0;
  let smoothCamRz = 0;

  const isAdsReloadClip = (name: string | undefined) =>
    name === `animation.${animPrefix}.reload_ads` || name === `animation.${animPrefix}.tacreload_ads`;

  const _posBuf: Vec3Tuple = [0, 0, 0];
  const _rotBuf: Vec3Tuple = [0, 0, 0];
  const _scaleBuf: Vec3Tuple = [1, 1, 1];

  let additionalMagForceHidden = false;

  const applyPose = () => {
    const showAdditionalMag =
      !additionalMagForceHidden &&
      activeClip !== null &&
      cfg.additionalMagClips.has(activeClip.name);
    if (additionalMagBone) {
      additionalMagBone.visible = showAdditionalMag;
    }

    boneMap.forEach((node) => {
      let px = node.restLocalPos[0];
      let py = node.restLocalPos[1];
      let pz = node.restLocalPos[2];
      let rx = node.restRotDeg[0];
      let ry = node.restRotDeg[1];
      let rz = node.restRotDeg[2];
      let sx = 1;
      let sy = 1;
      let sz = 1;

      const idleBone = idleClip?.bones.get(node.name);
      if (idleBone) {
        if (idleBone.position) {
          sampleChannel(idleBone.position, idleTime, _posBuf);
          px += -_posBuf[0];
          py += _posBuf[1];
          pz += _posBuf[2];
        }
        if (idleBone.rotation) {
          sampleChannel(idleBone.rotation, idleTime, _rotBuf);
          rx += _rotBuf[0];
          ry += _rotBuf[1];
          rz += _rotBuf[2];
        }
        if (idleBone.scale) {
          sampleChannel(idleBone.scale, idleTime, _scaleBuf);
          sx = _scaleBuf[0];
          sy = _scaleBuf[1];
          sz = _scaleBuf[2];
        }
      }

      const actBone = activeClip?.bones.get(node.name);
      if (actBone) {
        if (actBone.position) {
          sampleChannel(actBone.position, activeTime, _posBuf);
          // Override base idle channel on this bone when active clip drives it
          px = node.restLocalPos[0] + -_posBuf[0];
          py = node.restLocalPos[1] + _posBuf[1];
          pz = node.restLocalPos[2] + _posBuf[2];
        }
        if (actBone.rotation) {
          sampleChannel(actBone.rotation, activeTime, _rotBuf);
          if (node.name === 'roott' && isAdsReloadClip(activeClip?.name)) {
            // In reload_ads / tacreload_ads the author copied the hip `camera` curve onto `roott`.
            // Keep a crisp, controlled portion on the weapon root so iron sights stay steady,
            // while routing the companion camera motion below for natural FPS feel.
            const targetRx = _rotBuf[0] * 0.45;
            const targetRy = _rotBuf[1] * 0.45;
            const targetRz = _rotBuf[2] * 0.42;
            const alpha = 1 - Math.exp(-16 * lastUpdateDt);
            smoothRoottRx += (targetRx - smoothRoottRx) * alpha;
            smoothRoottRy += (targetRy - smoothRoottRy) * alpha;
            smoothRoottRz += (targetRz - smoothRoottRz) * alpha;
            rx = node.restRotDeg[0] + smoothRoottRx;
            ry = node.restRotDeg[1] + smoothRoottRy;
            rz = node.restRotDeg[2] + smoothRoottRz;
          } else {
            rx = node.restRotDeg[0] + _rotBuf[0];
            ry = node.restRotDeg[1] + _rotBuf[1];
            rz = node.restRotDeg[2] + _rotBuf[2];
          }
        }
        if (actBone.scale) {
          sampleChannel(actBone.scale, activeTime, _scaleBuf);
          sx = _scaleBuf[0];
          sy = _scaleBuf[1];
          sz = _scaleBuf[2];
        }
      }

      // Gently settle ADS-reload roott smoothing back to 0 when clip finishes
      if (node.name === 'roott' && !isAdsReloadClip(activeClip?.name)) {
        const settle = 1 - Math.exp(-10 * lastUpdateDt);
        smoothRoottRx += (0 - smoothRoottRx) * settle;
        smoothRoottRy += (0 - smoothRoottRy) * settle;
        smoothRoottRz += (0 - smoothRoottRz) * settle;
        if (
          Math.abs(smoothRoottRx) > 0.001 ||
          Math.abs(smoothRoottRy) > 0.001 ||
          Math.abs(smoothRoottRz) > 0.001
        ) {
          rx += smoothRoottRx;
          ry += smoothRoottRy;
          rz += smoothRoottRz;
        }
      }

      if (adsWeight > 0.001) {
        const adsBone = adsClip?.bones.get(node.name);
        if (adsBone?.position) {
          sampleChannel(adsBone.position, 0, _posBuf);
          px += -_posBuf[0] * adsWeight;
          py += _posBuf[1] * adsWeight;
          pz += _posBuf[2] * adsWeight;
        }
        if (adsBone?.rotation) {
          sampleChannel(adsBone.rotation, 0, _rotBuf);
          rx += _rotBuf[0] * adsWeight;
          ry += _rotBuf[1] * adsWeight;
          rz += _rotBuf[2] * adsWeight;
        }
        if (node.name === 'bone') {
          px += -cfg.adsBoneOffset[0] * adsWeight;
          py += cfg.adsBoneOffset[1] * adsWeight;
          pz += cfg.adsBoneOffset[2] * adsWeight;
        }
      }

      node.group.position.set(px, py, pz);
      // Exact Blockbench/Bedrock-to-Three.js rotation conversion: (-rx, -ry, +rz) in ZYX order
      node.group.rotation.set(
        -rx * DEG2RAD,
        -ry * DEG2RAD,
        rz * DEG2RAD,
        'ZYX',
      );
      const isScaleZero = sx <= 0.001 && sy <= 0.001 && sz <= 0.001;
      node.group.scale.set(
        Math.max(0.0001, sx),
        Math.max(0.0001, sy),
        Math.max(0.0001, sz),
      );
      if (node.name === 'additional_magazine') {
        node.group.visible = showAdditionalMag && !isScaleZero;
      } else if (node.name === 'bullet_in_mag' || node.name === 'bullet') {
        node.group.visible = !isScaleZero;
      } else if (node.name === 'bullet_in_barrel') {
        node.group.visible = activeClip?.name !== `animation.${animPrefix}.emptyinspect` && !isScaleZero;
      }
    });
  };

  // Apply initial idle pose immediately so first rendered frame is ready
  applyPose();

  const emitCuesUpTo = (clip: CompiledClip, timeSec: number) => {
    while (nextCueIdx < clip.soundEffects.length && clip.soundEffects[nextCueIdx].time <= timeSec + 1e-4) {
      const cue = clip.soundEffects[nextCueIdx];
      nextCueIdx += 1;
      onSoundEffect?.(cue.effect, clip.name, cue.time);
    }
  };

  const playAction = (clipName: string, opts: { speed?: number; loop?: boolean } = {}) => {
    const clip = clips.get(clipName);
    if (!clip) return;
    if (activeClip && !activeLoop && activeTime < activeClip.duration) {
      onActionInterrupted?.(activeClip.name);
    }
    activeClip = clip;
    activeTime = 0;
    activeSpeed = opts.speed ?? 1;
    activeLoop = opts.loop ?? clip.loop === true;
    nextCueIdx = 0;
    additionalMagForceHidden = false;
    applyPose();
    emitCuesUpTo(clip, 0);
  };

  const stopAction = () => {
    if (activeClip) {
      onActionInterrupted?.(activeClip.name);
    }
    activeClip = null;
    activeTime = 0;
    nextCueIdx = 0;
    applyPose();
  };

  const update = (dt: number) => {
    lastUpdateDt = Math.max(0, Math.min(dt, 0.05));
    if (idleClip && idleClip.duration > 0) {
      idleTime = (idleTime + dt) % idleClip.duration;
    }
    if (activeClip) {
      activeTime += dt * activeSpeed;
      emitCuesUpTo(activeClip, activeTime);
      if (activeTime >= activeClip.duration) {
        if (activeLoop && activeClip.duration > 0) {
          activeTime %= activeClip.duration;
          nextCueIdx = 0;
          emitCuesUpTo(activeClip, activeTime);
        } else {
          // One-shot clip completed — return cleanly to idle
          activeClip = null;
          activeTime = 0;
          nextCueIdx = 0;
        }
      }
    }
    applyPose();

    // Authentic author-synced Bedrock `camera` bone animation (exact timing with hands, mag & bolt).
    // For reload_ads / tacreload_ads (which omit `camera` and put it on `roott`), read from the
    // matching hip clip's `camera` bone so scoping in or cancelling scope stays 100% FPS-authentic.
    const activeName = activeClip?.name;
    let camAnim = activeClip?.bones.get('camera')?.rotation;
    let camScale = 1.0;
    let camLambda = 24;

    if (!camAnim && activeName === `animation.${animPrefix}.reload_ads`) {
      camAnim = clips.get(`animation.${animPrefix}.reload`)?.bones.get('camera')?.rotation;
      camScale = 1.0 - 0.35 * adsWeight;
      camLambda = 18;
    } else if (!camAnim && activeName === `animation.${animPrefix}.tacreload_ads`) {
      camAnim = clips.get(`animation.${animPrefix}.tacreload`)?.bones.get('camera')?.rotation;
      camScale = 1.0 - 0.35 * adsWeight;
      camLambda = 18;
    } else if (
      activeName === `animation.${animPrefix}.reload` ||
      activeName === `animation.${animPrefix}.tacreload` ||
      activeName === `animation.${animPrefix}.bolt`
    ) {
      camLambda = 18;
    } else if (
      activeName === `animation.${animPrefix}.inspect` ||
      activeName === `animation.${animPrefix}.emptyinspect`
    ) {
      camLambda = 18;
    }

    let targetCamX = 0;
    let targetCamY = 0;
    let targetCamZ = 0;
    if (camAnim) {
      sampleChannel(camAnim, activeTime, _rotBuf);
      targetCamX = -_rotBuf[0] * DEG2RAD * camScale;
      targetCamY = -_rotBuf[1] * DEG2RAD * camScale;
      targetCamZ = _rotBuf[2] * DEG2RAD * camScale;
    }

    const camAlpha = 1 - Math.exp(-camLambda * lastUpdateDt);
    smoothCamRx += (targetCamX - smoothCamRx) * camAlpha;
    smoothCamRy += (targetCamY - smoothCamRy) * camAlpha;
    smoothCamRz += (targetCamZ - smoothCamRz) * camAlpha;
  };

  const getMuzzleWorldPosition = (target: THREE.Vector3): THREE.Vector3 => {
    if (muzzleBone) {
      muzzleBone.getWorldPosition(target);
      return target;
    }
    root.getWorldPosition(target);
    return target;
  };

  const getShellWorldPosition = (target: THREE.Vector3): boolean => {
    if (!shellBone) return false;
    target.set(cfg.shellPortOffset[0], cfg.shellPortOffset[1], cfg.shellPortOffset[2]);
    shellBone.localToWorld(target);
    return true;
  };

  const getShellWorldTransform = (
    posOut: THREE.Vector3,
    quatOut: THREE.Quaternion,
  ): boolean => {
    if (!shellBone) return false;
    posOut.set(cfg.shellPortOffset[0], cfg.shellPortOffset[1], cfg.shellPortOffset[2]);
    shellBone.localToWorld(posOut);
    shellBone.getWorldQuaternion(quatOut);
    return true;
  };

  const getMagWorldPosition = (target: THREE.Vector3): boolean => {
    if (!magBone) return false;
    magBone.getWorldPosition(target);
    return true;
  };

  const getDroppedMagWorldTransform = (
    posOut: THREE.Vector3,
    quatOut: THREE.Quaternion,
  ): boolean => {
    if (!droppedMagBone) return false;
    posOut.copy(droppedMagLocalCenter);
    droppedMagBone.localToWorld(posOut);
    droppedMagBone.getWorldQuaternion(quatOut);
    return true;
  };

  const setAdditionalMagHidden = (hidden: boolean): void => {
    additionalMagForceHidden = hidden;
    if (additionalMagBone) {
      additionalMagBone.visible =
        !hidden && activeClip !== null && cfg.additionalMagClips.has(activeClip.name);
    }
  };

  const stripFrontTriangles = (
    src: THREE.BufferGeometry,
    minZ: number,
  ): THREE.BufferGeometry => {
    const posAttr = src.getAttribute('position') as THREE.BufferAttribute;
    const normAttr = src.getAttribute('normal') as THREE.BufferAttribute | undefined;
    const uvAttr = src.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const outPos: number[] = [];
    const outNorm: number[] = [];
    const outUv: number[] = [];

    for (let i = 0; i + 2 < posAttr.count; i += 3) {
      const z0 = posAttr.getZ(i);
      const z1 = posAttr.getZ(i + 1);
      const z2 = posAttr.getZ(i + 2);
      if (z0 < minZ || z1 < minZ || z2 < minZ) continue;
      for (let k = 0; k < 3; k++) {
        const idx = i + k;
        outPos.push(posAttr.getX(idx), posAttr.getY(idx), posAttr.getZ(idx));
        if (normAttr) outNorm.push(normAttr.getX(idx), normAttr.getY(idx), normAttr.getZ(idx));
        if (uvAttr) outUv.push(uvAttr.getX(idx), uvAttr.getY(idx));
      }
    }

    const stripped = new THREE.BufferGeometry();
    stripped.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
    if (outNorm.length > 0) stripped.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
    if (outUv.length > 0) stripped.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
    stripped.computeBoundingSphere();
    geometries.add(stripped);
    return stripped;
  };

  // Cache stripped spent-casing geometry per rig so firing allocates zero BufferGeometries
  const strippedShellGeos = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();

  const buildClonedBoneProp = (
    boneName: string | null,
    layOnBroadSide: boolean,
    stripBeforeZ: number | null = null,
    preserveBoneFrame = false,
    extraScale = 1,
  ): ClonedWeaponProp | null => {
    if (!boneName) return null;
    const node = boneMap.get(boneName);
    if (!node) return null;

    // Gather ONLY the meshes directly owned by this exact Bedrock bone (no bullets inside mag, no head_g projectile)
    const inner = new THREE.Group();
    if (!preserveBoneFrame) {
      inner.rotation.order = 'ZYX';
      // Bake the bone's own rest rotation (e.g., AI AWP 86x5 has [90, 0, 0] so the casing lies along Z)
      inner.rotation.set(
        -node.restRotDeg[0] * DEG2RAD,
        -node.restRotDeg[1] * DEG2RAD,
        node.restRotDeg[2] * DEG2RAD,
        'ZYX',
      );
    }
    let meshCount = 0;
    for (const child of node.group.children) {
      if (child instanceof THREE.Mesh) {
        let meshGeo = child.geometry;
        if (stripBeforeZ !== null) {
          let cached = strippedShellGeos.get(meshGeo);
          if (!cached) {
            cached = stripFrontTriangles(meshGeo, stripBeforeZ);
            strippedShellGeos.set(meshGeo, cached);
          }
          meshGeo = cached;
        }
        const cloned = new THREE.Mesh(meshGeo, child.material);
        cloned.position.copy(child.position);
        cloned.rotation.copy(child.rotation);
        cloned.scale.copy(child.scale);
        cloned.layers.set(0);
        cloned.castShadow = false;
        cloned.receiveShadow = true;
        inner.add(cloned);
        meshCount += 1;
      }
    }
    if (meshCount === 0) return null;

    // Center the cloned bone geometry around (0, 0, 0) in scaled world space so spinning & floor contact are exact
    const worldScale = BEDROCK_UNIT_SCALE * scaleMultiplier * extraScale;
    const pivotWrap = new THREE.Group();
    pivotWrap.scale.setScalar(worldScale);
    pivotWrap.add(inner);
    pivotWrap.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(pivotWrap);
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    pivotWrap.position.sub(center);

    const out = new THREE.Group();
    out.rotation.order = 'YXZ';
    out.layers.set(0);
    out.add(pivotWrap);

    const halfExtents = new THREE.Vector3(
      Math.max(0.006, size.x * 0.5),
      Math.max(0.006, size.y * 0.5),
      Math.max(0.006, size.z * 0.5),
    );

    if (layOnBroadSide) {
      // For AK-47 magazine: thin axis is X, so roll ±90° onto Z to lie flat on its broad curved side
      const restRotZ = size.x <= size.z ? Math.PI * 0.5 : 0;
      const restRotX = size.x <= size.z ? 0 : Math.PI * 0.5;
      const restY = Math.max(0.006, Math.min(size.x, size.z) * 0.5);
      return { mesh: out, halfExtents, restY, restRotX, restRotZ };
    }
    // For blocky spent casings (762x2 & 86x5): long axis is Z, so resting flat keeps X/Z horizontal
    const restY = Math.max(0.005, Math.min(size.x, size.y) * 0.5);
    return { mesh: out, halfExtents, restY, restRotX: 0, restRotZ: 0 };
  };

  // Pre-measure exact cloned bone metadata without allocating during combat
  const cloneShellObject = (): ClonedWeaponProp | null =>
    buildClonedBoneProp(cfg.shellBoneName, false, cfg.shellStripBeforeZ, false, cfg.shellScale);

  const cloneMagObject = (): ClonedWeaponProp | null =>
    buildClonedBoneProp(droppedMagBoneName, true, null, true);

  const getCameraRotationOffset = (target: THREE.Vector3): THREE.Vector3 => {
    target.set(smoothCamRx, smoothCamRy, smoothCamRz);
    return target;
  };

  const getHandGripWorldPositions = (rightOut: THREE.Vector3, leftOut: THREE.Vector3): boolean => {
    if (!rightPalmAnchor || !leftPalmAnchor) return false;
    rightOut.copy(rightPalmAnchor.local).applyMatrix4(rightPalmAnchor.bone.matrixWorld);
    leftOut.copy(leftPalmAnchor.local).applyMatrix4(leftPalmAnchor.bone.matrixWorld);
    return true;
  };

  const dispose = () => {
    unsubHandSkin?.();
    unsubHandSkin = null;
    geometries.forEach((g) => g.dispose());
    geometries.clear();
    material.dispose();
    attachmentMaterial.dispose();
    bulletMaterial.dispose();
    sightMaterial.dispose();
    handMaterial?.dispose();
  };

  return {
    weaponId,
    root,
    muzzleBone,
    clipNames: [...clips.keys()],
    playAction,
    stopAction,
    getActiveAction: () => activeClip?.name ?? null,
    setAds: (weight: number) => {
      adsWeight = Math.max(0, Math.min(1, weight));
    },
    update,
    getMuzzleWorldPosition,
    getShellWorldPosition,
    getShellWorldTransform,
    getMagWorldPosition,
    getDroppedMagWorldTransform,
    setAdditionalMagHidden,
    cloneShellObject,
    cloneMagObject,
    getHandGripWorldPositions,
    getCameraRotationOffset,
    dispose,
  };
}

export async function loadBedrockModelGroup(
  geoUrl: string,
  texUrl: string,
  scale = 1 / 16,
  alphaTest = 0.4,
): Promise<THREE.Group> {
  const [geoRes, texture] = await Promise.all([
    fetch(geoUrl).then((r) => {
      if (!r.ok) throw new Error(`Failed to load ${geoUrl}`);
      return r.json() as Promise<BedrockGeoFile>;
    }),
    loadTexture(texUrl),
  ]);

  const geo = geoRes['minecraft:geometry']?.[0];
  if (!geo) throw new Error(`Invalid Bedrock geometry: ${geoUrl}`);

  const texW = geo.description.texture_width || 16;
  const texH = geo.description.texture_height || 16;
  const texImg = texture.image as { width?: number; height?: number } | undefined;
  const actualTexW = texImg?.width || texW;
  const actualTexH = texImg?.height || texH;

  const material = new THREE.MeshStandardMaterial({
    map: texture,
    alphaTest,
    transparent: alphaTest > 0,
    side: THREE.DoubleSide,
    roughness: 0.8,
    metalness: 0.05,
  });

  const group = new THREE.Group();
  const wrapper = new THREE.Group();
  wrapper.rotation.y = Math.PI;
  wrapper.scale.setScalar(scale);
  group.add(wrapper);

  const rawPivots = new Map<string, Vec3Tuple>();
  for (const bDef of geo.bones) {
    rawPivots.set(bDef.name, bDef.pivot ?? [0, 0, 0]);
  }

  const boneMap = new Map<string, THREE.Group>();
  for (const bDef of geo.bones) {
    const bGroup = new THREE.Group();
    bGroup.name = bDef.name;
    bGroup.rotation.order = 'ZYX';

    const pivot = bDef.pivot ?? [0, 0, 0];
    const parentPivot = bDef.parent ? (rawPivots.get(bDef.parent) ?? [0, 0, 0]) : [0, 0, 0];
    const restPos: Vec3Tuple = [
      -(pivot[0] - parentPivot[0]),
      pivot[1] - parentPivot[1],
      pivot[2] - parentPivot[2],
    ];
    bGroup.position.set(restPos[0], restPos[1], restPos[2]);

    if (bDef.rotation) {
      bGroup.rotation.set(
        -bDef.rotation[0] * DEG2RAD,
        -bDef.rotation[1] * DEG2RAD,
        bDef.rotation[2] * DEG2RAD,
        'ZYX',
      );
    }

    if (bDef.poly_mesh) {
      const meshGeo = buildPolyMeshGeometry(bDef.poly_mesh, pivot, texW, texH, actualTexW, actualTexH);
      const mesh = new THREE.Mesh(meshGeo, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      bGroup.add(mesh);
    }

    if (bDef.cubes) {
      const spaceOffset: Vec3Tuple = [-pivot[0], pivot[1], pivot[2]];
      for (const cube of bDef.cubes) {
        const cubeGeo = buildCubeGeometry(cube, pivot, texW, texH, actualTexW, actualTexH, undefined, spaceOffset);
        const mesh = new THREE.Mesh(cubeGeo, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        bGroup.add(mesh);
      }
    }

    boneMap.set(bDef.name, bGroup);
  }

  for (const bDef of geo.bones) {
    const bGroup = boneMap.get(bDef.name);
    if (!bGroup) continue;
    if (bDef.parent && boneMap.has(bDef.parent)) {
      boneMap.get(bDef.parent)!.add(bGroup);
    } else {
      wrapper.add(bGroup);
    }
  }

  return group;
}

