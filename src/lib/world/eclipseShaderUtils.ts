import * as THREE from 'three';

/**
 * Exact visual constants extracted from ECLIPSE (A Bliss Edit) V8.5.3
 * (`lib/settings.glsl`, `lib/color_transforms.glsl`, `lib/overworld_fog.glsl`).
 * Adapted for a zero-overhead, single-pass WebGL2 / Three.js pipeline.
 */
export const ECLIPSE_CONSTANTS = {
  /** Exact Beer-Lambert water absorption coefficients from Eclipse `lib/settings.glsl`. */
  WATER_ABSORB: [0.392389, 0.108329, 0.0660636] as const,
  /** Rayleigh scattering coefficients (`sky_coefficientRayleigh` / `fog_coefficientRayleigh`). */
  RAYLEIGH_COEFF: [5.8, 1.35, 3.31] as const,
  /** Mie scattering coefficients (`sky_coefficientMie` / `fog_coefficientMie`). */
  MIE_COEFF: [3.0, 3.0, 3.0] as const,
  /** Sky Mie anisotropy (`sky_mieg = 0.80`). */
  SKY_MIE_G: 0.8,
  /** Sunlight color temperature in Kelvin (`Sun_temp = 6300`). */
  SUN_TEMP_K: 6300,
  /** Bloomy aerial fog intensity (`BLOOMY_FOG = 0.5`). */
  BLOOMY_FOG: 0.5,
  /** Volumetric cloud drift multiplier (`Cloud_Speed = 1.2`). */
  CLOUD_SPEED: 1.2,
  /** Cloud shadow dimming factor (`CLOUD_SHADOW_AMOUNT = 100`). */
  CLOUD_SHADOW_STRENGTH: 0.24,
  /** Clean crisp 6300K daylight palette matching Eclipse V8.5.3 under AgX. */
  COLORS: {
    horizon: '#a3cef4',
    skyZenith: '#2159bd',
    skyMid: '#4f96e8',
    skyNadir: '#2f65a8',
    sunLight: '#fff3dc',
    sunGlow: '#ffe5ba',
    hemiSky: '#8ec2ff',
    hemiGround: '#334532',
    bounceLight: '#ffc98c',
    skyRim: '#7fbaff',
    lanternEmissive: '#ffb85c',
  },
} as const;

/**
 * Exact GLSL Rayleigh + exponential-lobe fog phase functions from Eclipse V8.5.3
 * (`lib/overworld_fog.glsl`: `phaseRayleigh` & `fogPhase`).
 */
export const ECLIPSE_FOG_PHASE_GLSL = /* glsl */ `
  float eclipsePhaseRayleigh(float cosTheta) {
    return cosTheta * 0.03183099 + 0.08912677;
  }

  float eclipseFogPhase(float lightPoint) {
    float linear = clamp(-lightPoint * 0.5 + 0.5, 0.001, 1.0);
    float exponential = exp2(pow(linear, 0.3) * -15.0) * 1.5;
    exponential += sqrt(exp2(sqrt(linear) * -12.5));
    return exponential;
  }

  float eclipseHgPhase(float cosTheta, float g) {
    float g2 = g * g;
    float denom = max(1.0 + g2 - 2.0 * g * cosTheta, 0.002);
    return (1.0 - g2) / (4.0 * 3.14159265 * pow(denom, 1.5));
  }
`;

/**
 * Generates a lightweight radial bloom halo sprite texture for emissive lanterns,
 * reproducing Eclipse's warm `BLOOM_STRENGTH = 1.0` glow with zero post-processing cost.
 */
export function createLanternHaloTexture(size = 96): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 240, 198, 0.85)');
  grad.addColorStop(0.18, 'rgba(255, 196, 108, 0.52)');
  grad.addColorStop(0.45, 'rgba(255, 152, 58, 0.18)');
  grad.addColorStop(0.75, 'rgba(255, 126, 38, 0.04)');
  grad.addColorStop(1.0, 'rgba(255, 120, 32, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
