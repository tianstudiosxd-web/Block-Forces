import * as THREE from 'three';

function hash2(x: number, y: number, seed = 1337): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shiftHex(hex: string, delta: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgb(${clampByte(r + delta)},${clampByte(g + delta)},${clampByte(b + delta)})`;
}

function disableAA(ctx: CanvasRenderingContext2D): void {
  ctx.imageSmoothingEnabled = false;
}

// Crisp 5x7 pixel bitmap font for razor-sharp Faithful-style industrial stencils
const PIXEL_FONT_5X7: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function drawPixelText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  scale: number,
  color: string,
  options?: { shadowColor?: string; align?: 'left' | 'center' | 'right'; letterSpacing?: number; wearSeed?: number; wearChance?: number },
): void {
  const upper = text.toUpperCase();
  const spacing = options?.letterSpacing ?? 1;
  const charW = 5 + spacing;
  const totalCols = Math.max(0, upper.length * charW - spacing);
  const totalW = totalCols * scale;
  const totalH = 7 * scale;
  let startX = centerX - totalW * 0.5;
  if (options?.align === 'left') startX = centerX;
  else if (options?.align === 'right') startX = centerX - totalW;
  const startY = Math.round(centerY - totalH * 0.5);
  startX = Math.round(startX);

  const wearSeed = options?.wearSeed ?? 0;
  const wearChance = options?.wearChance ?? 0;

  if (options?.shadowColor) {
    ctx.fillStyle = options.shadowColor;
    for (let i = 0; i < upper.length; i++) {
      const glyph = PIXEL_FONT_5X7[upper[i]] ?? PIXEL_FONT_5X7[' '];
      const gx = startX + i * charW * scale;
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 5; c++) {
          if (glyph[r][c] === '1') {
            ctx.fillRect(gx + c * scale + Math.max(1, Math.floor(scale * 0.5)), startY + r * scale + Math.max(1, Math.floor(scale * 0.5)), scale, scale);
          }
        }
      }
    }
  }

  ctx.fillStyle = color;
  for (let i = 0; i < upper.length; i++) {
    const glyph = PIXEL_FONT_5X7[upper[i]] ?? PIXEL_FONT_5X7[' '];
    const gx = startX + i * charW * scale;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (glyph[r][c] === '1') {
          if (wearChance > 0 && hash2(i * 7 + c, r, wearSeed) < wearChance) continue;
          ctx.fillRect(gx + c * scale, startY + r * scale, scale, scale);
        }
      }
    }
  }
}

function makeTex(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  options?: { pixel?: boolean; crispMin?: boolean; repeatX?: number; repeatY?: number; clamp?: boolean },
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (options?.pixel) {
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = options.crispMin ? THREE.NearestFilter : THREE.NearestMipmapLinearFilter;
  } else {
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  tex.anisotropy = Math.max(1, maxAnisotropy);
  if (options?.clamp) {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  } else {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (options?.repeatX || options?.repeatY) {
      tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
    }
  }
  tex.needsUpdate = true;
  return tex;
}

/* ────────────────── CARGO DEPOT FAITHFUL PIXEL-ART TEXTURES ────────────────── */

export function createContainerSideTexture(
  baseHex: string,
  darkHex: string,
  lightHex: string,
  label: string | null,
  labelColor: string,
  maxAnisotropy: number,
  seed = 17,
): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  const deepShadow = shiftHex(darkHex, -26);
  const brightEdge = shiftHex(lightHex, 24);
  const midDark = shiftHex(baseHex, -16);
  const midLight = shiftHex(baseHex, 14);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Rich 8px trapezoidal corrugated steel ribs (multi-stop bevel shading)
  const ribW = 8;
  for (let x = 0; x < w; x += ribW) {
    ctx.fillStyle = deepShadow;
    ctx.fillRect(x, 10, 1, h - 20);
    ctx.fillStyle = darkHex;
    ctx.fillRect(x + 1, 10, 1, h - 20);
    ctx.fillStyle = midDark;
    ctx.fillRect(x + 2, 10, 1, h - 20);
    ctx.fillStyle = baseHex;
    ctx.fillRect(x + 3, 10, 1, h - 20);
    ctx.fillStyle = midLight;
    ctx.fillRect(x + 4, 10, 1, h - 20);
    ctx.fillStyle = lightHex;
    ctx.fillRect(x + 5, 10, 1, h - 20);
    ctx.fillStyle = brightEdge;
    ctx.fillRect(x + 6, 10, 1, h - 20);
    ctx.fillStyle = midDark;
    ctx.fillRect(x + 7, 10, 1, h - 20);
  }

  // Subtle vertical weld seams between steel sheets + rust bleed drips
  for (const sx of [64, 128, 192]) {
    ctx.fillStyle = 'rgba(20, 22, 26, 0.36)';
    ctx.fillRect(sx, 10, 1, h - 20);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(sx + 1, 10, 1, h - 20);
    for (let y = 10; y < h - 10; y += 6) {
      if (hash2(sx, y, seed + 19) > 0.52) {
        ctx.fillStyle = 'rgba(116, 56, 24, 0.38)';
        ctx.fillRect(sx - 1, y, 3, 4);
      }
    }
  }

  // Subtle horizontal pixel patina & salt-spray variation
  for (let y = 10; y < h - 10; y += 2) {
    const bandAlpha = y > h - 34 ? 0.16 : 0.06;
    for (let x = 8; x < w - 8; x += 2) {
      const n = hash2(x, y, seed);
      if (n > 0.86) {
        ctx.fillStyle = `rgba(255,255,255,${bandAlpha * 0.6})`;
        ctx.fillRect(x, y, 2, 2);
      } else if (n < 0.14) {
        ctx.fillStyle = `rgba(22,20,18,${bandAlpha * 1.15})`;
        ctx.fillRect(x, y, 2, 2);
      } else if (n > 0.45 && n < 0.49 && y > h - 42) {
        ctx.fillStyle = 'rgba(122, 58, 22, 0.34)';
        ctx.fillRect(x, y, 2, 3);
      }
    }
  }

  // Heavy top & bottom welded box-beam frame rails
  ctx.fillStyle = darkHex;
  ctx.fillRect(0, 0, w, 10);
  ctx.fillRect(0, h - 10, w, 10);
  ctx.fillStyle = brightEdge;
  ctx.fillRect(0, 1, w, 2);
  ctx.fillRect(0, h - 10, w, 1);
  ctx.fillStyle = deepShadow;
  ctx.fillRect(0, 8, w, 2);
  ctx.fillRect(0, h - 2, w, 2);

  // Side vertical steel corner posts
  ctx.fillStyle = darkHex;
  ctx.fillRect(0, 0, 8, h);
  ctx.fillRect(w - 8, 0, 8, h);
  ctx.fillStyle = lightHex;
  ctx.fillRect(2, 10, 2, h - 20);
  ctx.fillRect(w - 4, 10, 2, h - 20);

  // Forklift pocket cutouts along lower steel rail
  for (const fx of [72, 168]) {
    ctx.fillStyle = '#181a1e';
    ctx.fillRect(fx, h - 8, 16, 6);
    ctx.fillStyle = '#3a3e44';
    ctx.fillRect(fx, h - 9, 16, 1);
    ctx.fillStyle = '#6c4228';
    ctx.fillRect(fx - 2, h - 7, 2, 5);
    ctx.fillRect(fx + 16, h - 7, 2, 5);
  }

  // Rivet line along top & bottom rails
  for (let rx = 14; rx < w - 12; rx += 12) {
    ctx.fillStyle = deepShadow;
    ctx.fillRect(rx, 4, 2, 2);
    ctx.fillRect(rx, h - 6, 2, 2);
    ctx.fillStyle = brightEdge;
    ctx.fillRect(rx, 3, 1, 1);
    ctx.fillRect(rx, h - 7, 1, 1);
  }

  // Authentic cast-steel corner ISO blocks with oval twist-lock apertures
  const corners = [
    [0, 0],
    [w - 11, 0],
    [0, h - 11],
    [w - 11, h - 11],
  ];
  for (const [cx, cy] of corners) {
    ctx.fillStyle = '#31363d';
    ctx.fillRect(cx, cy, 11, 11);
    ctx.fillStyle = '#5a626b';
    ctx.fillRect(cx + 1, cy + 1, 9, 1);
    ctx.fillRect(cx + 1, cy + 1, 1, 9);
    ctx.fillStyle = '#121417';
    ctx.fillRect(cx + 3, cy + 4, 5, 3);
  }

  // Rain/rust drip streaks falling from top beam
  for (let x = 12; x < w - 12; x += 6) {
    const chance = hash2(x, 3, seed + 7);
    if (chance > 0.62) {
      const len = 8 + Math.floor(hash2(x, 9, seed + 11) * 28);
      ctx.fillStyle = chance > 0.84 ? 'rgba(110, 48, 20, 0.42)' : 'rgba(22, 24, 28, 0.25)';
      ctx.fillRect(x, 10, 2, len);
    }
  }

  // Lower chipped paint revealing dark steel & rust
  for (let x = 10; x < w - 10; x += 4) {
    if (hash2(x, 99, seed + 31) > 0.65) {
      ctx.fillStyle = '#5c3119';
      ctx.fillRect(x, h - 11, 3, 2);
      if (hash2(x, 101, seed) > 0.6) {
        ctx.fillStyle = '#2d3138';
        ctx.fillRect(x + 1, h - 10, 2, 1);
      }
    }
  }

  // Crisp stenciled shipping brand logo (pixel bitmap font, zero blur!)
  if (label) {
    drawPixelText(ctx, label, w * 0.5, h * 0.46, 4, labelColor, {
      shadowColor: 'rgba(0,0,0,0.42)',
      wearSeed: seed + 55,
      wearChance: 0.04,
    });
    // High-vis yellow/black height decal at top-right
    ctx.fillStyle = '#e5b024';
    ctx.fillRect(w - 30, 14, 16, 10);
    ctx.fillStyle = '#1b1d20';
    ctx.fillRect(w - 28, 16, 12, 6);
    ctx.fillStyle = '#e5b024';
    ctx.fillRect(w - 26, 18, 8, 2);
    // Crisp serial code top-left
    drawPixelText(ctx, `BFGU ${140 + (seed % 80)}`, 14, 19, 1, 'rgba(244,246,248,0.88)', {
      align: 'left',
      shadowColor: 'rgba(0,0,0,0.45)',
    });
    drawPixelText(ctx, '45G1', w - 34, 19, 1, 'rgba(244,246,248,0.82)', {
      align: 'right',
      shadowColor: 'rgba(0,0,0,0.45)',
    });
  } else {
    // Even plain containers get subtle ISO stencil & corner data plate
    drawPixelText(ctx, `BF-${200 + (seed % 600)}`, w - 16, 20, 1, 'rgba(240,242,245,0.72)', {
      align: 'right',
      shadowColor: 'rgba(0,0,0,0.35)',
    });
  }

  return makeTex(canvas, maxAnisotropy, { pixel: true, clamp: true });
}

export function createContainerDoorTexture(
  baseHex: string,
  darkHex: string,
  lightHex: string,
  maxAnisotropy: number,
  seed = 23,
): THREE.CanvasTexture {
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  const deepShadow = shiftHex(darkHex, -28);
  const brightEdge = shiftHex(lightHex, 24);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Inner door leaf panel horizontal stamped corrugations
  for (let y = 14; y < h - 14; y += 12) {
    ctx.fillStyle = deepShadow;
    ctx.fillRect(11, y, w - 22, 1);
    ctx.fillStyle = darkHex;
    ctx.fillRect(11, y + 1, w - 22, 3);
    ctx.fillStyle = lightHex;
    ctx.fillRect(11, y + 4, w - 22, 2);
    ctx.fillStyle = brightEdge;
    ctx.fillRect(11, y + 6, w - 22, 1);
  }

  // Subtle surface weathering & paint chips
  for (let y = 12; y < h - 12; y += 2) {
    for (let x = 10; x < w - 10; x += 2) {
      const n = hash2(x, y, seed);
      if (n > 0.88) {
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(x, y, 2, 2);
      } else if (n < 0.12) {
        ctx.fillStyle = 'rgba(18,20,24,0.16)';
        ctx.fillRect(x, y, 2, 2);
      } else if (y > h - 32 && n > 0.5 && n < 0.56) {
        ctx.fillStyle = 'rgba(116,52,20,0.4)';
        ctx.fillRect(x, y, 2, 3);
      }
    }
  }

  // Outer door frame & thick black center rubber gasket
  ctx.fillStyle = darkHex;
  ctx.fillRect(0, 0, w, 10);
  ctx.fillRect(0, h - 10, w, 10);
  ctx.fillRect(0, 0, 9, h);
  ctx.fillRect(w - 9, 0, 9, h);
  ctx.fillStyle = deepShadow;
  ctx.fillRect(9, 10, w - 18, 2);
  ctx.fillRect(9, h - 12, w - 18, 2);

  // Center black vertical rubber gasket seal
  ctx.fillStyle = '#141619';
  ctx.fillRect(w / 2 - 2, 10, 4, h - 20);
  ctx.fillStyle = '#2d3138';
  ctx.fillRect(w / 2 - 1, 10, 1, h - 20);

  // Corner hinges along outer door edges
  for (const hy of [22, 54, 86, 106]) {
    for (const hx of [7, w - 15]) {
      ctx.fillStyle = '#3b4048';
      ctx.fillRect(hx, hy, 8, 6);
      ctx.fillStyle = '#7c8590';
      ctx.fillRect(hx + 1, hy + 1, 6, 1);
      ctx.fillStyle = '#1e2024';
      ctx.fillRect(hx + 3, hy, 2, 6);
      ctx.fillStyle = 'rgba(118,54,20,0.48)';
      ctx.fillRect(hx + 2, hy + 6, 3, 5);
    }
  }

  // 4 galvanized steel vertical locking rods + cam-locks + latch handles
  const bars = [32, 46, 82, 96];
  for (const bx of bars) {
    ctx.fillStyle = '#2c3138';
    ctx.fillRect(bx - 1, 10, 6, h - 20);
    ctx.fillStyle = '#6c7580';
    ctx.fillRect(bx, 10, 4, h - 20);
    ctx.fillStyle = '#b4bec9';
    ctx.fillRect(bx + 1, 10, 1, h - 20);
    // Keeper clamps
    for (const ky of [20, 52, 92]) {
      ctx.fillStyle = '#22262b';
      ctx.fillRect(bx - 2, ky, 8, 5);
      ctx.fillStyle = '#9aa4b0';
      ctx.fillRect(bx - 1, ky + 1, 6, 1);
    }
    // Cam latch handle
    ctx.fillStyle = '#1d2024';
    ctx.fillRect(bx - 3, Math.floor(h * 0.56), 10, 14);
    ctx.fillStyle = '#c88c24';
    ctx.fillRect(bx - 1, Math.floor(h * 0.6), 6, 6);
  }

  // Corner ISO blocks
  for (const [cx, cy] of [[0, 0], [w - 10, 0], [0, h - 10], [w - 10, h - 10]]) {
    ctx.fillStyle = '#2e3238';
    ctx.fillRect(cx, cy, 10, 10);
    ctx.fillStyle = '#5a626b';
    ctx.fillRect(cx + 1, cy + 1, 8, 1);
    ctx.fillStyle = '#101215';
    ctx.fillRect(cx + 3, cy + 3, 4, 4);
  }

  // Crisp serial & warning plates
  drawPixelText(ctx, '45G1', 15, 22, 1, '#f2f0e6', { align: 'left', shadowColor: 'rgba(0,0,0,0.45)' });
  ctx.fillStyle = '#e5a92a';
  ctx.fillRect(w - 30, 15, 16, 11);
  ctx.fillStyle = '#1e1e1f';
  ctx.fillRect(w - 28, 17, 12, 7);
  ctx.fillStyle = '#e5a92a';
  ctx.fillRect(w - 23, 19, 2, 3);
  // White CSC data plate bottom-left door
  ctx.fillStyle = '#b4bcc4';
  ctx.fillRect(14, 92, 14, 10);
  ctx.fillStyle = '#252a30';
  ctx.fillRect(16, 94, 10, 1);
  ctx.fillRect(16, 96, 8, 1);
  ctx.fillRect(16, 98, 10, 1);

  return makeTex(canvas, maxAnisotropy, { pixel: true, clamp: true });
}

export function createContainerRoofTexture(
  baseHex: string,
  darkHex: string,
  lightHex: string,
  maxAnisotropy: number,
  seed = 31,
): THREE.CanvasTexture {
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  const deepShadow = shiftHex(darkHex, -24);
  const brightEdge = shiftHex(lightHex, 18);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Deep multi-tone roof corrugations with rainwater grime inside troughs
  for (let x = 6; x < w - 6; x += 8) {
    ctx.fillStyle = deepShadow;
    ctx.fillRect(x, 6, 1, h - 12);
    ctx.fillStyle = darkHex;
    ctx.fillRect(x + 1, 6, 2, h - 12);
    ctx.fillStyle = baseHex;
    ctx.fillRect(x + 3, 6, 2, h - 12);
    ctx.fillStyle = lightHex;
    ctx.fillRect(x + 5, 6, 2, h - 12);
    ctx.fillStyle = brightEdge;
    ctx.fillRect(x + 7, 6, 1, h - 12);
  }

  // Welded steel roof patch plate
  const px = 38 + (seed % 34);
  const py = 40;
  ctx.fillStyle = shiftHex(baseHex, 12);
  ctx.fillRect(px, py, 22, 18);
  ctx.fillStyle = deepShadow;
  ctx.fillRect(px, py, 22, 1);
  ctx.fillRect(px, py + 17, 22, 1);
  ctx.fillRect(px, py, 1, 18);
  ctx.fillRect(px + 21, py, 1, 18);

  // Outer perimeter steel header rails & corner castings
  ctx.fillStyle = darkHex;
  ctx.fillRect(0, 0, w, 6);
  ctx.fillRect(0, h - 6, w, 6);
  ctx.fillRect(0, 0, 6, h);
  ctx.fillRect(w - 6, 0, 6, h);
  for (const [cx, cy] of [[0, 0], [w - 9, 0], [0, h - 9], [w - 9, h - 9]]) {
    ctx.fillStyle = '#2d3138';
    ctx.fillRect(cx, cy, 9, 9);
    ctx.fillStyle = '#121417';
    ctx.fillRect(cx + 3, cy + 3, 3, 3);
  }

  // Crisp rainwater dirt, soot & oxidation speckles
  for (let i = 0; i < 420; i++) {
    const gx = Math.floor(hash2(i, 2, seed) * (w - 12)) + 6;
    const gy = Math.floor(hash2(i, 9, seed + 7) * (h - 12)) + 6;
    const isRust = hash2(i, 15, seed) > 0.72;
    ctx.fillStyle = isRust ? 'rgba(110,54,24,0.32)' : 'rgba(24,26,28,0.22)';
    ctx.fillRect(gx, gy, 2 + (i % 3), 2 + (i % 2));
  }

  return makeTex(canvas, maxAnisotropy, { pixel: true, clamp: true });
}

export function createConcretePanelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  // Seamless continuous poured concrete mineral aggregate (no black/dark grid lines between blocks!)
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n = hash2(x, y, 409);
      const wx = (x >> 3) & 15;
      const wy = (y >> 3) & 15;
      const q = hash2(wx, wy, 419);
      const base = 152 + (n - 0.5) * 24 + (q - 0.5) * 12;
      const r = clampByte(base + (n > 0.85 ? 5 : 0));
      const g = clampByte(base + 1);
      const b = clampByte(base + 4 + (n < 0.15 ? 4 : 0));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  return makeTex(canvas, maxAnisotropy, { pixel: true });
}

export function createDarkConcreteTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  // Seamless dark slate concrete without perimeter border lines
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n = hash2(x, y, 911);
      const m = hash2((x >> 2) & 15, (y >> 2) & 15, 919);
      const v = clampByte(80 + (n - 0.5) * 24 + (m - 0.5) * 10);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return makeTex(canvas, maxAnisotropy, { pixel: true });
}

export function createOuterAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  // Gritty industrial crushed-gravel asphalt with multi-tone mineral speckle
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n = hash2(x, y, 1201);
      const macro = hash2(x >> 3, y >> 3, 1213);
      const base = 92 + (n - 0.5) * 34 + (macro - 0.5) * 16;
      const warm = n > 0.8 ? 6 : 0;
      ctx.fillStyle = `rgb(${clampByte(base + warm)},${clampByte(base + 1)},${clampByte(base + 4)})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  // Faint expansion crack & tar repair patch
  ctx.fillStyle = 'rgba(42,46,52,0.55)';
  ctx.fillRect(28, 0, 2, 48);
  ctx.fillRect(30, 46, 18, 2);
  ctx.fillRect(46, 48, 2, 80);
  ctx.fillStyle = 'rgba(54,58,64,0.45)';
  ctx.fillRect(82, 76, 26, 18);
  return makeTex(canvas, maxAnisotropy, { pixel: true, repeatX: 40, repeatY: 40 });
}

export function createCorrugatedMetalTexture(
  baseHex: string,
  darkHex: string,
  lightHex: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  // Use width 60 (exact multiple of 6px rib) so left/right edges tile 100% seamlessly with zero seam!
  const size = 60;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  const deepShadow = shiftHex(darkHex, -20);
  const brightCrest = shiftHex(lightHex, 20);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Continuous unbroken vertical corrugated ribs (no horizontal block-divider lines!)
  for (let x = 0; x < size; x += 6) {
    ctx.fillStyle = deepShadow;
    ctx.fillRect(x, 0, 1, size);
    ctx.fillStyle = darkHex;
    ctx.fillRect(x + 1, 0, 1, size);
    ctx.fillStyle = baseHex;
    ctx.fillRect(x + 2, 0, 1, size);
    ctx.fillStyle = lightHex;
    ctx.fillRect(x + 3, 0, 1, size);
    ctx.fillStyle = brightCrest;
    ctx.fillRect(x + 4, 0, 1, size);
    ctx.fillStyle = darkHex;
    ctx.fillRect(x + 5, 0, 1, size);
  }

  // Subtle scattered oxidation flecks
  for (let i = 0; i < 45; i++) {
    const rx = Math.floor(hash2(i, 3, 607) * size);
    const ry = Math.floor(hash2(i, 7, 613) * size);
    ctx.fillStyle = hash2(i, 11, 617) > 0.45 ? 'rgba(116,58,28,0.28)' : 'rgba(26,28,32,0.18)';
    ctx.fillRect(rx, ry, 2, 2 + (i % 3));
  }

  return makeTex(canvas, maxAnisotropy, { pixel: true });
}

export function createRivetedSteelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  // Seamless continuous brushed gunmetal structural steel (no black block-border lines!)
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n = hash2(x, y, 1301);
      const streak = hash2(0, y, 1307) * 8 - 4;
      const v = clampByte(62 + (n - 0.5) * 18 + streak);
      ctx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  // Tiny sparse rust & machined highlight specks
  for (let i = 0; i < 24; i++) {
    const sx = Math.floor(hash2(i, 1, 1319) * size);
    const sy = Math.floor(hash2(i, 2, 1319) * size);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(116,58,24,0.34)' : 'rgba(148,158,170,0.18)';
    ctx.fillRect(sx, sy, 2, 2);
  }
  return makeTex(canvas, maxAnisotropy, { pixel: true });
}

export function createRailSteelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  // Forged brushed steel rail head with rusty oxidized side flanges
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n = hash2(x, y, 1409);
      const isCrown = x >= 16 && x < 48;
      if (isCrown) {
        const v = clampByte(152 + (n - 0.5) * 30 + (x === 24 || x === 26 ? 26 : 0));
        ctx.fillStyle = `rgb(${v},${v + 4},${v + 10})`;
      } else {
        const r = clampByte(102 + (n - 0.5) * 28);
        const g = clampByte(70 + (n - 0.5) * 18);
        const b = clampByte(50 + (n - 0.5) * 14);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
      }
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return makeTex(canvas, maxAnisotropy, { pixel: true, repeatX: 1, repeatY: 16 });
}

export function createGalvanizedSteelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  // Seamless crystalline zinc spangle galvanized steel facets (no horizontal divider lines!)
  for (let y = 0; y < size; y += 4) {
    for (let x = 0; x < size; x += 4) {
      const n = hash2(x >> 2, y >> 2, 1511);
      const base = 136 + (n - 0.5) * 38;
      ctx.fillStyle = `rgb(${clampByte(base)},${clampByte(base + 4)},${clampByte(base + 10)})`;
      ctx.fillRect(x, y, 4, 4);
      ctx.fillStyle = n > 0.6 ? 'rgba(255,255,255,0.2)' : 'rgba(30,36,42,0.14)';
      ctx.fillRect(x + 2, y, 2, 2);
    }
  }
  return makeTex(canvas, maxAnisotropy, { pixel: true });
}

export function createPaintedMetalTexture(
  baseHex: string,
  _darkHex: string,
  _lightHex: string,
  maxAnisotropy: number,
  options?: { seed?: number },
): THREE.CanvasTexture {
  const size = 64;
  const seed = options?.seed ?? 1601;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  // 100% seamless brushed painted steel grain (no perimeter grid lines!)
  for (let y = 0; y < size; y += 2) {
    const rowShift = (hash2(0, y, seed) - 0.5) * 8;
    for (let x = 0; x < size; x += 2) {
      const n = (hash2(x, y, seed + 5) - 0.5) * 12 + rowShift;
      ctx.fillStyle = shiftHex(baseHex, n);
      ctx.fillRect(x, y, 2, 2);
    }
  }

  for (let i = 0; i < 16; i++) {
    const rx = Math.floor(hash2(i, 1, seed + 17) * size);
    const ry = Math.floor(hash2(i, 2, seed + 29) * size);
    ctx.fillStyle = 'rgba(42,36,30,0.18)';
    ctx.fillRect(rx, ry, 2, 2);
  }

  return makeTex(canvas, maxAnisotropy, { pixel: true });
}

export function createWhiteTrailerTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 192;
  const h = 80;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  // Clean weathered aluminum-white vertical panels (single-panel clamp!)
  for (let y = 0; y < h; y += 2) {
    const grime = y > h - 20 ? 12 : 0;
    for (let x = 0; x < w; x += 2) {
      const n = (hash2(x, y, 1709) - 0.5) * 12;
      const v = clampByte(208 + n - grime);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  // Vertical panel seams + rivet columns every 24px
  for (let x = 0; x < w; x += 24) {
    ctx.fillStyle = '#8b929a';
    ctx.fillRect(x, 5, 1, h - 13);
    ctx.fillStyle = '#eaedf0';
    ctx.fillRect(x + 1, 5, 1, h - 13);
    for (let y = 8; y < h - 14; y += 8) {
      ctx.fillStyle = '#686f77';
      ctx.fillRect(x + 3, y, 2, 2);
    }
  }
  // Extruded aluminum top & bottom trim rails
  ctx.fillStyle = '#9aa3ac';
  ctx.fillRect(0, 0, w, 5);
  ctx.fillRect(0, h - 8, w, 8);
  ctx.fillStyle = '#5c646d';
  ctx.fillRect(0, 5, w, 1);
  // Single clean red/white DOT reflective conspicuity tape strip along bottom skirt
  for (let x = 0; x < w; x += 16) {
    ctx.fillStyle = '#c42e28';
    ctx.fillRect(x, h - 12, 8, 3);
    ctx.fillStyle = '#f4f6f8';
    ctx.fillRect(x + 8, h - 12, 8, 3);
  }
  return makeTex(canvas, maxAnisotropy, { pixel: true, clamp: true });
}

export function createTireTreadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  // Dark vulcanized rubber base with dusty concrete residue inside tread grooves
  ctx.fillStyle = '#141618';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 8) {
    // Deep chevron/block rubber tread lugs
    for (let x = 0; x < size; x += 16) {
      const n = (hash2(x, y, 1801) - 0.5) * 14;
      const v = clampByte(42 + n);
      ctx.fillStyle = `rgb(${v},${v + 1},${v + 2})`;
      ctx.fillRect(x + 1, y + 1, 13, 5);
      // Raised lug specular top highlight
      ctx.fillStyle = `rgb(${v + 16},${v + 17},${v + 19})`;
      ctx.fillRect(x + 2, y + 1, 11, 1);
      // Concrete dust speck trapped in recessed tread groove
      if (hash2(x, y + 6, 1811) > 0.35) {
        ctx.fillStyle = '#3b3c3a';
        ctx.fillRect(x + 4, y + 6, 6, 1);
      }
    }
  }
  // Rim groove border highlight
  ctx.fillStyle = '#52575e';
  ctx.fillRect(0, 0, 2, size);
  ctx.fillRect(size - 2, 0, 2, size);
  return makeTex(canvas, maxAnisotropy, { pixel: true });
}

export function createLocoBodyTileTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  // Clean seamless weathered oxide-rust diesel steel without border grid seams
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n = (hash2(x, y, 1901) - 0.5) * 18;
      const patch = hash2((x >> 3) & 7, (y >> 3) & 7, 1907);
      const isRust = patch > 0.72;
      const r = clampByte((isRust ? 120 : 96) + n);
      const g = clampByte((isRust ? 60 : 56) + n * 0.65);
      const b = clampByte((isRust ? 36 : 40) + n * 0.45);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return makeTex(canvas, maxAnisotropy, { pixel: true });
}

export function createLocoHoodSideTexture(maxAnisotropy: number): THREE.CanvasTexture {
  // Single-panel diesel locomotive hood side matching 7.6m × 2.1m (~3.6:1)
  const w = 256;
  const h = 72;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  // Weathered oxide-brown steel hood base with gentle top soot & bottom grime
  for (let y = 0; y < h; y += 2) {
    const soot = y < 10 ? (10 - y) * 1.8 : 0;
    const grime = y > h - 12 ? (y - (h - 12)) * 1.4 : 0;
    for (let x = 0; x < w; x += 2) {
      const n = (hash2(x, y, 1913) - 0.5) * 16;
      const patch = hash2(x >> 3, y >> 3, 1917);
      const isRust = patch > 0.74;
      const r = clampByte((isRust ? 122 : 98) + n - soot - grime);
      const g = clampByte((isRust ? 62 : 58) + n * 0.65 - soot - grime);
      const b = clampByte((isRust ? 36 : 40) + n * 0.45 - soot - grime);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Top & bottom frame edge rails
  ctx.fillStyle = '#382214';
  ctx.fillRect(0, 0, w, 4);
  ctx.fillRect(0, h - 5, w, 5);
  ctx.fillStyle = '#8b5738';
  ctx.fillRect(0, 4, w, 1);

  // Vertical engine access door panels along hood
  for (let px = 16; px < w - 16; px += 28) {
    ctx.fillStyle = '#301c11';
    ctx.fillRect(px, 12, 1, h - 24);
    ctx.fillStyle = '#855336';
    ctx.fillRect(px + 1, 12, 1, h - 24);
  }

  // Rear radiator cooling intake louvers (ONLY at rear left!)
  for (const lx of [16, 48]) {
    ctx.fillStyle = '#201814';
    ctx.fillRect(lx, 12, 24, 28);
    for (let ly = 14; ly < 38; ly += 4) {
      ctx.fillStyle = '#0d0b0a';
      ctx.fillRect(lx + 2, ly, 20, 2);
      ctx.fillStyle = '#5c4636';
      ctx.fillRect(lx + 2, ly + 2, 20, 1);
    }
  }

  // Single crisp yellow & dark railroad safety waist stripe along bottom
  ctx.fillStyle = '#cfa028';
  ctx.fillRect(0, h - 16, w, 6);
  ctx.fillStyle = '#1b1d20';
  ctx.fillRect(0, h - 10, w, 3);
  for (let x = 0; x < w; x += 6) {
    if (hash2(x, 60, 1933) > 0.8) {
      ctx.fillStyle = '#6b422a';
      ctx.fillRect(x, h - 16, 3, 6);
    }
  }

  // ONE clean railroad unit stencil on right side of hood
  drawPixelText(ctx, 'BF-09', 184, 30, 3, '#ece6d8', {
    shadowColor: 'rgba(0,0,0,0.48)',
    wearSeed: 1949,
    wearChance: 0.04,
  });

  return makeTex(canvas, maxAnisotropy, { pixel: true, clamp: true });
}

export function createGondolaWallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  // Clean seamless tileable ribbed oxide-steel wall for open-top gondola cars (NO doors, NO text!)
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n = (hash2(x, y, 2011) - 0.5) * 16;
      const r = clampByte(98 + n);
      const g = clampByte(56 + n * 0.65);
      const b = clampByte(36 + n * 0.45);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  // Clean repeating exterior vertical steel ribs every 16px
  for (let x = 0; x < size; x += 16) {
    ctx.fillStyle = '#382013';
    ctx.fillRect(x, 0, 2, size);
    ctx.fillStyle = '#5e3520';
    ctx.fillRect(x + 2, 0, 2, size);
    ctx.fillStyle = '#8b5738';
    ctx.fillRect(x + 4, 0, 2, size);
  }
  // Subtle rust flecks
  for (let i = 0; i < 28; i++) {
    ctx.fillStyle = 'rgba(128,62,28,0.34)';
    ctx.fillRect(Math.floor(hash2(i, 1, 2027) * size), Math.floor(hash2(i, 2, 2027) * size), 2, 3);
  }
  return makeTex(canvas, maxAnisotropy, { pixel: true });
}

export function createBoxcarSideTexture(maxAnisotropy: number): THREE.CanvasTexture {
  // Single-panel freight boxcar side matching 10.2m × 2.9m (~3.5:1) — ZERO tiling distortion!
  const w = 256;
  const h = 80;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  for (let y = 0; y < h; y += 2) {
    const grime = y > h - 16 ? (y - (h - 16)) * 1.1 : 0;
    for (let x = 0; x < w; x += 2) {
      const n = (hash2(x, y, 2003) - 0.5) * 16;
      const r = clampByte(104 + n - grime);
      const g = clampByte(58 + n * 0.65 - grime);
      const b = clampByte(38 + n * 0.45 - grime);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Uniform exterior vertical steel weld ribs across side panels
  for (let x = 8; x < w - 8; x += 12) {
    ctx.fillStyle = '#3b2114';
    ctx.fillRect(x, 6, 1, h - 14);
    ctx.fillStyle = '#8b5538';
    ctx.fillRect(x + 1, 6, 1, h - 14);
  }

  // Top & bottom welded structural flange beams
  ctx.fillStyle = '#382014';
  ctx.fillRect(0, 0, w, 6);
  ctx.fillRect(0, h - 8, w, 8);
  ctx.fillStyle = '#8f593b';
  ctx.fillRect(0, 6, w, 1);

  // Side corner posts
  ctx.fillStyle = '#382014';
  ctx.fillRect(0, 0, 6, h);
  ctx.fillRect(w - 6, 0, 6, h);

  // ONE centered sliding corrugated steel freight door with upper/lower rail tracks
  const dx = 102;
  const dw = 52;
  ctx.fillStyle = '#4e2e1d';
  ctx.fillRect(dx, 10, dw, h - 20);
  ctx.fillStyle = '#2a180e';
  ctx.fillRect(dx - 6, 8, dw + 12, 3);
  ctx.fillRect(dx - 6, h - 11, dw + 12, 3);
  ctx.fillRect(dx, 10, 2, h - 20);
  ctx.fillRect(dx + dw - 2, 10, 2, h - 20);
  // Horizontal stamped ribs on sliding door
  for (let dy = 16; dy < h - 14; dy += 8) {
    ctx.fillStyle = '#73442b';
    ctx.fillRect(dx + 3, dy, dw - 6, 2);
    ctx.fillStyle = '#2e1b10';
    ctx.fillRect(dx + 3, dy + 2, dw - 6, 2);
  }
  // Vertical door latch handle
  ctx.fillStyle = '#9aa3ad';
  ctx.fillRect(dx + 6, 40, 3, 12);

  // ONE clean railroad marking on left & capacity stencil on right
  drawPixelText(ctx, 'BF', 50, 28, 3, '#ece4d8', { shadowColor: 'rgba(0,0,0,0.42)', wearSeed: 2039, wearChance: 0.04 });
  drawPixelText(ctx, '742', 50, 48, 2, '#e2dacd', { shadowColor: 'rgba(0,0,0,0.42)', wearSeed: 2053, wearChance: 0.05 });
  drawPixelText(ctx, 'CAPY', 202, 46, 1, '#dcd4c8', { shadowColor: 'rgba(0,0,0,0.4)' });
  drawPixelText(ctx, '70T', 202, 56, 1, '#dcd4c8', { shadowColor: 'rgba(0,0,0,0.4)' });

  // Yellow reflective safety dots along bottom sill
  for (let rx = 20; rx < w - 16; rx += 42) {
    ctx.fillStyle = '#dfb028';
    ctx.fillRect(rx, h - 6, 8, 3);
  }

  return makeTex(canvas, maxAnisotropy, { pixel: true, clamp: true });
}

export function createBoxcarEndTexture(maxAnisotropy: number): THREE.CanvasTexture {
  // Single-panel freight boxcar end wall matching 2.8m × 2.9m (~1:1)
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  for (let y = 0; y < size; y += 2) {
    const grime = y > size - 18 ? 14 : 0;
    for (let x = 0; x < size; x += 2) {
      const n = (hash2(x, y, 2069) - 0.5) * 16;
      ctx.fillStyle = `rgb(${clampByte(98 + n - grime)},${clampByte(55 + n * 0.65 - grime)},${clampByte(36 + n * 0.45 - grime)})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  // Horizontal stamped reinforcement end ribs
  for (let y = 12; y < size - 14; y += 10) {
    ctx.fillStyle = '#382014';
    ctx.fillRect(8, y, size - 16, 2);
    ctx.fillStyle = '#8b5638';
    ctx.fillRect(8, y + 2, size - 16, 2);
  }
  // Frame borders
  ctx.fillStyle = '#382014';
  ctx.fillRect(0, 0, size, 6);
  ctx.fillRect(0, size - 8, size, 8);
  ctx.fillRect(0, 0, 6, size);
  ctx.fillRect(size - 6, 0, 6, size);
  // Steel vertical safety grab-iron ladder on right edge
  ctx.fillStyle = '#5c646d';
  ctx.fillRect(size - 20, 8, 2, size - 16);
  ctx.fillRect(size - 10, 8, 2, size - 16);
  for (let ry = 14; ry < size - 12; ry += 10) {
    ctx.fillStyle = '#9aa3ad';
    ctx.fillRect(size - 20, ry, 12, 2);
  }
  return makeTex(canvas, maxAnisotropy, { pixel: true, clamp: true });
}

export function createCoalPileTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  ctx.fillStyle = '#141518';
  ctx.fillRect(0, 0, size, size);

  // Overlapping sharp faceted anthracite coal chunks with specular glint edges
  for (let i = 0; i < 120; i++) {
    const cx = Math.floor(hash2(i, 1, 2111) * size);
    const cy = Math.floor(hash2(i, 2, 2111) * size);
    const cw = 4 + Math.floor(hash2(i, 3, 2111) * 7);
    const ch = 4 + Math.floor(hash2(i, 4, 2111) * 6);
    const shade = 24 + Math.floor(hash2(i, 5, 2111) * 34);
    ctx.fillStyle = '#0c0d10';
    ctx.fillRect(cx - 1, cy - 1, cw + 2, ch + 2);
    ctx.fillStyle = `rgb(${shade},${shade + 1},${shade + 4})`;
    ctx.fillRect(cx, cy, cw, ch);
    ctx.fillStyle = `rgb(${shade + 22},${shade + 24},${shade + 30})`;
    ctx.fillRect(cx, cy, Math.max(2, cw - 2), 2);
  }
  return makeTex(canvas, maxAnisotropy, { pixel: true });
}

export function createChainLinkFenceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);
  ctx.clearRect(0, 0, size, size);

  // Razor-sharp pixel-stepped twisted galvanized diamond wire mesh
  const step = 16;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d1 = (x + y) % step;
      const d2 = (x - y + size * 4) % step;
      const isWireA = d1 <= 1;
      const isWireB = d2 <= 1;
      if (isWireA || isWireB) {
        const isKnot = isWireA && isWireB;
        const isHighlight = isKnot || d1 === 0 || d2 === 0;
        ctx.fillStyle = isHighlight ? '#c4cdd6' : '#6f7882';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  return makeTex(canvas, maxAnisotropy, { pixel: true, crispMin: true, repeatX: 1, repeatY: 1 });
}

export function createRailBallastTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  ctx.fillStyle = '#4e4a45';
  ctx.fillRect(0, 0, size, size);

  // Crisp multi-tone angular crushed ballast stones
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const h = hash2(x, y, 733);
      const pebble = hash2(x >> 2, y >> 2, 743);
      const oilStain = Math.abs(x - size * 0.5) < 16 ? 0.72 : 1.0;
      const warm = pebble > 0.65 ? 12 : pebble < 0.25 ? -6 : 0;
      const r = clampByte((76 + h * 58 + warm) * oilStain);
      const g = clampByte((72 + h * 54 + warm * 0.6) * oilStain);
      const b = clampByte((68 + h * 50) * oilStain);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Rich weathered oak railway sleepers (ties) with grain & rusty iron tie plates
  for (let y = 6; y < size; y += 26) {
    ctx.fillStyle = '#1e1610';
    ctx.fillRect(8, y + 9, size - 16, 2); // ground shadow under tie
    for (let ty = 0; ty < 9; ty++) {
      for (let tx = 8; tx < size - 8; tx += 2) {
        const g = hash2(tx, y + ty, 751);
        const edgeDark = ty === 0 || ty === 8 ? -16 : ty === 1 ? 10 : 0;
        ctx.fillStyle = `rgb(${clampByte(76 + g * 28 + edgeDark)},${clampByte(54 + g * 18 + edgeDark)},${clampByte(36 + g * 12 + edgeDark)})`;
        ctx.fillRect(tx, y + ty, 2, 1);
      }
    }
    // Rusty iron tie plates & spike heads aligned to rail gauge
    for (const rx of [26, 92]) {
      ctx.fillStyle = '#473024';
      ctx.fillRect(rx, y + 1, 10, 7);
      ctx.fillStyle = '#6c5a4e';
      ctx.fillRect(rx + 1, y + 2, 8, 1);
      ctx.fillStyle = '#1b1410';
      ctx.fillRect(rx + 1, y + 2, 2, 2);
      ctx.fillRect(rx + 7, y + 2, 2, 2);
      ctx.fillRect(rx + 1, y + 5, 2, 2);
      ctx.fillRect(rx + 7, y + 5, 2, 2);
    }
  }

  return makeTex(canvas, maxAnisotropy, { pixel: true });
}

export function createBarrelTexture(
  bodyHex: string,
  darkHex: string,
  stripeHex: string,
  maxAnisotropy: number,
  label = 'OIL',
): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  const lightHex = shiftHex(bodyHex, 28);
  const deepShadow = shiftHex(darkHex, -20);

  // Cylindrical horizontal lighting sheen + subtle paint speckles
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const sheen = Math.sin((x / size) * Math.PI * 2) * 16;
      const n = (hash2(x, y, 2203) - 0.5) * 12;
      ctx.fillStyle = shiftHex(bodyHex, sheen + n);
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Center stenciled label stripe band
  ctx.fillStyle = stripeHex;
  ctx.fillRect(0, 23, size, 15);
  ctx.fillStyle = '#b4b8bd';
  ctx.fillRect(0, 36, size, 2);
  drawPixelText(ctx, label, 22, 30, 1, '#1d2126');
  // Mini hazard diamond icon next to label
  ctx.fillStyle = '#c43124';
  ctx.fillRect(46, 28, 6, 5);
  ctx.fillStyle = '#e8c426';
  ctx.fillRect(48, 29, 2, 3);

  // Raised stamped rolling hoops (multi-tone highlight + deep shadow underside)
  for (const ry of [0, 18, 41, size - 5]) {
    ctx.fillStyle = lightHex;
    ctx.fillRect(0, ry, size, 2);
    ctx.fillStyle = darkHex;
    ctx.fillRect(0, ry + 2, size, 2);
    ctx.fillStyle = deepShadow;
    ctx.fillRect(0, ry + 4, size, 1);
  }

  // Subtle rim rust & paint chips
  for (let i = 0; i < 40; i++) {
    const rx = Math.floor(hash2(i, 1, 2213) * size);
    const ry = i % 2 === 0 ? 4 + (i % 5) : size - 8 - (i % 4);
    ctx.fillStyle = 'rgba(110,48,20,0.48)';
    ctx.fillRect(rx, ry, 2, 2);
  }

  return makeTex(canvas, maxAnisotropy, { pixel: true });
}

export function createBarrelTopTexture(
  bodyHex: string,
  darkHex: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  const rim = shiftHex(bodyHex, 24);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const dx = x - 32;
      const dy = y - 32;
      const dist = Math.hypot(dx, dy);
      if (dist > 28) {
        ctx.fillStyle = darkHex;
      } else if (dist > 24) {
        ctx.fillStyle = rim;
      } else {
        const n = (hash2(x, y, 2243) - 0.5) * 18;
        ctx.fillStyle = shiftHex(bodyHex, n - (dist > 20 ? 12 : 0));
      }
      ctx.fillRect(x, y, 2, 2);
    }
  }
  // Dual stamped bung plugs on drum lid
  ctx.fillStyle = '#33373d';
  ctx.fillRect(20, 22, 7, 7);
  ctx.fillStyle = '#a0a8b0';
  ctx.fillRect(22, 24, 3, 3);
  ctx.fillStyle = '#33373d';
  ctx.fillRect(40, 38, 5, 5);
  ctx.fillStyle = '#8b939b';
  ctx.fillRect(41, 39, 3, 3);

  return makeTex(canvas, maxAnisotropy, { pixel: true, clamp: true });
}

/**
 * Generates the razor-sharp Faithful pixel-art 1024×1024 Cargo Depot poured-concrete yard
 * covering [-56..+56]×[-56..+56] with beveled slabs, aggregate grain, oil stains,
 * tire-tread tracks, distressed yellow safety lines, crisp bitmap stencil labels
 * (`BAY 1`, `LANE 8`, `LANE 5`, `LANE 6`, `TRANSFER`, `CARGO LANE`, `RAILBAY`),
 * and gritty outer asphalt perimeter roads.
 */
export function createCargoYardGroundTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const S = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  disableAA(ctx);

  const wx = (x: number) => Math.round(((x + 56) / 112) * S);
  const wz = (z: number) => Math.round(((z + 56) / 112) * S);
  const ws = (len: number) => Math.round((len / 112) * S);

  // Base multi-tone poured concrete ground (no harsh 32px dark block grid borders!)
  const tile = 32;
  for (let ty = 0; ty < S; ty += tile) {
    for (let tx = 0; tx < S; tx += tile) {
      const h = hash2(tx, ty, 521);
      const slabBase = Math.round(150 + (h - 0.5) * 16);
      ctx.fillStyle = `rgb(${slabBase},${slabBase + 2},${slabBase + 5})`;
      ctx.fillRect(tx, ty, tile, tile);

      // Faithful crisp pixel aggregate speckle inside slab
      for (let py = 0; py < tile; py += 4) {
        for (let px = 0; px < tile; px += 4) {
          const n = hash2(tx + px, ty + py, 541);
          const v = clampByte(slabBase + (n - 0.5) * 20);
          ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
          ctx.fillRect(tx + px, ty + py, 4, 4);
        }
      }
    }
  }

  // Gritty outer asphalt perimeter highways (with multi-tone mineral speckle!)
  const paintAsphalt = (x0: number, z0: number, wLen: number, dLen: number) => {
    const px0 = wx(x0);
    const pz0 = wz(z0);
    const pw = ws(wLen);
    const pd = ws(dLen);
    ctx.fillStyle = '#363a40';
    ctx.fillRect(px0, pz0, pw, pd);
    for (let y = pz0; y < pz0 + pd; y += 4) {
      for (let x = px0; x < px0 + pw; x += 4) {
        const n = hash2(x, y, 587);
        const v = clampByte(54 + (n - 0.5) * 22);
        ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
        ctx.fillRect(x, y, 4, 4);
      }
    }
  };
  paintAsphalt(-56, 47, 112, 9);
  paintAsphalt(47, -56, 9, 112);
  paintAsphalt(-56, -56, 10, 103);

  // Crisp pixel-snapped dashed white road lane centerlines
  ctx.fillStyle = '#e5e8ec';
  for (let x = wx(-55); x < wx(46); x += 28) ctx.fillRect(x, wz(51.5) - 2, 16, 4);
  for (let z = wz(-55); z < wz(54); z += 28) ctx.fillRect(wx(51.5) - 2, z, 4, 16);

  // Raised concrete curb separating asphalt roads from terminal yard
  ctx.fillStyle = '#737981';
  ctx.fillRect(wx(-47), wz(46.2), ws(94), ws(0.9));
  ctx.fillRect(wx(46.2), wz(-47), ws(0.9), ws(94));
  ctx.fillStyle = '#b4bac2';
  ctx.fillRect(wx(-47), wz(46.2), ws(94), 2);
  ctx.fillRect(wx(46.2), wz(-47), 2, ws(94));

  // Crisp pixel-stippled rubber tire tread arcs sweeping through haul lanes
  const drawTireArc = (x0: number, z0: number, cx: number, cz: number, x1: number, z1: number) => {
    const steps = 110;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const omt = 1 - t;
      const px = omt * omt * x0 + 2 * omt * t * cx + t * t * x1;
      const pz = omt * omt * z0 + 2 * omt * t * cz + t * t * z1;
      const alpha = 0.24 + hash2(i, Math.round(x0), 601) * 0.16;
      ctx.fillStyle = `rgba(38,40,44,${alpha})`;
      if (i % 2 === 0) {
        ctx.fillRect(wx(px) - 3, wz(pz) - 3, 6, 4);
        ctx.fillRect(wx(px + 1.4) - 3, wz(pz) - 3, 6, 4);
      } else {
        ctx.fillRect(wx(px) - 2, wz(pz) - 2, 4, 4);
        ctx.fillRect(wx(px + 1.4) - 2, wz(pz) - 2, 4, 4);
      }
    }
  };
  drawTireArc(-18, -28, -18, 34, 8, 34);
  drawTireArc(4, 34, 21, 34, 21, -28);
  drawTireArc(-6, -32, -6, 28, 12, 28);
  drawTireArc(-22, 32, 0, 38, 22, 32);

  // Grime & diesel oil puddles beneath heavy container bays & forklift stops
  const grimeZones: Array<[number, number, number, number]> = [
    [-22, 2, 16, 26],
    [-8, -20, 7, 38],
    [7, -20, 12, 38],
    [-24, 31, 46, 7],
  ];
  for (const [gx, gz, gw, gd] of grimeZones) {
    const px0 = wx(gx);
    const pz0 = wz(gz);
    const pw = ws(gw);
    const pd = ws(gd);
    for (let y = pz0; y < pz0 + pd; y += 4) {
      for (let x = px0; x < px0 + pw; x += 4) {
        const n = hash2(x, y, 643);
        if (n > 0.35) {
          ctx.fillStyle = `rgba(48,50,54,${0.12 + (n - 0.35) * 0.18})`;
          ctx.fillRect(x, y, 4, 4);
        }
      }
    }
  }
  // Distinct darker oil stains near central truck/forklift bay
  for (const [ox, oz] of [[1.6, -1.2], [0.5, 10.5], [-1.5, -13.0], [18.5, 20.5]]) {
    for (let i = 0; i < 24; i++) {
      const dx = Math.floor((hash2(i, 1, Math.round(ox * 10)) - 0.5) * 20);
      const dz = Math.floor((hash2(i, 2, Math.round(oz * 10)) - 0.5) * 16);
      ctx.fillStyle = 'rgba(28,30,32,0.34)';
      ctx.fillRect(wx(ox) + dx, wz(oz) + dz, 4, 4);
    }
  }

  // Distressed yellow safety border lines (with crisp chipped wear pixels!)
  const drawYellowLine = (x0: number, z0: number, x1: number, z1: number, thickness = 4) => {
    const px0 = wx(x0);
    const pz0 = wz(z0);
    const px1 = wx(x1);
    const pz1 = wz(z1);
    const horiz = Math.abs(px1 - px0) >= Math.abs(pz1 - pz0);
    const len = horiz ? Math.abs(px1 - px0) : Math.abs(pz1 - pz0);
    const sx = Math.min(px0, px1);
    const sz = Math.min(pz0, pz1);
    ctx.fillStyle = '#dfa922';
    for (let i = 0; i < len; i += 2) {
      if (hash2(i, sx + sz, 661) < 0.08) continue;
      if (horiz) ctx.fillRect(sx + i, sz - Math.floor(thickness * 0.5), 2, thickness);
      else ctx.fillRect(sx - Math.floor(thickness * 0.5), sz + i, thickness, 2);
    }
  };
  const drawYellowRect = (x0: number, z0: number, x1: number, z1: number) => {
    drawYellowLine(x0, z0, x1, z0);
    drawYellowLine(x0, z1, x1, z1);
    drawYellowLine(x0, z0, x0, z1);
    drawYellowLine(x1, z0, x1, z1);
  };
  drawYellowRect(-44.5, -44.5, 44.5, 44.5);
  drawYellowLine(-24.5, -44, -24.5, 44);
  drawYellowLine(24.5, -44, 24.5, 44);
  drawYellowRect(33, -34, 44, 38);

  // Crisp white container bay outlines
  const drawWhiteRect = (x0: number, z0: number, x1: number, z1: number) => {
    const px0 = wx(x0);
    const pz0 = wz(z0);
    const pw = wx(x1) - px0;
    const pd = wz(z1) - pz0;
    ctx.fillStyle = 'rgba(242,245,248,0.9)';
    ctx.fillRect(px0, pz0, pw, 3);
    ctx.fillRect(px0, pz0 + pd - 3, pw, 3);
    ctx.fillRect(px0, pz0, 3, pd);
    ctx.fillRect(px0 + pw - 3, pz0, 3, pd);
  };
  drawWhiteRect(-23, 2, -11, 27);
  drawWhiteRect(-23, -28, -11, -2);
  drawWhiteRect(-9, -24, -1, 24);
  drawWhiteRect(5, -24, 18, 24);

  // Razor-sharp bitmap-font stenciled yard labels!
  const drawStencil = (text: string, x: number, z: number, rotRad = 0, scale = 2) => {
    ctx.save();
    ctx.translate(wx(x), wz(z));
    ctx.rotate(rotRad);
    drawPixelText(ctx, text, 0, 0, scale, 'rgba(244,246,248,0.92)', {
      shadowColor: 'rgba(42,46,52,0.32)',
      wearSeed: Math.round((x + 100) * 13 + (z + 100) * 7),
      wearChance: 0.05,
    });
    ctx.restore();
  };
  drawStencil('BAY 1', -21.5, 29.5, 0, 2);
  drawStencil('LANE 8', -15.0, 29.5, 0, 2);
  drawStencil('LANE 5', -4.5, 26.8, 0, 2);
  drawStencil('LANE 6', 11.5, 26.8, 0, 2);
  drawStencil('TRANSFER', 21.8, 12, -Math.PI / 2, 2);
  drawStencil('CARGO LANE', 21.8, -16, -Math.PI / 2, 2);
  drawStencil('RAILBAY', -0.8, 4, -Math.PI / 2, 2);

  return makeTex(canvas, maxAnisotropy, { pixel: true, clamp: true });
}

/* ────────────────── BASTION ISLAND PROCEDURAL TEXTURES ────────────────── */

export function createBasaltColumnTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  for (let x = 0; x < size; x++) {
    const col = Math.floor(x / 4);
    const edge = x % 4 === 0;
    const tone = edge ? 58 : Math.round(78 + hash2(col, 1, 211) * 26);
    for (let y = 0; y < size; y++) {
      const n = (hash2(x, y, 223) - 0.5) * 14;
      const v = Math.max(38, Math.min(130, Math.round(tone + n)));
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return makeTex(canvas, maxAnisotropy, { pixel: true });
}

export function createDarkTimberRoofTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#4e351e';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 4) {
    ctx.fillStyle = '#332010';
    ctx.fillRect(0, y, size, 1);
    for (let x = 0; x < size; x += 2) {
      const n = hash2(x, y, 317);
      const r = Math.round(82 + n * 24);
      const g = Math.round(54 + n * 18);
      const b = Math.round(30 + n * 12);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y + 1, 2, 3);
    }
  }
  return makeTex(canvas, maxAnisotropy, { pixel: true });
}

export function createWheatCropTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#c8a63c';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const h = hash2(x, y, 613);
      ctx.fillStyle = h > 0.7 ? '#ecd267' : h > 0.35 ? '#d4b345' : '#9c7e26';
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return makeTex(canvas, maxAnisotropy, { pixel: true });
}

export function createGardenBedTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#4f3822';
  ctx.fillRect(0, 0, size, size);
  // Tilled soil rows with lush green leaves
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / 6);
    const inLeaf = y % 6 >= 1 && y % 6 <= 4;
    for (let x = 0; x < size; x++) {
      const h = hash2(x, y, 829);
      if (inLeaf && h > 0.28) {
        ctx.fillStyle = h > 0.78 ? '#6da938' : '#4a7f24';
      } else {
        ctx.fillStyle = (row + x) % 3 === 0 ? '#3f2b19' : '#573f28';
      }
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return makeTex(canvas, maxAnisotropy, { pixel: true });
}

export function createWoodDockTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  for (let y = 0; y < size; y++) {
    const seam = y % 8 === 0;
    for (let x = 0; x < size; x++) {
      const h = hash2(x, y, 443);
      if (seam) {
        ctx.fillStyle = '#442e1b';
      } else {
        const r = Math.round(138 + h * 26);
        const g = Math.round(101 + h * 20);
        const b = Math.round(62 + h * 16);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
      }
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return makeTex(canvas, maxAnisotropy, { pixel: true });
}

export function createSailFabricTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f2ead9';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const h = hash2(x, y, 719);
      ctx.fillStyle = h > 0.65 ? '#faf4e6' : h < 0.25 ? '#dfd4bc' : '#ece3cf';
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return makeTex(canvas, maxAnisotropy, { pixel: true });
}
