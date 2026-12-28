import * as THREE from 'three';

export interface GodRaysOptions {
  sunDirection: THREE.Vector3;
  sunColor?: THREE.Color;
  horizonColor?: THREE.Color;
  noiseTex?: THREE.Texture | null;
  quality: 'performance' | 'balanced' | 'fancy';
  isSoftwareGl: boolean;
  isMobile: boolean;
}

export interface GodRaysSystem {
  setSize: (width: number, height: number, pixelRatio?: number) => void;
  render: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    elapsedSec: number,
    ignoreObjects?: Array<THREE.Object3D | null | undefined>,
    intensityMultiplier?: number,
  ) => void;
  dispose: () => void;
}

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

function buildRadialScatterFragment(steps: number): string {
  return /* glsl */ `
    uniform sampler2D tOcclusion;
    uniform sampler2D tNoise;
    uniform int uHasNoise;
    uniform vec2 uSunScreenUV;
    uniform vec3 uSunDir;
    uniform vec3 uCamFwd;
    uniform vec3 uCamRight;
    uniform vec3 uCamUp;
    uniform float uTanHalfFov;
    uniform float uAspect;
    uniform float uTime;
    uniform float uFacingFade;
    uniform float uIntensity;
    uniform vec3 uSunCoreColor;
    uniform vec3 uBeamGoldColor;

    varying vec2 vUv;

    void main() {
      vec2 ndc = vUv * 2.0 - 1.0;
      vec3 V = normalize(
        uCamFwd +
        uCamRight * (ndc.x * uTanHalfFov * uAspect) +
        uCamUp * (ndc.y * uTanHalfFov)
      );
      vec3 L = normalize(uSunDir);

      float cosTheta = dot(V, L);
      if (cosTheta <= -0.15) {
        gl_FragColor = vec4(0.0);
        return;
      }

      // Aspect-corrected vector from current pixel toward projected sun center
      vec2 toSun = uSunScreenUV - vUv;
      vec2 aspectVec = vec2(uAspect, 1.0);
      float rawSpan = length(toSun * aspectVec);
      float maxSpan = 0.92;
      float clampedSpan = min(rawSpan, maxSpan);
      vec2 rayDirUv = rawSpan > 0.0001 ? (toSun / rawSpan) : vec2(0.0);

      const int STEPS = ${steps};
      const float DENSITY = 0.94;
      float stepMag = (clampedSpan * DENSITY) / float(STEPS);
      vec2 deltaUv = rayDirUv * stepMag;

      // Interleaved Gradient Noise breaks radial sample bands cleanly
      float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      vec2 sampleUv = vUv + deltaUv * ign;

      float centerOcc = texture2D(tOcclusion, clamp(vUv, vec2(0.001), vec2(0.999))).r;

      float illuminationDecay = 1.0;
      float accum = 0.0;
      float weightSum = 0.0;

      for (int i = 0; i < STEPS; i++) {
        vec2 clampedUv = clamp(sampleUv, vec2(0.002), vec2(0.998));
        float inBounds =
          step(0.0, sampleUv.x) * step(sampleUv.x, 1.0) *
          step(0.0, sampleUv.y) * step(sampleUv.y, 1.0);
        float occ = texture2D(tOcclusion, clampedUv).r;
        // Outside screen frame assumes dim open horizon sky rather than solid black edge artifact
        float skySample = mix(0.35, occ, inBounds);

        accum += skySample * illuminationDecay;
        weightSum += illuminationDecay;
        illuminationDecay *= 0.935;
        sampleUv += deltaUv;
      }

      float rawRay = accum / max(weightSum, 0.0001);

      // Contrast curve: dark tree silhouettes cut rich, distinct golden shafts between gaps
      float rayShaft = pow(clamp(rawRay, 0.0, 1.0), 1.5);

      // Rich radial crepuscular shafts while protecting the solar disc center from glare
      float sunCos = max(cosTheta, 0.0);
      float wideHalo = pow(sunCos, 2.2) * 0.36;
      float midBeam = pow(sunCos, 7.2) * 0.50;
      float tightCorona = pow(sunCos, 32.0) * 0.14;
      // Strongly suppress extra additive glare right on the round solar disc so it never blinds
      float sunDiscSuppress = 1.0 - smoothstep(0.972, 0.9985, sunCos) * 0.84;
      float scatterPhase = (wideHalo + midBeam + tightCorona) * sunDiscSuppress;

      // Subtly attenuate below ground/ocean horizon so water doesn't beam upward unnaturally
      float horizonFade = smoothstep(-0.14, 0.07, V.y);

      // Animated atmospheric dust/cloud streaks aligned radially along the light shafts
      float streakMod = 1.0;
      if (uHasNoise > 0) {
        vec2 streakUv = vec2(rayDirUv.x * 0.85 + rayDirUv.y * 0.55, cosTheta * 1.4) + vec2(uTime * 0.014, -uTime * 0.009);
        float nA = texture2D(tNoise, streakUv).r;
        float nB = texture2D(tNoise, streakUv * 2.1 + vec2(0.27, -uTime * 0.011)).g;
        streakMod = mix(0.74, 1.28, nA * 0.62 + nB * 0.38);
      }

      // Strongly emphasize beams slicing across dark pine canopies/boulders while keeping open sky calm
      float spillBoost = mix(1.48, 0.38, centerOcc);
      float energy = rayShaft * scatterPhase * horizonFade * streakMod * spillBoost * uFacingFade * uIntensity;

      vec3 beamColor = mix(uBeamGoldColor, uSunCoreColor, clamp(pow(sunCos, 5.5) * 0.52 + rayShaft * 0.22, 0.0, 1.0));
      gl_FragColor = vec4(beamColor * energy, 1.0);
    }
  `;
}

const COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tRays;
  uniform vec2 uTexelSize;

  varying vec2 vUv;

  void main() {
    // 5-tap rotated tent filter smooths half-res rays seamlessly without washing fine gaps
    vec2 o = uTexelSize * 1.15;
    vec3 col = texture2D(tRays, vUv).rgb * 0.36;
    col += texture2D(tRays, clamp(vUv + vec2( o.x,  o.y * 0.5), vec2(0.001), vec2(0.999))).rgb * 0.16;
    col += texture2D(tRays, clamp(vUv + vec2(-o.x, -o.y * 0.5), vec2(0.001), vec2(0.999))).rgb * 0.16;
    col += texture2D(tRays, clamp(vUv + vec2(-o.x * 0.5,  o.y), vec2(0.001), vec2(0.999))).rgb * 0.16;
    col += texture2D(tRays, clamp(vUv + vec2( o.x * 0.5, -o.y), vec2(0.001), vec2(0.999))).rgb * 0.16;

    // Soft-shoulder highlight limiter keeps sunlit shafts rich without blinding white-out
    vec3 finalGlow = min(col / (vec3(1.0) + col * 1.45), vec3(0.38));
    gl_FragColor = vec4(finalGlow, 1.0);
  }
`;

export function createGodRaysSystem(options: GodRaysOptions): GodRaysSystem {
  const sunDir = options.sunDirection.clone().normalize();
  const sunCoreColor = (options.sunColor ?? new THREE.Color('#f7dfb3')).clone();
  const beamGoldColor = new THREE.Color('#edb86b');
  if (options.horizonColor) {
    beamGoldColor.lerp(options.horizonColor, 0.14);
  }

  const resScale = options.isSoftwareGl
    ? 0.25
    : options.quality === 'performance'
      ? options.isMobile
        ? 0.24
        : 0.28
      : options.quality === 'balanced'
        ? options.isMobile
          ? 0.30
          : 0.36
        : options.isMobile
          ? 0.36
          : 0.45;

  const sampleSteps = options.isSoftwareGl
    ? 18
    : options.quality === 'performance'
      ? 22
      : options.quality === 'balanced'
        ? 30
        : 38;

  let rtW = 384;
  let rtH = 216;

  const occRT = new THREE.WebGLRenderTarget(rtW, rtH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: true,
    stencilBuffer: false,
    generateMipmaps: false,
  });

  const raysRT = new THREE.WebGLRenderTarget(rtW, rtH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
  });

  const postScene = new THREE.Scene();
  const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);

  const radialMat = new THREE.ShaderMaterial({
    uniforms: {
      tOcclusion: { value: occRT.texture },
      tNoise: { value: options.noiseTex ?? null },
      uHasNoise: { value: options.noiseTex ? 1 : 0 },
      uSunScreenUV: { value: new THREE.Vector2(0.5, 0.5) },
      uSunDir: { value: sunDir.clone() },
      uCamFwd: { value: new THREE.Vector3(0, 0, -1) },
      uCamRight: { value: new THREE.Vector3(1, 0, 0) },
      uCamUp: { value: new THREE.Vector3(0, 1, 0) },
      uTanHalfFov: { value: 0.7 },
      uAspect: { value: 16 / 9 },
      uTime: { value: 0 },
      uFacingFade: { value: 0 },
      uIntensity: { value: 0.58 },
      uSunCoreColor: { value: sunCoreColor },
      uBeamGoldColor: { value: beamGoldColor },
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: buildRadialScatterFragment(sampleSteps),
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const compositeMat = new THREE.ShaderMaterial({
    uniforms: {
      tRays: { value: raysRT.texture },
      uTexelSize: { value: new THREE.Vector2(1 / rtW, 1 / rtH) },
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: COMPOSITE_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const quadMesh = new THREE.Mesh(quadGeo, radialMat);
  quadMesh.frustumCulled = false;
  postScene.add(quadMesh);

  // Cached black occlusion materials to eliminate per-frame allocations & shader compiles
  const solidBlackFront = new THREE.MeshBasicMaterial({
    color: 0x000000,
    side: THREE.FrontSide,
    fog: false,
    toneMapped: false,
  });
  const solidBlackDouble = new THREE.MeshBasicMaterial({
    color: 0x000000,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  });
  const cutoutCache = new WeakMap<THREE.Material, THREE.MeshBasicMaterial>();
  const arrayOccCache = new WeakMap<THREE.Material[], { mats: THREE.Material[]; anyVisible: boolean }>();
  const generatedCutoutMats: THREE.Material[] = [];

  const getOcclusionMaterial = (origMat: THREE.Material): THREE.Material | null => {
    const anyMat = origMat as THREE.Material & {
      map?: THREE.Texture | null;
      alphaTest?: number;
      transparent?: boolean;
      side?: THREE.Side;
    };
    const alphaTest = anyMat.alphaTest ?? 0;
    // Skip smoke/muzzle/tracer translucent planes so FX sprites never punch black boxes into rays
    if (anyMat.transparent && alphaTest <= 0) {
      return null;
    }
    if (alphaTest > 0 && anyMat.map) {
      let cached = cutoutCache.get(origMat);
      if (!cached) {
        cached = new THREE.MeshBasicMaterial({
          color: 0x000000,
          map: anyMat.map,
          alphaTest,
          side: anyMat.side ?? THREE.DoubleSide,
          fog: false,
          toneMapped: false,
        });
        cutoutCache.set(origMat, cached);
        generatedCutoutMats.push(cached);
      }
      return cached;
    }
    return anyMat.side === THREE.DoubleSide ? solidBlackDouble : solidBlackFront;
  };

  // Scratch vectors & state arrays for zero-GC render loop
  const _sunWorld = new THREE.Vector3();
  const _sunNdc = new THREE.Vector3();
  const _camFwd = new THREE.Vector3();
  const _camRight = new THREE.Vector3();
  const _camUp = new THREE.Vector3();
  const _lastOccCamPos = new THREE.Vector3(1e9, 1e9, 1e9);
  const _lastOccCamFwd = new THREE.Vector3(0, 0, -1);
  const _savedClearColor = new THREE.Color();
  const _whiteColor = new THREE.Color(0xffffff);
  let frameCounter = 0;
  let hasValidOcc = false;
  const occInterval =
    options.isSoftwareGl || options.quality === 'performance'
      ? 4
      : options.isMobile
        ? 3
        : 2;

  const swappedMeshes: Array<{
    mesh: THREE.Mesh;
    material: THREE.Material | THREE.Material[];
  }> = [];
  const hiddenMeshes: THREE.Object3D[] = [];
  const hiddenIgnoreObjs: Array<{ obj: THREE.Object3D; prevVisible: boolean }> = [];

  const setSize = (width: number, height: number, pixelRatio = 1) => {
    const drawW = Math.max(1, Math.round(width * pixelRatio));
    const drawH = Math.max(1, Math.round(height * pixelRatio));
    const nextW = Math.max(192, Math.round(drawW * resScale));
    const nextH = Math.max(108, Math.round(drawH * resScale));
    if (nextW !== rtW || nextH !== rtH) {
      rtW = nextW;
      rtH = nextH;
      occRT.setSize(rtW, rtH);
      raysRT.setSize(rtW, rtH);
      compositeMat.uniforms.uTexelSize.value.set(1 / rtW, 1 / rtH);
      hasValidOcc = false;
    }
  };

  const render = (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    elapsedSec: number,
    ignoreObjects: Array<THREE.Object3D | null | undefined> = [],
    intensityMultiplier = 1.0,
  ) => {
    camera.getWorldDirection(_camFwd);
    const sunCamDot = _camFwd.dot(sunDir);
    // Smooth fade to zero before projection crosses behind camera near plane (w <= 0)
    const facingFade = THREE.MathUtils.smoothstep(sunCamDot, 0.04, 0.48);
    if (facingFade <= 0.004 || intensityMultiplier <= 0.004) return;

    _sunWorld.copy(camera.position).addScaledVector(sunDir, 225.0);
    _sunNdc.copy(_sunWorld).project(camera);
    const sunScreenX = _sunNdc.x * 0.5 + 0.5;
    const sunScreenY = _sunNdc.y * 0.5 + 0.5;

    _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
    _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

    frameCounter += 1;
    const camMovedSq = camera.position.distanceToSquared(_lastOccCamPos);
    const camTurned = _camFwd.dot(_lastOccCamFwd) < 0.9994;
    const shouldUpdateOcc =
      !hasValidOcc ||
      (frameCounter % occInterval === 0 && (camMovedSq > 0.0025 || camTurned));

    if (shouldUpdateOcc) {
      _lastOccCamPos.copy(camera.position);
      _lastOccCamFwd.copy(_camFwd);
      hasValidOcc = true;

      // 1. Render crisp low-res sky transmittance occlusion silhouette (1 = sky, 0 = trees/boulders/blocks)
      swappedMeshes.length = 0;
      hiddenMeshes.length = 0;
      hiddenIgnoreObjs.length = 0;

      for (let i = 0; i < ignoreObjects.length; i++) {
        const obj = ignoreObjects[i];
        if (!obj) continue;
        hiddenIgnoreObjs.push({ obj, prevVisible: obj.visible });
        obj.visible = false;
      }

      scene.traverseVisible((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const orig = obj.material;
        if (Array.isArray(orig)) {
          let cachedArr = arrayOccCache.get(orig);
          if (!cachedArr) {
            const occArr: THREE.Material[] = [];
            let anyVisible = false;
            for (let i = 0; i < orig.length; i++) {
              const om = getOcclusionMaterial(orig[i]);
              if (om) {
                occArr.push(om);
                anyVisible = true;
              } else {
                occArr.push(solidBlackFront);
              }
            }
            cachedArr = { mats: occArr, anyVisible };
            arrayOccCache.set(orig, cachedArr);
          }
          if (!cachedArr.anyVisible) {
            hiddenMeshes.push(obj);
            obj.visible = false;
          } else {
            swappedMeshes.push({ mesh: obj, material: orig });
            obj.material = cachedArr.mats;
          }
        } else if (orig) {
          const om = getOcclusionMaterial(orig);
          if (!om) {
            hiddenMeshes.push(obj);
            obj.visible = false;
          } else {
            swappedMeshes.push({ mesh: obj, material: orig });
            obj.material = om;
          }
        }
      });

      const savedFog = scene.fog;
      const savedBg = scene.background;
      renderer.getClearColor(_savedClearColor);
      const savedClearAlpha = renderer.getClearAlpha();

      scene.fog = null;
      scene.background = null;

      renderer.setRenderTarget(occRT);
      renderer.setClearColor(_whiteColor, 1);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);

      // Restore scene & meshes immediately
      for (let i = 0; i < swappedMeshes.length; i++) {
        swappedMeshes[i].mesh.material = swappedMeshes[i].material;
      }
      for (let i = 0; i < hiddenMeshes.length; i++) {
        hiddenMeshes[i].visible = true;
      }
      for (let i = 0; i < hiddenIgnoreObjs.length; i++) {
        hiddenIgnoreObjs[i].obj.visible = hiddenIgnoreObjs[i].prevVisible;
      }
      scene.fog = savedFog;
      scene.background = savedBg;
      renderer.setClearColor(_savedClearColor, savedClearAlpha);

      // 2. Compute radial crepuscular light scattering into half-res raysRT
      radialMat.uniforms.uSunScreenUV.value.set(sunScreenX, sunScreenY);
      radialMat.uniforms.uCamFwd.value.copy(_camFwd);
      radialMat.uniforms.uCamRight.value.copy(_camRight);
      radialMat.uniforms.uCamUp.value.copy(_camUp);
      radialMat.uniforms.uTanHalfFov.value = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
      radialMat.uniforms.uAspect.value = camera.aspect;
      radialMat.uniforms.uTime.value = elapsedSec;
      radialMat.uniforms.uFacingFade.value = facingFade;
      radialMat.uniforms.uIntensity.value = 0.54 * intensityMultiplier;

      quadMesh.material = radialMat;
      renderer.setRenderTarget(raysRT);
      renderer.clear(true, false, false);
      renderer.render(postScene, postCamera);
    }

    // 3. Soft 5-tap tent upsample & additive composite onto main screen framebuffer
    quadMesh.material = compositeMat;
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCamera);
  };

  const dispose = () => {
    occRT.dispose();
    raysRT.dispose();
    quadGeo.dispose();
    radialMat.dispose();
    compositeMat.dispose();
    solidBlackFront.dispose();
    solidBlackDouble.dispose();
    for (let i = 0; i < generatedCutoutMats.length; i++) {
      generatedCutoutMats[i].dispose();
    }
  };

  return {
    setSize,
    render,
    dispose,
  };
}
