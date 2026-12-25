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
  type MinecraftHumanoidRig,
  createMinecraftHumanoid,
  createPlayerSkinTexture,
} from './minecraftHumanoid';
import {
  type EquippedArmorGear,
  attachArmorToHumanoid,
  getArmorVestSpec,
  pickBotArmorPreset,
} from './armorModel';
import { ensureRealTexLoaded, tryDrawRealTex } from './mcRealTextures';
import { createArenaNatureLayer } from './arenaFoliage';
import { HollowBoxBatchBuilder, HollowVoxelGridBuilder } from './voxelMeshBuilder';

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
  renderer.toneMappingExposure = 1.04;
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
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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
  | 'hay_block_top'
  | 'stone'
  | 'moss_block'
  | 'andesite'
  | 'spruce_planks'
  | 'birch_log'
  | 'birch_log_top'
  | 'birch_leaves'
  | 'spruce_leaves';

const REAL_BLOCK_TEX_KEY: Partial<Record<BlockTexKind, string>> = {
  stone_bricks: 'stone_bricks',
  mossy_bricks: 'mossy_stone_bricks',
  cobblestone: 'cobblestone',
  oak_planks: 'oak_planks',
  spruce_planks: 'spruce_planks',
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
  stone: 'stone',
  moss_block: 'moss_block',
  andesite: 'andesite',
  birch_log: 'birch_log',
  birch_log_top: 'birch_log_top',
  birch_leaves: 'birch_leaves',
  spruce_leaves: 'spruce_leaves',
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
      } else if (kind === 'stone') {
        const band = hash2(Math.floor(x / 3), Math.floor(y / 2), 43);
        const v = Math.round(112 + band * 24 + h * 16);
        put(x, y, `rgb(${v},${v},${v + 2})`);
      } else if (kind === 'andesite') {
        const fleck = hash2(x, y, 109);
        const v = fleck > 0.8 ? Math.round(166 + h * 16) : fleck < 0.22 ? Math.round(98 + h * 14) : Math.round(130 + h * 18);
        put(x, y, `rgb(${v},${v},${v + 2})`);
      } else if (kind === 'moss_block') {
        const tuft = hash2(Math.floor(x / 2), Math.floor(y / 2), 151);
        put(x, y, tuft > 0.72 || h > 0.82 ? '#6d9132' : tuft < 0.24 ? '#425e22' : h > 0.45 ? '#597a2c' : '#4d6c26');
      } else if (kind === 'spruce_planks') {
        const seam = y % 4 === 0;
        const joint = (x + Math.floor(y / 4) * 6) % 12 === 0;
        const tone = seam || joint ? 0.65 : 0.9 + h * 0.16;
        put(x, y, `rgb(${Math.round(118 * tone)},${Math.round(86 * tone)},${Math.round(52 * tone)})`);
      } else if (kind === 'birch_log') {
        const spot = hash2(Math.floor(x / 3), y, 193);
        const wideSpot = hash2(Math.floor(x / 4), Math.floor(y / 2), 211);
        if ((spot > 0.86 && x > 0 && x < 15) || (wideSpot > 0.92 && y % 3 === 0)) {
          put(x, y, '#3f3d38');
        } else if (spot < 0.14) {
          put(x, y, '#c2beb2');
        } else {
          put(x, y, h > 0.5 ? '#e8e4da' : '#dcd7cc');
        }
      } else if (kind === 'birch_log_top') {
        const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
        if (d > 6.5) put(x, y, h > 0.6 ? '#5e5b52' : '#d6d1c6');
        else if (d > 4.5) put(x, y, h > 0.5 ? '#d9c49c' : '#c9b48d');
        else put(x, y, h > 0.5 ? '#e3d0ab' : '#ceb992');
      } else if (kind === 'birch_leaves') {
        if (h > 0.22) {
          put(x, y, h > 0.72 ? '#7ea84c' : h > 0.45 ? '#6b943c' : '#577c2d');
        }
      } else if (kind === 'spruce_leaves') {
        if (h > 0.18) {
          put(x, y, h > 0.72 ? '#4d7c47' : h > 0.42 ? '#3d6838' : '#2e512b');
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
  gear: Partial<EquippedArmorGear> = {},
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

  // Mount selected primary weapon diagonally slung across the player's back (proportional to held weapon size relative to torso)
  const isAwp = weaponId === 'awp';
  const isM870 = weaponId === 'm870';
  const WEAPON_SCALE_MULTIPLIER = isAwp ? 7.8 : isM870 ? 8.4 : 9.2;
  const baseMountZ = isAwp ? 3.43 : isM870 ? 3.36 : 3.30;
  const weaponMount = new THREE.Group();
  weaponMount.rotation.order = 'ZYX';
  const baseMountPos = isAwp
    ? new THREE.Vector3(0.95, -5.70, baseMountZ)
    : isM870
      ? new THREE.Vector3(1.18, -5.78, baseMountZ)
      : new THREE.Vector3(1.35, -5.85, baseMountZ);
  const baseMountRot = new THREE.Vector3(0, -Math.PI / 2, isAwp ? 0.88 : isM870 ? 0.85 : 0.82);
  weaponMount.position.copy(baseMountPos);
  weaponMount.rotation.set(baseMountRot.x, baseMountRot.y, baseMountRot.z);
  humanoid.body.add(weaponMount);

  // Attach exact Bedrock armor vest (plus arm shoulder pads) and tactical helmet with zero offset;
  // only hide hat layer or push back-slung weapon out once real assets finish mounting.
  const armorHandle = attachArmorToHumanoid(humanoid, gear, {
    castShadow: true,
    receiveShadow: false,
    onMounted: (slot, id) => {
      if (slot === 'armor') {
        const vestOffset = getArmorVestSpec(id as EquippedArmorGear['armor']).backWeaponOffsetZ ?? 0;
        baseMountPos.z = baseMountZ + vestOffset;
        weaponMount.position.z = baseMountPos.z;
      }
    },
  });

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
        isAwp ? -1.88 : isM870 ? -1.59 : -1.99,
        isAwp ? -10.99 : isM870 ? -12.36 : -11.74,
        isAwp ? 10.10 : isM870 ? 5.43 : 7.40,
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
    armorHandle.dispose();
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
  humanoid: MinecraftHumanoidRig;
  scaleMultiplier: number;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  arm: THREE.Group;
  bodyMeshes: THREE.Mesh[];
  dispose: () => void;
}

export function createEnemyBot(
  variant: 'raider' | 'heavy' = 'raider',
  gearOverride?: Partial<EquippedArmorGear>,
  armorSeed = 0,
): EnemyBotRig {
  const group = new THREE.Group();
  const scaleMultiplier = variant === 'heavy' ? 1.12 : 1.0;
  const skinTex = createPlayerSkinTexture(getSkinSpec('terrorist'));
  const humanoid = createMinecraftHumanoid(skinTex, {
    castShadow: true,
    receiveShadow: true,
    scaleMultiplier,
  });

  // Equip bots with the exact provided Bedrock armor & helmet models matched directly to their body/head/arms
  const botGear: EquippedArmorGear = {
    ...pickBotArmorPreset(variant, armorSeed),
    ...(gearOverride ?? {}),
  };
  const armorHandle = attachArmorToHumanoid(humanoid, botGear, {
    castShadow: false,
    receiveShadow: false,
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
    humanoid,
    scaleMultiplier,
    leftLeg: humanoid.leftLeg,
    rightLeg: humanoid.rightLeg,
    arm: humanoid.rightArm,
    bodyMeshes: humanoid.bodyMeshes,
    dispose: () => {
      disposed = true;
      armorHandle.dispose();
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
  gear: Partial<EquippedArmorGear> = { armor: 'ala_spc', helmet: 'ocf_gpnvg18' },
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

  const armorHandle = attachArmorToHumanoid(humanoid, gear, {
    castShadow: true,
    receiveShadow: false,
  });

  const isAwp = weaponId === 'awp';
  const isM870 = weaponId === 'm870';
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
  weaponSocket.position.set(isAwp ? -0.45 : isM870 ? -0.52 : -0.6, -1.0, isAwp ? -0.8 : isM870 ? -0.6 : -0.5);
  humanoid.rightItem.add(weaponSocket);

  let disposed = false;
  let loadedWeapon: Ak47Rig | null = null;
  void loadWeaponRig(weaponId, {
    showHands: false,
    scaleMultiplier: isAwp ? 7.6 : isM870 ? 7.9 : 8.2,
    castShadow: true,
    receiveShadow: false,
  })
    .then((rig) => {
      if (disposed) {
        rig.dispose();
        return;
      }
      rig.root.position.set(
        isAwp ? -1.45 : isM870 ? -1.50 : -1.54,
        isAwp ? -10.8 : isM870 ? -11.63 : -11.3,
        isAwp ? 4.4 : isM870 ? 5.11 : 3.3,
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
    armorHandle.dispose();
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

export interface RagdollVisualRig {
  group: THREE.Group;
  humanoid: MinecraftHumanoidRig;
  scaleMultiplier: number;
  dispose: () => void;
}

export function createDuelRagdollRig(
  wardrobe: WardrobeConfig,
  weaponId: PrimaryWeaponId = 'ak47',
  gear: Partial<EquippedArmorGear> = { armor: 'ala_spc', helmet: 'ocf_gpnvg18' },
  pose: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    crouch: boolean;
  },
): RagdollVisualRig {
  const group = new THREE.Group();
  const scaleMultiplier = 1.0;
  const skinTex = createPlayerSkinTexture(getSkinSpec(wardrobe.skin));
  const humanoid = createMinecraftHumanoid(skinTex, {
    castShadow: true,
    receiveShadow: true,
    scaleMultiplier,
  });

  humanoid.root.rotation.y = Math.PI;
  group.add(humanoid.root);

  const armorHandle = attachArmorToHumanoid(humanoid, gear, {
    castShadow: true,
    receiveShadow: false,
  });

  const crouchBlend = pose.crouch ? 1 : 0;
  const clampedPitch = THREE.MathUtils.clamp(pose.pitch, -0.85, 0.85);
  const baseRightArmX = Math.PI / 2 - 0.08;
  const baseLeftArmX = Math.PI / 2 - 0.16;

  humanoid.waist.position.y = 12 - crouchBlend * 3.4;
  humanoid.waist.rotation.x = crouchBlend * 0.38;
  humanoid.leftLeg.position.y = 12 - crouchBlend * 1.6;
  humanoid.rightLeg.position.y = 12 - crouchBlend * 1.6;
  humanoid.head.rotation.order = 'YXZ';
  humanoid.head.rotation.x = -clampedPitch * 0.85;
  humanoid.rightArm.rotation.order = 'YXZ';
  humanoid.leftArm.rotation.order = 'YXZ';
  humanoid.rightArm.rotation.set(baseRightArmX - clampedPitch * 0.75, 0.12, 0);
  humanoid.leftArm.rotation.set(baseLeftArmX - clampedPitch * 0.75, -0.58, 0);

  group.position.set(pose.x, pose.y, pose.z);
  group.rotation.y = pose.yaw + Math.PI;

  const isAwp = weaponId === 'awp';
  const isM870 = weaponId === 'm870';
  const weaponSocket = new THREE.Group();
  weaponSocket.rotation.order = 'XYZ';
  weaponSocket.rotation.set(-baseRightArmX, -0.12, 0);
  weaponSocket.position.set(isAwp ? -0.45 : isM870 ? -0.52 : -0.6, -1.0, isAwp ? -0.8 : isM870 ? -0.6 : -0.5);
  humanoid.rightItem.add(weaponSocket);

  let disposed = false;
  let loadedWeapon: Ak47Rig | null = null;
  void loadWeaponRig(weaponId, {
    showHands: false,
    scaleMultiplier: isAwp ? 7.6 : isM870 ? 7.9 : 8.2,
    castShadow: true,
    receiveShadow: false,
  })
    .then((rig) => {
      if (disposed) {
        rig.dispose();
        return;
      }
      rig.root.position.set(
        isAwp ? -1.45 : isM870 ? -1.50 : -1.54,
        isAwp ? -10.8 : isM870 ? -11.63 : -11.3,
        isAwp ? 4.4 : isM870 ? 5.11 : 3.3,
      );
      loadedWeapon = rig;
      weaponSocket.add(rig.root);
    })
    .catch(() => {
      // Ignore asset load failure gracefully
    });

  return {
    group,
    humanoid,
    scaleMultiplier,
    dispose: () => {
      disposed = true;
      armorHandle.dispose();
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

// Snap canvas alpha strictly to 0 or 255 so NearestFilter + alphaTest has zero pale/dark fringe pixels.
function snapBinaryLeafAlpha(canvas: HTMLCanvasElement, threshold = 110) {
  const ctx = canvas.getContext('2d')!;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] >= threshold) {
      d[i + 3] = 255;
    } else {
      d[i] = 0;
      d[i + 1] = 0;
      d[i + 2] = 0;
      d[i + 3] = 0;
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
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  const seedBase = variant === 0 ? 131 : 277;
  const isDenseCore = variant === 1;

  if (isDenseCore) {
    // Rich solid deep oak-green base so core canopy blocks have zero bright sky holes
    ctx.fillStyle = '#245412';
    ctx.fillRect(0, 0, size, size);
  } else {
    // Fine branching woody oak twigs fanning out underneath the outer frond cluster
    const twigCount = 6;
    ctx.lineCap = 'round';
    for (let i = 0; i < twigCount; i++) {
      const a = (i / twigCount) * Math.PI * 2 + (hash2(i, 3, seedBase) - 0.5) * 0.45;
      const len = size * 0.3 * (0.8 + hash2(i, 9, seedBase) * 0.35);
      ctx.strokeStyle = i % 2 === 0 ? '#4a321a' : '#593d20';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 2, cy + Math.sin(a) * 2);
      ctx.quadraticCurveTo(
        cx + Math.cos(a + 0.16) * len * 0.52,
        cy + Math.sin(a + 0.16) * len * 0.52,
        cx + Math.cos(a) * len,
        cy + Math.sin(a) * len,
      );
      ctx.stroke();
    }
  }

  // Layer 1: deeper shaded interior oak leaves
  const innerCount = isDenseCore ? 26 : 14;
  for (let i = 0; i < innerCount; i++) {
    const angle =
      (i / innerCount) * Math.PI * 2 + (hash2(i, 17, seedBase) - 0.5) * 0.55;
    const r = size * (isDenseCore ? hash2(i, 23, seedBase) * 0.42 : 0.04 + hash2(i, 23, seedBase) * 0.16);
    const lx = cx + Math.cos(angle) * r;
    const ly = cy + Math.sin(angle) * r;
    const leafLen = size * (isDenseCore ? 0.32 : 0.27) * (0.84 + hash2(i, 31, seedBase) * 0.3);
    const leafW = leafLen * (0.64 + hash2(i, 41, seedBase) * 0.14);
    const toneShift = (isDenseCore ? -0.55 : -0.35) + (hash2(i, 47, seedBase) - 0.5) * 0.36;
    drawOakLeafShape(ctx, lx, ly, leafLen, leafW, angle + Math.PI * 0.5, toneShift, false);
  }

  // Layer 2: lush mid-canopy oak foliage ring
  const midCount = isDenseCore ? 22 : 16;
  for (let i = 0; i < midCount; i++) {
    const angle =
      ((i + 0.37) / midCount) * Math.PI * 2 + (hash2(i, 53, seedBase) - 0.5) * 0.4;
    const r = size * (isDenseCore ? 0.16 + hash2(i, 59, seedBase) * 0.32 : 0.17 + hash2(i, 59, seedBase) * 0.16);
    const lx = cx + Math.cos(angle) * r;
    const ly = cy + Math.sin(angle) * r;
    const leafLen = size * (0.24 + hash2(i, 61, seedBase) * 0.08);
    const leafW = leafLen * (0.6 + hash2(i, 67, seedBase) * 0.16);
    const toneShift = (isDenseCore ? -0.15 : 0.08) + (hash2(i, 71, seedBase) - 0.5) * 0.38;
    drawOakLeafShape(ctx, lx, ly, leafLen, leafW, angle + Math.PI * 0.5, toneShift, i % 7 === 0);
  }

  // Layer 3: protruding sunlit outer sprigs
  const outerCount = isDenseCore ? 14 : 13;
  for (let i = 0; i < outerCount; i++) {
    const angle =
      ((i + 0.15) / outerCount) * Math.PI * 2 + (hash2(i, 79, seedBase) - 0.5) * 0.35;
    const r = size * (isDenseCore ? 0.28 + hash2(i, 83, seedBase) * 0.18 : 0.24 + hash2(i, 83, seedBase) * 0.11);
    const lx = cx + Math.cos(angle) * r;
    const ly = cy + Math.sin(angle) * r;
    const leafLen = size * (0.19 + hash2(i, 89, seedBase) * 0.06);
    const leafW = leafLen * (0.58 + hash2(i, 97, seedBase) * 0.14);
    const toneShift = (isDenseCore ? 0.15 : 0.38) + (hash2(i, 101, seedBase) - 0.5) * 0.34;
    drawOakLeafShape(ctx, lx, ly, leafLen, leafW, angle + Math.PI * 0.5, toneShift, i % 5 === 0);
  }

  if (!isDenseCore) {
    snapBinaryLeafAlpha(canvas, 110);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = maxAnisotropy;
  tex.wrapS = isDenseCore ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = isDenseCore ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createMinecraftLeafTexture(variant = 0): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  if (variant === 0) {
    drawOakLeafShape(ctx, 16, 26, 22, 16, 0, 0.2, false);
  } else if (variant === 1) {
    drawOakLeafShape(ctx, 12, 24, 21, 13.5, 0.34, 0.0, false);
  } else {
    drawOakLeafShape(ctx, 16, 25, 20, 15, -0.14, 0.36, true);
  }
  snapBinaryLeafAlpha(canvas, 110);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export const ARENA_HALF = 40;

export interface ArenaBuild {
  group: THREE.Group;
  colliders: ArenaCollider[];
  update?: (timeSec: number, playerFootPos?: THREE.Vector3) => void;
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
  const rawStoneMat = loadMat('stone', 0.92, 0.03);
  const andesiteMat = loadMat('andesite', 0.9, 0.04);
  const mossBlockMat = loadMat('moss_block', 0.96, 0.01);
  const oakMat = loadMat('oak_planks', 0.84, 0.02);
  const sprucePlanksMat = loadMat('spruce_planks', 0.86, 0.02);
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
  const haySideMat = loadMat('hay_block_side', 0.94, 0.01);
  const hayTopMat = loadMat('hay_block_top', 0.94, 0.01);
  const hayMats: THREE.Material[] = [
    haySideMat,
    haySideMat,
    hayTopMat,
    hayTopMat,
    haySideMat,
    haySideMat,
  ];
  const deepslateMat = loadMat('deepslate_tiles', 0.72, 0.14);

  // Build static arena architecture as hollow Minecraft-style shells (only exposed exterior faces
  // are generated; interior shared faces, overlapping corner faces, and floor-resting bottom faces
  // are completely culled and merged per material into minimal draw calls).
  const voxelGrid = new HollowVoxelGridBuilder({ cullFloorY: 0 });
  const boxBatch = new HollowBoxBatchBuilder({ cullFloorY: 0 });
  const foliageExcludeZones: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [];

  const registerCollider = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    surface: BlockSurfaceKind = 'stone',
    walkSolid = true,
  ) => {
    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: Math.max(0, y),
      maxY: y + h,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      surface,
      walkSolid,
    });
  };

  const addRegionCollider = (
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
    surface: BlockSurfaceKind = 'stone',
    walkSolid = true,
  ) => {
    if (maxX <= minX || maxY <= minY || maxZ <= minZ) return;
    colliders.push({
      minX,
      maxX,
      minY: Math.max(0, minY),
      maxY,
      minZ,
      maxZ,
      surface,
      walkSolid,
    });
  };

  const placeVoxelRegion = (
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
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
  };

  const placeVoxelBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material | THREE.Material[],
    surface: BlockSurfaceKind = 'stone',
    castShadow = true,
  ) => {
    placeVoxelRegion(
      x - w / 2,
      y,
      z - d / 2,
      x + w / 2,
      y + h,
      z + d / 2,
      mat,
      surface,
      castShadow,
      true,
    );
  };

  const placeHollowBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material | THREE.Material[],
    uvMode: 'tile' | 'single' = 'tile',
    surface: BlockSurfaceKind = 'stone',
    castShadow = true,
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
      uvMode,
      castShadow,
      receiveShadow: true,
      skipFaces,
    });
    registerCollider(x, y, z, w, h, d, surface, true);
  };

  // Helper to build a single straight wall with crisp doorway/window cutouts (real colliders match holes)
  const buildWallWithOpenings = (
    axis: 'x' | 'z',
    fixedCoord: number,
    start: number,
    end: number,
    height: number,
    baseMat: THREE.Material | THREE.Material[],
    wallMat: THREE.Material | THREE.Material[],
    surface: BlockSurfaceKind,
    openings: Array<{ from: number; to: number; minY: number; maxY: number }>,
  ) => {
    const placeCell = (u: number, y: number, m: THREE.Material | THREE.Material[]) => {
      if (axis === 'x') {
        voxelGrid.setVoxel(u, y, fixedCoord, m, { opaque: true, castShadow: true, receiveShadow: true });
      } else {
        voxelGrid.setVoxel(fixedCoord, y, u, m, { opaque: true, castShadow: true, receiveShadow: true });
      }
    };

    const isOpen = (u: number, y: number) =>
      openings.some((o) => u >= o.from && u < o.to && y >= o.minY && y < o.maxY);

    for (let u = start; u < end; u++) {
      let runStart = -1;
      for (let y = 0; y <= height; y++) {
        const solid = y < height && !isOpen(u, y);
        if (solid) {
          placeCell(u, y, y === 0 ? baseMat : wallMat);
          if (runStart === -1) runStart = y;
        } else if (runStart !== -1) {
          // Merge contiguous vertical run into one tight collider
          if (axis === 'x') {
            addRegionCollider(u, runStart, fixedCoord, u + 1, y, fixedCoord + 1, surface, true);
          } else {
            addRegionCollider(fixedCoord, runStart, u, fixedCoord + 1, y, u + 1, surface, true);
          }
          runStart = -1;
        }
      }
    }
  };

  // Helper for classic pitched gable roof (along X or Z axis)
  const buildGableRoof = (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    baseY: number,
    ridgeAxis: 'x' | 'z',
    roofMat: THREE.Material,
    gableMat: THREE.Material,
    gableSurface: BlockSurfaceKind,
  ) => {
    const span = ridgeAxis === 'x' ? maxZ - minZ : maxX - minX;
    const layers = Math.ceil(span / 2);
    for (let step = 0; step < layers; step++) {
      const y = baseY + step;
      if (ridgeAxis === 'x') {
        const z0 = minZ + step;
        const z1 = maxZ - step;
        if (z1 <= z0) break;
        // Overhang roof shell
        placeVoxelRegion(minX - 1, y, z0 - (step === 0 ? 1 : 0), maxX + 1, y + 1, z0 + 1, roofMat, 'stone', true, false);
        placeVoxelRegion(minX - 1, y, z1 - 1, maxX + 1, y + 1, z1 + (step === 0 ? 1 : 0), roofMat, 'stone', true, false);
        if (step > 0 && z1 - z0 > 2) {
          // Solid gable triangle end caps
          placeVoxelRegion(minX, y, z0 + 1, minX + 1, y + 1, z1 - 1, gableMat, gableSurface, true, false);
          placeVoxelRegion(maxX - 1, y, z0 + 1, maxX, y + 1, z1 - 1, gableMat, gableSurface, true, false);
        }
        // Top cap at ridge
        if (z1 - z0 <= 2) {
          placeVoxelRegion(minX - 1, y, z0, maxX + 1, y + 1, z1, roofMat, 'stone', true, false);
        }
      } else {
        const x0 = minX + step;
        const x1 = maxX - step;
        if (x1 <= x0) break;
        placeVoxelRegion(x0 - (step === 0 ? 1 : 0), y, minZ - 1, x0 + 1, y + 1, maxZ + 1, roofMat, 'stone', true, false);
        placeVoxelRegion(x1 - 1, y, minZ - 1, x1 + (step === 0 ? 1 : 0), y + 1, maxZ + 1, roofMat, 'stone', true, false);
        if (step > 0 && x1 - x0 > 2) {
          placeVoxelRegion(x0 + 1, y, minZ, x1 - 1, y + 1, minZ + 1, gableMat, gableSurface, true, false);
          placeVoxelRegion(x0 + 1, y, maxZ - 1, x1 - 1, y + 1, maxZ, gableMat, gableSurface, true, false);
        }
        if (x1 - x0 <= 2) {
          placeVoxelRegion(x0, y, minZ - 1, x1, y + 1, maxZ + 1, roofMat, 'stone', true, false);
        }
      }
    }
    // Single overhead roof collider so players can walk smoothly underneath
    addRegionCollider(minX, baseY, minZ, maxX, baseY + layers, maxZ, 'stone', true);
  };

  // Helper to build organic hollow mossy boulders from Stone, Moss Block, and Andesite
  const buildMossyBoulder = (
    cx: number,
    cz: number,
    rx: number,
    rz: number,
    maxH: number,
    seed: number,
  ) => {
    foliageExcludeZones.push({
      minX: cx - rx - 0.6,
      maxX: cx + rx + 0.6,
      minZ: cz - rz - 0.6,
      maxZ: cz + rz + 0.6,
    });
    for (let dx = -rx; dx <= rx; dx++) {
      for (let dz = -rz; dz <= rz; dz++) {
        const nx = dx / Math.max(1, rx + 0.35);
        const nz = dz / Math.max(1, rz + 0.35);
        const distSq = nx * nx + nz * nz;
        const jitter = (hash2(cx + dx, cz + dz, seed) - 0.5) * 0.42;
        const score = 1 - distSq + jitter;
        if (score <= 0.14) continue;
        const colH = Math.max(1, Math.min(maxH, Math.ceil(score * maxH)));
        for (let y = 0; y < colH; y++) {
          const mHash = hash2(cx + dx, cz + dz + y * 11, seed + 37);
          let mat: THREE.Material;
          if (y === colH - 1 && mHash > 0.36) {
            mat = mossBlockMat;
          } else if (mHash > 0.78 && y > 0) {
            mat = mossBlockMat;
          } else if (mHash > 0.42) {
            mat = andesiteMat;
          } else {
            mat = rawStoneMat;
          }
          voxelGrid.setVoxel(cx + dx, y, cz + dz, mat, {
            opaque: true,
            castShadow: true,
            receiveShadow: true,
          });
        }
        addRegionCollider(cx + dx, 0, cz + dz, cx + dx + 1, colH, cz + dz + 1, 'stone', true);
      }
    }
  };

  // ────────── 1. EXPANDED 80×80 PERIMETER WALLS & CORNER WATCHTOWERS ──────────
  placeVoxelRegion(-ARENA_HALF, 0, -ARENA_HALF, ARENA_HALF, 2, -ARENA_HALF + 2, stoneMat, 'stone', false);
  placeVoxelRegion(-ARENA_HALF, 0, ARENA_HALF - 2, ARENA_HALF, 2, ARENA_HALF, stoneMat, 'stone', false);
  placeVoxelRegion(-ARENA_HALF, 0, -ARENA_HALF, -ARENA_HALF + 2, 2, ARENA_HALF, stoneMat, 'stone', false);
  placeVoxelRegion(ARENA_HALF - 2, 0, -ARENA_HALF, ARENA_HALF, 2, ARENA_HALF, stoneMat, 'stone', false);

  const corners = [
    [-34, -34],
    [34, -34],
    [-34, 34],
    [34, 34],
  ];
  for (const [cx, cz] of corners) {
    placeHollowBox(cx, 0, cz, 5, 4, 5, mossyMat, 'tile', 'stone', true, [
      false,
      false,
      true,
      true,
      false,
      false,
    ]);
    placeVoxelBox(cx, 4, cz, 6, 1, 6, oakMat, 'wood', true);
    placeVoxelBox(cx - 2.5, 5, cz - 2.5, 1, 3, 1, spruceMats, 'wood', true);
    placeVoxelBox(cx + 2.5, 5, cz - 2.5, 1, 3, 1, spruceMats, 'wood', true);
    placeVoxelBox(cx - 2.5, 5, cz + 2.5, 1, 3, 1, spruceMats, 'wood', true);
    placeVoxelBox(cx + 2.5, 5, cz + 2.5, 1, 3, 1, spruceMats, 'wood', true);
    placeVoxelBox(cx, 8, cz, 6, 1, 6, deepslateMat, 'stone', true);
    foliageExcludeZones.push({ minX: cx - 4.2, maxX: cx + 4.2, minZ: cz - 4.2, maxZ: cz + 4.2 });
  }

  // ────────── 2. ENTERABLE MINECRAFT HOUSES (HOLLOW VOXEL SHELLS + DOORWAYS + WINDOWS) ──────────
  // House 1: West Oak Farmhouse (X[-29..-18], Z[-6..5])
  {
    const x0 = -29, x1 = -18, z0 = -6, z1 = 5;
    foliageExcludeZones.push({ minX: x0 - 2.5, maxX: x1 + 2.5, minZ: z0 - 2.5, maxZ: z1 + 2.5 });
    // Corner spruce pillars
    placeVoxelRegion(x0, 0, z0, x0 + 1, 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, 0, z0, x1, 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x0, 0, z1 - 1, x0 + 1, 4, z1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, 0, z1 - 1, x1, 4, z1, spruceMats, 'wood');
    // Walls with 3-wide 3-tall doorways (East & North) and open shooting windows (South & West)
    buildWallWithOpenings('z', x1 - 1, z0 + 1, z1 - 1, 4, cobbleMat, oakMat, 'wood', [
      { from: -2, to: 1, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z0, x0 + 1, x1 - 1, 4, cobbleMat, oakMat, 'wood', [
      { from: -25, to: -22, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z1 - 1, x0 + 1, x1 - 1, 4, cobbleMat, oakMat, 'wood', [
      { from: -25, to: -22, minY: 1, maxY: 3 },
    ]);
    buildWallWithOpenings('z', x0, z0 + 1, z1 - 1, 4, cobbleMat, oakMat, 'wood', [
      { from: -2, to: 1, minY: 1, maxY: 3 },
    ]);
    buildGableRoof(x0, x1, z0, z1, 4, 'z', deepslateMat, oakMat, 'wood');
    // Interior corner cover crates
    placeVoxelRegion(-28, 0, 2, -26, 2, 4, crateMats, 'wood');
    placeVoxelRegion(-28, 0, -5, -26, 1, -3, hayMats, 'wood');
  }

  // House 2: East Stone Guardhouse (X[18..29], Z[-7..4])
  {
    const x0 = 18, x1 = 29, z0 = -7, z1 = 4;
    foliageExcludeZones.push({ minX: x0 - 2.5, maxX: x1 + 2.5, minZ: z0 - 2.5, maxZ: z1 + 2.5 });
    // Andesite corner buttresses
    placeVoxelRegion(x0, 0, z0, x0 + 1, 4, z0 + 1, andesiteMat, 'stone');
    placeVoxelRegion(x1 - 1, 0, z0, x1, 4, z0 + 1, andesiteMat, 'stone');
    placeVoxelRegion(x0, 0, z1 - 1, x0 + 1, 4, z1, andesiteMat, 'stone');
    placeVoxelRegion(x1 - 1, 0, z1 - 1, x1, 4, z1, andesiteMat, 'stone');
    // West & South wide doorways; North & East windows
    buildWallWithOpenings('z', x0, z0 + 1, z1 - 1, 4, mossyMat, stoneMat, 'stone', [
      { from: -3, to: 0, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z1 - 1, x0 + 1, x1 - 1, 4, mossyMat, stoneMat, 'stone', [
      { from: 22, to: 25, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z0, x0 + 1, x1 - 1, 4, mossyMat, stoneMat, 'stone', [
      { from: 22, to: 25, minY: 1, maxY: 3 },
    ]);
    buildWallWithOpenings('z', x1 - 1, z0 + 1, z1 - 1, 4, mossyMat, stoneMat, 'stone', [
      { from: -3, to: 0, minY: 1, maxY: 3 },
    ]);
    // Flat deepslate roof with stone battlement merlons
    placeVoxelRegion(x0, 4, z0, x1, 5, z1, deepslateMat, 'stone', true, true);
    for (let mx = x0; mx < x1; mx += 2) {
      placeVoxelRegion(mx, 5, z0, mx + 1, 6, z0 + 1, mossyMat, 'stone', true, false);
      placeVoxelRegion(mx, 5, z1 - 1, mx + 1, 6, z1, mossyMat, 'stone', true, false);
    }
    for (let mz = z0 + 2; mz < z1 - 1; mz += 2) {
      placeVoxelRegion(x0, 5, mz, x0 + 1, 6, mz + 1, stoneMat, 'stone', true, false);
      placeVoxelRegion(x1 - 1, 5, mz, x1, 6, mz + 1, stoneMat, 'stone', true, false);
    }
    placeVoxelRegion(26, 0, -6, 28, 2, -4, crateMats, 'wood');
    placeVoxelRegion(26, 0, 1, 28, 1, 3, andesiteMat, 'stone');
  }

  // House 3: North Timber Supply Barn (X[-7..7], Z[-32..-22])
  {
    const x0 = -7, x1 = 7, z0 = -32, z1 = -22;
    foliageExcludeZones.push({ minX: x0 - 2.5, maxX: x1 + 2.5, minZ: z0 - 2.5, maxZ: z1 + 3.0 });
    placeVoxelRegion(x0, 0, z0, x0 + 1, 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, 0, z0, x1, 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x0, 0, z1 - 1, x0 + 1, 4, z1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, 0, z1 - 1, x1, 4, z1, spruceMats, 'wood');
    // Wide 4-block front barn doorway facing South; East side door; North & West windows
    buildWallWithOpenings('x', z1 - 1, x0 + 1, x1 - 1, 4, cobbleMat, sprucePlanksMat, 'wood', [
      { from: -2, to: 2, minY: 0, maxY: 3 },
      { from: -5, to: -3, minY: 1, maxY: 3 },
      { from: 3, to: 5, minY: 1, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z0, x0 + 1, x1 - 1, 4, cobbleMat, sprucePlanksMat, 'wood', [
      { from: -2, to: 2, minY: 1, maxY: 3 },
    ]);
    buildWallWithOpenings('z', x1 - 1, z0 + 1, z1 - 1, 4, cobbleMat, sprucePlanksMat, 'wood', [
      { from: -28, to: -25, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('z', x0, z0 + 1, z1 - 1, 4, cobbleMat, sprucePlanksMat, 'wood', [
      { from: -28, to: -25, minY: 1, maxY: 3 },
    ]);
    buildGableRoof(x0, x1, z0, z1, 4, 'x', deepslateMat, oakMat, 'wood');
    // Interior hay & barrel supplies
    placeVoxelRegion(-6, 0, -31, -4, 2, -29, hayMats, 'wood');
    placeVoxelRegion(4, 0, -31, 6, 2, -29, crateMats, 'wood');
  }

  // House 4: South-East Outpost Cottage (X[18..27], Z[18..27])
  {
    const x0 = 18, x1 = 27, z0 = 18, z1 = 27;
    foliageExcludeZones.push({ minX: x0 - 2.2, maxX: x1 + 2.2, minZ: z0 - 2.2, maxZ: z1 + 2.2 });
    placeVoxelRegion(x0, 0, z0, x0 + 1, 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, 0, z0, x1, 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x0, 0, z1 - 1, x0 + 1, 4, z1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, 0, z1 - 1, x1, 4, z1, spruceMats, 'wood');
    buildWallWithOpenings('z', x0, z0 + 1, z1 - 1, 4, cobbleMat, oakMat, 'wood', [
      { from: 21, to: 24, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z0, x0 + 1, x1 - 1, 4, cobbleMat, oakMat, 'wood', [
      { from: 21, to: 24, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('z', x1 - 1, z0 + 1, z1 - 1, 4, cobbleMat, oakMat, 'wood', [
      { from: 21, to: 24, minY: 1, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z1 - 1, x0 + 1, x1 - 1, 4, cobbleMat, oakMat, 'wood', [
      { from: 21, to: 24, minY: 1, maxY: 3 },
    ]);
    buildGableRoof(x0, x1, z0, z1, 4, 'x', deepslateMat, sprucePlanksMat, 'wood');
    placeVoxelRegion(24, 0, 24, 26, 2, 26, crateMats, 'wood');
  }

  // ────────── 3. CENTER TACTICAL PLAZA (SYMMETRIC COVER & BARREL CRATES) ──────────
  placeHollowBox(-8, 0, -8, 4, 2, 1, cobbleMat, 'tile', 'cobble');
  placeHollowBox(8, 0, -8, 4, 2, 1, cobbleMat, 'tile', 'cobble');
  placeHollowBox(-8, 0, 8, 4, 2, 1, cobbleMat, 'tile', 'cobble');
  placeHollowBox(8, 0, 8, 4, 2, 1, cobbleMat, 'tile', 'cobble');

  placeVoxelBox(-12, 0, 0, 2, 2, 6, stoneMat, 'stone');
  placeVoxelBox(12, 0, 0, 2, 2, 6, stoneMat, 'stone');

  placeHollowBox(-4.5, 0, -14, 2, 2, 2, crateMats, 'single', 'wood');
  placeHollowBox(4.5, 0, -14, 2, 2, 2, crateMats, 'single', 'wood');
  placeHollowBox(-4.5, 0, 14, 2, 2, 2, crateMats, 'single', 'wood');
  placeHollowBox(4.5, 0, 14, 2, 2, 2, crateMats, 'single', 'wood');

  placeHollowBox(15, 0, -11, 2, 2, 2, crateMats, 'single', 'wood');
  placeHollowBox(-15, 0, -11, 2, 2, 2, crateMats, 'single', 'wood');
  placeHollowBox(15, 0, 11, 2, 2, 2, crateMats, 'single', 'wood');
  placeHollowBox(-15, 0, 11, 2, 2, 2, crateMats, 'single', 'wood');

  // ────────── 4. MOSSY BOULDER FORMATIONS (STONE, MOSS BLOCK, ANDESITE) ──────────
  buildMossyBoulder(-24, 19, 3, 2, 3, 101);
  buildMossyBoulder(-15, 25, 2, 2, 2, 103);
  buildMossyBoulder(-23, -22, 3, 2, 3, 107);
  buildMossyBoulder(-13, -25, 2, 2, 2, 109);
  buildMossyBoulder(22, -22, 3, 2, 3, 113);
  buildMossyBoulder(13, -25, 2, 2, 2, 127);
  buildMossyBoulder(-33, -15, 2, 2, 2, 131);
  buildMossyBoulder(-32, 13, 2, 2, 2, 137);
  buildMossyBoulder(33, 11, 2, 2, 2, 139);
  buildMossyBoulder(32, -16, 2, 2, 2, 149);
  buildMossyBoulder(-9, 31, 2, 2, 2, 151);
  buildMossyBoulder(10, 30, 2, 2, 2, 157);

  // Reserve clear player spawn corridors (duel & wave spawns)
  foliageExcludeZones.push(
    { minX: -3, maxX: 3, minZ: 22, maxZ: 31 },
    { minX: -3, maxX: 3, minZ: -21, maxZ: -15 },
    { minX: -3, maxX: 3, minZ: -3, maxZ: 3 },
  );

  voxelGrid.build(group, geos);
  boxBatch.build(group, geos);

  // Varied Minecraft trees (oak classic/tall/wide, birch, spruce pine), natural leafy shrubs,
  // and wind-animated meadow grass patches across the entire expanded 80×80 island.
  const nature = createArenaNatureLayer({
    colliders,
    maxAnisotropy,
    arenaHalf: ARENA_HALF,
    excludeZones: foliageExcludeZones,
  });
  group.add(nature.group);

  return {
    group,
    colliders,
    update: nature.update,
    dispose: () => {
      nature.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
