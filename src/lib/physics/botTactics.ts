import * as THREE from 'three';
import { PLAYABLE_BOUND, type ArenaCollider } from '../world/blockForceScene';

export interface TacticalCoverResult {
  found: boolean;
  coverX: number;
  coverY: number;
  coverZ: number;
  hasPeek: boolean;
  peekX: number;
  peekY: number;
  peekZ: number;
  verticalPeek: boolean; // True when crouching hides behind waist-high cover & standing shoots over it
}

export interface FlankQueryOptions {
  botX: number;
  botZ: number;
  targetX: number;
  targetZ: number;
  playerFwdX: number;
  playerFwdZ: number;
  preferredDist: number;
  sideSign: number;
  desiredSectorAngle?: number; // Desired angle offset (rad) from player's forward gaze (-PI..PI)
  teammates: ReadonlyArray<{ x: number; z: number }>;
  teammateAngles?: ReadonlyArray<number>; // World angles from target -> each teammate / claimed flank spot
  botHasLOS: (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => boolean;
}

export interface PathQueryOptions {
  threatX?: number;
  threatZ?: number;
  threatFwdX?: number;
  threatFwdZ?: number;
  avoidThreatSight?: boolean;
  maxExpansions?: number;
}

const CELL_SIZE = 1.6;
const HALF_SPAN = PLAYABLE_BOUND - 1.5; // ~44.5m
const GRID_DIM = Math.floor((HALF_SPAN * 2) / CELL_SIZE) + 1; // ~56
const GRID_COUNT = GRID_DIM * GRID_DIM;
const ORIGIN = -HALF_SPAN;

export class BotTacticalGrid {
  private walkable = new Uint8Array(GRID_COUNT);
  private groundY = new Float32Array(GRID_COUNT);
  private coverScore = new Uint8Array(GRID_COUNT);
  private builtKey = '';

  // Reusable zero-GC A* buffers
  private gScore = new Float32Array(GRID_COUNT);
  private fScore = new Float32Array(GRID_COUNT);
  private parent = new Int16Array(GRID_COUNT);
  private closed = new Uint8Array(GRID_COUNT);
  private inOpen = new Uint8Array(GRID_COUNT);
  private heap = new Int32Array(GRID_COUNT + 4);
  private touched: number[] = [];

  private worldToGrid(wx: number, wz: number): [number, number] {
    const gx = THREE.MathUtils.clamp(Math.round((wx - ORIGIN) / CELL_SIZE), 0, GRID_DIM - 1);
    const gz = THREE.MathUtils.clamp(Math.round((wz - ORIGIN) / CELL_SIZE), 0, GRID_DIM - 1);
    return [gx, gz];
  }

  private gridToX(gx: number): number {
    return ORIGIN + gx * CELL_SIZE;
  }

  private gridToZ(gz: number): number {
    return ORIGIN + gz * CELL_SIZE;
  }

  public ensureSynced(
    colliders: ReadonlyArray<ArenaCollider>,
    getTerrainY: (x: number, z: number) => number,
    hasHeadroomAt: (x: number, z: number, footY: number, height: number, pad?: number) => boolean,
    mapKey: string,
  ): void {
    const key = `${mapKey}:${colliders.length}`;
    if (this.builtKey === key) return;
    this.builtKey = key;

    const pad = 0.58;
    for (let gz = 0; gz < GRID_DIM; gz++) {
      const wz = this.gridToZ(gz);
      for (let gx = 0; gx < GRID_DIM; gx++) {
        const idx = gz * GRID_DIM + gx;
        const wx = this.gridToX(gx);
        const ty = getTerrainY(wx, wz);
        this.groundY[idx] = ty;
        if (ty < 0.08) {
          this.walkable[idx] = 0;
          this.coverScore[idx] = 0;
          continue;
        }
        if (!hasHeadroomAt(wx, wz, ty, 1.66, 0.44)) {
          this.walkable[idx] = 0;
          this.coverScore[idx] = 0;
          continue;
        }

        let blocked = false;
        let adjacentCover = 0;
        for (let ci = 0; ci < colliders.length; ci++) {
          const c = colliders[ci];
          if (c.walkSolid === false) continue;
          if (c.maxY <= ty + 0.18 || c.minY >= ty + 1.68) continue;

          if (wx + pad > c.minX && wx - pad < c.maxX && wz + pad > c.minZ && wz - pad < c.maxZ) {
            blocked = true;
            break;
          }
          // Check if solid block sits within cover-hugging range (~1.45m) and rises at least waist-high
          if (c.maxY >= ty + 1.02) {
            const coverPad = 1.48;
            if (
              wx + coverPad > c.minX &&
              wx - coverPad < c.maxX &&
              wz + coverPad > c.minZ &&
              wz - coverPad < c.maxZ
            ) {
              adjacentCover += c.maxY >= ty + 1.65 ? 2 : 1;
            }
          }
        }
        this.walkable[idx] = blocked ? 0 : 1;
        this.coverScore[idx] = blocked ? 0 : Math.min(10, adjacentCover);
      }
    }
  }

  public isCellWalkable(gx: number, gz: number): boolean {
    if (gx < 0 || gx >= GRID_DIM || gz < 0 || gz >= GRID_DIM) return false;
    return this.walkable[gz * GRID_DIM + gx] === 1;
  }

  public findNearestWalkableCell(wx: number, wz: number): number {
    const [cx, cz] = this.worldToGrid(wx, wz);
    const startIdx = cz * GRID_DIM + cx;
    if (this.walkable[startIdx] === 1) return startIdx;

    let bestIdx = -1;
    let bestDistSq = 1e9;
    for (let r = 1; r <= 5; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const nx = cx + dx;
          const nz = cz + dz;
          if (!this.isCellWalkable(nx, nz)) continue;
          const nIdx = nz * GRID_DIM + nx;
          const px = this.gridToX(nx);
          const pz = this.gridToZ(nz);
          const dSq = (px - wx) * (px - wx) + (pz - wz) * (pz - wz);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestIdx = nIdx;
          }
        }
      }
      if (bestIdx !== -1) return bestIdx;
    }
    return -1;
  }

  private hasWalkableSegment(ax: number, az: number, bx: number, bz: number): boolean {
    const dx = bx - ax;
    const dz = bz - az;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.8) return true;
    const steps = Math.ceil(dist / 0.75);
    let prevY = this.groundY[this.findNearestWalkableCell(ax, az)] ?? 0;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const sx = ax + dx * t;
      const sz = az + dz * t;
      const [gx, gz] = this.worldToGrid(sx, sz);
      const idx = gz * GRID_DIM + gx;
      if (this.walkable[idx] === 0) return false;
      const curY = this.groundY[idx];
      if (Math.abs(curY - prevY) > 1.05) return false;
      prevY = curY;
    }
    return true;
  }

  public findPath(
    startX: number,
    startZ: number,
    goalX: number,
    goalZ: number,
    outWaypoints: THREE.Vector3[],
    opts?: PathQueryOptions,
  ): boolean {
    outWaypoints.length = 0;
    const startIdx = this.findNearestWalkableCell(startX, startZ);
    const goalIdx = this.findNearestWalkableCell(goalX, goalZ);
    if (startIdx < 0 || goalIdx < 0) return false;
    if (startIdx === goalIdx) {
      outWaypoints.push(new THREE.Vector3(goalX, this.groundY[goalIdx], goalZ));
      return true;
    }

    const avoidSight = Boolean(opts?.avoidThreatSight && opts.threatX !== undefined && opts.threatZ !== undefined);
    const tx = opts?.threatX ?? 0;
    const tz = opts?.threatZ ?? 0;
    const tfx = opts?.threatFwdX ?? 0;
    const tfz = opts?.threatFwdZ ?? -1;
    const maxExpansions = opts?.maxExpansions ?? 460;

    // Reset touched nodes from previous run
    for (let i = 0; i < this.touched.length; i++) {
      const tidx = this.touched[i];
      this.closed[tidx] = 0;
      this.inOpen[tidx] = 0;
      this.parent[tidx] = -1;
    }
    this.touched.length = 0;

    const gxGoal = goalIdx % GRID_DIM;
    const gzGoal = Math.floor(goalIdx / GRID_DIM);

    const heuristic = (idx: number): number => {
      const gx = idx % GRID_DIM;
      const gz = Math.floor(idx / GRID_DIM);
      const dx = Math.abs(gx - gxGoal);
      const dz = Math.abs(gz - gzGoal);
      return (dx + dz + (1.4142 - 2) * Math.min(dx, dz)) * CELL_SIZE;
    };

    this.gScore[startIdx] = 0;
    this.fScore[startIdx] = heuristic(startIdx);
    this.parent[startIdx] = -1;
    this.inOpen[startIdx] = 1;
    this.touched.push(startIdx);

    let heapLen = 1;
    this.heap[0] = startIdx;

    const heapSwap = (a: number, b: number) => {
      const tmp = this.heap[a];
      this.heap[a] = this.heap[b];
      this.heap[b] = tmp;
    };

    const heapPush = (nodeIdx: number) => {
      let cur = heapLen++;
      this.heap[cur] = nodeIdx;
      while (cur > 0) {
        const p = (cur - 1) >> 1;
        if (this.fScore[this.heap[cur]] < this.fScore[this.heap[p]]) {
          heapSwap(cur, p);
          cur = p;
        } else break;
      }
    };

    const heapPop = (): number => {
      const top = this.heap[0];
      heapLen -= 1;
      if (heapLen > 0) {
        this.heap[0] = this.heap[heapLen];
        let cur = 0;
        while (true) {
          const left = cur * 2 + 1;
          const right = left + 1;
          let smallest = cur;
          if (left < heapLen && this.fScore[this.heap[left]] < this.fScore[this.heap[smallest]]) {
            smallest = left;
          }
          if (right < heapLen && this.fScore[this.heap[right]] < this.fScore[this.heap[smallest]]) {
            smallest = right;
          }
          if (smallest !== cur) {
            heapSwap(cur, smallest);
            cur = smallest;
          } else break;
        }
      }
      return top;
    };

    const dirs: ReadonlyArray<readonly [number, number, number]> = [
      [1, 0, CELL_SIZE],
      [-1, 0, CELL_SIZE],
      [0, 1, CELL_SIZE],
      [0, -1, CELL_SIZE],
      [1, 1, CELL_SIZE * 1.4142],
      [1, -1, CELL_SIZE * 1.4142],
      [-1, 1, CELL_SIZE * 1.4142],
      [-1, -1, CELL_SIZE * 1.4142],
    ];

    let expansions = 0;
    let bestReachedIdx = startIdx;
    let bestReachedH = heuristic(startIdx);
    let foundGoal = false;

    while (heapLen > 0 && expansions < maxExpansions) {
      const cur = heapPop();
      this.inOpen[cur] = 0;
      if (this.closed[cur] === 1) continue;
      this.closed[cur] = 1;
      expansions++;

      if (cur === goalIdx) {
        bestReachedIdx = cur;
        foundGoal = true;
        break;
      }

      const hCur = heuristic(cur);
      if (hCur < bestReachedH) {
        bestReachedH = hCur;
        bestReachedIdx = cur;
      }

      const cx = cur % GRID_DIM;
      const cz = Math.floor(cur / GRID_DIM);
      const curY = this.groundY[cur];
      const curG = this.gScore[cur];

      for (let d = 0; d < 8; d++) {
        const [ox, oz, baseStep] = dirs[d];
        const nx = cx + ox;
        const nz = cz + oz;
        if (!this.isCellWalkable(nx, nz)) continue;
        // Prevent diagonal corner clipping
        if (ox !== 0 && oz !== 0) {
          if (!this.isCellWalkable(cx + ox, cz) || !this.isCellWalkable(cx, cz + oz)) continue;
        }
        const nIdx = nz * GRID_DIM + nx;
        if (this.closed[nIdx] === 1) continue;

        const nY = this.groundY[nIdx];
        const dy = nY - curY;
        if (dy > 1.02 || dy < -2.4) continue;

        let stepCost = baseStep + (dy > 0.25 ? dy * 0.65 : 0);
        // Subtle cover-hugging preference & player-sightline avoidance during flanks
        const cScore = this.coverScore[nIdx];
        if (cScore > 0) {
          stepCost -= Math.min(0.45, cScore * 0.09);
        }
        if (avoidSight) {
          const wx = this.gridToX(nx);
          const wz = this.gridToZ(nz);
          const vx = wx - tx;
          const vz = wz - tz;
          const vDist = Math.hypot(vx, vz) || 0.001;
          const dotFront = (vx / vDist) * tfx + (vz / vDist) * tfz;
          // Strongly penalize crossing directly inside the player's front gaze cone unless behind cover
          if (dotFront > 0.42 && vDist < 26) {
            const coverShield = Math.min(0.8, cScore * 0.16);
            stepCost += (dotFront - 0.42) * 8.5 * (1 - coverShield);
          }
          if (vDist < 5.2) {
            stepCost += (5.2 - vDist) * 0.85;
          }
        }

        const tentativeG = curG + Math.max(0.4, stepCost);
        const alreadyKnown = this.inOpen[nIdx] === 1 || this.parent[nIdx] !== -1 || nIdx === startIdx;
        if (!alreadyKnown || tentativeG < this.gScore[nIdx]) {
          if (this.parent[nIdx] === -1 && this.inOpen[nIdx] === 0 && nIdx !== startIdx) {
            this.touched.push(nIdx);
          }
          this.parent[nIdx] = cur;
          this.gScore[nIdx] = tentativeG;
          this.fScore[nIdx] = tentativeG + heuristic(nIdx);
          heapPush(nIdx);
          this.inOpen[nIdx] = 1;
        }
      }
    }

    if (bestReachedIdx === startIdx && !foundGoal) return false;

    // Backtrack path
    const rawPts: THREE.Vector3[] = [];
    let trace = bestReachedIdx;
    let safety = 0;
    while (trace !== -1 && trace !== startIdx && safety < 160) {
      const gx = trace % GRID_DIM;
      const gz = Math.floor(trace / GRID_DIM);
      rawPts.push(new THREE.Vector3(this.gridToX(gx), this.groundY[trace], this.gridToZ(gz)));
      trace = this.parent[trace];
      safety++;
    }
    if (rawPts.length === 0) return false;
    rawPts.reverse();
    if (foundGoal) {
      const last = rawPts[rawPts.length - 1];
      last.set(goalX, this.groundY[goalIdx], goalZ);
    }

    // String-pull smoothing so bots run natural diagonal lines around blocks
    let anchorX = startX;
    let anchorZ = startZ;
    let i = 0;
    while (i < rawPts.length) {
      let furthest = i;
      const maxCheck = Math.min(rawPts.length - 1, i + 9);
      for (let j = maxCheck; j > i; j--) {
        if (this.hasWalkableSegment(anchorX, anchorZ, rawPts[j].x, rawPts[j].z)) {
          furthest = j;
          break;
        }
      }
      const chosen = rawPts[furthest];
      outWaypoints.push(chosen);
      anchorX = chosen.x;
      anchorZ = chosen.z;
      i = furthest + 1;
      if (outWaypoints.length >= 14) break;
    }

    return outWaypoints.length > 0;
  }

  public pickSmartCoverSpot(
    botPos: THREE.Vector3,
    threatPos: THREE.Vector3,
    coverCandidates: ReadonlyArray<ArenaCollider>,
    isSpotClear: (x: number, footY: number, z: number, pad?: number) => boolean,
    getTerrainY: (x: number, z: number) => number,
    botHasLOS: (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => boolean,
    teammates: ReadonlyArray<{ x: number; z: number }>,
    maxBound: number,
  ): TacticalCoverResult {
    const res: TacticalCoverResult = {
      found: false,
      coverX: botPos.x,
      coverY: botPos.y,
      coverZ: botPos.z,
      hasPeek: false,
      peekX: botPos.x,
      peekY: botPos.y,
      peekZ: botPos.z,
      verticalPeek: false,
    };

    let bestScore = -1e9;
    const facePad = 0.92;

    for (let ci = 0; ci < coverCandidates.length; ci++) {
      const c = coverCandidates[ci];
      const wX = c.maxX - c.minX;
      const wZ = c.maxZ - c.minZ;
      const bCx = (c.minX + c.maxX) * 0.5;
      const bCz = (c.minZ + c.maxZ) * 0.5;
      const botDist = Math.hypot(bCx - botPos.x, bCz - botPos.z);
      if (botDist > 24 || botDist < 0.35) continue;
      if (c.minY > botPos.y + 1.5 || c.maxY < botPos.y + 0.95) continue;

      const tToBlockX = bCx - threatPos.x;
      const tToBlockZ = bCz - threatPos.z;
      const tDist = Math.hypot(tToBlockX, tToBlockZ) || 0.001;
      if (tDist < 3.0) continue;

      // Test the 2 faces generally oriented away from the threat
      const faces: Array<{ cx: number; cz: number; sideX: number; sideZ: number; span: number; align: number }> = [];
      const nx = tToBlockX / tDist;
      const nz = tToBlockZ / tDist;
      if (Math.abs(nx) > 0.22) {
        faces.push({
          cx: nx > 0 ? c.maxX + facePad : c.minX - facePad,
          cz: THREE.MathUtils.clamp(bCz, c.minZ + 0.35, c.maxZ - 0.35),
          sideX: 0,
          sideZ: 1,
          span: wZ * 0.5 + 0.95,
          align: Math.abs(nx),
        });
      }
      if (Math.abs(nz) > 0.22) {
        faces.push({
          cx: THREE.MathUtils.clamp(bCx, c.minX + 0.35, c.maxX - 0.35),
          cz: nz > 0 ? c.maxZ + facePad : c.minZ - facePad,
          sideX: 1,
          sideZ: 0,
          span: wX * 0.5 + 0.95,
          align: Math.abs(nz),
        });
      }

      for (let fi = 0; fi < faces.length; fi++) {
        const f = faces[fi];
        if (Math.abs(f.cx) > maxBound || Math.abs(f.cz) > maxBound) continue;
        const cy = getTerrainY(f.cx, f.cz);
        if (cy < 0.08) continue;
        if (!isSpotClear(f.cx, cy, f.cz, 0.64)) continue;

        const hiddenCrouch = !botHasLOS(f.cx, cy + 1.05, f.cz, threatPos.x, threatPos.y - 0.15, threatPos.z);
        if (!hiddenCrouch) continue;
        const hiddenStand = !botHasLOS(f.cx, cy + 1.54, f.cz, threatPos.x, threatPos.y - 0.15, threatPos.z);

        // Waist-high cover supports vertical crouch/stand peeking straight over the top!
        const coverHeightAboveFloor = c.maxY - cy;
        const canVerticalPeek =
          !hiddenStand && coverHeightAboveFloor >= 0.95 && coverHeightAboveFloor <= 1.62;

        let hasPeek = canVerticalPeek;
        let peekX = f.cx;
        let peekY = cy;
        let peekZ = f.cz;

        if (!canVerticalPeek) {
          const signOrder = Math.random() > 0.5 ? [1, -1] : [-1, 1];
          for (const sgn of signOrder) {
            const px = THREE.MathUtils.clamp(f.cx + f.sideX * sgn * f.span, -maxBound, maxBound);
            const pz = THREE.MathUtils.clamp(f.cz + f.sideZ * sgn * f.span, -maxBound, maxBound);
            const py = getTerrainY(px, pz);
            if (py < 0.08 || !isSpotClear(px, py, pz, 0.62)) continue;
            if (botHasLOS(px, py + 1.46, pz, threatPos.x, threatPos.y - 0.15, threatPos.z)) {
              hasPeek = true;
              peekX = px;
              peekY = py;
              peekZ = pz;
              break;
            }
          }
        }

        // Penalize spots already occupied by another bot so squad spreads across separate cover
        let crowdPenalty = 0;
        for (let ti = 0; ti < teammates.length; ti++) {
          const td = Math.hypot(teammates[ti].x - f.cx, teammates[ti].z - f.cz);
          if (td < 2.6) crowdPenalty += (2.6 - td) * 8.0;
        }

        const threatDist = Math.hypot(f.cx - threatPos.x, f.cz - threatPos.z);
        const distScore = -Math.abs(threatDist - 12.5) * 0.78;
        const score =
          45 +
          f.align * 6 +
          (hiddenStand ? 10 : canVerticalPeek ? 9 : 4) +
          (hasPeek ? 15 : 0) +
          distScore -
          Math.hypot(f.cx - botPos.x, f.cz - botPos.z) * 1.15 -
          crowdPenalty +
          Math.random() * 1.6;

        if (score > bestScore) {
          bestScore = score;
          res.found = true;
          res.coverX = f.cx;
          res.coverY = cy;
          res.coverZ = f.cz;
          res.hasPeek = hasPeek;
          res.peekX = peekX;
          res.peekY = peekY;
          res.peekZ = peekZ;
          res.verticalPeek = canVerticalPeek;
        }
      }
    }

    // Radial fallback behind terrain hills/ridges if no discrete block face qualified
    if (!res.found) {
      const awayYaw = Math.atan2(botPos.x - threatPos.x, botPos.z - threatPos.z);
      for (let step = 0; step < 12; step++) {
        const angleOff = (step / 12) * Math.PI * 2 - Math.PI;
        const ang = awayYaw + angleOff;
        for (const dist of [7.0, 11.0, 15.0]) {
          const cx = THREE.MathUtils.clamp(botPos.x + Math.sin(ang) * dist, -maxBound, maxBound);
          const cz = THREE.MathUtils.clamp(botPos.z + Math.cos(ang) * dist, -maxBound, maxBound);
          const cy = getTerrainY(cx, cz);
          if (cy < 0.08 || !isSpotClear(cx, cy, cz, 0.7)) continue;
          const hidden = !botHasLOS(cx, cy + 1.15, cz, threatPos.x, threatPos.y - 0.15, threatPos.z);
          if (!hidden) continue;
          const threatDist = Math.hypot(cx - threatPos.x, cz - threatPos.z);
          const score =
            30 +
            Math.min(threatDist, 24) * 0.55 -
            Math.abs(angleOff) * 2.0 -
            Math.hypot(cx - botPos.x, cz - botPos.z) * 0.35;
          if (score > bestScore) {
            bestScore = score;
            res.found = true;
            res.coverX = cx;
            res.coverY = cy;
            res.coverZ = cz;
            res.hasPeek = false;
            res.peekX = cx;
            res.peekY = cy;
            res.peekZ = cz;
            res.verticalPeek = false;
          }
        }
      }
    }

    return res;
  }

  public pickTacticalFlankTarget(
    opts: FlankQueryOptions,
    isSpotClear: (x: number, footY: number, z: number, pad?: number) => boolean,
    getTerrainY: (x: number, z: number) => number,
    out: THREE.Vector3,
  ): void {
    const {
      botX,
      botZ,
      targetX,
      targetZ,
      playerFwdX,
      playerFwdZ,
      preferredDist,
      sideSign,
      desiredSectorAngle,
      teammates,
      teammateAngles,
      botHasLOS,
    } = opts;

    const lookYaw = Math.atan2(playerFwdX, playerFwdZ);
    const botFromTargetYaw = Math.atan2(botX - targetX, botZ - targetZ);
    const maxBound = PLAYABLE_BOUND - 2.5;
    const wrapAngle = (a: number): number => {
      let r = a;
      while (r > Math.PI) r -= Math.PI * 2;
      while (r < -Math.PI) r += Math.PI * 2;
      return r;
    };

    let bestScore = -1e9;
    let bestX = botX;
    let bestY = getTerrainY(botX, botZ);
    let bestZ = botZ;
    let found = false;

    const primaryOffset =
      desiredSectorAngle !== undefined ? desiredSectorAngle : sideSign * 1.68;

    // Sample candidate flank angles centered around the squad-assigned sector + alternate wings
    const candidateWorldAngles: number[] = [
      lookYaw + primaryOffset,
      lookYaw + primaryOffset + sideSign * 0.28,
      lookYaw + primaryOffset - sideSign * 0.28,
      lookYaw + sideSign * 1.55,
      lookYaw + sideSign * 2.15,
      lookYaw + sideSign * 2.65,
      lookYaw - sideSign * 1.65,
      botFromTargetYaw + sideSign * 1.15,
      botFromTargetYaw + sideSign * 1.65,
      botFromTargetYaw - sideSign * 1.25,
    ];

    for (let ai = 0; ai < candidateWorldAngles.length; ai++) {
      const baseAng = candidateWorldAngles[ai];
      for (const distMult of [0.82, 1.04, 1.26]) {
        const dist = THREE.MathUtils.clamp(preferredDist * distMult, 6.4, 22.0);
        const fx = THREE.MathUtils.clamp(targetX + Math.sin(baseAng) * dist, -maxBound, maxBound);
        const fz = THREE.MathUtils.clamp(targetZ + Math.cos(baseAng) * dist, -maxBound, maxBound);
        const fy = getTerrainY(fx, fz);
        if (fy < 0.08 || !isSpotClear(fx, fy, fz, 0.7)) continue;

        const vx = fx - targetX;
        const vz = fz - targetZ;
        const vLen = Math.hypot(vx, vz) || 1;
        const gazeDot = (vx / vLen) * playerFwdX + (vz / vLen) * playerFwdZ; // -1 = rear, +1 = straight ahead
        const blindBonus = (1 - gazeDot) * 11;

        // Strong sector alignment bonus so Left/Right/Rear squadmates hold distinct lanes!
        const candWorldYaw = Math.atan2(vx, vz);
        const sectorDiff = Math.abs(wrapAngle(candWorldYaw - (lookYaw + primaryOffset)));
        const sectorBonus = (1 - Math.min(1, sectorDiff / Math.PI)) * 22;

        // Anti-stacking angular separation against all other squadmates & claimed flank targets
        let angleCrowdPenalty = 0;
        if (teammateAngles && teammateAngles.length > 0) {
          for (let ta = 0; ta < teammateAngles.length; ta++) {
            const angSep = Math.abs(wrapAngle(candWorldYaw - teammateAngles[ta]));
            if (angSep < 0.65) {
              angleCrowdPenalty += (0.65 - angSep) * 28;
            }
          }
        }

        // Extra penalty for sitting straight in front of player's crosshair when a wide flank was assigned
        const headOnPenalty =
          Math.abs(primaryOffset) > 0.9 && gazeDot > 0.68 ? (gazeDot - 0.68) * 32 : 0;

        const [gx, gz] = this.worldToGrid(fx, fz);
        const cScore = this.walkable[gz * GRID_DIM + gx] ? this.coverScore[gz * GRID_DIM + gx] : 0;
        const hiddenFromTarget = !botHasLOS(
          fx,
          fy + 1.35,
          fz,
          targetX,
          getTerrainY(targetX, targetZ) + 1.4,
          targetZ,
        );

        let posCrowdPenalty = 0;
        for (let ti = 0; ti < teammates.length; ti++) {
          const td = Math.hypot(teammates[ti].x - fx, teammates[ti].z - fz);
          if (td < 5.5) posCrowdPenalty += (5.5 - td) * 3.8;
        }

        const travelDist = Math.hypot(fx - botX, fz - botZ);
        const score =
          sectorBonus +
          blindBonus +
          cScore * 1.55 +
          (hiddenFromTarget ? 7.0 : 0) -
          travelDist * 0.34 -
          angleCrowdPenalty -
          posCrowdPenalty -
          headOnPenalty +
          Math.random() * 1.6;

        if (score > bestScore) {
          bestScore = score;
          bestX = fx;
          bestY = fy;
          bestZ = fz;
          found = true;
        }
      }
    }

    if (found) {
      out.set(bestX, bestY, bestZ);
    } else {
      out.set(botX, Math.max(0.08, getTerrainY(botX, botZ)), botZ);
    }
  }
}
