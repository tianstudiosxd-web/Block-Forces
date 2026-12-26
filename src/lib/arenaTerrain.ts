import type { ArenaMapId } from '../types/blockForce';

export const ARENA_HALF = 56;
export const PLAYABLE_BOUND = 46;
export const ISLAND_WATER_Y = -0.38;

export interface HousePad {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  padY: number;
}

/**
 * Intentionally irregular, non-symmetric house footprints scattered across
 * different elevations of the sculpted Minecraft island.
 */
export const HOUSE_PADS: readonly HousePad[] = [
  { id: 'farmhouse_sw', minX: -29, maxX: -18, minZ: 7, maxZ: 18, padY: 2 },
  { id: 'watchtower_ne', minX: 19, maxX: 30, minZ: -28, maxZ: -18, padY: 4 },
  { id: 'cabin_nw', minX: -31, maxX: -21, minZ: -26, maxZ: -16, padY: 1 },
  { id: 'tavern_center', minX: 5, maxX: 17, minZ: -3, maxZ: 8, padY: 2 },
  { id: 'shed_se', minX: 22, maxX: 30, minZ: 21, maxZ: 29, padY: 2 },
];

export const SPAWN_ZONES: ReadonlyArray<{ x: number; z: number; r: number; targetY: number }> = [
  { x: 0, z: 26, r: 6.5, targetY: 1 },
  { x: -3, z: -24, r: 6.5, targetY: 2 },
  { x: -8, z: 2, r: 5.5, targetY: 1 },
];

function hash2(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function smoothWave2D(x: number, z: number, seed: number): number {
  return (
    valueNoise2D(x, z, seed) * 0.72 +
    valueNoise2D(x * 1.65 + 11.7, z * 1.65 - 8.3, seed + 19) * 0.28
  );
}

function isInsideHousePad(ix: number, iz: number, margin = 0): boolean {
  for (const pad of HOUSE_PADS) {
    if (
      ix >= pad.minX - margin &&
      ix <= pad.maxX + margin &&
      iz >= pad.minZ - margin &&
      iz <= pad.maxZ + margin
    ) {
      return true;
    }
  }
  return false;
}

function computeRawIslandFloatY(ix: number, iz: number): number {
  const dist = Math.hypot(ix, iz);
  const coastNoise = (smoothWave2D(ix * 0.032 + 3.2, iz * 0.032 - 2.7, 701) - 0.5) * 11.0;
  const peninsula = Math.sin(Math.atan2(iz, ix) * 3.0 + 0.7) * 3.2;
  const islandRadius = 47.5 + coastNoise + peninsula;
  const edgeDelta = islandRadius - dist;

  // Outside island coastline -> ocean seabed
  if (edgeDelta < -2.0) return -1;
  // Low sandy shoreline beach right above water (-0.38)
  if (edgeDelta < 2.6) return 0;

  // Broad, sweeping, gentle rolling Minecraft meadow waves (no dense bumps or pimples)
  const hillBase = smoothWave2D(ix * 0.021 - 1.4, iz * 0.021 + 2.8, 307);
  let h = 0.85 + hillBase * 1.75;

  // Wide regional elevation sculpting (highland bluff NE, ridge SW, gentle cove NW)
  const neBluff = Math.exp(-(((ix - 25) * (ix - 25)) / 780 + ((iz + 22) * (iz + 22)) / 680)) * 2.55;
  const swRidge = Math.exp(-(((ix + 23) * (ix + 23)) / 820 + ((iz - 13) * (iz - 13)) / 720)) * 1.25;
  const seKnoll = Math.exp(-(((ix - 26) * (ix - 26)) / 760 + ((iz - 25) * (iz - 25)) / 680)) * 0.95;
  const nwCoveDip = Math.exp(-(((ix + 27) * (ix + 27)) / 720 + ((iz + 23) * (iz + 23)) / 640)) * 1.05;
  const centerMeadowDip = Math.exp(-(((ix + 4) * (ix + 4)) / 680 + ((iz - 3) * (iz - 3)) / 620)) * 0.45;

  h += neBluff + swRidge + seKnoll - nwCoveDip - centerMeadowDip;

  // Wide gentle coastline slope down toward sandy beach
  const coastT = smoothstep((edgeDelta - 2.6) / 11.5);
  h = h * coastT;

  // Blend smoothly to broad flat pads beneath each house
  for (const pad of HOUSE_PADS) {
    const cx = Math.max(pad.minX, Math.min(ix, pad.maxX));
    const cz = Math.max(pad.minZ, Math.min(iz, pad.maxZ));
    const d = Math.hypot(ix - cx, iz - cz);
    if (d <= 1.8) {
      h = pad.padY;
      break;
    }
    if (d < 8.8) {
      const t = 1 - smoothstep((d - 1.8) / 7.0);
      h = h * (1 - t) + pad.padY * t;
    }
  }

  // Broad flat-ish playable spawn clearings
  for (const sp of SPAWN_ZONES) {
    const d = Math.hypot(ix - sp.x, iz - sp.z);
    if (d < sp.r + 5.0) {
      const t = 1 - smoothstep(Math.max(0, d - sp.r * 0.55) / (sp.r * 0.45 + 5.0));
      h = h * (1 - t * 0.78) + sp.targetY * (t * 0.78);
    }
  }

  return Math.max(0, Math.min(4.6, h));
}

// Precomputed O(1) lookup table for integer block columns covering [-ARENA_HALF..ARENA_HALF]
const GRID_SIZE = ARENA_HALF * 2 + 1;
const heightTable = new Int8Array(GRID_SIZE * GRID_SIZE);

const cellIdx = (ix: number, iz: number) => (iz + ARENA_HALF) * GRID_SIZE + (ix + ARENA_HALF);

// Step 1: Raw continuous float heightfield
let floatA = new Float32Array(GRID_SIZE * GRID_SIZE);
let floatB = new Float32Array(GRID_SIZE * GRID_SIZE);
for (let iz = -ARENA_HALF; iz <= ARENA_HALF; iz++) {
  for (let ix = -ARENA_HALF; ix <= ARENA_HALF; ix++) {
    floatA[cellIdx(ix, iz)] = computeRawIslandFloatY(ix, iz);
  }
}

// Step 2: 3-pass weighted Gaussian smoothing on land cells (eliminates dense humps & sharp transitions)
for (let pass = 0; pass < 3; pass++) {
  floatB.set(floatA);
  for (let iz = -ARENA_HALF + 1; iz <= ARENA_HALF - 1; iz++) {
    for (let ix = -ARENA_HALF + 1; ix <= ARENA_HALF - 1; ix++) {
      const idx = cellIdx(ix, iz);
      const center = floatA[idx];
      if (center < 0 || isInsideHousePad(ix, iz, 1)) continue;

      let sum = center * 4.0;
      let weight = 4.0;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nv = floatA[cellIdx(ix + dx, iz + dz)];
          if (nv < 0) continue;
          const w = dx === 0 || dz === 0 ? 2.0 : 1.0;
          sum += nv * w;
          weight += w;
        }
      }
      floatB[idx] = sum / weight;
    }
  }
  const tmp = floatA;
  floatA = floatB;
  floatB = tmp;
}

// Step 3: Round smoothly into integer voxel elevations
for (let iz = -ARENA_HALF; iz <= ARENA_HALF; iz++) {
  for (let ix = -ARENA_HALF; ix <= ARENA_HALF; ix++) {
    const idx = cellIdx(ix, iz);
    const v = floatA[idx];
    heightTable[idx] = v < 0 ? -1 : Math.max(0, Math.min(5, Math.round(v)));
  }
}

// Lock exact house pad elevations
for (const pad of HOUSE_PADS) {
  for (let iz = pad.minZ - 1; iz <= pad.maxZ + 1; iz++) {
    for (let ix = pad.minX - 1; ix <= pad.maxX + 1; ix++) {
      const idx = cellIdx(ix, iz);
      if (heightTable[idx] >= 0) heightTable[idx] = pad.padY;
    }
  }
}

// Step 4: Fill any 1-block holes/pits/trenches, shave isolated 1-block humps/ridges,
// and enforce smooth 1-block walkable slopes everywhere across the island
const tmpHeights = new Int8Array(GRID_SIZE * GRID_SIZE);
for (let pass = 0; pass < 5; pass++) {
  tmpHeights.set(heightTable);
  let changed = false;

  for (let iz = -ARENA_HALF + 1; iz <= ARENA_HALF - 1; iz++) {
    for (let ix = -ARENA_HALF + 1; ix <= ARENA_HALF - 1; ix++) {
      const idx = cellIdx(ix, iz);
      const h = heightTable[idx];
      if (h < 0 || isInsideHousePad(ix, iz, 1)) continue;

      const nE = heightTable[cellIdx(ix + 1, iz)];
      const nW = heightTable[cellIdx(ix - 1, iz)];
      const nS = heightTable[cellIdx(ix, iz + 1)];
      const nN = heightTable[cellIdx(ix, iz - 1)];

      const cardinals = [nE, nW, nS, nN].filter((v) => v >= 0);
      if (cardinals.length < 2) continue;

      let nextH = h;

      // Eliminate 1-block trenches (both opposite sides higher)
      if (nE >= 0 && nW >= 0 && nE > nextH && nW > nextH) {
        nextH = Math.min(nE, nW);
      } else if (nN >= 0 && nS >= 0 && nN > nextH && nS > nextH) {
        nextH = Math.min(nN, nS);
      }

      // Eliminate 1-block thin ridges (both opposite sides lower)
      if (nE >= 0 && nW >= 0 && nE < nextH && nW < nextH) {
        nextH = Math.max(nE, nW);
      } else if (nN >= 0 && nS >= 0 && nN < nextH && nS < nextH) {
        nextH = Math.max(nN, nS);
      }

      // Fill concave corner pits / shave isolated bumps via 8-neighbor consensus
      let higher8 = 0;
      let lower8 = 0;
      let minHigher = 99;
      let maxLower = -1;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nv = heightTable[cellIdx(ix + dx, iz + dz)];
          if (nv < 0) continue;
          if (nv > nextH) {
            higher8++;
            if (nv < minHigher) minHigher = nv;
          } else if (nv < nextH) {
            lower8++;
            if (nv > maxLower) maxLower = nv;
          }
        }
      }
      if (higher8 >= 5 && minHigher < 99) {
        nextH = minHigher;
      } else if (lower8 >= 5 && maxLower >= 0) {
        nextH = maxLower;
      }

      // Enforce smooth walkable slope (never drop > 1 block to adjacent land cell)
      const maxCard = Math.max(...cardinals);
      if (maxCard - nextH >= 2) {
        nextH = maxCard - 1;
      }

      if (nextH !== h) {
        tmpHeights[idx] = nextH;
        changed = true;
      }
    }
  }

  heightTable.set(tmpHeights);
  if (!changed) break;
}

// Re-lock exact house pad footprints so every wall sits 100% flush with zero floating gaps
for (const pad of HOUSE_PADS) {
  for (let iz = pad.minZ - 1; iz <= pad.maxZ + 1; iz++) {
    for (let ix = pad.minX - 1; ix <= pad.maxX + 1; ix++) {
      const idx = cellIdx(ix, iz);
      if (heightTable[idx] >= 0) heightTable[idx] = pad.padY;
    }
  }
}

let activeArenaMap: ArenaMapId = 'emerald_island';

export function setActiveArenaMap(mapId: ArenaMapId): void {
  activeArenaMap = mapId;
}

export function getActiveArenaMap(): ArenaMapId {
  return activeArenaMap;
}

const cargoDepotHeightTable = new Int8Array(GRID_SIZE * GRID_SIZE);
for (let iz = -ARENA_HALF; iz <= ARENA_HALF; iz++) {
  for (let ix = -ARENA_HALF; ix <= ARENA_HALF; ix++) {
    const idx = cellIdx(ix, iz);
    if (Math.abs(ix) > 52 || Math.abs(iz) > 52) {
      cargoDepotHeightTable[idx] = -1;
      continue;
    }
    if (Math.abs(ix) > 47 || Math.abs(iz) > 47) {
      cargoDepotHeightTable[idx] = 0;
      continue;
    }
    // Central raised loading deck (-7..7 x -5..5) with smooth 1-block walkable step
    if (ix >= -7 && ix <= 6 && iz >= -5 && iz <= 4) {
      cargoDepotHeightTable[idx] = 2;
    } else {
      cargoDepotHeightTable[idx] = 1;
    }
  }
}

/**
 * Returns the exact integer top surface elevation Y of the voxel column containing (x, z).
 * Use this for player ground height, bots, ragdolls, foliage, houses, boulders, and projectiles.
 */
export function getArenaTerrainY(x: number, z: number, mapId?: ArenaMapId): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  if (ix < -ARENA_HALF || ix > ARENA_HALF || iz < -ARENA_HALF || iz > ARENA_HALF) {
    return -1;
  }
  const active = mapId ?? activeArenaMap;
  const table = active === 'cargo_depot' ? cargoDepotHeightTable : heightTable;
  return table[(iz + ARENA_HALF) * GRID_SIZE + (ix + ARENA_HALF)];
}

/**
 * Returns true if integer cell (ix, iz) is part of the landmass (above seabed).
 */
export function isOnIsland(ix: number, iz: number): boolean {
  return getArenaTerrainY(ix, iz) >= 0;
}

/**
 * Returns true if (x, z) lies inside one of the winding cobblestone/mossy stepping-stone village trails.
 */
export function isOnVillageTrail(x: number, z: number): boolean {
  const segs: ReadonlyArray<[number, number, number, number]> = [
    [-17, 12, -4, 3],   // Farmhouse SW -> center clearing
    [-4, 3, 5, 3],      // Center clearing -> Tavern
    [-4, 3, -18, -16],  // Center clearing -> NW Cabin
    [-4, 3, 8, -14],    // Center clearing -> toward NE watchtower
    [8, -14, 19, -22],  // -> Watchtower NE
    [13, 8, 22, 21],    // Tavern -> SE Shed
  ];
  for (const [ax, az, bx, bz] of segs) {
    const vx = bx - ax;
    const vz = bz - az;
    const lenSq = vx * vx + vz * vz;
    if (lenSq < 1e-4) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / lenSq));
    const px = ax + vx * t;
    const pz = az + vz * t;
    // Slight organic meander along the trail
    const wobble = Math.sin(t * Math.PI * 2.5 + ax * 0.3) * 1.1;
    const dist = Math.hypot(x - (px + wobble * 0.6), z - (pz - wobble * 0.4));
    if (dist < 1.35) return true;
  }
  return false;
}
