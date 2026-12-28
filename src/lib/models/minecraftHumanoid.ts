import * as THREE from 'three';
import type { SkinSpec } from '../../types/blockForce';

type Vec3Tuple = [number, number, number];

interface HumanoidCubeDef {
  origin: Vec3Tuple;
  size: Vec3Tuple;
  uv: [number, number];
  inflate?: number;
  mirror?: boolean;
}

interface HumanoidBoneDef {
  name: string;
  parent?: string;
  pivot: Vec3Tuple;
  cubes?: HumanoidCubeDef[];
}

interface HumanoidGeoFile {
  format_version: string;
  'minecraft:geometry': Array<{
    description: {
      identifier: string;
      texture_width: number;
      texture_height: number;
      visible_bounds_width: number;
      visible_bounds_height: number;
      visible_bounds_offset: Vec3Tuple;
    };
    bones: HumanoidBoneDef[];
  }>;
}

/**
 * Official Minecraft Bedrock 1.12.0 humanoid player geometry (geometry.humanoid.custom)
 * with inner skin layer and outer hat/jacket/sleeve/pants overlay layers (64x64 Box UV).
 */
export const MINECRAFT_HUMANOID_GEO: HumanoidGeoFile = {
  format_version: '1.12.0',
  'minecraft:geometry': [
    {
      description: {
        identifier: 'geometry.humanoid.custom',
        texture_width: 64,
        texture_height: 64,
        visible_bounds_width: 2,
        visible_bounds_height: 2.5,
        visible_bounds_offset: [0, 1.25, 0],
      },
      bones: [
        { name: 'root', pivot: [0, 0, 0] },
        { name: 'waist', parent: 'root', pivot: [0, 12, 0] },
        {
          name: 'body',
          parent: 'waist',
          pivot: [0, 24, 0],
          cubes: [
            { origin: [-4, 12, -2], size: [8, 12, 4], uv: [16, 16] },
            { origin: [-4, 12, -2], size: [8, 12, 4], inflate: 0.25, uv: [16, 32] },
          ],
        },
        {
          name: 'head',
          parent: 'body',
          pivot: [0, 24, 0],
          cubes: [{ origin: [-4, 24, -4], size: [8, 8, 8], uv: [0, 0] }],
        },
        {
          name: 'hat',
          parent: 'head',
          pivot: [0, 24, 0],
          cubes: [{ origin: [-4, 24, -4], size: [8, 8, 8], inflate: 0.5, uv: [32, 0] }],
        },
        {
          name: 'rightArm',
          parent: 'body',
          pivot: [-5, 22, 0],
          cubes: [
            { origin: [-8, 12, -2], size: [4, 12, 4], uv: [40, 16] },
            { origin: [-8, 12, -2], size: [4, 12, 4], inflate: 0.25, uv: [40, 32] },
          ],
        },
        { name: 'rightItem', parent: 'rightArm', pivot: [-6, 15, 1] },
        {
          name: 'leftArm',
          parent: 'body',
          pivot: [5, 22, 0],
          cubes: [
            { origin: [4, 12, -2], size: [4, 12, 4], uv: [32, 48] },
            { origin: [4, 12, -2], size: [4, 12, 4], inflate: 0.25, uv: [48, 48] },
          ],
        },
        {
          name: 'rightLeg',
          parent: 'root',
          pivot: [-1.9, 12, 0],
          cubes: [
            { origin: [-3.9, 0, -2], size: [4, 12, 4], uv: [0, 16] },
            { origin: [-3.9, 0, -2], size: [4, 12, 4], inflate: 0.25, uv: [0, 32] },
          ],
        },
        {
          name: 'leftLeg',
          parent: 'root',
          pivot: [1.9, 12, 0],
          cubes: [
            { origin: [-0.1, 0, -2], size: [4, 12, 4], uv: [16, 48] },
            { origin: [-0.1, 0, -2], size: [4, 12, 4], inflate: 0.25, uv: [0, 48] },
          ],
        },
      ],
    },
  ],
};

// Vanilla Minecraft player renders 32px tall at 0.9375 scale (~1.875m total height)
const PLAYER_PIXEL_SCALE = (1 / 16) * 0.9375;

function buildBoxUvCubeGeometry(
  cube: HumanoidCubeDef,
  bonePivot: Vec3Tuple,
  texW: number,
  texH: number,
  boneName?: string,
): THREE.BufferGeometry {
  const [ox, oy, oz] = cube.origin;
  const [sx, sy, sz] = cube.size;
  const inf = cube.inflate ?? 0;
  const [u, v] = cube.uv;

  let infX = inf;
  let infYTop = inf;
  let infYBot = inf;
  let infZ = inf;

  if (boneName === 'hat' || inf === 0.5) {
    infYBot = 0; // Hat bottom does not extend below head
  } else if (boneName === 'body' && inf > 0) {
    infYTop = 0; // Body jacket top does not extend above body / into neck
  }

  // Mirror X to convert Bedrock coords (-Z forward, -X player right) into Three.js right-handed coords
  // In mirrored Three.js coords: -Z is front, +X is player right, -X is player left, +Y is up.
  const x0 = -(ox + sx + infX - bonePivot[0]);
  const x1 = -(ox - infX - bonePivot[0]);
  const y0 = oy - infYBot - bonePivot[1];
  const y1 = oy + sy + infYTop - bonePivot[1];
  const z0 = oz - infZ - bonePivot[2];
  const z1 = oz + sz + infZ - bonePivot[2];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const uvRect = (px: number, py: number, pw: number, ph: number): [number, number, number, number] => {
    // Tiny inset (strictly < 5% of a 128px texel) keeps NearestFilter off adjacent transparent/black borders
    const epsU = 0.04 / 128;
    const epsV = 0.04 / 128;
    const u0 = px / texW + epsU;
    const u1 = (px + pw) / texW - epsU;
    // Three.js flipY=true: v=0 is bottom of PNG; Bedrock skin UV starts at top-left
    const vTop = 1 - py / texH - epsV;
    const vBot = 1 - (py + ph) / texH + epsV;
    return [u0, vBot, u1, vTop];
  };

  const pushQuad = (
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

  // Official Minecraft 64x64 Box UV net:
  // Front (north, -Z):   (u + sz,        v + sz, sz? no: sx x sy)
  // Right (west,  +X):   (u,             v + sz, sz x sy)  -> swapped under X mirror
  // Left  (east,  -X):   (u + sz + sx,   v + sz, sz x sy)  -> swapped under X mirror
  // Back  (south, +Z):   (u + 2*sz + sx, v + sz, sx x sy)
  // Top   (up,    +Y):   (u + sz,        v,      sx x sz)
  // Bot   (down,  -Y):   (u + sz + sx,   v,      sx x sz)

  // Front (-Z)
  {
    const [u0, vBot, u1, vTop] = uvRect(u + sz, v + sz, sx, sy);
    pushQuad(
      [x1, y0, z0],
      [x0, y0, z0],
      [x0, y1, z0],
      [x1, y1, z0],
      [0, 0, -1],
      [u0, vBot],
      [u1, vBot],
      [u1, vTop],
      [u0, vTop],
    );
  }
  // Back (+Z)
  {
    const [u0, vBot, u1, vTop] = uvRect(u + 2 * sz + sx, v + sz, sx, sy);
    pushQuad(
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
      [0, 0, 1],
      [u0, vBot],
      [u1, vBot],
      [u1, vTop],
      [u0, vTop],
    );
  }
  // Right (+X in mirrored Three.js coords) — Bedrock Right side is [u, v+sz, sz, sy]
  {
    const [u0, vBot, u1, vTop] = uvRect(u, v + sz, sz, sy);
    pushQuad(
      [x1, y0, z1],
      [x1, y0, z0],
      [x1, y1, z0],
      [x1, y1, z1],
      [1, 0, 0],
      [u0, vBot],
      [u1, vBot],
      [u1, vTop],
      [u0, vTop],
    );
  }
  // Left (-X in mirrored Three.js coords) — Bedrock Left side is [u+sz+sx, v+sz, sz, sy]
  {
    const [u0, vBot, u1, vTop] = uvRect(u + sz + sx, v + sz, sz, sy);
    pushQuad(
      [x0, y0, z0],
      [x0, y0, z1],
      [x0, y1, z1],
      [x0, y1, z0],
      [-1, 0, 0],
      [u0, vBot],
      [u1, vBot],
      [u1, vTop],
      [u0, vTop],
    );
  }
  // Top (+Y)
  {
    const [u0, vBot, u1, vTop] = uvRect(u + sz, v, sx, sz);
    pushQuad(
      [x1, y1, z0],
      [x0, y1, z0],
      [x0, y1, z1],
      [x1, y1, z1],
      [0, 1, 0],
      [u0, vBot],
      [u1, vBot],
      [u1, vTop],
      [u0, vTop],
    );
  }
  // Bottom (-Y): vTop is back (+Z), vBot is front (-Z chin/toe)
  {
    const [u0, vBot, u1, vTop] = uvRect(u + sz + sx, v, sx, sz);
    pushQuad(
      [x1, y0, z1],
      [x0, y0, z1],
      [x0, y0, z0],
      [x1, y0, z0],
      [0, -1, 0],
      [u0, vTop],
      [u1, vTop],
      [u1, vBot],
      [u0, vBot],
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds either the upper (thigh) or lower (shin+boot) half of a Minecraft leg cube
 * with exact Box UV mapping and a color-matched inner knee cap so bent knees stay sealed.
 */
function buildBoxUvLegHalfGeometry(
  cube: HumanoidCubeDef,
  bonePivot: Vec3Tuple,
  texW: number,
  texH: number,
  half: 'thigh' | 'shin',
): THREE.BufferGeometry {
  const [ox, oy, oz] = cube.origin;
  const [sx, sy, sz] = cube.size;
  const inf = cube.inflate ?? 0;
  const [u, v] = cube.uv;

  const x0 = -(ox + sx + inf - bonePivot[0]);
  const x1 = -(ox - inf - bonePivot[0]);
  const z0 = oz - inf - bonePivot[2];
  const z1 = oz + sz + inf - bonePivot[2];

  const halfSy = sy * 0.5;
  // Thigh hangs from bonePivot [y1..yMid]; shin pivots at knee [0..-halfSy]
  const yTop = half === 'thigh' ? oy + sy + inf - bonePivot[1] : 0.22;
  const yBot = half === 'thigh' ? oy + halfSy - bonePivot[1] - 0.18 : -halfSy - inf;
  const vStart = half === 'thigh' ? v + sz : v + sz + halfSy;
  const vSpan = halfSy;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const uvRect = (px: number, py: number, pw: number, ph: number): [number, number, number, number] => {
    const epsU = 0.04 / 128;
    const epsV = 0.04 / 128;
    return [
      px / texW + epsU,
      1 - (py + ph) / texH + epsV,
      (px + pw) / texW - epsU,
      1 - py / texH - epsV,
    ];
  };

  const pushQuad = (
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

  // Front (-Z)
  {
    const [u0, vBot, u1, vTop] = uvRect(u + sz, vStart, sx, vSpan);
    pushQuad([x1, yBot, z0], [x0, yBot, z0], [x0, yTop, z0], [x1, yTop, z0], [0, 0, -1], [u0, vBot], [u1, vBot], [u1, vTop], [u0, vTop]);
  }
  // Back (+Z)
  {
    const [u0, vBot, u1, vTop] = uvRect(u + 2 * sz + sx, vStart, sx, vSpan);
    pushQuad([x0, yBot, z1], [x1, yBot, z1], [x1, yTop, z1], [x0, yTop, z1], [0, 0, 1], [u0, vBot], [u1, vBot], [u1, vTop], [u0, vTop]);
  }
  // Right (+X)
  {
    const [u0, vBot, u1, vTop] = uvRect(u, vStart, sz, vSpan);
    pushQuad([x1, yBot, z1], [x1, yBot, z0], [x1, yTop, z0], [x1, yTop, z1], [1, 0, 0], [u0, vBot], [u1, vBot], [u1, vTop], [u0, vTop]);
  }
  // Left (-X)
  {
    const [u0, vBot, u1, vTop] = uvRect(u + sz + sx, vStart, sz, vSpan);
    pushQuad([x0, yBot, z0], [x0, yBot, z1], [x0, yTop, z1], [x0, yTop, z0], [-1, 0, 0], [u0, vBot], [u1, vBot], [u1, vTop], [u0, vTop]);
  }
  // Top (+Y): thigh keeps hip cap; shin uses matched knee-line color strip
  {
    const [u0, vBot, u1, vTop] =
      half === 'thigh' ? uvRect(u + sz, v, sx, sz) : uvRect(u + sz, v + sz + halfSy - 0.5, sx, 1);
    pushQuad([x1, yTop, z0], [x0, yTop, z0], [x0, yTop, z1], [x1, yTop, z1], [0, 1, 0], [u0, vBot], [u1, vBot], [u1, vTop], [u0, vTop]);
  }
  // Bottom (-Y): shin keeps boot sole; thigh uses matched knee-line color strip
  {
    const [u0, vBot, u1, vTop] =
      half === 'shin' ? uvRect(u + sz + sx, v, sx, sz) : uvRect(u + sz, v + sz + halfSy - 0.5, sx, 1);
    pushQuad([x1, yBot, z1], [x0, yBot, z1], [x0, yBot, z0], [x1, yBot, z0], [0, -1, 0], [u0, vTop], [u1, vTop], [u1, vBot], [u0, vBot]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeBoundingSphere();
  return geo;
}

export interface ExtrudedLayerFaceSpec {
  /** Base inner-surface corner at (iu=0, iv=0), matching UV top-left (px, py) */
  origin: Vec3Tuple;
  /** Unit vector along increasing UV U */
  axisU: Vec3Tuple;
  /** Unit vector along increasing UV V (top-to-bottom on PNG) */
  axisV: Vec3Tuple;
  /** Outward face normal (must equal axisV x axisU) */
  normal: Vec3Tuple;
  /** Face width in Bedrock units along axisU */
  spanU: number;
  /** Face height in Bedrock units along axisV */
  spanV: number;
  /** Top-left UV pixel coordinates & size in 64x64 space */
  uv: [number, number, number, number];
  /** Extrusion depth outward from base inner surface */
  dOuter: number;
}

export interface SkinPixelData {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  cacheKey: string | null;
}

interface CachedLayerArrays {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
}

const skinPixelDataCache = new Map<string, SkinPixelData>();
const layerArraysCache = new Map<string, CachedLayerArrays>();
let scratchPixelCanvas: HTMLCanvasElement | null = null;
let scratchPixelCtx: CanvasRenderingContext2D | null = null;

function readImagePixels(
  source: CanvasImageSource,
  width: number,
  height: number,
): Uint8ClampedArray | null {
  if (typeof document === 'undefined' || width <= 0 || height <= 0) return null;
  if (!scratchPixelCanvas) {
    scratchPixelCanvas = document.createElement('canvas');
    scratchPixelCtx = scratchPixelCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (!scratchPixelCanvas || !scratchPixelCtx) return null;
  if (scratchPixelCanvas.width !== width || scratchPixelCanvas.height !== height) {
    scratchPixelCanvas.width = width;
    scratchPixelCanvas.height = height;
  }
  scratchPixelCtx.imageSmoothingEnabled = false;
  scratchPixelCtx.clearRect(0, 0, width, height);
  scratchPixelCtx.drawImage(source, 0, 0, width, height);
  return scratchPixelCtx.getImageData(0, 0, width, height).data;
}

export function extractSkinPixelData(texture: THREE.Texture | null | undefined): SkinPixelData | null {
  if (!texture) return null;

  const skinUrl = typeof texture.userData?.skinUrl === 'string' ? texture.userData.skinUrl : null;
  if (skinUrl) {
    const cached = skinPixelDataCache.get(skinUrl);
    if (cached) return cached;
    const img = loadedSkinImages.get(skinUrl);
    if (!img) return null;
    const w = img.naturalWidth || img.width || 128;
    const h = img.naturalHeight || img.height || 128;
    const data = readImagePixels(img, w, h);
    if (!data) return null;
    const entry: SkinPixelData = { width: w, height: h, data, cacheKey: skinUrl };
    skinPixelDataCache.set(skinUrl, entry);
    return entry;
  }

  const image = texture.image as
    | HTMLCanvasElement
    | HTMLImageElement
    | { width?: number; height?: number }
    | undefined;
  if (!image) return null;

  if (typeof HTMLCanvasElement !== 'undefined' && image instanceof HTMLCanvasElement) {
    const w = image.width;
    const h = image.height;
    if (w <= 0 || h <= 0) return null;
    const ctx = image.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    const data = ctx.getImageData(0, 0, w, h).data;
    const cacheKey = typeof texture.userData?.skinCacheKey === 'string' ? texture.userData.skinCacheKey : null;
    return { width: w, height: h, data, cacheKey };
  }

  if (
    typeof HTMLImageElement !== 'undefined' &&
    image instanceof HTMLImageElement &&
    image.complete &&
    image.naturalWidth > 0
  ) {
    const w = image.naturalWidth;
    const h = image.naturalHeight;
    const data = readImagePixels(image, w, h);
    if (!data) return null;
    const cacheKey = image.src || null;
    return { width: w, height: h, data, cacheKey };
  }

  return null;
}

/**
 * Extrudes an outer skin layer into genuine 3D voxel geometry (Minecraft 3D Skin Layers style),
 * using greedy-merged outer caps and pixel-center-sampled solid side walls from the real PNG.
 */
export function buildExtrudedLayerFromFaces(
  faces: readonly ExtrudedLayerFaceSpec[],
  pixels: SkinPixelData,
  texW: number,
  texH: number,
  cacheKey?: string,
): THREE.BufferGeometry {
  if (cacheKey) {
    const hit = layerArraysCache.get(cacheKey);
    if (hit) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(hit.positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(hit.normals, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(hit.uvs, 2));
      geo.computeBoundingSphere();
      return geo;
    }
  }

  const { width: imgW, height: imgH, data } = pixels;
  const scaleX = imgW / texW;
  const scaleY = imgH / texH;
  const dInner = -0.02;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const pushQuad = (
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

  for (const face of faces) {
    const [pu, pv, pw, ph] = face.uv;
    const fx = Math.round(pu * scaleX);
    const fy = Math.round(pv * scaleY);
    const fw = Math.max(1, Math.round(pw * scaleX));
    const fh = Math.max(1, Math.round(ph * scaleY));

    const opaque = new Uint8Array(fw * fh);
    const rgba = new Uint32Array(fw * fh);
    let anyOpaque = false;

    for (let iy = 0; iy < fh; iy++) {
      const ty = Math.min(imgH - 1, Math.max(0, fy + iy));
      for (let ix = 0; ix < fw; ix++) {
        const tx = Math.min(imgW - 1, Math.max(0, fx + ix));
        const idx = (ty * imgW + tx) * 4;
        const a = data[idx + 3];
        const cell = iy * fw + ix;
        if (a >= 128) {
          opaque[cell] = 1;
          rgba[cell] =
            (data[idx] << 24) | (data[idx + 1] << 16) | (data[idx + 2] << 8) | a;
          anyOpaque = true;
        }
      }
    }

    if (!anyOpaque) continue;

    const pt = (iu: number, iv: number, d: number): Vec3Tuple => {
      const su = (iu / fw) * face.spanU;
      const sv = (iv / fh) * face.spanV;
      return [
        face.origin[0] + face.axisU[0] * su + face.axisV[0] * sv + face.normal[0] * d,
        face.origin[1] + face.axisU[1] * su + face.axisV[1] * sv + face.normal[1] * d,
        face.origin[2] + face.axisU[2] * su + face.axisV[2] * sv + face.normal[2] * d,
      ];
    };

    const { dOuter } = face;

    // 1. Greedy-merged outer cap quads at d = dOuter
    const visited = new Uint8Array(fw * fh);
    for (let iy = 0; iy < fh; iy++) {
      for (let ix = 0; ix < fw; ix++) {
        const cell = iy * fw + ix;
        if (!opaque[cell] || visited[cell]) continue;

        let rw = 1;
        while (ix + rw < fw && opaque[iy * fw + ix + rw] && !visited[iy * fw + ix + rw]) {
          rw++;
        }

        let rh = 1;
        outerHeight: while (iy + rh < fh) {
          for (let dx = 0; dx < rw; dx++) {
            const c = (iy + rh) * fw + ix + dx;
            if (!opaque[c] || visited[c]) break outerHeight;
          }
          rh++;
        }

        for (let dy = 0; dy < rh; dy++) {
          for (let dx = 0; dx < rw; dx++) {
            visited[(iy + dy) * fw + ix + dx] = 1;
          }
        }

        const epsU = 0.06 / imgW;
        const epsV = 0.06 / imgH;
        const u0 = (fx + ix) / imgW + epsU;
        const u1 = (fx + ix + rw) / imgW - epsU;
        const vTop = 1 - (fy + iy) / imgH - epsV;
        const vBot = 1 - (fy + iy + rh) / imgH + epsV;

        pushQuad(
          pt(ix, iy, dOuter),
          pt(ix, iy + rh, dOuter),
          pt(ix + rw, iy + rh, dOuter),
          pt(ix + rw, iy, dOuter),
          face.normal,
          [u0, vTop],
          [u0, vBot],
          [u1, vBot],
          [u1, vTop],
        );
      }
    }

    // 2. Greedy-merged pixel-accurate side walls (dInner -> dOuter)
    const pixelCenterUV = (ix: number, iy: number): [number, number] => [
      (fx + ix + 0.5) / imgW,
      1 - (fy + iy + 0.5) / imgH,
    ];

    const nLeft: Vec3Tuple = [-face.axisU[0], -face.axisU[1], -face.axisU[2]];
    const nRight: Vec3Tuple = [face.axisU[0], face.axisU[1], face.axisU[2]];
    const nTop: Vec3Tuple = [-face.axisV[0], -face.axisV[1], -face.axisV[2]];
    const nBottom: Vec3Tuple = [face.axisV[0], face.axisV[1], face.axisV[2]];

    // Left (-axisU) & Right (+axisU) vertical walls merged along Y
    for (let ix = 0; ix < fw; ix++) {
      let iy = 0;
      while (iy < fh) {
        const cell = iy * fw + ix;
        const exposed = opaque[cell] && (ix === 0 || !opaque[iy * fw + ix - 1]);
        if (!exposed) {
          iy++;
          continue;
        }
        const col = rgba[cell];
        let run = 1;
        while (
          iy + run < fh &&
          opaque[(iy + run) * fw + ix] &&
          (ix === 0 || !opaque[(iy + run) * fw + ix - 1]) &&
          rgba[(iy + run) * fw + ix] === col
        ) {
          run++;
        }
        const uvC = pixelCenterUV(ix, iy);
        pushQuad(
          pt(ix, iy, dOuter),
          pt(ix, iy, dInner),
          pt(ix, iy + run, dInner),
          pt(ix, iy + run, dOuter),
          nLeft,
          uvC,
          uvC,
          uvC,
          uvC,
        );
        iy += run;
      }

      iy = 0;
      while (iy < fh) {
        const cell = iy * fw + ix;
        const exposed = opaque[cell] && (ix === fw - 1 || !opaque[iy * fw + ix + 1]);
        if (!exposed) {
          iy++;
          continue;
        }
        const col = rgba[cell];
        let run = 1;
        while (
          iy + run < fh &&
          opaque[(iy + run) * fw + ix] &&
          (ix === fw - 1 || !opaque[(iy + run) * fw + ix + 1]) &&
          rgba[(iy + run) * fw + ix] === col
        ) {
          run++;
        }
        const uvC = pixelCenterUV(ix, iy);
        pushQuad(
          pt(ix + 1, iy, dInner),
          pt(ix + 1, iy, dOuter),
          pt(ix + 1, iy + run, dOuter),
          pt(ix + 1, iy + run, dInner),
          nRight,
          uvC,
          uvC,
          uvC,
          uvC,
        );
        iy += run;
      }
    }

    // Top (-axisV) & Bottom (+axisV) horizontal walls merged along X
    for (let iy = 0; iy < fh; iy++) {
      let ix = 0;
      while (ix < fw) {
        const cell = iy * fw + ix;
        const exposed = opaque[cell] && (iy === 0 || !opaque[(iy - 1) * fw + ix]);
        if (!exposed) {
          ix++;
          continue;
        }
        const col = rgba[cell];
        let run = 1;
        while (
          ix + run < fw &&
          opaque[iy * fw + ix + run] &&
          (iy === 0 || !opaque[(iy - 1) * fw + ix + run]) &&
          rgba[iy * fw + ix + run] === col
        ) {
          run++;
        }
        const uvC = pixelCenterUV(ix, iy);
        pushQuad(
          pt(ix, iy, dOuter),
          pt(ix + run, iy, dOuter),
          pt(ix + run, iy, dInner),
          pt(ix, iy, dInner),
          nTop,
          uvC,
          uvC,
          uvC,
          uvC,
        );
        ix += run;
      }

      ix = 0;
      while (ix < fw) {
        const cell = iy * fw + ix;
        const exposed = opaque[cell] && (iy === fh - 1 || !opaque[(iy + 1) * fw + ix]);
        if (!exposed) {
          ix++;
          continue;
        }
        const col = rgba[cell];
        let run = 1;
        while (
          ix + run < fw &&
          opaque[iy * fw + ix + run] &&
          (iy === fh - 1 || !opaque[(iy + 1) * fw + ix + run]) &&
          rgba[iy * fw + ix + run] === col
        ) {
          run++;
        }
        const uvC = pixelCenterUV(ix, iy);
        pushQuad(
          pt(ix, iy + 1, dInner),
          pt(ix + run, iy + 1, dInner),
          pt(ix + run, iy + 1, dOuter),
          pt(ix, iy + 1, dOuter),
          nBottom,
          uvC,
          uvC,
          uvC,
          uvC,
        );
        ix += run;
      }
    }
  }

  const posArr = new Float32Array(positions);
  const normArr = new Float32Array(normals);
  const uvArr = new Float32Array(uvs);

  if (cacheKey) {
    layerArraysCache.set(cacheKey, {
      positions: posArr,
      normals: normArr,
      uvs: uvArr,
    });
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geo.computeBoundingSphere();
  return geo;
}

function build3DHumanoidLayerGeometry(
  cube: HumanoidCubeDef,
  bonePivot: Vec3Tuple,
  texW: number,
  texH: number,
  pixels: SkinPixelData,
  boneName: string,
): THREE.BufferGeometry {
  const [ox, oy, oz] = cube.origin;
  const [sx, sy, sz] = cube.size;
  const inf = cube.inflate ?? 0.25;
  const [u, v] = cube.uv;

  const bx0 = -(ox + sx - bonePivot[0]);
  const bx1 = -(ox - bonePivot[0]);
  const by0 = oy - bonePivot[1];
  const by1 = oy + sy - bonePivot[1];
  const bz0 = oz - bonePivot[2];
  const bz1 = oz + sz - bonePivot[2];

  const infZ = inf;
  const infX = Math.max(0.05, inf - 0.002);
  let infYTop = Math.max(0.05, inf - 0.004);
  let infYBot = Math.max(0.05, inf - 0.004);

  if (boneName === 'body') {
    infYTop = 0;
  } else if (boneName === 'hat') {
    infYBot = 0;
  }

  const faces: ExtrudedLayerFaceSpec[] = [
    // Front (-Z)
    {
      origin: [bx1 + infZ, by1 + infZ, bz0],
      axisU: [-1, 0, 0],
      axisV: [0, -1, 0],
      normal: [0, 0, -1],
      spanU: sx + 2 * infZ,
      spanV: sy + 2 * infZ,
      uv: [u + sz, v + sz, sx, sy],
      dOuter: infZ,
    },
    // Back (+Z)
    {
      origin: [bx0 - infZ, by1 + infZ, bz1],
      axisU: [1, 0, 0],
      axisV: [0, -1, 0],
      normal: [0, 0, 1],
      spanU: sx + 2 * infZ,
      spanV: sy + 2 * infZ,
      uv: [u + 2 * sz + sx, v + sz, sx, sy],
      dOuter: infZ,
    },
    // Right (+X)
    {
      origin: [bx1, by1 + infX, bz1 + infX],
      axisU: [0, 0, -1],
      axisV: [0, -1, 0],
      normal: [1, 0, 0],
      spanU: sz + 2 * infX,
      spanV: sy + 2 * infX,
      uv: [u, v + sz, sz, sy],
      dOuter: infX,
    },
    // Left (-X)
    {
      origin: [bx0, by1 + infX, bz0 - infX],
      axisU: [0, 0, 1],
      axisV: [0, -1, 0],
      normal: [-1, 0, 0],
      spanU: sz + 2 * infX,
      spanV: sy + 2 * infX,
      uv: [u + sz + sx, v + sz, sz, sy],
      dOuter: infX,
    },
    // Top (+Y)
    {
      origin: [bx1 + infYTop, by1, bz1 + infYTop],
      axisU: [-1, 0, 0],
      axisV: [0, 0, -1],
      normal: [0, 1, 0],
      spanU: sx + 2 * infYTop,
      spanV: sz + 2 * infYTop,
      uv: [u + sz, v, sx, sz],
      dOuter: infYTop,
    },
    // Bottom (-Y): vTop is back (+Z), vBot is front (-Z)
    {
      origin: [bx1 + infYBot, by0, bz1 + infYBot],
      axisU: [-1, 0, 0],
      axisV: [0, 0, -1],
      normal: [0, -1, 0],
      spanU: sx + 2 * infYBot,
      spanV: sz + 2 * infYBot,
      uv: [u + sz + sx, v, sx, sz],
      dOuter: infYBot,
    },
  ];

  const key = pixels.cacheKey
    ? `humanoid|${pixels.cacheKey}|${boneName}|${u},${v}|${inf}`
    : undefined;
  return buildExtrudedLayerFromFaces(faces, pixels, texW, texH, key);
}

function shadeHex(hex: string, factor: number): string {
  const c = new THREE.Color(hex);
  c.r = Math.max(0, Math.min(1, c.r * factor));
  c.g = Math.max(0, Math.min(1, c.g * factor));
  c.b = Math.max(0, Math.min(1, c.b * factor));
  return `#${c.getHexString()}`;
}

function makeSkinCanvas(width = 64, height = 64): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, width, height);
  return [canvas, ctx];
}

const loadedSkinImages = new Map<string, HTMLImageElement>();
const inflightSkinImages = new Map<string, Promise<HTMLImageElement | null>>();
const skinListeners = new Set<() => void>();

export function subscribeSkinTextureUpdates(cb: () => void): () => void {
  skinListeners.add(cb);
  return () => {
    skinListeners.delete(cb);
  };
}

function notifySkinListeners() {
  skinListeners.forEach((cb) => cb());
}

export function isSkinImageReady(skin: Pick<SkinSpec, 'textureUrl'>): boolean {
  return loadedSkinImages.has(skin.textureUrl);
}

export function ensureSkinImageLoaded(
  skin: Pick<SkinSpec, 'textureUrl'>,
): Promise<HTMLImageElement | null> {
  const url = skin.textureUrl;
  const cached = loadedSkinImages.get(url);
  if (cached) return Promise.resolve(cached);

  const existing = inflightSkinImages.get(url);
  if (existing) return existing;

  const p = new Promise<HTMLImageElement | null>((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      loadedSkinImages.set(url, img);
      inflightSkinImages.delete(url);
      notifySkinListeners();
      resolve(img);
    };
    img.onerror = () => {
      inflightSkinImages.delete(url);
      resolve(null);
    };
    img.src = url;
  });

  inflightSkinImages.set(url, p);
  return p;
}

export function preloadSkinImages(skins: ReadonlyArray<Pick<SkinSpec, 'textureUrl'>>): void {
  for (const s of skins) {
    void ensureSkinImageLoaded(s);
  }
}

function fillBoxNet(
  ctx: CanvasRenderingContext2D,
  u: number,
  v: number,
  sx: number,
  sy: number,
  sz: number,
  baseColor: string,
  seed = 1,
) {
  // Subtle pixel variation like authentic Minecraft skins
  const dark = shadeHex(baseColor, 0.86);
  const darker = shadeHex(baseColor, 0.78);
  const light = shadeHex(baseColor, 1.09);

  const hash = (x: number, y: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };

  const paintRect = (rx: number, ry: number, rw: number, rh: number, tint = 1) => {
    for (let y = 0; y < rh; y++) {
      for (let x = 0; x < rw; x++) {
        const h = hash(rx + x, ry + y);
        const col =
          tint < 0.9
            ? h > 0.55
              ? darker
              : dark
            : h > 0.78
              ? light
              : h < 0.24
                ? dark
                : baseColor;
        ctx.fillStyle = col;
        ctx.fillRect(rx + x, ry + y, 1, 1);
      }
    }
  };

  // Top, Bottom
  paintRect(u + sz, v, sx, sz, 1.02);
  paintRect(u + sz + sx, v, sx, sz, 0.82);
  // Right, Front, Left, Back
  paintRect(u, v + sz, sz, sy, 0.94);
  paintRect(u + sz, v + sz, sx, sy, 1.0);
  paintRect(u + sz + sx, v + sz, sz, sy, 0.94);
  paintRect(u + 2 * sz + sx, v + sz, sx, sy, 0.88);
}

function finalizeSkinTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export interface SkinEyeProfile {
  id: string;
  style: 'wide' | 'slit';
  scleraColor: string;
  scleraShadeColor: string;
  irisColor: string;
  pupilColor: string;
  glintColor: string;
  upperLidColor: string;
  lashColor: string;
  lowerLidColor: string;
  homeInwardX: number;
  socketMinY: number;
  socketMaxY: number;
  irisW: number;
  irisH: number;
  pupilW: number;
  pupilH: number;
}

const SKIN_EYE_PROFILES: Record<string, SkinEyeProfile> = {
  zack: {
    id: 'zack',
    style: 'wide',
    scleraColor: '#f3f4f4',
    scleraShadeColor: '#d8dcdc',
    irisColor: '#192747',
    pupilColor: '#0c1027',
    glintColor: '#ffffff',
    upperLidColor: '#f5a88e',
    lashColor: '#0c1027',
    lowerLidColor: '#fadeb6',
    homeInwardX: 0.34,
    socketMinY: 2.0,
    socketMaxY: 3.5,
    irisW: 0.96,
    irisH: 1.24,
    pupilW: 0.52,
    pupilH: 0.72,
  },
  sunchi: {
    id: 'sunchi',
    style: 'wide',
    scleraColor: '#c4adad',
    scleraShadeColor: '#b8a3a3',
    irisColor: '#330000',
    pupilColor: '#140101',
    glintColor: '#f5dede',
    upperLidColor: '#bd7853',
    lashColor: '#140101',
    lowerLidColor: '#cc8a66',
    homeInwardX: 0.34,
    socketMinY: 2.0,
    socketMaxY: 3.5,
    irisW: 0.96,
    irisH: 1.24,
    pupilW: 0.52,
    pupilH: 0.72,
  },
  rayga: {
    id: 'rayga',
    style: 'wide',
    scleraColor: '#c4adad',
    scleraShadeColor: '#b8a3a3',
    irisColor: '#330000',
    pupilColor: '#140101',
    glintColor: '#f5dede',
    upperLidColor: '#bd7853',
    lashColor: '#140101',
    lowerLidColor: '#cc8a66',
    homeInwardX: 0.34,
    socketMinY: 2.0,
    socketMaxY: 3.5,
    irisW: 0.96,
    irisH: 1.24,
    pupilW: 0.52,
    pupilH: 0.72,
  },
  bolt: {
    id: 'bolt',
    style: 'wide',
    scleraColor: '#f3f4f4',
    scleraShadeColor: '#e6e9e9',
    irisColor: '#203158',
    pupilColor: '#080c13',
    glintColor: '#ffffff',
    upperLidColor: '#f5a88e',
    lashColor: '#080c13',
    lowerLidColor: '#ffecc7',
    homeInwardX: 0.34,
    socketMinY: 2.0,
    socketMaxY: 3.5,
    irisW: 0.96,
    irisH: 1.24,
    pupilW: 0.52,
    pupilH: 0.72,
  },
  terrorist: {
    id: 'terrorist',
    style: 'slit',
    scleraColor: '#d1d1d1',
    scleraShadeColor: '#bdbdbd',
    irisColor: '#221c18',
    pupilColor: '#0d0d0f',
    glintColor: '#e8eef5',
    upperLidColor: '#181818',
    lashColor: '#131313',
    lowerLidColor: '#d4bda8',
    homeInwardX: 0.28,
    socketMinY: 3.5,
    socketMaxY: 4.0,
    irisW: 0.88,
    irisH: 0.48,
    pupilW: 0.50,
    pupilH: 0.36,
  },
  counter_terrorist: {
    id: 'counter_terrorist',
    style: 'slit',
    scleraColor: '#d1d1d1',
    scleraShadeColor: '#bdbdbd',
    irisColor: '#241c16',
    pupilColor: '#0b0b0d',
    glintColor: '#e8eef5',
    upperLidColor: '#181818',
    lashColor: '#131313',
    lowerLidColor: '#896f58',
    homeInwardX: 0.28,
    socketMinY: 3.5,
    socketMaxY: 4.0,
    irisW: 0.88,
    irisH: 0.48,
    pupilW: 0.50,
    pupilH: 0.36,
  },
};

export function resolveSkinEyeProfile(
  skinIdOrUrl?: string | null,
): SkinEyeProfile | null {
  if (!skinIdOrUrl) return null;
  const key = skinIdOrUrl.toLowerCase();
  if (key in SKIN_EYE_PROFILES) return SKIN_EYE_PROFILES[key];
  if (key.includes('counter_terrorist')) return SKIN_EYE_PROFILES.counter_terrorist;
  if (key.includes('terrorist')) return SKIN_EYE_PROFILES.terrorist;
  if (key.includes('zack')) return SKIN_EYE_PROFILES.zack;
  if (key.includes('sunchi')) return SKIN_EYE_PROFILES.sunchi;
  if (key.includes('rayga')) return SKIN_EYE_PROFILES.rayga;
  if (key.includes('bolt')) return SKIN_EYE_PROFILES.bolt;
  return null;
}

/**
 * Replaces the baked static iris/lash pixels inside both eye sockets on a skin PNG canvas
 * with clean sclera shading so the articulated 3D eye rig moves smoothly with zero ghosting.
 */
function clearEyeSocketsOnSkinCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  profile: SkinEyeProfile,
): void {
  const sx = width / 64;
  const sy = height / 64;
  const paintPx = (px128: number, py128: number, w128: number, h128: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(
      Math.round((px128 * 0.5) * sx),
      Math.round((py128 * 0.5) * sy),
      Math.max(1, Math.round((w128 * 0.5) * sx)),
      Math.max(1, Math.round((h128 * 0.5) * sy)),
    );
  };

  if (profile.style === 'wide') {
    // Left-on-PNG (18..22, 24..28) and Right-on-PNG (26..30, 24..28)
    paintPx(18, 24, 4, 4, profile.scleraColor);
    paintPx(18, 24, 1, 2, profile.scleraShadeColor);
    paintPx(26, 24, 4, 4, profile.scleraColor);
    paintPx(29, 24, 1, 2, profile.scleraShadeColor);
  } else {
    // Tactical eye slit (18..22, 24..25) and (26..30, 24..25)
    paintPx(18, 24, 4, 1, profile.scleraColor);
    paintPx(18, 24, 1, 1, profile.scleraShadeColor);
    paintPx(26, 24, 4, 1, profile.scleraColor);
    paintPx(29, 24, 1, 1, profile.scleraShadeColor);
  }
}

/**
 * Loads the exact authentic PNG Minecraft skin texture (64x64 or 128x128) for a SkinSpec,
 * updating the texture automatically if the image finishes decoding asynchronously.
 */
export function createPlayerSkinTexture(
  skin: SkinSpec,
  options: { clearEyesForRig?: boolean } = {},
): THREE.CanvasTexture {
  const { clearEyesForRig = true } = options;
  const eyeProfile = clearEyesForRig ? resolveSkinEyeProfile(skin.id) : null;
  const cached = loadedSkinImages.get(skin.textureUrl);
  if (cached) {
    const w = cached.naturalWidth || 128;
    const h = cached.naturalHeight || 128;
    const [canvas, ctx] = makeSkinCanvas(w, h);
    ctx.drawImage(cached, 0, 0, w, h);
    if (eyeProfile) {
      clearEyeSocketsOnSkinCanvas(ctx, w, h, eyeProfile);
    }
    const tex = finalizeSkinTexture(canvas);
    tex.userData.skinUrl = skin.textureUrl;
    tex.userData.skinId = skin.id;
    tex.userData.eyesCleared = Boolean(eyeProfile);
    return tex;
  }

  // Initial 128x128 canvas while the local skin PNG decodes asynchronously
  const [canvas, ctx] = makeSkinCanvas(128, 128);
  const tex = finalizeSkinTexture(canvas);
  tex.userData.skinUrl = skin.textureUrl;
  tex.userData.skinId = skin.id;
  tex.userData.eyesCleared = Boolean(eyeProfile);

  void ensureSkinImageLoaded(skin).then((img) => {
    if (!img) return;
    const w = img.naturalWidth || 128;
    const h = img.naturalHeight || 128;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    if (eyeProfile) {
      clearEyeSocketsOnSkinCanvas(ctx, w, h, eyeProfile);
    }
    tex.needsUpdate = true;
    notifySkinListeners();
  });

  return tex;
}

/**
 * Generates an authentic 64x64 Minecraft skin texture for enemy Raider / Heavy bots.
 */
export function createEnemySkinTexture(variant: 'raider' | 'heavy'): THREE.CanvasTexture {
  const [canvas, ctx] = makeSkinCanvas();
  const isHeavy = variant === 'heavy';

  const base = isHeavy ? '#4a2323' : '#352a30';
  const dark = isHeavy ? '#2b1616' : '#1f1c21';
  const trim = isHeavy ? '#7a3430' : '#57454e';
  const visor = '#ff3b30';
  const visorGlow = '#ff8a80';

  // Head inner (0, 0)
  fillBoxNet(ctx, 0, 0, 8, 8, 8, base, isHeavy ? 101 : 71);
  // Face mask & glowing visor
  ctx.fillStyle = dark;
  ctx.fillRect(8, 10, 8, 5);
  ctx.fillStyle = visor;
  ctx.fillRect(9, 12, 6, 1);
  ctx.fillStyle = visorGlow;
  ctx.fillRect(10, 12, 1, 1);
  ctx.fillRect(13, 12, 1, 1);

  // Outer Helmet layer (32, 0)
  fillBoxNet(ctx, 32, 0, 8, 8, 8, isHeavy ? trim : dark, isHeavy ? 102 : 72);
  // Clear front opening so inner glowing visor peeks through cleanly
  ctx.clearRect(40, 11, 8, 4);
  ctx.fillStyle = trim;
  ctx.fillRect(43, 8, 2, 3); // center crest
  if (isHeavy) {
    ctx.fillStyle = '#d98a3c';
    ctx.fillRect(43, 9, 2, 2);
  }

  // Body (16, 16)
  fillBoxNet(ctx, 16, 16, 8, 12, 4, dark, 81);
  ctx.fillStyle = base;
  ctx.fillRect(20, 20, 8, 9);
  ctx.fillRect(32, 20, 8, 9);
  // Glowing red core on chest
  ctx.fillStyle = visor;
  ctx.fillRect(23, 22, 2, 2);
  ctx.fillStyle = visorGlow;
  ctx.fillRect(23, 22, 1, 1);
  // Heavy outer chestplate (16, 32)
  ctx.fillStyle = trim;
  ctx.fillRect(20, 36, 8, 4);
  ctx.fillRect(32, 36, 8, 4);
  ctx.fillRect(20, 44, 8, 2);
  if (isHeavy) {
    ctx.fillRect(20, 40, 2, 4);
    ctx.fillRect(26, 40, 2, 4);
  }

  // Right Arm (40, 16) & Outer (40, 32)
  fillBoxNet(ctx, 40, 16, 4, 12, 4, dark, 91);
  ctx.fillStyle = base;
  ctx.fillRect(40, 20, 16, 4);
  ctx.fillRect(40, 28, 16, 4);
  ctx.fillStyle = trim;
  ctx.fillRect(40, 36, 16, isHeavy ? 5 : 3);
  ctx.fillRect(44, 32, 4, 4);

  // Left Arm (32, 48) & Outer (48, 48)
  fillBoxNet(ctx, 32, 48, 4, 12, 4, dark, 92);
  ctx.fillStyle = base;
  ctx.fillRect(32, 52, 16, 4);
  ctx.fillRect(32, 60, 16, 4);
  ctx.fillStyle = trim;
  ctx.fillRect(48, 52, 16, isHeavy ? 5 : 3);
  ctx.fillRect(52, 48, 4, 4);

  // Right Leg (0, 16) & Outer (0, 32)
  fillBoxNet(ctx, 0, 16, 4, 12, 4, dark, 93);
  ctx.fillStyle = base;
  ctx.fillRect(0, 28, 16, 4);
  ctx.fillStyle = trim;
  ctx.fillRect(0, 44, 16, isHeavy ? 4 : 2);

  // Left Leg (16, 48) & Outer (0, 48)
  fillBoxNet(ctx, 16, 48, 4, 12, 4, dark, 94);
  ctx.fillStyle = base;
  ctx.fillRect(16, 60, 16, 4);
  ctx.fillStyle = trim;
  ctx.fillRect(0, 60, 16, isHeavy ? 4 : 2);

  return finalizeSkinTexture(canvas);
}

export interface EyeUpdateParams {
  dt: number;
  /** Optional world-space point the character is looking at (auto-converted into head local space) */
  targetWorldPos?: THREE.Vector3 | null;
  /** Normalized manual horizontal gaze [-1 (left) .. +1 (right)] when targetWorldPos is absent */
  lookX?: number;
  /** Normalized manual vertical gaze [-1 (down) .. +1 (up)] when targetWorldPos is absent */
  lookY?: number;
  /** Character head yaw rate (rad/s) for eye-lead anticipation & VOR stabilization */
  turnRate?: number;
  /** Current pitch angle (rad) */
  headPitch?: number;
  /** Alertness [0..1] (widens eyes, tightens brow slightly, dilates pupils) */
  alertness?: number;
  /** Aiming / focused squint */
  aiming?: boolean;
  /** Active recoil / firing squint impulse */
  firing?: boolean;
  /** Reloading weapon (briefly glances down toward weapon mag) */
  reloading?: boolean;
  /** Damage flinch */
  hurt?: boolean;
  /** Flashbang blinding state (squeezes eyes shut with eyelid flutter) */
  blinded?: boolean;
  /** Eliminated / ragdoll state (eyes drift and close smoothly) */
  dead?: boolean;
  /** Optional subtle time seed */
  elapsedSec?: number;
  /** Force an immediate blink */
  blinkNow?: boolean;
}

export interface HumanoidEyeRig {
  group: THREE.Group;
  update: (params: EyeUpdateParams) => void;
  triggerBlink: (doubleBlink?: boolean) => void;
  dispose: () => void;
}

const _eyeTargetLocal = new THREE.Vector3();

function stepEyeSpring(
  val: number,
  vel: number,
  target: number,
  stiffness: number,
  damping: number,
  dt: number,
): [number, number] {
  const safeDt = Math.min(dt, 0.035);
  const acc = stiffness * (target - val) - damping * vel;
  const nextVel = vel + acc * safeDt;
  const nextVal = val + nextVel * safeDt;
  return [nextVal, nextVel];
}

/**
 * Builds articulated 3D voxel eyes directly on `head` matching the exact pixel eye look
 * of the active skin, with second-order spring-damper saccades, VOR stabilization,
 * world-target gaze tracking, blinking, squint, pupil dilation, and specular catchlights.
 */
function createHumanoidEyeRig(
  head: THREE.Group,
  profile: SkinEyeProfile,
): HumanoidEyeRig {
  const eyeGroup = new THREE.Group();
  eyeGroup.name = 'humanoid_living_eyes';
  head.add(eyeGroup);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const mkMat = (
    color: string,
    opts: {
      roughness?: number;
      metalness?: number;
      emissive?: string;
      emissiveIntensity?: number;
      polygonFactor?: number;
    } = {},
  ) => {
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness: opts.roughness ?? 0.55,
      metalness: opts.metalness ?? 0.04,
      emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color('#000000'),
      emissiveIntensity: opts.emissiveIntensity ?? 0,
      polygonOffset: true,
      polygonOffsetFactor: opts.polygonFactor ?? -1,
      polygonOffsetUnits: -1,
    });
    mats.push(m);
    return m;
  };

  const scleraMat = mkMat(profile.scleraColor, { roughness: 0.42, polygonFactor: -1 });
  const irisMat = mkMat(profile.irisColor, { roughness: 0.24, metalness: 0.08, polygonFactor: -2 });
  const pupilMat = mkMat(profile.pupilColor, { roughness: 0.14, metalness: 0.1, polygonFactor: -3 });
  const glintMat = mkMat(profile.glintColor, {
    roughness: 0.08,
    emissive: profile.glintColor,
    emissiveIntensity: 0.28,
    polygonFactor: -4,
  });
  const upperLidMat = mkMat(profile.upperLidColor, { roughness: 0.84, polygonFactor: -5 });
  const lashMat = mkMat(profile.lashColor, { roughness: 0.68, polygonFactor: -6 });
  const lowerLidMat = mkMat(profile.lowerLidColor, { roughness: 0.84, polygonFactor: -5 });

  const isWide = profile.style === 'wide';
  const socketW = 2.0;
  const socketH = profile.socketMaxY - profile.socketMinY;
  const socketCenterY = (profile.socketMinY + profile.socketMaxY) * 0.5;
  const eyelidTopY = isWide ? 4.02 : 4.16;
  const lashH = isWide ? 0.36 : 0.22;

  const scleraGeo = new THREE.BoxGeometry(socketW + 0.02, socketH + (isWide ? 0.26 : 0.04), 0.014);
  const irisGeo = new THREE.BoxGeometry(profile.irisW, profile.irisH, 0.018);
  const pupilGeo = new THREE.BoxGeometry(profile.pupilW, profile.pupilH, 0.018);
  const glintGeo = new THREE.BoxGeometry(isWide ? 0.32 : 0.24, isWide ? 0.30 : 0.20, 0.016);
  const upperLidGeo = new THREE.BoxGeometry(socketW + 0.04, 1.0, 0.022);
  const lashGeo = new THREE.BoxGeometry(socketW + 0.08, lashH, 0.026);
  const lowerLidGeo = new THREE.BoxGeometry(socketW + 0.04, 1.0, 0.020);
  geos.push(scleraGeo, irisGeo, pupilGeo, glintGeo, upperLidGeo, lashGeo, lowerLidGeo);

  const mkPart = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = false;
    m.receiveShadow = true;
    return m;
  };

  interface EyeAssembly {
    sideSign: number; // +1 for character's right eye (+X), -1 for left eye (-X)
    centerX: number;
    homeX: number;
    iris: THREE.Mesh;
    pupil: THREE.Mesh;
    glint: THREE.Mesh;
    upperLid: THREE.Mesh;
    lash: THREE.Mesh;
    lowerLid: THREE.Mesh;
  }

  const buildEye = (sideSign: number): EyeAssembly => {
    const centerX = sideSign * 2.0;
    const homeX = centerX - sideSign * profile.homeInwardX;

    const sclera = mkPart(scleraGeo, scleraMat);
    sclera.position.set(centerX, isWide ? socketCenterY + 0.12 : socketCenterY, -4.008);
    eyeGroup.add(sclera);

    const iris = mkPart(irisGeo, irisMat);
    iris.position.set(homeX, socketCenterY, -4.016);
    eyeGroup.add(iris);

    const pupil = mkPart(pupilGeo, pupilMat);
    pupil.position.set(homeX, socketCenterY, -4.022);
    eyeGroup.add(pupil);

    const glint = mkPart(glintGeo, glintMat);
    glint.position.set(homeX + 0.18, socketCenterY + (isWide ? 0.24 : 0.07), -4.028);
    eyeGroup.add(glint);

    const lowerLid = mkPart(lowerLidGeo, lowerLidMat);
    lowerLid.position.set(centerX, profile.socketMinY, -4.034);
    lowerLid.scale.y = 0.04;
    eyeGroup.add(lowerLid);

    const upperLid = mkPart(upperLidGeo, upperLidMat);
    upperLid.position.set(centerX, eyelidTopY - 0.12, -4.038);
    upperLid.scale.y = 0.24;
    eyeGroup.add(upperLid);

    const lash = mkPart(lashGeo, lashMat);
    lash.position.set(centerX, profile.socketMaxY + (isWide ? 0.18 : 0.08), -4.044);
    eyeGroup.add(lash);

    return { sideSign, centerX, homeX, iris, pupil, glint, upperLid, lash, lowerLid };
  };

  const rightEye = buildEye(1);
  const leftEye = buildEye(-1);
  const eyes = [rightEye, leftEye];

  const seed = Math.random() * 100;
  let gazeX = 0;
  let velX = 0;
  let gazeY = 0;
  let velY = 0;
  let openState = 1.0;
  let velOpen = 0;
  let squintState = 0;
  let velSquint = 0;
  let browState = 0;
  let velBrow = 0;
  let pupilScale = 1.0;
  let velPupil = 0;

  let saccadeTimer = 0.4 + Math.random() * 1.1;
  let saccadeX = 0;
  let saccadeY = 0;
  let blinkTimer = 1.8 + Math.random() * 3.6;
  let blinkHoldTimer = 0;
  let doubleBlinkQueued = false;
  let prevHurt = false;
  let prevFiring = false;
  let prevHeadYaw = 0;
  let prevHeadPitch = 0;
  let hasPrevHead = false;
  let elapsedAccum = seed;

  const triggerBlink = (doubleBlink = false) => {
    blinkHoldTimer = 0.09;
    if (doubleBlink) doubleBlinkQueued = true;
  };

  const update = (params: EyeUpdateParams) => {
    const dt = Math.min(Math.max(params.dt, 1e-4), 0.05);
    elapsedAccum += dt;

    // 1. Reflex blink triggers (hurt flinch, sudden gunshot recoil, manual blink)
    if (params.blinkNow) triggerBlink(false);
    if (params.hurt && !prevHurt) triggerBlink(false);
    if (params.firing && !prevFiring && Math.random() < 0.35) triggerBlink(false);
    prevHurt = Boolean(params.hurt);
    prevFiring = Boolean(params.firing);

    // 2. Natural autonomic blink cycle
    if (!params.dead && !params.blinded) {
      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        triggerBlink(Math.random() < 0.16);
        blinkTimer = 2.4 + Math.random() * 3.4;
      }
    }

    if (blinkHoldTimer > 0) {
      blinkHoldTimer -= dt;
      if (blinkHoldTimer <= 0 && doubleBlinkQueued) {
        doubleBlinkQueued = false;
        blinkTimer = Math.min(blinkTimer, 0.15);
      }
    }

    // 3. Autonomous micro-saccades (visual life & corner scanning when idle)
    const alertness = THREE.MathUtils.clamp(params.alertness ?? 0, 0, 1);
    const isFocused = Boolean(params.aiming || params.targetWorldPos);
    saccadeTimer -= dt;
    if (saccadeTimer <= 0) {
      const ampX = isFocused ? 0.09 : 0.34;
      const ampY = isFocused ? 0.06 : 0.18;
      saccadeX = (Math.random() * 2 - 1) * ampX;
      saccadeY = (Math.random() * 2 - 1) * ampY;
      saccadeTimer = isFocused ? 0.65 + Math.random() * 1.4 : 0.45 + Math.random() * 1.5;
    }

    // 4. Target Gaze Computation (True World-to-Head Local Tracking OR Turn-Lead + Pitch)
    let targetX = params.lookX ?? 0;
    let targetY = params.lookY ?? 0;

    if (params.targetWorldPos) {
      _eyeTargetLocal.copy(params.targetWorldPos);
      head.worldToLocal(_eyeTargetLocal);
      const dx = _eyeTargetLocal.x;
      const dy = _eyeTargetLocal.y - socketCenterY;
      const dz = -(_eyeTargetLocal.z - -4.0);
      if (dz > 0.12) {
        const yawAngle = Math.atan2(dx, dz);
        const pitchAngle = Math.atan2(dy, Math.hypot(dx, dz));
        targetX = THREE.MathUtils.clamp(yawAngle / 0.62, -1, 1);
        targetY = THREE.MathUtils.clamp(pitchAngle / 0.48, -1, 1);
      } else {
        // Target is behind/far to side — glance sharply toward that flank
        targetX = Math.abs(dx) > 0.08 ? Math.sign(dx) * 0.92 : 0;
        targetY = THREE.MathUtils.clamp(dy * 0.12, -0.45, 0.45);
      }
    } else {
      // Anticipatory eye-lead during camera/head turns + subtle pitch look
      const turnLead = THREE.MathUtils.clamp(-(params.turnRate ?? 0) * 0.22, -0.85, 0.85);
      targetX = THREE.MathUtils.clamp(targetX + turnLead, -1, 1);
      targetY = THREE.MathUtils.clamp(targetY + (params.headPitch ?? 0) * 0.42, -1, 1);
    }

    // VOR micro-counter-rotation against sudden head rotation deltas
    const curHeadY = head.rotation.y;
    const curHeadX = head.rotation.x;
    if (hasPrevHead) {
      const dYaw = (curHeadY - prevHeadYaw) / dt;
      const dPitch = (curHeadX - prevHeadPitch) / dt;
      targetX = THREE.MathUtils.clamp(targetX - dYaw * 0.028, -1, 1);
      targetY = THREE.MathUtils.clamp(targetY - dPitch * 0.025, -1, 1);
    }
    prevHeadYaw = curHeadY;
    prevHeadPitch = curHeadX;
    hasPrevHead = true;

    if (params.reloading && !params.dead && !params.targetWorldPos) {
      targetY = THREE.MathUtils.clamp(targetY - 0.46, -1, 1);
      targetX = THREE.MathUtils.clamp(targetX + 0.14, -1, 1);
    }

    if (params.blinded) {
      targetX = Math.sin(elapsedAccum * 19.0) * 0.72;
      targetY = Math.cos(elapsedAccum * 15.0) * 0.55;
    } else if (params.dead) {
      targetX = Math.sin(seed) * 0.18;
      targetY = 0.48;
    } else {
      targetX = THREE.MathUtils.clamp(targetX + saccadeX, -1, 1);
      targetY = THREE.MathUtils.clamp(targetY + saccadeY, -1, 1);
    }

    // 5. Eyelid openness, squint, angry/focused brow tilt & pupil dilation targets
    let targetOpen = 1.0;
    let targetSquint = 0.0;
    let targetBrow = 0.0;
    let targetPupil = 1.0;

    if (params.dead) {
      targetOpen = 0.02;
      targetSquint = 0.35;
      targetBrow = -0.35;
      targetPupil = 1.24;
    } else if (params.blinded) {
      targetOpen = 0.03 + Math.max(0, Math.sin(elapsedAccum * 24)) * 0.08;
      targetSquint = 0.92;
      targetBrow = -0.8;
      targetPupil = 0.75;
    } else {
      if (blinkHoldTimer > 0) {
        targetOpen = 0.0;
      } else if (alertness > 0.45 && !params.aiming) {
        targetOpen = 1.12;
      }
      if (params.aiming) targetSquint = Math.max(targetSquint, 0.34);
      if (params.firing) targetSquint = Math.max(targetSquint, 0.46);
      if (params.hurt) targetSquint = Math.max(targetSquint, 0.65);

      targetBrow = alertness * 0.55 + (params.aiming ? 0.35 : 0) + (params.firing ? 0.25 : 0);
      if (params.hurt) targetBrow = -0.5;

      targetPupil = alertness > 0.4 ? 1.10 : params.aiming ? 0.88 : 1.0;
    }

    // 6. Second-order spring-damper integration
    [gazeX, velX] = stepEyeSpring(gazeX, velX, targetX, 390, 26, dt);
    [gazeY, velY] = stepEyeSpring(gazeY, velY, targetY, 370, 25, dt);
    const openStiff = blinkHoldTimer > 0 ? 720 : params.dead ? 55 : 420;
    const openDamp = blinkHoldTimer > 0 ? 34 : params.dead ? 12 : 26;
    [openState, velOpen] = stepEyeSpring(openState, velOpen, targetOpen, openStiff, openDamp, dt);
    [squintState, velSquint] = stepEyeSpring(squintState, velSquint, targetSquint, 240, 22, dt);
    [browState, velBrow] = stepEyeSpring(browState, velBrow, targetBrow, 200, 20, dt);
    [pupilScale, velPupil] = stepEyeSpring(pupilScale, velPupil, targetPupil, 150, 18, dt);

    const clampedOpen = THREE.MathUtils.clamp(openState, 0, 1.2);
    const clampedSquint = THREE.MathUtils.clamp(squintState, 0, 1);
    const clampedPupil = THREE.MathUtils.clamp(pupilScale, 0.72, 1.28);

    // 7. Apply crisp socket-clamped transforms to both eyes
    const halfTravelX = (socketW - profile.irisW) * 0.5 - 0.02;
    const halfTravelY = Math.max(0.02, (socketH - profile.irisH) * 0.5 - 0.01);

    // Upper eyelid sweeps from resting lash line down to socket bottom during blink
    const restEdgeY = isWide ? profile.socketMaxY + 0.02 : profile.socketMaxY;
    const wideBoostY = Math.max(0, clampedOpen - 1.0) * (isWide ? 0.95 : 0.35);
    const closeT = THREE.MathUtils.clamp(1.0 - Math.min(1.0, clampedOpen), 0, 1);
    const lowerRise = clampedSquint * (isWide ? 0.42 : 0.16) + closeT * (isWide ? 0.24 : 0.08);
    const upperSquintDrop = clampedSquint * (isWide ? 0.26 : 0.10);
    const upperEdgeY = THREE.MathUtils.lerp(
      restEdgeY + wideBoostY - upperSquintDrop,
      profile.socketMinY + lowerRise * 0.65,
      closeT,
    );
    const lowerEdgeY = Math.min(upperEdgeY + 0.02, profile.socketMinY + lowerRise);

    const upperLidH = Math.max(0.04, eyelidTopY - upperEdgeY);
    const lowerLidH = Math.max(0.02, lowerEdgeY - (profile.socketMinY - 0.04));

    const catchlightShiftX = Math.sin(head.rotation.y) * 0.06;
    const catchlightShiftY = -Math.sin(head.rotation.x) * 0.05;

    for (let i = 0; i < eyes.length; i++) {
      const e = eyes[i];
      // Blend from resting homeX at gaze=0 across full socket [-halfTravelX .. +halfTravelX]
      const rawOffsetX =
        gazeX >= 0
          ? THREE.MathUtils.lerp(-e.sideSign * profile.homeInwardX, halfTravelX, gazeX)
          : THREE.MathUtils.lerp(-e.sideSign * profile.homeInwardX, -halfTravelX, -gazeX);
      const ix = e.centerX + THREE.MathUtils.clamp(rawOffsetX, -halfTravelX, halfTravelX);
      const iy = socketCenterY + THREE.MathUtils.clamp(gazeY * halfTravelY, -halfTravelY, halfTravelY);

      e.iris.position.x = ix;
      e.iris.position.y = iy;

      e.pupil.position.x = ix + gazeX * 0.04;
      e.pupil.position.y = iy + gazeY * (isWide ? 0.05 : 0.02);
      e.pupil.scale.set(clampedPupil, clampedPupil, 1);

      const glintSide = e.sideSign > 0 ? 0.18 : 0.14;
      e.glint.position.x = THREE.MathUtils.clamp(
        ix + glintSide + catchlightShiftX,
        e.centerX - 0.78,
        e.centerX + 0.78,
      );
      e.glint.position.y = THREE.MathUtils.clamp(
        iy + (isWide ? 0.24 : 0.06) + catchlightShiftY,
        profile.socketMinY + 0.12,
        profile.socketMaxY - 0.10,
      );
      e.glint.visible = clampedOpen > 0.24;

      e.upperLid.position.y = eyelidTopY - upperLidH * 0.5;
      e.upperLid.scale.y = upperLidH;

      e.lowerLid.position.y = profile.socketMinY - 0.04 + lowerLidH * 0.5;
      e.lowerLid.scale.y = lowerLidH;

      // Expressive upper brow/lash rim rides on top of upper eyelid edge
      e.lash.position.y = upperEdgeY + lashH * 0.42;
      // Positive browState tilts inner brow downward (+Z rot on right +X eye, -Z rot on left -X eye)
      e.lash.rotation.z = e.sideSign * browState * (isWide ? 0.12 : 0.08);
    }
  };

  return {
    group: eyeGroup,
    update,
    triggerBlink,
    dispose: () => {
      head.remove(eyeGroup);
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export interface MinecraftHumanoidRig {
  root: THREE.Group;
  waist: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  hat: THREE.Group;
  rightArm: THREE.Group;
  rightItem: THREE.Group;
  leftArm: THREE.Group;
  rightLeg: THREE.Group;
  leftLeg: THREE.Group;
  rightKnee?: THREE.Group;
  leftKnee?: THREE.Group;
  eyes?: HumanoidEyeRig;
  bodyMeshes: THREE.Mesh[];
  dispose: () => void;
}

/**
 * Instantiates a true Minecraft Bedrock geometry.humanoid.custom player model rig.
 * Faces -Z (forward) with +X = player right, -X = player left, +Y = up, feet grounded flush at y=0.
 */
export function createMinecraftHumanoid(
  skinTexture: THREE.Texture,
  options: { castShadow?: boolean; receiveShadow?: boolean; scaleMultiplier?: number; articulatedLegs?: boolean } = {},
): MinecraftHumanoidRig {
  const { castShadow = true, receiveShadow = true, scaleMultiplier = 1, articulatedLegs = false } = options;
  const geo = MINECRAFT_HUMANOID_GEO['minecraft:geometry'][0];
  const texW = geo.description.texture_width;
  const texH = geo.description.texture_height;

  const material = new THREE.MeshStandardMaterial({
    map: skinTexture,
    alphaTest: 0.5,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.82,
    metalness: 0.06,
  });

  const geometries = new Set<THREE.BufferGeometry>();
  const bodyMeshes: THREE.Mesh[] = [];
  const overlayUpgrades: Array<{
    mesh: THREE.Mesh;
    cube: HumanoidCubeDef;
    pivot: Vec3Tuple;
    boneName: string;
  }> = [];
  const boneGroups = new Map<string, THREE.Group>();
  const rawPivots = new Map<string, Vec3Tuple>();

  for (const b of geo.bones) {
    rawPivots.set(b.name, b.pivot);
  }

  const initialPixels = extractSkinPixelData(skinTexture);

  let rightKnee: THREE.Group | undefined;
  let leftKnee: THREE.Group | undefined;

  for (const b of geo.bones) {
    const group = new THREE.Group();
    group.name = b.name;
    const parentPivot = b.parent ? (rawPivots.get(b.parent) ?? [0, 0, 0]) : [0, 0, 0];
    group.position.set(
      -(b.pivot[0] - parentPivot[0]),
      b.pivot[1] - parentPivot[1],
      b.pivot[2] - parentPivot[2],
    );

    const isArticulatedLeg = articulatedLegs && (b.name === 'rightLeg' || b.name === 'leftLeg');
    if (isArticulatedLeg) {
      const kneeGroup = new THREE.Group();
      kneeGroup.name = `${b.name}_knee`;
      kneeGroup.position.set(0, -6, 0);
      group.add(kneeGroup);
      if (b.name === 'rightLeg') rightKnee = kneeGroup;
      else leftKnee = kneeGroup;

      if (b.cubes) {
        for (const cube of b.cubes) {
          const isOverlay = (cube.inflate ?? 0) > 0;
          const thighGeo = buildBoxUvLegHalfGeometry(cube, b.pivot, texW, texH, 'thigh');
          const shinGeo = buildBoxUvLegHalfGeometry(cube, b.pivot, texW, texH, 'shin');
          geometries.add(thighGeo);
          geometries.add(shinGeo);
          const thighMesh = new THREE.Mesh(thighGeo, material);
          thighMesh.castShadow = isOverlay ? false : castShadow;
          thighMesh.receiveShadow = receiveShadow;
          group.add(thighMesh);
          bodyMeshes.push(thighMesh);

          const shinMesh = new THREE.Mesh(shinGeo, material);
          shinMesh.castShadow = isOverlay ? false : castShadow;
          shinMesh.receiveShadow = receiveShadow;
          kneeGroup.add(shinMesh);
          bodyMeshes.push(shinMesh);
        }
      }
    } else if (b.cubes) {
      for (const cube of b.cubes) {
        const isOverlay = (cube.inflate ?? 0) > 0;
        const g =
          isOverlay && initialPixels
            ? build3DHumanoidLayerGeometry(cube, b.pivot, texW, texH, initialPixels, b.name)
            : buildBoxUvCubeGeometry(cube, b.pivot, texW, texH);
        geometries.add(g);
        const mesh = new THREE.Mesh(g, material);
        // Inner core already casts crisp shadow; skipping castShadow on thin extruded overlays prevents self-shadow acne dots
        mesh.castShadow = isOverlay ? false : castShadow;
        mesh.receiveShadow = receiveShadow;
        group.add(mesh);
        bodyMeshes.push(mesh);
        if (isOverlay && !initialPixels) {
          overlayUpgrades.push({ mesh, cube, pivot: b.pivot, boneName: b.name });
        }
      }
    }

    boneGroups.set(b.name, group);
  }

  let unsubSkin: (() => void) | null = null;
  if (overlayUpgrades.length > 0) {
    unsubSkin = subscribeSkinTextureUpdates(() => {
      const pixels = extractSkinPixelData(skinTexture);
      if (!pixels) return;
      for (const entry of overlayUpgrades) {
        const prevGeo = entry.mesh.geometry;
        const nextGeo = build3DHumanoidLayerGeometry(
          entry.cube,
          entry.pivot,
          texW,
          texH,
          pixels,
          entry.boneName,
        );
        entry.mesh.geometry = nextGeo;
        geometries.delete(prevGeo);
        geometries.add(nextGeo);
        prevGeo.dispose();
      }
      overlayUpgrades.length = 0;
      unsubSkin?.();
      unsubSkin = null;
    });
  }

  for (const b of geo.bones) {
    if (b.parent && boneGroups.has(b.parent)) {
      boneGroups.get(b.parent)!.add(boneGroups.get(b.name)!);
    }
  }

  const root = boneGroups.get('root')!;
  root.scale.setScalar(PLAYER_PIXEL_SCALE * scaleMultiplier);

  const headGroup = boneGroups.get('head')!;
  const skinEyeKey =
    (typeof skinTexture.userData?.skinId === 'string' && skinTexture.userData.skinId) ||
    (typeof skinTexture.userData?.skinUrl === 'string' && skinTexture.userData.skinUrl) ||
    null;
  const eyeProfile = resolveSkinEyeProfile(skinEyeKey);
  const eyes = eyeProfile ? createHumanoidEyeRig(headGroup, eyeProfile) : undefined;

  return {
    root,
    waist: boneGroups.get('waist')!,
    body: boneGroups.get('body')!,
    head: headGroup,
    hat: boneGroups.get('hat')!,
    rightArm: boneGroups.get('rightArm')!,
    rightItem: boneGroups.get('rightItem')!,
    leftArm: boneGroups.get('leftArm')!,
    rightLeg: boneGroups.get('rightLeg')!,
    leftLeg: boneGroups.get('leftLeg')!,
    rightKnee,
    leftKnee,
    eyes,
    bodyMeshes,
    dispose: () => {
      unsubSkin?.();
      unsubSkin = null;
      eyes?.dispose();
      geometries.forEach((g) => g.dispose());
      geometries.clear();
      material.dispose();
    },
  };
}
