import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { ArmorHelmetId, ArmorVestId } from '../types/blockForce';
import { loadStandaloneGearRig } from './armorModel';
import { getSharedRenderer } from './characterThumbnail';

const gearIconCache = new Map<string, string>();
const gearIconPending = new Map<string, Promise<string | null>>();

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

export function getCachedArmorThumbnail(
  slot: 'armor' | 'helmet',
  id: ArmorVestId | ArmorHelmetId,
): string | null {
  if (id === 'none') return null;
  return gearIconCache.get(`${slot}:${id}`) ?? null;
}

/**
 * Renders a crisp 3D showcase icon of the exact Bedrock armor vest or helmet model
 * with studio lighting and caches it as a transparent PNG data URL.
 */
export function renderArmorThumbnail(
  slot: 'armor' | 'helmet',
  id: ArmorVestId | ArmorHelmetId,
): Promise<string | null> {
  if (id === 'none') return Promise.resolve(null);
  const key = `${slot}:${id}`;
  const cached = gearIconCache.get(key);
  if (cached) return Promise.resolve(cached);

  const pending = gearIconPending.get(key);
  if (pending) return pending;

  const task = (async (): Promise<string | null> => {
    let rig: Awaited<ReturnType<typeof loadStandaloneGearRig>> | null = null;
    let envTex: THREE.Texture | null = null;

    try {
      rig = await loadStandaloneGearRig(slot, id);
      if (!rig) return null;

      const width = 260;
      const height = 240;
      const renderer = getSharedRenderer(width, height);
      if (!renderer) return null;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmrem.dispose();

      const hemi = new THREE.HemisphereLight('#e6f2ff', '#3a404a', 1.25);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight('#fff6e8', 2.15);
      keyLight.position.set(2.4, 3.2, 4.2);
      scene.add(keyLight);

      const fillLight = new THREE.DirectionalLight('#d6e6fa', 1.0);
      fillLight.position.set(-3.0, 1.5, 3.2);
      scene.add(fillLight);

      const rimLight = new THREE.DirectionalLight('#9ad0ff', 1.15);
      rimLight.position.set(-1.8, 2.4, -3.5);
      scene.add(rimLight);

      const pivot = new THREE.Group();
      // Face -Z front toward +Z camera at a heroic 3/4 angle so chest pouches / NVG / visor pop
      rig.root.rotation.order = 'YXZ';
      rig.root.rotation.set(slot === 'helmet' ? 0.08 : 0.05, Math.PI + 0.42, 0);
      pivot.add(rig.root);
      scene.add(pivot);

      const bounds = computeVisibleBounds(pivot);
      if (!bounds.isEmpty()) {
        const center = new THREE.Vector3();
        bounds.getCenter(center);
        rig.root.position.sub(center);
      }

      const fittedBounds = computeVisibleBounds(pivot);
      const size = new THREE.Vector3(12, 12, 12);
      if (!fittedBounds.isEmpty()) {
        fittedBounds.getSize(size);
      }

      const fovDeg = 28;
      const aspect = width / height;
      const camera = new THREE.PerspectiveCamera(fovDeg, aspect, 0.5, 200);
      const halfV = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
      const halfH = halfV * aspect;

      const distX = (size.x * 0.5) / (halfH * 0.84) + size.z * 0.5;
      const distY = (size.y * 0.5) / (halfV * 0.82) + size.z * 0.5;
      const dist = Math.max(distX, distY, 10);

      camera.position.set(0, size.y * 0.06, dist);
      camera.lookAt(0, 0, 0);

      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, camera);

      const url = renderer.domElement.toDataURL('image/png');
      gearIconCache.set(key, url);
      scene.environment = null;
      return url;
    } catch {
      return null;
    } finally {
      rig?.dispose();
      envTex?.dispose();
      gearIconPending.delete(key);
    }
  })();

  gearIconPending.set(key, task);
  return task;
}
