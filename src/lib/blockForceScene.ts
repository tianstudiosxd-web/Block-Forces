import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  ArenaMapId,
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
import {
  ARENA_HALF,
  HOUSE_PADS,
  PLAYABLE_BOUND,
  SPAWN_ZONES,
  getArenaTerrainY,
  isOnVillageTrail,
  setActiveArenaMap,
} from './arenaTerrain';
import { ECLIPSE_CONSTANTS, createLanternHaloTexture } from './eclipseShaderUtils';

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
  renderer.toneMapping = THREE.AgXToneMapping ?? THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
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
  | 'spruce_leaves'
  | 'sand'
  | 'dirt'
  | 'grass_top'
  | 'glowstone';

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
  grass_top: 'grass_top',
  dirt: 'dirt',
  sand: 'sand',
  glowstone: 'glowstone',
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
      } else if (kind === 'sand') {
        const g = hash2(x, y, 223);
        put(x, y, g > 0.78 ? '#e3d8ab' : g < 0.2 ? '#c9bc8d' : h > 0.5 ? '#dbcf9e' : '#d2c595');
      } else if (kind === 'dirt') {
        const p = hash2(x, y, 239);
        put(x, y, p > 0.8 ? '#9c734e' : p < 0.2 ? '#61432a' : h > 0.5 ? '#855d3c' : '#734f32');
      } else if (kind === 'grass_top') {
        const t = hash2(Math.floor(x / 2), Math.floor(y / 2), 251);
        put(x, y, t > 0.75 || h > 0.85 ? '#86b54f' : t < 0.22 ? '#679438' : h > 0.5 ? '#79a845' : '#6f9c3e');
      } else if (kind === 'glowstone') {
        const c = hash2(Math.floor(x / 2), Math.floor(y / 2), 271);
        put(x, y, c > 0.78 ? '#fff0a8' : c > 0.45 ? '#f5c75d' : c > 0.2 ? '#cf8c32' : '#9c6020');
      } else {
        // grass_trim
        if (y < 4) put(x, y, h > 0.5 ? '#79a845' : '#669137');
        else if (y === 4 && h > 0.35) put(x, y, '#6f9c3e');
        else put(x, y, h > 0.5 ? '#855d3c' : '#6f4c30');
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
  update: (
    timeSec: number,
    walkSpeed?: number,
    recoil?: number,
    lookTargetWorld?: THREE.Vector3 | null,
  ) => void;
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

  // Mount selected primary weapon diagonally slung across the player's back (true-to-life scale matching held weapon)
  const isAwp = weaponId === 'awp';
  const isM870 = weaponId === 'm870';
  const oldPreviewScale = isAwp ? 7.8 : isM870 ? 8.4 : 9.2;
  const WEAPON_SCALE_MULTIPLIER = isAwp ? 6.5 : isM870 ? 7.0 : 6.8;
  const previewScaleRatio = WEAPON_SCALE_MULTIPLIER / oldPreviewScale;
  const baseMountZ = isAwp ? 2.65 : isM870 ? 2.58 : 2.52;
  const weaponMount = new THREE.Group();
  weaponMount.rotation.order = 'ZYX';
  const baseMountPos = isAwp
    ? new THREE.Vector3(0.82, -5.35, baseMountZ)
    : isM870
      ? new THREE.Vector3(1.02, -5.45, baseMountZ)
      : new THREE.Vector3(1.12, -5.50, baseMountZ);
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
        (isAwp ? -1.88 : isM870 ? -1.59 : -1.99) * previewScaleRatio,
        (isAwp ? -10.99 : isM870 ? -12.36 : -11.74) * previewScaleRatio,
        (isAwp ? 10.10 : isM870 ? 5.43 : 7.40) * previewScaleRatio,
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

  const update = (
    timeSec: number,
    walkSpeed = 0,
    _recoil = 0,
    lookTargetWorld?: THREE.Vector3 | null,
  ) => {
    const dt = lastTimeSec > 0 ? THREE.MathUtils.clamp(timeSec - lastTimeSec, 0, 0.05) : 1 / 60;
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

    if (humanoid.eyes) {
      if (lookTargetWorld) root.updateMatrixWorld(true);
      humanoid.eyes.update({
        dt,
        targetWorldPos: lookTargetWorld,
        lookX: Math.sin(timeSec * 0.45) * 0.22,
        lookY: Math.sin(timeSec * 0.31) * 0.06,
        alertness: 0.22,
        elapsedSec: timeSec,
      });
    }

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

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _ikBasisX = new THREE.Vector3();
const _ikBasisY = new THREE.Vector3();
const _ikBasisZ = new THREE.Vector3();
const _ikRightHint = new THREE.Vector3();
const _ikMat = new THREE.Matrix4();
const _ikTargetR = new THREE.Vector3();
const _ikTargetL = new THREE.Vector3();
const _ikShoulderR = new THREE.Vector3();
const _ikShoulderL = new THREE.Vector3();
const _ikQuatR = new THREE.Quaternion();
const _ikQuatL = new THREE.Quaternion();

interface WeaponHoldPreset {
  scaleMultiplier: number;
  rootOffset: [number, number, number];
  /** Pistol grip target in weaponSocket local space */
  gripR: [number, number, number];
  /** Foregrip / handguard / pump target in weaponSocket local space */
  gripL: [number, number, number];
  /** Distance pistol grip sits ahead of right-shoulder buttstock pivot */
  pocketDepth: number;
  /** Subtle cant/roll when shouldered */
  hipOffsetY: number;
  /** Cross-chest yaw during low-ready sprint */
  sprintYaw: number;
}

const WEAPON_HOLD_PRESETS: Record<PrimaryWeaponId, WeaponHoldPreset> = {
  ak47: {
    scaleMultiplier: 8.8,
    rootOffset: [-1.653, -12.003, 3.454],
    gripR: [0.0, -0.252, 0.18],
    gripL: [-0.053, 0.069, -4.971],
    pocketDepth: 5.5,
    hipOffsetY: -0.5,
    sprintYaw: 0.42,
  },
  awp: {
    scaleMultiplier: 7.6,
    rootOffset: [-1.45, -10.7, 4.3],
    gripR: [0.0, -0.2, 0.2],
    gripL: [-0.05, 0.08, -5.05],
    pocketDepth: 5.5,
    hipOffsetY: -0.45,
    sprintYaw: 0.36,
  },
  m870: {
    scaleMultiplier: 8.6,
    rootOffset: [-1.633, -12.518, 5.461],
    gripR: [0.0, -0.239, 0.171],
    gripL: [-0.055, -0.054, -4.837],
    pocketDepth: 5.7,
    hipOffsetY: -0.52,
    sprintYaw: 0.40,
  },
};

interface TacticalAnimState {
  smoothFwd: number;
  smoothStrafe: number;
  smoothSpeed: number;
  smoothPitch: number;
  smoothCrouch: number;
  smoothSprint: number;
  smoothGrounded: number;
  smoothLowReady: number;
  smoothAccelFwd: number;
  smoothAccelStrafe: number;
  smoothTurnRate: number;
  smoothVelY: number;
  prevAirVelY: number;
  wasGrounded: boolean;
  landSquash: number;
  prevX: number;
  prevZ: number;
  prevYaw: number;
  prevElapsedSec: number;
  hasPrev: boolean;
  walkPhase: number;
  breathTime: number;
  recoilAmt: number;
}

function createTacticalAnimState(): TacticalAnimState {
  return {
    smoothFwd: 0,
    smoothStrafe: 0,
    smoothSpeed: 0,
    smoothPitch: 0,
    smoothCrouch: 0,
    smoothSprint: 0,
    smoothGrounded: 1,
    smoothLowReady: 0,
    smoothAccelFwd: 0,
    smoothAccelStrafe: 0,
    smoothTurnRate: 0,
    smoothVelY: 0,
    prevAirVelY: 0,
    wasGrounded: true,
    landSquash: 0,
    prevX: 0,
    prevZ: 0,
    prevYaw: 0,
    prevElapsedSec: -1,
    hasPrev: false,
    walkPhase: 0,
    breathTime: 0,
    recoilAmt: 0,
  };
}

function wrapAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Speed-locked temporal locomotion integrator: smoothly damps velocities/posture,
 * synchronizes gait phase to physical step arc length (zero foot-skating),
 * adds pivot-turn shuffle when spinning in place, and glides to a planted stance on stop.
 */
function stepTacticalLocomotion(
  anim: TacticalAnimState,
  params: {
    rawSpeed: number;
    rawFwd: number;
    rawStrafe: number;
    turnRate: number;
    aimPitch: number;
    crouch: number;
    grounded: boolean;
    velY?: number;
    lowReady: number;
    recoilDecay?: number;
    dt: number;
  },
) {
  const dt = Math.max(params.dt, 1e-4);
  const prevSmoothFwd = anim.smoothFwd;
  const prevSmoothStrafe = anim.smoothStrafe;

  const speedDamp = params.rawSpeed > anim.smoothSpeed ? 12 : 9.5;
  anim.smoothSpeed = THREE.MathUtils.damp(anim.smoothSpeed, params.rawSpeed, speedDamp, dt);
  anim.smoothFwd = THREE.MathUtils.damp(anim.smoothFwd, params.rawFwd, 11, dt);
  anim.smoothStrafe = THREE.MathUtils.damp(anim.smoothStrafe, params.rawStrafe, 11, dt);
  anim.smoothAccelFwd = THREE.MathUtils.damp(
    anim.smoothAccelFwd,
    THREE.MathUtils.clamp((anim.smoothFwd - prevSmoothFwd) / dt, -14, 14),
    8,
    dt,
  );
  anim.smoothAccelStrafe = THREE.MathUtils.damp(
    anim.smoothAccelStrafe,
    THREE.MathUtils.clamp((anim.smoothStrafe - prevSmoothStrafe) / dt, -14, 14),
    8,
    dt,
  );
  anim.smoothTurnRate = THREE.MathUtils.damp(anim.smoothTurnRate, params.turnRate, 10, dt);
  anim.smoothCrouch = THREE.MathUtils.damp(anim.smoothCrouch, params.crouch, 14, dt);
  anim.smoothGrounded = THREE.MathUtils.damp(anim.smoothGrounded, params.grounded ? 1 : 0, 14, dt);
  const rawVelY = params.velY ?? 0;
  if (!params.grounded) {
    anim.prevAirVelY = rawVelY;
    anim.smoothVelY = THREE.MathUtils.damp(anim.smoothVelY, rawVelY, 16, dt);
  } else {
    if (!anim.wasGrounded && anim.prevAirVelY < -2.0) {
      const impact = THREE.MathUtils.clamp(Math.abs(anim.prevAirVelY) / 11.5, 0.22, 1.0);
      anim.landSquash = Math.max(anim.landSquash, impact);
    }
    anim.prevAirVelY = 0;
    anim.smoothVelY = THREE.MathUtils.damp(anim.smoothVelY, 0, 14, dt);
  }
  anim.wasGrounded = params.grounded;
  anim.landSquash = THREE.MathUtils.damp(anim.landSquash, 0, 8.5, dt);
  if (anim.landSquash < 0.004) anim.landSquash = 0;
  anim.smoothLowReady = THREE.MathUtils.damp(anim.smoothLowReady, params.lowReady, 10, dt);
  anim.smoothPitch = THREE.MathUtils.damp(anim.smoothPitch, params.aimPitch, 15, dt);
  anim.recoilAmt = THREE.MathUtils.damp(anim.recoilAmt, 0, params.recoilDecay ?? 14, dt);

  const speedDenom = Math.max(anim.smoothSpeed, 0.75);
  const fwdNorm = THREE.MathUtils.clamp(anim.smoothFwd / speedDenom, -1, 1);
  const strafeNorm = THREE.MathUtils.clamp(anim.smoothStrafe / speedDenom, -1, 1);

  const targetSprint = THREE.MathUtils.smoothstep(anim.smoothSpeed, 3.4, 5.9) * Math.max(0, fwdNorm);
  anim.smoothSprint = THREE.MathUtils.damp(anim.smoothSprint, targetSprint, 9, dt);

  // Advance gait phase locked to physical step arc length (~1.08m walk .. ~1.48m sprint per half-cycle)
  const stepLen = THREE.MathUtils.lerp(1.08, 1.48, anim.smoothSprint) * (1 - anim.smoothCrouch * 0.22);
  const absTurn = Math.abs(anim.smoothTurnRate);
  if (anim.smoothSpeed > 0.14) {
    anim.walkPhase += (dt * anim.smoothSpeed * Math.PI) / Math.max(0.55, stepLen);
  } else if (absTurn > 0.55) {
    // Subtle pivot shuffle when turning rapidly in place
    anim.walkPhase += dt * Math.min(absTurn, 4.0) * 2.2;
  } else {
    // Smoothly settle phase to nearest resting double-support plant (never freeze mid-air!)
    const nearestPlant = Math.round(anim.walkPhase / Math.PI) * Math.PI;
    anim.walkPhase = THREE.MathUtils.damp(anim.walkPhase, nearestPlant, 8.5, dt);
  }

  return { fwdNorm, strafeNorm };
}

/**
 * Orients a Minecraft arm bone so its down-axis (-Y) points exactly from `shoulderPos`
 * toward `gripTarget` in `body` local space, with natural outward shoulder/elbow roll.
 */
function aimHumanoidArmToTarget(
  arm: THREE.Group,
  shoulderPos: THREE.Vector3,
  gripTarget: THREE.Vector3,
  outQuat: THREE.Quaternion,
  rollHintX: number,
  rollHintY: number,
  rollHintZ: number,
  widthScale = 1,
  minLenScale = 0.86,
  maxLenScale = 1.24,
) {
  arm.position.copy(shoulderPos);
  // Arm's local +Y points back from fist toward shoulder
  _ikBasisY.subVectors(shoulderPos, gripTarget);
  const reachDist = _ikBasisY.length();
  if (reachDist < 1e-4) return;
  _ikBasisY.multiplyScalar(1 / reachDist);

  _ikRightHint.set(rollHintX, rollHintY, rollHintZ).normalize();
  // Guard against collinearity with vertical arm
  if (Math.abs(_ikRightHint.dot(_ikBasisY)) > 0.96) {
    _ikRightHint.set(rollHintX, 0, rollHintZ >= 0 ? 1 : -1).normalize();
  }
  _ikBasisZ.crossVectors(_ikRightHint, _ikBasisY).normalize();
  _ikBasisX.crossVectors(_ikBasisY, _ikBasisZ).normalize();

  _ikMat.makeBasis(_ikBasisX, _ikBasisY, _ikBasisZ);
  outQuat.setFromRotationMatrix(_ikMat);
  arm.quaternion.copy(outQuat);
  // Normalize arm length cleanly so the fist (-10.5 along arm) sits flush on target
  arm.scale.set(widthScale, THREE.MathUtils.clamp(reachDist / 10.5, minLenScale, maxLenScale), widthScale);
}

interface TacticalPoseParams {
  humanoid: MinecraftHumanoidRig;
  phase: number;
  walkSpeed: number;
  groundedBlend?: number;
  sprintBlendOverride?: number;
  crouchBlend?: number;
  fwdNorm?: number;
  strafeNorm?: number;
  accelFwd?: number;
  accelStrafe?: number;
  turnRate?: number;
  velY?: number;
  landSquash?: number;
  breathTime: number;
  aimPitch?: number;
  recoilAmt?: number;
  lowReady?: number;
  weaponPivot?: THREE.Group;
  weaponSocket?: THREE.Group;
  weaponPreset?: WeaponHoldPreset;
  handOffsetR?: THREE.Vector3;
  handOffsetL?: THREE.Vector3;
  leftRollHint?: THREE.Vector3;
  headOffsetRot?: { x: number; y: number; z: number };
  skipArmIk?: boolean;
  weaponOffsetX?: number;
  weaponLiftY?: number;
  weaponOffsetZ?: number;
  bladeYaw?: number;
  torsoPitchLean?: number;
  aimLockBlend?: number;
}

/**
 * Evaluates biomechanical hip flexion and 3-lobe knee flexion at cycle angle `p`
 * (p=0: heel strike, p=0.6 rad: loading-response cushion, p=PI: toe push-off,
 * p=1.26*PI: high swing-through tuck, then brisk terminal shin extension).
 */
function evaluateBiomechanicalLegCycle(
  p: number,
  strideAmp: number,
  sprintFactor: number,
  crouchAmount: number,
  moveActivity: number,
): [number, number] {
  const hip =
    strideAmp * (Math.cos(p) * 0.90 + Math.cos(2 * p - 0.45) * 0.10 + 0.07 * sprintFactor);

  const swingBell = Math.pow(0.5 + 0.5 * Math.cos(p - 3.95), 2.4);
  const loadCushion = Math.pow(0.5 + 0.5 * Math.cos(p - 0.62), 5.0);
  const pushOff = Math.pow(0.5 + 0.5 * Math.cos(p - 2.65), 4.0);

  const flexSwing = (0.98 + sprintFactor * 0.52) * swingBell * moveActivity;
  const flexLoad = (0.24 + sprintFactor * 0.15) * loadCushion * moveActivity;
  const flexPush = (0.34 + sprintFactor * 0.18) * pushOff * moveActivity;

  const knee = -(0.06 + flexSwing + flexLoad + flexPush + crouchAmount * 0.92);
  return [hip, THREE.MathUtils.clamp(knee, -1.58, -0.03)];
}

/**
 * Unified biomechanical locomotion, asymmetric Fourier leg/knee gait,
 * smooth-max pelvic weight transfer, multi-directional strafing,
 * phase-lagged upper-body & weapon inertia, and analytical two-hand weapon-grip IK.
 */
function applyTacticalHumanoidPose({
  humanoid,
  phase,
  walkSpeed,
  groundedBlend = 1,
  sprintBlendOverride,
  crouchBlend = 0,
  fwdNorm = 1,
  strafeNorm = 0,
  accelFwd = 0,
  accelStrafe = 0,
  turnRate = 0,
  velY = 0,
  landSquash = 0,
  breathTime,
  aimPitch = 0,
  recoilAmt = 0,
  lowReady = 0,
  weaponPivot,
  weaponSocket,
  weaponPreset,
  handOffsetR,
  handOffsetL,
  leftRollHint,
  headOffsetRot,
  skipArmIk = false,
  weaponOffsetX = 0,
  weaponLiftY = 0,
  weaponOffsetZ = 0,
  bladeYaw = -0.36,
  torsoPitchLean = 0,
  aimLockBlend = 0,
}: TacticalPoseParams) {
  const pivotShuffle = THREE.MathUtils.smoothstep(Math.abs(turnRate), 0.65, 2.8) * 0.42;
  const speedBlend = THREE.MathUtils.smoothstep(walkSpeed, 0.08, 1.55);
  const moveBlend = Math.min(1, Math.max(speedBlend, pivotShuffle * (1 - speedBlend * 0.7)));
  const sprintBlend =
    sprintBlendOverride ??
    THREE.MathUtils.smoothstep(walkSpeed, 3.4, 5.9) * Math.max(0, fwdNorm);
  const airBlend = 1 - THREE.MathUtils.clamp(groundedBlend, 0, 1);
  const groundMove = moveBlend * (1 - airBlend * 0.78);
  const breath = Math.sin(breathTime * 2.15);
  const breathSlow = Math.sin(breathTime * 1.07 + 0.8);

  // Reverse stride direction naturally when backpedaling
  const backSign = fwdNorm < -0.18 ? -1 : 1;
  const backScale = fwdNorm < -0.18 ? 0.82 : 1.0;
  const effPhase = phase * backSign;

  // Directional weights: clean transition between forward/back stride, lateral tactical strafe, and pivot shuffle
  const absFwd = Math.abs(fwdNorm);
  const absStrafe = Math.abs(strafeNorm);
  const dirMag = absFwd + absStrafe + 0.001;
  const fwdWeight = THREE.MathUtils.clamp(absFwd / dirMag, 0, 1);
  const sideWeight = THREE.MathUtils.clamp(absStrafe / dirMag, 0, 1) * groundMove;
  const pureSideFactor = THREE.MathUtils.smoothstep(absStrafe / dirMag, 0.25, 0.85) * groundMove;

  // Compute left/right ground gait (p = 0 -> Left heel strike, p + PI -> Right heel strike)
  const baseStrideAmp =
    (THREE.MathUtils.lerp(0.0, 0.56, speedBlend) * backScale + sprintBlend * 0.34) *
    (0.18 + 0.82 * fwdWeight) +
    pivotShuffle * 0.22 * (1 - speedBlend);
  const gaitActivity = Math.max(speedBlend * (0.38 + 0.62 * fwdWeight), sideWeight * 0.45, pivotShuffle * 0.55);

  const [fwdThighL, fwdKneeL] = evaluateBiomechanicalLegCycle(
    effPhase,
    baseStrideAmp,
    sprintBlend,
    crouchBlend,
    gaitActivity,
  );
  const [fwdThighR, fwdKneeR] = evaluateBiomechanicalLegCycle(
    effPhase + Math.PI,
    baseStrideAmp,
    sprintBlend,
    crouchBlend,
    gaitActivity,
  );

  // Dedicated athletic lateral side-strafe cycle (crisp foot-lift, push-off extension & gather)
  const sinS = Math.sin(phase);
  const cosS = Math.cos(phase);
  const liftL = Math.pow(Math.max(0, sinS), 1.35);
  const liftR = Math.pow(Math.max(0, -sinS), 1.35);
  const strafeCrouchExtra = crouchBlend * 0.34;
  // Subtle alternating lead/trail depth offset so hips feel fluid & tactical instead of stiffly flat
  const sThighL = 0.26 + strafeCrouchExtra + liftL * (0.34 + crouchBlend * 0.16) - liftR * 0.08 + cosS * 0.11 * Math.sign(strafeNorm || 1);
  const sThighR = 0.06 + strafeCrouchExtra + liftR * (0.34 + crouchBlend * 0.16) - liftL * 0.08 - cosS * 0.11 * Math.sign(strafeNorm || 1);
  const sKneeL = THREE.MathUtils.clamp(-(0.32 + crouchBlend * 0.68 + liftL * 0.58 + (1 - liftL) * 0.10), -1.56, -0.06);
  const sKneeR = THREE.MathUtils.clamp(-(0.30 + crouchBlend * 0.72 + liftR * 0.58 + (1 - liftR) * 0.10), -1.56, -0.06);

  const gaitThighL = THREE.MathUtils.lerp(fwdThighL, sThighL, pureSideFactor);
  const gaitThighR = THREE.MathUtils.lerp(fwdThighR, sThighR, pureSideFactor);
  const gaitKneeL = THREE.MathUtils.lerp(fwdKneeL, sKneeL, pureSideFactor);
  const gaitKneeR = THREE.MathUtils.lerp(fwdKneeR, sKneeR, pureSideFactor);

  // Asymmetric athletic gunfighter crouch (planted lead left leg + low kneeling rear right leg)
  const idleWeight = 1 - groundMove;
  const crouchBreath = breath * 0.022 * crouchBlend;
  const standThighL = 0.14;
  const standThighR = -0.11;
  const standKneeL = -0.12;
  const standKneeR = -0.15;
  const crouchThighL = 0.96 + crouchBreath;
  const crouchThighR = 0.08 - crouchBreath * 0.6;
  const crouchKneeL = -1.28 - crouchBreath * 1.1;
  const crouchKneeR = -1.16 + crouchBreath * 0.5;

  const idleThighL = THREE.MathUtils.lerp(standThighL, crouchThighL, crouchBlend);
  const idleThighR = THREE.MathUtils.lerp(standThighR, crouchThighR, crouchBlend);
  const idleKneeL = THREE.MathUtils.lerp(standKneeL, crouchKneeL, crouchBlend);
  const idleKneeR = THREE.MathUtils.lerp(standKneeR, crouchKneeR, crouchBlend);

  const squash = THREE.MathUtils.clamp(landSquash, 0, 1) * (1 - airBlend * 0.8);
  const groundThighL = THREE.MathUtils.lerp(idleThighL, gaitThighL, groundMove) + squash * 0.44;
  const groundThighR = THREE.MathUtils.lerp(idleThighR, gaitThighR, groundMove) + squash * 0.36;
  const groundKneeL = THREE.MathUtils.clamp(
    THREE.MathUtils.lerp(idleKneeL, gaitKneeL, groundMove) - squash * 0.72,
    -1.62,
    -0.03,
  );
  const groundKneeR = THREE.MathUtils.clamp(
    THREE.MathUtils.lerp(idleKneeR, gaitKneeR, groundMove) - squash * 0.66,
    -1.62,
    -0.03,
  );

  // Realistic 3-phase jump kinematics: launch knee-drive -> apex hang -> descent landing brace
  const riseBlend = THREE.MathUtils.smoothstep(velY, -0.5, 4.5);
  const fallBlend = THREE.MathUtils.smoothstep(-velY, 0.8, 7.5);
  const apexWeight = Math.max(0, 1 - riseBlend - fallBlend * 0.85);
  const riseThighL = 0.88 + crouchBlend * 0.16;
  const riseKneeL = -1.32;
  const riseThighR = -0.44 + crouchBlend * 0.22;
  const riseKneeR = -0.32;
  const apexThighL = 0.52 + crouchBlend * 0.22;
  const apexKneeL = -0.88;
  const apexThighR = -0.06 + crouchBlend * 0.20;
  const apexKneeR = -0.58;
  const fallThighL = 0.56 + crouchBlend * 0.14;
  const fallKneeL = -0.34;
  const fallThighR = 0.28 + crouchBlend * 0.14;
  const fallKneeR = -0.46;

  const airNorm = Math.max(0.001, riseBlend + apexWeight + fallBlend);
  const airThighL = (riseThighL * riseBlend + apexThighL * apexWeight + fallThighL * fallBlend) / airNorm;
  const airKneeL = (riseKneeL * riseBlend + apexKneeL * apexWeight + fallKneeL * fallBlend) / airNorm;
  const airThighR = (riseThighR * riseBlend + apexThighR * apexWeight + fallThighR * fallBlend) / airNorm;
  const airKneeR = (riseKneeR * riseBlend + apexKneeR * apexWeight + fallKneeR * fallBlend) / airNorm;

  const thighL = THREE.MathUtils.lerp(groundThighL, airThighL, airBlend);
  const thighR = THREE.MathUtils.lerp(groundThighR, airThighR, airBlend);
  const kneeL = THREE.MathUtils.lerp(groundKneeL, airKneeL, airBlend);
  const kneeR = THREE.MathUtils.lerp(groundKneeR, airKneeR, airBlend);

  // Tactical strafe abduction (clip-free wide-step / gather cycle), hip turnout, & crouch stance width
  const strafeWideL = Math.max(0, cosS * 0.22) * pureSideFactor;
  const strafeWideR = Math.max(0, -cosS * 0.22) * pureSideFactor;
  const strafeLeanShift = THREE.MathUtils.clamp(strafeNorm, -1, 1) * 0.14 * groundMove;
  const baseSpread = 0.055 * idleWeight + crouchBlend * 0.085 * idleWeight + pureSideFactor * 0.095 + airBlend * 0.07 + squash * 0.06;
  const strafeTurnYaw = -strafeNorm * 0.28 * groundMove;

  const leftLegRz = THREE.MathUtils.clamp(
    strafeLeanShift - strafeWideL - baseSpread,
    -0.58,
    0.04,
  );
  const rightLegRz = THREE.MathUtils.clamp(
    strafeLeanShift + strafeWideR + baseSpread,
    -0.04,
    0.58,
  );

  // C∞ smooth-max foot-to-ground hip height accounting for lateral abduction so feet stay 100% planted
  const dropL = (6 * Math.cos(thighL) + 6 * Math.cos(thighL + kneeL)) * Math.cos(leftLegRz);
  const dropR = (6 * Math.cos(thighR) + 6 * Math.cos(thighR + kneeR)) * Math.cos(rightLegRz);
  const groundDrop = THREE.MathUtils.clamp(
    0.5 * (dropL + dropR + Math.hypot(dropL - dropR, 0.58)),
    7.2,
    12.0,
  );
  const airHipLift = 11.9 - crouchBlend * 1.35 + riseBlend * 0.45 * airBlend;
  const stanceDrop = THREE.MathUtils.lerp(groundDrop, airHipLift, airBlend);

  humanoid.leftLeg.rotation.order = 'YXZ';
  humanoid.rightLeg.rotation.order = 'YXZ';
  humanoid.leftLeg.position.y = stanceDrop;
  humanoid.rightLeg.position.y = stanceDrop;
  humanoid.leftLeg.rotation.set(
    thighL,
    -0.08 * idleWeight - 0.06 * crouchBlend + strafeTurnYaw + liftL * 0.08 * pureSideFactor,
    leftLegRz,
  );
  humanoid.rightLeg.rotation.set(
    thighR,
    0.10 * idleWeight + 0.14 * crouchBlend + strafeTurnYaw - liftR * 0.08 * pureSideFactor,
    rightLegRz,
  );

  if (humanoid.leftKnee && humanoid.rightKnee) {
    humanoid.leftKnee.rotation.set(kneeL, 0, 0);
    humanoid.rightKnee.rotation.set(kneeR, 0, 0);
  }

  // --- Biomechanical Pelvis & Spine Kinematics ---
  const hasWeapon = !!(weaponPivot && weaponSocket && weaponPreset);
  const effBladeYaw =
    hasWeapon || Math.abs(bladeYaw) > 1e-4
      ? THREE.MathUtils.lerp(bladeYaw, bladeYaw * 0.36, sprintBlend * (1 - airBlend * 0.5))
      : 0;

  const weightAmp = 0.44 * groundMove + 0.28 * sprintBlend;
  const twistAmp = 0.11 * groundMove + 0.095 * sprintBlend;
  const rollAmp = 0.052 * groundMove + 0.036 * sprintBlend;

  const pelvisSwayX =
    -sinS * weightAmp * (0.45 + 0.55 * pureSideFactor) +
    strafeNorm * 0.24 * groundMove -
    crouchBlend * 0.14 * idleWeight;
  const counterTwist = cosS * twistAmp * (1 - pureSideFactor * 0.45);
  const pelvisRoll = -sinS * rollAmp;
  // Double-frequency cushion dip at heel strike / lateral plant + lift at mid-stance
  const strideBounceY =
    -Math.cos(effPhase * 2 - 0.35) * (0.20 * groundMove + 0.32 * sprintBlend + 0.10 * pureSideFactor);

  const forwardLean =
    crouchBlend * 0.42 +
    squash * 0.22 +
    groundMove * fwdNorm * 0.085 +
    sprintBlend * 0.22 +
    airBlend * (riseBlend * 0.16 - fallBlend * 0.08) +
    THREE.MathUtils.clamp(accelFwd * 0.025, -0.10, 0.14) -
    recoilAmt * 0.08 +
    torsoPitchLean;
  const sideLean =
    -strafeNorm * 0.14 * groundMove -
    THREE.MathUtils.clamp(accelStrafe * 0.024, -0.10, 0.10) +
    THREE.MathUtils.clamp(turnRate * 0.042, -0.12, 0.12);

  humanoid.waist.rotation.order = 'YXZ';
  humanoid.waist.position.set(
    pelvisSwayX,
    stanceDrop + strideBounceY + breath * 0.06 - squash * 0.42,
    -crouchBlend * 0.54 + Math.sin(effPhase * 2) * (0.08 * groundMove + 0.12 * sprintBlend),
  );
  humanoid.waist.rotation.set(
    -forwardLean - breathSlow * 0.015,
    effBladeYaw + counterTwist - strafeNorm * 0.16 * groundMove + THREE.MathUtils.clamp(turnRate * 0.035, -0.12, 0.12),
    pelvisRoll + sideLean,
  );

  // --- Head Stabilization with subtle inertial counter-follow + FPS eye-lock sync ---
  const clampedPitch = THREE.MathUtils.clamp(aimPitch, -1.05, 1.05);
  const headLagP = effPhase - 0.32;
  const headAnimX = headOffsetRot ? THREE.MathUtils.clamp(headOffsetRot.x, -0.55, 0.55) : 0;
  const headAnimY = headOffsetRot ? THREE.MathUtils.clamp(headOffsetRot.y, -0.65, 0.65) : 0;
  const headAnimZ = headOffsetRot ? THREE.MathUtils.clamp(headOffsetRot.z, -0.35, 0.35) : 0;
  humanoid.head.rotation.order = 'YXZ';
  humanoid.head.rotation.set(
    clampedPitch * 0.9 + forwardLean * 0.72 + Math.cos(headLagP * 2) * (0.014 * groundMove + 0.024 * sprintBlend) + breath * 0.014 + recoilAmt * 0.045 + headAnimX,
    -humanoid.waist.rotation.y * 0.94 - THREE.MathUtils.clamp(turnRate * 0.028, -0.10, 0.10) + headAnimY,
    -pelvisRoll * 0.62 - sideLean * 0.42 + headAnimZ,
  );

  // --- Two-handed FPS shouldered weapon rig + phase-lagged inertial swing & analytical IK ---
  if (hasWeapon) {
    // When shooting while walking or sprinting, lock weapon & arms straight forward while keeping recoil + real shot animation
    const brace = THREE.MathUtils.clamp(aimLockBlend, 0, 1);
    const moveBobScale = 1 - brace;

    // 1. Place weaponPivot in the right shoulder pocket with natural phase-lagged muscular follow-through
    const lagP = effPhase - 0.42;
    const bobX = Math.sin(lagP) * (0.24 * groundMove + 0.42 * sprintBlend) * moveBobScale;
    const bobY = Math.cos(lagP * 2) * (0.22 * groundMove + 0.38 * sprintBlend) * moveBobScale + breath * (0.11 * moveBobScale + 0.03 * brace);
    const bobZ = Math.cos(lagP) * (0.12 * groundMove + 0.22 * sprintBlend) * moveBobScale;

    // Low-ready tactical sprint/patrol carry (smoothly suppressed while firing) + firing recoil
    const carryBlend = Math.min(1, Math.max(sprintBlend, lowReady)) * moveBobScale;
    const sprintPitch = -carryBlend * 0.28;
    const sprintRoll = carryBlend * 0.26;
    const sprintYaw = carryBlend * weaponPreset.sprintYaw;
    const crouchPullZ = crouchBlend * 0.32;
    const recoilBack = recoilAmt * 0.72;
    const recoilRise = recoilAmt * 0.16;
    const recoilRoll = recoilAmt * 0.055;

    weaponPivot.position.set(
      1.35 + weaponOffsetX - crouchBlend * 0.18 - carryBlend * 0.30 + bobX * 0.42,
      -4.55 + weaponLiftY - crouchBlend * 0.30 - carryBlend * 0.74 + bobY * 0.52,
      -2.95 + weaponOffsetZ + crouchPullZ + recoilBack + bobZ,
    );
    const freePitch =
      clampedPitch * (0.96 - carryBlend * 0.5) + forwardLean * 0.70 + sprintPitch + recoilRise + Math.cos(lagP * 2) * (0.022 * groundMove + 0.048 * sprintBlend) + breath * 0.010;
    const freeYaw =
      -effBladeYaw - counterTwist * 0.45 + sprintYaw + Math.sin(lagP) * (0.032 * groundMove + 0.068 * sprintBlend) - strafeNorm * 0.05 * groundMove;
    const freeRoll =
      sprintRoll + recoilRoll + Math.cos(lagP) * (0.024 * groundMove + 0.045 * sprintBlend) - sideLean * 0.45;
    const lockedPitch =
      clampedPitch * 0.96 + forwardLean + breathSlow * 0.015 + recoilRise + breath * 0.008;
    const lockedYaw = -humanoid.waist.rotation.y;
    const lockedRoll = -pelvisRoll - sideLean + recoilRoll;
    weaponPivot.rotation.order = 'YXZ';
    weaponPivot.rotation.set(
      THREE.MathUtils.lerp(freePitch, lockedPitch, brace),
      THREE.MathUtils.lerp(freeYaw, lockedYaw, brace),
      THREE.MathUtils.lerp(freeRoll, lockedRoll, brace),
    );

    weaponSocket.position.set(0, weaponPreset.hipOffsetY, -weaponPreset.pocketDepth);

    // 2. Transform pistol grip & foregrip/handguard targets from weaponSocket -> body space
    weaponPivot.updateMatrix();
    weaponSocket.updateMatrix();

    _ikTargetR.set(
      weaponPreset.gripR[0] + (handOffsetR ? handOffsetR.x : 0),
      weaponPreset.gripR[1] + (handOffsetR ? handOffsetR.y : 0),
      weaponPreset.gripR[2] + (handOffsetR ? handOffsetR.z : 0),
    );
    _ikTargetR.applyMatrix4(weaponSocket.matrix);
    _ikTargetR.applyMatrix4(weaponPivot.matrix);

    _ikTargetL.set(
      weaponPreset.gripL[0] + (handOffsetL ? handOffsetL.x : 0),
      weaponPreset.gripL[1] + (handOffsetL ? handOffsetL.y : 0),
      weaponPreset.gripL[2] + (handOffsetL ? handOffsetL.z : 0),
    );
    _ikTargetL.applyMatrix4(weaponSocket.matrix);
    _ikTargetL.applyMatrix4(weaponPivot.matrix);

    // 3. Natural shoulder pocket breathing + subtle stride pump
    _ikShoulderR.set(
      4.75 - sprintBlend * 0.14,
      -2.55 - crouchBlend * 0.2 + recoilAmt * 0.08 + breath * 0.05 + bobY * 0.12,
      0.15 + recoilAmt * 0.28 + Math.cos(effPhase) * 0.18 * groundMove,
    );
    _ikShoulderL.set(
      -4.15 + sprintBlend * 0.18,
      -2.55 - crouchBlend * 0.2 + breath * 0.05 + bobY * 0.12,
      -2.75 - Math.max(0, clampedPitch) * 0.35 - Math.cos(effPhase) * 0.18 * groundMove,
    );

    // 4. Solve exact arm orientations so BOTH hands stay 100% locked onto the rifle/magazine in every pose
    if (!skipArmIk) {
      aimHumanoidArmToTarget(humanoid.rightArm, _ikShoulderR, _ikTargetR, _ikQuatR, 0.94, 0.22, 0.24);
      aimHumanoidArmToTarget(
        humanoid.leftArm,
        _ikShoulderL,
        _ikTargetL,
        _ikQuatL,
        leftRollHint ? leftRollHint.x : 0.92,
        leftRollHint ? leftRollHint.y : -0.26,
        leftRollHint ? leftRollHint.z : -0.26,
      );
    }
  }
}

export interface FirstPersonBodyRig {
  group: THREE.Group;
  update: (params: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    walkSpeed: number;
    stridePhase: number;
    grounded: boolean;
    velY?: number;
    crouchBlend: number;
    adsBlend?: number;
    cameraMode?: 'fps' | 'tpp' | 'front';
    reloading?: boolean;
    firing?: boolean;
    fwdNorm?: number;
    strafeNorm: number;
    elapsedSec: number;
    visible: boolean;
    headAnimRot?: { x: number; y: number; z: number };
  }) => void;
  triggerRecoil: () => void;
  getMuzzleWorldPosition: (out: THREE.Vector3) => boolean;
  getShellWorldTransform: (posOut: THREE.Vector3, quatOut: THREE.Quaternion) => boolean;
  setAdditionalMagHidden: (hidden: boolean) => void;
  playAction: (clipName: string, opts?: any) => void;
  dispose: () => void;
}

/**
 * Creates the player's humanoid rig supporting both:
 * - `'fps'`: Layer 2 shadow-only silhouette (invisible to FPS camera Layers 0 & 1, casts grounded shadow)
 * - `'tpp'` / `'front'`: Full Layer 0 operator with equipped armor, helmet, held weapon IK, recoil & live hand animations
 */
export function createFirstPersonBodyRig(
  wardrobe: WardrobeConfig,
  gear: Partial<EquippedArmorGear> = {},
  weaponId: PrimaryWeaponId = 'ak47',
): FirstPersonBodyRig {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const skinTex = createPlayerSkinTexture(getSkinSpec(wardrobe.skin));
  const humanoid = createMinecraftHumanoid(skinTex, {
    castShadow: true,
    receiveShadow: true,
    scaleMultiplier: 1.0,
    articulatedLegs: true,
  });

  humanoid.head.visible = true;
  humanoid.hat.visible = true;
  // Hide humanoid TPP/FRONT arms so the full, exact FPS animated hands replace them directly
  humanoid.rightArm.visible = false;
  humanoid.leftArm.visible = false;

  // Keep local -Z facing forward so group.rotation.y = camera yaw aligns torso & toes cleanly with look direction
  group.add(humanoid.root);
  attachHeadgearMeshes(humanoid.head, wardrobe.headgear, geos, mats);

  const preset = WEAPON_HOLD_PRESETS[weaponId];
  const weaponPivot = new THREE.Group();
  weaponPivot.name = 'player_tpp_weapon_pivot';
  humanoid.body.add(weaponPivot);

  const weaponSocket = new THREE.Group();
  weaponSocket.name = 'player_tpp_weapon_socket';
  weaponSocket.position.set(0, preset.hipOffsetY, -preset.pocketDepth);
  weaponPivot.add(weaponSocket);

  let activeLayer = 2;
  const applyLayer = (layer: number) => {
    activeLayer = layer;
    group.traverse((obj) => {
      obj.layers.set(layer);
    });
  };
  applyLayer(2);

  const armorHandle = attachArmorToHumanoid(
    humanoid,
    { armor: gear.armor ?? 'none', helmet: gear.helmet ?? 'none' },
    {
      castShadow: true,
      receiveShadow: true,
      onMounted: () => {
        humanoid.rightArm.visible = false;
        humanoid.leftArm.visible = false;
        applyLayer(activeLayer);
      },
    },
  );

  let disposed = false;
  let loadedWeapon: Ak47Rig | null = null;
  let pendingAction: { clipName: string; opts?: any } | null = null;
  const _fallbackHeadCamRot = new THREE.Vector3();
  const _targetHeadAnimRot = new THREE.Vector3();
  const _smoothHeadAnimRot = new THREE.Vector3();
  const _tetherShoulderR = new THREE.Vector3();
  const _tetherShoulderL = new THREE.Vector3();
  const _lobbyShoulderL = new THREE.Vector3();
  const _lobbyHandL = new THREE.Vector3();
  const _lobbyBodyQuat = new THREE.Quaternion();
  const _lobbyBodyInv = new THREE.Matrix4();
  const _handPosR_root = new THREE.Vector3();
  const _handPosL_root = new THREE.Vector3();
  const _handDeltaR_root = new THREE.Vector3();
  const _handDeltaL_root = new THREE.Vector3();
  const _prevHandPosR_root = new THREE.Vector3();
  const _prevHandPosL_root = new THREE.Vector3();
  const _handVelR_root = new THREE.Vector3();
  const _handVelL_root = new THREE.Vector3();
  const _focusRoot = new THREE.Vector3();
  const _focusBody = new THREE.Vector3();
  const _handWorldR = new THREE.Vector3();
  const _handWorldL = new THREE.Vector3();
  const _inspectFocusWorld = new THREE.Vector3();
  let hasPrevHandSample = false;
  let smoothHandWeightL = 0.5;
  let smoothInspectHeadBlend = 0;
  let firingHoldTimer = 0;
  let smoothAimBrace = 0;
  let additionalMagHiddenState = false;
  let smoothWeaponOffsetX = 0;
  let hasSmoothWeaponOffsetX = false;

  // Enlarge the real FPS hands outward/downward away from the weapon to match the 32px humanoid's
  // arm proportions (~3.25px) while keeping the palm/receiver faces flush with zero clipping.
  const tppHandWidthScale = THREE.MathUtils.clamp(
    3.25 / (4 * (1 / 16) * preset.scaleMultiplier),
    1.0,
    1.50,
  );
  void loadWeaponRig(weaponId, {
    showHands: true,
    handTexture: skinTex,
    handBackTrim: 0,
    handWidthScale: tppHandWidthScale,
    scaleMultiplier: preset.scaleMultiplier,
    castShadow: true,
    receiveShadow: false,
  })
    .then((rig) => {
      if (disposed) {
        rig.dispose();
        return;
      }
      rig.root.position.set(preset.rootOffset[0], preset.rootOffset[1], preset.rootOffset[2]);
      rig.update(0);
      rig.setAdditionalMagHidden(additionalMagHiddenState);
      if (pendingAction) {
        rig.playAction(pendingAction.clipName, pendingAction.opts);
        pendingAction = null;
      }
      loadedWeapon = rig;
      weaponSocket.add(rig.root);
      applyLayer(activeLayer);
    })
    .catch(() => {
      // Ignore asset load failure gracefully
    });

  applyLayer(2);

  const anim = createTacticalAnimState();

  const update: FirstPersonBodyRig['update'] = ({
    x,
    y,
    z,
    yaw,
    pitch,
    walkSpeed,
    stridePhase,
    grounded,
    velY = 0,
    crouchBlend,
    adsBlend = 0,
    cameraMode = 'fps',
    reloading = false,
    firing = false,
    fwdNorm = 1,
    strafeNorm,
    elapsedSec,
    visible,
    headAnimRot,
  }) => {
    const isThirdPerson = cameraMode !== 'fps';
    const desiredLayer = isThirdPerson ? 0 : 2;
    if (desiredLayer !== activeLayer) {
      applyLayer(desiredLayer);
    }

    group.visible = visible;
    if (!visible) {
      anim.hasPrev = false;
      anim.prevElapsedSec = elapsedSec;
      return;
    }

    const dt =
      anim.prevElapsedSec >= 0
        ? THREE.MathUtils.clamp(elapsedSec - anim.prevElapsedSec, 0.001, 0.05)
        : 1 / 60;
    anim.prevElapsedSec = elapsedSec;

    let turnRate = 0;
    if (anim.hasPrev) {
      turnRate = THREE.MathUtils.clamp(wrapAngleDelta(yaw - anim.prevYaw) / dt, -6, 6);
    }
    anim.prevYaw = yaw;
    anim.hasPrev = true;

    // Advance weapon clip first (keep ads=0 in TPP/FRONT so hands stay at normal shoulder position)
    if (loadedWeapon) {
      loadedWeapon.setAds(isThirdPerson ? 0 : adsBlend);
      loadedWeapon.update(dt);
    }

    const rawClipName = loadedWeapon ? loadedWeapon.getActiveAction() : null;
    const rawClipLower = rawClipName ? rawClipName.toLowerCase() : '';
    const isFireAnim =
      rawClipLower.includes('fire') ||
      rawClipLower.includes('shoot') ||
      rawClipLower.includes('bolt');
    if (firing || isFireAnim) {
      firingHoldTimer = Math.max(firingHoldTimer, 0.22);
    } else if (firingHoldTimer > 0) {
      firingHoldTimer = Math.max(0, firingHoldTimer - dt);
    }
    const isShootingBrace = !reloading && (firing || isFireAnim || firingHoldTimer > 0);
    smoothAimBrace = THREE.MathUtils.damp(
      smoothAimBrace,
      isShootingBrace ? 1 : 0,
      isShootingBrace ? 22 : 9,
      dt,
    );

    const isLowReady =
      isThirdPerson &&
      !isShootingBrace &&
      adsBlend < 0.12 &&
      walkSpeed > 3.7 &&
      fwdNorm > 0.25;

    const dir = stepTacticalLocomotion(anim, {
      rawSpeed: walkSpeed,
      rawFwd: walkSpeed * fwdNorm,
      rawStrafe: walkSpeed * strafeNorm,
      turnRate,
      aimPitch: pitch,
      crouch: crouchBlend,
      grounded,
      velY,
      lowReady: reloading ? 0.18 : isLowReady ? 0.72 : 0,
      recoilDecay: 15,
      dt,
    });

    group.position.set(x, y, z);
    group.rotation.y = yaw;

    // Sync character head with FPS eye-lock & real-time 3D hand-follow during weapon inspect & reload
    const clipTime = loadedWeapon ? loadedWeapon.getActiveActionTime() : 0;
    const clipDur = loadedWeapon ? loadedWeapon.getActiveActionDuration() : 0;
    const isInspecting = rawClipLower.includes('inspect');
    const isReloadingHandTrack = rawClipLower.includes('reload') || reloading;
    const isHandTrackingAction = isInspecting || isReloadingHandTrack;
    // Start returning head smoothly during the closing settle frames of inspect/reload
    // (skip intermediate M870 reload stages so the head does not snap up and back down between every shell)
    const isM870MidReload =
      rawClipName === 'animation.m870.fp.reload_start' ||
      rawClipName === 'animation.m870.fp.reload';
    const clipEndFade =
      rawClipName && isHandTrackingAction && !isM870MidReload && clipDur > 0.6
        ? 1 - THREE.MathUtils.smoothstep(clipTime, Math.max(0, clipDur - 0.32), Math.max(0.01, clipDur - 0.04))
        : 1;
    const targetTrackBlend = isHandTrackingAction ? clipEndFade : 0;
    smoothInspectHeadBlend = THREE.MathUtils.damp(
      smoothInspectHeadBlend,
      targetTrackBlend,
      isHandTrackingAction ? (clipEndFade < 0.99 ? 14 : 11) : 14,
      dt,
    );

    const isM870ReloadCenter =
      isThirdPerson &&
      weaponId === 'm870' &&
      (rawClipName === 'animation.m870.fp.reload_start' ||
        rawClipName === 'animation.m870.fp.reload' ||
        (reloading && rawClipName === null));
    const targetWeaponOffsetX = isThirdPerson ? (isM870ReloadCenter ? 0 : 0.95) : 0;
    if (!hasSmoothWeaponOffsetX) {
      smoothWeaponOffsetX = targetWeaponOffsetX;
      hasSmoothWeaponOffsetX = true;
    } else {
      smoothWeaponOffsetX = THREE.MathUtils.damp(
        smoothWeaponOffsetX,
        targetWeaponOffsetX,
        isM870ReloadCenter ? 10 : 6.5,
        dt,
      );
    }

    // Early inspect (all weapons): head & eyes focus on the raised weapon body instead of the lowered/resting left hand
    const earlyInspectGunW = !isInspecting
      ? 0
      : weaponId === 'ak47'
        ? 1 - THREE.MathUtils.smoothstep(clipTime, 1.55, 1.98)
        : weaponId === 'awp'
          ? 1 - THREE.MathUtils.smoothstep(clipTime, 2.15, 2.55)
          : 1 - THREE.MathUtils.smoothstep(clipTime, 2.10, 2.50);

    let hasInspectHandFocus = false;
    let inspectPitch = 0;
    let inspectYaw = 0;
    let inspectRoll = 0;
    if (
      loadedWeapon &&
      isHandTrackingAction &&
      targetTrackBlend > 0.02 &&
      loadedWeapon.getInspectHandMotion(_handPosR_root, _handPosL_root, _handDeltaR_root, _handDeltaL_root)
    ) {
      const isFirstSample = !hasPrevHandSample;
      if (hasPrevHandSample && dt > 1e-4) {
        _handVelR_root.subVectors(_handPosR_root, _prevHandPosR_root).multiplyScalar(1 / dt);
        _handVelL_root.subVectors(_handPosL_root, _prevHandPosL_root).multiplyScalar(1 / dt);
      } else {
        _handVelR_root.set(0, 0, 0);
        _handVelL_root.set(0, 0, 0);
      }
      _prevHandPosR_root.copy(_handPosR_root);
      _prevHandPosL_root.copy(_handPosL_root);
      hasPrevHandSample = true;

      const dispR = _handDeltaR_root.length();
      const dispL = _handDeltaL_root.length();
      const spdR = Math.min(40, _handVelR_root.length());
      const spdL = Math.min(40, _handVelL_root.length());
      const actR = dispR + spdR * 0.18;
      const actL = dispL + spdL * 0.18;
      const rawWeightL = ((actL + 0.25) / (actR + actL + 0.50)) * (1 - earlyInspectGunW);
      if (isFirstSample && earlyInspectGunW > 0.9) {
        smoothHandWeightL = 0;
      } else {
        smoothHandWeightL = THREE.MathUtils.damp(smoothHandWeightL, rawWeightL, 10, dt);
      }

      _focusRoot
        .copy(_handPosR_root)
        .multiplyScalar(1 - smoothHandWeightL)
        .addScaledVector(_handPosL_root, smoothHandWeightL);

      // During early inspect, aim focus up & forward from the right grip toward the weapon body/receiver
      if (earlyInspectGunW > 0.001) {
        const liftY = weaponId === 'awp' ? 2.4 : weaponId === 'm870' ? 2.2 : 2.6;
        const fwdZ = weaponId === 'awp' ? 3.2 : weaponId === 'm870' ? 2.6 : 2.8;
        _focusRoot.y += liftY * earlyInspectGunW;
        _focusRoot.z -= fwdZ * earlyInspectGunW;
      }

      // Transform weighted focus into yaw-canceled facing space (head already cancels waist bladeYaw)
      _focusRoot.x += preset.rootOffset[0];
      _focusRoot.y += preset.rootOffset[1] + preset.hipOffsetY;
      _focusRoot.z += preset.rootOffset[2] - preset.pocketDepth;
      const bodyBladeYaw = isThirdPerson ? THREE.MathUtils.lerp(-0.34, -0.18, adsBlend) : -0.18;
      const cb = Math.cos(bodyBladeYaw);
      const sb = Math.sin(bodyBladeYaw);
      const wpX = 1.35 + smoothWeaponOffsetX;
      const wpY = -4.55 + 1.85;
      const wpZ = -2.95 - 1.1;
      const wpFaceX = wpX * cb + wpZ * sb;
      const wpFaceZ = -wpX * sb + wpZ * cb;
      _focusBody.set(
        wpFaceX + _focusRoot.x,
        wpY + _focusRoot.y,
        wpFaceZ + _focusRoot.z,
      );

      // Head eye origin in facing space sits at (0, 3.5, -3.5)
      const dx = _focusBody.x;
      const dy = _focusBody.y - 3.5;
      const dz = Math.max(2.5, -(_focusBody.z + 3.5));
      const horizDist = Math.max(2.5, Math.hypot(dx, dz));
      inspectYaw = THREE.MathUtils.clamp(-Math.atan2(dx, dz) * 1.05, -0.62, 0.62);
      inspectPitch = THREE.MathUtils.clamp(Math.atan2(dy, horizDist) * 0.65, -0.46, 0.36);
      inspectRoll = THREE.MathUtils.clamp(inspectYaw * 0.30, -0.22, 0.22);
      hasInspectHandFocus = true;
    } else {
      hasPrevHandSample = false;
      if (!isHandTrackingAction) {
        smoothHandWeightL = THREE.MathUtils.damp(smoothHandWeightL, 0.5, 10, dt);
      }
    }

    if (isThirdPerson) {
      const baseX = adsBlend > 0.01 ? -0.02 * adsBlend : 0;
      const baseY = 0;
      const baseZ = adsBlend > 0.01 ? -0.18 * adsBlend : 0;
      if (hasInspectHandFocus && smoothInspectHeadBlend > 0.005) {
        _targetHeadAnimRot.set(
          THREE.MathUtils.lerp(baseX, inspectPitch, smoothInspectHeadBlend),
          THREE.MathUtils.lerp(baseY, inspectYaw, smoothInspectHeadBlend),
          THREE.MathUtils.lerp(baseZ, inspectRoll, smoothInspectHeadBlend),
        );
      } else {
        // Immediately return straight to neutral/ADS base pose when inspect or reload finishes
        _targetHeadAnimRot.set(baseX, baseY, baseZ);
      }
    } else if (headAnimRot) {
      _targetHeadAnimRot.set(headAnimRot.x, headAnimRot.y, headAnimRot.z);
    } else if (loadedWeapon) {
      loadedWeapon.getCameraRotationOffset(_fallbackHeadCamRot);
      _targetHeadAnimRot.copy(_fallbackHeadCamRot);
    } else {
      _targetHeadAnimRot.set(0, 0, 0);
    }
    if (!isThirdPerson) {
      if (hasInspectHandFocus && smoothInspectHeadBlend > 0.005) {
        _targetHeadAnimRot.set(
          THREE.MathUtils.lerp(_targetHeadAnimRot.x, inspectPitch, smoothInspectHeadBlend),
          THREE.MathUtils.lerp(_targetHeadAnimRot.y, inspectYaw, smoothInspectHeadBlend),
          THREE.MathUtils.lerp(_targetHeadAnimRot.z, inspectRoll, smoothInspectHeadBlend),
        );
      } else if (weaponId === 'm870' && rawClipName && rawClipName.includes('draw')) {
        _targetHeadAnimRot.x += -0.035;
        _targetHeadAnimRot.z += 0.015;
      }
    }
    const headDamp = hasInspectHandFocus && smoothInspectHeadBlend > 0.05
      ? 12
      : !isHandTrackingAction
        ? 14
        : isThirdPerson
          ? 14
          : rawClipName
            ? 18
            : 12;
    _smoothHeadAnimRot.x = THREE.MathUtils.damp(_smoothHeadAnimRot.x, _targetHeadAnimRot.x, headDamp, dt);
    _smoothHeadAnimRot.y = THREE.MathUtils.damp(_smoothHeadAnimRot.y, _targetHeadAnimRot.y, headDamp, dt);
    _smoothHeadAnimRot.z = THREE.MathUtils.damp(_smoothHeadAnimRot.z, _targetHeadAnimRot.z, headDamp, dt);

    applyTacticalHumanoidPose({
      humanoid,
      phase: stridePhase + Math.PI,
      walkSpeed: anim.smoothSpeed,
      groundedBlend: anim.smoothGrounded,
      sprintBlendOverride: anim.smoothSprint,
      crouchBlend: anim.smoothCrouch,
      fwdNorm: dir.fwdNorm,
      strafeNorm: dir.strafeNorm,
      accelFwd: anim.smoothAccelFwd,
      accelStrafe: anim.smoothAccelStrafe,
      turnRate: anim.smoothTurnRate,
      velY: anim.smoothVelY,
      landSquash: anim.landSquash,
      breathTime: elapsedSec,
      aimPitch: isThirdPerson ? anim.smoothPitch : 0,
      recoilAmt: anim.recoilAmt,
      lowReady: isThirdPerson ? anim.smoothLowReady : 0,
      weaponPivot,
      weaponSocket,
      weaponPreset: preset,
      headOffsetRot: _smoothHeadAnimRot,
      skipArmIk: true,
      weaponOffsetX: smoothWeaponOffsetX,
      weaponLiftY: 1.85,
      weaponOffsetZ: -1.1,
      bladeYaw: isThirdPerson ? THREE.MathUtils.lerp(-0.34, -0.18, adsBlend) : -0.18,
      aimLockBlend: smoothAimBrace,
    });

    // Update living eyes on player character (locks onto weapon or active hands during inspect/reload, plus turn-lead & blinks)
    if (humanoid.eyes && isThirdPerson) {
      let hasInspectEyeTarget = false;
      if (hasInspectHandFocus && smoothInspectHeadBlend > 0.08 && loadedWeapon) {
        group.updateMatrixWorld(true);
        if (loadedWeapon.getHandGripWorldPositions(_handWorldR, _handWorldL)) {
          _inspectFocusWorld
            .copy(_handWorldR)
            .multiplyScalar(1 - smoothHandWeightL)
            .addScaledVector(_handWorldL, smoothHandWeightL);
          if (earlyInspectGunW > 0.001) {
            // Shift eye target slightly up & forward onto the weapon receiver instead of the right wrist/left hand
            const liftY = weaponId === 'awp' ? 2.4 : weaponId === 'm870' ? 2.2 : 2.6;
            const fwdZ = weaponId === 'awp' ? 3.2 : weaponId === 'm870' ? 2.6 : 2.8;
            _tetherShoulderR.set(0, liftY * earlyInspectGunW, -fwdZ * earlyInspectGunW);
            _tetherShoulderR.applyQuaternion(group.quaternion).multiplyScalar(humanoid.root.scale.x);
            _inspectFocusWorld.add(_tetherShoulderR);
          }
          hasInspectEyeTarget = true;
        }
      }
      if (loadedWeapon) {
        loadedWeapon.getCameraRotationOffset(_fallbackHeadCamRot);
      } else {
        _fallbackHeadCamRot.set(0, 0, 0);
      }
      humanoid.eyes.update({
        dt,
        targetWorldPos: hasInspectEyeTarget ? _inspectFocusWorld : null,
        lookX: isHandTrackingAction ? THREE.MathUtils.clamp(-_fallbackHeadCamRot.y * 1.6, -0.75, 0.75) : 0,
        lookY: isHandTrackingAction ? THREE.MathUtils.clamp(_fallbackHeadCamRot.x * 1.6, -0.75, 0.75) : 0,
        turnRate: anim.smoothTurnRate,
        headPitch: anim.smoothPitch,
        aiming: adsBlend > 0.35,
        firing,
        reloading,
        alertness: hasInspectEyeTarget ? 0.65 : adsBlend > 0.35 ? 0.85 : firing ? 0.9 : 0.28,
        elapsedSec,
      });
    }

    // Early inspect (TPP/FRONT): smoothly lower the left hand down to the exact lobby side-hang pose
    // on weapons whose authored inspect animation drops the left hand off-screen before grabbing the gun/mag,
    // then glide seamlessly straight onto the weapon using C2-continuous smootherstep curves.
    const smootherstep01 = (e0: number, e1: number, x: number): number => {
      const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
      return t * t * t * (t * (t * 6 - 15) + 10);
    };
    const earlyInspectLobbyHandW =
      !isThirdPerson || !isInspecting
        ? 0
        : weaponId === 'ak47'
          ? smootherstep01(0.04, 0.32, clipTime) *
            (1 - smootherstep01(1.42, 1.84, clipTime))
          : weaponId === 'm870'
            ? smootherstep01(0.04, 0.32, clipTime) *
              (1 - smootherstep01(1.70, 2.36, clipTime))
            : 0;
    if (loadedWeapon) {
      if (earlyInspectLobbyHandW > 0.001) {
        group.updateMatrixWorld(true);
        const breathL = Math.sin(elapsedSec * 1.9);
        const swayL = Math.sin(elapsedSec * 0.95);
        const shoulderX = weaponId === 'm870' ? -5.85 : -5.65;
        _lobbyShoulderL.set(shoulderX, -2.0, 0.0).applyMatrix4(humanoid.body.matrixWorld);
        _lobbyHandL
          .set(-7.6 - breathL * 0.12, -9.8 + breathL * 0.14, -1.6 + swayL * 0.22)
          .applyMatrix4(humanoid.body.matrixWorld);
        humanoid.body.getWorldQuaternion(_lobbyBodyQuat);
        const swingArcWorld = (weaponId === 'm870' ? 2.4 : 0) * humanoid.root.scale.x;
        loadedWeapon.blendLeftHandToLobbyPose(
          _lobbyShoulderL,
          _lobbyHandL,
          _lobbyBodyQuat,
          earlyInspectLobbyHandW,
          swingArcWorld,
          dt,
        );
      } else {
        // Reset internal smoothing state cleanly when outside the lobby-hand transition window
        loadedWeapon.blendLeftHandToLobbyPose(_lobbyShoulderL, _lobbyHandL, _lobbyBodyQuat, 0, 0, dt);
      }
    }

    // Keep M870 left arm cleanly outside the torso box while reaching up to grab the shotgun in early inspect
    if (isThirdPerson && loadedWeapon && weaponId === 'm870' && isInspecting && clipTime < 2.85) {
      group.updateMatrixWorld(true);
      _lobbyBodyInv.copy(humanoid.body.matrixWorld).invert();
      const pushFade = 1 - smootherstep01(2.48, 2.80, clipTime);
      loadedWeapon.pushLeftArmOutOfBodyBox(humanoid.body.matrixWorld, _lobbyBodyInv, 1.8, dt, pushFade);
    } else if (loadedWeapon && weaponId === 'm870') {
      loadedWeapon.pushLeftArmOutOfBodyBox(humanoid.body.matrixWorld, _lobbyBodyInv, 1.8, dt, 0);
    }

    // Softly tether far FPS-animated hands closer to the shoulders during TPP/FRONT draw/other clips
    if (isThirdPerson && loadedWeapon && (rawClipName !== null || loadedWeapon.hasActiveTether())) {
      group.updateMatrixWorld(true);
      _tetherShoulderR.set(4.0, -2.0, 0).applyMatrix4(humanoid.body.matrixWorld);
      _tetherShoulderL.set(-4.0, -2.0, 0).applyMatrix4(humanoid.body.matrixWorld);
      const pxWorld = humanoid.root.scale.x;
      const tetherSoftStart = 12.0 * pxWorld;
      const tetherMaxExtra = 3.0 * pxWorld;
      loadedWeapon.applyHandShoulderTether(
        _tetherShoulderR,
        _tetherShoulderL,
        dt,
        tetherSoftStart,
        tetherMaxExtra,
        earlyInspectLobbyHandW > 0.01,
      );
    }
  };

  return {
    group,
    update,
    triggerRecoil: () => {
      anim.recoilAmt = 1;
      firingHoldTimer = Math.max(firingHoldTimer, 0.28);
    },
    getMuzzleWorldPosition: (out: THREE.Vector3) => {
      if (!loadedWeapon) return false;
      group.updateMatrixWorld(true);
      loadedWeapon.getMuzzleWorldPosition(out);
      return true;
    },
    getShellWorldTransform: (posOut: THREE.Vector3, quatOut: THREE.Quaternion) => {
      if (!loadedWeapon) return false;
      group.updateMatrixWorld(true);
      return loadedWeapon.getShellWorldTransform(posOut, quatOut);
    },
    setAdditionalMagHidden: (hidden: boolean) => {
      additionalMagHiddenState = hidden;
      loadedWeapon?.setAdditionalMagHidden(hidden);
    },
    playAction: (clipName: string, opts?: any) => {
      if (loadedWeapon) {
        loadedWeapon.playAction(clipName, opts);
      } else {
        pendingAction = { clipName, opts };
      }
    },
    dispose: () => {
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
    },
  };
}

export interface DetachedWeaponDrop {
  pivot: THREE.Group;
  worldPos: THREE.Vector3;
  worldQuat: THREE.Quaternion;
  dispose: () => void;
}

export interface EnemyBotRig {
  group: THREE.Group;
  humanoid: MinecraftHumanoidRig;
  weaponId: 'ak47' | 'm870';
  scaleMultiplier: number;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  arm: THREE.Group;
  bodyMeshes: THREE.Mesh[];
  setPose: (params: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    aimPitch: number;
    walkSpeed: number;
    velX?: number;
    velZ?: number;
    velY?: number;
    grounded?: boolean;
    crouch?: boolean;
    reloading?: boolean;
    lowReady?: number;
    phase: number;
    elapsedSec: number;
    dt: number;
    lookTargetWorld?: THREE.Vector3 | null;
    firing?: boolean;
    hurt?: boolean;
    blinded?: boolean;
    alertness?: number;
  }) => void;
  triggerRecoil: () => void;
  playAction: (clipName: string, opts?: any) => void;
  setAdditionalMagHidden: (hidden: boolean) => void;
  detachWeapon: () => DetachedWeaponDrop | null;
  dispose: () => void;
}

export function createEnemyBot(
  variant: 'raider' | 'heavy' = 'raider',
  gearOverride?: Partial<EquippedArmorGear>,
  armorSeed = 0,
  weaponId: 'ak47' | 'm870' = 'ak47',
): EnemyBotRig {
  const group = new THREE.Group();
  const scaleMultiplier = variant === 'heavy' ? 1.12 : 1.0;
  const skinTex = createPlayerSkinTexture(getSkinSpec('terrorist'));
  const humanoid = createMinecraftHumanoid(skinTex, {
    castShadow: true,
    receiveShadow: true,
    scaleMultiplier,
    articulatedLegs: true,
  });

  // Replace humanoid arms with full, exact FPS animated hands (matching player TPP/FRONT rig)
  humanoid.rightArm.visible = false;
  humanoid.leftArm.visible = false;

  // Equip bots with the exact provided Bedrock armor & helmet models matched directly to their body/head/arms
  const botGear: EquippedArmorGear = {
    ...pickBotArmorPreset(variant, armorSeed),
    ...(gearOverride ?? {}),
  };
  const armorHandle = attachArmorToHumanoid(humanoid, botGear, {
    castShadow: false,
    receiveShadow: false,
    onMounted: () => {
      humanoid.rightArm.visible = false;
      humanoid.leftArm.visible = false;
    },
  });

  // Rotate humanoid so its -Z front faces +Z toward the player (matching game yaw atan2)
  humanoid.root.rotation.y = Math.PI;
  group.add(humanoid.root);

  // Mount body-parented FPS shouldered weapon pivot so real FPS hands stay locked on grip/handguard/mag
  const preset = WEAPON_HOLD_PRESETS[weaponId];
  const weaponPivot = new THREE.Group();
  weaponPivot.name = 'fps_weapon_pivot';
  humanoid.body.add(weaponPivot);

  const weaponSocket = new THREE.Group();
  weaponSocket.name = 'fps_weapon_socket';
  weaponSocket.position.set(0, preset.hipOffsetY, -preset.pocketDepth);
  weaponPivot.add(weaponSocket);

  let disposed = false;
  let weaponDetached = false;
  let loadedWeapon: Ak47Rig | null = null;
  let pendingAction: { clipName: string; opts?: any } | null = null;
  let additionalMagHiddenState = false;
  let smoothLowReady = 0;
  let botFiringHoldTimer = 0;
  let botAimBrace = 0;
  const _targetHeadAnimRot = new THREE.Vector3();
  const _smoothHeadAnimRot = new THREE.Vector3();
  const _tetherShoulderR = new THREE.Vector3();
  const _tetherShoulderL = new THREE.Vector3();
  const anim = createTacticalAnimState();

  const botHandWidthScale = THREE.MathUtils.clamp(
    3.25 / (4 * (1 / 16) * preset.scaleMultiplier),
    1.0,
    1.50,
  );
  void loadWeaponRig(weaponId, {
    showHands: true,
    handTexture: skinTex,
    handBackTrim: 0,
    handWidthScale: botHandWidthScale,
    scaleMultiplier: preset.scaleMultiplier,
    castShadow: true,
    receiveShadow: false,
  })
    .then((rig) => {
      if (disposed || weaponDetached) {
        rig.dispose();
        return;
      }
      rig.root.position.set(preset.rootOffset[0], preset.rootOffset[1], preset.rootOffset[2]);
      rig.update(0);
      rig.setAdditionalMagHidden(additionalMagHiddenState);
      if (pendingAction) {
        rig.playAction(pendingAction.clipName, pendingAction.opts);
        pendingAction = null;
      }
      loadedWeapon = rig;
      weaponSocket.add(rig.root);
    })
    .catch(() => {
      // Ignore asset load failure gracefully
    });

  // Apply initial idle tactical FPS stance immediately so frame 0 looks crisp
  applyTacticalHumanoidPose({
    humanoid,
    phase: 0,
    walkSpeed: 0,
    groundedBlend: 1,
    breathTime: 0,
    aimPitch: 0,
    weaponPivot,
    weaponSocket,
    weaponPreset: preset,
    skipArmIk: true,
    weaponLiftY: 1.85,
    weaponOffsetZ: -1.1,
  });

  const setPose: EnemyBotRig['setPose'] = ({
    x,
    y,
    z,
    yaw,
    aimPitch,
    walkSpeed,
    velX,
    velZ,
    velY = 0,
    grounded = true,
    crouch = false,
    reloading = false,
    lowReady = 0,
    elapsedSec,
    dt,
    lookTargetWorld = null,
    firing = false,
    hurt = false,
    blinded = false,
    alertness = 0.25,
  }) => {
    const safeDt = Math.max(dt, 1e-4);
    let vx = velX ?? 0;
    let vz = velZ ?? 0;
    let turnRate = 0;
    if (anim.hasPrev) {
      if (velX === undefined || velZ === undefined) {
        vx = (x - anim.prevX) / safeDt;
        vz = (z - anim.prevZ) / safeDt;
      }
      turnRate = THREE.MathUtils.clamp(wrapAngleDelta(yaw - anim.prevYaw) / safeDt, -5, 5);
    }
    anim.prevX = x;
    anim.prevZ = z;
    anim.prevYaw = yaw;
    anim.hasPrev = true;

    // Project world velocity onto bot facing axes (bot forward = (sin(yaw), cos(yaw)), right = (-cos(yaw), sin(yaw)))
    const rawFwd = vx * Math.sin(yaw) + vz * Math.cos(yaw);
    const rawStrafe = -vx * Math.cos(yaw) + vz * Math.sin(yaw);
    const rawSpeed = Math.max(walkSpeed, Math.hypot(vx, vz));

    // Advance weapon animation clip first so hands, mag & camera-bone eye-lock are on the current frame
    if (loadedWeapon) {
      loadedWeapon.update(dt);
    }

    const rawClipName = loadedWeapon ? loadedWeapon.getActiveAction() : null;
    const botClipLower = rawClipName ? rawClipName.toLowerCase() : '';
    const botIsFireAnim =
      botClipLower.includes('fire') ||
      botClipLower.includes('shoot') ||
      botClipLower.includes('bolt');
    if (firing || botIsFireAnim) {
      botFiringHoldTimer = Math.max(botFiringHoldTimer, 0.22);
    } else if (botFiringHoldTimer > 0) {
      botFiringHoldTimer = Math.max(0, botFiringHoldTimer - safeDt);
    }
    const botShootingBrace = !reloading && (firing || botIsFireAnim || botFiringHoldTimer > 0);
    botAimBrace = THREE.MathUtils.damp(
      botAimBrace,
      botShootingBrace ? 1 : 0,
      botShootingBrace ? 20 : 8,
      safeDt,
    );

    const dir = stepTacticalLocomotion(anim, {
      rawSpeed,
      rawFwd,
      rawStrafe,
      turnRate,
      aimPitch,
      crouch: crouch ? 1 : 0,
      grounded,
      velY,
      lowReady: reloading ? 0.14 : botShootingBrace ? 0 : lowReady,
      recoilDecay: variant === 'heavy' ? 11 : 15,
      dt: safeDt,
    });
    smoothLowReady = anim.smoothLowReady;

    group.position.set(x, y, z);
    group.rotation.y = yaw;

    _targetHeadAnimRot.set(0, 0, 0);
    const headDamp = 14;
    _smoothHeadAnimRot.x = THREE.MathUtils.damp(_smoothHeadAnimRot.x, _targetHeadAnimRot.x, headDamp, safeDt);
    _smoothHeadAnimRot.y = THREE.MathUtils.damp(_smoothHeadAnimRot.y, _targetHeadAnimRot.y, headDamp, safeDt);
    _smoothHeadAnimRot.z = THREE.MathUtils.damp(_smoothHeadAnimRot.z, _targetHeadAnimRot.z, headDamp, safeDt);

    applyTacticalHumanoidPose({
      humanoid,
      phase: anim.walkPhase,
      walkSpeed: anim.smoothSpeed,
      groundedBlend: anim.smoothGrounded,
      sprintBlendOverride: anim.smoothSprint,
      crouchBlend: anim.smoothCrouch,
      fwdNorm: dir.fwdNorm,
      strafeNorm: dir.strafeNorm,
      accelFwd: anim.smoothAccelFwd,
      accelStrafe: anim.smoothAccelStrafe,
      turnRate: anim.smoothTurnRate,
      velY: anim.smoothVelY,
      landSquash: anim.landSquash,
      breathTime: elapsedSec,
      aimPitch: anim.smoothPitch,
      recoilAmt: anim.recoilAmt,
      lowReady: smoothLowReady,
      weaponPivot,
      weaponSocket,
      weaponPreset: preset,
      headOffsetRot: _smoothHeadAnimRot,
      skipArmIk: true,
      weaponLiftY: 1.85,
      weaponOffsetZ: -1.1,
      aimLockBlend: botAimBrace,
    });

    if (humanoid.eyes) {
      if (lookTargetWorld) {
        group.updateMatrixWorld(true);
      }
      humanoid.eyes.update({
        dt: safeDt,
        targetWorldPos: lookTargetWorld,
        turnRate: anim.smoothTurnRate,
        headPitch: anim.smoothPitch,
        alertness,
        aiming: alertness > 0.6 && !reloading && !blinded,
        firing,
        reloading,
        hurt,
        blinded,
        elapsedSec,
      });
    }

    // Softly tether far FPS-animated hands closer to the bot shoulders during active weapon animations
    if (loadedWeapon && (rawClipName !== null || loadedWeapon.hasActiveTether())) {
      group.updateMatrixWorld(true);
      _tetherShoulderR.set(4.0, -2.0, 0).applyMatrix4(humanoid.body.matrixWorld);
      _tetherShoulderL.set(-4.0, -2.0, 0).applyMatrix4(humanoid.body.matrixWorld);
      const pxWorld = humanoid.root.scale.x;
      loadedWeapon.applyHandShoulderTether(
        _tetherShoulderR,
        _tetherShoulderL,
        safeDt,
        11.5 * pxWorld,
        3.0 * pxWorld,
      );
    }
  };

  const triggerRecoil = () => {
    anim.recoilAmt = 1;
    botFiringHoldTimer = Math.max(botFiringHoldTimer, 0.28);
  };

  const playAction = (clipName: string, opts?: any) => {
    // Safety guard: bots never play inspect animations
    if (clipName.toLowerCase().includes('inspect')) return;
    if (loadedWeapon) {
      loadedWeapon.playAction(clipName, opts);
    } else if (!weaponDetached) {
      pendingAction = { clipName, opts };
    }
  };

  const setAdditionalMagHidden = (hidden: boolean) => {
    additionalMagHiddenState = hidden;
    loadedWeapon?.setAdditionalMagHidden(hidden);
  };

  const detachWeapon = (): DetachedWeaponDrop | null => {
    weaponDetached = true;
    if (!loadedWeapon) return null;
    const weapon = loadedWeapon;
    loadedWeapon = null;
    // Hide FPS skin hands so dropped ground weapons do not carry disembodied floating hands
    weapon.setHandsVisible(false);

    group.updateMatrixWorld(true);
    const worldPos = new THREE.Vector3();
    const worldQuat = new THREE.Quaternion();
    const worldScale = new THREE.Vector3();
    weapon.root.getWorldPosition(worldPos);
    weapon.root.getWorldQuaternion(worldQuat);
    weapon.root.getWorldScale(worldScale);

    // Compute weaponSocket center so the dropped gun tumbles naturally around its receiver/center of mass
    const socketPos = new THREE.Vector3();
    const socketQuat = new THREE.Quaternion();
    const socketScale = new THREE.Vector3();
    weaponSocket.getWorldPosition(socketPos);
    weaponSocket.getWorldQuaternion(socketQuat);
    weaponSocket.getWorldScale(socketScale);

    weaponSocket.remove(weapon.root);

    const pivot = new THREE.Group();
    pivot.name = 'dropped_weapon_pivot';
    pivot.scale.copy(socketScale);
    pivot.position.copy(socketPos);
    pivot.quaternion.copy(socketQuat);
    // Keep exact rootOffset inside pivot so frame 0 matches the bot's hand seamlessly
    weapon.root.position.set(preset.rootOffset[0], preset.rootOffset[1], preset.rootOffset[2]);
    weapon.root.rotation.set(0, 0, 0);
    weapon.root.scale.set(1, 1, 1);
    pivot.add(weapon.root);

    return {
      pivot,
      worldPos: socketPos,
      worldQuat: socketQuat,
      dispose: () => {
        pivot.remove(weapon.root);
        weapon.dispose();
      },
    };
  };

  return {
    group,
    humanoid,
    weaponId,
    scaleMultiplier,
    leftLeg: humanoid.leftLeg,
    rightLeg: humanoid.rightLeg,
    arm: humanoid.rightArm,
    bodyMeshes: humanoid.bodyMeshes,
    setPose,
    triggerRecoil,
    playAction,
    setAdditionalMagHidden,
    detachWeapon,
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
    lookTargetWorld?: THREE.Vector3 | null;
    aiming?: boolean;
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
    articulatedLegs: true,
  });

  // Rotate humanoid so its local -Z front turns into +Z, matching game yaw (+PI)
  humanoid.root.rotation.y = Math.PI;
  group.add(humanoid.root);

  const armorHandle = attachArmorToHumanoid(humanoid, gear, {
    castShadow: true,
    receiveShadow: false,
  });

  const preset = WEAPON_HOLD_PRESETS[weaponId];
  const weaponPivot = new THREE.Group();
  weaponPivot.name = 'fps_weapon_pivot';
  humanoid.body.add(weaponPivot);

  const weaponSocket = new THREE.Group();
  weaponSocket.name = 'fps_weapon_socket';
  weaponSocket.position.set(0, preset.hipOffsetY, -preset.pocketDepth);
  weaponPivot.add(weaponSocket);

  let disposed = false;
  let loadedWeapon: Ak47Rig | null = null;
  void loadWeaponRig(weaponId, {
    showHands: false,
    scaleMultiplier: preset.scaleMultiplier,
    castShadow: true,
    receiveShadow: false,
  })
    .then((rig) => {
      if (disposed) {
        rig.dispose();
        return;
      }
      rig.root.position.set(preset.rootOffset[0], preset.rootOffset[1], preset.rootOffset[2]);
      loadedWeapon = rig;
      weaponSocket.add(rig.root);
    })
    .catch(() => {
      // Ignore asset load failure gracefully
    });

  const anim = createTacticalAnimState();
  applyTacticalHumanoidPose({
    humanoid,
    phase: 0,
    walkSpeed: 0,
    groundedBlend: 1,
    breathTime: 0,
    aimPitch: 0,
    weaponPivot,
    weaponSocket,
    weaponPreset: preset,
  });

  const setPose: DuelOpponentRig['setPose'] = ({
    x,
    y,
    z,
    yaw,
    pitch,
    crouch,
    walkSpeed,
    dt,
    lookTargetWorld = null,
    aiming = false,
  }) => {
    const safeDt = Math.max(dt, 1e-4);
    anim.breathTime += dt;
    let vx = 0;
    let vz = 0;
    let turnRate = 0;
    if (anim.hasPrev) {
      vx = (x - anim.prevX) / safeDt;
      vz = (z - anim.prevZ) / safeDt;
      turnRate = THREE.MathUtils.clamp(wrapAngleDelta(yaw - anim.prevYaw) / safeDt, -5, 5);
    }
    anim.prevX = x;
    anim.prevZ = z;
    anim.prevYaw = yaw;
    anim.hasPrev = true;

    // Opponent camera forward in Three.js yaw is (-sin(yaw), -cos(yaw)); right is (cos(yaw), -sin(yaw))
    const rawFwd = -vx * Math.sin(yaw) - vz * Math.cos(yaw);
    const rawStrafe = vx * Math.cos(yaw) - vz * Math.sin(yaw);
    const rawSpeed = Math.max(walkSpeed, Math.hypot(vx, vz));

    const dir = stepTacticalLocomotion(anim, {
      rawSpeed,
      rawFwd,
      rawStrafe,
      turnRate,
      aimPitch: pitch,
      crouch: crouch ? 1 : 0,
      grounded: true,
      lowReady: 0,
      recoilDecay: 15,
      dt: safeDt,
    });

    group.position.set(x, y, z);
    group.rotation.y = yaw + Math.PI;

    applyTacticalHumanoidPose({
      humanoid,
      phase: anim.walkPhase,
      walkSpeed: anim.smoothSpeed,
      groundedBlend: anim.smoothGrounded,
      sprintBlendOverride: anim.smoothSprint,
      crouchBlend: anim.smoothCrouch,
      fwdNorm: dir.fwdNorm,
      strafeNorm: dir.strafeNorm,
      accelFwd: anim.smoothAccelFwd,
      accelStrafe: anim.smoothAccelStrafe,
      turnRate: anim.smoothTurnRate,
      breathTime: anim.breathTime,
      aimPitch: anim.smoothPitch,
      recoilAmt: anim.recoilAmt,
      weaponPivot,
      weaponSocket,
      weaponPreset: preset,
    });

    if (humanoid.eyes) {
      if (lookTargetWorld) group.updateMatrixWorld(true);
      humanoid.eyes.update({
        dt: safeDt,
        targetWorldPos: lookTargetWorld,
        turnRate: anim.smoothTurnRate,
        headPitch: anim.smoothPitch,
        aiming,
        firing: anim.recoilAmt > 0.3,
        alertness: aiming ? 0.9 : 0.65,
        elapsedSec: anim.breathTime,
      });
    }

    if (loadedWeapon) {
      loadedWeapon.update(dt);
    }
  };

  const triggerRecoil = () => {
    anim.recoilAmt = 1;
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

  const preset = WEAPON_HOLD_PRESETS[weaponId];
  const weaponSocket = new THREE.Group();
  weaponSocket.rotation.order = 'XYZ';
  weaponSocket.rotation.set(-baseRightArmX, -0.12, 0);
  weaponSocket.position.set(weaponId === 'awp' ? -0.45 : weaponId === 'm870' ? -0.52 : -0.6, -1.0, weaponId === 'awp' ? -0.8 : weaponId === 'm870' ? -0.6 : -0.5);
  humanoid.rightItem.add(weaponSocket);

  let disposed = false;
  let loadedWeapon: Ak47Rig | null = null;
  void loadWeaponRig(weaponId, {
    showHands: false,
    scaleMultiplier: preset.scaleMultiplier,
    castShadow: true,
    receiveShadow: false,
  })
    .then((rig) => {
      if (disposed) {
        rig.dispose();
        return;
      }
      rig.root.position.set(
        preset.rootOffset[0],
        preset.rootOffset[1],
        preset.rootOffset[2],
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

export { ARENA_HALF, PLAYABLE_BOUND, getArenaTerrainY };

export interface ArenaBuild {
  group: THREE.Group;
  colliders: ArenaCollider[];
  update?: (timeSec: number, playerFootPos?: THREE.Vector3) => void;
  dispose: () => void;
}

export function createFragGrenadeMesh(): {
  group: THREE.Group;
  ledMat: THREE.MeshStandardMaterial;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const bodyGeo = new THREE.BoxGeometry(0.24, 0.3, 0.24);
  const bandGeo = new THREE.BoxGeometry(0.26, 0.06, 0.26);
  const capGeo = new THREE.BoxGeometry(0.14, 0.09, 0.14);
  const spoonGeo = new THREE.BoxGeometry(0.05, 0.24, 0.07);
  const ringGeo = new THREE.BoxGeometry(0.09, 0.09, 0.03);
  geos.push(bodyGeo, bandGeo, capGeo, spoonGeo, ringGeo);

  const oliveMat = new THREE.MeshStandardMaterial({ color: '#4c5f42', roughness: 0.72, metalness: 0.18 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#d4a63f', roughness: 0.35, metalness: 0.75 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#78808a', roughness: 0.42, metalness: 0.75 });
  const ledMat = new THREE.MeshStandardMaterial({
    color: '#ff3b30',
    emissive: '#ff3b30',
    emissiveIntensity: 1.6,
    roughness: 0.25,
  });
  mats.push(oliveMat, goldMat, steelMat, ledMat);

  const body = new THREE.Mesh(bodyGeo, oliveMat);
  const band = new THREE.Mesh(bandGeo, goldMat);
  band.position.y = 0.07;
  const cap = new THREE.Mesh(capGeo, steelMat);
  cap.position.y = 0.18;
  const spoon = new THREE.Mesh(spoonGeo, steelMat);
  spoon.position.set(0.13, 0.04, 0);
  const ring = new THREE.Mesh(ringGeo, goldMat);
  ring.position.set(-0.11, 0.17, 0);
  const led = new THREE.Mesh(ringGeo, ledMat);
  led.scale.set(0.6, 0.6, 1.4);
  led.position.set(0, 0.23, 0.05);

  group.add(body, band, cap, spoon, ring, led);
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });

  return {
    group,
    ledMat,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export function createFlashbangMesh(): {
  group: THREE.Group;
  ledMat: THREE.MeshStandardMaterial;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const bodyGeo = new THREE.BoxGeometry(0.2, 0.36, 0.2);
  const stripeGeo = new THREE.BoxGeometry(0.215, 0.09, 0.215);
  const whiteGeo = new THREE.BoxGeometry(0.215, 0.05, 0.215);
  const capGeo = new THREE.BoxGeometry(0.13, 0.09, 0.13);
  const spoonGeo = new THREE.BoxGeometry(0.045, 0.26, 0.065);
  geos.push(bodyGeo, stripeGeo, whiteGeo, capGeo, spoonGeo);

  const canisterMat = new THREE.MeshStandardMaterial({ color: '#9ca4ae', roughness: 0.4, metalness: 0.72 });
  const blueBandMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.38, metalness: 0.25 });
  const whiteBandMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4, metalness: 0.1 });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: '#4b525c', roughness: 0.45, metalness: 0.75 });
  const ledMat = new THREE.MeshStandardMaterial({
    color: '#7dd3fc',
    emissive: '#38bdf8',
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  mats.push(canisterMat, blueBandMat, whiteBandMat, darkSteelMat, ledMat);

  const body = new THREE.Mesh(bodyGeo, canisterMat);
  const blueBand = new THREE.Mesh(stripeGeo, blueBandMat);
  blueBand.position.y = 0.05;
  const whiteBand = new THREE.Mesh(whiteGeo, whiteBandMat);
  whiteBand.position.y = -0.07;
  const cap = new THREE.Mesh(capGeo, darkSteelMat);
  cap.position.y = 0.21;
  const spoon = new THREE.Mesh(spoonGeo, darkSteelMat);
  spoon.position.set(0.11, 0.04, 0);
  const led = new THREE.Mesh(whiteGeo, ledMat);
  led.scale.set(0.42, 0.9, 0.42);
  led.position.y = 0.26;

  group.add(body, blueBand, whiteBand, cap, spoon, led);
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });

  return {
    group,
    ledMat,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export function createBlockForceArena(
  maxAnisotropy = 4,
  mapId: ArenaMapId = 'emerald_island',
): ArenaBuild {
  setActiveArenaMap(mapId);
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
  const sandMat = loadMat('sand', 0.96, 0.01);
  const dirtMat = loadMat('dirt', 0.96, 0.01);
  const grassSideMat = loadMat('grass_trim', 0.93, 0.01);
  const grassTopMat = loadMat('grass_top', 0.94, 0.01);
  const grassBlockMats: THREE.Material[] = [
    grassSideMat,
    grassSideMat,
    grassTopMat,
    dirtMat,
    grassSideMat,
    grassSideMat,
  ];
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

  const glowTex = createPixelBlockTexture('glowstone', maxAnisotropy);
  texs.push(glowTex);
  const lanternMat = new THREE.MeshStandardMaterial({
    map: glowTex,
    emissive: new THREE.Color(ECLIPSE_CONSTANTS.COLORS.lanternEmissive),
    emissiveIntensity: 1.55,
    roughness: 0.48,
    metalness: 0.04,
  });
  mats.push(lanternMat);

  // Zero-overhead additive bloom halo sprites for glowing lanterns (replaces full-screen bloom pass)
  const lanternHaloTex = createLanternHaloTexture(96);
  texs.push(lanternHaloTex);
  const lanternHaloMat = new THREE.SpriteMaterial({
    map: lanternHaloTex,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  mats.push(lanternHaloMat);

  // Terrain uses cullFloorY: 999 so hidden underside (-Y) faces inside hollow hills are never emitted.
  const terrainGrid = new HollowVoxelGridBuilder({ cullFloorY: 999 });
  // Structures & props use cullFloorY: -1 so porch overhangs and roof eaves keep crisp underside faces.
  const voxelGrid = new HollowVoxelGridBuilder({ cullFloorY: -1 });
  const boxBatch = new HollowBoxBatchBuilder({ cullFloorY: -1 });
  const foliageExcludeZones: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [];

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
      minY,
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
    if (mat === lanternMat) {
      const halo = new THREE.Sprite(lanternHaloMat);
      halo.position.set((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
      halo.scale.set(3.4, 3.4, 1);
      group.add(halo);
    }
  };

  // Helper to build a single straight wall at elevation baseY with crisp doorway/window cutouts
  const buildWallWithOpenings = (
    axis: 'x' | 'z',
    fixedCoord: number,
    start: number,
    end: number,
    baseY: number,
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

    const isOpen = (u: number, relY: number) =>
      openings.some((o) => u >= o.from && u < o.to && relY >= o.minY && relY < o.maxY);

    for (let u = start; u < end; u++) {
      let runStart = -1;
      for (let relY = 0; relY <= height; relY++) {
        const solid = relY < height && !isOpen(u, relY);
        if (solid) {
          placeCell(u, baseY + relY, relY === 0 ? baseMat : wallMat);
          if (runStart === -1) runStart = baseY + relY;
        } else if (runStart !== -1) {
          if (axis === 'x') {
            addRegionCollider(u, runStart, fixedCoord, u + 1, baseY + relY, fixedCoord + 1, surface, true);
          } else {
            addRegionCollider(fixedCoord, runStart, u, fixedCoord + 1, baseY + relY, u + 1, surface, true);
          }
          runStart = -1;
        }
      }
    }
  };

  // Solid stone/cobble foundation plinth extending down into surrounding terrain slopes
  const buildHouseFoundation = (minX: number, maxX: number, minZ: number, maxZ: number, padY: number) => {
    const floorDepthY = Math.max(-1, padY - 2);
    for (let ix = minX; ix < maxX; ix++) {
      for (let iz = minZ; iz < maxZ; iz++) {
        const isEdge = ix === minX || ix === maxX - 1 || iz === minZ || iz === maxZ - 1;
        const h = hash2(ix, iz, 503);
        const fMat = h > 0.65 ? mossyMat : h > 0.35 ? cobbleMat : rawStoneMat;
        // Extend outer perimeter down into slopes; keep interior floor 1 block thick (hollow underneath)
        const startY = isEdge ? floorDepthY : padY - 1;
        for (let y = startY; y < padY; y++) {
          voxelGrid.setVoxel(ix, y, iz, y === padY - 1 && !isEdge ? oakMat : fMat, {
            opaque: true,
            castShadow: true,
            receiveShadow: true,
          });
        }
      }
    }
  };

  // Classic pitched gable roof (along X or Z axis)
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
        placeVoxelRegion(minX - 1, y, z0 - (step === 0 ? 1 : 0), maxX + 1, y + 1, z0 + 1, roofMat, 'stone', true, false);
        placeVoxelRegion(minX - 1, y, z1 - 1, maxX + 1, y + 1, z1 + (step === 0 ? 1 : 0), roofMat, 'stone', true, false);
        if (step > 0 && z1 - z0 > 2) {
          placeVoxelRegion(minX, y, z0 + 1, minX + 1, y + 1, z1 - 1, gableMat, gableSurface, true, false);
          placeVoxelRegion(maxX - 1, y, z0 + 1, maxX, y + 1, z1 - 1, gableMat, gableSurface, true, false);
        }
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
    addRegionCollider(minX, baseY, minZ, maxX, baseY + layers, maxZ, 'stone', true);
  };

  // Support post down to terrain surface so porch corners never float on sloped ground
  const buildSupportPostToGround = (px: number, pz: number, topY: number, mat: THREE.Material | THREE.Material[]) => {
    const gY = Math.max(-1, getArenaTerrainY(px, pz) - 1);
    if (topY <= gY) return;
    placeVoxelRegion(px, gY, pz, px + 1, topY, pz + 1, mat, 'wood', true, true);
  };

  // ────────── CARGO DEPOT MAP BRANCH ──────────
  if (mapId === 'cargo_depot') {
    const steelMat = loadMat('bunker_steel', 0.42, 0.72);
    const hazardMat = loadMat('hazard_stripe', 0.65, 0.24);
    const grateMat = loadMat('steel_grate', 0.48, 0.68);
    const ammoSideMat = loadMat('ammo_crate', 0.78, 0.14);
    const ammoMats: THREE.Material[] = [
      ammoSideMat,
      ammoSideMat,
      crateTopMat,
      crateTopMat,
      ammoSideMat,
      ammoSideMat,
    ];
    const blastDoorMat = loadMat('blast_door', 0.48, 0.68);
    const lampTex = createPixelBlockTexture('bunker_lamp', maxAnisotropy);
    texs.push(lampTex);
    const bunkerLampMat = new THREE.MeshStandardMaterial({
      map: lampTex,
      emissive: new THREE.Color('#ffd08a'),
      emissiveIntensity: 1.45,
      roughness: 0.4,
      metalness: 0.2,
    });
    mats.push(bunkerLampMat);
    const emeraldSteelMat = loadMat('emerald_block', 0.42, 0.45);
    const rustContainerMat = loadMat('oak_planks', 0.76, 0.18);

    // 1. Paved Industrial Yard Terrain
    for (let iz = -ARENA_HALF; iz <= ARENA_HALF; iz++) {
      for (let ix = -ARENA_HALF; ix <= ARENA_HALF; ix++) {
        const topY = getArenaTerrainY(ix, iz, 'cargo_depot');
        if (topY < 0) continue;
        const nE = getArenaTerrainY(ix + 1, iz, 'cargo_depot');
        const nW = getArenaTerrainY(ix - 1, iz, 'cargo_depot');
        const nS = getArenaTerrainY(ix, iz + 1, 'cargo_depot');
        const nN = getArenaTerrainY(ix, iz - 1, 'cargo_depot');
        const minNeighbor = Math.min(nE, nW, nS, nN);
        const startY = Math.max(-1, Math.min(topY - 1, minNeighbor));
        const isEdgeTrim = Math.abs(ix) === 46 || Math.abs(iz) === 46;
        const isCenterDeck = ix >= -7 && ix <= 6 && iz >= -5 && iz <= 4;
        const isLaneStripe = Math.abs(ix) === 15 || Math.abs(iz) === 16;

        for (let y = startY; y < topY; y++) {
          const isTop = y === topY - 1;
          let mat: THREE.Material = andesiteMat;
          if (topY === 0) {
            mat = deepslateMat;
          } else if (isTop) {
            if (isEdgeTrim) mat = hazardMat;
            else if (isCenterDeck) mat = Math.abs(ix) === 6 || Math.abs(iz) === 4 ? hazardMat : grateMat;
            else if (isLaneStripe) mat = deepslateMat;
            else mat = hash2(ix, iz, 313) > 0.68 ? rawStoneMat : andesiteMat;
          } else {
            mat = cobbleMat;
          }
          terrainGrid.setVoxel(ix, y, iz, mat, {
            opaque: true,
            castShadow: true,
            receiveShadow: true,
          });
        }
      }
    }

    // 2. Reinforced Perimeter Yard Walls (height 5)
    placeVoxelRegion(-47, 1, -47, 48, 5, -46, stoneMat, 'stone');
    placeVoxelRegion(-47, 1, 46, 48, 5, 47, stoneMat, 'stone');
    placeVoxelRegion(-47, 1, -46, -46, 5, 46, stoneMat, 'stone');
    placeVoxelRegion(46, 1, -46, 47, 5, 46, stoneMat, 'stone');

    // Helper for Shipping Containers (hollow walk-through or sealed tactical container)
    const placeContainer = (
      x0: number,
      z0: number,
      x1: number,
      z1: number,
      mat: THREE.Material | THREE.Material[],
      hollowAxis?: 'x' | 'z',
    ) => {
      const py = 1;
      if (!hollowAxis) {
        placeVoxelRegion(x0, py, z0, x1, py + 3, z1, mat, 'stone', true, true);
        return;
      }
      // Walk-through shipping container with solid roof + side walls + open ends
      placeVoxelRegion(x0, py + 3, z0, x1, py + 4, z1, mat, 'stone', true, true);
      if (hollowAxis === 'z') {
        placeVoxelRegion(x0, py, z0, x0 + 1, py + 3, z1, mat, 'stone', true, true);
        placeVoxelRegion(x1 - 1, py, z0, x1, py + 3, z1, mat, 'stone', true, true);
      } else {
        placeVoxelRegion(x0, py, z0, x1, py + 3, z0 + 1, mat, 'stone', true, true);
        placeVoxelRegion(x0, py, z1 - 1, x1, py + 3, z1, mat, 'stone', true, true);
      }
    };

    // 3. West & East Cargo Container Lanes (rich flank corridors & cover)
    placeContainer(-29, 10, -24, 21, steelMat, 'z');
    placeContainer(-29, -22, -24, -10, emeraldSteelMat);
    placeContainer(-20, -6, -15, 5, rustContainerMat, 'z');
    placeContainer(-38, -5, -33, 6, steelMat);

    placeContainer(24, -21, 29, -10, steelMat, 'z');
    placeContainer(24, 10, 29, 22, emeraldSteelMat);
    placeContainer(15, -5, 20, 6, rustContainerMat, 'z');
    placeContainer(33, -6, 38, 5, steelMat);

    // 4. North & South Tactical Security Bunkers (clear of spawn zones)
    const buildBunker = (x0: number, z0: number, x1: number, z1: number, doorDir: 'north' | 'south') => {
      const py = 1;
      const midX = Math.floor((x0 + x1) * 0.5);
      // Roof with warm industrial light
      placeVoxelRegion(x0, py + 4, z0, x1, py + 5, z1, deepslateMat, 'stone', true, true);
      placeVoxelRegion(midX, py + 3, Math.floor((z0 + z1) * 0.5), midX + 1, py + 4, Math.floor((z0 + z1) * 0.5) + 1, bunkerLampMat, 'stone', false, false);
      // Side walls with window slits
      buildWallWithOpenings('z', x0, z0, z1, py, 4, hazardMat, steelMat, 'stone', [
        { from: z0 + 2, to: z1 - 2, minY: 1, maxY: 3 },
      ]);
      buildWallWithOpenings('z', x1 - 1, z0, z1, py, 4, hazardMat, steelMat, 'stone', [
        { from: z0 + 2, to: z1 - 2, minY: 1, maxY: 3 },
      ]);
      // Front/Back walls with doorways
      const frontZ = doorDir === 'south' ? z1 - 1 : z0;
      const backZ = doorDir === 'south' ? z0 : z1 - 1;
      buildWallWithOpenings('x', frontZ, x0 + 1, x1 - 1, py, 4, hazardMat, blastDoorMat, 'stone', [
        { from: midX - 1, to: midX + 2, minY: 0, maxY: 3 },
      ]);
      buildWallWithOpenings('x', backZ, x0 + 1, x1 - 1, py, 4, hazardMat, steelMat, 'stone', [
        { from: midX - 2, to: midX + 2, minY: 1, maxY: 3 },
      ]);
    };

    buildBunker(-14, -38, -4, -31, 'south');
    buildBunker(4, 31, 14, 38, 'north');

    // 5. Central Loading Deck Pillars, Catwalk Cover & Crate Stacks
    placeVoxelRegion(-7, 2, -5, -5, 4, -3, hazardMat, 'stone');
    placeVoxelRegion(4, 2, 2, 6, 4, 4, hazardMat, 'stone');
    placeVoxelRegion(-2, 2, -1, 1, 3, 1, ammoMats, 'wood');

    // Mid-lane tactical crate & ammo stacks
    const placeYardCrate = (cx: number, cz: number, w = 2, h = 2, ammo = false) => {
      const gy = Math.max(1, getArenaTerrainY(cx, cz, 'cargo_depot'));
      placeVoxelRegion(cx, gy, cz, cx + w, gy + h, cz + w, ammo ? ammoMats : crateMats, 'wood');
    };
    placeYardCrate(-9, 13, 2, 2, true);
    placeYardCrate(8, -14, 2, 2, true);
    placeYardCrate(10, 12, 2, 2, false);
    placeYardCrate(-11, -13, 2, 2, false);
    placeYardCrate(-19, 19, 2, 2, true);
    placeYardCrate(18, -20, 2, 2, true);
    placeYardCrate(-34, -22, 2, 2, false);
    placeYardCrate(32, 20, 2, 2, false);
    placeYardCrate(3, -10, 2, 1, true);
    placeYardCrate(-5, 9, 2, 1, false);

    // Industrial Floodlight Posts
    const placeLampPost = (lx: number, lz: number) => {
      placeVoxelRegion(lx, 1, lz, lx + 1, 6, lz + 1, steelMat, 'stone');
      placeVoxelRegion(lx, 6, lz, lx + 1, 7, lz + 1, bunkerLampMat, 'stone', false, false);
      const pt = new THREE.PointLight('#ffe0a8', 2.2, 16, 1.8);
      pt.position.set(lx + 0.5, 6.2, lz + 0.5);
      group.add(pt);
    };
    placeLampPost(-12, -1);
    placeLampPost(12, 1);
    placeLampPost(-22, 25);
    placeLampPost(22, -25);

    terrainGrid.build(group, geos, mats);
    voxelGrid.build(group, geos, mats);
    boxBatch.build(group, geos);

    return {
      group,
      colliders,
      dispose: () => {
        geos.forEach((g) => g.dispose());
        mats.forEach((m) => m.dispose());
        texs.forEach((t) => t.dispose());
      },
    };
  }

  // ────────── 1. SCULPTED 112×112 HOLLOW MINECRAFT ISLAND TERRAIN ──────────
  for (let iz = -ARENA_HALF; iz <= ARENA_HALF; iz++) {
    for (let ix = -ARENA_HALF; ix <= ARENA_HALF; ix++) {
      const topY = getArenaTerrainY(ix, iz);
      // Ocean floor outside the sandy coastline uses the environment's seabed plane
      if (topY < 0) continue;

      const nE = getArenaTerrainY(ix + 1, iz);
      const nW = getArenaTerrainY(ix - 1, iz);
      const nS = getArenaTerrainY(ix, iz + 1);
      const nN = getArenaTerrainY(ix, iz - 1);
      const minNeighbor = Math.min(nE, nW, nS, nN);

      // Expose only the top surface voxel and vertical cliff strata facing lower neighbors
      const startY = Math.max(-1, Math.min(topY - 1, minNeighbor));
      const steepDrop = topY - minNeighbor >= 2;
      const onTrail = topY >= 1 && isOnVillageTrail(ix + 0.5, iz + 0.5);
      const h = hash2(ix, iz, 911);

      for (let y = startY; y < topY; y++) {
        const isTop = y === topY - 1;
        let mat: THREE.Material | THREE.Material[];
        if (topY === 0) {
          mat = sandMat;
        } else if (isTop) {
          if (onTrail && h > 0.24) {
            mat = h > 0.72 ? mossyMat : h > 0.48 ? cobbleMat : andesiteMat;
          } else if (steepDrop && topY >= 4 && h > 0.42) {
            mat = h > 0.74 ? andesiteMat : h > 0.58 ? mossBlockMat : rawStoneMat;
          } else {
            mat = grassBlockMats;
          }
        } else {
          // Exposed hillside strata below top face
          const d = topY - 1 - y;
          if (d >= 2 || (topY >= 4 && h > 0.4)) {
            mat = h > 0.65 ? andesiteMat : h > 0.85 ? mossBlockMat : rawStoneMat;
          } else {
            mat = dirtMat;
          }
        }
        terrainGrid.setVoxel(ix, y, iz, mat, {
          opaque: true,
          castShadow: true,
          receiveShadow: true,
        });
      }
    }
  }

  // ────────── 2. FIVE NON-SYMMETRIC HANDCRAFTED HOUSES ON TERRAIN PADS ──────────
  const padMap = new Map(HOUSE_PADS.map((p) => [p.id, p]));
  const addWarmLight = (x: number, y: number, z: number, intensity = 1.6) => {
    const pt = new THREE.PointLight('#ffbb66', intensity, 11, 2);
    pt.position.set(x, y, z);
    pt.castShadow = false;
    group.add(pt);
  };

  // House 1: SW Oak Farmhouse (porch overhang, stone chimney, glowing lantern)
  {
    const pad = padMap.get('farmhouse_sw')!;
    const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, padY: py } = pad;
    foliageExcludeZones.push({ minX: x0 - 2.5, maxX: x1 + 3.8, minZ: z0 - 2.5, maxZ: z1 + 2.5 });
    buildHouseFoundation(x0, x1, z0, z1, py);
    placeVoxelRegion(x0, py, z0, x0 + 1, py + 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, py, z0, x1, py + 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x0, py, z1 - 1, x0 + 1, py + 4, z1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, py, z1 - 1, x1, py + 4, z1, spruceMats, 'wood');
    // East doorway facing trail [-17, 12], North doorway facing center clearing
    buildWallWithOpenings('z', x1 - 1, z0 + 1, z1 - 1, py, 4, cobbleMat, oakMat, 'wood', [
      { from: 11, to: 14, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z0, x0 + 1, x1 - 1, py, 4, cobbleMat, oakMat, 'wood', [
      { from: -25, to: -22, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z1 - 1, x0 + 1, x1 - 1, py, 4, cobbleMat, oakMat, 'wood', [
      { from: -25, to: -22, minY: 1, maxY: 3 },
    ]);
    buildWallWithOpenings('z', x0, z0 + 1, z1 - 1, py, 4, cobbleMat, oakMat, 'wood', [
      { from: 11, to: 14, minY: 1, maxY: 3 },
    ]);
    buildGableRoof(x0, x1, z0, z1, py + 4, 'z', deepslateMat, oakMat, 'wood');
    // Stone chimney rising past ridge on SW corner
    placeVoxelRegion(x0 + 1, py, z1 - 3, x0 + 3, py + 11, z1 - 1, cobbleMat, 'stone', true, true);
    placeVoxelRegion(x0 + 1, py + 11, z1 - 3, x0 + 3, py + 12, z1 - 1, rawStoneMat, 'stone', true, false);
    // Front East porch overhang + posts down to slope + glowing lantern
    placeVoxelRegion(x1, py + 3, z0 + 2, x1 + 3, py + 4, z1 - 2, oakMat, 'wood', true, false);
    buildSupportPostToGround(x1 + 2, z0 + 2, py + 3, spruceMats);
    buildSupportPostToGround(x1 + 2, z1 - 3, py + 3, spruceMats);
    placeVoxelRegion(x1, py + 2, 10, x1 + 1, py + 3, 11, lanternMat, 'stone', false, false);
    // Interior crates & hay bales
    placeVoxelRegion(x0 + 1, py, z0 + 1, x0 + 3, py + 2, z0 + 3, hayMats, 'wood');
    placeVoxelRegion(x0 + 2, py, z1 - 4, x0 + 4, py + 2, z1 - 2, crateMats, 'wood');
    addWarmLight(x1 + 0.5, py + 2.5, 10.5, 1.8);
  }

  // House 2: NE Highland Stone Watchtower Keep (elevated bluff, turret, beacon lantern)
  {
    const pad = padMap.get('watchtower_ne')!;
    const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, padY: py } = pad;
    foliageExcludeZones.push({ minX: x0 - 2.5, maxX: x1 + 2.5, minZ: z0 - 2.5, maxZ: z1 + 2.5 });
    buildHouseFoundation(x0, x1, z0, z1, py);
    placeVoxelRegion(x0, py, z0, x0 + 1, py + 4, z0 + 1, andesiteMat, 'stone');
    placeVoxelRegion(x1 - 1, py, z0, x1, py + 4, z0 + 1, andesiteMat, 'stone');
    placeVoxelRegion(x0, py, z1 - 1, x0 + 1, py + 4, z1, andesiteMat, 'stone');
    placeVoxelRegion(x1 - 1, py, z1 - 1, x1, py + 4, z1, andesiteMat, 'stone');
    buildWallWithOpenings('z', x0, z0 + 1, z1 - 1, py, 4, mossyMat, stoneMat, 'stone', [
      { from: -24, to: -21, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z1 - 1, x0 + 1, x1 - 1, py, 4, mossyMat, stoneMat, 'stone', [
      { from: 23, to: 26, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z0, x0 + 1, x1 - 1, py, 4, mossyMat, stoneMat, 'stone', [
      { from: 23, to: 26, minY: 1, maxY: 3 },
    ]);
    buildWallWithOpenings('z', x1 - 1, z0 + 1, z1 - 1, py, 4, mossyMat, stoneMat, 'stone', [
      { from: -24, to: -21, minY: 1, maxY: 3 },
    ]);
    // Flat deepslate roof + stone crenellation merlons
    placeVoxelRegion(x0, py + 4, z0, x1, py + 5, z1, deepslateMat, 'stone', true, true);
    for (let mx = x0; mx < x1; mx += 2) {
      placeVoxelRegion(mx, py + 5, z0, mx + 1, py + 6, z0 + 1, mossyMat, 'stone', true, false);
      placeVoxelRegion(mx, py + 5, z1 - 1, mx + 1, py + 6, z1, mossyMat, 'stone', true, false);
    }
    for (let mz = z0 + 2; mz < z1 - 1; mz += 2) {
      placeVoxelRegion(x0, py + 5, mz, x0 + 1, py + 6, mz + 1, stoneMat, 'stone', true, false);
      placeVoxelRegion(x1 - 1, py + 5, mz, x1, py + 6, mz + 1, stoneMat, 'stone', true, false);
    }
    // Raised NE turret rising 3 blocks above main roof with glowing beacon
    const tx0 = x1 - 4;
    const tz1 = z0 + 4;
    placeVoxelRegion(tx0, py + 5, z0, tx0 + 1, py + 8, z0 + 1, andesiteMat, 'stone', true, false);
    placeVoxelRegion(x1 - 1, py + 5, z0, x1, py + 8, z0 + 1, andesiteMat, 'stone', true, false);
    placeVoxelRegion(tx0, py + 5, tz1 - 1, tx0 + 1, py + 8, tz1, andesiteMat, 'stone', true, false);
    placeVoxelRegion(x1 - 1, py + 5, tz1 - 1, x1, py + 8, tz1, andesiteMat, 'stone', true, false);
    placeVoxelRegion(tx0, py + 8, z0, x1, py + 9, tz1, deepslateMat, 'stone', true, false);
    placeVoxelRegion(tx0 + 1, py + 6, z0 + 1, tx0 + 2, py + 7, z0 + 2, lanternMat, 'stone', false, false);
    // Entrance lantern & interior supply crate
    placeVoxelRegion(x0 - 1, py + 2, -25, x0, py + 3, -24, lanternMat, 'stone', false, false);
    placeVoxelRegion(x1 - 3, py, z0 + 1, x1 - 1, py + 2, z0 + 3, crateMats, 'wood');
    placeVoxelRegion(x1 - 3, py, z1 - 3, x1 - 1, py + 1, z1 - 1, andesiteMat, 'stone');
  }

  // House 3: NW Cozy Lakeside Spruce Cabin
  {
    const pad = padMap.get('cabin_nw')!;
    const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, padY: py } = pad;
    foliageExcludeZones.push({ minX: x0 - 2.5, maxX: x1 + 2.5, minZ: z0 - 2.5, maxZ: z1 + 3.5 });
    buildHouseFoundation(x0, x1, z0, z1, py);
    placeVoxelRegion(x0, py, z0, x0 + 1, py + 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, py, z0, x1, py + 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x0, py, z1 - 1, x0 + 1, py + 4, z1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, py, z1 - 1, x1, py + 4, z1, spruceMats, 'wood');
    buildWallWithOpenings('z', x1 - 1, z0 + 1, z1 - 1, py, 4, cobbleMat, sprucePlanksMat, 'wood', [
      { from: -22, to: -19, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z1 - 1, x0 + 1, x1 - 1, py, 4, cobbleMat, sprucePlanksMat, 'wood', [
      { from: -27, to: -24, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z0, x0 + 1, x1 - 1, py, 4, cobbleMat, sprucePlanksMat, 'wood', [
      { from: -27, to: -24, minY: 1, maxY: 3 },
    ]);
    buildWallWithOpenings('z', x0, z0 + 1, z1 - 1, py, 4, cobbleMat, sprucePlanksMat, 'wood', [
      { from: -22, to: -19, minY: 1, maxY: 3 },
    ]);
    buildGableRoof(x0, x1, z0, z1, py + 4, 'x', deepslateMat, oakMat, 'wood');
    // Small stone chimney & South porch awning
    placeVoxelRegion(x0 + 1, py, z0 + 1, x0 + 3, py + 10, z0 + 3, rawStoneMat, 'stone', true, true);
    placeVoxelRegion(x0 + 2, py + 3, z1, x1 - 2, py + 4, z1 + 2, oakMat, 'wood', true, false);
    buildSupportPostToGround(x0 + 2, z1 + 1, py + 3, spruceMats);
    buildSupportPostToGround(x1 - 3, z1 + 1, py + 3, spruceMats);
    placeVoxelRegion(-23, py + 2, z1, -22, py + 3, z1 + 1, lanternMat, 'stone', false, false);
    placeVoxelRegion(x0 + 1, py, z1 - 3, x0 + 3, py + 1, z1 - 1, hayMats, 'wood');
    placeVoxelRegion(x1 - 3, py, z0 + 1, x1 - 1, py + 2, z0 + 3, crateMats, 'wood');
  }

  // House 4: Off-Center Crossroads Village Tavern
  {
    const pad = padMap.get('tavern_center')!;
    const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, padY: py } = pad;
    foliageExcludeZones.push({ minX: x0 - 3.5, maxX: x1 + 2.5, minZ: z0 - 2.5, maxZ: z1 + 2.5 });
    buildHouseFoundation(x0, x1, z0, z1, py);
    placeVoxelRegion(x0, py, z0, x0 + 1, py + 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, py, z0, x1, py + 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x0, py, z1 - 1, x0 + 1, py + 4, z1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, py, z1 - 1, x1, py + 4, z1, spruceMats, 'wood');
    // West wide doorway facing center clearing trail [5, 3]; South doorway toward SE shed
    buildWallWithOpenings('z', x0, z0 + 1, z1 - 1, py, 4, mossyMat, oakMat, 'wood', [
      { from: 1, to: 4, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z1 - 1, x0 + 1, x1 - 1, py, 4, mossyMat, oakMat, 'wood', [
      { from: 10, to: 13, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z0, x0 + 1, x1 - 1, py, 4, mossyMat, oakMat, 'wood', [
      { from: 9, to: 13, minY: 1, maxY: 3 },
    ]);
    buildWallWithOpenings('z', x1 - 1, z0 + 1, z1 - 1, py, 4, mossyMat, oakMat, 'wood', [
      { from: 1, to: 4, minY: 1, maxY: 3 },
    ]);
    buildGableRoof(x0, x1, z0, z1, py + 4, 'x', deepslateMat, sprucePlanksMat, 'wood');
    // Chimney on NE edge
    placeVoxelRegion(x1 - 3, py, z0 + 1, x1 - 1, py + 11, z0 + 3, cobbleMat, 'stone', true, true);
    // Rustic outdoor lantern post beside West entrance
    buildSupportPostToGround(x0 - 2, 0, py + 3, spruceMats);
    placeVoxelRegion(x0 - 2, py + 3, 0, x0 - 1, py + 4, 1, oakMat, 'wood', true, false);
    placeVoxelRegion(x0 - 1, py + 2, 0, x0, py + 3, 1, lanternMat, 'stone', false, false);
    addWarmLight(x0 - 0.5, py + 2.5, 0.5, 1.9);
    // Interior barrels & hay
    placeVoxelRegion(x1 - 3, py, z1 - 3, x1 - 1, py + 2, z1 - 1, crateMats, 'wood');
    placeVoxelRegion(x0 + 1, py, z0 + 1, x0 + 3, py + 1, z0 + 3, hayMats, 'wood');
  }

  // House 5: SE Forest Storage Shed (open-front timber shed)
  {
    const pad = padMap.get('shed_se')!;
    const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, padY: py } = pad;
    foliageExcludeZones.push({ minX: x0 - 2.2, maxX: x1 + 2.2, minZ: z0 - 2.2, maxZ: z1 + 2.2 });
    buildHouseFoundation(x0, x1, z0, z1, py);
    placeVoxelRegion(x0, py, z0, x0 + 1, py + 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, py, z0, x1, py + 4, z0 + 1, spruceMats, 'wood');
    placeVoxelRegion(x0, py, z1 - 1, x0 + 1, py + 4, z1, spruceMats, 'wood');
    placeVoxelRegion(x1 - 1, py, z1 - 1, x1, py + 4, z1, spruceMats, 'wood');
    buildWallWithOpenings('z', x0, z0 + 1, z1 - 1, py, 4, cobbleMat, sprucePlanksMat, 'wood', [
      { from: 23, to: 27, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z0, x0 + 1, x1 - 1, py, 4, cobbleMat, sprucePlanksMat, 'wood', [
      { from: 24, to: 27, minY: 0, maxY: 3 },
    ]);
    buildWallWithOpenings('z', x1 - 1, z0 + 1, z1 - 1, py, 4, cobbleMat, sprucePlanksMat, 'wood', [
      { from: 24, to: 26, minY: 1, maxY: 3 },
    ]);
    buildWallWithOpenings('x', z1 - 1, x0 + 1, x1 - 1, py, 4, cobbleMat, sprucePlanksMat, 'wood', [
      { from: 24, to: 26, minY: 1, maxY: 3 },
    ]);
    buildGableRoof(x0, x1, z0, z1, py + 4, 'x', deepslateMat, oakMat, 'wood');
    placeVoxelRegion(x0 - 1, py + 2, 22, x0, py + 3, 23, lanternMat, 'stone', false, false);
    placeVoxelRegion(x1 - 3, py, z1 - 3, x1 - 1, py + 2, z1 - 1, crateMats, 'wood');
    placeVoxelRegion(x1 - 3, py, z0 + 1, x1 - 1, py + 2, z0 + 3, hayMats, 'wood');
  }

  // ────────── 3. NATURAL CENTRAL CLEARING COVER CRATES (TERRAIN-SNAPPED) ──────────
  const placeGroundCrate = (cx: number, cz: number, size: number, mat: THREE.Material | THREE.Material[], surf: BlockSurfaceKind) => {
    const gy = getArenaTerrainY(cx, cz);
    if (gy < 1) return;
    placeVoxelRegion(cx, gy, cz, cx + size, gy + 2, cz + size, mat, surf, true, true);
  };
  placeGroundCrate(-11, 8, 2, crateMats, 'wood');
  placeGroundCrate(-2, -9, 2, crateMats, 'wood');
  placeGroundCrate(-12, -8, 2, hayMats, 'wood');
  placeGroundCrate(1, 13, 2, crateMats, 'wood');
  placeGroundCrate(14, 15, 2, hayMats, 'wood');

  // ────────── 4. SCENIC MOSSY BOULDERS (STONE, MOSS BLOCK, ANDESITE) ──────────
  const buildMossyBoulder = (
    cx: number,
    cz: number,
    rx: number,
    rz: number,
    maxH: number,
    seed: number,
  ) => {
    foliageExcludeZones.push({
      minX: cx - rx - 0.8,
      maxX: cx + rx + 0.8,
      minZ: cz - rz - 0.8,
      maxZ: cz + rz + 0.8,
    });
    for (let dx = -rx; dx <= rx; dx++) {
      for (let dz = -rz; dz <= rz; dz++) {
        const bx = cx + dx;
        const bz = cz + dz;
        const groundY = getArenaTerrainY(bx, bz);
        if (groundY < 0) continue;
        const nx = dx / Math.max(1, rx + 0.35);
        const nz = dz / Math.max(1, rz + 0.35);
        const distSq = nx * nx + nz * nz;
        const jitter = (hash2(bx, bz, seed) - 0.5) * 0.42;
        const score = 1 - distSq + jitter;
        if (score <= 0.14) continue;
        const colH = Math.max(1, Math.min(maxH, Math.ceil(score * maxH)));
        const startY = Math.max(-1, groundY - 1);
        const topY = groundY + colH;
        for (let y = startY; y < topY; y++) {
          const mHash = hash2(bx, bz + y * 11, seed + 37);
          let mat: THREE.Material;
          if (y === topY - 1 && mHash > 0.32) {
            mat = mossBlockMat;
          } else if (mHash > 0.78 && y >= groundY) {
            mat = mossBlockMat;
          } else if (mHash > 0.4) {
            mat = andesiteMat;
          } else {
            mat = rawStoneMat;
          }
          voxelGrid.setVoxel(bx, y, bz, mat, {
            opaque: true,
            castShadow: true,
            receiveShadow: true,
          });
        }
        addRegionCollider(bx, groundY, bz, bx + 1, topY, bz + 1, 'stone', true);
      }
    }
  };

  buildMossyBoulder(-35, 19, 3, 2, 3, 101);
  buildMossyBoulder(-17, 29, 2, 2, 2, 103);
  buildMossyBoulder(-36, -12, 3, 2, 3, 107);
  buildMossyBoulder(-13, -31, 3, 2, 3, 109);
  buildMossyBoulder(12, -31, 2, 2, 2, 113);
  buildMossyBoulder(36, -14, 3, 2, 3, 127);
  buildMossyBoulder(36, 9, 2, 2, 3, 131);
  buildMossyBoulder(13, 29, 3, 2, 2, 137);
  buildMossyBoulder(-21, -2, 2, 2, 2, 139);
  buildMossyBoulder(25, -4, 3, 2, 3, 149);
  buildMossyBoulder(2, -36, 3, 2, 3, 151);
  buildMossyBoulder(-6, 37, 2, 2, 2, 157);
  buildMossyBoulder(35, 29, 2, 2, 2, 163);
  buildMossyBoulder(-38, 4, 2, 2, 2, 167);

  // Reserve clear player spawn corridors
  for (const sp of SPAWN_ZONES) {
    foliageExcludeZones.push({
      minX: sp.x - sp.r * 0.72,
      maxX: sp.x + sp.r * 0.72,
      minZ: sp.z - sp.r * 0.72,
      maxZ: sp.z + sp.r * 0.72,
    });
  }

  terrainGrid.build(group, geos, mats);
  voxelGrid.build(group, geos, mats);
  boxBatch.build(group, geos);

  // Sparse, well-spaced natural trees across terrain elevations, shrubs near boulders/houses,
  // and lush terrain-snapped wind-animated meadow grass.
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
