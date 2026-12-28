import * as THREE from 'three';
import { ECLIPSE_CONSTANTS, ECLIPSE_FOG_PHASE_GLSL } from './eclipseShaderUtils';

export interface VolumetricFogSystem {
  group: THREE.Group;
  uniforms: {
    uFogSunDir: { value: THREE.Vector3 };
    uFogBaseColor: { value: THREE.Color };
    uFogSunColor: { value: THREE.Color };
    uFogSunRimColor: { value: THREE.Color };
    uFogHeightBase: { value: number };
    uFogHeightFalloff: { value: number };
    uFogGroundDensity: { value: number };
    uFogGlobalDensity: { value: number };
    uFogTime: { value: number };
    uFogNoiseTex: { value: THREE.DataTexture };
  };
  applyToMaterial: (material: THREE.Material | null | undefined) => void;
  applyToObject: (object: THREE.Object3D | null | undefined) => void;
  update: (elapsedSec: number, camera: THREE.PerspectiveCamera) => void;
  dispose: () => void;
}

export interface VolumetricFogOptions {
  sunDirection: THREE.Vector3;
  horizonColor?: THREE.Color;
  sunScatterColor?: THREE.Color;
  sunRimColor?: THREE.Color;
  groundDensity?: number;
  globalDensity?: number;
  heightFalloff?: number;
  isMobile?: boolean;
  isLowQuality?: boolean;
}

function createVolumetricMistNoiseTexture(size = 128): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);

  const hash = (ix: number, iy: number, seed: number): number => {
    const x = ((ix % size) + size) % size;
    const y = ((iy % size) + size) % size;
    let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
    h = ((h ^ (h >> 13)) * 1274126177) | 0;
    return ((h ^ (h >> 16)) >>> 0) / 4294967295;
  };

  const smoothTileNoise = (u: number, v: number, freq: number, seed: number): number => {
    const fx = u * freq;
    const fy = v * freq;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const wrap = (n: number) => ((n % freq) + freq) % freq;
    const n00 = hash(wrap(ix), wrap(iy), seed);
    const n10 = hash(wrap(ix + 1), wrap(iy), seed);
    const n01 = hash(wrap(ix), wrap(iy + 1), seed);
    const n11 = hash(wrap(ix + 1), wrap(iy + 1), seed);
    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  };

  const fbm = (u: number, v: number, seed: number): number => {
    let sum = 0;
    let amp = 0.52;
    let freq = 4;
    let norm = 0;
    for (let o = 0; o < 4; o++) {
      sum += smoothTileNoise(u, v, freq, seed + o * 31) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  };

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const r = fbm(u, v, 11);
      const g = fbm(u + 0.37, v + 0.61, 47);
      const b = smoothTileNoise(u, v, 12, 97);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(r * 255);
      data[idx + 1] = Math.round(g * 255);
      data[idx + 2] = Math.round(b * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const VOL_FOG_VERT_PARS = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vVolWorldPos;
#endif
`;

const VOL_FOG_VERT_CALC = /* glsl */ `
#ifdef USE_FOG
  vec4 bfVolWorld = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
    bfVolWorld = batchingMatrix * bfVolWorld;
  #endif
  #ifdef USE_INSTANCING
    bfVolWorld = instanceMatrix * bfVolWorld;
  #endif
  bfVolWorld = modelMatrix * bfVolWorld;
  vVolWorldPos = bfVolWorld.xyz;
#endif
`;

const VOL_FOG_FRAG_PARS = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 uFogSunDir;
  uniform vec3 uFogBaseColor;
  uniform vec3 uFogSunColor;
  uniform vec3 uFogSunRimColor;
  uniform float uFogHeightBase;
  uniform float uFogHeightFalloff;
  uniform float uFogGroundDensity;
  uniform float uFogGlobalDensity;
  uniform float uFogTime;
  uniform sampler2D uFogNoiseTex;
  varying vec3 vVolWorldPos;
  ${ECLIPSE_FOG_PHASE_GLSL}
#endif
`;

const VOL_FOG_FRAG_MIX = /* glsl */ `
#ifdef USE_FOG
  {
    vec3 toFrag = vVolWorldPos - cameraPosition;
    float rayDist = length(toFrag);
    vec3 viewRay = toFrag / max(rayDist, 0.0001);
    vec3 sunN = normalize(uFogSunDir);
    float cosTheta = dot(viewRay, sunN);

    // Eclipse / Bliss drifting cloud shadows across terrain, houses & foliage
    // Reuses the already-bound uFogNoiseTex in 1 cheap read (zero extra draw calls!)
    vec2 cloudShadowUv = (vVolWorldPos.xz - sunN.xz * (vVolWorldPos.y * 0.72) - vec2(uFogTime * ${(ECLIPSE_CONSTANTS.CLOUD_SPEED * 0.92).toFixed(2)}, uFogTime * 0.34)) * 0.0072;
    float cNoise = texture2D(uFogNoiseTex, cloudShadowUv).r;
    float cloudShade = smoothstep(0.46, 0.74, cNoise);
    float cloudShadowFactor = 1.0 - cloudShade * ${ECLIPSE_CONSTANTS.CLOUD_SHADOW_STRENGTH.toFixed(2)} * smoothstep(-0.35, 0.65, vVolWorldPos.y);
    gl_FragColor.rgb *= mix(vec3(0.86, 0.92, 1.04), vec3(1.0), cloudShadowFactor);

    // Closed-form exponential height integral from camera Y to surface Y
    float y0 = cameraPosition.y - uFogHeightBase;
    float y1 = vVolWorldPos.y - uFogHeightBase;
    float dy = y1 - y0;
    float ay0 = clamp(uFogHeightFalloff * y0, -2.0, 12.0);
    float ay1 = clamp(uFogHeightFalloff * y1, -2.0, 12.0);
    float heightInt;
    if (abs(dy) > 0.025) {
      heightInt = (exp(-ay0) - exp(-ay1)) / (uFogHeightFalloff * dy);
    } else {
      heightInt = exp(-0.5 * (ay0 + ay1));
    }
    heightInt = clamp(heightInt, 0.0, 2.2);

    // Preserve close & mid-range arena sharpness while softly tinting distant trees & horizon
    float nearRamp = smoothstep(10.0, 42.0, rayDist);
    float groundOptical = 0.0;
    float mistMod = 1.0;
    if (nearRamp > 0.0) {
      vec3 midPt = cameraPosition + toFrag * 0.45;
      vec3 nearPt = cameraPosition + toFrag * 0.22;
      vec2 wind = vec2(uFogTime * 0.015, uFogTime * 0.008);
      float mistA = texture2D(uFogNoiseTex, midPt.xz * 0.015 + wind + vec2(midPt.y * 0.022, 0.0)).r;
      float mistB = texture2D(uFogNoiseTex, nearPt.xz * 0.026 - wind * 1.35).g;
      mistMod = mix(0.80, 1.24, mistA * 0.62 + mistB * 0.38);
      groundOptical = uFogGroundDensity * rayDist * heightInt * mistMod * nearRamp;
    }
    float aerialOptical = uFogGlobalDensity * rayDist * smoothstep(22.0, 75.0, rayDist);
    float opticalDepth = groundOptical + aerialOptical;
    float fogAmount = clamp(1.0 - exp(-opticalDepth), 0.0, 0.84);

    // Exact Eclipse V8.5.3 fogPhase + phaseRayleigh + BLOOMY_FOG = 0.5
    float forwardPhase = eclipseFogPhase(cosTheta);
    float rayleighLift = eclipsePhaseRayleigh(cosTheta) * 2.8;
    float skyLift = smoothstep(-0.22, 0.35, viewRay.y + 0.28);

    vec3 fogInscatter = uFogBaseColor * (0.90 + 0.18 * rayleighLift);
    fogInscatter += uFogSunColor * (clamp(forwardPhase * 0.34, 0.0, 1.25) * (0.58 + 0.42 * mistMod) * skyLift);
    fogInscatter += uFogSunRimColor * ${ECLIPSE_CONSTANTS.BLOOMY_FOG.toFixed(2)} * pow(max(cosTheta, 0.0), 2.8) * clamp(groundOptical * 1.15, 0.0, 0.48);

    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogInscatter, fogAmount);
  }
#endif
`;

const MIST_LAYER_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const MIST_LAYER_FRAGMENT = /* glsl */ `
  uniform sampler2D uFogNoiseTex;
  uniform float uFogTime;
  uniform vec3 uFogSunDir;
  uniform vec3 uFogBaseColor;
  uniform vec3 uFogSunColor;
  uniform vec3 uFogSunRimColor;
  uniform float uLayerOpacity;
  uniform float uNoiseScale;
  uniform float uSeedOffset;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  ${ECLIPSE_FOG_PHASE_GLSL}

  void main() {
    vec3 toFrag = vWorldPos - cameraPosition;
    float dist = length(toFrag);
    vec3 V = toFrag / max(dist, 0.0001);
    vec3 L = normalize(uFogSunDir);

    float innerFade = smoothstep(16.0, 44.0, dist);
    float outerFade = 1.0 - smoothstep(115.0, 220.0, dist);
    if (innerFade * outerFade < 0.004) discard;

    float viewGrazing = pow(clamp(abs(dot(normalize(vWorldNormal), V)), 0.0, 1.0), 0.78);
    float baseMask = uLayerOpacity * viewGrazing * innerFade * outerFade;
    if (baseMask < 0.003) discard;

    float arenaDist = length(vWorldPos.xz);
    float basinMask = smoothstep(18.0, 38.0, arenaDist);
    float preAlpha = baseMask * (0.14 + 0.86 * basinMask);
    if (preAlpha < 0.003) discard;

    vec2 uv1 = vWorldPos.xz * uNoiseScale + vec2(uFogTime * 0.014, uFogTime * 0.007) + uSeedOffset;
    vec2 uv2 = vWorldPos.xz * (uNoiseScale * 1.95) - vec2(uFogTime * 0.011, -uFogTime * 0.013) - uSeedOffset * 0.5;
    float n1 = texture2D(uFogNoiseTex, uv1).r;
    float n2 = texture2D(uFogNoiseTex, uv2).g;
    float wisp = smoothstep(0.36, 0.80, n1 * 0.62 + n2 * 0.38);
    float alpha = preAlpha * wisp;
    if (alpha < 0.003) discard;

    float cosTheta = dot(V, L);
    float sunReflect = clamp(eclipseFogPhase(cosTheta) * 0.34 + eclipsePhaseRayleigh(cosTheta) * 1.4, 0.0, 1.55);

    vec3 mistCol = mix(uFogBaseColor * 1.04, uFogSunColor, clamp(sunReflect * 0.65, 0.0, 0.85));
    mistCol += uFogSunRimColor * pow(max(cosTheta, 0.0), 5.5) * 0.38;

    gl_FragColor = vec4(mistCol, clamp(alpha, 0.0, 0.22));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const SUNBEAM_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SUNBEAM_FRAGMENT = /* glsl */ `
  uniform sampler2D uFogNoiseTex;
  uniform float uFogTime;
  uniform vec3 uFogSunDir;
  uniform vec3 uFogSunColor;
  uniform vec3 uFogSunRimColor;
  uniform float uBeamStrength;
  uniform float uBeamSeed;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vec3 toFrag = vWorldPos - cameraPosition;
    float dist = length(toFrag);
    vec3 V = toFrag / max(dist, 0.0001);
    vec3 L = normalize(uFogSunDir);

    // Avoid blinding overlay if camera walks straight through a beam
    float camClear = smoothstep(3.0, 11.0, dist);
    float farFade = 1.0 - smoothstep(75.0, 145.0, dist);
    float fadeTop = smoothstep(1.0, 0.56, vUv.y);
    float fadeBottom = smoothstep(0.0, 0.24, vUv.y);
    if (camClear * farFade * fadeTop * fadeBottom < 0.002) discard;

    // Smooth radial cross-section falloff (0 hard edges!) + soft grazing fade
    float edgeX = pow(max(1.0 - abs(vUv.x * 2.0 - 1.0), 0.0), 2.35);
    float normalFade = pow(clamp(abs(dot(normalize(vWorldNormal), V)), 0.0, 1.0), 1.35);
    float preAlpha = uBeamStrength * edgeX * fadeTop * fadeBottom * normalFade * camClear * farFade;
    if (preAlpha * 2.5 < 0.002) discard;

    // Swirling sunlit fog wisps moving inside the crepuscular light shaft
    vec2 beamUv = vec2(vUv.x * 1.4 + uBeamSeed, vUv.y * 0.65 - uFogTime * 0.025);
    float streakA = texture2D(uFogNoiseTex, beamUv).r;
    float streakB = texture2D(uFogNoiseTex, beamUv * 2.1 + vec2(uFogTime * 0.012, 0.0)).g;
    float mistDensity = mix(0.45, 1.25, streakA * 0.6 + streakB * 0.4);

    // Mie phase forward reflection: rays blaze warmer & brighter when looking toward sunlight
    float cosTheta = dot(V, L);
    float phaseBoost = 0.42 + 0.88 * smoothstep(-0.35, 0.92, cosTheta) + pow(max(cosTheta, 0.0), 5.0) * 0.75;

    float alpha = preAlpha * mistDensity * phaseBoost;
    if (alpha < 0.002) discard;

    vec3 rayCol = mix(uFogSunRimColor, uFogSunColor * 1.28, 0.65 + 0.35 * vUv.y);

    gl_FragColor = vec4(rayCol * alpha, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const MOTES_VERTEX = /* glsl */ `
  uniform float uFogTime;
  uniform float uPointSize;
  attribute float aPhase;
  attribute float aScale;
  varying float vPhase;
  varying vec3 vWorldPos;

  void main() {
    vPhase = aPhase;
    vec3 p = position;
    p.x += sin(uFogTime * 0.38 + aPhase * 6.2831) * 0.85;
    p.y += cos(uFogTime * 0.29 + aPhase * 4.7123) * 0.48;
    p.z += sin(uFogTime * 0.33 - aPhase * 5.2359) * 0.85;
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorldPos = wp.xyz;
    vec4 mv = viewMatrix * wp;
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp((uPointSize * aScale) / max(-mv.z, 0.8), 1.5, 11.0);
  }
`;

const MOTES_FRAGMENT = /* glsl */ `
  uniform float uFogTime;
  uniform vec3 uFogSunDir;
  uniform vec3 uFogSunColor;
  varying float vPhase;
  varying vec3 vWorldPos;

  void main() {
    vec2 centered = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(centered, centered);
    if (r2 > 1.0) discard;
    float softDisc = pow(1.0 - r2, 2.2);

    vec3 V = normalize(vWorldPos - cameraPosition);
    float cosTheta = dot(V, normalize(uFogSunDir));
    float forwardGlint = 0.35 + 0.85 * pow(max(cosTheta, 0.0), 3.0);
    float twinkle = 0.65 + 0.35 * sin(uFogTime * 1.6 + vPhase * 19.0);

    float alpha = softDisc * 0.22 * forwardGlint * twinkle;
    gl_FragColor = vec4(uFogSunColor * 1.35 * alpha, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Creates a unified atmospheric lighting + volumetric fog & sunlight-scattering system:
 * 1. Enhances all world PBR/Lambert materials with height-stratified volumetric mist & Mie sun scattering
 * 2. Renders low-altitude drifting sunlit mist strata hovering around towers, foliage & ocean shore
 * 3. Renders soft diagonal crepuscular sunbeams (god rays) aligned to the sun vector
 * 4. Renders drifting backlit sunlit dust/mist motes inside the arena volume
 */
export function createVolumetricFogSystem(
  options: VolumetricFogOptions,
): VolumetricFogSystem {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const sunDir = options.sunDirection.clone().normalize();
  const baseColor = (options.horizonColor ?? new THREE.Color(ECLIPSE_CONSTANTS.COLORS.horizon)).clone();
  const sunScatterColor = (options.sunScatterColor ?? new THREE.Color(ECLIPSE_CONSTANTS.COLORS.sunGlow)).clone();
  const sunRimColor = (options.sunRimColor ?? new THREE.Color(ECLIPSE_CONSTANTS.COLORS.bounceLight)).clone();
  const noiseTex = createVolumetricMistNoiseTexture(128);
  disposables.push(noiseTex);

  const uniforms = {
    uFogSunDir: { value: sunDir },
    uFogBaseColor: { value: baseColor },
    uFogSunColor: { value: sunScatterColor },
    uFogSunRimColor: { value: sunRimColor },
    uFogHeightBase: { value: -0.35 },
    uFogHeightFalloff: { value: options.heightFalloff ?? 0.28 },
    uFogGroundDensity: { value: options.groundDensity ?? 0.0046 },
    uFogGlobalDensity: { value: options.globalDensity ?? 0.0022 },
    uFogTime: { value: 0 },
    uFogNoiseTex: { value: noiseTex },
  };

  const applyToMaterial = (material: THREE.Material | null | undefined) => {
    if (!material) return;
    if (material instanceof THREE.ShaderMaterial) return;
    if (!('fog' in material) || !material.fog) return;
    if (material.userData.__bfVolumetricFogApplied) return;
    material.userData.__bfVolumetricFogApplied = true;

    const prevOnBeforeCompile = material.onBeforeCompile;
    const prevKey = material.customProgramCacheKey?.() ?? '';
    material.customProgramCacheKey = () => `${prevKey}|bf-volumetric-fog-v1`;
    material.onBeforeCompile = (shader, renderer) => {
      if (typeof prevOnBeforeCompile === 'function') {
        prevOnBeforeCompile.call(material, shader, renderer);
      }
      shader.uniforms.uFogSunDir = uniforms.uFogSunDir;
      shader.uniforms.uFogBaseColor = uniforms.uFogBaseColor;
      shader.uniforms.uFogSunColor = uniforms.uFogSunColor;
      shader.uniforms.uFogSunRimColor = uniforms.uFogSunRimColor;
      shader.uniforms.uFogHeightBase = uniforms.uFogHeightBase;
      shader.uniforms.uFogHeightFalloff = uniforms.uFogHeightFalloff;
      shader.uniforms.uFogGroundDensity = uniforms.uFogGroundDensity;
      shader.uniforms.uFogGlobalDensity = uniforms.uFogGlobalDensity;
      shader.uniforms.uFogTime = uniforms.uFogTime;
      shader.uniforms.uFogNoiseTex = uniforms.uFogNoiseTex;

      shader.vertexShader = shader.vertexShader
        .replace('#include <fog_pars_vertex>', `${VOL_FOG_VERT_PARS}\n#include <fog_pars_vertex>`)
        .replace('#include <project_vertex>', `#include <project_vertex>\n${VOL_FOG_VERT_CALC}`);

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <fog_pars_fragment>', `${VOL_FOG_FRAG_PARS}\n#include <fog_pars_fragment>`)
        .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${VOL_FOG_FRAG_MIX}`)
        .replace('#include <fog_fragment>', '');
    };
    material.needsUpdate = true;
  };

  const applyToObject = (object: THREE.Object3D | null | undefined) => {
    if (!object) return;
    object.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.Points || child instanceof THREE.Line) {
        const mat = child.material;
        if (Array.isArray(mat)) {
          for (const m of mat) applyToMaterial(m);
        } else {
          applyToMaterial(mat);
        }
      }
    });
  };

  // Skip dense volumetric mesh extras only on ultra-low software/performance presets,
  // while keeping unified volumetric world fog active everywhere
  const skipVolumetricExtras = Boolean(options.isLowQuality);

  if (!skipVolumetricExtras) {
    // ── 1. Multi-Strata Drifting Low-Altitude Volumetric Mist ──
    const mistPlaneGeo = new THREE.PlaneGeometry(360, 360);
    mistPlaneGeo.rotateX(-Math.PI / 2);
    disposables.push(mistPlaneGeo);

    const strataConfigs = options.isMobile
      ? [
          { y: 0.30, opacity: 0.10, scale: 0.015, seed: 0.12 },
          { y: 1.35, opacity: 0.06, scale: 0.011, seed: 0.58 },
        ]
      : [
          { y: 0.22, opacity: 0.11, scale: 0.016, seed: 0.11 },
          { y: 1.05, opacity: 0.08, scale: 0.012, seed: 0.43 },
          { y: 2.20, opacity: 0.05, scale: 0.009, seed: 0.79 },
        ];

    for (let i = 0; i < strataConfigs.length; i++) {
      const cfg = strataConfigs[i];
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uFogNoiseTex: uniforms.uFogNoiseTex,
          uFogTime: uniforms.uFogTime,
          uFogSunDir: uniforms.uFogSunDir,
          uFogBaseColor: uniforms.uFogBaseColor,
          uFogSunColor: uniforms.uFogSunColor,
          uFogSunRimColor: uniforms.uFogSunRimColor,
          uLayerOpacity: { value: cfg.opacity },
          uNoiseScale: { value: cfg.scale },
          uSeedOffset: { value: cfg.seed },
        },
        vertexShader: MIST_LAYER_VERTEX,
        fragmentShader: MIST_LAYER_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      });
      disposables.push(mat);

      const mesh = new THREE.Mesh(mistPlaneGeo, mat);
      mesh.position.set(0, cfg.y, 0);
      mesh.renderOrder = 3 + i;
      group.add(mesh);
    }

    // ── 2. Volumetric Diagonal Crepuscular Sunbeams (3D Shafts Through Spruce Groves) ──
    const beamUnitGeo = new THREE.PlaneGeometry(1, 1);
    disposables.push(beamUnitGeo);

    // Orient volumetric shaft columns strictly along -sunDir
    const beamQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      sunDir,
    );

    const beamSpecs: Array<{
      x: number;
      y: number;
      z: number;
      width: number;
      length: number;
      strength: number;
      seed: number;
    }> = [
      // Slicing past the tall South-East & East flank spruce pines toward the meadow
      { x: 24.5, y: 11.5, z: 22.0, width: 8.5, length: 34, strength: 0.22, seed: 0.15 },
      { x: 21.5, y: 11.0, z: -8.5, width: 7.5, length: 30, strength: 0.19, seed: 0.34 },
      { x: 14.0, y: 12.0, z: 27.5, width: 8.0, length: 32, strength: 0.21, seed: 0.52 },
      // West & North perimeter pine gaps illuminated from above
      { x: -22.5, y: 11.0, z: 13.0, width: 7.8, length: 30, strength: 0.185, seed: 0.68 },
      { x: -19.5, y: 11.5, z: -23.0, width: 8.5, length: 32, strength: 0.19, seed: 0.84 },
      { x: 18.0, y: 11.5, z: -24.5, width: 7.5, length: 30, strength: 0.175, seed: 0.91 },
      // Broad gentle atmospheric shafts sweeping across the central clearing
      { x: 7.5, y: 12.5, z: 8.5, width: 12.5, length: 36, strength: 0.135, seed: 0.27 },
      { x: -8.5, y: 12.0, z: -9.5, width: 11.5, length: 34, strength: 0.125, seed: 0.59 },
    ];

    const activeBeams = options.isMobile ? beamSpecs.slice(0, 5) : beamSpecs;
    for (let bi = 0; bi < activeBeams.length; bi++) {
      const b = activeBeams[bi];
      const beamMat = new THREE.ShaderMaterial({
        uniforms: {
          uFogNoiseTex: uniforms.uFogNoiseTex,
          uFogTime: uniforms.uFogTime,
          uFogSunDir: uniforms.uFogSunDir,
          uFogSunColor: uniforms.uFogSunColor,
          uFogSunRimColor: uniforms.uFogSunRimColor,
          uBeamStrength: { value: b.strength },
          uBeamSeed: { value: b.seed },
        },
        vertexShader: SUNBEAM_VERTEX,
        fragmentShader: SUNBEAM_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
      });
      disposables.push(beamMat);

      const shaftGroup = new THREE.Group();
      shaftGroup.position.set(b.x, b.y, b.z);
      shaftGroup.quaternion.copy(beamQuat);

      // Crossed triple-plane volume so beams read richly from any horizontal orbit/look direction
      for (let pi = 0; pi < 3; pi++) {
        const plane = new THREE.Mesh(beamUnitGeo, beamMat);
        plane.scale.set(b.width, b.length, 1);
        plane.rotation.y = (pi * Math.PI) / 3;
        plane.renderOrder = 8;
        shaftGroup.add(plane);
      }
      group.add(shaftGroup);
    }

    // ── 3. Floating Sunlit Atmospheric Dust / Mist Motes ──
    const moteCount = options.isMobile ? 90 : 170;
    const motePos = new Float32Array(moteCount * 3);
    const motePhase = new Float32Array(moteCount);
    const moteScale = new Float32Array(moteCount);
    let seed = 13379;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (nextRand() - 0.5) * 46;
      motePos[i * 3 + 1] = 0.7 + nextRand() * 7.8;
      motePos[i * 3 + 2] = (nextRand() - 0.5) * 46;
      motePhase[i] = nextRand();
      moteScale[i] = 0.7 + nextRand() * 1.1;
    }

    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(motePhase, 1));
    moteGeo.setAttribute('aScale', new THREE.BufferAttribute(moteScale, 1));
    const moteMat = new THREE.ShaderMaterial({
      uniforms: {
        uFogTime: uniforms.uFogTime,
        uFogSunDir: uniforms.uFogSunDir,
        uFogSunColor: uniforms.uFogSunColor,
        uPointSize: { value: options.isMobile ? 36.0 : 44.0 },
      },
      vertexShader: MOTES_VERTEX,
      fragmentShader: MOTES_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const motePoints = new THREE.Points(moteGeo, moteMat);
    motePoints.frustumCulled = false;
    motePoints.renderOrder = 9;
    group.add(motePoints);
    disposables.push(moteGeo, moteMat);
  }

  const update = (elapsedSec: number, _camera: THREE.PerspectiveCamera) => {
    uniforms.uFogTime.value = elapsedSec;
  };

  const dispose = () => {
    for (const item of disposables) {
      item.dispose();
    }
  };

  return {
    group,
    uniforms,
    applyToMaterial,
    applyToObject,
    update,
    dispose,
  };
}
