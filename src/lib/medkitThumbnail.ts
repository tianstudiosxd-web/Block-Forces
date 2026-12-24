import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getSharedRenderer } from './characterThumbnail';

let medkitCache: string | null = null;

function roundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const r = Math.min(radius, hw * 0.9, hh * 0.9);
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

function createCrossShape(armLength: number, armWidth: number, chamfer = 0.02): THREE.Shape {
  const a = armLength * 0.5;
  const w = armWidth * 0.5;
  const c = Math.min(chamfer, w * 0.3);
  const s = new THREE.Shape();
  s.moveTo(-w + c, a);
  s.lineTo(w - c, a);
  s.lineTo(w, a - c);
  s.lineTo(w, w);
  s.lineTo(a - c, w);
  s.lineTo(a, w - c);
  s.lineTo(a, -w + c);
  s.lineTo(a - c, -w);
  s.lineTo(w, -w);
  s.lineTo(w, -a + c);
  s.lineTo(w - c, -a);
  s.lineTo(-w + c, -a);
  s.lineTo(-w, -a + c);
  s.lineTo(-w, -w);
  s.lineTo(-a + c, -w);
  s.lineTo(-a, -w + c);
  s.lineTo(-a, w - c);
  s.lineTo(-a + c, w);
  s.lineTo(-w, w);
  s.lineTo(-w, a - c);
  s.closePath();
  return s;
}

function seededNoise(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function createPolymerTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const rand = seededNoise(90210);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;
  cCtx.fillStyle = '#eceef0';
  cCtx.fillRect(0, 0, size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = '#6c6c6c';
  rCtx.fillRect(0, 0, size, size);

  const cImg = cCtx.getImageData(0, 0, size, size);
  const bImg = bCtx.getImageData(0, 0, size, size);
  const rImg = rCtx.getImageData(0, 0, size, size);

  for (let i = 0; i < size * size; i++) {
    const idx = i * 4;
    const grain = (rand() - 0.5) * 10;
    const baseR = 237 + grain * 0.55;
    const baseG = 239 + grain * 0.55;
    const baseB = 241 + grain * 0.5;
    cImg.data[idx] = Math.max(0, Math.min(255, baseR));
    cImg.data[idx + 1] = Math.max(0, Math.min(255, baseG));
    cImg.data[idx + 2] = Math.max(0, Math.min(255, baseB));
    cImg.data[idx + 3] = 255;

    const bv = Math.max(0, Math.min(255, 128 + grain * 3.0));
    bImg.data[idx] = bv;
    bImg.data[idx + 1] = bv;
    bImg.data[idx + 2] = bv;
    bImg.data[idx + 3] = 255;

    const rv = Math.max(0, Math.min(255, 108 + grain * 2.2));
    rImg.data[idx] = rv;
    rImg.data[idx + 1] = rv;
    rImg.data[idx + 2] = rv;
    rImg.data[idx + 3] = 255;
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.5, 1.5);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2.2, 2.2);
  bumpMap.anisotropy = maxAniso;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(1.8, 1.8);
  roughnessMap.anisotropy = maxAniso;

  return { map, bumpMap, roughnessMap };
}

function createFrontPlateTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 360;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Crisp satin off-white base with soft vignette
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, 40, w * 0.5, h * 0.5, w * 0.62);
  grad.addColorStop(0, '#fcfdfe');
  grad.addColorStop(1, '#e1e5ea');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle recessed technical border
  ctx.strokeStyle = '#d0d6dc';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  // Red tactical accent stripe along bottom edge
  ctx.fillStyle = '#c81e2b';
  ctx.fillRect(26, h - 54, w - 52, 22);

  // Diagonal hazard cut on stripe ends
  ctx.fillStyle = '#f1f4f7';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(w - 118 + i * 24, h - 54);
    ctx.lineTo(w - 106 + i * 24, h - 54);
    ctx.lineTo(w - 118 + i * 24, h - 32);
    ctx.lineTo(w - 130 + i * 24, h - 32);
    ctx.closePath();
    ctx.fill();
  }

  // Top label stencil
  ctx.fillStyle = '#2a3038';
  ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('FIRST AID', 38, 48);

  ctx.fillStyle = '#c81e2b';
  ctx.font = 'bold 24px monospace';
  ctx.textAlign = 'right';
  ctx.fillText('IFAK-01', w - 38, 48);

  // Bottom bar white stencil
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('MEDKIT // STERILE', 40, h - 43);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function buildMedkitModel(maxAniso: number): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const polymer = createPolymerTextures(maxAniso);
  const plateTex = createFrontPlateTexture(maxAniso);
  const textures: THREE.Texture[] = [
    polymer.map,
    polymer.bumpMap,
    polymer.roughnessMap,
    plateTex,
  ];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // PBR Materials
  const shellMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#f2f4f7',
      map: polymer.map,
      bumpMap: polymer.bumpMap,
      bumpScale: 0.008,
      roughnessMap: polymer.roughnessMap,
      roughness: 0.42,
      metalness: 0.04,
      clearcoat: 0.32,
      clearcoatRoughness: 0.3,
    }),
  );

  const lidTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#d8dde3',
      bumpMap: polymer.bumpMap,
      bumpScale: 0.005,
      roughness: 0.52,
      metalness: 0.06,
    }),
  );

  const plateMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: plateTex,
      roughness: 0.36,
      metalness: 0.04,
      clearcoat: 0.25,
      clearcoatRoughness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#20242a',
      bumpMap: polymer.bumpMap,
      bumpScale: 0.012,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );

  const redCrossMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#d61c28',
      roughness: 0.19,
      metalness: 0.05,
      clearcoat: 0.94,
      clearcoatRoughness: 0.08,
      emissive: '#380306',
      emissiveIntensity: 0.28,
    }),
  );

  const redAccentMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#b81a24',
      roughness: 0.28,
      metalness: 0.12,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
    }),
  );

  const brushedSteelMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#cfd6de',
      metalness: 0.94,
      roughness: 0.24,
      anisotropy: 0.65,
    }),
  );

  const darkSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#5a636e',
      metalness: 0.88,
      roughness: 0.34,
    }),
  );

  const caseW = 1.66;
  const caseH = 1.12;
  const cornerR = 0.14;

  // 1. Back clamshell body (z: -0.32 -> +0.03)
  const bodyGeo = trackGeo(
    new THREE.ExtrudeGeometry(roundedRectShape(caseW, caseH, cornerR), {
      depth: 0.32,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.045,
      bevelSegments: 5,
      curveSegments: 14,
    }),
  );
  bodyGeo.translate(0, 0, -0.31);
  const bodyMesh = new THREE.Mesh(bodyGeo, shellMat);
  group.add(bodyMesh);

  // 2. EPDM rubber weather gasket wrapping the clamshell split seam (z: +0.03 -> +0.115)
  const gasketGeo = trackGeo(
    new THREE.ExtrudeGeometry(roundedRectShape(caseW + 0.068, caseH + 0.068, cornerR + 0.01), {
      depth: 0.062,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.014,
      bevelSegments: 2,
      curveSegments: 12,
    }),
  );
  gasketGeo.translate(0, 0, 0.044);
  const gasketMesh = new THREE.Mesh(gasketGeo, rubberMat);
  group.add(gasketMesh);

  // 3. Front clamshell lid (z: +0.11 -> +0.30)
  const lidGeo = trackGeo(
    new THREE.ExtrudeGeometry(roundedRectShape(caseW, caseH, cornerR), {
      depth: 0.155,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.045,
      bevelSegments: 5,
      curveSegments: 14,
    }),
  );
  lidGeo.translate(0, 0, 0.125);
  const lidMesh = new THREE.Mesh(lidGeo, shellMat);
  group.add(lidMesh);

  // 4. Side crimson identification bands wrapping around right & left flanks
  const bandGeo = trackGeo(new THREE.BoxGeometry(0.032, 0.14, 0.30));
  for (const side of [-1, 1]) {
    const bandBack = new THREE.Mesh(bandGeo, redAccentMat);
    bandBack.position.set(side * (caseW * 0.5 + 0.038), -0.02, -0.14);
    group.add(bandBack);
  }

  // 5. Recessed front panel bezel + crisp stenciled medical plate
  const bezelGeo = trackGeo(
    new THREE.ExtrudeGeometry(roundedRectShape(1.38, 0.94, 0.08), {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.012,
      bevelSegments: 3,
      curveSegments: 10,
    }),
  );
  const bezelMesh = new THREE.Mesh(bezelGeo, lidTrimMat);
  bezelMesh.position.set(0, -0.01, 0.326);
  group.add(bezelMesh);

  const plateGeo = trackGeo(new THREE.PlaneGeometry(1.30, 0.87));
  const plateMesh = new THREE.Mesh(plateGeo, plateMat);
  plateMesh.position.set(0, -0.01, 0.356);
  group.add(plateMesh);

  // 6. Hero Raised 3D Red Medical Cross with crisp white collar frame
  const collarGeo = trackGeo(
    new THREE.ExtrudeGeometry(createCrossShape(0.64, 0.23, 0.018), {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.014,
      bevelSegments: 3,
    }),
  );
  const collarMesh = new THREE.Mesh(collarGeo, shellMat);
  collarMesh.position.set(0, -0.015, 0.354);
  group.add(collarMesh);

  const crossGeo = trackGeo(
    new THREE.ExtrudeGeometry(createCrossShape(0.58, 0.19, 0.015), {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.012,
      bevelSegments: 4,
    }),
  );
  const crossMesh = new THREE.Mesh(crossGeo, redCrossMat);
  crossMesh.position.set(0, -0.015, 0.372);
  group.add(crossMesh);

  // 7. Four stainless hex mounting screws at corners of the front bezel
  const screwGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.018, 6));
  screwGeo.rotateX(Math.PI / 2);
  const screwPositions: Array<[number, number]> = [
    [-0.59, 0.36],
    [0.59, 0.36],
    [-0.59, -0.38],
    [0.59, -0.38],
  ];
  for (const [sx, sy] of screwPositions) {
    const screw = new THREE.Mesh(screwGeo, darkSteelMat);
    screw.position.set(sx, sy, 0.359);
    group.add(screw);
  }

  // 8. Reinforced vulcanized rubber corner bumpers (top/bottom, front/back)
  const bumperGeo = trackGeo(
    new THREE.ExtrudeGeometry(roundedRectShape(0.27, 0.24, 0.07), {
      depth: 0.125,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.018,
      bevelSegments: 3,
      curveSegments: 8,
    }),
  );
  bumperGeo.translate(0, 0, -0.0625);
  const cornerX = caseW * 0.5 - 0.025;
  const cornerY = caseH * 0.5 - 0.025;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-0.30, 0.26]) {
        const bumper = new THREE.Mesh(bumperGeo, rubberMat);
        bumper.position.set(sx * cornerX, sy * cornerY, sz);
        group.add(bumper);
      }
    }
  }

  // 9. Twin top brushed-steel draw latches bridging the clamshell gasket seam
  const latchBaseGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.055, 0.28));
  const latchTabGeo = trackGeo(new THREE.BoxGeometry(0.20, 0.032, 0.15));
  const latchPinGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 12));
  latchPinGeo.rotateZ(Math.PI / 2);
  const latchLockGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.022, 0.055));

  for (const side of [-1, 1]) {
    const lx = side * 0.52;
    const base = new THREE.Mesh(latchBaseGeo, brushedSteelMat);
    base.position.set(lx, caseH * 0.5 + 0.065, 0.055);
    group.add(base);

    const tab = new THREE.Mesh(latchTabGeo, darkSteelMat);
    tab.position.set(lx, caseH * 0.5 + 0.102, 0.105);
    group.add(tab);

    const pin = new THREE.Mesh(latchPinGeo, brushedSteelMat);
    pin.position.set(lx, caseH * 0.5 + 0.088, -0.045);
    group.add(pin);

    const lockTab = new THREE.Mesh(latchLockGeo, redAccentMat);
    lockTab.position.set(lx, caseH * 0.5 + 0.115, 0.155);
    group.add(lockTab);
  }

  // 10. Sculpted top carrying handle arch + steel brackets + ribbed rubber grip
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, caseH * 0.5 + 0.04, -0.06),
    new THREE.Vector3(-0.32, caseH * 0.5 + 0.26, -0.05),
    new THREE.Vector3(-0.18, caseH * 0.5 + 0.34, -0.05),
    new THREE.Vector3(0.0, caseH * 0.5 + 0.355, -0.05),
    new THREE.Vector3(0.18, caseH * 0.5 + 0.34, -0.05),
    new THREE.Vector3(0.32, caseH * 0.5 + 0.26, -0.05),
    new THREE.Vector3(0.34, caseH * 0.5 + 0.04, -0.06),
  ]);
  const handleBarGeo = trackGeo(new THREE.TubeGeometry(handleCurve, 32, 0.042, 14, false));
  const handleBar = new THREE.Mesh(handleBarGeo, darkSteelMat);
  group.add(handleBar);

  // Ribbed ergonomic rubber grip sleeve centered on the handle
  const gripGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.42, 16));
  gripGeo.rotateZ(Math.PI / 2);
  const gripMesh = new THREE.Mesh(gripGeo, rubberMat);
  gripMesh.position.set(0, caseH * 0.5 + 0.348, -0.05);
  group.add(gripMesh);

  const ribRingGeo = trackGeo(new THREE.TorusGeometry(0.071, 0.008, 8, 16));
  ribRingGeo.rotateY(Math.PI / 2);
  for (let i = -3; i <= 3; i++) {
    const ring = new THREE.Mesh(ribRingGeo, lidTrimMat);
    ring.position.set(i * 0.052, caseH * 0.5 + 0.348, -0.05);
    group.add(ring);
  }

  // Handle mounting brackets
  const bracketGeo = trackGeo(new THREE.BoxGeometry(0.13, 0.11, 0.16));
  for (const side of [-1, 1]) {
    const bracket = new THREE.Mesh(bracketGeo, brushedSteelMat);
    bracket.position.set(side * 0.34, caseH * 0.5 + 0.075, -0.06);
    group.add(bracket);
  }

  // 11. Side D-ring sling anchors & molded rubber grip ribs
  const mountPlateGeo = trackGeo(new THREE.BoxGeometry(0.042, 0.22, 0.16));
  const dRingGeo = trackGeo(new THREE.TorusGeometry(0.085, 0.017, 10, 18));
  dRingGeo.rotateY(Math.PI / 2);
  const sideRibGeo = trackGeo(new THREE.BoxGeometry(0.028, 0.055, 0.30));

  for (const side of [-1, 1]) {
    const mount = new THREE.Mesh(mountPlateGeo, darkSteelMat);
    mount.position.set(side * (caseW * 0.5 + 0.042), 0.22, -0.08);
    group.add(mount);

    const dRing = new THREE.Mesh(dRingGeo, brushedSteelMat);
    dRing.position.set(side * (caseW * 0.5 + 0.065), 0.14, -0.08);
    dRing.rotation.z = side * 0.22;
    group.add(dRing);

    for (const ry of [-0.28, -0.18]) {
      const rib = new THREE.Mesh(sideRibGeo, lidTrimMat);
      rib.position.set(side * (caseW * 0.5 + 0.036), ry, -0.14);
      group.add(rib);
    }
  }

  // 12. Subtle bottom rubber feet pads
  const footGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.09, 0.05, 14));
  for (const fx of [-0.52, 0.52]) {
    for (const fz of [-0.20, 0.14]) {
      const foot = new THREE.Mesh(footGeo, rubberMat);
      foot.position.set(fx, -caseH * 0.5 - 0.055, fz);
      group.add(foot);
    }
  }

  // Center visually vertically (accounting for top handle height)
  group.position.set(0, -0.10, 0);

  return {
    group,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

/**
 * Renders a realistic PBR 3D Medkit icon using Three.js, RoomEnvironment reflections,
 * and ACES Filmic tone mapping. Cached once into a crisp transparent 256x256 PNG data URL.
 */
export function renderMedkitThumbnail(): string | null {
  if (medkitCache) return medkitCache;

  const size = 256;
  const renderer = getSharedRenderer(size, size);
  if (!renderer) return null;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  // Balanced 3-point warm/cool studio rig for crisp metallic & clearcoat reads
  const hemi = new THREE.HemisphereLight('#d7ecff', '#3a424d', 1.05);
  scene.add(hemi);

  const key = new THREE.DirectionalLight('#fff5e4', 2.25);
  key.position.set(3.2, 4.2, 4.5);
  scene.add(key);

  const fill = new THREE.DirectionalLight('#dce8f7', 0.85);
  fill.position.set(-3.4, 1.8, 2.8);
  scene.add(fill);

  const rim = new THREE.DirectionalLight('#95c8ff', 1.15);
  rim.position.set(-2.5, 2.8, -3.5);
  scene.add(rim);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const medkit = buildMedkitModel(maxAniso);

  // Heroic 3/4 showcase tilt revealing front cross, side hardware, gasket seam & handle
  medkit.group.rotation.set(0.06, -0.44, -0.05);
  scene.add(medkit.group);

  const camera = new THREE.PerspectiveCamera(31, 1, 0.1, 20);
  camera.position.set(0.18, 0.62, 3.65);
  camera.lookAt(0, 0.03, 0.04);

  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, camera);

  const url = renderer.domElement.toDataURL('image/png');
  medkitCache = url;

  scene.environment = null;
  medkit.dispose();
  envTex.dispose();

  return url;
}
