import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  PrimaryWeaponId,
  WardrobeConfig,
} from '../types/blockForce';
import {
  getHeadgearSpec,
  getSkinSpec,
} from './blockForceStore';
import { type Ak47Rig, loadWeaponRig } from './bedrockModel';
import {
  createEnemySkinTexture,
  createMinecraftHumanoid,
  createPlayerSkinTexture,
} from './minecraftHumanoid';
import { ensureRealTexLoaded, tryDrawRealTex } from './mcRealTextures';

export function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function createStudioRenderer(
  container: HTMLElement,
  isSoftwareGl: boolean,
  quality: 'performance' | 'balanced' | 'fancy' = 'balanced',
): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && quality !== 'performance',
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  const isCoarseTouch =
    typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  const maxDpr =
    quality === 'performance'
      ? 1.0
      : quality === 'balanced'
        ? isCoarseTouch
          ? 1.25
          : 1.45
        : isCoarseTouch
          ? 1.45
          : 1.75;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.shadowMap.enabled = !isSoftwareGl && quality !== 'performance';
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);
  return renderer;
}

export function applyStudioEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  skip = false,
): THREE.Texture | null {
  if (skip) return null;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();
  return envTex;
}

export function scheduleNextFrame(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
  tick: () => void,
  setTimerId: (id: number, isTimeout: boolean) => void,
): void {
  if (!isSoftwareGl) {
    setTimerId(requestAnimationFrame(tick), false);
    return;
  }
  const gl = renderer.getContext() as WebGL2RenderingContext;
  if (!gl || typeof gl.fenceSync !== 'function') {
    setTimerId(window.setTimeout(tick, 90), true);
    return;
  }
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (state === gl.UNSIGNALED) {
      setTimerId(window.setTimeout(poll, 5), true);
    } else {
      if (sync) gl.deleteSync(sync);
      setTimerId(window.setTimeout(tick, 80), true);
    }
  };
  setTimerId(window.setTimeout(poll, 5), true);
}

// Deterministic hash for pixel-art block textures
function hash2(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export type BlockTexKind =
  | 'stone_bricks'
  | 'mossy_bricks'
  | 'cobblestone'
  | 'oak_planks'
  | 'spruce_log'
  | 'obsidian'
  | 'tnt_side'
  | 'tnt_top'
  | 'tnt_bottom'
  | 'target'
  | 'iron_block'
  | 'crate'
  | 'emerald_block'
  | 'deepslate_tiles'
  | 'grass_trim'
  | 'oak_leaves'
  | 'spruce_log_top'
  | 'crate_top'
  | 'hazard_stripe'
  | 'steel_grate'
  | 'bunker_lamp'
  | 'ammo_crate'
  | 'blast_door'
  | 'bunker_steel'
  | 'hay_block_side'
  | 'hay_block_top';

const REAL_BLOCK_TEX_KEY: Partial<Record<BlockTexKind, string>> = {
  stone_bricks: 'stone_bricks',
  mossy_bricks: 'mossy_stone_bricks',
  cobblestone: 'cobblestone',
  oak_planks: 'oak_planks',
  spruce_log: 'spruce_log_side',
  spruce_log_top: 'spruce_log_top',
  obsidian: 'obsidian',
  tnt_side: 'tnt_side',
  tnt_top: 'tnt_top',
  tnt_bottom: 'tnt_bottom',
  target: 'target',
  iron_block: 'iron_block',
  crate: 'ex_sp_barrel_side',
  crate_top: 'ex_sp_barrel_top',
  emerald_block: 'emerald_block',
  deepslate_tiles: 'deepslate_tiles',
  grass_trim: 'grass_side',
  oak_leaves: 'oak_leaves',
  hay_block_side: 'hay_block_side',
  hay_block_top: 'hay_block_top',
};

export function createPixelBlockTexture(
  kind: BlockTexKind,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const put = (x: number, y: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 1, 1);
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const h = hash2(x, y, kind.length * 17 + 7);
      if (kind === 'stone_bricks' || kind === 'mossy_bricks') {
        const isMortarH = y === 0 || y === 8;
        const row = Math.floor(y / 8);
        const offset = row % 2 === 0 ? 0 : 8;
        const isMortarV = (x + offset) % 16 === 0;
        const isEdgeHi = y === 1 || y === 9;
        if (isMortarH || isMortarV) {
          put(x, y, h > 0.5 ? '#505256' : '#494b4f');
        } else if (kind === 'mossy_bricks' && h > 0.72 && (y < 4 || y > 11 || x < 3)) {
          put(x, y, h > 0.86 ? '#4e7d34' : '#3e6629');
        } else if (isEdgeHi) {
          put(x, y, h > 0.4 ? '#979a9e' : '#8d9094');
        } else {
          const v = Math.round(118 + h * 26);
          put(x, y, `rgb(${v},${v + 1},${v + 3})`);
        }
      } else if (kind === 'cobblestone') {
        const cell = ((Math.floor(x / 4) * 7 + Math.floor(y / 4) * 13) % 5) / 5;
        const border = x % 4 === 0 || y % 4 === 0;
        const base = border ? 78 : Math.round(108 + cell * 28 + h * 22);
        put(x, y, `rgb(${base},${base},${base + 2})`);
      } else if (kind === 'oak_planks') {
        const seam = y % 4 === 0;
        const joint = (x + Math.floor(y / 4) * 6) % 12 === 0;
        const tone = seam || joint ? 0.68 : 0.92 + h * 0.16;
        put(
          x,
          y,
          `rgb(${Math.round(176 * tone)},${Math.round(140 * tone)},${Math.round(86 * tone)})`,
        );
      } else if (kind === 'spruce_log') {
        const stripe = hash2(x, Math.floor(y / 3), 31);
        const dark = stripe > 0.55 || h > 0.8;
        put(x, y, dark ? '#4d331d' : '#6b492c');
      } else if (kind === 'obsidian') {
        const speck = hash2(x, y, 71);
        if (speck > 0.84) put(x, y, '#4a3170');
        else if (speck > 0.65) put(x, y, '#2c1e42');
        else put(x, y, '#171124');
      } else if (kind === 'tnt_side') {
        if (y >= 5 && y <= 10) {
          put(x, y, h > 0.5 ? '#f5f2eb' : '#e6e0d4');
          // Simple TNT letters band
          if (y >= 6 && y <= 9 && ((x >= 1 && x <= 3 && (y === 6 || x === 2)) || (x >= 5 && x <= 9 && (x === 5 || x === 9 || x - 5 === y - 6)) || (x >= 11 && x <= 14 && (y === 6 || x === 12)))) {
            put(x, y, '#1b1b1e');
          }
        } else {
          const band = x % 2 === 0 ? '#cc3425' : '#b2291c';
          put(x, y, band);
        }
      } else if (kind === 'tnt_top' || kind === 'tnt_bottom') {
        const border = x === 0 || x === 15 || y === 0 || y === 15;
        put(x, y, border ? '#7d1e15' : x % 2 === 0 ? '#cc3425' : '#a8271b');
        if (kind === 'tnt_top' && x >= 6 && x <= 9 && y >= 6 && y <= 9) put(x, y, '#38383d');
      } else if (kind === 'target') {
        const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
        if (d < 1.8) put(x, y, '#d9261c');
        else if (d < 3.6) put(x, y, '#f5f1e6');
        else if (d < 5.6) put(x, y, '#d9261c');
        else put(x, y, h > 0.5 ? '#f0e7d8' : '#e2d7c5');
      } else if (kind === 'iron_block') {
        const border = x === 0 || x === 15 || y === 0 || y === 15;
        const inner = x === 1 || x === 14 || y === 1 || y === 14;
        if (border) put(x, y, '#8f969e');
        else if (inner) put(x, y, '#e6ebf0');
        else {
          const v = Math.round(205 + h * 18);
          put(x, y, `rgb(${v},${v + 2},${v + 5})`);
        }
      } else if (kind === 'crate') {
        const border = x <= 1 || x >= 14 || y <= 1 || y >= 14;
        const diag = Math.abs(x - y) <= 1;
        if (border) put(x, y, '#594225');
        else if (diag) put(x, y, '#7a5a32');
        else put(x, y, h > 0.5 ? '#b3894f' : '#a37b45');
      } else if (kind === 'emerald_block') {
        const border = x === 0 || x === 15 || y === 0 || y === 15;
        const bevel = x === 1 || y === 1;
        if (border) put(x, y, '#146b31');
        else if (bevel) put(x, y, '#73f28e');
        else put(x, y, h > 0.55 ? '#2ec45c' : '#24ad4e');
      } else if (kind === 'deepslate_tiles') {
        const row = Math.floor(y / 4);
        const shift = row % 2 === 0 ? 0 : 4;
        const mortar = y % 4 === 0 || (x + shift) % 8 === 0;
        if (mortar) put(x, y, '#242529');
        else {
          const v = Math.round(52 + h * 16);
          put(x, y, `rgb(${v},${v + 2},${v + 6})`);
        }
      } else if (kind === 'oak_leaves') {
        if (h > 0.22) {
          put(x, y, h > 0.72 ? '#5ca331' : h > 0.45 ? '#488725' : '#376b1b');
        }
      } else if (kind === 'spruce_log_top') {
        const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
        if (d > 6.5) put(x, y, '#4a311c');
        else if (d > 4.5) put(x, y, h > 0.5 ? '#8f6942' : '#7d5b38');
        else put(x, y, h > 0.5 ? '#a37b50' : '#8a643d');
      } else if (kind === 'crate_top') {
        const border = x <= 1 || x >= 14 || y <= 1 || y >= 14;
        const plank = x % 4 === 0;
        if (border) put(x, y, '#4e3924');
        else if (plank) put(x, y, '#59422b');
        else put(x, y, h > 0.5 ? '#8a6946' : '#785a3b');
      } else if (kind === 'hazard_stripe') {
        const band = (x + y) % 8 < 4;
        if (band) {
          put(x, y, h > 0.65 ? '#f2bd33' : h < 0.25 ? '#cf9817' : '#e0aa22');
        } else {
          put(x, y, h > 0.7 ? '#2c3036' : '#1b1e22');
        }
      } else if (kind === 'steel_grate') {
        const hole = x % 4 >= 1 && x % 4 <= 2 && y % 4 >= 1 && y % 4 <= 2;
        if (hole) {
          put(x, y, '#14171c');
        } else if (x % 4 === 0 || y % 4 === 0) {
          put(x, y, h > 0.5 ? '#525b68' : '#464e59');
        } else {
          put(x, y, h > 0.55 ? '#3b424d' : '#2f353f');
        }
      } else if (kind === 'bunker_lamp') {
        const frame = x <= 1 || x >= 14 || y <= 1 || y >= 14;
        const bar = x === 7 || x === 8 || y === 7 || y === 8;
        if (frame) {
          put(x, y, '#262a30');
        } else if (bar && (x === 0 || y === 0 || x % 7 === 0 || y % 7 === 0)) {
          put(x, y, '#3f454f');
        } else {
          const dist = Math.hypot(x - 7.5, y - 7.5);
          put(x, y, dist < 3.6 ? '#fff6d6' : dist < 5.8 ? '#ffe094' : '#f2bd5c');
        }
      } else if (kind === 'ammo_crate') {
        const rim = x === 0 || x === 15 || y === 0 || y === 15;
        const latch = y >= 5 && y <= 7 && x >= 6 && x <= 9;
        const band = y === 4 || y === 11;
        if (rim) {
          put(x, y, '#28301c');
        } else if (latch) {
          put(x, y, h > 0.5 ? '#e0ba51' : '#b89235');
        } else if (band) {
          put(x, y, '#313b22');
        } else {
          put(x, y, h > 0.72 ? '#596b42' : h < 0.25 ? '#3c492b' : '#4a5a36');
        }
      } else if (kind === 'blast_door') {
        const rivet = (x === 3 || x === 11) && (y === 3 || y === 11);
        const subtleGrain = hash2(x, Math.floor(y / 2), 97);
        if (rivet) {
          put(x, y, '#5e6878');
        } else if (y % 8 === 0 && h > 0.35) {
          put(x, y, '#333a46');
        } else {
          const v = Math.round(58 + subtleGrain * 10 + h * 6);
          put(x, y, `rgb(${v},${v + 4},${v + 10})`);
        }
      } else if (kind === 'bunker_steel') {
        const streak = hash2(Math.floor(x / 2), y, 53);
        const v = Math.round(142 + streak * 16 + h * 10);
        put(x, y, `rgb(${v},${v + 3},${v + 8})`);
      } else if (kind === 'hay_block_side') {
        if (y === 4 || y === 11) {
          put(x, y, h > 0.4 ? '#9e3322' : '#7d2417');
        } else {
          const strand = hash2(x, Math.floor(y / 3), 89);
          put(
            x,
            y,
            strand > 0.65
              ? '#c9a634'
              : strand < 0.28
                ? '#9c7b1e'
                : h > 0.5
                  ? '#b89428'
                  : '#ab8720',
          );
        }
      } else if (kind === 'hay_block_top') {
        const edge = x === 0 || x === 15 || y === 0 || y === 15;
        const ring = x === 4 || x === 11 || y === 4 || y === 11;
        if (edge || ring) {
          put(x, y, h > 0.5 ? '#96761c' : '#856717');
        } else {
          put(x, y, h > 0.55 ? '#ccaa39' : '#b59227');
        }
      } else {
        // grass_trim
        if (y < 4) put(x, y, h > 0.5 ? '#4da332' : '#3d8726');
        else if (y === 4 && h > 0.35) put(x, y, '#45942d');
        else put(x, y, h > 0.5 ? '#7c5737' : '#6b4a2e');
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = maxAnisotropy;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;

  const realKey = REAL_BLOCK_TEX_KEY[kind];
  if (realKey) {
    const applyRealTexture = () => {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, size, size);
      const drawn = tryDrawRealTex(ctx, realKey);
      if (drawn) {
        tex.needsUpdate = true;
      }
      return drawn;
    };
    if (!applyRealTexture()) {
      ensureRealTexLoaded(realKey, () => {
        applyRealTexture();
      });
    }
  }

  tex.needsUpdate = true;
  return tex;
}

export interface OperatorCharacterRig {
  root: THREE.Group;
  head: THREE.Group;
  rightArm: THREE.Group;
  leftArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  update: (timeSec: number, walkSpeed?: number, recoil?: number) => void;
  dispose: () => void;
}

export function attachHeadgearMeshes(
  head: THREE.Object3D,
  headgearId: WardrobeConfig['headgear'],
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[],
): void {
  const headgear = getHeadgearSpec(headgearId);
  if (headgear.id === 'none') return;

  const mkMat = (color: string, roughness = 0.72, metalness = 0.15, emissive?: string) => {
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      emissive: emissive ? new THREE.Color(emissive) : new THREE.Color('#000000'),
      emissiveIntensity: emissive ? 0.55 : 0,
    });
    mats.push(m);
    return m;
  };

  const addPxBox = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
  ) => {
    const g = new THREE.BoxGeometry(w, h, d);
    geos.push(g);
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const hMat = mkMat(headgear.color, 0.34, 0.65);
  const hAcc = mkMat(
    headgear.accent,
    0.25,
    0.5,
    headgear.id === 'diamond_visor' || headgear.id === 'tactical_goggles'
      ? headgear.accent
      : undefined,
  );
  if (headgear.id === 'tactical_goggles') {
    addPxBox(head, 9.2, 2.0, 9.2, 0, 5.2, 0, hMat);
    addPxBox(head, 2.8, 2.0, 0.9, 1.9, 4.8, -4.65, hAcc);
    addPxBox(head, 2.8, 2.0, 0.9, -1.9, 4.8, -4.65, hAcc);
  } else if (headgear.id === 'diamond_visor') {
    addPxBox(head, 9.5, 3.2, 9.5, 0, 7.2, 0, hMat);
    addPxBox(head, 8.8, 2.2, 1.1, 0, 4.8, -4.75, hAcc);
    addPxBox(head, 1.2, 5.0, 4.2, 4.75, 4.4, 1.8, hMat);
    addPxBox(head, 1.2, 5.0, 4.2, -4.75, 4.4, 1.8, hMat);
  } else {
    // iron_helmet / netherite_crown (matches vanilla 9.5px armor layer shell)
    addPxBox(head, 9.6, 3.2, 9.6, 0, 7.2, 0, hMat);
    addPxBox(head, 9.6, 5.0, 1.4, 0, 4.1, 4.4, hMat);
    addPxBox(head, 1.4, 5.0, 8.6, 4.4, 4.1, 0.5, hMat);
    addPxBox(head, 1.4, 5.0, 8.6, -4.4, 4.1, 0.5, hMat);
    addPxBox(head, 2.2, 3.4, 1.0, 0, 6.8, -4.7, hAcc);
  }
}

export function createOperatorCharacter(
  wardrobe: WardrobeConfig,
  weaponId: PrimaryWeaponId,
): OperatorCharacterRig {
  const skin = getSkinSpec(wardrobe.skin);

  const root = new THREE.Group();
  const mats: THREE.Material[] = [];
  const geos: THREE.BufferGeometry[] = [];

  const skinTex = createPlayerSkinTexture(skin);
  const humanoid = createMinecraftHumanoid(skinTex, {
    castShadow: true,
    receiveShadow: true,
  });
  root.add(humanoid.root);

  // Authentic Minecraft helmet/visor proportions (in humanoid pixel units on 8x8x8 head)
  attachHeadgearMeshes(humanoid.head, wardrobe.headgear, geos, mats);

  // Mount selected primary weapon diagonally slung across the player's back (flush against back jacket, zero clipping)
  const isAwp = weaponId === 'awp';
  const WEAPON_SCALE_MULTIPLIER = isAwp ? 5.8 : 6.8;
  const weaponMount = new THREE.Group();
  weaponMount.rotation.order = 'ZYX';
  const baseMountPos = isAwp
    ? new THREE.Vector3(0.95, -5.70, 3.22)
    : new THREE.Vector3(1.35, -5.85, 3.08);
  const baseMountRot = new THREE.Vector3(0, -Math.PI / 2, isAwp ? 0.88 : 0.82);
  weaponMount.position.copy(baseMountPos);
  weaponMount.rotation.set(baseMountRot.x, baseMountRot.y, baseMountRot.z);
  humanoid.body.add(weaponMount);

  let disposed = false;
  let loadedWeapon: Ak47Rig | null = null;
  void loadWeaponRig(weaponId, {
    showHands: false,
    scaleMultiplier: WEAPON_SCALE_MULTIPLIER,
    castShadow: true,
    receiveShadow: true,
  })
    .then((rig) => {
      if (disposed) {
        rig.dispose();
        return;
      }
      // Center Bedrock rig bounding box onto the back-sling pivot so it rests flush on the torso back
      rig.root.position.set(
        isAwp ? -1.40 : -1.47,
        isAwp ? -8.17 : -8.68,
        isAwp ? 7.51 : 5.47,
      );
      loadedWeapon = rig;
      weaponMount.add(rig.root);
      rig.update(0);
    })
    .catch(() => {
      // Ignore asset load failure gracefully
    });

  // Balanced tactical poster stance: wide planted boots, relaxed arms at sides, rifle slung on back
  const stanceDropY = 11.62;
  humanoid.waist.position.y = stanceDropY;
  humanoid.waist.rotation.order = 'YXZ';
  humanoid.waist.rotation.set(0.03, 0.24, 0);
  humanoid.leftLeg.position.set(-1.9, stanceDropY, -0.15);
  humanoid.leftLeg.rotation.order = 'YXZ';
  humanoid.leftLeg.rotation.set(0.20, 0.12, -0.10);
  humanoid.rightLeg.position.set(1.9, stanceDropY, 0.15);
  humanoid.rightLeg.rotation.order = 'YXZ';
  humanoid.rightLeg.rotation.set(-0.24, -0.16, 0.09);
  humanoid.head.rotation.order = 'YXZ';
  humanoid.head.rotation.set(-0.05, -0.14, 0);

  // Pre-allocated scratch math for natural combat-ready arm placement
  const rightShoulderPos = new THREE.Vector3(5, -2, 0);
  const leftShoulderPos = new THREE.Vector3(-5, -2, 0);
  const rightArmPalmDir = new THREE.Vector3(1, -8.5, 0).normalize();
  const leftArmPalmDir = new THREE.Vector3(-1, -8.5, 0).normalize();
  const freeRightHandTarget = new THREE.Vector3(7.5, -9.8, -1.2);
  const freeLeftHandTarget = new THREE.Vector3(-7.6, -9.8, -1.6);
  const _rightHandTarget = new THREE.Vector3();
  const _leftHandTarget = new THREE.Vector3();
  const _armDir = new THREE.Vector3();
  const _ikQuat = new THREE.Quaternion();
  const _rollQuat = new THREE.Quaternion();
  const _downAxis = new THREE.Vector3(0, -1, 0);
  let lastTimeSec = 0;

  const aimArmToPalm = (
    arm: THREE.Group,
    shoulder: THREE.Vector3,
    palmLocalDir: THREE.Vector3,
    targetPalmInBody: THREE.Vector3,
    rollRad: number,
  ) => {
    _armDir.subVectors(targetPalmInBody, shoulder);
    const dist = Math.max(4, _armDir.length());
    _armDir.multiplyScalar(1 / dist);
    // Rotate arm centerline (palm center at y=-8.5, x=±1) directly onto the target hand point
    _ikQuat.setFromUnitVectors(palmLocalDir, _armDir);
    _rollQuat.setFromAxisAngle(_downAxis, rollRad);
    arm.quaternion.copy(_ikQuat).multiply(_rollQuat);
    // Keep vanilla Minecraft arm proportions crisp and natural
    arm.scale.set(1, THREE.MathUtils.clamp(dist / 8.56, 0.88, 1.10), 1);
  };

  // Apply initial relaxed stance immediately so frame 0 has zero T-pose flash
  aimArmToPalm(humanoid.rightArm, rightShoulderPos, rightArmPalmDir, freeRightHandTarget, 0.14);
  aimArmToPalm(humanoid.leftArm, leftShoulderPos, leftArmPalmDir, freeLeftHandTarget, -0.18);

  const update = (timeSec: number, walkSpeed = 0, _recoil = 0) => {
    const dt = lastTimeSec > 0 ? THREE.MathUtils.clamp(timeSec - lastTimeSec, 0, 0.05) : 0;
    lastTimeSec = timeSec;

    const breath = Math.sin(timeSec * 1.9);
    const sway = Math.sin(timeSec * 0.95);

    // Disciplined hero breathing & subtle confident gaze
    humanoid.waist.rotation.set(0.03 + breath * 0.015, 0.24 + sway * 0.022, 0);
    humanoid.body.position.y = 12 + breath * 0.18;
    humanoid.head.rotation.set(
      -0.05 - breath * 0.012,
      -0.14 - sway * 0.04 + Math.sin(timeSec * 0.5) * 0.05,
      0,
    );

    // Keep weapon anchored solidly against the character's back (inherits torso breath & twist)
    weaponMount.position.copy(baseMountPos);
    weaponMount.rotation.set(baseMountRot.x, baseMountRot.y, baseMountRot.z);

    if (walkSpeed > 0.1) {
      const swing = Math.sin(timeSec * 10.5) * 0.58 * Math.min(1, walkSpeed);
      humanoid.leftLeg.rotation.set(swing, 0, -0.02);
      humanoid.rightLeg.rotation.set(-swing, 0, 0.02);
      _rightHandTarget.set(
        freeRightHandTarget.x,
        freeRightHandTarget.y,
        freeRightHandTarget.z + Math.sin(timeSec * 10.5) * 4.5 * Math.min(1, walkSpeed),
      );
      _leftHandTarget.set(
        freeLeftHandTarget.x,
        freeLeftHandTarget.y,
        freeLeftHandTarget.z - Math.sin(timeSec * 10.5) * 4.5 * Math.min(1, walkSpeed),
      );
    } else {
      humanoid.leftLeg.rotation.set(0.20, 0.12, -0.10);
      humanoid.rightLeg.rotation.set(-0.24, -0.16, 0.09);
      _rightHandTarget.set(
        freeRightHandTarget.x + breath * 0.12,
        freeRightHandTarget.y + breath * 0.14,
        freeRightHandTarget.z - sway * 0.22,
      );
      _leftHandTarget.set(
        freeLeftHandTarget.x - breath * 0.12,
        freeLeftHandTarget.y + breath * 0.14,
        freeLeftHandTarget.z + sway * 0.22,
      );
    }

    aimArmToPalm(humanoid.rightArm, rightShoulderPos, rightArmPalmDir, _rightHandTarget, 0.14);
    aimArmToPalm(humanoid.leftArm, leftShoulderPos, leftArmPalmDir, _leftHandTarget, -0.18);

    if (loadedWeapon) {
      loadedWeapon.update(dt);
    }
  };

  const dispose = () => {
    disposed = true;
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    if (loadedWeapon) {
      weaponMount.remove(loadedWeapon.root);
      loadedWeapon.dispose();
      loadedWeapon = null;
    }
    humanoid.dispose();
    skinTex.dispose();
  };

  return {
    root,
    head: humanoid.head,
    rightArm: humanoid.rightArm,
    leftArm: humanoid.leftArm,
    leftLeg: humanoid.leftLeg,
    rightLeg: humanoid.rightLeg,
    update,
    dispose,
  };
}

export interface EnemyBotRig {
  group: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  arm: THREE.Group;
  bodyMeshes: THREE.Mesh[];
  dispose: () => void;
}

export function createEnemyBot(variant: 'raider' | 'heavy' = 'raider'): EnemyBotRig {
  const group = new THREE.Group();
  const skinTex = createEnemySkinTexture(variant);
  const humanoid = createMinecraftHumanoid(skinTex, {
    castShadow: true,
    receiveShadow: true,
    scaleMultiplier: variant === 'heavy' ? 1.12 : 1.0,
  });

  // Rotate humanoid so its -Z front faces +Z toward the player (matching game yaw atan2)
  humanoid.root.rotation.y = Math.PI;
  group.add(humanoid.root);

  // Authentic Minecraft two-handed rifle-aiming pose ('YXZ' so yaw swings inward after forward raise)
  const enemyRightArmX = Math.PI / 2 - 0.08;
  const enemyRightArmY = 0.12;
  humanoid.rightArm.rotation.order = 'YXZ';
  humanoid.leftArm.rotation.order = 'YXZ';
  humanoid.rightArm.rotation.set(enemyRightArmX, enemyRightArmY, 0);
  humanoid.leftArm.rotation.set(Math.PI / 2 - 0.16, -0.58, 0);

  // Mount real AK-47 Bedrock model on enemy rightItem bone, counter-rotated so barrel aims straight ahead
  const weaponSocket = new THREE.Group();
  weaponSocket.rotation.order = 'XYZ';
  weaponSocket.rotation.set(-enemyRightArmX, -enemyRightArmY, 0);
  weaponSocket.position.set(-0.6, -1.0, -0.5);
  humanoid.rightItem.add(weaponSocket);

  let disposed = false;
  let loadedWeapon: Ak47Rig | null = null;
  void loadWeaponRig('ak47', {
    showHands: false,
    scaleMultiplier: 8.2,
    castShadow: false,
    receiveShadow: false,
  })
    .then((rig) => {
      if (disposed) {
        rig.dispose();
        return;
      }
      rig.root.position.set(-1.54, -11.3, 3.3);
      loadedWeapon = rig;
      weaponSocket.add(rig.root);
    })
    .catch(() => {
      // Ignore asset load failure gracefully
    });

  return {
    group,
    leftLeg: humanoid.leftLeg,
    rightLeg: humanoid.rightLeg,
    arm: humanoid.rightArm,
    bodyMeshes: humanoid.bodyMeshes,
    dispose: () => {
      disposed = true;
      if (loadedWeapon) {
        weaponSocket.remove(loadedWeapon.root);
        loadedWeapon.dispose();
        loadedWeapon = null;
      }
      humanoid.dispose();
      skinTex.dispose();
    },
  };
}

export interface DuelOpponentRig {
  group: THREE.Group;
  weaponId: PrimaryWeaponId;
  setPose: (params: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    crouch: boolean;
    walkSpeed: number;
    dt: number;
  }) => void;
  triggerRecoil: () => void;
  dispose: () => void;
}

export function createDuelOpponentRig(
  wardrobe: WardrobeConfig,
  weaponId: PrimaryWeaponId = 'ak47',
): DuelOpponentRig {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const skin = getSkinSpec(wardrobe.skin);
  const skinTex = createPlayerSkinTexture(skin);
  const humanoid = createMinecraftHumanoid(skinTex, {
    castShadow: true,
    receiveShadow: true,
    scaleMultiplier: 1.0,
  });

  // Rotate humanoid so its local -Z front turns into +Z, matching game yaw (+PI)
  humanoid.root.rotation.y = Math.PI;
  group.add(humanoid.root);

  attachHeadgearMeshes(humanoid.head, wardrobe.headgear, geos, mats);

  const isAwp = weaponId === 'awp';
  const baseRightArmX = Math.PI / 2 - 0.08;
  const baseRightArmY = 0.12;
  const baseLeftArmX = Math.PI / 2 - 0.16;
  humanoid.rightArm.rotation.order = 'YXZ';
  humanoid.leftArm.rotation.order = 'YXZ';
  humanoid.head.rotation.order = 'YXZ';
  humanoid.rightArm.rotation.set(baseRightArmX, baseRightArmY, 0);
  humanoid.leftArm.rotation.set(baseLeftArmX, -0.58, 0);

  const weaponSocket = new THREE.Group();
  weaponSocket.rotation.order = 'XYZ';
  weaponSocket.rotation.set(-baseRightArmX, -baseRightArmY, 0);
  weaponSocket.position.set(isAwp ? -0.45 : -0.6, -1.0, isAwp ? -0.8 : -0.5);
  humanoid.rightItem.add(weaponSocket);

  let disposed = false;
  let loadedWeapon: Ak47Rig | null = null;
  void loadWeaponRig(weaponId, {
    showHands: false,
    scaleMultiplier: isAwp ? 7.6 : 8.2,
    castShadow: true,
    receiveShadow: false,
  })
    .then((rig) => {
      if (disposed) {
        rig.dispose();
        return;
      }
      rig.root.position.set(
        isAwp ? -1.45 : -1.54,
        isAwp ? -10.8 : -11.3,
        isAwp ? 4.4 : 3.3,
      );
      loadedWeapon = rig;
      weaponSocket.add(rig.root);
    })
    .catch(() => {
      // Ignore asset load failure gracefully
    });

  let walkPhase = 0;
  let crouchBlend = 0;
  let recoilAmt = 0;

  const setPose: DuelOpponentRig['setPose'] = ({
    x,
    y,
    z,
    yaw,
    pitch,
    crouch,
    walkSpeed,
    dt,
  }) => {
    crouchBlend = THREE.MathUtils.damp(crouchBlend, crouch ? 1 : 0, 14, dt);
    recoilAmt = THREE.MathUtils.damp(recoilAmt, 0, 16, dt);

    group.position.set(x, y, z);
    group.rotation.y = yaw + Math.PI;

    // Subtle Minecraft-style crouch drop on torso & legs
    humanoid.waist.position.y = 12 - crouchBlend * 3.4;
    humanoid.waist.rotation.x = crouchBlend * 0.38;
    humanoid.leftLeg.position.y = 12 - crouchBlend * 1.6;
    humanoid.rightLeg.position.y = 12 - crouchBlend * 1.6;

    if (walkSpeed > 0.15) {
      walkPhase += dt * Math.min(2.4, walkSpeed / 5.2) * 8.5;
    }
    const legAmp = Math.min(0.55, (walkSpeed / 7.5) * 0.55);
    const swing = Math.sin(walkPhase) * legAmp;
    humanoid.leftLeg.rotation.x = swing;
    humanoid.rightLeg.rotation.x = -swing;

    const clampedPitch = THREE.MathUtils.clamp(pitch, -0.85, 0.85);
    humanoid.head.rotation.x = -clampedPitch * 0.85;
    humanoid.rightArm.rotation.x = baseRightArmX - clampedPitch * 0.75 + recoilAmt * 0.14;
    humanoid.leftArm.rotation.x = baseLeftArmX - clampedPitch * 0.75 + recoilAmt * 0.14;
    if (loadedWeapon) {
      loadedWeapon.update(dt);
    }
  };

  const triggerRecoil = () => {
    recoilAmt = 1;
  };

  const dispose = () => {
    disposed = true;
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    if (loadedWeapon) {
      weaponSocket.remove(loadedWeapon.root);
      loadedWeapon.dispose();
      loadedWeapon = null;
    }
    humanoid.dispose();
    skinTex.dispose();
  };

  return {
    group,
    weaponId,
    setPose,
    triggerRecoil,
    dispose,
  };
}


export type BlockSurfaceKind = 'stone' | 'cobble' | 'wood' | 'obsidian' | 'metal' | 'leaves';

export interface ArenaCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  mesh?: THREE.Mesh;
  surface?: BlockSurfaceKind;
  walkSolid?: boolean;
}

export function createBulletHoleTexture(): THREE.CanvasTexture {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const px = (x: number, y: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 1, 1);
  };

  // Jagged outer chip ring
  const chips: Array<[number, number, string]> = [
    [6, 4, '#2c2d31'], [7, 4, '#3a3b40'], [9, 4, '#2c2d31'],
    [5, 5, '#3a3b40'], [10, 5, '#2b2c30'], [11, 6, '#48494f'],
    [4, 7, '#2c2d31'], [11, 8, '#5a5b61'],
    [4, 9, '#3a3b40'], [10, 10, '#5a5b61'],
    [6, 11, '#4c4d54'], [8, 11, '#5d5e66'], [9, 11, '#48494f'],
  ];
  for (const [x, y, c] of chips) px(x, y, c);

  // Mid crater shadow
  for (let y = 5; y <= 10; y++) {
    for (let x = 5; x <= 10; x++) {
      const dist = Math.hypot(x - 7.5, y - 7.5);
      if (dist <= 2.9) {
        px(x, y, dist <= 1.7 ? '#09090b' : '#1b1c20');
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// Bleed RGB from opaque leaf pixels into neighboring transparent pixels so mipmaps never show dark/white halos.
function bleedTransparentRgb(canvas: HTMLCanvasElement, passes = 2) {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  const img = ctx.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(img.data);
  const dst = img.data;

  for (let p = 0; p < passes; p++) {
    if (p > 0) src.set(dst);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        if (src[idx + 3] > 0) continue;
        let rr = 0;
        let gg = 0;
        let bb = 0;
        let count = 0;
        for (let oy = -1; oy <= 1; oy++) {
          const ny = y + oy;
          if (ny < 0 || ny >= h) continue;
          for (let ox = -1; ox <= 1; ox++) {
            const nx = x + ox;
            if (nx < 0 || nx >= w || (ox === 0 && oy === 0)) continue;
            const nIdx = (ny * w + nx) * 4;
            if (src[nIdx + 3] > 24) {
              rr += src[nIdx];
              gg += src[nIdx + 1];
              bb += src[nIdx + 2];
              count += 1;
            }
          }
        }
        if (count > 0) {
          dst[idx] = Math.round(rr / count);
          dst[idx + 1] = Math.round(gg / count);
          dst[idx + 2] = Math.round(bb / count);
          dst[idx + 3] = 0;
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

// Draw a sculpted, veined botanical oak leaf (lobed oval silhouette with base-to-tip shading).
function drawOakLeafShape(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  length: number,
  width: number,
  angle: number,
  toneShift: number,
  notched = false,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  // Subtle woody petiole stem at base
  ctx.strokeStyle = `rgb(${Math.round(74 + toneShift * 8)}, ${Math.round(52 + toneShift * 6)}, ${Math.round(28 + toneShift * 4)})`;
  ctx.lineWidth = Math.max(1, length * 0.065);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, length * 0.14);
  ctx.lineTo(0, -length * 0.05);
  ctx.stroke();

  const buildBladePath = (scaleX: number, scaleY: number) => {
    const hw = width * 0.5 * scaleX;
    const L = length * scaleY;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    // Left lobed oak margin
    ctx.bezierCurveTo(-hw * 0.55, -L * 0.08, -hw * 0.92, -L * 0.18, -hw * 0.62, -L * 0.3);
    ctx.bezierCurveTo(-hw * 1.12, -L * 0.38, -hw * 1.08, -L * 0.56, -hw * 0.68, -L * 0.62);
    if (notched) {
      ctx.lineTo(-hw * 0.28, -L * 0.67);
      ctx.lineTo(-hw * 0.78, -L * 0.78);
    } else {
      ctx.bezierCurveTo(-hw * 0.96, -L * 0.72, -hw * 0.72, -L * 0.88, -hw * 0.26, -L * 0.91);
    }
    // Rounded oak apex
    ctx.quadraticCurveTo(0, -L * 1.06, hw * 0.26, -L * 0.91);
    // Right lobed oak margin
    ctx.bezierCurveTo(hw * 0.72, -L * 0.88, hw * 0.96, -L * 0.72, hw * 0.68, -L * 0.62);
    ctx.bezierCurveTo(hw * 1.08, -L * 0.56, hw * 1.12, -L * 0.38, hw * 0.62, -L * 0.3);
    ctx.bezierCurveTo(hw * 0.92, -L * 0.18, hw * 0.55, -L * 0.08, 0, 0);
    ctx.closePath();
  };

  // Rich velvety natural oak green gradient (never blows out to chalky white under bright sunlight)
  const darkR = Math.max(10, Math.min(255, Math.round(22 + toneShift * 10)));
  const darkG = Math.max(22, Math.min(255, Math.round(52 + toneShift * 16)));
  const darkB = Math.max(8, Math.min(255, Math.round(13 + toneShift * 6)));
  const midR = Math.max(18, Math.min(255, Math.round(48 + toneShift * 18)));
  const midG = Math.max(36, Math.min(255, Math.round(98 + toneShift * 24)));
  const midB = Math.max(12, Math.min(255, Math.round(20 + toneShift * 8)));
  const tipR = Math.max(26, Math.min(255, Math.round(80 + toneShift * 22)));
  const tipG = Math.max(50, Math.min(255, Math.round(138 + toneShift * 24)));
  const tipB = Math.max(18, Math.min(255, Math.round(28 + toneShift * 10)));

  const grad = ctx.createLinearGradient(-width * 0.18, 0, width * 0.22, -length);
  grad.addColorStop(0, `rgb(${darkR}, ${darkG}, ${darkB})`);
  grad.addColorStop(0.52, `rgb(${midR}, ${midG}, ${midB})`);
  grad.addColorStop(1, `rgb(${tipR}, ${tipG}, ${tipB})`);

  buildBladePath(1, 1);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.strokeStyle = `rgba(${Math.round(darkR * 0.72)}, ${Math.round(darkG * 0.78)}, ${Math.round(darkB * 0.65)}, 0.88)`;
  ctx.lineWidth = Math.max(0.7, length * 0.032);
  ctx.stroke();

  // Subtle warm green sunlit lift (no pale white highlight)
  ctx.save();
  buildBladePath(0.92, 0.94);
  ctx.clip();
  const hiGrad = ctx.createRadialGradient(
    -width * 0.15,
    -length * 0.62,
    length * 0.04,
    -width * 0.08,
    -length * 0.56,
    length * 0.52,
  );
  hiGrad.addColorStop(0, 'rgba(132, 186, 56, 0.22)');
  hiGrad.addColorStop(1, 'rgba(132, 186, 56, 0)');
  ctx.fillStyle = hiGrad;
  ctx.fillRect(-width, -length * 1.1, width * 2, length * 1.2);

  // Midrib & delicate lateral veins
  ctx.strokeStyle = `rgba(${Math.min(255, midR + 36)}, ${Math.min(255, midG + 38)}, ${Math.min(255, midB + 14)}, 0.62)`;
  ctx.lineWidth = Math.max(0.6, length * 0.035);
  ctx.beginPath();
  ctx.moveTo(0, -length * 0.02);
  ctx.quadraticCurveTo(width * 0.04, -length * 0.48, 0, -length * 0.86);
  ctx.stroke();

  ctx.lineWidth = Math.max(0.45, length * 0.022);
  for (const frac of [0.24, 0.44, 0.64, 0.78]) {
    const vy = -length * frac;
    const span = width * (frac < 0.7 ? 0.36 : 0.24);
    ctx.beginPath();
    ctx.moveTo(0, vy + length * 0.03);
    ctx.quadraticCurveTo(-span * 0.5, vy - length * 0.02, -span, vy - length * 0.08);
    ctx.moveTo(0, vy + length * 0.03);
    ctx.quadraticCurveTo(span * 0.5, vy - length * 0.02, span, vy - length * 0.08);
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore();
}

export function createBushyLeafClusterTexture(
  variant = 0,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  const seedBase = variant === 0 ? 131 : 277;
  const isDenseCore = variant === 1;

  // Fine branching woody oak twigs fanning out underneath the leaves
  const twigCount = isDenseCore ? 6 : 7;
  ctx.lineCap = 'round';
  for (let i = 0; i < twigCount; i++) {
    const a = (i / twigCount) * Math.PI * 2 + (hash2(i, 3, seedBase) - 0.5) * 0.45;
    const len = size * (isDenseCore ? 0.26 : 0.31) * (0.8 + hash2(i, 9, seedBase) * 0.35);
    ctx.strokeStyle = i % 2 === 0 ? '#4d351d' : '#5e4124';
    ctx.lineWidth = isDenseCore ? 2.4 : 2.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 4, cy + Math.sin(a) * 4);
    ctx.quadraticCurveTo(
      cx + Math.cos(a + 0.16) * len * 0.52,
      cy + Math.sin(a + 0.16) * len * 0.52,
      cx + Math.cos(a) * len,
      cy + Math.sin(a) * len,
    );
    ctx.stroke();
  }

  // Layer 1: deeper shaded interior oak leaves for rich canopy depth & zero flat gaps
  const innerCount = isDenseCore ? 22 : 13;
  for (let i = 0; i < innerCount; i++) {
    const angle =
      (i / innerCount) * Math.PI * 2 + (hash2(i, 17, seedBase) - 0.5) * 0.52;
    const r = size * (0.04 + hash2(i, 23, seedBase) * (isDenseCore ? 0.2 : 0.17));
    const lx = cx + Math.cos(angle) * r;
    const ly = cy + Math.sin(angle) * r;
    const leafLen = size * (isDenseCore ? 0.28 : 0.26) * (0.84 + hash2(i, 31, seedBase) * 0.3);
    const leafW = leafLen * (0.64 + hash2(i, 41, seedBase) * 0.14);
    const toneShift = (isDenseCore ? -0.58 : -0.35) + (hash2(i, 47, seedBase) - 0.5) * 0.38;
    drawOakLeafShape(ctx, lx, ly, leafLen, leafW, angle + Math.PI * 0.5, toneShift, false);
  }

  // Layer 2: lush mid-canopy foliage ring filling out the bushy cluster
  const midCount = isDenseCore ? 18 : 16;
  for (let i = 0; i < midCount; i++) {
    const angle =
      ((i + 0.37) / midCount) * Math.PI * 2 + (hash2(i, 53, seedBase) - 0.5) * 0.38;
    const r = size * (isDenseCore ? 0.18 : 0.19) * (0.82 + hash2(i, 59, seedBase) * 0.36);
    const lx = cx + Math.cos(angle) * r;
    const ly = cy + Math.sin(angle) * r;
    const leafLen = size * (0.24 + hash2(i, 61, seedBase) * 0.08);
    const leafW = leafLen * (0.6 + hash2(i, 67, seedBase) * 0.16);
    const toneShift = (isDenseCore ? -0.18 : 0.12) + (hash2(i, 71, seedBase) - 0.5) * 0.42;
    drawOakLeafShape(ctx, lx, ly, leafLen, leafW, angle + Math.PI * 0.5, toneShift, i % 7 === 0);
  }

  // Layer 3: protruding sunlit outer sprigs giving an unmistakable organic bushy silhouette
  const outerCount = isDenseCore ? 12 : 13;
  for (let i = 0; i < outerCount; i++) {
    const angle =
      ((i + 0.15) / outerCount) * Math.PI * 2 + (hash2(i, 79, seedBase) - 0.5) * 0.34;
    const r = size * (0.25 + hash2(i, 83, seedBase) * (isDenseCore ? 0.09 : 0.11));
    const lx = cx + Math.cos(angle) * r;
    const ly = cy + Math.sin(angle) * r;
    const leafLen = size * (0.19 + hash2(i, 89, seedBase) * 0.06);
    const leafW = leafLen * (0.58 + hash2(i, 97, seedBase) * 0.14);
    const toneShift = (isDenseCore ? 0.18 : 0.52) + (hash2(i, 101, seedBase) - 0.5) * 0.36;
    drawOakLeafShape(ctx, lx, ly, leafLen, leafW, angle + Math.PI * 0.5, toneShift, i % 5 === 0);
  }

  bleedTransparentRgb(canvas, 3);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = maxAnisotropy;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

// Create a lush 3-plane crossed & gently arched botanical leaf-frond cluster geometry
// with soft upward/radial volumetric normals (zero flat billboard seams from any view angle!).
function createBushyClusterGeometry(size = 1.48): THREE.BufferGeometry {
  const segX = 2;
  const segY = 2;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const planes: Array<{ yaw: number; pitch: number; roll: number; arch: number; scale: number }> = [
    { yaw: 0, pitch: 0.24, roll: 0.08, arch: 0.18, scale: 1.0 },
    { yaw: Math.PI / 3, pitch: -0.22, roll: -0.1, arch: 0.16, scale: 0.96 },
    { yaw: (Math.PI * 2) / 3, pitch: 0.68, roll: 0.14, arch: 0.2, scale: 0.92 },
  ];

  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const half = size * 0.5;
  let vertOffset = 0;

  for (const cfg of planes) {
    euler.set(cfg.pitch, cfg.yaw, cfg.roll, 'YXZ');
    q.setFromEuler(euler);
    const s = cfg.scale;

    for (let iy = 0; iy <= segY; iy++) {
      const ty = iy / segY;
      const ly = (ty - 0.5) * 2 * half * s;
      for (let ix = 0; ix <= segX; ix++) {
        const tx = ix / segX;
        const lx = (tx - 0.5) * 2 * half * s;
        // Subtle organic cup/arch so cards catch directional sunlight richly instead of flat planes
        const distSq = (tx - 0.5) * (tx - 0.5) + (ty - 0.5) * (ty - 0.5);
        const lz = -distSq * size * cfg.arch;

        v.set(lx, ly, lz).applyQuaternion(q);
        positions.push(v.x, v.y, v.z);
        uvs.push(tx, ty);

        // Soft canopy-like normal blending outward radial direction with gentle skyward bias
        n.set(v.x * 0.72, v.y * 0.5 + 0.85, v.z * 0.72).normalize();
        normals.push(n.x, n.y, n.z);
      }
    }

    const row = segX + 1;
    for (let iy = 0; iy < segY; iy++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = vertOffset + iy * row + ix;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        indices.push(a, b, d, a, d, c);
      }
    }
    vertOffset += row * (segY + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function attachLeafWindShader(
  mat: THREE.MeshStandardMaterial,
  windUniforms: { uWindTime: { value: number } },
  strength: number,
) {
  mat.customProgramCacheKey = () => `blockforce-bushy-leaves-${strength.toFixed(2)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uWindTime;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec4 _lwPos = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  _lwPos = instanceMatrix * _lwPos;
#endif
float _lwPhase = uWindTime * 1.45 + _lwPos.x * 0.58 + _lwPos.z * 0.52 + _lwPos.y * 0.36;
float _lwAmp = ${strength.toFixed(4)} * clamp(length(position), 0.14, 1.0);
transformed.x += sin(_lwPhase) * _lwAmp;
transformed.y += cos(_lwPhase * 0.85 + 1.1) * (_lwAmp * 0.42);
transformed.z += sin(_lwPhase * 0.92 + 2.3) * _lwAmp;`,
      );
  };
}

export function createMinecraftLeafTexture(variant = 0): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  if (variant === 0) {
    drawOakLeafShape(ctx, 16, 26, 22, 16, 0, 0.25, false);
  } else if (variant === 1) {
    drawOakLeafShape(ctx, 12, 24, 21, 13.5, 0.34, 0.05, false);
  } else {
    drawOakLeafShape(ctx, 16, 25, 20, 15, -0.14, 0.45, true);
  }
  bleedTransparentRgb(canvas, 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export interface ArenaBuild {
  group: THREE.Group;
  colliders: ArenaCollider[];
  update?: (timeSec: number) => void;
  dispose: () => void;
}

export function createBlockForceArena(maxAnisotropy = 4): ArenaBuild {
  const group = new THREE.Group();
  const colliders: ArenaCollider[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  const loadMat = (kind: BlockTexKind, rough = 0.85, metal = 0.06) => {
    const tex = createPixelBlockTexture(kind, maxAnisotropy);
    texs.push(tex);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: rough, metalness: metal });
    mats.push(mat);
    return mat;
  };

  const stoneMat = loadMat('stone_bricks', 0.88, 0.04);
  const mossyMat = loadMat('mossy_bricks', 0.9, 0.04);
  const cobbleMat = loadMat('cobblestone', 0.92, 0.04);
  const oakMat = loadMat('oak_planks', 0.84, 0.02);
  const spruceSideMat = loadMat('spruce_log', 0.92, 0.02);
  const spruceTopMat = loadMat('spruce_log_top', 0.9, 0.02);
  const spruceMats: THREE.Material[] = [
    spruceSideMat,
    spruceSideMat,
    spruceTopMat,
    spruceTopMat,
    spruceSideMat,
    spruceSideMat,
  ];
  const crateSideMat = loadMat('crate', 0.86, 0.04);
  const crateTopMat = loadMat('crate_top', 0.86, 0.04);
  const crateMats: THREE.Material[] = [
    crateSideMat,
    crateSideMat,
    crateTopMat,
    crateTopMat,
    crateSideMat,
    crateSideMat,
  ];
  const deepslateMat = loadMat('deepslate_tiles', 0.72, 0.14);
  const emeraldMat = loadMat('emerald_block', 0.35, 0.35);

  const placeBlock = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material | THREE.Material[],
    collide = true,
    uvMode: 'tile' | 'single' = 'tile',
    surface: BlockSurfaceKind = 'stone',
    walkSolid = true,
    castShadow = true,
  ) => {
    const g = new THREE.BoxGeometry(w, h, d);
    // Use exact integer tiling counts so real Minecraft bricks/planks/tiles never slice mid-texture,
    // or crisp [0..1] single block mapping on framed blocks (emerald, barrel crates).
    if (uvMode === 'tile') {
      const rw = Math.max(1, Math.round(w));
      const rh = Math.max(1, Math.round(h));
      const rd = Math.max(1, Math.round(d));
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        const faceIdx = Math.floor(i / 4);
        const u = uv.getX(i);
        const v = uv.getY(i);
        if (faceIdx === 0 || faceIdx === 1) {
          uv.setXY(i, u * rd, v * rh);
        } else if (faceIdx === 2 || faceIdx === 3) {
          uv.setXY(i, u * rw, v * rd);
        } else {
          uv.setXY(i, u * rw, v * rh);
        }
      }
    }
    geos.push(g);
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    group.add(mesh);

    if (collide) {
      colliders.push({
        minX: x - w / 2,
        maxX: x + w / 2,
        minY: Math.max(0, y),
        maxY: y + h,
        minZ: z - d / 2,
        maxZ: z + d / 2,
        mesh,
        surface,
        walkSolid,
      });
    }
    return mesh;
  };

  // Perimeter low battlements snapped to crisp 1x1 Minecraft voxel dimensions (skip shadow casting for draw efficiency)
  placeBlock(0, 0, -24, 48, 2, 2, stoneMat, true, 'tile', 'stone', true, false);
  placeBlock(0, 0, 24, 48, 2, 2, stoneMat, true, 'tile', 'stone', true, false);
  placeBlock(-24, 0, 0, 2, 2, 48, stoneMat, true, 'tile', 'stone', true, false);
  placeBlock(24, 0, 0, 2, 2, 48, stoneMat, true, 'tile', 'stone', true, false);

  // Corner watchtowers with true spruce log rings and integer deepslate tile roofs
  const corners = [
    [-21, -21],
    [21, -21],
    [-21, 21],
    [21, 21],
  ];
  for (const [cx, cz] of corners) {
    placeBlock(cx, 0, cz, 5, 4, 5, mossyMat, true, 'tile', 'stone');
    placeBlock(cx, 4, cz, 6, 1, 6, oakMat, true, 'tile', 'wood');
    placeBlock(cx - 2.5, 5, cz - 2.5, 1, 3, 1, spruceMats, true, 'tile', 'wood');
    placeBlock(cx + 2.5, 5, cz - 2.5, 1, 3, 1, spruceMats, true, 'tile', 'wood');
    placeBlock(cx - 2.5, 5, cz + 2.5, 1, 3, 1, spruceMats, true, 'tile', 'wood');
    placeBlock(cx + 2.5, 5, cz + 2.5, 1, 3, 1, spruceMats, true, 'tile', 'wood');
    placeBlock(cx, 8, cz, 6, 1, 6, deepslateMat, true, 'tile', 'stone');
  }

  // Center tactical citadel dais — sunken integer blocks keeping top surface flush at y = 0.95 with zero UV squash
  placeBlock(0, -0.4, 0, 6, 1, 6, deepslateMat, true, 'tile', 'stone');
  placeBlock(0, -0.05, 0, 2, 1, 2, emeraldMat, true, 'single', 'metal');

  // Symmetric tactical cover walls and barrel crates (exact integer sizes, single-face barrel UVs)
  placeBlock(-8, 0, -8, 4, 2, 1, cobbleMat, true, 'tile', 'cobble');
  placeBlock(8, 0, -8, 4, 2, 1, cobbleMat, true, 'tile', 'cobble');
  placeBlock(-8, 0, 8, 4, 2, 1, cobbleMat, true, 'tile', 'cobble');
  placeBlock(8, 0, 8, 4, 2, 1, cobbleMat, true, 'tile', 'cobble');

  placeBlock(-12, 0, 0, 2, 2, 6, stoneMat, true, 'tile', 'stone');
  placeBlock(12, 0, 0, 2, 2, 6, stoneMat, true, 'tile', 'stone');

  placeBlock(-4.5, 0, -14, 2, 2, 2, crateMats, true, 'single', 'wood');
  placeBlock(4.5, 0, -14, 2, 2, 2, crateMats, true, 'single', 'wood');
  placeBlock(-4.5, 0, 14, 2, 2, 2, crateMats, true, 'single', 'wood');
  placeBlock(4.5, 0, 14, 2, 2, 2, crateMats, true, 'single', 'wood');

  placeBlock(15, 0, -11, 2, 2, 2, crateMats, true, 'single', 'wood');
  placeBlock(-15, 0, -11, 2, 2, 2, crateMats, true, 'single', 'wood');
  placeBlock(15, 0, 11, 2, 2, 2, crateMats, true, 'single', 'wood');
  placeBlock(-15, 0, 11, 2, 2, 2, crateMats, true, 'single', 'wood');

  // Realistic multi-layered 3D bushy oak foliage (2 instanced draw calls across ALL trees & shrubs!)
  const windUniforms = { uWindTime: { value: 0 } };
  const outerLeafTex = createBushyLeafClusterTexture(0, maxAnisotropy);
  const innerLeafTex = createBushyLeafClusterTexture(1, maxAnisotropy);
  texs.push(outerLeafTex, innerLeafTex);

  const outerLeafMat = new THREE.MeshStandardMaterial({
    map: outerLeafTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.1,
    depthWrite: true,
  });
  attachLeafWindShader(outerLeafMat, windUniforms, 0.055);
  mats.push(outerLeafMat);

  const innerLeafMat = new THREE.MeshStandardMaterial({
    map: innerLeafTex,
    alphaTest: 0.44,
    side: THREE.DoubleSide,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.08,
    depthWrite: true,
  });
  attachLeafWindShader(innerLeafMat, windUniforms, 0.032);
  mats.push(innerLeafMat);

  const outerDepthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: outerLeafTex,
    alphaTest: 0.45,
  });
  const innerDepthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: innerLeafTex,
    alphaTest: 0.45,
  });
  mats.push(outerDepthMat, innerDepthMat);

  const outerClusterGeo = createBushyClusterGeometry(1.56);
  const innerClusterGeo = createBushyClusterGeometry(1.68);
  geos.push(outerClusterGeo, innerClusterGeo);

  interface FoliagePlacement {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rx: number;
    ry: number;
    rz: number;
    color: THREE.Color;
  }
  const innerPlacements: FoliagePlacement[] = [];
  const outerPlacements: FoliagePlacement[] = [];

  const pushTreeCrown = (tx: number, tz: number, seed: number) => {
    // Preserve exact ArenaCollider bounds for bullet raycasts & prop bounces (no boxy mesh!)
    colliders.push({
      minX: tx - 2,
      maxX: tx + 2,
      minY: 4,
      maxY: 6,
      minZ: tz - 2,
      maxZ: tz + 2,
      surface: 'leaves',
      walkSolid: false,
    });
    colliders.push({
      minX: tx - 1,
      maxX: tx + 1,
      minY: 6,
      maxY: 7,
      minZ: tz - 1,
      maxZ: tz + 1,
      surface: 'leaves',
      walkSolid: false,
    });

    // Subtle wooden branch stubs branching beneath the canopy for grounded botanical structure
    const branchGeo = new THREE.BoxGeometry(0.28, 0.28, 1.35);
    geos.push(branchGeo);
    for (let bi = 0; bi < 4; bi++) {
      const ba = bi * (Math.PI * 0.5) + 0.42;
      const br = new THREE.Mesh(branchGeo, spruceSideMat);
      br.position.set(
        tx + Math.cos(ba) * 0.72,
        3.95 + (bi % 2) * 0.24,
        tz + Math.sin(ba) * 0.72,
      );
      br.rotation.set(-0.42 * Math.sin(ba), -ba + Math.PI * 0.5, 0.42 * Math.cos(ba), 'YXZ');
      br.castShadow = true;
      br.receiveShadow = true;
      group.add(br);
    }

    // Lower main crown (4x2x4 cells, rounded organically by pulling corner clusters inward/down slightly)
    let idx = 0;
    for (let iy = 0; iy < 2; iy++) {
      for (let ix = 0; ix < 4; ix++) {
        for (let iz = 0; iz < 4; iz++) {
          idx += 1;
          const ox = ix - 1.5;
          const oz = iz - 1.5;
          const rDist = Math.hypot(ox, oz);
          const isOuterCorner = rDist > 1.95;
          const isOuterEdge = Math.abs(ox) > 1.0 || Math.abs(oz) > 1.0;

          const h1 = hash2(idx * 3, seed, 19);
          const h2 = hash2(idx * 5, seed + 7, 43);
          const h3 = hash2(idx * 7, seed + 13, 67);
          const h4 = hash2(idx * 11, seed + 19, 89);

          const pullIn = isOuterCorner ? 0.86 : 1.0;
          const cx = tx + ox * pullIn + (h1 - 0.5) * 0.42;
          const cy = 4.5 + iy * 0.96 + (h2 - 0.5) * 0.34 - (isOuterCorner && iy === 0 ? 0.16 : 0);
          const cz = tz + oz * pullIn + (h3 - 0.5) * 0.42;

          // Dense deep emerald core cluster (AO darker inside and lower)
          const innerShade = 0.4 + iy * 0.1 + Math.min(0.1, rDist * 0.05);
          innerPlacements.push({
            x: cx,
            y: cy,
            z: cz,
            sx: 0.96 + h1 * 0.28,
            sy: 0.92 + h2 * 0.24,
            sz: 0.96 + h3 * 0.28,
            rx: (h1 - 0.5) * 0.85,
            ry: h2 * Math.PI * 2,
            rz: (h3 - 0.5) * 0.85,
            color: new THREE.Color().setRGB(
              Math.min(0.58, innerShade * (0.72 + h4 * 0.12)),
              Math.min(0.7, innerShade * (0.94 + h1 * 0.12)),
              Math.min(0.46, innerShade * (0.62 + h3 * 0.08)),
            ),
          });

          // Lush billowing outer frond clusters breaking organically past the blocky silhouette
          if (isOuterEdge || iy === 1) {
            const outDir = rDist > 0.05 ? 1 / rDist : 0;
            const outPush = isOuterCorner ? 0.18 : 0.32 + h4 * 0.2;
            const lightFactor = 0.52 + iy * 0.12 + Math.min(0.1, rDist * 0.04);
            outerPlacements.push({
              x: cx + ox * outDir * outPush,
              y: cy + (iy === 1 ? 0.16 + h2 * 0.22 : -0.14 + (h1 - 0.5) * 0.22),
              z: cz + oz * outDir * outPush,
              sx: 0.88 + h2 * 0.34,
              sy: 0.86 + h3 * 0.3,
              sz: 0.88 + h4 * 0.34,
              rx: (h3 - 0.5) * 1.15,
              ry: h4 * Math.PI * 2,
              rz: (h1 - 0.5) * 1.15,
              color: new THREE.Color().setRGB(
                Math.min(0.72, lightFactor * (0.84 + h2 * 0.14)),
                Math.min(0.84, lightFactor * (1.02 + h1 * 0.12)),
                Math.min(0.54, lightFactor * (0.68 + h3 * 0.1)),
              ),
            });
          }
        }
      }
    }

    // Upper sunlit rounded crown (2x1x2 + rounded peak tuft)
    for (let ix = 0; ix < 2; ix++) {
      for (let iz = 0; iz < 2; iz++) {
        idx += 1;
        const ox = (ix - 0.5) * 1.05;
        const oz = (iz - 0.5) * 1.05;
        const h1 = hash2(idx * 3, seed + 29, 101);
        const h2 = hash2(idx * 5, seed + 31, 127);
        const h3 = hash2(idx * 7, seed + 37, 149);
        const cx = tx + ox + (h1 - 0.5) * 0.28;
        const cy = 6.38 + (h2 - 0.5) * 0.22;
        const cz = tz + oz + (h3 - 0.5) * 0.28;

        innerPlacements.push({
          x: cx,
          y: cy,
          z: cz,
          sx: 0.94 + h1 * 0.22,
          sy: 0.88 + h2 * 0.22,
          sz: 0.94 + h3 * 0.22,
          rx: (h2 - 0.5) * 0.7,
          ry: h1 * Math.PI * 2,
          rz: (h3 - 0.5) * 0.7,
          color: new THREE.Color().setRGB(0.5 + h1 * 0.08, 0.66 + h2 * 0.08, 0.4 + h3 * 0.06),
        });
        outerPlacements.push({
          x: cx + ox * 0.28,
          y: cy + 0.28 + h2 * 0.18,
          z: cz + oz * 0.28,
          sx: 0.92 + h3 * 0.28,
          sy: 0.88 + h1 * 0.26,
          sz: 0.92 + h2 * 0.28,
          rx: (h1 - 0.5) * 1.0,
          ry: h3 * Math.PI * 2,
          rz: (h2 - 0.5) * 1.0,
          color: new THREE.Color().setRGB(0.62 + h2 * 0.08, 0.78 + h1 * 0.08, 0.46 + h3 * 0.06),
        });
      }
    }
    // Crown apex tuft
    outerPlacements.push({
      x: tx,
      y: 7.02,
      z: tz,
      sx: 1.08,
      sy: 0.92,
      sz: 1.08,
      rx: 0.18,
      ry: seed * 1.13,
      rz: -0.14,
      color: new THREE.Color(0.66, 0.82, 0.48),
    });
  };

  const pushBushShrub = (sx: number, sz: number, seed: number) => {
    colliders.push({
      minX: sx - 0.5,
      maxX: sx + 0.5,
      minY: 0,
      maxY: 2,
      minZ: sz - 0.5,
      maxZ: sz + 0.5,
      surface: 'leaves',
      walkSolid: false,
    });
    // Short hidden woody shrub stem
    const stemGeo = new THREE.BoxGeometry(0.24, 1.1, 0.24);
    geos.push(stemGeo);
    const stem = new THREE.Mesh(stemGeo, spruceSideMat);
    stem.position.set(sx, 0.55, sz);
    stem.castShadow = true;
    group.add(stem);

    for (let i = 0; i < 6; i++) {
      const h1 = hash2(i * 5, seed, 211);
      const h2 = hash2(i * 7, seed + 11, 229);
      const h3 = hash2(i * 11, seed + 23, 251);
      const ang = (i / 6) * Math.PI * 2 + h1 * 0.5;
      const tier = i < 3 ? 0 : 1;
      const rad = tier === 0 ? 0.26 + h2 * 0.16 : 0.16 + h2 * 0.14;
      const cx = sx + Math.cos(ang) * rad;
      const cy = 0.62 + tier * 0.72 + (h3 - 0.5) * 0.2;
      const cz = sz + Math.sin(ang) * rad;
      const scale = (tier === 0 ? 0.66 : 0.58) + h1 * 0.18;

      innerPlacements.push({
        x: cx,
        y: cy,
        z: cz,
        sx: scale,
        sy: scale * 0.94,
        sz: scale,
        rx: (h1 - 0.5) * 0.9,
        ry: h2 * Math.PI * 2,
        rz: (h3 - 0.5) * 0.9,
        color: new THREE.Color().setRGB(
          0.42 + tier * 0.08 + h2 * 0.06,
          0.56 + tier * 0.1 + h1 * 0.08,
          0.34 + tier * 0.06 + h3 * 0.05,
        ),
      });
      outerPlacements.push({
        x: cx + Math.cos(ang) * 0.16,
        y: cy + 0.08 + (h2 - 0.5) * 0.12,
        z: cz + Math.sin(ang) * 0.16,
        sx: scale * 1.06,
        sy: scale * 0.98,
        sz: scale * 1.06,
        rx: (h3 - 0.5) * 1.15,
        ry: h1 * Math.PI * 2,
        rz: (h2 - 0.5) * 1.15,
        color: new THREE.Color().setRGB(
          0.56 + tier * 0.08 + h1 * 0.08,
          0.7 + tier * 0.1 + h2 * 0.08,
          0.42 + tier * 0.06 + h3 * 0.06,
        ),
      });
    }
    outerPlacements.push({
      x: sx,
      y: 1.72,
      z: sz,
      sx: 0.62,
      sy: 0.54,
      sz: 0.62,
      rx: 0.2,
      ry: seed * 0.91,
      rz: -0.16,
      color: new THREE.Color(0.64, 0.8, 0.46),
    });
  };

  const trees = [
    [-16.5, -16.5],
    [16.5, -16.5],
    [-16.5, 16.5],
    [16.5, 16.5],
  ];
  trees.forEach(([tx, tz], ti) => {
    placeBlock(tx, 0, tz, 1, 4, 1, spruceMats, true, 'tile', 'wood');
    pushTreeCrown(tx, tz, 11 + ti * 37);
  });
  // Low tactical bushy oak shrubs near side lanes (eye-level foliage impacts!)
  pushBushShrub(-13.5, -4.5, 173);
  pushBushShrub(13.5, -4.5, 241);

  const buildInstancedLeaves = (
    geo: THREE.BufferGeometry,
    mat: THREE.MeshStandardMaterial,
    depthMat: THREE.MeshDepthMaterial,
    placements: FoliagePlacement[],
  ) => {
    const inst = new THREE.InstancedMesh(geo, mat, placements.length);
    inst.customDepthMaterial = depthMat;
    inst.castShadow = true;
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.rx, p.ry, p.rz, 'YXZ');
      dummy.scale.set(p.sx, p.sy, p.sz);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, p.color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
    return inst;
  };

  buildInstancedLeaves(innerClusterGeo, innerLeafMat, innerDepthMat, innerPlacements);
  buildInstancedLeaves(outerClusterGeo, outerLeafMat, outerDepthMat, outerPlacements);

  return {
    group,
    colliders,
    update: (timeSec: number) => {
      windUniforms.uWindTime.value = timeSec;
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
