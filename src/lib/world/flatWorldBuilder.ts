import * as THREE from 'three';
import { ensureRealTexLoaded, tryDrawRealTex } from '../models/mcRealTextures';
import { ISLAND_HALF } from './arenaTerrain';
import { createArenaNatureLayer } from './arenaFoliage';
import { HollowVoxelGridBuilder } from '../models/voxelMeshBuilder';
import type { ArenaCollider } from './blockForceScene';

export interface FlatWorldBuild {
  group: THREE.Group;
  colliders: ArenaCollider[];
  update: (timeSec: number, playerFootPos?: THREE.Vector3) => void;
  dispose: () => void;
}

export interface FlatWorldMaterials {
  stoneMat: THREE.Material;
  mossyMat: THREE.Material;
  cobbleMat: THREE.Material;
  rawStoneMat: THREE.Material;
  andesiteMat: THREE.Material;
  mossBlockMat: THREE.Material;
  dirtMat: THREE.Material;
  spruceMats: THREE.Material[];
}

function hash2(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function createTiledMinecraftTex(
  key: 'grass_top' | 'grass_side' | 'dirt',
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const h = hash2(x, y, key.length * 23 + 11);
      if (key === 'grass_top') {
        ctx.fillStyle = h > 0.66 ? '#71ac44' : h > 0.32 ? '#619939' : '#538630';
      } else if (key === 'grass_side') {
        if (y < 3 || (y === 3 && h > 0.4)) {
          ctx.fillStyle = h > 0.5 ? '#619939' : '#51842e';
        } else {
          ctx.fillStyle = h > 0.62 ? '#866043' : h > 0.28 ? '#78553b' : '#694932';
        }
      } else {
        ctx.fillStyle = h > 0.62 ? '#866043' : h > 0.28 ? '#78553b' : '#694932';
      }
      ctx.fillRect(x, y, 1, 1);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.max(1, maxAnisotropy);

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
}

function createSpruceLeafTexture(shade: 'base' | 'deep', maxAnisotropy: number): THREE.CanvasTexture {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const paintFallback = () => {
    ctx.clearRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const h = hash2(x, y, shade === 'deep' ? 73 : 37);
        if (h < 0.16) continue;
        if (shade === 'deep') {
          ctx.fillStyle = h > 0.72 ? '#3f6e3a' : h > 0.4 ? '#31592d' : '#244522';
        } else {
          ctx.fillStyle = h > 0.74 ? '#528749' : h > 0.42 ? '#416f3a' : '#31582c';
        }
        ctx.fillRect(x, y, 1, 1);
      }
    }
  };

  paintFallback();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;

  const applyReal = () => {
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);
    if (tryDrawRealTex(ctx, 'spruce_leaves')) {
      if (shade === 'deep') {
        // Subtle darker pine tone for underside/interior foliage contrast
        const img = ctx.getImageData(0, 0, size, size);
        const d = img.data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] === 0) continue;
          d[i] = Math.round(d[i] * 0.78);
          d[i + 1] = Math.round(d[i + 1] * 0.82);
          d[i + 2] = Math.round(d[i + 2] * 0.80);
        }
        ctx.putImageData(img, 0, 0);
      }
      tex.needsUpdate = true;
      return true;
    }
    return false;
  };
  if (!applyReal()) {
    ensureRealTexLoaded('spruce_leaves', () => {
      applyReal();
    });
  }
  tex.needsUpdate = true;
  return tex;
}

export function buildFlatWorldArena(
  maxAnisotropy: number,
  materials: FlatWorldMaterials,
): FlatWorldBuild {
  const group = new THREE.Group();
  const colliders: ArenaCollider[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  const islandSize = ISLAND_HALF * 2; // 80 x 80 centered at (0, 0)

  // ── 1. Flat Grass Island Top & Coastal Rim ([-40..40] × [-40..40], top y = 1) ──
  const grassTopTex = createTiledMinecraftTex('grass_top', islandSize, islandSize, maxAnisotropy);
  const grassSideTex = createTiledMinecraftTex('grass_side', islandSize, 1, maxAnisotropy);
  grassSideTex.wrapT = THREE.ClampToEdgeWrapping;
  const dirtWallTex = createTiledMinecraftTex('dirt', islandSize, 1, maxAnisotropy);
  dirtWallTex.wrapT = THREE.ClampToEdgeWrapping;
  texs.push(grassTopTex, grassSideTex, dirtWallTex);

  const grassTopMat = new THREE.MeshLambertMaterial({
    map: grassTopTex,
    color: '#e6eee0',
  });
  const grassSideMat = new THREE.MeshLambertMaterial({
    map: grassSideTex,
    color: '#eaede8',
  });
  const dirtSideMat = new THREE.MeshLambertMaterial({
    map: dirtWallTex,
    color: '#dcd8d2',
  });
  mats.push(grassTopMat, grassSideMat, dirtSideMat);

  const topGeo = new THREE.PlaneGeometry(islandSize, islandSize);
  topGeo.rotateX(-Math.PI / 2);
  const topMesh = new THREE.Mesh(topGeo, grassTopMat);
  topMesh.position.set(0, 1.0, 0);
  topMesh.receiveShadow = true;
  group.add(topMesh);
  geos.push(topGeo);

  const wallGeo = new THREE.PlaneGeometry(islandSize, 1.0);
  geos.push(wallGeo);
  const wallSides: Array<{ x: number; z: number; rotY: number }> = [
    { x: 0, z: ISLAND_HALF, rotY: 0 },
    { x: 0, z: -ISLAND_HALF, rotY: Math.PI },
    { x: ISLAND_HALF, z: 0, rotY: Math.PI / 2 },
    { x: -ISLAND_HALF, z: 0, rotY: -Math.PI / 2 },
  ];
  for (const w of wallSides) {
    const grassEdge = new THREE.Mesh(wallGeo, grassSideMat);
    grassEdge.position.set(w.x, 0.5, w.z);
    grassEdge.rotation.y = w.rotY;
    grassEdge.receiveShadow = true;
    grassEdge.castShadow = true;
    group.add(grassEdge);

    const dirtSubBase = new THREE.Mesh(wallGeo, dirtSideMat);
    dirtSubBase.position.set(w.x, -0.5, w.z);
    dirtSubBase.rotation.y = w.rotY;
    dirtSubBase.receiveShadow = true;
    group.add(dirtSubBase);
  }

  // ── 2. Custom Voxel Spruce Foliage Materials ──
  const spruceLeafTex = createSpruceLeafTexture('base', maxAnisotropy);
  const deepSpruceLeafTex = createSpruceLeafTexture('deep', maxAnisotropy);
  texs.push(spruceLeafTex, deepSpruceLeafTex);

  const spruceLeafMat = new THREE.MeshLambertMaterial({
    map: spruceLeafTex,
    alphaTest: 0.5,
    transparent: false,
    depthWrite: true,
    side: THREE.DoubleSide,
    shadowSide: THREE.DoubleSide,
  });
  const deepSpruceLeafMat = new THREE.MeshLambertMaterial({
    map: deepSpruceLeafTex,
    alphaTest: 0.5,
    transparent: false,
    depthWrite: true,
    side: THREE.DoubleSide,
    shadowSide: THREE.DoubleSide,
  });
  mats.push(spruceLeafMat, deepSpruceLeafMat);

  const voxelGrid = new HollowVoxelGridBuilder({ cullFloorY: 0 });
  const occupiedSolid = new Set<string>();
  const keyXYZ = (x: number, y: number, z: number) => `${x},${y},${z}`;

  const setSolidVoxel = (
    x: number,
    y: number,
    z: number,
    mat: THREE.Material | THREE.Material[],
  ) => {
    if (x < -ISLAND_HALF || x >= ISLAND_HALF || z < -ISLAND_HALF || z >= ISLAND_HALF) return;
    voxelGrid.setVoxel(x, y, z, mat, {
      opaque: true,
      castShadow: true,
      receiveShadow: true,
    });
    occupiedSolid.add(keyXYZ(x, y, z));
  };

  const setLeafVoxel = (x: number, y: number, z: number, deep = false) => {
    if (x < -ISLAND_HALF || x >= ISLAND_HALF || z < -ISLAND_HALF || z >= ISLAND_HALF) return;
    if (voxelGrid.has(x, y, z)) return;
    voxelGrid.setVoxel(x, y, z, deep ? deepSpruceLeafMat : spruceLeafMat, {
      opaque: false,
      castShadow: true,
      receiveShadow: true,
    });
  };

  // ── 3. Pro-Builder Custom Tall Spruce Trees (server-style tall layered conifers) ──
  interface SprucePlacement {
    x: number;
    z: number;
    height: number; // total height in blocks (15..22)
    seed: number;
    leanX?: number;
    leanZ?: number;
  }

  const buildProSpruceTree = (spec: SprucePlacement) => {
    const { x: cx, z: cz, height, seed } = spec;
    const baseY = 1; // top surface of flat grass island

    // Subtle organic upper trunk lean on some tall trees
    const leanStartY = baseY + Math.floor(height * 0.56);
    const leanDx = spec.leanX ?? 0;
    const leanDz = spec.leanZ ?? 0;

    const trunkAtY = (y: number): [number, number] => {
      if (y >= leanStartY && (leanDx !== 0 || leanDz !== 0)) {
        return [cx + leanDx, cz + leanDz];
      }
      return [cx, cz];
    };

    // 3a. Exposed flared buttress roots (3-4 diagonal/cardinal grounded root logs)
    const rootDirs: Array<[number, number]> = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ];
    for (let ri = 0; ri < 4; ri++) {
      const [rx, rz] = rootDirs[ri];
      const hRoll = hash2(cx + rx, cz + rz, seed + 13);
      if (hRoll > 0.16) {
        setSolidVoxel(cx + rx, baseY, cz + rz, materials.spruceMats);
        colliders.push({
          minX: cx + rx,
          maxX: cx + rx + 1,
          minY: baseY,
          maxY: baseY + 1,
          minZ: cz + rz,
          maxZ: cz + rz + 1,
          surface: 'wood',
          walkSolid: true,
        });
        if (hRoll > 0.58) {
          setSolidVoxel(cx + rx, baseY + 1, cz + rz, materials.spruceMats);
          colliders.push({
            minX: cx + rx,
            maxX: cx + rx + 1,
            minY: baseY + 1,
            maxY: baseY + 2,
            minZ: cz + rz,
            maxZ: cz + rz + 1,
            surface: 'wood',
            walkSolid: true,
          });
        }
        // Extended low single root toe on dramatic elder trees
        if (height >= 19 && hRoll > 0.72) {
          const tx = cx + rx * 2;
          const tz = cz + rz * 2;
          setSolidVoxel(tx, baseY, tz, materials.spruceMats);
          colliders.push({
            minX: tx,
            maxX: tx + 1,
            minY: baseY,
            maxY: baseY + 1,
            minZ: tz,
            maxZ: tz + 1,
            surface: 'wood',
            walkSolid: true,
          });
        }
      }
    }

    // Thickened lower-trunk collar block on one side (pro-builder asymmetric 2x1 trunk thickness)
    const collarDir = rootDirs[Math.floor(hash2(cx, cz, seed + 29) * 4) % 4];
    const collarTop = 2 + Math.floor(hash2(cx, cz, seed + 37) * 2);
    for (let y = baseY; y < baseY + collarTop; y++) {
      setSolidVoxel(cx + collarDir[0], y, cz + collarDir[1], materials.spruceMats);
    }
    colliders.push({
      minX: cx + collarDir[0],
      maxX: cx + collarDir[0] + 1,
      minY: baseY,
      maxY: baseY + collarTop,
      minZ: cz + collarDir[1],
      maxZ: cz + collarDir[1] + 1,
      surface: 'wood',
      walkSolid: true,
    });

    // Main central trunk up to near crown
    const trunkTopY = baseY + height - 2;
    for (let y = baseY; y < trunkTopY; y++) {
      const [tx, tz] = trunkAtY(y);
      setSolidVoxel(tx, y, tz, materials.spruceMats);
    }
    if (leanDx === 0 && leanDz === 0) {
      colliders.push({
        minX: cx,
        maxX: cx + 1,
        minY: baseY,
        maxY: trunkTopY,
        minZ: cz,
        maxZ: cz + 1,
        surface: 'wood',
        walkSolid: true,
      });
    } else {
      colliders.push({
        minX: cx,
        maxX: cx + 1,
        minY: baseY,
        maxY: leanStartY,
        minZ: cz,
        maxZ: cz + 1,
        surface: 'wood',
        walkSolid: true,
      });
      colliders.push({
        minX: cx + leanDx,
        maxX: cx + leanDx + 1,
        minY: leanStartY,
        maxY: trunkTopY,
        minZ: cz + leanDz,
        maxZ: cz + leanDz + 1,
        surface: 'wood',
        walkSolid: true,
      });
    }

    // 3b. Layered Pro-Builder Drooping Conifer Bough Tiers
    // Start foliage high enough (y = baseY + 4 = 5) so sightlines & roots remain readable underneath
    const canopyStartY = baseY + 4;
    const crownBaseY = baseY + height - 1;
    const canopySpan = crownBaseY - canopyStartY;
    const tierCount = Math.max(5, Math.round(canopySpan / 2.0));

    for (let ti = 0; ti < tierCount; ti++) {
      const progress = ti / Math.max(1, tierCount - 1); // 0 bottom .. 1 near apex
      const ty = Math.round(canopyStartY + progress * (canopySpan - 2));
      const [tx, tz] = trunkAtY(ty);

      // Gentle rhythmic flare + tuck profile characteristic of pro-builder spruces
      const maxR = height >= 19 ? 3.8 : 3.3;
      const baseR = THREE.MathUtils.lerp(maxR, 1.15, Math.pow(progress, 0.88));
      // Alternating flare (even tiers slightly wider)
      const tierR = baseR * (ti % 2 === 0 ? 1.06 : 0.86);
      const ceilR = Math.ceil(tierR);
      const rotate45 = ti % 2 === 1;

      // Internal horizontal spruce branch stubs on lower half for authentic underside structure
      if (progress < 0.55) {
        const armDirs: Array<[number, number]> = rotate45
          ? [[1, 1], [-1, 1], [1, -1], [-1, -1]]
          : [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (let ai = 0; ai < armDirs.length; ai++) {
          if (hash2(tx + ai, ty, seed + 51) > 0.35) {
            const [ax, az] = armDirs[ai];
            setSolidVoxel(tx + ax, ty, tz + az, materials.spruceMats);
          }
        }
      }

      // Main bough ring + sculpted radial spokes + drooping tips
      for (let dx = -ceilR; dx <= ceilR; dx++) {
        for (let dz = -ceilR; dz <= ceilR; dz++) {
          const dist = Math.hypot(dx, dz);
          if (dist < 0.5) continue; // preserve central trunk

          // Octagonal/spoke modulation so tiers have organic irregular pine boughs, never flat squares
          const angle = Math.atan2(dz, dx) + (rotate45 ? Math.PI / 4 : 0);
          const spokeMod = 0.78 + 0.28 * Math.cos(angle * 4);
          const jitter = (hash2(tx + dx, tz + dz + ty * 7, seed + ti * 17) - 0.5) * 0.42;
          const effLimit = tierR * spokeMod + jitter;

          if (dist <= effLimit) {
            const isInner = dist < tierR * 0.55;
            setLeafVoxel(tx + dx, ty, tz + dz, isInner);

            // Upper shoulder fill for fuller conical drape
            if (dist <= tierR * 0.58 && ty + 1 < crownBaseY) {
              setLeafVoxel(tx + dx, ty + 1, tz + dz, false);
            }

            // Signature pro-builder drooping needle tips hanging below outer spokes
            const isOuterTip = dist >= effLimit - 0.95;
            if (isOuterTip && hash2(tx + dx * 3, tz + dz * 5, seed + ty) > 0.32) {
              setLeafVoxel(tx + dx, ty - 1, tz + dz, true);
              // Occasional extra low-hanging pine needle on lower skirt tiers
              if (progress < 0.32 && hash2(tx + dx, tz + dz, seed + 199) > 0.62) {
                setLeafVoxel(tx + dx, ty - 2, tz + dz, true);
              }
            }
          }
        }
      }

      // Foliage leaf collider band for bullet leaf bursts
      const colR = Math.max(1.2, tierR * 0.9);
      colliders.push({
        minX: tx - colR,
        maxX: tx + colR + 1,
        minY: ty - 1,
        maxY: ty + 1.5,
        minZ: tz - colR,
        maxZ: tz + colR + 1,
        surface: 'leaves',
        walkSolid: false,
      });
    }

    // 3c. Tall Tapered Spire Apex (pointed pro-builder needle crown)
    const [topX, topZ] = trunkAtY(crownBaseY);
    setLeafVoxel(topX, crownBaseY - 1, topZ, true);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      setLeafVoxel(topX + dx, crownBaseY - 1, topZ + dz, false);
      setLeafVoxel(topX + dx, crownBaseY, topZ + dz, false);
    }
    setLeafVoxel(topX, crownBaseY, topZ, true);
    setLeafVoxel(topX, crownBaseY + 1, topZ, false);
    setLeafVoxel(topX, crownBaseY + 2, topZ, false);
    if (height >= 18) {
      setLeafVoxel(topX, crownBaseY + 3, topZ, false);
    }
  };

  // Curated placement around meadow perimeter, flanking groves & island corners —
  // leaving the central spawn/shooting meadow (x: -16..16, z: -24..22) clean & open!
  const spruceTrees: SprucePlacement[] = [
    // North forest backdrop (behind training targets)
    { x: -33, z: -34, height: 21, seed: 101 },
    { x: -21, z: -32, height: 18, seed: 103, leanX: 1 },
    { x: -8, z: -35, height: 22, seed: 107 },
    { x: 6, z: -34, height: 19, seed: 109 },
    { x: 20, z: -33, height: 21, seed: 113, leanX: -1 },
    { x: 33, z: -33, height: 17, seed: 127 },

    // West flank grove
    { x: -34, z: -20, height: 19, seed: 131 },
    { x: -25, z: -13, height: 16, seed: 137 },
    { x: -34, z: -4, height: 21, seed: 139, leanZ: 1 },
    { x: -24, z: 6, height: 17, seed: 149 },
    { x: -34, z: 16, height: 20, seed: 151 },
    { x: -32, z: 31, height: 18, seed: 157 },

    // East flank grove
    { x: 33, z: -19, height: 20, seed: 163 },
    { x: 24, z: -10, height: 16, seed: 167 },
    { x: 34, z: 1, height: 22, seed: 173, leanZ: -1 },
    { x: 24, z: 10, height: 18, seed: 179 },
    { x: 33, z: 21, height: 19, seed: 181 },
    { x: 31, z: 32, height: 17, seed: 191 },

    // South perimeter framing behind player spawn (z = +18)
    { x: -17, z: 32, height: 19, seed: 193 },
    { x: 16, z: 33, height: 20, seed: 197 },
  ];

  for (const sp of spruceTrees) {
    buildProSpruceTree(sp);
  }

  // ── 4. Proportional Natural Boulders (1.2–2.8m tall sculpted rock outcrops) ──
  interface BoulderSpec {
    x: number;
    z: number;
    rx: number;
    rz: number;
    maxH: number;
    seed: number;
    mossy?: boolean;
  }

  const placeNaturalBoulder = (b: BoulderSpec) => {
    const baseY = 1;
    const rockCells: Array<{ x: number; y: number; z: number }> = [];
    const maxIx = Math.ceil(b.rx) + 1;
    const maxIz = Math.ceil(b.rz) + 1;

    // Asymmetric peak center slightly offset from geometric center
    const peakOx = (hash2(b.x, b.z, b.seed + 3) - 0.5) * 0.9;
    const peakOz = (hash2(b.z, b.x, b.seed + 7) - 0.5) * 0.9;

    for (let dx = -maxIx; dx <= maxIx; dx++) {
      for (let dz = -maxIz; dz <= maxIz; dz++) {
        const wx = b.x + dx;
        const wz = b.z + dz;
        if (occupiedSolid.has(keyXYZ(wx, baseY, wz))) continue;

        const ex = (dx - peakOx * 0.35) / b.rx;
        const ez = (dz - peakOz * 0.35) / b.rz;
        const baseDist = Math.hypot(ex, ez);
        const rimNoise = (hash2(wx, wz, b.seed + 11) - 0.5) * 0.32;
        if (baseDist + rimNoise > 1.02) continue;

        // Dome elevation profile (proportional waist-to-shoulder height, maxH = 2 or 3)
        const peakDist = Math.hypot((dx - peakOx) / (b.rx * 0.85), (dz - peakOz) / (b.rz * 0.85));
        const rawH = b.maxH * (1.0 - peakDist * peakDist * 0.78) + (hash2(wx, wz, b.seed + 19) - 0.5) * 0.55;
        const colH = Math.max(1, Math.min(b.maxH, Math.round(rawH)));

        for (let dy = 0; dy < colH; dy++) {
          const y = baseY + dy;
          const matPick = hash2(wx + dy * 3, wz - dy * 5, b.seed + 29);
          let mat: THREE.Material = materials.rawStoneMat;
          if (b.mossy && dy === 0 && matPick > 0.74) {
            mat = materials.mossyMat;
          } else if (matPick > 0.56) {
            mat = materials.andesiteMat;
          } else if (matPick < 0.24) {
            mat = materials.cobbleMat;
          }
          setSolidVoxel(wx, y, wz, mat);
          rockCells.push({ x: wx, y, z: wz });
        }
      }
    }

    // Small 1-block companion field stone beside larger boulders for natural scatter
    if (b.rx >= 2.0) {
      const sideX = b.x + (hash2(b.x, b.z, b.seed + 41) > 0.5 ? maxIx + 1 : -(maxIx + 1));
      const sideZ = b.z + Math.round((hash2(b.z, b.x, b.seed + 43) - 0.5) * 2);
      if (!occupiedSolid.has(keyXYZ(sideX, baseY, sideZ))) {
        setSolidVoxel(sideX, baseY, sideZ, materials.cobbleMat);
        rockCells.push({ x: sideX, y: baseY, z: sideZ });
      }
    }

    // Merge contiguous X-spans per (y, z) into tight AABB colliders
    const byYZ = new Map<string, number[]>();
    for (const c of rockCells) {
      const k = `${c.y},${c.z}`;
      let arr = byYZ.get(k);
      if (!arr) {
        arr = [];
        byYZ.set(k, arr);
      }
      arr.push(c.x);
    }
    for (const [k, xs] of byYZ) {
      xs.sort((a, bVal) => a - bVal);
      const [yStr, zStr] = k.split(',');
      const y = Number(yStr);
      const z = Number(zStr);
      let start = xs[0];
      let prev = xs[0];
      for (let i = 1; i <= xs.length; i++) {
        if (i < xs.length && xs[i] === prev + 1) {
          prev = xs[i];
          continue;
        }
        colliders.push({
          minX: start,
          maxX: prev + 1,
          minY: y,
          maxY: y + 1,
          minZ: z,
          maxZ: z + 1,
          surface: 'stone',
          walkSolid: true,
        });
        if (i < xs.length) {
          start = xs[i];
          prev = xs[i];
        }
      }
    }
  };

  // Proportional boulders placed cleanly across clearings, flanks & range edges
  // (including a few tactical mid-range boulders that moving targets smoothly steer around!)
  const boulders: BoulderSpec[] = [
    // Mid-range flank boulders (great visual cover & physical obstacle for moving targets!)
    { x: -13, z: -13, rx: 1.9, rz: 1.6, maxH: 2, seed: 301, mossy: true },
    { x: 13, z: -15, rx: 2.1, rz: 1.8, maxH: 2, seed: 307, mossy: true },
    { x: -4, z: -22, rx: 2.2, rz: 1.7, maxH: 3, seed: 311, mossy: true },

    // Outer clearing & shoreline rocks
    { x: -24, z: -25, rx: 2.4, rz: 2.0, maxH: 3, seed: 313, mossy: true },
    { x: 25, z: -24, rx: 2.0, rz: 2.2, maxH: 3, seed: 317 },
    { x: -28, z: -2, rx: 1.8, rz: 2.2, maxH: 2, seed: 331, mossy: true },
    { x: 28, z: -3, rx: 2.2, rz: 1.8, maxH: 2, seed: 337 },
    { x: -20, z: 18, rx: 2.3, rz: 1.9, maxH: 3, seed: 347, mossy: true },
    { x: 21, z: 19, rx: 2.0, rz: 1.7, maxH: 2, seed: 349 },
    { x: -11, z: 27, rx: 1.7, rz: 1.5, maxH: 2, seed: 353 },
    { x: 10, z: 28, rx: 1.9, rz: 1.6, maxH: 2, seed: 359, mossy: true },
    { x: -35, z: 25, rx: 2.1, rz: 1.8, maxH: 2, seed: 367 },
    { x: 34, z: -30, rx: 1.8, rz: 1.6, maxH: 2, seed: 373 },
  ];

  for (const b of boulders) {
    placeNaturalBoulder(b);
  }

  voxelGrid.build(group, geos, mats);

  // ── 5. Wind-Swaying Meadow Grass Tufts across clear flat grass tiles ──
  const excludeZones: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [
    // Keep player spawn point crisp & clear
    { minX: -3, maxX: 3, minZ: 15, maxZ: 21 },
  ];
  // Exclude immediate 2-block root collars under every spruce tree
  for (const sp of spruceTrees) {
    excludeZones.push({
      minX: sp.x - 1.5,
      maxX: sp.x + 2.5,
      minZ: sp.z - 1.5,
      maxZ: sp.z + 2.5,
    });
  }

  const nature = createArenaNatureLayer({
    colliders,
    maxAnisotropy,
    arenaHalf: ISLAND_HALF - 0.5,
    excludeZones,
    customTrees: [],
    customBushes: [],
  });
  group.add(nature.group);

  const update = (timeSec: number, playerFootPos?: THREE.Vector3) => {
    nature.update(timeSec, playerFootPos);
  };

  const dispose = () => {
    nature.dispose();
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
