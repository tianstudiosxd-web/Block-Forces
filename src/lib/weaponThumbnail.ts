import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { PrimaryWeaponId } from '../types/blockForce';
import { loadWeaponRig } from './bedrockModel';
import { getSharedRenderer } from './characterThumbnail';

const weaponIconCache = new Map<PrimaryWeaponId, string>();
const weaponIconPending = new Map<PrimaryWeaponId, Promise<string | null>>();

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

      const distX = (size.x * 0.5) / (halfH * 0.88) + size.z * 0.5;
      const distY = (size.y * 0.5) / (halfV * 0.82) + size.z * 0.5;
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
