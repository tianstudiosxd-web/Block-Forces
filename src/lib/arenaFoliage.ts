import * as THREE from 'three';
import type { ArenaCollider } from './blockForceScene';

export interface ArenaNatureBuild {
  group: THREE.Group;
  colliders: ArenaCollider[];
  update: (timeSec: number) => void;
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

  const windUniforms = {
    uWindTime: { value: 0 },
  };

  const shortGrassTex = createGrassTuftTexture(false, maxAnisotropy);
  const tallGrassTex = createGrassTuftTexture(true, maxAnisotropy);
  texs.push(shortGrassTex, tallGrassTex);

  const applyGrassWindShader = (mat: THREE.MeshLambertMaterial, swayAmp: number) => {
    mat.customProgramCacheKey = () => `bf-grass-wind-${swayAmp.toFixed(2)}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windUniforms.uWindTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
            #include <common>
            uniform float uWindTime;
            attribute float aHeightNorm;
          `,
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
            #include <begin_vertex>
            vec2 wp = vec2(0.0);
            #ifdef USE_INSTANCING
              wp = instanceMatrix[2].xz;
            #endif
            float gustA = sin(dot(wp, vec2(0.32, 0.24)) - uWindTime * 2.1);
            float gustB = sin(dot(wp, vec2(-0.18, 0.37)) - uWindTime * 3.3 + 1.4);
            float microFlutter = sin(uWindTime * 5.6 + wp.x * 1.9 + wp.z * 1.5);
            float flex = pow(clamp(aHeightNorm, 0.0, 1.0), 1.65);
            float pushX = (gustA * 0.62 + gustB * 0.32 + microFlutter * 0.14) * ${swayAmp.toFixed(4)} * flex;
            float pushZ = (gustA * 0.38 - gustB * 0.26) * ${(swayAmp * 0.72).toFixed(4)} * flex;
            transformed.x += pushX;
            transformed.z += pushZ;
            transformed.y -= (pushX * pushX + pushZ * pushZ) * 0.42;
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
  applyGrassWindShader(shortGrassMat, 0.11);

  const tallGrassMat = new THREE.MeshLambertMaterial({
    map: tallGrassTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    vertexColors: true,
    envMapIntensity: 0,
  });
  applyGrassWindShader(tallGrassMat, 0.23);

  mats.push(shortGrassMat, tallGrassMat);

  // Authentic Minecraft Oak Log & Leaves Materials (Classic Minecraft block textures)
  const createLogTexture = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#6b492c';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = '#4d331d';
    for (let x = 0; x < 16; x += 4) {
      ctx.fillRect(x, 0, 1, 16);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.anisotropy = maxAnisotropy;
    return tex;
  };

  const createLeavesTexture = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#376b1b';
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = '#488725';
    for (let y = 0; y < 16; y += 2) {
      for (let x = 0; x < 16; x += 2) {
        if ((x + y) % 4 === 0) {
          ctx.fillRect(x, y, 2, 2);
        }
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.anisotropy = maxAnisotropy;
    return tex;
  };

  const logTex = createLogTexture();
  const leavesTex = createLeavesTexture();
  texs.push(logTex, leavesTex);

  const logMat = new THREE.MeshLambertMaterial({ map: logTex });
  const leavesMat = new THREE.MeshLambertMaterial({ map: leavesTex, alphaTest: 0.5, transparent: true, side: THREE.DoubleSide });
  mats.push(logMat, leavesMat);

  // Standard Minecraft Oak Tree builder (1 block = 1 unit)
  const createMinecraftTree = (baseX: number, baseZ: number) => {
    const trunkHeight = 5;
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    geos.push(boxGeo);

    // Trunk (5 blocks high)
    for (let y = 0; y < trunkHeight; y++) {
      const mesh = new THREE.Mesh(boxGeo, logMat);
      mesh.position.set(baseX, y + 0.5, baseZ);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    // Leaves canopy (classic Minecraft oak tree shape: 5x5 layers at top, 3x3 at very top)
    const leafOffsets = [
      // Layer 1 (bottom of canopy)
      { y: 3, size: 5 },
      { y: 4, size: 5 },
      { y: 5, size: 3 },
      { y: 6, size: 1 },
    ];

    for (const layer of leafOffsets) {
      const s = layer.size;
      const half = Math.floor(s / 2);
      for (let dx = -half; dx <= half; dx++) {
        for (let dz = -half; dz <= half; dz++) {
          // Skip corners for classic rounder Minecraft oak canopy look on 5x5 layers
          if (s === 5 && Math.abs(dx) === 2 && Math.abs(dz) === 2 && layer.y === 3) continue;
          const mesh = new THREE.Mesh(boxGeo, leavesMat);
          mesh.position.set(baseX + dx, layer.y + 0.5, baseZ + dz);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          group.add(mesh);
        }
      }
    }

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

  // Instanced Meadow Grass
  const shortGrassGeo = createGrassClumpGeometry(0.46, 0.34, 2, 3, 0.04);
  const tallGrassGeo = createGrassClumpGeometry(0.56, 0.78, 3, 3, 0.14);
  geos.push(shortGrassGeo, tallGrassGeo);

  const isGroundClearForGrass = (x: number, z: number, margin: number): boolean => {
    if (Math.abs(x) > 22.3 || Math.abs(z) > 22.3) return false;
    for (const tp of treePositions) {
      const dx = x - tp.x;
      const dz = z - tp.z;
      if (dx * dx + dz * dz < 3.5) return false;
    }
    return true;
  };

  const shortPlacements: Array<{ x: number; z: number; scale: number; rotY: number; colorHex: number }> = [];
  const tallPlacements: Array<{ x: number; z: number; scale: number; rotY: number; colorHex: number }> = [];

  const shortPalette = [0xd6eeae, 0xc4e49c, 0xe4f2b4, 0xb8dc8e, 0xcce8a2];
  const tallPalette = [0xcce8a0, 0xdcf0b2, 0xb8da8c, 0xebf2aa, 0xc2e296];

  const step = 0.74;
  let sampleIdx = 0;
  for (let gx = -22.0; gx <= 22.0; gx += step) {
    for (let gz = -22.0; gz <= 22.0; gz += step) {
      sampleIdx += 1;
      const h1 = hash2(sampleIdx, 13, 901);
      const h2 = hash2(sampleIdx, 29, 907);
      const h3 = hash2(sampleIdx, 47, 919);
      const wx = gx + (h1 - 0.5) * step * 0.82;
      const wz = gz + (h2 - 0.5) * step * 0.82;

      if (!isGroundClearForGrass(wx, wz, 0.38)) continue;

      const patchN = valueNoise2D(wx * 0.24 + 12, wz * 0.24 - 8, 313);
      if (h3 > 0.65 + patchN * 0.35) continue;

      const isTall = hash2(sampleIdx, 61, 953) < 0.38;
      const h4 = hash2(sampleIdx, 83, 991);
      if (isTall && tallPlacements.length < 650) {
        tallPlacements.push({
          x: wx,
          z: wz,
          scale: 0.82 + h4 * 0.48,
          rotY: h1 * Math.PI * 2,
          colorHex: tallPalette[sampleIdx % tallPalette.length],
        });
      } else if (shortPlacements.length < 1400) {
        shortPlacements.push({
          x: wx,
          z: wz,
          scale: 0.78 + h4 * 0.5,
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

  const update = (timeSec: number) => {
    windUniforms.uWindTime.value = timeSec;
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
