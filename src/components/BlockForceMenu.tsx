import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Mail,
  Play,
  Settings,
  Shirt,
  User,
  X,
} from 'lucide-react';
import type {
  FriendRequestItem,
  GameModeId,
  GameSettings,
  LoadoutConfig,
  LobbyMember,
  PlayerAccount,
  PublicPlayerSummary,
  TeamLobbyState,
  WardrobeConfig,
} from '../types/blockForce';
import { createBunkerWarehouseLobby } from '../lib/bunkerWarehouseLobby';
import {
  type OperatorCharacterRig,
  applyStudioEnvironment,
  createOperatorCharacter,
  createStudioRenderer,
  detectSoftwareWebGL,
  scheduleNextFrame,
} from '../lib/blockForceScene';
import { preloadWeaponAssets } from '../lib/bedrockModel';
import {
  ARMOR_HELMETS,
  ARMOR_VESTS,
  preloadAllArmorAssets,
} from '../lib/armorModel';
import { renderArmorThumbnail } from '../lib/armorThumbnail';
import { renderSkinThumbnail } from '../lib/characterThumbnail';
import { preloadSkinImages } from '../lib/minecraftHumanoid';
import { renderWeaponThumbnail } from '../lib/weaponThumbnail';
import { SKINS, getArenaMapSpec, xpRequiredForLevel } from '../lib/blockForceStore';
import { soundEngine } from '../lib/soundEngine';
import {
  LoadoutModal,
  MailModal,
  ModeSelectModal,
  ProfileModal,
  SettingsModal,
  WardrobeModal,
} from './BlockForceModals';
import { FriendsDrawer } from './FriendsDrawer';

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

interface TeammateRigEntry {
  idNumber: string;
  name: string;
  level: number;
  isHost: boolean;
  rig: OperatorCharacterRig;
  baseYaw: number;
  headAnchor: THREE.Vector3;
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
  wsConnected: boolean;
  wsOffline: boolean;
  onReconnect: () => void;
  team: TeamLobbyState | null;
  friends: PublicPlayerSummary[];
  incomingRequests: FriendRequestItem[];
  outgoingRequests: FriendRequestItem[];
  searchResults: PublicPlayerSummary[];
  socialNotice: string;
  onSearchPlayers: (query: string) => void;
  onSendFriendRequest: (target: PublicPlayerSummary) => void;
  onRespondRequest: (req: FriendRequestItem, accept: boolean) => void;
  onRemoveFriend: (friendIdNumber: string) => void;
  onJoinTeamCode: (code: string) => boolean;
  onKickMember: (targetIdNumber: string) => void;
  onRegenerateTeamCode: () => void;
  onInviteFriend: (friendIdNumber: string) => void;
  onLeaveTeam: () => void;
  duelSearching?: boolean;
  matchFound?: boolean;
  onCancelDuelQueue?: () => void;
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
  wsConnected,
  wsOffline,
  onReconnect,
  team,
  friends,
  incomingRequests,
  outgoingRequests,
  searchResults,
  socialNotice,
  onSearchPlayers,
  onSendFriendRequest,
  onRespondRequest,
  onRemoveFriend,
  onJoinTeamCode,
  onKickMember,
  onRegenerateTeamCode,
  onInviteFriend,
  onLeaveTeam,
  duelSearching = false,
  matchFound = false,
  onCancelDuelQueue,
}: BlockForceMenuProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const heroRigRef = useRef<OperatorCharacterRig | null>(null);
  const teammateRigsRef = useRef<TeammateRigEntry[]>([]);
  const teammateTagRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const heroYawRef = useRef(Math.PI + 0.32);
  const dragRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 });

  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [selectedMode, setSelectedMode] = useState<GameModeId | null>(null);
  const [isQueueing, setIsQueueing] = useState(false);
  const [queueSeconds, setQueueSeconds] = useState(0);
  const skipInitialHeroSwapRef = useRef(true);
  const pauseLobbyLoopRef = useRef(false);

  const isSearching = Boolean(duelSearching || isQueueing);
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

  useEffect(() => {
    if (selectedMode === 'duel' && !duelSearching && !matchFound) {
      setIsQueueing(false);
    }
  }, [selectedMode, duelSearching, matchFound]);

  const handleMainPlay = () => {
    soundEngine.unlock();
    soundEngine.playClick();
    if (isSearching) {
      setIsQueueing(false);
      onCancelDuelQueue?.();
      return;
    }
    if (!selectedMode) {
      openModal('modes');
      return;
    }
    setIsQueueing(true);
    onLaunchMode(selectedMode);
  };

  const unreadCount = account.mails.filter((m) => !m.read || (m.reward && !m.claimed)).length;
  const neededXp = xpRequiredForLevel(account.level);
  const xpPct = Math.min(100, Math.round((account.xp / neededXp) * 100));

  const teammates: LobbyMember[] = (team?.members ?? []).filter(
    (m) => m.idNumber !== account.idNumber,
  );
  const teammateSignature = teammates
    .map(
      (m) =>
        `${m.idNumber}:${m.name}:${m.level}:${m.isHost}:${m.wardrobe.skin}:${m.wardrobe.headgear}:${m.wardrobe.weaponFinish}:${m.primaryWeapon}:${m.armor ?? 'ala_spc'}:${m.helmet ?? 'ocf_gpnvg18'}`,
    )
    .join('|');
  const teammateCountRef = useRef(teammates.length);
  teammateCountRef.current = teammates.length;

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

    const projVec = new THREE.Vector3();

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);

      // Pause expensive 3D bunker rendering while a modal or MATCH FOUND overlay covers the screen
      // so menu interactions and entering the game run with 100% CPU/GPU headroom
      if (pauseLobbyLoopRef.current) {
        timerId = window.setTimeout(tick, 120);
        isTimeout = true;
        return;
      }
      elapsed += dt;

      // Low-angle framing inside the bunker warehouse showcasing grounded operator(s) and back-slung weapons
      const aspect = camera.aspect;
      const teammateCount = teammateCountRef.current;
      const hasTeammates = teammateCount > 0;
      const hasThreeTeammates = teammateCount >= 3;
      const dist =
        aspect < 0.85
          ? hasThreeTeammates
            ? 9.4
            : hasTeammates
              ? 7.5
              : 6.4
          : aspect < 1.15
            ? hasThreeTeammates
              ? 7.8
              : hasTeammates
                ? 6.6
                : 6.0
            : hasThreeTeammates
              ? 6.85
              : hasTeammates
                ? 5.85
                : 4.95;
      const focusX = hasThreeTeammates ? 0.34 : 0;
      camera.position.set(
        focusX + Math.sin(elapsed * 0.22) * 0.36,
        1.31 + Math.sin(elapsed * 0.35) * 0.07,
        dist,
      );
      camera.lookAt(focusX, 1.03, 0);
      camera.updateMatrixWorld();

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
        heroRigRef.current.update(elapsed, 0, 0, camera.position);
      }

      const w = cachedW;
      const h = cachedH;
      for (let i = 0; i < teammateRigsRef.current.length; i++) {
        const entry = teammateRigsRef.current[i];
        entry.rig.root.rotation.y = entry.baseYaw + Math.sin(elapsed * 0.42 + i * 1.4) * 0.04;
        entry.rig.update(elapsed + i * 0.85, 0, 0, camera.position);

        const tagEl = teammateTagRefs.current[entry.idNumber];
        if (tagEl) {
          projVec.copy(entry.headAnchor).project(camera);
          if (projVec.z >= -1 && projVec.z <= 1) {
            const sx = (projVec.x * 0.5 + 0.5) * w;
            const sy = (-projVec.y * 0.5 + 0.5) * h;
            tagEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
            tagEl.style.opacity = '1';
          } else {
            tagEl.style.opacity = '0';
          }
        }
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
      for (const entry of teammateRigsRef.current) {
        scene.remove(entry.rig.root);
        entry.rig.dispose();
      }
      teammateRigsRef.current = [];
      bunkerLobby.dispose();
      envTex?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap live 3D operator instantly when Wardrobe or Loadout changes (skip duplicate build on first mount)
  useEffect(() => {
    if (skipInitialHeroSwapRef.current) {
      skipInitialHeroSwapRef.current = false;
      return;
    }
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
      timer = window.setTimeout(() => scheduleIdle(runNext), 180);
    };
    timer = window.setTimeout(() => scheduleIdle(runNext), 1100);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (idleId && typeof idleWin.cancelIdleCallback === 'function') {
        idleWin.cancelIdleCallback(idleId);
      }
    };
  }, [account.wardrobe.skin]);

  // Spawn teammates standing side-by-side in the bunker lobby (1.58m spacing ensures zero player contact)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    for (const old of teammateRigsRef.current) {
      scene.remove(old.rig.root);
      old.rig.dispose();
    }
    teammateRigsRef.current = [];

    // Slot 0 stands right (+X), Slot 1 left (-X), Slot 2 outer-right slightly back (all >= 1.52m apart, zero contact)
    const slots: Array<{ x: number; z: number; yaw: number }> = [
      { x: 1.52, z: -0.35, yaw: Math.PI - 0.24 },
      { x: -1.52, z: -0.35, yaw: Math.PI + 0.14 },
      { x: 2.95, z: -0.95, yaw: Math.PI - 0.36 },
    ];

    teammates.slice(0, 3).forEach((member, idx) => {
      const slot = slots[idx];
      const rig = createOperatorCharacter(member.wardrobe, member.primaryWeapon, {
        armor: member.armor ?? 'ala_spc',
        helmet: member.helmet ?? 'ocf_gpnvg18',
      });
      rig.root.position.set(slot.x, 0, slot.z);
      rig.root.rotation.y = slot.yaw;
      scene.add(rig.root);
      teammateRigsRef.current.push({
        idNumber: member.idNumber,
        name: member.name,
        level: member.level,
        isHost: member.isHost,
        rig,
        baseYaw: slot.yaw,
        headAnchor: new THREE.Vector3(slot.x, 2.08, slot.z),
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teammateSignature]);

  const openModal = (modal: ActiveModal) => {
    soundEngine.unlock();
    soundEngine.playClick();
    setActiveModal(modal);
  };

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
        className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/45 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/50 to-transparent"
      />

      {/* Centered floating BLOCK FORCE emblem high above operator head (never blocking hero) */}
      <div className="pointer-events-none fixed inset-x-0 top-2.5 z-10 flex justify-center">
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
          className="ore-dock-panel ore-skew-left -ml-5 flex min-h-[38px] min-w-0 cursor-pointer items-center border-t-0 border-l-0 pl-6 pr-2.5 text-left transition-all hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-white sm:min-h-[48px] sm:pl-8 sm:pr-3.5 md:min-h-[52px] md:pl-9 md:pr-4"
        >
          <div className="ore-unskew-left flex min-w-0 items-center gap-1.5 sm:gap-2.5">
            <div className="ore-frame flex h-6 w-6 shrink-0 items-center justify-center bg-[#3c8527] text-white sm:h-8 sm:w-8 md:h-9 md:w-9">
              <User className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-mc-ten truncate text-[10px] leading-none tracking-wide text-white [text-shadow:0_2px_0_#141516] sm:text-xs md:text-sm">
                  {account.name}
                </span>
                <span className="font-mc-ten shrink-0 text-[9px] leading-none text-[#ffd24d] tabular-nums [text-shadow:0_2px_0_#141516] sm:text-[11px] md:text-xs">
                  LV.{account.level}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-1.5">
                <span className="font-mc-ten shrink-0 text-[8px] leading-none tracking-wider text-[#cfd4dc] tabular-nums sm:text-[9px] md:text-[10px]">
                  ID {account.idNumber}
                </span>
                <div className="h-1 w-12 border border-[#1e1e1f] bg-[#1a1b1d] sm:h-1.5 sm:w-14 md:w-16">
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
          className="flex h-7 shrink-0 items-center gap-1 pr-1.5 sm:h-9 sm:gap-1.5 sm:pr-2 md:h-10 md:pr-2.5"
        >
          <BlockCoinIcon className="h-4 w-4 shrink-0 drop-shadow-[0_1px_0_rgba(0,0,0,0.45)] sm:h-[18px] sm:w-[18px] md:h-5 md:w-5" />
          <span className="font-mc-ten text-[10px] leading-none text-[#ffd24d] tabular-nums [text-shadow:0_1px_0_#141516,0_2px_4px_rgba(0,0,0,0.55)] sm:text-[11px] md:text-xs">
            {account.coins.toLocaleString()}
          </span>
        </div>

        {/* Mail Box square icon button */}
        <button
          type="button"
          onClick={() => openModal('mail')}
          aria-label="System Mail Box"
          className="ore-dock-btn ore-dock-amber flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center border-t-0 p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white sm:h-9 sm:w-9 md:h-10 md:w-10"
        >
          <span className="relative flex items-center justify-center">
            <Mail className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
            {unreadCount > 0 && (
              <span className="font-mc-ten absolute -top-1.5 -right-1.5 text-[8px] leading-none text-[#ffd24d] tabular-nums [text-shadow:0_1px_0_#1e1e1f] sm:-top-2 sm:-right-2 sm:text-[9px]">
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
          className="ore-dock-btn ore-dock-stone -ml-[2px] -mr-2 flex h-7 w-8 shrink-0 cursor-pointer items-center justify-center border-t-0 border-r-0 p-0 pl-0.5 pr-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-white sm:-ml-[3px] sm:-mr-2.5 sm:h-9 sm:w-10 sm:pr-2 md:h-10 md:w-11 md:pl-1 md:pr-3"
        >
          <span className="flex items-center justify-center">
            <Settings className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
          </span>
        </button>
      </div>

      {/* ────────── BOTTOM-RIGHT EDGE-DOCKED CLUSTER: LOADOUT + PLAY ────────── */}
      <div className="fixed right-0 bottom-0 z-20 flex flex-col items-end">
        {/* Mode name, team info & timer bar with authentic Ore UI background spanning from backpack to play button */}
        <div
          className={`ore-dock-panel flex min-h-[28px] w-full items-center gap-2 border-r-0 border-b-0 px-2.5 py-1 text-white shadow-[0_-2px_0_rgba(0,0,0,0.35)] sm:min-h-[38px] sm:px-3 sm:py-1.5 md:min-h-[44px] md:px-4 ${
            selectedMode || isSearching ? 'justify-between' : 'justify-center'
          }`}
        >
          {/* Mode name on the left (clickable to select mode) */}
          <button
            type="button"
            onClick={() => openModal('modes')}
            aria-label="Select Game Mode"
            className="flex min-w-0 cursor-pointer items-center gap-1.5 text-left transition-all hover:brightness-125 focus:outline-none"
          >
            <span
              className={`font-mc-ten truncate text-[11px] tracking-wider uppercase [text-shadow:0_1px_0_#141516] sm:text-sm md:text-base ${
                !selectedMode ? 'text-[#ffd24d] animate-pulse font-bold' : 'text-white'
              }`}
            >
              {selectedMode === 'duel'
                ? 'Duel 1v1'
                : selectedMode === 'skirmish'
                  ? 'Skirmish Arena'
                  : selectedMode === 'target_range'
                    ? 'Target Range'
                    : 'SELECT MODE'}
            </span>
            {selectedMode && (
              <span className="font-mc-ten hidden truncate text-[10px] tracking-wide text-[#cfd4dc] uppercase sm:inline">
                · {getArenaMapSpec(account.settings.selectedMap).name}
              </span>
            )}
          </button>

          {/* Team info & large white timer on the right (hidden until a mode is selected) */}
          {(selectedMode || isSearching) && (
            <div className="flex shrink-0 items-center gap-1.5 text-right sm:gap-3">
              {selectedMode && (
                <span className="font-mc-ten text-[10px] tracking-wide text-[#8fe06a] uppercase [text-shadow:0_1px_0_#141516] tabular-nums sm:text-xs md:text-sm">
                  {team && team.members.length > 1 ? `Squad 1/${team.members.length}` : 'Solo 1/1'}
                </span>
              )}
              {isSearching && (
                <span className="font-mc-ten text-xs font-bold tracking-widest text-white [text-shadow:0_2px_0_#141516,0_2px_4px_rgba(0,0,0,0.85)] tabular-nums sm:text-base md:text-lg">
                  00:{queueSeconds < 10 ? '0' : ''}{queueSeconds}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Bottom row: Backpack button + Play button sitting flush side-by-side with identical height */}
        <div className="flex w-full items-stretch">
          {/* Loadout square icon button (Backpack) - height matches Play button strictly */}
          <button
            type="button"
            onClick={() => openModal('loadout')}
            aria-label="Loadout"
            className="ore-dock-btn ore-dock-stone flex h-[40px] w-[40px] shrink-0 cursor-pointer items-center justify-center border-b-0 p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white sm:h-[52px] sm:w-[52px] md:h-[64px] md:w-[64px]"
          >
            <span className="flex h-6 w-6 items-center justify-center sm:h-8 sm:w-8 md:h-10 md:w-10">
              <img
                src="/assets/aistudio/_Pngtree_stylized_pixelated_backpack_illustration_23716078_f769c741.png"
                alt="Loadout"
                draggable={false}
                className="pointer-events-none h-full w-full shrink-0 -translate-x-[1%] -translate-y-[5%] scale-[1.22] select-none object-contain drop-shadow-[0_1px_0_rgba(0,0,0,0.45)]"
              />
            </span>
          </button>

          {/* Primary Emerald Ore UI PLAY button */}
          <button
            type="button"
            onClick={handleMainPlay}
            aria-label={isSearching ? 'Cancel Matchmaking' : 'Play Game'}
            className={`ore-dock-btn ${
              isSearching ? 'ore-dock-amber' : 'ore-dock-green'
            } -ml-[2px] flex h-[40px] flex-1 min-w-[125px] cursor-pointer items-center justify-center border-r-0 border-b-0 px-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-white sm:-ml-[3px] sm:h-[52px] sm:min-w-[170px] sm:px-6 md:h-[64px] md:min-w-[230px] md:px-8`}
          >
            <span className="flex items-center gap-1.5 sm:gap-2.5">
              {isSearching ? (
                <>
                  <X className="h-4 w-4 shrink-0 sm:h-5 sm:w-5 md:h-6 md:w-6" />
                  <span className="font-mc-ten text-sm tracking-[0.08em] uppercase sm:text-lg md:text-2xl">
                    Cancel
                  </span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 shrink-0 fill-current sm:h-5 sm:w-5 md:h-6 md:w-6" />
                  <span className="font-mc-ten text-sm tracking-[0.08em] uppercase sm:text-lg md:text-2xl">
                    Play
                  </span>
                </>
              )}
            </span>
          </button>
        </div>
      </div>

      {/* ────────── BOTTOM-LEFT EDGE-DOCKED SLANTED BUTTON: WARDROBE ────────── */}
      <div className="fixed bottom-0 left-0 z-20 flex items-end">
        <button
          type="button"
          onClick={() => openModal('wardrobe')}
          aria-label="Wardrobe"
          className="ore-dock-btn ore-dock-blue ore-skew-right -ml-5 flex min-h-[38px] cursor-pointer items-center justify-center border-b-0 border-l-0 pl-6 pr-3.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-white sm:min-h-[50px] sm:pl-8 sm:pr-5 md:min-h-[56px]"
        >
          <span className="ore-unskew-right flex items-center gap-1.5">
            <Shirt className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5 md:h-4 md:w-4" />
            <span className="font-mc-ten text-[11px] tracking-wider uppercase sm:text-sm md:text-base">
              Wardrobe
            </span>
          </span>
        </button>
      </div>

      {/* Floating 3D-projected Nameplates above joined teammates in lobby */}
      <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
        {teammates.slice(0, 3).map((m) => (
          <div
            key={m.idNumber}
            ref={(el) => {
              teammateTagRefs.current[m.idNumber] = el;
            }}
            style={{ opacity: 0 }}
            className="ore-inset absolute top-0 left-0 px-2 py-1 text-center whitespace-nowrap"
          >
            <div className="font-mc-ten text-[11px] leading-none text-white [text-shadow:0_1px_0_#141516]">
              {m.name} {m.isHost && <span className="text-[#ffd24d]">★</span>}
            </div>
            <div className="font-mc-ten mt-0.5 text-[9px] leading-none text-[#8fe06a] tabular-nums">
              LV.{m.level} · {m.primaryWeapon === 'awp' ? 'AWP' : m.primaryWeapon === 'm870' ? 'M870' : 'AK-47'}
            </div>
          </div>
        ))}
      </div>

      {/* Collapsible Right-Side Friends Menu */}
      <FriendsDrawer
        open={friendsOpen}
        onToggleOpen={() => setFriendsOpen((prev) => !prev)}
        account={account}
        wsConnected={wsConnected}
        wsOffline={wsOffline}
        onReconnect={onReconnect}
        team={team}
        friends={friends}
        incomingRequests={incomingRequests}
        outgoingRequests={outgoingRequests}
        searchResults={searchResults}
        notice={socialNotice}
        onSearch={onSearchPlayers}
        onSendFriendRequest={onSendFriendRequest}
        onRespondRequest={onRespondRequest}
        onRemoveFriend={onRemoveFriend}
        onJoinTeamCode={onJoinTeamCode}
        onKickMember={onKickMember}
        onRegenerateTeamCode={onRegenerateTeamCode}
        onInviteFriend={onInviteFriend}
        onLeaveTeam={onLeaveTeam}
        onStartDuel={() => onLaunchMode('duel')}
      />

      {/* ────────── MODALS ────────── */}
      {activeModal === 'modes' && (
        <ModeSelectModal
          selectedMode={selectedMode}
          selectedMap={account.settings.selectedMap ?? 'emerald_island'}
          teammateCount={teammates.length}
          onSelectMode={(mode) => {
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
