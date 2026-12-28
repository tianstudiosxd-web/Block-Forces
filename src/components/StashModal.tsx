import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { X } from 'lucide-react';
import type { PrimaryWeaponId, WeaponSpec } from '../types/blockForce';
import { PRIMARY_WEAPONS } from '../lib/blockForceStore';
import { loadWeaponRig, type Ak47Rig } from '../lib/bedrockModel';
import {
  applyStudioEnvironment,
  createStudioRenderer,
  detectSoftwareWebGL,
  scheduleNextFrame,
} from '../lib/blockForceScene';
import { soundEngine } from '../lib/soundEngine';
import { useViewportSize } from '../lib/touchHud';
import { WeaponIcon3D } from './WeaponIcon3D';

type StashCategoryId = 'rifle' | 'shotgun' | 'sniper' | 'smg' | 'pistol' | 'melee';

interface StashCategoryTab {
  id: StashCategoryId;
  label: string;
}

const STASH_CATEGORIES: StashCategoryTab[] = [
  { id: 'rifle', label: 'RIFLE' },
  { id: 'shotgun', label: 'SHOTGUN' },
  { id: 'sniper', label: 'SNIPER' },
  { id: 'smg', label: 'SMG' },
  { id: 'pistol', label: 'PISTOL' },
  { id: 'melee', label: 'MELEE' },
];

const WEAPON_CATEGORY_MAP: Record<PrimaryWeaponId, StashCategoryId> = {
  ak47: 'rifle',
  m870: 'shotgun',
  awp: 'sniper',
};

const STASH_SLOT_COUNT = 5;

function getWeaponsForCategory(category: StashCategoryId): WeaponSpec[] {
  return PRIMARY_WEAPONS.filter((w) => WEAPON_CATEGORY_MAP[w.id] === category);
}

interface StatBarEntry {
  key: string;
  label: string;
  valueText: string;
  pct: number;
}

function buildWeaponStatBars(weapon: WeaponSpec | null): StatBarEntry[] {
  if (!weapon) {
    return [
      { key: 'dmg', label: 'DMG', valueText: '--', pct: 0 },
      { key: 'rpm', label: 'RATE', valueText: '--', pct: 0 },
      { key: 'rng', label: 'RANGE', valueText: '--', pct: 0 },
      { key: 'acc', label: 'ACC', valueText: '--', pct: 0 },
      { key: 'rel', label: 'RELOAD', valueText: '--', pct: 0 },
    ];
  }
  const totalDamage = weapon.damage * weapon.pellets;
  const dmgPct = Math.min(100, Math.max(12, Math.round((totalDamage / 180) * 100)));
  const rpm = Math.round(weapon.fireRate * 60);
  const rpmPct = Math.min(100, Math.max(10, Math.round((rpm / 600) * 100)));
  const rngPct = Math.min(100, Math.max(12, Math.round((weapon.range / 220) * 100)));
  const effectiveSpread = weapon.spread * weapon.adsSpreadMult;
  const accPct = Math.min(100, Math.max(18, Math.round((1 - Math.min(1, effectiveSpread / 0.06)) * 100)));
  const relPct = Math.min(100, Math.max(18, Math.round(((4.0 - Math.min(3.8, weapon.reloadSec)) / 2.2) * 100)));

  return [
    { key: 'dmg', label: 'DMG', valueText: weapon.pellets > 1 ? `${weapon.damage}x${weapon.pellets}` : `${weapon.damage}`, pct: dmgPct },
    { key: 'rpm', label: 'RATE', valueText: `${rpm}`, pct: rpmPct },
    { key: 'rng', label: 'RANGE', valueText: `${weapon.range}m`, pct: rngPct },
    { key: 'acc', label: 'ACC', valueText: `${accPct}`, pct: accPct },
    { key: 'rel', label: 'RELOAD', valueText: `${weapon.reloadSec.toFixed(1)}s`, pct: relPct },
  ];
}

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

interface StashModalProps {
  initialWeaponId?: PrimaryWeaponId;
  onClose: () => void;
}

export function StashModal({ initialWeaponId, onClose }: StashModalProps) {
  const viewport = useViewportSize();
  const uiScale = Math.min(1, Math.max(0.5, Math.min(viewport.width / 1280, viewport.height / 720)));
  const px = (windowsPx: number, minPx = 0) => Math.max(minPx, Math.round(windowsPx * uiScale));
  const scaledBorder = uiScale < 0.7 ? 2 : 3;

  const defaultCategory = useMemo<StashCategoryId>(() => {
    if (initialWeaponId && WEAPON_CATEGORY_MAP[initialWeaponId]) {
      return WEAPON_CATEGORY_MAP[initialWeaponId];
    }
    return 'rifle';
  }, [initialWeaponId]);

  const [selectedCategory, setSelectedCategory] = useState<StashCategoryId>(defaultCategory);
  const [selectedWeaponId, setSelectedWeaponId] = useState<PrimaryWeaponId | null>(() => {
    const initialList = getWeaponsForCategory(defaultCategory);
    if (initialWeaponId && initialList.some((w) => w.id === initialWeaponId)) {
      return initialWeaponId;
    }
    return initialList[0]?.id ?? null;
  });
  const [modelLoading, setModelLoading] = useState(true);
  const [rendererReady, setRendererReady] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const pivotRef = useRef<THREE.Group | null>(null);
  const rigRef = useRef<Ak47Rig | null>(null);
  const FIXED_VIEW_PITCH = 0.06;
  const rotRef = useRef({ yaw: -Math.PI * 0.5 + 0.36, targetYaw: -Math.PI * 0.5 + 0.36 });
  const dragRef = useRef<{ active: boolean; pointerId: number; lastX: number }>({
    active: false,
    pointerId: -1,
    lastX: 0,
  });

  const activeCategory = STASH_CATEGORIES.find((c) => c.id === selectedCategory) ?? STASH_CATEGORIES[0];
  const categoryWeapons = useMemo(
    () => getWeaponsForCategory(selectedCategory),
    [selectedCategory],
  );
  const activeWeapon = useMemo(() => {
    if (!selectedWeaponId) return null;
    return categoryWeapons.find((w) => w.id === selectedWeaponId) ?? null;
  }, [categoryWeapons, selectedWeaponId]);
  const statBars = useMemo(() => buildWeaponStatBars(activeWeapon), [activeWeapon]);

  const handleSelectCategory = (catId: StashCategoryId) => {
    soundEngine.playClick();
    setSelectedCategory(catId);
    const list = getWeaponsForCategory(catId);
    setSelectedWeaponId(list[0]?.id ?? null);
  };

  // Escape key closes stash
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        soundEngine.playClick();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Mount Three.js studio viewer on the next frame so opening Stash paints instantly with zero hitch
  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    let disposed = false;
    let initRafId = 0;
    let initTimeoutId = 0;
    let cleanupViewer: (() => void) | null = null;

    const initViewer = () => {
      if (disposed || !viewportRef.current) return;

      const isSoftwareGl = detectSoftwareWebGL();
      const renderer = createStudioRenderer(container, isSoftwareGl, 'balanced');
      renderer.shadowMap.enabled = false;
      renderer.setClearColor(0x16181c, 1);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#16181c');
      sceneRef.current = scene;

      const camera = new THREE.PerspectiveCamera(
        28,
        Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
        0.05,
        40,
      );
      cameraRef.current = camera;

      const hemi = new THREE.HemisphereLight('#dcebff', '#363c44', 1.15);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight('#fff5e4', 2.2);
      keyLight.position.set(2.8, 3.8, 4.6);
      scene.add(keyLight);

      const fillLight = new THREE.DirectionalLight('#cfe2ff', 0.95);
      fillLight.position.set(-3.4, 1.5, 3.4);
      scene.add(fillLight);

      const rimLight = new THREE.DirectionalLight('#9ad0ff', 1.15);
      rimLight.position.set(-2.0, 2.8, -3.8);
      scene.add(rimLight);

      const pivot = new THREE.Group();
      pivot.rotation.order = 'YXZ';
      scene.add(pivot);
      pivotRef.current = pivot;

      let envTex: THREE.Texture | null = null;
      const envTimerId = window.setTimeout(() => {
        if (disposed) return;
        envTex = applyStudioEnvironment(renderer, scene, isSoftwareGl);
        scene.environmentIntensity = envTex ? 0.65 : 0.9;
      }, 32);

      const onContextLost = (e: Event) => {
        e.preventDefault();
      };
      renderer.domElement.addEventListener('webglcontextlost', onContextLost);

      const resize = () => {
        if (!container) return;
        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      const ro = new ResizeObserver(resize);
      ro.observe(container);

      const clock = new THREE.Clock();
      let timerId = 0;
      let isTimeout = false;

      const tick = () => {
        if (disposed) return;
        const dt = Math.min(clock.getDelta(), 0.05);
        const rot = rotRef.current;

        rot.yaw = THREE.MathUtils.damp(rot.yaw, rot.targetYaw, 10, dt);
        pivot.rotation.set(FIXED_VIEW_PITCH, rot.yaw, 0);

        renderer.render(scene, camera);

        scheduleNextFrame(renderer, isSoftwareGl, tick, (id, t) => {
          timerId = id;
          isTimeout = t;
        });
      };

      setRendererReady(true);

      scheduleNextFrame(renderer, isSoftwareGl, tick, (id, t) => {
        timerId = id;
        isTimeout = t;
      });

      cleanupViewer = () => {
        window.clearTimeout(envTimerId);
        if (isTimeout) clearTimeout(timerId);
        else cancelAnimationFrame(timerId);
        ro.disconnect();
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        if (rigRef.current) {
          pivot.remove(rigRef.current.root);
          rigRef.current.dispose();
          rigRef.current = null;
        }
        scene.environment = null;
        envTex?.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        sceneRef.current = null;
        cameraRef.current = null;
        pivotRef.current = null;
      };
    };

    initRafId = window.requestAnimationFrame(() => {
      initTimeoutId = window.setTimeout(initViewer, 16);
    });

    return () => {
      disposed = true;
      window.cancelAnimationFrame(initRafId);
      window.clearTimeout(initTimeoutId);
      cleanupViewer?.();
      setRendererReady(false);
    };
  }, []);

  // Load & fit the active weapon's 3D Bedrock model whenever selected weapon changes
  useEffect(() => {
    if (!rendererReady) return;
    const pivot = pivotRef.current;
    const camera = cameraRef.current;
    if (!pivot || !camera) return;

    if (rigRef.current) {
      pivot.remove(rigRef.current.root);
      rigRef.current.dispose();
      rigRef.current = null;
    }

    const weaponId = activeWeapon?.id ?? null;
    if (!weaponId) {
      setModelLoading(false);
      return;
    }

    let cancelled = false;
    setModelLoading(true);
    rotRef.current.targetYaw = -Math.PI * 0.5 + 0.36;
    rotRef.current.yaw = rotRef.current.targetYaw;

    void loadWeaponRig(weaponId, {
      showHands: false,
      castShadow: false,
      receiveShadow: false,
    })
      .then((rig) => {
        if (cancelled || !pivotRef.current || !cameraRef.current) {
          rig.dispose();
          return;
        }
        const activePivot = pivotRef.current;
        const activeCamera = cameraRef.current;

        activePivot.position.set(0, 0, 0);
        activePivot.rotation.set(0, 0, 0);
        activePivot.scale.set(1, 1, 1);
        rig.root.position.set(0, 0, 0);
        activePivot.add(rig.root);
        activePivot.updateMatrixWorld(true);

        const bounds = computeVisibleBounds(rig.root);
        const center = new THREE.Vector3();
        const size = new THREE.Vector3(0.25, 0.45, 1.2);
        if (!bounds.isEmpty()) {
          bounds.getCenter(center);
          bounds.getSize(size);
          rig.root.position.sub(center);
          rig.root.updateMatrixWorld(true);
        }

        // Camera looks dead-center at pivot origin (0, 0, 0) so the gun never drifts while spinning
        const maxHorizontalRadius = Math.hypot(size.x, size.z) * 0.5;
        const halfV = Math.tan(THREE.MathUtils.degToRad(activeCamera.fov * 0.5));
        const halfH = halfV * Math.max(0.5, activeCamera.aspect);
        const distH = maxHorizontalRadius / (halfH * 0.78);
        const distV = (size.y * 0.5) / (halfV * 0.62);
        const dist = Math.max(distH, distV, 1.05);

        activeCamera.position.set(0, 0, dist);
        activeCamera.lookAt(0, 0, 0);
        activePivot.rotation.set(FIXED_VIEW_PITCH, rotRef.current.yaw, 0);

        rigRef.current = rig;
        setModelLoading(false);
      })
      .catch(() => {
        if (!cancelled) setModelLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeWeapon?.id, rendererReady]);

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeWeapon) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      lastX: e.clientX,
    };
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.lastX;
    drag.lastX = e.clientX;
    rotRef.current.targetYaw += dx * 0.013;
  };

  const handleViewportPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.pointerId === e.pointerId) {
      dragRef.current.active = false;
      dragRef.current.pointerId = -1;
    }
  };

  return (
    <div
      className="ore-modal-backdrop fixed inset-0 z-40 flex flex-col overflow-hidden bg-[#16181c] select-none"
      style={{ gap: `${px(12, 6)}px`, padding: `${px(16, 6)}px` }}
      role="dialog"
      aria-modal="true"
      aria-label="Stash"
    >
      {/* Top section: Col 1 = vertical #GUN NAME + STATS panel, Cols 2-5 = rotatable #3D GUN MODEL */}
      <div
        className="grid min-h-0 flex-1 grid-cols-5"
        style={{ gap: `${px(12, 6)}px` }}
      >
        {/* Left tall STATS box — aligned 1:1 with the first category column below */}
        <div
          className="ore-panel col-span-1 flex min-h-0 flex-col overflow-hidden"
          style={{
            padding: `${px(12, 6)}px ${px(12, 6)}px`,
            borderWidth: `${scaledBorder}px`,
          }}
        >
          <h2
            className="font-mc-ten shrink-0 text-center leading-tight tracking-wider text-white uppercase [text-shadow:0_2px_0_#141516]"
            style={{ fontSize: `${px(20, 10)}px` }}
          >
            {activeWeapon ? activeWeapon.name : activeCategory.label}
          </h2>

          <div
            className="font-mc-ten shrink-0 leading-none tracking-wider text-white uppercase [text-shadow:0_1px_0_#141516]"
            style={{ marginTop: `${px(12, 6)}px`, fontSize: `${px(16, 8.5)}px` }}
          >
            STATS
          </div>

          <div
            className="ore-scroll flex min-h-0 flex-1 flex-col overflow-y-auto pr-0.5"
            style={{ marginTop: `${px(10, 6)}px`, gap: `${px(12, 6)}px` }}
          >
            {statBars.map((stat) => (
              <div
                key={stat.key}
                className="flex shrink-0 flex-col"
                style={{ gap: `${px(4, 2)}px` }}
              >
                <div
                  className="flex flex-wrap items-baseline justify-between gap-x-1 leading-none"
                  style={{ fontSize: `${px(11, 7)}px` }}
                >
                  <span className="font-mc-ten whitespace-nowrap text-[#b9c0c7] uppercase">
                    {stat.label}
                  </span>
                  <span className="font-mc-ten shrink-0 whitespace-nowrap text-white tabular-nums">
                    {stat.valueText}
                  </span>
                </div>
                <div
                  className="w-full overflow-hidden bg-[#1a1b1e]"
                  style={{ height: `${px(5, 3)}px` }}
                >
                  <div
                    className="h-full bg-[#e6edf5] transition-[width] duration-200"
                    style={{ width: `${stat.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right open area: interactive rotatable 3D gun model */}
        <div
          onPointerDown={handleViewportPointerDown}
          onPointerMove={handleViewportPointerMove}
          onPointerUp={handleViewportPointerEnd}
          onPointerCancel={handleViewportPointerEnd}
          className={`relative col-span-4 min-h-0 touch-none overflow-hidden ${
            activeWeapon ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          <div ref={viewportRef} className="absolute inset-0 h-full w-full" />

          {/* Minimal unobtrusive close button anchored top-right */}
          <button
            type="button"
            aria-label="Close Stash"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => {
              soundEngine.playClick();
              onClose();
            }}
            className="ore-btn-stone absolute top-0 right-0 z-10 flex cursor-pointer items-center justify-center"
            style={{ width: `${px(36, 26)}px`, height: `${px(36, 26)}px` }}
          >
            <X style={{ width: `${px(16, 12)}px`, height: `${px(16, 12)}px` }} />
          </button>

          {!activeWeapon && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#16181c] px-2 text-center">
              <span
                className="font-mc-ten leading-tight tracking-widest text-[#7a828c] uppercase"
                style={{ fontSize: `${px(16, 10)}px` }}
              >
                NO {activeCategory.label} AVAILABLE
              </span>
            </div>
          )}

          {activeWeapon && (modelLoading || !rendererReady) && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#16181c]">
              <span
                className="font-mc-ten tracking-widest text-[#9ea4ab] uppercase"
                style={{ fontSize: `${px(12, 9)}px` }}
              >
                Loading
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom section: category header tabs on top (horizontally scrollable), and 5 weapon card slots below */}
      <div className="flex shrink-0 flex-col" style={{ gap: `${px(6, 4)}px` }}>
        {/* Category tab headers (horizontally scrollable) */}
        <div
          className="ore-scroll flex flex-nowrap overflow-x-auto overflow-y-hidden pb-1 snap-x touch-pan-x"
          style={{ gap: `${px(12, 6)}px` }}
        >
          {STASH_CATEGORIES.map((cat) => {
            const isTabActive = cat.id === selectedCategory;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={isTabActive}
                onClick={() => handleSelectCategory(cat.id)}
                className={`font-mc-ten flex shrink-0 flex-1 snap-start cursor-pointer items-center justify-center whitespace-nowrap leading-none tracking-wider uppercase transition-colors ${
                  isTabActive
                    ? 'border-[#63c241] bg-[#2a5c1d] text-white'
                    : 'border-[#1e1e1f] bg-[#313233] text-[#e5e9ee] hover:bg-[#3d3e40]'
                }`}
                style={{
                  height: `${px(36, 24)}px`,
                  minWidth: `${px(152, 76)}px`,
                  borderWidth: `${scaledBorder}px`,
                  paddingInline: `${px(16, 10)}px`,
                  fontSize: `${px(14, 8.5)}px`,
                }}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Filtered weapon cards strictly for the selected category */}
        <div className="grid grid-cols-5" style={{ gap: `${px(12, 6)}px` }}>
          {Array.from({ length: STASH_SLOT_COUNT }).map((_, slotIdx) => {
            const weapon = categoryWeapons[slotIdx] ?? null;
            const isSelectedWeapon = Boolean(weapon && activeWeapon && weapon.id === activeWeapon.id);
            const cardStyle: React.CSSProperties = {
              height: `${px(138, 66)}px`,
              borderWidth: `${scaledBorder}px`,
              padding: `${px(10, 4)}px ${px(12, 4)}px`,
            };

            if (!weapon) {
              return (
                <div
                  key={`empty-${selectedCategory}-${slotIdx}`}
                  aria-hidden="true"
                  className="flex w-full flex-col items-center justify-center border-[#1e1e1f] bg-[#1e1f22]/75"
                  style={cardStyle}
                >
                  <span
                    className="font-mc-ten leading-none tracking-wider text-[#4f5660] uppercase"
                    style={{ fontSize: `${px(10, 7.5)}px` }}
                  >
                    EMPTY
                  </span>
                </div>
              );
            }
            return (
              <button
                key={weapon.id}
                type="button"
                aria-pressed={isSelectedWeapon}
                onClick={() => {
                  soundEngine.playClick();
                  setSelectedWeaponId(weapon.id);
                }}
                className={`flex w-full cursor-pointer flex-col items-center justify-center overflow-hidden transition-colors ${
                  isSelectedWeapon
                    ? 'border-[#63c241] bg-[#262b26]'
                    : 'border-[#1e1e1f] bg-[#252628] hover:bg-[#2f3033]'
                }`}
                style={{ ...cardStyle, gap: `${px(4, 2)}px` }}
              >
                <span
                  className="font-mc-ten shrink-0 whitespace-nowrap leading-none tracking-wide text-white uppercase [text-shadow:0_1px_0_#141516]"
                  style={{ fontSize: `${px(14, 8.5)}px` }}
                >
                  {weapon.name}
                </span>

                <WeaponIcon3D
                  weaponId={weapon.id}
                  alt={weapon.name}
                  className="min-h-0 flex-1 w-full object-contain drop-shadow-[0_3px_4px_rgba(0,0,0,0.65)]"
                  style={{ maxHeight: `${px(92, 42)}px` }}
                />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
