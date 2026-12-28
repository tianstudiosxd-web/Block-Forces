import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Archive,
  Mail,
  Play,
  Settings,
  Shirt,
  User,
  X,
} from 'lucide-react';
import type {
  GameModeId,
  GameSettings,
  LoadoutConfig,
  PlayerAccount,
  WardrobeConfig,
} from '../../types/blockForce';
import { createBunkerWarehouseLobby } from '../../lib/world/bunkerWarehouseLobby';
import {
  type OperatorCharacterRig,
  applyStudioEnvironment,
  createOperatorCharacter,
  createStudioRenderer,
  detectSoftwareWebGL,
  scheduleNextFrame,
} from '../../lib/world/blockForceScene';
import { preloadWeaponAssets } from '../../lib/models/bedrockModel';
import {
  ARMOR_HELMETS,
  ARMOR_VESTS,
  preloadAllArmorAssets,
} from '../../lib/models/armorModel';
import { renderArmorThumbnail } from '../../lib/ui/armorThumbnail';
import { renderSkinThumbnail } from '../../lib/ui/characterThumbnail';
import { preloadSkinImages } from '../../lib/models/minecraftHumanoid';
import { renderWeaponThumbnail } from '../../lib/ui/weaponThumbnail';
import { SKINS, xpRequiredForLevel } from '../../lib/core/blockForceStore';
import { soundEngine } from '../../lib/core/soundEngine';
import { useViewportSize } from '../../lib/core/touchHud';
import {
  LoadoutModal,
  MailModal,
  ModeSelectModal,
  ProfileModal,
  SettingsModal,
  WardrobeModal,
} from '../modals/BlockForceModals';

import { StashModal } from '../modals/StashModal';

type ActiveModal = null | 'modes' | 'loadout' | 'wardrobe' | 'stash' | 'mail' | 'settings' | 'profile';

const BLOCK_COIN_PALETTE: Record<string, string> = {
  o: '#3d1f02', // crisp outer dark-brown border
  h: '#fff4a8', // bright top-left rim highlight
  r: '#ffcf33', // mid gold rim
  s: '#c9780a', // shaded amber rim
  d: '#995204', // deep bottom-right rim bevel
  g: '#ffe878', // bright inner face highlight
  f: '#ffd02e', // core gold coin face
  e: '#d98e0e', // inner recess shade
  B: '#4d2500', // bold centered "B" glyph
};

const BLOCK_COIN_ROWS = [
  '.....oooooo.....',
  '...oohhhhrroo...',
  '..ohhrrrrrrsso..',
  '.ohrggggggggeso.',
  '.ohrfBBBBBffeso.',
  'ohrgfBBffBBfesdo',
  'ohrgfBBffBBfesdo',
  'ohrgfBBBBBffesdo',
  'ohrgfBBffBBfesdo',
  'ohrgfBBffBBfesdo',
  'ohrgfBBBBBffesdo',
  '.orfffffffffedo.',
  '.osreeeeeeeeedo.',
  '..ossddddddddo..',
  '...ooddddddoo...',
  '.....oooooo.....',
];

/** Pixel-art circular Minecraft Minecoin-style gold coin with a centered "B". */
function BlockCoinIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
    >
      {BLOCK_COIN_ROWS.map((row, y) =>
        row.split('').map((key, x) => {
          const fill = BLOCK_COIN_PALETTE[key];
          if (!fill) return null;
          return <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={fill} />;
        }),
      )}
    </svg>
  );
}

interface BlockForceMenuProps {
  account: PlayerAccount;
  onUpdateLoadout: (loadout: LoadoutConfig) => void;
  onUpdateWardrobe: (wardrobe: WardrobeConfig) => void;
  onUpdateSettings: (settings: GameSettings) => void;
  onRename: (newName: string) => void;
  onMarkMailRead: (id: string) => void;
  onClaimMail: (id: string) => void;
  onClaimAllMails: () => void;
  onDeleteReadMails: () => void;
  onLaunchMode: (mode: GameModeId) => void;
  onCancelQueue?: () => void;
  matchFound?: boolean;
  onReplayIntro: () => void;
  onResetAccount: () => void;
}

export function BlockForceMenu({
  account,
  onUpdateLoadout,
  onUpdateWardrobe,
  onUpdateSettings,
  onRename,
  onMarkMailRead,
  onClaimMail,
  onClaimAllMails,
  onDeleteReadMails,
  onLaunchMode,
  onCancelQueue,
  matchFound = false,
  onReplayIntro,
  onResetAccount,
}: BlockForceMenuProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const heroRigRef = useRef<OperatorCharacterRig | null>(null);
  const heroYawRef = useRef(Math.PI + 0.32);
  const dragRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 });

  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [selectedMode, setSelectedMode] = useState<GameModeId | null>(null);
  const [isQueueing, setIsQueueing] = useState(false);
  const [queueSeconds, setQueueSeconds] = useState(0);
  const skipInitialHeroSwapRef = useRef(true);
  const pauseLobbyLoopRef = useRef(false);

  const viewport = useViewportSize();
  const menuScale = Math.min(1, Math.min(viewport.width / 1100, viewport.height / 660));
  const scaleTransform = menuScale < 0.999 ? `scale(${menuScale})` : undefined;

  const isSearching = Boolean(isQueueing);
  pauseLobbyLoopRef.current = activeModal !== null || matchFound;

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    if (isSearching) {
      if (!matchFound) {
        timer = setInterval(() => {
          setQueueSeconds((s) => s + 1);
        }, 1000);
      }
    } else {
      setQueueSeconds(0);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isSearching, matchFound]);

  const handleMainPlay = () => {
    soundEngine.unlock();
    soundEngine.playClick();
    if (isSearching) {
      if (matchFound) return;
      setIsQueueing(false);
      onCancelQueue?.();
      return;
    }
    if (!selectedMode || selectedMode === 'skirmish') {
      openModal('modes');
      return;
    }
    setIsQueueing(true);
    onLaunchMode(selectedMode);
  };

  const unreadCount = account.mails.filter((m) => !m.read || (m.reward && !m.claimed)).length;
  const neededXp = xpRequiredForLevel(account.level);
  const xpPct = Math.min(100, Math.round((account.xp / neededXp) * 100));

  // Mount live 3D underground bunker warehouse + animated hero once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createStudioRenderer(container, isSoftwareGl, account.settings.graphics);
    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const bunkerBackdrop = new THREE.Color('#0d1016');
    scene.background = bunkerBackdrop;
    scene.fog = new THREE.Fog(bunkerBackdrop, 11, 32);
    const envTex = applyStudioEnvironment(
      renderer,
      scene,
      isSoftwareGl || account.settings.graphics === 'performance',
    );
    scene.environmentIntensity = envTex ? 0.45 : 0.72;

    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.2,
      80,
    );

    const hemi = new THREE.HemisphereLight('#8cb4db', '#29231d', 0.68);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#e8f1ff', 1.85);
    keyLight.position.set(3.2, 8.2, 5.8);
    keyLight.castShadow = !isSoftwareGl && account.settings.graphics !== 'performance';
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -12;
    keyLight.shadow.camera.right = 12;
    keyLight.shadow.camera.top = 12;
    keyLight.shadow.camera.bottom = -12;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 28;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.022;
    scene.add(keyLight);

    const frontFill = new THREE.DirectionalLight('#9ac7ff', 0.55);
    frontFill.position.set(-4.5, 3.0, 6.2);
    scene.add(frontFill);

    // Warm overhead bunker cage lights + blast-door rim light separating hero & back-slung weapon
    const centerRimLight = new THREE.PointLight('#ffb14d', 28, 22, 1.5);
    centerRimLight.position.set(0, 5.2, -5.5);
    scene.add(centerRimLight);

    const leftBayLight = new THREE.PointLight('#ffbe66', 16, 16, 1.6);
    leftBayLight.position.set(-6.8, 6.2, -4.5);
    scene.add(leftBayLight);

    const rightBayLight = new THREE.PointLight('#ffbe66', 16, 16, 1.6);
    rightBayLight.position.set(6.8, 6.2, -4.5);
    scene.add(rightBayLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const bunkerLobby = createBunkerWarehouseLobby(maxAniso, {
      isMobile: window.innerWidth < 900,
      allowShadows: !isSoftwareGl && account.settings.graphics !== 'performance',
    });
    scene.add(bunkerLobby.group);

    preloadSkinImages(SKINS);

    // Build initial hero operator standing directly on the bunker warehouse floor (y = 0)
    const initialHero = createOperatorCharacter(account.wardrobe, account.loadout.primary, {
      armor: account.loadout.armor,
      helmet: account.loadout.helmet,
    });
    initialHero.root.position.set(0, 0, 0);
    initialHero.root.rotation.y = heroYawRef.current;
    scene.add(initialHero.root);
    heroRigRef.current = initialHero;

    let cachedW = container.clientWidth || window.innerWidth;
    let cachedH = container.clientHeight || window.innerHeight;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = keyLight.castShadow;

    const onResize = () => {
      cachedW = container.clientWidth || window.innerWidth;
      cachedH = container.clientHeight || window.innerHeight;
      camera.aspect = cachedW / Math.max(1, cachedH);
      camera.updateProjectionMatrix();
      renderer.setSize(cachedW, cachedH);
    };
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let elapsed = 0;
    let frameCount = 0;
    let disposed = false;
    let timerId = 0;
    let isTimeout = false;

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);

      if (pauseLobbyLoopRef.current) {
        timerId = window.setTimeout(tick, 120);
        isTimeout = true;
        return;
      }
      elapsed += dt;

      const aspect = camera.aspect;
      const dist = aspect < 0.85 ? 6.4 : aspect < 1.15 ? 6.0 : 4.95;
      camera.position.set(
        Math.sin(elapsed * 0.22) * 0.36,
        1.31 + Math.sin(elapsed * 0.35) * 0.07,
        dist,
      );
      camera.lookAt(0, 1.03, 0);
      camera.updateMatrixWorld();

      if (heroRigRef.current) {
        if (!dragRef.current.active) {
          heroYawRef.current = THREE.MathUtils.damp(
            heroYawRef.current,
            Math.PI - 0.14 + Math.sin(elapsed * 0.38) * 0.05,
            1.6,
            dt,
          );
        }
        heroRigRef.current.root.rotation.y = heroYawRef.current;
        heroRigRef.current.update(elapsed, 0, 0, camera.position);
      }

      bunkerLobby.update(elapsed);
      if (keyLight.castShadow && (dragRef.current.active || (frameCount & 1) === 0)) {
        renderer.shadowMap.needsUpdate = true;
      }
      frameCount += 1;
      renderer.render(scene, camera);

      scheduleNextFrame(renderer, isSoftwareGl, tick, (id, t) => {
        timerId = id;
        isTimeout = t;
      });
    };

    scheduleNextFrame(renderer, isSoftwareGl, tick, (id, t) => {
      timerId = id;
      isTimeout = t;
    });

    return () => {
      disposed = true;
      if (isTimeout) clearTimeout(timerId);
      else cancelAnimationFrame(timerId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      if (heroRigRef.current) {
        heroRigRef.current.dispose();
        heroRigRef.current = null;
      }
      bunkerLobby.dispose();
      envTex?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap live 3D operator on the next frame when Wardrobe or Loadout changes (skip duplicate build on first mount)
  useEffect(() => {
    if (skipInitialHeroSwapRef.current) {
      skipInitialHeroSwapRef.current = false;
      return;
    }
    const rafId = window.requestAnimationFrame(() => {
      const scene = sceneRef.current;
      if (!scene) return;
      if (heroRigRef.current) {
        scene.remove(heroRigRef.current.root);
        heroRigRef.current.dispose();
      }
      const nextHero = createOperatorCharacter(account.wardrobe, account.loadout.primary, {
        armor: account.loadout.armor,
        helmet: account.loadout.helmet,
      });
      nextHero.root.position.set(0, 0, 0);
      nextHero.root.rotation.y = heroYawRef.current;
      scene.add(nextHero.root);
      heroRigRef.current = nextHero;
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [account.wardrobe, account.loadout.primary, account.loadout.armor, account.loadout.helmet]);

  // Preload equipped weapon rig + armor assets + audio silently while in lobby so entering a match is instant
  useEffect(() => {
    const id = window.setTimeout(() => {
      preloadWeaponAssets(account.loadout.primary);
      preloadAllArmorAssets();
      soundEngine.preloadWeaponSounds(account.loadout.primary);
    }, 180);
    return () => clearTimeout(id);
  }, [account.loadout.primary]);

  // Warm up Wardrobe & Loadout 3D thumbnails one-by-one during idle time so opening modals never stalls
  useEffect(() => {
    let cancelled = false;
    let step = 0;
    const tasks: Array<() => void> = [];
    for (const skin of SKINS) {
      tasks.push(() => {
        renderSkinThumbnail(skin.id);
      });
    }
    for (const vest of ARMOR_VESTS) {
      if (vest.id !== 'none') {
        tasks.push(() => {
          void renderArmorThumbnail('armor', vest.id);
        });
      }
    }
    for (const helm of ARMOR_HELMETS) {
      if (helm.id !== 'none') {
        tasks.push(() => {
          void renderArmorThumbnail('helmet', helm.id);
        });
      }
    }
    tasks.push(() => {
      void renderWeaponThumbnail('ak47');
    });
    tasks.push(() => {
      void renderWeaponThumbnail('awp');
    });
    tasks.push(() => {
      void renderWeaponThumbnail('m870');
    });
    let timer = 0;
    let idleId = 0;
    const idleWin = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const scheduleIdle = (fn: () => void) => {
      if (typeof idleWin.requestIdleCallback === 'function') {
        idleId = idleWin.requestIdleCallback(fn, { timeout: 600 });
      } else {
        timer = window.setTimeout(fn, 180);
      }
    };
    const runNext = () => {
      if (cancelled || step >= tasks.length) return;
      if (!pauseLobbyLoopRef.current) {
        tasks[step++]();
      }
      timer = window.setTimeout(() => scheduleIdle(runNext), 120);
    };
    timer = window.setTimeout(() => scheduleIdle(runNext), 550);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (idleId && typeof idleWin.cancelIdleCallback === 'function') {
        idleWin.cancelIdleCallback(idleId);
      }
    };
  }, [account.wardrobe.skin]);

  const openModal = (modal: ActiveModal) => {
    setActiveModal(modal);
    soundEngine.playClick();
    window.setTimeout(() => {
      soundEngine.unlock();
    }, 90);
  };

  const selectedModeLabel =
    selectedMode === 'skirmish'
      ? 'Skirmish Arena'
      : selectedMode === 'target_range'
        ? 'Target Range'
        : 'SELECT MODE';

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-[#0d1016] select-none"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button, [role="dialog"]')) return;
        dragRef.current = { active: true, lastX: e.clientX };
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active) return;
        const dx = e.clientX - dragRef.current.lastX;
        dragRef.current.lastX = e.clientX;
        heroYawRef.current += dx * 0.012;
      }}
      onPointerUp={() => {
        dragRef.current.active = false;
      }}
      onPointerLeave={() => {
        dragRef.current.active = false;
      }}
    >
      {/* Fullscreen Live 3D Arena + Operator Showcase */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Subtle top/bottom edge scrims so slanted Ore UI edges pop with crisp contrast */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/50 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/50 to-transparent"
      />

      {/* Centered floating BLOCK FORCE emblem + queue timer / MATCH FOUND directly below it */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-10 flex flex-col items-center pt-2.5"
        style={{ transform: scaleTransform, transformOrigin: 'top center' }}
      >
        <h1 className="font-mc-ten text-4xl leading-none tracking-[0.08em] text-white [text-shadow:0_4px_0_#1e1e1f,0_6px_0_rgba(0,0,0,0.45)]">
          BLOCK <span className="text-[#63c241]">FORCE</span>
        </h1>
        {matchFound ? (
          <div className="font-mc-ten mt-2 text-[28px] leading-none tracking-[0.12em] text-[#ffd24d] uppercase [text-shadow:0_3px_0_#141516,0_4px_10px_rgba(0,0,0,0.65)]">
            MATCH FOUND
          </div>
        ) : isSearching ? (
          <div className="font-mc-ten mt-2 text-[28px] leading-none font-bold tracking-[0.12em] text-white tabular-nums [text-shadow:0_3px_0_#141516,0_4px_10px_rgba(0,0,0,0.65)]">
            00:{queueSeconds < 10 ? '0' : ''}{queueSeconds}
          </div>
        ) : null}
      </div>

      {/* ────────── TOP-LEFT EDGE-DOCKED SLANTED CLUSTER: PLAYER STATS ────────── */}
      <div
        className="fixed top-0 left-0 z-20 flex max-w-[360px] items-stretch"
        style={{ transform: scaleTransform, transformOrigin: 'top left' }}
      >
        <button
          type="button"
          onClick={() => openModal('profile')}
          aria-label="Player Profile and Stats"
          className="ore-dock-panel ore-skew-left -ml-5 flex min-h-[52px] min-w-0 cursor-pointer items-center border-t-0 border-l-0 pl-9 pr-4 text-left transition-all hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <div className="ore-unskew-left flex min-w-0 items-center gap-2.5">
            <div className="ore-frame flex h-9 w-9 shrink-0 items-center justify-center bg-[#3c8527] text-white">
              <User className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mc-ten truncate text-sm leading-none tracking-wide text-white [text-shadow:0_2px_0_#141516]">
                  {account.name}
                </span>
                <span className="font-mc-ten shrink-0 text-xs leading-none text-[#ffd24d] tabular-nums [text-shadow:0_2px_0_#141516]">
                  LV.{account.level}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-2">
                <span className="font-mc-ten shrink-0 text-[10px] leading-none tracking-wider text-[#cfd4dc] tabular-nums">
                  ID {account.idNumber}
                </span>
                <div className="h-1.5 w-16 border border-[#1e1e1f] bg-[#1a1b1d]">
                  <div className="h-full bg-[#63c241]" style={{ width: `${xpPct}%` }} />
                </div>
              </div>
            </div>
          </div>
        </button>
      </div>

      {/* ────────── TOP-RIGHT EDGE-DOCKED RECTANGLE CLUSTER: COINS + MAIL + SETTINGS ────────── */}
      <div
        className="fixed top-0 right-0 z-20 flex items-stretch"
        style={{ transform: scaleTransform, transformOrigin: 'top right' }}
      >
        <div
          aria-label={`Coins: ${account.coins}`}
          className="flex h-10 shrink-0 items-center gap-1.5 pr-2.5"
        >
          <BlockCoinIcon className="h-5 w-5 shrink-0 drop-shadow-[0_1px_0_rgba(0,0,0,0.45)]" />
          <span className="font-mc-ten text-xs leading-none text-[#ffd24d] tabular-nums [text-shadow:0_1px_0_#141516,0_2px_4px_rgba(0,0,0,0.55)]">
            {account.coins.toLocaleString()}
          </span>
        </div>

        <button
          type="button"
          onClick={() => openModal('mail')}
          aria-label="System Mail Box"
          className="ore-dock-btn ore-dock-amber flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center border-t-0 p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <span className="relative flex items-center justify-center">
            <Mail className="h-3.5 w-3.5 shrink-0" />
            {unreadCount > 0 && (
              <span className="font-mc-ten absolute -top-2 -right-2 text-[9px] leading-none text-[#ffd24d] tabular-nums [text-shadow:0_1px_0_#1e1e1f]">
                {unreadCount}
              </span>
            )}
          </span>
        </button>

        <button
          type="button"
          onClick={() => openModal('settings')}
          aria-label="Settings"
          className="ore-dock-btn ore-dock-stone -ml-[4px] -mr-2.5 flex h-10 w-11 shrink-0 cursor-pointer items-center justify-center border-t-0 border-r-0 p-0 pl-1 pr-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <span className="flex items-center justify-center">
            <Settings className="h-3.5 w-3.5 shrink-0" />
          </span>
        </button>
      </div>

      {/* ────────── BOTTOM-RIGHT EDGE-DOCKED CLUSTER: LOADOUT + PLAY ────────── */}
      <div
        className="fixed right-0 bottom-0 z-20 flex flex-col items-end"
        style={{ transform: scaleTransform, transformOrigin: 'bottom right' }}
      >
        {/* Select Mode button showing strictly the selected mode name */}
        <button
          type="button"
          onClick={() => openModal('modes')}
          aria-label="Select Game Mode"
          className="ore-dock-panel -mb-[1px] flex min-h-[44px] w-full cursor-pointer items-center justify-center border-r-0 border-b-0 px-5 py-1.5 text-white shadow-[0_-2px_0_rgba(0,0,0,0.35)] transition-all hover:brightness-125 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <span
            className={`font-mc-ten truncate text-base tracking-wider uppercase [text-shadow:0_1px_0_#141516] ${
              !selectedMode ? 'animate-pulse font-bold text-[#ffd24d]' : 'text-white'
            }`}
          >
            {selectedModeLabel}
          </span>
        </button>

        {/* Bottom row: Backpack button + Play button sitting flush side-by-side with identical height */}
        <div className="flex w-full items-stretch">
          <button
            type="button"
            onClick={() => openModal('loadout')}
            aria-label="Loadout"
            className="ore-dock-btn ore-dock-stone flex h-[64px] w-[64px] shrink-0 cursor-pointer items-center justify-center border-b-0 p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <span className="flex h-10 w-10 items-center justify-center">
              <img
                src="/assets/aistudio/_Pngtree_stylized_pixelated_backpack_illustration_23716078_f769c741.png"
                alt="Loadout"
                draggable={false}
                className="pointer-events-none h-full w-full shrink-0 -translate-x-[1%] -translate-y-[5%] scale-[1.22] select-none object-contain drop-shadow-[0_1px_0_rgba(0,0,0,0.45)]"
              />
            </span>
          </button>

          <button
            type="button"
            onClick={handleMainPlay}
            aria-label={isSearching ? 'Cancel Match' : 'Play Game'}
            className={`ore-dock-btn ${
              isSearching ? 'ore-dock-amber' : 'ore-dock-green'
            } -ml-[4px] flex h-[64px] min-w-[230px] flex-1 cursor-pointer items-center justify-center border-r-0 border-b-0 px-8 focus:outline-none focus-visible:ring-2 focus-visible:ring-white`}
          >
            <span className="flex items-center gap-2.5">
              {isSearching ? (
                <>
                  <X className="h-6 w-6 shrink-0" />
                  <span className="font-mc-ten text-2xl tracking-[0.08em] uppercase">
                    Cancel
                  </span>
                </>
              ) : (
                <>
                  <Play className="h-6 w-6 shrink-0 fill-current" />
                  <span className="font-mc-ten text-2xl tracking-[0.08em] uppercase">
                    Play
                  </span>
                </>
              )}
            </span>
          </button>
        </div>
      </div>

      {/* ────────── BOTTOM-LEFT EDGE-DOCKED SLANTED BUTTONS: WARDROBE + STASH ────────── */}
      <div
        className="fixed bottom-0 left-0 z-20 flex items-end"
        style={{ transform: scaleTransform, transformOrigin: 'bottom left' }}
      >
        <button
          type="button"
          onClick={() => openModal('wardrobe')}
          aria-label="Wardrobe"
          className="ore-dock-btn ore-dock-blue ore-skew-right -ml-5 flex min-h-[56px] cursor-pointer items-center justify-center border-b-0 border-l-0 pl-8 pr-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <span className="ore-unskew-right flex items-center gap-1.5">
            <Shirt className="h-4 w-4 shrink-0" />
            <span className="font-mc-ten text-base tracking-wider uppercase">
              Wardrobe
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => openModal('stash')}
          aria-label="Stash"
          className="ore-dock-btn ore-dock-amber ore-skew-right -ml-[4px] flex min-h-[56px] cursor-pointer items-center justify-center border-b-0 px-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <span className="ore-unskew-right flex items-center gap-1.5">
            <Archive className="h-4 w-4 shrink-0" />
            <span className="font-mc-ten text-base tracking-wider uppercase">
              Stash
            </span>
          </span>
        </button>
      </div>

      {/* ────────── MODALS ────────── */}
      {activeModal === 'modes' && (
        <ModeSelectModal
          selectedMode={selectedMode}
          selectedMap={account.settings.selectedMap ?? 'flat_world'}
          onSelectMode={(mode) => {
            if (mode === 'skirmish') return;
            setSelectedMode(mode);
          }}
          onSelectMap={(mapId) => {
            onUpdateSettings({ ...account.settings, selectedMap: mapId });
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'loadout' && (
        <LoadoutModal
          loadout={account.loadout}
          onChange={onUpdateLoadout}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'wardrobe' && (
        <WardrobeModal
          wardrobe={account.wardrobe}
          onChange={onUpdateWardrobe}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'stash' && (
        <StashModal
          initialWeaponId={account.loadout.primary}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'mail' && (
        <MailModal
          mails={account.mails}
          onMarkRead={onMarkMailRead}
          onClaim={onClaimMail}
          onClaimAll={onClaimAllMails}
          onDeleteRead={onDeleteReadMails}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'settings' && (
        <SettingsModal
          settings={account.settings}
          onChange={onUpdateSettings}
          onReplayIntro={() => {
            setActiveModal(null);
            onReplayIntro();
          }}
          onResetAccount={() => {
            setActiveModal(null);
            onResetAccount();
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'profile' && (
        <ProfileModal
          account={account}
          onRename={onRename}
          onClose={() => setActiveModal(null)}
        />
      )}
    </div>
  );
}
