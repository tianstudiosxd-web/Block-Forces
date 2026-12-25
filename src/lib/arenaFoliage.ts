import * as THREE from 'three';
import type { ArenaCollider } from './blockForceScene';
import { ensureRealTexLoaded, tryDrawRealTex } from './mcRealTextures';
import { HollowVoxelGridBuilder } from './voxelMeshBuilder';

export interface ArenaNatureBuild {
  group: THREE.Group;
  colliders: ArenaCollider[];
  update: (timeSec: number, playerFootPos?: THREE.Vector3) => void;
  dispose: () => void;
}

function hash2(x: number, y: number, seed = 1337): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, z: number, seed = 41): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const n00 = hash2(ix, iz, seed);
  const n10 = hash2(ix + 1, iz, seed);
  const n01 = hash2(ix, iz + 1, seed);
  const n11 = hash2(ix + 1, iz + 1, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sz;
}

function snapBinaryAlpha(canvas: HTMLCanvasElement, threshold = 110) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i + 3] = d[i + 3] >= threshold ? 255 : 0;
  }
  ctx.putImageData(img, 0, 0);
}

function createGrassTuftTexture(isTall: boolean, maxAnisotropy: number): THREE.CanvasTexture {
  const w = 64;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const bladeSpecs = isTall
    ? [
        { x0: 14, tipX: 6, tipY: 9, w: 6.2, tone: -0.12 },
        { x0: 26, tipX: 23, tipY: 3, w: 6.8, tone: 0.24 },
        { x0: 38, tipX: 43, tipY: 6, w: 6.4, tone: 0.12 },
        { x0: 50, tipX: 58, tipY: 14, w: 5.8, tone: -0.04 },
      ]
    : [
        { x0: 10, tipX: 4, tipY: 22, w: 7.4, tone: -0.15 },
        { x0: 21, tipX: 16, tipY: 10, w: 7.8, tone: 0.14 },
        { x0: 32, tipX: 33, tipY: 7, w: 8.2, tone: 0.28 },
        { x0: 44, tipX: 49, tipY: 13, w: 7.6, tone: 0.06 },
        { x0: 54, tipX: 60, tipY: 24, w: 7.0, tone: -0.1 },
      ];

  for (const b of bladeSpecs) {
    const grad = ctx.createLinearGradient(b.x0, h, b.tipX, b.tipY);
    const r0 = Math.round(34 + b.tone * 14);
    const g0 = Math.round(68 + b.tone * 18);
    const b0 = Math.round(18 + b.tone * 6);
    const r1 = Math.round(118 + b.tone * 28);
    const g1 = Math.round(176 + b.tone * 24);
    const b1 = Math.round(56 + b.tone * 14);

    grad.addColorStop(0, `rgb(${r0}, ${g0}, ${b0})`);
    grad.addColorStop(0.55, `rgb(${Math.round((r0 + r1) * 0.5)}, ${Math.round((g0 + g1) * 0.5)}, ${Math.round((b0 + b1) * 0.5)})`);
    grad.addColorStop(1, `rgb(${r1}, ${g1}, ${b1})`);

    const midX = (b.x0 + b.tipX) * 0.5 + (b.tipX - b.x0) * 0.12;
    const midY = (h + b.tipY) * 0.5;
    ctx.beginPath();
    ctx.moveTo(b.x0 - b.w * 0.5, h);
    ctx.quadraticCurveTo(midX - b.w * 0.24, midY, b.tipX, b.tipY);
    ctx.quadraticCurveTo(midX + b.w * 0.24, midY, b.x0 + b.w * 0.5, h);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
  }

  snapBinaryAlpha(canvas, 108);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createGrassClumpGeometry(
  width: number,
  height: number,
  vSegments: number,
  bladeCount: number,
  bendForward: number,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const hNormAttr: number[] = [];
  const idx: number[] = [];

  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let b = 0; b < bladeCount; b++) {
    const yaw = (b / bladeCount) * Math.PI + (b % 2 === 0 ? 0.14 : -0.11);
    const offsetX = Math.cos(yaw * 2.1) * width * 0.14;
    const offsetZ = Math.sin(yaw * 2.1) * width * 0.14;
    const bladeHeightScale = 0.86 + ((b * 37) % 10) * 0.025;
    e.set((b % 2 === 0 ? 1 : -1) * 0.09, yaw, 0, 'YXZ');
    q.setFromEuler(e);

    const baseVert = pos.length / 3;
    for (let iy = 0; iy <= vSegments; iy++) {
      const ty = iy / vSegments;
      const archZ = bendForward * ty * ty;
      const shade = 0.56 + 0.44 * Math.pow(ty, 0.72);
      const y = ty * height * bladeHeightScale;
      for (let ix = 0; ix <= 1; ix++) {
        const tx = ix;
        const x = (tx - 0.5) * width;
        v.set(x, y, archZ).applyQuaternion(q);
        pos.push(v.x + offsetX, v.y, v.z + offsetZ);
        n.set(0, 0.72, 0.68).applyQuaternion(q).normalize();
        norm.push(n.x, n.y, n.z);
        uv.push(tx, ty);
        col.push(shade, shade, shade);
        hNormAttr.push(ty);
      }
    }

    for (let iy = 0; iy < vSegments; iy++) {
      const a = baseVert + iy * 2;
      const bV = a + 1;
      const c = a + 2;
      const d = c + 1;
      idx.push(a, bV, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aHeightNorm', new THREE.Float32BufferAttribute(hNormAttr, 1));
  geo.setIndex(idx);
  return geo;
}

export function createArenaNatureLayer(options: {
  colliders: ArenaCollider[];
  maxAnisotropy: number;
  arenaHalf?: number;
  excludeZones?: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
}): ArenaNatureBuild {
  const { colliders, maxAnisotropy, arenaHalf = 40, excludeZones = [] } = options;
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  const TRAIL_COUNT = 6;
  const trailPositions: THREE.Vector3[] = [];
  for (let i = 0; i < TRAIL_COUNT; i++) {
    trailPositions.push(new THREE.Vector3(0, 999, 0));
  }
  const trailStrengths: number[] = [1.0, 0.84, 0.66, 0.48, 0.30, 0.16];

  const grassUniforms = {
    uWindTime: { value: 0 },
    uPlayerVel: { value: new THREE.Vector2(0, 0) },
    uTrailPos: { value: trailPositions },
    uTrailStrength: { value: trailStrengths },
  };

  const shortGrassTex = createGrassTuftTexture(false, maxAnisotropy);
  const tallGrassTex = createGrassTuftTexture(true, maxAnisotropy);
  texs.push(shortGrassTex, tallGrassTex);

  const applyGrassWindShader = (mat: THREE.MeshLambertMaterial, swayAmp: number, bendMax: number) => {
    mat.customProgramCacheKey = () => `bf-grass-wind-phys-${swayAmp.toFixed(2)}-${bendMax.toFixed(2)}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = grassUniforms.uWindTime;
      shader.uniforms.uPlayerVel = grassUniforms.uPlayerVel;
      shader.uniforms.uTrailPos = grassUniforms.uTrailPos;
      shader.uniforms.uTrailStrength = grassUniforms.uTrailStrength;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
            #include <common>
            uniform float uWindTime;
            uniform vec2 uPlayerVel;
            uniform vec3 uTrailPos[${TRAIL_COUNT}];
            uniform float uTrailStrength[${TRAIL_COUNT}];
            attribute float aHeightNorm;
          `,
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
            #include <begin_vertex>
            vec2 wp = vec2(0.0);
            vec3 c0 = vec3(1.0, 0.0, 0.0);
            vec3 c1 = vec3(0.0, 1.0, 0.0);
            vec3 c2 = vec3(0.0, 0.0, 1.0);
            #ifdef USE_INSTANCING
              c0 = instanceMatrix[0].xyz;
              c1 = instanceMatrix[1].xyz;
              c2 = instanceMatrix[2].xyz;
              wp = instanceMatrix[3].xz;
            #endif

            float hClamped = clamp(aHeightNorm, 0.0, 1.0);
            float flex = hClamped > 0.0 ? pow(hClamped, 1.55) : 0.0;

            // Uniform world-space meadow breeze
            float gustA = sin(dot(wp, vec2(0.32, 0.24)) - uWindTime * 2.0);
            float gustB = sin(dot(wp, vec2(-0.18, 0.37)) - uWindTime * 3.1 + 1.4);
            float microFlutter = sin(uWindTime * 5.2 + wp.x * 1.9 + wp.y * 1.5);
            vec2 windXZ = vec2(
              gustA * 0.60 + gustB * 0.30 + microFlutter * 0.14,
              gustA * 0.36 - gustB * 0.24
            ) * ${swayAmp.toFixed(4)} * flex;

            // Smooth radial player trample + lagged footstep trail recovery
            vec2 pushXZ = vec2(0.0);
            float maxBend = 0.0;
            float grassRadius = 1.25;
            for (int i = 0; i < ${TRAIL_COUNT}; i++) {
              vec3 tp = uTrailPos[i];
              float heightGate = 1.0 - smoothstep(0.18, 1.20, max(0.0, tp.y));
              if (heightGate <= 0.001) continue;
              vec2 diff = wp - tp.xz;
              float dist = length(diff);
              float radius = grassRadius * (0.94 + float(i) * 0.045);
              float falloff = 1.0 - smoothstep(0.10, radius, dist);
              float weight = falloff * falloff * uTrailStrength[i] * heightGate;
              if (weight > 0.001) {
                vec2 outDir = dist > 0.005 ? (diff / dist) : vec2(0.7071, 0.7071);
                // Blend radial parting outward with a touch of the player's forward stride
                float velLen = length(uPlayerVel);
                vec2 stepDir = velLen > 0.08 ? normalize(outDir + (uPlayerVel / velLen) * 0.38) : outDir;
                pushXZ += stepDir * weight;
                maxBend = max(maxBend, weight);
              }
            }

            float pushLen = length(pushXZ);
            vec2 bendXZ = pushLen > 0.001
              ? (pushXZ / pushLen) * (min(maxBend, 1.0) * ${bendMax.toFixed(4)} * flex)
              : vec2(0.0);

            // Dampen ambient wind where grass is pressed flat underfoot
            vec2 totalXZ = windXZ * (1.0 - maxBend * 0.72) + bendXZ;
            float horizDisp = length(totalXZ);
            float bladeWorldScaleY = max(length(c1), 0.0001);
            float maxDrop = max(0.0, transformed.y - 0.025) * bladeWorldScaleY;
            float dropY = min(maxDrop, horizDisp * 0.62 + maxBend * 0.18 * flex);

            vec3 worldDelta = vec3(totalXZ.x, -dropY, totalXZ.y);
            // Project world-space displacement back into this instance's rotated/scaled local space
            transformed.x += dot(worldDelta, c0) / max(dot(c0, c0), 0.0001);
            transformed.y += dot(worldDelta, c1) / max(dot(c1, c1), 0.0001);
            transformed.z += dot(worldDelta, c2) / max(dot(c2, c2), 0.0001);
          `,
        );
    };
  };

  const shortGrassMat = new THREE.MeshLambertMaterial({
    map: shortGrassTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    vertexColors: true,
    envMapIntensity: 0,
  });
  applyGrassWindShader(shortGrassMat, 0.09, 0.34);

  const tallGrassMat = new THREE.MeshLambertMaterial({
    map: tallGrassTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    vertexColors: true,
    envMapIntensity: 0,
  });
  applyGrassWindShader(tallGrassMat, 0.18, 0.56);

  mats.push(shortGrassMat, tallGrassMat);

  // Authentic Minecraft Oak Log & Leaves Materials with Real Texture Loading
  const createBlockTexture = (key: string) => {
    const size = 16;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const h = hash2(x, y, key.length * 13 + 3);
        if (key === 'oak_leaves') {
          ctx.fillStyle = h > 0.22 ? (h > 0.72 ? '#5ca331' : h > 0.45 ? '#488725' : '#376b1b') : 'rgba(0,0,0,0)';
        } else if (key === 'birch_leaves') {
          ctx.fillStyle = h > 0.22 ? (h > 0.72 ? '#7ea84c' : h > 0.45 ? '#6b943c' : '#577c2d') : 'rgba(0,0,0,0)';
        } else if (key === 'spruce_leaves') {
          ctx.fillStyle = h > 0.18 ? (h > 0.72 ? '#4d7c47' : h > 0.42 ? '#3d6838' : '#2e512b') : 'rgba(0,0,0,0)';
        } else if (key === 'moss_block') {
          const tuft = hash2(Math.floor(x / 2), Math.floor(y / 2), 151);
          ctx.fillStyle = tuft > 0.72 || h > 0.82 ? '#6d9132' : tuft < 0.24 ? '#425e22' : h > 0.45 ? '#597a2c' : '#4d6c26';
        } else if (key === 'birch_log') {
          const spot = hash2(Math.floor(x / 3), y, 193);
          const wideSpot = hash2(Math.floor(x / 4), Math.floor(y / 2), 211);
          if ((spot > 0.86 && x > 0 && x < 15) || (wideSpot > 0.92 && y % 3 === 0)) {
            ctx.fillStyle = '#3f3d38';
          } else if (spot < 0.14) {
            ctx.fillStyle = '#c2beb2';
          } else {
            ctx.fillStyle = h > 0.5 ? '#e8e4da' : '#dcd7cc';
          }
        } else if (key === 'birch_log_top') {
          const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
          ctx.fillStyle = d > 6.5 ? (h > 0.6 ? '#5e5b52' : '#d6d1c6') : d > 4.5 ? (h > 0.5 ? '#d9c49c' : '#c9b48d') : (h > 0.5 ? '#e3d0ab' : '#ceb992');
        } else if (key === 'spruce_log_side') {
          const stripe = hash2(x, Math.floor(y / 3), 59);
          ctx.fillStyle = stripe > 0.52 || h > 0.78 ? '#2f2014' : '#46301d';
        } else if (key === 'oak_log') {
          const stripe = hash2(x, Math.floor(y / 3), 31);
          ctx.fillStyle = stripe > 0.55 || h > 0.8 ? '#4d331d' : '#6b492c';
        } else {
          const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
          ctx.fillStyle = d > 6.5 ? '#4a311c' : d > 4.5 ? (h > 0.5 ? '#8f6942' : '#7d5b38') : (h > 0.5 ? '#a37b50' : '#8a643d');
        }
        ctx.fillRect(x, y, 1, 1);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.anisotropy = 1;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;

    const applyReal = () => {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, size, size);
      if (tryDrawRealTex(ctx, key)) {
        tex.needsUpdate = true;
        return true;
      }
      return false;
    };
    if (!applyReal()) {
      ensureRealTexLoaded(key, () => {
        applyReal();
      });
    }
    tex.needsUpdate = true;
    return tex;
  };

  const oakLogSideTex = createBlockTexture('oak_log');
  const oakLogTopTex = createBlockTexture('oak_log_top');
  const oakLeavesTex = createBlockTexture('oak_leaves');
  const birchLogSideTex = createBlockTexture('birch_log');
  const birchLogTopTex = createBlockTexture('birch_log_top');
  const birchLeavesTex = createBlockTexture('birch_leaves');
  const spruceLogSideTex = createBlockTexture('spruce_log_side');
  const spruceLogTopTex = createBlockTexture('spruce_log_top');
  const spruceLeavesTex = createBlockTexture('spruce_leaves');
  const mossTex = createBlockTexture('moss_block');
  texs.push(
    oakLogSideTex, oakLogTopTex, oakLeavesTex,
    birchLogSideTex, birchLogTopTex, birchLeavesTex,
    spruceLogSideTex, spruceLogTopTex, spruceLeavesTex,
    mossTex,
  );

  const makeLogMats = (sideTex: THREE.Texture, topTex: THREE.Texture) => {
    const s = new THREE.MeshLambertMaterial({ map: sideTex });
    const t = new THREE.MeshLambertMaterial({ map: topTex });
    mats.push(s, t);
    return [s, s, t, t, s, s];
  };
  const makeLeafMat = (tex: THREE.Texture) => {
    const m = new THREE.MeshLambertMaterial({
      map: tex,
      alphaTest: 0.5,
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      shadowSide: THREE.DoubleSide,
    });
    mats.push(m);
    return m;
  };

  const oakLogMats = makeLogMats(oakLogSideTex, oakLogTopTex);
  const birchLogMats = makeLogMats(birchLogSideTex, birchLogTopTex);
  const spruceLogMats = makeLogMats(spruceLogSideTex, spruceLogTopTex);
  const oakLeavesMat = makeLeafMat(oakLeavesTex);
  const birchLeavesMat = makeLeafMat(birchLeavesTex);
  const spruceLeavesMat = makeLeafMat(spruceLeavesTex);
  const mossMat = new THREE.MeshLambertMaterial({ map: mossTex });
  mats.push(mossMat);

  // Unified hollow Minecraft-style voxel builder for ALL trees & natural leafy shrubs.
  // Trunks/moss are opaque (cull internal faces & ground faces at y=0, keep faces visible behind alphaTest leaves).
  // Leaves are non-opaque (cull faces adjacent to other leaves or flush against solid trunks).
  const treeVoxelGrid = new HollowVoxelGridBuilder({ cullFloorY: 0 });

  type TreeKind = 'oak_classic' | 'oak_tall' | 'oak_wide' | 'birch' | 'spruce_pine';
  interface TreeSpec {
    x: number;
    z: number;
    kind: TreeKind;
    height?: number;
    seed: number;
  }

  const placeLeafLayer = (
    cx: number,
    y: number,
    cz: number,
    radius: number,
    mat: THREE.Material,
    trimCorners: boolean,
    seed: number,
    skipCenter = false,
  ) => {
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        if (skipCenter && dx === 0 && dz === 0) continue;
        if (trimCorners && radius >= 2 && Math.abs(dx) === radius && Math.abs(dz) === radius) {
          if (hash2(cx + dx, cz + dz + y * 5, seed) < 0.72) continue;
        }
        const x = cx + dx;
        const z = cz + dz;
        if (treeVoxelGrid.has(x, y, z)) continue;
        treeVoxelGrid.setVoxel(x, y, z, mat, {
          opaque: false,
          castShadow: true,
          receiveShadow: true,
        });
      }
    }
  };

  const buildTree = (spec: TreeSpec) => {
    const { x: bx, z: bz, kind, seed } = spec;
    let trunkH = spec.height ?? 5;
    let leafMinY = 3;
    let leafMaxY = 7;
    let canopyR = 2;

    if (kind === 'oak_classic') {
      trunkH = spec.height ?? 5;
      for (let y = 0; y < trunkH; y++) {
        treeVoxelGrid.setVoxel(bx, y, bz, oakLogMats, { opaque: true, castShadow: true, receiveShadow: true });
      }
      placeLeafLayer(bx, trunkH - 2, bz, 2, oakLeavesMat, true, seed, true);
      placeLeafLayer(bx, trunkH - 1, bz, 2, oakLeavesMat, false, seed + 3, true);
      placeLeafLayer(bx, trunkH, bz, 1, oakLeavesMat, false, seed + 7, false);
      placeLeafLayer(bx, trunkH + 1, bz, 0, oakLeavesMat, false, seed + 11, false);
      leafMinY = trunkH - 2;
      leafMaxY = trunkH + 2;
      canopyR = 2.5;
    } else if (kind === 'oak_tall') {
      trunkH = spec.height ?? 7;
      for (let y = 0; y < trunkH; y++) {
        treeVoxelGrid.setVoxel(bx, y, bz, oakLogMats, { opaque: true, castShadow: true, receiveShadow: true });
      }
      // Subtle side branch log for tall mature oak silhouette
      const bdx = hash2(bx, bz, seed) > 0.5 ? 1 : -1;
      const bdz = hash2(bz, bx, seed + 19) > 0.5 ? 0 : 1;
      treeVoxelGrid.setVoxel(bx + bdx, trunkH - 3, bz + bdz, oakLogMats, { opaque: true, castShadow: true, receiveShadow: true });
      placeLeafLayer(bx, trunkH - 3, bz, 2, oakLeavesMat, true, seed + 2, true);
      placeLeafLayer(bx, trunkH - 2, bz, 3, oakLeavesMat, true, seed + 5, true);
      placeLeafLayer(bx, trunkH - 1, bz, 2, oakLeavesMat, false, seed + 9, true);
      placeLeafLayer(bx, trunkH, bz, 2, oakLeavesMat, true, seed + 13, false);
      placeLeafLayer(bx, trunkH + 1, bz, 1, oakLeavesMat, true, seed + 17, false);
      leafMinY = trunkH - 3;
      leafMaxY = trunkH + 2;
      canopyR = 3.2;
    } else if (kind === 'oak_wide') {
      trunkH = spec.height ?? 4;
      for (let y = 0; y < trunkH; y++) {
        treeVoxelGrid.setVoxel(bx, y, bz, oakLogMats, { opaque: true, castShadow: true, receiveShadow: true });
      }
      placeLeafLayer(bx, trunkH - 2, bz, 3, oakLeavesMat, true, seed + 1, true);
      placeLeafLayer(bx, trunkH - 1, bz, 2, oakLeavesMat, true, seed + 4, true);
      placeLeafLayer(bx, trunkH, bz, 2, oakLeavesMat, true, seed + 8, false);
      placeLeafLayer(bx, trunkH + 1, bz, 1, oakLeavesMat, false, seed + 12, false);
      leafMinY = trunkH - 2;
      leafMaxY = trunkH + 2;
      canopyR = 3.2;
    } else if (kind === 'birch') {
      trunkH = spec.height ?? 6;
      for (let y = 0; y < trunkH; y++) {
        treeVoxelGrid.setVoxel(bx, y, bz, birchLogMats, { opaque: true, castShadow: true, receiveShadow: true });
      }
      placeLeafLayer(bx, trunkH - 2, bz, 2, birchLeavesMat, true, seed + 2, true);
      placeLeafLayer(bx, trunkH - 1, bz, 2, birchLeavesMat, true, seed + 6, true);
      placeLeafLayer(bx, trunkH, bz, 1, birchLeavesMat, false, seed + 10, false);
      placeLeafLayer(bx, trunkH + 1, bz, 1, birchLeavesMat, true, seed + 14, false);
      leafMinY = trunkH - 2;
      leafMaxY = trunkH + 2;
      canopyR = 2.4;
    } else {
      // Conical stepped spruce pine tree
      trunkH = spec.height ?? 8;
      for (let y = 0; y < trunkH; y++) {
        treeVoxelGrid.setVoxel(bx, y, bz, spruceLogMats, { opaque: true, castShadow: true, receiveShadow: true });
      }
      placeLeafLayer(bx, trunkH - 5, bz, 2, spruceLeavesMat, true, seed + 1, true);
      placeLeafLayer(bx, trunkH - 4, bz, 1, spruceLeavesMat, false, seed + 3, true);
      placeLeafLayer(bx, trunkH - 3, bz, 2, spruceLeavesMat, true, seed + 5, true);
      placeLeafLayer(bx, trunkH - 2, bz, 1, spruceLeavesMat, false, seed + 7, true);
      placeLeafLayer(bx, trunkH - 1, bz, 1, spruceLeavesMat, true, seed + 9, true);
      placeLeafLayer(bx, trunkH, bz, 1, spruceLeavesMat, true, seed + 11, false);
      placeLeafLayer(bx, trunkH + 1, bz, 0, spruceLeavesMat, false, seed + 13, false);
      leafMinY = Math.max(2, trunkH - 5);
      leafMaxY = trunkH + 2;
      canopyR = 2.5;
    }

    colliders.push({
      minX: bx - 0.5,
      maxX: bx + 0.5,
      minY: 0,
      maxY: trunkH,
      minZ: bz - 0.5,
      maxZ: bz + 0.5,
      surface: 'wood',
      walkSolid: true,
    });
    colliders.push({
      minX: bx - canopyR,
      maxX: bx + canopyR,
      minY: leafMinY,
      maxY: leafMaxY,
      minZ: bz - canopyR,
      maxZ: bz + canopyR,
      surface: 'leaves',
      walkSolid: false,
    });
  };

  // Natural mixed forest & grove trees placed cleanly across the 80×80 island
  const treePositions: TreeSpec[] = [
    // South-West mixed forest grove
    { x: -33, z: 22, kind: 'spruce_pine', height: 9, seed: 11 },
    { x: -26, z: 28, kind: 'oak_tall', height: 7, seed: 17 },
    { x: -19, z: 32, kind: 'birch', height: 6, seed: 23 },
    { x: -29, z: 18, kind: 'oak_wide', height: 4, seed: 29 },
    { x: -22, z: 11, kind: 'birch', height: 7, seed: 31 },
    { x: -35, z: 6, kind: 'oak_classic', height: 5, seed: 37 },

    // North-West grove framing the farmhouse & barn
    { x: -33, z: -23, kind: 'spruce_pine', height: 8, seed: 41 },
    { x: -27, z: -13, kind: 'birch', height: 6, seed: 43 },
    { x: -17, z: -16, kind: 'oak_classic', height: 5, seed: 47 },
    { x: -15, z: -33, kind: 'oak_tall', height: 8, seed: 53 },
    { x: -24, z: -33, kind: 'oak_wide', height: 4, seed: 59 },
    { x: -34, z: -9, kind: 'birch', height: 5, seed: 61 },

    // North-East pine & birch ridge
    { x: 14, z: -33, kind: 'spruce_pine', height: 9, seed: 67 },
    { x: 24, z: -32, kind: 'oak_tall', height: 7, seed: 71 },
    { x: 33, z: -24, kind: 'spruce_pine', height: 8, seed: 73 },
    { x: 26, z: -13, kind: 'birch', height: 6, seed: 79 },
    { x: 16, z: -16, kind: 'oak_wide', height: 4, seed: 83 },
    { x: 34, z: -7, kind: 'oak_classic', height: 5, seed: 89 },

    // South-East trees near outpost cottage & corner tower
    { x: 33, z: 22, kind: 'oak_tall', height: 7, seed: 97 },
    { x: 22, z: 33, kind: 'birch', height: 6, seed: 101 },
    { x: 15, z: 14, kind: 'oak_classic', height: 5, seed: 103 },
    { x: 33, z: 3, kind: 'birch', height: 7, seed: 107 },

    // South rim accent trees (framing spawn sightline)
    { x: -11, z: 34, kind: 'spruce_pine', height: 7, seed: 109 },
    { x: 13, z: 34, kind: 'oak_wide', height: 4, seed: 113 },
  ];

  for (const tp of treePositions) {
    buildTree(tp);
  }

  // Natural low leafy shrubs/bushes (soft cover around boulders, house corners, and groves)
  const bushPositions: Array<{ x: number; z: number; kind: 'oak' | 'spruce' | 'birch'; size: 1 | 2; seed: number }> = [
    { x: -19, z: 17, kind: 'oak', size: 2, seed: 201 },
    { x: -29, z: 24, kind: 'spruce', size: 1, seed: 203 },
    { x: -12, z: 22, kind: 'birch', size: 1, seed: 207 },
    { x: -30, z: 8, kind: 'oak', size: 2, seed: 211 },
    { x: -31, z: -2, kind: 'oak', size: 1, seed: 213 },
    { x: -18, z: -9, kind: 'birch', size: 1, seed: 217 },
    { x: -28, z: -26, kind: 'spruce', size: 2, seed: 223 },
    { x: -10, z: -20, kind: 'oak', size: 1, seed: 227 },
    { x: 10, z: -20, kind: 'oak', size: 1, seed: 229 },
    { x: 19, z: -18, kind: 'birch', size: 2, seed: 233 },
    { x: 29, z: -26, kind: 'spruce', size: 2, seed: 239 },
    { x: 31, z: -2, kind: 'oak', size: 1, seed: 241 },
    { x: 31, z: 17, kind: 'oak', size: 2, seed: 251 },
    { x: 15, z: 24, kind: 'birch', size: 1, seed: 257 },
    { x: 28, z: 30, kind: 'spruce', size: 1, seed: 263 },
    { x: -5, z: 32, kind: 'oak', size: 2, seed: 269 },
    { x: 6, z: 33, kind: 'birch', size: 1, seed: 271 },
    { x: -15, z: 14, kind: 'spruce', size: 1, seed: 277 },
    { x: -10, z: 3, kind: 'oak', size: 1, seed: 281 },
    { x: 10, z: 3, kind: 'oak', size: 1, seed: 283 },
  ];

  for (const bush of bushPositions) {
    const leafMat = bush.kind === 'birch' ? birchLeavesMat : bush.kind === 'spruce' ? spruceLeavesMat : oakLeavesMat;
    const r = bush.size;
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const distSq = dx * dx + dz * dz;
        if (distSq > r * r + 0.3) continue;
        const h = hash2(bush.x + dx, bush.z + dz, bush.seed);
        if (distSq > 1 && h < 0.38) continue;
        const x = bush.x + dx;
        const z = bush.z + dz;
        if (treeVoxelGrid.has(x, 0, z)) continue;
        // Occasional mossy tuft inside the base of larger natural bushes
        const useMoss = dx === 0 && dz === 0 && r === 2 && h > 0.45;
        treeVoxelGrid.setVoxel(x, 0, z, useMoss ? mossMat : leafMat, {
          opaque: useMoss,
          castShadow: false,
          receiveShadow: true,
        });
        if (distSq <= 1 && h > 0.56) {
          treeVoxelGrid.setVoxel(x, 1, z, leafMat, {
            opaque: false,
            castShadow: false,
            receiveShadow: true,
          });
        }
      }
    }
    colliders.push({
      minX: bush.x - r - 0.5,
      maxX: bush.x + r + 0.5,
      minY: 0,
      maxY: 1.8,
      minZ: bush.z - r - 0.5,
      maxZ: bush.z + r + 0.5,
      surface: 'leaves',
      walkSolid: false,
    });
  }

  treeVoxelGrid.build(group, geos);

  // Instanced Meadow Grass — lush organic patches scattered across the entire expanded 80×80 map
  const shortGrassGeo = createGrassClumpGeometry(0.46, 0.34, 2, 3, 0.04);
  const tallGrassGeo = createGrassClumpGeometry(0.56, 0.74, 3, 3, 0.14);
  geos.push(shortGrassGeo, tallGrassGeo);

  const grassLimit = arenaHalf - 2.4;
  const isGroundClearForGrass = (x: number, z: number, margin: number): boolean => {
    if (Math.abs(x) > grassLimit || Math.abs(z) > grassLimit) return false;
    // Keep grass out of houses, doorways, and reserved spawn corridors
    for (const ez of excludeZones) {
      if (x >= ez.minX && x <= ez.maxX && z >= ez.minZ && z <= ez.maxZ) return false;
    }
    // Keep slight clearing around tree trunks
    for (const tp of treePositions) {
      const dx = x - tp.x;
      const dz = z - tp.z;
      if (dx * dx + dz * dz < 1.8) return false;
    }
    // Never spawn grass inside solid arena walls, crates, boulders, or watchtowers
    for (const c of colliders) {
      if (!c.walkSolid || c.minY > 0.8) continue;
      if (
        x >= c.minX - margin &&
        x <= c.maxX + margin &&
        z >= c.minZ - margin &&
        z <= c.maxZ + margin
      ) {
        return false;
      }
    }
    return true;
  };

  const smoothstep01 = (edge0: number, edge1: number, x: number): number => {
    const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  };

  const shortPlacements: Array<{ x: number; z: number; scale: number; rotY: number; colorHex: number }> = [];
  const tallPlacements: Array<{ x: number; z: number; scale: number; rotY: number; colorHex: number }> = [];

  const shortPalette = [0xd6eeae, 0xc4e49c, 0xe4f2b4, 0xb8dc8e, 0xcce8a2];
  const tallPalette = [0xcce8a0, 0xdcf0b2, 0xb8da8c, 0xebf2aa, 0xc2e296];

  const step = 1.25;
  let sampleIdx = 0;
  for (let gx = -grassLimit + 0.5; gx <= grassLimit - 0.5; gx += step) {
    for (let gz = -grassLimit + 0.5; gz <= grassLimit - 0.5; gz += step) {
      sampleIdx += 1;
      const h1 = hash2(sampleIdx, 13, 901);
      const h2 = hash2(sampleIdx, 29, 907);
      const h3 = hash2(sampleIdx, 47, 919);
      const wx = gx + (h1 - 0.5) * step * 0.9;
      const wz = gz + (h2 - 0.5) * step * 0.9;

      if (!isGroundClearForGrass(wx, wz, 0.34)) continue;

      // Multi-scale meadow patchiness: wide sunlit clearings mixed with lush organic tufts
      const broadPatch = valueNoise2D(wx * 0.085 + 5.7, wz * 0.085 - 9.3, 313);
      const detailCluster = valueNoise2D(wx * 0.24 - 11.4, wz * 0.24 + 4.1, 607);
      const meadowFactor = broadPatch * 0.68 + detailCluster * 0.32;

      if (meadowFactor < 0.43) continue;
      const spawnProb = smoothstep01(0.43, 0.82, meadowFactor) * 0.66;
      if (h3 > spawnProb) continue;

      const isTall = meadowFactor > 0.6 && hash2(sampleIdx, 61, 953) < 0.34;
      const h4 = hash2(sampleIdx, 83, 991);
      if (isTall && tallPlacements.length < 460) {
        tallPlacements.push({
          x: wx,
          z: wz,
          scale: 0.8 + h4 * 0.48,
          rotY: h1 * Math.PI * 2,
          colorHex: tallPalette[sampleIdx % tallPalette.length],
        });
      } else if (shortPlacements.length < 1100) {
        shortPlacements.push({
          x: wx,
          z: wz,
          scale: 0.74 + h4 * 0.46,
          rotY: h2 * Math.PI * 2,
          colorHex: shortPalette[sampleIdx % shortPalette.length],
        });
      }
    }
  }

  const buildGrassInstancedMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    placements: typeof shortPlacements,
  ) => {
    if (placements.length === 0) return;
    const mesh = new THREE.InstancedMesh(geo, mat, placements.length);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();

    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      dummy.position.set(p.x, 0, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(p.scale, p.scale * (0.9 + (i % 5) * 0.04), p.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      tmpCol.setHex(p.colorHex);
      mesh.setColorAt(i, tmpCol);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  };

  buildGrassInstancedMesh(shortGrassGeo, shortGrassMat, shortPlacements);
  buildGrassInstancedMesh(tallGrassGeo, tallGrassMat, tallPlacements);

  let lastTimeSec = 0;
  let trailInitialized = false;
  let prevPlayerX = 0;
  let prevPlayerZ = 0;

  const update = (timeSec: number, playerFootPos?: THREE.Vector3) => {
    const dt = lastTimeSec > 0 ? THREE.MathUtils.clamp(timeSec - lastTimeSec, 0, 0.08) : 0.016;
    lastTimeSec = timeSec;
    grassUniforms.uWindTime.value = timeSec;

    if (!playerFootPos) return;

    if (!trailInitialized) {
      trailInitialized = true;
      prevPlayerX = playerFootPos.x;
      prevPlayerZ = playerFootPos.z;
      for (let i = 0; i < TRAIL_COUNT; i++) {
        trailPositions[i].copy(playerFootPos);
      }
      return;
    }

    const vx = dt > 0.0001 ? (playerFootPos.x - prevPlayerX) / dt : 0;
    const vz = dt > 0.0001 ? (playerFootPos.z - prevPlayerZ) / dt : 0;
    prevPlayerX = playerFootPos.x;
    prevPlayerZ = playerFootPos.z;

    const vel = grassUniforms.uPlayerVel.value;
    vel.x = THREE.MathUtils.damp(vel.x, THREE.MathUtils.clamp(vx, -12, 12), 10, dt);
    vel.y = THREE.MathUtils.damp(vel.y, THREE.MathUtils.clamp(vz, -12, 12), 10, dt);

    // Lead point tracks player feet tightly; trailing points smoothly follow & spring back behind
    const lead = trailPositions[0];
    lead.x = THREE.MathUtils.damp(lead.x, playerFootPos.x, 22, dt);
    lead.y = THREE.MathUtils.damp(lead.y, playerFootPos.y, 18, dt);
    lead.z = THREE.MathUtils.damp(lead.z, playerFootPos.z, 22, dt);

    for (let i = 1; i < TRAIL_COUNT; i++) {
      const prev = trailPositions[i - 1];
      const cur = trailPositions[i];
      const rate = 8.8 - i * 0.85;
      cur.x = THREE.MathUtils.damp(cur.x, prev.x, rate, dt);
      cur.y = THREE.MathUtils.damp(cur.y, prev.y, rate, dt);
      cur.z = THREE.MathUtils.damp(cur.z, prev.z, rate, dt);
    }
  };

  const dispose = () => {
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texs.forEach((t) => t.dispose());
  };

  return {
    group,
    colliders,
    update,
    dispose,
  };
}
