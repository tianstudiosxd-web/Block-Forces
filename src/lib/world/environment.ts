import * as THREE from 'three';
import { ensureRealTexLoaded, tryDrawRealTex } from '../models/mcRealTextures';
import { ECLIPSE_CONSTANTS, ECLIPSE_FOG_PHASE_GLSL } from './eclipseShaderUtils';

function hashGround(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function createTiledTexture(
  key: 'grass_top' | 'grass_side' | 'dirt',
  repeatX: number,
  repeatY: number,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Immediate pixel-art fallback until official Minecraft 26.3 PNG loads
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const h = hashGround(x, y, key.length * 19 + 5);
      if (key === 'grass_top') {
        ctx.fillStyle = h > 0.65 ? '#6ba342' : h > 0.3 ? '#5e9638' : '#50822f';
      } else if (key === 'grass_side') {
        if (y < 3 || (y === 3 && h > 0.4)) {
          ctx.fillStyle = h > 0.5 ? '#5e9638' : '#4f822d';
        } else {
          ctx.fillStyle = h > 0.6 ? '#866043' : h > 0.28 ? '#78553b' : '#694932';
        }
      } else {
        ctx.fillStyle = h > 0.6 ? '#866043' : h > 0.28 ? '#78553b' : '#694932';
      }
      ctx.fillRect(x, y, 1, 1);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = maxAnisotropy;

  const applyReal = () => {
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);
    if (tryDrawRealTex(ctx, key)) {
      texture.needsUpdate = true;
      return true;
    }
    return false;
  };
  if (!applyReal()) {
    ensureRealTexLoaded(key, () => {
      applyReal();
    });
  }

  texture.needsUpdate = true;
  return texture;
}

export interface MinecraftEnvironment {
  group: THREE.Group;
  groundPlate: THREE.Mesh;
  update: (timeSec: number, camera: THREE.PerspectiveCamera, sunOccluded?: boolean) => number;
  dispose: () => void;
}

export interface EnvironmentOptions {
  horizonColor?: THREE.Color;
  fogNear?: number;
  fogFar?: number;
  fogDensity?: number;
  atmosphere?: 'day' | 'apocalyptic';
  isMobile?: boolean;
  /** Skip the default flat square grass slab when the arena builds its own organic 3D island. */
  skipGroundIsland?: boolean;
  /** Skip the surrounding ocean and seabed for landlocked maps. */
  skipOcean?: boolean;
  /** Exact shoreline bounds override so water & coastal foam align seamlessly with custom island geometry. */
  boundsOverride?: { minX: number; maxX: number; minZ: number; maxZ: number };
}

// Pre-allocated scratch math helpers so render-loop updates generate zero GC pressure
const _sunDir = new THREE.Vector3();
const _sunWorldPos = new THREE.Vector3();
const _sunNdc = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _rayDir = new THREE.Vector3();

/**
 * Trig-free deterministic 2D integer lattice hash for seamless periodic texture baking.
 */
function hashLattice(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/**
 * Smooth seamless tileable 2D value noise wrapped on exact integer period.
 */
function periodicNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  // Quintic smoothstep for C2 continuous wave/cloud slopes (zero grid creases)
  const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);

  const ix0 = ((x0 % period) + period) % period;
  const iy0 = ((y0 % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;

  const a = hashLattice(ix0, iy0, seed);
  const b = hashLattice(ix1, iy0, seed);
  const c = hashLattice(ix0, iy1, seed);
  const d = hashLattice(ix1, iy1, seed);

  const ab = a + (b - a) * sx;
  const cd = c + (d - c) * sx;
  return ab + (cd - ab) * sy;
}

/**
 * Bakes a 128×128 seamless RGBA noise texture once at startup (~3ms CPU, 64KB GPU).
 * R = smooth cumulus base FBM, G = billowing mid detail, B = fine wisp/foam erosion, A = offset cloud slice.
 */
function createSeamlessNoiseTexture(): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      const r =
        periodicNoise(u, v, 4, 11) * 0.58 +
        periodicNoise(u, v, 8, 23) * 0.28 +
        periodicNoise(u, v, 16, 37) * 0.14;
      const g =
        periodicNoise(u, v, 8, 53) * 0.62 +
        periodicNoise(u, v, 16, 71) * 0.38;
      const b =
        periodicNoise(u, v, 12, 97) * 0.55 +
        periodicNoise(u, v, 24, 131) * 0.45;
      const a =
        periodicNoise(u + 0.37, v + 0.61, 4, 157) * 0.60 +
        periodicNoise(u + 0.19, v + 0.43, 8, 179) * 0.40;

      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, Math.max(0, Math.round(r * 255)));
      data[idx + 1] = Math.min(255, Math.max(0, Math.round(g * 255)));
      data[idx + 2] = Math.min(255, Math.max(0, Math.round(b * 255)));
      data[idx + 3] = Math.min(255, Math.max(0, Math.round(a * 255)));
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Bakes a 128×128 seamless liquid water slope/height/caustic map once at startup.
 * R = dH/dx, G = dH/dz, B = wave height (for SSS), A = ridged underwater caustic.
 * Replaces 4 expensive per-pixel analytical FBM noise evaluations with 3 cached bilinear texture reads.
 */
function createWaterNormalTexture(): THREE.DataTexture {
  const size = 128;
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const h =
        periodicNoise(u, v, 4, 211) * 0.50 +
        periodicNoise(u, v, 8, 239) * 0.30 +
        periodicNoise(u, v, 16, 263) * 0.20;
      heights[y * size + x] = h;
    }
  }

  const data = new Uint8Array(size * size * 4);
  const gradScale = 3.2;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const u = x / size;

      const dx = (heights[y * size + xp] - heights[y * size + xm]) * gradScale;
      const dz = (heights[yp * size + x] - heights[ym * size + x]) * gradScale;
      const h = heights[y * size + x];

      const n1 = periodicNoise(u, v, 6, 307);
      const n2 = periodicNoise(u + 0.31, v + 0.17, 6, 331);
      const caustic = Math.pow(Math.max(0, 1 - Math.abs(n1 - n2)), 4.5);

      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, Math.max(0, Math.round((0.5 + dx * 0.5) * 255)));
      data[idx + 1] = Math.min(255, Math.max(0, Math.round((0.5 + dz * 0.5) * 255)));
      data[idx + 2] = Math.min(255, Math.max(0, Math.round(h * 255)));
      data[idx + 3] = Math.min(255, Math.max(0, Math.round(caustic * 255)));
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

const SUN_DISC_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SUN_DISC_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;
  uniform vec3 uCoreColor;
  uniform vec3 uLimbColor;
  uniform vec3 uCoronaColor;
  uniform float uTime;

  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r >= 1.0) discard;

    // Realistic angular solar disc radius inside soft atmospheric billboard
    float discR = 0.255;
    float edgeBlur = 0.011;
    float discMask = 1.0 - smoothstep(discR - edgeBlur, discR + edgeBlur, r);

    // Physical solar limb darkening: mu = cos(angle from solar center)
    float normR = clamp(r / discR, 0.0, 1.0);
    float mu = sqrt(max(1.0 - normR * normR, 0.0));
    float limb = pow(mu, 0.46);

    // Photosphere color: warm sunlit ivory core shading smoothly into rich amber-gold rim
    vec3 photosphere = mix(uLimbColor, uCoreColor, limb);
    // Subtle chromosphere shimmer at the solar rim
    float rimWarmth = smoothstep(0.55, 0.98, normR) * discMask;
    photosphere += vec3(0.18, 0.07, -0.02) * rimWarmth;

    // Smooth inner solar glow + multi-layered atmospheric Mie aureole (never harsh or blinding)
    float innerGlow = exp(-max(r - discR * 0.72, 0.0) * 10.5) * 0.42;
    float outerHalo = exp(-r * 3.85) * 0.22 * smoothstep(1.0, 0.56, r);
    // Faint realistic atmospheric refraction streak along horizon axis
    float horizStreak = pow(max(1.0 - abs(p.y) * 5.2, 0.0), 3.0) * exp(-r * 4.4) * 0.09;

    float coronaAlpha = clamp((innerGlow + outerHalo + horizStreak) * smoothstep(1.0, 0.72, r), 0.0, 1.0);
    float alpha = clamp(max(discMask, coronaAlpha) * uOpacity, 0.0, 1.0);
    if (alpha < 0.002) discard;

    vec3 coronaCol = uCoronaColor * (innerGlow * 1.15 + outerHalo + horizStreak);
    vec3 finalCol = mix(coronaCol, photosphere, discMask);

    gl_FragColor = vec4(finalCol, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Generates a silky radial Gaussian glow texture for atmospheric sun corona and veiling glare.
 */
function createSoftGlowTexture(
  stops: Array<[number, string]>,
  size = 128,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (const [pos, color] of stops) {
    grad.addColorStop(pos, color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a subtle soft optical ring bokeh texture for delicate sun lens flare ghosts.
 */
function createBokehRingTexture(
  innerColor: string,
  ringColor: string,
  size = 96,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, innerColor);
  grad.addColorStop(0.58, innerColor);
  grad.addColorStop(0.76, ringColor);
  grad.addColorStop(0.92, 'rgba(255, 255, 255, 0)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

function createWorldUVStrip(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  y: number,
): THREE.BufferGeometry {
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const geo = new THREE.PlaneGeometry(width, depth);
  geo.rotateX(-Math.PI / 2);
  geo.translate((minX + maxX) / 2, y, (minZ + maxZ) / 2);
  return geo;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(worldPos.xyz - cameraPosition);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyMid;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyNadir;
  uniform vec3 uSunGlowColor;

  varying vec3 vWorldDir;

  ${ECLIPSE_FOG_PHASE_GLSL}

  void main() {
    vec3 dir = normalize(vWorldDir);
    vec3 L = normalize(uSunDir);
    float elev = dir.y;
    float cosTheta = dot(dir, L);

    // Eclipse V8.5.3 Rayleigh & Mie atmospheric scattering coefficients
    const vec3 betaR = vec3(${ECLIPSE_CONSTANTS.RAYLEIGH_COEFF[0].toFixed(2)}, ${ECLIPSE_CONSTANTS.RAYLEIGH_COEFF[1].toFixed(2)}, ${ECLIPSE_CONSTANTS.RAYLEIGH_COEFF[2].toFixed(2)});
    const float mieG = ${ECLIPSE_CONSTANTS.SKY_MIE_G.toFixed(2)};

    float tUp = clamp(elev, 0.0, 1.0);
    float opticalAir = 1.0 / (max(tUp, 0.0) + 0.145);
    float rayleighMix = clamp(exp(-opticalAir * 0.24), 0.0, 1.0);

    vec3 rayleighSky = mix(uSkyHorizon, uSkyMid, pow(max(tUp, 0.0001), 0.38));
    rayleighSky = mix(rayleighSky, uSkyZenith, pow(max(tUp, 0.0001), 1.05));
    // Subtle spectral Rayleigh tint matching Eclipse's luminous blue sky gradient
    rayleighSky *= mix(vec3(1.06, 1.02, 0.99), vec3(0.88, 0.96, 1.12), rayleighMix * 0.55);

    vec3 sky = rayleighSky;
    if (elev < 0.0) {
      float tDown = pow(max(-elev, 0.0001), 0.62);
      sky = mix(uSkyHorizon, uSkyNadir, clamp(tDown, 0.0, 1.0));
    }

    // Crisp Eclipse horizon atmospheric haze band
    float horizonBand = exp(-abs(elev) * 8.2);
    float antiSunSoft = 0.85 + 0.15 * eclipsePhaseRayleigh(cosTheta) * 8.0;
    sky = mix(sky, uSkyHorizon * (1.06 * antiSunSoft), horizonBand * 0.48);

    // Exact Eclipse Mie forward scattering & crisp 6300K solar glow
    float sunCos = max(cosTheta, 0.0);
    float aboveHorizon = smoothstep(-0.20, 0.06, elev);
    float horizonWarmth = exp(-max(elev, 0.0) * 4.2);

    float rayleighPhase = eclipsePhaseRayleigh(cosTheta);
    float miePhase = clamp(eclipseHgPhase(cosTheta, mieG) * 0.34, 0.0, 2.2);
    float expHalo = eclipseFogPhase(cosTheta) * 0.18;

    float tightCorona = pow(max(sunCos, 0.0001), 92.0) * 0.18;
    float innerSheen = pow(max(sunCos, 0.0001), 380.0) * 0.16;
    float mistRim = horizonBand * pow(max(sunCos, 0.0001), 2.0) * (0.14 + 0.08 * rayleighPhase * 4.0);

    vec3 scatterTint = mix(uSunGlowColor, vec3(0.98, 0.94, 0.86), clamp(0.42 - horizonWarmth * 0.3, 0.0, 0.50));
    // Weight subtle Rayleigh channel balance into distant haze
    vec3 rayleighGlow = normalize(betaR + vec3(4.0)) * rayleighPhase * 0.22 * horizonBand;
    sky += rayleighGlow * aboveHorizon;
    sky += scatterTint * ((miePhase * (0.16 + 0.18 * horizonWarmth) + expHalo * 0.30 + tightCorona) * aboveHorizon + mistRim);
    sky += vec3(0.98, 0.95, 0.88) * innerSheen * aboveHorizon;

    gl_FragColor = vec4(sky, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const WATER_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SHORE_DIST_GLSL = /* glsl */ `
  float islandShoreDist(vec2 xz, vec4 bounds) {
    float dxOut = max(max(bounds.x - xz.x, xz.x - bounds.y), 0.0);
    float dzOut = max(max(bounds.z - xz.y, xz.y - bounds.w), 0.0);
    return length(vec2(dxOut, dzOut));
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uNoiseTex;
  uniform sampler2D uWaterNormTex;
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunGlowColor;
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyMid;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uFogDensity;
  uniform vec4 uIslandBounds;

  varying vec3 vWorldPos;

  ${SHORE_DIST_GLSL}
  ${ECLIPSE_FOG_PHASE_GLSL}

  void main() {
    vec3 toCam = cameraPosition - vWorldPos;
    float dist = length(toCam);
    vec3 V = toCam / max(dist, 0.0001);
    vec3 L = normalize(uSunDir);

    float microAtten = 1.0 - smoothstep(14.0, 96.0, dist);
    float swellAtten = 1.0 - smoothstep(46.0, 210.0, dist);

    float shoreDist = islandShoreDist(vWorldPos.xz, uIslandBounds);
    float shoreCalm = mix(0.55, 1.0, smoothstep(0.0, 4.5, shoreDist));

    // 3 rotated hardware-filtered wave texture reads (zero lag on mobile/WebGL2)
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    vec2 p = vWorldPos.xz;

    vec4 w1 = texture2D(uWaterNormTex, p * 0.042 + vec2(uTime * 0.024, uTime * 0.015));
    vec4 w2 = texture2D(uWaterNormTex, (rot * p) * 0.088 + vec2(-uTime * 0.029, uTime * 0.020));
    vec4 w3 = texture2D(uWaterNormTex, p * 0.21 + vec2(uTime * 0.036, -uTime * 0.031));

    vec2 g1 = (w1.rg - 0.5) * (0.30 * (0.35 + 0.65 * swellAtten));
    vec2 g2 = (w2.rg - 0.5) * (0.24 * (0.30 + 0.70 * swellAtten));
    vec2 g3 = (w3.rg - 0.5) * (0.14 * microAtten);
    vec2 grad = (g1 + g2 + g3) * shoreCalm;
    float waveH = w1.b * 0.50 + w2.b * 0.34 + w3.b * 0.16;

    vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));

    // Exact Eclipse V8.5.3 Beer-Lambert water absorption: luminous turquoise shallows -> deep sapphire
    const vec3 waterAbsorb = vec3(${ECLIPSE_CONSTANTS.WATER_ABSORB[0]}, ${ECLIPSE_CONSTANTS.WATER_ABSORB[1]}, ${ECLIPSE_CONSTANTS.WATER_ABSORB[2]});
    float estDepth = 0.55 + smoothstep(0.0, 26.0, shoreDist) * 14.5 + shoreDist * 0.18;
    float shallowFactor = exp(-shoreDist * 0.13);
    vec3 transmittance = exp(-estDepth * waterAbsorb);
    vec3 deepScatter = vec3(0.018, 0.095, 0.235);
    vec3 sunLitScatter = vec3(0.075, 0.49, 0.58);
    vec3 waterBody = mix(deepScatter, sunLitScatter, clamp(transmittance * vec3(1.15, 1.05, 0.92), 0.0, 1.0));
    waterBody = mix(waterBody, vec3(0.11, 0.59, 0.66), shallowFactor * 0.42);

    // Sunlit wave crest subsurface scattering
    vec3 sssDir = normalize(-L + N * 0.52);
    float sss = pow(max(dot(V, sssDir), 0.0001), 3.0);
    float crestMask = smoothstep(0.42, 0.86, waveH);
    waterBody += vec3(0.12, 0.66, 0.68) * (sss * 0.52 + 0.09) * crestMask * (0.35 + 0.65 * microAtten);

    // Fast pre-baked caustic shimmer in shallow water
    float caust = (w1.a * 0.6 + w2.a * 0.4) * (0.20 + 0.42 * shallowFactor) * microAtten;
    waterBody += vec3(0.18, 0.62, 0.72) * caust;

    // Fresnel sky & volumetric cloud reflection
    float NdotV = clamp(dot(N, V), 0.001, 1.0);
    float fresnel = clamp(0.032 + 0.95 * pow(max(1.0 - NdotV, 0.0001), 4.4), 0.06, 0.95);

    vec3 R = reflect(-V, N);
    float reflElev = clamp(R.y, 0.0, 1.0);
    vec3 skyRefl = mix(uSkyHorizon, uSkyMid, pow(max(reflElev, 0.0001), 0.38));
    skyRefl = mix(skyRefl, uSkyZenith, pow(max(reflElev, 0.0001), 1.08));

    // Single fast texture read for reflected drifting Eclipse clouds (Cloud_Speed = 1.2)
    float cloudProj = 48.0 / max(R.y, 0.09);
    vec2 cloudUv = (vWorldPos.xz + R.xz * min(cloudProj, 340.0) - vec2(uTime * 1.26, uTime * 0.46)) * 0.0032;
    vec4 cn = texture2D(uNoiseTex, cloudUv);
    float cloudMask = smoothstep(0.47, 0.73, cn.r * 0.66 + cn.g * 0.34);
    float cloudFade = smoothstep(0.05, 0.24, R.y) * (1.0 - smoothstep(0.72, 0.98, R.y));
    vec3 cloudReflColor = mix(vec3(0.86, 0.93, 1.0), vec3(1.0, 0.97, 0.90), 0.42);
    skyRefl = mix(skyRefl, cloudReflColor, cloudMask * cloudFade * 0.56);

    float sunReflDot = max(dot(R, L), 0.0);
    skyRefl += uSunGlowColor * (pow(max(sunReflDot, 0.0001), 4.0) * 0.34 + pow(max(sunReflDot, 0.0001), 24.0) * 0.36);

    vec3 color = mix(waterBody, skyRefl, fresnel * 0.78);

    // Dual-lobe crisp 6300K sun specular + diamond sparkles
    vec3 H = normalize(L + V);
    float NdotH = max(dot(N, H), 0.0);
    float sunTrail = pow(max(NdotH, 0.0001), 52.0) * 0.40;
    float sunCore = pow(max(sunReflDot, 0.0001), 240.0) * 1.55;
    float slopeSpark = smoothstep(0.025, 0.14, length(grad));
    float diamondSpark = pow(max(sunReflDot, 0.0001), 680.0) * (1.65 + slopeSpark * 2.0);
    vec3 specTint = mix(uSunGlowColor, vec3(1.0, 0.99, 0.96), 0.68);
    color += specTint * (sunTrail + sunCore + diamondSpark) * (0.48 + 0.52 * microAtten);

    // Fast organic frothy shoreline foam lace
    float foam = 0.0;
    if (shoreDist < 1.35) {
      vec2 foamSample = texture2D(uNoiseTex, vWorldPos.xz * 0.16 + vec2(uTime * 0.028, -uTime * 0.022)).gb;
      float lap = sin(shoreDist * 7.2 - uTime * 2.4 + foamSample.x * 2.6) * 0.5 + 0.5;
      float edgeMask = 1.0 - smoothstep(0.04, 1.15, shoreDist);
      float contactBand = 1.0 - smoothstep(0.02, 0.36, shoreDist);
      foam = (edgeMask * (0.28 + 0.72 * lap) * smoothstep(0.32, 0.72, foamSample.x * 0.6 + foamSample.y * 0.4))
           + contactBand * (0.45 + 0.40 * foamSample.y);
      foam = clamp(foam, 0.0, 1.0);
      color = mix(color, vec3(0.90, 0.97, 1.0), foam * 0.66);
    }

    vec3 viewDir = normalize(vWorldPos - cameraPosition);
    float cosTheta = dot(viewDir, L);
    float fogFactor;
    vec3 dynamicFog;
    if (uFogDensity > 0.0) {
      float y0 = cameraPosition.y + 0.35;
      float y1 = vWorldPos.y + 0.35;
      float dy = y1 - y0;
      float ay0 = clamp(0.22 * y0, -2.0, 12.0);
      float ay1 = clamp(0.22 * y1, -2.0, 12.0);
      float heightInt = abs(dy) > 0.025
        ? (exp(-ay0) - exp(-ay1)) / (0.22 * dy)
        : exp(-0.5 * (ay0 + ay1));
      heightInt = clamp(heightInt, 0.0, 2.2);

      float nearRamp = smoothstep(3.8, 22.0, dist);
      float groundOptical = 0.0145 * dist * heightInt * nearRamp;
      float aerialOptical = max(uFogDensity, 0.0048) * dist * smoothstep(10.0, 46.0, dist);
      float opticalDepth = groundOptical + aerialOptical;
      fogFactor = clamp(1.0 - exp(-opticalDepth), 0.0, 0.96);

      // Matched Eclipse V8.5.3 fogPhase + phaseRayleigh + BLOOMY_FOG = 0.5
      float forwardPhase = eclipseFogPhase(cosTheta);
      float rayleighLift = eclipsePhaseRayleigh(cosTheta) * 2.8;
      float skyLift = smoothstep(-0.22, 0.35, viewDir.y + 0.28);

      dynamicFog = uFogColor * (0.90 + 0.18 * rayleighLift);
      dynamicFog += uSunGlowColor * (clamp(forwardPhase * 0.34, 0.0, 1.25) * skyLift);
      dynamicFog += uSunGlowColor * ${ECLIPSE_CONSTANTS.BLOOMY_FOG.toFixed(2)} * pow(max(cosTheta, 0.0), 2.8) * clamp(groundOptical * 1.1, 0.0, 0.45);
    } else {
      fogFactor = smoothstep(uFogNear, uFogFar, dist);
      float fogSunGlow = clamp(eclipseFogPhase(cosTheta) * 0.18, 0.0, 0.38);
      dynamicFog = uFogColor + uSunGlowColor * fogSunGlow;
    }
    color = mix(color, dynamicFog, clamp(fogFactor, 0.0, 0.96));

    // Crystal-clear shallows so sandy seabed caustics glow through
    float baseAlpha = mix(0.36, 0.62, smoothstep(0.0, 16.0, shoreDist));
    float alpha = mix(baseAlpha, 0.94, clamp(fresnel * 0.78 + fogFactor * 0.46, 0.0, 1.0));
    alpha = max(alpha, foam * 0.88);

    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const SEABED_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uWaterNormTex;
  uniform sampler2D uNoiseTex;
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunGlowColor;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uFogDensity;
  uniform vec4 uIslandBounds;

  varying vec3 vWorldPos;

  ${SHORE_DIST_GLSL}
  ${ECLIPSE_FOG_PHASE_GLSL}

  void main() {
    float dist = length(cameraPosition - vWorldPos);
    vec3 viewDir = normalize(vWorldPos - cameraPosition);
    vec3 L = normalize(uSunDir);
    float cosTheta = dot(viewDir, L);
    float fogFactor;
    vec3 dynamicFog;
    if (uFogDensity > 0.0) {
      float y0 = cameraPosition.y + 0.35;
      float y1 = vWorldPos.y + 0.35;
      float dy = y1 - y0;
      float ay0 = clamp(0.22 * y0, -2.0, 12.0);
      float ay1 = clamp(0.22 * y1, -2.0, 12.0);
      float heightInt = abs(dy) > 0.025
        ? (exp(-ay0) - exp(-ay1)) / (0.22 * dy)
        : exp(-0.5 * (ay0 + ay1));
      heightInt = clamp(heightInt, 0.0, 2.2);

      float nearRamp = smoothstep(3.8, 22.0, dist);
      float groundOptical = 0.0145 * dist * heightInt * nearRamp;
      float aerialOptical = max(uFogDensity, 0.0048) * dist * smoothstep(10.0, 46.0, dist);
      fogFactor = clamp(1.0 - exp(-(groundOptical + aerialOptical)), 0.0, 0.96);

      float forwardPhase = eclipseFogPhase(cosTheta);
      float rayleighLift = eclipsePhaseRayleigh(cosTheta) * 2.8;
      float skyLift = smoothstep(-0.22, 0.35, viewDir.y + 0.28);

      dynamicFog = uFogColor * (0.90 + 0.18 * rayleighLift);
      dynamicFog += uSunGlowColor * (clamp(forwardPhase * 0.34, 0.0, 1.25) * skyLift);
      dynamicFog += uSunGlowColor * ${ECLIPSE_CONSTANTS.BLOOMY_FOG.toFixed(2)} * pow(max(cosTheta, 0.0), 2.8) * clamp(groundOptical * 1.1, 0.0, 0.45);
    } else {
      fogFactor = smoothstep(uFogNear, uFogFar, dist);
      float fogSunGlow = clamp(eclipseFogPhase(cosTheta) * 0.18, 0.0, 0.38);
      dynamicFog = uFogColor + uSunGlowColor * fogSunGlow;
    }

    // Early out into horizon fog color far from camera (saves massive mobile fill-rate)
    if (fogFactor > 0.955) {
      gl_FragColor = vec4(dynamicFog, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      return;
    }

    float shoreDist = islandShoreDist(vWorldPos.xz, uIslandBounds);
    float nSand = texture2D(uNoiseTex, vWorldPos.xz * 0.095).g;
    vec3 warmSand = vec3(0.42, 0.44, 0.36) * (0.82 + 0.32 * nSand);
    vec3 aquaFloor = vec3(0.07, 0.27, 0.40) * (0.85 + 0.25 * nSand);
    vec3 deepFloor = vec3(0.025, 0.095, 0.21);

    float nearMask = exp(-shoreDist * 0.22);
    float midMask = exp(-shoreDist * 0.065);
    vec3 floorCol = mix(deepFloor, aquaFloor, midMask);
    floorCol = mix(floorCol, warmSand, nearMask * 0.72);

    // 2 pre-baked sliding caustic texture reads (replaces 5 ALU noise calls)
    float ca1 = texture2D(uWaterNormTex, vWorldPos.xz * 0.068 + vec2(uTime * 0.020, uTime * 0.014)).a;
    float ca2 = texture2D(uWaterNormTex, vWorldPos.xz * 0.082 - vec2(uTime * 0.016, -uTime * 0.018)).a;
    float caustics = (ca1 * 0.58 + ca2 * 0.52) * (0.30 + 0.70 * midMask);

    vec3 causticTint = mix(vec3(0.24, 0.80, 0.88), uSunGlowColor, 0.30);
    floorCol += causticTint * caustics * 0.76;

    floorCol = mix(floorCol, dynamicFog, fogFactor);

    gl_FragColor = vec4(floorCol, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Generates texture-accelerated 3D volumetric cumulus cloud shader.
 * Dual-slice hardware-bilinear sampling replaces 56 ALU 3D hashes per raymarch step (~12x faster on Android/tablet!)
 * while preserving true 3D billowing parallax, Beer-Lambert self-shadowing, powder edges & silver lining.
 */
function buildVolumetricCloudFragmentShader(steps: number): string {
  return /* glsl */ `
    uniform sampler2D uNoiseTex;
    uniform float uTime;
    uniform vec3 uSunDir;
    uniform vec3 uSunGlowColor;
    uniform vec3 uSkyHorizon;
    uniform vec3 uSkyMid;

    varying vec3 vWorldDir;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float hgPhase(float cosTheta, float g) {
      float g2 = g * g;
      float denom = max(1.0 + g2 - 2.0 * g * cosTheta, 0.0001);
      return (1.0 - g2) / (4.0 * 3.14159265 * pow(denom, 1.5));
    }

    // Eclipse / Bliss cumulus density: clean flat base, towering sunlit domes (Cloud_Speed = 1.2)
    float cloudDensity(vec3 p, float timeSec, bool withDetail) {
      float h = clamp((p.y - 58.0) / 28.0, 0.0, 1.0);
      if (h <= 0.0 || h >= 1.0) return 0.0;

      vec2 drift = vec2(timeSec * ${ECLIPSE_CONSTANTS.CLOUD_SPEED.toFixed(2)}, timeSec * 0.44);
      vec2 baseUv = (p.xz - drift) * 0.00255;

      vec4 nMain = texture2D(uNoiseTex, baseUv);
      float baseShape = nMain.r * 0.64 + nMain.g * 0.36;
      float dome = clamp((baseShape - 0.43) / 0.41, 0.0, 1.0);
      if (dome <= 0.001) return 0.0;

      float baseFade = smoothstep(0.0, 0.14, h);
      float topFade = 1.0 - smoothstep(dome * 0.46, dome * 0.96 + 0.05, h);
      float d = dome * baseFade * topFade;

      if (withDetail && d > 0.004) {
        float wisp = texture2D(uNoiseTex, baseUv * 2.3 + vec2(timeSec * 0.0045, -timeSec * 0.003)).b;
        d = max(d - (1.0 - wisp) * 0.15 * (0.35 + 0.65 * h), 0.0);
      }
      return d * 1.48;
    }

    void main() {
      vec3 dir = normalize(vWorldDir);
      if (dir.y <= 0.015) discard;

      vec3 L = normalize(uSunDir);

      float t0 = (58.0 - cameraPosition.y) / dir.y;
      float t1 = (86.0 - cameraPosition.y) / dir.y;
      float tEnter = max(min(t0, t1), 0.0);
      float tExit = max(t0, t1);
      if (tExit <= tEnter || tEnter > 560.0) discard;

      float marchLen = min(tExit - tEnter, 136.0);
      if (marchLen <= 0.01) discard;

      const int STEPS = ${steps};
      float stepLen = marchLen / float(STEPS);
      // Interleaved Gradient Noise breaks horizontal slice bands invisibly
      float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      float t = tEnter + stepLen * (0.1 + ign * 0.8);

      float cosTheta = dot(dir, L);
      // Signature Eclipse/Bliss silver-lining forward scattering (sky_mieg = 0.80)
      float phase = mix(0.72, clamp(hgPhase(cosTheta, 0.72) * 1.65, 0.0, 2.35), 0.62);

      vec3 sunTint = mix(vec3(1.0, 0.98, 0.94), uSunGlowColor, 0.22);
      vec3 shadowBase = mix(vec3(0.42, 0.56, 0.78), uSkyMid * 0.92, 0.34);

      vec3 accumLight = vec3(0.0);
      float transmittance = 1.0;

      for (int i = 0; i < STEPS; i++) {
        vec3 p = cameraPosition + dir * t;
        float d = cloudDensity(p, uTime, true);

        if (d > 0.003) {
          float h = clamp((p.y - 58.0) / 28.0, 0.0, 1.0);

          // Single fast directional Beer-Lambert self-shadow offset toward the sun
          float sunDepth = cloudDensity(p + L * 14.0, uTime, false) * 1.82;
          float beer = exp(-sunDepth * 1.92);
          float powder = 1.0 - exp(-d * 3.4);
          float lightEnergy = mix(beer, beer * (0.50 + 0.50 * powder), 0.52);

          vec3 ambient = mix(shadowBase, uSkyHorizon, 0.36) * (0.68 + 0.50 * h);
          vec3 direct = sunTint * lightEnergy * (1.28 + phase * 0.96);
          vec3 sampleCol = ambient + direct;

          float alphaStep = 1.0 - exp(-d * stepLen * 0.060);
          accumLight += transmittance * sampleCol * alphaStep;
          transmittance *= (1.0 - alphaStep);
          if (transmittance < 0.035) break;
        }

        t += stepLen;
      }

      float rawAlpha = 1.0 - transmittance;
      if (rawAlpha < 0.004) discard;

      vec3 cloudColor = accumLight / max(rawAlpha, 0.0001);

      float horizonFade = smoothstep(0.015, 0.14, dir.y) * exp(-max(tEnter - 150.0, 0.0) * 0.0038);
      vec3 mistColor = uSkyHorizon + uSunGlowColor * pow(max(cosTheta, 0.0001), 3.2) * 0.24;
      float mistMix = clamp(1.0 - exp(-max(tEnter - 105.0, 0.0) * 0.0032), 0.0, 0.68);
      cloudColor = mix(cloudColor, mistColor, mistMix);

      float finalAlpha = clamp(rawAlpha * horizonFade, 0.0, 0.95);
      gl_FragColor = vec4(cloudColor, finalAlpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;
}

interface FlareGhost {
  sprite: THREE.Sprite;
  offset: number;
  scale: number;
  baseOpacity: number;
}

/**
 * Creates the full optimized Minecraft environment surrounding the arena:
 * 1. Grass-block build island aligned pixel-for-pixel with the 48x48 build grid
 * 2. Texture-accelerated Complementary Unbound liquid ocean + caustic seabed
 * 3. Atmospheric Rayleigh/Mie sky dome & tilted 45° diamond square sun
 * 4. Texture-accelerated 3D raymarched volumetric cumulus clouds (10 steps mobile/tablet, 14 desktop)
 */
export function createMinecraftEnvironment(
  gridHalf: number,
  maxAnisotropy: number,
  sunDirection: THREE.Vector3,
  options?: EnvironmentOptions,
): MinecraftEnvironment {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  _sunDir.copy(sunDirection).normalize();

  const isApocalyptic = options?.atmosphere === 'apocalyptic';
  const horizonColor = options?.horizonColor
    ? options.horizonColor.clone()
    : new THREE.Color(isApocalyptic ? '#6f7c89' : ECLIPSE_CONSTANTS.COLORS.horizon);
  const skyZenithColor = new THREE.Color(isApocalyptic ? '#2d3948' : ECLIPSE_CONSTANTS.COLORS.skyZenith);
  const skyMidColor = new THREE.Color(isApocalyptic ? '#4c5e70' : ECLIPSE_CONSTANTS.COLORS.skyMid);
  const skyNadirColor = new THREE.Color(isApocalyptic ? '#2f3944' : ECLIPSE_CONSTANTS.COLORS.skyNadir);
  const sunGlowColor = new THREE.Color(isApocalyptic ? '#dda16c' : ECLIPSE_CONSTANTS.COLORS.sunGlow);
  const fogNear = options?.fogNear ?? 68;
  const fogFar = options?.fogFar ?? 225;
  const fogDensity = options?.fogDensity ?? 0;
  const isMobile = Boolean(options?.isMobile);

  // Pre-baked seamless GPU textures shared across clouds, ocean water & caustic seabed
  const noiseTex = createSeamlessNoiseTexture();
  const waterNormTex = createWaterNormalTexture();
  disposables.push(noiseTex, waterNormTex);

  const groundSize = gridHalf * 2;
  const centerX = options?.boundsOverride
    ? (options.boundsOverride.minX + options.boundsOverride.maxX) * 0.5
    : -0.5;
  const centerZ = options?.boundsOverride
    ? (options.boundsOverride.minZ + options.boundsOverride.maxZ) * 0.5
    : -0.5;
  const minX = options?.boundsOverride ? options.boundsOverride.minX : -gridHalf - 0.5;
  const maxX = options?.boundsOverride ? options.boundsOverride.maxX : gridHalf - 0.5;
  const minZ = options?.boundsOverride ? options.boundsOverride.minZ : -gridHalf - 0.5;
  const maxZ = options?.boundsOverride ? options.boundsOverride.maxZ : gridHalf - 0.5;

  const waterY = -0.38;
  const seabedY = -0.99;
  const oceanHalf = 290;
  const skipGroundIsland = Boolean(options?.skipGroundIsland);

  // ── 1. Grass Block Build Island (matte Lambert, zero coplanar faces, zero glare) ──
  const groundTopGeo = new THREE.PlaneGeometry(skipGroundIsland ? 0.01 : groundSize, skipGroundIsland ? 0.01 : groundSize);
  groundTopGeo.rotateX(-Math.PI / 2);
  const groundTopMat = new THREE.MeshLambertMaterial({
    color: isApocalyptic ? '#b5bcb0' : '#d8e2ce',
  });
  const groundPlate = new THREE.Mesh(groundTopGeo, groundTopMat);
  groundPlate.position.set(centerX, skipGroundIsland ? -99 : 0, centerZ);
  groundPlate.visible = !skipGroundIsland;
  disposables.push(groundTopGeo, groundTopMat);

  if (!skipGroundIsland) {
    const grassTopTex = createTiledTexture('grass_top', groundSize, groundSize, maxAnisotropy);
    const grassSideTex = createTiledTexture('grass_side', groundSize, 1, maxAnisotropy);
    grassSideTex.wrapT = THREE.ClampToEdgeWrapping;
    const dirtTex = createTiledTexture('dirt', groundSize, groundSize, maxAnisotropy);
    disposables.push(grassTopTex, grassSideTex, dirtTex);

    groundTopMat.map = grassTopTex;
    const grassSideMat = new THREE.MeshLambertMaterial({
      map: grassSideTex,
      color: isApocalyptic ? '#c8c6be' : '#ebede9',
    });
    const dirtMat = new THREE.MeshLambertMaterial({
      map: dirtTex,
      color: isApocalyptic ? '#c2bcb3' : '#e8e8e8',
    });
    disposables.push(grassSideMat, dirtMat);

    groundPlate.receiveShadow = true;
    group.add(groundPlate);

    const wallGeo = new THREE.PlaneGeometry(groundSize, 1.0);
    disposables.push(wallGeo);
    const walls: Array<{ x: number; z: number; rotY: number }> = [
      { x: centerX, z: maxZ, rotY: 0 },
      { x: centerX, z: minZ, rotY: Math.PI },
      { x: maxX, z: centerZ, rotY: Math.PI / 2 },
      { x: minX, z: centerZ, rotY: -Math.PI / 2 },
    ];
    for (const w of walls) {
      const wall = new THREE.Mesh(wallGeo, grassSideMat);
      wall.position.set(w.x, -0.5, w.z);
      wall.rotation.y = w.rotY;
      wall.receiveShadow = true;
      group.add(wall);
    }

    const bottomGeo = new THREE.PlaneGeometry(groundSize, groundSize);
    bottomGeo.rotateX(Math.PI / 2);
    const bottomMesh = new THREE.Mesh(bottomGeo, dirtMat);
    bottomMesh.position.set(centerX, -1.0, centerZ);
    group.add(bottomMesh);
    disposables.push(bottomGeo);
  }

  // ── 2. Realistic Liquid Ocean Water & Caustic Seabed (texture-accelerated) ──
  const oceanMinX = centerX - oceanHalf;
  const oceanMaxX = centerX + oceanHalf;
  const oceanMinZ = centerZ - oceanHalf;
  const oceanMaxZ = centerZ + oceanHalf;
  const islandBoundsVec = new THREE.Vector4(minX, maxX, minZ, maxZ);

  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uNoiseTex: { value: noiseTex },
      uWaterNormTex: { value: waterNormTex },
      uTime: { value: 0 },
      uSunDir: { value: _sunDir.clone() },
      uSunGlowColor: { value: sunGlowColor.clone() },
      uSkyZenith: { value: skyZenithColor.clone() },
      uSkyMid: { value: skyMidColor.clone() },
      uSkyHorizon: { value: horizonColor.clone() },
      uFogColor: { value: horizonColor.clone() },
      uFogNear: { value: fogNear },
      uFogFar: { value: fogFar },
      uFogDensity: { value: fogDensity },
      uIslandBounds: { value: islandBoundsVec.clone() },
    },
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
  });

  const seabedMat = new THREE.ShaderMaterial({
    uniforms: {
      uWaterNormTex: { value: waterNormTex },
      uNoiseTex: { value: noiseTex },
      uTime: { value: 0 },
      uSunDir: { value: _sunDir.clone() },
      uSunGlowColor: { value: sunGlowColor.clone() },
      uFogColor: { value: horizonColor.clone() },
      uFogNear: { value: fogNear },
      uFogFar: { value: fogFar },
      uFogDensity: { value: fogDensity },
      uIslandBounds: { value: islandBoundsVec.clone() },
    },
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: SEABED_FRAGMENT_SHADER,
  });
  disposables.push(waterMat, seabedMat);

  const waterBounds: Array<[number, number, number, number]> = [
    [oceanMinX, oceanMaxX, oceanMinZ, minZ],
    [oceanMinX, oceanMaxX, maxZ, oceanMaxZ],
    [oceanMinX, minX, minZ, maxZ],
    [maxX, oceanMaxX, minZ, maxZ],
  ];

  if (!options?.skipOcean) {
    for (const [sx0, sx1, sz0, sz1] of waterBounds) {
      const stripGeo = createWorldUVStrip(sx0, sx1, sz0, sz1, waterY);
      const stripMesh = new THREE.Mesh(stripGeo, waterMat);
      stripMesh.receiveShadow = false;
      stripMesh.renderOrder = 1;
      group.add(stripMesh);
      disposables.push(stripGeo);
    }

    const seabedGeo = new THREE.PlaneGeometry(oceanHalf * 2, oceanHalf * 2);
    seabedGeo.rotateX(-Math.PI / 2);
    const seabedMesh = new THREE.Mesh(seabedGeo, seabedMat);
    seabedMesh.position.set(centerX, seabedY, centerZ);
    group.add(seabedMesh);
    disposables.push(seabedGeo);
  }

  // ── 3. Atmospheric Scattering Sky Dome ──
  const skyGeo = new THREE.SphereGeometry(340, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: _sunDir.clone() },
      uSkyZenith: { value: skyZenithColor.clone() },
      uSkyMid: { value: skyMidColor.clone() },
      uSkyHorizon: { value: horizonColor.clone() },
      uSkyNadir: { value: skyNadirColor.clone() },
      uSunGlowColor: { value: sunGlowColor.clone() },
    },
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.renderOrder = -10;
  group.add(skyDome);
  disposables.push(skyGeo, skyMat);

  // ── 4. Tilted 45° Diamond Square Sun + Soft Golden Corona ──
  const sunWorldRadius = 225;
  const sunPosVec = _sunDir.clone().multiplyScalar(sunWorldRadius);

  const coronaTex = createSoftGlowTexture([
    [0.0, 'rgba(255, 236, 186, 0.26)'],
    [0.18, 'rgba(255, 218, 146, 0.14)'],
    [0.45, 'rgba(255, 198, 120, 0.05)'],
    [0.75, 'rgba(255, 184, 108, 0.015)'],
    [1.0, 'rgba(255, 184, 108, 0.0)'],
  ]);
  const coronaGeo = new THREE.PlaneGeometry(102, 102);
  const coronaMat = new THREE.MeshBasicMaterial({
    map: coronaTex,
    color: isApocalyptic ? '#ebb078' : '#fae8c8',
    transparent: true,
    opacity: isApocalyptic ? 0.34 : 0.48,
    blending: THREE.AdditiveBlending,
    fog: false,
    depthWrite: false,
    toneMapped: false,
  });
  const coronaMesh = new THREE.Mesh(coronaGeo, coronaMat);
  coronaMesh.position.copy(sunPosVec);
  coronaMesh.lookAt(0, 0, 0);
  coronaMesh.renderOrder = -9.5;
  group.add(coronaMesh);
  disposables.push(coronaTex, coronaGeo, coronaMat);

  const sunGeo = new THREE.PlaneGeometry(54, 54);
  const sunMat = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: isApocalyptic ? 0.78 : 0.96 },
      uCoreColor: { value: new THREE.Color(isApocalyptic ? '#f6d2a4' : '#fff5da').multiplyScalar(1.18) },
      uLimbColor: { value: new THREE.Color(isApocalyptic ? '#dd8f54' : '#f5c06a').multiplyScalar(0.96) },
      uCoronaColor: { value: new THREE.Color(isApocalyptic ? '#e09d64' : '#ffd28e') },
      uTime: { value: 0 },
    },
    vertexShader: SUN_DISC_VERTEX_SHADER,
    fragmentShader: SUN_DISC_FRAGMENT_SHADER,
    transparent: true,
    fog: false,
    depthWrite: false,
  });
  const sunMesh = new THREE.Mesh(sunGeo, sunMat);
  sunMesh.position.copy(sunPosVec);
  sunMesh.lookAt(0, 0, 0);
  sunMesh.renderOrder = -9;
  group.add(sunMesh);
  disposables.push(sunGeo, sunMat);

  // ── 5. Subtle Camera-View Atmospheric Sun Glare & Optical Bokeh Flare ──
  const flareGroup = new THREE.Group();
  flareGroup.renderOrder = 60;
  group.add(flareGroup);

  const veilTex = createSoftGlowTexture([
    [0.0, 'rgba(255, 234, 184, 0.16)'],
    [0.28, 'rgba(255, 212, 146, 0.08)'],
    [0.62, 'rgba(255, 196, 128, 0.02)'],
    [1.0, 'rgba(255, 196, 128, 0.0)'],
  ]);
  const warmBokehTex = createBokehRingTexture('rgba(255, 224, 152, 0.12)', 'rgba(255, 200, 125, 0.22)');
  const coolBokehTex = createBokehRingTexture('rgba(165, 228, 255, 0.09)', 'rgba(135, 214, 255, 0.18)');
  const dotBokehTex = createSoftGlowTexture([
    [0.0, 'rgba(255, 240, 200, 0.24)'],
    [0.45, 'rgba(255, 210, 140, 0.10)'],
    [1.0, 'rgba(255, 200, 120, 0.0)'],
  ], 64);
  disposables.push(veilTex, warmBokehTex, coolBokehTex, dotBokehTex);

  const makeFlareSprite = (tex: THREE.CanvasTexture, offset: number, scale: number, baseOpacity: number): FlareGhost => {
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 60;
    sprite.visible = false;
    flareGroup.add(sprite);
    disposables.push(mat);
    return { sprite, offset, scale, baseOpacity };
  };

  const flareScale = isApocalyptic ? 0.36 : 0.72;
  const flareGhosts: FlareGhost[] = [
    makeFlareSprite(veilTex, 1.0, 2.0, 0.24 * flareScale),
    makeFlareSprite(warmBokehTex, 0.42, 0.24, 0.12 * flareScale),
    makeFlareSprite(dotBokehTex, 0.08, 0.11, 0.12 * flareScale),
    makeFlareSprite(coolBokehTex, -0.34, 0.20, 0.11 * flareScale),
    makeFlareSprite(warmBokehTex, -0.68, 0.30, 0.08 * flareScale),
  ];

  // ── 6. Texture-Accelerated 3D Raymarched Volumetric Cloud Dome ──
  const cloudGeo = new THREE.SphereGeometry(272, 32, 20);
  const cloudMat = new THREE.ShaderMaterial({
    uniforms: {
      uNoiseTex: { value: noiseTex },
      uTime: { value: 0 },
      uSunDir: { value: _sunDir.clone() },
      uSunGlowColor: { value: sunGlowColor.clone() },
      uSkyHorizon: { value: horizonColor.clone() },
      uSkyMid: { value: skyMidColor.clone() },
    },
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: buildVolumetricCloudFragmentShader(isMobile ? 7 : 9),
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const cloudDome = new THREE.Mesh(cloudGeo, cloudMat);
  cloudDome.renderOrder = -8.5;
  group.add(cloudDome);
  disposables.push(cloudGeo, cloudMat);

  let smoothedFlare = 0;
  let lastTimeSec = 0;

  const update = (timeSec: number, camera: THREE.PerspectiveCamera, sunOccluded = false): number => {
    const dt = Math.min(Math.max(timeSec - lastTimeSec, 0), 0.1);
    lastTimeSec = timeSec;

    waterMat.uniforms.uTime.value = timeSec;
    seabedMat.uniforms.uTime.value = timeSec;
    cloudMat.uniforms.uTime.value = timeSec;
    sunMat.uniforms.uTime.value = timeSec;

    _sunWorldPos.copy(camera.position).addScaledVector(_sunDir, sunWorldRadius);
    coronaMesh.position.copy(_sunWorldPos);
    coronaMesh.lookAt(camera.position);
    sunMesh.position.copy(_sunWorldPos);
    sunMesh.lookAt(camera.position);

    camera.getWorldDirection(_camFwd);
    const lookDot = _camFwd.dot(_sunDir);

    let targetFlare = 0;
    if (!sunOccluded && lookDot > 0.25) {
      _sunNdc.copy(_sunWorldPos).project(camera);
      const edgeDist = Math.max(Math.abs(_sunNdc.x), Math.abs(_sunNdc.y));
      const viewFade = THREE.MathUtils.clamp(1.0 - Math.max(edgeDist - 0.72, 0) / 0.55, 0, 1);
      const angleStrength = THREE.MathUtils.smoothstep(lookDot, 0.25, 0.96);
      targetFlare = angleStrength * viewFade;
    }

    const fadeRate = targetFlare > smoothedFlare ? 8.0 : 10.0;
    smoothedFlare = dt > 0 ? THREE.MathUtils.damp(smoothedFlare, targetFlare, fadeRate, dt) : targetFlare;
    if (smoothedFlare < 0.004) smoothedFlare = 0;

    if (smoothedFlare > 0) {
      _sunNdc.copy(_sunWorldPos).project(camera);
      const distInFront = 4.0;
      const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * distInFront;
      const halfW = halfH * camera.aspect;
      _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);

      for (const ghost of flareGhosts) {
        const gx = _sunNdc.x * ghost.offset * halfW;
        const gy = _sunNdc.y * ghost.offset * halfH;
        _rayDir
          .copy(camera.position)
          .addScaledVector(_camFwd, distInFront)
          .addScaledVector(_camRight, gx)
          .addScaledVector(_camUp, gy);

        ghost.sprite.position.copy(_rayDir);
        const s = ghost.scale * halfH;
        ghost.sprite.scale.set(s, s, 1);
        (ghost.sprite.material as THREE.SpriteMaterial).opacity = ghost.baseOpacity * smoothedFlare;
        ghost.sprite.visible = true;
      }
    } else {
      for (const ghost of flareGhosts) {
        ghost.sprite.visible = false;
      }
    }

    return smoothedFlare;
  };

  return {
    group,
    groundPlate,
    update,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
