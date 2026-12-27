import * as THREE from 'three';
import {
  ARENA_HALF,
  BASTION_FARMS,
  HOUSE_PADS,
  ISLAND_WATER_Y,
  SPAWN_ZONES,
  getArenaTerrainY,
  isOnBastionDirtPath,
  isOnVillageTrail,
} from './arenaTerrain';
import {
  createArenaNatureLayer,
  type CustomBushPlacement,
  type CustomTreePlacement,
} from './arenaFoliage';
import {
  createBasaltColumnTexture,
  createDarkTimberRoofTexture,
  createGardenBedTexture,
  createSailFabricTexture,
  createWheatCropTexture,
  createWoodDockTexture,
} from './arenaTextures';
import { HollowBoxBatchBuilder, HollowVoxelGridBuilder } from './voxelMeshBuilder';
import { ECLIPSE_CONSTANTS, createLanternHaloTexture } from './eclipseShaderUtils';
import type { ArenaBuild, ArenaCollider, BlockSurfaceKind } from './blockForceScene';

export interface BastionSharedMats {
  stoneMat: THREE.MeshStandardMaterial;
  mossyMat: THREE.MeshStandardMaterial;
  cobbleMat: THREE.MeshStandardMaterial;
  rawStoneMat: THREE.MeshStandardMaterial;
  andesiteMat: THREE.MeshStandardMaterial;
  mossBlockMat: THREE.MeshStandardMaterial;
  oakMat: THREE.MeshStandardMaterial;
  sprucePlanksMat: THREE.MeshStandardMaterial;
  sandMat: THREE.MeshStandardMaterial;
  dirtMat: THREE.MeshStandardMaterial;
  grassBlockMats: THREE.Material[];
  spruceMats: THREE.Material[];
  crateMats: THREE.Material[];
  hayMats: THREE.Material[];
  deepslateMat: THREE.MeshStandardMaterial;
  lanternMat: THREE.MeshStandardMaterial;
  lanternHaloMat: THREE.SpriteMaterial;
}

function hash2(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/**
 * Builds the exact reworked **Bastion Island** matching every structure and natural feature
 * of the preview image:
 * - Sculpted organic island with NE watchtower bluff, NW rolling plateau, SE basalt sea cliffs
 * - Winding SW river inlet opening into the central-west pond with crystal blue water
 * - 2 wooden piers/docks + 3 moored wooden sailboats with white canvas sails
 * - Exact 7 timber-and-cobble village houses with steep dark spruce gable roofs
 * - Hero NE Stone Watchtower with flared mossy buttress base, battlements, timber deck, canopy roof & green banner
 * - Central cobblestone plaza with shade tree, well, wooden fences, lanterns, 2 golden wheat farms & 1 vegetable/pumpkin patch
 * - Exact preview-matched tree groves & open NW grassy ridge
 */
export function buildBastionIslandArena(
  maxAnisotropy: number,
  shared: BastionSharedMats,
): ArenaBuild {
  const group = new THREE.Group();
  const colliders: ArenaCollider[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  // Map-specific procedural PBR textures
  const basaltTex = createBasaltColumnTexture(maxAnisotropy);
  const darkRoofTex = createDarkTimberRoofTexture(maxAnisotropy);
  const wheatTex = createWheatCropTexture(maxAnisotropy);
  const gardenTex = createGardenBedTexture(maxAnisotropy);
  const dockTex = createWoodDockTexture(maxAnisotropy);
  const sailTex = createSailFabricTexture(maxAnisotropy);
  texs.push(basaltTex, darkRoofTex, wheatTex, gardenTex, dockTex, sailTex);

  const basaltMat = new THREE.MeshStandardMaterial({ map: basaltTex, roughness: 0.9, metalness: 0.06 });
  const darkRoofMat = new THREE.MeshStandardMaterial({ map: darkRoofTex, roughness: 0.88, metalness: 0.02 });
  const wheatMat = new THREE.MeshStandardMaterial({ map: wheatTex, roughness: 0.95, metalness: 0.01 });
  const gardenMat = new THREE.MeshStandardMaterial({ map: gardenTex, roughness: 0.94, metalness: 0.01 });
  const dockMat = new THREE.MeshStandardMaterial({ map: dockTex, roughness: 0.86, metalness: 0.02 });
  const sailMat = new THREE.MeshStandardMaterial({ map: sailTex, roughness: 0.92, metalness: 0.01, side: THREE.DoubleSide });
  const pathDirtMat = new THREE.MeshStandardMaterial({ color: '#9c7847', roughness: 0.95, metalness: 0.01 });
  const soilMat = new THREE.MeshStandardMaterial({ color: '#543b24', roughness: 0.96, metalness: 0.01 });
  const pumpkinMat = new THREE.MeshStandardMaterial({ color: '#d47824', roughness: 0.82, metalness: 0.02 });
  const melonMat = new THREE.MeshStandardMaterial({ color: '#5d9834', roughness: 0.8, metalness: 0.02 });
  const flowerRedMat = new THREE.MeshStandardMaterial({ color: '#d94545', roughness: 0.9, metalness: 0.0 });
  const flowerPinkMat = new THREE.MeshStandardMaterial({ color: '#df7aa6', roughness: 0.9, metalness: 0.0 });
  const flagGreenMat = new THREE.MeshStandardMaterial({ color: '#5e8c38', roughness: 0.9, side: THREE.DoubleSide });
  const flagTanMat = new THREE.MeshStandardMaterial({ color: '#dfd2a6', roughness: 0.9, side: THREE.DoubleSide });
  const fenceMat = new THREE.MeshStandardMaterial({ color: '#6b4d2f', roughness: 0.88, metalness: 0.02 });
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#1f79bd',
    roughness: 0.14,
    metalness: 0.15,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const pondWaterMat = new THREE.MeshStandardMaterial({
    color: '#2584cc',
    roughness: 0.14,
    metalness: 0.12,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });
  const glassDarkMat = new THREE.MeshStandardMaterial({
    color: '#222b36',
    roughness: 0.25,
    metalness: 0.35,
  });
  mats.push(
    basaltMat, darkRoofMat, wheatMat, gardenMat, dockMat, sailMat,
    pathDirtMat, soilMat, pumpkinMat, melonMat, flowerRedMat, flowerPinkMat,
    flagGreenMat, flagTanMat, fenceMat, waterMat, pondWaterMat, glassDarkMat,
  );

  // Subtle glow halo sprite fallback
  const lanternHaloTex = createLanternHaloTexture(96);
  texs.push(lanternHaloTex);
  const lanternHaloMat = new THREE.SpriteMaterial({
    map: lanternHaloTex,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  mats.push(lanternHaloMat);

  const terrainGrid = new HollowVoxelGridBuilder({ cullFloorY: 999 });
  const voxelGrid = new HollowVoxelGridBuilder({ cullFloorY: -1 });
  const boxBatch = new HollowBoxBatchBuilder({ cullFloorY: -1 });
  const foliageExcludeZones: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [];

  const {
    stoneMat, mossyMat, cobbleMat, rawStoneMat, andesiteMat, mossBlockMat,
    oakMat, sprucePlanksMat, sandMat, dirtMat, grassBlockMats, spruceMats,
    crateMats, hayMats, lanternMat,
  } = shared;

  const addRegionCollider = (
    minX: number, minY: number, minZ: number,
    maxX: number, maxY: number, maxZ: number,
    surface: BlockSurfaceKind = 'stone',
    walkSolid = true,
  ) => {
    if (maxX <= minX || maxY <= minY || maxZ <= minZ) return;
    colliders.push({ minX, maxX, minY, maxY, minZ, maxZ, surface, walkSolid });
  };

  const placeVoxelRegion = (
    minX: number, minY: number, minZ: number,
    maxX: number, maxY: number, maxZ: number,
    mat: THREE.Material | THREE.Material[],
    surface: BlockSurfaceKind = 'stone',
    castShadow = true,
    addCollider = true,
  ) => {
    if (maxX <= minX || maxY <= minY || maxZ <= minZ) return;
    voxelGrid.fillBox(minX, minY, minZ, maxX, maxY, maxZ, mat, {
      opaque: true,
      castShadow,
      receiveShadow: true,
    });
    if (addCollider) {
      addRegionCollider(minX, minY, minZ, maxX, maxY, maxZ, surface, true);
    }
    if (mat === lanternMat) {
      const halo = new THREE.Sprite(lanternHaloMat);
      halo.position.set((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
      halo.scale.set(3.2, 3.2, 1);
      group.add(halo);
    }
  };

  const addWarmLight = (x: number, y: number, z: number, intensity = 1.6) => {
    const pt = new THREE.PointLight(ECLIPSE_CONSTANTS.COLORS.lanternEmissive, intensity, 11, 2);
    pt.position.set(x, y, z);
    pt.castShadow = false;
    group.add(pt);
  };

  const buildSupportPostToGround = (px: number, pz: number, topY: number, mat: THREE.Material | THREE.Material[]) => {
    const gY = Math.max(-1, getArenaTerrainY(px, pz) - 1);
    if (topY <= gY) return;
    placeVoxelRegion(px, gY, pz, px + 1, topY, pz + 1, mat, 'wood', true, true);
  };

  const buildWallWithOpenings = (
    axis: 'x' | 'z',
    fixedCoord: number,
    start: number,
    end: number,
    baseY: number,
    height: number,
    baseMat: THREE.Material | THREE.Material[],
    wallMat: THREE.Material | THREE.Material[],
    surface: BlockSurfaceKind,
    openings: Array<{ from: number; to: number; minY: number; maxY: number }>,
  ) => {
    const isOpen = (u: number, relY: number) =>
      openings.some((o) => u >= o.from && u < o.to && relY >= o.minY && relY < o.maxY);

    for (let u = start; u < end; u++) {
      let runStart = -1;
      for (let relY = 0; relY <= height; relY++) {
        const solid = relY < height && !isOpen(u, relY);
        if (solid) {
          const mat = relY === 0 ? baseMat : wallMat;
          if (axis === 'x') {
            voxelGrid.setVoxel(u, baseY + relY, fixedCoord, mat, { opaque: true, castShadow: true, receiveShadow: true });
          } else {
            voxelGrid.setVoxel(fixedCoord, baseY + relY, u, mat, { opaque: true, castShadow: true, receiveShadow: true });
          }
          if (runStart === -1) runStart = baseY + relY;
        } else if (runStart !== -1) {
          if (axis === 'x') {
            addRegionCollider(u, runStart, fixedCoord, u + 1, baseY + relY, fixedCoord + 1, surface, true);
          } else {
            addRegionCollider(fixedCoord, runStart, u, fixedCoord + 1, baseY + relY, u + 1, surface, true);
          }
          runStart = -1;
        }
      }
    }
  };

  const buildHouseFoundation = (minX: number, maxX: number, minZ: number, maxZ: number, padY: number) => {
    const floorDepthY = Math.max(-1, padY - 2);
    for (let ix = minX; ix < maxX; ix++) {
      for (let iz = minZ; iz < maxZ; iz++) {
        const isEdge = ix === minX || ix === maxX - 1 || iz === minZ || iz === maxZ - 1;
        const h = hash2(ix, iz, 503);
        const fMat = h > 0.65 ? mossyMat : h > 0.35 ? cobbleMat : rawStoneMat;
        const startY = isEdge ? floorDepthY : padY - 1;
        for (let y = startY; y < padY; y++) {
          voxelGrid.setVoxel(ix, y, iz, y === padY - 1 && !isEdge ? oakMat : fMat, {
            opaque: true,
            castShadow: true,
            receiveShadow: true,
          });
        }
      }
    }
  };

  // Steep dark-timber pitched gable roof with overhanging eaves (signature preview village look!)
  const buildTimberGableRoof = (
    minX: number, maxX: number, minZ: number, maxZ: number,
    baseY: number, ridgeAxis: 'x' | 'z', gableMat: THREE.Material,
  ) => {
    const span = ridgeAxis === 'x' ? maxZ - minZ : maxX - minX;
    const layers = Math.ceil(span / 2);
    for (let step = 0; step < layers; step++) {
      const y = baseY + step;
      if (ridgeAxis === 'x') {
        const z0 = minZ + step;
        const z1 = maxZ - step;
        if (z1 <= z0) break;
        placeVoxelRegion(minX - 1, y, z0 - (step === 0 ? 1 : 0), maxX + 1, y + 1, z0 + 1, darkRoofMat, 'wood', true, false);
        placeVoxelRegion(minX - 1, y, z1 - 1, maxX + 1, y + 1, z1 + (step === 0 ? 1 : 0), darkRoofMat, 'wood', true, false);
        if (step > 0 && z1 - z0 > 2) {
          placeVoxelRegion(minX, y, z0 + 1, minX + 1, y + 1, z1 - 1, gableMat, 'wood', true, false);
          placeVoxelRegion(maxX - 1, y, z0 + 1, maxX, y + 1, z1 - 1, gableMat, 'wood', true, false);
        }
        if (z1 - z0 <= 2) {
          placeVoxelRegion(minX - 1, y, z0, maxX + 1, y + 1, z1, darkRoofMat, 'wood', true, false);
        }
      } else {
        const x0 = minX + step;
        const x1 = maxX - step;
        if (x1 <= x0) break;
        placeVoxelRegion(x0 - (step === 0 ? 1 : 0), y, minZ - 1, x0 + 1, y + 1, maxZ + 1, darkRoofMat, 'wood', true, false);
        placeVoxelRegion(x1 - 1, y, minZ - 1, x1 + (step === 0 ? 1 : 0), y + 1, maxZ + 1, darkRoofMat, 'wood', true, false);
        if (step > 0 && x1 - x0 > 2) {
          placeVoxelRegion(x0 + 1, y, minZ, x1 - 1, y + 1, minZ + 1, gableMat, 'wood', true, false);
          placeVoxelRegion(x0 + 1, y, maxZ - 1, x1 - 1, y + 1, maxZ, gableMat, 'wood', true, false);
        }
        if (x1 - x0 <= 2) {
          placeVoxelRegion(x0, y, minZ - 1, x1, y + 1, maxZ + 1, darkRoofMat, 'wood', true, false);
        }
      }
    }
    addRegionCollider(minX, baseY, minZ, maxX, baseY + layers, maxZ, 'wood', true);
  };

  // Helper to build a classic preview medieval timber village cottage
  const buildVillageCottage = (opts: {
    padId: string;
    ridgeAxis: 'x' | 'z';
    doorFace: 'n' | 's' | 'e' | 'w';
    wallMat?: THREE.Material;
    chimneyCorner?: 'nw' | 'ne' | 'sw' | 'se';
    addLantern?: boolean;
  }) => {
    const pad = HOUSE_PADS.find((p) => p.id === opts.padId)!;
    const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, padY: py } = pad;
    const wMat = opts.wallMat ?? oakMat;
    foliageExcludeZones.push({ minX: x0 - 1.8, maxX: x1 + 1.8, minZ: z0 - 1.8, maxZ: z1 + 1.8 });
    buildHouseFoundation(x0, x1, z0, z1, py);

    // Dark spruce corner log posts
    placeVoxelRegion(x0, py, z0, x0 + 1, py + 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, py, z0, x1, py + 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x0, py, z1 - 1, x0 + 1, py + 4, z1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, py, z1 - 1, x1, py + 4, z1, spruceMats, 'wood');

    const midX = Math.floor((x0 + x1) * 0.5);
    const midZ = Math.floor((z0 + z1) * 0.5);
    const doorOpenX = [{ from: midX - 1, to: midX + 1, minY: 0, maxY: 3 }];
    const doorOpenZ = [{ from: midZ - 1, to: midZ + 1, minY: 0, maxY: 3 }];
    const winOpenX = [{ from: midX - 1, to: midX + 1, minY: 1, maxY: 3 }];
    const winOpenZ = [{ from: midZ - 1, to: midZ + 1, minY: 1, maxY: 3 }];

    buildWallWithOpenings('x', z0, x0 + 1, x1 - 1, py, 4, cobbleMat, wMat, 'wood', opts.doorFace === 'n' ? doorOpenX : winOpenX);
    buildWallWithOpenings('x', z1 - 1, x0 + 1, x1 - 1, py, 4, cobbleMat, wMat, 'wood', opts.doorFace === 's' ? doorOpenX : winOpenX);
    buildWallWithOpenings('z', x0, z0 + 1, z1 - 1, py, 4, cobbleMat, wMat, 'wood', opts.doorFace === 'w' ? doorOpenZ : winOpenZ);
    buildWallWithOpenings('z', x1 - 1, z0 + 1, z1 - 1, py, 4, cobbleMat, wMat, 'wood', opts.doorFace === 'e' ? doorOpenZ : winOpenZ);

    // Subtle dark window shutters inside non-door windows
    if (opts.doorFace !== 'n') boxBatch.addBox({ x: midX, y: py + 1.1, z: z0 + 0.5, w: 1.9, h: 1.8, d: 0.25, mat: glassDarkMat, occluder: false });
    if (opts.doorFace !== 's') boxBatch.addBox({ x: midX, y: py + 1.1, z: z1 - 0.5, w: 1.9, h: 1.8, d: 0.25, mat: glassDarkMat, occluder: false });
    if (opts.doorFace !== 'w') boxBatch.addBox({ x: x0 + 0.5, y: py + 1.1, z: midZ, w: 0.25, h: 1.8, d: 1.9, mat: glassDarkMat, occluder: false });
    if (opts.doorFace !== 'e') boxBatch.addBox({ x: x1 - 0.5, y: py + 1.1, z: midZ, w: 0.25, h: 1.8, d: 1.9, mat: glassDarkMat, occluder: false });

    buildTimberGableRoof(x0, x1, z0, z1, py + 4, opts.ridgeAxis, wMat);

    // Optional stone chimney
    if (opts.chimneyCorner) {
      const cx = opts.chimneyCorner.includes('w') ? x0 + 1 : x1 - 2;
      const cz = opts.chimneyCorner.includes('n') ? z0 + 1 : z1 - 2;
      placeVoxelRegion(cx, py, cz, cx + 1, py + 9, cz + 1, cobbleMat, 'stone', true, true);
      placeVoxelRegion(cx, py + 9, cz, cx + 1, py + 10, cz + 1, rawStoneMat, 'stone', true, false);
    }

    // Small warm lantern hanging beside doorway
    if (opts.addLantern) {
      const lx = opts.doorFace === 'e' ? x1 : opts.doorFace === 'w' ? x0 - 1 : midX + 1;
      const lz = opts.doorFace === 's' ? z1 : opts.doorFace === 'n' ? z0 - 1 : midZ + 1;
      placeVoxelRegion(lx, py + 2, lz, lx + 1, py + 3, lz + 1, lanternMat, 'stone', false, false);
      addWarmLight(lx + 0.5, py + 2.5, lz + 0.5, 1.5);
    }
  };

  // ────────── 1. SCULPTED 112×112 BASTION ISLAND TERRAIN ──────────
  for (let iz = -ARENA_HALF; iz <= ARENA_HALF; iz++) {
    for (let ix = -ARENA_HALF; ix <= ARENA_HALF; ix++) {
      const topY = getArenaTerrainY(ix, iz, 'emerald_island');
      if (topY < 0) continue;

      const nE = getArenaTerrainY(ix + 1, iz, 'emerald_island');
      const nW = getArenaTerrainY(ix - 1, iz, 'emerald_island');
      const nS = getArenaTerrainY(ix, iz + 1, 'emerald_island');
      const nN = getArenaTerrainY(ix, iz - 1, 'emerald_island');
      const minNeighbor = Math.min(nE, nW, nS, nN);

      const startY = Math.max(-1, Math.min(topY - 1, minNeighbor));
      const onCobble = topY >= 1 && isOnVillageTrail(ix + 0.5, iz + 0.5);
      const onDirt = topY >= 1 && !onCobble && isOnBastionDirtPath(ix + 0.5, iz + 0.5);
      const isSouthEastBasaltCliff = iz >= 24 && ix >= 0 && ix <= 38 && topY - minNeighbor >= 2;
      const isRiverBank = (nE < 0 || nW < 0 || nS < 0 || nN < 0) && ix < -6 && iz > -20;
      const h = hash2(ix, iz, 911);

      for (let y = startY; y < topY; y++) {
        const isTop = y === topY - 1;
        let mat: THREE.Material | THREE.Material[];

        if (topY === 0) {
          mat = sandMat;
        } else if (isTop) {
          if (onCobble && h > 0.18) {
            mat = h > 0.72 ? mossyMat : h > 0.44 ? cobbleMat : andesiteMat;
          } else if (onDirt && h > 0.16) {
            mat = h > 0.68 ? dirtMat : pathDirtMat;
          } else if (isRiverBank && h > 0.55) {
            mat = sandMat;
          } else {
            mat = grassBlockMats;
          }
        } else {
          const depth = topY - 1 - y;
          if (isSouthEastBasaltCliff && depth >= 1) {
            mat = h > 0.3 ? basaltMat : andesiteMat;
          } else if (depth >= 2 || (topY >= 5 && h > 0.35)) {
            mat = h > 0.62 ? andesiteMat : h > 0.85 ? mossBlockMat : rawStoneMat;
          } else {
            mat = dirtMat;
          }
        }
        terrainGrid.setVoxel(ix, y, iz, mat, {
          opaque: true,
          castShadow: true,
          receiveShadow: true,
        });
      }
    }
  }

  // Add distinct vertical fluted basalt cliff columns along the SE sea cliff edge (signature preview detail!)
  const basaltClusters: Array<[number, number, number]> = [
    [-2, 36, 4], [2, 37, 5], [5, 38, 4], [10, 38, 5], [14, 38, 5],
    [18, 37, 5], [22, 36, 5], [26, 35, 5], [30, 33, 4], [33, 30, 4],
  ];
  for (const [bx, bz, bh] of basaltClusters) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = 0; dz <= 1; dz++) {
        const colH = Math.max(2, bh - Math.abs(dx) - dz);
        placeVoxelRegion(bx + dx, -1, bz + dz, bx + dx + 1, colH, bz + dz + 1, (dx + dz) % 2 === 0 ? basaltMat : andesiteMat, 'stone', true, true);
      }
    }
  }

  // ────────── 2. SHIMMERING RIVER & POND WATER INSIDE ISLAND BOUNDS ──────────
  // Single clean water quad spanning [-ARENA_HALF..ARENA_HALF] sitting at ISLAND_WATER_Y (-0.38)
  // Renders inside carved river channel & central-west pond cleanly right up to the sandy banks!
  const islandWaterGeo = new THREE.PlaneGeometry(ARENA_HALF * 2, ARENA_HALF * 2);
  islandWaterGeo.rotateX(-Math.PI / 2);
  const islandWaterMesh = new THREE.Mesh(islandWaterGeo, waterMat);
  islandWaterMesh.position.set(-0.5, ISLAND_WATER_Y, -0.5);
  islandWaterMesh.receiveShadow = false;
  islandWaterMesh.renderOrder = 1;
  group.add(islandWaterMesh);
  geos.push(islandWaterGeo);

  // Opaque shallow turquoise-sand seabed under river channel & pond
  const riverBedMat = new THREE.MeshStandardMaterial({ color: '#4c8ea8', roughness: 0.92, metalness: 0.02 });
  mats.push(riverBedMat);
  const riverBedGeo = new THREE.PlaneGeometry(ARENA_HALF * 2, ARENA_HALF * 2);
  riverBedGeo.rotateX(-Math.PI / 2);
  const riverBedMesh = new THREE.Mesh(riverBedGeo, riverBedMat);
  riverBedMesh.position.set(-0.5, ISLAND_WATER_Y - 0.58, -0.5);
  riverBedMesh.receiveShadow = false;
  group.add(riverBedMesh);
  geos.push(riverBedGeo);

  // ────────── 3. EXACT 7 VILLAGE HOUSES MATCHING PREVIEW ──────────
  // (1) Lower-left Dockside Square Cabin (hipped pyramid oak roof, stone doorway facing SW dock)
  {
    const pad = HOUSE_PADS.find((p) => p.id === 'dock_cabin')!;
    const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, padY: py } = pad;
    foliageExcludeZones.push({ minX: x0 - 1.6, maxX: x1 + 1.6, minZ: z0 - 1.6, maxZ: z1 + 1.6 });
    buildHouseFoundation(x0, x1, z0, z1, py);
    placeVoxelRegion(x0, py, z0, x0 + 1, py + 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, py, z0, x1, py + 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x0, py, z1 - 1, x0 + 1, py + 4, z1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, py, z1 - 1, x1, py + 4, z1, spruceMats, 'wood');
    buildWallWithOpenings('x', z1 - 1, x0 + 1, x1 - 1, py, 4, cobbleMat, oakMat, 'wood', [
      { from: x0 + 2, to: x0 + 4, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('z', x1 - 1, z0 + 1, z1 - 1, py, 4, cobbleMat, oakMat, 'wood', [
      { from: z0 + 2, to: z0 + 4, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z0, x0 + 1, x1 - 1, py, 4, cobbleMat, oakMat, 'wood', [
      { from: x0 + 2, to: x0 + 4, minY: 1, maxY: 3 },
    ]);
    buildWallWithOpenings('z', x0, z0 + 1, z1 - 1, py, 4, cobbleMat, oakMat, 'wood', [
      { from: z0 + 2, to: z0 + 4, minY: 1, maxY: 3 },
    ]);
    // Pyramid / hipped warm oak roof matching dockside cabin in preview!
    placeVoxelRegion(x0 - 1, py + 4, z0 - 1, x1 + 1, py + 5, z1 + 1, oakMat, 'wood', true, true);
    placeVoxelRegion(x0, py + 5, z0, x1, py + 6, z1, oakMat, 'wood', true, false);
    placeVoxelRegion(x0 + 1, py + 6, z0 + 1, x1 - 1, py + 7, z1 - 1, oakMat, 'wood', true, false);
    placeVoxelRegion(x0 + 2, py + 7, z0 + 2, x1 - 2, py + 8, z1 - 2, sprucePlanksMat, 'wood', true, false);
    placeVoxelRegion(x0 + 1, py, z0 + 1, x0 + 2, py + 2, z0 + 2, crateMats, 'wood');
    placeVoxelRegion(x1, py + 2, z1 - 2, x1 + 1, py + 3, z1 - 1, lanternMat, 'stone', false, false);
  }

  // (2) Lower West-Bank Cottage
  buildVillageCottage({ padId: 'west_cottage_s', ridgeAxis: 'z', doorFace: 'e', wallMat: oakMat, chimneyCorner: 'nw', addLantern: true });
  // (3) Upper West-Bank Cottage
  buildVillageCottage({ padId: 'west_cottage_n', ridgeAxis: 'x', doorFace: 's', wallMat: oakMat, chimneyCorner: 'nw', addLantern: false });
  // (4) North-Center Large Village Hall / Farmhouse
  buildVillageCottage({ padId: 'village_hall', ridgeAxis: 'x', doorFace: 's', wallMat: oakMat, chimneyCorner: 'ne', addLantern: true });
  // (5) Center-East Cottage facing West onto plaza
  buildVillageCottage({ padId: 'east_cottage_mid', ridgeAxis: 'z', doorFace: 'w', wallMat: oakMat, chimneyCorner: 'se', addLantern: true });
  // (6) Far-East Cottage below Watchtower stairs
  buildVillageCottage({ padId: 'east_cottage_ne', ridgeAxis: 'x', doorFace: 'w', wallMat: oakMat, chimneyCorner: 'ne', addLantern: false });
  // (7) South-Center Front Cottage facing North into plaza
  buildVillageCottage({ padId: 'south_cottage', ridgeAxis: 'x', doorFace: 'n', wallMat: sprucePlanksMat, chimneyCorner: 'sw', addLantern: true });

  // Small stone Village Well beside the Far-East cottage (visible in preview!)
  {
    const wx = 12;
    const wz = 1;
    const wy = 2;
    placeVoxelRegion(wx, wy, wz, wx + 3, wy + 1, wz + 3, cobbleMat, 'stone');
    boxBatch.addBox({ x: wx + 1.5, y: wy + 0.65, z: wz + 1.5, w: 1.0, h: 0.4, d: 1.0, mat: pondWaterMat, occluder: false });
    buildSupportPostToGround(wx, wz, wy + 3, fenceMat);
    buildSupportPostToGround(wx + 2, wz + 2, wy + 3, fenceMat);
    placeVoxelRegion(wx, wy + 3, wz, wx + 3, wy + 4, wz + 3, darkRoofMat, 'wood', true, false);
    foliageExcludeZones.push({ minX: wx - 1, maxX: wx + 4, minZ: wz - 1, maxZ: wz + 4 });
  }

  // ────────── 4. HERO NE HIGHLAND STONE WATCHTOWER ──────────
  {
    const pad = HOUSE_PADS.find((p) => p.id === 'watchtower_ne')!;
    const cx = Math.floor((pad.minX + pad.maxX) * 0.5); // 27
    const cz = Math.floor((pad.minZ + pad.maxZ) * 0.5); // -25
    const baseY = pad.padY; // 8
    foliageExcludeZones.push({ minX: pad.minX - 3, maxX: pad.maxX + 3, minZ: pad.minZ - 3, maxZ: pad.maxZ + 3 });

    const pickTowerStone = (x: number, y: number, z: number) => {
      const n = hash2(x * 3 + y, z * 5 - y, 709);
      if (y < baseY + 4 && n > 0.52) return mossyMat;
      if (n > 0.78) return mossBlockMat;
      if (n > 0.54) return mossyMat;
      if (n > 0.28) return cobbleMat;
      return stoneMat;
    };

    // Flared mossy stone buttressed plinth anchored firmly down into hill slope
    for (let dx = -4; dx <= 4; dx++) {
      for (let dz = -4; dz <= 4; dz++) {
        if (Math.abs(dx) === 4 && Math.abs(dz) === 4) continue;
        const isEdge = Math.abs(dx) === 4 || Math.abs(dz) === 4;
        const isCorner = Math.abs(dx) === 3 && Math.abs(dz) === 3;
        const top = isEdge ? baseY + 2 : isCorner ? baseY + 4 : baseY + 1;
        for (let y = baseY - 2; y < top; y++) {
          voxelGrid.setVoxel(cx + dx, y, cz + dz, pickTowerStone(cx + dx, y, cz + dz), {
            opaque: true, castShadow: true, receiveShadow: true,
          });
        }
      }
    }
    addRegionCollider(cx - 3, baseY, cz - 3, cx + 4, baseY + 14, cz + 4, 'stone', true);

    // Tall tapered mixed stone/mossy shaft (y = baseY+1 .. baseY+12)
    for (let y = baseY + 1; y < baseY + 12; y++) {
      const r = y < baseY + 5 ? 3 : 2;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          // Leave rounded octagonal corners
          if (Math.abs(dx) === r && Math.abs(dz) === r && r === 3) continue;
          // Hollow interior shaft except outer wall ring
          if (Math.abs(dx) < r && Math.abs(dz) < r) continue;
          // Arched SW doorway facing incoming dirt trail
          if (dz === r && Math.abs(dx) <= 1 && y >= baseY && y < baseY + 3) continue;
          // Recessed vertical arrow slits
          const isSlit = (dx === 0 || dz === 0) && (y === baseY + 6 || y === baseY + 9);
          if (isSlit) {
            voxelGrid.setVoxel(cx + dx, y, cz + dz, glassDarkMat, { opaque: true, castShadow: false, receiveShadow: true });
            continue;
          }
          voxelGrid.setVoxel(cx + dx, y, cz + dz, pickTowerStone(cx + dx, y, cz + dz), {
            opaque: true, castShadow: true, receiveShadow: true,
          });
        }
      }
    }

    // Wooden arched entrance doorway porch facing SW
    placeVoxelRegion(cx - 1, baseY, cz + 3, cx + 2, baseY + 1, cz + 5, cobbleMat, 'stone', true, true);
    placeVoxelRegion(cx - 1, baseY + 1, cz + 4, cx, baseY + 3, cz + 5, spruceMats, 'wood', true, true);
    placeVoxelRegion(cx + 1, baseY + 1, cz + 4, cx + 2, baseY + 3, cz + 5, spruceMats, 'wood', true, true);
    placeVoxelRegion(cx - 1, baseY + 3, cz + 3, cx + 2, baseY + 4, cz + 5, darkRoofMat, 'wood', true, false);
    placeVoxelRegion(cx, baseY + 2, cz + 4, cx + 1, baseY + 3, cz + 5, lanternMat, 'stone', false, false);
    addWarmLight(cx + 0.5, baseY + 2.5, cz + 4.5, 1.9);

    // Flared cantilevered stone battlements / parapet at y = baseY+12..baseY+14
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        if (Math.abs(dx) === 3 && Math.abs(dz) === 3) continue;
        voxelGrid.setVoxel(cx + dx, baseY + 12, cz + dz, pickTowerStone(cx + dx, baseY + 12, cz + dz), {
          opaque: true, castShadow: true, receiveShadow: true,
        });
        const isEdge = Math.abs(dx) === 3 || Math.abs(dz) === 3;
        if (isEdge && (dx + dz) % 2 === 0) {
          voxelGrid.setVoxel(cx + dx, baseY + 13, cz + dz, stoneMat, {
            opaque: true, castShadow: true, receiveShadow: true,
          });
        }
      }
    }

    // Timber observation deck + spruce corner posts + wide dark pitched canopy roof
    const deckY = baseY + 13;
    const roofY = baseY + 16;
    placeVoxelRegion(cx - 2, deckY, cz - 2, cx - 1, roofY, cz - 1, spruceMats, 'wood', true, false);
    placeVoxelRegion(cx + 2, deckY, cz - 2, cx + 3, roofY, cz - 1, spruceMats, 'wood', true, false);
    placeVoxelRegion(cx - 2, deckY, cz + 2, cx - 1, roofY, cz + 3, spruceMats, 'wood', true, false);
    placeVoxelRegion(cx + 2, deckY, cz + 2, cx + 3, roofY, cz + 3, spruceMats, 'wood', true, false);
    placeVoxelRegion(cx, deckY + 1, cz, cx + 1, deckY + 2, cz + 1, lanternMat, 'stone', false, false);

    // Flared pyramid dark wood canopy roof
    placeVoxelRegion(cx - 4, roofY, cz - 4, cx + 5, roofY + 1, cz + 5, darkRoofMat, 'wood', true, false);
    placeVoxelRegion(cx - 3, roofY + 1, cz - 3, cx + 4, roofY + 2, cz + 4, darkRoofMat, 'wood', true, false);
    placeVoxelRegion(cx - 2, roofY + 2, cz - 2, cx + 3, roofY + 3, cz + 3, darkRoofMat, 'wood', true, false);
    placeVoxelRegion(cx - 1, roofY + 3, cz - 1, cx + 2, roofY + 4, cz + 2, darkRoofMat, 'wood', true, false);

    // Tall flagpole flying iconic green & tan banner flag
    boxBatch.addBox({ x: cx + 0.5, y: roofY + 4, z: cz + 0.5, w: 0.25, h: 4.4, d: 0.25, mat: spruceMats[0] });
    boxBatch.addBox({ x: cx + 1.9, y: roofY + 6.9, z: cz + 0.5, w: 2.5, h: 1.4, d: 0.16, mat: flagGreenMat, occluder: false });
    boxBatch.addBox({ x: cx + 2.7, y: roofY + 7.1, z: cz + 0.5, w: 1.1, h: 0.7, d: 0.18, mat: flagTanMat, occluder: false });
  }

  // ────────── 5. FARMS: 2 GOLDEN WHEAT FIELDS + 1 VEGETABLE/PUMPKIN PATCH ──────────
  const buildWheatFarm = (f: { minX: number; maxX: number; minZ: number; maxZ: number; y: number }) => {
    foliageExcludeZones.push({ minX: f.minX - 1.2, maxX: f.maxX + 1.2, minZ: f.minZ - 1.2, maxZ: f.maxZ + 1.2 });
    const midX = Math.floor((f.minX + f.maxX) * 0.5);
    for (let ix = f.minX; ix < f.maxX; ix++) {
      for (let iz = f.minZ; iz < f.maxZ; iz++) {
        const isBorder = ix === f.minX || ix === f.maxX - 1 || iz === f.minZ || iz === f.maxZ - 1;
        if (isBorder) {
          boxBatch.addBox({ x: ix + 0.5, y: f.y, z: iz + 0.5, w: 1, h: 0.45, d: 1, mat: spruceMats[0] });
        } else if (ix === midX) {
          // Thin water irrigation channel splitting wheat bed cleanly
          boxBatch.addBox({ x: ix + 0.5, y: f.y - 0.1, z: iz + 0.5, w: 0.9, h: 0.2, d: 0.9, mat: pondWaterMat, occluder: false });
        } else {
          boxBatch.addBox({ x: ix + 0.5, y: f.y, z: iz + 0.5, w: 0.98, h: 0.78, d: 0.98, mat: wheatMat });
        }
      }
    }
  };
  buildWheatFarm(BASTION_FARMS.wheatSouth);
  buildWheatFarm(BASTION_FARMS.wheatEast);

  // Lush fenced vegetable / pumpkin / melon patch SE of center-east house
  {
    const g = BASTION_FARMS.gardenPatch;
    foliageExcludeZones.push({ minX: g.minX - 1.2, maxX: g.maxX + 1.2, minZ: g.minZ - 1.2, maxZ: g.maxZ + 1.2 });
    for (let ix = g.minX; ix < g.maxX; ix++) {
      for (let iz = g.minZ; iz < g.maxZ; iz++) {
        const isBorder = ix === g.minX || ix === g.maxX - 1 || iz === g.minZ || iz === g.maxZ - 1;
        if (isBorder) {
          // Open entrance gap on north edge
          if (iz === g.minZ && (ix === g.minX + 3 || ix === g.minX + 4)) continue;
          boxBatch.addBox({ x: ix + 0.5, y: g.y, z: iz + 0.5, w: 0.24, h: 1.05, d: 0.24, mat: fenceMat });
          if (ix < g.maxX - 1 && (iz === g.minZ || iz === g.maxZ - 1)) {
            boxBatch.addBox({ x: ix + 1.0, y: g.y + 0.65, z: iz + 0.5, w: 0.9, h: 0.14, d: 0.14, mat: fenceMat });
          }
          if (iz < g.maxZ - 1 && (ix === g.minX || ix === g.maxX - 1)) {
            boxBatch.addBox({ x: ix + 0.5, y: g.y + 0.65, z: iz + 1.0, w: 0.14, h: 0.14, d: 0.9, mat: fenceMat });
          }
        } else {
          // Soil rows + pumpkins + melons + red/pink garden flowers
          boxBatch.addBox({ x: ix + 0.5, y: g.y, z: iz + 0.5, w: 0.98, h: 0.22, d: 0.98, mat: (ix + iz) % 2 === 0 ? gardenMat : soilMat });
          const r = hash2(ix, iz, 353);
          if (r > 0.84) {
            boxBatch.addBox({ x: ix + 0.5, y: g.y + 0.22, z: iz + 0.5, w: 0.72, h: 0.68, d: 0.72, mat: pumpkinMat });
          } else if (r > 0.7) {
            boxBatch.addBox({ x: ix + 0.5, y: g.y + 0.22, z: iz + 0.5, w: 0.74, h: 0.66, d: 0.74, mat: melonMat });
          } else if (r > 0.56) {
            boxBatch.addBox({ x: ix + 0.5, y: g.y + 0.22, z: iz + 0.5, w: 0.35, h: 0.45, d: 0.35, mat: r > 0.63 ? flowerRedMat : flowerPinkMat, occluder: false });
          }
        }
      }
    }
  }

  // ────────── 6. VILLAGE PLAZA PROPS: LANTERN POSTS, MARKET CRATES, HAY, FENCES ──────────
  const placeLanternPost = (lx: number, lz: number) => {
    const gy = Math.max(0, getArenaTerrainY(lx, lz, 'emerald_island'));
    boxBatch.addBox({ x: lx + 0.5, y: gy, z: lz + 0.5, w: 0.26, h: 3.1, d: 0.26, mat: fenceMat });
    boxBatch.addBox({ x: lx + 0.9, y: gy + 2.85, z: lz + 0.5, w: 0.95, h: 0.22, d: 0.22, mat: fenceMat });
    boxBatch.addBox({ x: lx + 1.25, y: gy + 2.35, z: lz + 0.5, w: 0.42, h: 0.45, d: 0.42, mat: lanternMat, occluder: false });
    addWarmLight(lx + 1.25, gy + 2.45, lz + 0.5, 1.7);
  };
  placeLanternPost(-5, 9);
  placeLanternPost(3, 5);
  placeLanternPost(-13, 21);
  placeLanternPost(11, 8);
  placeLanternPost(-1, 14);

  // Market stall / crate & hay clusters inside village courtyard
  const placeMarketCluster = (cx: number, cz: number, isHay = false) => {
    const gy = Math.max(1, getArenaTerrainY(cx, cz, 'emerald_island'));
    placeVoxelRegion(cx, gy, cz, cx + 1, gy + 1, cz + 1, isHay ? hayMats : crateMats, 'wood', true, true);
    placeVoxelRegion(cx + 1, gy, cz, cx + 2, gy + 2, cz + 1, isHay ? crateMats : hayMats, 'wood', true, true);
  };
  placeMarketCluster(-2, 4);
  placeMarketCluster(5, 2, true);
  placeMarketCluster(-9, 17, true);
  placeMarketCluster(15, 7);

  // ────────── 7. TWO WOODEN WATERFRONT DOCKS & 3 MOORED SAILBOATS ──────────
  const buildWoodenDock = (x0: number, z0: number, x1: number, z1: number, deckY: number) => {
    // Timber plank deck
    boxBatch.addBox({
      x: (x0 + x1) * 0.5,
      y: deckY,
      z: (z0 + z1) * 0.5,
      w: x1 - x0,
      h: 0.4,
      d: z1 - z0,
      mat: dockMat,
    });
    addRegionCollider(x0, deckY, z0, x1, deckY + 0.4, z1, 'wood', true);
    // Corner support pilings descending cleanly into seabed
    const posts: Array<[number, number]> = [
      [x0 + 0.35, z0 + 0.35],
      [x1 - 0.35, z0 + 0.35],
      [x0 + 0.35, z1 - 0.35],
      [x1 - 0.35, z1 - 0.35],
    ];
    for (const [px, pz] of posts) {
      boxBatch.addBox({ x: px, y: ISLAND_WATER_Y - 1.2, z: pz, w: 0.42, h: deckY - (ISLAND_WATER_Y - 1.2) + 1.0, d: 0.42, mat: spruceMats[0] });
    }
    foliageExcludeZones.push({ minX: x0 - 1, maxX: x1 + 1, minZ: z0 - 1, maxZ: z1 + 1 });
  };

  // Main SW river-mouth pier (descending right from dockside stairs)
  buildWoodenDock(-26, 37, -22, 47, 0.35);
  // West sandy beach side jetty
  buildWoodenDock(-41, 31, -33, 34, 0.35);

  // Detailed multi-part voxel wooden sailboats moored beside both docks
  const buildSailboat = (cx: number, cz: number, yawRad: number, scale = 1.0) => {
    const boat = new THREE.Group();
    boat.position.set(cx, ISLAND_WATER_Y + 0.05, cz);
    boat.rotation.y = yawRad;
    boat.scale.setScalar(scale);

    const addPart = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      geos.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      boat.add(mesh);
    };

    // Stepped curved dark oak hull
    addPart(2.2, 0.7, 5.4, 0, 0.15, 0, sprucePlanksMat);
    addPart(2.6, 0.55, 4.4, 0, 0.48, -0.1, oakMat);
    addPart(1.6, 0.5, 1.2, 0, 0.45, -2.7, sprucePlanksMat); // tapered bow
    addPart(0.9, 0.45, 0.9, 0, 0.6, -3.5, sprucePlanksMat);  // bow prow
    addPart(1.9, 0.55, 0.8, 0, 0.55, 2.7, sprucePlanksMat); // stern cabin rail
    // Central wooden mast & yardarm
    addPart(0.28, 4.9, 0.28, 0, 2.8, -0.2, spruceMats[0]);
    addPart(3.4, 0.22, 0.22, 0, 4.5, -0.05, spruceMats[0]);
    addPart(3.2, 0.18, 0.18, 0, 1.8, -0.05, spruceMats[0]);
    // Billowing crisp white woven canvas sail (curved slightly with 2 panels)
    addPart(3.1, 2.6, 0.14, 0, 3.15, 0.15, sailMat);
    addPart(2.2, 1.4, 0.12, 0, 3.15, 0.28, sailMat);
    // Warm bow lantern
    addPart(0.32, 0.34, 0.32, 0, 1.05, -2.5, lanternMat);

    group.add(boat);
  };

  buildSailboat(-29, 43, 0.4, 1.05);
  buildSailboat(-20, 45, -0.35, 0.95);
  buildSailboat(-43, 35, 1.1, 1.0);

  // ────────── 8. EXACT PREVIEW-MATCHED TREES, BUSHES & OPEN NW MEADOW ──────────
  const bastionTrees: CustomTreePlacement[] = [
    // Iconic single center plaza shade tree!
    { x: 1, z: 7, kind: 'oak_classic', height: 5, seed: 501, ignoreTrail: true, ignoreExclude: true },

    // Dense lush SE cliff forest overlooking basalt sea cliffs
    { x: 6, z: 26, kind: 'oak_tall', height: 6, seed: 511 },
    { x: 11, z: 28, kind: 'oak_wide', height: 4, seed: 512 },
    { x: 16, z: 27, kind: 'oak_tall', height: 7, seed: 513 },
    { x: 21, z: 28, kind: 'oak_classic', height: 5, seed: 514 },
    { x: 26, z: 26, kind: 'oak_tall', height: 6, seed: 515 },
    { x: 14, z: 32, kind: 'oak_classic', height: 5, seed: 516 },
    { x: 3, z: 30, kind: 'birch', height: 5, seed: 517 },
    { x: -1, z: 27, kind: 'birch', height: 5, seed: 518 },
    { x: -7, z: 29, kind: 'oak_classic', height: 4, seed: 519 },
    { x: -14, z: 31, kind: 'birch', height: 5, seed: 520 },

    // Lush SW river peninsula cluster
    { x: -34, z: 22, kind: 'oak_tall', height: 6, seed: 521 },
    { x: -39, z: 16, kind: 'oak_wide', height: 4, seed: 522 },
    { x: -32, z: 14, kind: 'oak_classic', height: 5, seed: 523 },
    { x: -29, z: 20, kind: 'birch', height: 5, seed: 524 },
    { x: -36, z: 26, kind: 'oak_classic', height: 5, seed: 525 },
    { x: -28, z: 10, kind: 'birch', height: 5, seed: 526 },

    // West hillside & riverbank oaks/birches
    { x: -36, z: 3, kind: 'oak_tall', height: 6, seed: 531 },
    { x: -31, z: -2, kind: 'oak_wide', height: 5, seed: 532 },
    { x: -38, z: -7, kind: 'oak_classic', height: 5, seed: 533 },
    { x: -42, z: 1, kind: 'oak_classic', height: 5, seed: 534 },
    { x: -33, z: -12, kind: 'birch', height: 6, seed: 535 },
    { x: -27, z: -9, kind: 'oak_classic', height: 5, seed: 536 },
    { x: -39, z: -16, kind: 'oak_tall', height: 6, seed: 537 },
    { x: -28, z: -18, kind: 'birch', height: 5, seed: 538 },

    // Signature sentinel trees crowning the otherwise OPEN NW grassy hill ridge!
    { x: -23, z: -34, kind: 'oak_tall', height: 7, seed: 541 },
    { x: -16, z: -36, kind: 'oak_classic', height: 5, seed: 542 },
    { x: -28, z: -30, kind: 'oak_classic', height: 5, seed: 543 },

    // North valley behind village & pond
    { x: -4, z: -18, kind: 'oak_tall', height: 6, seed: 551 },
    { x: 5, z: -18, kind: 'oak_classic', height: 5, seed: 552 },
    { x: 11, z: -24, kind: 'oak_wide', height: 5, seed: 553 },
    { x: 15, z: -31, kind: 'oak_classic', height: 5, seed: 554 },
    { x: 3, z: -28, kind: 'oak_tall', height: 6, seed: 555 },
    { x: -9, z: -25, kind: 'birch', height: 5, seed: 556 },
    { x: 10, z: -12, kind: 'birch', height: 6, seed: 557 },

    // NE Watchtower flank trees (framing the bluff without blocking approach!)
    { x: 37, z: -26, kind: 'oak_classic', height: 5, seed: 561 },
    { x: 38, z: -16, kind: 'oak_tall', height: 6, seed: 562 },
    { x: 19, z: -35, kind: 'oak_tall', height: 6, seed: 563 },
    { x: 32, z: -36, kind: 'oak_classic', height: 5, seed: 564 },

    // Dramatic Far-East coastal cliff oak & East meadow cluster
    { x: 40, z: -4, kind: 'oak_tall', height: 8, seed: 571 },
    { x: 35, z: 7, kind: 'oak_classic', height: 5, seed: 572 },
    { x: 37, z: 16, kind: 'oak_tall', height: 6, seed: 573 },
    { x: 32, z: 21, kind: 'birch', height: 5, seed: 574 },
  ];

  const bastionBushes: CustomBushPlacement[] = [
    { x: -16, z: 29, kind: 'oak', size: 1, seed: 601 },
    { x: -30, z: 25, kind: 'oak', size: 2, seed: 602 },
    { x: -24, z: -2, kind: 'birch', size: 1, seed: 603 },
    { x: -12, z: -19, kind: 'oak', size: 1, seed: 604 },
    { x: 13, z: -18, kind: 'oak', size: 1, seed: 605 },
    { x: 34, z: -14, kind: 'oak', size: 2, seed: 606 },
    { x: 30, z: 13, kind: 'oak', size: 1, seed: 607 },
    { x: 24, z: 22, kind: 'birch', size: 1, seed: 608 },
    { x: 8, z: 23, kind: 'oak', size: 1, seed: 609 },
    { x: -4, z: 24, kind: 'oak', size: 1, seed: 610 },
    { x: -35, z: 13, kind: 'oak', size: 1, seed: 611 },
    { x: 35, z: -3, kind: 'oak', size: 1, seed: 612 },
  ];

  // Clear spawn zones so players/bots never spawn inside a bush or prop
  for (const sp of SPAWN_ZONES) {
    foliageExcludeZones.push({
      minX: sp.x - sp.r * 0.55,
      maxX: sp.x + sp.r * 0.55,
      minZ: sp.z - sp.r * 0.55,
      maxZ: sp.z + sp.r * 0.55,
    });
  }

  terrainGrid.build(group, geos, mats);
  voxelGrid.build(group, geos, mats);
  boxBatch.build(group, geos);

  const nature = createArenaNatureLayer({
    colliders,
    maxAnisotropy,
    arenaHalf: ARENA_HALF,
    excludeZones: foliageExcludeZones,
    customTrees: bastionTrees,
    customBushes: bastionBushes,
  });
  group.add(nature.group);

  return {
    group,
    colliders,
    update: (timeSec, playerFootPos) => {
      nature.update(timeSec, playerFootPos);
    },
    dispose: () => {
      nature.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
