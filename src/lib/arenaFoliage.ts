import * as THREE from 'three';
import type { ArenaCollider } from './blockForceScene';
import { ensureRealTexLoaded, tryDrawRealTex } from './mcRealTextures';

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
}): ArenaNatureBuild {
  const { colliders, maxAnisotropy } = options;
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

  const logSideTex = createBlockTexture('oak_log');
  const logTopTex = createBlockTexture('oak_log_top');
  const leavesTex = createBlockTexture('oak_leaves');
  texs.push(logSideTex, logTopTex, leavesTex);

  const logSideMat = new THREE.MeshLambertMaterial({ map: logSideTex });
  const logTopMat = new THREE.MeshLambertMaterial({ map: logTopTex });
  const logMats: THREE.Material[] = [
    logSideMat,
    logSideMat,
    logTopMat,
    logTopMat,
    logSideMat,
    logSideMat,
  ];
  // Opaque cutout pass (transparent: false, depthWrite: true) prevents depth-sorting flicker;
  // combined with face-culled canopy geometry below, no two faces ever occupy the same plane.
  const leavesMat = new THREE.MeshLambertMaterial({
    map: leavesTex,
    alphaTest: 0.5,
    transparent: false,
    depthWrite: true,
    side: THREE.DoubleSide,
    shadowSide: THREE.DoubleSide,
  });
  mats.push(logSideMat, logTopMat, leavesMat);

  // Face definitions in CCW outward-facing winding order
  const LEAF_FACES: ReadonlyArray<{
    dir: [number, number, number];
    verts: ReadonlyArray<[number, number, number]>;
  }> = [
    { dir: [1, 0, 0], verts: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
    { dir: [-1, 0, 0], verts: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
    { dir: [0, 1, 0], verts: [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]] },
    { dir: [0, -1, 0], verts: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] },
    { dir: [0, 0, 1], verts: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
    { dir: [0, 0, -1], verts: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
  ];
  const FACE_UVS: ReadonlyArray<[number, number]> = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];

  // Shared trunk geometry & batch positions so all oak logs render in a single draw call
  const trunkBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  geos.push(trunkBoxGeo);
  const trunkMatrices: THREE.Matrix4[] = [];
  const trunkDummy = new THREE.Object3D();

  // Standard Minecraft Oak Tree builder (1 block = 1 unit)
  const createMinecraftTree = (baseX: number, baseZ: number) => {
    const trunkHeight = 5;

    const keyOf = (x: number, y: number, z: number) => `${x},${y},${z}`;
    const trunkSet = new Set<string>();

    // Trunk (5 blocks high with side bark and top ring textures)
    for (let y = 0; y < trunkHeight; y++) {
      trunkSet.add(keyOf(0, y, 0));
      trunkDummy.position.set(baseX, y + 0.5, baseZ);
      trunkDummy.rotation.set(0, 0, 0);
      trunkDummy.scale.set(1, 1, 1);
      trunkDummy.updateMatrix();
      trunkMatrices.push(trunkDummy.matrix.clone());
    }

    // Collect non-overlapping leaf voxel coordinates (classic Minecraft oak canopy)
    const leafOffsets = [
      { y: 3, size: 5 },
      { y: 4, size: 5 },
      { y: 5, size: 3 },
      { y: 6, size: 1 },
    ];
    const leafCoords: Array<[number, number, number]> = [];
    const leafSet = new Set<string>();

    for (const layer of leafOffsets) {
      const s = layer.size;
      const half = Math.floor(s / 2);
      for (let dx = -half; dx <= half; dx++) {
        for (let dz = -half; dz <= half; dz++) {
          // Skip corners on bottom 5x5 layer for rounder Minecraft oak canopy silhouette
          if (s === 5 && Math.abs(dx) === 2 && Math.abs(dz) === 2 && layer.y === 3) continue;
          // Never place a leaf cube inside the solid trunk column (prevents bark/leaf Z-fighting)
          const k = keyOf(dx, layer.y, dz);
          if (trunkSet.has(k)) continue;
          leafSet.add(k);
          leafCoords.push([dx, layer.y, dz]);
        }
      }
    }

    // Emit only exposed exterior faces (air <-> leaf) into one merged BufferGeometry per tree
    const pos: number[] = [];
    const norm: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    let vertBase = 0;

    for (const [lx, ly, lz] of leafCoords) {
      const cx = baseX + lx;
      const cy = ly + 0.5;
      const cz = baseZ + lz;

      for (const face of LEAF_FACES) {
        const [nx, ny, nz] = face.dir;
        const nk = keyOf(lx + nx, ly + ny, lz + nz);
        // Skip interior shared faces between adjacent leaves or faces flush against the trunk
        if (leafSet.has(nk) || trunkSet.has(nk)) continue;

        for (let i = 0; i < 4; i++) {
          const [vx, vy, vz] = face.verts[i];
          pos.push(cx + vx, cy + vy, cz + vz);
          norm.push(nx, ny, nz);
          uv.push(FACE_UVS[i][0], FACE_UVS[i][1]);
        }
        idx.push(vertBase, vertBase + 1, vertBase + 2, vertBase, vertBase + 2, vertBase + 3);
        vertBase += 4;
      }
    }

    const leavesGeo = new THREE.BufferGeometry();
    leavesGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    leavesGeo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    leavesGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    leavesGeo.setIndex(idx);
    leavesGeo.computeBoundingSphere();
    geos.push(leavesGeo);

    const leavesMesh = new THREE.Mesh(leavesGeo, leavesMat);
    leavesMesh.castShadow = true;
    leavesMesh.receiveShadow = true;
    leavesMesh.updateMatrix();
    leavesMesh.matrixAutoUpdate = false;
    group.add(leavesMesh);

    // Add colliders for trunk and leaves
    colliders.push({
      minX: baseX - 0.5,
      maxX: baseX + 0.5,
      minY: 0,
      maxY: trunkHeight,
      minZ: baseZ - 0.5,
      maxZ: baseZ + 0.5,
      surface: 'wood',
      walkSolid: true,
    });

    colliders.push({
      minX: baseX - 2.5,
      maxX: baseX + 2.5,
      minY: 3,
      maxY: 7,
      minZ: baseZ - 2.5,
      maxZ: baseZ + 2.5,
      surface: 'leaves',
      walkSolid: false,
    });
  };

  // Standard Minecraft tree spawn coordinates in the arena
  const treePositions = [
    { x: -16, z: -16 },
    { x: 16, z: -16 },
    { x: -16, z: 16 },
    { x: 16, z: 16 },
    { x: -19, z: 7 },
    { x: 19, z: -7 },
  ];

  for (const tp of treePositions) {
    createMinecraftTree(tp.x, tp.z);
  }

  if (trunkMatrices.length > 0) {
    const trunkInst = new THREE.InstancedMesh(trunkBoxGeo, logMats, trunkMatrices.length);
    for (let i = 0; i < trunkMatrices.length; i++) {
      trunkInst.setMatrixAt(i, trunkMatrices[i]);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    trunkInst.castShadow = true;
    trunkInst.receiveShadow = true;
    trunkInst.updateMatrix();
    trunkInst.matrixAutoUpdate = false;
    group.add(trunkInst);
  }

  // Instanced Meadow Grass — naturally sparse regional patches with bare clearings
  const shortGrassGeo = createGrassClumpGeometry(0.46, 0.34, 2, 3, 0.04);
  const tallGrassGeo = createGrassClumpGeometry(0.56, 0.74, 3, 3, 0.14);
  geos.push(shortGrassGeo, tallGrassGeo);

  const isGroundClearForGrass = (x: number, z: number, margin: number): boolean => {
    if (Math.abs(x) > 22.1 || Math.abs(z) > 22.1) return false;
    // Keep slight clearing around tree trunks
    for (const tp of treePositions) {
      const dx = x - tp.x;
      const dz = z - tp.z;
      if (dx * dx + dz * dz < 1.9) return false;
    }
    // Never spawn grass inside solid arena walls, crates, or watchtowers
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

  const step = 1.05;
  let sampleIdx = 0;
  for (let gx = -21.5; gx <= 21.5; gx += step) {
    for (let gz = -21.5; gz <= 21.5; gz += step) {
      sampleIdx += 1;
      const h1 = hash2(sampleIdx, 13, 901);
      const h2 = hash2(sampleIdx, 29, 907);
      const h3 = hash2(sampleIdx, 47, 919);
      const wx = gx + (h1 - 0.5) * step * 0.88;
      const wz = gz + (h2 - 0.5) * step * 0.88;

      if (!isGroundClearForGrass(wx, wz, 0.34)) continue;

      // Multi-scale meadow patchiness: wide bare sunlit clearings mixed with loose organic tufts
      const broadPatch = valueNoise2D(wx * 0.11 + 5.7, wz * 0.11 - 9.3, 313);
      const detailCluster = valueNoise2D(wx * 0.28 - 11.4, wz * 0.28 + 4.1, 607);
      const meadowFactor = broadPatch * 0.72 + detailCluster * 0.28;

      if (meadowFactor < 0.46) continue;
      const spawnProb = smoothstep01(0.46, 0.84, meadowFactor) * 0.62;
      if (h3 > spawnProb) continue;

      const isTall = meadowFactor > 0.64 && hash2(sampleIdx, 61, 953) < 0.28;
      const h4 = hash2(sampleIdx, 83, 991);
      if (isTall && tallPlacements.length < 180) {
        tallPlacements.push({
          x: wx,
          z: wz,
          scale: 0.78 + h4 * 0.42,
          rotY: h1 * Math.PI * 2,
          colorHex: tallPalette[sampleIdx % tallPalette.length],
        });
      } else if (shortPlacements.length < 420) {
        shortPlacements.push({
          x: wx,
          z: wz,
          scale: 0.72 + h4 * 0.44,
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
