import * as THREE from 'three';
import type { SkinSpec } from '../types/blockForce';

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
): THREE.BufferGeometry {
  const [ox, oy, oz] = cube.origin;
  const [sx, sy, sz] = cube.size;
  const inf = cube.inflate ?? 0;
  const [u, v] = cube.uv;

  // Mirror X to convert Bedrock coords (-Z forward, -X player right) into Three.js right-handed coords
  // In mirrored Three.js coords: -Z is front, +X is player right, -X is player left, +Y is up.
  const x0 = -(ox + sx + inf - bonePivot[0]);
  const x1 = -(ox - inf - bonePivot[0]);
  const y0 = oy - inf - bonePivot[1];
  const y1 = oy + sy + inf - bonePivot[1];
  const z0 = oz - inf - bonePivot[2];
  const z1 = oz + sz + inf - bonePivot[2];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const uvRect = (px: number, py: number, pw: number, ph: number): [number, number, number, number] => {
    const u0 = px / texW;
    const u1 = (px + pw) / texW;
    // Three.js flipY=true: v=0 is bottom of PNG; Bedrock skin UV starts at top-left
    const vTop = 1 - py / texH;
    const vBot = 1 - (py + ph) / texH;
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
  // Bottom (-Y)
  {
    const [u0, vBot, u1, vTop] = uvRect(u + sz + sx, v, sx, sz);
    pushQuad(
      [x1, y0, z1],
      [x0, y0, z1],
      [x0, y0, z0],
      [x1, y0, z0],
      [0, -1, 0],
      [u0, vBot],
      [u1, vBot],
      [u1, vTop],
      [u0, vTop],
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeBoundingSphere();
  return geo;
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

/**
 * Loads the exact authentic PNG Minecraft skin texture (64x64 or 128x128) for a SkinSpec,
 * updating the texture automatically if the image finishes decoding asynchronously.
 */
export function createPlayerSkinTexture(skin: SkinSpec): THREE.CanvasTexture {
  const cached = loadedSkinImages.get(skin.textureUrl);
  if (cached) {
    const w = cached.naturalWidth || 128;
    const h = cached.naturalHeight || 128;
    const [canvas, ctx] = makeSkinCanvas(w, h);
    ctx.drawImage(cached, 0, 0, w, h);
    return finalizeSkinTexture(canvas);
  }

  // Initial 128x128 canvas while the local skin PNG decodes asynchronously
  const [canvas, ctx] = makeSkinCanvas(128, 128);
  const tex = finalizeSkinTexture(canvas);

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
    tex.needsUpdate = true;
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
  bodyMeshes: THREE.Mesh[];
  dispose: () => void;
}

/**
 * Instantiates a true Minecraft Bedrock geometry.humanoid.custom player model rig.
 * Faces -Z (forward) with +X = player right, -X = player left, +Y = up, feet grounded flush at y=0.
 */
export function createMinecraftHumanoid(
  skinTexture: THREE.Texture,
  options: { castShadow?: boolean; receiveShadow?: boolean; scaleMultiplier?: number } = {},
): MinecraftHumanoidRig {
  const { castShadow = true, receiveShadow = true, scaleMultiplier = 1 } = options;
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

  const geometries: THREE.BufferGeometry[] = [];
  const bodyMeshes: THREE.Mesh[] = [];
  const boneGroups = new Map<string, THREE.Group>();
  const rawPivots = new Map<string, Vec3Tuple>();

  for (const b of geo.bones) {
    rawPivots.set(b.name, b.pivot);
  }

  for (const b of geo.bones) {
    const group = new THREE.Group();
    group.name = b.name;
    const parentPivot = b.parent ? (rawPivots.get(b.parent) ?? [0, 0, 0]) : [0, 0, 0];
    group.position.set(
      -(b.pivot[0] - parentPivot[0]),
      b.pivot[1] - parentPivot[1],
      b.pivot[2] - parentPivot[2],
    );

    if (b.cubes) {
      for (const cube of b.cubes) {
        const g = buildBoxUvCubeGeometry(cube, b.pivot, texW, texH);
        geometries.push(g);
        const mesh = new THREE.Mesh(g, material);
        mesh.castShadow = castShadow;
        mesh.receiveShadow = receiveShadow;
        group.add(mesh);
        bodyMeshes.push(mesh);
      }
    }

    boneGroups.set(b.name, group);
  }

  for (const b of geo.bones) {
    if (b.parent && boneGroups.has(b.parent)) {
      boneGroups.get(b.parent)!.add(boneGroups.get(b.name)!);
    }
  }

  const root = boneGroups.get('root')!;
  root.scale.setScalar(PLAYER_PIXEL_SCALE * scaleMultiplier);

  return {
    root,
    waist: boneGroups.get('waist')!,
    body: boneGroups.get('body')!,
    head: boneGroups.get('head')!,
    hat: boneGroups.get('hat')!,
    rightArm: boneGroups.get('rightArm')!,
    rightItem: boneGroups.get('rightItem')!,
    leftArm: boneGroups.get('leftArm')!,
    rightLeg: boneGroups.get('rightLeg')!,
    leftLeg: boneGroups.get('leftLeg')!,
    bodyMeshes,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      material.dispose();
    },
  };
}
