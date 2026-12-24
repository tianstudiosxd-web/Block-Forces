import * as THREE from 'three';

export const AK47_GEO_URL = '/assets/aistudio/ak47_geo_b9552318.json';
export const AK47_ANIM_URL = '/assets/aistudio/ak47.animation_65e1fec4.json';
export const AK47_TEX_URL = '/assets/aistudio/ak47_914136e0.png';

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

const ADDITIONAL_MAG_CLIPS = new Set<string>([
  'animation.ak47.reload',
  'animation.ak47.reload_ads',
]);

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

let cachedAssetsPromise: Promise<CachedAk47Assets> | null = null;

function toVec3(val: number | Vec3Tuple | undefined, fallback: Vec3Tuple): Vec3Tuple {
  if (typeof val === 'number') return [val, val, val];
  if (Array.isArray(val) && val.length >= 3) {
    return [Number(val[0]) || 0, Number(val[1]) || 0, Number(val[2]) || 0];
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

function catmullRomComponent(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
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

  if (k1.lerpMode === 'catmullrom' || k2.lerpMode === 'catmullrom') {
    const p0 = i === 0 ? k1.post : kfs[i - 1].post;
    const p1 = k1.post;
    const p2 = k2.pre;
    const p3 = i + 2 >= n ? k2.pre : kfs[i + 2].pre;
    out[0] = catmullRomComponent(p0[0], p1[0], p2[0], p3[0], t);
    out[1] = catmullRomComponent(p0[1], p1[1], p2[1], p3[1], t);
    out[2] = catmullRomComponent(p0[2], p1[2], p2[2], p3[2], t);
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

async function fetchAk47Assets(): Promise<CachedAk47Assets> {
  if (cachedAssetsPromise) return cachedAssetsPromise;
  cachedAssetsPromise = (async () => {
    const [geoRes, animRes, texture] = await Promise.all([
      fetch(AK47_GEO_URL).then((r) => {
        if (!r.ok) throw new Error(`Failed to load ${AK47_GEO_URL}`);
        return r.json() as Promise<BedrockGeoFile>;
      }),
      fetch(AK47_ANIM_URL).then((r) => {
        if (!r.ok) throw new Error(`Failed to load ${AK47_ANIM_URL}`);
        return r.json() as Promise<BedrockAnimFile>;
      }),
      loadTexture(AK47_TEX_URL),
    ]);

    const geo = geoRes['minecraft:geometry']?.[0];
    if (!geo) throw new Error('Invalid Bedrock geometry file');
    const clips = compileAnimations(animRes);
    return { geo, clips, texture };
  })();
  return cachedAssetsPromise;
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

function buildCubeGeometry(
  cube: BedrockCube,
  bonePivot: Vec3Tuple,
  texW: number,
  texH: number,
): THREE.BufferGeometry {
  const inf = cube.inflate ?? 0;
  const [ox, oy, oz] = cube.origin;
  const [sx, sy, sz] = cube.size;

  const x0 = -(ox + sx + inf - bonePivot[0]);
  const x1 = -(ox - inf - bonePivot[0]);
  const y0 = oy - inf - bonePivot[1];
  const y1 = oy + sy + inf - bonePivot[1];
  const z0 = oz - inf - bonePivot[2];
  const z1 = oz + sz + inf - bonePivot[2];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const uvDict = Array.isArray(cube.uv) ? null : cube.uv;

  const getFaceUv = (face: 'north' | 'south' | 'east' | 'west' | 'up' | 'down'): [number, number, number, number] => {
    const fd = uvDict?.[face];
    if (!fd) return [0, 0, 0, 0];
    const [u, v] = fd.uv;
    const [du, dv] = fd.uv_size ?? [0, 0];
    const u0 = u / texW;
    const u1 = (u + du) / texW;
    // flipY=true in Three.js means v=0 is bottom of PNG, whereas Bedrock cube UV starts at top-left
    const v0 = 1 - v / texH;
    const v1 = 1 - (v + dv) / texH;
    return [u0, v0, u1, v1];
  };

  const addQuad = (
    p0: Vec3Tuple,
    p1: Vec3Tuple,
    p2: Vec3Tuple,
    p3: Vec3Tuple,
    n: Vec3Tuple,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
  ) => {
    const verts: Vec3Tuple[] = [p0, p1, p2, p0, p2, p3];
    const uvsArr: [number, number][] = [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v0],
      [u1, v1],
      [u0, v1],
    ];
    for (let i = 0; i < 6; i++) {
      positions.push(verts[i][0], verts[i][1], verts[i][2]);
      normals.push(n[0], n[1], n[2]);
      uvs.push(uvsArr[i][0], uvsArr[i][1]);
    }
  };

  // north (-Z)
  {
    const [u0, v0, u1, v1] = getFaceUv('north');
    addQuad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], u1, v1, u0, v0);
  }
  // south (+Z)
  {
    const [u0, v0, u1, v1] = getFaceUv('south');
    addQuad([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [0, 0, 1], u1, v1, u0, v0);
  }
  // mirrored +X uses Bedrock east/west swapped
  {
    const [u0, v0, u1, v1] = getFaceUv('west');
    addQuad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], u0, v1, u1, v0);
  }
  {
    const [u0, v0, u1, v1] = getFaceUv('east');
    addQuad([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [-1, 0, 0], u0, v1, u1, v0);
  }
  // up (+Y)
  {
    const [u0, v0, u1, v1] = getFaceUv('up');
    addQuad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], u1, v0, u0, v1);
  }
  // down (-Y)
  {
    const [u0, v0, u1, v1] = getFaceUv('down');
    addQuad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], [0, -1, 0], u1, v1, u0, v0);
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

  const uRect = (px: number, pw: number): [number, number] => [px / texW, (px + pw) / texW];
  const vRect = (py: number, ph: number): [number, number] => [
    1 - py / texH,
    1 - (py + ph) / texH,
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

  // Side strip V flipped so y0=shoulder (v+4) and y1=bare fist/wrist (v+16)
  const [vShoulder, vHand] = vRect(v + 4, 12);

  // North (-Z)
  {
    const [u0, u1] = uRect(u + 4, 4);
    addQuad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], [u1, vShoulder], [u0, vShoulder], [u0, vHand], [u1, vHand]);
  }
  // South (+Z)
  {
    const [u0, u1] = uRect(u + 12, 4);
    addQuad([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [0, 0, 1], [u1, vShoulder], [u0, vShoulder], [u0, vHand], [u1, vHand]);
  }
  // Right (+X mirrored)
  {
    const [u0, u1] = uRect(u, 4);
    addQuad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], [u0, vShoulder], [u1, vShoulder], [u1, vHand], [u0, vHand]);
  }
  // Left (-X mirrored)
  {
    const [u0, u1] = uRect(u + 8, 4);
    addQuad([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [-1, 0, 0], [u0, vShoulder], [u1, vShoulder], [u1, vHand], [u0, vHand]);
  }
  // Up (+Y = fist/hand end cap) uses Minecraft bottom hand cap [u+8, v, 4, 4]
  {
    const [u0, u1] = uRect(u + 8, 4);
    const [vTop, vBot] = vRect(v, 4);
    addQuad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], [u1, vTop], [u0, vTop], [u0, vBot], [u1, vBot]);
  }
  // Down (-Y = shoulder end cap) uses Minecraft top shoulder cap [u+4, v, 4, 4]
  {
    const [u0, u1] = uRect(u + 4, 4);
    const [vTop, vBot] = vRect(v, 4);
    addQuad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], [0, -1, 0], [u1, vBot], [u0, vBot], [u0, vTop], [u1, vTop]);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

interface BoneNode {
  name: string;
  group: THREE.Group;
  restLocalPos: Vec3Tuple; // mirrored X
  restRotDeg: Vec3Tuple; // raw Bedrock degrees
}

export interface Ak47Rig {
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
  /** Get current world positions of the exact in-game righthand and lefthand palm grips */
  getHandGripWorldPositions: (rightOut: THREE.Vector3, leftOut: THREE.Vector3) => boolean;
  /** Get current animation camera bone rotation offset (radians, XYZ applied as ZYX) */
  getCameraRotationOffset: (target: THREE.Vector3) => THREE.Vector3;
  /** Dispose instance geometries and material (never disposes shared cached texture) */
  dispose: () => void;
}

export interface LoadAk47Options {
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

export async function loadAk47Rig(options: LoadAk47Options = {}): Promise<Ak47Rig> {
  const {
    showHands = true,
    scaleMultiplier = 1,
    castShadow = false,
    receiveShadow = false,
    handTexture,
    onSoundEffect,
    onActionInterrupted,
  } = options;

  const { geo, clips, texture } = await fetchAk47Assets();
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

  const geometries: THREE.BufferGeometry[] = [];
  const root = new THREE.Group();
  root.name = 'ak47_root';

  // Wrapper converts Bedrock idle rotation [0, -180, 0] + mirror X so the gun faces -Z in Three.js
  const wrapper = new THREE.Group();
  wrapper.name = 'ak47_bedrock_wrapper';
  wrapper.rotation.y = Math.PI;
  wrapper.scale.setScalar(BEDROCK_UNIT_SCALE * scaleMultiplier);
  root.add(wrapper);

  const boneMap = new Map<string, BoneNode>();
  const rawPivots = new Map<string, Vec3Tuple>();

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

    if (DEFAULT_HIDDEN_BONES.has(bDef.name)) {
      group.visible = false;
    }
    if (!showHands && (bDef.name === 'lefthand' || bDef.name === 'righthand')) {
      group.visible = false;
    }

    if (bDef.poly_mesh) {
      const meshGeo = buildPolyMeshGeometry(bDef.poly_mesh, pivot, texW, texH, actualTexW, actualTexH);
      geometries.push(meshGeo);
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
      for (const cube of bDef.cubes) {
        const isOuter = (cube.inflate ?? 0) > 0;
        const cubeGeo = useSkinHand
          ? buildSkinHandCubeGeometry(
              cube,
              pivot,
              isRightHand
                ? isOuter
                  ? [40, 32]
                  : [40, 16]
                : isOuter
                  ? [48, 48]
                  : [32, 48],
            )
          : buildCubeGeometry(cube, pivot, texW, texH);
        geometries.push(cubeGeo);
        const mesh = new THREE.Mesh(cubeGeo, useSkinHand ? handMaterial! : material);
        mesh.castShadow = castShadow;
        mesh.receiveShadow = receiveShadow;
        group.add(mesh);
      }
    }

    boneMap.set(bDef.name, { name: bDef.name, group, restLocalPos, restRotDeg });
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

  const idleClip = clips.get('animation.ak47.idle') ?? null;
  const adsClip = clips.get('animation.ak47.ads') ?? null;

  let activeClip: CompiledClip | null = null;
  let activeTime = 0;
  let activeSpeed = 1;
  let activeLoop = false;
  let nextCueIdx = 0;
  let idleTime = 0;
  let adsWeight = 0;

  const _posBuf: Vec3Tuple = [0, 0, 0];
  const _rotBuf: Vec3Tuple = [0, 0, 0];
  const _scaleBuf: Vec3Tuple = [1, 1, 1];

  const applyPose = () => {
    const showAdditionalMag = activeClip !== null && ADDITIONAL_MAG_CLIPS.has(activeClip.name);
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
          rx = node.restRotDeg[0] + _rotBuf[0];
          ry = node.restRotDeg[1] + _rotBuf[1];
          rz = node.restRotDeg[2] + _rotBuf[2];
        }
        if (actBone.scale) {
          sampleChannel(actBone.scale, activeTime, _scaleBuf);
          sx = _scaleBuf[0];
          sy = _scaleBuf[1];
          sz = _scaleBuf[2];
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
        node.group.visible = activeClip?.name !== 'animation.ak47.emptyinspect' && !isScaleZero;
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
  };

  const getMuzzleWorldPosition = (target: THREE.Vector3): THREE.Vector3 => {
    if (muzzleBone) {
      muzzleBone.getWorldPosition(target);
      return target;
    }
    root.getWorldPosition(target);
    return target;
  };

  const getCameraRotationOffset = (target: THREE.Vector3): THREE.Vector3 => {
    const camAnim = activeClip?.bones.get('camera')?.rotation;
    if (!camAnim) {
      target.set(0, 0, 0);
      return target;
    }
    sampleChannel(camAnim, activeTime, _rotBuf);
    target.set(
      -_rotBuf[0] * DEG2RAD,
      -_rotBuf[1] * DEG2RAD,
      _rotBuf[2] * DEG2RAD,
    );
    return target;
  };

  const getHandGripWorldPositions = (rightOut: THREE.Vector3, leftOut: THREE.Vector3): boolean => {
    if (!rightPalmAnchor || !leftPalmAnchor) return false;
    rightOut.copy(rightPalmAnchor.local).applyMatrix4(rightPalmAnchor.bone.matrixWorld);
    leftOut.copy(leftPalmAnchor.local).applyMatrix4(leftPalmAnchor.bone.matrixWorld);
    return true;
  };

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    material.dispose();
    attachmentMaterial.dispose();
    bulletMaterial.dispose();
    handMaterial?.dispose();
  };

  return {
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
    getHandGripWorldPositions,
    getCameraRotationOffset,
    dispose,
  };
}
