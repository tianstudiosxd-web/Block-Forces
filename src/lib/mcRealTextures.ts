// Official Minecraft 26.3 block textures loaded via Cloudflare-cached mcasset.cloud CDN.
const MC_TEX_BASE = 'https://assets.mcasset.cloud/26.3/assets/minecraft/textures/block/';

const REAL_TEX_MAP: Record<string, string> = {
  andesite: 'andesite',
  birch_leaves: 'birch_leaves',
  birch_log: 'birch_log',
  birch_log_top: 'birch_log_top',
  cobblestone: 'cobblestone',
  deepslate_tiles: 'deepslate_tiles',
  dirt: 'dirt',
  emerald_block: 'emerald_block',
  ex_sp_barrel_side: 'barrel_side',
  ex_sp_barrel_top: 'barrel_top',
  glass: 'glass',
  grass_side: 'grass_block_side',
  grass_top: 'grass_block_top',
  hay_block_side: 'hay_block_side',
  hay_block_top: 'hay_block_top',
  iron_block: 'iron_block',
  moss_block: 'moss_block',
  mossy_stone_bricks: 'mossy_stone_bricks',
  oak_leaves: 'oak_leaves',
  oak_log: 'oak_log',
  oak_log_top: 'oak_log_top',
  oak_planks: 'oak_planks',
  obsidian: 'obsidian',
  sand: 'sand',
  tinted_glass: 'tinted_glass',
  glowstone: 'glowstone',
  spruce_leaves: 'spruce_leaves',
  spruce_log_side: 'spruce_log',
  spruce_log_top: 'spruce_log_top',
  spruce_planks: 'spruce_planks',
  stone: 'stone',
  stone_bricks: 'stone_bricks',
  target: 'target_side',
  tnt_bottom: 'tnt_bottom',
  tnt_side: 'tnt_side',
  tnt_top: 'tnt_top',
};

// Vanilla Minecraft Plains biome tint colors for grayscale alpha-masked PNGs.
const BIOME_TINTS: Record<string, string> = {
  grass_block_top: '#91bd59',
  grass_block_side_overlay: '#91bd59',
  oak_leaves: '#77ab2f',
  birch_leaves: '#80a755',
  spruce_leaves: '#619961',
};

const loadedImages = new Map<string, HTMLImageElement>();
const failedNames = new Set<string>();
const inflightImages = new Map<string, Promise<HTMLImageElement | null>>();
const listeners = new Set<() => void>();
let notifyTimer: ReturnType<typeof setTimeout> | null = null;

export function subscribeRealTextureUpdates(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function scheduleNotify() {
  if (notifyTimer !== null || typeof setTimeout === 'undefined') return;
  notifyTimer = setTimeout(() => {
    notifyTimer = null;
    listeners.forEach((cb) => cb());
  }, 140);
}

function loadMcImage(texName: string): Promise<HTMLImageElement | null> {
  const existing = loadedImages.get(texName);
  if (existing) return Promise.resolve(existing);
  if (failedNames.has(texName)) return Promise.resolve(null);
  const inflight = inflightImages.get(texName);
  if (inflight) return inflight;

  const p = new Promise<HTMLImageElement | null>((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      loadedImages.set(texName, img);
      inflightImages.delete(texName);
      resolve(img);
    };
    img.onerror = () => {
      failedNames.add(texName);
      inflightImages.delete(texName);
      scheduleNotify();
      resolve(null);
    };
    img.src = MC_TEX_BASE + texName + '.png';
  });
  inflightImages.set(texName, p);
  return p;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function drawSingleFrameTinted(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  tintHex?: string,
  clearFirst = true,
  targetSize = 16,
  snapBinaryAlpha = false,
  cropBorderPx = 0,
) {
  const w = img.naturalWidth || 16;
  const h = img.naturalHeight || 16;
  const frameSize = Math.min(w, h);
  const srcX = cropBorderPx;
  const srcY = cropBorderPx;
  const srcSpan = Math.max(1, frameSize - cropBorderPx * 2);

  if (clearFirst) {
    ctx.clearRect(0, 0, targetSize, targetSize);
  }
  ctx.imageSmoothingEnabled = false;

  if (!tintHex && !snapBinaryAlpha) {
    ctx.drawImage(img, srcX, srcY, srcSpan, srcSpan, 0, 0, targetSize, targetSize);
    return;
  }

  const off = document.createElement('canvas');
  off.width = targetSize;
  off.height = targetSize;
  const octx = off.getContext('2d')!;
  octx.imageSmoothingEnabled = false;
  octx.drawImage(img, srcX, srcY, srcSpan, srcSpan, 0, 0, targetSize, targetSize);

  const imgData = octx.getImageData(0, 0, targetSize, targetSize);
  const d = imgData.data;
  const rgb = tintHex ? hexToRgbTuple(tintHex) : null;
  for (let i = 0; i < d.length; i += 4) {
    if (snapBinaryAlpha) {
      d[i + 3] = d[i + 3] >= 128 ? 255 : 0;
    }
    if (d[i + 3] === 0) continue;
    if (rgb) {
      d[i] = Math.round((d[i] * rgb[0]) / 255);
      d[i + 1] = Math.round((d[i + 1] * rgb[1]) / 255);
      d[i + 2] = Math.round((d[i + 2] * rgb[2]) / 255);
    }
  }
  octx.putImageData(imgData, 0, 0);
  ctx.drawImage(off, 0, 0);
}

function isNamedRealTexReady(texName: string): boolean {
  if (!loadedImages.has(texName)) return false;
  if (texName === 'grass_block_side' && !loadedImages.has('grass_block_side_overlay')) return false;
  return true;
}

export function isRealTexReady(key: string): boolean {
  const name = REAL_TEX_MAP[key];
  if (!name) return false;
  return isNamedRealTexReady(name);
}

function tryDrawNamedRealTex(
  ctx: CanvasRenderingContext2D,
  texName: string,
  targetSize = 16,
  cropBorderPx = 0,
): boolean {
  const img = loadedImages.get(texName);
  if (!img) return false;

  if (texName === 'grass_block_side') {
    const overlay = loadedImages.get('grass_block_side_overlay');
    if (!overlay) return false;
    drawSingleFrameTinted(ctx, img, undefined, true, targetSize);
    drawSingleFrameTinted(ctx, overlay, BIOME_TINTS.grass_block_side_overlay, false, targetSize);
    return true;
  }

  drawSingleFrameTinted(
    ctx,
    img,
    BIOME_TINTS[texName],
    true,
    targetSize,
    texName === 'oak_leaves' || texName === 'birch_leaves' || texName === 'spruce_leaves',
    cropBorderPx,
  );
  return true;
}

export function tryDrawRealTex(
  ctx: CanvasRenderingContext2D,
  key: string,
  targetSize = 16,
  cropBorderPx = 0,
): boolean {
  const name = REAL_TEX_MAP[key];
  if (!name) return false;
  return tryDrawNamedRealTex(ctx, name, targetSize, cropBorderPx);
}

const keyReadyCallbacks = new Map<string, Set<() => void>>();
const keyLoadingSet = new Set<string>();

export function ensureRealTexLoaded(key: string, onReady?: () => void) {
  const name = REAL_TEX_MAP[key];
  if (!name || isRealTexReady(key)) return;

  if (onReady) {
    let set = keyReadyCallbacks.get(key);
    if (!set) {
      set = new Set();
      keyReadyCallbacks.set(key, set);
    }
    set.add(onReady);
  }

  if (keyLoadingSet.has(key)) return;
  keyLoadingSet.add(key);

  const tasks: Array<Promise<HTMLImageElement | null>> = [loadMcImage(name)];
  if (name === 'grass_block_side') {
    tasks.push(loadMcImage('grass_block_side_overlay'));
  }

  Promise.all(tasks).then((results) => {
    keyLoadingSet.delete(key);
    if (results.every((r) => r !== null)) {
      const cbs = keyReadyCallbacks.get(key);
      keyReadyCallbacks.delete(key);
      if (cbs) cbs.forEach((cb) => cb());
      scheduleNotify();
    } else {
      keyReadyCallbacks.delete(key);
    }
  });
}
