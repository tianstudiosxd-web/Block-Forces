import * as THREE from 'three';

/**
 * Face order matches Three.js BoxGeometry:
 * 0: +X (right), 1: -X (left), 2: +Y (top), 3: -Y (bottom), 4: +Z (front), 5: -Z (back)
 */
export interface VoxelFaceDef {
  readonly index: number;
  readonly dir: readonly [number, number, number];
  /** Four corners in CCW outward-facing winding order around a 1×1×1 cube centered at (0,0,0). */
  readonly verts: readonly [
    readonly [number, number, number],
    readonly [number, number, number],
    readonly [number, number, number],
    readonly [number, number, number],
  ];
}

export const VOXEL_FACES: readonly VoxelFaceDef[] = [
  {
    index: 0,
    dir: [1, 0, 0],
    verts: [
      [0.5, -0.5, 0.5],
      [0.5, -0.5, -0.5],
      [0.5, 0.5, -0.5],
      [0.5, 0.5, 0.5],
    ],
  },
  {
    index: 1,
    dir: [-1, 0, 0],
    verts: [
      [-0.5, -0.5, -0.5],
      [-0.5, -0.5, 0.5],
      [-0.5, 0.5, 0.5],
      [-0.5, 0.5, -0.5],
    ],
  },
  {
    index: 2,
    dir: [0, 1, 0],
    verts: [
      [-0.5, 0.5, 0.5],
      [0.5, 0.5, 0.5],
      [0.5, 0.5, -0.5],
      [-0.5, 0.5, -0.5],
    ],
  },
  {
    index: 3,
    dir: [0, -1, 0],
    verts: [
      [-0.5, -0.5, -0.5],
      [0.5, -0.5, -0.5],
      [0.5, -0.5, 0.5],
      [-0.5, -0.5, 0.5],
    ],
  },
  {
    index: 4,
    dir: [0, 0, 1],
    verts: [
      [-0.5, -0.5, 0.5],
      [0.5, -0.5, 0.5],
      [0.5, 0.5, 0.5],
      [-0.5, 0.5, 0.5],
    ],
  },
  {
    index: 5,
    dir: [0, 0, -1],
    verts: [
      [0.5, -0.5, -0.5],
      [-0.5, -0.5, -0.5],
      [-0.5, 0.5, -0.5],
      [0.5, 0.5, -0.5],
    ],
  },
];

export const FACE_UNIT_UVS: readonly (readonly [number, number])[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

interface QuadBatch {
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  positions: number[];
  normals: number[];
  uvs: number[];
  colors: number[];
  hasColors: boolean;
  indices: number[];
  vertCount: number;
}

class QuadBatchCollector {
  private batches = new Map<string, QuadBatch>();
  private matIds = new WeakMap<THREE.Material, number>();
  private nextMatId = 1;

  private getMatId(mat: THREE.Material): number {
    let id = this.matIds.get(mat);
    if (!id) {
      id = this.nextMatId++;
      this.matIds.set(mat, id);
    }
    return id;
  }

  private getBatch(material: THREE.Material, castShadow: boolean, receiveShadow: boolean): QuadBatch {
    const key = `${this.getMatId(material)}_${castShadow ? 1 : 0}_${receiveShadow ? 1 : 0}`;
    let batch = this.batches.get(key);
    if (!batch) {
      batch = {
        material,
        castShadow,
        receiveShadow,
        positions: [],
        normals: [],
        uvs: [],
        colors: [],
        hasColors: false,
        indices: [],
        vertCount: 0,
      };
      this.batches.set(key, batch);
    }
    return batch;
  }

  pushQuad(
    material: THREE.Material,
    castShadow: boolean,
    receiveShadow: boolean,
    nx: number,
    ny: number,
    nz: number,
    v0x: number, v0y: number, v0z: number, u0: number, uv0: number,
    v1x: number, v1y: number, v1z: number, u1: number, uv1: number,
    v2x: number, v2y: number, v2z: number, u2: number, uv2: number,
    v3x: number, v3y: number, v3z: number, u3: number, uv3: number,
    aoColors?: readonly [
      readonly [number, number, number],
      readonly [number, number, number],
      readonly [number, number, number],
      readonly [number, number, number],
    ],
    flipDiag = false,
  ) {
    const b = this.getBatch(material, castShadow, receiveShadow);
    const base = b.vertCount;
    b.positions.push(
      v0x, v0y, v0z,
      v1x, v1y, v1z,
      v2x, v2y, v2z,
      v3x, v3y, v3z,
    );
    b.normals.push(
      nx, ny, nz,
      nx, ny, nz,
      nx, ny, nz,
      nx, ny, nz,
    );
    b.uvs.push(u0, uv0, u1, uv1, u2, uv2, u3, uv3);
    if (aoColors) {
      b.hasColors = true;
      b.colors.push(
        aoColors[0][0], aoColors[0][1], aoColors[0][2],
        aoColors[1][0], aoColors[1][1], aoColors[1][2],
        aoColors[2][0], aoColors[2][1], aoColors[2][2],
        aoColors[3][0], aoColors[3][1], aoColors[3][2],
      );
    }
    if (flipDiag) {
      b.indices.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
    } else {
      b.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    b.vertCount += 4;
  }

  buildInto(
    group: THREE.Group,
    geometriesOut: THREE.BufferGeometry[],
    materialsOut?: THREE.Material[],
  ): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    const aoMatCache = new Map<THREE.Material, THREE.Material>();

    for (const batch of this.batches.values()) {
      if (batch.vertCount === 0) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(batch.normals, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(batch.uvs, 2));
      let useMat = batch.material;
      if (batch.hasColors && batch.colors.length === batch.vertCount * 3) {
        geo.setAttribute('color', new THREE.Float32BufferAttribute(batch.colors, 3));
        let cached = aoMatCache.get(batch.material);
        if (!cached) {
          cached = batch.material.clone();
          cached.vertexColors = true;
          cached.shadowSide = THREE.DoubleSide;
          aoMatCache.set(batch.material, cached);
          if (materialsOut) materialsOut.push(cached);
        }
        useMat = cached;
      }
      geo.setIndex(batch.indices);
      geo.computeBoundingSphere();
      geometriesOut.push(geo);

      const mesh = new THREE.Mesh(geo, useMat);
      mesh.castShadow = batch.castShadow;
      mesh.receiveShadow = batch.receiveShadow;
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      meshes.push(mesh);
    }
    return meshes;
  }
}

function pickFaceMaterial(mat: THREE.Material | THREE.Material[], faceIndex: number): THREE.Material {
  if (Array.isArray(mat)) {
    return mat[faceIndex] ?? mat[0];
  }
  return mat;
}

export interface VoxelGridStats {
  totalVoxels: number;
  emittedFaces: number;
  culledFaces: number;
  drawCalls: number;
}

interface VoxelEntry {
  x: number;
  y: number;
  z: number;
  mat: THREE.Material | THREE.Material[];
  opaque: boolean;
  castShadow: boolean;
  receiveShadow: boolean;
}

/**
 * Minecraft-style hollow voxel mesh builder.
 * Stores occupied integer 1×1×1 cells and emits ONLY exposed exterior faces
 * (interior shared faces between solid blocks and hidden ground faces at y < cullFloorY
 * are completely omitted), then merges visible faces per material into unified BufferGeometries.
 */
export class HollowVoxelGridBuilder {
  private cells = new Map<string, VoxelEntry>();
  private readonly cullFloorY: number | null;

  constructor(options?: { cullFloorY?: number | null }) {
    this.cullFloorY = options?.cullFloorY === undefined ? 0 : options.cullFloorY;
  }

  private static keyOf(x: number, y: number, z: number): string {
    return `${x},${y},${z}`;
  }

  setVoxel(
    x: number,
    y: number,
    z: number,
    mat: THREE.Material | THREE.Material[],
    options?: { opaque?: boolean; castShadow?: boolean; receiveShadow?: boolean },
  ) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    const iz = Math.round(z);
    this.cells.set(HollowVoxelGridBuilder.keyOf(ix, iy, iz), {
      x: ix,
      y: iy,
      z: iz,
      mat,
      opaque: options?.opaque ?? true,
      castShadow: options?.castShadow ?? true,
      receiveShadow: options?.receiveShadow ?? true,
    });
  }

  has(x: number, y: number, z: number): boolean {
    return this.cells.has(HollowVoxelGridBuilder.keyOf(Math.round(x), Math.round(y), Math.round(z)));
  }

  /**
   * Fills integer voxel coordinates covering [minX..maxX), [minY..maxY), [minZ..maxZ).
   * Overlapping fills deduplicate automatically so corners never Z-fight.
   */
  fillBox(
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
    mat: THREE.Material | THREE.Material[],
    options?: { opaque?: boolean; castShadow?: boolean; receiveShadow?: boolean },
  ) {
    const x0 = Math.round(minX);
    const y0 = Math.round(minY);
    const z0 = Math.round(minZ);
    const x1 = Math.round(maxX);
    const y1 = Math.round(maxY);
    const z1 = Math.round(maxZ);
    const opaque = options?.opaque ?? true;
    const castShadow = options?.castShadow ?? true;
    const receiveShadow = options?.receiveShadow ?? true;

    for (let x = x0; x < x1; x++) {
      for (let y = y0; y < y1; y++) {
        for (let z = z0; z < z1; z++) {
          this.cells.set(HollowVoxelGridBuilder.keyOf(x, y, z), {
            x,
            y,
            z,
            mat,
            opaque,
            castShadow,
            receiveShadow,
          });
        }
      }
    }
  }

  private isOpaqueAt(x: number, y: number, z: number): number {
    const n = this.cells.get(HollowVoxelGridBuilder.keyOf(x, y, z));
    return n && n.opaque ? 1 : 0;
  }

  build(
    targetGroup: THREE.Group,
    geometriesOut: THREE.BufferGeometry[],
    materialsOut?: THREE.Material[],
  ): { meshes: THREE.Mesh[]; stats: VoxelGridStats } {
    const collector = new QuadBatchCollector();
    let emittedFaces = 0;
    let culledFaces = 0;

    // Subtle cool sky-tinted Minecraft AO ramp matching Eclipse V8.5.3 crevice occlusion
    const AO_RGB: readonly (readonly [number, number, number])[] = [
      [0.42, 0.46, 0.55], // deep corner occlusion
      [0.64, 0.67, 0.73],
      [0.83, 0.85, 0.88],
      [1.0, 1.0, 1.0],    // fully open corner
    ];
    const WHITE_QUAD: readonly [
      readonly [number, number, number],
      readonly [number, number, number],
      readonly [number, number, number],
      readonly [number, number, number],
    ] = [AO_RGB[3], AO_RGB[3], AO_RGB[3], AO_RGB[3]];

    for (const cell of this.cells.values()) {
      const cx = cell.x + 0.5;
      const cy = cell.y + 0.5;
      const cz = cell.z + 0.5;

      for (let fi = 0; fi < 6; fi++) {
        const face = VOXEL_FACES[fi];
        const [dx, dy, dz] = face.dir;
        const fx = cell.x + dx;
        const fy = cell.y + dy;
        const fz = cell.z + dz;

        // Skip bottom faces sitting flush on the ground plane
        if (this.cullFloorY !== null && dy === -1 && fy < this.cullFloorY) {
          culledFaces++;
          continue;
        }

        const neighbor = this.cells.get(HollowVoxelGridBuilder.keyOf(fx, fy, fz));

        // Opaque voxels cull faces touching another opaque voxel (leaving faces next to leaves/air visible).
        // Non-opaque voxels (e.g. cutout leaves) cull faces touching any leaf or opaque voxel to avoid Z-fighting.
        if (neighbor && (cell.opaque ? neighbor.opaque : true)) {
          culledFaces++;
          continue;
        }

        const mat = pickFaceMaterial(cell.mat, fi);
        const [v0, v1, v2, v3] = face.verts;
        const isEmissive =
          mat instanceof THREE.MeshStandardMaterial && mat.emissiveIntensity > 0.3;

        let aoQuad = WHITE_QUAD;
        let flipDiag = false;
        if (!isEmissive) {
          const levels = [3, 3, 3, 3];
          for (let vi = 0; vi < 4; vi++) {
            const v = face.verts[vi];
            let s1 = 0;
            let s2 = 0;
            let c = 0;
            if (dx !== 0) {
              const sy = v[1] > 0 ? 1 : -1;
              const sz = v[2] > 0 ? 1 : -1;
              s1 = this.isOpaqueAt(fx, fy + sy, fz);
              s2 = this.isOpaqueAt(fx, fy, fz + sz);
              c = this.isOpaqueAt(fx, fy + sy, fz + sz);
            } else if (dy !== 0) {
              const sx = v[0] > 0 ? 1 : -1;
              const sz = v[2] > 0 ? 1 : -1;
              s1 = this.isOpaqueAt(fx + sx, fy, fz);
              s2 = this.isOpaqueAt(fx, fy, fz + sz);
              c = this.isOpaqueAt(fx + sx, fy, fz + sz);
            } else {
              const sx = v[0] > 0 ? 1 : -1;
              const sy = v[1] > 0 ? 1 : -1;
              s1 = this.isOpaqueAt(fx + sx, fy, fz);
              s2 = this.isOpaqueAt(fx, fy + sy, fz);
              c = this.isOpaqueAt(fx + sx, fy + sy, fz);
            }
            levels[vi] = s1 && s2 ? 0 : 3 - (s1 + s2 + c);
          }
          aoQuad = [AO_RGB[levels[0]], AO_RGB[levels[1]], AO_RGB[levels[2]], AO_RGB[levels[3]]];
          flipDiag = levels[0] + levels[2] < levels[1] + levels[3];
        }

        collector.pushQuad(
          mat,
          cell.castShadow,
          cell.receiveShadow,
          dx, dy, dz,
          cx + v0[0], cy + v0[1], cz + v0[2], FACE_UNIT_UVS[0][0], FACE_UNIT_UVS[0][1],
          cx + v1[0], cy + v1[1], cz + v1[2], FACE_UNIT_UVS[1][0], FACE_UNIT_UVS[1][1],
          cx + v2[0], cy + v2[1], cz + v2[2], FACE_UNIT_UVS[2][0], FACE_UNIT_UVS[2][1],
          cx + v3[0], cy + v3[1], cz + v3[2], FACE_UNIT_UVS[3][0], FACE_UNIT_UVS[3][1],
          aoQuad,
          flipDiag,
        );
        emittedFaces++;
      }
    }

    const meshes = collector.buildInto(targetGroup, geometriesOut, materialsOut);
    return {
      meshes,
      stats: {
        totalVoxels: this.cells.size,
        emittedFaces,
        culledFaces,
        drawCalls: meshes.length,
      },
    };
  }
}

export type BoxUvMode = 'single' | 'tile' | 'world';

export interface HollowBoxInput {
  /** Center X */
  x: number;
  /** Bottom Y (box spans [y, y + h]) */
  y: number;
  /** Center Z */
  z: number;
  w: number;
  h: number;
  d: number;
  mat: THREE.Material | THREE.Material[];
  uvMode?: BoxUvMode;
  castShadow?: boolean;
  receiveShadow?: boolean;
  /** Whether this box hides touching faces of other boxes (default true). */
  occluder?: boolean;
  /** Optional explicit per-face skip flags [+X, -X, +Y, -Y, +Z, -Z]. */
  skipFaces?: readonly [boolean, boolean, boolean, boolean, boolean, boolean];
}

interface StoredBox extends HollowBoxInput {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  uvMode: BoxUvMode;
  castShadow: boolean;
  receiveShadow: boolean;
  occluder: boolean;
}

const EPS = 1e-3;

function isFaceCoveredByOccluder(
  src: StoredBox,
  faceIndex: number,
  occ: StoredBox,
): boolean {
  // Check exact flush/interior containment along face normal + full coverage on the 2 tangent axes
  switch (faceIndex) {
    case 0: // +X face at x = src.maxX
      return (
        occ.minX <= src.maxX + EPS &&
        occ.maxX >= src.maxX - EPS &&
        occ.minY <= src.minY + EPS &&
        occ.maxY >= src.maxY - EPS &&
        occ.minZ <= src.minZ + EPS &&
        occ.maxZ >= src.maxZ - EPS
      );
    case 1: // -X face at x = src.minX
      return (
        occ.maxX >= src.minX - EPS &&
        occ.minX <= src.minX + EPS &&
        occ.minY <= src.minY + EPS &&
        occ.maxY >= src.maxY - EPS &&
        occ.minZ <= src.minZ + EPS &&
        occ.maxZ >= src.maxZ - EPS
      );
    case 2: // +Y face at y = src.maxY
      return (
        occ.minY <= src.maxY + EPS &&
        occ.maxY >= src.maxY - EPS &&
        occ.minX <= src.minX + EPS &&
        occ.maxX >= src.maxX - EPS &&
        occ.minZ <= src.minZ + EPS &&
        occ.maxZ >= src.maxZ - EPS
      );
    case 3: // -Y face at y = src.minY
      return (
        occ.maxY >= src.minY - EPS &&
        occ.minY <= src.minY + EPS &&
        occ.minX <= src.minX + EPS &&
        occ.maxX >= src.maxX - EPS &&
        occ.minZ <= src.minZ + EPS &&
        occ.maxZ >= src.maxZ - EPS
      );
    case 4: // +Z face at z = src.maxZ
      return (
        occ.minZ <= src.maxZ + EPS &&
        occ.maxZ >= src.maxZ - EPS &&
        occ.minX <= src.minX + EPS &&
        occ.maxX >= src.maxX - EPS &&
        occ.minY <= src.minY + EPS &&
        occ.maxY >= src.maxY - EPS
      );
    default: // -Z face at z = src.minZ
      return (
        occ.maxZ >= src.minZ - EPS &&
        occ.minZ <= src.minZ + EPS &&
        occ.minX <= src.minX + EPS &&
        occ.maxX >= src.maxX - EPS &&
        occ.minY <= src.minY + EPS &&
        occ.maxY >= src.maxY - EPS
      );
  }
}

/**
 * Hollow AABB batch builder for non-integer-aligned architectural props, slabs, shelves,
 * and framed single-UV crates. Culls floor-resting bottom faces and faces completely covered
 * by adjacent opaque boxes, then merges remaining faces per material into unified BufferGeometries.
 */
export class HollowBoxBatchBuilder {
  private boxes: StoredBox[] = [];
  private readonly cullFloorY: number | null;

  constructor(options?: { cullFloorY?: number | null }) {
    this.cullFloorY = options?.cullFloorY === undefined ? 0 : options.cullFloorY;
  }

  addBox(input: HollowBoxInput) {
    const hw = input.w / 2;
    const hd = input.d / 2;
    this.boxes.push({
      ...input,
      minX: input.x - hw,
      maxX: input.x + hw,
      minY: input.y,
      maxY: input.y + input.h,
      minZ: input.z - hd,
      maxZ: input.z + hd,
      uvMode: input.uvMode ?? 'tile',
      castShadow: input.castShadow ?? true,
      receiveShadow: input.receiveShadow ?? true,
      occluder: input.occluder ?? true,
    });
  }

  build(
    targetGroup: THREE.Group,
    geometriesOut: THREE.BufferGeometry[],
  ): { meshes: THREE.Mesh[]; emittedFaces: number; culledFaces: number } {
    const collector = new QuadBatchCollector();
    let emittedFaces = 0;
    let culledFaces = 0;

    for (let bi = 0; bi < this.boxes.length; bi++) {
      const box = this.boxes[bi];
      const cy = box.y + box.h / 2;
      const rw = Math.max(1, Math.round(box.w));
      const rh = Math.max(1, Math.round(box.h));
      const rd = Math.max(1, Math.round(box.d));

      for (let fi = 0; fi < 6; fi++) {
        if (box.skipFaces && box.skipFaces[fi]) {
          culledFaces++;
          continue;
        }
        // Bottom face sitting on or below ground floor
        if (this.cullFloorY !== null && fi === 3 && box.minY <= this.cullFloorY + EPS) {
          culledFaces++;
          continue;
        }

        let occluded = false;
        for (let oi = 0; oi < this.boxes.length; oi++) {
          if (oi === bi) continue;
          const occ = this.boxes[oi];
          if (!occ.occluder) continue;
          if (isFaceCoveredByOccluder(box, fi, occ)) {
            occluded = true;
            break;
          }
        }
        if (occluded) {
          culledFaces++;
          continue;
        }

        const face = VOXEL_FACES[fi];
        const [dx, dy, dz] = face.dir;
        const mat = pickFaceMaterial(box.mat, fi);
        const verts = face.verts;

        const wx = [0, 0, 0, 0];
        const wy = [0, 0, 0, 0];
        const wz = [0, 0, 0, 0];
        const uArr = [0, 0, 0, 0];
        const vArr = [0, 0, 0, 0];

        for (let k = 0; k < 4; k++) {
          wx[k] = box.x + verts[k][0] * box.w;
          wy[k] = cy + verts[k][1] * box.h;
          wz[k] = box.z + verts[k][2] * box.d;

          if (box.uvMode === 'world') {
            if (fi === 0) {
              uArr[k] = -wz[k];
              vArr[k] = wy[k];
            } else if (fi === 1) {
              uArr[k] = wz[k];
              vArr[k] = wy[k];
            } else if (fi === 2) {
              uArr[k] = wx[k];
              vArr[k] = -wz[k];
            } else if (fi === 3) {
              uArr[k] = wx[k];
              vArr[k] = wz[k];
            } else if (fi === 4) {
              uArr[k] = wx[k];
              vArr[k] = wy[k];
            } else {
              uArr[k] = -wx[k];
              vArr[k] = wy[k];
            }
          } else if (box.uvMode === 'tile') {
            const u = FACE_UNIT_UVS[k][0];
            const v = FACE_UNIT_UVS[k][1];
            if (fi === 0 || fi === 1) {
              uArr[k] = u * rd;
              vArr[k] = v * rh;
            } else if (fi === 2 || fi === 3) {
              uArr[k] = u * rw;
              vArr[k] = v * rd;
            } else {
              uArr[k] = u * rw;
              vArr[k] = v * rh;
            }
          } else {
            uArr[k] = FACE_UNIT_UVS[k][0];
            vArr[k] = FACE_UNIT_UVS[k][1];
          }
        }

        collector.pushQuad(
          mat,
          box.castShadow,
          box.receiveShadow,
          dx, dy, dz,
          wx[0], wy[0], wz[0], uArr[0], vArr[0],
          wx[1], wy[1], wz[1], uArr[1], vArr[1],
          wx[2], wy[2], wz[2], uArr[2], vArr[2],
          wx[3], wy[3], wz[3], uArr[3], vArr[3],
        );
        emittedFaces++;
      }
    }

    const meshes = collector.buildInto(targetGroup, geometriesOut);
    return { meshes, emittedFaces, culledFaces };
  }
}

/**
 * Creates a hollow 5-face box geometry (open bottom resting flush on the ground)
 * for standalone tactical cover blocks, saving 16.7% triangles per block.
 */
export function createHollowGroundBlockGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertBase = 0;

  for (let fi = 0; fi < 6; fi++) {
    // Skip bottom face (-Y) resting flush on the ground
    if (fi === 3) continue;
    const face = VOXEL_FACES[fi];
    const [dx, dy, dz] = face.dir;
    for (let k = 0; k < 4; k++) {
      const [vx, vy, vz] = face.verts[k];
      positions.push(vx * w, vy * h, vz * d);
      normals.push(dx, dy, dz);
      uvs.push(FACE_UNIT_UVS[k][0], FACE_UNIT_UVS[k][1]);
    }
    indices.push(vertBase, vertBase + 1, vertBase + 2, vertBase, vertBase + 2, vertBase + 3);
    vertBase += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}
