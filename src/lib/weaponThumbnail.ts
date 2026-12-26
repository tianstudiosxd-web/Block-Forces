import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { PrimaryWeaponId } from '../types/blockForce';
import { loadWeaponRig } from './bedrockModel';
import { getSharedRenderer } from './characterThumbnail';

const weaponIconCache = new Map<PrimaryWeaponId, string>();
const weaponIconPending = new Map<PrimaryWeaponId, Promise<string | null>>();
const weaponSilhouetteCache = new Map<PrimaryWeaponId, string>();
const weaponSilhouettePending = new Map<PrimaryWeaponId, Promise<string | null>>();

function computeVisibleBounds(root: THREE.Object3D): THREE.Box3 {
  const box = new THREE.Box3();
  const childBox = new THREE.Box3();

  const walk = (obj: THREE.Object3D) => {
    if (!obj.visible) return;
    if (obj instanceof THREE.Mesh) {
      if (!obj.geometry.boundingBox) {
        obj.geometry.computeBoundingBox();
      }
      if (obj.geometry.boundingBox) {
        childBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
        box.union(childBox);
      }
    }
    for (const child of obj.children) {
      walk(child);
    }
  };

  root.updateMatrixWorld(true);
  walk(root);
  return box;
}

export function getCachedWeaponThumbnail(weaponId: PrimaryWeaponId): string | null {
  return weaponIconCache.get(weaponId) ?? null;
}

/**
 * Renders a crisp 3D showcase icon of the real Bedrock weapon model (hands hidden)
 * with RoomEnvironment studio lighting and caches it as a transparent PNG data URL.
 */
export function renderWeaponThumbnail(weaponId: PrimaryWeaponId): Promise<string | null> {
  const cached = weaponIconCache.get(weaponId);
  if (cached) return Promise.resolve(cached);

  const pending = weaponIconPending.get(weaponId);
  if (pending) return pending;

  const task = (async (): Promise<string | null> => {
    let rig: Awaited<ReturnType<typeof loadWeaponRig>> | null = null;
    let envTex: THREE.Texture | null = null;

    try {
      rig = await loadWeaponRig(weaponId, {
        showHands: false,
        castShadow: false,
        receiveShadow: false,
      });

      const width = 420;
      const height = 180;
      const renderer = getSharedRenderer(width, height);
      if (!renderer) return null;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmrem.dispose();

      // Three-point studio lighting tailored for gunmetal, wood, and olive polymer
      const hemi = new THREE.HemisphereLight('#e2efff', '#383e47', 1.1);
      scene.add(hemi);

      const key = new THREE.DirectionalLight('#fff4e2', 2.05);
      key.position.set(2.8, 3.6, 4.4);
      scene.add(key);

      const fill = new THREE.DirectionalLight('#d8e6f8', 0.9);
      fill.position.set(-3.2, 1.4, 3.2);
      scene.add(fill);

      const rim = new THREE.DirectionalLight('#9ad0ff', 1.1);
      rim.position.set(-2.0, 2.6, -3.6);
      scene.add(rim);

      // 3/4 side showcase pose: muzzle facing right (+X) and angled slightly toward camera,
      // exposing receiver details, bolt/ejection port, sights, and magazine silhouette.
      const pivot = new THREE.Group();
      rig.root.rotation.order = 'YXZ';
      rig.root.rotation.set(0.06, -Math.PI * 0.5 + 0.34, 0.07);
      pivot.add(rig.root);
      scene.add(pivot);

      const bounds = computeVisibleBounds(pivot);
      if (!bounds.isEmpty()) {
        const center = new THREE.Vector3();
        bounds.getCenter(center);
        rig.root.position.sub(center);
      }

      const fittedBounds = computeVisibleBounds(pivot);
      const size = new THREE.Vector3(1.2, 0.45, 0.25);
      if (!fittedBounds.isEmpty()) {
        fittedBounds.getSize(size);
      }

      const fovDeg = 25;
      const aspect = width / height;
      const camera = new THREE.PerspectiveCamera(fovDeg, aspect, 0.05, 30);
      const halfV = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
      const halfH = halfV * aspect;

      const fillX = weaponId === 'm870' ? 0.90 : 0.88;
      const fillY = 0.84;
      const distX = (size.x * 0.5) / (halfH * fillX) + size.z * 0.5;
      const distY = (size.y * 0.5) / (halfV * fillY) + size.z * 0.5;
      const dist = Math.max(distX, distY, 0.8);

      camera.position.set(0, size.y * 0.14, dist);
      camera.lookAt(0, 0, 0);

      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, camera);

      const url = renderer.domElement.toDataURL('image/png');
      weaponIconCache.set(weaponId, url);
      scene.environment = null;
      return url;
    } catch {
      return null;
    } finally {
      rig?.dispose();
      envTex?.dispose();
      weaponIconPending.delete(weaponId);
    }
  })();

  weaponIconPending.set(weaponId, task);
  return task;
}

export function getCachedWeaponSilhouette(weaponId: PrimaryWeaponId): string | null {
  return weaponSilhouetteCache.get(weaponId) ?? null;
}

/**
 * Projects the ACTUAL Bedrock weapon model (hands hidden) from a pure orthographic
 * side profile (+X muzzle right), converts its exact rendered alpha mask to crisp
 * pure white (#FFFFFF), and tightly crops empty margins for a 1:1 exact silhouette icon.
 */
export function renderWeaponSilhouette(weaponId: PrimaryWeaponId): Promise<string | null> {
  const cached = weaponSilhouetteCache.get(weaponId);
  if (cached) return Promise.resolve(cached);

  const pending = weaponSilhouettePending.get(weaponId);
  if (pending) return pending;

  const task = (async (): Promise<string | null> => {
    let rig: Awaited<ReturnType<typeof loadWeaponRig>> | null = null;

    try {
      rig = await loadWeaponRig(weaponId, {
        showHands: false,
        castShadow: false,
        receiveShadow: false,
      });

      const width = 512;
      const height = 220;
      const renderer = getSharedRenderer(width, height);
      if (!renderer) return null;

      const scene = new THREE.Scene();

      // Pure flat side-profile pose: muzzle facing directly right (+X)
      const pivot = new THREE.Group();
      rig.root.rotation.order = 'YXZ';
      rig.root.rotation.set(0, -Math.PI * 0.5, 0);
      pivot.add(rig.root);
      scene.add(pivot);

      const bounds = computeVisibleBounds(pivot);
      if (!bounds.isEmpty()) {
        const center = new THREE.Vector3();
        bounds.getCenter(center);
        rig.root.position.sub(center);
      }

      const fitted = computeVisibleBounds(pivot);
      const size = new THREE.Vector3(1.2, 0.45, 0.25);
      if (!fitted.isEmpty()) {
        fitted.getSize(size);
      }

      // Orthographic framing eliminates perspective distortion so silhouette matches exact model shape
      const pad = 1.08;
      const aspect = width / height;
      let halfH = Math.max(size.y * 0.5 * pad, 0.1);
      let halfW = halfH * aspect;
      const neededHalfW = size.x * 0.5 * pad;
      if (halfW < neededHalfW) {
        halfW = neededHalfW;
        halfH = halfW / aspect;
      }

      const camDist = Math.max(size.z * 2, 4);
      const camera = new THREE.OrthographicCamera(
        -halfW,
        halfW,
        halfH,
        -halfH,
        0.05,
        camDist * 3,
      );
      camera.position.set(0, 0, camDist);
      camera.lookAt(0, 0, 0);

      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, camera);

      const rawCanvas = document.createElement('canvas');
      rawCanvas.width = width;
      rawCanvas.height = height;
      const rctx = rawCanvas.getContext('2d');
      if (!rctx) return null;

      rctx.drawImage(renderer.domElement, 0, 0);
      rctx.globalCompositeOperation = 'source-in';
      rctx.fillStyle = '#ffffff';
      rctx.fillRect(0, 0, width, height);
      rctx.globalCompositeOperation = 'source-over';

      // Tightly crop empty transparent margins so the white silhouette fills the HUD box large and crisp
      const imgData = rctx.getImageData(0, 0, width, height).data;
      let minX = width;
      let minY = height;
      let maxX = -1;
      let maxY = -1;
      for (let y = 0; y < height; y++) {
        const rowOffset = y * width * 4;
        for (let x = 0; x < width; x++) {
          if (imgData[rowOffset + x * 4 + 3] > 12) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      let url: string;
      if (maxX >= minX && maxY >= minY) {
        const margin = 3;
        const sx = Math.max(0, minX - margin);
        const sy = Math.max(0, minY - margin);
        const sw = Math.min(width - sx, maxX - minX + 1 + margin * 2);
        const sh = Math.min(height - sy, maxY - minY + 1 + margin * 2);
        const outCanvas = document.createElement('canvas');
        outCanvas.width = sw;
        outCanvas.height = sh;
        const octx = outCanvas.getContext('2d');
        if (!octx) return null;
        octx.drawImage(rawCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
        url = outCanvas.toDataURL('image/png');
      } else {
        url = rawCanvas.toDataURL('image/png');
      }

      weaponSilhouetteCache.set(weaponId, url);
      return url;
    } catch {
      return null;
    } finally {
      rig?.dispose();
      weaponSilhouettePending.delete(weaponId);
    }
  })();

  weaponSilhouettePending.set(weaponId, task);
  return task;
}
