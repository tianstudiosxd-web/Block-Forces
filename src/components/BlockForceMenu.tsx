import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Backpack,
  Mail,
  Play,
  Settings,
  Shirt,
  User,
} from 'lucide-react';
import type {
  GameModeId,
  GameSettings,
  LoadoutConfig,
  PlayerAccount,
  WardrobeConfig,
} from '../types/blockForce';
import { createMinecraftEnvironment } from '../lib/environment';
import {
  type OperatorCharacterRig,
  applyStudioEnvironment,
  createBlockForceArena,
  createOperatorCharacter,
  createStudioRenderer,
  detectSoftwareWebGL,
  scheduleNextFrame,
} from '../lib/blockForceScene';
import { xpRequiredForLevel } from '../lib/blockForceStore';
import { soundEngine } from '../lib/soundEngine';
import {
  LoadoutModal,
  MailModal,
  ModeSelectModal,
  ProfileModal,
  SettingsModal,
  WardrobeModal,
} from './BlockForceModals';

type ActiveModal = null | 'modes' | 'loadout' | 'wardrobe' | 'mail' | 'settings' | 'profile';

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
  onReplayIntro,
  onResetAccount,
}: BlockForceMenuProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const heroRigRef = useRef<OperatorCharacterRig | null>(null);
  const heroYawRef = useRef(Math.PI + 0.32);
  const dragRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 });

  const [activeModal, setActiveModal] = useState<ActiveModal>(null);

  const unreadCount = account.mails.filter((m) => !m.read || (m.reward && !m.claimed)).length;
  const neededXp = xpRequiredForLevel(account.level);
  const xpPct = Math.min(100, Math.round((account.xp / neededXp) * 100));

  // Mount live 3D Minecraft island + bastion + animated hero once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createStudioRenderer(container, isSoftwareGl, account.settings.graphics);
    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const horizon = new THREE.Color('#a4cef5');
    scene.fog = new THREE.Fog(horizon, 60, 195);
    const envTex = applyStudioEnvironment(renderer, scene);

    const camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.2,
      460,
    );

    const sunDir = new THREE.Vector3(0.48, 0.44, 0.76).normalize();
    const hemi = new THREE.HemisphereLight('#c4e2ff', '#4b5f3d', 0.96);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff2d1', 2.25);
    sun.position.copy(sunDir).multiplyScalar(36);
    sun.castShadow = !isSoftwareGl && account.settings.graphics !== 'performance';
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -22;
    sun.shadow.camera.right = 22;
    sun.shadow.camera.top = 22;
    sun.shadow.camera.bottom = -22;
    scene.add(sun);

    const rim = new THREE.DirectionalLight('#8bc5ff', 0.85);
    rim.position.set(-14, 10, -14);
    scene.add(rim);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const env = createMinecraftEnvironment(24, maxAniso, sunDir, {
      horizonColor: horizon,
      fogNear: 60,
      fogFar: 195,
      isMobile: window.innerWidth < 900,
    });
    scene.add(env.group);

    const arena = createBlockForceArena(maxAniso);
    scene.add(arena.group);

    // Build initial hero operator on top of central citadel dais (y = 0.95)
    const initialHero = createOperatorCharacter(account.wardrobe, account.loadout.primary);
    initialHero.root.position.set(0, 0.95, 0);
    initialHero.root.rotation.y = heroYawRef.current;
    scene.add(initialHero.root);
    heroRigRef.current = initialHero;

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let elapsed = 0;
    let disposed = false;
    let timerId = 0;
    let isTimeout = false;

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      elapsed += dt;

      // Heroic low-angle camera framing soldier and towering upward AK-47
      const aspect = camera.aspect;
      const dist = aspect < 1.1 ? 6.4 : 4.95;
      camera.position.set(
        Math.sin(elapsed * 0.22) * 0.36,
        2.26 + Math.sin(elapsed * 0.35) * 0.07,
        dist,
      );
      camera.lookAt(0, 1.98, 0);

      if (heroRigRef.current) {
        // Gentle idle turn back if not dragged
        if (!dragRef.current.active) {
          heroYawRef.current = THREE.MathUtils.damp(
            heroYawRef.current,
            Math.PI - 0.14 + Math.sin(elapsed * 0.38) * 0.05,
            1.6,
            dt,
          );
        }
        heroRigRef.current.root.rotation.y = heroYawRef.current;
        heroRigRef.current.update(elapsed, 0, 0);
      }

      env.update(elapsed, camera, false);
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
      if (heroRigRef.current) {
        heroRigRef.current.dispose();
        heroRigRef.current = null;
      }
      env.dispose();
      arena.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap live 3D operator instantly when Wardrobe or Loadout changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (heroRigRef.current) {
      scene.remove(heroRigRef.current.root);
      heroRigRef.current.dispose();
    }
    const nextHero = createOperatorCharacter(account.wardrobe, account.loadout.primary);
    nextHero.root.position.set(0, 0.95, 0);
    nextHero.root.rotation.y = heroYawRef.current;
    scene.add(nextHero.root);
    heroRigRef.current = nextHero;
  }, [account.wardrobe, account.loadout.primary]);

  const openModal = (modal: ActiveModal) => {
    soundEngine.unlock();
    soundEngine.playClick();
    setActiveModal(modal);
  };

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-[#5c94d6] select-none"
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
        className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/45 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/50 to-transparent"
      />

      {/* Centered floating BLOCK FORCE emblem high above operator head (never blocking hero) */}
      <div className="pointer-events-none fixed inset-x-0 top-2.5 z-10 hidden justify-center md:flex">
        <div className="text-center">
          <h1 className="font-mc-ten text-3xl leading-none tracking-[0.08em] text-white [text-shadow:0_4px_0_#1e1e1f,0_6px_0_rgba(0,0,0,0.45)] lg:text-4xl">
            BLOCK <span className="text-[#63c241]">FORCE</span>
          </h1>
        </div>
      </div>

      {/* ────────── TOP-LEFT EDGE-DOCKED SLANTED CLUSTER: PLAYER STATS + MAIL ────────── */}
      <div className="fixed top-0 left-0 z-20 flex max-w-[56vw] items-stretch sm:max-w-[48vw]">
        {/* Player Stats panel anchored flush to top-left corner */}
        <button
          type="button"
          onClick={() => openModal('profile')}
          aria-label="Player Profile and Stats"
          className="ore-dock-panel ore-skew-left -ml-5 flex min-h-[44px] min-w-0 cursor-pointer items-center border-t-0 border-l-0 pl-7 pr-3 text-left transition-all hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-white sm:min-h-[52px] sm:pl-9 sm:pr-4"
        >
          <div className="ore-unskew-left flex min-w-0 items-center gap-1.5 sm:gap-2.5">
            <div className="ore-frame hidden h-7 w-7 shrink-0 items-center justify-center bg-[#3c8527] text-white sm:flex sm:h-9 sm:w-9">
              <User className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-mc-ten truncate text-[11px] leading-none tracking-wide text-white [text-shadow:0_2px_0_#141516] sm:text-sm">
                  {account.name}
                </span>
                <span className="font-mc-ten shrink-0 text-[10px] leading-none text-[#ffd24d] tabular-nums [text-shadow:0_2px_0_#141516] sm:text-xs">
                  LV.{account.level}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-1.5">
                <span className="font-mc-ten shrink-0 text-[9px] leading-none tracking-wider text-[#cfd4dc] tabular-nums sm:text-[10px]">
                  ID {account.idNumber}
                </span>
                <div className="hidden h-1.5 w-16 border border-[#1e1e1f] bg-[#1a1b1d] sm:block">
                  <div className="h-full bg-[#63c241]" style={{ width: `${xpPct}%` }} />
                </div>
              </div>
            </div>
          </div>
        </button>
      </div>

      {/* ────────── TOP-RIGHT EDGE-DOCKED RECTANGLE CLUSTER: COINS + MAIL + SETTINGS ────────── */}
      <div className="fixed top-0 right-0 z-20 flex items-stretch">
        {/* Coin balance readout (no background, Minecoin-style "B" coin) */}
        <div
          aria-label={`Coins: ${account.coins}`}
          className="flex h-8 shrink-0 items-center gap-1 pr-2 sm:h-10 sm:gap-1.5 sm:pr-2.5"
        >
          <BlockCoinIcon className="h-[18px] w-[18px] shrink-0 drop-shadow-[0_1px_0_rgba(0,0,0,0.45)] sm:h-5 sm:w-5" />
          <span className="font-mc-ten text-[11px] leading-none text-[#ffd24d] tabular-nums [text-shadow:0_1px_0_#141516,0_2px_4px_rgba(0,0,0,0.55)] sm:text-xs">
            {account.coins.toLocaleString()}
          </span>
        </div>

        {/* Mail Box square icon button */}
        <button
          type="button"
          onClick={() => openModal('mail')}
          aria-label="System Mail Box"
          className="ore-dock-btn ore-dock-amber flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center border-t-0 p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white sm:h-10 sm:w-10"
        >
          <span className="relative flex items-center justify-center">
            <Mail className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
            {unreadCount > 0 && (
              <span className="font-mc-ten absolute -top-2 -right-2 text-[9px] leading-none text-[#ffd24d] tabular-nums [text-shadow:0_1px_0_#1e1e1f] sm:text-[10px]">
                {unreadCount}
              </span>
            )}
          </span>
        </button>

        {/* Settings square icon button */}
        <button
          type="button"
          onClick={() => openModal('settings')}
          aria-label="Settings"
          className="ore-dock-btn ore-dock-stone -ml-[3px] -mr-2.5 flex h-8 w-9 shrink-0 cursor-pointer items-center justify-center border-t-0 border-r-0 p-0 pl-0.5 pr-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-white sm:h-10 sm:w-11 sm:pl-1 sm:pr-3"
        >
          <span className="flex items-center justify-center">
            <Settings className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
          </span>
        </button>
      </div>

      {/* ────────── BOTTOM-RIGHT EDGE-DOCKED CLUSTER: LOADOUT + PLAY ────────── */}
      <div className="fixed right-0 bottom-0 z-20 flex items-end">
        {/* Loadout square icon button (Backpack) */}
        <button
          type="button"
          onClick={() => openModal('loadout')}
          aria-label="Loadout"
          className="ore-dock-btn ore-dock-stone flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center border-b-0 p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white sm:h-14 sm:w-14"
        >
          <span className="flex items-center justify-center">
            <Backpack className="h-5 w-5 shrink-0 sm:h-6 sm:w-6" />
          </span>
        </button>

        {/* Primary Emerald Ore UI PLAY button anchored flush to bottom-right screen edge */}
        <button
          type="button"
          onClick={() => openModal('modes')}
          aria-label="Play Game"
          className="ore-dock-btn ore-dock-green -ml-[3px] -mr-6 flex min-h-[52px] cursor-pointer items-center justify-center border-r-0 border-b-0 pl-6 pr-11 focus:outline-none focus-visible:ring-2 focus-visible:ring-white sm:min-h-[66px] sm:pl-8 sm:pr-14"
        >
          <span className="flex items-center gap-2 sm:gap-2.5">
            <Play className="h-5 w-5 shrink-0 fill-current sm:h-6 sm:w-6" />
            <span className="font-mc-ten text-xl tracking-[0.08em] uppercase sm:text-2xl">
              Play
            </span>
          </span>
        </button>
      </div>

      {/* ────────── BOTTOM-LEFT EDGE-DOCKED SLANTED BUTTON: WARDROBE ────────── */}
      <div className="fixed bottom-0 left-0 z-20 flex items-end">
        <button
          type="button"
          onClick={() => openModal('wardrobe')}
          aria-label="Wardrobe"
          className="ore-dock-btn ore-dock-blue ore-skew-right -ml-5 flex min-h-[46px] cursor-pointer items-center justify-center border-b-0 border-l-0 pl-6 pr-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-white sm:min-h-[56px] sm:pl-8 sm:pr-5"
        >
          <span className="ore-unskew-right flex items-center gap-1.5">
            <Shirt className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span className="font-mc-ten text-xs tracking-wider uppercase sm:text-base">
              Wardrobe
            </span>
          </span>
        </button>
      </div>

      {/* ────────── MODALS ────────── */}
      {activeModal === 'modes' && (
        <ModeSelectModal
          onSelectMode={(mode) => {
            setActiveModal(null);
            onLaunchMode(mode);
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
