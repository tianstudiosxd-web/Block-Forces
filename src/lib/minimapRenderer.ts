import type { ArenaMapId } from '../types/blockForce';
import { ARENA_HALF, getArenaTerrainY, isOnBastionDirtPath, isOnVillageTrail } from './arenaTerrain';
import type { ArenaCollider } from './blockForceScene';

export interface MinimapEnemyBlip {
  x: number;
  z: number;
  yaw: number;
  variant: 'raider' | 'heavy';
  spotted: boolean;
}

export interface MinimapTargetBlip {
  x: number;
  z: number;
}

export interface MinimapHazardBlip {
  x: number;
  z: number;
  kind: 'tnt' | 'frag' | 'flash';
}

export interface MinimapRenderParams {
  ctx: CanvasRenderingContext2D;
  size: number;
  mapId: ArenaMapId;
  terrainCanvas: HTMLCanvasElement;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  colliders: readonly ArenaCollider[];
  staticColliderCount: number;
  enemies: readonly MinimapEnemyBlip[];
  targets: readonly MinimapTargetBlip[];
  hazards: readonly MinimapHazardBlip[];
  elapsed: number;
}

const BAKE_PX_PER_METER = 2;
const BAKE_SPAN_METERS = ARENA_HALF * 2;
const BAKE_SIZE = BAKE_SPAN_METERS * BAKE_PX_PER_METER;
const RADAR_HALF_METERS = 30;

function pickTerrainColor(
  mapId: ArenaMapId,
  topY: number,
  northY: number,
  westY: number,
  ix: number,
  iz: number,
): string {
  const stepHighlight = topY > northY || topY > westY;
  const stepShadow = topY < northY;

  if (mapId === 'cargo_depot') {
    // Outer asphalt perimeter highways
    if (iz >= 47 || ix >= 47 || ix <= -47) return '#35393f';
    // West twin rail tracks & East rail track gravel ballast
    if (Math.abs(ix + 29.5) < 1.8 || Math.abs(ix + 34.8) < 1.8 || Math.abs(ix - 27.8) < 1.8) {
      return '#4e4840';
    }
    // Yellow perimeter & rail edge safety stripes
    if (Math.abs(ix) === 45 || Math.abs(iz) === 45 || Math.abs(ix + 24) < 0.7 || Math.abs(ix - 24) < 0.7) {
      return '#c4982a';
    }
    // Poured concrete yard surface
    return (ix + iz) % 8 === 0 ? '#747a82' : '#7f858d';
  }

  // Bastion Island
  if (topY < 0) {
    // Shallow turquoise near shoreline/river/pond vs deeper ocean
    const nearLand =
      northY >= 0 ||
      westY >= 0 ||
      getArenaTerrainY(ix + 2, iz, mapId) >= 0 ||
      getArenaTerrainY(ix, iz + 2, mapId) >= 0;
    return nearLand ? '#2a7ab5' : '#1b4f7d';
  }
  if (topY === 0) return stepShadow ? '#b8a878' : '#d2c28e';
  if (isOnVillageTrail(ix + 0.5, iz + 0.5)) return '#8a8e94';
  if (isOnBastionDirtPath(ix + 0.5, iz + 0.5)) return '#9c7847';
  if (topY === 1) return stepHighlight ? '#558c41' : stepShadow ? '#416f32' : '#4b7e3a';
  if (topY === 2) return stepHighlight ? '#639e4b' : stepShadow ? '#4d7f3a' : '#588f43';
  if (topY === 3) return stepHighlight ? '#71b056' : stepShadow ? '#588e43' : '#659f4d';
  if (topY <= 5) return stepHighlight ? '#7dbb5e' : stepShadow ? '#619849' : '#6fa854';
  return stepHighlight ? '#8bc868' : stepShadow ? '#6ba34e' : '#79b659';
}

function getColliderFillColor(c: ArenaCollider): { fill: string; edge: string; alpha: number } {
  switch (c.surface) {
    case 'leaves':
      return { fill: '#285a22', edge: '#1b3f17', alpha: 0.56 };
    case 'wood':
      return { fill: '#8b653d', edge: '#4f371e', alpha: 0.94 };
    case 'metal':
      return { fill: '#7f8c9a', edge: '#343c44', alpha: 0.95 };
    case 'obsidian':
      return { fill: '#35284a', edge: '#151020', alpha: 0.96 };
    case 'cobble':
      return { fill: '#73767b', edge: '#343639', alpha: 0.94 };
    case 'stone':
    default:
      return { fill: '#8a8e94', edge: '#393b3f', alpha: 0.94 };
  }
}

export function bakeMinimapArenaCanvas(
  mapId: ArenaMapId,
  staticColliders: readonly ArenaCollider[],
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = BAKE_SIZE;
  canvas.height = BAKE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.imageSmoothingEnabled = false;

  // 1. Sample 1x1 block terrain elevation across the entire arena
  for (let iz = -ARENA_HALF; iz < ARENA_HALF; iz++) {
    const py = (iz + ARENA_HALF) * BAKE_PX_PER_METER;
    for (let ix = -ARENA_HALF; ix < ARENA_HALF; ix++) {
      const topY = getArenaTerrainY(ix, iz, mapId);
      const northY = getArenaTerrainY(ix, iz - 1, mapId);
      const westY = getArenaTerrainY(ix - 1, iz, mapId);
      ctx.fillStyle = pickTerrainColor(mapId, topY, northY, westY, ix, iz);
      const px = (ix + ARENA_HALF) * BAKE_PX_PER_METER;
      ctx.fillRect(px, py, BAKE_PX_PER_METER, BAKE_PX_PER_METER);
    }
  }

  // 2. Render static cover/buildings first (solid blocks, then leaves canopy on top)
  for (let pass = 0; pass < 2; pass++) {
    const wantLeaves = pass === 1;
    for (let i = 0; i < staticColliders.length; i++) {
      const c = staticColliders[i];
      const isLeaves = c.surface === 'leaves';
      if (isLeaves !== wantLeaves) continue;
      // Ignore tiny ground-level floor curbs under 0.45m tall so walkable decks stay clean
      if (!isLeaves && c.maxY - c.minY < 0.45) continue;

      const x0 = (c.minX + ARENA_HALF) * BAKE_PX_PER_METER;
      const z0 = (c.minZ + ARENA_HALF) * BAKE_PX_PER_METER;
      const w = Math.max(1.5, (c.maxX - c.minX) * BAKE_PX_PER_METER);
      const h = Math.max(1.5, (c.maxZ - c.minZ) * BAKE_PX_PER_METER);

      const style = getColliderFillColor(c);
      ctx.save();
      ctx.globalAlpha = style.alpha;
      ctx.fillStyle = style.fill;
      ctx.fillRect(x0, z0, w, h);
      if (w >= 3 && h >= 3) {
        ctx.strokeStyle = style.edge;
        ctx.lineWidth = 1;
        ctx.strokeRect(x0 + 0.5, z0 + 0.5, w - 1, h - 1);
      }
      ctx.restore();
    }
  }

  return canvas;
}

export function drawTacticalMinimap(params: MinimapRenderParams): void {
  const {
    ctx,
    size,
    mapId,
    terrainCanvas,
    playerX,
    playerZ,
    playerYaw,
    colliders,
    staticColliderCount,
    enemies,
    targets,
    hazards,
    elapsed,
  } = params;

  const half = size * 0.5;
  const pxPerMeter = half / RADAR_HALF_METERS;
  const scaleFromBake = pxPerMeter / BAKE_PX_PER_METER;

  ctx.clearRect(0, 0, size, size);

  // Void / water backdrop outside baked island bounds
  ctx.fillStyle = mapId === 'cargo_depot' ? '#131920' : '#184266';
  ctx.fillRect(0, 0, size, size);

  // 1. Draw rotated player-centered terrain + static buildings + dynamic player-placed blocks
  ctx.save();
  ctx.translate(half, half);
  ctx.rotate(playerYaw);

  const playerBakeX = (playerX + ARENA_HALF) * BAKE_PX_PER_METER;
  const playerBakeZ = (playerZ + ARENA_HALF) * BAKE_PX_PER_METER;
  ctx.save();
  ctx.scale(scaleFromBake, scaleFromBake);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(terrainCanvas, -playerBakeX, -playerBakeZ);
  ctx.restore();

  // Dynamic player-placed barricades
  for (let i = staticColliderCount; i < colliders.length; i++) {
    const c = colliders[i];
    const rx = (c.minX - playerX) * pxPerMeter;
    const rz = (c.minZ - playerZ) * pxPerMeter;
    const rw = Math.max(2, (c.maxX - c.minX) * pxPerMeter);
    const rh = Math.max(2, (c.maxZ - c.minZ) * pxPerMeter);
    const style = getColliderFillColor(c);
    ctx.fillStyle = style.fill;
    ctx.fillRect(rx, rz, rw, rh);
    ctx.strokeStyle = '#ffd24d';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(rx, rz, rw, rh);
  }
  ctx.restore();

  // 2. Subtle tactical grid & player FOV sight cone
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(half, 0);
  ctx.lineTo(half, size);
  ctx.moveTo(0, half);
  ctx.lineTo(size, half);
  ctx.stroke();

  const coneRadius = half * 0.78;
  const coneHalfAngle = 0.58; // ~66 deg FOV wedge pointing UP (-PI/2)
  const coneGrad = ctx.createRadialGradient(half, half, 2, half, half, coneRadius);
  coneGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
  coneGrad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(half, half);
  ctx.arc(half, half, coneRadius, -Math.PI * 0.5 - coneHalfAngle, -Math.PI * 0.5 + coneHalfAngle);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Precompute player local basis: forward = (-sin(yaw), -cos(yaw)), right = (cos(yaw), -sin(yaw))
  const fwdX = -Math.sin(playerYaw);
  const fwdZ = -Math.cos(playerYaw);
  const rightX = Math.cos(playerYaw);
  const rightZ = -Math.sin(playerYaw);
  const innerClamp = half - 5;

  // 3. Training targets (Target Range mode)
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    const dx = t.x - playerX;
    const dz = t.z - playerZ;
    const lr = (dx * rightX + dz * rightZ) * pxPerMeter;
    const lf = (dx * fwdX + dz * fwdZ) * pxPerMeter;
    const cx = half + lr;
    const cy = half - lf;
    if (cx >= 3 && cx <= size - 3 && cy >= 3 && cy <= size - 3) {
      ctx.fillStyle = '#141516';
      ctx.fillRect(cx - 3.5, cy - 3.5, 7, 7);
      ctx.fillStyle = '#8fe06a';
      ctx.fillRect(cx - 2.5, cy - 2.5, 5, 5);
    }
  }

  // 4. Active TNT / Frag hazards
  const blink = Math.sin(elapsed * 16) > 0;
  for (let i = 0; i < hazards.length; i++) {
    const h = hazards[i];
    if (h.kind === 'flash') continue;
    const dx = h.x - playerX;
    const dz = h.z - playerZ;
    const lr = (dx * rightX + dz * rightZ) * pxPerMeter;
    const lf = (dx * fwdX + dz * fwdZ) * pxPerMeter;
    const cx = half + lr;
    const cy = half - lf;
    if (cx >= 3 && cx <= size - 3 && cy >= 3 && cy <= size - 3) {
      ctx.fillStyle = '#141516';
      ctx.fillRect(cx - 3.5, cy - 3.5, 7, 7);
      ctx.fillStyle = blink ? '#ffd24d' : '#ff6b35';
      ctx.fillRect(cx - 2.5, cy - 2.5, 5, 5);
    }
  }

  // 5. Enemy bots (in-range square markers + out-of-range square-edge directional pings)
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    const dx = e.x - playerX;
    const dz = e.z - playerZ;
    const ox = (dx * rightX + dz * rightZ) * pxPerMeter;
    const oy = -(dx * fwdX + dz * fwdZ) * pxPerMeter;
    const maxAbs = Math.max(Math.abs(ox), Math.abs(oy));

    if (maxAbs <= innerClamp) {
      const cx = half + ox;
      const cy = half + oy;
      const r = e.variant === 'heavy' ? 4 : 3;

      if (e.spotted) {
        // Subtle alert halo when bot has active line-of-sight / firing
        ctx.strokeStyle = 'rgba(255, 210, 77, 0.72)';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx - r - 2, cy - r - 2, (r + 2) * 2, (r + 2) * 2);
      }

      ctx.fillStyle = '#141516';
      ctx.fillRect(cx - r - 1, cy - r - 1, (r + 1) * 2, (r + 1) * 2);
      ctx.fillStyle = e.variant === 'heavy' ? '#ff3b30' : '#ff5548';
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

      if (e.variant === 'heavy') {
        ctx.fillStyle = '#ffd24d';
        ctx.fillRect(cx - 1, cy - 1, 2, 2);
      }
    } else {
      // Clamp direction onto the square border so off-radar flankers show directional bearing
      const k = innerClamp / Math.max(0.001, maxAbs);
      const ex = half + ox * k;
      const ey = half + oy * k;
      const edgeR = e.variant === 'heavy' ? 2.8 : 2.2;
      ctx.fillStyle = '#141516';
      ctx.fillRect(ex - edgeR - 0.8, ey - edgeR - 0.8, (edgeR + 0.8) * 2, (edgeR + 0.8) * 2);
      ctx.fillStyle = e.spotted ? '#ffd24d' : '#ff453a';
      ctx.fillRect(ex - edgeR, ey - edgeR, edgeR * 2, edgeR * 2);
    }
  }

  // 6. Center Player Chevron (pointing UP in look direction)
  ctx.save();
  ctx.translate(half, half);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#141516';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -6);
  ctx.lineTo(4.5, 4.5);
  ctx.lineTo(0, 2);
  ctx.lineTo(-4.5, 4.5);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  ctx.restore();

  // 7. World-North ("N") compass badge clamped cleanly on the square perimeter
  // World North = (0, -1): localRight = sin(yaw), localForward = cos(yaw) => canvas (sin(yaw), -cos(yaw))
  const nx = Math.sin(playerYaw);
  const ny = -Math.cos(playerYaw);
  const nScale = (half - 7) / Math.max(0.001, Math.max(Math.abs(nx), Math.abs(ny)));
  const nCx = half + nx * nScale;
  const nCy = half + ny * nScale;
  ctx.fillStyle = 'rgba(20, 21, 22, 0.9)';
  ctx.fillRect(nCx - 5.5, nCy - 5.5, 11, 11);
  ctx.strokeStyle = '#ffd24d';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(nCx - 5.5, nCy - 5.5, 11, 11);
  ctx.fillStyle = '#ffd24d';
  ctx.font = 'bold 8px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', nCx, nCy + 0.5);
}
