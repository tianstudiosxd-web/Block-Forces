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
 * Exact 7 village house footprints + Hero NE Watchtower summit pad on Bastion Island
 * matching the layout in the Bastion Island preview.
 * Orientation: North = -Z, South = +Z, West = -X, East = +X
 */
export const HOUSE_PADS: readonly HousePad[] = [
  // Lower-left dockside square cabin (beside SW stone steps to main dock)
  { id: 'dock_cabin', minX: -20, maxX: -14, minZ: 20, maxZ: 26, padY: 2 },
  // Lower west-bank gabled cottage
  { id: 'west_cottage_s', minX: -18, maxX: -10, minZ: 10, maxZ: 17, padY: 2 },
  // Upper west-bank gabled cottage
  { id: 'west_cottage_n', minX: -13, maxX: -4, minZ: 1, maxZ: 8, padY: 2 },
  // North-center large Village Hall / Farmhouse
  { id: 'village_hall', minX: -2, maxX: 8, minZ: -6, maxZ: 2, padY: 2 },
  // Center-east gabled cottage (facing West across plaza)
  { id: 'east_cottage_mid', minX: 4, maxX: 12, minZ: 6, maxZ: 13, padY: 2 },
  // Far-east gabled cottage (below the NE watchtower terrace)
  { id: 'east_cottage_ne', minX: 13, maxX: 21, minZ: -1, maxZ: 6, padY: 2 },
  // South-center front cottage (facing North into plaza, beside wheat farm)
  { id: 'south_cottage', minX: -6, maxX: 2, minZ: 16, maxZ: 23, padY: 2 },
  // Hero NE Highland Stone Watchtower summit pad
  { id: 'watchtower_ne', minX: 22, maxX: 33, minZ: -31, maxZ: -20, padY: 8 },
];

export const SPAWN_ZONES: ReadonlyArray<{ x: number; z: number; r: number; targetY: number }> = [
  { x: 2, z: 12, r: 3.5, targetY: 2 },
  { x: 1, z: -13, r: 4.5, targetY: 2 },
  { x: 12, z: 18, r: 4.0, targetY: 2 },
];

// Farm footprints (kept completely flat at y=2 with no trees/boulders inside)
export const BASTION_FARMS = {
  wheatSouth: { minX: -8, maxX: 0, minZ: 10, maxZ: 16, y: 2 },
  wheatEast: { minX: 15, maxX: 23, minZ: 9, maxZ: 16, y: 2 },
  gardenPatch: { minX: 4, maxX: 12, minZ: 16, maxZ: 24, y: 2 },
} as const;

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
    valueNoise2D(x * 1.7 + 11.7, z * 1.7 - 8.3, seed + 19) * 0.28
  );
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): { dist: number; t: number } {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-5) return { dist: Math.hypot(px - ax, pz - az), t: 0 };
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  return { dist: Math.hypot(px - (ax + vx * t), pz - (az + vz * t)), t };
}

function isInsideHousePad(ix: number, iz: number, margin = 0): boolean {
  for (const pad of HOUSE_PADS) {
    if (
      ix >= pad.minX - margin &&
      ix < pad.maxX + margin &&
      iz >= pad.minZ - margin &&
      iz < pad.maxZ + margin
    ) {
      return true;
    }
  }
  return false;
}

function isInsideFarm(ix: number, iz: number, margin = 0): boolean {
  const list = [BASTION_FARMS.wheatSouth, BASTION_FARMS.wheatEast, BASTION_FARMS.gardenPatch];
  for (const f of list) {
    if (ix >= f.minX - margin && ix < f.maxX + margin && iz >= f.minZ - margin && iz < f.maxZ + margin) {
      return true;
    }
  }
  return false;
}

/**
 * Signed distance to the Bastion Island winding river inlet (SW ocean -> curving NE -> central-west pond).
 * Negative values are water.
 */
function riverAndPondWaterMask(ix: number, iz: number): boolean {
  // Central-west scenic lake/pond (oval basin west/NW of the village hall)
  const pdx = (ix + 16.5) / 8.5;
  const pdz = (iz + 12.5) / 6.5;
  const pondNoise = (valueNoise2D(ix * 0.14 + 3.1, iz * 0.14 - 5.2, 811) - 0.5) * 0.25;
  if (pdx * pdx + pdz * pdz + pondNoise < 1.0) return true;

  // River centerline segments from central pond curving down to SW ocean mouth
  const riverSegs: ReadonlyArray<[number, number, number, number, number]> = [
    [-19, -7, -23, 5, 2.7],
    [-23, 5, -24, 17, 2.6],
    [-24, 17, -28, 29, 3.0],
    [-28, 29, -35, 42, 4.2],
  ];
  const edgeWobble = (valueNoise2D(ix * 0.18, iz * 0.18, 977) - 0.5) * 1.1;
  for (const [ax, az, bx, bz, halfW] of riverSegs) {
    const { dist } = distToSegment(ix + 0.5, iz + 0.5, ax, az, bx, bz);
    if (dist + edgeWobble < halfW) return true;
  }

  return false;
}

/**
 * True if (ix, iz) is carved as open river/pond/ocean water on Bastion Island.
 */
export function isBastionWater(ix: number, iz: number): boolean {
  return getArenaTerrainY(ix, iz, 'emerald_island') < 0;
}

/**
 * True if (x, z) lies on the winding golden-brown dirt path (NE climb to Watchtower, east flank, NW hill loop).
 */
export function isOnBastionDirtPath(x: number, z: number): boolean {
  const segs: ReadonlyArray<[number, number, number, number, number]> = [
    // East meadow looping up to Watchtower entrance
    [22, 13, 28, 3, 1.3],
    [28, 3, 27, -8, 1.3],
    [27, -8, 24, -18, 1.4],
    [24, -18, 26, -21, 1.6],
    // Direct terraced trail from village east cottage straight NE up to Watchtower
    [13, -1, 17, -9, 1.4],
    [17, -9, 22, -17, 1.5],
    [22, -17, 25, -21, 1.6],
    // West flank dirt path behind pond around NW hill ridge
    [-19, -22, -28, -14, 1.25],
    [-28, -14, -36, -6, 1.2],
    [-36, -6, -34, 8, 1.2],
    // North meadow ridge path connecting village north to pond north bank
    [4, -8, -6, -15, 1.25],
    [-6, -15, -18, -22, 1.25],
    // Garden-to-east meadow path
    [12, 20, 22, 13, 1.25],
  ];
  for (const [ax, az, bx, bz, halfW] of segs) {
    const { dist, t } = distToSegment(x, z, ax, az, bx, bz);
    const wobble = Math.sin(t * Math.PI * 2.2 + ax * 0.27) * 0.45;
    if (dist + Math.abs(wobble) * 0.3 < halfW) return true;
  }
  return false;
}

/**
 * True if (x, z) lies on the central village cobblestone street & dockside stairway.
 */
export function isOnVillageTrail(x: number, z: number): boolean {
  // Central village plaza square around the shade tree (x = -4..5, z = 4..11)
  if (Math.hypot((x - 1.5) / 4.2, (z - 7.5) / 4.2) < 1.0) return true;

  const segs: ReadonlyArray<[number, number, number, number, number]> = [
    // SW Dock stairs up past dockside cabin to lower cottages
    [-24, 38, -21, 31, 1.45],
    [-21, 31, -15, 27, 1.35],
    [-15, 27, -11, 19, 1.35],
    [-11, 19, -6, 12, 1.35],
    [-6, 12, 1, 8, 1.45],
    // Main plaza street running East to Watchtower stairs base
    [1, 8, 12, 4, 1.4],
    [12, 4, 14, -2, 1.35],
    // Branch North to Village Hall entrance
    [2, 7, 3, 1, 1.4],
    // Branch South past south cottage to garden patch
    [1, 9, 2, 16, 1.3],
    // Branch NW to upper west cottage
    [-2, 7, -6, 5, 1.25],
  ];
  for (const [ax, az, bx, bz, halfW] of segs) {
    const { dist } = distToSegment(x, z, ax, az, bx, bz);
    if (dist < halfW) return true;
  }
  return false;
}

function computeRawIslandFloatY(ix: number, iz: number): number {
  // Organic rounded-oval island silhouette matching the preview image
  const nx = ix / 49.5;
  const nz = (iz + 1.0) / 45.0;
  const angle = Math.atan2(nz, nx);
  const coastNoise = (smoothWave2D(ix * 0.036 + 2.4, iz * 0.036 - 1.9, 701) - 0.5) * 0.24;
  // Slightly wider east/west lobes and slight southern headland jutting forward
  const lobe =
    Math.sin(angle * 3.0 + 0.5) * 0.065 +
    Math.cos(angle * 2.0 - 0.4) * 0.055;
  const r = Math.hypot(nx, nz) + coastNoise + lobe;

  // Outside coastline -> ocean seabed
  if (r > 1.02) return -1;

  // Steep South/SE sea cliffs vs soft West/SW sandy beaches
  const isSouthEastCliff = iz > 16 && ix > -16 && ix < 39;
  const isWestBeach = ix < -16 && iz > 10;

  // Carve winding SW river inlet & central-west pond
  if (riverAndPondWaterMask(ix, iz)) return -1;

  if (r > 0.945) {
    // Narrow sandy shore / rocky cliff shelf
    return isSouthEastCliff ? 0 : 0;
  }

  // Rolling meadow baseline
  const hillBase = smoothWave2D(ix * 0.025 - 1.4, iz * 0.025 + 2.8, 307);
  let h = 1.65 + hillBase * 1.45;

  // 1. NW Rolling Grassy Hill Plateau (iconic smooth terraced ridge behind the pond)
  const nwHill = Math.exp(-(((ix + 21) * (ix + 21)) / 420 + ((iz + 26) * (iz + 26)) / 240)) * 5.2;
  // 2. NE Hero Highland Bluff beneath the Watchtower (rises to flat summit y=8!)
  const neBluff = Math.exp(-(((ix - 27.5) * (ix - 27.5)) / 300 + ((iz + 25.5) * (iz + 25.5)) / 260)) * 7.6;
  // 3. Far-West Headland bluff beside the river mouth
  const swPeninsula = Math.exp(-(((ix + 39) * (ix + 39)) / 180 + ((iz - 20) * (iz - 20)) / 180)) * 2.6;
  // 4. SE Cliff plateau holding dense forest overlooking the basalt sea cliffs
  const seCliff = Math.exp(-(((ix - 18) * (ix - 18)) / 360 + ((iz - 26) * (iz - 26)) / 220)) * 2.2;
  // 5. East coastal meadow ridge
  const eastRidge = Math.exp(-(((ix - 38) * (ix - 38)) / 220 + ((iz + 2) * (iz + 2)) / 260)) * 2.4;

  // Gently depress village center valley so buildings sit nestled naturally between hills
  const valleyDip = Math.exp(-(((ix - 3) * (ix - 3)) / 380 + ((iz - 8) * (iz - 8)) / 360)) * 1.1;

  h += nwHill + neBluff + swPeninsula + seCliff + eastRidge - valleyDip;

  // Soft shoreline drop-off on sandy beaches vs sharper cliff drop on SE coast
  if (isSouthEastCliff) {
    const cliffT = smoothstep((0.945 - r) / 0.08);
    h = Math.max(0.8, h) * cliffT + (cliffT > 0.35 ? 1.8 : 0);
  } else if (isWestBeach) {
    const beachT = smoothstep((0.945 - r) / 0.22);
    h = h * beachT;
  } else {
    const coastT = smoothstep((0.945 - r) / 0.14);
    h = h * coastT;
  }

  // Smooth transition gently down toward the river/pond banks so shoreline looks lush & organic
  const pondBankDist = Math.hypot((ix + 16.5) / 10.5, (iz + 12.5) / 8.5);
  if (pondBankDist < 1.35) {
    const bt = smoothstep((pondBankDist - 0.92) / 0.43);
    h = 0.7 + (h - 0.7) * bt;
  }

  // Blend smoothly to flat house pads
  for (const pad of HOUSE_PADS) {
    const cx = Math.max(pad.minX, Math.min(ix, pad.maxX - 1));
    const cz = Math.max(pad.minZ, Math.min(iz, pad.maxZ - 1));
    const d = Math.hypot(ix - cx, iz - cz);
    if (d <= 1.2) {
      h = pad.padY;
      break;
    }
    const blendSpan = pad.id === 'watchtower_ne' ? 8.5 : 5.2;
    if (d < 1.2 + blendSpan) {
      const t = 1 - smoothstep((d - 1.2) / blendSpan);
      h = h * (1 - t) + pad.padY * t;
    }
  }

  // Keep all 3 farm beds completely level at y = 2
  const farms = [BASTION_FARMS.wheatSouth, BASTION_FARMS.wheatEast, BASTION_FARMS.gardenPatch];
  for (const f of farms) {
    const cx = Math.max(f.minX, Math.min(ix, f.maxX - 1));
    const cz = Math.max(f.minZ, Math.min(iz, f.maxZ - 1));
    const d = Math.hypot(ix - cx, iz - cz);
    if (d <= 1.0) {
      h = f.y;
      break;
    }
    if (d < 4.5) {
      const t = 1 - smoothstep((d - 1.0) / 3.5);
      h = h * (1 - t) + f.y * t;
    }
  }

  // Smooth walkable ramp corridor from SW dock up to dockside cabin (y=0 -> 1 -> 2)
  const dockStair = distToSegment(ix, iz, -24, 38, -16, 26);
  if (dockStair.dist < 2.8) {
    const targetRampY = dockStair.t * 2.0;
    const t = 1 - smoothstep(Math.max(0, dockStair.dist - 0.8) / 2.0);
    h = h * (1 - t * 0.85) + targetRampY * (t * 0.85);
  }

  // Smooth walkable winding slope up the NE watchtower bluff (y=2 -> y=8)
  const neRamp = distToSegment(ix, iz, 13, -1, 25, -21);
  if (neRamp.dist < 3.6) {
    const targetRampY = 2.0 + smoothstep(neRamp.t) * 6.0;
    const t = 1 - smoothstep(Math.max(0, neRamp.dist - 1.1) / 2.5);
    h = h * (1 - t * 0.88) + targetRampY * (t * 0.88);
  }

  return Math.max(0, Math.min(8.5, h));
}

// Precomputed O(1) lookup table covering [-ARENA_HALF..ARENA_HALF]
const GRID_SIZE = ARENA_HALF * 2 + 1;
const heightTable = new Int8Array(GRID_SIZE * GRID_SIZE);

const cellIdx = (ix: number, iz: number) => (iz + ARENA_HALF) * GRID_SIZE + (ix + ARENA_HALF);

// Step 1: Raw float heightfield
let floatA = new Float32Array(GRID_SIZE * GRID_SIZE);
let floatB = new Float32Array(GRID_SIZE * GRID_SIZE);
for (let iz = -ARENA_HALF; iz <= ARENA_HALF; iz++) {
  for (let ix = -ARENA_HALF; ix <= ARENA_HALF; ix++) {
    floatA[cellIdx(ix, iz)] = computeRawIslandFloatY(ix, iz);
  }
}

// Step 2: 2-pass gentle smoothing on land (keeps crisp stepped terraces while killing stray bumps)
for (let pass = 0; pass < 2; pass++) {
  floatB.set(floatA);
  for (let iz = -ARENA_HALF + 1; iz <= ARENA_HALF - 1; iz++) {
    for (let ix = -ARENA_HALF + 1; ix <= ARENA_HALF - 1; ix++) {
      const idx = cellIdx(ix, iz);
      const center = floatA[idx];
      if (center < 0 || isInsideHousePad(ix, iz, 1) || isInsideFarm(ix, iz, 1)) continue;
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

// Step 3: Round to integer voxel terraces
for (let iz = -ARENA_HALF; iz <= ARENA_HALF; iz++) {
  for (let ix = -ARENA_HALF; ix <= ARENA_HALF; ix++) {
    const idx = cellIdx(ix, iz);
    const v = floatA[idx];
    heightTable[idx] = v < 0 ? -1 : Math.max(0, Math.min(8, Math.round(v)));
  }
}

// Step 4: Force exact flat village house pads & farm pads
for (const pad of HOUSE_PADS) {
  for (let iz = pad.minZ - 1; iz <= pad.maxZ; iz++) {
    for (let ix = pad.minX - 1; ix <= pad.maxX; ix++) {
      const idx = cellIdx(ix, iz);
      if (heightTable[idx] >= 0) heightTable[idx] = pad.padY;
    }
  }
}
for (const f of [BASTION_FARMS.wheatSouth, BASTION_FARMS.wheatEast, BASTION_FARMS.gardenPatch]) {
  for (let iz = f.minZ - 1; iz <= f.maxZ; iz++) {
    for (let ix = f.minX - 1; ix <= f.maxX; ix++) {
      const idx = cellIdx(ix, iz);
      if (heightTable[idx] >= 0) heightTable[idx] = f.y;
    }
  }
}

// Guarantee central plaza area around shade tree is crisp level y=2
for (let iz = 3; iz <= 12; iz++) {
  for (let ix = -5; ix <= 6; ix++) {
    const idx = cellIdx(ix, iz);
    if (heightTable[idx] >= 0) heightTable[idx] = 2;
  }
}

// Step 5: Clean up 1-block pits & enforce smooth 1-block walkable slopes along trails/inland
const tmpHeights = new Int8Array(GRID_SIZE * GRID_SIZE);
for (let pass = 0; pass < 4; pass++) {
  tmpHeights.set(heightTable);
  for (let iz = -ARENA_HALF + 1; iz <= ARENA_HALF - 1; iz++) {
    for (let ix = -ARENA_HALF + 1; ix <= ARENA_HALF - 1; ix++) {
      const idx = cellIdx(ix, iz);
      const h = heightTable[idx];
      if (h < 0 || isInsideHousePad(ix, iz, 0) || isInsideFarm(ix, iz, 0)) continue;
      // Preserve intentional steep sea cliff faces along the SE coast!
      const isSouthEastCliffEdge = iz > 22 && ix > -12 && ix < 37;
      if (isSouthEastCliffEdge) continue;

      const nE = heightTable[cellIdx(ix + 1, iz)];
      const nW = heightTable[cellIdx(ix - 1, iz)];
      const nS = heightTable[cellIdx(ix, iz + 1)];
      const nN = heightTable[cellIdx(ix, iz - 1)];
      const cardinals = [nE, nW, nS, nN].filter((v) => v >= 0);
      if (cardinals.length < 2) continue;

      let nextH = h;
      if (nE >= 0 && nW >= 0 && nE > nextH && nW > nextH) nextH = Math.min(nE, nW);
      else if (nN >= 0 && nS >= 0 && nN > nextH && nS > nextH) nextH = Math.min(nN, nS);

      const maxCard = Math.max(...cardinals);
      if (maxCard - nextH >= 2) nextH = maxCard - 1;
      tmpHeights[idx] = nextH;
    }
  }
  heightTable.set(tmpHeights);
}

// Re-lock Watchtower summit & village pads cleanly
for (const pad of HOUSE_PADS) {
  for (let iz = pad.minZ; iz < pad.maxZ; iz++) {
    for (let ix = pad.minX; ix < pad.maxX; ix++) {
      heightTable[cellIdx(ix, iz)] = pad.padY;
    }
  }
}

// Ensure sandy beach strip at water edges stays crisp (no jagged 1-block islands in river)
for (let iz = 20; iz <= 42; iz++) {
  for (let ix = -42; ix <= -18; ix++) {
    if (riverAndPondWaterMask(ix, iz)) {
      heightTable[cellIdx(ix, iz)] = -1;
    }
  }
}

// ── CARGO DEPOT FLAT INDUSTRIAL CONCRETE TERMINAL HEIGHTFIELD ──
const cargoDepotHeightTable = new Int8Array(GRID_SIZE * GRID_SIZE);
for (let iz = -ARENA_HALF; iz <= ARENA_HALF; iz++) {
  for (let ix = -ARENA_HALF; ix <= ARENA_HALF; ix++) {
    cargoDepotHeightTable[cellIdx(ix, iz)] = 1;
  }
}

let activeArenaMap: ArenaMapId = 'emerald_island';

export function setActiveArenaMap(mapId: ArenaMapId): void {
  activeArenaMap = mapId;
}

export function getActiveArenaMap(): ArenaMapId {
  return activeArenaMap;
}

/**
 * Returns the exact integer top surface elevation Y of the voxel column containing (x, z).
 */
export function getArenaTerrainY(x: number, z: number, mapId?: ArenaMapId): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  if (ix < -ARENA_HALF || ix > ARENA_HALF || iz < -ARENA_HALF || iz > ARENA_HALF) {
    return (mapId ?? activeArenaMap) === 'cargo_depot' ? 1 : -1;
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
