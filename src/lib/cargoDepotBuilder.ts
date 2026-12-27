import * as THREE from 'three';
import {
  createBarrelTexture,
  createBarrelTopTexture,
  createCargoYardGroundTexture,
  createChainLinkFenceTexture,
  createConcretePanelTexture,
  createContainerDoorTexture,
  createContainerRoofTexture,
  createContainerSideTexture,
  createCorrugatedMetalTexture,
  createDarkConcreteTexture,
  createGalvanizedSteelTexture,
  createOuterAsphaltTexture,
  createPaintedMetalTexture,
  createRailBallastTexture,
  createRailSteelTexture,
  createRivetedSteelTexture,
  createTireTreadTexture,
} from './arenaTextures';
import { placeGlbVehicle } from './vehicleModelLoader';
import { HollowBoxBatchBuilder } from './voxelMeshBuilder';
import type { ArenaBuild, ArenaCollider, BlockSurfaceKind } from './blockForceScene';

export interface CargoSharedMats {
  crateMats: THREE.Material[];
  steelGrateMat: THREE.MeshStandardMaterial;
  hazardMat: THREE.MeshStandardMaterial;
  bunkerLampMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshStandardMaterial;
}

type ContainerPaletteId = 'ochre' | 'olive' | 'slate' | 'rust';

interface ContainerMatSet {
  sideGlobex: THREE.Material;
  sideApl: THREE.Material;
  sidePlain: THREE.Material;
  door: THREE.Material;
  roof: THREE.Material;
}

/**
 * Builds the exact reworked **Cargo Depot** matching every landmark, rail track,
 * container stack, painted lane marking, warehouse, vehicle, catwalk bridge,
 * perimeter chain-link fence, power poles, and poured-concrete East Control Tower
 * from the preview image.
 */
export function buildCargoDepotArena(
  maxAnisotropy: number,
  shared: CargoSharedMats,
): ArenaBuild {
  const group = new THREE.Group();
  const colliders: ArenaCollider[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  let disposed = false;

  const FLOOR_Y = 1.0;

  // ────────── 1. FAITHFUL PIXEL-ART INDUSTRIAL PBR TEXTURES & MATERIALS ──────────
  const yardGroundTex = createCargoYardGroundTexture(maxAnisotropy);
  const outerApronTex = createOuterAsphaltTexture(maxAnisotropy);
  const concreteTex = createConcretePanelTexture(maxAnisotropy);
  const darkConcreteTex = createDarkConcreteTexture(maxAnisotropy);
  const corrSteelTex = createCorrugatedMetalTexture('#80868e', '#585d63', '#9ea4ac', maxAnisotropy);
  const corrRoofTex = createCorrugatedMetalTexture('#696f77', '#4a4f56', '#858b94', maxAnisotropy);
  const steelDarkTex = createRivetedSteelTexture(maxAnisotropy);
  const steelRailTex = createRailSteelTexture(maxAnisotropy);
  const steelGalvTex = createGalvanizedSteelTexture(maxAnisotropy);
  const yellowPaintTex = createPaintedMetalTexture('#d9a520', '#966e0e', '#f2ca4d', maxAnisotropy, { seed: 3001 });
  const tireTex = createTireTreadTexture(maxAnisotropy);
  const fenceTex = createChainLinkFenceTexture(maxAnisotropy);
  const railBallastTex = createRailBallastTexture(maxAnisotropy);
  railBallastTex.repeat.set(1, 22);
  const blueBarrelTex = createBarrelTexture('#225c96', '#163c63', '#e5ecf2', maxAnisotropy, 'OIL');
  const redBarrelTex = createBarrelTexture('#a63226', '#6e1e16', '#f2e8dc', maxAnisotropy, 'FLM');
  const blueBarrelTopTex = createBarrelTopTexture('#225c96', '#163c63', maxAnisotropy);
  const redBarrelTopTex = createBarrelTopTexture('#a63226', '#6e1e16', maxAnisotropy);
  texs.push(
    yardGroundTex,
    outerApronTex,
    concreteTex,
    darkConcreteTex,
    corrSteelTex,
    corrRoofTex,
    steelDarkTex,
    steelRailTex,
    steelGalvTex,
    yellowPaintTex,
    tireTex,
    fenceTex,
    railBallastTex,
    blueBarrelTex,
    redBarrelTex,
    blueBarrelTopTex,
    redBarrelTopTex,
  );

  const concreteMat = new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.9, metalness: 0.03 });
  const darkConcreteMat = new THREE.MeshStandardMaterial({ map: darkConcreteTex, roughness: 0.92, metalness: 0.04 });
  const warehouseWallMat = new THREE.MeshStandardMaterial({ map: corrSteelTex, roughness: 0.62, metalness: 0.38 });
  const warehouseRoofMat = new THREE.MeshStandardMaterial({ map: corrRoofTex, roughness: 0.56, metalness: 0.44 });
  const steelDarkMat = new THREE.MeshStandardMaterial({ map: steelDarkTex, roughness: 0.46, metalness: 0.68 });
  const steelRailMat = new THREE.MeshStandardMaterial({ map: steelRailTex, roughness: 0.32, metalness: 0.86 });
  const steelGalvMat = new THREE.MeshStandardMaterial({ map: steelGalvTex, roughness: 0.42, metalness: 0.66 });
  const yellowPaintMat = new THREE.MeshStandardMaterial({ map: yellowPaintTex, roughness: 0.5, metalness: 0.24 });
  const tireMat = new THREE.MeshStandardMaterial({ map: tireTex, roughness: 0.94, metalness: 0.03 });
  const blueBarrelMat = new THREE.MeshStandardMaterial({ map: blueBarrelTex, roughness: 0.48, metalness: 0.48 });
  const redBarrelMat = new THREE.MeshStandardMaterial({ map: redBarrelTex, roughness: 0.52, metalness: 0.44 });
  const blueBarrelTopMat = new THREE.MeshStandardMaterial({ map: blueBarrelTopTex, roughness: 0.52, metalness: 0.46 });
  const redBarrelTopMat = new THREE.MeshStandardMaterial({ map: redBarrelTopTex, roughness: 0.54, metalness: 0.44 });
  const ballastMat = new THREE.MeshStandardMaterial({ map: railBallastTex, roughness: 0.96, metalness: 0.02 });
  const wireCableMat = new THREE.MeshBasicMaterial({ color: '#1d2024' });
  const fenceMat = new THREE.MeshStandardMaterial({
    map: fenceTex,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    roughness: 0.46,
    metalness: 0.68,
  });

  const catwalkGrateMat = shared.steelGrateMat.clone();
  catwalkGrateMat.transparent = true;
  catwalkGrateMat.opacity = 0.92;
  catwalkGrateMat.side = THREE.DoubleSide;

  const { bunkerLampMat, hazardMat, crateMats, glassMat: glassDarkMat } = shared;

  mats.push(
    concreteMat, darkConcreteMat, warehouseWallMat, warehouseRoofMat,
    steelDarkMat, steelRailMat, steelGalvMat, yellowPaintMat, tireMat,
    blueBarrelMat, redBarrelMat, blueBarrelTopMat, redBarrelTopMat,
    ballastMat, wireCableMat, fenceMat, catwalkGrateMat,
  );

  // Create 4 authentic corrugated steel shipping container palettes matching preview!
  const buildContainerPalette = (
    base: string, dark: string, light: string, seed: number,
  ): ContainerMatSet => {
    const tGlobex = createContainerSideTexture(base, dark, light, 'GLOBEX', '#1d3222', maxAnisotropy, seed);
    const tApl = createContainerSideTexture(base, dark, light, 'APL', '#e8ecf0', maxAnisotropy, seed + 5);
    const tPlain = createContainerSideTexture(base, dark, light, null, '#e8ecf0', maxAnisotropy, seed + 11);
    const tDoor = createContainerDoorTexture(base, dark, light, maxAnisotropy, seed + 17);
    const tRoof = createContainerRoofTexture(base, dark, light, maxAnisotropy, seed + 23);
    texs.push(tGlobex, tApl, tPlain, tDoor, tRoof);

    const makeM = (map: THREE.Texture, r = 0.58) => {
      const m = new THREE.MeshStandardMaterial({ map, roughness: r, metalness: 0.34 });
      mats.push(m);
      return m;
    };
    return {
      sideGlobex: makeM(tGlobex),
      sideApl: makeM(tApl),
      sidePlain: makeM(tPlain),
      door: makeM(tDoor, 0.52),
      roof: makeM(tRoof, 0.68),
    };
  };

  const containerPalettes: Record<ContainerPaletteId, ContainerMatSet> = {
    ochre: buildContainerPalette('#b8812d', '#7c5319', '#d6a04a', 101),
    olive: buildContainerPalette('#4d5e3f', '#323f28', '#687d56', 202),
    slate: buildContainerPalette('#404954', '#272e36', '#5c6878', 303),
    rust: buildContainerPalette('#8c4f2e', '#59301a', '#ad6b44', 404),
  };

  const boxBatch = new HollowBoxBatchBuilder({ cullFloorY: FLOOR_Y - 0.5 });

  const addCollider = (
    minX: number, minY: number, minZ: number,
    maxX: number, maxY: number, maxZ: number,
    surface: BlockSurfaceKind = 'metal',
  ) => {
    if (maxX <= minX || maxY <= minY || maxZ <= minZ) return;
    colliders.push({ minX, maxX, minY, maxY, minZ, maxZ, surface, walkSolid: true });
  };

  const addSolidBox = (
    cx: number, baseY: number, cz: number,
    w: number, h: number, d: number,
    mat: THREE.Material | THREE.Material[],
    surface: BlockSurfaceKind = 'metal',
    collide = true,
    uvMode: 'tile' | 'single' = 'tile',
  ) => {
    boxBatch.addBox({ x: cx, y: baseY, z: cz, w, h, d, mat, uvMode });
    if (collide) {
      addCollider(cx - w * 0.5, baseY, cz - d * 0.5, cx + w * 0.5, baseY + h, cz + d * 0.5, surface);
    }
  };

  // ────────── 2. CONCRETE TERMINAL YARD & INFINITE DRY HORIZON APRON ──────────
  // Main crisp painted 112×112 yard surface
  const yardGeo = new THREE.PlaneGeometry(112, 112);
  yardGeo.rotateX(-Math.PI / 2);
  const yardMat = new THREE.MeshStandardMaterial({ map: yardGroundTex, roughness: 0.9, metalness: 0.04 });
  mats.push(yardMat);
  geos.push(yardGeo);
  const yardMesh = new THREE.Mesh(yardGeo, yardMat);
  yardMesh.position.set(0, FLOOR_Y, 0);
  yardMesh.receiveShadow = true;
  group.add(yardMesh);

  // Expansive outer dry industrial gravel/concrete ground so NO ocean is visible anywhere
  const outerApronGeo = new THREE.PlaneGeometry(460, 460);
  outerApronGeo.rotateX(-Math.PI / 2);
  const outerApronMat = new THREE.MeshStandardMaterial({ map: outerApronTex, roughness: 0.95, metalness: 0.02 });
  mats.push(outerApronMat);
  geos.push(outerApronGeo);
  const outerApronMesh = new THREE.Mesh(outerApronGeo, outerApronMat);
  outerApronMesh.position.set(0, FLOOR_Y - 0.08, 0);
  outerApronMesh.receiveShadow = true;
  group.add(outerApronMesh);

  // ────────── 3. SHIPPING CONTAINER BUILDER (REAL CORRUGATION + STACKING) ──────────
  const CONT_W = 2.6;
  const CONT_H = 2.6;
  const CONT_L = 7.4;

  const placeContainer = (
    cx: number,
    cz: number,
    level: number, // 0 = ground, 1 = second high, 2 = third high
    axis: 'x' | 'z',
    palette: ContainerPaletteId,
    logo: 'globex' | 'apl' | 'none' = 'none',
    lengthScale = 1.0,
    hollow = false,
  ) => {
    const p = containerPalettes[palette];
    const sideMat = logo === 'globex' ? p.sideGlobex : logo === 'apl' ? p.sideApl : p.sidePlain;
    const len = CONT_L * lengthScale;
    const w = axis === 'x' ? len : CONT_W;
    const d = axis === 'z' ? len : CONT_W;
    const y0 = FLOOR_Y + level * CONT_H;

    if (hollow && level === 0) {
      // Walk-through tactical container: roof + floor plate + twin corrugated side walls
      const wallT = 0.25;
      if (axis === 'z') {
        addSolidBox(cx - w * 0.5 + wallT * 0.5, y0, cz, wallT, CONT_H, d, sideMat, 'metal', true);
        addSolidBox(cx + w * 0.5 - wallT * 0.5, y0, cz, wallT, CONT_H, d, sideMat, 'metal', true);
      } else {
        addSolidBox(cx, y0, cz - d * 0.5 + wallT * 0.5, w, CONT_H, wallT, sideMat, 'metal', true);
        addSolidBox(cx, y0, cz + d * 0.5 - wallT * 0.5, w, CONT_H, wallT, sideMat, 'metal', true);
      }
      addSolidBox(cx, y0 + CONT_H - 0.24, cz, w, 0.24, d, p.roof, 'metal', true);
      return;
    }

    const matArr: THREE.Material[] =
      axis === 'z'
        ? [sideMat, sideMat, p.roof, darkConcreteMat, p.door, p.door]
        : [p.door, p.door, p.roof, darkConcreteMat, sideMat, sideMat];

    const geo = new THREE.BoxGeometry(w, CONT_H, d);
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, matArr);
    mesh.position.set(cx, y0 + CONT_H * 0.5, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    group.add(mesh);

    addCollider(cx - w * 0.5, y0, cz - d * 0.5, cx + w * 0.5, y0 + CONT_H, cz + d * 0.5, 'metal');
  };

  // Helper to stack containers cleanly at (cx, cz)
  const placeContainerStack = (
    cx: number,
    cz: number,
    axis: 'x' | 'z',
    colors: ContainerPaletteId[],
    logo: 'globex' | 'apl' | 'none' = 'none',
    lengthScale = 1.0,
    hollowGround = false,
  ) => {
    for (let lv = 0; lv < colors.length; lv++) {
      placeContainer(cx, cz, lv, axis, colors[lv], lv === colors.length - 1 ? logo : 'none', lengthScale, hollowGround && lv === 0);
    }
  };

  // ── EXACT PREVIEW CONTAINER STACK CLUSTERS ──
  // (A) BAY 1 / LANE 8 (SW foreground west stacks, iconic GLOBEX & APL!)
  placeContainerStack(-21.2, 20.5, 'z', ['slate', 'ochre'], 'none', 1.05);
  placeContainerStack(-17.8, 17.0, 'z', ['rust', 'olive', 'ochre'], 'globex', 1.15);
  placeContainerStack(-14.2, 18.5, 'z', ['ochre', 'slate'], 'apl', 1.0);
  placeContainerStack(-20.8, 9.0, 'z', ['olive', 'ochre'], 'none', 1.0);
  placeContainerStack(-17.2, 5.5, 'z', ['slate', 'rust'], 'none', 1.05);

  // (B) Mid-West Bays (north of SW stacks, flanking the E–W catwalk span)
  placeContainerStack(-20.8, -11.5, 'z', ['olive', 'olive'], 'apl', 1.05);
  placeContainerStack(-17.4, -12.0, 'z', ['slate', 'ochre'], 'none', 1.0);
  placeContainerStack(-14.0, -11.5, 'z', ['ochre', 'olive'], 'apl', 1.05);
  placeContainerStack(-19.5, -22.5, 'z', ['rust', 'ochre'], 'none', 1.0);
  placeContainerStack(-15.5, -22.5, 'z', ['olive', 'slate'], 'none', 1.0);

  // (C) LANE 5 (LONG CENTRAL 3-HIGH SPINE directly beneath the N–S catwalk arm!)
  placeContainerStack(-6.0, 14.5, 'z', ['slate', 'olive', 'ochre'], 'apl', 1.1, true);
  placeContainerStack(-6.0, 4.0, 'z', ['rust', 'olive', 'olive'], 'apl', 1.1, false);
  placeContainerStack(-6.0, -10.0, 'z', ['olive', 'ochre', 'slate'], 'none', 1.05, true);
  placeContainerStack(-6.0, -19.5, 'z', ['ochre', 'slate'], 'apl', 1.0);

  // (D) LANE 6 (East-Center Twin Parallel Rows with tight mid-lane sightline!)
  placeContainerStack(7.5, 16.0, 'z', ['olive', 'rust', 'ochre'], 'none', 1.15);
  placeContainerStack(11.0, 16.0, 'z', ['slate', 'olive', 'olive'], 'apl', 1.15);
  placeContainerStack(14.6, 16.0, 'z', ['ochre', 'slate', 'slate'], 'none', 1.05);

  placeContainerStack(7.5, 4.0, 'z', ['ochre', 'ochre'], 'none', 1.05, true);
  placeContainerStack(11.0, 4.0, 'z', ['rust', 'olive'], 'none', 1.05);
  placeContainerStack(14.6, 4.0, 'z', ['slate', 'ochre'], 'apl', 1.0);

  placeContainerStack(7.5, -10.5, 'z', ['olive', 'ochre', 'ochre'], 'none', 1.1);
  placeContainerStack(11.0, -10.5, 'z', ['slate', 'olive'], 'apl', 1.05);
  placeContainerStack(14.6, -10.5, 'z', ['ochre', 'rust'], 'none', 1.05);

  placeContainerStack(8.5, -21.5, 'z', ['slate', 'ochre'], 'none', 1.0);
  placeContainerStack(13.0, -21.5, 'z', ['olive', 'slate'], 'apl', 1.0);

  // (E) Single low cover containers in center transfer corridor & south staging
  placeContainer(-1.2, -16.5, 0, 'z', 'ochre', 'none', 0.8);
  placeContainer(2.0, -5.0, 0, 'z', 'ochre', 'none', 0.65);

  // (F) South Perimeter Line of Containers sitting flush inside chain-link fence
  placeContainer(-36, 42.2, 0, 'x', 'olive', 'apl', 1.1);
  placeContainer(-25, 42.2, 0, 'x', 'slate', 'none', 1.1);
  placeContainer(-14, 42.2, 0, 'x', 'ochre', 'globex', 1.1);
  placeContainer(-3, 42.2, 0, 'x', 'slate', 'apl', 1.1);
  placeContainer(8, 42.2, 0, 'x', 'ochre', 'none', 1.05);

  // North Perimeter low container row
  placeContainer(-10, -39.5, 0, 'x', 'olive', 'none', 1.0);
  placeContainer(0, -39.5, 0, 'x', 'ochre', 'none', 1.0);
  placeContainer(10, -39.5, 0, 'x', 'slate', 'apl', 1.0);
  placeContainer(20, -39.5, 0, 'x', 'olive', 'none', 1.0);

  // ────────── 4. HERO CROSS-SHAPED (+) ELEVATED STEEL-GRATE CATWALK BRIDGE ──────────
  {
    const DECK_Y = FLOOR_Y + 8.1; // clears 3-high stacks cleanly (~7.8m)!
    const DECK_W = 2.6;
    const RAIL_H = 1.25;

    const addCatwalkSpan = (
      x0: number, z0: number, x1: number, z1: number, axis: 'x' | 'z',
    ) => {
      const cx = (x0 + x1) * 0.5;
      const cz = (z0 + z1) * 0.5;
      const spanLen = axis === 'x' ? x1 - x0 : z1 - z0;
      const deckW = axis === 'x' ? spanLen : DECK_W;
      const deckD = axis === 'z' ? spanLen : DECK_W;

      // Steel-grate translucent deck floor
      addSolidBox(cx, DECK_Y, cz, deckW, 0.22, deckD, catwalkGrateMat, 'metal', true);
      // Heavy side I-beam girders underneath deck
      if (axis === 'x') {
        addSolidBox(cx, DECK_Y - 0.35, cz - DECK_W * 0.5 + 0.12, spanLen, 0.38, 0.22, steelDarkMat, 'metal', false);
        addSolidBox(cx, DECK_Y - 0.35, cz + DECK_W * 0.5 - 0.12, spanLen, 0.38, 0.22, steelDarkMat, 'metal', false);
        // Side safety handrails & vertical truss posts
        addSolidBox(cx, DECK_Y + RAIL_H, cz - DECK_W * 0.5 + 0.08, spanLen, 0.12, 0.12, steelGalvMat, 'metal', false);
        addSolidBox(cx, DECK_Y + RAIL_H, cz + DECK_W * 0.5 - 0.08, spanLen, 0.12, 0.12, steelGalvMat, 'metal', false);
        addSolidBox(cx, DECK_Y + RAIL_H * 0.55, cz - DECK_W * 0.5 + 0.08, spanLen, 0.08, 0.08, steelGalvMat, 'metal', false);
        addSolidBox(cx, DECK_Y + RAIL_H * 0.55, cz + DECK_W * 0.5 - 0.08, spanLen, 0.08, 0.08, steelGalvMat, 'metal', false);
        for (let px = x0; px <= x1; px += 3.0) {
          addSolidBox(px, DECK_Y + 0.2, cz - DECK_W * 0.5 + 0.08, 0.12, RAIL_H, 0.12, steelDarkMat, 'metal', false);
          addSolidBox(px, DECK_Y + 0.2, cz + DECK_W * 0.5 - 0.08, 0.12, RAIL_H, 0.12, steelDarkMat, 'metal', false);
        }
      } else {
        addSolidBox(cx - DECK_W * 0.5 + 0.12, DECK_Y - 0.35, cz, 0.22, 0.38, spanLen, steelDarkMat, 'metal', false);
        addSolidBox(cx + DECK_W * 0.5 - 0.12, DECK_Y - 0.35, cz, 0.22, 0.38, spanLen, steelDarkMat, 'metal', false);
        addSolidBox(cx - DECK_W * 0.5 + 0.08, DECK_Y + RAIL_H, cz, 0.12, 0.12, spanLen, steelGalvMat, 'metal', false);
        addSolidBox(cx + DECK_W * 0.5 - 0.08, DECK_Y + RAIL_H, cz, 0.12, 0.12, spanLen, steelGalvMat, 'metal', false);
        addSolidBox(cx - DECK_W * 0.5 + 0.08, DECK_Y + RAIL_H * 0.55, cz, 0.08, 0.08, spanLen, steelGalvMat, 'metal', false);
        addSolidBox(cx + DECK_W * 0.5 - 0.08, DECK_Y + RAIL_H * 0.55, cz, 0.08, 0.08, spanLen, steelGalvMat, 'metal', false);
        for (let pz = z0; pz <= z1; pz += 3.0) {
          addSolidBox(cx - DECK_W * 0.5 + 0.08, DECK_Y + 0.2, pz, 0.12, RAIL_H, 0.12, steelDarkMat, 'metal', false);
          addSolidBox(cx + DECK_W * 0.5 - 0.08, DECK_Y + 0.2, pz, 0.12, RAIL_H, 0.12, steelDarkMat, 'metal', false);
        }
      }
    };

    // East–West Hero Span spanning West rail edge (-25) to East rail edge (+24)
    addCatwalkSpan(-25, -2.5, 24, 0.1, 'x');
    // North–South Hero Crossing Span along central LANE 5 spine (-24 .. +20)
    addCatwalkSpan(-7.3, -24, -4.7, 20, 'z');

    // Cross-braced heavy I-beam steel support towers under ends & mid spans
    const addSupportTower = (tx: number, tz: number) => {
      const h = DECK_Y - FLOOR_Y;
      addSolidBox(tx - 1.1, FLOOR_Y, tz - 1.1, 0.34, h, 0.34, steelDarkMat, 'metal', true);
      addSolidBox(tx + 1.1, FLOOR_Y, tz - 1.1, 0.34, h, 0.34, steelDarkMat, 'metal', true);
      addSolidBox(tx - 1.1, FLOOR_Y, tz + 1.1, 0.34, h, 0.34, steelDarkMat, 'metal', true);
      addSolidBox(tx + 1.1, FLOOR_Y, tz + 1.1, 0.34, h, 0.34, steelDarkMat, 'metal', true);
      // Horizontal brace rings every ~2.6m
      for (let by = FLOOR_Y + 2.4; by < DECK_Y - 0.6; by += 2.6) {
        addSolidBox(tx, by, tz - 1.1, 2.3, 0.16, 0.16, steelDarkMat, 'metal', false);
        addSolidBox(tx, by, tz + 1.1, 2.3, 0.16, 0.16, steelDarkMat, 'metal', false);
        addSolidBox(tx - 1.1, by, tz, 0.16, 0.16, 2.3, steelDarkMat, 'metal', false);
        addSolidBox(tx + 1.1, by, tz, 0.16, 0.16, 2.3, steelDarkMat, 'metal', false);
      }
    };
    addSupportTower(-24, -1.2);
    addSupportTower(23, -1.2);
    addSupportTower(-6.0, 19.2);
    addSupportTower(-6.0, -23.0);

    // Signature Bright Yellow Vertical Access Ladder at the East tower end (preview hero detail!)
    const lx = 23.8;
    const lz = 0.25;
    addSolidBox(lx - 0.38, FLOOR_Y, lz, 0.14, DECK_Y - FLOOR_Y + 1.0, 0.14, yellowPaintMat, 'metal', false);
    addSolidBox(lx + 0.38, FLOOR_Y, lz, 0.14, DECK_Y - FLOOR_Y + 1.0, 0.14, yellowPaintMat, 'metal', false);
    for (let ry = FLOOR_Y + 0.5; ry < DECK_Y + 0.6; ry += 0.55) {
      addSolidBox(lx, ry, lz, 0.85, 0.08, 0.08, yellowPaintMat, 'metal', false);
    }
  }

  // ────────── 5. RAIL TRACKS (WEST TWIN TRACK + EAST TRACK) & FREIGHT TRAINS ──────────
  const buildRailTrack = (trackCenterX: number, zStart: number, zEnd: number) => {
    const len = zEnd - zStart;
    const midZ = (zStart + zEnd) * 0.5;
    // Crushed gravel ballast & wooden ties bed
    const bedGeo = new THREE.PlaneGeometry(3.4, len);
    bedGeo.rotateX(-Math.PI / 2);
    geos.push(bedGeo);
    const bed = new THREE.Mesh(bedGeo, ballastMat);
    bed.position.set(trackCenterX, FLOOR_Y + 0.03, midZ);
    bed.receiveShadow = true;
    group.add(bed);
    // Twin parallel steel rails
    addSolidBox(trackCenterX - 0.9, FLOOR_Y + 0.04, midZ, 0.16, 0.16, len, steelRailMat, 'metal', false);
    addSolidBox(trackCenterX + 0.9, FLOOR_Y + 0.04, midZ, 0.16, 0.16, len, steelRailMat, 'metal', false);
  };

  buildRailTrack(-29.5, -44, 44); // West inner freight track
  buildRailTrack(-34.8, -44, 44); // West outer freight track
  buildRailTrack(27.8, -44, 44);  // East active freight track

  // Genuine Minecraft mod freight trains (Traincraft GP7, Boxcar, Gondola, Wellcar) with Faithful pixel textures
  const RAIL_TOP_Y = FLOOR_Y + 0.19;

  const buildLocomotive = (cx: number, cz: number) => {
    placeGlbVehicle(
      group,
      {
        url: '/models/trains/mc-locomotive-gp7.glb',
        x: cx,
        baseY: RAIL_TOP_Y,
        z: cz,
        targetW: 2.85,
        targetH: 4.35,
        targetD: 9.2,
        rotationY: 0,
      },
      maxAnisotropy,
      () => disposed,
    );
    addCollider(cx - 1.43, FLOOR_Y + 0.2, cz - 4.6, cx + 1.43, RAIL_TOP_Y + 4.35, cz + 4.6, 'metal');
  };

  const buildGondolaCar = (cx: number, cz: number, fillCoal = false) => {
    placeGlbVehicle(
      group,
      {
        url: fillCoal ? '/models/trains/mc-gondola-coal.glb' : '/models/trains/mc-gondola-empty.glb',
        x: cx,
        baseY: RAIL_TOP_Y,
        z: cz,
        targetW: 2.9,
        targetH: 2.85,
        targetD: 9.2,
        rotationY: 0,
      },
      maxAnisotropy,
      () => disposed,
    );
    addCollider(cx - 1.45, FLOOR_Y + 0.2, cz - 4.6, cx + 1.45, RAIL_TOP_Y + 2.85, cz + 4.6, 'metal');
  };

  const buildBoxcar = (cx: number, cz: number) => {
    placeGlbVehicle(
      group,
      {
        url: '/models/trains/mc-boxcar-us.glb',
        x: cx,
        baseY: RAIL_TOP_Y,
        z: cz,
        targetW: 2.85,
        targetH: 4.55,
        targetD: 9.2,
        rotationY: 0,
      },
      maxAnisotropy,
      () => disposed,
    );
    addCollider(cx - 1.43, FLOOR_Y + 0.2, cz - 4.6, cx + 1.43, RAIL_TOP_Y + 4.55, cz + 4.6, 'metal');
  };

  const buildContainerCar = (cx: number, cz: number, variant: 'green' | 'blue' | 'red') => {
    placeGlbVehicle(
      group,
      {
        url: `/models/trains/mc-wellcar-${variant}.glb`,
        x: cx,
        baseY: RAIL_TOP_Y,
        z: cz,
        targetW: 2.75,
        targetH: 4.85,
        targetD: 8.8,
        rotationY: 0,
      },
      maxAnisotropy,
      () => disposed,
    );
    addCollider(cx - 1.38, FLOOR_Y + 0.2, cz - 4.4, cx + 1.38, RAIL_TOP_Y + 4.85, cz + 4.4, 'metal');
  };

  // West inner track train (real GLB Diesel Locomotive + Coal Gondola)
  buildLocomotive(-29.5, -24);
  buildGondolaCar(-29.5, -34.5, true);
  // West outer track enclosed freight boxcars
  buildBoxcar(-34.8, 24);
  buildBoxcar(-34.8, -32);
  // East active freight train with container railcars & open gondola car
  buildContainerCar(27.8, 24, 'green');
  buildContainerCar(27.8, 13.5, 'blue');
  buildGondolaCar(27.8, 2.5, false);
  buildContainerCar(27.8, -9.0, 'blue');

  // ────────── 6. EAST PERIMETER: HERO CONCRETE CONTROL TOWER & 4 BLOCKHOUSES ──────────
  // (A) Far North-East Warehouse / Garage
  {
    const x0 = 35, x1 = 44, z0 = -36, z1 = -26;
    addSolidBox((x0 + x1) * 0.5, FLOOR_Y, (z0 + z1) * 0.5, x1 - x0, 4.4, z1 - z0, concreteMat, 'stone', true);
    addSolidBox((x0 + x1) * 0.5, FLOOR_Y + 4.4, (z0 + z1) * 0.5, x1 - x0 + 0.4, 0.35, z1 - z0 + 0.4, darkConcreteMat, 'stone', false);
    addSolidBox(x0 - 0.08, FLOOR_Y, -31, 0.25, 3.2, 4.2, steelDarkMat, 'metal', false);
  }

  // (B) HERO TALL POURED-CONCRETE CONTROL / GUARD TOWER
  {
    const cx = 39.2;
    const cz = -18.5;
    // Ground-floor base lobby + entrance awning facing west toward rail yard
    addSolidBox(cx, FLOOR_Y, cz, 7.6, 4.2, 7.6, concreteMat, 'stone', true);
    addSolidBox(cx - 4.4, FLOOR_Y + 3.1, cz, 1.5, 0.35, 3.4, darkConcreteMat, 'stone', false);
    addSolidBox(cx - 3.85, FLOOR_Y, cz, 0.22, 2.7, 1.8, glassDarkMat, 'metal', false);
    // Tall slender poured-concrete elevator shaft rising to y = 14.2!
    addSolidBox(cx + 0.2, FLOOR_Y + 4.2, cz, 5.2, 8.8, 5.2, concreteMat, 'stone', true);
    // Vertical recessed narrow slit windows on shaft
    addSolidBox(cx - 2.45, FLOOR_Y + 6.0, cz, 0.2, 4.6, 0.9, glassDarkMat, 'metal', false);
    addSolidBox(cx + 0.2, FLOOR_Y + 6.0, cz + 2.65, 0.9, 4.6, 0.2, glassDarkMat, 'metal', false);
    // Cantilevered wider 360° observation cab at top
    addSolidBox(cx + 0.2, FLOOR_Y + 12.8, cz, 7.4, 0.65, 7.4, darkConcreteMat, 'stone', true);
    addSolidBox(cx + 0.2, FLOOR_Y + 13.45, cz, 6.8, 2.1, 6.8, glassDarkMat, 'metal', true);
    // Concrete corner mullions framing panoramic dark glass
    for (const sx of [-3.15, 3.55]) {
      for (const sz of [-3.15, 3.15]) {
        addSolidBox(cx + sx, FLOOR_Y + 13.45, cz + sz, 0.7, 2.2, 0.7, concreteMat, 'stone', false);
      }
    }
    // Flat roof overhang + parapet + AC box + twin radio antenna masts
    addSolidBox(cx + 0.2, FLOOR_Y + 15.55, cz, 7.8, 0.65, 7.8, concreteMat, 'stone', true);
    addSolidBox(cx - 1.2, FLOOR_Y + 16.2, cz - 1.0, 1.6, 0.9, 1.4, steelGalvMat, 'metal', false);
    addSolidBox(cx + 2.1, FLOOR_Y + 16.2, cz + 1.4, 0.16, 4.6, 0.16, steelDarkMat, 'metal', false);
    addSolidBox(cx + 0.8, FLOOR_Y + 16.2, cz - 2.1, 0.14, 3.4, 0.14, steelDarkMat, 'metal', false);
  }

  // (C) Mid-East Operations Concrete Blockhouse
  {
    const x0 = 35, x1 = 44, z0 = -9, z1 = 2;
    addSolidBox((x0 + x1) * 0.5, FLOOR_Y, (z0 + z1) * 0.5, x1 - x0, 4.4, z1 - z0, concreteMat, 'stone', true);
    addSolidBox((x0 + x1) * 0.5, FLOOR_Y + 4.4, (z0 + z1) * 0.5, x1 - x0 + 0.3, 0.4, z1 - z0 + 0.3, darkConcreteMat, 'stone', false);
    addSolidBox(x0 - 0.08, FLOOR_Y + 1.5, -3.5, 0.2, 1.2, 3.8, glassDarkMat, 'metal', false);
    // Rooftop AC units & skylight hatch
    addSolidBox(38.0, FLOOR_Y + 4.8, -5.5, 1.8, 0.8, 1.6, steelGalvMat, 'metal', false);
    addSolidBox(41.2, FLOOR_Y + 4.8, -1.8, 1.5, 0.6, 1.5, steelDarkMat, 'metal', false);
  }

  // (D) South-East Brutalist Concrete Guardhouse / Bunker (with 2 wooden crates on roof!)
  {
    const x0 = 35, x1 = 44.5, z0 = 9, z1 = 20;
    addSolidBox((x0 + x1) * 0.5, FLOOR_Y, (z0 + z1) * 0.5, x1 - x0, 5.2, z1 - z0, concreteMat, 'stone', true);
    addSolidBox((x0 + x1) * 0.5, FLOOR_Y + 5.2, (z0 + z1) * 0.5, x1 - x0 + 0.4, 0.45, z1 - z0 + 0.4, darkConcreteMat, 'stone', false);
    // Deep horizontal bunker viewing slit
    addSolidBox(x0 - 0.08, FLOOR_Y + 2.6, 14.5, 0.2, 0.9, 6.2, glassDarkMat, 'metal', false);
    // Signature rooftop weathered wooden crates visible in preview!
    addSolidBox(41.5, FLOOR_Y + 5.65, 17.5, 1.7, 1.5, 1.7, crateMats, 'wood', false, 'single');
    addSolidBox(41.5, FLOOR_Y + 5.65, 15.2, 1.5, 1.3, 1.5, crateMats, 'wood', false, 'single');
  }

  // (E) Far South-East Concrete Office Building
  {
    const x0 = 35, x1 = 44, z0 = 26, z1 = 38;
    addSolidBox((x0 + x1) * 0.5, FLOOR_Y, (z0 + z1) * 0.5, x1 - x0, 4.6, z1 - z0, concreteMat, 'stone', true);
    addSolidBox((x0 + x1) * 0.5, FLOOR_Y + 4.6, (z0 + z1) * 0.5, x1 - x0 + 0.3, 0.4, z1 - z0 + 0.3, darkConcreteMat, 'stone', false);
    addSolidBox(x0 - 0.08, FLOOR_Y + 1.4, 32, 0.2, 1.3, 5.0, glassDarkMat, 'metal', false);
    addSolidBox(38.5, FLOOR_Y + 5.0, 31, 1.9, 0.9, 1.9, steelGalvMat, 'metal', false);
  }

  // ────────── 7. NORTH-WEST INDUSTRIAL WAREHOUSES & SEMI-TRUCK ──────────
  const buildSteelWarehouse = (cx: number, cz: number, w: number, h: number, d: number) => {
    addSolidBox(cx, FLOOR_Y, cz, w, h, d, warehouseWallMat, 'metal', true);
    // Pitched metal roof ridge
    addSolidBox(cx, FLOOR_Y + h, cz, w + 0.8, 0.7, d + 0.8, warehouseRoofMat, 'metal', false);
    addSolidBox(cx, FLOOR_Y + h + 0.7, cz, w + 0.4, 0.7, d * 0.65, warehouseRoofMat, 'metal', false);
    addSolidBox(cx, FLOOR_Y + h + 1.4, cz, w + 0.2, 0.6, d * 0.3, warehouseRoofMat, 'metal', false);
    // Open bay roll-up doors facing east into yard
    addSolidBox(cx + w * 0.5 + 0.06, FLOOR_Y, cz - d * 0.2, 0.2, 3.8, 4.2, steelDarkMat, 'metal', false);
  };

  buildSteelWarehouse(-46.5, -6, 9.5, 5.4, 15.0);
  buildSteelWarehouse(-33.5, -47, 15.0, 5.0, 8.5);

  // Parked Green Minecraft Box Cargo Truck inside NW lot (Ultimate Car Mod GLB)
  {
    const tx = -42;
    const tz = -33;
    placeGlbVehicle(
      group,
      {
        url: '/models/vehicles/mc-cargo-truck-green.glb',
        x: tx,
        baseY: FLOOR_Y,
        z: tz,
        targetW: 2.8,
        targetH: 2.8,
        targetD: 4.8,
        rotationY: 0, // cab faces +Z into the yard
      },
      maxAnisotropy,
      () => disposed,
    );
    addCollider(tx - 1.4, FLOOR_Y, tz - 2.4, tx + 1.4, FLOOR_Y + 2.8, tz + 2.4, 'metal');
  }

  // ────────── 8. COMPOSITE VEHICLES: 4 YELLOW FORKLIFTS & ORANGE DELIVERY TRUCK ──────────
  const buildForklift = (cx: number, cz: number, yawRad = 0) => {
    const fl = new THREE.Group();
    fl.position.set(cx, FLOOR_Y, cz);
    fl.rotation.y = yawRad;
    const part = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const g = new THREE.BoxGeometry(w, h, d);
      geos.push(g);
      const m = new THREE.Mesh(g, mat);
      m.position.set(x, y + h * 0.5, z);
      m.castShadow = true;
      m.receiveShadow = true;
      fl.add(m);
    };
    // 4 rubber tires
    part(0.32, 0.55, 0.55, -0.68, 0, 0.65, tireMat);
    part(0.32, 0.55, 0.55, 0.68, 0, 0.65, tireMat);
    part(0.28, 0.45, 0.45, -0.66, 0, -0.65, tireMat);
    part(0.28, 0.45, 0.45, 0.66, 0, -0.65, tireMat);
    // Yellow counterweight chassis
    part(1.3, 0.85, 2.0, 0, 0.32, -0.1, yellowPaintMat);
    // Black driver roll cage & seat
    part(0.12, 1.3, 0.12, -0.55, 1.15, -0.75, steelDarkMat);
    part(0.12, 1.3, 0.12, 0.55, 1.15, -0.75, steelDarkMat);
    part(0.12, 1.3, 0.12, -0.55, 1.15, 0.45, steelDarkMat);
    part(0.12, 1.3, 0.12, 0.55, 1.15, 0.45, steelDarkMat);
    part(1.22, 0.14, 1.34, 0, 2.42, -0.15, steelDarkMat);
    // Vertical twin lift mast & front forks
    part(0.14, 2.5, 0.18, -0.38, 0.3, 0.95, steelDarkMat);
    part(0.14, 2.5, 0.18, 0.38, 0.3, 0.95, steelDarkMat);
    part(0.14, 0.1, 1.25, -0.34, 0.14, 1.6, steelGalvMat);
    part(0.14, 0.1, 1.25, 0.34, 0.14, 1.6, steelGalvMat);

    group.add(fl);
    addCollider(cx - 0.95, FLOOR_Y, cz - 1.2, cx + 0.95, FLOOR_Y + 2.5, cz + 1.2, 'metal');
  };

  buildForklift(0.5, 10.5, Math.PI * 0.05);
  buildForklift(18.5, 20.5, Math.PI * 0.95);
  buildForklift(16.0, -24.5, -Math.PI * 0.45);
  buildForklift(-2.0, -28.0, 0.2);

  // Orange Minecraft Box Delivery Truck parked cleanly underneath the East–West catwalk
  {
    const tx = 1.6;
    const tz = -1.2;
    placeGlbVehicle(
      group,
      {
        url: '/models/vehicles/mc-delivery-truck-orange.glb',
        x: tx,
        baseY: FLOOR_Y,
        z: tz,
        targetW: 2.8,
        targetH: 2.8,
        targetD: 4.8,
        rotationY: 0, // cab faces +Z
      },
      maxAnisotropy,
      () => disposed,
    );
    addCollider(tx - 1.4, FLOOR_Y, tz - 2.4, tx + 1.4, FLOOR_Y + 2.8, tz + 2.4, 'metal');
  }

  // ────────── 9. OIL BARRELS, PALLETS & WOODEN CARGO CRATES ──────────
  const barrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.15, 10);
  geos.push(barrelGeo);
  const placeBarrel = (bx: number, bz: number, isBlue: boolean) => {
    const barrelMats = isBlue
      ? [blueBarrelMat, blueBarrelTopMat, blueBarrelTopMat]
      : [redBarrelMat, redBarrelTopMat, redBarrelTopMat];
    const m = new THREE.Mesh(barrelGeo, barrelMats);
    m.position.set(bx, FLOOR_Y + 0.575, bz);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    addCollider(bx - 0.42, FLOOR_Y, bz - 0.42, bx + 0.42, FLOOR_Y + 1.15, bz + 0.42, 'metal');
  };

  // Iconic central clearing cluster of blue & rusty-red steel oil drums
  placeBarrel(-1.5, -13.0, true);
  placeBarrel(-0.5, -12.6, false);
  placeBarrel(-0.9, -11.6, true);
  placeBarrel(-2.3, -12.1, false);
  placeBarrel(-1.7, -14.1, true);
  // SE corner & guardhouse barrels
  placeBarrel(33.2, 23.0, true);
  placeBarrel(33.9, 23.8, false);
  placeBarrel(32.5, 24.0, true);

  // Weathered wooden crate & pallet stacks matching preview corners
  const placeCrateStack = (cx: number, cz: number, w = 1.6, h = 1.4, count = 1) => {
    for (let i = 0; i < count; i++) {
      addSolidBox(cx, FLOOR_Y + i * h, cz, w, h, w, crateMats, 'wood', true, 'single');
    }
  };
  placeCrateStack(-13.5, 34.5, 1.7, 1.5, 1);
  placeCrateStack(-11.4, 34.5, 1.5, 1.3, 1);
  placeCrateStack(-24.0, 29.0, 1.5, 1.4, 2);
  placeCrateStack(33.5, -26.5, 1.4, 1.2, 2);
  placeCrateStack(33.5, 11.5, 1.5, 1.3, 1);
  placeCrateStack(29.8, 28.5, 1.4, 1.2, 1);

  // ────────── 10. CHAIN-LINK SECURITY FENCE, POWER POLES & FLOODLIGHT TOWERS ──────────
  const buildFenceSegment = (x0: number, z0: number, x1: number, z1: number) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const fenceH = 3.2;

    const panelGeo = new THREE.PlaneGeometry(len, fenceH);
    geos.push(panelGeo);
    const texClone = fenceTex.clone();
    texClone.repeat.set(Math.max(1, Math.round(len * 0.65)), 2);
    texClone.needsUpdate = true;
    texs.push(texClone);
    const panelMat = fenceMat.clone();
    panelMat.map = texClone;
    mats.push(panelMat);

    const mesh = new THREE.Mesh(panelGeo, panelMat);
    mesh.position.set((x0 + x1) * 0.5, FLOOR_Y + fenceH * 0.5, (z0 + z1) * 0.5);
    mesh.rotation.y = angle + Math.PI * 0.5;
    group.add(mesh);

    // Top steel rail & posts every 6m
    const steps = Math.max(2, Math.round(len / 6));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = x0 + dx * t;
      const pz = z0 + dz * t;
      addSolidBox(px, FLOOR_Y, pz, 0.16, fenceH + 0.65, 0.16, steelGalvMat, 'metal', false);
    }

    // Perimeter collision wall
    const minX = Math.min(x0, x1) - 0.25;
    const maxX = Math.max(x0, x1) + 0.25;
    const minZ = Math.min(z0, z1) - 0.25;
    const maxZ = Math.max(z0, z1) + 0.25;
    addCollider(minX, FLOOR_Y, minZ, maxX, FLOOR_Y + fenceH + 1.0, maxZ, 'metal');
  };

  buildFenceSegment(-46, -46, 46, -46); // North fence
  buildFenceSegment(-46, 46, 46, 46);   // South fence
  buildFenceSegment(-46, -46, -46, 46); // West fence
  buildFenceSegment(46, -46, 46, 46);   // East fence

  // Tall Concrete/Steel Utility Power Poles + Sagging Catenary Overhead Cables (North & East edge!)
  const poles: THREE.Vector3[] = [
    new THREE.Vector3(-18, FLOOR_Y + 12.2, -45),
    new THREE.Vector3(2, FLOOR_Y + 12.2, -45),
    new THREE.Vector3(22, FLOOR_Y + 12.2, -45),
    new THREE.Vector3(44.5, FLOOR_Y + 12.2, -42),
    new THREE.Vector3(45, FLOOR_Y + 12.2, -16),
    new THREE.Vector3(45, FLOOR_Y + 12.2, 10),
    new THREE.Vector3(45, FLOOR_Y + 12.2, 36),
  ];

  for (const p of poles) {
    addSolidBox(p.x, FLOOR_Y, p.z, 0.42, 12.4, 0.42, steelGalvMat, 'metal', true);
    addSolidBox(p.x, FLOOR_Y + 11.4, p.z, 3.0, 0.25, 0.25, steelDarkMat, 'metal', false);
    addSolidBox(p.x, FLOOR_Y + 12.2, p.z, 2.2, 0.22, 0.22, steelDarkMat, 'metal', false);
  }
  for (let i = 0; i < poles.length - 1; i++) {
    const a = poles[i];
    const b = poles[i + 1];
    for (const offset of [-0.9, 0.9]) {
      const p0 = new THREE.Vector3(a.x + offset * 0.4, a.y - 0.6, a.z + offset * 0.2);
      const p2 = new THREE.Vector3(b.x + offset * 0.4, b.y - 0.6, b.z + offset * 0.2);
      const mid = new THREE.Vector3().lerpVectors(p0, p2, 0.5);
      mid.y -= 1.35; // gentle realistic cable sag
      const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2);
      const cableGeo = new THREE.TubeGeometry(curve, 12, 0.055, 4, false);
      geos.push(cableGeo);
      const cable = new THREE.Mesh(cableGeo, wireCableMat);
      group.add(cable);
    }
  }

  // Stadium-Style Floodlight Towers (4-bulb lamp banks!)
  const addFloodlightTower = (lx: number, lz: number) => {
    addSolidBox(lx, FLOOR_Y, lz, 0.4, 10.6, 0.4, steelGalvMat, 'metal', true);
    addSolidBox(lx, FLOOR_Y + 10.4, lz, 2.0, 0.85, 0.45, steelDarkMat, 'metal', false);
    addSolidBox(lx - 0.55, FLOOR_Y + 10.55, lz + 0.22, 0.5, 0.5, 0.14, bunkerLampMat, 'metal', false);
    addSolidBox(lx + 0.55, FLOOR_Y + 10.55, lz + 0.22, 0.5, 0.5, 0.14, bunkerLampMat, 'metal', false);
    const pt = new THREE.PointLight('#eef4ff', 2.2, 22, 1.8);
    pt.position.set(lx, FLOOR_Y + 9.8, lz);
    group.add(pt);
  };
  addFloodlightTower(-25, 36);
  addFloodlightTower(-25, -36);
  addFloodlightTower(23, -36);
  addFloodlightTower(23, 36);
  addFloodlightTower(-38, -14);
  addFloodlightTower(-38, 12);

  // Subtle yard safety bollards flanking the central loading corridor
  addSolidBox(-11.2, FLOOR_Y, -3.5, 0.35, 1.0, 0.35, hazardMat, 'metal', true);
  addSolidBox(4.8, FLOOR_Y, -3.5, 0.35, 1.0, 0.35, hazardMat, 'metal', true);

  boxBatch.build(group, geos);

  return {
    group,
    colliders,
    dispose: () => {
      disposed = true;
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
