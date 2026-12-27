import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

interface CachedModelTemplate {
  scene: THREE.Group;
  size: THREE.Vector3;
}

const loader = new GLTFLoader();
const templateCache = new Map<string, Promise<CachedModelTemplate>>();

function configureLoadedMaterial(
  mat: THREE.Material,
  maxAnisotropy: number,
): THREE.Material {
  const anyMat = mat as THREE.MeshStandardMaterial & { map?: THREE.Texture | null };
  const map = anyMat.map ?? null;
  if (map) {
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = maxAnisotropy;
    // Always preserve razor-sharp Minecraft / Faithful pixel edges on vehicle GLB textures
    map.magFilter = THREE.NearestFilter;
    map.minFilter = THREE.NearestMipmapLinearFilter;
    map.needsUpdate = true;
  }

  // Upgrade unlit materials so they cast and receive sun shadows
  if (mat instanceof THREE.MeshBasicMaterial) {
    return new THREE.MeshStandardMaterial({
      color: mat.color.clone(),
      map: mat.map ?? null,
      roughness: 0.72,
      metalness: 0.12,
      side: THREE.DoubleSide,
      alphaTest: mat.alphaTest > 0 ? Math.max(0.45, mat.alphaTest) : 0,
      transparent: false,
    });
  }

  if (mat instanceof THREE.MeshStandardMaterial) {
    mat.roughness = Math.max(0.58, mat.roughness ?? 0.72);
    mat.metalness = Math.min(0.18, mat.metalness ?? 0.12);
    mat.side = THREE.DoubleSide;
    if (mat.alphaTest > 0 || mat.transparent) {
      mat.alphaTest = Math.max(0.45, mat.alphaTest || 0.45);
      mat.transparent = false;
    }
    mat.needsUpdate = true;
  }
  return mat;
}

function loadCachedTemplate(
  url: string,
  maxAnisotropy: number,
): Promise<CachedModelTemplate> {
  const existing = templateCache.get(url);
  if (existing) return existing;

  const promise = new Promise<CachedModelTemplate>((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        const rawRoot = gltf.scene;
        rawRoot.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(rawRoot);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());

        // Shift so bottom-center rests cleanly at local (0, 0, 0)
        const normalized = new THREE.Group();
        rawRoot.position.set(-center.x, -box.min.y, -center.z);
        normalized.add(rawRoot);

        rawRoot.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return;
          child.castShadow = true;
          child.receiveShadow = true;
          if (Array.isArray(child.material)) {
            child.material = child.material.map((m) => configureLoadedMaterial(m, maxAnisotropy));
          } else if (child.material) {
            child.material = configureLoadedMaterial(child.material, maxAnisotropy);
          }
        });

        resolve({
          scene: normalized,
          size: new THREE.Vector3(
            Math.max(0.01, size.x),
            Math.max(0.01, size.y),
            Math.max(0.01, size.z),
          ),
        });
      },
      undefined,
      (err) => {
        templateCache.delete(url);
        reject(err);
      },
    );
  });

  templateCache.set(url, promise);
  return promise;
}

export interface GlbVehiclePlacement {
  url: string;
  x: number;
  baseY: number;
  z: number;
  targetW: number;
  targetH: number;
  targetD: number;
  rotationY?: number;
}

/**
 * Loads a cached CC0 `.glb` model asynchronously, scales it to exact depot dimensions
 * grounded at `(x, baseY, z)`, and attaches it to `parentGroup` if not disposed.
 */
export function placeGlbVehicle(
  parentGroup: THREE.Group,
  spec: GlbVehiclePlacement,
  maxAnisotropy: number,
  isDisposed: () => boolean,
): void {
  void loadCachedTemplate(spec.url, maxAnisotropy)
    .then(({ scene, size }) => {
      if (isDisposed()) return;

      const instance = scene.clone(true);
      instance.scale.set(
        spec.targetW / size.x,
        spec.targetH / size.y,
        spec.targetD / size.z,
      );
      instance.position.set(spec.x, spec.baseY, spec.z);
      if (spec.rotationY) {
        instance.rotation.y = spec.rotationY;
      }
      instance.updateMatrixWorld(true);

      instance.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });

      parentGroup.add(instance);
    })
    .catch((err) => {
      console.warn(`Failed to load vehicle GLB (${spec.url}):`, err);
    });
}
