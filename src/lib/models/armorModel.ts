import * as THREE from 'three';
import type {
  ArmorHelmetId,
  ArmorHelmetStats,
  ArmorVestId,
  ArmorVestStats,
} from '../../types/blockForce';
import type { MinecraftHumanoidRig } from './minecraftHumanoid';

export interface ArmorItemSpec<TId extends string> {
  id: TId;
  name: string;
  role: string;
  slot: 'armor' | 'helmet';
  geoUrl: string | null;
  texUrl: string | null;
  /** Slight Z clearance (in Bedrock pixels) so back-slung weapons rest flush on top of the vest back plate. */
  backWeaponOffsetZ?: number;
}

export interface ArmorVestSpec extends ArmorItemSpec<ArmorVestId> {
  stats: ArmorVestStats;
}

export interface ArmorHelmetSpec extends ArmorItemSpec<ArmorHelmetId> {
  stats: ArmorHelmetStats;
}

export const ARMOR_VESTS: ArmorVestSpec[] = [
  {
    id: 'none',
    name: 'No Armor',
    role: 'Unarmored',
    slot: 'armor',
    geoUrl: null,
    texUrl: null,
    backWeaponOffsetZ: 0,
    stats: {
      defense: 0,
      damageReduction: 0.0,
      durability: 0,
      mobility: 100,
      blastResist: 0,
      special: 'Zero Encumbrance',
    },
  },
  {
    id: 'ala_spc',
    name: 'ALA SPC',
    role: 'Plate Carrier',
    slot: 'armor',
    geoUrl: '/assets/aistudio/atg_ala_spc_eb546327.json',
    texUrl: '/assets/aistudio/atg_ala_spc_c661c137.png',
    backWeaponOffsetZ: 1.95,
    stats: {
      defense: 40,
      damageReduction: 0.20,
      durability: 70,
      mobility: 96,
      blastResist: 25,
      special: 'Lightweight Strike Carrier',
    },
  },
  {
    id: 'lbt_6094',
    name: 'LBT 6094',
    role: 'Tactical Rig',
    slot: 'armor',
    geoUrl: '/assets/aistudio/atg_lbt_6094_c62aa805.json',
    texUrl: '/assets/aistudio/atg_lbt_6094_7b9f94af.png',
    backWeaponOffsetZ: 2.0,
    stats: {
      defense: 60,
      damageReduction: 0.30,
      durability: 85,
      mobility: 92,
      blastResist: 40,
      special: 'Reinforced Modular Rig',
    },
  },
  {
    id: 'emr_6b45',
    name: 'EMR 6B45',
    role: 'Heavy Armor',
    slot: 'armor',
    geoUrl: '/assets/aistudio/atg_emr_6b45_237931f2.json',
    texUrl: '/assets/aistudio/atg_emr_6b45_68c3dcc6.png',
    backWeaponOffsetZ: 2.05,
    stats: {
      defense: 85,
      damageReduction: 0.40,
      durability: 100,
      mobility: 84,
      blastResist: 60,
      special: 'Heavy Assault Pauldron & Collar',
    },
  },
];

export const ARMOR_HELMETS: ArmorHelmetSpec[] = [
  {
    id: 'none',
    name: 'No Helmet',
    role: 'Default Headgear',
    slot: 'helmet',
    geoUrl: null,
    texUrl: null,
    stats: {
      headProtection: 0,
      headReduction: 0.0,
      ricochet: 0,
      mobility: 100,
      special: 'No Head Protection',
    },
  },
  {
    id: 'cap_black',
    name: 'Cap Black',
    role: 'Tactical Cap + Comms',
    slot: 'helmet',
    geoUrl: '/assets/aistudio/atg_cap_black_f72a80da.json',
    texUrl: '/assets/aistudio/atg_cap_black_4be8e64b.png',
    stats: {
      headProtection: 15,
      headReduction: 0.10,
      ricochet: 5,
      mobility: 100,
      special: 'Comms Headset + Zero Weight',
    },
  },
  {
    id: 'ocf_gpnvg18',
    name: 'Ops-Core GPNVG-18',
    role: 'Ballistic + Quad NVG',
    slot: 'helmet',
    geoUrl: '/assets/aistudio/atg_ocf_gpnvg18_13f4202c.json',
    texUrl: '/assets/aistudio/atg_ocf_gpnvg18_3cbd28bb.png',
    stats: {
      headProtection: 50,
      headReduction: 0.35,
      ricochet: 25,
      mobility: 95,
      special: 'FAST Ballistic + Quad NVG',
    },
  },
  {
    id: 'maska1_killa',
    name: 'Maska-1 Killa',
    role: 'Heavy Assault Shield',
    slot: 'helmet',
    geoUrl: '/assets/aistudio/atg_maska1_killa_53923a7e.json',
    texUrl: '/assets/aistudio/atg_maska1_killa_abdd9478.png',
    stats: {
      headProtection: 85,
      headReduction: 0.60,
      ricochet: 45,
      mobility: 88,
      special: 'Class 4 Titanium Face Visor',
    },
  },
];

export function getArmorVestSpec(id: ArmorVestId): ArmorVestSpec {
  return ARMOR_VESTS.find((v) => v.id === id) || ARMOR_VESTS[0];
}

export function getArmorHelmetSpec(id: ArmorHelmetId): ArmorHelmetSpec {
  return ARMOR_HELMETS.find((h) => h.id === id) || ARMOR_HELMETS[0];
}

export interface EquippedArmorGear {
  armor: ArmorVestId;
  helmet: ArmorHelmetId;
}

const BOT_RAIDER_VESTS: ArmorVestId[] = ['ala_spc'];
const BOT_RAIDER_HELMETS: ArmorHelmetId[] = ['cap_black'];
const BOT_HEAVY_VESTS: ArmorVestId[] = ['emr_6b45'];
const BOT_HEAVY_HELMETS: ArmorHelmetId[] = ['maska1_killa'];

/**
 * Equips raider bots with ALA SPC + Cap Black and heavy bots with EMR 6B45 + Maska-1 Killa.
 */
export function pickBotArmorPreset(
  variant: 'raider' | 'heavy',
  seed = 0,
): EquippedArmorGear {
  const idx = Math.abs(Math.floor(seed));
  if (variant === 'heavy') {
    return {
      armor: BOT_HEAVY_VESTS[idx % BOT_HEAVY_VESTS.length],
      helmet: BOT_HEAVY_HELMETS[idx % BOT_HEAVY_HELMETS.length],
    };
  }
  return {
    armor: BOT_RAIDER_VESTS[idx % BOT_RAIDER_VESTS.length],
    helmet: BOT_RAIDER_HELMETS[idx % BOT_RAIDER_HELMETS.length],
  };
}

type Vec3Tuple = [number, number, number];
type FaceKey = 'north' | 'south' | 'east' | 'west' | 'up' | 'down';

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
  mirror?: boolean;
  uv: [number, number] | Partial<Record<FaceKey, BedrockFaceUv>>;
}

interface BedrockBoneDef {
  name: string;
  parent?: string;
  pivot?: Vec3Tuple;
  rotation?: Vec3Tuple;
  mirror?: boolean;
  cubes?: BedrockCube[];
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

type AttachBoneKey = 'body' | 'head' | 'rightArm' | 'leftArm';

// Official Minecraft Bedrock humanoid anchor bone pivots (must match MINECRAFT_HUMANOID_GEO exactly)
const HUMANOID_BONE_PIVOTS: Record<AttachBoneKey, Vec3Tuple> = {
  body: [0, 24, 0],
  head: [0, 24, 0],
  rightArm: [-5, 22, 0],
  leftArm: [5, 22, 0],
};

const DEG2RAD = Math.PI / 180;

interface GeometryBucket {
  positions: number[];
  normals: number[];
  uvs: number[];
  placedFaces: PlacedFace[];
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

interface CachedGearAsset {
  id: string;
  slot: 'armor' | 'helmet';
  geometries: Partial<Record<AttachBoneKey, THREE.BufferGeometry>>;
  material: THREE.MeshStandardMaterial;
  texture: THREE.Texture;
}

const gearCache = new Map<string, Promise<CachedGearAsset | null>>();
const resolvedGearCache = new Map<string, CachedGearAsset>();
const textureLoader = new THREE.TextureLoader();

const _localEuler = new THREE.Euler();
const _localQuat = new THREE.Quaternion();
const _localPos = new THREE.Vector3();
const _oneScale = new THREE.Vector3(1, 1, 1);
const _cubeEuler = new THREE.Euler();
const _cubeQuat = new THREE.Quaternion();
const _vert = new THREE.Vector3();
const _norm = new THREE.Vector3();
const _normalMat = new THREE.Matrix3();

function bleedTransparentGutterRgb(ctx: CanvasRenderingContext2D, w: number, h: number, passes = 2): void {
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
          // Preserve original alpha so intentional transparent cutouts remain crisp with alphaTest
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

function configureCrispTexture(tex: THREE.Texture): THREE.Texture {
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

function loadCrispBedrockTexture(url: string): Promise<THREE.Texture> {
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
        bleedTransparentGutterRgb(ctx, w, h, 2);
        resolve(configureCrispTexture(new THREE.CanvasTexture(canvas)));
        return;
      }
      resolve(configureCrispTexture(new THREE.Texture(img)));
    };
    img.onerror = () => {
      textureLoader.load(
        url,
        (tex) => resolve(configureCrispTexture(tex)),
        undefined,
        reject,
      );
    };
    img.src = url;
  });
}

function getBucket(
  buckets: Partial<Record<AttachBoneKey, GeometryBucket>>,
  key: AttachBoneKey,
): GeometryBucket {
  let b = buckets[key];
  if (!b) {
    b = { positions: [], normals: [], uvs: [], placedFaces: [] };
    buckets[key] = b;
  }
  return b;
}

/**
 * Resolves which Minecraft humanoid bone an armor/helmet bone should anchor to.
 * Helmets always anchor to `head`. Vests split arm bones (`rightArm`, `leftArm`)
 * so shoulder pauldrons (e.g. EMR 6B45) swing naturally with the arms with zero offset.
 */
function resolveAttachBone(
  boneName: string,
  slot: 'armor' | 'helmet',
  boneMap: Map<string, BedrockBoneDef>,
): AttachBoneKey {
  if (slot === 'helmet') return 'head';

  let curr: BedrockBoneDef | undefined = boneMap.get(boneName);
  const visited = new Set<string>();
  while (curr && !visited.has(curr.name)) {
    visited.add(curr.name);
    const low = curr.name.toLowerCase();
    if (low === 'rightarm' || low === 'right_arm') return 'rightArm';
    if (low === 'leftarm' || low === 'left_arm') return 'leftArm';
    if (low === 'body' || low === 'waist' || low === 'root') return 'body';
    curr = curr.parent ? boneMap.get(curr.parent) : undefined;
  }
  return 'body';
}

/**
 * Computes a bone's transform matrix relative to its target humanoid anchor bone
 * in X-mirrored Three.js space (`x = -bx, y = by, z = bz`, rotations `(-rx, -ry, +rz)` in `'ZYX'`).
 */
function computeBoneMatrixRelativeToAnchor(
  boneName: string,
  anchor: AttachBoneKey,
  boneMap: Map<string, BedrockBoneDef>,
  cache: Map<string, THREE.Matrix4>,
): THREE.Matrix4 {
  const cacheKey = `${anchor}:${boneName}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const bone = boneMap.get(boneName);
  if (!bone) {
    const id = new THREE.Matrix4();
    cache.set(cacheKey, id);
    return id;
  }

  const low = bone.name.toLowerCase();
  const isAnchorBone =
    (anchor === 'rightArm' && (low === 'rightarm' || low === 'right_arm')) ||
    (anchor === 'leftArm' && (low === 'leftarm' || low === 'left_arm')) ||
    (anchor === 'head' && low === 'head');

  if (isAnchorBone) {
    // Anchor bone sits identically at the humanoid's bone origin; ignore any static rest rotation if present.
    const id = new THREE.Matrix4();
    cache.set(cacheKey, id);
    return id;
  }

  const bonePivot: Vec3Tuple = bone.pivot ?? [0, 0, 0];
  let parentMat: THREE.Matrix4;
  let parentPivot: Vec3Tuple;

  if (bone.parent && boneMap.has(bone.parent)) {
    const parentBone = boneMap.get(bone.parent)!;
    const pLow = parentBone.name.toLowerCase();
    const parentIsDifferentAnchor =
      anchor === 'body' &&
      (pLow === 'waist' || pLow === 'root' || pLow === 'body') &&
      !parentBone.rotation;

    if (parentIsDifferentAnchor && pLow === 'body') {
      parentMat = new THREE.Matrix4();
      parentPivot = parentBone.pivot ?? HUMANOID_BONE_PIVOTS[anchor];
      // Ensure non-zero body pivot (like LBT-6094's [0, 24, -3]) is honored relative to humanoid body [0, 24, 0]
      const anchorPiv = HUMANOID_BONE_PIVOTS[anchor];
      parentMat.makeTranslation(
        -(parentPivot[0] - anchorPiv[0]),
        parentPivot[1] - anchorPiv[1],
        parentPivot[2] - anchorPiv[2],
      );
    } else {
      parentMat = computeBoneMatrixRelativeToAnchor(bone.parent, anchor, boneMap, cache);
      parentPivot = parentBone.pivot ?? [0, 0, 0];
    }
  } else {
    parentMat = new THREE.Matrix4();
    parentPivot = HUMANOID_BONE_PIVOTS[anchor];
  }

  _localPos.set(
    -(bonePivot[0] - parentPivot[0]),
    bonePivot[1] - parentPivot[1],
    bonePivot[2] - parentPivot[2],
  );
  const rot = bone.rotation;
  if (rot && (Math.abs(rot[0]) > 1e-5 || Math.abs(rot[1]) > 1e-5 || Math.abs(rot[2]) > 1e-5)) {
    _localEuler.set(-rot[0] * DEG2RAD, -rot[1] * DEG2RAD, rot[2] * DEG2RAD, 'ZYX');
    _localQuat.setFromEuler(_localEuler);
  } else {
    _localQuat.identity();
  }

  const localMat = new THREE.Matrix4().compose(_localPos, _localQuat, _oneScale);
  const worldMat = new THREE.Matrix4().multiplyMatrices(parentMat, localMat);
  cache.set(cacheKey, worldMat);
  return worldMat;
}

/**
 * Appends one Bedrock cube (supporting both exact per-face UV objects with negative `uv_size`
 * and legacy box-UV arrays with optional `mirror`) into its target anchor geometry bucket.
 */
function appendBedrockCubeToBucket(
  cube: BedrockCube,
  bonePivot: Vec3Tuple,
  boneWorldMat: THREE.Matrix4,
  texW: number,
  texH: number,
  actualTexW: number,
  actualTexH: number,
  bucket: GeometryBucket,
  boneMirror = false,
): void {
  const inf = cube.inflate ?? 0;
  const insetU = 0.14 / Math.max(64, actualTexW);
  const insetV = 0.14 / Math.max(64, actualTexH);

  const [ox, oy, oz] = cube.origin;
  const [sx, sy, sz] = cube.size;
  const zeroX = Math.abs(sx) < 1e-5;
  const zeroY = Math.abs(sy) < 1e-5;
  const zeroZ = Math.abs(sz) < 1e-5;

  // Handle tiny negative sizes cleanly without inverted extents
  const minBx = Math.min(ox, ox + sx);
  const maxBx = Math.max(ox, ox + sx);
  const minBy = Math.min(oy, oy + sy);
  const maxBy = Math.max(oy, oy + sy);
  const minBz = Math.min(oz, oz + sz);
  const maxBz = Math.max(oz, oz + sz);

  const x0 = -(maxBx + inf - bonePivot[0]);
  const x1 = -(minBx - inf - bonePivot[0]);
  const y0 = minBy - inf - bonePivot[1];
  const y1 = maxBy + inf - bonePivot[1];
  const z0 = minBz - inf - bonePivot[2];
  const z1 = maxBz + inf - bonePivot[2];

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
    _cubeEuler.set(
      -cube.rotation[0] * DEG2RAD,
      -cube.rotation[1] * DEG2RAD,
      cube.rotation[2] * DEG2RAD,
      'ZYX',
    );
    _cubeQuat.setFromEuler(_cubeEuler);
  }

  _normalMat.getNormalMatrix(boneWorldMat);

  const isBoxUv = Array.isArray(cube.uv);
  const mirror = Boolean(cube.mirror ?? boneMirror);

  const getPerFaceUv = (face: FaceKey): [number, number, number, number] | null => {
    if (isBoxUv) return null;
    const uvMap = cube.uv as Partial<Record<FaceKey, BedrockFaceUv>>;
    // Avoid emitting duplicate opposite faces on 0-thickness per-face UV planes (prevents DoubleSide Z-fighting)
    if (zeroZ && face === 'south' && uvMap.north) return null;
    if (zeroX && face === 'west' && uvMap.east) return null;
    if (zeroY && face === 'down' && uvMap.up) return null;
    const fd = uvMap?.[face];
    if (!fd) return null;
    const [u, v] = fd.uv;
    const [du, dv] = fd.uv_size ?? [0, 0];
    // Skip zero-area UV faces (e.g. edges of 0-thickness planes/rails)
    if (Math.abs(du) < 1e-6 || Math.abs(dv) < 1e-6) return null;
    let u0 = u / texW;
    let u1 = (u + du) / texW;
    let v0 = 1 - v / texH;
    let v1 = 1 - (v + dv) / texH;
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

  const getBoxFaceUv = (face: FaceKey): [number, number, number, number] | null => {
    if (!isBoxUv) return null;
    const [u, v] = cube.uv as [number, number];
    const w = Math.abs(sx);
    const h = Math.abs(sy);
    const d = Math.abs(sz);
    // Avoid emitting duplicate opposite faces on 0-thickness box-UV planes
    if (d < 1e-6 && face === 'south') return null;
    if (w < 1e-6 && face === 'west') return null;
    if (h < 1e-6 && face === 'down') return null;
    let pu = 0;
    let pv = 0;
    let pw = 0;
    let ph = 0;
    if (face === 'north') {
      pu = u + d;
      pv = v + d;
      pw = w;
      ph = h;
    } else if (face === 'south') {
      pu = u + 2 * d + w;
      pv = v + d;
      pw = w;
      ph = h;
    } else if (face === 'east') {
      pu = mirror ? u + d + w : u;
      pv = v + d;
      pw = d;
      ph = h;
    } else if (face === 'west') {
      pu = mirror ? u : u + d + w;
      pv = v + d;
      pw = d;
      ph = h;
    } else if (face === 'up') {
      pu = u + d;
      pv = v;
      pw = w;
      ph = d;
    } else {
      pu = u + d + w;
      pv = v;
      pw = w;
      ph = d;
    }
    if (pw < 1e-6 || ph < 1e-6) return null;
    let u0 = pu / texW;
    let u1 = (pu + pw) / texW;
    if (mirror && (face === 'north' || face === 'south' || face === 'up' || face === 'down')) {
      const tmp = u0;
      u0 = u1;
      u1 = tmp;
    }
    let v0 = 1 - pv / texH;
    let v1 = 1 - (pv + ph) / texH;
    const uMid = (u0 + u1) * 0.5;
    const vMid = (v0 + v1) * 0.5;
    const uHalf = Math.abs(u1 - u0) * 0.5;
    const vHalf = Math.abs(v1 - v0) * 0.5;
    if (uHalf > 1e-6) {
      const su = Math.min(insetU, uHalf * 0.25);
      u0 += u0 < uMid ? su : -su;
      u1 += u1 < uMid ? su : -su;
    }
    if (vHalf > 1e-6) {
      const sv = Math.min(insetV, vHalf * 0.25);
      v0 += v0 < vMid ? sv : -sv;
      v1 += v1 < vMid ? sv : -sv;
    }
    return [u0, v0, u1, v1];
  };

  const getUv = (face: FaceKey) => (isBoxUv ? getBoxFaceUv(face) : getPerFaceUv(face));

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
    // Transform normal by cube rotation, then bone world matrix
    _norm.set(n[0], n[1], n[2]);
    if (hasRot) _norm.applyQuaternion(_cubeQuat);
    _norm.applyMatrix3(_normalMat).normalize();
    const nx = _norm.x;
    const ny = _norm.y;
    const nz = _norm.z;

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
      _vert.set(corners[i][0], corners[i][1], corners[i][2]);
      if (hasRot) {
        _vert.set(_vert.x - pivX, _vert.y - pivY, _vert.z - pivZ).applyQuaternion(_cubeQuat);
        _vert.x += pivX;
        _vert.y += pivY;
        _vert.z += pivZ;
      }
      _vert.applyMatrix4(boneWorldMat);
      const wx = _vert.x;
      const wy = _vert.y;
      const wz = _vert.z;
      rCorners[i] = [wx, wy, wz];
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

    // Separate coplanar overlapping armor straps/plates along their outward normal (matches weapon loader Z-fighting guard)
    let nudge = 0;
    const placedFaces = bucket.placedFaces;
    const planeD = nx * cx + ny * cy + nz * cz;
    const step = 0.01;
    const minSep = 0.007;
    const matchingDs: number[] = [];
    for (let fi = 0; fi < placedFaces.length; fi++) {
      const pf = placedFaces[fi];
      const dot = nx * pf.nx + ny * pf.ny + nz * pf.nz;
      if (Math.abs(dot) < 0.995) continue;
      const refD = dot >= 0 ? pf.d : -pf.d;
      if (Math.abs(planeD - refD) > 0.16) continue;
      const eps = 0.015;
      if (maxX < pf.minX - eps || pf.maxX < minX - eps) continue;
      if (maxY < pf.minY - eps || pf.maxY < minY - eps) continue;
      if (maxZ < pf.minZ - eps || pf.maxZ < minZ - eps) continue;
      const oxOverlap = Math.min(maxX, pf.maxX) - Math.max(minX, pf.minX);
      const oyOverlap = Math.min(maxY, pf.maxY) - Math.max(minY, pf.minY);
      const ozOverlap = Math.min(maxZ, pf.maxZ) - Math.max(minZ, pf.minZ);
      const axes =
        (oxOverlap > 0.005 ? 1 : 0) +
        (oyOverlap > 0.005 ? 1 : 0) +
        (ozOverlap > 0.005 ? 1 : 0);
      if (axes >= 2) {
        matchingDs.push(refD);
      }
    }

    if (matchingDs.length > 0) {
      let bestK = 0;
      let bestDist = -1;
      for (let k = 0; k <= 32; k++) {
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

    const offX = nx * nudge;
    const offY = ny * nudge;
    const offZ = nz * nudge;

    placedFaces.push({
      nx,
      ny,
      nz,
      d: planeD + nudge,
      minX: minX + offX,
      maxX: maxX + offX,
      minY: minY + offY,
      maxY: maxY + offY,
      minZ: minZ + offZ,
      maxZ: maxZ + offZ,
    });

    const qIndices = [0, 1, 2, 0, 2, 3];
    const tcs: [number, number][] = [t0, t1, t2, t0, t2, t3];
    for (let i = 0; i < 6; i++) {
      const rv = rCorners[qIndices[i]];
      bucket.positions.push(rv[0] + offX, rv[1] + offY, rv[2] + offZ);
      bucket.normals.push(nx, ny, nz);
      bucket.uvs.push(tcs[i][0], tcs[i][1]);
    }
  };

  // north (-Z, front)
  {
    const f = getUv('north');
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
  // south (+Z, back)
  {
    const f = getUv('south');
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
  // east (mirrored +X corresponds to Bedrock -X)
  {
    const f = getUv('east');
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
  // west (mirrored -X corresponds to Bedrock +X)
  {
    const f = getUv('west');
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
    const f = getUv('up');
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
    const f = getUv('down');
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
}

async function loadGearAsset(
  slot: 'armor' | 'helmet',
  id: string,
): Promise<CachedGearAsset | null> {
  if (!id || id === 'none') return null;
  const spec =
    slot === 'armor'
      ? getArmorVestSpec(id as ArmorVestId)
      : getArmorHelmetSpec(id as ArmorHelmetId);
  if (!spec.geoUrl || !spec.texUrl) return null;

  const cacheKey = `${slot}:${id}`;
  const existing = gearCache.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<CachedGearAsset | null> => {
    try {
      const [geoRes, texture] = await Promise.all([
        fetch(spec.geoUrl!).then(async (r) => {
          if (!r.ok) throw new Error(`Failed to fetch gear geo: ${spec.geoUrl}`);
          const ct = r.headers.get('content-type') || '';
          if (ct.includes('text/html')) {
            throw new Error(`Gear asset missing (HTML fallback): ${spec.geoUrl}`);
          }
          const text = await r.text();
          if (!text.trim().startsWith('{')) {
            throw new Error(`Invalid gear JSON: ${spec.geoUrl}`);
          }
          return JSON.parse(text) as BedrockGeoFile;
        }),
        loadCrispBedrockTexture(spec.texUrl!),
      ]);

      const geoDef = geoRes?.['minecraft:geometry']?.[0];
      if (!geoDef) return null;

      const texW = geoDef.description.texture_width || 64;
      const texH = geoDef.description.texture_height || 64;
      const img = texture.image as { width?: number; height?: number } | undefined;
      const actualTexW = img?.width || texW;
      const actualTexH = img?.height || texH;

      const boneMap = new Map<string, BedrockBoneDef>();
      for (const bone of geoDef.bones) {
        boneMap.set(bone.name, bone);
      }

      const matrixCache = new Map<string, THREE.Matrix4>();
      const buckets: Partial<Record<AttachBoneKey, GeometryBucket>> = {};

      for (const bone of geoDef.bones) {
        if (!bone.cubes || bone.cubes.length === 0) continue;
        const lowerName = bone.name.toLowerCase();
        if (slot === 'armor' && (lowerName.includes('strap') || lowerName.includes('tali') || lowerName.includes('harness') || lowerName.includes('cable'))) {
          continue;
        }
        const anchor = resolveAttachBone(bone.name, slot, boneMap);
        let boneWorldMat = computeBoneMatrixRelativeToAnchor(
          bone.name,
          anchor,
          boneMap,
          matrixCache,
        );
        // Keep LBT-6094 tall rear radio antenna clear of the rotating head corner diagonal
        const isRearAntenna = slot === 'armor' && lowerName === 'antena';
        if (isRearAntenna) {
          boneWorldMat = boneWorldMat.clone().premultiply(
            new THREE.Matrix4().makeTranslation(-0.55, 0, 0.55),
          );
        }
        const bonePivot: Vec3Tuple = bone.pivot ?? [0, 0, 0];
        const bucket = getBucket(buckets, anchor);
        const startVertIdx = bucket.positions.length;

        for (const cube of bone.cubes) {
          appendBedrockCubeToBucket(
            cube,
            bonePivot,
            boneWorldMat,
            texW,
            texH,
            actualTexW,
            actualTexH,
            bucket,
            Boolean(bone.mirror),
          );
        }

        // Prevent vest shoulder straps & high collars from penetrating upward into the solid head (y > 0)
        // and tuck in any protruding shoulder strap vertices so they hug the body tightly
        if (slot === 'armor' && anchor === 'body' && !isRearAntenna) {
          const pos = bucket.positions;
          const headSweepSq = 5.75 * 5.75;
          for (let i = startVertIdx; i < pos.length; i += 3) {
            const vx = pos[i];
            const vy = pos[i + 1];
            const vz = pos[i + 2];
            if (vy > -0.06 && vx * vx + vz * vz < headSweepSq) {
              pos[i + 1] = -0.06 + (vy + 0.06) * 0.01;
            }
            if (vy > 3.5 && Math.abs(vx) > 3.0) {
              pos[i] *= 0.90;
              pos[i + 2] *= 0.90;
            }
          }
        }
      }

      // Give helmets clean outward clearance around the 8x8x8 head box ([-4..4, 0..8, -4..4])
      // to eliminate coplanar Z-fighting and chin-strap clipping with zero visible distortion.
      if (slot === 'helmet' && buckets.head) {
        const pos = buckets.head.positions;
        for (let i = 0; i < pos.length; i += 3) {
          pos[i] *= 1.045;
          pos[i + 1] *= 1.02;
          pos[i + 2] *= 1.045;
        }
      }

      const geometries: Partial<Record<AttachBoneKey, THREE.BufferGeometry>> = {};
      (Object.keys(buckets) as AttachBoneKey[]).forEach((key) => {
        const b = buckets[key]!;
        if (b.positions.length === 0) return;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(b.normals, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uvs, 2));
        g.computeBoundingBox();
        g.computeBoundingSphere();
        geometries[key] = g;
      });

      const material = new THREE.MeshStandardMaterial({
        map: texture,
        alphaTest: 0.5,
        transparent: false,
        side: THREE.DoubleSide,
        roughness: 0.78,
        metalness: 0.14,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });

      const builtAsset: CachedGearAsset = {
        id,
        slot,
        geometries,
        material,
        texture,
      };
      resolvedGearCache.set(cacheKey, builtAsset);
      return builtAsset;
    } catch {
      gearCache.delete(cacheKey);
      return null;
    }
  })();

  gearCache.set(cacheKey, task);
  return task;
}

export function preloadArmorAssets(gear: Partial<EquippedArmorGear>): void {
  if (gear.armor && gear.armor !== 'none') {
    void loadGearAsset('armor', gear.armor);
  }
  if (gear.helmet && gear.helmet !== 'none') {
    void loadGearAsset('helmet', gear.helmet);
  }
}

export function preloadAllArmorAssets(): void {
  for (const v of ARMOR_VESTS) {
    if (v.id !== 'none') void loadGearAsset('armor', v.id);
  }
  for (const h of ARMOR_HELMETS) {
    if (h.id !== 'none') void loadGearAsset('helmet', h.id);
  }
}

export interface StandaloneGearRig {
  root: THREE.Group;
  dispose: () => void;
}

/**
 * Loads a standalone armor vest or helmet group (assembled in exact humanoid pixel coordinates)
 * for 3D Loadout icon previews.
 */
export async function loadStandaloneGearRig(
  slot: 'armor' | 'helmet',
  id: ArmorVestId | ArmorHelmetId,
): Promise<StandaloneGearRig | null> {
  const asset = await loadGearAsset(slot, id);
  if (!asset) return null;

  const root = new THREE.Group();
  root.name = `gear_preview_${slot}_${id}`;

  (Object.keys(asset.geometries) as AttachBoneKey[]).forEach((boneKey) => {
    const g = asset.geometries[boneKey];
    if (!g) return;
    const mesh = new THREE.Mesh(g, asset.material);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    // Place each bone group at its exact humanoid pivot so shoulder pads sit flush on preview too
    const piv = HUMANOID_BONE_PIVOTS[boneKey];
    mesh.position.set(-piv[0], piv[1], piv[2]);
    root.add(mesh);
  });

  // Shared cached geometries/materials must NOT be disposed per preview
  return {
    root,
    dispose: () => {
      root.clear();
    },
  };
}

export interface DetachedHelmetDrop {
  pivot: THREE.Group;
  worldPos: THREE.Vector3;
  worldQuat: THREE.Quaternion;
  halfExtents: THREE.Vector3;
  contactPoints: THREE.Vector3[];
  helmetId: ArmorHelmetId;
  dispose: () => void;
}

const HELMET_SAMPLE_DIRS: ReadonlyArray<[number, number, number]> = (() => {
  const dirs: Array<[number, number, number]> = [];
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        if (x === 0 && y === 0 && z === 0) continue;
        const len = Math.hypot(x, y, z);
        dirs.push([x / len, y / len, z / len]);
      }
    }
  }
  return dirs;
})();

export interface ArmorAttachHandle {
  detachHelmet: () => DetachedHelmetDrop | null;
  isHelmetDetached: () => boolean;
  dispose: () => void;
}

/**
 * Attaches the exact Bedrock armor vest (including arm shoulder pauldrons) and/or tactical helmet
 * directly to a MinecraftHumanoidRig's bones with zero offset.
 */
export function attachArmorToHumanoid(
  humanoid: MinecraftHumanoidRig,
  gear: Partial<EquippedArmorGear>,
  options: {
    castShadow?: boolean;
    receiveShadow?: boolean;
    onMounted?: (slot: 'armor' | 'helmet', id: string) => void;
  } = {},
): ArmorAttachHandle {
  const { castShadow = true, receiveShadow = false, onMounted } = options;
  let disposed = false;
  let hidHat = false;
  let helmetDetached = false;
  let mountedHelmetId: ArmorHelmetId = (gear.helmet as ArmorHelmetId) ?? 'none';
  const mounted: Array<{ parent: THREE.Object3D; mesh: THREE.Mesh; slot: 'armor' | 'helmet' }> = [];

  const mountAsset = (asset: CachedGearAsset | null) => {
    if (!asset || disposed) return;
    if (asset.slot === 'helmet' && helmetDetached) return;
    const targetMap: Record<AttachBoneKey, THREE.Group> = {
      body: humanoid.body,
      head: humanoid.head,
      rightArm: humanoid.rightArm,
      leftArm: humanoid.leftArm,
    };

    let mountedCount = 0;
    (Object.keys(asset.geometries) as AttachBoneKey[]).forEach((boneKey) => {
      const geo = asset.geometries[boneKey];
      if (!geo) return;
      const parent = targetMap[boneKey];
      const mesh = new THREE.Mesh(geo, asset.material);
      mesh.name = `armor_${asset.slot}_${asset.id}_${boneKey}`;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      // Zero offset: vertices are already built directly in parent bone's exact pivot coordinates
      parent.add(mesh);
      mounted.push({ parent, mesh, slot: asset.slot });
      mountedCount++;
    });

    if (mountedCount > 0) {
      if (asset.slot === 'helmet') {
        humanoid.hat.visible = false;
        hidHat = true;
        mountedHelmetId = asset.id as ArmorHelmetId;
      }
      onMounted?.(asset.slot, asset.id);
    }
  };

  const mountSlot = (slot: 'armor' | 'helmet', id: string | undefined) => {
    if (!id || id === 'none') return;
    if (slot === 'helmet' && helmetDetached) return;
    const syncAsset = resolvedGearCache.get(`${slot}:${id}`);
    if (syncAsset) {
      mountAsset(syncAsset);
    } else {
      void loadGearAsset(slot, id).then(mountAsset);
    }
  };

  mountSlot('armor', gear.armor);
  mountSlot('helmet', gear.helmet);

  const detachHelmet = (): DetachedHelmetDrop | null => {
    if (helmetDetached || disposed) return null;
    helmetDetached = true;

    const helmetItems = mounted.filter((item) => item.slot === 'helmet');
    if (hidHat) {
      humanoid.hat.visible = true;
      hidHat = false;
    }
    if (helmetItems.length === 0) return null;

    humanoid.head.updateWorldMatrix(true, false);
    const worldQuat = new THREE.Quaternion();
    const worldScale = new THREE.Vector3();
    humanoid.head.getWorldQuaternion(worldQuat);
    humanoid.head.getWorldScale(worldScale);

    // Measure exact local bounding box of this helmet model so pivot sits at its true geometric center
    // and collision half-extents match visors/NVG/earmuffs without ever sinking into blocks
    const localBox = new THREE.Box3();
    for (const item of helmetItems) {
      item.mesh.geometry.computeBoundingBox();
      if (item.mesh.geometry.boundingBox) {
        localBox.union(item.mesh.geometry.boundingBox);
      }
    }
    const localCenter = new THREE.Vector3(0, 4, 0);
    const localSize = new THREE.Vector3(8, 8, 8);
    if (!localBox.isEmpty()) {
      localBox.getCenter(localCenter);
      localBox.getSize(localSize);
    }

    // Subtle realistic center-of-mass bias per helmet shape
    // (front-heavy NVG on Ops-Core, low heavy steel rim on Maska-1 Killa, slightly forward visor on Cap Black)
    if (mountedHelmetId === 'ocf_gpnvg18') {
      localCenter.z -= localSize.z * 0.08;
      localCenter.y -= localSize.y * 0.05;
    } else if (mountedHelmetId === 'maska1_killa') {
      localCenter.y -= localSize.y * 0.1;
      localCenter.z -= localSize.z * 0.04;
    } else if (mountedHelmetId === 'cap_black') {
      localCenter.y -= localSize.y * 0.08;
    }

    // Sample 26 real directional extreme vertices from the actual helmet geometry (in centered world meters)
    // so the helmet collides, bounces, tips, and rests flush on its real brim/visor/NVG/earmuffs/crown
    const sx = Math.abs(worldScale.x);
    const sy = Math.abs(worldScale.y);
    const sz = Math.abs(worldScale.z);
    const bestDots = new Float32Array(HELMET_SAMPLE_DIRS.length).fill(-Infinity);
    const bestVerts: Array<[number, number, number]> = HELMET_SAMPLE_DIRS.map(() => [0, 0, 0]);
    for (const item of helmetItems) {
      const posAttr = item.mesh.geometry.getAttribute('position');
      if (!posAttr) continue;
      for (let vi = 0; vi < posAttr.count; vi++) {
        const lx = (posAttr.getX(vi) - localCenter.x) * sx;
        const ly = (posAttr.getY(vi) - localCenter.y) * sy;
        const lz = (posAttr.getZ(vi) - localCenter.z) * sz;
        for (let di = 0; di < HELMET_SAMPLE_DIRS.length; di++) {
          const d = HELMET_SAMPLE_DIRS[di];
          const dot = lx * d[0] + ly * d[1] + lz * d[2];
          if (dot > bestDots[di]) {
            bestDots[di] = dot;
            bestVerts[di][0] = lx;
            bestVerts[di][1] = ly;
            bestVerts[di][2] = lz;
          }
        }
      }
    }

    // Deduplicate near-coincident surface points so solver contacts remain crisp and fast
    const contactPoints: THREE.Vector3[] = [];
    for (let di = 0; di < bestVerts.length; di++) {
      if (bestDots[di] === -Infinity) continue;
      const v = bestVerts[di];
      let dup = false;
      for (let ci = 0; ci < contactPoints.length; ci++) {
        const p = contactPoints[ci];
        const dx = p.x - v[0];
        const dy = p.y - v[1];
        const dz = p.z - v[2];
        if (dx * dx + dy * dy + dz * dz < 0.038 * 0.038) {
          dup = true;
          break;
        }
      }
      if (!dup) {
        contactPoints.push(new THREE.Vector3(v[0], v[1], v[2]));
      }
    }

    // Fallback to centered box corners if attribute was missing
    let maxAbsX = 0.16;
    let maxAbsY = 0.14;
    let maxAbsZ = 0.16;
    for (let i = 0; i < contactPoints.length; i++) {
      const p = contactPoints[i];
      if (Math.abs(p.x) > maxAbsX) maxAbsX = Math.abs(p.x);
      if (Math.abs(p.y) > maxAbsY) maxAbsY = Math.abs(p.y);
      if (Math.abs(p.z) > maxAbsZ) maxAbsZ = Math.abs(p.z);
    }

    const worldPos = localCenter.clone().applyMatrix4(humanoid.head.matrixWorld);
    const halfExtents = new THREE.Vector3(
      Math.max(0.16, maxAbsX),
      Math.max(0.14, maxAbsY),
      Math.max(0.16, maxAbsZ),
    );

    const pivot = new THREE.Group();
    pivot.name = 'dropped_helmet_pivot';
    pivot.position.copy(worldPos);
    pivot.quaternion.copy(worldQuat);
    pivot.scale.copy(worldScale);

    const centerOffset = new THREE.Group();
    centerOffset.position.set(-localCenter.x, -localCenter.y, -localCenter.z);
    pivot.add(centerOffset);

    for (let i = mounted.length - 1; i >= 0; i--) {
      const item = mounted[i];
      if (item.slot !== 'helmet') continue;
      item.parent.remove(item.mesh);
      item.mesh.castShadow = true;
      centerOffset.add(item.mesh);
      mounted.splice(i, 1);
    }

    return {
      pivot,
      worldPos,
      worldQuat,
      halfExtents,
      contactPoints,
      helmetId: mountedHelmetId,
      dispose: () => {
        // Geometries and materials are shared in gear cache; only clear detached group hierarchy
        centerOffset.clear();
        pivot.clear();
      },
    };
  };

  return {
    detachHelmet,
    isHelmetDetached: () => helmetDetached,
    dispose: () => {
      disposed = true;
      if (hidHat) {
        humanoid.hat.visible = true;
        hidHat = false;
      }
      for (const item of mounted) {
        item.parent.remove(item.mesh);
      }
      mounted.length = 0;
    },
  };
}
