import type { ArenaMapId } from '../../types/blockForce';

export const ARENA_HALF = 56;
export const ISLAND_HALF = 40;
export const PLAYABLE_BOUND = 39.2;
export const ISLAND_WATER_Y = -0.38;

let activeArenaMap: ArenaMapId = 'flat_world';

export function setActiveArenaMap(mapId: ArenaMapId): void {
  activeArenaMap = mapId;
}

export function getActiveArenaMap(): ArenaMapId {
  return activeArenaMap;
}

/**
 * Returns the exact integer top surface elevation Y of the voxel column containing (x, z).
 * Flat World is a flat lush grass island spanning [-ISLAND_HALF, ISLAND_HALF) surrounded by deep ocean (-1).
 */
export function getArenaTerrainY(x: number, z: number, _mapId?: ArenaMapId): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  if (ix >= -ISLAND_HALF && ix < ISLAND_HALF && iz >= -ISLAND_HALF && iz < ISLAND_HALF) {
    return 1;
  }
  return -1;
}

/**
 * Returns true if integer cell (ix, iz) is part of the grass island landmass (above seabed).
 */
export function isOnIsland(ix: number, iz: number): boolean {
  return getArenaTerrainY(ix, iz) >= 0;
}
