import * as THREE from 'three';
import { type BlockTexKind, createPixelBlockTexture } from './blockForceScene';
import { HollowBoxBatchBuilder } from '../models/voxelMeshBuilder';

export interface BunkerWarehouseLobbyBuild {
  group: THREE.Group;
  update: (timeSec: number) => void;
  dispose: () => void;
}

export function createBunkerWarehouseLobby(
  maxAnisotropy = 4,
  options: { isMobile?: boolean; allowShadows?: boolean } = {},
): BunkerWarehouseLobbyBuild {
  const { isMobile = false, allowShadows = true } = options;
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  const loadMat = (
    kind: BlockTexKind,
    rough = 0.85,
    metal = 0.08,
    emissiveHex?: string,
    emissiveIntensity = 0,
  ) => {
    const tex = createPixelBlockTexture(kind, maxAnisotropy);
    texs.push(tex);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: rough,
      metalness: metal,
      emissive: emissiveHex ? new THREE.Color(emissiveHex) : new THREE.Color('#000000'),
      emissiveIntensity,
    });
    mats.push(mat);
    return mat;
  };

  const deepslateMat = loadMat('deepslate_tiles', 0.72, 0.16);
  const stoneMat = loadMat('stone_bricks', 0.88, 0.05);
  const ironMat = loadMat('bunker_steel', 0.4, 0.56);
  const blastDoorMat = loadMat('blast_door', 0.46, 0.52);
  const hazardMat = loadMat('hazard_stripe', 0.7, 0.14);
  const grateMat = loadMat('steel_grate', 0.5, 0.48);
  const haySideMat = loadMat('hay_block_side', 0.88, 0.02);
  const hayTopMat = loadMat('hay_block_top', 0.88, 0.02);
  const hayMats: THREE.Material[] = [
    haySideMat,
    haySideMat,
    hayTopMat,
    hayTopMat,
    haySideMat,
    haySideMat,
  ];
  const oakMat = loadMat('oak_planks', 0.84, 0.02);
  const obsidianMat = loadMat('obsidian', 0.55, 0.25);

  const spruceSideMat = loadMat('spruce_log', 0.9, 0.02);
  const spruceTopMat = loadMat('spruce_log_top', 0.88, 0.02);
  const spruceMats: THREE.Material[] = [
    spruceSideMat,
    spruceSideMat,
    spruceTopMat,
    spruceTopMat,
    spruceSideMat,
    spruceSideMat,
  ];

  const crateSideMat = loadMat('crate', 0.84, 0.05);
  const crateTopMat = loadMat('crate_top', 0.84, 0.05);
  const crateMats: THREE.Material[] = [
    crateSideMat,
    crateSideMat,
    crateTopMat,
    crateTopMat,
    crateSideMat,
    crateSideMat,
  ];

  const tntSideMat = loadMat('tnt_side', 0.84, 0.02);
  const tntTopMat = loadMat('tnt_top', 0.84, 0.02);
  const tntBottomMat = loadMat('tnt_bottom', 0.84, 0.02);
  const tntMats: THREE.Material[] = [
    tntSideMat,
    tntSideMat,
    tntTopMat,
    tntBottomMat,
    tntSideMat,
    tntSideMat,
  ];

  const warmLampMat = loadMat('bunker_lamp', 0.3, 0.1, '#ffcf70', 1.45);
  const beaconMat = new THREE.MeshStandardMaterial({
    color: '#ff6a2b',
    emissive: new THREE.Color('#ff551a'),
    emissiveIntensity: 2.1,
    roughness: 0.25,
    metalness: 0.2,
  });
  mats.push(beaconMat);

  // Collect all bunker blocks into a hollow face-culled batch builder so unseen ground/outer/touching
  // faces are skipped and remaining faces merge per material into minimal draw calls.
  const boxBatch = new HollowBoxBatchBuilder({ cullFloorY: 0 });

  const placeBlock = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material | THREE.Material[],
    uvMode: 'tile' | 'single' = 'tile',
    castShadow = allowShadows,
    receiveShadow = true,
    skipFaces?: readonly [boolean, boolean, boolean, boolean, boolean, boolean],
  ) => {
    boxBatch.addBox({
      x,
      y,
      z,
      w,
      h,
      d,
      mat,
      uvMode: uvMode === 'tile' ? 'world' : 'single',
      castShadow,
      receiveShadow,
      occluder: true,
      skipFaces,
    });
  };

  // ────────── 1. SEALED BUNKER FLOOR, WALLS & CEILING (FLAT FLOOR AT Y = 0, ZERO PODIUM) ──────────
  // Main flat warehouse deepslate floor slab: X[-14..14], Y[-1..0], Z[-14..12] (only +Y top face is visible inside)
  placeBlock(0, -1, -1, 28, 1, 26, deepslateMat, 'tile', false, true, [
    true, true, false, true, true, true,
  ]);

  // Steel drainage grates continuously flanking central bay: X[-5..-4] and X[4..5], Z[-11..10.3]
  placeBlock(-4.5, 0, -0.35, 1, 0.03, 21.3, grateMat, 'tile', false, true);
  placeBlock(4.5, 0, -0.35, 1, 0.03, 21.3, grateMat, 'tile', false, true);

  // Continuous hazard stripe loading runway framing the entire bunker from blast door (Z=-11) past player to front hatch (Z=+10.3)
  placeBlock(-2.5, 0, -0.35, 1, 0.02, 21.3, hazardMat, 'tile', false, true);
  placeBlock(2.5, 0, -0.35, 1, 0.02, 21.3, hazardMat, 'tile', false, true);
  placeBlock(0, 0, -10.5, 4, 0.02, 1, hazardMat, 'tile', false, true);
  placeBlock(0, 0, 9.8, 4, 0.02, 1, hazardMat, 'tile', false, true);

  // Outer bunker enclosure walls: Y[0..9.5] (skip unseen exterior, top, and bottom faces)
  placeBlock(0, 0, -13.5, 28, 9.5, 1, deepslateMat, 'tile', false, true, [
    true, true, true, true, false, true,
  ]);
  placeBlock(0, 0, 11.5, 28, 9.5, 1, deepslateMat, 'tile', false, true, [
    true, true, true, true, true, false,
  ]);
  placeBlock(-13.5, 0, -1, 1, 9.5, 24, stoneMat, 'tile', false, true, [
    false, true, true, true, true, true,
  ]);
  placeBlock(13.5, 0, -1, 1, 9.5, 24, stoneMat, 'tile', false, true, [
    true, false, true, true, true, true,
  ]);

  // Back-wall reinforced stone & concrete cladding strictly flanking the blast door
  placeBlock(-9.25, 0, -12.8, 7.5, 3, 0.4, stoneMat, 'tile', false, true);
  placeBlock(-9.25, 3, -12.8, 7.5, 5, 0.4, deepslateMat, 'tile', false, true);
  placeBlock(9.25, 0, -12.8, 7.5, 3, 0.4, stoneMat, 'tile', false, true);
  placeBlock(9.25, 3, -12.8, 7.5, 5, 0.4, deepslateMat, 'tile', false, true);

  // Ceiling slab: Y[9.5..10.5], X[-14..14], Z[-14..12] (only -Y underside is visible inside)
  placeBlock(0, 9.5, -1, 28, 1, 26, deepslateMat, 'tile', false, true, [
    true, true, true, false, true, true,
  ]);

  // Transverse ceiling concrete beams (Y[8.3..9.5]) + iron bottom flanges (Y[8.0..8.3]) spanning X[-13..13]
  for (const bz of [-10, -5, 0, 5, 9.5]) {
    placeBlock(0, 8.3, bz, 26, 1.2, 1, deepslateMat, 'tile', false, true);
    placeBlock(0, 8.0, bz, 26, 0.3, 0.6, ironMat, 'tile', false, true);
  }

  // Longitudinal ventilation ducts cleanly suspended below beam flanges & forward of back buttresses
  placeBlock(-6.8, 7.1, -0.6, 1.6, 0.9, 22.0, ironMat, 'tile', false, true);
  placeBlock(6.8, 7.1, -0.6, 1.6, 0.9, 22.0, ironMat, 'tile', false, true);

  // Side structural buttress pillars flush inside side walls
  for (const pz of [-11, -6, -1, 4, 9]) {
    placeBlock(-12.4, 0, pz, 1.2, 8.0, 1.2, deepslateMat, 'tile', allowShadows, true);
    placeBlock(-11.65, 0, pz, 0.3, 8.0, 0.6, ironMat, 'tile', false, true);
    placeBlock(12.4, 0, pz, 1.2, 8.0, 1.2, deepslateMat, 'tile', allowShadows, true);
    placeBlock(11.65, 0, pz, 0.3, 8.0, 0.6, ironMat, 'tile', false, true);

    if (pz !== 9) {
      placeBlock(-11.35, 4.1, pz, 0.3, 0.7, 0.5, warmLampMat, 'single', false, false);
      placeBlock(11.35, 4.1, pz, 0.3, 0.7, 0.5, warmLampMat, 'single', false, false);
    }
  }

  // ────────── 2. HERO BACKDROP: REINFORCED BLAST VAULT DOOR (X[-5.5..5.5], Z[-13..-11.4]) ──────────
  placeBlock(-4.8, 0, -12.2, 1.4, 7.2, 1.6, obsidianMat, 'tile');
  placeBlock(4.8, 0, -12.2, 1.4, 7.2, 1.6, obsidianMat, 'tile');
  placeBlock(-3.7, 0, -12.3, 0.8, 6.2, 1.4, hazardMat, 'tile');
  placeBlock(3.7, 0, -12.3, 0.8, 6.2, 1.4, hazardMat, 'tile');
  placeBlock(0, 6.2, -12.2, 8.2, 1.0, 1.6, hazardMat, 'tile');
  placeBlock(0, 7.2, -12.2, 11.0, 2.3, 1.6, deepslateMat, 'tile');

  placeBlock(-1.65, 0, -12.65, 3.3, 6.2, 0.7, blastDoorMat, 'tile');
  placeBlock(1.65, 0, -12.65, 3.3, 6.2, 0.7, blastDoorMat, 'tile');
  placeBlock(0, 2.1, -12.075, 4.4, 0.65, 0.45, ironMat, 'tile');
  placeBlock(0, 4.2, -12.075, 4.4, 0.65, 0.45, ironMat, 'tile');

  placeBlock(0, 7.45, -11.2, 1.2, 0.42, 0.4, beaconMat, 'single', false, false);
  placeBlock(-2.4, 6.45, -11.2, 1.4, 0.35, 0.4, warmLampMat, 'single', false, false);
  placeBlock(2.4, 6.45, -11.2, 1.4, 0.35, 0.4, warmLampMat, 'single', false, false);

  placeBlock(-8.5, 0, -12.2, 1.5, 8.0, 0.8, deepslateMat, 'tile');
  placeBlock(8.5, 0, -12.2, 1.5, 8.0, 0.8, deepslateMat, 'tile');
  placeBlock(-10.75, 6.4, -12.2, 3.0, 0.55, 0.6, ironMat, 'tile');
  placeBlock(-6.625, 6.4, -12.2, 2.25, 0.55, 0.6, ironMat, 'tile');
  placeBlock(6.625, 6.4, -12.2, 2.25, 0.55, 0.6, ironMat, 'tile');
  placeBlock(10.75, 6.4, -12.2, 3.0, 0.55, 0.6, ironMat, 'tile');

  // ────────── 3. LEFT BAY: WAREHOUSE SHELVING RACKS, AMMO & ORDNANCE ──────────
  const buildShelvingRack = (cx: number, cz: number, lengthZ: number, shelfCount = 3) => {
    const postZOffset = lengthZ / 2 + 0.2;
    const widthX = 2.2;
    const height = shelfCount * 2.1 + 0.45;
    for (const dx of [-widthX / 2 + 0.2, widthX / 2 - 0.2]) {
      for (const dz of [-postZOffset, postZOffset]) {
        placeBlock(cx + dx, 0, cz + dz, 0.4, height, 0.4, spruceMats, 'tile');
      }
    }
    for (let s = 0; s < shelfCount; s++) {
      const sy = 0.25 + s * 2.1;
      placeBlock(cx, sy, cz, widthX, 0.22, lengthZ, oakMat, 'tile');
    }
    placeBlock(cx, height - 0.22, cz, widthX, 0.22, lengthZ, grateMat, 'tile');
  };

  // Left rear tall rack
  buildShelvingRack(-10.0, -7.8, 5.2, 3);
  placeBlock(-10.0, 0.47, -9.2, 1.3, 1.3, 1.3, crateMats, 'single');
  placeBlock(-10.0, 0.47, -7.5, 1.2, 1.1, 1.2, hayMats, 'single');
  placeBlock(-10.0, 0.47, -5.9, 1.2, 1.2, 1.2, tntMats, 'single');
  placeBlock(-10.0, 2.57, -9.0, 1.3, 1.2, 1.3, hayMats, 'single');
  placeBlock(-10.0, 2.57, -7.3, 1.3, 1.3, 1.3, crateMats, 'single');
  placeBlock(-10.0, 2.57, -5.8, 1.1, 1.1, 1.1, ironMat, 'single');
  placeBlock(-10.0, 4.67, -8.8, 1.2, 1.2, 1.2, crateMats, 'single');
  placeBlock(-10.0, 4.67, -6.9, 1.3, 1.1, 1.3, hayMats, 'single');

  // Left mid rack
  buildShelvingRack(-10.0, -0.4, 5.0, 3);
  placeBlock(-10.0, 0.47, -1.8, 1.3, 1.3, 1.3, hayMats, 'single');
  placeBlock(-10.0, 0.47, -0.1, 1.3, 1.3, 1.3, crateMats, 'single');
  placeBlock(-10.0, 0.47, 1.4, 1.2, 1.2, 1.2, ironMat, 'single');
  placeBlock(-10.0, 2.57, -1.5, 1.2, 1.2, 1.2, tntMats, 'single');
  placeBlock(-10.0, 2.57, 0.4, 1.3, 1.3, 1.3, crateMats, 'single');
  placeBlock(-10.0, 4.67, -0.8, 1.3, 1.1, 1.3, hayMats, 'single');

  // Left inner supply pallet & midground stacked cargo crates
  placeBlock(-6.8, 0, -8.8, 2.8, 0.25, 2.8, oakMat, 'tile');
  placeBlock(-7.4, 0.25, -9.4, 1.2, 1.2, 1.2, crateMats, 'single');
  placeBlock(-6.0, 0.25, -9.3, 1.1, 1.1, 1.1, hayMats, 'single');
  placeBlock(-7.0, 0.25, -7.9, 1.1, 1.1, 1.1, hayMats, 'single');
  placeBlock(-7.2, 1.45, -9.2, 1.0, 1.0, 1.0, tntMats, 'single');

  placeBlock(-6.6, 0, -3.8, 2.6, 0.25, 2.4, oakMat, 'tile');
  placeBlock(-7.1, 0.25, -4.1, 1.2, 1.2, 1.2, crateMats, 'single');
  placeBlock(-5.8, 0.25, -3.4, 1.0, 1.0, 1.0, ironMat, 'single');
  placeBlock(-7.1, 1.45, -4.1, 0.9, 0.8, 0.9, hayMats, 'single');

  // ────────── 4. RIGHT BAY: CARGO PALLETS, LOCKERS & SUPPLY CONTAINERS ──────────
  buildShelvingRack(10.0, -7.8, 5.2, 3);
  placeBlock(10.0, 0.47, -9.2, 1.3, 1.3, 1.3, ironMat, 'single');
  placeBlock(10.0, 0.47, -7.5, 1.3, 1.3, 1.3, crateMats, 'single');
  placeBlock(10.0, 0.47, -5.9, 1.2, 1.1, 1.2, hayMats, 'single');
  placeBlock(10.0, 2.57, -9.0, 1.3, 1.3, 1.3, crateMats, 'single');
  placeBlock(10.0, 2.57, -7.2, 1.2, 1.2, 1.2, tntMats, 'single');
  placeBlock(10.0, 2.57, -5.7, 1.2, 1.1, 1.2, hayMats, 'single');
  placeBlock(10.0, 4.67, -8.5, 1.3, 1.2, 1.3, crateMats, 'single');
  placeBlock(10.0, 4.67, -6.4, 1.2, 1.2, 1.2, ironMat, 'single');

  // Heavy military steel lockers cleanly clear of side wall pillars (X[10.20..11.50]) & handles flush on X=10.20
  for (const lz of [-2.8, -1.35, 0.1, 1.55]) {
    placeBlock(10.85, 0, lz, 1.3, 3.4, 1.25, blastDoorMat, 'single');
    placeBlock(10.16, 1.8, lz + 0.3, 0.08, 0.5, 0.14, ironMat, 'single', false, false);
  }

  // Right rear shipping pallet
  placeBlock(6.8, 0, -8.5, 3.0, 0.25, 3.0, oakMat, 'tile');
  placeBlock(6.1, 0.25, -9.1, 1.2, 1.2, 1.2, crateMats, 'single');
  placeBlock(7.5, 0.25, -9.0, 1.2, 1.2, 1.2, hayMats, 'single');
  placeBlock(6.6, 0.25, -7.7, 1.1, 1.1, 1.1, tntMats, 'single');
  placeBlock(6.3, 1.45, -8.9, 1.0, 1.0, 1.0, hayMats, 'single');

  // Right midground ordnance & equipment pallet
  placeBlock(6.8, 0, -3.8, 2.6, 0.25, 2.4, oakMat, 'tile');
  placeBlock(7.2, 0.25, -4.1, 1.2, 1.2, 1.2, ironMat, 'single');
  placeBlock(6.0, 0.25, -3.4, 1.1, 1.0, 1.1, hayMats, 'single');
  placeBlock(7.2, 1.45, -4.1, 0.9, 0.9, 0.9, crateMats, 'single');

  // Outer foreground cargo stacks
  placeBlock(-7.6, 0, 4.7, 2.8, 0.25, 2.8, oakMat, 'tile');
  placeBlock(-8.2, 0.25, 5.1, 1.2, 1.2, 1.2, crateMats, 'single');
  placeBlock(-6.8, 0.25, 4.3, 1.0, 1.0, 1.0, hayMats, 'single');
  placeBlock(-8.1, 1.45, 5.0, 0.9, 0.9, 0.9, tntMats, 'single');

  placeBlock(7.6, 0, 4.8, 2.8, 0.25, 2.8, oakMat, 'tile');
  placeBlock(8.2, 0.25, 5.3, 1.2, 1.2, 1.2, ironMat, 'single');
  placeBlock(6.8, 0.25, 4.3, 1.1, 1.1, 1.1, crateMats, 'single');
  placeBlock(8.1, 1.45, 5.2, 1.0, 0.9, 1.0, hayMats, 'single');

  // Rear wall crates & secondary hatch behind camera
  placeBlock(-6.5, 0, 9.6, 2.2, 1.5, 1.6, crateMats, 'single');
  placeBlock(6.5, 0, 9.6, 2.2, 1.5, 1.6, hayMats, 'single');
  placeBlock(0, 0, 10.65, 4.2, 4.6, 0.7, blastDoorMat, 'tile');
  placeBlock(0, 4.6, 10.6, 5.2, 0.7, 0.8, hazardMat, 'tile');

  // ────────── 5. OVERHEAD HANGING BUNKER CAGE LIGHT FIXTURES ──────────
  const lampPositions: Array<[number, number, number]> = [
    [0, 7.4, -7.2],
    [0, 7.4, -2.0],
    [0, 7.4, 3.2],
    [-6.8, 6.1, -5.2],
    [6.8, 6.1, -5.2],
    [-6.8, 6.1, 2.0],
    [6.8, 6.1, 2.0],
  ];
  for (const [lx, ly, lz] of lampPositions) {
    const anchorTopY = Math.abs(lx) > 6 ? 7.1 : 9.5;
    const housingTopY = ly + 0.42;
    const stemH = Math.max(0.25, anchorTopY - housingTopY);
    placeBlock(lx, housingTopY, lz, 0.28, stemH, 0.28, ironMat, 'single', false, false);
    placeBlock(lx, ly, lz, 1.7, 0.42, 0.85, ironMat, 'single', false, false);
    placeBlock(lx, ly - 0.22, lz, 1.4, 0.22, 0.62, warmLampMat, 'single', false, false);
  }

  // Finalize all bunker blocks into hollow face-culled merged meshes
  boxBatch.build(group, geos);

  // ────────── 6. SUBTLE FLOATING BUNKER DUST MOTES ──────────
  const dustCount = isMobile ? 70 : 140;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustSeeds = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const px = ((i * 73.13) % 18) - 9;
    const py = 0.7 + ((i * 31.71) % 6.2);
    const pz = ((i * 53.97) % 14) - 10;
    dustPositions[i * 3] = px;
    dustPositions[i * 3 + 1] = py;
    dustPositions[i * 3 + 2] = pz;
    dustSeeds[i * 3] = px;
    dustSeeds[i * 3 + 1] = py;
    dustSeeds[i * 3 + 2] = (i % 17) * 0.37;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  geos.push(dustGeo);

  const dustMat = new THREE.PointsMaterial({
    color: '#ffe2a6',
    size: 0.055,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  mats.push(dustMat);
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  group.add(dustPoints);

  const update = (timeSec: number) => {
    beaconMat.emissiveIntensity = 1.65 + Math.sin(timeSec * 2.4) * 0.55;

    const posAttr = dustGeo.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < dustCount; i++) {
      const phase = dustSeeds[i * 3 + 2];
      arr[i * 3] = dustSeeds[i * 3] + Math.sin(timeSec * 0.32 + phase) * 0.25;
      arr[i * 3 + 1] =
        0.7 + ((dustSeeds[i * 3 + 1] - 0.7 + timeSec * 0.08) % 6.2);
    }
    posAttr.needsUpdate = true;
  };

  return {
    group,
    update,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
