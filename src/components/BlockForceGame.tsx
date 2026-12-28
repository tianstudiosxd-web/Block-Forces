import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Crosshair,
  Eye,
  Focus,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Skull,
} from 'lucide-react';
import type {
  ArenaMapId,
  CameraViewMode,
  GameModeId,
  GameResult,
  GameSettings,
  PlayerAccount,
  PrimaryWeaponId,
} from '../types/blockForce';
import {
  getArmorHelmetSpec,
  getArmorVestSpec,
  preloadAllArmorAssets,
} from '../lib/armorModel';
import { createMinecraftEnvironment } from '../lib/environment';
import { createVolumetricFogSystem } from '../lib/volumetricFog';
import { createGodRaysSystem } from '../lib/godRays';
import { ISLAND_HALF, ISLAND_WATER_Y, setActiveArenaMap } from '../lib/arenaTerrain';
import {
  ARENA_HALF,
  PLAYABLE_BOUND,
  type ArenaCollider,
  type BlockSurfaceKind,
  type EnemyBotRig,
  applyStudioEnvironment,
  createBlockForceArena,
  createBulletHoleTexture,
  createEnemyBot,
  createFirstPersonBodyRig,
  createFlashbangMesh,
  createFragGrenadeMesh,
  createMinecraftLeafTexture,
  createPixelBlockTexture,
  createStudioRenderer,
  detectSoftwareWebGL,
  getArenaTerrainY,
  scheduleNextFrame,
} from '../lib/blockForceScene';
import {
  type HumanoidRagdoll,
  applyBlastToRagdoll,
  applyPlayerPushToRagdoll,
  createHumanoidRagdoll,
  hitRagdollWithSegment,
  stepRagdollPhysics,
} from '../lib/ragdollPhysics';
import { createHollowGroundBlockGeometry } from '../lib/voxelMeshBuilder';
import { BotTacticalGrid } from '../lib/botTactics';
import {
  type MinimapEnemyBlip,
  type MinimapHazardBlip,
  type MinimapTargetBlip,
  bakeMinimapArenaCanvas,
  drawTacticalMinimap,
} from '../lib/minimapRenderer';
import { type WeaponRig, loadWeaponRig, preloadWeaponAssets } from '../lib/bedrockModel';
import {
  SKINS,
  computeWeaponRangeFalloff,
  getRecoilPatternStep,
  getSkinSpec,
  getTacticalSpec,
  getWeaponSpec,
} from '../lib/blockForceStore';
import {
  createPlayerSkinTexture,
  preloadSkinImages,
} from '../lib/minecraftHumanoid';
import { soundEngine } from '../lib/soundEngine';
import {
  clampTouchControlToViewport,
  useIsTouchHudDevice,
  useViewportSize,
} from '../lib/touchHud';
import { BlockKitIcon3D } from './BlockKitIcon3D';
import { MedkitIcon3D } from './MedkitIcon3D';
import { WeaponSilhouetteIcon } from './WeaponSilhouetteIcon';

interface BlockForceGameProps {
  mode: GameModeId;
  account: PlayerAccount;
  onFinishMatch: (result: Omit<GameResult, 'leveledUp' | 'newLevel'>) => GameResult;
  onUpdateSettings?: (settings: GameSettings) => void;
  onExitMenu: () => void;
}

interface HudState {
  hp: number;
  maxHp: number;
  armorDefense: number;
  armorReductionPct: number;
  armorName: string;
  helmetName: string;
  ammo: number;
  magSize: number;
  reloading: boolean;
  kitCharges: number;
  medkits: number;
  score: number;
  kills: number;
  wave: number;
  enemiesLeft: number;
  timeLeft: number;
  fps: number;
  hitFlash: boolean;
  killFlash: boolean;
  damageFlash: number;
  paused: boolean;
  banner: string;
  aiming: boolean;
  enemyAimed: boolean;
  crosshairSpread: number;
}

type BotAIState =
  | 'engage'
  | 'take_cover'
  | 'cover_hide'
  | 'cover_peek'
  | 'flank'
  | 'patrol'
  | 'alert_turn';

interface EnemyEntity {
  id: number;
  rig: EnemyBotRig;
  pos: THREE.Vector3;
  hp: number;
  maxHp: number;
  speed: number;
  fireTimer: number;
  strafeDir: number;
  variant: 'raider' | 'heavy';
  weaponId: 'ak47' | 'm870';
  walkPhase: number;
  // Tactical AI state
  aiState: BotAIState;
  aiTimer: number;
  yaw: number;
  lastSeenPos: THREE.Vector3;
  seenTimer: number;
  coverTarget: THREE.Vector3;
  hasCoverTarget: boolean;
  peekTarget: THREE.Vector3;
  hasPeekTarget: boolean;
  hurtTimer: number;
  crouching: boolean;
  ammo: number;
  maxAmmo: number;
  reloadTimer: number;
  reloadStage: 'none' | 'start' | 'shell' | 'finish' | 'ak_reload';
  reloadStageTimer: number;
  reloadWasEmpty: boolean;
  m870ShellsLeft: number;
  fireAlt: boolean;
  burstLeft: number;
  peekBurstCount: number;
  stuckTimer: number;
  coverCheckTimer: number;
  patrolTarget: THREE.Vector3;
  scanPhase: number;
  glanceTimer: number;
  velX: number;
  velZ: number;
  wallFollowSign: number;
  wallDetourTimer: number;
  progressCheckTimer: number;
  progressRefPos: THREE.Vector3;
  jukeTimer: number;
  jukeCooldown: number;
  jukeDir: number;
  blindTimer: number;
  helmetHp: number;
  helmetBroken: boolean;
  // Enhanced tactical & fairness state
  role: 'anchor' | 'flanker' | 'rusher';
  verticalPeek: boolean;
  waypoints: THREE.Vector3[];
  waypointIdx: number;
  pathTimer: number;
  wasSeeingPlayer: boolean;
  reactionTimer: number;
  suppressedTimer: number;
  evadeTimer: number;
  evadeDirX: number;
  evadeDirZ: number;
  calloutTimer: number;
  flankSectorAngle: number;
}

interface TargetEntity {
  id: number;
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  velX: number;
  velZ: number;
  phase: number;
  speed: number;
  amp: number;
  bobAmp: number;
  bobSpeed: number;
}

interface Projectile {
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  fromPlayer: boolean;
  damage: number;
  hitLeaves?: Set<ArenaCollider>;
  origin?: THREE.Vector3;
  distTraveled?: number;
  maxRange?: number;
  weaponId?: PrimaryWeaponId;
}

interface TntBomb {
  kind: 'tnt' | 'frag' | 'flash';
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
  smokeAccum: number;
  bounces: number;
  ledMat?: THREE.MeshStandardMaterial;
  disposeVisual?: () => void;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
  bounce: number;
  baseScale: number;
  kind: 'solid' | 'smoke' | 'ember' | 'leaf';
  swaySeed?: number;
  ownedMat?: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
}

interface BlastEffect {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
}

interface BulletHole {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

const MAX_WAVES = 3;
const RANGE_DURATION = 60;
const PLAYER_RADIUS = 0.48;
const PLAYER_HEIGHT = 1.72;
const CROUCH_HEIGHT = 1.2;
const MEDKIT_START_CHARGES = 2;
const MEDKIT_MAX_CHARGES = 3;
const MEDKIT_HEAL_AMOUNT = 45;
const MEDKIT_COOLDOWN = 0.85;
const DEFAULT_GAME_FOV = 65;

export function BlockForceGame({
  mode,
  account,
  onFinishMatch,
  onUpdateSettings,
  onExitMenu,
}: BlockForceGameProps) {
  const normalizeCameraMode = (val: unknown): CameraViewMode =>
    val === 'tpp' || val === 'front' ? val : 'fps';
  const initialCamMode: CameraViewMode = normalizeCameraMode(account.settings.cameraMode);
  const cameraModeRef = useRef<CameraViewMode>(initialCamMode);
  const [cameraModeUi, setCameraModeUi] = useState<CameraViewMode>(initialCamMode);
  const accountSettingsRef = useRef<GameSettings>(account.settings);
  const onUpdateSettingsRef = useRef(onUpdateSettings);
  accountSettingsRef.current = account.settings;
  onUpdateSettingsRef.current = onUpdateSettings;

  useEffect(() => {
    const next: CameraViewMode = normalizeCameraMode(account.settings.cameraMode);
    cameraModeRef.current = next;
    setCameraModeUi(next);
  }, [account.settings.cameraMode]);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const scopeVignetteRef = useRef<HTMLDivElement | null>(null);
  const damageVignetteRef = useRef<HTMLDivElement | null>(null);
  const healVignetteRef = useRef<HTMLDivElement | null>(null);
  const flashOverlayRef = useRef<HTMLDivElement | null>(null);
  const bloodSplatterRef = useRef<HTMLDivElement | null>(null);
  const bloodMidRef = useRef<HTMLDivElement | null>(null);
  const bloodHeavyRef = useRef<HTMLDivElement | null>(null);
  const deathEyeWrapRef = useRef<HTMLDivElement | null>(null);
  const deathTunnelRef = useRef<HTMLDivElement | null>(null);
  const topEyelidRef = useRef<HTMLDivElement | null>(null);
  const bottomEyelidRef = useRef<HTMLDivElement | null>(null);
  const deathBlackoutRef = useRef<HTMLDivElement | null>(null);
  const crosshairWrapRef = useRef<HTMLDivElement | null>(null);
  const crosshairInnerRef = useRef<HTMLDivElement | null>(null);
  const crosshairLeftRef = useRef<HTMLSpanElement | null>(null);
  const crosshairRightRef = useRef<HTMLSpanElement | null>(null);
  const crosshairTopRef = useRef<HTMLSpanElement | null>(null);
  const crosshairBottomRef = useRef<HTMLSpanElement | null>(null);
  const hitmarkerWrapRef = useRef<HTMLDivElement | null>(null);
  const hitmarkerRingRef = useRef<HTMLSpanElement | null>(null);
  const headshotBadgeRef = useRef<HTMLDivElement | null>(null);
  const headshotBadgeTextRef = useRef<HTMLSpanElement | null>(null);
  const headshotBadgeDmgRef = useRef<HTMLSpanElement | null>(null);
  const dmgNumberRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pausedRef = useRef(false);
  const restartSignalRef = useRef<(() => void) | null>(null);
  const pointerLockActiveRef = useRef(false);
  const lastPointerLockExitAtRef = useRef(0);
  const mapId: ArenaMapId = account.settings.selectedMap ?? 'flat_world';

  const requestCanvasPointerLock = (target: HTMLElement | null | undefined) => {
    if (!target || typeof target.requestPointerLock !== 'function') return;
    if (document.pointerLockElement === target) return;
    if (performance.now() - lastPointerLockExitAtRef.current < 1500) return;
    try {
      const maybePromise = target.requestPointerLock() as unknown as Promise<void> | undefined;
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          lastPointerLockExitAtRef.current = performance.now();
        });
      }
    } catch {
      // Ignore browser pointer lock cooldown or sandboxed iframe restrictions
    }
  };

  const primaryWeapon = getWeaponSpec(account.loadout.primary);
  const tacticalKit = getTacticalSpec(account.loadout.tactical);
  const equippedArmor = getArmorVestSpec(account.loadout.armor);
  const equippedHelmet = getArmorHelmetSpec(account.loadout.helmet);

  const inputRef = useRef({
    moveX: 0,
    moveZ: 0,
    joyActive: false,
    joyId: -1,
    joyOriginX: 0,
    joyOriginY: 0,
    lookId: -1,
    lookLastX: 0,
    lookLastY: 0,
    fireId: -1,
    fireLastX: 0,
    fireLastY: 0,
    firing: false,
    aiming: false,
    wantJump: false,
    crouching: false,
    wantReload: false,
    wantKit: false,
    wantMedkit: false,
    wantInspect: false,
    sprinting: false,
    lastWPressTime: 0,
    keys: new Set<string>(),
  });

  const isTouchHud = useIsTouchHudDevice();
  const viewport = useViewportSize();
  const [adsActive, setAdsActive] = useState(false);
  const [crouchActive, setCrouchActive] = useState(false);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0, active: false });
  const [result, setResult] = useState<GameResult | null>(null);
  const [hud, setHud] = useState<HudState>({
    hp: 100,
    maxHp: 100,
    armorDefense: equippedArmor.stats.defense,
    armorReductionPct: Math.round(equippedArmor.stats.damageReduction * 100),
    armorName: equippedArmor.name,
    helmetName: equippedHelmet.name,
    ammo: primaryWeapon.magSize,
    magSize: primaryWeapon.magSize,
    reloading: false,
    kitCharges: tacticalKit.charges,
    medkits: MEDKIT_START_CHARGES,
    score: 0,
    kills: 0,
    wave: 1,
    enemiesLeft: 0,
    timeLeft: RANGE_DURATION,
    fps: 60,
    hitFlash: false,
    killFlash: false,
    damageFlash: 0,
    paused: false,
    banner: mode === 'skirmish' ? 'Wave 1' : 'Training Mode',
    aiming: false,
    enemyAimed: false,
    crosshairSpread: 6,
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createStudioRenderer(container, isSoftwareGl, account.settings.graphics);
    renderer.autoClear = false;
    renderer.shadowMap.autoUpdate = false;
    const scene = new THREE.Scene();
    const horizon = new THREE.Color('#a3cef4');
    const fogDensity = 0.0022;
    scene.fog = new THREE.FogExp2(horizon, fogDensity);
    const envTex = applyStudioEnvironment(
      renderer,
      scene,
      isSoftwareGl || account.settings.graphics === 'performance',
    );
    if (envTex) {
      scene.environmentIntensity = 0.38;
    }

    const camera = new THREE.PerspectiveCamera(
      DEFAULT_GAME_FOV,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.08,
      620,
    );
    scene.add(camera);

    // Eclipse (A Bliss Edit) V8.5.3 daylight rig: crisp 6300K sun + deep cool sky shadows (zero washout)
    const sunDir = new THREE.Vector3(0.54, 0.42, 0.73).normalize();
    const hemi = new THREE.HemisphereLight('#6ca6f5', '#233022', 0.46);
    hemi.layers.enable(1);
    scene.add(hemi);

    const isMobileScreen = window.innerWidth < 900;
    const sun = new THREE.DirectionalLight('#fff2d6', 3.15);
    sun.position.copy(sunDir).multiplyScalar(68);
    sun.castShadow = !isSoftwareGl && account.settings.graphics !== 'performance';
    const shadowSize =
      account.settings.graphics === 'fancy' ? 2048 : isMobileScreen ? 1536 : 2048;
    const shadowHalf = account.settings.graphics === 'fancy' ? 28 : 34;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    sun.shadow.bias = -0.00028;
    sun.shadow.normalBias = 0.018;
    sun.shadow.radius = 1.9;
    sun.shadow.camera.near = 6;
    sun.shadow.camera.far = 140;
    sun.shadow.camera.left = -shadowHalf;
    sun.shadow.camera.right = shadowHalf;
    sun.shadow.camera.top = shadowHalf;
    sun.shadow.camera.bottom = -shadowHalf;
    sun.shadow.camera.layers.enable(2);
    scene.add(sun);
    scene.add(sun.target);

    // Dedicated soft-shadow key light strictly for the Layer-1 FPS weapon & hands:
    // prevents harsh unshadowed sun glare while casting silky 2mm-precision self-shadows
    const vmSunLight = new THREE.DirectionalLight('#ffecd0', 1.68);
    vmSunLight.layers.set(1);
    vmSunLight.castShadow = sun.castShadow;
    vmSunLight.shadow.mapSize.set(512, 512);
    vmSunLight.shadow.bias = -0.0014;
    vmSunLight.shadow.normalBias = 0.008;
    vmSunLight.shadow.radius = 3.4;
    vmSunLight.shadow.camera.near = 0.25;
    vmSunLight.shadow.camera.far = 3.8;
    vmSunLight.shadow.camera.left = -0.62;
    vmSunLight.shadow.camera.right = 0.62;
    vmSunLight.shadow.camera.top = 0.62;
    vmSunLight.shadow.camera.bottom = -0.62;
    vmSunLight.shadow.camera.layers.set(1);
    scene.add(vmSunLight);
    scene.add(vmSunLight.target);

    const _sunRight = new THREE.Vector3()
      .crossVectors(new THREE.Vector3(0, 1, 0), sunDir)
      .normalize();
    const _sunUp = new THREE.Vector3().crossVectors(sunDir, _sunRight).normalize();
    const _vmCamFwd = new THREE.Vector3();
    let vmShadeFactor = 1.0;
    const shadowTexelSize = (shadowHalf * 2) / shadowSize;

    const bounceLight = new THREE.DirectionalLight('#ffbe7a', 0.12);
    bounceLight.layers.enable(1);
    bounceLight.position.set(-28, 12, -34);
    scene.add(bounceLight);

    const skyRim = new THREE.DirectionalLight('#6ea8f7', 0.14);
    skyRim.layers.enable(1);
    skyRim.position.set(-34, 28, -38);
    scene.add(skyRim);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    setActiveArenaMap(mapId);
    const env = createMinecraftEnvironment(ARENA_HALF, maxAniso, sunDir, {
      horizonColor: horizon,
      fogNear: 82,
      fogFar: 280,
      fogDensity,
      atmosphere: 'day',
      isMobile: window.innerWidth < 900,
      skipGroundIsland: true,
      skipOcean: false,
      boundsOverride: {
        minX: -ISLAND_HALF,
        maxX: ISLAND_HALF,
        minZ: -ISLAND_HALF,
        maxZ: ISLAND_HALF,
      },
    });
    scene.add(env.group);

    const arena = createBlockForceArena(maxAniso, mapId);
    scene.add(arena.group);

    const volumetricFog = createVolumetricFogSystem({
      sunDirection: sunDir,
      horizonColor: horizon,
      isMobile: window.innerWidth < 900,
      isLowQuality: isSoftwareGl || account.settings.graphics === 'performance',
    });
    scene.add(volumetricFog.group);
    volumetricFog.applyToObject(env.group);
    volumetricFog.applyToObject(arena.group);

    const godRays = createGodRaysSystem({
      sunDirection: sunDir,
      horizonColor: horizon,
      noiseTex: volumetricFog.uniforms.uFogNoiseTex.value,
      quality: account.settings.graphics,
      isSoftwareGl,
      isMobile: window.innerWidth < 900,
    });
    godRays.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
      renderer.getPixelRatio(),
    );
    const godRayIgnoreObjects: THREE.Object3D[] = [env.group, volumetricFog.group];

    // Player operator body: shadow-only Layer 2 in FPS (keeps original FPS hands clean) & full Layer 0 with 3D weapon in TPP
    const fpBody = createFirstPersonBodyRig(
      account.wardrobe,
      {
        armor: account.loadout.armor,
        helmet: account.loadout.helmet,
      },
      primaryWeapon.id,
    );
    scene.add(fpBody.group);
    volumetricFog.applyToObject(fpBody.group);

    // Extra textures for placed blocks, TNT, and target blocks
    const oakTex = createPixelBlockTexture('oak_planks', maxAniso);
    const cobbleTex = createPixelBlockTexture('cobblestone', maxAniso);
    const obsidianTex = createPixelBlockTexture('obsidian', maxAniso);
    const tntSideTex = createPixelBlockTexture('tnt_side', maxAniso);
    const tntTopTex = createPixelBlockTexture('tnt_top', maxAniso);
    const tntBottomTex = createPixelBlockTexture('tnt_bottom', maxAniso);
    const targetTex = createPixelBlockTexture('target', maxAniso);

    const targetMat = new THREE.MeshStandardMaterial({ map: targetTex, roughness: 0.75 });
    const tntMats = [
      new THREE.MeshStandardMaterial({ map: tntSideTex }),
      new THREE.MeshStandardMaterial({ map: tntSideTex }),
      new THREE.MeshStandardMaterial({ map: tntTopTex }),
      new THREE.MeshStandardMaterial({ map: tntBottomTex }),
      new THREE.MeshStandardMaterial({ map: tntSideTex }),
      new THREE.MeshStandardMaterial({ map: tntSideTex }),
    ];
    const placedMat = new THREE.MeshStandardMaterial({
      map:
        tacticalKit.id === 'obsidian'
          ? obsidianTex
          : tacticalKit.id === 'oak_planks'
            ? oakTex
            : cobbleTex,
      roughness: 0.86,
    });
    volumetricFog.applyToMaterial(targetMat);
    tntMats.forEach((m) => volumetricFog.applyToMaterial(m));
    volumetricFog.applyToMaterial(placedMat);

    // Viewmodel AK-47 Bedrock rig attached to camera (rendered on Layer 1 after depth clear for 0% block clipping)
    const vmPivot = new THREE.Group();
    // Base offset keeps iron sights centered at ADS and stock clear of camera near plane
    const vmBasePos = new THREE.Vector3(0, -1.235, -0.26);
    vmPivot.position.copy(vmBasePos);
    vmPivot.layers.set(1);
    camera.add(vmPivot);

    // Chest/receiver-centered carry pivot inside vmPivot so FPS sprint canting tilts
    // cleanly across the chest like TPP/Front without swinging around the foot origin
    const vmCarryPivot = new THREE.Group();
    vmCarryPivot.position.set(0, 1.05, -0.14);
    vmCarryPivot.rotation.order = 'YXZ';
    vmCarryPivot.layers.set(1);
    vmPivot.add(vmCarryPivot);

    const vmCarryOffset = new THREE.Group();
    vmCarryOffset.position.set(0, -1.05, 0.14);
    vmCarryOffset.layers.set(1);
    vmCarryPivot.add(vmCarryOffset);

    // Subtle cool-sky lower fill preserves underside shadow depth without frontal washout
    const vmLight = new THREE.PointLight('#dce8fa', 0.14, 2.8);
    vmLight.layers.set(1);
    vmLight.position.set(-0.22, -0.18, -0.25);
    camera.add(vmLight);

    // Muzzle flash star group + dynamic muzzle light driven from AK-47's muzzle_flash bone
    const muzzleFlashPlaneGeo = new THREE.PlaneGeometry(0.28, 0.14);
    const muzzleCoreGeo = new THREE.BoxGeometry(0.085, 0.085, 0.11);
    const muzzleFlashMat = new THREE.MeshBasicMaterial({
      color: '#ffd95e',
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const muzzleCoreMat = new THREE.MeshBasicMaterial({
      color: '#fff9d6',
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const muzzleFlashMesh = new THREE.Group();
    const mfPlane1 = new THREE.Mesh(muzzleFlashPlaneGeo, muzzleFlashMat);
    const mfPlane2 = new THREE.Mesh(muzzleFlashPlaneGeo, muzzleFlashMat);
    mfPlane2.rotation.x = Math.PI / 2;
    const mfPlane3 = new THREE.Mesh(muzzleFlashPlaneGeo, muzzleFlashMat);
    mfPlane3.rotation.y = Math.PI / 2;
    const mfCore = new THREE.Mesh(muzzleCoreGeo, muzzleCoreMat);
    muzzleFlashMesh.add(mfPlane1, mfPlane2, mfPlane3, mfCore);
    muzzleFlashMesh.traverse((o) => {
      o.layers.set(1);
    });
    muzzleFlashMesh.visible = false;
    scene.add(muzzleFlashMesh);

    const muzzleFlashLight = new THREE.PointLight('#ffaa38', 0, 7.5, 2);
    muzzleFlashLight.layers.enable(1);
    scene.add(muzzleFlashLight);

    let ak47Rig: WeaponRig | null = null;
    let rigDisposed = false;
    let muzzleFlashTimer = 0;
    let muzzleLightIntensity = 0;
    let fireAlt = false;
    let adsBlend = 0;
    let wallClampDist = 65;
    let lastMuzzleFlashLayer = 1;
    let tppSafeArmDist = 2.35;
    let tppSmoothStrafeLag = 0;
    let tppSmoothSprintBlend = 0;
    let fpsSprintCantBlend = 0;
    let fpsFireHoldTimer = 0;
    let tppCamBlend = cameraModeRef.current !== 'fps' ? 1 : 0;
    let lastThirdPersonMode: CameraViewMode = cameraModeRef.current;

    const playPlayerWeaponAction = (clipName: string, opts?: any) => {
      ak47Rig?.playAction(clipName, opts);
      fpBody.playAction(clipName, opts);
    };

    // Dynamic physical camera motion: snappy critically-damped spring for crisp FPS mag & bolt punch
    const RELOAD_SPRING_OMEGA = 15.0; // crisp ~67ms mechanical peak, settles cleanly with zero wobble
    const RELOAD_SPRING_OMEGA_SQ = RELOAD_SPRING_OMEGA * RELOAD_SPRING_OMEGA;
    const RELOAD_SPRING_IMPULSE_GAIN = Math.E * RELOAD_SPRING_OMEGA; // maps desired peak angle directly to v0
    let reloadCamKickPitch = 0;
    let reloadCamKickYaw = 0;
    let reloadCamKickRoll = 0;
    let reloadCamKickZ = 0;
    let fpsEyeLockPitch = 0;
    let fpsEyeLockYaw = 0;
    let fpsEyeLockRoll = 0;
    let smoothAuthorCamScale = 1;
    const _fpsInspectPosR = new THREE.Vector3();
    const _fpsInspectPosL = new THREE.Vector3();
    const _fpsInspectDeltaR = new THREE.Vector3();
    const _fpsInspectDeltaL = new THREE.Vector3();
    const _fpsInspectPrevR = new THREE.Vector3();
    const _fpsInspectPrevL = new THREE.Vector3();
    const _fpsInspectFocus = new THREE.Vector3();
    let fpsInspectHasPrev = false;
    let fpsInspectWeightL = 0.5;
    let fpsInspectLookPitch = 0;
    let fpsInspectLookYaw = 0;
    let fpsInspectLookRoll = 0;
    let reloadVelPitch = 0;
    let reloadVelYaw = 0;
    let reloadVelRoll = 0;
    let reloadVelZ = 0;
    let moveBlend = 0;
    let crouchBlend = 0;
    let stridePhase = 0;
    let groundedBlend = 1;
    let wasGrounded = true;
    let strafeTilt = 0;
    let landDip = 0;
    let landVel = 0;
    let stepCamOffsetY = 0;
    let lookInertiaX = 0;
    let lookInertiaY = 0;

    // Adds a crisp velocity impulse right on the foley hit (no harsh single-frame teleport snap).
    const pushReloadSpring = (
      peakPitch: number,
      peakYaw: number,
      peakRoll: number,
      peakZ: number,
      adsAttenuation = 0.58,
    ) => {
      const scale = THREE.MathUtils.lerp(1, adsAttenuation, adsBlend);
      const gain = RELOAD_SPRING_IMPULSE_GAIN * scale;
      const maxVel = 1.4 * scale;
      reloadVelPitch = THREE.MathUtils.clamp(reloadVelPitch * 0.45 + peakPitch * gain, -maxVel, maxVel);
      reloadVelYaw = THREE.MathUtils.clamp(reloadVelYaw * 0.45 + peakYaw * gain, -maxVel, maxVel);
      reloadVelRoll = THREE.MathUtils.clamp(reloadVelRoll * 0.45 + peakRoll * gain, -maxVel, maxVel);
      reloadVelZ = THREE.MathUtils.clamp(reloadVelZ * 0.45 + peakZ * gain, -1.0 * scale, 1.0 * scale);
    };

    const stepReloadSpring = (dt: number) => {
      // Sub-step so high-omega spring stays unconditionally stable at low FPS / mobile
      const steps = dt > 0.018 ? 3 : 2;
      const h = dt / steps;
      const damp2w = 2 * RELOAD_SPRING_OMEGA;
      for (let i = 0; i < steps; i++) {
        const aP = -RELOAD_SPRING_OMEGA_SQ * reloadCamKickPitch - damp2w * reloadVelPitch;
        reloadVelPitch += aP * h;
        reloadCamKickPitch += reloadVelPitch * h;

        const aY = -RELOAD_SPRING_OMEGA_SQ * reloadCamKickYaw - damp2w * reloadVelYaw;
        reloadVelYaw += aY * h;
        reloadCamKickYaw += reloadVelYaw * h;

        const aR = -RELOAD_SPRING_OMEGA_SQ * reloadCamKickRoll - damp2w * reloadVelRoll;
        reloadVelRoll += aR * h;
        reloadCamKickRoll += reloadVelRoll * h;

        const aZ = -RELOAD_SPRING_OMEGA_SQ * reloadCamKickZ - damp2w * reloadVelZ;
        reloadVelZ += aZ * h;
        reloadCamKickZ += reloadVelZ * h;
      }
    };

    const applyReloadCameraImpulse = (effectName: string) => {
      // Magazine release & drop — crisp downward pull
      if (
        effectName === 'ak47.reload_magout' ||
        effectName === 'ak47.reload_empty_magout' ||
        effectName === 'ak47.inspect_magout' ||
        effectName === 'ai_awp.reload_magout' ||
        effectName === 'ai_awp.reload_empty_magout'
      ) {
        pushReloadSpring(-0.011, 0.004, 0.009, -0.011, 0.58);
      }
      // Magazine alignment tap before lock-in
      else if (
        effectName === 'ak47.reload_empty_magbump' ||
        effectName === 'ak47.inspect_magbump' ||
        effectName === 'ai_awp.reload_maghit' ||
        effectName === 'ai_awp.reload_empty_fast_maghit' ||
        effectName === 'ai_awp.inspect_maghit'
      ) {
        pushReloadSpring(0.0085, -0.0035, -0.0065, 0.007, 0.55);
      }
      // Magazine seated lock-in — punchy, satisfying FPS mag slap
      else if (
        effectName === 'ak47.reload_magin' ||
        effectName === 'ak47.reload_empty_magin' ||
        effectName === 'ak47.inspect_magin' ||
        effectName === 'ai_awp.reload_magin' ||
        effectName === 'ai_awp.reload_empty_magin' ||
        effectName === 'ai_awp.inspect_magin_01' ||
        effectName === 'ai_awp.inspect_magin_02' ||
        effectName === 'm870.reload_shell' ||
        effectName === 'm870.reload'
      ) {
        pushReloadSpring(0.0165, -0.0065, -0.012, 0.014, 0.56);
        if (adsBlend < 0.5) fovPunch = Math.max(fovPunch, 0.5 * (1 - adsBlend));
      }
      // Bolt pull, chamber & release — crisp mechanical rack
      else if (
        effectName === 'ak47.reload_empty_chamber' ||
        effectName === 'ak47.reload_empty_release' ||
        effectName === 'ak47.inspect_pull' ||
        effectName === 'ak47.inspect_empty_release' ||
        effectName === 'ai_awp.rechamber_out' ||
        effectName === 'ai_awp.rechamber_in' ||
        effectName === 'ai_awp.reload_empty_boltclose' ||
        effectName === 'ai_awp.inspect_boltback' ||
        effectName === 'm870.pump_eject' ||
        effectName === 'm870.reload_empty_finish'
      ) {
        pushReloadSpring(0.013, -0.0075, 0.009, -0.015, 0.56);
        if (adsBlend < 0.5) fovPunch = Math.max(fovPunch, 0.4 * (1 - adsBlend));
      }
      // Return to shoulder — firm settle
      else if (
        effectName === 'ak47.reload_shoulder' ||
        effectName === 'ak47.reload_empty_shoulder' ||
        effectName === 'ai_awp.reload_end' ||
        effectName === 'ai_awp.reload_empty_end' ||
        effectName === 'ai_awp.rechamber_end' ||
        effectName === 'm870.reload_finish'
      ) {
        pushReloadSpring(-0.005, 0.0022, -0.004, 0.0055, 0.55);
      }
      // Handling / inspection tilt & receiver tap
      else if (
        effectName === 'ak47.inspect_turn' ||
        effectName === 'ak47.inspect_hit' ||
        effectName === 'ai_awp.inspect_fast_tilt' ||
        effectName === 'ai_awp.inspect_mag_tilt' ||
        effectName === 'm870.reload_intro' ||
        effectName === 'm870.reload_start' ||
        effectName === 'm870.inspect'
      ) {
        pushReloadSpring(-0.0075, 0.0035, 0.0085, 0.004, 0.65);
      }
    };

    const weaponAnimPrefix =
      primaryWeapon.id === 'awp'
        ? 'ai_awp'
        : primaryWeapon.id === 'm870'
          ? 'm870'
          : 'ak47';
    soundEngine.preloadWeaponSounds(primaryWeapon.id);
    soundEngine.preloadCombatSounds();
    if (mode === 'skirmish') {
      soundEngine.preloadWeaponSounds('ak47');
      soundEngine.preloadWeaponSounds('m870');
      preloadWeaponAssets('ak47');
      preloadWeaponAssets('m870');
    }
    preloadAllArmorAssets();
    preloadSkinImages(SKINS);

    const fpsSkinTex = createPlayerSkinTexture(getSkinSpec(account.wardrobe.skin));

    void loadWeaponRig(primaryWeapon.id, {
      showHands: true,
      scaleMultiplier: 0.72,
      castShadow: sun.castShadow,
      receiveShadow: sun.castShadow,
      handTexture: fpsSkinTex,
      onSoundEffect: (effectName) => {
        if (effectName === 'm870.pump_eject') {
          spawnSpentShell();
          applyReloadCameraImpulse(effectName);
          return;
        }
        soundEngine.playAk47Cue(effectName, 0.86, true);
        applyReloadCameraImpulse(effectName);
        // Empty magazine drop: AK-47 and AI AWP empty reloads only (never tactical reload or M870)
        // Start seamless animated handoff from the active visible rig (FPS viewmodel or TPP/front fpBody) so position, rotation, scale & velocity match 100%
        if (
          (effectName === 'ak47.reload_empty_magout' || effectName === 'ai_awp.reload_empty_magout') &&
          reloadWasEmpty &&
          !magDroppedThisReload
        ) {
          magHandoffActive = true;
          magHandoffElapsed = 0;
          magHandoffHasSample = false;
          magHandoffWasTpp = null;
        }
        // AI AWP bolt-action: eject exact .338 Lapua casing right as the bolt pulls wide open past the ejection port
        if (effectName === 'ai_awp.rechember_ejectclick' && pendingAwpShell) {
          pendingAwpShell = false;
          pendingAkShellTimers.push(0.075);
        } else if (
          effectName === 'ai_awp.rechamber_out' &&
          pendingAwpShell &&
          ak47Rig?.getActiveAction() !== 'animation.ai_awp.bolt'
        ) {
          pendingAwpShell = false;
          spawnSpentShell();
        }
      },
      onActionInterrupted: () => {
        soundEngine.stopWeaponFoley();
      },
      onActionFinished: (finishedClip) => {
        if (primaryWeapon.id !== 'm870' || !ak47Rig || !reloading) return;
        if (finishedClip === 'animation.m870.fp.reload_start') {
          playPlayerWeaponAction('animation.m870.fp.reload');
        } else if (finishedClip === 'animation.m870.fp.reload') {
          const w = getCurrentWeapon();
          ammo = Math.min(w.magSize, ammo + 1);
          m870ReloadShellsRemaining = Math.max(0, m870ReloadShellsRemaining - 1);
          if (m870ReloadShellsRemaining > 0 && ammo < w.magSize) {
            playPlayerWeaponAction('animation.m870.fp.reload');
          } else {
            playPlayerWeaponAction(
              reloadWasEmpty
                ? 'animation.m870.fp.reload_empty_finish'
                : 'animation.m870.fp.reload_finish',
            );
          }
        } else if (
          finishedClip === 'animation.m870.fp.reload_finish' ||
          finishedClip === 'animation.m870.fp.reload_empty_finish'
        ) {
          reloading = false;
          reloadTimer = 0;
          m870ReloadShellsRemaining = 0;
        }
      },
    })
      .then((rig) => {
        if (rigDisposed) {
          rig.dispose();
          return;
        }
        ak47Rig = rig;
        rig.root.traverse((o) => {
          o.layers.set(1);
        });
        vmCarryOffset.add(rig.root);
        playPlayerWeaponAction(
          primaryWeapon.id === 'm870'
            ? 'animation.m870.fp.draw'
            : `animation.${weaponAnimPrefix}.draw`,
        );
      })
      .catch(() => {
        // Keep game running safely if asset fetch fails
      });

    // Pooled 3D bullet & tracer geometries, bullet holes, leaves & explosion visual materials
    const bulletTipGeo = new THREE.BoxGeometry(0.036, 0.036, 0.09);
    const bulletBodyGeo = new THREE.BoxGeometry(0.042, 0.042, 0.16);
    const bulletStreakGeo = new THREE.BoxGeometry(0.02, 0.02, 0.92);
    const bulletCopperMat = new THREE.MeshStandardMaterial({
      color: '#d97736',
      metalness: 0.68,
      roughness: 0.28,
      emissive: '#ff8a24',
      emissiveIntensity: 0.35,
    });
    const bulletBrassMat = new THREE.MeshStandardMaterial({
      color: '#f5c84c',
      metalness: 0.75,
      roughness: 0.25,
    });
    const playerStreakMat = new THREE.MeshBasicMaterial({
      color: '#fff199',
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    const enemyBulletMat = new THREE.MeshBasicMaterial({ color: '#ff423d' });
    const enemyStreakMat = new THREE.MeshBasicMaterial({
      color: '#ff6e66',
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });

    const bulletHoleTex = createBulletHoleTexture();
    const bulletHoleGeo = new THREE.PlaneGeometry(0.24, 0.24);
    const sharedBulletHoleMat = new THREE.MeshBasicMaterial({
      map: bulletHoleTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const gunSmokeMats = ['#eceff2', '#cfd4dc', '#b3b9c2'].map(
      (c, idx) =>
        new THREE.MeshBasicMaterial({
          color: c,
          transparent: true,
          opacity: 0.22 - idx * 0.04,
          depthWrite: false,
        }),
    );
    const impactDustMat = new THREE.MeshBasicMaterial({
      color: '#d9dde2',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const leafTex0 = createMinecraftLeafTexture(0);
    const leafTex1 = createMinecraftLeafTexture(1);
    const leafTex2 = createMinecraftLeafTexture(2);
    const leafMats = [leafTex0, leafTex1, leafTex2].map((map) => {
      const mat = new THREE.MeshLambertMaterial({
        map,
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        envMapIntensity: 0,
      });
      volumetricFog.applyToMaterial(mat);
      return mat;
    });
    volumetricFog.applyToMaterial(sharedBulletHoleMat);
    gunSmokeMats.forEach((m) => volumetricFog.applyToMaterial(m));
    volumetricFog.applyToMaterial(impactDustMat);
    const fuseSmokeMat = new THREE.MeshBasicMaterial({
      color: '#dcd9d0',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    volumetricFog.applyToMaterial(fuseSmokeMat);
    const particleGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    const leafFlakeGeo = new THREE.PlaneGeometry(0.28, 0.28);
    const smokeCubeGeo = new THREE.BoxGeometry(0.42, 0.42, 0.42);
    const debrisGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
    const blastCoreGeo = new THREE.BoxGeometry(1.1, 1.1, 1.1);
    const shockRingGeo = new THREE.RingGeometry(0.65, 1.0, 4);
    shockRingGeo.rotateX(-Math.PI / 2);
    shockRingGeo.rotateY(Math.PI / 4); // square diamond Minecraft shockwave ring
    const scorchGeo = new THREE.PlaneGeometry(3.4, 3.4);
    scorchGeo.rotateX(-Math.PI / 2);

    const blastFlashLight = new THREE.PointLight('#ff9a2e', 0, 26, 1.6);
    scene.add(blastFlashLight);

    const targetGeo = new THREE.BoxGeometry(1.3, 1.3, 0.45);
    const blockGeo = createHollowGroundBlockGeometry(1.8, 1.6, 0.75);
    const tntGeo = new THREE.BoxGeometry(0.65, 0.65, 0.65);

    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);

    const colliders: ArenaCollider[] = [...arena.colliders];
    const staticColliderCount = arena.colliders.length;
    const minimapTerrainCanvas = bakeMinimapArenaCanvas(mapId, arena.colliders);
    const minimapEnemyBlips: MinimapEnemyBlip[] = [];
    const minimapTargetBlips: MinimapTargetBlip[] = [];
    const minimapHazardBlips: MinimapHazardBlip[] = [];
    const placedMeshes: THREE.Mesh[] = [];
    const enemies: EnemyEntity[] = [];
    const ragdolls: HumanoidRagdoll[] = [];
    const MAX_RAGDOLLS = 12;
    interface DroppedWeapon {
      pivot: THREE.Group;
      baseScale: THREE.Vector3;
      pos: THREE.Vector3;
      vel: THREE.Vector3;
      angVel: THREE.Vector3;
      flatSideSign: number;
      settled: boolean;
      sleepTimer: number;
      life: number;
      maxLife: number;
      fadeSec: number;
      halfExtents?: THREE.Vector3;
      contactPoints?: THREE.Vector3[];
      invInertiaLocal?: THREE.Vector3;
      restitution?: number;
      friction?: number;
      linDrag?: number;
      angDrag?: number;
      isHeavyMetal?: boolean;
      isSoftCap?: boolean;
      lastSoundAt?: number;
      dispose: () => void;
    }
    const droppedWeapons: DroppedWeapon[] = [];
    const MAX_DROPPED_WEAPONS = 14;
    const droppedHelmets: DroppedWeapon[] = [];
    const MAX_DROPPED_HELMETS = 16;
    const _dropQuatTmp = new THREE.Quaternion();
    const _dropEulerTmp = new THREE.Euler(0, 0, 0, 'YXZ');
    const _dropAxisTmp = new THREE.Vector3();
    const _helmetRotMatTmp = new THREE.Matrix4();
    const _hmR = new THREE.Vector3();
    const _hmVPt = new THREE.Vector3();
    const _hmRxN = new THREE.Vector3();
    const _hmTang = new THREE.Vector3();
    const _hmRxT = new THREE.Vector3();
    const _hmInvQ = new THREE.Quaternion();
    const _hmLocalVec = new THREE.Vector3();
    const _hmNormal = new THREE.Vector3();
    const targets: TargetEntity[] = [];
    const projectiles: Projectile[] = [];
    const tntBombs: TntBomb[] = [];
    const particles: Particle[] = [];
    const blastEffects: BlastEffect[] = [];
    const bulletHoles: BulletHole[] = [];
    interface GroundProp {
      mesh: THREE.Object3D;
      halfExtents: THREE.Vector3;
      invInertia: THREE.Vector3;
      mass: number;
      minHalf: number;
      vel: THREE.Vector3;
      angVel: THREE.Vector3;
      bx: THREE.Vector3;
      by: THREE.Vector3;
      bz: THREE.Vector3;
      extX: number;
      extY: number;
      extZ: number;
      bounce: number;
      friction: number;
      bounces: number;
      sleepTimer: number;
      supportedTime: number;
      touchingProp: boolean;
      stackedOnSettled: boolean;
      supportProp: GroundProp | null;
      settled: boolean;
      life: number;
      maxLife: number;
      fadeSec: number;
      kind: 'shell' | 'mag';
      ownedFadeMats?: THREE.Material[];
    }
    const spentShells: GroundProp[] = [];
    const droppedMags: GroundProp[] = [];
    const _allGroundProps: GroundProp[] = [];
    const _propPos = new THREE.Vector3();
    const _propClearOrigin = new THREE.Vector3();
    const _propPrevPos = new THREE.Vector3();
    const _propFwd = new THREE.Vector3();
    const _propRight = new THREE.Vector3();
    const _propCamUp = new THREE.Vector3();
    const _propDir = new THREE.Vector3();
    const _propInvQ = new THREE.Quaternion();
    const _propPortQuat = new THREE.Quaternion();
    const _propTmpQuat = new THREE.Quaternion();
    const _propBasisX = new THREE.Vector3();
    const _propBasisY = new THREE.Vector3();
    const _propBasisZ = new THREE.Vector3();
    const _propVp = new THREE.Vector3();
    const _propVt = new THREE.Vector3();
    const _propT = new THREE.Vector3();
    const _propCross = new THREE.Vector3();
    const _propRCrossN = new THREE.Vector3();
    const _propInvIRN = new THREE.Vector3();
    const _propPush = new THREE.Vector3();
    const _propTmp = new THREE.Vector3();
    const _propRList: THREE.Vector3[] = Array.from({ length: 8 }, () => new THREE.Vector3());
    const _propContactOffsets = Array.from({ length: 32 }, () => new THREE.Vector3());
    const _propContactNormals = Array.from({ length: 32 }, () => new THREE.Vector3());
    const _propContactDepths = new Float32Array(32);
    const _propContactLeaves = new Uint8Array(32);
    const _satDiff = new THREE.Vector3();
    const _satAxis = new THREE.Vector3();
    const _satBestAxis = new THREE.Vector3();
    const _satRa = new THREE.Vector3();
    const _satRb = new THREE.Vector3();
    const _satInvIRa = new THREE.Vector3();
    const _satInvIRb = new THREE.Vector3();
    const _satCrossA = new THREE.Vector3();
    const _satCrossB = new THREE.Vector3();
    const _satVa = new THREE.Vector3();
    const _satVb = new THREE.Vector3();
    const _satRelV = new THREE.Vector3();
    const _satCornerA = new THREE.Vector3();
    const _satCornerB = new THREE.Vector3();
    const _bulletPropHit = new THREE.Vector3();
    const _bulletPropLocalO = new THREE.Vector3();
    const _bulletPropLocalD = new THREE.Vector3();
    const _bulletPropR = new THREE.Vector3();
    const _bulletPropImpulse = new THREE.Vector3();
    const _bulletPropTorque = new THREE.Vector3();
    const _bulletPropDeltaW = new THREE.Vector3();
    const _propStepAxis = new THREE.Vector3();
    const _propStepQ = new THREE.Quaternion();
    let propFixedAccum = 0;
    let lastPropHitSoundAt = -1;
    let lastPropSplashAt = -1;
    const PROP_FIXED_DT = 1 / 120;
    const _cornerSigns: ReadonlyArray<[number, number, number]> = [
      [-1, -1, -1],
      [1, -1, -1],
      [-1, 1, -1],
      [1, 1, -1],
      [-1, -1, 1],
      [1, -1, 1],
      [-1, 1, 1],
      [1, 1, 1],
    ];
    let magHandoffActive = false;
    let magHandoffElapsed = 0;
    let magHandoffHasSample = false;
    let magHandoffWasTpp: boolean | null = null;
    const _prevMagPos = new THREE.Vector3();
    const _prevMagQuat = new THREE.Quaternion();
    const _currMagPos = new THREE.Vector3();
    const _currMagQuat = new THREE.Quaternion();
    const _deltaMagQuat = new THREE.Quaternion();
    const _magHandoffVel = new THREE.Vector3();
    const _magHandoffAngVel = new THREE.Vector3();
    const _fpsEyePos = new THREE.Vector3();
    const _fpsEyeQuat = new THREE.Quaternion();
    const _fpsAimDir = new THREE.Vector3(0, 0, -1);
    const _savedCamPos = new THREE.Vector3();
    const _savedCamQuat = new THREE.Quaternion();
    let hasFpsEyePose = false;
    const particleMatCache = new Map<string, THREE.MeshBasicMaterial>();

    // Game mutable state
    const playerPos = new THREE.Vector3(0, PLAYER_HEIGHT, 16);
    const playerVel = new THREE.Vector3();
    const playerHorizVel = new THREE.Vector3();
    let yaw = 0; // looking toward -Z
    let pitch = 0;
    let grounded = true;
    let hp = 100;
    let ammo = primaryWeapon.magSize;
    let reloading = false;
    let reloadTimer = 0;
    let reloadWasEmpty = false;
    let m870ReloadShellsRemaining = 0;
    let magDroppedThisReload = false;
    let pendingAwpShell = false;
    const pendingAkShellTimers: number[] = [];
    let fireCooldown = 0;
    let boltDelayTimer = -1;
    let pendingEmptyReloadTimer = -1;
    let recoilKick = 0;
    let sprayHeat = 0;
    let sprayPauseTimer = 0;
    let shotsInBurst = 0;
    let recoilCamPitch = 0;
    let recoilCamYaw = 0;
    let recoilCamRoll = 0;
    let recoilTargetPitch = 0;
    let recoilTargetYaw = 0;
    let recoilTargetRoll = 0;
    let recoilRecoverHoldTimer = 0;
    let weaponRecoilZ = 0;
    let recoilTargetZ = 0;
    let recoilVmPitch = 0;
    let recoilVmPitchTarget = 0;
    let recoilVmRoll = 0;
    let recoilVmRollTarget = 0;
    let shakeTrauma = 0;
    let fovPunch = 0;
    let fovPunchTarget = 0;
    let blastLightIntensity = 0;
    let kitCharges = tacticalKit.charges;
    let medkits = MEDKIT_START_CHARGES;
    let medkitCooldown = 0;
    let healFlash = 0;
    let flashBlindTimer = 0;
    let score = 0;
    let kills = 0;
    let headshots = 0;
    let shotsFired = 0;
    let shotsHit = 0;
    let wave = 1;
    let timeLeft = RANGE_DURATION;
    let gameOver = false;
    let playerDying = false;
    let deathPendingFinish = false;
    let deathTimer = 0;
    const DEATH_ANIM_DURATION = 2.55;
    const deathPos = new THREE.Vector3();
    const deathVel = new THREE.Vector3();
    const deathFallDir = new THREE.Vector3(0, 0, 1);
    const lastDamageDir = new THREE.Vector3(0, 0, 1);
    let deathYawStart = 0;
    let deathPitchStart = 0;
    let deathYawTarget = 0;
    let deathPitchTarget = 0;
    let deathRollTarget = 0;
    let deathSideSign = 1;
    let deathFloorHits = 0;
    let deathImpactAt = -1;
    let deathEyeClose = 0;

    const smooth01 = (a: number, b: number, x: number): number => {
      const t = THREE.MathUtils.clamp((x - a) / Math.max(1e-4, b - a), 0, 1);
      return t * t * (3 - 2 * t);
    };

    // Realistic heavy drooping -> struggling flutter -> brief half-blink -> full blackout eyelid curve
    const evaluateEyelidClose = (t: number): number => {
      if (t <= 0) return 0;
      if (t < 0.3) return THREE.MathUtils.lerp(0.05, 0.28, smooth01(0, 0.3, t));
      if (t < 0.85) return THREE.MathUtils.lerp(0.28, 0.68, smooth01(0.3, 0.85, t));
      if (t < 1.12) return THREE.MathUtils.lerp(0.68, 0.42, smooth01(0.85, 1.12, t));
      if (t < 1.44) return THREE.MathUtils.lerp(0.42, 0.82, smooth01(1.12, 1.44, t));
      if (t < 1.66) return THREE.MathUtils.lerp(0.82, 0.64, smooth01(1.44, 1.66, t));
      if (t < 2.26) return THREE.MathUtils.lerp(0.64, 1.0, smooth01(1.66, 2.26, t));
      return 1.0;
    };

    let lastEyeDisplay = '';
    let lastEyeTop = '';
    let lastEyeBottom = '';
    let lastEyeTunnelOpacity = '';
    let lastEyeTunnelBlur = '';
    let lastEyeBlackout = '';
    const updateEyelidOverlayDom = (closeAmt: number) => {
      const wrap = deathEyeWrapRef.current;
      if (!wrap) return;
      if (closeAmt <= 0.002) {
        if (lastEyeDisplay !== 'none') {
          lastEyeDisplay = 'none';
          wrap.style.display = 'none';
        }
        return;
      }
      if (lastEyeDisplay !== 'block') {
        lastEyeDisplay = 'block';
        wrap.style.display = 'block';
      }
      const c = THREE.MathUtils.clamp(closeAmt, 0, 1);
      if (topEyelidRef.current) {
        const ty = `translate3d(0, ${(-100 + c * 100).toFixed(2)}%, 0)`;
        if (ty !== lastEyeTop) {
          lastEyeTop = ty;
          topEyelidRef.current.style.transform = ty;
        }
      }
      if (bottomEyelidRef.current) {
        const by = `translate3d(0, ${((1 - c) * 100).toFixed(2)}%, 0)`;
        if (by !== lastEyeBottom) {
          lastEyeBottom = by;
          bottomEyelidRef.current.style.transform = by;
        }
      }
      if (deathTunnelRef.current) {
        const dimOpacity = THREE.MathUtils.clamp(c * 0.82, 0, 0.82).toFixed(3);
        const blurStyle = `blur(${(c * 3.8).toFixed(2)}px)`;
        if (dimOpacity !== lastEyeTunnelOpacity) {
          lastEyeTunnelOpacity = dimOpacity;
          deathTunnelRef.current.style.opacity = dimOpacity;
        }
        if (blurStyle !== lastEyeTunnelBlur) {
          lastEyeTunnelBlur = blurStyle;
          deathTunnelRef.current.style.backdropFilter = blurStyle;
        }
      }
      if (deathBlackoutRef.current) {
        const seal = THREE.MathUtils.clamp((c - 0.86) / 0.14, 0, 1).toFixed(3);
        if (seal !== lastEyeBlackout) {
          lastEyeBlackout = seal;
          deathBlackoutRef.current.style.opacity = seal;
        }
      }
    };

    const pushRagdoll = (ragdoll: HumanoidRagdoll) => {
      while (ragdolls.length >= MAX_RAGDOLLS) {
        const oldest = ragdolls.shift();
        if (oldest) {
          dynamicGroup.remove(oldest.visual.group);
          oldest.dispose();
        }
      }
      ragdolls.push(ragdoll);
    };

    const pushDroppedWeapon = (drop: DroppedWeapon) => {
      while (droppedWeapons.length >= MAX_DROPPED_WEAPONS) {
        const oldest = droppedWeapons.shift();
        if (oldest) {
          dynamicGroup.remove(oldest.pivot);
          oldest.dispose();
        }
      }
      droppedWeapons.push(drop);
    };

    const pushDroppedHelmet = (drop: DroppedWeapon) => {
      while (droppedHelmets.length >= MAX_DROPPED_HELMETS) {
        const oldest = droppedHelmets.shift();
        if (oldest) {
          dynamicGroup.remove(oldest.pivot);
          oldest.dispose();
        }
      }
      droppedHelmets.push(drop);
    };

    const getHelmetWorldHalfExtents = (
      quat: THREE.Quaternion,
      halfExt: THREE.Vector3,
    ): [number, number, number] => {
      _helmetRotMatTmp.makeRotationFromQuaternion(quat);
      const m = _helmetRotMatTmp.elements;
      const hx = halfExt.x;
      const hy = halfExt.y;
      const hz = halfExt.z;
      return [
        Math.abs(m[0]) * hx + Math.abs(m[4]) * hy + Math.abs(m[8]) * hz,
        Math.abs(m[1]) * hx + Math.abs(m[5]) * hy + Math.abs(m[9]) * hz,
        Math.abs(m[2]) * hx + Math.abs(m[6]) * hy + Math.abs(m[10]) * hz,
      ];
    };

    const getHelmetTerrainFloorY = (x: number, z: number, effHx: number, effHz: number): number => {
      const c0 = getArenaTerrainY(x, z);
      const c1 = getArenaTerrainY(x - effHx, z - effHz);
      const c2 = getArenaTerrainY(x + effHx, z - effHz);
      const c3 = getArenaTerrainY(x - effHx, z + effHz);
      const c4 = getArenaTerrainY(x + effHx, z + effHz);
      return Math.max(0, c0, c1, c2, c3, c4);
    };

    const applyHelmetImpulseAtContact = (
      dh: DroppedWeapon,
      rWorld: THREE.Vector3,
      nx: number,
      ny: number,
      nz: number,
      restitution: number,
      friction: number,
    ): number => {
      const invI = dh.invInertiaLocal;
      if (!invI) return 0;

      // Velocity at exact surface contact point: vPt = v + omega x r
      _hmVPt.crossVectors(dh.angVel, rWorld).add(dh.vel);
      const vn = _hmVPt.x * nx + _hmVPt.y * ny + _hmVPt.z * nz;
      if (vn >= 0) return 0;

      _hmNormal.set(nx, ny, nz);
      _hmRxN.crossVectors(rWorld, _hmNormal);

      // Transform (r x n) into local body frame to apply diagonal inverse inertia tensor
      _hmInvQ.copy(dh.pivot.quaternion).invert();
      _hmLocalVec.copy(_hmRxN).applyQuaternion(_hmInvQ);
      _hmLocalVec.set(_hmLocalVec.x * invI.x, _hmLocalVec.y * invI.y, _hmLocalVec.z * invI.z);
      _hmLocalVec.applyQuaternion(dh.pivot.quaternion);

      const angDenom = _hmLocalVec.dot(_hmRxN);
      const effRest = Math.abs(vn) < 0.72 ? 0 : restitution;
      const jn = (-(1 + effRest) * vn) / (1 + angDenom);

      dh.vel.x += nx * jn;
      dh.vel.y += ny * jn;
      dh.vel.z += nz * jn;
      dh.angVel.addScaledVector(_hmLocalVec, jn);

      // Recompute point velocity for Coulomb tangential friction (produces authentic rolling & rocking!)
      _hmVPt.crossVectors(dh.angVel, rWorld).add(dh.vel);
      const vnAfter = _hmVPt.x * nx + _hmVPt.y * ny + _hmVPt.z * nz;
      _hmTang.set(_hmVPt.x - nx * vnAfter, _hmVPt.y - ny * vnAfter, _hmVPt.z - nz * vnAfter);
      const vtLen = _hmTang.length();
      if (vtLen > 1e-4) {
        _hmTang.multiplyScalar(1 / vtLen);
        _hmRxT.crossVectors(rWorld, _hmTang);
        _hmLocalVec.copy(_hmRxT).applyQuaternion(_hmInvQ);
        _hmLocalVec.set(_hmLocalVec.x * invI.x, _hmLocalVec.y * invI.y, _hmLocalVec.z * invI.z);
        _hmLocalVec.applyQuaternion(dh.pivot.quaternion);
        const tDenom = 1 + _hmLocalVec.dot(_hmRxT);
        const jtMax = friction * jn;
        const jt = THREE.MathUtils.clamp(-vtLen / tDenom, -jtMax, jtMax);
        dh.vel.addScaledVector(_hmTang, jt);
        dh.angVel.addScaledVector(_hmLocalVec, jt);
      }
      return -vn;
    };

    const resolveHelmetBlockCollisions = (
      dh: DroppedWeapon,
      maxBound: number,
      applyBounce: boolean,
    ): { grounded: boolean; maxImpactSpeed: number; contactCount: number } => {
      const halfExt = dh.halfExtents;
      const pts = dh.contactPoints;
      if (!halfExt) return { grounded: false, maxImpactSpeed: 0, contactCount: 0 };

      const skin = 0.004;
      const rest = dh.restitution ?? 0.3;
      const fric = dh.friction ?? 0.56;
      let grounded = false;
      let maxImpactSpeed = 0;
      let contactCount = 0;

      // 1. Broadphase outer arena wall clamp
      const [effHx, effHy, effHz] = getHelmetWorldHalfExtents(dh.pivot.quaternion, halfExt);
      const limitX = maxBound - effHx;
      const limitZ = maxBound - effHz;
      if (dh.pos.x < -limitX) {
        dh.pos.x = -limitX;
        if (applyBounce && dh.vel.x < 0) {
          maxImpactSpeed = Math.max(maxImpactSpeed, -dh.vel.x);
          dh.vel.x = -dh.vel.x * rest;
        }
      } else if (dh.pos.x > limitX) {
        dh.pos.x = limitX;
        if (applyBounce && dh.vel.x > 0) {
          maxImpactSpeed = Math.max(maxImpactSpeed, dh.vel.x);
          dh.vel.x = -dh.vel.x * rest;
        }
      }
      if (dh.pos.z < -limitZ) {
        dh.pos.z = -limitZ;
        if (applyBounce && dh.vel.z < 0) {
          maxImpactSpeed = Math.max(maxImpactSpeed, -dh.vel.z);
          dh.vel.z = -dh.vel.z * rest;
        }
      } else if (dh.pos.z > limitZ) {
        dh.pos.z = limitZ;
        if (applyBounce && dh.vel.z > 0) {
          maxImpactSpeed = Math.max(maxImpactSpeed, dh.vel.z);
          dh.vel.z = -dh.vel.z * rest;
        }
      }

      // 2. Exact multi-point real helmet surface contact solver (generates genuine torque from brim/visor/NVG/crown!)
      if (pts && pts.length > 0) {
        const q = dh.pivot.quaternion;
        const maxReach = Math.max(halfExt.x, halfExt.y, halfExt.z) * 1.45 + 0.08;

        for (let pass = 0; pass < 2; pass++) {
          let deepestFloorPen = 0;
          let floorContactX = 0;
          let floorContactZ = 0;
          let floorContactCount = 0;

          for (let pi = 0; pi < pts.length; pi++) {
            _hmR.copy(pts[pi]).applyQuaternion(q);
            const wx = dh.pos.x + _hmR.x;
            const wy = dh.pos.y + _hmR.y;
            const wz = dh.pos.z + _hmR.z;

            // Terrain contact at this exact surface point
            const terrY = Math.max(0, getArenaTerrainY(wx, wz)) + skin;
            if (wy < terrY) {
              const pen = terrY - wy;
              grounded = true;
              floorContactCount += 1;
              if (pen > deepestFloorPen) deepestFloorPen = pen;
              floorContactX += _hmR.x;
              floorContactZ += _hmR.z;
              if (applyBounce) {
                const imp = applyHelmetImpulseAtContact(dh, _hmR, 0, 1, 0, rest, fric);
                if (imp > maxImpactSpeed) maxImpactSpeed = imp;
              }
            }

            // Solid block / crate / wall / roof contact at this exact surface point
            for (let ci = 0; ci < colliders.length; ci++) {
              const c = colliders[ci];
              if (c.walkSolid === false) continue;
              if (
                wx <= c.minX ||
                wx >= c.maxX ||
                wy <= c.minY ||
                wy >= c.maxY ||
                wz <= c.minZ ||
                wz >= c.maxZ
              ) {
                continue;
              }
              const dMinX = wx - c.minX;
              const dMaxX = c.maxX - wx;
              const dMinY = wy - c.minY;
              const dMaxY = c.maxY - wy;
              const dMinZ = wz - c.minZ;
              const dMaxZ = c.maxZ - wz;
              const minD = Math.min(dMinX, dMaxX, dMinY, dMaxY, dMinZ, dMaxZ);
              let nx = 0;
              let ny = 0;
              let nz = 0;
              if (minD === dMaxY) {
                ny = 1;
                grounded = true;
                floorContactCount += 1;
                floorContactX += _hmR.x;
                floorContactZ += _hmR.z;
              } else if (minD === dMinY) {
                ny = -1;
              } else if (minD === dMinX) {
                nx = -1;
              } else if (minD === dMaxX) {
                nx = 1;
              } else if (minD === dMinZ) {
                nz = -1;
              } else {
                nz = 1;
              }
              const push = minD + skin;
              dh.pos.x += nx * push;
              dh.pos.y += ny * push;
              dh.pos.z += nz * push;
              contactCount += 1;
              if (applyBounce) {
                const imp = applyHelmetImpulseAtContact(dh, _hmR, nx, ny, nz, rest, fric);
                if (imp > maxImpactSpeed) maxImpactSpeed = imp;
              }
            }
          }

          if (deepestFloorPen > 0) {
            dh.pos.y += deepestFloorPen;
            contactCount += floorContactCount;
          }

          // Natural center-of-mass toppling torque when only 1–2 narrow points touch floor
          // (makes a helmet land & wobble naturally instead of balancing unnaturally on one sharp tip!)
          if (pass === 0 && applyBounce && floorContactCount > 0 && floorContactCount <= 2) {
            const avgRx = floorContactX / floorContactCount;
            const avgRz = floorContactZ / floorContactCount;
            const tiltLenSq = avgRx * avgRx + avgRz * avgRz;
            if (tiltLenSq > 0.0004) {
              // Gravity around support contact pulls center of mass downward: tau = (-rAvg) x (0, -g, 0)
              dh.angVel.x += avgRz * 0.24;
              dh.angVel.z -= avgRx * 0.24;
            }
          }
        }

        // 3. Final safety AABB sweep guard so a helmet center/corner can never sit buried inside a thin block
        for (let ci = 0; ci < colliders.length; ci++) {
          const c = colliders[ci];
          if (c.walkSolid === false) continue;
          if (
            dh.pos.x + maxReach < c.minX ||
            dh.pos.x - maxReach > c.maxX ||
            dh.pos.y + maxReach < c.minY ||
            dh.pos.y - maxReach > c.maxY ||
            dh.pos.z + maxReach < c.minZ ||
            dh.pos.z - maxReach > c.maxZ
          ) {
            continue;
          }
          const ovX = Math.min(dh.pos.x + effHx, c.maxX) - Math.max(dh.pos.x - effHx, c.minX);
          if (ovX <= 0) continue;
          const ovY = Math.min(dh.pos.y + effHy, c.maxY) - Math.max(dh.pos.y - effHy, c.minY);
          if (ovY <= 0) continue;
          const ovZ = Math.min(dh.pos.z + effHz, c.maxZ) - Math.max(dh.pos.z - effHz, c.minZ);
          if (ovZ <= 0) continue;

          // Only intervene if actual surface vertices missed due to extreme tunneling
          if (ovY <= ovX && ovY <= ovZ && dh.pos.y >= (c.minY + c.maxY) * 0.5 && ovY < effHy * 0.35) {
            dh.pos.y = c.maxY + effHy + skin;
            grounded = true;
          }
        }

        return { grounded, maxImpactSpeed, contactCount };
      }

      // Fallback terrain floor check
      const terrainFloorY = getHelmetTerrainFloorY(dh.pos.x, dh.pos.z, effHx, effHz) + effHy + skin;
      if (dh.pos.y <= terrainFloorY) {
        dh.pos.y = terrainFloorY;
        grounded = true;
        if (applyBounce && dh.vel.y < 0) {
          maxImpactSpeed = Math.max(maxImpactSpeed, -dh.vel.y);
          dh.vel.y = dh.vel.y < -1.1 ? -dh.vel.y * rest : 0;
        }
      }
      return { grounded, maxImpactSpeed, contactCount: grounded ? 1 : 0 };
    };

    const popEnemyHelmet = (e: EnemyEntity, hitDir: THREE.Vector3, power = 1.0) => {
      const detached = e.rig.detachHelmet();
      if (!detached) return;
      volumetricFog.applyToObject(detached.pivot);
      dynamicGroup.add(detached.pivot);

      const dir = hitDir.lengthSq() > 1e-4 ? hitDir.clone().normalize() : new THREE.Vector3(0, 0, 1);
      const sideSign = Math.random() > 0.5 ? 1 : -1;
      const perpX = -dir.z * sideSign;
      const perpZ = dir.x * sideSign;
      const isMaska = detached.helmetId === 'maska1_killa';
      const isCap = detached.helmetId === 'cap_black';
      const weightMult = isMaska ? 0.78 : isCap ? 1.12 : 0.96;
      const horizSpd = (2.6 + Math.random() * 1.7) * power * weightMult;
      const popUpY = (4.1 + Math.random() * 1.6) * Math.min(1.4, 0.78 + power * 0.24) * weightMult;

      const hx = detached.halfExtents.x;
      const hy = detached.halfExtents.y;
      const hz = detached.halfExtents.z;
      const iScale = isMaska ? 1.25 : isCap ? 0.72 : 1.0;
      const invInertiaLocal = new THREE.Vector3(
        3.0 / Math.max(0.015, (hy * hy + hz * hz) * iScale),
        3.0 / Math.max(0.015, (hx * hx + hz * hz) * iScale),
        3.0 / Math.max(0.015, (hx * hx + hy * hy) * iScale),
      );

      const drop: DroppedWeapon = {
        pivot: detached.pivot,
        baseScale: detached.pivot.scale.clone(),
        pos: detached.worldPos.clone(),
        vel: new THREE.Vector3(
          dir.x * horizSpd * 0.8 + perpX * (1.05 + Math.random() * 1.25),
          popUpY,
          dir.z * horizSpd * 0.8 + perpZ * (1.05 + Math.random() * 1.25),
        ),
        angVel: new THREE.Vector3(
          (Math.random() - 0.5) * 11 - dir.z * (isMaska ? 6.5 : 8.5),
          (Math.random() - 0.5) * 10,
          sideSign * (6.5 + Math.random() * 5.2) + dir.x * (isMaska ? 4.5 : 6.0),
        ),
        flatSideSign: sideSign,
        settled: false,
        sleepTimer: 0,
        life: 0,
        maxLife: 24,
        fadeSec: 2.0,
        halfExtents: detached.halfExtents.clone(),
        contactPoints: detached.contactPoints,
        invInertiaLocal,
        restitution: isMaska ? 0.25 : isCap ? 0.2 : 0.34,
        friction: isMaska ? 0.6 : isCap ? 0.78 : 0.54,
        linDrag: isMaska ? 0.28 : isCap ? 0.82 : 0.4,
        angDrag: isMaska ? 0.22 : isCap ? 0.68 : 0.28,
        isHeavyMetal: isMaska,
        isSoftCap: isCap,
        lastSoundAt: 0,
        dispose: detached.dispose,
      };
      // Immediately clear any adjacent wall if bot was peeking flush against cover on frame 0
      resolveHelmetBlockCollisions(drop, ARENA_HALF - 0.25, false);
      drop.pivot.position.copy(drop.pos);
      pushDroppedHelmet(drop);
    };

    const spawnEnemyRagdoll = (
      e: EnemyEntity,
      hitOrigin: THREE.Vector3,
      hitDir: THREE.Vector3,
      hitPower: number,
      isExplosion: boolean,
    ) => {
      // 1. Detach weapon from exact hand world transform BEFORE ragdoll re-anchors bones
      const detached = e.rig.detachWeapon();
      if (detached) {
        dynamicGroup.add(detached.pivot);
        const dir = hitDir.lengthSq() > 1e-4 ? hitDir.clone().normalize() : new THREE.Vector3(0, 0, 1);
        const sideSign = Math.random() > 0.5 ? 1 : -1;
        const perpX = -dir.z * sideSign;
        const perpZ = dir.x * sideSign;
        const tossSpd = isExplosion ? 3.8 + Math.random() * 2.8 : 1.15 + Math.random() * 1.1;
        const hopY = isExplosion ? 4.4 + Math.random() * 2.2 : 1.9 + Math.random() * 1.15;
        pushDroppedWeapon({
          pivot: detached.pivot,
          baseScale: detached.pivot.scale.clone(),
          pos: detached.worldPos.clone(),
          vel: new THREE.Vector3(
            dir.x * tossSpd * 0.72 + perpX * (0.9 + Math.random() * 0.9),
            hopY,
            dir.z * tossSpd * 0.72 + perpZ * (0.9 + Math.random() * 0.9),
          ),
          angVel: new THREE.Vector3(
            (Math.random() - 0.5) * (isExplosion ? 10 : 5.5),
            (Math.random() - 0.5) * (isExplosion ? 9 : 4.5),
            sideSign * (isExplosion ? 8 + Math.random() * 4 : 4.2 + Math.random() * 2.4),
          ),
          flatSideSign: sideSign,
          settled: false,
          sleepTimer: 0,
          life: 0,
          maxLife: 24,
          fadeSec: 2.0,
          dispose: detached.dispose,
        });
      }

      // 2. Seamlessly transition bot rig into ragdoll at exact world pose
      const ragdoll = createHumanoidRagdoll(e.rig, {
        hitOrigin,
        hitDir,
        hitPower,
        isExplosion,
        maxLife: 24,
      });
      pushRagdoll(ragdoll);
    };

    const wrapBotAngle = (angle: number): number => {
      let a = angle;
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return a;
    };

    const moveBotYawToward = (cur: number, target: number, maxStep: number): number => {
      const diff = wrapBotAngle(target - cur);
      if (Math.abs(diff) <= maxStep) return target;
      return cur + Math.sign(diff) * maxStep;
    };

    // Compute highest walkable surface (terrain + solid block/crate/boulder/roof tops) under the player's footprint
    const getSupportSurfaceY = (
      x: number,
      z: number,
      footY: number,
      maxStepUp: number,
      radius: number,
    ): number => {
      const limitY = footY + maxStepUp;
      let bestY = Math.max(0, getArenaTerrainY(x, z));
      if (bestY > limitY) bestY = 0;

      const r = radius * 0.72;
      const d = r * 0.7071;
      // Check 8 footprint points without per-call array allocations
      let tY = getArenaTerrainY(x + r, z); if (tY >= 0 && tY <= limitY && tY > bestY) bestY = tY;
      tY = getArenaTerrainY(x - r, z); if (tY >= 0 && tY <= limitY && tY > bestY) bestY = tY;
      tY = getArenaTerrainY(x, z + r); if (tY >= 0 && tY <= limitY && tY > bestY) bestY = tY;
      tY = getArenaTerrainY(x, z - r); if (tY >= 0 && tY <= limitY && tY > bestY) bestY = tY;
      tY = getArenaTerrainY(x + d, z + d); if (tY >= 0 && tY <= limitY && tY > bestY) bestY = tY;
      tY = getArenaTerrainY(x + d, z - d); if (tY >= 0 && tY <= limitY && tY > bestY) bestY = tY;
      tY = getArenaTerrainY(x - d, z + d); if (tY >= 0 && tY <= limitY && tY > bestY) bestY = tY;
      tY = getArenaTerrainY(x - d, z - d); if (tY >= 0 && tY <= limitY && tY > bestY) bestY = tY;

      const pad = radius * 0.76;
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (c.walkSolid === false) continue;
        if (c.maxY <= bestY || c.maxY > limitY) continue;
        if (x + pad > c.minX && x - pad < c.maxX && z + pad > c.minZ && z - pad < c.maxZ) {
          bestY = c.maxY;
        }
      }
      return bestY;
    };

    const getFootstepSurface = (x: number, z: number, footY: number): 'grass' | 'stone' => {
      const pad = PLAYER_RADIUS * 0.72;
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (c.walkSolid === false) continue;
        if (Math.abs(c.maxY - footY) > 0.22) continue;
        if (x + pad > c.minX && x - pad < c.maxX && z + pad > c.minZ && z - pad < c.maxZ) {
          return c.surface === 'leaves' ? 'grass' : 'stone';
        }
      }
      return 'grass';
    };

    const getCeilingLimitY = (
      x: number,
      z: number,
      footY: number,
      eyeOffset: number,
      radius: number,
    ): number => {
      const pad = radius * 0.62;
      const headTop = footY + eyeOffset + 0.16;
      let ceilY = Infinity;
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (c.walkSolid === false) continue;
        if (c.minY < footY + 0.55 || c.minY > headTop) continue;
        if (x + pad > c.minX && x - pad < c.maxX && z + pad > c.minZ && z - pad < c.maxZ) {
          if (c.minY < ceilY) ceilY = c.minY;
        }
      }
      return ceilY;
    };

    const hasHeadroomAt = (
      x: number,
      z: number,
      baseFootY: number,
      eyeOffset: number,
      radius: number,
    ): boolean => {
      const pad = radius * 0.62;
      const topY = baseFootY + eyeOffset + 0.08;
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (c.walkSolid === false) continue;
        if (c.minY < topY && c.maxY > baseFootY + 0.18) {
          if (x + pad > c.minX && x - pad < c.maxX && z + pad > c.minZ && z - pad < c.maxZ) {
            return false;
          }
        }
      }
      return true;
    };

    const pushOutFromCell = (pos: THREE.Vector3, ix: number, iz: number, radius: number) => {
      const minX = ix;
      const maxX = ix + 1;
      const minZ = iz;
      const maxZ = iz + 1;
      const cx = Math.max(minX, Math.min(pos.x, maxX));
      const cz = Math.max(minZ, Math.min(pos.z, maxZ));
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq > 1e-6 && dSq < radius * radius) {
        const dist = Math.sqrt(dSq);
        const overlap = radius - dist;
        pos.x += (dx / dist) * overlap;
        pos.z += (dz / dist) * overlap;
      } else if (dSq <= 1e-6) {
        // Center landed inside block: push out along exact minimum penetration axis
        const dLeft = Math.abs(pos.x - minX);
        const dRight = Math.abs(maxX - pos.x);
        const dBack = Math.abs(pos.z - minZ);
        const dFront = Math.abs(maxZ - pos.z);
        const m = Math.min(dLeft, dRight, dBack, dFront);
        if (m === dLeft) pos.x = minX - radius;
        else if (m === dRight) pos.x = maxX + radius;
        else if (m === dBack) pos.z = minZ - radius;
        else pos.z = maxZ + radius;
      }
    };

    const resolveHorizontal = (
      pos: THREE.Vector3,
      radius: number,
      footYOverride?: number,
      isAirborne = false,
      eyeOffset = PLAYER_HEIGHT,
    ) => {
      const bound = PLAYABLE_BOUND;
      pos.x = Math.max(-bound, Math.min(bound, pos.x));
      pos.z = Math.max(-bound, Math.min(bound, pos.z));

      const footY = footYOverride !== undefined ? footYOverride : pos.y - eyeOffset;
      const headY = footY + eyeOffset;

      // Grounded players smoothly auto-step up 1-block ledges (if headroom clears);
      // airborne players must jump close to the top before crossing the side wall (prevents clipping inside blocks!)
      const stepLimit = isAirborne ? footY + 0.25 : footY + 1.05;
      const diag = radius * 0.7071;
      const checkSample = (ox: number, oz: number) => {
        const sx = pos.x + ox;
        const sz = pos.z + oz;
        const tY = getArenaTerrainY(sx, sz);
        const blockedByCliff = tY > stepLimit;
        const blockedByCeiling =
          !isAirborne && tY > footY + 0.08 && tY <= stepLimit && !hasHeadroomAt(sx, sz, tY, eyeOffset, radius * 0.55);
        if (tY < 0 || blockedByCliff || blockedByCeiling) {
          pushOutFromCell(pos, Math.floor(sx), Math.floor(sz), radius);
        }
      };
      checkSample(0, 0);
      checkSample(radius, 0);
      checkSample(-radius, 0);
      checkSample(0, radius);
      checkSample(0, -radius);
      checkSample(diag, diag);
      checkSample(diag, -diag);
      checkSample(-diag, diag);
      checkSample(-diag, -diag);

      // Two-pass AABB collision resolution prevents corner-snagging & climbing penetration into crates/walls/boulders
      const rSq = radius * radius;
      for (let pass = 0; pass < 2; pass++) {
        let moved = false;
        for (let i = 0; i < colliders.length; i++) {
          const c = colliders[i];
          if (c.walkSolid === false) continue;
          if (footY >= c.maxY - 0.06 || headY <= c.minY + 0.04) continue;
          if (
            pos.x + radius <= c.minX ||
            pos.x - radius >= c.maxX ||
            pos.z + radius <= c.minZ ||
            pos.z - radius >= c.maxZ
          ) {
            continue;
          }
          // Allow grounded auto-step-up onto 1-block crates/steps ONLY when headroom ON that block is clear
          if (!isAirborne && c.maxY <= footY + 1.05 && c.maxY > footY + 0.06) {
            const stepCheckX = Math.max(c.minX + 0.12, Math.min(pos.x, c.maxX - 0.12));
            const stepCheckZ = Math.max(c.minZ + 0.12, Math.min(pos.z, c.maxZ - 0.12));
            if (hasHeadroomAt(stepCheckX, stepCheckZ, c.maxY, eyeOffset, radius * 0.45)) {
              continue;
            }
          }
          // When jumping near the very top edge of a block, allow sliding cleanly onto its top face
          if (isAirborne && c.maxY <= footY + 0.25) continue;

          const cx = Math.max(c.minX, Math.min(pos.x, c.maxX));
          const cz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
          const dx = pos.x - cx;
          const dz = pos.z - cz;
          const dSq = dx * dx + dz * dz;
          if (dSq > 1e-6 && dSq < rSq) {
            const dist = Math.sqrt(dSq);
            const overlap = radius - dist;
            pos.x += (dx / dist) * overlap;
            pos.z += (dz / dist) * overlap;
            moved = true;
          } else if (dSq <= 1e-6) {
            // Exact minimum-axis push-out if player center ever touches inside a solid collider
            const dLeft = Math.abs(pos.x - c.minX);
            const dRight = Math.abs(c.maxX - pos.x);
            const dBack = Math.abs(pos.z - c.minZ);
            const dFront = Math.abs(c.maxZ - pos.z);
            const m = Math.min(dLeft, dRight, dBack, dFront);
            if (m === dLeft) pos.x = c.minX - radius;
            else if (m === dRight) pos.x = c.maxX + radius;
            else if (m === dBack) pos.z = c.minZ - radius;
            else pos.z = c.maxZ + radius;
            moved = true;
          }
        }
        if (!moved) break;
      }
    };

    const botHasLOS = (
      ax: number,
      ay: number,
      az: number,
      bx: number,
      by: number,
      bz: number,
    ): boolean => {
      const dx = bx - ax;
      const dy = by - ay;
      const dz = bz - az;
      const minRX = ax < bx ? ax : bx;
      const maxRX = ax > bx ? ax : bx;
      const minRY = ay < by ? ay : by;
      const maxRY = ay > by ? ay : by;
      const minRZ = az < bz ? az : bz;
      const maxRZ = az > bz ? az : bz;
      for (let ci = 0; ci < colliders.length; ci++) {
        const c = colliders[ci];
        if (c.walkSolid === false || c.maxY - c.minY < 0.85) continue;
        if (
          c.maxX < minRX ||
          c.minX > maxRX ||
          c.maxZ < minRZ ||
          c.minZ > maxRZ ||
          c.maxY < minRY ||
          c.minY > maxRY
        ) {
          continue;
        }
        let tMin = 0.02;
        let tMax = 0.98;
        // X slab
        if (Math.abs(dx) < 1e-6) {
          if (ax < c.minX || ax > c.maxX) continue;
        } else {
          const inv = 1 / dx;
          let t1 = (c.minX - ax) * inv;
          let t2 = (c.maxX - ax) * inv;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          if (t1 > tMin) tMin = t1;
          if (t2 < tMax) tMax = t2;
          if (tMin > tMax) continue;
        }
        // Y slab
        if (Math.abs(dy) < 1e-6) {
          if (ay < c.minY || ay > c.maxY) continue;
        } else {
          const inv = 1 / dy;
          let t1 = (c.minY - ay) * inv;
          let t2 = (c.maxY - ay) * inv;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          if (t1 > tMin) tMin = t1;
          if (t2 < tMax) tMax = t2;
          if (tMin > tMax) continue;
        }
        // Z slab
        if (Math.abs(dz) < 1e-6) {
          if (az < c.minZ || az > c.maxZ) continue;
        } else {
          const inv = 1 / dz;
          let t1 = (c.minZ - az) * inv;
          let t2 = (c.maxZ - az) * inv;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          if (t1 > tMin) tMin = t1;
          if (t2 < tMax) tMax = t2;
          if (tMin > tMax) continue;
        }
        return false;
      }
      // Also verify voxel terrain hills/cliffs do not block line-of-sight
      const segLen = Math.hypot(dx, dy, dz);
      if (segLen > 1.2) {
        const terrainSteps = Math.min(44, Math.ceil(segLen / 0.95));
        for (let s = 1; s < terrainSteps; s++) {
          const t = s / terrainSteps;
          const sx = ax + dx * t;
          const sy = ay + dy * t;
          const sz = az + dz * t;
          if (getArenaTerrainY(sx, sz) > sy + 0.04) {
            return false;
          }
        }
      }
      return true;
    };

    const isBotSpotClear = (x: number, footY: number, z: number, pad = 0.62): boolean => {
      const bound = PLAYABLE_BOUND - 1.5;
      if (Math.abs(x) > bound || Math.abs(z) > bound) return false;
      const tY = getArenaTerrainY(x, z);
      if (tY < 0.08 || tY > footY + 1.02 || tY < footY - 2.6) return false;
      const baseY = Math.max(footY, tY);
      if (!hasHeadroomAt(x, z, baseY, 1.68, pad * 0.78)) return false;
      for (let ci = 0; ci < colliders.length; ci++) {
        const c = colliders[ci];
        if (c.walkSolid === false) continue;
        if (c.maxY <= baseY + 0.16 || c.minY >= baseY + 1.68) continue;
        if (x + pad > c.minX && x - pad < c.maxX && z + pad > c.minZ && z - pad < c.maxZ) {
          return false;
        }
      }
      return true;
    };

    const findNearestClearBotSpot = (x: number, z: number, pad = 0.66): THREE.Vector3 => {
      const baseY = Math.max(0.08, getArenaTerrainY(x, z));
      if (isBotSpotClear(x, baseY, z, pad)) {
        return new THREE.Vector3(x, baseY, z);
      }
      for (const radius of [1.1, 2.0, 3.0, 4.2]) {
        for (let a = 0; a < 12; a++) {
          const ang = (a / 12) * Math.PI * 2;
          const cx = THREE.MathUtils.clamp(x + Math.sin(ang) * radius, -(ARENA_HALF - 9.5), ARENA_HALF - 9.5);
          const cz = THREE.MathUtils.clamp(z + Math.cos(ang) * radius, -(ARENA_HALF - 9.5), ARENA_HALF - 9.5);
          const cy = Math.max(0.08, getArenaTerrainY(cx, cz));
          if (isBotSpotClear(cx, cy, cz, pad)) {
            return new THREE.Vector3(cx, cy, cz);
          }
        }
      }
      return new THREE.Vector3(x, baseY, z);
    };

    const computeBotWallRepulsion = (x: number, footY: number, z: number, pad = 0.76): [number, number] => {
      let rx = 0;
      let rz = 0;
      const rSq = pad * pad;
      for (let ci = 0; ci < colliders.length; ci++) {
        const c = colliders[ci];
        if (c.walkSolid === false) continue;
        if (c.maxY <= footY + 0.16 || c.minY >= footY + 1.68) continue;
        if (x + pad <= c.minX || x - pad >= c.maxX || z + pad <= c.minZ || z - pad >= c.maxZ) continue;
        const cx = Math.max(c.minX, Math.min(x, c.maxX));
        const cz = Math.max(c.minZ, Math.min(z, c.maxZ));
        const dx = x - cx;
        const dz = z - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq > 1e-5 && dSq < rSq) {
          const d = Math.sqrt(dSq);
          const w = (pad - d) / pad;
          rx += (dx / d) * w;
          rz += (dz / d) * w;
        }
      }
      // Subtle repulsion from steep terrain cliffs & water dropoffs
      const probeR = 0.85;
      for (let k = 0; k < 4; k++) {
        const ox = k === 0 ? probeR : k === 1 ? -probeR : 0;
        const oz = k === 2 ? probeR : k === 3 ? -probeR : 0;
        const tY = getArenaTerrainY(x + ox, z + oz);
        if (tY < 0.08 || tY > footY + 1.02) {
          rx -= (ox / probeR) * 0.55;
          rz -= (oz / probeR) * 0.55;
        }
      }
      return [rx, rz];
    };

    const steerBotAroundWalls = (
      e: EnemyEntity,
      desiredX: number,
      desiredZ: number,
      outDir: THREE.Vector3,
    ) => {
      const len = Math.hypot(desiredX, desiredZ);
      if (len < 1e-4) {
        outDir.set(0, 0, 0);
        return;
      }
      const dx = desiredX / len;
      const dz = desiredZ / len;
      const curY = e.pos.y;
      const nearClear = isBotSpotClear(e.pos.x + dx * 0.82, curY, e.pos.z + dz * 0.82, 0.58);
      const farClear = nearClear && isBotSpotClear(e.pos.x + dx * 1.62, curY, e.pos.z + dz * 1.62, 0.58);
      if (farClear) {
        outDir.set(dx, 0, dz);
        return;
      }

      const sgn = e.wallFollowSign >= 0 ? 1 : -1;
      const angleOffsets = [
        sgn * 0.52,
        sgn * 0.98,
        sgn * 1.48,
        sgn * 2.02,
        -sgn * 0.62,
        -sgn * 1.18,
        -sgn * 1.72,
        sgn * 2.55,
      ];
      let bestScore = -1e9;
      let bestX = 0;
      let bestZ = 0;
      let chosenSign = sgn;

      for (let i = 0; i < angleOffsets.length; i++) {
        const ang = angleOffsets[i];
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const cx = dx * cosA - dz * sinA;
        const cz = dx * sinA + dz * cosA;
        const p1 = isBotSpotClear(e.pos.x + cx * 0.85, curY, e.pos.z + cz * 0.85, 0.58);
        if (!p1) continue;
        const p2 = isBotSpotClear(e.pos.x + cx * 1.65, curY, e.pos.z + cz * 1.65, 0.58);
        const p3 = p2 && isBotSpotClear(e.pos.x + cx * 2.45, curY, e.pos.z + cz * 2.45, 0.58);
        const candSign = ang >= 0 ? 1 : -1;
        const detourBonus = candSign === sgn && e.wallDetourTimer > 0 ? 2.4 : 0;
        const dotGoal = cx * dx + cz * dz;
        const score = (p3 ? 12 : p2 ? 8 : 3.5) + dotGoal * 3.1 + detourBonus;
        if (score > bestScore) {
          bestScore = score;
          bestX = cx;
          bestZ = cz;
          chosenSign = candSign;
        }
      }

      if (bestScore > -1e8) {
        if (e.wallDetourTimer <= 0 || chosenSign === sgn) {
          e.wallFollowSign = chosenSign;
          e.wallDetourTimer = Math.max(e.wallDetourTimer, 1.35);
        }
        outDir.set(bestX, 0, bestZ);
      } else {
        outDir.set(0, 0, 0);
      }
    };

    const isInsideSolidCollider = (x: number, y: number, z: number, pad = 0.6): boolean => {
      for (let ci = 0; ci < colliders.length; ci++) {
        const c = colliders[ci];
        if (c.walkSolid === false) continue;
        if (
          x + pad > c.minX &&
          x - pad < c.maxX &&
          z + pad > c.minZ &&
          z - pad < c.maxZ &&
          y + 1.65 > c.minY &&
          y + 0.25 < c.maxY
        ) {
          return true;
        }
      }
      return false;
    };

    const coverCandidates: ArenaCollider[] = [];
    let cachedCoverCollidersLen = -1;
    const ensureCoverCandidates = () => {
      if (cachedCoverCollidersLen === colliders.length) return;
      cachedCoverCollidersLen = colliders.length;
      coverCandidates.length = 0;
      for (let ci = 0; ci < colliders.length; ci++) {
        const c = colliders[ci];
        if (c.walkSolid === false) continue;
        const h = c.maxY - c.minY;
        if (h < 1.0 || h > 10.5) continue;
        const wX = c.maxX - c.minX;
        const wZ = c.maxZ - c.minZ;
        if (wX < 0.7 || wZ < 0.7 || wX > 14 || wZ > 14) continue;
        coverCandidates.push(c);
      }
    };

    const tacticalGrid = new BotTacticalGrid();

    const syncBotTacticalGrid = () => {
      tacticalGrid.ensureSynced(
        colliders,
        getArenaTerrainY,
        (x, z, fy, h, pad = 0.44) => hasHeadroomAt(x, z, fy, h, pad),
        mapId,
      );
    };

    const computeBotPath = (
      e: EnemyEntity,
      goalX: number,
      goalZ: number,
      avoidThreatSight: boolean,
      threatX = e.lastSeenPos.x,
      threatZ = e.lastSeenPos.z,
    ) => {
      syncBotTacticalGrid();
      const pFwdX = -Math.sin(yaw);
      const pFwdZ = -Math.cos(yaw);
      const ok = tacticalGrid.findPath(e.pos.x, e.pos.z, goalX, goalZ, e.waypoints, {
        threatX,
        threatZ,
        threatFwdX: pFwdX,
        threatFwdZ: pFwdZ,
        avoidThreatSight,
      });
      e.waypointIdx = 0;
      e.pathTimer = 0.85 + Math.random() * 0.3;
      if (!ok) {
        e.waypoints.length = 0;
      }
    };

    const pickSafeCoverSpot = (
      botPos: THREE.Vector3,
      threatPos: THREE.Vector3,
      out: THREE.Vector3,
      outPeek?: THREE.Vector3,
      botEntity?: EnemyEntity,
    ): boolean => {
      ensureCoverCandidates();
      syncBotTacticalGrid();
      const teammates: Array<{ x: number; z: number }> = [];
      for (let ti = 0; ti < enemies.length; ti++) {
        const other = enemies[ti];
        if (botEntity && other.id === botEntity.id) continue;
        teammates.push({ x: other.pos.x, z: other.pos.z });
        if (other.hasCoverTarget) {
          teammates.push({ x: other.coverTarget.x, z: other.coverTarget.z });
        }
      }
      const res = tacticalGrid.pickSmartCoverSpot(
        botPos,
        threatPos,
        coverCandidates,
        isBotSpotClear,
        getArenaTerrainY,
        botHasLOS,
        teammates,
        ARENA_HALF - 10,
      );
      if (botEntity) {
        botEntity.verticalPeek = res.verticalPeek;
      }
      if (!res.found) {
        if (outPeek) outPeek.copy(out);
        return false;
      }
      out.set(res.coverX, res.coverY, res.coverZ);
      if (outPeek) {
        outPeek.set(res.peekX, res.peekY, res.peekZ);
      }
      return true;
    };

    const pickFlankSpot = (
      botPos: THREE.Vector3,
      targetPos: THREE.Vector3,
      sideSign: number,
      out: THREE.Vector3,
      preferredDist = 11.5,
      botEntity?: EnemyEntity,
    ) => {
      syncBotTacticalGrid();
      const teammates: Array<{ x: number; z: number }> = [];
      const teammateAngles: number[] = [];
      for (let ti = 0; ti < enemies.length; ti++) {
        const other = enemies[ti];
        if (botEntity && other.id === botEntity.id) continue;
        teammates.push({ x: other.pos.x, z: other.pos.z });
        teammateAngles.push(Math.atan2(other.pos.x - targetPos.x, other.pos.z - targetPos.z));
        if (other.aiState === 'flank') {
          teammates.push({ x: other.patrolTarget.x, z: other.patrolTarget.z });
          teammateAngles.push(
            Math.atan2(other.patrolTarget.x - targetPos.x, other.patrolTarget.z - targetPos.z),
          );
        }
      }
      tacticalGrid.pickTacticalFlankTarget(
        {
          botX: botPos.x,
          botZ: botPos.z,
          targetX: targetPos.x,
          targetZ: targetPos.z,
          playerFwdX: -Math.sin(yaw),
          playerFwdZ: -Math.cos(yaw),
          preferredDist,
          sideSign,
          desiredSectorAngle: botEntity?.flankSectorAngle,
          teammates,
          teammateAngles,
          botHasLOS,
        },
        isBotSpotClear,
        getArenaTerrainY,
        out,
      );
      if (botEntity) {
        computeBotPath(botEntity, out.x, out.z, true, targetPos.x, targetPos.z);
      }
    };

    const pickPatrolSpot = (botPos: THREE.Vector3, out: THREE.Vector3) => {
      const maxIsland = ARENA_HALF - 11;
      for (let tries = 0; tries < 12; tries++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 7 + Math.random() * 11;
        const px = THREE.MathUtils.clamp(botPos.x + Math.sin(ang) * dist, -maxIsland, maxIsland);
        const pz = THREE.MathUtils.clamp(botPos.z + Math.cos(ang) * dist, -maxIsland, maxIsland);
        const py = getArenaTerrainY(px, pz);
        if (py >= 0.08 && isBotSpotClear(px, py, pz, 0.74)) {
          out.set(px, py, pz);
          return;
        }
      }
      out.copy(findNearestClearBotSpot(0, 0, 0.72));
    };

    const alertBotsToNoise = (
      srcX: number,
      srcY: number,
      srcZ: number,
      noiseRadius: number,
      isShotFire = false,
      shotDirX = 0,
      shotDirZ = 0,
    ) => {
      if (mode !== 'skirmish') return;
      for (let bi = 0; bi < enemies.length; bi++) {
        const bot = enemies[bi];
        if (bot.blindTimer > 0) continue;
        const dx = bot.pos.x - srcX;
        const dz = bot.pos.z - srcZ;
        const d = Math.hypot(dx, dz);
        if (d > noiseRadius || d < 0.01) continue;

        // Check if player shot roughly toward this bot (suppression!)
        if (isShotFire && d < 36) {
          const aimDot = (dx / d) * shotDirX + (dz / d) * shotDirZ;
          if (aimDot > 0.925 && botHasLOS(srcX, srcY, srcZ, bot.pos.x, bot.pos.y + 1.3, bot.pos.z)) {
            bot.suppressedTimer = Math.max(bot.suppressedTimer, 1.15);
            bot.lastSeenPos.set(srcX, srcY, srcZ);
            bot.seenTimer = Math.min(bot.seenTimer, 0.4);
          }
        }

        // Bots that already have visual contact don't need noise alert
        if (bot.seenTimer < 0.55) continue;

        // Approximate suspected position with slight realistic sound uncertainty at longer range
        const fuzz = d > 12 ? Math.min(3.2, (d - 12) * 0.14) : 0.4;
        bot.lastSeenPos.set(
          srcX + (Math.random() - 0.5) * fuzz * 2,
          srcY,
          srcZ + (Math.random() - 0.5) * fuzz * 2,
        );
        bot.seenTimer = Math.min(bot.seenTimer, 1.2);
        if (bot.aiState === 'patrol') {
          if (bot.role === 'flanker' || bot.role === 'rusher') {
            const side = Math.random() > 0.5 ? 1 : -1;
            bot.strafeDir = side;
            pickFlankSpot(bot.pos, bot.lastSeenPos, side, bot.patrolTarget, bot.weaponId === 'm870' ? 7.2 : 12.5, bot);
            bot.aiState = 'flank';
            bot.aiTimer = 3.2 + Math.random() * 1.4;
          } else {
            bot.aiState = 'alert_turn';
            bot.aiTimer = 0.85 + Math.random() * 0.35;
          }
        }
      }
    };

    const startPlayerDeath = (fallDirXZ: THREE.Vector3, pendingFinish: boolean) => {
      if (gameOver) return;
      if (playerDying) {
        if (pendingFinish) deathPendingFinish = true;
        return;
      }
      playerDying = true;
      deathPendingFinish = pendingFinish;
      deathTimer = 0;
      deathFloorHits = 0;
      deathImpactAt = -1;
      deathEyeClose = 0.04;
      soundEngine.stopAk47Foley();
      soundEngine.stopHeartbeat();
      soundEngine.playDeath(false);
      resetActiveInputs();

      deathFallDir.set(fallDirXZ.x, 0, fallDirXZ.z);
      if (deathFallDir.lengthSq() < 1e-4) {
        // Fallback: collapse backward relative to look direction
        deathFallDir.set(Math.sin(yaw), 0, Math.cos(yaw));
      } else {
        deathFallDir.normalize();
      }

      deathPos.copy(camera.position);
      clampCameraOutOfBlocks(deathPos, 0.28);
      deathVel.set(deathFallDir.x * 2.45, 0.95, deathFallDir.z * 2.45);

      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const frontDot = deathFallDir.x * fwdX + deathFallDir.z * fwdZ;
      const rightDot = deathFallDir.x * rightX + deathFallDir.z * rightZ;

      deathYawStart = yaw;
      deathPitchStart = pitch;
      deathSideSign = Math.abs(rightDot) >= 0.22 ? Math.sign(rightDot) : Math.random() > 0.5 ? 1 : -1;
      // Roll sharply toward the side the body is falling onto
      deathRollTarget =
        deathSideSign * (0.96 + Math.min(0.32, Math.abs(rightDot) * 0.34) + Math.random() * 0.14);
      // Pitch along front/back fall vector: forward collapses nose-down, backward tips skyward
      if (frontDot > 0.2) {
        deathPitchTarget = -0.78 - frontDot * 0.32;
      } else if (frontDot < -0.2) {
        deathPitchTarget = 0.36 + Math.abs(frontDot) * 0.26;
      } else {
        deathPitchTarget = -0.28 + (Math.random() - 0.5) * 0.22;
      }
      deathYawTarget = yaw - deathSideSign * (0.28 + Math.abs(rightDot) * 0.35);
      shakeTrauma = Math.max(shakeTrauma, 0.52);
    };

    let hitTimer = 0;
    let hitHeadshotTimer = 0;
    let killTimer = 0;
    let headshotBadgeTimer = 0;
    const headshotBadgeMaxDur = 0.92;
    let headshotBadgeIsKill = false;
    let headshotBadgeDmg = 0;
    let headshotBadgeLabel = 'HEADSHOT';
    let headshotBadgeWasHelmet = false;
    const triggerHeadshotBadge = (
      label: string,
      dmg: number,
      isKill: boolean,
      helmetDink = false,
    ) => {
      headshotBadgeLabel = label;
      headshotBadgeDmg = dmg;
      headshotBadgeIsKill = isKill;
      headshotBadgeWasHelmet = helmetDink;
      headshotBadgeTimer = headshotBadgeMaxDur;
    };
    const MAX_DAMAGE_NUMBERS = 20;
    type DamageNumberKind = 'body' | 'legs' | 'headshot' | 'helmet' | 'blast' | 'bullseye';
    interface FloatingDamageNumber {
      active: boolean;
      pos: THREE.Vector3;
      vel: THREE.Vector3;
      life: number;
      maxLife: number;
      baseScale: number;
      visible: boolean;
    }
    const damageNumbers: FloatingDamageNumber[] = Array.from({ length: MAX_DAMAGE_NUMBERS }, () => ({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 0.8,
      baseScale: 1,
      visible: false,
    }));
    const _dmgProj = new THREE.Vector3();
    const _dmgCamFwd = new THREE.Vector3();
    const _dmgToPt = new THREE.Vector3();
    const clearDamageNumbers = () => {
      for (let i = 0; i < damageNumbers.length; i++) {
        const dn = damageNumbers[i];
        dn.active = false;
        dn.life = 0;
        dn.visible = false;
        const el = dmgNumberRefs.current[i];
        if (el) {
          el.style.display = 'none';
          el.style.opacity = '0';
        }
      }
    };
    const spawnDamageNumber = (
      worldPos: THREE.Vector3,
      amount: number,
      kind: DamageNumberKind,
    ) => {
      if (amount <= 0) return;
      let slotIdx = -1;
      let oldestRatio = -1;
      for (let i = 0; i < damageNumbers.length; i++) {
        const dn = damageNumbers[i];
        if (!dn.active) {
          slotIdx = i;
          break;
        }
        const r = dn.life / dn.maxLife;
        if (r > oldestRatio) {
          oldestRatio = r;
          slotIdx = i;
        }
      }
      if (slotIdx === -1) return;
      const dn = damageNumbers[slotIdx];
      dn.active = true;
      dn.life = 0;
      dn.pos.set(
        worldPos.x + (Math.random() - 0.5) * 0.24,
        worldPos.y + 0.14 + Math.random() * 0.12,
        worldPos.z + (Math.random() - 0.5) * 0.24,
      );
      dn.vel.set(
        (Math.random() - 0.5) * 1.15,
        kind === 'headshot' || kind === 'helmet' || kind === 'blast' ? 2.45 : 1.9,
        (Math.random() - 0.5) * 1.15,
      );
      if (kind === 'headshot') {
        dn.maxLife = 0.92;
        dn.baseScale = 1.28;
      } else if (kind === 'helmet') {
        dn.maxLife = 0.92;
        dn.baseScale = 1.22;
      } else if (kind === 'bullseye') {
        dn.maxLife = 0.9;
        dn.baseScale = 1.25;
      } else if (kind === 'blast') {
        dn.maxLife = 0.95;
        dn.baseScale = 1.2;
      } else if (kind === 'legs') {
        dn.maxLife = 0.72;
        dn.baseScale = 0.92;
      } else {
        dn.maxLife = 0.78;
        dn.baseScale = 1.0;
      }
      const el = dmgNumberRefs.current[slotIdx];
      if (el) {
        el.textContent = `${amount}`;
        el.style.color =
          kind === 'headshot'
            ? '#ff3b30'
            : kind === 'helmet' || kind === 'bullseye'
              ? '#ffd24d'
              : kind === 'blast'
                ? '#ff8c2a'
                : kind === 'legs'
                  ? '#cfd6de'
                  : '#ffffff';
      }
    };
    let damageFlash = 0;
    let persistentBlood = 0;
    const triggerBloodHit = (dmgAmount: number) => {
      const dmgSeverity = THREE.MathUtils.clamp(dmgAmount / 45, 0.24, 1.0);
      const lowHpBoost = THREE.MathUtils.clamp((100 - hp) / 100, 0, 1) * 0.45;
      damageFlash = THREE.MathUtils.clamp(Math.max(damageFlash * 0.5, 0) + dmgSeverity + lowHpBoost * 0.65, 0, 1);
      persistentBlood = Math.max(persistentBlood, THREE.MathUtils.clamp((100 - hp) / 100, 0, 1));
      if (hp > 0) {
        soundEngine.playHurt();
      }
    };
    let banner = mode === 'skirmish' ? 'Wave 1' : 'Training Mode';
    let bannerTimer = 2.0;
    let nextId = 1;
    let waveTransitionTimer = 0;

    const getCurrentWeapon = () => primaryWeapon;

    const getPooledParticleMat = (colorHex: string): THREE.MeshBasicMaterial => {
      let mat = particleMatCache.get(colorHex);
      if (!mat) {
        mat = new THREE.MeshBasicMaterial({ color: colorHex });
        volumetricFog.applyToMaterial(mat);
        particleMatCache.set(colorHex, mat);
      }
      return mat;
    };

    const createBulletObject = (fromPlayer: boolean): THREE.Group => {
      const grp = new THREE.Group();
      const tip = new THREE.Mesh(bulletTipGeo, fromPlayer ? bulletCopperMat : enemyBulletMat);
      tip.position.z = 0.08;
      const body = new THREE.Mesh(bulletBodyGeo, fromPlayer ? bulletBrassMat : enemyBulletMat);
      body.position.z = -0.04;
      const streak = new THREE.Mesh(bulletStreakGeo, fromPlayer ? playerStreakMat : enemyStreakMat);
      streak.position.z = -0.56;
      if (fromPlayer) {
        // Defer player tracer visibility until safely ahead of camera near plane so walking/recoil never clips it
        streak.visible = false;
      }
      grp.add(tip, body, streak);
      return grp;
    };

    const spawnParticles = (pos: THREE.Vector3, colorHex: string, count: number, speed = 5.5) => {
      const mat = getPooledParticleMat(colorHex);
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(particleGeo, mat);
        m.position.copy(pos);
        dynamicGroup.add(m);
        particles.push({
          mesh: m,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * speed * 2,
            1.5 + Math.random() * speed,
            (Math.random() - 0.5) * speed * 2,
          ),
          rotVel: new THREE.Vector3(
            (Math.random() - 0.5) * 8,
            (Math.random() - 0.5) * 8,
            (Math.random() - 0.5) * 8,
          ),
          life: 0,
          maxLife: 0.35 + Math.random() * 0.32,
          gravity: 16,
          drag: 0.6,
          bounce: 0,
          baseScale: 1,
          kind: 'solid',
        });
      }
    };

    const spawnGunSmoke = (muzzlePos: THREE.Vector3, dir: THREE.Vector3) => {
      if (wallClampDist < 0.65) return;
      const muzzleDist = _tmpV1.copy(muzzlePos).sub(camera.position).dot(dir);
      const minClearOffset = Math.max(0.06, 0.68 - muzzleDist);
      for (let i = 0; i < 2; i++) {
        const sMesh = new THREE.Mesh(smokeCubeGeo, gunSmokeMats[i % gunSmokeMats.length]);
        sMesh.position.copy(muzzlePos).addScaledVector(dir, minClearOffset + i * 0.08);
        sMesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
        dynamicGroup.add(sMesh);
        particles.push({
          mesh: sMesh,
          vel: new THREE.Vector3(
            dir.x * (1.2 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.45,
            0.35 + Math.random() * 0.55,
            dir.z * (1.2 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.45,
          ),
          rotVel: new THREE.Vector3(
            (Math.random() - 0.5) * 1.8,
            (Math.random() - 0.5) * 1.8,
            (Math.random() - 0.5) * 1.8,
          ),
          life: 0,
          maxLife: 0.34 + Math.random() * 0.2,
          gravity: -0.65,
          drag: 3.4,
          bounce: 0,
          baseScale: 0.14 + i * 0.05,
          kind: 'smoke',
        });
      }
    };

    const spawnLeafBurst = (hitPoint: THREE.Vector3, _bulletDir?: THREE.Vector3) => {
      const count = 12 + Math.floor(Math.random() * 4);
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      const baseSpin = Math.random() * Math.PI * 2;
      for (let i = 0; i < count; i++) {
        const mat = leafMats[i % leafMats.length];
        const lMesh = new THREE.Mesh(leafFlakeGeo, mat);
        lMesh.position.set(
          hitPoint.x + (Math.random() - 0.5) * 0.22,
          hitPoint.y + (Math.random() - 0.5) * 0.22,
          hitPoint.z + (Math.random() - 0.5) * 0.22,
        );
        lMesh.rotation.set(
          (Math.random() - 0.5) * Math.PI,
          Math.random() * Math.PI * 2,
          (Math.random() - 0.5) * Math.PI,
        );
        dynamicGroup.add(lMesh);
        // Uniform spherical distribution (Fibonacci sphere + subtle jitter) so leaves scatter evenly in all directions
        const y = THREE.MathUtils.clamp(1 - ((i + 0.5) / count) * 2 + (Math.random() - 0.5) * 0.14, -1, 1);
        const radius = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = baseSpin + goldenAngle * i + (Math.random() - 0.5) * 0.28;
        const speed = 2.6 + Math.random() * 1.9;
        particles.push({
          mesh: lMesh,
          vel: new THREE.Vector3(
            Math.cos(theta) * radius * speed,
            y * speed,
            Math.sin(theta) * radius * speed,
          ),
          rotVel: new THREE.Vector3(
            (Math.random() - 0.5) * 9,
            (Math.random() - 0.5) * 8,
            (Math.random() - 0.5) * 9,
          ),
          life: 0,
          maxLife: 1.05 + Math.random() * 0.55,
          gravity: 0,
          drag: 1.85,
          bounce: 0,
          baseScale: 0.78 + Math.random() * 0.36,
          kind: 'leaf',
          swaySeed: Math.random() * Math.PI * 2,
        });
      }
    };

    const spawnBlockImpact = (
      hitPoint: THREE.Vector3,
      normal: THREE.Vector3,
      surface: BlockSurfaceKind = 'stone',
      createDecal = true,
    ) => {
      if (surface === 'leaves') {
        spawnLeafBurst(hitPoint);
      }
      // 1. Ricochet sparks bouncing away from face normal
      const sparkPalette = ['#fff6a6', '#ffc23b', '#ff7b24'];
      for (let i = 0; i < 6; i++) {
        const sMesh = new THREE.Mesh(particleGeo, getPooledParticleMat(sparkPalette[i % sparkPalette.length]));
        sMesh.position.copy(hitPoint).addScaledVector(normal, 0.04);
        dynamicGroup.add(sMesh);
        const spd = 2.6 + Math.random() * 4.8;
        particles.push({
          mesh: sMesh,
          vel: new THREE.Vector3(
            normal.x * spd + (Math.random() - 0.5) * 4.2,
            normal.y * spd + 0.8 + Math.random() * 2.8,
            normal.z * spd + (Math.random() - 0.5) * 4.2,
          ),
          rotVel: new THREE.Vector3(10, 10, 10),
          life: 0,
          maxLife: 0.16 + Math.random() * 0.16,
          gravity: 14,
          drag: 1.5,
          bounce: 0.3,
          baseScale: 0.36 + Math.random() * 0.28,
          kind: 'ember',
        });
      }

      // 2. Surface-tinted chipped voxel crumbs
      const chipColor =
        surface === 'wood'
          ? '#a37544'
          : surface === 'obsidian'
            ? '#2d1c42'
            : surface === 'metal'
              ? '#b9c0c8'
              : surface === 'cobble'
                ? '#74797e'
                : '#9aa0a6';
      const chipMat = getPooledParticleMat(chipColor);
      for (let i = 0; i < 4; i++) {
        const cMesh = new THREE.Mesh(particleGeo, chipMat);
        cMesh.position.copy(hitPoint).addScaledVector(normal, 0.05);
        dynamicGroup.add(cMesh);
        const spd = 1.6 + Math.random() * 3.0;
        particles.push({
          mesh: cMesh,
          vel: new THREE.Vector3(
            normal.x * spd + (Math.random() - 0.5) * 2.8,
            normal.y * spd + 1.0 + Math.random() * 2.2,
            normal.z * spd + (Math.random() - 0.5) * 2.8,
          ),
          rotVel: new THREE.Vector3(9, 9, 9),
          life: 0,
          maxLife: 0.34 + Math.random() * 0.24,
          gravity: 18,
          drag: 0.6,
          bounce: 0.25,
          baseScale: 0.42 + Math.random() * 0.25,
          kind: 'solid',
        });
      }

      // 3. Tiny pooled impact dust wisp (zero material allocation)
      const dustMesh = new THREE.Mesh(smokeCubeGeo, impactDustMat);
      dustMesh.position.copy(hitPoint).addScaledVector(normal, 0.06);
      dynamicGroup.add(dustMesh);
      particles.push({
        mesh: dustMesh,
        vel: new THREE.Vector3(normal.x * 0.8, 0.45 + Math.random() * 0.4, normal.z * 0.8),
        rotVel: new THREE.Vector3(1.5, 1.5, 1.5),
        life: 0,
        maxLife: 0.3,
        gravity: -0.4,
        drag: 3.0,
        bounce: 0,
        baseScale: 0.24,
        kind: 'smoke',
      });

      // 4. Flush bullet-hole decal on hit face using shared precompiled material
      if (createDecal) {
        if (bulletHoles.length >= 52) {
          const oldest = bulletHoles.shift();
          if (oldest) {
            dynamicGroup.remove(oldest.mesh);
          }
        }
        const holeMesh = new THREE.Mesh(bulletHoleGeo, sharedBulletHoleMat);
        holeMesh.position.copy(hitPoint).addScaledVector(normal, 0.015);
        holeMesh.lookAt(
          hitPoint.x + normal.x,
          hitPoint.y + normal.y,
          hitPoint.z + normal.z,
        );
        holeMesh.rotateZ(Math.floor(Math.random() * 4) * (Math.PI / 2));
        dynamicGroup.add(holeMesh);
        bulletHoles.push({
          mesh: holeMesh,
          life: 0,
          maxLife: 10,
        });
      }
    };

    const triggerVibration = (pattern: number[]) => {
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(pattern);
        }
      } catch {
        // Ignore on unsupported browsers
      }
    };

    const spawnExplosion = (origin: THREE.Vector3) => {
      const distToPlayer = origin.distanceTo(playerPos);
      const proximity = THREE.MathUtils.clamp(1 - distToPlayer / 28, 0.18, 1);

      // Thunderous layered sound & dynamic orange blast light
      soundEngine.playExplosion(0.4 + proximity * 0.75);
      blastFlashLight.position.set(origin.x, origin.y + 0.85, origin.z);
      blastLightIntensity = Math.max(blastLightIntensity, 24 * (0.55 + proximity * 0.85));

      // Camera shake trauma & viewmodel shock
      shakeTrauma = Math.min(1.25, shakeTrauma + 0.32 + proximity * 0.92);
      fovPunch = Math.min(7, fovPunch + proximity * 5.2);
      recoilKick = Math.min(1.4, recoilKick + proximity * 0.55);

      // Android/mobile haptic vibration feedback scaled by explosion distance
      if (distToPlayer < 6.5) {
        triggerVibration([95, 35, 175, 40, 80]);
      } else if (distToPlayer < 15) {
        triggerVibration([60, 28, 110]);
      } else {
        triggerVibration([42]);
      }

      // Close-range warm shock knockback on player
      if (distToPlayer < 7.5) {
        const pushDir = playerPos.clone().sub(origin);
        pushDir.y = 0;
        if (pushDir.lengthSq() > 0.001) {
          pushDir.normalize();
          playerVel.x += pushDir.x * (1 - distToPlayer / 7.5) * 6.5;
          playerVel.z += pushDir.z * (1 - distToPlayer / 7.5) * 6.5;
        }
        damageFlash = Math.max(damageFlash, (1 - distToPlayer / 7.5) * 0.28);
      }

      // 1. Expanding fiery Minecraft cube core flash
      const coreMat = new THREE.MeshBasicMaterial({
        color: '#fff2a6',
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      });
      const coreMesh = new THREE.Mesh(blastCoreGeo, coreMat);
      coreMesh.position.set(origin.x, origin.y + 0.45, origin.z);
      coreMesh.rotation.set(Math.random(), Math.random(), Math.random());
      dynamicGroup.add(coreMesh);
      blastEffects.push({
        mesh: coreMesh,
        mat: coreMat,
        life: 0,
        maxLife: 0.24,
        startScale: 0.85,
        endScale: 4.4,
        baseOpacity: 0.95,
      });

      // 2. Crisp Minecraft square ground shockwave ring
      const ringMat = new THREE.MeshBasicMaterial({
        color: '#ffd06b',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ringMesh = new THREE.Mesh(shockRingGeo, ringMat);
      ringMesh.position.set(origin.x, 0.08, origin.z);
      dynamicGroup.add(ringMesh);
      blastEffects.push({
        mesh: ringMesh,
        mat: ringMat,
        life: 0,
        maxLife: 0.42,
        startScale: 0.7,
        endScale: 6.8,
        baseOpacity: 0.85,
      });

      // 3. Lingering dark ground scorch decal
      const scorchMat = new THREE.MeshBasicMaterial({
        color: '#1b1a18',
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
      });
      const scorchMesh = new THREE.Mesh(scorchGeo, scorchMat);
      scorchMesh.position.set(origin.x, 0.025, origin.z);
      scorchMesh.rotation.y = Math.floor(Math.random() * 4) * (Math.PI / 2);
      dynamicGroup.add(scorchMesh);
      blastEffects.push({
        mesh: scorchMesh,
        mat: scorchMat,
        life: 0,
        maxLife: 6.5,
        startScale: 1.0,
        endScale: 1.08,
        baseOpacity: 0.58,
      });

      // 4. Classic Minecraft multi-stage billowing smoke plume (bright cloud + gray + dark soot)
      const smokePalette = ['#f4f0e8', '#d4d0c8', '#999690', '#5a5854', '#343330'];
      for (let i = 0; i < 24; i++) {
        const isHighPlume = i < 9;
        const angle = Math.random() * Math.PI * 2;
        const rad = isHighPlume ? Math.random() * 1.1 : 0.6 + Math.random() * 2.4;
        const col = smokePalette[Math.min(smokePalette.length - 1, Math.floor((i / 24) * smokePalette.length))];
        const sMat = new THREE.MeshStandardMaterial({
          color: col,
          roughness: 0.96,
          metalness: 0,
          transparent: true,
          opacity: 0.9,
        });
        const sMesh = new THREE.Mesh(smokeCubeGeo, sMat);
        sMesh.position.set(
          origin.x + Math.cos(angle) * rad * 0.55,
          origin.y + 0.25 + Math.random() * 0.6,
          origin.z + Math.sin(angle) * rad * 0.55,
        );
        sMesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
        dynamicGroup.add(sMesh);
        particles.push({
          mesh: sMesh,
          vel: new THREE.Vector3(
            Math.cos(angle) * (isHighPlume ? 1.4 + Math.random() * 1.6 : 3.2 + Math.random() * 3.8),
            isHighPlume ? 4.4 + Math.random() * 3.4 : 1.6 + Math.random() * 2.5,
            Math.sin(angle) * (isHighPlume ? 1.4 + Math.random() * 1.6 : 3.2 + Math.random() * 3.8),
          ),
          rotVel: new THREE.Vector3(
            (Math.random() - 0.5) * 2.2,
            (Math.random() - 0.5) * 2.2,
            (Math.random() - 0.5) * 2.2,
          ),
          life: 0,
          maxLife: (isHighPlume ? 1.45 : 1.1) + Math.random() * 0.75,
          gravity: -2.6, // thermal updraft buoyancy!
          drag: 2.1,
          bounce: 0,
          baseScale: (isHighPlume ? 1.15 : 0.95) + Math.random() * 0.75,
          kind: 'smoke',
          ownedMat: sMat,
        });
      }

      // 5. Glowing voxel fireballs & bouncing hot sparks
      const fireColors = ['#fff5a8', '#ffba33', '#ff6e1a', '#e83d18'];
      for (let i = 0; i < 26; i++) {
        const angle = Math.random() * Math.PI * 2;
        const spd = 4.5 + Math.random() * 9.5;
        const c = fireColors[i % fireColors.length];
        const fMesh = new THREE.Mesh(particleGeo, getPooledParticleMat(c));
        fMesh.position.set(
          origin.x + (Math.random() - 0.5) * 0.5,
          origin.y + 0.35 + Math.random() * 0.4,
          origin.z + (Math.random() - 0.5) * 0.5,
        );
        dynamicGroup.add(fMesh);
        particles.push({
          mesh: fMesh,
          vel: new THREE.Vector3(
            Math.cos(angle) * spd,
            3.2 + Math.random() * 7.8,
            Math.sin(angle) * spd,
          ),
          rotVel: new THREE.Vector3(
            (Math.random() - 0.5) * 14,
            (Math.random() - 0.5) * 14,
            (Math.random() - 0.5) * 14,
          ),
          life: 0,
          maxLife: 0.42 + Math.random() * 0.48,
          gravity: 17,
          drag: 0.85,
          bounce: 0.42,
          baseScale: 0.9 + Math.random() * 1.15,
          kind: 'ember',
        });
      }

      // 6. Heavy voxel shrapnel chunks (tnt red, stone, dark soot) with ground bounce
      const debrisColors = ['#cc3425', '#7b7d80', '#545659', '#3a2b1d'];
      for (let i = 0; i < 16; i++) {
        const angle = Math.random() * Math.PI * 2;
        const spd = 4.0 + Math.random() * 8.0;
        const dMesh = new THREE.Mesh(debrisGeo, getPooledParticleMat(debrisColors[i % debrisColors.length]));
        dMesh.position.set(origin.x, origin.y + 0.4, origin.z);
        dMesh.castShadow = true;
        dynamicGroup.add(dMesh);
        particles.push({
          mesh: dMesh,
          vel: new THREE.Vector3(
            Math.cos(angle) * spd,
            5.0 + Math.random() * 7.5,
            Math.sin(angle) * spd,
          ),
          rotVel: new THREE.Vector3(
            (Math.random() - 0.5) * 18,
            (Math.random() - 0.5) * 18,
            (Math.random() - 0.5) * 18,
          ),
          life: 0,
          maxLife: 0.85 + Math.random() * 0.65,
          gravity: 24,
          drag: 0.35,
          bounce: 0.38,
          baseScale: 0.7 + Math.random() * 0.65,
          kind: 'solid',
        });
      }
    };

    const applyPlayerBlastDamage = (origin: THREE.Vector3, maxDamage: number, maxRadius: number) => {
      if (playerDying || gameOver) return;
      const dist = origin.distanceTo(playerPos);
      if (dist >= maxRadius) return;
      const vestSpec = getArmorVestSpec(account.loadout.armor);
      const scale = Math.max(0, 1 - dist / maxRadius);
      const rawDmg = Math.max(2, Math.round(maxDamage * scale * (1 - vestSpec.stats.damageReduction * 0.65)));
      hp = Math.max(0, hp - rawDmg);
      lastDamageDir.subVectors(playerPos, origin).setY(0);
      triggerBloodHit(rawDmg);
      if (hp <= 0) {
        startPlayerDeath(lastDamageDir, true);
      }
    };

    const spawnFlashExplosion = (origin: THREE.Vector3) => {
      const distToPlayer = origin.distanceTo(playerPos);
      let playerFlashAmt = 0;
      if (
        !playerDying &&
        !gameOver &&
        distToPlayer < 16 &&
        botHasLOS(origin.x, origin.y + 0.15, origin.z, playerPos.x, playerPos.y - 0.1, playerPos.z)
      ) {
        camera.getWorldDirection(_tmpV1);
        _tmpV2.subVectors(origin, camera.position).normalize();
        const lookFactor = THREE.MathUtils.clamp((_tmpV1.dot(_tmpV2) + 0.58) / 1.58, 0.25, 1.0);
        const distFactor = THREE.MathUtils.clamp(1 - distToPlayer / 16.5, 0, 1);
        playerFlashAmt = distFactor * lookFactor;
        flashBlindTimer = Math.max(flashBlindTimer, 0.48 + playerFlashAmt * 1.38);
        shakeTrauma = Math.min(1.2, shakeTrauma + 0.18 + playerFlashAmt * 0.42);
      }
      soundEngine.playFlashbangBang(distToPlayer, playerFlashAmt);

      blastFlashLight.position.set(origin.x, origin.y + 0.65, origin.z);
      blastLightIntensity = Math.max(blastLightIntensity, 28);

      const coreMat = new THREE.MeshBasicMaterial({
        color: '#f2fcff',
        transparent: true,
        opacity: 0.98,
        depthWrite: false,
      });
      const coreMesh = new THREE.Mesh(blastCoreGeo, coreMat);
      coreMesh.position.set(origin.x, origin.y + 0.25, origin.z);
      dynamicGroup.add(coreMesh);
      blastEffects.push({
        mesh: coreMesh,
        mat: coreMat,
        life: 0,
        maxLife: 0.22,
        startScale: 0.65,
        endScale: 3.6,
        baseOpacity: 0.98,
      });

      const ringMat = new THREE.MeshBasicMaterial({
        color: '#a8f0ff',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ringMesh = new THREE.Mesh(shockRingGeo, ringMat);
      ringMesh.position.set(origin.x, Math.max(0.08, origin.y + 0.04), origin.z);
      dynamicGroup.add(ringMesh);
      blastEffects.push({
        mesh: ringMesh,
        mat: ringMat,
        life: 0,
        maxLife: 0.36,
        startScale: 0.5,
        endScale: 6.2,
        baseOpacity: 0.85,
      });

      // Blind enemy bots within 14.5m line of sight
      for (let eIdx = 0; eIdx < enemies.length; eIdx++) {
        const e = enemies[eIdx];
        const d = e.pos.distanceTo(origin);
        if (d < 14.5 && botHasLOS(origin.x, origin.y + 0.18, origin.z, e.pos.x, e.pos.y + 1.35, e.pos.z)) {
          e.blindTimer = Math.max(e.blindTimer, 3.6 * (1 - d / 16.0));
          e.hurtTimer = Math.max(e.hurtTimer, 0.8);
          _tmpV3.set(e.pos.x, e.pos.y + 1.72, e.pos.z);
          spawnParticles(_tmpV3, '#bfefff', 5, 2.8);
        }
      }
      spawnParticles(origin, '#ffffff', 12, 7.5);
    };

    const spawnWave = (waveNum: number) => {
      const count = 3 + waveNum * 2;
      const spawns = [
        [-14, -18],
        [0, -22],
        [14, -18],
        [-22, -4],
        [22, -4],
        [-18, 12],
        [18, 12],
        [-8, -26],
        [8, -26],
        [0, -10],
      ];
      for (let i = 0; i < count; i++) {
        const sp = spawns[i % spawns.length];
        const variant: 'raider' | 'heavy' = i % 3 === 2 && waveNum >= 2 ? 'heavy' : 'raider';
        const botWeapon: 'ak47' | 'm870' = (i + waveNum) % 2 === 1 ? 'm870' : 'ak47';
        const botId = nextId++;
        const rig = createEnemyBot(variant, undefined, botId, botWeapon);
        const pos = findNearestClearBotSpot(
          sp[0] + (Math.random() - 0.5) * 1.4,
          sp[1] + (Math.random() - 0.5) * 1.4,
          0.66,
        );
        const sx = pos.x;
        const sy = pos.y;
        const sz = pos.z;
        rig.group.position.copy(pos);
        volumetricFog.applyToObject(rig.group);
        dynamicGroup.add(rig.group);
        const maxHp = variant === 'heavy' ? 125 + waveNum * 15 : 65 + waveNum * 10;
        const initYaw = Math.atan2(playerPos.x - sx, playerPos.z - sz);
        const maxAmmo = botWeapon === 'm870' ? 6 : variant === 'heavy' ? 18 : 12;
        const initPatrol = new THREE.Vector3();
        pickPatrolSpot(pos, initPatrol);
        const initSign = i % 2 === 0 ? -1 : 1;
        const SQUAD_SPAWN_SECTORS = [-1.62, 1.62, -0.72, 0.72, -2.42, 2.42, -1.2, 1.2];
        const flankSectorAngle = SQUAD_SPAWN_SECTORS[i % SQUAD_SPAWN_SECTORS.length];
        const role: EnemyEntity['role'] =
          variant === 'heavy'
            ? 'anchor'
            : botWeapon === 'm870'
              ? 'rusher'
              : i % 3 === 1
                ? 'anchor'
                : 'flanker';
        const initState: BotAIState =
          Math.abs(flankSectorAngle) >= 1.15 || role === 'flanker' || role === 'rusher' ? 'flank' : 'patrol';
        const botEntity: EnemyEntity = {
          id: botId,
          rig,
          pos,
          hp: maxHp,
          maxHp,
          speed: variant === 'heavy' ? 2.15 : 3.08 + waveNum * 0.22,
          fireTimer: 0.9 + Math.random() * 1.1,
          strafeDir: flankSectorAngle >= 0 ? 1 : -1,
          variant,
          weaponId: botWeapon,
          walkPhase: Math.random() * Math.PI * 2,
          aiState: initState,
          aiTimer: 2.0 + Math.random() * 2.2,
          yaw: initYaw + (Math.random() - 0.5) * 1.4,
          lastSeenPos: playerPos.clone(),
          seenTimer: 1.5,
          coverTarget: pos.clone(),
          hasCoverTarget: false,
          peekTarget: pos.clone(),
          hasPeekTarget: false,
          hurtTimer: 0,
          crouching: false,
          ammo: maxAmmo,
          maxAmmo,
          reloadTimer: 0,
          reloadStage: 'none',
          reloadStageTimer: 0,
          reloadWasEmpty: false,
          m870ShellsLeft: 0,
          fireAlt: false,
          burstLeft: botWeapon === 'm870' ? 1 : 2 + Math.floor(Math.random() * 3),
          peekBurstCount: 0,
          stuckTimer: 0,
          coverCheckTimer: Math.random() * 0.18,
          patrolTarget: initPatrol,
          scanPhase: Math.random() * Math.PI * 2,
          glanceTimer: 1.5 + Math.random() * 2.0,
          velX: 0,
          velZ: 0,
          wallFollowSign: initSign,
          wallDetourTimer: 0,
          progressCheckTimer: 0.85,
          progressRefPos: pos.clone(),
          jukeTimer: 0,
          jukeCooldown: 0,
          jukeDir: -initSign,
          blindTimer: 0,
          helmetHp:
            rig.helmetId === 'none'
              ? 0
              : rig.helmetId === 'maska1_killa'
                ? 2
                : 1,
          helmetBroken: rig.helmetId === 'none',
          role,
          verticalPeek: false,
          waypoints: [],
          waypointIdx: 0,
          pathTimer: 0.4 + Math.random() * 0.5,
          wasSeeingPlayer: false,
          reactionTimer: 0.35,
          suppressedTimer: 0,
          evadeTimer: 0,
          evadeDirX: 0,
          evadeDirZ: 0,
          calloutTimer: 0.4 + Math.random() * 0.6,
          flankSectorAngle,
        };
        enemies.push(botEntity);
        if (initState === 'flank') {
          pickFlankSpot(
            pos,
            playerPos,
            botEntity.strafeDir,
            botEntity.patrolTarget,
            botWeapon === 'm870' ? 7.5 : 13.5,
            botEntity,
          );
        }
      }
      banner = `Wave ${waveNum}`;
      bannerTimer = 3.0;
    };

    const TARGET_HALF_RADIUS = 0.74;
    const TARGET_HALF_HEIGHT = 0.68;

    const isTargetSpotClear = (
      x: number,
      y: number,
      z: number,
      excludeTarget?: TargetEntity,
      padExtra = 0.25,
    ): boolean => {
      if (Math.abs(x) > 23 || z < -27 || z > 7) return false;
      const r = TARGET_HALF_RADIUS + padExtra;
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (c.walkSolid === false) continue;
        if (y + TARGET_HALF_HEIGHT <= c.minY || y - TARGET_HALF_HEIGHT >= c.maxY) continue;
        if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
          return false;
        }
      }
      for (let i = 0; i < targets.length; i++) {
        const other = targets[i];
        if (other === excludeTarget) continue;
        const dx = other.mesh.position.x - x;
        const dz = other.mesh.position.z - z;
        if (dx * dx + dz * dz < 2.2 * 2.2) return false;
      }
      return true;
    };

    const pickClearTargetSpot = (target: TargetEntity): void => {
      for (let attempt = 0; attempt < 40; attempt++) {
        const rx = (Math.random() - 0.5) * 38;
        const rz = -23 + Math.random() * 24;
        const groundY = Math.max(1, getArenaTerrainY(rx, rz));
        const ry = groundY + 1.1 + Math.random() * 1.45;
        if (isTargetSpotClear(rx, ry, rz, target, 0.35)) {
          target.basePos.set(rx, ry, rz);
          target.mesh.position.set(rx, ry, rz);
          const angle = Math.random() * Math.PI * 2;
          target.velX = Math.cos(angle) * target.speed;
          target.velZ = Math.sin(angle) * target.speed;
          return;
        }
      }
    };

    const spawnRangeTargets = () => {
      const rows: ReadonlyArray<[number, number, number, number, number]> = [
        [-9, 1.35, -6, 1.05, 0.25],
        [0, 1.55, -10, 1.20, 0.32],
        [9, 1.35, -6, 1.10, -0.25],
        [-15, 1.75, -18, 1.25, 0.55],
        [2, 2.05, -17, 1.35, -0.45],
        [15, 1.75, -19, 1.15, 2.65],
      ];
      for (let i = 0; i < rows.length; i++) {
        const [initX, yOff, initZ, spd, angle] = rows[i];
        let sx = initX;
        let sz = initZ;
        let sy = Math.max(1, getArenaTerrainY(sx, sz)) + yOff;
        if (!isTargetSpotClear(sx, sy, sz, undefined, 0.35)) {
          for (let attempt = 0; attempt < 30; attempt++) {
            const tx = initX + (Math.random() - 0.5) * 8;
            const tz = initZ + (Math.random() - 0.5) * 8;
            const ty = Math.max(1, getArenaTerrainY(tx, tz)) + yOff;
            if (isTargetSpotClear(tx, ty, tz, undefined, 0.35)) {
              sx = tx;
              sz = tz;
              sy = ty;
              break;
            }
          }
        }
        const mesh = new THREE.Mesh(targetGeo, targetMat);
        mesh.position.set(sx, sy, sz);
        mesh.castShadow = true;
        dynamicGroup.add(mesh);
        targets.push({
          id: nextId++,
          mesh,
          basePos: new THREE.Vector3(sx, sy, sz),
          velX: Math.cos(angle) * spd,
          velZ: Math.sin(angle) * spd,
          phase: i * 1.15,
          speed: spd,
          amp: 4.5,
          bobAmp: 0.22,
          bobSpeed: 1.05 + (i % 3) * 0.14,
        });
      }
    };

    const prepareFadeMaterials = (root: THREE.Object3D): THREE.Material[] => {
      const matMap = new Map<THREE.Material, THREE.Material>();
      const clonedList: THREE.Material[] = [];
      const cloneFadeMat = (m: THREE.Material): THREE.Material => {
        const existing = matMap.get(m);
        if (existing) return existing;
        const cm = m.clone();
        cm.transparent = true;
        cm.depthWrite = false;
        if (cm.alphaTest > 0.01) cm.alphaTest = 0.01;
        cm.needsUpdate = true;
        matMap.set(m, cm);
        clonedList.push(cm);
        return cm;
      };
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.material) return;
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map(cloneFadeMat);
        } else {
          obj.material = cloneFadeMat(obj.material);
        }
      });
      return clonedList;
    };

    const disposeGroundProp = (prop: GroundProp) => {
      dynamicGroup.remove(prop.mesh);
      if (prop.ownedFadeMats) {
        for (let i = 0; i < prop.ownedFadeMats.length; i++) {
          prop.ownedFadeMats[i].dispose();
        }
        prop.ownedFadeMats.length = 0;
      }
    };

    const clearDynamicEntities = () => {
      enemies.forEach((e) => {
        dynamicGroup.remove(e.rig.group);
        e.rig.dispose();
      });
      enemies.length = 0;
      ragdolls.forEach((rg) => {
        dynamicGroup.remove(rg.visual.group);
        rg.dispose();
      });
      ragdolls.length = 0;
      droppedWeapons.forEach((dw) => {
        dynamicGroup.remove(dw.pivot);
        dw.dispose();
      });
      droppedWeapons.length = 0;
      droppedHelmets.forEach((dh) => {
        dynamicGroup.remove(dh.pivot);
        dh.dispose();
      });
      droppedHelmets.length = 0;
      clearDamageNumbers();
      targets.forEach((t) => dynamicGroup.remove(t.mesh));
      targets.length = 0;
      projectiles.forEach((p) => dynamicGroup.remove(p.mesh));
      projectiles.length = 0;
      tntBombs.forEach((b) => {
        dynamicGroup.remove(b.mesh);
        if (b.disposeVisual) {
          b.disposeVisual();
        } else if (b.mesh instanceof THREE.Mesh && Array.isArray(b.mesh.material)) {
          b.mesh.material.forEach((m) => m.dispose());
        }
      });
      tntBombs.length = 0;
      particles.forEach((pt) => {
        dynamicGroup.remove(pt.mesh);
        pt.ownedMat?.dispose();
      });
      particles.length = 0;
      blastEffects.forEach((fx) => {
        dynamicGroup.remove(fx.mesh);
        fx.mat.dispose();
      });
      blastEffects.length = 0;
      bulletHoles.forEach((bh) => {
        dynamicGroup.remove(bh.mesh);
      });
      bulletHoles.length = 0;
      spentShells.forEach((sh) => disposeGroundProp(sh));
      spentShells.length = 0;
      droppedMags.forEach((mg) => disposeGroundProp(mg));
      droppedMags.length = 0;
      placedMeshes.forEach((pm) => dynamicGroup.remove(pm));
      placedMeshes.length = 0;
      colliders.length = 0;
      colliders.push(...arena.colliders);
      magHandoffActive = false;
      magHandoffElapsed = 0;
      magHandoffHasSample = false;
      magHandoffWasTpp = null;
      propFixedAccum = 0;
    };

    const syncPropBasis = (prop: GroundProp) => {
      const q = prop.mesh.quaternion;
      const h = prop.halfExtents;
      prop.bx.set(1, 0, 0).applyQuaternion(q);
      prop.by.set(0, 1, 0).applyQuaternion(q);
      prop.bz.set(0, 0, 1).applyQuaternion(q);
      prop.extX = Math.abs(prop.bx.x) * h.x + Math.abs(prop.by.x) * h.y + Math.abs(prop.bz.x) * h.z;
      prop.extY = Math.abs(prop.bx.y) * h.x + Math.abs(prop.by.y) * h.y + Math.abs(prop.bz.y) * h.z;
      prop.extZ = Math.abs(prop.bx.z) * h.x + Math.abs(prop.by.z) * h.y + Math.abs(prop.bz.z) * h.z;
    };

    const makeBoxInvInertia = (h: THREE.Vector3, mass = 1): THREE.Vector3 => {
      // Exact inverse inertia tensor diagonal for a uniform box: I_x = mass * (h_y^2 + h_z^2) / 3
      const ix = Math.max(1e-5, (mass * (h.y * h.y + h.z * h.z)) / 3);
      const iy = Math.max(1e-5, (mass * (h.x * h.x + h.z * h.z)) / 3);
      const iz = Math.max(1e-5, (mass * (h.x * h.x + h.y * h.y)) / 3);
      return new THREE.Vector3(1 / ix, 1 / iy, 1 / iz);
    };

    const applyInvInertiaWorld = (
      q: THREE.Quaternion,
      invI: THREE.Vector3,
      v: THREE.Vector3,
      out: THREE.Vector3,
    ) => {
      _propInvQ.copy(q).conjugate();
      out.copy(v).applyQuaternion(_propInvQ);
      out.x *= invI.x;
      out.y *= invI.y;
      out.z *= invI.z;
      out.applyQuaternion(q);
    };

    const isPropFlatOnBroadSide = (prop: GroundProp, minAlign = 0.94): boolean => {
      if (prop.kind === 'shell') {
        // Spent casings have 4 symmetric side faces (±bx, ±by) around long axis Z
        return Math.max(Math.abs(prop.bx.y), Math.abs(prop.by.y)) >= minAlign;
      }
      const h = prop.halfExtents;
      const maxH = Math.max(h.x, h.y, h.z);
      const minH = Math.min(h.x, h.y, h.z);
      if (maxH <= minH * 1.35) return true;
      if (h.y <= h.x && h.y <= h.z) return Math.abs(prop.by.y) >= minAlign;
      if (h.z <= h.x && h.z <= h.y) return Math.abs(prop.bz.y) >= minAlign;
      return Math.abs(prop.bx.y) >= minAlign;
    };

    const wakeProp = (prop: GroundProp, lift = 0) => {
      prop.settled = false;
      prop.sleepTimer = 0;
      prop.supportedTime = 0;
      prop.touchingProp = false;
      prop.stackedOnSettled = false;
      prop.supportProp = null;
      if (lift > 0 && prop.mesh.position.y <= prop.extY + 0.05) {
        prop.mesh.position.y += lift;
      }
    };

    const _wakeQueue: GroundProp[] = [];
    const wakePropsAbove = (base: GroundProp) => {
      _wakeQueue.length = 0;
      _wakeQueue.push(base);
      let head = 0;
      const checkList = (list: GroundProp[], cur: GroundProp) => {
        const bp = cur.mesh.position;
        for (let wi = 0; wi < list.length; wi++) {
          const other = list[wi];
          if (other === cur) continue;
          if (other.supportProp === cur) {
            other.supportProp = null;
            other.stackedOnSettled = false;
            if (other.settled) {
              wakeProp(other, 0);
              _wakeQueue.push(other);
            }
            continue;
          }
          if (!other.settled) continue;
          const op = other.mesh.position;
          const dy = op.y - bp.y;
          if (
            dy > 0 &&
            dy < cur.extY + other.extY + 0.08 &&
            Math.abs(op.x - bp.x) < cur.extX + other.extX + 0.05 &&
            Math.abs(op.z - bp.z) < cur.extZ + other.extZ + 0.05
          ) {
            wakeProp(other, 0);
            _wakeQueue.push(other);
          }
        }
      };
      while (head < _wakeQueue.length) {
        const cur = _wakeQueue[head++];
        checkList(droppedMags, cur);
        checkList(spentShells, cur);
      }
      _wakeQueue.length = 0;
    };

    const clampPropAngVel = (prop: GroundProp) => {
      const maxW = prop.kind === 'shell' ? 32 : 20;
      const wSq = prop.angVel.lengthSq();
      if (wSq > maxW * maxW) {
        prop.angVel.multiplyScalar(maxW / Math.sqrt(wSq));
      }
    };

    const applyPropBulletHit = (
      prop: GroundProp,
      hitPoint: THREE.Vector3,
      dir: THREE.Vector3,
      powerScale: number,
      nowTime: number,
    ) => {
      const isMag = prop.kind === 'mag';
      wakeProp(prop, isMag ? 0.028 : 0.02);
      wakePropsAbove(prop);
      prop.bounces = 0;

      // Snappy directional launch + slight upward pop so resting props lift off the floor cleanly
      const fwdSpeed = (isMag ? 4.4 : 6.2) * powerScale;
      const upSpeed = (isMag ? 2.5 : 3.4) * powerScale;
      _bulletPropImpulse
        .copy(dir)
        .multiplyScalar(fwdSpeed * prop.mass);
      _bulletPropImpulse.y += upSpeed * prop.mass;

      prop.vel.addScaledVector(_bulletPropImpulse, 1 / prop.mass);

      // Exact off-center torque impulse so shooting the edge/tip flips & spins realistically
      _bulletPropR.subVectors(hitPoint, prop.mesh.position);
      _bulletPropTorque.crossVectors(_bulletPropR, _bulletPropImpulse);
      applyInvInertiaWorld(prop.mesh.quaternion, prop.invInertia, _bulletPropTorque, _bulletPropDeltaW);
      prop.angVel.addScaledVector(_bulletPropDeltaW, isMag ? 0.48 : 0.65);

      // Subtle random micro-tumble so dead-center hits still look lively & organic
      prop.angVel.x += (Math.random() - 0.5) * (isMag ? 3.5 : 9.0);
      prop.angVel.y += (Math.random() - 0.5) * (isMag ? 2.8 : 7.0);
      prop.angVel.z += (Math.random() - 0.5) * (isMag ? 3.5 : 9.0);
      clampPropAngVel(prop);

      spawnParticles(hitPoint, '#ffe394', isMag ? 6 : 4, isMag ? 4.6 : 3.8);
      if (nowTime - lastPropHitSoundAt >= 0.045) {
        lastPropHitSoundAt = nowTime;
        if (isMag) soundEngine.playMagDrop(powerScale > 1.2);
        else soundEngine.playShellClink(powerScale > 1.2);
      }

      // Gently jostle nearby resting shells/mags so hitting one feels tactile across a pile
      const rippleR = isMag ? 0.4 : 0.3;
      const rippleRSq = rippleR * rippleR;
      const checkRipple = (list: GroundProp[]) => {
        for (let ri = 0; ri < list.length; ri++) {
          const other = list[ri];
          if (other === prop) continue;
          _bulletPropR.subVectors(other.mesh.position, hitPoint);
          const dSq = _bulletPropR.lengthSq();
          if (dSq > 1e-6 && dSq < rippleRSq) {
            const dist = Math.sqrt(dSq);
            const falloff = (1 - dist / rippleR) * powerScale;
            wakeProp(other, 0.015 * falloff);
            const invD = 1 / dist;
            other.vel.x += _bulletPropR.x * invD * falloff * 1.45;
            other.vel.z += _bulletPropR.z * invD * falloff * 1.45;
            other.vel.y += falloff * 1.25;
            other.angVel.x += (Math.random() - 0.5) * 6 * falloff;
            other.angVel.z += (Math.random() - 0.5) * 6 * falloff;
            clampPropAngVel(other);
          }
        }
      };
      checkRipple(droppedMags);
      checkRipple(spentShells);
    };

    const hitGroundPropsWithSegment = (
      origin: THREE.Vector3,
      dir: THREE.Vector3,
      maxDist: number,
      powerScale: number,
      nowTime: number,
    ) => {
      if (maxDist <= 1e-4) return;
      const testList = (list: GroundProp[], pad: number) => {
        for (let gi = 0; gi < list.length; gi++) {
          const prop = list[gi];
          const p = prop.mesh.position;
          const relX = origin.x - p.x;
          const relY = origin.y - p.y;
          const relZ = origin.z - p.z;

          // Transform ray origin & dir into prop's local OBB space
          _bulletPropLocalO.set(
            relX * prop.bx.x + relY * prop.bx.y + relZ * prop.bx.z,
            relX * prop.by.x + relY * prop.by.y + relZ * prop.by.z,
            relX * prop.bz.x + relY * prop.bz.y + relZ * prop.bz.z,
          );
          _bulletPropLocalD.set(
            dir.x * prop.bx.x + dir.y * prop.bx.y + dir.z * prop.bx.z,
            dir.x * prop.by.x + dir.y * prop.by.y + dir.z * prop.by.z,
            dir.x * prop.bz.x + dir.y * prop.bz.y + dir.z * prop.bz.z,
          );

          const hx = prop.halfExtents.x + pad;
          const hy = prop.halfExtents.y + pad;
          const hz = prop.halfExtents.z + pad;

          let tMin = 0;
          let tMax = maxDist;
          const oArr = [_bulletPropLocalO.x, _bulletPropLocalO.y, _bulletPropLocalO.z];
          const dArr = [_bulletPropLocalD.x, _bulletPropLocalD.y, _bulletPropLocalD.z];
          const hArr = [hx, hy, hz];
          let missed = false;

          for (let axis = 0; axis < 3; axis++) {
            const oa = oArr[axis];
            const da = dArr[axis];
            const ha = hArr[axis];
            if (Math.abs(da) < 1e-6) {
              if (oa < -ha || oa > ha) {
                missed = true;
                break;
              }
            } else {
              const invD = 1 / da;
              let t1 = (-ha - oa) * invD;
              let t2 = (ha - oa) * invD;
              if (t1 > t2) {
                const tmp = t1;
                t1 = t2;
                t2 = tmp;
              }
              if (t1 > tMin) tMin = t1;
              if (t2 < tMax) tMax = t2;
              if (tMin > tMax) {
                missed = true;
                break;
              }
            }
          }
          if (missed) continue;

          _bulletPropHit.copy(origin).addScaledVector(dir, tMin);
          applyPropBulletHit(prop, _bulletPropHit, dir, powerScale, nowTime);
        }
      };

      testList(droppedMags, 0.05);
      testList(spentShells, 0.065);
    };

    const splashGroundProps = (impactPoint: THREE.Vector3, powerScale: number, nowTime: number) => {
      const radius = 0.52 * Math.min(1.35, Math.max(0.9, powerScale));
      const radiusSq = radius * radius;
      let playedSound = false;

      const nudgeList = (list: GroundProp[]) => {
        for (let gi = 0; gi < list.length; gi++) {
          const prop = list[gi];
          _bulletPropR.subVectors(prop.mesh.position, impactPoint);
          const dSq = _bulletPropR.lengthSq();
          if (dSq >= radiusSq) continue;
          const dist = Math.sqrt(Math.max(1e-6, dSq));
          const falloff = (1 - dist / radius) * powerScale;
          if (falloff <= 0.08) continue;

          const isMag = prop.kind === 'mag';
          wakeProp(prop, isMag ? 0.022 * falloff : 0.018 * falloff);
          wakePropsAbove(prop);
          const invD = 1 / dist;
          const horiz = (isMag ? 2.4 : 3.6) * falloff;
          prop.vel.x += _bulletPropR.x * invD * horiz;
          prop.vel.z += _bulletPropR.z * invD * horiz;
          prop.vel.y += (isMag ? 1.9 : 2.9) * falloff;

          // Tilt away from the bullet splash point
          const spin = (isMag ? 7.5 : 14.0) * falloff;
          prop.angVel.x += _bulletPropR.z * invD * spin + (Math.random() - 0.5) * 3.0 * falloff;
          prop.angVel.z += -_bulletPropR.x * invD * spin + (Math.random() - 0.5) * 3.0 * falloff;
          clampPropAngVel(prop);

          if (!playedSound && nowTime - lastPropSplashAt >= 0.07) {
            playedSound = true;
            lastPropSplashAt = nowTime;
            if (isMag) soundEngine.playMagDrop(powerScale > 1.2);
            else soundEngine.playShellClink(powerScale > 1.2);
          }
        }
      };

      nudgeList(droppedMags);
      nudgeList(spentShells);
    };

    const ensurePropSpawnClear = (camPos: THREE.Vector3, target: THREE.Vector3, pad: number) => {
      _propDir.subVectors(target, camPos);
      const dist = _propDir.length();
      if (dist <= 1e-4) return;
      _propDir.multiplyScalar(1 / dist);
      // Only clip against solid blocks/terrain walls (never invisible bush/tree leaf AABBs)
      const hit = raycastColliders(camPos, _propDir, dist + pad, false);
      if (hit) {
        const safeDist = Math.max(0.08, hit.dist - pad);
        target.copy(camPos).addScaledVector(_propDir, safeDist);
      }
      if (target.y < pad) target.y = pad;
    };

    const withFpsCameraTransform = <T,>(fn: (fpsOrigin: THREE.Vector3, fpsQuat: THREE.Quaternion, fpsFwd: THREE.Vector3) => T): T => {
      if (!hasFpsEyePose) {
        camera.getWorldDirection(_fpsAimDir);
        return fn(camera.position, camera.quaternion, _fpsAimDir);
      }
      const needSwap =
        camera.position.distanceToSquared(_fpsEyePos) > 1e-8 ||
        Math.abs(camera.quaternion.dot(_fpsEyeQuat)) < 0.999999;
      if (needSwap) {
        _savedCamPos.copy(camera.position);
        _savedCamQuat.copy(camera.quaternion);
        camera.position.copy(_fpsEyePos);
        camera.quaternion.copy(_fpsEyeQuat);
        camera.updateMatrixWorld();
      }
      try {
        return fn(_fpsEyePos, _fpsEyeQuat, _fpsAimDir);
      } finally {
        if (needSwap) {
          camera.position.copy(_savedCamPos);
          camera.quaternion.copy(_savedCamQuat);
          camera.updateMatrixWorld();
        }
      }
    };

    const spawnSpentShell = () => {
      if (!ak47Rig) return;
      const cloned = ak47Rig.cloneShellObject();
      if (!cloned) return;
      const isAwp = primaryWeapon.id === 'awp';
      const useThirdPersonWeapon =
        cameraModeRef.current !== 'fps' && !(isAwp && adsBlend > 0.72);

      withFpsCameraTransform((fpsPos, fpsQuat, fpsFwd) => {
        let clearOrigin = fpsPos;
        if (useThirdPersonWeapon) {
          const curEyeH = THREE.MathUtils.lerp(PLAYER_HEIGHT, CROUCH_HEIGHT, crouchBlend);
          fpBody.group.position.set(playerPos.x, Math.max(0, playerPos.y - curEyeH), playerPos.z);
          fpBody.group.rotation.y = yaw;
          _propClearOrigin.copy(fpsPos);
          _propClearOrigin.y -= 0.34;
          clearOrigin = _propClearOrigin;
        }

        const hasPortTransform = useThirdPersonWeapon
          ? fpBody.getShellWorldTransform(_propPos, _propPortQuat)
          : ak47Rig!.getShellWorldTransform(_propPos, _propPortQuat);

        if (!hasPortTransform) {
          _propPortQuat.copy(fpsQuat);
          _propFwd.copy(fpsFwd);
          _propRight.crossVectors(_propFwd, _up);
          if (_propRight.lengthSq() < 1e-6) {
            _propRight.set(1, 0, 0).applyQuaternion(fpsQuat);
          }
          _propRight.normalize();
          _propCamUp.crossVectors(_propRight, _propFwd).normalize();
          _propPos
            .copy(clearOrigin)
            .addScaledVector(_propFwd, 0.42)
            .addScaledVector(_propRight, 0.16)
            .addScaledVector(_propCamUp, useThirdPersonWeapon ? 0.02 : -0.09);
        } else {
          // Align ejection basis directly to the gun receiver & ejection port tilt during fire/bolt animations
          _propFwd.set(0, 0, -1).applyQuaternion(_propPortQuat).normalize();
          _propRight.set(1, 0, 0).applyQuaternion(_propPortQuat).normalize();
          _propCamUp.set(0, 1, 0).applyQuaternion(_propPortQuat).normalize();
        }

        const { mesh, halfExtents } = cloned;
        const minHalf = Math.min(halfExtents.x, halfExtents.y, halfExtents.z);
        ensurePropSpawnClear(clearOrigin, _propPos, minHalf + 0.015);
        mesh.position.copy(_propPos);

        // Start aligned directly inside the receiver's ejection port opening with subtle extractor rim deflection
        _propTmpQuat.setFromEuler(
          new THREE.Euler(
            0.12 + (Math.random() - 0.5) * 0.12,
            -0.3 + (Math.random() - 0.5) * 0.18,
            (Math.random() - 0.5) * 0.24,
            'YXZ',
          ),
        );
        mesh.quaternion.copy(_propPortQuat).multiply(_propTmpQuat);
        dynamicGroup.add(mesh);

        // Realistic right-and-rearward ejection arc: clears out of the port hole & never falls forward ahead of the gun
        const ejectRight = (isAwp ? 2.15 : 2.7) + Math.random() * (isAwp ? 0.45 : 0.65);
        const ejectUp = (isAwp ? 1.35 : 1.65) + Math.random() * (isAwp ? 0.35 : 0.45);
        const ejectFwd = -((isAwp ? 1.4 : 1.3) + Math.random() * (isAwp ? 0.45 : 0.55));
        const vel = new THREE.Vector3()
          .addScaledVector(_propRight, ejectRight)
          .addScaledVector(_propCamUp, ejectUp)
          .addScaledVector(_propFwd, ejectFwd);
        vel.x += playerHorizVel.x * 0.85;
        vel.z += playerHorizVel.z * 0.85;
        vel.y += playerVel.y * 0.5;

        if (spentShells.length >= 48) {
          const oldest = spentShells.shift();
          if (oldest) {
            wakePropsAbove(oldest);
            disposeGroundProp(oldest);
          }
        }

        // Spin end-over-end relative to the weapon's ejection port frame
        const angVel = new THREE.Vector3(
          (Math.random() > 0.5 ? 1 : -1) * (18 + Math.random() * 11),
          -(14 + Math.random() * 10),
          (Math.random() - 0.5) * 14,
        ).applyQuaternion(_propPortQuat);

        const shellProp: GroundProp = {
          mesh,
          halfExtents: halfExtents.clone(),
          invInertia: makeBoxInvInertia(halfExtents, 1.0),
          mass: 1.0,
          minHalf,
          vel,
          angVel,
          bx: new THREE.Vector3(1, 0, 0),
          by: new THREE.Vector3(0, 1, 0),
          bz: new THREE.Vector3(0, 0, 1),
          extX: halfExtents.x,
          extY: halfExtents.y,
          extZ: halfExtents.z,
          bounce: 0.48,
          friction: 0.42,
          bounces: 0,
          sleepTimer: 0,
          supportedTime: 0,
          touchingProp: false,
          stackedOnSettled: false,
          supportProp: null,
          settled: false,
          life: 0,
          maxLife: 16,
          fadeSec: 2.0,
          kind: 'shell',
        };
        syncPropBasis(shellProp);
        spentShells.push(shellProp);
      });
    };

    const spawnDroppedMag = (
      exactWorldPos?: THREE.Vector3,
      exactWorldQuat?: THREE.Quaternion,
      exactVel?: THREE.Vector3,
      exactAngVel?: THREE.Vector3,
      useThirdPersonWeapon = cameraModeRef.current !== 'fps' && tppCamBlend > 0.35,
    ) => {
      // Dropped empty magazine uses the weapon's real original magazine geometry (AK-47 / AI AWP)
      if ((primaryWeapon.id !== 'ak47' && primaryWeapon.id !== 'awp') || !ak47Rig) return;
      const cloned = (useThirdPersonWeapon ? fpBody.cloneMagObject() : null) ?? ak47Rig.cloneMagObject();
      if (!cloned) return;

      withFpsCameraTransform((fpsPos, _fpsQuat, fpsFwd) => {
        _propFwd.copy(fpsFwd);
        _propRight.crossVectors(_propFwd, _up).normalize();

        let clearOrigin = fpsPos;
        if (useThirdPersonWeapon) {
          const curEyeH = THREE.MathUtils.lerp(PLAYER_HEIGHT, CROUCH_HEIGHT, crouchBlend);
          fpBody.group.position.set(playerPos.x, Math.max(0, playerPos.y - curEyeH), playerPos.z);
          fpBody.group.rotation.y = yaw;
          _propClearOrigin.copy(fpsPos);
          _propClearOrigin.y -= 0.34;
          clearOrigin = _propClearOrigin;
        }

        const { mesh, halfExtents } = cloned;
        const minHalf = Math.min(halfExtents.x, halfExtents.y, halfExtents.z);

        if (exactWorldPos && exactWorldQuat) {
          _propPos.copy(exactWorldPos);
          mesh.quaternion.copy(exactWorldQuat);
        } else if (
          useThirdPersonWeapon
            ? fpBody.getDroppedMagWorldTransform(_propPos, mesh.quaternion)
            : ak47Rig!.getDroppedMagWorldTransform(_propPos, mesh.quaternion)
        ) {
          // Matched directly to the animated hand-held magazine bone of the active rig
        } else if (ak47Rig!.getDroppedMagWorldTransform(_propPos, mesh.quaternion)) {
          // Fallback to FPS rig transform if TPP weapon rig is still loading
        } else {
          _propPos
            .copy(clearOrigin)
            .addScaledVector(_propFwd, 0.42)
            .addScaledVector(_propRight, 0.04);
          _propPos.y -= 0.28;
          mesh.quaternion.setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ'));
        }

        ensurePropSpawnClear(clearOrigin, _propPos, minHalf + 0.03);
        mesh.position.copy(_propPos);
        dynamicGroup.add(mesh);

        const vel = new THREE.Vector3();
        if (exactVel && exactVel.lengthSq() > 0.01) {
          vel.copy(exactVel);
          // Clamp extreme frame-spike velocities while preserving exact release trajectory
          const spd = vel.length();
          if (spd > 4.2) vel.multiplyScalar(4.2 / spd);
        } else {
          vel
            .addScaledVector(_propFwd, 0.55)
            .addScaledVector(_propRight, -0.2);
          vel.y = -1.1;
          vel.addScaledVector(playerVel, 0.55);
        }

        const angVel = new THREE.Vector3();
        if (exactAngVel && exactAngVel.lengthSq() > 0.01) {
          angVel.copy(exactAngVel);
          const wLen = angVel.length();
          if (wLen > 14) angVel.multiplyScalar(14 / wLen);
        } else {
          angVel.set(-5.0, 0.8, -2.5);
        }

        if (droppedMags.length >= 10) {
          const oldest = droppedMags.shift();
          if (oldest) {
            wakePropsAbove(oldest);
            disposeGroundProp(oldest);
          }
        }
        const magProp: GroundProp = {
          mesh,
          halfExtents: halfExtents.clone(),
          invInertia: makeBoxInvInertia(halfExtents, 4.0),
          mass: 4.0,
          minHalf,
          vel,
          angVel,
          bx: new THREE.Vector3(1, 0, 0),
          by: new THREE.Vector3(0, 1, 0),
          bz: new THREE.Vector3(0, 0, 1),
          extX: halfExtents.x,
          extY: halfExtents.y,
          extZ: halfExtents.z,
          bounce: 0.24,
          friction: 0.62,
          bounces: 0,
          sleepTimer: 0,
          supportedTime: 0,
          touchingProp: false,
          stackedOnSettled: false,
          supportProp: null,
          settled: false,
          life: 0,
          maxLife: 24,
          fadeSec: 2.5,
          kind: 'mag',
        };
        syncPropBasis(magProp);
        droppedMags.push(magProp);
      });
    };

    const stepMagHandoff = (useThirdPersonMag: boolean, stepDt: number) => {
      if (!reloadWasEmpty || !reloading || (primaryWeapon.id !== 'ak47' && primaryWeapon.id !== 'awp')) {
        magHandoffActive = false;
        magHandoffHasSample = false;
        magHandoffWasTpp = null;
        return;
      }
      const isAwp = primaryWeapon.id === 'awp';
      const activeAnimTime = useThirdPersonMag
        ? fpBody.getActiveActionTime()
        : (ak47Rig ? ak47Rig.getActiveActionTime() : 0);
      // In ai_awp.reload / reload_ads, the mag pulls straight down out of the magwell (0.60-0.70s),
      // swings sideways with the left hand (0.70-0.78s), and separates/flies off right after 0.78-0.80s.
      // Wait until it clears the receiver (0.72s) before sampling velocity, then release right at 0.78s.
      if (isAwp && activeAnimTime < 0.72) {
        magHandoffHasSample = false;
        magHandoffElapsed = 0;
        return;
      }
      const hasSample = useThirdPersonMag
        ? fpBody.getDroppedMagWorldTransform(_currMagPos, _currMagQuat)
        : Boolean(ak47Rig && ak47Rig.getDroppedMagWorldTransform(_currMagPos, _currMagQuat));
      if (!hasSample) return;
      if (!magHandoffHasSample || magHandoffWasTpp !== useThirdPersonMag) {
        _prevMagPos.copy(_currMagPos);
        _prevMagQuat.copy(_currMagQuat);
        magHandoffHasSample = true;
        magHandoffWasTpp = useThirdPersonMag;
        magHandoffElapsed = 0;
        if (!(isAwp && activeAnimTime >= 1.04)) return;
      }
      magHandoffElapsed += stepDt;
      const readyToRelease = isAwp
        ? (activeAnimTime >= 0.78 && magHandoffElapsed >= 0.04) || activeAnimTime >= 1.04
        : magHandoffElapsed >= 0.055;
      if (readyToRelease) {
        const invDt = 1 / Math.max(0.008, stepDt);
        _magHandoffVel.subVectors(_currMagPos, _prevMagPos).multiplyScalar(invDt);
        // Extract exact shortest-arc angular velocity from animated bone quaternion delta
        _deltaMagQuat.copy(_prevMagQuat).conjugate();
        _deltaMagQuat.premultiply(_currMagQuat);
        if (_deltaMagQuat.w < 0) {
          _deltaMagQuat.x = -_deltaMagQuat.x;
          _deltaMagQuat.y = -_deltaMagQuat.y;
          _deltaMagQuat.z = -_deltaMagQuat.z;
          _deltaMagQuat.w = -_deltaMagQuat.w;
        }
        const sinHalf = Math.sqrt(
          _deltaMagQuat.x * _deltaMagQuat.x +
            _deltaMagQuat.y * _deltaMagQuat.y +
            _deltaMagQuat.z * _deltaMagQuat.z,
        );
        if (sinHalf > 1e-4) {
          const angle = 2 * Math.atan2(sinHalf, _deltaMagQuat.w);
          const wScale = (angle * invDt) / sinHalf;
          _magHandoffAngVel.set(
            _deltaMagQuat.x * wScale,
            _deltaMagQuat.y * wScale,
            _deltaMagQuat.z * wScale,
          );
        } else {
          _magHandoffAngVel.set(0, 0, 0);
        }
        ak47Rig?.setAdditionalMagHidden(true);
        fpBody.setAdditionalMagHidden(true);
        magDroppedThisReload = true;
        magHandoffActive = false;
        magHandoffHasSample = false;
        magHandoffWasTpp = null;
        spawnDroppedMag(_currMagPos, _currMagQuat, _magHandoffVel, _magHandoffAngVel, useThirdPersonMag);
      } else {
        _prevMagPos.copy(_currMagPos);
        _prevMagQuat.copy(_currMagQuat);
      }
    };

    const resetMatch = () => {
      clearDynamicEntities();
      playerDying = false;
      deathPendingFinish = false;
      deathTimer = 0;
      deathEyeClose = 0;
      vmPivot.visible = cameraModeRef.current === 'fps';
      tppSafeArmDist = 2.35;
      tppSmoothStrafeLag = 0;
      tppSmoothSprintBlend = 0;
      tppCamBlend = cameraModeRef.current !== 'fps' ? 1 : 0;
      lastThirdPersonMode = cameraModeRef.current;
      camera.fov = DEFAULT_GAME_FOV;
      camera.updateProjectionMatrix();
      updateEyelidOverlayDom(0);
      const startX = 0;
      const startZ = 18;
      const startGroundY = Math.max(0, getArenaTerrainY(startX, startZ));
      playerPos.set(startX, startGroundY + PLAYER_HEIGHT, startZ);
      playerVel.set(0, 0, 0);
      playerHorizVel.set(0, 0, 0);
      yaw = 0;
      pitch = 0;
      grounded = true;
      hp = 100;
      ammo = primaryWeapon.magSize;
      reloading = false;
      reloadTimer = 0;
      reloadWasEmpty = false;
      m870ReloadShellsRemaining = 0;
      magDroppedThisReload = false;
      pendingAwpShell = false;
      pendingAkShellTimers.length = 0;
      fireCooldown = 0;
      boltDelayTimer = -1;
      pendingEmptyReloadTimer = -1;
      recoilKick = 0;
      sprayHeat = 0;
      sprayPauseTimer = 0;
      shotsInBurst = 0;
      recoilCamPitch = 0;
      recoilCamYaw = 0;
      recoilCamRoll = 0;
      recoilTargetPitch = 0;
      recoilTargetYaw = 0;
      recoilTargetRoll = 0;
      recoilRecoverHoldTimer = 0;
      weaponRecoilZ = 0;
      recoilTargetZ = 0;
      recoilVmPitch = 0;
      recoilVmPitchTarget = 0;
      recoilVmRoll = 0;
      recoilVmRollTarget = 0;
      shakeTrauma = 0;
      fovPunch = 0;
      fovPunchTarget = 0;
      blastLightIntensity = 0;
      blastFlashLight.intensity = 0;
      muzzleFlashTimer = 0;
      muzzleLightIntensity = 0;
      muzzleFlashLight.intensity = 0;
      adsBlend = 0;
      wallClampDist = 65;
      reloadCamKickPitch = 0;
      reloadCamKickYaw = 0;
      reloadCamKickRoll = 0;
      reloadCamKickZ = 0;
      reloadVelPitch = 0;
      reloadVelYaw = 0;
      reloadVelRoll = 0;
      reloadVelZ = 0;
      moveBlend = 0;
      crouchBlend = 0;
      inputRef.current.crouching = false;
      setCrouchActive(false);
      stridePhase = 0;
      groundedBlend = 1;
      wasGrounded = true;
      strafeTilt = 0;
      landDip = 0;
      landVel = 0;
      lookInertiaX = 0;
      lookInertiaY = 0;
      kitCharges = tacticalKit.charges;
      medkits = MEDKIT_START_CHARGES;
      medkitCooldown = 0;
      healFlash = 0;
      flashBlindTimer = 0;
      score = 0;
      kills = 0;
      headshots = 0;
      shotsFired = 0;
      shotsHit = 0;
      wave = 1;
      timeLeft = RANGE_DURATION;
      gameOver = false;
      hitTimer = 0;
      hitHeadshotTimer = 0;
      killTimer = 0;
      headshotBadgeTimer = 0;
      headshotBadgeIsKill = false;
      headshotBadgeWasHelmet = false;
      damageFlash = 0;
      waveTransitionTimer = 0;
      pausedRef.current = false;
      soundEngine.stopHeartbeat();
      playPlayerWeaponAction(
        primaryWeapon.id === 'm870'
          ? 'animation.m870.fp.draw'
          : `animation.${weaponAnimPrefix}.draw`,
      );
      setResult(null);

      if (mode === 'skirmish') {
        spawnWave(1);
      } else {
        spawnRangeTargets();
        banner = 'Training Mode';
        bannerTimer = 2.6;
      }
    };

    restartSignalRef.current = resetMatch;

    // Scratch vectors (reused every frame for zero GC pressure)
    const _fwd = new THREE.Vector3();
    const _right = new THREE.Vector3();
    const _aimDir = new THREE.Vector3();
    const _moveVec = new THREE.Vector3();
    const _up = new THREE.Vector3(0, 1, 0);
    const _projQuat = new THREE.Quaternion();
    const _projTarget = new THREE.Vector3();
    const _camAnimRot = new THREE.Vector3();
    const _camAnimEuler = new THREE.Euler(0, 0, 0, 'ZYX');
    const _camEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    const _tmpV1 = new THREE.Vector3();
    const _tmpV2 = new THREE.Vector3();
    const _tmpV3 = new THREE.Vector3();
    const _tmpV4 = new THREE.Vector3();
    const _tmpPrevPos = new THREE.Vector3();
    const _tmpSegDir = new THREE.Vector3();
    const _muzzlePos = new THREE.Vector3();
    const _rayDir = new THREE.Vector3();
    const _bulletDir = new THREE.Vector3();
    const _tppAnchor = new THREE.Vector3();
    const _tppShoulder = new THREE.Vector3();
    const _tppDesired = new THREE.Vector3();
    const _tppArmDir = new THREE.Vector3();
    const _tppCamPos = new THREE.Vector3();
    const _tppTargetPt = new THREE.Vector3();
    const _probeOrigin = new THREE.Vector3();
    const _terrainHitPt = new THREE.Vector3();
    const _terrainHitNorm = new THREE.Vector3();
    const _breechOrigin = new THREE.Vector3();
    const _barrelDir = new THREE.Vector3();
    const _barrelDelta = new THREE.Vector3();
    const _frontLookMat = new THREE.Matrix4();
    const _frontCamQuat = new THREE.Quaternion();
    const _frontLookTarget = new THREE.Vector3();
    const _hsInvMat = new THREE.Matrix4();
    const _hsLocalStart = new THREE.Vector3();
    const _hsLocalEnd = new THREE.Vector3();
    const _hsSegEnd = new THREE.Vector3();
    let tppCamInitialized = false;

    const intersectSegmentLocalAABB = (
      start: THREE.Vector3,
      end: THREE.Vector3,
      minX: number,
      minY: number,
      minZ: number,
      maxX: number,
      maxY: number,
      maxZ: number,
    ): number => {
      let tMin = 0;
      let tMax = 1;
      const dx = end.x - start.x;
      if (Math.abs(dx) < 1e-6) {
        if (start.x < minX || start.x > maxX) return -1;
      } else {
        const inv = 1 / dx;
        let t1 = (minX - start.x) * inv;
        let t2 = (maxX - start.x) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return -1;
      }
      const dy = end.y - start.y;
      if (Math.abs(dy) < 1e-6) {
        if (start.y < minY || start.y > maxY) return -1;
      } else {
        const inv = 1 / dy;
        let t1 = (minY - start.y) * inv;
        let t2 = (maxY - start.y) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return -1;
      }
      const dz = end.z - start.z;
      if (Math.abs(dz) < 1e-6) {
        if (start.z < minZ || start.z > maxZ) return -1;
      } else {
        const inv = 1 / dz;
        let t1 = (minZ - start.z) * inv;
        let t2 = (maxZ - start.z) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return -1;
      }
      return tMin;
    };

    const raycastEnemyHitZone = (
      e: EnemyEntity,
      segStart: THREE.Vector3,
      segDir: THREE.Vector3,
      segLen: number,
      maxDist: number,
    ): { dist: number; zone: 'head' | 'body' | 'legs' } | null => {
      if (segLen <= 1e-4) return null;
      const scale = e.rig.scaleMultiplier || 1;
      const broadR = 0.78 * scale;
      const botTopY = e.pos.y + (e.crouching ? 1.85 : 2.38) * scale;
      _hsSegEnd.copy(segStart).addScaledVector(segDir, segLen);

      const segXZx = _hsSegEnd.x - segStart.x;
      const segXZz = _hsSegEnd.z - segStart.z;
      const segXZLenSq = segXZx * segXZx + segXZz * segXZz;
      if (segXZLenSq > 1e-6) {
        const uBroad = THREE.MathUtils.clamp(
          ((e.pos.x - segStart.x) * segXZx + (e.pos.z - segStart.z) * segXZz) / segXZLenSq,
          0,
          1,
        );
        const bx = segStart.x + segXZx * uBroad - e.pos.x;
        const bz = segStart.z + segXZz * uBroad - e.pos.z;
        if (bx * bx + bz * bz > broadR * broadR) return null;
        const minSegY = Math.min(segStart.y, _hsSegEnd.y);
        const maxSegY = Math.max(segStart.y, _hsSegEnd.y);
        if (maxSegY < e.pos.y - 0.08 || minSegY > botTopY) return null;
      } else {
        const bx = segStart.x - e.pos.x;
        const bz = segStart.z - e.pos.z;
        if (bx * bx + bz * bz > broadR * broadR) return null;
      }

      // Sync exact animated bone world transforms (standing, crouching, yaw, aimPitch, flinch)
      e.rig.group.updateMatrixWorld(true);

      let bestU = maxDist / segLen;
      let bestZone: 'head' | 'body' | 'legs' | null = null;

      // 1. Exact 3D Head OBB in Bedrock pixel coords (head cube is [-4..4, 0..8, -4..4] + tiny hat/helmet margin)
      _hsInvMat.copy(e.rig.humanoid.head.matrixWorld).invert();
      _hsLocalStart.copy(segStart).applyMatrix4(_hsInvMat);
      _hsLocalEnd.copy(_hsSegEnd).applyMatrix4(_hsInvMat);
      const uHead = intersectSegmentLocalAABB(
        _hsLocalStart,
        _hsLocalEnd,
        -4.35,
        -0.25,
        -4.35,
        4.35,
        8.65,
        4.35,
      );
      if (uHead >= 0 && uHead <= bestU) {
        bestU = uHead;
        bestZone = 'head';
      }

      // 2. Exact 3D Torso & Upper Shoulders OBB in body bone pixel coords (body cube is [-4..4, -12..0, -2..2])
      _hsInvMat.copy(e.rig.humanoid.body.matrixWorld).invert();
      _hsLocalStart.copy(segStart).applyMatrix4(_hsInvMat);
      _hsLocalEnd.copy(_hsSegEnd).applyMatrix4(_hsInvMat);
      const uBody = intersectSegmentLocalAABB(
        _hsLocalStart,
        _hsLocalEnd,
        -6.2,
        -12.5,
        -3.7,
        6.2,
        0.15,
        3.7,
      );
      if (uBody >= 0 && uBody < bestU) {
        bestU = uBody;
        bestZone = 'body';
      }

      // 3. Legs cylinder (below waist down to feet)
      const legR = 0.36 * scale;
      const legTopY = e.pos.y + (e.crouching ? 0.62 : 0.78) * scale;
      if (segXZLenSq > 1e-6) {
        const ax = segStart.x - e.pos.x;
        const az = segStart.z - e.pos.z;
        const cTerm = ax * ax + az * az - legR * legR;
        const bTerm = 2 * (ax * segXZx + az * segXZz);
        const disc = bTerm * bTerm - 4 * segXZLenSq * cTerm;
        if (disc >= 0) {
          const sqrtDisc = Math.sqrt(disc);
          const uLeg = Math.max(0, (-bTerm - sqrtDisc) / (2 * segXZLenSq));
          if (uLeg >= 0 && uLeg < bestU) {
            const ly = segStart.y + (_hsSegEnd.y - segStart.y) * uLeg;
            if (ly >= e.pos.y - 0.05 && ly <= legTopY) {
              bestU = uLeg;
              bestZone = 'legs';
            }
          }
        }
      }

      if (!bestZone) return null;
      return { dist: bestU * segLen, zone: bestZone };
    };

    const finishGame = (victory: boolean) => {
      if (gameOver) return;
      gameOver = true;
      soundEngine.stopAk47Foley();
      soundEngine.stopHeartbeat();
      if (document.pointerLockElement) {
        lastPointerLockExitAtRef.current = performance.now();
        document.exitPointerLock?.();
      }
      const accuracy = shotsFired > 0 ? Math.min(100, Math.round((shotsHit / shotsFired) * 100)) : 0;
      const xpEarned = mode === 'skirmish' ? (victory ? 120 : 45) + kills * 18 + headshots * 8 : 0;
      const coinsEarned = mode === 'skirmish' ? (victory ? 180 : 60) + kills * 20 + headshots * 10 : 0;
      const full = onFinishMatch({
        mode,
        victory,
        score: mode === 'target_range' ? 0 : score,
        kills,
        headshots,
        wave,
        accuracy,
        xpEarned,
        coinsEarned,
      });
      setResult(full);
      soundEngine.playClaim();
    };

    const raycastColliders = (
      origin: THREE.Vector3,
      dir: THREE.Vector3,
      maxDist: number,
      includeLeaves: boolean,
    ): { dist: number; point: THREE.Vector3; normal: THREE.Vector3; collider: ArenaCollider } | null => {
      let bestDist = maxDist;
      let bestCol: ArenaCollider | null = null;
      let bestNx = 0;
      let bestNy = 0;
      let bestNz = 0;

      const invDx = Math.abs(dir.x) > 1e-6 ? 1 / dir.x : 1e9;
      const invDy = Math.abs(dir.y) > 1e-6 ? 1 / dir.y : 1e9;
      const invDz = Math.abs(dir.z) > 1e-6 ? 1 / dir.z : 1e9;

      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (!includeLeaves && c.walkSolid === false) continue;

        let tmin = 0;
        let tmax = bestDist;
        let nx = 0;
        let ny = 0;
        let nz = 0;

        // X slab
        const tx1 = (c.minX - origin.x) * invDx;
        const tx2 = (c.maxX - origin.x) * invDx;
        const tNearX = Math.min(tx1, tx2);
        const tFarX = Math.max(tx1, tx2);
        if (tNearX > tmin) {
          tmin = tNearX;
          nx = dir.x > 0 ? -1 : 1;
          ny = 0;
          nz = 0;
        }
        tmax = Math.min(tmax, tFarX);
        if (tmin > tmax) continue;

        // Y slab
        const ty1 = (c.minY - origin.y) * invDy;
        const ty2 = (c.maxY - origin.y) * invDy;
        const tNearY = Math.min(ty1, ty2);
        const tFarY = Math.max(ty1, ty2);
        if (tNearY > tmin) {
          tmin = tNearY;
          nx = 0;
          ny = dir.y > 0 ? -1 : 1;
          nz = 0;
        }
        tmax = Math.min(tmax, tFarY);
        if (tmin > tmax) continue;

        // Z slab
        const tz1 = (c.minZ - origin.z) * invDz;
        const tz2 = (c.maxZ - origin.z) * invDz;
        const tNearZ = Math.min(tz1, tz2);
        const tFarZ = Math.max(tz1, tz2);
        if (tNearZ > tmin) {
          tmin = tNearZ;
          nx = 0;
          ny = 0;
          nz = dir.z > 0 ? -1 : 1;
        }
        tmax = Math.min(tmax, tFarZ);
        if (tmin > tmax) continue;

        if (tmin > 0 && tmin < bestDist) {
          bestDist = tmin;
          bestCol = c;
          bestNx = nx;
          bestNy = ny;
          bestNz = nz;
        }
      }

      if (!bestCol) return null;
      return {
        dist: bestDist,
        point: origin.clone().addScaledVector(dir, bestDist),
        normal: new THREE.Vector3(bestNx, bestNy, bestNz),
        collider: bestCol,
      };
    };

    // Exact 3D DDA traversal across voxel terrain columns (hits both horizontal tops & vertical cliff faces)
    const raycastTerrain = (
      origin: THREE.Vector3,
      dir: THREE.Vector3,
      maxDist: number,
      outPoint: THREE.Vector3,
      outNormal: THREE.Vector3,
    ): number => {
      if (maxDist <= 0) return -1;
      const ox = origin.x;
      const oy = origin.y;
      const oz = origin.z;
      const dx = dir.x;
      const dy = dir.y;
      const dz = dir.z;

      let ix = Math.floor(ox);
      let iz = Math.floor(oz);

      const stepX = dx > 1e-8 ? 1 : dx < -1e-8 ? -1 : 0;
      const stepZ = dz > 1e-8 ? 1 : dz < -1e-8 ? -1 : 0;
      const tDeltaX = stepX !== 0 ? Math.abs(1 / dx) : Infinity;
      const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dz) : Infinity;

      let tMaxX =
        stepX > 0 ? (ix + 1 - ox) / dx : stepX < 0 ? (ix - ox) / dx : Infinity;
      let tMaxZ =
        stepZ > 0 ? (iz + 1 - oz) / dz : stepZ < 0 ? (iz - oz) / dz : Infinity;
      if (tMaxX < 0) tMaxX = 0;
      if (tMaxZ < 0) tMaxZ = 0;

      let t = 0;
      let lastAxis: 'none' | 'x' | 'z' = 'none';

      for (let iter = 0; iter < 192; iter++) {
        const nextT = Math.min(tMaxX, tMaxZ, maxDist);
        const rawTop = getArenaTerrainY(ix, iz);
        const surfY = rawTop >= 0 ? rawTop : ISLAND_WATER_Y;
        const yAtT = oy + dy * t;

        if (yAtT <= surfY + 1e-5) {
          if (lastAxis !== 'none') {
            outPoint.set(ox + dx * t, yAtT, oz + dz * t);
            if (lastAxis === 'x') outNormal.set(-stepX, 0, 0);
            else outNormal.set(0, 0, -stepZ);
            return t;
          }
          if (dy <= 1e-5) {
            outPoint.set(ox, surfY, oz);
            outNormal.set(0, 1, 0);
            return 0;
          }
        } else if (dy < -1e-6) {
          const tTop = (surfY - oy) / dy;
          if (tTop >= t - 1e-5 && tTop <= nextT + 1e-5) {
            const tHit = Math.max(t, Math.min(nextT, tTop));
            outPoint.set(ox + dx * tHit, surfY, oz + dz * tHit);
            outNormal.set(0, 1, 0);
            return tHit;
          }
        }

        if (nextT >= maxDist - 1e-6) break;

        if (tMaxX <= tMaxZ) {
          t = tMaxX;
          ix += stepX;
          tMaxX += tDeltaX;
          lastAxis = 'x';
        } else {
          t = tMaxZ;
          iz += stepZ;
          tMaxZ += tDeltaZ;
          lastAxis = 'z';
        }
      }
      return -1;
    };

    const getDeathFloorY = (x: number, z: number, curY: number, radius: number): number => {
      const limitY = curY + 0.14;
      let bestSurf = ISLAND_WATER_Y;
      const r = radius * 0.78;
      const sampleCell = (sx: number, sz: number) => {
        const raw = getArenaTerrainY(sx, sz);
        const top = raw >= 0 ? raw : ISLAND_WATER_Y;
        if (top <= limitY && top > bestSurf) bestSurf = top;
      };
      sampleCell(x, z);
      sampleCell(x + r, z);
      sampleCell(x - r, z);
      sampleCell(x, z + r);
      sampleCell(x, z - r);
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (c.walkSolid === false) continue;
        if (c.maxY <= bestSurf || c.maxY > limitY) continue;
        if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
          bestSurf = c.maxY;
        }
      }
      return bestSurf + radius;
    };

    const clampCameraOutOfBlocks = (pos: THREE.Vector3, radius: number) => {
      const bound = PLAYABLE_BOUND;
      pos.x = Math.max(-bound, Math.min(bound, pos.x));
      pos.z = Math.max(-bound, Math.min(bound, pos.z));
      const rSq = radius * radius;

      for (let pass = 0; pass < 2; pass++) {
        const minIx = Math.floor(pos.x - radius);
        const maxIx = Math.floor(pos.x + radius);
        const minIz = Math.floor(pos.z - radius);
        const maxIz = Math.floor(pos.z + radius);
        for (let iz = minIz; iz <= maxIz; iz++) {
          for (let ix = minIx; ix <= maxIx; ix++) {
            const rawTop = getArenaTerrainY(ix, iz);
            const topY = rawTop >= 0 ? rawTop : ISLAND_WATER_Y;
            const bMinX = ix;
            const bMaxX = ix + 1;
            const bMinZ = iz;
            const bMaxZ = iz + 1;
            const cx = Math.max(bMinX, Math.min(pos.x, bMaxX));
            const cy = Math.min(pos.y, topY);
            const cz = Math.max(bMinZ, Math.min(pos.z, bMaxZ));
            const dx = pos.x - cx;
            const dy = pos.y - cy;
            const dz = pos.z - cz;
            const dSq = dx * dx + dy * dy + dz * dz;
            if (dSq > 1e-8 && dSq < rSq) {
              const dist = Math.sqrt(dSq);
              const push = radius - dist;
              pos.x += (dx / dist) * push;
              pos.y += (dy / dist) * push;
              pos.z += (dz / dist) * push;
            } else if (dSq <= 1e-8) {
              const dTop = topY - pos.y;
              const dLeft = pos.x - bMinX;
              const dRight = bMaxX - pos.x;
              const dBack = pos.z - bMinZ;
              const dFront = bMaxZ - pos.z;
              const minHoriz = Math.min(dLeft, dRight, dBack, dFront);
              if (dTop <= minHoriz + 0.15) {
                pos.y = topY + radius;
              } else if (minHoriz === dLeft) {
                pos.x = bMinX - radius;
              } else if (minHoriz === dRight) {
                pos.x = bMaxX + radius;
              } else if (minHoriz === dBack) {
                pos.z = bMinZ - radius;
              } else {
                pos.z = bMaxZ + radius;
              }
            }
          }
        }

        for (let i = 0; i < colliders.length; i++) {
          const c = colliders[i];
          if (c.walkSolid === false) continue;
          if (
            pos.x + radius <= c.minX ||
            pos.x - radius >= c.maxX ||
            pos.y + radius <= c.minY ||
            pos.y - radius >= c.maxY ||
            pos.z + radius <= c.minZ ||
            pos.z - radius >= c.maxZ
          ) {
            continue;
          }
          const cx = Math.max(c.minX, Math.min(pos.x, c.maxX));
          const cy = Math.max(c.minY, Math.min(pos.y, c.maxY));
          const cz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
          const dx = pos.x - cx;
          const dy = pos.y - cy;
          const dz = pos.z - cz;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq > 1e-8 && dSq < rSq) {
            const dist = Math.sqrt(dSq);
            const push = radius - dist;
            pos.x += (dx / dist) * push;
            pos.y += (dy / dist) * push;
            pos.z += (dz / dist) * push;
          } else if (dSq <= 1e-8) {
            const dLeft = pos.x - c.minX;
            const dRight = c.maxX - pos.x;
            const dBottom = pos.y - c.minY;
            const dTop = c.maxY - pos.y;
            const dBack = pos.z - c.minZ;
            const dFront = c.maxZ - pos.z;
            const m = Math.min(dLeft, dRight, dBottom, dTop, dBack, dFront);
            if (m === dTop) pos.y = c.maxY + radius;
            else if (m === dBottom) pos.y = c.minY - radius;
            else if (m === dLeft) pos.x = c.minX - radius;
            else if (m === dRight) pos.x = c.maxX + radius;
            else if (m === dBack) pos.z = c.minZ - radius;
            else pos.z = c.maxZ + radius;
          }
        }
      }
    };

    const isReloadAction = (anim: string | null): boolean =>
      anim === `animation.${weaponAnimPrefix}.reload` ||
      anim === `animation.${weaponAnimPrefix}.reload_ads` ||
      anim === `animation.${weaponAnimPrefix}.tacreload` ||
      anim === `animation.${weaponAnimPrefix}.tacreload_ads` ||
      anim === 'animation.m870.fp.reload_start' ||
      anim === 'animation.m870.fp.reload' ||
      anim === 'animation.m870.fp.reload_finish' ||
      anim === 'animation.m870.fp.reload_empty_finish';

    const isInspectAction = (anim: string | null): boolean =>
      anim === `animation.${weaponAnimPrefix}.inspect` ||
      anim === `animation.${weaponAnimPrefix}.emptyinspect` ||
      anim === 'animation.m870.fp.inspect';

    const isFireAction = (anim: string | null): boolean =>
      anim === `animation.${weaponAnimPrefix}.fire` ||
      anim === `animation.${weaponAnimPrefix}.fire2` ||
      anim === 'animation.m870.shoot.nsight';

    const triggerReload = () => {
      const w = getCurrentWeapon();
      const activeAnim = ak47Rig?.getActiveAction() ?? null;
      // Lock out reload if already reloading, waiting for AWP last-shot recoil to settle, or if inspect animation has not ended
      if (
        reloading ||
        pendingEmptyReloadTimer >= 0 ||
        isReloadAction(activeAnim) ||
        isInspectAction(activeAnim) ||
        ammo >= w.magSize
      ) {
        return;
      }
      boltDelayTimer = -1;
      pendingEmptyReloadTimer = -1;
      const isEmpty = ammo <= 0;
      reloadWasEmpty = isEmpty;
      magDroppedThisReload = false;
      magHandoffActive = false;
      magHandoffElapsed = 0;
      magHandoffHasSample = false;
      magHandoffWasTpp = null;
      fpBody.setAdditionalMagHidden(false);
      reloading = true;
      if (w.id === 'm870') {
        m870ReloadShellsRemaining = Math.max(1, w.magSize - ammo);
        // Padded safety timeout; real per-shell reload transitions are driven by onActionFinished
        reloadTimer = 0.46 + m870ReloadShellsRemaining * 0.61 + (isEmpty ? 1.01 : 0.66) + 0.8;
        if (ak47Rig) {
          playPlayerWeaponAction('animation.m870.fp.reload_start');
        } else {
          soundEngine.playReload();
        }
        return;
      }
      reloadTimer = isEmpty ? w.emptyReloadSec : w.reloadSec;
      const clipName = isEmpty
        ? adsBlend > 0.4
          ? `animation.${weaponAnimPrefix}.reload_ads`
          : `animation.${weaponAnimPrefix}.reload`
        : adsBlend > 0.4
          ? `animation.${weaponAnimPrefix}.tacreload_ads`
          : `animation.${weaponAnimPrefix}.tacreload`;
      if (ak47Rig) {
        playPlayerWeaponAction(clipName);
      } else {
        soundEngine.playReload();
        if (isEmpty && (w.id === 'ak47' || w.id === 'awp')) spawnDroppedMag();
      }
    };

    const findClosestCrosshairDist = (
      origin: THREE.Vector3,
      dir: THREE.Vector3,
      maxDist: number,
      minEntityDist = 0.35,
    ): number => {
      const wallHit = raycastColliders(origin, dir, maxDist, false);
      let best = wallHit ? wallHit.dist : maxDist;

      const terrainDist = raycastTerrain(origin, dir, best, _terrainHitPt, _terrainHitNorm);
      if (terrainDist >= 0 && terrainDist < best) {
        best = terrainDist;
      }

      if (mode === 'skirmish') {
        for (let ei = 0; ei < enemies.length; ei++) {
          const e = enemies[ei];
          const ex = e.pos.x - origin.x;
          const ey = e.pos.y + 1.15 - origin.y;
          const ez = e.pos.z - origin.z;
          const along = ex * dir.x + ey * dir.y + ez * dir.z;
          if (along <= minEntityDist || along >= best) continue;
          const px = origin.x + dir.x * along;
          const py = origin.y + dir.y * along;
          const pz = origin.z + dir.z * along;
          const dx = px - e.pos.x;
          const dz = pz - e.pos.z;
          if (dx * dx + dz * dz <= 0.64 * 0.64 && py >= e.pos.y - 0.05 && py <= e.pos.y + 2.3) {
            best = along;
          }
        }
      } else {
        for (let ti = 0; ti < targets.length; ti++) {
          const t = targets[ti];
          const tx = t.mesh.position.x - origin.x;
          const ty = t.mesh.position.y - origin.y;
          const tz = t.mesh.position.z - origin.z;
          const along = tx * dir.x + ty * dir.y + tz * dir.z;
          if (along <= minEntityDist || along >= best) continue;
          const px = origin.x + dir.x * along - t.mesh.position.x;
          const py = origin.y + dir.y * along - t.mesh.position.y;
          const pz = origin.z + dir.z * along - t.mesh.position.z;
          if (px * px + py * py + pz * pz <= 0.88 * 0.88) {
            best = along;
          }
        }
      }
      return best;
    };

    const setMuzzleFlashLayer = (layer: 0 | 1) => {
      if (lastMuzzleFlashLayer === layer) return;
      lastMuzzleFlashLayer = layer;
      muzzleFlashMesh.traverse((o) => {
        o.layers.set(layer);
      });
    };

    // Keeps world-space muzzle flash & point light safely clear of the camera near plane and close cover
    const syncMuzzleFlashTransform = () => {
      const isTppMuzzle =
        cameraModeRef.current !== 'fps' && tppCamBlend > 0.35;
      if (isTppMuzzle) {
        setMuzzleFlashLayer(0);
        if (muzzleFlashTimer <= 0) {
          muzzleFlashMesh.visible = false;
          return;
        }
        if (!fpBody.getMuzzleWorldPosition(_muzzlePos)) {
          _muzzlePos.copy(playerPos).addScaledVector(_aimDir, 0.75).addScaledVector(_right, 0.24);
          _muzzlePos.y -= 0.22;
        }
        const mfGroundY = getArenaTerrainY(_muzzlePos.x, _muzzlePos.z);
        if (_muzzlePos.y < mfGroundY + 0.04) {
          _muzzlePos.y = mfGroundY + 0.04;
        }
        muzzleFlashMesh.position.copy(_muzzlePos);
        muzzleFlashMesh.visible = true;
        muzzleFlashLight.position.copy(_muzzlePos).addScaledVector(_aimDir, 0.16);
        return;
      }

      setMuzzleFlashLayer(1);
      if (muzzleFlashTimer <= 0 || !ak47Rig || wallClampDist < 0.48) {
        muzzleFlashMesh.visible = false;
        return;
      }
      ak47Rig.getMuzzleWorldPosition(_muzzlePos);
      const rawAlong = _tmpV1.copy(_muzzlePos).sub(camera.position).dot(_aimDir);
      const maxAlong = wallClampDist - 0.14;
      if (rawAlong < 0.42) {
        muzzleFlashMesh.visible = false;
        return;
      }
      if (rawAlong > maxAlong) {
        if (maxAlong < 0.44) {
          muzzleFlashMesh.visible = false;
          return;
        }
        _muzzlePos.copy(camera.position).addScaledVector(_aimDir, maxAlong);
      }
      muzzleFlashMesh.position.copy(_muzzlePos);
      muzzleFlashMesh.visible = true;
      muzzleFlashLight.position.copy(_muzzlePos).addScaledVector(_aimDir, 0.18);
    };

    const fireWeapon = () => {
      const w = getCurrentWeapon();
      if (reloading || fireCooldown > 0) return;
      if (ammo <= 0) {
        triggerReload();
        return;
      }

      // Check before incrementing so the very first shot before recoil/spray is 100% pinpoint on crosshair
      const isCleanFirstShot = shotsInBurst === 0 && sprayHeat <= 0.04;

      ammo -= 1;
      shotsInBurst += 1;
      fireCooldown = 1 / w.fireRate;
      const spreadAdsMult = THREE.MathUtils.lerp(1, w.adsSpreadMult, adsBlend);
      const recoilAdsMult = THREE.MathUtils.lerp(1, w.adsRecoilMult, adsBlend);
      // Crouching stabilizes stance: significantly reduces recoil kick, spread, and spray heat buildup
      const recoilCrouchMult = THREE.MathUtils.lerp(1, 0.58, crouchBlend);
      const spreadCrouchMult = THREE.MathUtils.lerp(1, 0.68, crouchBlend);
      const heatCrouchMult = THREE.MathUtils.lerp(1, 0.72, crouchBlend);

      // Escalate spread & recoil continuously as the player keeps firing longer without pausing
      const burstShotNorm = Math.max(0, shotsInBurst - 1) / Math.max(1, w.magSize - 1);
      const spreadEscalation = 1 + Math.pow(burstShotNorm, 1.15) * w.spraySpreadRamp;
      const recoilEscalation = 1 + Math.pow(burstShotNorm, 1.1) * w.sprayRecoilRamp;

      sprayHeat = Math.min(1, sprayHeat + w.sprayHeatPerShot * (adsBlend > 0.4 ? 0.78 : 1) * heatCrouchMult);
      sprayPauseTimer = 0.18;

      // Clean straight vertical FPS recoil climb with zero camera shake, zero horizontal rattle, and zero tilt
      const [patPitch] = getRecoilPatternStep(w.id, shotsInBurst - 1);
      const patternScale =
        (1 + Math.pow(burstShotNorm, 1.15) * (w.sprayRecoilRamp * 0.45)) *
        recoilAdsMult *
        recoilCrouchMult;
      const upKick = patPitch * patternScale;

      recoilTargetPitch = Math.min(w.recoilMaxClimb, recoilTargetPitch + upKick);
      recoilTargetYaw = 0;
      recoilCamYaw = 0;
      recoilTargetRoll = 0;
      recoilCamRoll = 0;

      // Hold recovery briefly at the apex of each shot so rapid fire climbs cleanly without sawtooth bob
      recoilRecoverHoldTimer = w.id === 'awp' ? 0.16 : w.id === 'm870' ? 0.12 : 0.095;

      // Independent weapon model kick: straight back into shoulder + crisp muzzle rise (zero shake/tilt)
      recoilTargetZ = Math.min(
        w.recoilKickback * 2.0,
        recoilTargetZ + w.recoilKickback * 0.95 * recoilCrouchMult,
      );
      const vmPitchKick =
        (w.id === 'awp' ? 0.085 : w.id === 'm870' ? 0.078 : 0.034) *
        recoilCrouchMult *
        (1 - adsBlend * 0.42);
      recoilVmPitchTarget = Math.min(0.22, recoilVmPitchTarget + vmPitchKick);
      recoilVmRollTarget = 0;
      recoilVmRoll = 0;
      recoilKick = Math.min(
        1.0,
        recoilKick + (0.24 + w.recoilVertical * 9) * recoilAdsMult * recoilCrouchMult,
      );

      muzzleFlashTimer = 0.05;
      muzzleLightIntensity = 3.6;
      fpsFireHoldTimer = Math.max(fpsFireHoldTimer, 0.24);
      shotsFired += 1;
      soundEngine.playShot(w.id);
      fpBody.triggerRecoil();

      fireAlt = !fireAlt;
      playPlayerWeaponAction(
        w.id === 'm870'
          ? 'animation.m870.shoot.nsight'
          : fireAlt
            ? `animation.${weaponAnimPrefix}.fire`
            : `animation.${weaponAnimPrefix}.fire2`,
      );
      if (w.id === 'awp') {
        pendingAwpShell = true;
        if (ammo > 0) {
          boltDelayTimer = 0.24;
        }
      } else if (w.id === 'm870') {
        // M870 red 12-gauge shell ejects on the injected `m870.pump_eject` cue as the pump racks back
      } else {
        // Sync brass casing ejection with bolt carrier full rearward peak
        pendingAkShellTimers.push(0.042);
      }

      const isFrontCamShot = cameraModeRef.current === 'front' && tppCamBlend > 0.35;
      if (isFrontCamShot) {
        // Front camera faces backward at the player; shoot forward along the player's actual yaw/pitch
        _camEuler.set(
          THREE.MathUtils.clamp(pitch + recoilCamPitch, -1.15, 1.15),
          yaw + recoilCamYaw,
          0,
          'YXZ',
        );
        _aimDir.set(0, 0, -1).applyEuler(_camEuler).normalize();
      } else {
        camera.getWorldDirection(_aimDir);
      }
      const isTppShot = cameraModeRef.current !== 'fps' && tppCamBlend > 0.35;
      if (isTppShot && fpBody.getMuzzleWorldPosition(_muzzlePos)) {
        muzzleFlashMesh.rotation.set(
          Math.random() * Math.PI,
          Math.random() * Math.PI,
          Math.random() * Math.PI,
        );
        muzzleFlashMesh.scale.setScalar(0.85 + Math.random() * 0.28);
        syncMuzzleFlashTransform();
        muzzleFlashLight.intensity = muzzleLightIntensity;
      } else {
        _muzzlePos.copy(camera.position).addScaledVector(_aimDir, Math.max(0.46, Math.min(0.85, wallClampDist - 0.14)));
        _muzzlePos.y -= 0.08;
        if (ak47Rig) {
          muzzleFlashMesh.rotation.set(
            Math.random() * Math.PI,
            Math.random() * Math.PI,
            Math.random() * Math.PI,
          );
          muzzleFlashMesh.scale.setScalar(0.78 + Math.random() * 0.28);
          syncMuzzleFlashTransform();
          muzzleFlashLight.intensity = muzzleLightIntensity;
        } else {
          muzzleFlashLight.position.copy(_muzzlePos);
          muzzleFlashLight.intensity = muzzleLightIntensity;
        }
      }

      spawnGunSmoke(_muzzlePos, _aimDir);

      // Single-projectile rifles fire dead-center on the first shot; AWP requires full scope for pinpoint accuracy
      // and scatters in a realistic radial cone when hipfired, quickscoped early, moving, or airborne.
      const isAwpShot = w.id === 'awp';
      const moveSpeedNorm = Math.min(1, Math.hypot(playerHorizVel.x, playerHorizVel.z) / 5.4);
      const airPenalty = grounded ? 0 : 1;
      const sprayAdsMult = THREE.MathUtils.lerp(1, Math.max(0.45, w.adsSpreadMult), adsBlend);
      let dynamicSpread = 0;
      if (isAwpShot) {
        const unscopedFactor = THREE.MathUtils.clamp(1 - adsBlend / 0.88, 0, 1);
        const unscopedEase = Math.pow(unscopedFactor, 1.35);
        const awpCrouchMult = THREE.MathUtils.lerp(1, 0.72, crouchBlend);
        const hipfireSpread =
          (w.spread * unscopedEase +
            sprayHeat * sprayHeat * w.maxSpraySpread * (0.2 + 0.8 * unscopedEase)) *
          awpCrouchMult;
        const moveSpread = moveSpeedNorm * (0.045 + 0.045 * unscopedEase);
        const airSpread = airPenalty * 0.14;
        dynamicSpread = hipfireSpread + moveSpread + airSpread;
      } else {
        dynamicSpread =
          isCleanFirstShot && w.pellets <= 1
            ? 0
            : (w.spread * spreadAdsMult + sprayHeat * sprayHeat * w.maxSpraySpread * sprayAdsMult) *
              spreadEscalation *
              spreadCrouchMult;
      }

      const tppPlayerPlaneDist =
        isTppShot && !isFrontCamShot
          ? Math.max(
              0.35,
              (playerPos.x - camera.position.x) * _aimDir.x +
                (playerPos.y - camera.position.y) * _aimDir.y +
                (playerPos.z - camera.position.z) * _aimDir.z +
                0.12,
            )
          : 0.35;

      for (let p = 0; p < w.pellets; p++) {
        _rayDir.copy(_aimDir);
        if (dynamicSpread > 0 || w.pellets > 1) {
          if (w.pellets > 1) {
            // Dynamic progressive shotgun spread: inner tight core pellets with outer cascading buckshot rings
            const ringIndex = p < 4 ? 0 : p < 9 ? 1 : 2;
            const ringMult = ringIndex === 0 ? 0.35 : ringIndex === 1 ? 0.75 : 1.25;
            const heatProgression = 1.0 + sprayHeat * 2.1; // wider spread dynamically as you keep firing fast
            const angle = (p / w.pellets) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
            const radius =
              p === 0 && !isCleanFirstShot
                ? Math.random() * dynamicSpread * 0.1
                : Math.max(0.012, dynamicSpread * ringMult * heatProgression * (0.35 + Math.sqrt(Math.random()) * 0.65));
            const refUpX = Math.abs(_aimDir.y) > 0.9 ? 1 : 0;
            const refUpY = Math.abs(_aimDir.y) > 0.9 ? 0 : 1;
            const rx = -_aimDir.z * refUpY;
            const ry = _aimDir.z * refUpX;
            const rz = _aimDir.x * refUpY - _aimDir.y * refUpX;
            const rLen = Math.hypot(rx, ry, rz) || 1;
            const rightX = rx / rLen;
            const rightY = ry / rLen;
            const rightZ = rz / rLen;
            const ux = rightY * _aimDir.z - rightZ * _aimDir.y;
            const uy = rightZ * _aimDir.x - rightX * _aimDir.z;
            const uz = rightX * _aimDir.y - rightY * _aimDir.x;
            const offR = Math.cos(angle) * radius;
            const offU = Math.sin(angle) * radius;
            _rayDir.x += rightX * offR + ux * offU;
            _rayDir.y += rightY * offR + uy * offU;
            _rayDir.z += rightZ * offR + uz * offU;
            _rayDir.normalize();
          } else if (isAwpShot) {
            // Circular radial cone deviation for realistic unscoped / moving AWP shots
            const theta = Math.random() * Math.PI * 2;
            const radius = (0.18 + Math.pow(Math.random(), 0.72) * 0.82) * dynamicSpread;
            const refUpX = Math.abs(_aimDir.y) > 0.9 ? 1 : 0;
            const refUpY = Math.abs(_aimDir.y) > 0.9 ? 0 : 1;
            const rx = -_aimDir.z * refUpY;
            const ry = _aimDir.z * refUpX;
            const rz = _aimDir.x * refUpY - _aimDir.y * refUpX;
            const rLen = Math.hypot(rx, ry, rz) || 1;
            const rightX = rx / rLen;
            const rightY = ry / rLen;
            const rightZ = rz / rLen;
            const ux = rightY * _aimDir.z - rightZ * _aimDir.y;
            const uy = rightZ * _aimDir.x - rightX * _aimDir.z;
            const uz = rightX * _aimDir.y - rightY * _aimDir.x;
            const offR = Math.cos(theta) * radius;
            const offU = Math.sin(theta) * radius;
            _rayDir.x += rightX * offR + ux * offU;
            _rayDir.y += rightY * offR + uy * offU;
            _rayDir.z += rightZ * offR + uz * offU;
            _rayDir.normalize();
          } else {
            _rayDir.x += (Math.random() - 0.5) * dynamicSpread;
            _rayDir.y += (Math.random() - 0.5) * dynamicSpread;
            _rayDir.z += (Math.random() - 0.5) * dynamicSpread;
            _rayDir.normalize();
          }
        }

        if (isTppShot) {
          // Converge bullets cleanly from the operator's 3D barrel onto the exact world target under center crosshair
          if (isFrontCamShot) {
            _probeOrigin.copy(playerPos);
          } else {
            _probeOrigin.copy(camera.position);
          }
          const aimDist = findClosestCrosshairDist(_probeOrigin, _rayDir, w.range, tppPlayerPlaneDist);
          _tppTargetPt.copy(_probeOrigin).addScaledVector(_rayDir, aimDist);

          _breechOrigin.set(playerPos.x, playerPos.y - 0.16, playerPos.z);
          const breechFloorY = getArenaTerrainY(_breechOrigin.x, _breechOrigin.z);
          if (_breechOrigin.y < breechFloorY + 0.12) {
            _breechOrigin.y = breechFloorY + 0.12;
          }

          if (!fpBody.getMuzzleWorldPosition(_tmpV2)) {
            _tmpV2.copy(_breechOrigin).addScaledVector(_rayDir, 0.72).addScaledVector(_right, 0.24);
          }

          // Clamp barrel spawn back if crouching/steep downward aim pushes the 3D muzzle into terrain or solid cover
          _barrelDelta.subVectors(_tmpV2, _breechOrigin);
          const barrelLen = _barrelDelta.length();
          if (barrelLen > 1e-4) {
            _barrelDir.copy(_barrelDelta).multiplyScalar(1 / barrelLen);
            const barrelWall = raycastColliders(_breechOrigin, _barrelDir, barrelLen, false);
            const barrelTerrain = raycastTerrain(
              _breechOrigin,
              _barrelDir,
              barrelWall ? barrelWall.dist : barrelLen,
              _terrainHitPt,
              _terrainHitNorm,
            );
            let maxClearLen = barrelLen;
            if (barrelWall && barrelWall.dist < maxClearLen) maxClearLen = barrelWall.dist;
            if (barrelTerrain >= 0 && barrelTerrain < maxClearLen) maxClearLen = barrelTerrain;
            if (maxClearLen < barrelLen) {
              _tmpV2.copy(_breechOrigin).addScaledVector(_barrelDir, Math.max(0.05, maxClearLen - 0.06));
            }
          }
          const muzzleGroundY = getArenaTerrainY(_tmpV2.x, _tmpV2.z);
          if (_tmpV2.y < muzzleGroundY + 0.04) {
            _tmpV2.y = muzzleGroundY + 0.04;
          }

          _bulletDir.copy(_tppTargetPt).sub(_tmpV2);
          const bulletLenSq = _bulletDir.lengthSq();
          const forwardProj = _bulletDir.dot(_rayDir);
          const invertedDownAim =
            _rayDir.y < -0.35 && bulletLenSq > 1e-4 && _bulletDir.y / Math.sqrt(bulletLenSq) > -0.1;

          if (forwardProj < 0.35 || invertedDownAim || bulletLenSq < 0.04) {
            // Very steep close downward shot where barrel reaches near/past ground target:
            // originate cleanly from shoulder breech so bullet travels straight into the ground under crosshair
            const aimFromBreech = findClosestCrosshairDist(_breechOrigin, _rayDir, w.range, 0.35);
            const safeSpawn = Math.min(0.45, Math.max(0.02, aimFromBreech * 0.25));
            _tmpV2.copy(_breechOrigin).addScaledVector(_rayDir, safeSpawn);
            _bulletDir.copy(_tppTargetPt).sub(_tmpV2);
            if (_bulletDir.dot(_rayDir) < 0.15 || _bulletDir.lengthSq() < 0.04) {
              _bulletDir.copy(_rayDir);
            } else {
              _bulletDir.normalize();
            }
          } else {
            _bulletDir.normalize();
          }
        } else {
          // Spawn and propel bullet directly along the exact crosshair ray so steep downward & close shots
          // emerge cleanly at the crosshair position and hit the exact spot aimed at
          const aimDist = findClosestCrosshairDist(camera.position, _rayDir, w.range);
          const spawnDist = Math.min(0.65, Math.max(0.02, aimDist * 0.25));
          _tmpV2.copy(camera.position).addScaledVector(_rayDir, spawnDist);
          _bulletDir.copy(_rayDir);
        }

        const mesh = createBulletObject(true);
        mesh.position.copy(_tmpV2);
        _projTarget.copy(_tmpV2).add(_bulletDir);
        mesh.lookAt(_projTarget);
        dynamicGroup.add(mesh);

        projectiles.push({
          mesh,
          pos: _tmpV2.clone(),
          vel: _bulletDir.clone().multiplyScalar(w.speed),
          life: w.range / w.speed,
          fromPlayer: true,
          damage: w.damage,
          hitLeaves: new Set<ArenaCollider>(),
          origin: _tmpV2.clone(),
          distTraveled: 0,
          maxRange: w.range,
          weaponId: w.id,
        });
      }

      const shotNoiseRadius = w.id === 'awp' ? 48 : w.id === 'ak47' ? 35 : 32;
      const aimHorizLen = Math.hypot(_aimDir.x, _aimDir.z) || 1;
      alertBotsToNoise(
        playerPos.x,
        playerPos.y,
        playerPos.z,
        shotNoiseRadius,
        true,
        _aimDir.x / aimHorizLen,
        _aimDir.z / aimHorizLen,
      );

      if (ammo === 0) {
        if (w.id === 'awp') {
          pendingEmptyReloadTimer = 0.56;
        } else {
          triggerReload();
        }
      }
    };

    const useTacticalKit = () => {
      if (kitCharges <= 0) return;
      kitCharges -= 1;
      camera.getWorldDirection(_aimDir);

      if (tacticalKit.explosive) {
        const start =
          cameraModeRef.current !== 'fps'
            ? playerPos.clone().addScaledVector(_aimDir, 0.85).addScaledVector(_right, 0.24)
            : camera.position.clone().addScaledVector(_aimDir, 0.9);
        if (tacticalKit.id === 'frag_grenade' || tacticalKit.id === 'flashbang') {
          const isFrag = tacticalKit.id === 'frag_grenade';
          const vis = isFrag ? createFragGrenadeMesh() : createFlashbangMesh();
          vis.group.position.copy(start);
          dynamicGroup.add(vis.group);
          const speed = isFrag ? 19.5 : 20.5;
          const upBoost = isFrag ? 3.6 : 3.4;
          const vel = _aimDir.clone().multiplyScalar(speed).add(new THREE.Vector3(0, upBoost, 0));
          tntBombs.push({
            kind: isFrag ? 'frag' : 'flash',
            mesh: vis.group,
            pos: start,
            vel,
            fuse: isFrag ? 1.65 : 1.3,
            smokeAccum: 0,
            bounces: 0,
            ledMat: vis.ledMat,
            disposeVisual: vis.dispose,
          });
          soundEngine.playGrenadeThrow();
        } else {
          // Clone shared TNT materials once per primed bomb so fuse blinking doesn't affect others
          const bombMats = tntMats.map((m) => m.clone());
          const mesh = new THREE.Mesh(tntGeo, bombMats);
          mesh.position.copy(start);
          mesh.castShadow = true;
          dynamicGroup.add(mesh);
          const vel = _aimDir.clone().multiplyScalar(14).add(new THREE.Vector3(0, 4.5, 0));
          tntBombs.push({
            kind: 'tnt',
            mesh,
            pos: start,
            vel,
            fuse: 1.45,
            smokeAccum: 0,
            bounces: 0,
          });
          soundEngine.playBlockDrop(2);
        }
      } else {
        const horiz = new THREE.Vector3(_aimDir.x, 0, _aimDir.z).normalize();
        const bx = playerPos.x + horiz.x * 2.6;
        const bz = playerPos.z + horiz.z * 2.6;
        const placedBaseY = Math.max(0, getArenaTerrainY(bx, bz));
        const mesh = new THREE.Mesh(blockGeo, placedMat);
        mesh.position.set(bx, placedBaseY + 0.8, bz);
        mesh.rotation.y = Math.atan2(horiz.x, horiz.z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        dynamicGroup.add(mesh);
        placedMeshes.push(mesh);
        const cos = Math.abs(Math.cos(mesh.rotation.y));
        const halfX = 0.9 * cos + 0.4 * (1 - cos);
        const halfZ = 0.4 * cos + 0.9 * (1 - cos);
        const placedSurface: BlockSurfaceKind =
          tacticalKit.id === 'obsidian'
            ? 'obsidian'
            : tacticalKit.id === 'oak_planks'
              ? 'wood'
              : 'cobble';
        colliders.push({
          minX: bx - halfX,
          maxX: bx + halfX,
          minY: placedBaseY,
          maxY: placedBaseY + 1.6,
          minZ: bz - halfZ,
          maxZ: bz + halfZ,
          mesh,
          surface: placedSurface,
          walkSolid: true,
        });
        soundEngine.playBlockDrop(0);
      }
    };

    const resetActiveInputs = () => {
      inputRef.current.keys.clear();
      inputRef.current.firing = false;
      inputRef.current.aiming = false;
      inputRef.current.wantJump = false;
      inputRef.current.crouching = false;
      inputRef.current.sprinting = false;
      inputRef.current.lastWPressTime = 0;
      setCrouchActive(false);
      inputRef.current.lookId = -1;
      inputRef.current.fireId = -1;
      inputRef.current.joyActive = false;
      inputRef.current.joyId = -1;
      inputRef.current.moveX = 0;
      inputRef.current.moveZ = 0;
      lookInertiaX = 0;
      lookInertiaY = 0;
    };

    let pointerLockSkipFrames = 0;

    // Keyboard & desktop pointer lock support
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        pausedRef.current = !pausedRef.current;
        if (pausedRef.current) {
          resetActiveInputs();
          soundEngine.stopAk47Foley();
          soundEngine.stopHeartbeat();
          if (document.pointerLockElement) {
            lastPointerLockExitAtRef.current = performance.now();
            document.exitPointerLock?.();
          }
        } else if (window.matchMedia('(pointer: fine)').matches) {
          requestCanvasPointerLock(renderer.domElement);
        }
        setHud((prev) => ({ ...prev, paused: pausedRef.current }));
        return;
      }
      const targetEl = e.target as HTMLElement | null;
      const isTyping =
        targetEl?.tagName === 'INPUT' ||
        targetEl?.tagName === 'TEXTAREA' ||
        targetEl?.tagName === 'SELECT' ||
        Boolean(targetEl?.isContentEditable);
      if (e.code === 'KeyM' && !e.repeat && !isTyping) {
        e.preventDefault();
        soundEngine.unlock();
        const curCam = cameraModeRef.current;
        const nextCam: CameraViewMode =
          curCam === 'fps' ? 'tpp' : curCam === 'tpp' ? 'front' : 'fps';
        cameraModeRef.current = nextCam;
        setCameraModeUi(nextCam);
        soundEngine.playClick();
        return;
      }
      if (pausedRef.current) return;
      soundEngine.unlock();
      const wasKeyDown = inputRef.current.keys.has(e.code);
      inputRef.current.keys.add(e.code);
      if (e.code === 'Space') inputRef.current.wantJump = true;
      if (e.code === 'KeyR') inputRef.current.wantReload = true;
      if (e.code === 'KeyB' || e.code === 'KeyQ') inputRef.current.wantKit = true;
      if (e.code === 'KeyH') inputRef.current.wantMedkit = true;
      if (e.code === 'KeyF') {
        if (!inputRef.current.firing) inputRef.current.wantInspect = true;
      }
      if (e.code === 'KeyW' && !e.repeat && !wasKeyDown) {
        const now = performance.now();
        if (inputRef.current.lastWPressTime > 0 && now - inputRef.current.lastWPressTime < 350) {
          inputRef.current.sprinting = true;
        }
        inputRef.current.lastWPressTime = now;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      inputRef.current.keys.delete(e.code);
      if (e.code === 'KeyW' && !inputRef.current.keys.has('KeyW')) {
        inputRef.current.sprinting = false;
      }
    };
    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== renderer.domElement || pausedRef.current || gameOver || playerDying) return;
      if (pointerLockSkipFrames > 0) {
        pointerLockSkipFrames -= 1;
        return;
      }
      if (e.movementX === 0 && e.movementY === 0) return;
      // Ignore synthetic browser pointer-lock warp spikes
      if (Math.abs(e.movementX) > 220 || Math.abs(e.movementY) > 220) return;
      const moveX = THREE.MathUtils.clamp(e.movementX, -120, 120);
      const moveY = THREE.MathUtils.clamp(e.movementY, -120, 120);
      const sens = 0.0022 * account.settings.sensitivity * (adsBlend > 0.4 ? 0.68 : 1);
      const dYaw = -moveX * sens;
      const ySign = account.settings.invertY ? 1 : -1;
      const dPitch = moveY * sens * ySign;
      // Smart FPS recoil compensation: counter-pulling absorbs active recoil instead of snapping view down on release
      let remPitch = dPitch;
      if (dPitch < 0 && recoilTargetPitch > 0) {
        const absorb = Math.min(recoilTargetPitch, -dPitch);
        recoilTargetPitch -= absorb;
        recoilCamPitch = Math.max(0, recoilCamPitch - absorb);
        remPitch += absorb;
      }
      let remYaw = dYaw;
      if (dYaw < 0 && recoilTargetYaw > 0) {
        const absorb = Math.min(recoilTargetYaw, -dYaw);
        recoilTargetYaw -= absorb;
        recoilCamYaw = Math.max(0, recoilCamYaw - absorb);
        remYaw += absorb;
      } else if (dYaw > 0 && recoilTargetYaw < 0) {
        const absorb = Math.min(-recoilTargetYaw, dYaw);
        recoilTargetYaw += absorb;
        recoilCamYaw = Math.min(0, recoilCamYaw + absorb);
        remYaw -= absorb;
      }
      yaw += remYaw;
      pitch = Math.max(-1.05, Math.min(1.05, pitch + remPitch));
      lookInertiaX = THREE.MathUtils.clamp(lookInertiaX - moveX * 0.0006, -0.04, 0.04);
      lookInertiaY = THREE.MathUtils.clamp(lookInertiaY + moveY * 0.0006 * ySign, -0.04, 0.04);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (e.target !== renderer.domElement || pausedRef.current || gameOver || playerDying) return;
      soundEngine.unlock();
      if (e.button === 0 && window.matchMedia('(pointer: fine)').matches) {
        if (!document.pointerLockElement) {
          requestCanvasPointerLock(renderer.domElement);
        }
        inputRef.current.firing = true;
      } else if (e.button === 2) {
        inputRef.current.aiming = true;
      }
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) inputRef.current.firing = false;
      if (e.button === 2) inputRef.current.aiming = false;
    };
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onPointerDownLook = (e: PointerEvent) => {
      if (pausedRef.current || gameOver || playerDying) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      soundEngine.unlock();
      if (e.pointerType === 'mouse' && document.pointerLockElement === renderer.domElement) return;
      if (inputRef.current.lookId !== -1) return;
      inputRef.current.lookId = e.pointerId;
      inputRef.current.lookLastX = e.clientX;
      inputRef.current.lookLastY = e.clientY;
    };
    const applyTouchLookDelta = (dx: number, dy: number, pointerType: string) => {
      if (dx === 0 && dy === 0) return;
      if (Math.abs(dx) > 160 || Math.abs(dy) > 160) return;
      const cdx = THREE.MathUtils.clamp(dx, -90, 90);
      const cdy = THREE.MathUtils.clamp(dy, -90, 90);
      const sens = (pointerType === 'touch' ? 0.0052 : 0.0034) * account.settings.sensitivity;
      const dYaw = -cdx * sens;
      const ySign = account.settings.invertY ? 1 : -1;
      const dPitch = cdy * sens * ySign;
      // Smart FPS recoil compensation for touch drag too
      let remPitch = dPitch;
      if (dPitch < 0 && recoilTargetPitch > 0) {
        const absorb = Math.min(recoilTargetPitch, -dPitch);
        recoilTargetPitch -= absorb;
        recoilCamPitch = Math.max(0, recoilCamPitch - absorb);
        remPitch += absorb;
      }
      let remYaw = dYaw;
      if (dYaw < 0 && recoilTargetYaw > 0) {
        const absorb = Math.min(recoilTargetYaw, -dYaw);
        recoilTargetYaw -= absorb;
        recoilCamYaw = Math.max(0, recoilCamYaw - absorb);
        remYaw += absorb;
      } else if (dYaw > 0 && recoilTargetYaw < 0) {
        const absorb = Math.min(-recoilTargetYaw, dYaw);
        recoilTargetYaw += absorb;
        recoilCamYaw = Math.min(0, recoilCamYaw + absorb);
        remYaw -= absorb;
      }
      yaw += remYaw;
      pitch = Math.max(-1.05, Math.min(1.05, pitch + remPitch));
      lookInertiaX = THREE.MathUtils.clamp(lookInertiaX - cdx * 0.0008, -0.04, 0.04);
      lookInertiaY = THREE.MathUtils.clamp(lookInertiaY + cdy * 0.0008 * ySign, -0.04, 0.04);
    };
    const onPointerMoveLook = (e: PointerEvent) => {
      if (pausedRef.current || gameOver || playerDying) return;
      // Release stale mouse drag if primary button is no longer held (prevents phantom camera drift)
      if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
        if (e.pointerId === inputRef.current.lookId) inputRef.current.lookId = -1;
        if (e.pointerId === inputRef.current.fireId) {
          inputRef.current.fireId = -1;
          inputRef.current.firing = false;
        }
        return;
      }
      if (e.pointerId === inputRef.current.fireId) {
        const dx = e.clientX - inputRef.current.fireLastX;
        const dy = e.clientY - inputRef.current.fireLastY;
        inputRef.current.fireLastX = e.clientX;
        inputRef.current.fireLastY = e.clientY;
        applyTouchLookDelta(dx, dy, e.pointerType);
        return;
      }
      if (e.pointerId !== inputRef.current.lookId) return;
      const dx = e.clientX - inputRef.current.lookLastX;
      const dy = e.clientY - inputRef.current.lookLastY;
      inputRef.current.lookLastX = e.clientX;
      inputRef.current.lookLastY = e.clientY;
      applyTouchLookDelta(dx, dy, e.pointerType);
    };
    const onPointerUpLook = (e: PointerEvent) => {
      if (e.pointerId === inputRef.current.lookId) {
        inputRef.current.lookId = -1;
      }
      if (e.pointerId === inputRef.current.fireId) {
        inputRef.current.fireId = -1;
        inputRef.current.firing = false;
      }
    };

    const onWindowBlur = () => {
      resetActiveInputs();
    };
    const onVisibilityChange = () => {
      if (document.hidden) resetActiveInputs();
    };

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      godRays.setSize(w, h, renderer.getPixelRatio());
    };

    const onPointerLockChange = () => {
      if (document.pointerLockElement === renderer.domElement) {
        pointerLockActiveRef.current = true;
        pointerLockSkipFrames = 2;
        inputRef.current.lookId = -1;
      } else {
        if (pointerLockActiveRef.current) {
          pointerLockActiveRef.current = false;
          lastPointerLockExitAtRef.current = performance.now();
        }
        if (!gameOver && !pausedRef.current && !playerDying) {
          pausedRef.current = true;
          resetActiveInputs();
          soundEngine.stopAk47Foley();
          soundEngine.stopHeartbeat();
          setHud((prev) => ({ ...prev, paused: true }));
        }
      }
    };
    const onPointerLockError = () => {
      lastPointerLockExitAtRef.current = performance.now();
    };
    resetMatch();
    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('pointerlockerror', onPointerLockError);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    renderer.domElement.addEventListener('mousedown', onMouseDown);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('mouseup', onMouseUp);
    renderer.domElement.addEventListener('pointerdown', onPointerDownLook);
    window.addEventListener('pointermove', onPointerMoveLook);
    window.addEventListener('pointerup', onPointerUpLook);
    window.addEventListener('pointercancel', onPointerUpLook);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('resize', onResize);

    // Pre-compile WebGL shaders for both world (layer 0) and viewmodel (layer 1) before gameplay starts
    try {
      camera.layers.enableAll();
      renderer.compile(scene, camera);
      camera.layers.set(0);
    } catch {
      camera.layers.set(0);
    }

    // Main loop
    const clock = new THREE.Clock();
    let elapsed = 0;
    let hudTimer = 0;
    let fpsAccum = 0;
    let fpsFrames = 0;
    let fpsDisplay = 60;
    let enemyAimedNow = false;
    let crosshairSpreadNow = 6;
    let lastHudKey = '';
    let lastCrossDisplay = '';
    let lastCrossScale = '';
    let lastCrossColor = '';
    let lastCrossGap = -1;
    let lastHitmarkerState = '';
    let lastHeadshotBadgeVis = '';
    let lastHeadshotBadgeKey = '';
    let lastScopeOpacity = '';
    let lastScopeVis = '';
    let lastDmgOpacity = '';
    let lastDmgVis = '';
    let lastHealOpacity = '';
    let lastHealVis = '';
    let lastBlood1 = '';
    let lastBlood1Vis = '';
    let lastBlood2 = '';
    let lastBlood2Vis = '';
    let lastBlood3 = '';
    let lastBlood3Vis = '';
    let lastFlashOpacity = '';
    let lastFlashVis = '';
    const _fpHeadAnimRot = { x: 0, y: 0, z: 0 };
    const baseDpr = renderer.getPixelRatio();
    let currentDpr = baseDpr;
    let dprAdjustAccum = 0;
    let dprAdjustFrames = 0;
    let dprCooldown = 4.0;
    let disposed = false;
    let timerId = 0;
    let isTimeout = false;

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      elapsed += dt;
      fpsAccum += dt;
      fpsFrames += 1;
      if (fpsAccum >= 0.4) {
        fpsDisplay = Math.round(fpsFrames / fpsAccum);
        fpsAccum = 0;
        fpsFrames = 0;
      }

      // Calm adaptive DPR scaling with wide hysteresis & cooldown so backbuffer never ping-pongs while walking
      if (!isSoftwareGl && !pausedRef.current && !gameOver && baseDpr > 1.05) {
        dprCooldown = Math.max(0, dprCooldown - dt);
        dprAdjustAccum += dt;
        dprAdjustFrames += 1;
        if (dprAdjustAccum >= 2.2 && dprCooldown <= 0) {
          const avgMs = (dprAdjustAccum / Math.max(1, dprAdjustFrames)) * 1000;
          dprAdjustAccum = 0;
          dprAdjustFrames = 0;
          let nextDpr = currentDpr;
          if (avgMs > 28.5 && currentDpr > 1.0) {
            nextDpr = Math.max(1.0, Math.round((currentDpr - 0.15) * 100) / 100);
          } else if (avgMs < 12.8 && currentDpr < baseDpr) {
            nextDpr = Math.min(baseDpr, Math.round((currentDpr + 0.12) * 100) / 100);
          }
          if (Math.abs(nextDpr - currentDpr) >= 0.10) {
            currentDpr = nextDpr;
            renderer.setPixelRatio(currentDpr);
            dprCooldown = 5.0;
          }
        }
      }

      let isAdsReload = false;
      let fpBodyUpdatedThisFrame = false;
      if (!pausedRef.current && !gameOver) {
        const allowCombatInput = !pausedRef.current && !playerDying;
        let speedNorm = 0;
        let wantCrouch = false;
        let actualSpeed = 0;
        let targetEyeHeight = PLAYER_HEIGHT;

        if (playerDying) {
          deathTimer += dt;
          const deathCamRadius = 0.28;
          _tmpPrevPos.copy(deathPos);
          deathVel.y -= 19.2 * dt;
          deathPos.addScaledVector(deathVel, dt);
          const dragRate = deathFloorHits > 0 ? 7.8 : 1.35;
          deathVel.x = THREE.MathUtils.damp(deathVel.x, 0, dragRate, dt);
          deathVel.z = THREE.MathUtils.damp(deathVel.z, 0, dragRate, dt);

          // Swept segment check so fast falling/knockback never tunnels into walls, crates, or terrain blocks
          _tmpV1.subVectors(deathPos, _tmpPrevPos);
          const moveLen = _tmpV1.length();
          if (moveLen > 1e-4) {
            _tmpSegDir.copy(_tmpV1).multiplyScalar(1 / moveLen);
            const wallHit = raycastColliders(_tmpPrevPos, _tmpSegDir, moveLen + deathCamRadius, false);
            const maxTerrCheck = wallHit ? wallHit.dist : moveLen + deathCamRadius;
            const terrDist = raycastTerrain(_tmpPrevPos, _tmpSegDir, maxTerrCheck, _terrainHitPt, _terrainHitNorm);
            let bestHitDist = -1;
            let hitNx = 0;
            let hitNy = 0;
            let hitNz = 0;
            if (terrDist >= 0 && terrDist <= maxTerrCheck) {
              bestHitDist = terrDist;
              hitNx = _terrainHitNorm.x;
              hitNy = _terrainHitNorm.y;
              hitNz = _terrainHitNorm.z;
            } else if (wallHit) {
              bestHitDist = wallHit.dist;
              hitNx = wallHit.normal.x;
              hitNy = wallHit.normal.y;
              hitNz = wallHit.normal.z;
            }
            if (bestHitDist >= 0) {
              const safeMove = Math.max(0, bestHitDist - deathCamRadius);
              deathPos.copy(_tmpPrevPos).addScaledVector(_tmpSegDir, safeMove);
              const vn = deathVel.x * hitNx + deathVel.y * hitNy + deathVel.z * hitNz;
              if (vn < 0) {
                const bounceScale = hitNy > 0.6 ? 1.15 : 1.05;
                deathVel.x -= hitNx * vn * bounceScale;
                deathVel.y -= hitNy * vn * bounceScale;
                deathVel.z -= hitNz * vn * bounceScale;
              }
            }
          }

          clampCameraOutOfBlocks(deathPos, deathCamRadius);

          const floorCamY = getDeathFloorY(deathPos.x, deathPos.z, deathPos.y, deathCamRadius);
          if (deathPos.y <= floorCamY) {
            deathPos.y = floorCamY;
            if (deathVel.y < -1.0) {
              deathFloorHits += 1;
              if (deathFloorHits === 1) {
                deathImpactAt = deathTimer;
                soundEngine.playBodyThud(0.92);
              }
              deathVel.y = -deathVel.y * (deathFloorHits === 1 ? 0.26 : 0.12);
              shakeTrauma = Math.max(shakeTrauma, deathFloorHits === 1 ? 0.44 : 0.16);
            } else {
              deathVel.y = 0;
            }
          }

          playerPos.copy(deathPos);
          playerHorizVel.set(0, 0, 0);

          // Eased head collapse rotation aligned directly with the fall direction
          const fallP = THREE.MathUtils.clamp(deathTimer / 1.02, 0, 1);
          const fallEase = fallP < 0.5 ? 2.4 * fallP * fallP : 1 - Math.pow(-2 * fallP + 2, 2.2) / 2;
          let impactWobble = 0;
          if (deathImpactAt >= 0) {
            const sinceImpact = Math.max(0, deathTimer - deathImpactAt);
            impactWobble = Math.exp(-6.5 * sinceImpact) * Math.sin(sinceImpact * 21) * 0.16;
          }

          const curPitch =
            THREE.MathUtils.lerp(deathPitchStart, deathPitchTarget, fallEase) + impactWobble * 0.45;
          const curYaw = THREE.MathUtils.lerp(deathYawStart, deathYawTarget, fallEase);
          const curRoll = deathRollTarget * fallEase + deathSideSign * impactWobble;

          camera.position.copy(deathPos);
          _camEuler.set(curPitch, curYaw, curRoll, 'YXZ');
          camera.quaternion.setFromEuler(_camEuler);

          const shakeAmt = shakeTrauma * shakeTrauma;
          if (shakeTrauma > 0.002) {
            const sx = Math.sin(elapsed * 53) * shakeAmt;
            const sy = Math.cos(elapsed * 61) * shakeAmt;
            camera.position.x += sx * 0.08;
            camera.position.y += sy * 0.08;
            clampCameraOutOfBlocks(camera.position, 0.24);
            _camAnimEuler.set(sy * 0.035, sx * 0.025, Math.sin(elapsed * 47) * 0.04 * shakeAmt, 'ZYX');
            camera.quaternion.multiply(_projQuat.setFromEuler(_camAnimEuler));
            shakeTrauma = Math.max(0, shakeTrauma - dt * 2.15);
          }

          camera.getWorldDirection(_aimDir);
          wallClampDist = 65;
          adsBlend = THREE.MathUtils.damp(adsBlend, 0, 14, dt);
          muzzleFlashTimer = 0;
          muzzleFlashMesh.visible = false;
          muzzleFlashLight.intensity = 0;
          if (blastLightIntensity > 0.05) {
            blastLightIntensity = THREE.MathUtils.damp(blastLightIntensity, 0, 11, dt);
            blastFlashLight.intensity = blastLightIntensity;
          } else {
            blastFlashLight.intensity = 0;
          }

          // Drop weapon viewmodel out of hand as player collapses (hidden in TPP)
          const dropT = THREE.MathUtils.clamp(deathTimer / 0.52, 0, 1);
          vmPivot.position.set(
            vmBasePos.x + deathSideSign * dropT * 0.14,
            vmBasePos.y - dropT * 0.42,
            vmBasePos.z + dropT * 0.12,
          );
          vmPivot.rotation.set(-dropT * 0.65, deathSideSign * dropT * 0.4, deathSideSign * dropT * 0.85);
          fpsSprintCantBlend = 0;
          vmCarryPivot.position.set(0, 1.05, -0.14);
          vmCarryPivot.rotation.set(0, 0, 0);
          vmPivot.visible = cameraModeRef.current === 'fps' && dropT < 0.95;

          deathEyeClose = evaluateEyelidClose(deathTimer);
          const targetDeathFov = DEFAULT_GAME_FOV - deathEyeClose * 8;
          if (Math.abs(camera.fov - targetDeathFov) > 0.05) {
            camera.fov = THREE.MathUtils.damp(camera.fov, targetDeathFov, 10, dt);
            camera.updateProjectionMatrix();
          }

          camera.updateMatrixWorld();

          if (deathPendingFinish && deathTimer >= DEATH_ANIM_DURATION) {
            deathPendingFinish = false;
            finishGame(false);
          }
        } else {
          // Discrete action triggers
          if (inputRef.current.wantReload) {
            inputRef.current.wantReload = false;
            if (allowCombatInput) triggerReload();
          }
          if (inputRef.current.wantKit) {
            inputRef.current.wantKit = false;
            if (allowCombatInput) useTacticalKit();
          }
          medkitCooldown = Math.max(0, medkitCooldown - dt);
          if (inputRef.current.wantMedkit) {
            inputRef.current.wantMedkit = false;
            if (allowCombatInput && medkitCooldown <= 0) {
              if (medkits <= 0) {
                banner = 'No Medkits';
                bannerTimer = 1.0;
              } else if (hp >= 100) {
                banner = 'HP Full';
                bannerTimer = 1.0;
              } else {
                medkits -= 1;
                const prevHp = hp;
                hp = Math.min(100, hp + MEDKIT_HEAL_AMOUNT);
                const gained = hp - prevHp;
                medkitCooldown = MEDKIT_COOLDOWN;
                healFlash = 0.65;
                soundEngine.playClaim();
                banner = `HP +${gained}`;
                bannerTimer = 1.3;
              }
            }
          }
          if (inputRef.current.wantInspect) {
            inputRef.current.wantInspect = false;
            const activeAnim = ak47Rig?.getActiveAction() ?? null;
            const isShootingActive =
              inputRef.current.firing ||
              fireCooldown > 0 ||
              muzzleFlashTimer > 0 ||
              isFireAction(activeAnim);
            // Lock out inspect while firing or shooting, during reload, or while inspect/reload animation has not ended
            if (
              !pausedRef.current &&
              !isShootingActive &&
              !reloading &&
              pendingEmptyReloadTimer < 0 &&
              boltDelayTimer < 0 &&
              activeAnim !== `animation.${weaponAnimPrefix}.bolt` &&
              !isReloadAction(activeAnim) &&
              !isInspectAction(activeAnim) &&
              ak47Rig
            ) {
              playPlayerWeaponAction(
                primaryWeapon.id === 'm870'
                  ? 'animation.m870.fp.inspect'
                  : ammo > 0
                    ? `animation.${weaponAnimPrefix}.inspect`
                    : `animation.${weaponAnimPrefix}.emptyinspect`,
              );
            }
          }

          // Camera rotation from keyboard arrows fallback
          const keyTurn = 1.9 * account.settings.sensitivity * dt;
          if (!pausedRef.current) {
            if (inputRef.current.keys.has('ArrowLeft')) yaw += keyTurn;
            if (inputRef.current.keys.has('ArrowRight')) yaw -= keyTurn;
          }

          // Movement input (WASD + virtual joystick)
          let mx = pausedRef.current ? 0 : inputRef.current.moveX;
          let mz = pausedRef.current ? 0 : inputRef.current.moveZ;
          if (!pausedRef.current) {
            if (inputRef.current.keys.has('KeyA')) mx -= 1;
            if (inputRef.current.keys.has('KeyD')) mx += 1;
            if (inputRef.current.keys.has('KeyW')) mz -= 1;
            if (inputRef.current.keys.has('KeyS')) mz += 1;
          }

          _fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
          _right.set(Math.cos(yaw), 0, -Math.sin(yaw));
          _moveVec.set(0, 0, 0).addScaledVector(_fwd, -mz).addScaledVector(_right, mx);
          if (_moveVec.lengthSq() > 1) {
            _moveVec.normalize();
          }

          wantCrouch =
            inputRef.current.crouching ||
            inputRef.current.keys.has('ShiftLeft') ||
            inputRef.current.keys.has('ShiftRight') ||
            inputRef.current.keys.has('ControlLeft') ||
            inputRef.current.keys.has('ControlRight') ||
            inputRef.current.keys.has('KeyC');
        crouchBlend = THREE.MathUtils.damp(crouchBlend, wantCrouch ? 1 : 0, 9.0, dt);
        const curEyeOffset = THREE.MathUtils.lerp(PLAYER_HEIGHT, CROUCH_HEIGHT, crouchBlend);
        const prevFootY = Math.max(0, playerPos.y - curEyeOffset);
        const curGroundY = getSupportSurfaceY(
          playerPos.x,
          playerPos.z,
          prevFootY,
          grounded ? 1.05 : 0.25,
          PLAYER_RADIUS,
        );
        targetEyeHeight = curGroundY + curEyeOffset;

        const prevPosX = playerPos.x;
        const prevPosZ = playerPos.z;
        const isSprinting =
          (inputRef.current.sprinting || (inputRef.current.joyActive && inputRef.current.moveZ < -0.82)) &&
          !wantCrouch &&
          adsBlend < 0.25;
        const baseWalkSpeed = 5.4;
        const sprintSpeedMult = 1.34;
        const currentWalkSpeed = isSprinting ? baseWalkSpeed * sprintSpeedMult : baseWalkSpeed;
        const crouchSpeed = 1.65;
        const baseSpeed = THREE.MathUtils.lerp(currentWalkSpeed, crouchSpeed, crouchBlend);
        const adsMinMult = primaryWeapon.id === 'awp' ? 0.36 : primaryWeapon.id === 'm870' ? 0.74 : 0.48;
        const adsSpeedMult = THREE.MathUtils.lerp(1, adsMinMult, adsBlend);
        const vestSpec = getArmorVestSpec(account.loadout.armor);
        const helmSpec = getArmorHelmetSpec(account.loadout.helmet);
        const armorMobilityMult = ((vestSpec.stats.mobility ?? 100) * 0.7 + (helmSpec.stats.mobility ?? 100) * 0.3) / 100;
        const recoilSlowNorm = Math.min(
          1,
          Math.max(sprayHeat, Math.max(0, shotsInBurst - 1) / Math.max(1, primaryWeapon.magSize - 1)),
        );
        const recoilMobilityMult = THREE.MathUtils.lerp(1, 0.56, Math.pow(recoilSlowNorm, 1.15));
        const speed = Math.max(1.0, baseSpeed * adsSpeedMult * armorMobilityMult * recoilMobilityMult);
        playerPos.x += _moveVec.x * speed * dt;
        playerPos.z += _moveVec.z * speed * dt;
        resolveHorizontal(playerPos, PLAYER_RADIUS, prevFootY, !grounded, curEyeOffset);

        // Refresh full walkable support height (terrain + solid crates/boulders/roofs/cover blocks)
        const postGroundY = getSupportSurfaceY(
          playerPos.x,
          playerPos.z,
          prevFootY,
          grounded ? 1.05 : 0.25,
          PLAYER_RADIUS,
        );
        targetEyeHeight = postGroundY + curEyeOffset;

        if (inputRef.current.wantJump && grounded) {
          playerVel.y = 8.6;
          grounded = false;
        }
        inputRef.current.wantJump = false;

        // Drop smoothly off ledges higher than 1.15 blocks instead of snapping down
        if (grounded && prevFootY - postGroundY > 1.15) {
          grounded = false;
        }

        if (grounded) {
          // Snap physics playerPos.y UP immediately onto stepped blocks so body never clips inside a solid block;
          // apply a clamped visual-only camera offset for silky smooth stair/hill climbing!
          const stepDiff = targetEyeHeight - playerPos.y;
          if (stepDiff > 0.04) {
            playerPos.y = targetEyeHeight;
            stepCamOffsetY = THREE.MathUtils.clamp(stepCamOffsetY - stepDiff, -0.45, 0);
          } else {
            playerPos.y = THREE.MathUtils.damp(playerPos.y, targetEyeHeight, 18, dt);
            if (Math.abs(playerPos.y - targetEyeHeight) < 0.005) {
              playerPos.y = targetEyeHeight;
            }
          }
          playerVel.y = 0;
        } else {
          const preLandVy = playerVel.y;
          playerVel.y -= 23.5 * dt;
          playerPos.y += playerVel.y * dt;

          // Prevent jumping head straight through roofs, porch overhangs & lintels
          if (playerVel.y > 0) {
            const ceilY = getCeilingLimitY(
              playerPos.x,
              playerPos.z,
              Math.max(0, playerPos.y - curEyeOffset),
              curEyeOffset,
              PLAYER_RADIUS,
            );
            if (playerPos.y + 0.14 > ceilY) {
              playerPos.y = Math.max(prevFootY + curEyeOffset, ceilY - 0.14);
              playerVel.y = 0;
            }
          }

          if (playerPos.y <= targetEyeHeight) {
            playerPos.y = targetEyeHeight;
            if (!wasGrounded && preLandVy < -2.2) {
              const impact = Math.min(1, Math.abs(preLandVy) / 14);
              landVel -= impact * 4.2;
              const landSurf = getFootstepSurface(playerPos.x, playerPos.z, postGroundY);
              soundEngine.playFootstep(landSurf, THREE.MathUtils.clamp(0.32 + impact * 0.42, 0.32, 0.72));
            }
            playerVel.y = 0;
            grounded = true;
          }
        }
        stepCamOffsetY = THREE.MathUtils.damp(stepCamOffsetY, 0, 22, dt);
        if (Math.abs(stepCamOffsetY) < 0.002) stepCamOffsetY = 0;
        wasGrounded = grounded;

        // Player blast knockback & horizontal friction when airborne or knocked
        playerVel.x = THREE.MathUtils.damp(playerVel.x, 0, 7.5, dt);
        playerVel.z = THREE.MathUtils.damp(playerVel.z, 0, 7.5, dt);
        if (Math.abs(playerVel.x) > 0.02 || Math.abs(playerVel.z) > 0.02) {
          playerPos.x += playerVel.x * dt;
          playerPos.z += playerVel.z * dt;
          resolveHorizontal(
            playerPos,
            PLAYER_RADIUS,
            Math.max(0, playerPos.y - curEyeOffset),
            !grounded,
            curEyeOffset,
          );
        }

        // Actual horizontal displacement speed (stops head bob when pushing against a wall & feeds shell inheritance)
        const dispX = playerPos.x - prevPosX;
        const dispZ = playerPos.z - prevPosZ;
        actualSpeed = dt > 1e-4 ? Math.hypot(dispX, dispZ) / dt : 0;
        speedNorm = THREE.MathUtils.clamp(actualSpeed / speed, 0, 1);
        if (dt > 1e-4) {
          playerHorizVel.set(
            THREE.MathUtils.clamp(dispX / dt, -12, 12),
            0,
            THREE.MathUtils.clamp(dispZ / dt, -12, 12),
          );
        } else {
          playerHorizVel.set(0, 0, 0);
        }

        const curCamMode = cameraModeRef.current;
        const isFrontCam = curCamMode === 'front';
        const isTppCam = curCamMode !== 'fps';
        const tppActive = isTppCam && tppCamBlend > 0.45;

        // Base camera look + dynamic weapon recoil kick
        const effPitch = THREE.MathUtils.clamp(pitch + recoilCamPitch, -1.15, 1.15);
        const effYaw = yaw + recoilCamYaw;
        camera.position.copy(playerPos);
        _camEuler.set(effPitch, effYaw, 0, 'YXZ');
        camera.quaternion.setFromEuler(_camEuler);
        camera.getWorldDirection(_aimDir);

        // Weapon cooldown, spray bloom recovery & recoil decay driven by weapon stats
        const wActive = getCurrentWeapon();
        fireCooldown = Math.max(0, fireCooldown - dt);
        if (boltDelayTimer >= 0) {
          boltDelayTimer -= dt;
          if (boltDelayTimer <= 0) {
            boltDelayTimer = -1;
            if (!reloading && ammo > 0 && wActive.id === 'awp') {
              playPlayerWeaponAction('animation.ai_awp.bolt');
            }
          }
        }
        if (pendingEmptyReloadTimer >= 0) {
          pendingEmptyReloadTimer -= dt;
          if (pendingEmptyReloadTimer <= 0) {
            pendingEmptyReloadTimer = -1;
            if (!reloading && ammo === 0) {
              triggerReload();
            }
          }
        }
        if (sprayPauseTimer > 0) {
          sprayPauseTimer = Math.max(0, sprayPauseTimer - dt);
        } else {
          sprayHeat = Math.max(0, sprayHeat - dt * wActive.sprayRecoveryRate);
          if (sprayHeat <= 0.04) shotsInBurst = 0;
        }
        const activeShotNorm = Math.max(0, shotsInBurst - 1) / Math.max(1, wActive.magSize - 1);
        // Asymmetric FPS punch-and-glide: crisp fast rise to shot apex, brief hold while firing, silky smooth return after release
        if (recoilRecoverHoldTimer > 0) {
          recoilRecoverHoldTimer = Math.max(0, recoilRecoverHoldTimer - dt);
        } else {
          const recoilRecoverSpeed =
            (inputRef.current.firing ? wActive.recoilRecoveryRate * 0.35 : wActive.recoilRecoveryRate * 1.15) *
            THREE.MathUtils.lerp(1, 1.25, crouchBlend);
          recoilTargetPitch = THREE.MathUtils.damp(recoilTargetPitch, 0, recoilRecoverSpeed, dt);
          recoilTargetYaw = THREE.MathUtils.damp(recoilTargetYaw, 0, recoilRecoverSpeed, dt);
        }
        recoilTargetRoll = THREE.MathUtils.damp(recoilTargetRoll, 0, 10.5, dt);

        const recoilAttackRate = wActive.id === 'awp' ? 24 : wActive.id === 'm870' ? 28 : 34;
        recoilCamPitch = THREE.MathUtils.damp(recoilCamPitch, recoilTargetPitch, recoilAttackRate, dt);
        recoilCamYaw = THREE.MathUtils.damp(recoilCamYaw, recoilTargetYaw, recoilAttackRate, dt);
        recoilCamRoll = THREE.MathUtils.damp(recoilCamRoll, recoilTargetRoll, 26, dt);

        // Independent weapon model spring: crisp snap back & muzzle flip, smooth hydraulic settle
        recoilTargetZ = THREE.MathUtils.damp(recoilTargetZ, 0, 13.5, dt);
        weaponRecoilZ = THREE.MathUtils.damp(weaponRecoilZ, recoilTargetZ, 34, dt);
        recoilVmPitchTarget = THREE.MathUtils.damp(recoilVmPitchTarget, 0, 11.5, dt);
        recoilVmPitch = THREE.MathUtils.damp(recoilVmPitch, recoilVmPitchTarget, 32, dt);
        recoilVmRollTarget = THREE.MathUtils.damp(recoilVmRollTarget, 0, 12.0, dt);
        recoilVmRoll = THREE.MathUtils.damp(recoilVmRoll, recoilVmRollTarget, 28, dt);

        if (reloading) {
          reloadTimer -= dt;
          if (reloadTimer <= 0) {
            reloading = false;
            m870ReloadShellsRemaining = 0;
            ammo = wActive.magSize;
          }
        }

        // Update ADS, viewmodel bob/pull-back, shake & camera animation offset BEFORE firing
        // so camera.getWorldDirection matches the exact crosshair rendered on screen
        const targetMoveBlend = grounded ? speedNorm : 0;
        const moveDampIn = THREE.MathUtils.lerp(6.4, 4.8, crouchBlend);
        const moveDampOut = THREE.MathUtils.lerp(8.2, 6.2, crouchBlend);
        moveBlend = THREE.MathUtils.damp(moveBlend, targetMoveBlend, targetMoveBlend > moveBlend ? moveDampIn : moveDampOut, dt);
        groundedBlend = THREE.MathUtils.damp(groundedBlend, grounded ? 1 : 0, 10.5, dt);
        // Lock stride phase to physical step arc length (~1.08m walk .. ~1.45m sprint) & glide to a planted rest on stop
        const playerSprintFactor = THREE.MathUtils.smoothstep(actualSpeed, 3.4, 5.9);
        const playerStepLen = THREE.MathUtils.lerp(1.08, 1.45, playerSprintFactor) * (1 - crouchBlend * 0.22);
        if (grounded && actualSpeed > 0.14) {
          const prevStridePhase = stridePhase;
          stridePhase += (dt * actualSpeed * Math.PI) / Math.max(0.55, playerStepLen);
          if (Math.floor(prevStridePhase / Math.PI) !== Math.floor(stridePhase / Math.PI)) {
            const stepSurf = getFootstepSurface(playerPos.x, playerPos.z, postGroundY);
            const stepVol = THREE.MathUtils.lerp(
              isSprinting ? 0.58 : 0.42,
              0.22,
              crouchBlend,
            );
            soundEngine.playFootstep(stepSurf, stepVol);
          }
        } else if (grounded) {
          const nearestRest = Math.round(stridePhase / Math.PI) * Math.PI;
          stridePhase = THREE.MathUtils.damp(stridePhase, nearestRest, 8.5, dt);
        }
        // Subtle body banking while strafing left/right & forward dot for low-ready sprint canting
        const localStrafe = (dispX * _right.x + dispZ * _right.z) / Math.max(dt * speed, 1e-4);
        const localFwd = (dispX * _fwd.x + dispZ * _fwd.z) / Math.max(dt * speed, 1e-4);
        const strafeTarget = -THREE.MathUtils.clamp(localStrafe, -1, 1) * 0.0075 * (1 - adsBlend * 0.65);
        strafeTilt = THREE.MathUtils.damp(strafeTilt, strafeTarget, 8.5, dt);
        // Critically-damped landing knee compression dip
        const landOmega = 13.5;
        const landSteps = dt > 0.018 ? 2 : 1;
        const landH = dt / landSteps;
        for (let li = 0; li < landSteps; li++) {
          const landAcc = -landOmega * landOmega * landDip - 2 * landOmega * landVel;
          landVel += landAcc * landH;
          landDip += landVel * landH;
        }
        if (Math.abs(landDip) < 0.0001 && Math.abs(landVel) < 0.001) {
          landDip = 0;
          landVel = 0;
        }
        const activeAnim = ak47Rig?.getActiveAction();
        isAdsReload =
          activeAnim === `animation.${weaponAnimPrefix}.reload_ads` ||
          activeAnim === `animation.${weaponAnimPrefix}.tacreload_ads`;
        const adsTarget =
          inputRef.current.aiming && (!reloading || isAdsReload)
            ? 1
            : 0;
        adsBlend = THREE.MathUtils.damp(adsBlend, adsTarget, 14, dt);
        recoilKick = THREE.MathUtils.damp(recoilKick, 0, 12, dt);

        const isScoping = adsTarget === 1;
        const tppTarget = isTppCam && !isScoping ? 1 : 0;
        tppCamBlend = THREE.MathUtils.damp(tppCamBlend, tppTarget, isScoping ? 13 : 11, dt);
        tppSmoothSprintBlend = THREE.MathUtils.damp(
          tppSmoothSprintBlend,
          isTppCam && tppCamBlend > 0.5 && isSprinting && moveBlend > 0.25 && adsBlend < 0.25 ? 1 : 0,
          7.5,
          dt,
        );
        const targetStrafeLag =
          isTppCam && tppCamBlend > 0.5
            ? THREE.MathUtils.clamp(localStrafe, -1, 1) * 0.14 * (1 - adsBlend * 0.6)
            : 0;
        tppSmoothStrafeLag = THREE.MathUtils.damp(tppSmoothStrafeLag, targetStrafeLag, 7.2, dt);

        fovPunchTarget = THREE.MathUtils.damp(fovPunchTarget, 0, 7.5, dt);
        fovPunch = THREE.MathUtils.damp(fovPunch, fovPunchTarget, 18, dt);
        const adsZoomDrop =
          wActive.id === 'awp'
            ? 30
            : wActive.id === 'm870'
              ? 7
              : 12;
        const tppSprintFovBoost = tppSmoothSprintBlend * 4.2;
        const targetFov = DEFAULT_GAME_FOV - adsBlend * adsZoomDrop + fovPunch + tppSprintFovBoost;
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, reloading ? 10 : 14, dt);
          camera.updateProjectionMatrix();
        }

        const bobScale = 1 - adsBlend * 0.85;
        const shakeAmt = shakeTrauma * shakeTrauma;
        const shakeX = (Math.sin(elapsed * 53) * 0.65 + Math.cos(elapsed * 89) * 0.35) * shakeAmt;
        const shakeY = (Math.cos(elapsed * 61) * 0.65 + Math.sin(elapsed * 97) * 0.35) * shakeAmt;
        const shakeRoll = Math.sin(elapsed * 47) * 0.055 * shakeAmt;

        if (blastLightIntensity > 0.05) {
          blastLightIntensity = THREE.MathUtils.damp(blastLightIntensity, 0, 11, dt);
          blastFlashLight.intensity = blastLightIntensity;
        } else {
          blastFlashLight.intensity = 0;
        }

        // Smooth critically-damped reload spring & look inertia
        stepReloadSpring(dt);
        lookInertiaX = THREE.MathUtils.damp(lookInertiaX, 0, 11, dt);
        lookInertiaY = THREE.MathUtils.damp(lookInertiaY, 0, 11, dt);

        // Tactical scope breathing & handling sway (calmer and gentler while reloading)
        const breathReloadMult = reloading ? 0.72 : 1;
        const adsSwayPitch = Math.sin(elapsed * 1.9) * 0.0022 * adsBlend * breathReloadMult;
        const adsSwayYaw = Math.cos(elapsed * 1.05) * 0.0018 * adsBlend * breathReloadMult;
        const adsSwayRoll = Math.sin(elapsed * 1.4) * 0.0014 * adsBlend * breathReloadMult;

        // Realistic speed-synced footstep gait: smooth weighted figure-8 with heel-strike cushion & weapon lag
        const crouchBobMult = THREE.MathUtils.lerp(1, 0.38, crouchBlend);
        const crouchCamBobMult = THREE.MathUtils.lerp(1, 0.42, crouchBlend);
        const walkWeight = moveBlend * groundedBlend * crouchBobMult;
        const camWalkWeight = moveBlend * groundedBlend * crouchCamBobMult;
        const camBobScale = 1 - adsBlend * 0.78;
        const gaitX = Math.sin(stridePhase);
        // Soft harmonic shaping gives a cushioned foot-plant dip and rounded push-off crest (zero sharp cusps)
        const gaitY = Math.sin(stridePhase * 2) - 0.12 * Math.cos(stridePhase * 4);
        const gaitRoll = Math.sin(stridePhase + 0.18);
        // Physical eye translation (gentle lateral shift along camera right + vertical stride rise/drop + landing dip)
        const eyeBobX = gaitX * 0.014 * camWalkWeight * camBobScale;
        const eyeBobY = gaitY * 0.028 * camWalkWeight * camBobScale + landDip * 0.068 + stepCamOffsetY;

        const moveSwayPitch = gaitY * 0.0034 * camWalkWeight * camBobScale + landDip * 0.01;
        const moveSwayYaw = gaitX * 0.002 * camWalkWeight * (1 - adsBlend * 0.82);
        const moveSwayRoll = gaitRoll * 0.0026 * camWalkWeight * (1 - adsBlend * 0.75) + strafeTilt;

        // Organic idle breathing body-sway on hands & weapon while standing still
        const idleWeight = THREE.MathUtils.clamp(1 - moveBlend * 0.8, 0.18, 1) * groundedBlend;
        const breathCalm =
          (reloading ? 0.55 : 1) *
          THREE.MathUtils.lerp(1, 0.68, crouchBlend) *
          (1 - adsBlend * 0.82);
        const breathLift = Math.sin(elapsed * 1.42) + 0.18 * Math.sin(elapsed * 2.84 - 0.45);
        const bodyShiftX = Math.sin(elapsed * 0.68 + 0.55) * 0.72 + Math.sin(elapsed * 1.13 + 2.1) * 0.28;
        const shoulderNuance = Math.cos(elapsed * 2.05 + 1.2);
        const idlePosX = bodyShiftX * 0.0068 * idleWeight * breathCalm;
        const idlePosY = (breathLift * 0.0085 + shoulderNuance * 0.0012) * idleWeight * breathCalm;
        const idlePosZ = breathLift * 0.0028 * idleWeight * breathCalm;
        const idleRotPitch = (breathLift * 0.0062 + shoulderNuance * 0.001) * idleWeight * breathCalm;
        const idleRotYaw = bodyShiftX * 0.0044 * idleWeight * breathCalm;
        const idleRotRoll = (bodyShiftX * 0.0052 + breathLift * 0.0018) * idleWeight * breathCalm;

        // Slightly phase-lagged weapon sway for authentic inertial hand/arm follow-through
        const vmLagX = Math.sin(stridePhase - 0.38);
        const vmLagY = Math.sin(stridePhase * 2 - 0.55) - 0.1 * Math.cos(stridePhase * 4 - 1.1);
        const vmLagPitch = Math.sin(stridePhase * 2 - 0.85);
        const vmSpringScale = THREE.MathUtils.lerp(0.65, 0.45, adsBlend);
        const vmZShift = reloadCamKickZ * THREE.MathUtils.lerp(1, 0.42, adsBlend);
        const vmInertiaScale = THREE.MathUtils.lerp(1, 0.45, adsBlend);
        const crouchVmDrop = -0.026 * crouchBlend * (1 - adsBlend * 0.7);
        vmPivot.position.set(
          vmBasePos.x + vmLagX * 0.026 * walkWeight * bobScale + idlePosX + shakeX * 0.015 + lookInertiaX * 0.3 * vmInertiaScale,
          vmBasePos.y + crouchVmDrop + vmLagY * 0.011 * walkWeight * bobScale + idlePosY + landDip * 0.02 + shakeY * 0.015 - lookInertiaY * 0.3 * vmInertiaScale,
          vmBasePos.z + weaponRecoilZ * (1 - adsBlend * 0.35) + vmZShift + idlePosZ + Math.sin(stridePhase * 2) * 0.005 * walkWeight * bobScale,
        );
        vmPivot.rotation.set(
          recoilVmPitch - lookInertiaY * 0.38 * vmInertiaScale + reloadCamKickPitch * vmSpringScale + adsSwayPitch * 0.35 + idleRotPitch + vmLagPitch * 0.009 * walkWeight * bobScale + landDip * 0.016,
          lookInertiaX * 0.38 * vmInertiaScale + reloadCamKickYaw * vmSpringScale + adsSwayYaw * 0.35 + idleRotYaw - vmLagX * 0.014 * walkWeight * bobScale,
          reloadCamKickRoll * vmSpringScale + adsSwayRoll * 0.35 + idleRotRoll + vmLagX * 0.018 * walkWeight * bobScale + strafeTilt * 0.85,
        );

        // FPS low-ready cross-chest sprint cant matching TPP/Front weapon carry posture
        const activeAnimName = activeAnim ?? null;
        const isFireAnimNow =
          isFireAction(activeAnimName) || activeAnimName === 'animation.ai_awp.bolt';
        if (inputRef.current.firing || isFireAnimNow) {
          fpsFireHoldTimer = Math.max(fpsFireHoldTimer, 0.22);
        } else if (fpsFireHoldTimer > 0) {
          fpsFireHoldTimer = Math.max(0, fpsFireHoldTimer - dt);
        }
        const isFpsShootingBrace = !reloading && (inputRef.current.firing || isFireAnimNow || fpsFireHoldTimer > 0);
        const isFpsBusyAnim =
          reloading ||
          isReloadAction(activeAnimName) ||
          isInspectAction(activeAnimName) ||
          Boolean(activeAnimName && activeAnimName.includes('draw'));
        const isFpsLowReady =
          curCamMode === 'fps' &&
          !isFpsShootingBrace &&
          !isFpsBusyAnim &&
          adsTarget === 0 &&
          adsBlend < 0.12 &&
          crouchBlend < 0.35 &&
          actualSpeed > 3.7 &&
          localFwd > 0.25;
        const fpsSprintNorm =
          THREE.MathUtils.smoothstep(actualSpeed, 3.4, 5.9) * THREE.MathUtils.clamp(localFwd, 0, 1);
        const fpsTargetCarry = isFpsLowReady
          ? Math.min(1, Math.max(fpsSprintNorm, isSprinting ? 1 : 0.72))
          : 0;
        fpsSprintCantBlend = THREE.MathUtils.damp(
          fpsSprintCantBlend,
          fpsTargetCarry,
          isFpsLowReady ? 8.5 : 22,
          dt,
        );
        const fpsCant = fpsSprintCantBlend * (1 - adsBlend);
        const fpsWeaponSprintYaw =
          wActive.id === 'awp' ? 0.36 : wActive.id === 'm870' ? 0.40 : 0.42;
        const fpsSprintLagP = stridePhase - 0.42;
        const fpsSprintBobMult = fpsCant * groundedBlend;
        vmCarryPivot.position.set(
          -0.052 * fpsCant + Math.sin(fpsSprintLagP) * 0.016 * fpsSprintBobMult,
          1.05 - 0.044 * fpsCant + Math.cos(fpsSprintLagP * 2) * 0.012 * fpsSprintBobMult,
          -0.14 + 0.022 * fpsCant + Math.cos(fpsSprintLagP) * 0.008 * fpsSprintBobMult,
        );
        vmCarryPivot.rotation.set(
          -0.21 * fpsCant + Math.cos(fpsSprintLagP * 2) * 0.022 * fpsSprintBobMult,
          fpsWeaponSprintYaw * fpsCant + Math.sin(fpsSprintLagP) * 0.046 * fpsSprintBobMult,
          0.26 * fpsCant + Math.cos(fpsSprintLagP) * 0.026 * fpsSprintBobMult,
        );

        // Anchor FPS eye pose & viewmodel matrix BEFORE updating ak47Rig or shifting camera for TPP/FRONT,
        // so ejected shells and dropped magazines ALWAYS originate from the exact FPS gun pose & trajectory.
        _fpsEyePos.set(
          playerPos.x + _right.x * eyeBobX,
          playerPos.y + eyeBobY,
          playerPos.z + _right.z * eyeBobX,
        );
        camera.position.copy(_fpsEyePos);
        if (hasFpsEyePose) {
          camera.quaternion.copy(_fpsEyeQuat);
        } else {
          _fpsEyeQuat.copy(camera.quaternion);
          _fpsAimDir.copy(_aimDir);
        }
        hasFpsEyePose = true;
        camera.updateMatrixWorld();

        if (ak47Rig) {
          ak47Rig.setAds(adsBlend);
          ak47Rig.update(dt);
          ak47Rig.getCameraRotationOffset(_camAnimRot);
          const rigAnim = ak47Rig.getActiveAction();
          const rigTime = ak47Rig.getActiveActionTime();
          const rigDur = ak47Rig.getActiveActionDuration();
          const inspectingNow = isInspectAction(rigAnim);
          const reloadingNow = isReloadAction(rigAnim) || reloading;
          const handTrackNow = inspectingNow || reloadingNow;
          const hasAuthorCamera = reloadingNow || inspectingNow;
          const isM870MidReloadFps =
            rigAnim === 'animation.m870.fp.reload_start' ||
            rigAnim === 'animation.m870.fp.reload';
          const fpsEndFade =
            rigAnim && handTrackNow && !isM870MidReloadFps && rigDur > 0.6
              ? 1 - THREE.MathUtils.smoothstep(rigTime, Math.max(0, rigDur - 0.32), Math.max(0.01, rigDur - 0.04))
              : 1;
          const fpsEarlyInspectGunW = !inspectingNow
            ? 0
            : primaryWeapon.id === 'ak47'
              ? 1 - THREE.MathUtils.smoothstep(rigTime, 1.55, 1.98)
              : primaryWeapon.id === 'awp'
                ? 1 - THREE.MathUtils.smoothstep(rigTime, 2.15, 2.55)
                : 1 - THREE.MathUtils.smoothstep(rigTime, 2.10, 2.50);
          // Gently track whichever hand is moving during inspect & reload across all weapons (stronger on M870 which has no camera bone)
          let targetInspPitch = 0;
          let targetInspYaw = 0;
          let targetInspRoll = 0;
          if (
            handTrackNow &&
            fpsEndFade > 0.02 &&
            ak47Rig.getInspectHandMotion(
              _fpsInspectPosR,
              _fpsInspectPosL,
              _fpsInspectDeltaR,
              _fpsInspectDeltaL,
            )
          ) {
            const isFirstFpsSample = !fpsInspectHasPrev;
            const spdR = fpsInspectHasPrev && dt > 1e-4 ? Math.min(4, _fpsInspectPosR.distanceTo(_fpsInspectPrevR) / dt) : 0;
            const spdL = fpsInspectHasPrev && dt > 1e-4 ? Math.min(4, _fpsInspectPosL.distanceTo(_fpsInspectPrevL) / dt) : 0;
            _fpsInspectPrevR.copy(_fpsInspectPosR);
            _fpsInspectPrevL.copy(_fpsInspectPosL);
            fpsInspectHasPrev = true;
            const actR = _fpsInspectDeltaR.length() + spdR * 0.16;
            const actL = _fpsInspectDeltaL.length() + spdL * 0.16;
            const rawWL = ((actL + 0.025) / (actR + actL + 0.05)) * (1 - fpsEarlyInspectGunW);
            if (isFirstFpsSample && fpsEarlyInspectGunW > 0.9) {
              fpsInspectWeightL = 0;
            } else {
              fpsInspectWeightL = THREE.MathUtils.damp(fpsInspectWeightL, rawWL, 9, dt);
            }
            _fpsInspectFocus
              .copy(_fpsInspectDeltaR)
              .multiplyScalar(1 - fpsInspectWeightL)
              .addScaledVector(_fpsInspectDeltaL, fpsInspectWeightL);
            const isM870 = primaryWeapon.id === 'm870';
            const yawGain = isM870 ? (inspectingNow ? 0.62 : 0.56) : (inspectingNow ? 0.24 : 0.22);
            const pitchGain = isM870 ? (inspectingNow ? 0.42 : 0.38) : (inspectingNow ? 0.18 : 0.16);
            targetInspYaw = THREE.MathUtils.clamp(-_fpsInspectFocus.x * yawGain, -0.14, 0.14) * fpsEndFade;
            targetInspPitch = THREE.MathUtils.clamp(_fpsInspectFocus.y * pitchGain, -0.10, 0.08) * fpsEndFade;
            targetInspRoll = THREE.MathUtils.clamp(targetInspYaw * 0.32, -0.05, 0.05);
          } else {
            fpsInspectHasPrev = false;
            if (!handTrackNow) {
              fpsInspectWeightL = THREE.MathUtils.damp(fpsInspectWeightL, 0.5, 10, dt);
            }
          }
          const fpsLookDamp = handTrackNow && fpsEndFade > 0.99 ? 10 : 14;
          fpsInspectLookPitch = THREE.MathUtils.damp(fpsInspectLookPitch, targetInspPitch, fpsLookDamp, dt);
          fpsInspectLookYaw = THREE.MathUtils.damp(fpsInspectLookYaw, targetInspYaw, fpsLookDamp, dt);
          fpsInspectLookRoll = THREE.MathUtils.damp(fpsInspectLookRoll, targetInspRoll, fpsLookDamp, dt);

          // Blend the author-synced camera bone with the crisp critically-damped magazine/bolt punch on both camera and weapon.
          const targetCamAnimScale = hasAuthorCamera ? 1 - adsBlend * 0.25 : 1 - adsBlend * 0.35;
          smoothAuthorCamScale = THREE.MathUtils.damp(smoothAuthorCamScale, targetCamAnimScale, 14, dt);
          const baseCamAnimScale = smoothAuthorCamScale;
          // Full FPS eye-lock angles fed to the player operator head across all camera modes
          fpsEyeLockPitch =
            _camAnimRot.x * baseCamAnimScale +
            fpsInspectLookPitch * baseCamAnimScale +
            reloadCamKickPitch +
            adsSwayPitch +
            moveSwayPitch +
            lookInertiaY * 0.2;
          fpsEyeLockYaw =
            _camAnimRot.y * baseCamAnimScale +
            fpsInspectLookYaw * baseCamAnimScale +
            reloadCamKickYaw +
            adsSwayYaw +
            moveSwayYaw +
            lookInertiaX * 0.2;
          fpsEyeLockRoll =
            _camAnimRot.z * baseCamAnimScale +
            fpsInspectLookRoll * baseCamAnimScale +
            reloadCamKickRoll +
            adsSwayRoll +
            moveSwayRoll;

          // Record exact FPS camera quaternion & aim direction for world-space shell/mag drops
          _camEuler.set(effPitch, effYaw, 0, 'YXZ');
          _fpsEyeQuat.setFromEuler(_camEuler);
          _camAnimEuler.set(fpsEyeLockPitch, fpsEyeLockYaw, fpsEyeLockRoll, 'ZYX');
          _fpsEyeQuat.multiply(_projQuat.setFromEuler(_camAnimEuler));
          _fpsAimDir.set(0, 0, -1).applyQuaternion(_fpsEyeQuat).normalize();

          const tppFactor = isTppCam ? tppCamBlend : 0;
          const animWeight = THREE.MathUtils.lerp(1, 0.22, tppFactor);
          const totalPitch =
            (_camAnimRot.x * baseCamAnimScale + fpsInspectLookPitch * baseCamAnimScale + reloadCamKickPitch) * animWeight +
            adsSwayPitch +
            moveSwayPitch * THREE.MathUtils.lerp(1, 0.55, tppFactor) +
            lookInertiaY * THREE.MathUtils.lerp(0.2, 0.08, tppFactor);
          const totalYaw =
            (_camAnimRot.y * baseCamAnimScale + fpsInspectLookYaw * baseCamAnimScale + reloadCamKickYaw) * animWeight +
            adsSwayYaw +
            moveSwayYaw * THREE.MathUtils.lerp(1, 0.55, tppFactor) +
            lookInertiaX * THREE.MathUtils.lerp(0.2, 0.08, tppFactor);
          const totalRoll =
            (_camAnimRot.z * baseCamAnimScale + fpsInspectLookRoll * baseCamAnimScale + reloadCamKickRoll) * animWeight +
            adsSwayRoll +
            moveSwayRoll * THREE.MathUtils.lerp(1, 0.65, tppFactor);

          camera.quaternion.copy(_fpsEyeQuat);
          camera.updateMatrixWorld();

          for (let si = pendingAkShellTimers.length - 1; si >= 0; si--) {
            pendingAkShellTimers[si] -= dt;
            if (pendingAkShellTimers[si] <= 0) {
              pendingAkShellTimers.splice(si, 1);
              spawnSpentShell();
            }
          }

          // Seamless viewmodel -> world physics handoff in FPS view (TPP/front runs right after fpBody.update() below)
          if (magHandoffActive && !(curCamMode !== 'fps' && tppCamBlend > 0.35)) {
            stepMagHandoff(false, dt);
          }

          camera.quaternion.setFromEuler(_camEuler);
          _camAnimEuler.set(totalPitch, totalYaw, totalRoll, 'ZYX');
          camera.quaternion.multiply(_projQuat.setFromEuler(_camAnimEuler));
        } else {
          fpsEyeLockPitch = 0;
          fpsEyeLockYaw = 0;
          fpsEyeLockRoll = 0;
          _fpsEyeQuat.copy(camera.quaternion);
          _fpsAimDir.copy(_aimDir);
        }

        if (tppCamBlend > 0.002) {
          camera.getWorldDirection(_aimDir);
          _tppAnchor.set(playerPos.x, playerPos.y - 0.14 + stepCamOffsetY * 0.5, playerPos.z);

          if (lastThirdPersonMode !== curCamMode) {
            tppCamInitialized = false;
            lastThirdPersonMode = curCamMode;
          }

          if (isFrontCam) {
            // Front-facing camera (Minecraft F5 style): orbits ahead of the player and looks back at their face/chest/weapon
            const frontDist = Math.max(0.95, 2.75 - Math.max(0, -effPitch) * 0.35);
            const frontLift = 0.16 + Math.max(0, effPitch) * 0.14;
            _tppShoulder.set(_tppAnchor.x, _tppAnchor.y + frontLift, _tppAnchor.z);
            _tppDesired.copy(_tppShoulder).addScaledVector(_aimDir, frontDist);
            _tppArmDir.subVectors(_tppDesired, _tppShoulder);
            const desiredFrontLen = _tppArmDir.length();
            let blockedDist = desiredFrontLen;
            if (desiredFrontLen > 0.001) {
              _tppArmDir.divideScalar(desiredFrontLen);
              const frontHit = raycastColliders(_tppShoulder, _tppArmDir, desiredFrontLen + 0.28, false);
              if (frontHit) {
                blockedDist = Math.min(blockedDist, Math.max(0.45, frontHit.dist - 0.24));
              }
              for (let probeT = 0.35; probeT <= blockedDist; probeT += 0.28) {
                const px = _tppShoulder.x + _tppArmDir.x * probeT;
                const py = _tppShoulder.y + _tppArmDir.y * probeT;
                const pz = _tppShoulder.z + _tppArmDir.z * probeT;
                const minGroundY = Math.max(0, getArenaTerrainY(px, pz)) + 0.26;
                if (py < minGroundY) {
                  blockedDist = Math.max(0.45, probeT - 0.14);
                  break;
                }
              }
            }
            const armDampRate = blockedDist < tppSafeArmDist ? 28 : 8.5;
            tppSafeArmDist = THREE.MathUtils.damp(tppSafeArmDist, blockedDist, armDampRate, dt);
            _tppDesired.copy(_tppShoulder).addScaledVector(_tppArmDir, tppSafeArmDist);

            if (!tppCamInitialized) {
              _tppCamPos.copy(_tppDesired);
              tppCamInitialized = true;
            } else {
              _tppCamPos.x = THREE.MathUtils.damp(_tppCamPos.x, _tppDesired.x, 22, dt);
              _tppCamPos.y = THREE.MathUtils.damp(_tppCamPos.y, _tppDesired.y, 18, dt);
              _tppCamPos.z = THREE.MathUtils.damp(_tppCamPos.z, _tppDesired.z, 22, dt);
            }

            const camTerrainFloor = Math.max(0, getArenaTerrainY(_tppCamPos.x, _tppCamPos.z)) + 0.24;
            if (_tppCamPos.y < camTerrainFloor) {
              _tppCamPos.y = camTerrainFloor;
            }

            _frontLookTarget.set(_tppAnchor.x, _tppAnchor.y + 0.04, _tppAnchor.z);
            _frontLookMat.lookAt(_tppCamPos, _frontLookTarget, _up);
            _frontCamQuat.setFromRotationMatrix(_frontLookMat);

            _tmpV1.set(
              playerPos.x + _right.x * eyeBobX,
              playerPos.y + eyeBobY,
              playerPos.z + _right.z * eyeBobX,
            );
            const frontArcOffset = Math.sin(tppCamBlend * Math.PI) * 0.72;
            _tmpV3.copy(_tppCamPos).addScaledVector(_right, frontArcOffset);

            camera.position.lerpVectors(_tmpV1, _tmpV3, tppCamBlend);
            camera.quaternion.slerpQuaternions(camera.quaternion, _frontCamQuat, tppCamBlend);
          } else {
            // Dynamic Over-the-Right-Shoulder TPP Camera Rig with two-stage wall/terrain collision pullback
            const rawRightDist =
              THREE.MathUtils.lerp(0.68, 0.5, adsBlend) + tppSmoothStrafeLag + tppSmoothSprintBlend * 0.04;
            const rightSign = rawRightDist >= 0 ? 1 : -1;
            _tmpV2.copy(_right).multiplyScalar(rightSign);
            const shoulderWall = raycastColliders(_tppAnchor, _tmpV2, Math.abs(rawRightDist) + 0.26, false);
            const safeRightDist = shoulderWall
              ? rightSign * Math.min(Math.abs(rawRightDist), Math.max(0.18, shoulderWall.dist - 0.24))
              : rawRightDist;

            const upPitchLift = Math.max(0, -effPitch) * 0.16;
            const lookUpPullIn = Math.max(0, effPitch) * 0.65;
            const shoulderUpDist =
              THREE.MathUtils.lerp(0.18, 0.08, adsBlend) +
              upPitchLift +
              landDip * 0.06 +
              gaitY * 0.012 * camWalkWeight * camBobScale;
            const targetBackDist = Math.max(
              0.55,
              THREE.MathUtils.lerp(2.35, 1.24, adsBlend) + tppSmoothSprintBlend * 0.36 - lookUpPullIn,
            );

            _tppShoulder.copy(_tppAnchor).addScaledVector(_right, safeRightDist);
            _tppShoulder.y += shoulderUpDist;
            _tppDesired.copy(_tppShoulder).addScaledVector(_aimDir, -targetBackDist);
            _tppArmDir.subVectors(_tppDesired, _tppShoulder);
            const desiredArmLen = _tppArmDir.length();
            let blockedDist = desiredArmLen;
            if (desiredArmLen > 0.001) {
              _tppArmDir.divideScalar(desiredArmLen);
              const backHit = raycastColliders(_tppShoulder, _tppArmDir, desiredArmLen + 0.28, false);
              if (backHit) {
                blockedDist = Math.min(blockedDist, Math.max(0.28, backHit.dist - 0.24));
              }
              // Prevent the shoulder camera arm from clipping underneath rolling hills or stairs
              for (let probeT = 0.35; probeT <= blockedDist; probeT += 0.28) {
                const px = _tppShoulder.x + _tppArmDir.x * probeT;
                const py = _tppShoulder.y + _tppArmDir.y * probeT;
                const pz = _tppShoulder.z + _tppArmDir.z * probeT;
                const minGroundY = Math.max(0, getArenaTerrainY(px, pz)) + 0.26;
                if (py < minGroundY) {
                  blockedDist = Math.max(0.28, probeT - 0.14);
                  break;
                }
              }
            }

            const armDampRate = blockedDist < tppSafeArmDist ? 28 : 8.5;
            tppSafeArmDist = THREE.MathUtils.damp(tppSafeArmDist, blockedDist, armDampRate, dt);
            _tppDesired.copy(_tppShoulder).addScaledVector(_tppArmDir, tppSafeArmDist);

            if (!tppCamInitialized) {
              _tppCamPos.copy(_tppDesired);
              tppCamInitialized = true;
            } else {
              _tppCamPos.x = THREE.MathUtils.damp(_tppCamPos.x, _tppDesired.x, 22, dt);
              _tppCamPos.y = THREE.MathUtils.damp(_tppCamPos.y, _tppDesired.y, 18, dt);
              _tppCamPos.z = THREE.MathUtils.damp(_tppCamPos.z, _tppDesired.z, 22, dt);
            }

            // Guarantee camera remains above terrain & out of solid blocks on interpolated frames
            const camTerrainFloor = Math.max(0, getArenaTerrainY(_tppCamPos.x, _tppCamPos.z)) + 0.24;
            if (_tppCamPos.y < camTerrainFloor) {
              _tppCamPos.y = camTerrainFloor;
            }

            _tmpV1.set(
              playerPos.x + _right.x * eyeBobX,
              playerPos.y + eyeBobY,
              playerPos.z + _right.z * eyeBobX,
            );
            camera.position.lerpVectors(_tmpV1, _tppCamPos, tppCamBlend);
          }
        } else {
          tppCamInitialized = false;
          lastThirdPersonMode = curCamMode;
        }

        if (shakeTrauma > 0.002) {
          const shakePosAmp = THREE.MathUtils.lerp(0.14, 0.09, tppCamBlend);
          camera.position.x += shakeX * shakePosAmp;
          camera.position.y += shakeY * shakePosAmp;
          _camAnimEuler.set(shakeY * 0.045, shakeX * 0.035, 0, 'ZYX');
          camera.quaternion.multiply(_projQuat.setFromEuler(_camAnimEuler));
          shakeTrauma = Math.max(0, shakeTrauma - dt * 2.15);
        }

        camera.updateMatrixWorld();
        if (isFrontCam && tppCamBlend > 0.15) {
          _camEuler.set(effPitch, effYaw, 0, 'YXZ');
          _aimDir.set(0, 0, -1).applyEuler(_camEuler).normalize();
        } else {
          camera.getWorldDirection(_aimDir);
        }

        // Wall & terrain distance probe for FPS muzzle flash positioning against nearby cover/ground
        const probeOriginDist = isFrontCam && tppCamBlend > 0.35 ? playerPos : camera.position;
        const wallProbe = raycastColliders(probeOriginDist, _aimDir, 1.85, false);
        const floorProbe = raycastTerrain(probeOriginDist, _aimDir, 1.85, _terrainHitPt, _terrainHitNorm);
        wallClampDist = Math.min(wallProbe ? wallProbe.dist : 99, floorProbe >= 0 ? floorProbe : 99);
        const shouldRenderViewmodel =
          !playerDying && (curCamMode === 'fps' || tppCamBlend < 0.45);
        vmPivot.visible = shouldRenderViewmodel;

        // Sync player operator rig BEFORE firing so 3D weapon muzzle matches the exact current frame pose
        {
          const fpSpeed = Math.hypot(playerHorizVel.x, playerHorizVel.z);
          const fwdDot =
            fpSpeed > 0.2
              ? THREE.MathUtils.clamp((-playerHorizVel.x * Math.sin(yaw) - playerHorizVel.z * Math.cos(yaw)) / Math.max(fpSpeed, 1), -1, 1)
              : 1;
          const strafeDot =
            fpSpeed > 0.2
              ? THREE.MathUtils.clamp((playerHorizVel.x * Math.cos(yaw) - playerHorizVel.z * Math.sin(yaw)) / Math.max(fpSpeed, 1), -1, 1)
              : 0;
          const isTppOrFront = curCamMode !== 'fps' && tppCamBlend > 0.35;
          _fpHeadAnimRot.x = isTppOrFront ? 0 : fpsEyeLockPitch;
          _fpHeadAnimRot.y = isTppOrFront ? 0 : fpsEyeLockYaw;
          _fpHeadAnimRot.z = isTppOrFront ? 0 : fpsEyeLockRoll;
          fpBody.update({
            x: playerPos.x,
            y: Math.max(0, playerPos.y - curEyeOffset),
            z: playerPos.z,
            yaw,
            pitch: effPitch,
            walkSpeed: fpSpeed,
            stridePhase,
            grounded,
            velY: playerVel.y,
            crouchBlend,
            adsBlend,
            fwdNorm: fwdDot,
            strafeNorm: strafeDot,
            elapsedSec: elapsed,
            visible: !playerDying,
            cameraMode: (curCamMode === 'fps' || tppCamBlend <= 0.35) ? 'fps' : curCamMode,
            reloading,
            firing: inputRef.current.firing,
            headAnimRot: _fpHeadAnimRot,
          });
          fpBodyUpdatedThisFrame = true;
          // Seamless TPP/front hand -> world physics magazine drop handoff right after fpBody.update()
          if (magHandoffActive && isTppOrFront) {
            stepMagHandoff(true, dt);
          }
        }

        const sightMinEntityDist =
          isTppCam && !isFrontCam && tppCamBlend > 0.45
            ? Math.max(
                0.5,
                (playerPos.x - camera.position.x) * _aimDir.x +
                  (playerPos.y - camera.position.y) * _aimDir.y +
                  (playerPos.z - camera.position.z) * _aimDir.z +
                  0.12,
              )
            : 0.5;
        if (isFrontCam && tppCamBlend > 0.35) {
          _probeOrigin.copy(playerPos);
        } else {
          _probeOrigin.copy(camera.position);
        }

        const activeWeaponRange = Math.min(220, wActive.range);
        let shouldAutoFire = false;
        if (account.settings.autoFire && !reloading && !pausedRef.current) {
          for (let ei = 0; ei < enemies.length; ei++) {
            const e = enemies[ei];
            _tmpV1.set(e.pos.x, e.pos.y + 1.15, e.pos.z).sub(_probeOrigin);
            const eDist = _tmpV1.length();
            if (eDist <= activeWeaponRange && eDist > 1e-4) {
              _tmpV1.multiplyScalar(1 / eDist);
              if (_tmpV1.dot(_aimDir) > 0.965) {
                shouldAutoFire = true;
                break;
              }
            }
          }
          if (!shouldAutoFire) {
            for (let ti = 0; ti < targets.length; ti++) {
              _tmpV1.copy(targets[ti].mesh.position).sub(_probeOrigin);
              const tDist = _tmpV1.length();
              if (tDist <= activeWeaponRange && tDist > 1e-4) {
                _tmpV1.multiplyScalar(1 / tDist);
                if (_tmpV1.dot(_aimDir) > 0.965) {
                  shouldAutoFire = true;
                  break;
                }
              }
            }
          }
        }

        if (!pausedRef.current && (inputRef.current.firing || shouldAutoFire)) {
          fireWeapon();
        }

        // Crosshair enemy detection (occluded by solid cover and voxel terrain, bounded by weapon range)
        const wallSightHit = raycastColliders(_probeOrigin, _aimDir, activeWeaponRange, false);
        let maxSightDist = wallSightHit ? wallSightHit.dist : activeWeaponRange;
        const terrainSightDist = raycastTerrain(_probeOrigin, _aimDir, maxSightDist, _terrainHitPt, _terrainHitNorm);
        if (terrainSightDist >= 0 && terrainSightDist < maxSightDist) {
          maxSightDist = terrainSightDist;
        }
        enemyAimedNow = false;
        if (mode === 'skirmish') {
          for (let ei = 0; ei < enemies.length; ei++) {
            const e = enemies[ei];
            const hitCheck = raycastEnemyHitZone(e, _probeOrigin, _aimDir, maxSightDist, maxSightDist);
            if (hitCheck && hitCheck.dist > 0.45 && hitCheck.dist <= maxSightDist) {
              enemyAimedNow = true;
              break;
            }
          }
        } else {
          for (let ti = 0; ti < targets.length; ti++) {
            const t = targets[ti];
            const tx = t.mesh.position.x - _probeOrigin.x;
            const ty = t.mesh.position.y - _probeOrigin.y;
            const tz = t.mesh.position.z - _probeOrigin.z;
            const along = tx * _aimDir.x + ty * _aimDir.y + tz * _aimDir.z;
            if (along <= 0.5 || along >= maxSightDist) continue;
            const px = _probeOrigin.x + _aimDir.x * along;
            const py = _probeOrigin.y + _aimDir.y * along;
            const pz = _probeOrigin.z + _aimDir.z * along;
            const distSq =
              (px - t.mesh.position.x) * (px - t.mesh.position.x) +
              (py - t.mesh.position.y) * (py - t.mesh.position.y) +
              (pz - t.mesh.position.z) * (pz - t.mesh.position.z);
            if (distSq <= 0.85 * 0.85) {
              enemyAimedNow = true;
              break;
            }
          }
        }
        const crouchSpreadMult = THREE.MathUtils.lerp(1, 0.68, crouchBlend);
        const hudSpreadEscalation = 1 + Math.pow(activeShotNorm, 1.15) * wActive.spraySpreadRamp;
        const awpHudAirBoost = wActive.id === 'awp' && !grounded ? 7 : 0;
        const awpHudAdsFactor =
          wActive.id === 'awp' ? THREE.MathUtils.clamp(1 - adsBlend / 0.88, 0.08, 1) : 1;
        crosshairSpreadNow = Math.round(
          (1.5 +
            ((wActive.spread * 105 + sprayHeat * (3 + wActive.maxSpraySpread * 90)) *
              hudSpreadEscalation +
              speedNorm * (wActive.id === 'awp' ? 5 : 2) +
              awpHudAirBoost) *
              awpHudAdsFactor) *
            crouchSpreadMult,
        );

        if (muzzleFlashTimer > 0) {
          muzzleFlashTimer = Math.max(0, muzzleFlashTimer - dt);
        }
        syncMuzzleFlashTransform();
        if (muzzleLightIntensity > 0.05) {
          muzzleLightIntensity = THREE.MathUtils.damp(muzzleLightIntensity, 0, 34, dt);
          muzzleFlashLight.intensity = muzzleLightIntensity;
        } else {
          muzzleFlashLight.intensity = 0;
        }
        } // end if (!playerDying)

        // Update primed throwables (TNT, Frag Grenade, Flashbang) with wall & floor bounces
        for (let i = tntBombs.length - 1; i >= 0; i--) {
          const b = tntBombs[i];
          const isTnt = b.kind === 'tnt';
          const isFrag = b.kind === 'frag';
          const isFlash = b.kind === 'flash';
          const radius = isTnt ? 0.32 : 0.16;
          const restitution = isTnt ? 0.35 : 0.46;

          b.fuse -= dt;
          b.vel.y -= (isTnt ? 20 : 22) * dt;
          b.pos.addScaledVector(b.vel, dt);

          // Wall & cover collider bounce
          for (let ci = 0; ci < colliders.length; ci++) {
            const c = colliders[ci];
            if (c.walkSolid === false) continue;
            if (
              b.pos.x + radius <= c.minX ||
              b.pos.x - radius >= c.maxX ||
              b.pos.y + radius <= c.minY ||
              b.pos.y - radius >= c.maxY ||
              b.pos.z + radius <= c.minZ ||
              b.pos.z - radius >= c.maxZ
            ) {
              continue;
            }
            const dL = b.pos.x - c.minX;
            const dR = c.maxX - b.pos.x;
            const dB = b.pos.y - c.minY;
            const dT = c.maxY - b.pos.y;
            const dBk = b.pos.z - c.minZ;
            const dFr = c.maxZ - b.pos.z;
            const m = Math.min(dL, dR, dB, dT, dBk, dFr);
            let impactSpeed = 0;
            if (m === dT) {
              b.pos.y = c.maxY + radius;
              impactSpeed = Math.abs(b.vel.y);
              b.vel.y = Math.abs(b.vel.y) * restitution;
              b.vel.x *= 0.72;
              b.vel.z *= 0.72;
            } else if (m === dB) {
              b.pos.y = c.minY - radius;
              impactSpeed = Math.abs(b.vel.y);
              b.vel.y = -Math.abs(b.vel.y) * restitution;
            } else if (m === dL) {
              b.pos.x = c.minX - radius;
              impactSpeed = Math.abs(b.vel.x);
              b.vel.x = -Math.abs(b.vel.x) * restitution;
            } else if (m === dR) {
              b.pos.x = c.maxX + radius;
              impactSpeed = Math.abs(b.vel.x);
              b.vel.x = Math.abs(b.vel.x) * restitution;
            } else if (m === dBk) {
              b.pos.z = c.minZ - radius;
              impactSpeed = Math.abs(b.vel.z);
              b.vel.z = -Math.abs(b.vel.z) * restitution;
            } else {
              b.pos.z = c.maxZ + radius;
              impactSpeed = Math.abs(b.vel.z);
              b.vel.z = Math.abs(b.vel.z) * restitution;
            }
            if (!isTnt && impactSpeed > 1.8 && b.bounces < 4) {
              b.bounces += 1;
              soundEngine.playGrenadeBounce(b.pos.distanceTo(playerPos));
            }
          }

          // Terrain floor bounce
          const throwFloorY = Math.max(-0.35, getArenaTerrainY(b.pos.x, b.pos.z)) + radius;
          if (b.pos.y < throwFloorY) {
            const impactVy = Math.abs(b.vel.y);
            b.pos.y = throwFloorY;
            if (!isTnt && impactVy > 1.8 && b.bounces < 4) {
              b.bounces += 1;
              soundEngine.playGrenadeBounce(b.pos.distanceTo(playerPos));
            }
            b.vel.y = impactVy * restitution;
            if (b.vel.y < 0.45) b.vel.y = 0;
            b.vel.x *= 0.68;
            b.vel.z *= 0.68;
          }

          b.mesh.position.copy(b.pos);
          const horizSpd = Math.hypot(b.vel.x, b.vel.z);
          if (isTnt) {
            b.mesh.rotation.x += 5 * dt;
            b.mesh.rotation.y += 2.2 * dt;
            const blinkRate = b.fuse < 0.45 ? 36 : 16;
            const flashOn = Math.sin(elapsed * blinkRate) > 0;
            const bombMats = (b.mesh as THREE.Mesh).material as THREE.MeshStandardMaterial[];
            for (const bm of bombMats) {
              bm.emissive.set(flashOn ? '#ffffff' : '#000000');
              bm.emissiveIntensity = flashOn ? (b.fuse < 0.45 ? 0.95 : 0.65) : 0;
            }
            b.mesh.scale.setScalar(1 + (b.fuse < 0.45 ? (flashOn ? 0.14 : 0.04) : 0));
          } else {
            const spinRate = 1.6 + Math.min(10, horizSpd * 0.95);
            b.mesh.rotation.x += spinRate * dt;
            b.mesh.rotation.z += spinRate * 0.7 * dt;
            if (b.ledMat) {
              const blinkRate = b.fuse < 0.5 ? 38 : 16;
              const on = Math.sin(elapsed * blinkRate) > 0;
              b.ledMat.emissiveIntensity = on ? 1.8 : 0.2;
            }
          }

          // Fuse smoke / fizz trail
          b.smokeAccum += dt;
          if (b.smokeAccum >= (isTnt ? 0.075 : 0.055)) {
            b.smokeAccum = 0;
            const fuseSmoke = new THREE.Mesh(particleGeo, fuseSmokeMat);
            fuseSmoke.position.set(b.pos.x, b.pos.y + (isTnt ? 0.42 : 0.14), b.pos.z);
            dynamicGroup.add(fuseSmoke);
            particles.push({
              mesh: fuseSmoke,
              vel: new THREE.Vector3(
                (Math.random() - 0.5) * 0.5,
                1.2 + Math.random() * 0.9,
                (Math.random() - 0.5) * 0.5,
              ),
              rotVel: new THREE.Vector3(1.5, 1.5, 1.5),
              life: 0,
              maxLife: isTnt ? 0.45 : 0.28,
              gravity: -1.2,
              drag: 1.6,
              bounce: 0,
              baseScale: isTnt ? 1.05 : 0.48,
              kind: 'smoke',
            });
          }

          if (b.fuse <= 0) {
            if (isFlash) {
              spawnFlashExplosion(b.pos);
            } else {
              const blastRadius = isFrag ? 8.4 : 7.2;
              const maxDmg = isFrag ? 225 : 195;
              spawnExplosion(b.pos);
              alertBotsToNoise(b.pos.x, b.pos.y, b.pos.z, 42, false);
              if (isFrag) {
                spawnParticles(b.pos, '#30343a', 14, 9.5);
                applyPlayerBlastDamage(b.pos, 78, 6.8);
              }
              for (let rIdx = 0; rIdx < ragdolls.length; rIdx++) {
                applyBlastToRagdoll(ragdolls[rIdx], b.pos, blastRadius + 0.5, isFrag ? 1.35 : 1.18);
              }
              for (let dwIdx = 0; dwIdx < droppedWeapons.length; dwIdx++) {
                const dw = droppedWeapons[dwIdx];
                const dx = dw.pos.x - b.pos.x;
                const dy = dw.pos.y - b.pos.y;
                const dz = dw.pos.z - b.pos.z;
                const d = Math.hypot(dx, dy, dz);
                if (d < blastRadius + 0.4 && d > 1e-4) {
                  const power = (1 - d / (blastRadius + 0.4)) * (isFrag ? 10 : 8.5);
                  dw.settled = false;
                  dw.sleepTimer = 0;
                  dw.vel.x += (dx / d) * power;
                  dw.vel.y += 3.2 + power * 0.55;
                  dw.vel.z += (dz / d) * power;
                  dw.angVel.set(
                    (Math.random() - 0.5) * 14,
                    (Math.random() - 0.5) * 12,
                    (Math.random() - 0.5) * 14,
                  );
                }
              }
              // AoE blast damage & knockback
              for (let eIdx = enemies.length - 1; eIdx >= 0; eIdx--) {
                const e = enemies[eIdx];
                const d = e.pos.distanceTo(b.pos);
                if (d < blastRadius) {
                  const blastDmg = Math.max(1, Math.round(maxDmg * (1 - d / (blastRadius + 0.8))));
                  e.hp -= blastDmg;
                  _tmpV1.set(e.pos.x, e.pos.y + 1.55, e.pos.z);
                  spawnDamageNumber(_tmpV1, blastDmg, 'blast');
                  const away = e.pos.clone().sub(b.pos);
                  away.y = 0;
                  if (away.lengthSq() > 0.001) {
                    away.normalize();
                    const blastDist = (1 - d / blastRadius) * (isFrag ? 1.35 : 1.1);
                    const steps = Math.max(1, Math.ceil(blastDist / 0.22));
                    for (let bs = 0; bs < steps; bs++) {
                      e.pos.addScaledVector(away, blastDist / steps);
                      resolveHorizontal(e.pos, 0.56, e.pos.y, false, 1.68);
                    }
                    e.pos.y = Math.max(0, getArenaTerrainY(e.pos.x, e.pos.z));
                  } else {
                    away.set(0, 0, 1);
                  }
                  if (e.hp <= 0) {
                    kills += 1;
                    score += e.variant === 'heavy' ? 180 : 120;
                    killTimer = 0.25;
                    soundEngine.playHit(true, false);
                    soundEngine.playDeath(true, e.pos.distanceTo(playerPos));
                    _tmpV1.set(e.pos.x, e.pos.y + 1, e.pos.z);
                    spawnParticles(_tmpV1, '#ff4b3a', 12, 6);
                    const blastPower = 0.95 + (1 - d / blastRadius) * 0.75;
                    spawnEnemyRagdoll(e, b.pos, away, blastPower, true);
                    enemies.splice(eIdx, 1);
                  } else {
                    e.hurtTimer = Math.max(e.hurtTimer, 1.6);
                    if (e.aiState === 'patrol') e.aiState = 'alert_turn';
                  }
                }
              }
            }
            dynamicGroup.remove(b.mesh);
            if (b.disposeVisual) {
              b.disposeVisual();
            } else if (b.mesh instanceof THREE.Mesh && Array.isArray(b.mesh.material)) {
              b.mesh.material.forEach((m) => m.dispose());
            }
            tntBombs.splice(i, 1);
          }
        }

        // Mode-specific simulation
        if (mode === 'skirmish') {
          const startBotReload = (bot: EnemyEntity) => {
            if (bot.reloadTimer > 0) return;
            const isEmpty = bot.ammo <= 0;
            bot.reloadWasEmpty = isEmpty;
            bot.rig.setAdditionalMagHidden(false);
            if (bot.weaponId === 'm870') {
              bot.m870ShellsLeft = Math.max(1, bot.maxAmmo - bot.ammo);
              bot.reloadStage = 'start';
              bot.reloadStageTimer = 0.46;
              bot.reloadTimer = 0.46 + bot.m870ShellsLeft * 0.61 + (isEmpty ? 1.01 : 0.66);
              bot.rig.playAction('animation.m870.fp.reload_start');
            } else {
              bot.reloadStage = 'ak_reload';
              bot.reloadStageTimer = isEmpty ? 2.45 : 1.85;
              bot.reloadTimer = bot.reloadStageTimer;
              bot.rig.playAction(isEmpty ? 'animation.ak47.reload' : 'animation.ak47.tacreload');
            }
          };

          const pickSplitFlankSide = (botIdx: number): number => {
            const eSelf = enemies[botIdx];
            const selfAng = Math.atan2(eSelf.pos.x - playerPos.x, eSelf.pos.z - playerPos.z);
            let cwPressure = 0;
            let ccwPressure = 0;
            for (let j = 0; j < enemies.length; j++) {
              if (j === botIdx) continue;
              const o = enemies[j];
              const diff = wrapBotAngle(Math.atan2(o.pos.x - playerPos.x, o.pos.z - playerPos.z) - selfAng);
              if (diff > 0 && diff < 1.8) cwPressure += 1;
              else if (diff < 0 && diff > -1.8) ccwPressure += 1;
            }
            if (cwPressure !== ccwPressure) return cwPressure < ccwPressure ? 1 : -1;
            return Math.random() > 0.5 ? 1 : -1;
          };

          const assignCoverForBot = (
            bot: EnemyEntity,
            threatPos: THREE.Vector3,
            coverDuration: number,
          ): boolean => {
            if (!pickSafeCoverSpot(bot.pos, threatPos, bot.coverTarget, bot.peekTarget, bot)) {
              return false;
            }
            bot.hasCoverTarget = true;
            bot.hasPeekTarget =
              bot.verticalPeek ||
              Math.hypot(bot.peekTarget.x - bot.coverTarget.x, bot.peekTarget.z - bot.coverTarget.z) > 0.55;
            bot.aiState = 'take_cover';
            bot.aiTimer = coverDuration;
            computeBotPath(bot, bot.coverTarget.x, bot.coverTarget.z, true, threatPos.x, threatPos.z);
            return true;
          };

          // Assign distinct squad approach sectors dynamically so bots always fan out onto Left/Right/Rear wings instead of funneling head-on
          const SQUAD_WING_SECTORS = [-1.62, 1.62, -0.68, 0.68, -2.42, 2.42, -1.18, 1.18];
          if (enemies.length > 1) {
            const sectorUsed = new Set<number>();
            for (let si = 0; si < enemies.length; si++) {
              const bot = enemies[si];
              let bestSlot = si % SQUAD_WING_SECTORS.length;
              // Prefer assigning flankers/rushers to wide wings and anchors to front-angled cover offsets
              const preferWide = bot.role === 'flanker' || bot.role === 'rusher';
              let bestScore = -1e9;
              for (let k = 0; k < SQUAD_WING_SECTORS.length; k++) {
                if (sectorUsed.has(k) && sectorUsed.size < SQUAD_WING_SECTORS.length) continue;
                const ang = SQUAD_WING_SECTORS[k];
                const isWide = Math.abs(ang) >= 1.1;
                const roleFit = preferWide ? (isWide ? 4 : -2) : isWide ? 0 : 3;
                const continuity = Math.abs(wrapBotAngle(ang - bot.flankSectorAngle)) < 0.45 ? 3 : 0;
                const sc = roleFit + continuity - k * 0.05;
                if (sc > bestScore) {
                  bestScore = sc;
                  bestSlot = k;
                }
              }
              sectorUsed.add(bestSlot);
              bot.flankSectorAngle = SQUAD_WING_SECTORS[bestSlot];
            }
          }

          let activeFlankersCount = 0;
          for (let fi = 0; fi < enemies.length; fi++) {
            if (enemies[fi].aiState === 'flank') activeFlankersCount += 1;
          }
          const maxSimultaneousFlankers = Math.max(2, Math.ceil(enemies.length * 0.65));
          const pLookX = -Math.sin(yaw);
          const pLookZ = -Math.cos(yaw);

          const maxIsland = ARENA_HALF - 8.5;
          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            const toPlayerX = playerPos.x - e.pos.x;
            const toPlayerZ = playerPos.z - e.pos.z;
            const dist = Math.hypot(toPlayerX, toPlayerZ) || 0.001;
            const dirX = toPlayerX / dist;
            const dirZ = toPlayerZ / dist;
            const yawToPlayer = Math.atan2(toPlayerX, toPlayerZ);

            e.hurtTimer = Math.max(0, e.hurtTimer - dt);
            e.blindTimer = Math.max(0, e.blindTimer - dt);
            e.suppressedTimer = Math.max(0, e.suppressedTimer - dt);
            e.reactionTimer = Math.max(0, e.reactionTimer - dt);
            e.evadeTimer = Math.max(0, e.evadeTimer - dt);
            e.pathTimer -= dt;
            e.calloutTimer -= dt;
            e.aiTimer -= dt;
            e.glanceTimer -= dt;
            e.wallDetourTimer = Math.max(0, e.wallDetourTimer - dt);
            e.jukeTimer = Math.max(0, e.jukeTimer - dt);
            e.jukeCooldown = Math.max(0, e.jukeCooldown - dt);
            e.scanPhase += dt * (e.aiState === 'cover_hide' ? 1.85 : 1.15);

            const angleToPlayer = Math.abs(wrapBotAngle(yawToPlayer - e.yaw));
            const inFOV = angleToPlayer < 1.58 || dist < 8.5 || e.hurtTimer > 0.08;
            const eyeY = e.pos.y + (e.crouching ? 1.12 : 1.48);
            const canSeePlayer =
              e.blindTimer <= 0 &&
              dist < 42 &&
              inFOV &&
              botHasLOS(e.pos.x, eyeY, e.pos.z, playerPos.x, playerPos.y - 0.15, playerPos.z);

            // Human-like target acquisition delay when newly spotting player (gives fair peek/ambush counterplay!)
            if (canSeePlayer && !e.wasSeeingPlayer) {
              const caughtFromBehind = angleToPlayer > 1.2;
              const baseDelay = wave <= 1 ? 0.44 : 0.31;
              e.reactionTimer = Math.max(e.reactionTimer, caughtFromBehind ? baseDelay + 0.2 : baseDelay);
            }
            e.wasSeeingPlayer = canSeePlayer;

            if (canSeePlayer) {
              e.lastSeenPos.copy(playerPos);
              e.seenTimer = 0;
              // Delayed squad callout to nearby teammates (respects human communication time, never wallhacks)
              if (e.calloutTimer <= 0) {
                e.calloutTimer = 1.25 + Math.random() * 0.45;
                for (let j = 0; j < enemies.length; j++) {
                  if (j === i) continue;
                  const mate = enemies[j];
                  if (mate.blindTimer > 0 || mate.seenTimer < 1.1) continue;
                  if (mate.pos.distanceToSquared(e.pos) <= 16 * 16) {
                    mate.lastSeenPos.set(
                      playerPos.x + (Math.random() - 0.5) * 2.2,
                      playerPos.y,
                      playerPos.z + (Math.random() - 0.5) * 2.2,
                    );
                    mate.seenTimer = Math.min(mate.seenTimer, 1.35);
                    if (mate.aiState === 'patrol') {
                      if (
                        (mate.role === 'flanker' || mate.role === 'rusher' || Math.abs(mate.flankSectorAngle) >= 1.1) &&
                        activeFlankersCount < maxSimultaneousFlankers
                      ) {
                        mate.strafeDir = mate.flankSectorAngle >= 0 ? 1 : -1;
                        pickFlankSpot(
                          mate.pos,
                          mate.lastSeenPos,
                          mate.strafeDir,
                          mate.patrolTarget,
                          mate.weaponId === 'm870' ? 7.0 : 12.8,
                          mate,
                        );
                        mate.aiState = 'flank';
                        mate.aiTimer = 3.2 + Math.random() * 1.4;
                        activeFlankersCount += 1;
                      } else {
                        mate.aiState = 'alert_turn';
                        mate.aiTimer = 0.75 + Math.random() * 0.35;
                      }
                    }
                  }
                }
              }
            } else {
              e.seenTimer += dt;
            }

            // Never cheat with true playerPos when LOS is lost
            const knownThreatPos = canSeePlayer ? playerPos : e.lastSeenPos;

            // Player aim & suppression pressure: +1 means player is staring straight at this bot, <0 means player looks away
            const pToBotDot = -dirX * pLookX - dirZ * pLookZ;
            const playerLookingStraightAtBot = canSeePlayer && dist < 34 && pToBotDot > 0.962;
            const threatenedByAim =
              playerLookingStraightAtBot && (adsBlend > 0.4 || shotsInBurst > 0 || e.suppressedTimer > 0.25);

            if (threatenedByAim && e.jukeTimer <= 0 && e.jukeCooldown <= 0 && e.reloadTimer <= 0) {
              e.jukeDir = Math.random() > 0.5 ? 1 : -1;
              e.jukeTimer = 0.38;
              e.jukeCooldown = 2.4 + Math.random() * 1.2;
              e.strafeDir = e.jukeDir;
            }

            // Grenade / TNT hazard awareness: scramble away after brief realistic reaction
            if (e.blindTimer <= 0 && tntBombs.length > 0 && e.evadeTimer <= 0.1) {
              for (let bi = 0; bi < tntBombs.length; bi++) {
                const bomb = tntBombs[bi];
                if (bomb.kind === 'flash') continue;
                // Let thrown bomb settle/travel slightly so well-cooked grenades still reward the player
                if (bomb.bounces === 0 && bomb.fuse > 1.22) continue;
                const bx = e.pos.x - bomb.pos.x;
                const bz = e.pos.z - bomb.pos.z;
                const bDist = Math.hypot(bx, bz);
                if (bDist < 8.4 && bDist > 0.05) {
                  e.evadeTimer = 0.72;
                  e.evadeDirX = bx / bDist;
                  e.evadeDirZ = bz / bDist;
                  if (e.aiState === 'cover_hide' || e.aiState === 'cover_peek') {
                    e.aiState = 'engage';
                    e.aiTimer = 1.6;
                  }
                  break;
                }
              }
            }

            // Real weapon reload stage progression (NEVER plays inspect!)
            if (e.reloadTimer > 0) {
              e.reloadTimer -= dt;
              e.reloadStageTimer -= dt;
              if (e.weaponId === 'm870') {
                if (e.reloadStageTimer <= 0) {
                  if (e.reloadStage === 'start') {
                    e.reloadStage = 'shell';
                    e.reloadStageTimer = 0.61;
                    e.rig.playAction('animation.m870.fp.reload');
                  } else if (e.reloadStage === 'shell') {
                    e.ammo = Math.min(e.maxAmmo, e.ammo + 1);
                    e.m870ShellsLeft -= 1;
                    if (e.m870ShellsLeft > 0 && e.ammo < e.maxAmmo) {
                      e.reloadStageTimer = 0.61;
                      e.rig.playAction('animation.m870.fp.reload');
                    } else {
                      e.reloadStage = 'finish';
                      e.reloadStageTimer = e.reloadWasEmpty ? 1.01 : 0.66;
                      e.rig.playAction(
                        e.reloadWasEmpty
                          ? 'animation.m870.fp.reload_empty_finish'
                          : 'animation.m870.fp.reload_finish',
                      );
                    }
                  } else if (e.reloadStage === 'finish' || e.reloadTimer <= 0) {
                    e.ammo = e.maxAmmo;
                    e.reloadTimer = 0;
                    e.reloadStage = 'none';
                    e.burstLeft = 1;
                  }
                }
              } else if (e.reloadTimer <= 0 || e.reloadStageTimer <= 0) {
                e.ammo = e.maxAmmo;
                e.reloadTimer = 0;
                e.reloadStage = 'none';
                e.burstLeft = 3 + Math.floor(Math.random() * 2);
              }
            }

            // Tactical state transitions: cover-seeking reload, cover-peek (lateral & vertical), suppressed ducking, & squad split flanking
            const hpRatio = e.hp / e.maxHp;
            const lowAmmo = e.ammo <= Math.max(1, Math.floor(e.maxAmmo * 0.25));
            const idealFlankDist = e.weaponId === 'm870' ? 6.8 : 13.5;
            const playerFacingAway = pToBotDot < 0.35;
            const assignedWideWing = Math.abs(e.flankSectorAngle) >= 1.1;

            if (e.aiState === 'engage') {
              if (e.ammo <= 0 && e.reloadTimer <= 0) {
                startBotReload(e);
                assignCoverForBot(e, knownThreatPos, 4.2);
              } else if (
                (e.hurtTimer > 0.4 && hpRatio < 0.44) ||
                (e.suppressedTimer > 0.7 && e.role !== 'rusher' && Math.random() < 0.08)
              ) {
                if (assignCoverForBot(e, knownThreatPos, 3.8)) {
                  if (lowAmmo && e.reloadTimer <= 0) startBotReload(e);
                }
              } else if (
                dist > 11.5 &&
                assignedWideWing &&
                pToBotDot > 0.65 &&
                !threatenedByAim &&
                activeFlankersCount < maxSimultaneousFlankers &&
                e.aiTimer < 1.6
              ) {
                // Wing-assigned bots break off from head-on lanes into wide flanking arcs instead of marching down the center!
                e.strafeDir = e.flankSectorAngle >= 0 ? 1 : -1;
                pickFlankSpot(e.pos, knownThreatPos, e.strafeDir, e.patrolTarget, idealFlankDist, e);
                e.aiState = 'flank';
                e.aiTimer = 3.6 + Math.random() * 1.4;
                activeFlankersCount += 1;
              } else if (!canSeePlayer && e.seenTimer > 1.25) {
                if (activeFlankersCount < maxSimultaneousFlankers || e.role !== 'anchor') {
                  e.strafeDir = e.flankSectorAngle >= 0 ? 1 : pickSplitFlankSide(i);
                  pickFlankSpot(e.pos, e.lastSeenPos, e.strafeDir, e.patrolTarget, idealFlankDist, e);
                  e.aiState = 'flank';
                  e.aiTimer = 3.5 + Math.random() * 1.4;
                  activeFlankersCount += 1;
                } else {
                  if (!assignCoverForBot(e, e.lastSeenPos, 3.2)) {
                    e.aiTimer = 2.0;
                  }
                }
              } else if (e.aiTimer <= 0) {
                if (
                  (assignedWideWing || e.role === 'flanker' || e.role === 'rusher' || (e.weaponId === 'm870' && dist > 10.5)) &&
                  !threatenedByAim &&
                  activeFlankersCount < maxSimultaneousFlankers
                ) {
                  e.strafeDir = e.flankSectorAngle >= 0 ? 1 : pickSplitFlankSide(i);
                  pickFlankSpot(
                    e.pos,
                    knownThreatPos,
                    e.strafeDir,
                    e.patrolTarget,
                    e.weaponId === 'm870' ? 6.8 : 13.2,
                    e,
                  );
                  e.aiState = 'flank';
                  e.aiTimer = 3.4 + Math.random() * 1.2;
                  activeFlankersCount += 1;
                } else if (e.role === 'anchor' && Math.random() < 0.5 && assignCoverForBot(e, knownThreatPos, 3.4)) {
                  // Anchor holds staggered forward cover & peeks cleanly
                } else {
                  e.aiTimer = 2.5 + Math.random() * 1.5;
                }
              }
            } else if (e.aiState === 'take_cover') {
              const distCover = Math.hypot(e.coverTarget.x - e.pos.x, e.coverTarget.z - e.pos.z);
              if (!e.hasCoverTarget || distCover < 1.15 || e.aiTimer <= 0) {
                e.aiState = 'cover_hide';
                e.aiTimer =
                  e.reloadTimer > 0
                    ? Math.max(0.75, e.reloadTimer + 0.25)
                    : 0.65 + Math.random() * 0.55;
                if (e.reloadTimer <= 0 && e.ammo < Math.ceil(e.maxAmmo * 0.65)) {
                  startBotReload(e);
                  e.aiTimer = Math.max(e.aiTimer, e.reloadTimer + 0.2);
                }
              }
            } else if (e.aiState === 'cover_hide') {
              e.coverCheckTimer -= dt;
              let exposedHere = false;
              if (e.coverCheckTimer <= 0) {
                e.coverCheckTimer = 0.18;
                exposedHere = botHasLOS(
                  e.pos.x,
                  e.pos.y + 1.05,
                  e.pos.z,
                  playerPos.x,
                  playerPos.y - 0.15,
                  playerPos.z,
                );
              }
              if (exposedHere && e.reloadTimer <= 0) {
                e.reactionTimer = Math.max(e.reactionTimer, 0.28);
                if (hpRatio < 0.55 && assignCoverForBot(e, playerPos, 3.2)) {
                  // Relocate to fresh cover shielding the new angle
                } else {
                  e.aiState = 'engage';
                  e.aiTimer = 2.8;
                }
              } else if (e.aiTimer <= 0 && e.reloadTimer <= 0) {
                if (e.hasPeekTarget && dist < 36 && (Math.random() < 0.76 || e.verticalPeek)) {
                  e.aiState = 'cover_peek';
                  e.peekBurstCount = 0;
                  e.reactionTimer = Math.max(e.reactionTimer, 0.24);
                  e.aiTimer = 2.1 + Math.random() * 0.9;
                } else {
                  e.aiState = 'engage';
                  e.aiTimer = 2.8 + Math.random() * 1.6;
                }
              }
            } else if (e.aiState === 'cover_peek') {
              if (e.ammo <= 0 && e.reloadTimer <= 0) {
                startBotReload(e);
                e.aiState = 'cover_hide';
                e.aiTimer = e.reloadTimer + 0.3;
              } else if ((e.hurtTimer > 0.35 && hpRatio < 0.48) || (e.suppressedTimer > 0.95 && hpRatio < 0.6)) {
                e.aiState = 'cover_hide';
                e.aiTimer = 0.75 + Math.random() * 0.55;
              } else if (e.peekBurstCount >= (e.weaponId === 'm870' ? 1 : 3) || e.aiTimer <= 0) {
                if (hpRatio < 0.68 || e.role === 'anchor') {
                  e.aiState = 'cover_hide';
                  e.aiTimer = 0.7 + Math.random() * 0.55;
                } else {
                  e.aiState = 'engage';
                  e.aiTimer = 2.6 + Math.random() * 1.4;
                }
              }
            } else if (e.aiState === 'flank') {
              const distFlank = Math.hypot(e.patrolTarget.x - e.pos.x, e.patrolTarget.z - e.pos.z);
              const stillHeadOn = pToBotDot > 0.72 && dist > 8.8;
              if (e.ammo <= 0 && e.reloadTimer <= 0) {
                startBotReload(e);
                assignCoverForBot(e, knownThreatPos, 4.0);
              } else if (
                canSeePlayer &&
                ((!stillHeadOn && dist < (e.weaponId === 'm870' ? 9.5 : 15.5)) ||
                  dist < 7.2 ||
                  (playerFacingAway && dist < 24) ||
                  e.hurtTimer > 0.4)
              ) {
                // Spring out of flank ONLY once off-angle (outside player's center view), close ambush, or tagged!
                if (e.hurtTimer > 0.4 && hpRatio < 0.48 && assignCoverForBot(e, playerPos, 3.4)) {
                  // Tagged mid-flank: duck into nearby cover cleanly
                } else {
                  e.aiState = 'engage';
                  e.aiTimer = 2.8 + Math.random() * 1.5;
                }
              } else if (distFlank < 1.85 || e.aiTimer <= 0) {
                if (canSeePlayer || dist < 24) {
                  e.aiState = 'engage';
                  e.aiTimer = 2.8 + Math.random() * 1.5;
                } else {
                  pickPatrolSpot(e.pos, e.patrolTarget);
                  computeBotPath(e, e.patrolTarget.x, e.patrolTarget.z, false);
                  e.aiState = 'patrol';
                  e.aiTimer = 3.6 + Math.random() * 2.0;
                }
              }
            } else if (e.aiState === 'patrol') {
              if (canSeePlayer) {
                if (assignedWideWing && dist > 11.5 && activeFlankersCount < maxSimultaneousFlankers) {
                  e.strafeDir = e.flankSectorAngle >= 0 ? 1 : -1;
                  pickFlankSpot(e.pos, playerPos, e.strafeDir, e.patrolTarget, idealFlankDist, e);
                  e.aiState = 'flank';
                  e.aiTimer = 3.5 + Math.random() * 1.2;
                  activeFlankersCount += 1;
                } else if ((hpRatio < 0.5 || e.ammo <= 0 || e.role === 'anchor') && assignCoverForBot(e, playerPos, 3.5)) {
                  if (e.ammo <= 0 && e.reloadTimer <= 0) startBotReload(e);
                } else {
                  e.aiState = 'engage';
                  e.aiTimer = 2.4 + Math.random() * 1.6;
                }
              } else if (e.aiTimer <= 0 || Math.hypot(e.patrolTarget.x - e.pos.x, e.patrolTarget.z - e.pos.z) < 1.8) {
                if (dist > 20 && activeFlankersCount < maxSimultaneousFlankers) {
                  e.strafeDir = e.flankSectorAngle >= 0 ? 1 : pickSplitFlankSide(i);
                  pickFlankSpot(e.pos, e.lastSeenPos, e.strafeDir, e.patrolTarget, idealFlankDist, e);
                  e.aiState = 'flank';
                  activeFlankersCount += 1;
                } else {
                  pickPatrolSpot(e.pos, e.patrolTarget);
                  computeBotPath(e, e.patrolTarget.x, e.patrolTarget.z, false);
                }
                e.aiTimer = 3.4 + Math.random() * 2.2;
              }
            } else if (e.aiState === 'alert_turn') {
              if (canSeePlayer || angleToPlayer < 0.42 || e.aiTimer <= 0) {
                if (assignedWideWing && dist > 11.5 && activeFlankersCount < maxSimultaneousFlankers) {
                  e.strafeDir = e.flankSectorAngle >= 0 ? 1 : -1;
                  pickFlankSpot(e.pos, knownThreatPos, e.strafeDir, e.patrolTarget, idealFlankDist, e);
                  e.aiState = 'flank';
                  activeFlankersCount += 1;
                } else if (hpRatio < 0.54 && assignCoverForBot(e, knownThreatPos, 3.4)) {
                  // duck into cover
                } else {
                  e.aiState = 'engage';
                }
                e.aiTimer = 2.4 + Math.random() * 1.6;
              }
            }

            // Refresh A* waypoints lazily during navigation states so bots adapt if player places blocks or moves
            if (e.pathTimer <= 0 && (e.aiState === 'take_cover' || e.aiState === 'flank' || e.aiState === 'patrol')) {
              const goal = e.aiState === 'take_cover' ? e.coverTarget : e.patrolTarget;
              if (Math.hypot(goal.x - e.pos.x, goal.z - e.pos.z) > 3.2) {
                computeBotPath(
                  e,
                  goal.x,
                  goal.z,
                  e.aiState !== 'patrol',
                  knownThreatPos.x,
                  knownThreatPos.z,
                );
              } else {
                e.pathTimer = 0.6;
              }
            }

            const followWaypointsToward = (goalX: number, goalZ: number, outVec: THREE.Vector3): number => {
              while (e.waypointIdx < e.waypoints.length) {
                const wp = e.waypoints[e.waypointIdx];
                if (Math.hypot(wp.x - e.pos.x, wp.z - e.pos.z) < 1.35) {
                  e.waypointIdx += 1;
                } else {
                  break;
                }
              }
              const tx = (e.waypointIdx < e.waypoints.length ? e.waypoints[e.waypointIdx].x : goalX) - e.pos.x;
              const tz = (e.waypointIdx < e.waypoints.length ? e.waypoints[e.waypointIdx].z : goalZ) - e.pos.z;
              const td = Math.hypot(tx, tz);
              if (td > 0.01) {
                outVec.set(tx / td, 0, tz / td);
              } else {
                outVec.set(0, 0, 0);
              }
              return Math.hypot(goalX - e.pos.x, goalZ - e.pos.z);
            };

            // Compute desired move vector, speed, desired facing yaw, crouch, and low-ready posture
            _tmpV3.set(0, 0, 0);
            let moveSpeedMult = 1.0;
            let desiredYaw = e.yaw;
            let turnSpeed = 5.4;
            let wantCrouch = false;
            let lowReady = 0;

            if (e.evadeTimer > 0) {
              // Sprint away from nearby grenade/TNT!
              _tmpV3.set(e.evadeDirX, 0, e.evadeDirZ);
              moveSpeedMult = 1.56;
              desiredYaw = Math.atan2(_tmpV3.x, _tmpV3.z);
              turnSpeed = 8.2;
              lowReady = 0.8;
            } else if (e.aiState === 'take_cover') {
              const td = followWaypointsToward(e.coverTarget.x, e.coverTarget.z, _tmpV3);
              moveSpeedMult = 1.54;
              if (td > 2.6 && (e.hurtTimer > 0.1 || e.reloadTimer > 0)) {
                const weave = Math.sin(elapsed * 4.6 + e.id * 1.7) * 0.2;
                _tmpV3.x += -_tmpV3.z * weave;
                _tmpV3.z += _tmpV3.x * weave;
                if (_tmpV3.lengthSq() > 0.001) _tmpV3.normalize();
              }
              desiredYaw = e.reloadTimer > 0 && td < 3.6 ? yawToPlayer : Math.atan2(_tmpV3.x, _tmpV3.z);
              turnSpeed = 7.0;
              lowReady = e.reloadTimer > 0 ? 0.15 : 0.72;
            } else if (e.aiState === 'cover_hide') {
              const tx = e.coverTarget.x - e.pos.x;
              const tz = e.coverTarget.z - e.pos.z;
              const td = Math.hypot(tx, tz);
              if (td > 0.42) {
                _tmpV3.set(tx / td, 0, tz / td);
                moveSpeedMult = 0.85;
              }
              wantCrouch = true;
              lowReady = e.reloadTimer > 0 ? 0.12 : 0.22;
              desiredYaw =
                Math.atan2(e.lastSeenPos.x - e.pos.x, e.lastSeenPos.z - e.pos.z) +
                Math.sin(e.scanPhase) * 0.2;
              turnSpeed = 5.4;
            } else if (e.aiState === 'cover_peek') {
              // Vertical crouch-peek stands straight up over low cover; corner peek steps laterally out
              const targetX = e.verticalPeek ? e.coverTarget.x : e.peekTarget.x;
              const targetZ = e.verticalPeek ? e.coverTarget.z : e.peekTarget.z;
              const tx = targetX - e.pos.x;
              const tz = targetZ - e.pos.z;
              const td = Math.hypot(tx, tz);
              if (td > 0.32) {
                _tmpV3.set(tx / td, 0, tz / td);
                moveSpeedMult = 0.96;
              }
              wantCrouch = false;
              lowReady = 0;
              desiredYaw = canSeePlayer
                ? yawToPlayer
                : Math.atan2(e.lastSeenPos.x - e.pos.x, e.lastSeenPos.z - e.pos.z);
              turnSpeed = 7.6;
            } else if (e.aiState === 'flank') {
              followWaypointsToward(e.patrolTarget.x, e.patrolTarget.z, _tmpV3);
              moveSpeedMult = 1.44;
              desiredYaw = canSeePlayer && dist < 15 ? yawToPlayer : Math.atan2(_tmpV3.x, _tmpV3.z);
              turnSpeed = 6.0;
              lowReady = e.reloadTimer > 0 ? 0.14 : canSeePlayer && dist < 14 ? 0.08 : 0.65;
            } else if (e.aiState === 'patrol') {
              followWaypointsToward(e.patrolTarget.x, e.patrolTarget.z, _tmpV3);
              moveSpeedMult = 0.78;
              desiredYaw =
                (_tmpV3.lengthSq() > 0.01 ? Math.atan2(_tmpV3.x, _tmpV3.z) : e.yaw) +
                Math.sin(e.scanPhase) * 0.32;
              turnSpeed = 3.2;
              lowReady = 0.82;
            } else if (e.aiState === 'alert_turn') {
              desiredYaw = Math.atan2(e.lastSeenPos.x - e.pos.x, e.lastSeenPos.z - e.pos.z);
              turnSpeed = 7.6;
              lowReady = 0.12;
            } else {
              // 'engage': advance along split tangential wing arcs (never straight head-on!) inside optimal weapon range
              const preferredMaxDist = e.weaponId === 'm870' ? 9.0 : 18.0;
              const preferredMinDist = e.weaponId === 'm870' ? 3.5 : 5.8;
              const wingSign = e.flankSectorAngle >= 0 ? 1 : -1;
              const wingWeight = THREE.MathUtils.clamp(Math.abs(e.flankSectorAngle) * 0.48, 0.28, 0.85);
              if (!canSeePlayer && e.seenTimer > 0.25) {
                const lsX = e.lastSeenPos.x - e.pos.x;
                const lsZ = e.lastSeenPos.z - e.pos.z;
                const lsD = Math.hypot(lsX, lsZ);
                if (lsD > 1.2) {
                  const nx = lsX / lsD;
                  const nz = lsZ / lsD;
                  // Curve slightly toward assigned wing instead of walking single-file behind teammates
                  _tmpV3.set(nx - nz * wingSign * (wingWeight * 0.6), 0, nz + nx * wingSign * (wingWeight * 0.6));
                }
              } else if (dist > preferredMaxDist) {
                // Close distance diagonally onto assigned left/right flank wing rather than rushing head-on
                const perpX = -dirZ * wingSign;
                const perpZ = dirX * wingSign;
                _tmpV3.set(dirX * 0.72 + perpX * wingWeight, 0, dirZ * 0.72 + perpZ * wingWeight);
              } else if (dist < preferredMinDist) {
                if (isBotSpotClear(e.pos.x - dirX * 1.2, e.pos.y, e.pos.z - dirZ * 1.2, 0.58)) {
                  _tmpV3.set(-dirX * 0.78, 0, -dirZ * 0.78);
                }
              } else if (enemies.length > 1 && Math.abs(e.flankSectorAngle) >= 1.1 && !threatenedByAim) {
                // Subtly orbit outward along assigned wing so multiple bots naturally form a crossfire
                const perpX = -dirZ * wingSign;
                const perpZ = dirX * wingSign;
                if (isBotSpotClear(e.pos.x + perpX * 1.2, e.pos.y, e.pos.z + perpZ * 1.2, 0.58)) {
                  _tmpV3.set(perpX * 0.65, 0, perpZ * 0.65);
                }
              }
              if (e.jukeTimer > 0) {
                let perpX = -dirZ * e.strafeDir;
                let perpZ = dirX * e.strafeDir;
                if (!isBotSpotClear(e.pos.x + perpX * 1.15, e.pos.y, e.pos.z + perpZ * 1.15, 0.58)) {
                  e.strafeDir = -e.strafeDir;
                  perpX = -perpX;
                  perpZ = -perpZ;
                }
                _tmpV3.x += perpX * 0.95;
                _tmpV3.z += perpZ * 0.95;
              }
              if (_tmpV3.lengthSq() > 0.01) _tmpV3.normalize();
              moveSpeedMult =
                e.reloadTimer > 0
                  ? 0.68
                  : e.jukeTimer > 0
                    ? 1.15
                    : e.weaponId === 'm870'
                      ? 1.08
                      : 0.94;
              wantCrouch =
                e.reloadTimer > 0 ||
                (canSeePlayer &&
                  dist <= preferredMaxDist &&
                  dist >= preferredMinDist &&
                  (hpRatio < 0.62 || e.suppressedTimer > 0.3) &&
                  e.jukeTimer <= 0);
              lowReady = e.reloadTimer > 0 ? 0.14 : canSeePlayer ? 0 : 0.3;
              desiredYaw = canSeePlayer
                ? yawToPlayer
                : Math.atan2(e.lastSeenPos.x - e.pos.x, e.lastSeenPos.z - e.pos.z);
              turnSpeed = 7.2;
            }

            if (e.blindTimer > 0) {
              // Flashbanged bots stumble slowly with weapon lowered and cannot track player
              _tmpV3.set(
                Math.sin(elapsed * 2.1 + e.id * 1.3),
                0,
                Math.cos(elapsed * 1.9 + e.id * 0.8),
              ).normalize();
              moveSpeedMult = 0.36;
              wantCrouch = e.blindTimer > 1.15;
              lowReady = 1.0;
              desiredYaw = e.yaw + Math.sin(elapsed * 5.2 + e.id) * 0.55;
              turnSpeed = 2.6;
            }

            // Soft bot-to-bot separation so teammates fan out naturally around blocks instead of overlapping
            let sepX = 0;
            let sepZ = 0;
            for (let j = 0; j < enemies.length; j++) {
              if (j === i) continue;
              const o = enemies[j];
              const dx = e.pos.x - o.pos.x;
              const dz = e.pos.z - o.pos.z;
              const d = Math.hypot(dx, dz);
              if (d > 0.01 && d < 2.25) {
                const w = (2.25 - d) / 2.25;
                sepX += (dx / d) * w;
                sepZ += (dz / d) * w;
              }
            }
            if (Math.abs(sepX) > 0.01 || Math.abs(sepZ) > 0.01) {
              _tmpV3.x += sepX * 0.55;
              _tmpV3.z += sepZ * 0.55;
              if (_tmpV3.lengthSq() > 1.0) _tmpV3.normalize();
            }

            // Predictive obstacle-avoidance steering + soft wall standoff repulsion (prevents walking straight into walls or vibrating!)
            const wantMove = _tmpV3.lengthSq() > 0.02;
            if (wantMove) {
              steerBotAroundWalls(e, _tmpV3.x, _tmpV3.z, _tmpV1);
              const [repX, repZ] = computeBotWallRepulsion(
                e.pos.x,
                e.pos.y,
                e.pos.z,
                e.aiState === 'cover_hide' ? 0.62 : 0.78,
              );
              _tmpV1.x += repX * 0.65;
              _tmpV1.z += repZ * 0.65;
              if (_tmpV1.lengthSq() > 0.01) _tmpV1.normalize();
            } else {
              _tmpV1.set(0, 0, 0);
            }

            const targetSpd = wantMove ? e.speed * moveSpeedMult : 0;
            const targetVx = _tmpV1.x * targetSpd;
            const targetVz = _tmpV1.z * targetSpd;
            e.velX = THREE.MathUtils.damp(e.velX, targetVx, 11.5, dt);
            e.velZ = THREE.MathUtils.damp(e.velZ, targetVz, 11.5, dt);

            // Face smoothly toward target yaw (or follow detour heading smoothly when turning around walls)
            e.yaw = moveBotYawToward(e.yaw, desiredYaw, turnSpeed * dt);
            e.crouching = wantCrouch;

            const prevBotX = e.pos.x;
            const prevBotZ = e.pos.z;
            const stepLen = Math.hypot(e.velX, e.velZ) * dt;
            if (stepLen > 1e-4) {
              const subSteps = Math.max(1, Math.min(4, Math.ceil(stepLen / 0.2)));
              const subDx = (e.velX * dt) / subSteps;
              const subDz = (e.velZ * dt) / subSteps;
              for (let ss = 0; ss < subSteps; ss++) {
                const attemptX = THREE.MathUtils.clamp(e.pos.x + subDx, -maxIsland, maxIsland);
                const attemptZ = THREE.MathUtils.clamp(e.pos.z + subDz, -maxIsland, maxIsland);
                e.pos.x = attemptX;
                e.pos.z = attemptZ;
                resolveHorizontal(e.pos, 0.56, e.pos.y, false, 1.68);
                // If pushed out by a wall, cancel ONLY the into-wall normal velocity so sliding along wall is silky & jitter-free
                const pushX = e.pos.x - attemptX;
                const pushZ = e.pos.z - attemptZ;
                const pushLen = Math.hypot(pushX, pushZ);
                if (pushLen > 0.004) {
                  const nx = pushX / pushLen;
                  const nz = pushZ / pushLen;
                  const vn = e.velX * nx + e.velZ * nz;
                  if (vn < 0) {
                    e.velX -= vn * nx;
                    e.velZ -= vn * nz;
                  }
                }
              }
            } else {
              resolveHorizontal(e.pos, 0.56, e.pos.y, false, 1.68);
            }

            // Net progress watchdog: if a route stays obstructed over 0.85s, cleanly recompute fresh A* route
            if (wantMove) {
              e.progressCheckTimer -= dt;
              if (e.progressCheckTimer <= 0) {
                const netProgress = Math.hypot(e.pos.x - e.progressRefPos.x, e.pos.z - e.progressRefPos.z);
                e.progressRefPos.copy(e.pos);
                e.progressCheckTimer = 0.85;
                if (netProgress < 0.65) {
                  e.wallFollowSign = -e.wallFollowSign;
                  e.wallDetourTimer = 1.5;
                  if (e.aiState === 'patrol' || e.aiState === 'flank') {
                    pickFlankSpot(e.pos, e.lastSeenPos, e.wallFollowSign, e.patrolTarget, idealFlankDist, e);
                  } else if (e.aiState === 'take_cover' || e.aiState === 'cover_peek') {
                    if (!assignCoverForBot(e, knownThreatPos, 3.2)) {
                      e.aiState = 'engage';
                      e.aiTimer = 2.0;
                    }
                  }
                }
              }
            } else {
              e.progressRefPos.copy(e.pos);
              e.progressCheckTimer = 0.85;
            }

            const botTargetY = Math.max(0, getArenaTerrainY(e.pos.x, e.pos.z));
            const prevBotY = e.pos.y;
            e.pos.y = THREE.MathUtils.damp(e.pos.y, botTargetY, 14, dt);
            const botVelY = dt > 1e-4 ? (e.pos.y - prevBotY) / dt : 0;

            const botVelX = dt > 1e-4 ? (e.pos.x - prevBotX) / dt : 0;
            const botVelZ = dt > 1e-4 ? (e.pos.z - prevBotZ) / dt : 0;
            const rawBotSpeed = Math.hypot(botVelX, botVelZ);
            const botActualSpeed = rawBotSpeed < 0.16 ? 0 : rawBotSpeed;
            if (botActualSpeed > 0.16) {
              e.walkPhase += dt * Math.min(2.6, botActualSpeed / 3.2) * 8.2;
            }
            const aimTargetY = canSeePlayer ? playerPos.y - 0.22 : e.pos.y + 1.35;
            const botAimPitch =
              e.aiState === 'engage' || e.aiState === 'cover_peek' || e.aiState === 'alert_turn'
                ? Math.atan2(aimTargetY - (e.pos.y + 1.35), dist)
                : -0.04;
            const botTracksPlayer =
              e.blindTimer <= 0 &&
              (canSeePlayer ||
                e.aiState === 'engage' ||
                e.aiState === 'cover_peek' ||
                e.aiState === 'alert_turn');
            const botAlertness =
              canSeePlayer
                ? 1.0
                : e.aiState === 'engage' || e.aiState === 'cover_peek' || e.aiState === 'alert_turn'
                  ? 0.78
                  : e.aiState === 'flank' || e.aiState === 'take_cover'
                    ? 0.55
                    : 0.25;
            e.rig.setPose({
              x: e.pos.x,
              y: e.pos.y,
              z: e.pos.z,
              yaw: e.yaw,
              aimPitch: botAimPitch,
              walkSpeed: botActualSpeed,
              velX: botActualSpeed > 0 ? botVelX : 0,
              velZ: botActualSpeed > 0 ? botVelZ : 0,
              velY: botVelY,
              grounded: Math.abs(e.pos.y - botTargetY) < 0.28,
              crouch: e.crouching,
              reloading: e.reloadTimer > 0,
              lowReady,
              phase: e.walkPhase,
              elapsedSec: elapsed,
              dt,
              lookTargetWorld: botTracksPlayer ? playerPos : null,
              firing: canSeePlayer && e.fireTimer > 0.08 && e.reloadTimer <= 0 && e.blindTimer <= 0,
              hurt: e.hurtTimer > 0,
              blinded: e.blindTimer > 0,
              alertness: botAlertness,
            });

            // Bots fire predictive lead-aimed bursts during engage OR while peeking out from cover (never instant aimbot snap!)
            e.fireTimer -= dt;
            const aimedAtPlayer = Math.abs(wrapBotAngle(yawToPlayer - e.yaw)) < 0.42;
            const botWeaponSpec = getWeaponSpec(e.weaponId);
            const maxEngageRange =
              e.weaponId === 'm870'
                ? Math.min(25, botWeaponSpec.range)
                : Math.min(38, botWeaponSpec.range);
            const canFireState = e.aiState === 'engage' || e.aiState === 'cover_peek';
            if (
              e.blindTimer <= 0 &&
              e.evadeTimer <= 0 &&
              e.reactionTimer <= 0 &&
              e.fireTimer <= 0 &&
              canFireState &&
              e.reloadTimer <= 0 &&
              e.ammo > 0 &&
              canSeePlayer &&
              aimedAtPlayer &&
              dist < maxEngageRange
            ) {
              e.ammo -= 1;
              e.fireAlt = !e.fireAlt;
              if (e.aiState === 'cover_peek') e.peekBurstCount += 1;
              const leadScale = wave <= 1 ? 0.34 : 0.44;
              const leadTime = Math.min(0.4, (dist / 24) * leadScale);
              const aimX = playerPos.x + playerHorizVel.x * leadTime;
              const aimY = playerPos.y - 0.24;
              const aimZ = playerPos.z + playerHorizVel.z * leadTime;
              const movingSpreadBonus = botActualSpeed > 1.2 ? 0.22 : 0;

              if (e.weaponId === 'm870') {
                e.burstLeft = 1;
                e.rig.playAction('animation.m870.shoot.nsight');
                if (e.ammo <= 0) {
                  startBotReload(e);
                  assignCoverForBot(e, playerPos, 4.2);
                  e.fireTimer = 1.4;
                } else {
                  e.fireTimer = 0.84 + Math.random() * 0.24;
                }
                e.rig.triggerRecoil();
                soundEngine.playEnemyShot(dist, 'm870');
                const muzzleY = e.pos.y + (e.crouching ? 1.08 : 1.35);
                const pelletSpread = 1.24 + dist * 0.04 + movingSpreadBonus;
                for (let pIdx = 0; pIdx < 5; pIdx++) {
                  const start = new THREE.Vector3(e.pos.x, muzzleY, e.pos.z);
                  _tmpV4
                    .set(
                      aimX + (Math.random() - 0.5) * pelletSpread,
                      aimY + (Math.random() - 0.5) * (0.42 + pelletSpread * 0.28),
                      aimZ + (Math.random() - 0.5) * pelletSpread,
                    )
                    .sub(start)
                    .normalize();
                  const mesh = createBulletObject(false);
                  mesh.position.copy(start);
                  _projTarget.copy(start).add(_tmpV4);
                  mesh.lookAt(_projTarget);
                  dynamicGroup.add(mesh);
                  projectiles.push({
                    mesh,
                    pos: start,
                    vel: _tmpV4.clone().multiplyScalar(25),
                    life: 1.15,
                    fromPlayer: false,
                    damage: e.variant === 'heavy' ? 5 : 4,
                    hitLeaves: new Set<ArenaCollider>(),
                  });
                }
              } else {
                e.burstLeft -= 1;
                e.rig.playAction(e.fireAlt ? 'animation.ak47.fire' : 'animation.ak47.fire2');
                if (e.ammo <= 0) {
                  startBotReload(e);
                  assignCoverForBot(e, playerPos, 4.2);
                  e.fireTimer = 1.5;
                } else if (e.burstLeft <= 0) {
                  e.burstLeft = 3 + Math.floor(Math.random() * 2);
                  e.fireTimer = e.variant === 'heavy' ? 0.85 + Math.random() * 0.38 : 1.05 + Math.random() * 0.48;
                } else {
                  e.fireTimer = e.variant === 'heavy' ? 0.20 + Math.random() * 0.08 : 0.22 + Math.random() * 0.1;
                }

                e.rig.triggerRecoil();
                soundEngine.playEnemyShot(dist, e.weaponId);
                const start = new THREE.Vector3(e.pos.x, e.pos.y + (e.crouching ? 1.08 : 1.35), e.pos.z);
                const spread =
                  (e.aiState === 'cover_peek' ? 0.68 : e.variant === 'heavy' ? 0.94 : 0.8) +
                  movingSpreadBonus +
                  (wave <= 1 ? 0.14 : 0);
                _tmpV4
                  .set(
                    aimX + (Math.random() - 0.5) * spread,
                    aimY + (Math.random() - 0.5) * 0.32,
                    aimZ + (Math.random() - 0.5) * spread,
                  )
                  .sub(start)
                  .normalize();
                const mesh = createBulletObject(false);
                mesh.position.copy(start);
                _projTarget.copy(start).add(_tmpV4);
                mesh.lookAt(_projTarget);
                dynamicGroup.add(mesh);
                projectiles.push({
                  mesh,
                  pos: start,
                  vel: _tmpV4.clone().multiplyScalar(23),
                  life: 2.0,
                  fromPlayer: false,
                  damage: e.variant === 'heavy' ? 11 : 7,
                  hitLeaves: new Set<ArenaCollider>(),
                });
              }
            }
          }

          if (enemies.length === 0) {
            if (wave >= MAX_WAVES) {
              finishGame(true);
            } else {
              if (waveTransitionTimer === 0) {
                banner = `Wave ${wave} Cleared!`;
                bannerTimer = 1.4;
              }
              waveTransitionTimer += dt;
              if (waveTransitionTimer >= 1.2) {
                waveTransitionTimer = 0;
                wave += 1;
                hp = Math.min(100, hp + 35);
                kitCharges = Math.min(tacticalKit.charges, kitCharges + 2);
                medkits = Math.min(MEDKIT_MAX_CHARGES, medkits + 1);
                spawnWave(wave);
              }
            }
          }
        } else {
          // Endless Training Range mode: smooth, slow moving targets that collide cleanly with all blocks
          const patrolMinX = -23;
          const patrolMaxX = 23;
          const patrolMinZ = -27;
          const patrolMaxZ = 7;

          for (let ti = 0; ti < targets.length; ti++) {
            const t = targets[ti];
            const pos = t.mesh.position;

            // Gentle organic curved drift so patrol arcs look smooth and natural
            const vLen = Math.hypot(t.velX, t.velZ);
            if (vLen > 1e-4) {
              const turnRate = Math.sin(elapsed * 0.48 + t.phase) * 0.36;
              const cosT = Math.cos(turnRate * dt);
              const sinT = Math.sin(turnRate * dt);
              const nvx = t.velX * cosT - t.velZ * sinT;
              const nvz = t.velX * sinT + t.velZ * cosT;
              t.velX = nvx;
              t.velZ = nvz;
            } else {
              t.velX = t.speed;
              t.velZ = 0;
            }

            // Soft boundary turn-around well before edge
            if (pos.x < patrolMinX + 1.2 && t.velX < 0) t.velX = THREE.MathUtils.damp(t.velX, t.speed, 4.5, dt);
            if (pos.x > patrolMaxX - 1.2 && t.velX > 0) t.velX = THREE.MathUtils.damp(t.velX, -t.speed, 4.5, dt);
            if (pos.z < patrolMinZ + 1.2 && t.velZ < 0) t.velZ = THREE.MathUtils.damp(t.velZ, t.speed, 4.5, dt);
            if (pos.z > patrolMaxZ - 1.2 && t.velZ > 0) t.velZ = THREE.MathUtils.damp(t.velZ, -t.speed, 4.5, dt);

            // Predictive obstacle steer so targets curve smoothly around boulders, trees & placed blocks
            const speedNow = Math.hypot(t.velX, t.velZ) || 1;
            const dirX = t.velX / speedNow;
            const dirZ = t.velZ / speedNow;
            const lookDist = 1.35;
            const lookX = pos.x + dirX * lookDist;
            const lookZ = pos.z + dirZ * lookDist;
            for (let ci = 0; ci < colliders.length; ci++) {
              const c = colliders[ci];
              if (c.walkSolid === false) continue;
              if (pos.y + TARGET_HALF_HEIGHT <= c.minY || pos.y - TARGET_HALF_HEIGHT >= c.maxY) continue;
              const r = TARGET_HALF_RADIUS + 0.18;
              if (lookX + r > c.minX && lookX - r < c.maxX && lookZ + r > c.minZ && lookZ - r < c.maxZ) {
                const cx = (c.minX + c.maxX) * 0.5;
                const cz = (c.minZ + c.maxZ) * 0.5;
                const awayX = pos.x - cx;
                const awayZ = pos.z - cz;
                const awayLen = Math.hypot(awayX, awayZ) || 1;
                t.velX = THREE.MathUtils.damp(t.velX, (awayX / awayLen) * t.speed, 5.5, dt);
                t.velZ = THREE.MathUtils.damp(t.velZ, (awayZ / awayLen) * t.speed, 5.5, dt);
                break;
              }
            }

            // Re-normalize to exact calm cruise speed
            const normLen = Math.hypot(t.velX, t.velZ) || 1;
            t.velX = (t.velX / normLen) * t.speed;
            t.velZ = (t.velZ / normLen) * t.speed;

            // Sub-step horizontal motion & enforce hard AABB collision resolution against every solid block
            const subSteps = Math.max(1, Math.ceil((t.speed * dt) / 0.18));
            const subDt = dt / subSteps;
            for (let s = 0; s < subSteps; s++) {
              pos.x += t.velX * subDt;
              pos.z += t.velZ * subDt;

              if (pos.x < patrolMinX) {
                pos.x = patrolMinX;
                t.velX = Math.abs(t.velX);
              } else if (pos.x > patrolMaxX) {
                pos.x = patrolMaxX;
                t.velX = -Math.abs(t.velX);
              }
              if (pos.z < patrolMinZ) {
                pos.z = patrolMinZ;
                t.velZ = Math.abs(t.velZ);
              } else if (pos.z > patrolMaxZ) {
                pos.z = patrolMaxZ;
                t.velZ = -Math.abs(t.velZ);
              }

              for (let ci = 0; ci < colliders.length; ci++) {
                const c = colliders[ci];
                if (c.walkSolid === false) continue;
                if (pos.y + TARGET_HALF_HEIGHT <= c.minY || pos.y - TARGET_HALF_HEIGHT >= c.maxY) continue;
                const eMinX = c.minX - TARGET_HALF_RADIUS;
                const eMaxX = c.maxX + TARGET_HALF_RADIUS;
                const eMinZ = c.minZ - TARGET_HALF_RADIUS;
                const eMaxZ = c.maxZ + TARGET_HALF_RADIUS;
                if (pos.x > eMinX && pos.x < eMaxX && pos.z > eMinZ && pos.z < eMaxZ) {
                  const pushL = pos.x - eMinX;
                  const pushR = eMaxX - pos.x;
                  const pushN = pos.z - eMinZ;
                  const pushS = eMaxZ - pos.z;
                  const minPush = Math.min(pushL, pushR, pushN, pushS);
                  if (minPush === pushL) {
                    pos.x = eMinX;
                    t.velX = -Math.abs(t.velX);
                  } else if (minPush === pushR) {
                    pos.x = eMaxX;
                    t.velX = Math.abs(t.velX);
                  } else if (minPush === pushN) {
                    pos.z = eMinZ;
                    t.velZ = -Math.abs(t.velZ);
                  } else {
                    pos.z = eMaxZ;
                    t.velZ = Math.abs(t.velZ);
                  }
                }
              }

              // Soft target-to-target separation so moving targets don't clip through each other
              for (let tj = 0; tj < targets.length; tj++) {
                if (tj === ti) continue;
                const otherPos = targets[tj].mesh.position;
                const dx = pos.x - otherPos.x;
                const dz = pos.z - otherPos.z;
                const distSq = dx * dx + dz * dz;
                const minSep = 1.75;
                if (distSq > 1e-6 && distSq < minSep * minSep) {
                  const d = Math.sqrt(distSq);
                  const overlap = (minSep - d) * 0.5;
                  const nx = dx / d;
                  const nz = dz / d;
                  pos.x += nx * overlap;
                  pos.z += nz * overlap;
                  t.velX += nx * 0.45;
                  t.velZ += nz * 0.45;
                }
              }
            }

            // Gentle smooth vertical bob clamped safely above ground & any low blocks underneath
            const desiredY = t.basePos.y + Math.sin(elapsed * t.bobSpeed + t.phase) * t.bobAmp;
            let floorSupportY = Math.max(1, getArenaTerrainY(pos.x, pos.z));
            for (let ci = 0; ci < colliders.length; ci++) {
              const c = colliders[ci];
              if (c.walkSolid === false) continue;
              if (
                pos.x + TARGET_HALF_RADIUS > c.minX &&
                pos.x - TARGET_HALF_RADIUS < c.maxX &&
                pos.z + TARGET_HALF_RADIUS > c.minZ &&
                pos.z - TARGET_HALF_RADIUS < c.maxZ &&
                c.maxY <= pos.y + 0.35 &&
                c.maxY > floorSupportY
              ) {
                floorSupportY = c.maxY;
              }
            }
            const minSafeY = floorSupportY + TARGET_HALF_HEIGHT + 0.14;
            pos.y = THREE.MathUtils.damp(pos.y, Math.max(minSafeY, desiredY), 7.5, dt);

            // Keep bullseye face oriented smoothly toward the player
            const faceYaw = Math.atan2(playerPos.x - pos.x, playerPos.z - pos.z);
            t.mesh.rotation.y = faceYaw;
          }
        }

        // Update projectiles & hits with swept segment checks (zero tunneling, zero cover pass-through)
        for (let i = projectiles.length - 1; i >= 0; i--) {
          const p = projectiles[i];
          _tmpPrevPos.copy(p.pos);
          p.life -= dt;
          p.pos.addScaledVector(p.vel, dt);
          p.mesh.position.copy(p.pos);
          if (p.fromPlayer) {
            const streakMesh = p.mesh.children[2];
            if (streakMesh && !streakMesh.visible && p.pos.distanceToSquared(camera.position) > 1.35 * 1.35) {
              streakMesh.visible = true;
            }
          }

          let remove = p.life <= 0;

          _tmpV1.copy(p.pos).sub(_tmpPrevPos);
          const segLen = _tmpV1.length();
          if (p.maxRange !== undefined) {
            p.distTraveled = (p.distTraveled ?? 0) + segLen;
            if (p.distTraveled >= p.maxRange) {
              remove = true;
            }
          }
          let solidDist = segLen;
          let solidHit: ReturnType<typeof raycastColliders> = null;
          let terrainHitDist = -1;

          if (segLen > 1e-4) {
            _tmpSegDir.copy(_tmpV1).multiplyScalar(1 / segLen);

            solidHit = raycastColliders(_tmpPrevPos, _tmpSegDir, segLen, false);
            if (solidHit) {
              solidDist = solidHit.dist;
            }
            terrainHitDist = raycastTerrain(_tmpPrevPos, _tmpSegDir, solidDist, _terrainHitPt, _terrainHitNorm);
            if (terrainHitDist >= 0 && terrainHitDist <= solidDist) {
              solidDist = terrainHitDist;
              solidHit = null;
            }

            // Exact ray-vs-AABB slab intersection so leaf particles ONLY burst when the bullet genuinely passes through leaves
            for (let ci = 0; ci < colliders.length; ci++) {
              const c = colliders[ci];
              if (c.surface !== 'leaves' || p.hitLeaves?.has(c)) continue;
              let tMin = 0;
              let tMax = solidDist;
              const ox = _tmpPrevPos.x;
              const oy = _tmpPrevPos.y;
              const oz = _tmpPrevPos.z;
              const dx = _tmpSegDir.x;
              const dy = _tmpSegDir.y;
              const dz = _tmpSegDir.z;
              let hitLeaf = true;

              if (Math.abs(dx) < 1e-6) {
                if (ox < c.minX || ox > c.maxX) hitLeaf = false;
              } else {
                const inv = 1 / dx;
                let t1 = (c.minX - ox) * inv;
                let t2 = (c.maxX - ox) * inv;
                if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
                if (t1 > tMin) tMin = t1;
                if (t2 < tMax) tMax = t2;
                if (tMin > tMax) hitLeaf = false;
              }
              if (hitLeaf) {
                if (Math.abs(dy) < 1e-6) {
                  if (oy < c.minY || oy > c.maxY) hitLeaf = false;
                } else {
                  const inv = 1 / dy;
                  let t1 = (c.minY - oy) * inv;
                  let t2 = (c.maxY - oy) * inv;
                  if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
                  if (t1 > tMin) tMin = t1;
                  if (t2 < tMax) tMax = t2;
                  if (tMin > tMax) hitLeaf = false;
                }
              }
              if (hitLeaf) {
                if (Math.abs(dz) < 1e-6) {
                  if (oz < c.minZ || oz > c.maxZ) hitLeaf = false;
                } else {
                  const inv = 1 / dz;
                  let t1 = (c.minZ - oz) * inv;
                  let t2 = (c.maxZ - oz) * inv;
                  if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
                  if (t1 > tMin) tMin = t1;
                  if (t2 < tMax) tMax = t2;
                  if (tMin > tMax) hitLeaf = false;
                }
              }
              if (hitLeaf) {
                p.hitLeaves?.add(c);
                _tmpV2.copy(_tmpPrevPos).addScaledVector(_tmpSegDir, tMin);
                spawnLeafBurst(_tmpV2, _tmpSegDir);
              }
            }

            // React physically when bullets clip dropped magazines or spent brass casings
            if (droppedMags.length > 0 || spentShells.length > 0) {
              const powerScale = p.damage >= 80 ? 1.55 : 1.0;
              hitGroundPropsWithSegment(_tmpPrevPos, _tmpSegDir, solidDist, powerScale, elapsed);
            }
          }

          // Check player projectile against enemies / targets BEFORE solid cover behind them
          if (p.fromPlayer && segLen > 1e-4) {
            if (mode === 'skirmish') {
              let bestEnemyIdx = -1;
              let bestT = solidDist;
              let bestZone: 'head' | 'body' | 'legs' = 'body';

              for (let eIdx = enemies.length - 1; eIdx >= 0; eIdx--) {
                const e = enemies[eIdx];
                const hit = raycastEnemyHitZone(e, _tmpPrevPos, _tmpSegDir, segLen, bestT);
                if (hit && hit.dist <= bestT) {
                  bestT = hit.dist;
                  bestEnemyIdx = eIdx;
                  bestZone = hit.zone;
                }
              }

              if (bestEnemyIdx !== -1) {
                const e = enemies[bestEnemyIdx];
                _tmpV2.copy(_tmpPrevPos).addScaledVector(_tmpSegDir, bestT);
                const totalHitDist = p.origin ? p.origin.distanceTo(_tmpV2) : (p.distTraveled ?? bestT);
                if (totalHitDist <= (p.maxRange ?? Infinity)) {
                  const weaponForFalloff = getWeaponSpec(p.weaponId ?? primaryWeapon.id);
                  const rangeFalloff = computeWeaponRangeFalloff(weaponForFalloff, totalHitDist);
                  const headshot = bestZone === 'head';
                  const zoneMult =
                    headshot
                      ? weaponForFalloff.id === 'awp'
                        ? 3.2
                        : weaponForFalloff.id === 'm870'
                          ? 1.85
                          : 2.4
                      : bestZone === 'legs'
                        ? 0.75
                        : 1.0;

                  let armorFactor = 1.0;
                  let helmetMitigated = false;
                  let helmetShattered = false;
                  if (headshot) {
                    const enemyHelm = getArmorHelmetSpec(e.rig.helmetId);
                    if (
                      !e.helmetBroken &&
                      e.rig.helmetId !== 'none' &&
                      weaponForFalloff.id !== 'awp' &&
                      enemyHelm.stats.headReduction > 0
                    ) {
                      armorFactor = 1 - enemyHelm.stats.headReduction * 0.45;
                      helmetMitigated = enemyHelm.stats.headReduction >= 0.3;
                    }
                  } else if (bestZone === 'body') {
                    const enemyVest = getArmorVestSpec(e.rig.vestId);
                    if (enemyVest.stats.damageReduction > 0) {
                      armorFactor = 1 - enemyVest.stats.damageReduction * 0.35;
                    }
                  }

                  const rawDmg = p.damage * zoneMult * armorFactor;
                  const finalDmg = Math.max(1, Math.round(rawDmg * rangeFalloff));
                  e.hp -= finalDmg;

                  if (headshot && !e.helmetBroken && e.rig.helmetId !== 'none') {
                    const dmgToHelmet = weaponForFalloff.id === 'awp' || e.hp <= 0 ? 99 : 1;
                    e.helmetHp -= dmgToHelmet;
                    if (e.helmetHp <= 0) {
                      e.helmetBroken = true;
                      helmetShattered = true;
                      const popPower = weaponForFalloff.id === 'awp' ? 1.55 : e.hp <= 0 ? 1.25 : 1.05;
                      popEnemyHelmet(e, _tmpSegDir, popPower);
                      soundEngine.playShellClink(true);
                      spawnParticles(_tmpV2, '#fff09c', 12, 6.4);
                    }
                  }

                  shotsHit += 1;
                  spawnDamageNumber(
                    _tmpV2,
                    finalDmg,
                    helmetShattered || (headshot && helmetMitigated)
                      ? 'helmet'
                      : headshot
                        ? 'headshot'
                        : bestZone === 'legs'
                          ? 'legs'
                          : 'body',
                  );
                  hitTimer = headshot ? 0.22 : 0.16;
                  if (headshot) {
                    hitHeadshotTimer = 0.28;
                    headshots += 1;
                  }
                  remove = true;
                  solidHit = null;
                  if (e.hp <= 0) {
                    kills += 1;
                    score += (e.variant === 'heavy' ? 180 : 120) + (headshot ? 45 : 0);
                    killTimer = headshot ? 0.32 : 0.26;
                    soundEngine.playHit(true, headshot);
                    soundEngine.playDeath(true, e.pos.distanceTo(playerPos));
                    if (headshot) {
                      triggerHeadshotBadge(
                        helmetShattered ? 'HELMET BREAK' : 'HEADSHOT KILL',
                        finalDmg,
                        true,
                        helmetMitigated || helmetShattered,
                      );
                      spawnParticles(_tmpV2, '#ff2a1f', 15, 7.2);
                      spawnParticles(_tmpV2, '#ffd8a8', 5, 5.4);
                    } else {
                      spawnParticles(_tmpV2, '#ff453a', 9, 6);
                    }
                    const killPower =
                      weaponForFalloff.id === 'awp'
                        ? headshot
                          ? 1.9
                          : 1.55
                        : headshot
                          ? 1.48
                          : 1.05;
                    spawnEnemyRagdoll(e, _tmpV2, _tmpSegDir, killPower, false);
                    enemies.splice(bestEnemyIdx, 1);
                  } else {
                    soundEngine.playHit(false, headshot);
                    if (headshot) {
                      if (helmetMitigated && !helmetShattered) {
                        soundEngine.playShellClink(false);
                        spawnParticles(_tmpV2, '#fff09c', 9, 5.8);
                      }
                      spawnParticles(_tmpV2, '#ff2a1f', 9, 5.2);
                      triggerHeadshotBadge(
                        helmetShattered
                          ? 'HELMET BREAK'
                          : helmetMitigated
                            ? 'HELMET CRACK'
                            : 'HEADSHOT',
                        finalDmg,
                        false,
                        helmetMitigated || helmetShattered,
                      );
                    } else {
                      spawnParticles(_tmpV2, bestZone === 'legs' ? '#d9dde2' : '#ffd24d', 4, 3.5);
                    }
                    e.hurtTimer = headshot ? 2.1 : 1.6;
                    e.suppressedTimer = Math.max(e.suppressedTimer, 1.35);
                    e.lastSeenPos.copy(playerPos);
                    e.seenTimer = 0;
                    // Extra impact flinch on headshot without pushing into walls
                    const knockMult = headshot ? 2.2 : 1.4;
                    e.velX += _tmpSegDir.x * knockMult;
                    e.velZ += _tmpSegDir.z * knockMult;
                    if (e.hp / e.maxHp < 0.42 && Math.random() < 0.72) {
                      if (pickSafeCoverSpot(e.pos, playerPos, e.coverTarget, e.peekTarget, e)) {
                        e.hasCoverTarget = true;
                        e.hasPeekTarget =
                          e.verticalPeek ||
                          Math.hypot(e.peekTarget.x - e.coverTarget.x, e.peekTarget.z - e.coverTarget.z) > 0.55;
                        e.aiState = 'take_cover';
                        e.aiTimer = 3.4;
                        computeBotPath(e, e.coverTarget.x, e.coverTarget.z, true, playerPos.x, playerPos.z);
                      } else {
                        e.aiState = 'alert_turn';
                        e.aiTimer = 0.6;
                      }
                    } else if (e.aiState === 'patrol' || e.aiState === 'flank' || e.aiState === 'cover_hide') {
                      e.reactionTimer = Math.max(e.reactionTimer, 0.26);
                      e.aiState = 'alert_turn';
                      e.aiTimer = 0.75;
                    }
                  }
                }
              }
            } else {
              let hitTarget: TargetEntity | null = null;
              let bestT = solidDist;
              let bestDistSq = 0.92 * 0.92;
              for (let ti = 0; ti < targets.length; ti++) {
                const t = targets[ti];
                _tmpV2.copy(t.mesh.position).sub(_tmpPrevPos);
                const proj = THREE.MathUtils.clamp(_tmpV2.dot(_tmpSegDir), 0, segLen);
                if (proj > bestT) continue;
                _tmpV3.copy(_tmpPrevPos).addScaledVector(_tmpSegDir, proj);
                const distSq = _tmpV3.distanceToSquared(t.mesh.position);
                if (distSq <= 0.92 * 0.92) {
                  bestT = proj;
                  bestDistSq = distSq;
                  hitTarget = t;
                }
              }
              if (hitTarget) {
                const totalHitDist = p.origin ? p.origin.distanceTo(hitTarget.mesh.position) : (p.distTraveled ?? bestT);
                if (totalHitDist <= (p.maxRange ?? Infinity)) {
                  const isBullseye = bestDistSq <= 0.36 * 0.36;
                  const targetDmg = Math.round(p.damage * (isBullseye ? 2.4 : 1));
                  shotsHit += 1;
                  kills += 1;
                  spawnDamageNumber(
                    hitTarget.mesh.position,
                    targetDmg,
                    isBullseye ? 'bullseye' : 'body',
                  );
                  if (isBullseye) {
                    headshots += 1;
                    hitHeadshotTimer = 0.28;
                    triggerHeadshotBadge('BULLSEYE', targetDmg, true, false);
                  }
                  hitTimer = isBullseye ? 0.2 : 0.14;
                  killTimer = isBullseye ? 0.28 : 0.2;
                  soundEngine.playHit(true, isBullseye);
                  spawnParticles(
                    hitTarget.mesh.position,
                    isBullseye ? '#ffd24d' : '#ff594d',
                    isBullseye ? 13 : 8,
                    isBullseye ? 6.2 : 5,
                  );
                  pickClearTargetSpot(hitTarget);
                  remove = true;
                  solidHit = null;
                }
              }
            }
          } else if (!p.fromPlayer && p.damage > 0 && segLen > 1e-4 && !playerDying) {
            _tmpV2.copy(playerPos).sub(_tmpPrevPos);
            const proj = THREE.MathUtils.clamp(_tmpV2.dot(_tmpSegDir), 0, solidDist);
            _tmpV3.copy(_tmpPrevPos).addScaledVector(_tmpSegDir, proj);
            if (_tmpV3.distanceToSquared(playerPos) < 0.92 * 0.92) {
              const vestSpec = getArmorVestSpec(account.loadout.armor);
              const helmSpec = getArmorHelmetSpec(account.loadout.helmet);
              const hitRelY = _tmpV3.y - (playerPos.y - targetEyeHeight);
              const isHeadHit = hitRelY >= (targetEyeHeight - 0.35);
              let rawDmg = p.damage;
              if (isHeadHit) {
                const ricochetRoll = Math.random() * 100;
                if (ricochetRoll < helmSpec.stats.ricochet) {
                  rawDmg = Math.max(1, Math.round(rawDmg * 0.25));
                  soundEngine.playHit(false);
                } else {
                  rawDmg = Math.max(1, Math.round(rawDmg * (1 - helmSpec.stats.headReduction)));
                }
              } else {
                rawDmg = Math.max(1, Math.round(rawDmg * (1 - vestSpec.stats.damageReduction)));
              }
              hp = Math.max(0, hp - rawDmg);
              lastDamageDir.set(p.vel.x, 0, p.vel.z);
              if (lastDamageDir.lengthSq() < 1e-4) {
                lastDamageDir.subVectors(playerPos, _tmpPrevPos).setY(0);
              }
              triggerBloodHit(rawDmg);
              remove = true;
              solidHit = null;
              if (hp <= 0) {
                startPlayerDeath(lastDamageDir, true);
              }
            }
          }

          // Allow bullets to physically kick both falling and settled ragdolls
          if (!remove && segLen > 1e-4 && ragdolls.length > 0) {
            const pEnd = _tmpV4.copy(_tmpPrevPos).addScaledVector(_tmpSegDir, solidDist);
            const powerScale = p.damage >= 80 ? 1.55 : 1.0;
            for (let ri = 0; ri < ragdolls.length; ri++) {
              const hitRg = hitRagdollWithSegment(ragdolls[ri], _tmpPrevPos, pEnd, powerScale);
              if (hitRg) {
                spawnParticles(hitRg.point, '#a31c1c', 4, 3.0);
                remove = true;
                solidHit = null;
                break;
              }
            }
          }

          if (!remove && solidHit) {
            spawnBlockImpact(solidHit.point, solidHit.normal, solidHit.collider.surface ?? 'stone', true);
            if (droppedMags.length > 0 || spentShells.length > 0) {
              splashGroundProps(solidHit.point, p.damage >= 80 ? 1.55 : 1.0, elapsed);
            }
            remove = true;
          } else if (!remove && terrainHitDist >= 0) {
            spawnBlockImpact(_terrainHitPt, _terrainHitNorm, 'stone', true);
            if (droppedMags.length > 0 || spentShells.length > 0) {
              splashGroundProps(_terrainHitPt, p.damage >= 80 ? 1.55 : 1.0, elapsed);
            }
            remove = true;
          }

          if (remove) {
            dynamicGroup.remove(p.mesh);
            projectiles.splice(i, 1);
          }
        }

        // Cap total particles smoothly so explosions + sustained fire never pile up on low-end devices
        while (particles.length > 180) {
          const oldestPt = particles.shift();
          if (oldestPt) {
            dynamicGroup.remove(oldestPt.mesh);
            oldestPt.ownedMat?.dispose();
          }
        }

        // Particles update (handles billowing smoke, fluttering leaves, bouncy embers, and voxel shrapnel)
        for (let i = particles.length - 1; i >= 0; i--) {
          const pt = particles[i];
          pt.life += dt;
          if (pt.life >= pt.maxLife) {
            dynamicGroup.remove(pt.mesh);
            pt.ownedMat?.dispose();
            particles.splice(i, 1);
            continue;
          }
          const tNorm = pt.life / pt.maxLife;
          if (pt.drag > 0) {
            const damp = Math.exp(-pt.drag * dt);
            pt.vel.x *= damp;
            pt.vel.z *= damp;
            if (pt.kind === 'leaf') pt.vel.y *= damp;
            if (pt.kind === 'smoke') pt.vel.y *= Math.exp(-0.9 * dt);
          }
          pt.vel.y -= pt.gravity * dt;
          if (pt.kind === 'leaf') {
            // Even omnidirectional scatter through the air (no downward fall)
            const seed = pt.swaySeed ?? 0;
            const flutterX = Math.sin(elapsed * 2.8 + seed) * 0.12;
            const flutterY = Math.cos(elapsed * 2.4 + seed * 1.3) * 0.08;
            const flutterZ = Math.sin(elapsed * 2.2 + seed * 0.7) * 0.12;
            pt.mesh.position.x += (pt.vel.x + flutterX) * dt;
            pt.mesh.position.y += (pt.vel.y + flutterY) * dt;
            pt.mesh.position.z += (pt.vel.z + flutterZ) * dt;
            if (pt.mesh.position.y < 0.08) {
              pt.mesh.position.y = 0.08;
              if (pt.vel.y < 0) pt.vel.y = Math.abs(pt.vel.y) * 0.45;
            }
          } else {
            pt.mesh.position.addScaledVector(pt.vel, dt);
          }
          pt.mesh.rotation.x += pt.rotVel.x * dt;
          pt.mesh.rotation.y += pt.rotVel.y * dt;
          pt.mesh.rotation.z += pt.rotVel.z * dt;

          const ptGroundY = Math.max(-0.35, getArenaTerrainY(pt.mesh.position.x, pt.mesh.position.z));
          if (pt.kind === 'leaf' && pt.mesh.position.y < ptGroundY + 0.08) {
            pt.mesh.position.y = ptGroundY + 0.08;
            if (pt.vel.y < 0) pt.vel.y = Math.abs(pt.vel.y) * 0.45;
          }
          if (pt.bounce > 0 && pt.kind !== 'leaf' && pt.mesh.position.y < ptGroundY + 0.12) {
            pt.mesh.position.y = ptGroundY + 0.12;
            pt.vel.y = Math.abs(pt.vel.y) * pt.bounce;
            pt.vel.x *= 0.72;
            pt.vel.z *= 0.72;
          }

          if (pt.kind === 'smoke') {
            // Puff expands as it billows upward, then shrinks gently while fading
            const swell = tNorm < 0.25 ? 0.65 + (tNorm / 0.25) * 0.9 : 1.55 + (tNorm - 0.25) * 0.55;
            const shrink = pt.ownedMat ? 1 : Math.max(0.01, 1 - Math.max(0, tNorm - 0.45) / 0.55);
            pt.mesh.scale.setScalar(pt.baseScale * swell * shrink);
            if (pt.ownedMat) {
              pt.ownedMat.opacity = Math.max(0, 0.88 * (1 - tNorm * tNorm));
            }
          } else if (pt.kind === 'leaf') {
            const remain = 1 - tNorm;
            const sc = remain < 0.2 ? Math.max(0.01, (remain / 0.2) * pt.baseScale) : pt.baseScale;
            pt.mesh.scale.setScalar(sc);
          } else {
            const sc = Math.max(0.01, pt.baseScale * (1 - tNorm));
            pt.mesh.scale.setScalar(sc);
          }
        }

        // Fade bullet hole decals cleanly via scale at end of lifetime (zero material allocations)
        for (let i = bulletHoles.length - 1; i >= 0; i--) {
          const bh = bulletHoles[i];
          bh.life += dt;
          if (bh.life >= bh.maxLife) {
            dynamicGroup.remove(bh.mesh);
            bulletHoles.splice(i, 1);
            continue;
          }
          const remain = 1 - bh.life / bh.maxLife;
          bh.mesh.scale.setScalar(remain < 0.12 ? Math.max(0.01, remain / 0.12) : 1);
        }

        // Step articulated ragdoll physics, floor/collider collisions, and realistic player push interaction
        const playerFootY = Math.max(0, playerPos.y - THREE.MathUtils.lerp(PLAYER_HEIGHT, CROUCH_HEIGHT, crouchBlend));
        for (let ri = ragdolls.length - 1; ri >= 0; ri--) {
          const rg = ragdolls[ri];
          if (!playerDying && !gameOver && !rg.settled) {
            const pushStrength = applyPlayerPushToRagdoll(
              rg,
              playerPos,
              playerFootY,
              playerHorizVel,
              PLAYER_RADIUS,
              dt,
            );
            if (pushStrength > 0.28 && elapsed - rg.lastPushSoundAt > 0.34) {
              rg.lastPushSoundAt = elapsed;
              soundEngine.playBodyThud(0.24 + pushStrength * 0.22);
              shakeTrauma = Math.max(shakeTrauma, pushStrength * 0.028);
            }
          }
          if (!stepRagdollPhysics(rg, dt, colliders, ARENA_HALF - 0.65)) {
            dynamicGroup.remove(rg.visual.group);
            rg.dispose();
            ragdolls.splice(ri, 1);
          }
        }

        // Physical falling & tumbling dropped weapons detached from dead bots
        const maxWeaponBound = ARENA_HALF - 0.8;
        for (let di = droppedWeapons.length - 1; di >= 0; di--) {
          const dw = droppedWeapons[di];
          dw.life += dt;
          if (dw.life >= dw.maxLife) {
            dynamicGroup.remove(dw.pivot);
            dw.dispose();
            droppedWeapons.splice(di, 1);
            continue;
          }
          const remain = dw.maxLife - dw.life;
          if (remain < dw.fadeSec) {
            const f = Math.max(0.01, remain / dw.fadeSec);
            dw.pivot.scale.copy(dw.baseScale).multiplyScalar(0.15 + 0.85 * f);
          }
          if (dw.settled) continue;

          const drag = Math.exp(-0.55 * dt);
          dw.vel.x *= drag;
          dw.vel.z *= drag;
          dw.vel.y -= 20.5 * dt;

          dw.pos.addScaledVector(dw.vel, dt);
          dw.pos.x = THREE.MathUtils.clamp(dw.pos.x, -maxWeaponBound, maxWeaponBound);
          dw.pos.z = THREE.MathUtils.clamp(dw.pos.z, -maxWeaponBound, maxWeaponBound);

          // Sample terrain height + any solid block roof directly beneath weapon
          let floorY = Math.max(0, getArenaTerrainY(dw.pos.x, dw.pos.z)) + 0.08;
          for (let ci = 0; ci < colliders.length; ci++) {
            const c = colliders[ci];
            if (c.walkSolid === false) continue;
            if (
              dw.pos.x >= c.minX - 0.1 &&
              dw.pos.x <= c.maxX + 0.1 &&
              dw.pos.z >= c.minZ - 0.1 &&
              dw.pos.z <= c.maxZ + 0.1 &&
              c.maxY <= dw.pos.y + 0.35 &&
              c.maxY + 0.08 > floorY
            ) {
              floorY = c.maxY + 0.08;
            }
          }

          if (dw.pos.y <= floorY) {
            dw.pos.y = floorY;
            if (dw.vel.y < -1.1) {
              dw.vel.y = -dw.vel.y * 0.24;
              dw.vel.x *= 0.62;
              dw.vel.z *= 0.62;
              dw.angVel.multiplyScalar(0.55);
            } else {
              dw.vel.y = 0;
              dw.vel.x *= Math.exp(-9.5 * dt);
              dw.vel.z *= Math.exp(-9.5 * dt);
              dw.angVel.multiplyScalar(Math.exp(-7.5 * dt));

              // Smoothly settle rifle flat on its side flush with the ground
              _dropEulerTmp.setFromQuaternion(dw.pivot.quaternion, 'YXZ');
              _dropEulerTmp.x = THREE.MathUtils.damp(_dropEulerTmp.x, 0, 8, dt);
              _dropEulerTmp.z = THREE.MathUtils.damp(_dropEulerTmp.z, dw.flatSideSign * (Math.PI * 0.5), 8, dt);
              dw.pivot.quaternion.setFromEuler(_dropEulerTmp);

              if (dw.vel.lengthSq() < 0.04 && Math.abs(_dropEulerTmp.x) < 0.08 && Math.abs(Math.abs(_dropEulerTmp.z) - Math.PI * 0.5) < 0.1) {
                dw.sleepTimer += dt;
                if (dw.sleepTimer >= 0.38) {
                  dw.settled = true;
                  dw.vel.set(0, 0, 0);
                  dw.angVel.set(0, 0, 0);
                }
              }
            }
          } else {
            dw.sleepTimer = 0;
            // Integrate tumbling angular velocity in world space while airborne
            const angSpd = dw.angVel.length();
            if (angSpd > 1e-4) {
              _dropAxisTmp.copy(dw.angVel).multiplyScalar(1 / angSpd);
              _dropQuatTmp.setFromAxisAngle(_dropAxisTmp, angSpd * dt);
              dw.pivot.quaternion.premultiply(_dropQuatTmp).normalize();
            }
          }

          dw.pivot.position.copy(dw.pos);
        }

        // True multi-point rigid-body impulse & torque physics for detached 3D helmets
        // Substepped contact solver uses actual helmet vertices (brim, visor, NVG, earmuffs, crown)
        // so helmets tumble, wobble, bounce, and naturally settle flush to their real shape with zero clipping
        const helmetWorldBound = ARENA_HALF - 0.25;
        for (let hi = droppedHelmets.length - 1; hi >= 0; hi--) {
          const dh = droppedHelmets[hi];
          dh.life += dt;
          if (dh.life >= dh.maxLife) {
            dynamicGroup.remove(dh.pivot);
            dh.dispose();
            droppedHelmets.splice(hi, 1);
            continue;
          }
          const remain = dh.maxLife - dh.life;
          if (remain < dh.fadeSec) {
            const f = Math.max(0.01, remain / dh.fadeSec);
            dh.pivot.scale.copy(dh.baseScale).multiplyScalar(0.15 + 0.85 * f);
          }
          if (dh.settled) continue;

          const travelDist = dh.vel.length() * dt + dh.angVel.length() * 0.35 * dt;
          const substeps = Math.max(2, Math.min(8, Math.ceil(travelDist / 0.08)));
          const subDt = dt / substeps;
          let grounded = false;
          let peakImpact = 0;
          let lastContactCount = 0;

          const linDampStep = Math.exp(-(dh.linDrag ?? 0.4) * subDt);
          const angDampStep = Math.exp(-(dh.angDrag ?? 0.28) * subDt);

          for (let si = 0; si < substeps; si++) {
            dh.vel.x *= linDampStep;
            dh.vel.z *= linDampStep;
            dh.vel.y -= 20.5 * subDt;
            dh.angVel.multiplyScalar(angDampStep);

            dh.pos.addScaledVector(dh.vel, subDt);

            const angSpd = dh.angVel.length();
            if (angSpd > 1e-4) {
              _dropAxisTmp.copy(dh.angVel).multiplyScalar(1 / angSpd);
              _dropQuatTmp.setFromAxisAngle(_dropAxisTmp, angSpd * subDt);
              dh.pivot.quaternion.premultiply(_dropQuatTmp).normalize();
            }

            const res = resolveHelmetBlockCollisions(dh, helmetWorldBound, true);
            if (res.grounded) grounded = true;
            if (res.maxImpactSpeed > peakImpact) peakImpact = res.maxImpactSpeed;
            lastContactCount = res.contactCount;
          }

          if (peakImpact > 1.2 && elapsed - (dh.lastSoundAt ?? 0) > 0.075) {
            dh.lastSoundAt = elapsed;
            if (dh.isSoftCap) {
              soundEngine.playBodyThud(THREE.MathUtils.clamp(peakImpact * 0.06, 0.12, 0.28));
            } else {
              soundEngine.playShellClink(Boolean(dh.isHeavyMetal));
              if (dh.isHeavyMetal && peakImpact > 2.4) {
                soundEngine.playBodyThud(THREE.MathUtils.clamp(peakImpact * 0.07, 0.18, 0.42));
              }
            }
          }

          if (grounded) {
            // Subtle rolling/surface damping when resting on real contact points
            const groundLinDamp = Math.exp(-(lastContactCount >= 3 ? 6.5 : 3.2) * dt);
            const groundAngDamp = Math.exp(-(lastContactCount >= 3 ? 7.2 : 2.6) * dt);
            dh.vel.x *= groundLinDamp;
            dh.vel.z *= groundLinDamp;
            dh.angVel.multiplyScalar(groundAngDamp);

            if (dh.vel.lengthSq() < 0.025 && dh.angVel.lengthSq() < 0.12 && lastContactCount >= 2) {
              dh.sleepTimer += dt;
              if (dh.sleepTimer >= 0.36) {
                dh.settled = true;
                dh.vel.set(0, 0, 0);
                dh.angVel.set(0, 0, 0);
              }
            } else {
              dh.sleepTimer = 0;
            }
          } else {
            dh.sleepTimer = 0;
          }

          dh.pivot.position.copy(dh.pos);
        }

        // True 8-corner oriented-box rigid-body physics for ejected spent casings & dropped magazines
        // Fixed 120Hz substeps + exact exponential quaternion integration for silky-smooth motion across all refresh rates
        const tickGroundPropLifetimes = (list: GroundProp[]) => {
          for (let i = list.length - 1; i >= 0; i--) {
            const prop = list[i];
            prop.life += dt;
            if (prop.life >= prop.maxLife) {
              wakePropsAbove(prop);
              disposeGroundProp(prop);
              list.splice(i, 1);
              continue;
            }
            const remain = prop.maxLife - prop.life;
            if (remain < prop.fadeSec) {
              if (!prop.ownedFadeMats) {
                prop.ownedFadeMats = prepareFadeMaterials(prop.mesh);
              }
              const alpha = Math.max(0, Math.min(1, remain / prop.fadeSec));
              for (let mi = 0; mi < prop.ownedFadeMats.length; mi++) {
                prop.ownedFadeMats[mi].opacity = alpha;
              }
            }
          }
        };

        const stepGroundProps = (list: GroundProp[], grav: number, sdt: number) => {
          const isAwp = primaryWeapon.id === 'awp';
          const linAirDamp = Math.exp(-0.18 * sdt);
          const angAirDamp = Math.exp(-0.14 * sdt);

          for (let i = 0; i < list.length; i++) {
            const prop = list[i];
            if (prop.settled) continue;

            const pos = prop.mesh.position;
            const q = prop.mesh.quaternion;
            const h = prop.halfExtents;

            // Validate any stacked-on-mag support before disabling gravity so sliding off an edge ALWAYS falls to ground
            if (prop.stackedOnSettled) {
              const sup = prop.supportProp;
              if (
                !sup ||
                !sup.settled ||
                pos.y <= sup.mesh.position.y ||
                pos.y - (sup.mesh.position.y + sup.extY + prop.extY) > 0.035 ||
                Math.abs(pos.x - sup.mesh.position.x) >= sup.extX * 0.56 + 0.01 ||
                Math.abs(pos.z - sup.mesh.position.z) >= sup.extZ * 0.56 + 0.01
              ) {
                prop.stackedOnSettled = false;
                prop.supportProp = null;
              }
            }

            let anySupported = false;
            let maxImpactSpeed = 0;

            _propPrevPos.copy(pos);

            // Gravity + smooth exponential air drag (skip gravity micro-step only while squarely supported on a settled mag)
            if (prop.stackedOnSettled && prop.vel.y <= 0 && prop.vel.y > -0.25) {
              prop.vel.y = 0;
            } else {
              prop.vel.y -= grav * sdt;
            }
            prop.vel.multiplyScalar(linAirDamp);
            prop.angVel.multiplyScalar(angAirDamp);

            // Linear & exact angle-axis exponential quaternion integration (zero wobble at high spin!)
            pos.addScaledVector(prop.vel, sdt);
            const wLen = prop.angVel.length();
            if (wLen > 1e-5) {
              const halfAngle = wLen * sdt;
              _propStepAxis.copy(prop.angVel).multiplyScalar(1 / wLen);
              _propStepQ.setFromAxisAngle(_propStepAxis, halfAngle);
              q.premultiply(_propStepQ).normalize();
            }

            // Oriented box basis vectors & world AABB half-extents for broadphase
              _propBasisX.set(1, 0, 0).applyQuaternion(q);
              _propBasisY.set(0, 1, 0).applyQuaternion(q);
              _propBasisZ.set(0, 0, 1).applyQuaternion(q);
              const extX =
                Math.abs(_propBasisX.x) * h.x +
                Math.abs(_propBasisY.x) * h.y +
                Math.abs(_propBasisZ.x) * h.z;
              const extY =
                Math.abs(_propBasisX.y) * h.x +
                Math.abs(_propBasisY.y) * h.y +
                Math.abs(_propBasisZ.y) * h.z;
              const extZ =
                Math.abs(_propBasisX.z) * h.x +
                Math.abs(_propBasisY.z) * h.y +
                Math.abs(_propBasisZ.z) * h.z;

              // Precompute 8 world-space corner offsets relative to center
              for (let k = 0; k < 8; k++) {
                const s = _cornerSigns[k];
                _propRList[k]
                  .set(0, 0, 0)
                  .addScaledVector(_propBasisX, s[0] * h.x)
                  .addScaledVector(_propBasisY, s[1] * h.y)
                  .addScaledVector(_propBasisZ, s[2] * h.z);
              }

              // Gather all active contacts across terrain floor and solid block colliders
              let contactCount = 0;
              _propPush.set(0, 0, 0);

              const pushContact = (
                rx: number,
                ry: number,
                rz: number,
                nx: number,
                ny: number,
                nz: number,
                depth: number,
                isLeaves: number,
              ) => {
                if (contactCount >= 32) return;
                _propContactOffsets[contactCount].set(rx, ry, rz);
                _propContactNormals[contactCount].set(nx, ny, nz);
                _propContactDepths[contactCount] = depth;
                _propContactLeaves[contactCount] = isLeaves;
                contactCount += 1;
              };

              // Sculpted terrain floor height at prop position
              const gY = Math.max(-0.35, getArenaTerrainY(pos.x, pos.z));
              if (pos.y - extY < gY) {
                for (let k = 0; k < 8; k++) {
                  const r = _propRList[k];
                  const wyCorner = pos.y + r.y;
                  if (wyCorner < gY) {
                    pushContact(r.x, r.y, r.z, 0, 1, 0, gY - wyCorner, 0);
                  }
                }
              }

              // Every solid arena block & player-placed block (skip non-solid leaves/bushes so props fall cleanly to ground)
              for (let ci = 0; ci < colliders.length; ci++) {
                const c = colliders[ci];
                if (c.walkSolid === false) continue;
                if (
                  pos.x + extX <= c.minX ||
                  pos.x - extX >= c.maxX ||
                  pos.y + extY <= c.minY ||
                  pos.y - extY >= c.maxY ||
                  pos.z + extZ <= c.minZ ||
                  pos.z - extZ >= c.maxZ
                ) {
                  continue;
                }
                const isLeaves = c.surface === 'leaves' ? 1 : 0;

                // Determine if previous center was clearly outside a face to stabilize side bounces on corners
                let prefAxis = -1;
                if (_propPrevPos.y >= c.maxY) prefAxis = 3;
                else if (_propPrevPos.y <= c.minY) prefAxis = 2;
                else if (_propPrevPos.x <= c.minX) prefAxis = 0;
                else if (_propPrevPos.x >= c.maxX) prefAxis = 1;
                else if (_propPrevPos.z <= c.minZ) prefAxis = 4;
                else if (_propPrevPos.z >= c.maxZ) prefAxis = 5;

                let cornerHit = false;
                for (let k = 0; k < 8; k++) {
                  const r = _propRList[k];
                  const px = pos.x + r.x;
                  const py = pos.y + r.y;
                  const pz = pos.z + r.z;
                  if (
                    px <= c.minX ||
                    px >= c.maxX ||
                    py <= c.minY ||
                    py >= c.maxY ||
                    pz <= c.minZ ||
                    pz >= c.maxZ
                  ) {
                    continue;
                  }
                  cornerHit = true;
                  const d0 = px - c.minX;
                  const d1 = c.maxX - px;
                  const d2 = py - c.minY;
                  const d3 = c.maxY - py;
                  const d4 = pz - c.minZ;
                  const d5 = c.maxZ - pz;

                  let face = 0;
                  let depth = d0;
                  if (d1 < depth) {
                    depth = d1;
                    face = 1;
                  }
                  if (d2 < depth) {
                    depth = d2;
                    face = 2;
                  }
                  if (d3 < depth) {
                    depth = d3;
                    face = 3;
                  }
                  if (d4 < depth) {
                    depth = d4;
                    face = 4;
                  }
                  if (d5 < depth) {
                    depth = d5;
                    face = 5;
                  }
                  // Favor entry face if penetration depth is still comparable (clean wall/leaf deflection)
                  if (prefAxis >= 0) {
                    const pDepth =
                      prefAxis === 0
                        ? d0
                        : prefAxis === 1
                          ? d1
                          : prefAxis === 2
                            ? d2
                            : prefAxis === 3
                              ? d3
                              : prefAxis === 4
                                ? d4
                                : d5;
                    if (pDepth < depth + 0.08) {
                      face = prefAxis;
                      depth = pDepth;
                    }
                  }

                  if (face === 0) pushContact(r.x, r.y, r.z, -1, 0, 0, depth, isLeaves);
                  else if (face === 1) pushContact(r.x, r.y, r.z, 1, 0, 0, depth, isLeaves);
                  else if (face === 2) pushContact(r.x, r.y, r.z, 0, -1, 0, depth, isLeaves);
                  else if (face === 3) pushContact(r.x, r.y, r.z, 0, 1, 0, depth, isLeaves);
                  else if (face === 4) pushContact(r.x, r.y, r.z, 0, 0, -1, depth, isLeaves);
                  else pushContact(r.x, r.y, r.z, 0, 0, 1, depth, isLeaves);
                }

                // Fallback center-inside-collider guard so thin blocks/leaves never trap a prop
                if (
                  !cornerHit &&
                  pos.x > c.minX &&
                  pos.x < c.maxX &&
                  pos.y > c.minY &&
                  pos.y < c.maxY &&
                  pos.z > c.minZ &&
                  pos.z < c.maxZ
                ) {
                  const d0 = pos.x - c.minX;
                  const d1 = c.maxX - pos.x;
                  const d2 = pos.y - c.minY;
                  const d3 = c.maxY - pos.y;
                  const d4 = pos.z - c.minZ;
                  const d5 = c.maxZ - pos.z;
                  let face = 0;
                  let depth = d0;
                  if (d1 < depth) {
                    depth = d1;
                    face = 1;
                  }
                  if (d2 < depth) {
                    depth = d2;
                    face = 2;
                  }
                  if (d3 < depth) {
                    depth = d3;
                    face = 3;
                  }
                  if (d4 < depth) {
                    depth = d4;
                    face = 4;
                  }
                  if (d5 < depth) {
                    depth = d5;
                    face = 5;
                  }
                  if (face === 0) pushContact(0, 0, 0, -1, 0, 0, depth + extX, isLeaves);
                  else if (face === 1) pushContact(0, 0, 0, 1, 0, 0, depth + extX, isLeaves);
                  else if (face === 2) pushContact(0, 0, 0, 0, -1, 0, depth + extY, isLeaves);
                  else if (face === 3) pushContact(0, 0, 0, 0, 1, 0, depth + extY, isLeaves);
                  else if (face === 4) pushContact(0, 0, 0, 0, 0, -1, depth + extZ, isLeaves);
                  else pushContact(0, 0, 0, 0, 0, 1, depth + extZ, isLeaves);
                }
              }

            let supCount = 0;
            let supX = 0;
            let supZ = 0;
            let hasSideContact = false;
            if (contactCount > 0) {
              // Check upward support, support centroid, side support, and compute depenetration pushout
              for (let k = 0; k < contactCount; k++) {
                const n = _propContactNormals[k];
                const d = _propContactDepths[k];
                const off = _propContactOffsets[k];
                if (n.y > 0.5) {
                  anySupported = true;
                  supCount += 1;
                  supX += off.x;
                  supZ += off.z;
                } else if (Math.abs(n.x) > 0.5 || Math.abs(n.z) > 0.5) {
                  hasSideContact = true;
                }
                if (n.x < 0 && -d < _propPush.x) _propPush.x = -d;
                else if (n.x > 0 && d > _propPush.x) _propPush.x = d;
                if (n.y < 0 && -d < _propPush.y) _propPush.y = -d;
                else if (n.y > 0 && d > _propPush.y) _propPush.y = d;
                if (n.z < 0 && -d < _propPush.z) _propPush.z = -d;
                else if (n.z > 0 && d > _propPush.z) _propPush.z = d;
              }

              // Sequential rigid-body impulse solver (3 iterations stabilizes multi-corner resting & tipping torque)
              const iters = contactCount > 1 ? 3 : 1;
              for (let it = 0; it < iters; it++) {
                for (let k = 0; k < contactCount; k++) {
                  const r = _propContactOffsets[k];
                  const n = _propContactNormals[k];
                  const isLeaves = _propContactLeaves[k] === 1;

                  // Point velocity: v_p = vel + angVel × r
                  _propCross.crossVectors(prop.angVel, r);
                  _propVp.copy(prop.vel).add(_propCross);
                  const vn = _propVp.dot(n);
                  if (vn >= 0) continue;

                  const impactSpeed = -vn;
                  if (impactSpeed > maxImpactSpeed) maxImpactSpeed = impactSpeed;

                  const baseBounce = isLeaves ? prop.bounce * 0.62 : prop.bounce;
                  const e = impactSpeed > 0.72 ? baseBounce : 0;
                  const mu = isLeaves ? Math.min(0.88, prop.friction + 0.22) : prop.friction;

                  // Normal impulse with exact mass & rotated inverse inertia tensor
                  const invM = 1 / prop.mass;
                  _propRCrossN.crossVectors(r, n);
                  applyInvInertiaWorld(q, prop.invInertia, _propRCrossN, _propInvIRN);
                  _propTmp.crossVectors(_propInvIRN, r);
                  const denomN = invM + _propTmp.dot(n);
                  const jn = (-(1 + e) * vn) / denomN;

                  prop.vel.addScaledVector(n, jn * invM);
                  const angScale =
                    prop.kind === 'shell'
                      ? impactSpeed < 0.45
                        ? 0.35
                        : 1
                      : impactSpeed < 0.5
                        ? 0.28
                        : 1;
                  prop.angVel.addScaledVector(_propInvIRN, jn * angScale);

                  // Coulomb tangential friction impulse (drives realistic rolling, skidding, and settling)
                  _propCross.crossVectors(prop.angVel, r);
                  _propVp.copy(prop.vel).add(_propCross);
                  _propVt.copy(_propVp).addScaledVector(n, -_propVp.dot(n));
                  const vtLen = _propVt.length();
                  if (vtLen > 1e-4) {
                    _propT.copy(_propVt).multiplyScalar(1 / vtLen);
                    _propRCrossN.crossVectors(r, _propT);
                    applyInvInertiaWorld(q, prop.invInertia, _propRCrossN, _propInvIRN);
                    _propTmp.crossVectors(_propInvIRN, r);
                    const denomT = invM + _propTmp.dot(_propT);
                    let jt = -vtLen / denomT;
                    const maxJt = mu * jn;
                    if (jt > maxJt) jt = maxJt;
                    else if (jt < -maxJt) jt = -maxJt;

                    prop.vel.addScaledVector(_propT, jt * invM);
                    prop.angVel.addScaledVector(_propInvIRN, jt);
                  }
                }
              }

              // Apply exact positional depenetration so nothing ever sinks into floor, blocks, or leaves
              pos.add(_propPush);
            }

            syncPropBasis(prop);

            // Evaluate true physical stability for BOTH magazines & shell casings:
            // - Identify the longest axis (upright tower) and thinnest axis (broad flat resting face)
            // - Upright/tilted magazines & shells smoothly tip over onto their broad flat side (bounded, mass-independent!)
            // - Touching a neighbor sideways NEVER suspends gravity or freezes a prop mid-air.
            // - Only true ground support OR genuine flat vertical stacking onto a settled flat prop can rest/sleep.
            const alignX = Math.abs(prop.bx.y);
            const alignY = Math.abs(prop.by.y);
            const alignZ = Math.abs(prop.bz.y);

            const hx = prop.halfExtents.x;
            const hy = prop.halfExtents.y;
            const hz = prop.halfExtents.z;
            const maxH = Math.max(hx, hy, hz);
            const minH = Math.min(hx, hy, hz);
            const isElongated = maxH > minH * 1.35;

            let longAxis = prop.by;
            let longAlign = alignY;
            if (hx >= hy && hx >= hz) {
              longAxis = prop.bx;
              longAlign = alignX;
            } else if (hz > hy && hz > hx) {
              longAxis = prop.bz;
              longAlign = alignZ;
            }

            let flatAxis = prop.bx;
            let flatAlign = alignX;
            if (prop.kind === 'shell') {
              // Spent casings rest stably on whichever lateral side (±bx or ±by) is facing up
              if (alignY >= alignX) {
                flatAxis = prop.by;
                flatAlign = alignY;
              }
            } else if (hy <= hx && hy <= hz) {
              flatAxis = prop.by;
              flatAlign = alignY;
            } else if (hz <= hx && hz <= hy) {
              flatAxis = prop.bz;
              flatAlign = alignZ;
            }

            const hasVerticalSupport = anySupported || prop.stackedOnSettled;
            const isFlatOnBroadSide =
              !isElongated || flatAlign >= (prop.stackedOnSettled ? 0.94 : 0.96);
            const isStandingUpright = isElongated && longAlign > 0.6;
            const isNarrowEdge = isElongated && !isFlatOnBroadSide && maxH > minH * 1.6;
            const isStableLeaningMag =
              prop.kind === 'mag' &&
              !isStandingUpright &&
              (prop.touchingProp || hasSideContact) &&
              flatAlign >= 0.78 &&
              prop.vel.lengthSq() < 0.14 &&
              prop.angVel.lengthSq() < 0.65;
            const isUnstableTilt =
              hasVerticalSupport &&
              !isFlatOnBroadSide &&
              !isStableLeaningMag &&
              (isStandingUpright || isNarrowEdge || flatAlign < 0.96);

            if (hasVerticalSupport) {
              if (isUnstableTilt) {
                // Smooth, bounded, mass-independent gravity tipping toward the broad flat face
                // (avoids mass/I explosion on thin magazines that caused violent buzzing & vibration!)
                let fallX = 0;
                let fallZ = 0;
                if (isStandingUpright) {
                  fallX = longAxis.x;
                  fallZ = longAxis.z;
                  if (longAxis.y < 0) {
                    fallX = -fallX;
                    fallZ = -fallZ;
                  }
                  if (Math.hypot(fallX, fallZ) < 0.08) {
                    fallX = flatAxis.x;
                    fallZ = flatAxis.z;
                  }
                } else if (isNarrowEdge) {
                  let fx = flatAxis.x;
                  let fz = flatAxis.z;
                  if (flatAxis.y < 0) {
                    fx = -fx;
                    fz = -fz;
                  }
                  // Tip the top away from the upward-leaning broad face so that face rotates straight up to +Y
                  fallX = -fx;
                  fallZ = -fz;
                } else if (supCount > 0) {
                  const cx = supX / supCount;
                  const cz = supZ / supCount;
                  if (Math.hypot(cx, cz) > 0.008) {
                    fallX = -cx;
                    fallZ = -cz;
                  } else {
                    fallX = flatAxis.x;
                    fallZ = flatAxis.z;
                  }
                } else {
                  fallX = flatAxis.x;
                  fallZ = flatAxis.z;
                }
                let fLen = Math.hypot(fallX, fallZ);
                if (fLen < 1e-4) {
                  fallX = flatAxis.x;
                  fallZ = flatAxis.z;
                  if (flatAxis.y < 0) {
                    fallX = -fallX;
                    fallZ = -fallZ;
                  }
                  fLen = Math.hypot(fallX, fallZ);
                }
                if (fLen < 1e-4) {
                  fallX = 1;
                  fallZ = 0;
                  fLen = 1;
                }
                fallX /= fLen;
                fallZ /= fLen;

                // Tipping axis = up × fallDir = (fallZ, 0, -fallX)
                _propT.set(fallZ, 0, -fallX);
                const curTipSpeed = prop.angVel.dot(_propT);
                const maxTipSpeed = isStandingUpright ? 6.0 : 4.8;
                const tipAccel = isStandingUpright ? 14.5 : 11.5;
                if (curTipSpeed < maxTipSpeed) {
                  const addW = Math.min(tipAccel * sdt, maxTipSpeed - curTipSpeed);
                  prop.angVel.addScaledVector(_propT, addW);
                }

                // Damp out non-tipping wobble & sliding so it falls straight & decisively onto its broad side
                const tipLinDamp = Math.exp(-5.0 * sdt);
                prop.vel.x *= tipLinDamp;
                prop.vel.z *= tipLinDamp;
                const keepX = _propT.x * prop.angVel.dot(_propT);
                const keepZ = _propT.z * prop.angVel.dot(_propT);
                const orthoDamp = Math.exp(-8.0 * sdt);
                prop.angVel.x = keepX + (prop.angVel.x - keepX) * orthoDamp;
                prop.angVel.y *= orthoDamp;
                prop.angVel.z = keepZ + (prop.angVel.z - keepZ) * orthoDamp;
              } else {
                // Already flat on broad side (or round/compact) while truly supported:
                // Zero tipping torque, strong resting damping, and gentle flush-alignment onto the surface!
                const horizSpeedSq = prop.vel.x * prop.vel.x + prop.vel.z * prop.vel.z;
                const isShell = prop.kind === 'shell';
                const linRate = prop.touchingProp
                  ? isShell
                    ? 22.0
                    : 21.0
                  : horizSpeedSq < 0.12
                    ? isShell
                      ? 19.0
                      : 18.5
                    : isShell
                      ? 7.5
                      : 6.0;
                const contactDamp = Math.exp(-linRate * sdt);
                prop.vel.x *= contactDamp;
                prop.vel.z *= contactDamp;
                if (prop.vel.y > 0 && prop.vel.y < 0.22) prop.vel.y = 0;
                if (prop.stackedOnSettled && Math.abs(prop.vel.y) < 0.22) {
                  prop.vel.y = 0;
                }
                const angRate = prop.touchingProp
                  ? isShell
                    ? 24.0
                    : 22.0
                  : prop.angVel.lengthSq() < 0.7
                    ? isShell
                      ? 22.0
                      : 20.0
                    : isShell
                      ? 8.5
                      : 6.5;
                prop.angVel.multiplyScalar(Math.exp(-angRate * sdt));

                // Gently seat the broad face completely flush with the horizontal surface when nearly stopped
                if (
                  isElongated &&
                  flatAlign >= (prop.stackedOnSettled ? 0.94 : 0.96) &&
                  flatAlign < 0.9995 &&
                  horizSpeedSq < 0.16
                ) {
                  _propTmp.copy(flatAxis);
                  if (_propTmp.y < 0) _propTmp.negate();
                  _propCross.crossVectors(_propTmp, _up);
                  const sinAng = _propCross.length();
                  if (sinAng > 1e-4) {
                    _propCross.multiplyScalar(1 / sinAng);
                    const stepAng = Math.min(Math.asin(Math.min(1, sinAng)), 10.0 * sdt);
                    _propStepQ.setFromAxisAngle(_propCross, stepAng);
                    q.premultiply(_propStepQ).normalize();
                    syncPropBasis(prop);
                  }
                }
              }
            }

            // Trigger crisp clink / magazine drop sound on real physical impacts
            if (maxImpactSpeed > 0.78 && prop.bounces < 2 && elapsed - lastPropHitSoundAt >= 0.045) {
              lastPropHitSoundAt = elapsed;
              if (prop.kind === 'shell') {
                if (prop.bounces === 0 || maxImpactSpeed > 1.7) {
                  soundEngine.playShellClink(isAwp);
                }
              } else if (prop.bounces === 0) {
                soundEngine.playMagDrop(isAwp);
              }
              prop.bounces += 1;
            }

            // Sleep cleanly ONLY once genuinely supported (floor/block OR flat stacked on settled prop) AND flat or braced!
            if (hasVerticalSupport && !isUnstableTilt) {
              prop.supportedTime += sdt;
              const isShell = prop.kind === 'shell';
              const vSq = prop.vel.lengthSq();
              const wSq = prop.angVel.lengthSq();
              const sleepVSq = isShell ? (prop.touchingProp ? 0.08 : 0.055) : prop.touchingProp ? 0.075 : 0.05;
              const sleepWSq = isShell ? (prop.touchingProp ? 0.65 : 0.45) : prop.touchingProp ? 0.55 : 0.38;
              if (vSq < sleepVSq && wSq < sleepWSq) {
                prop.sleepTimer += sdt;
                const needSleep = isShell
                  ? prop.touchingProp
                    ? 0.08
                    : 0.11
                  : prop.touchingProp
                    ? 0.1
                    : hasSideContact
                      ? 0.15
                      : 0.12;
                if (prop.sleepTimer >= needSleep) {
                  // Snap broad face completely flat on sleep so resting props never look slightly tilted
                  if (isElongated) {
                    const fx = flatAxis.y >= 0 ? flatAxis.x : -flatAxis.x;
                    const fy = Math.abs(flatAxis.y);
                    const fz = flatAxis.y >= 0 ? flatAxis.z : -flatAxis.z;
                    _propTmp.set(fx, fy, fz);
                    _propCross.crossVectors(_propTmp, _up);
                    const sinAng = _propCross.length();
                    if (sinAng > 1e-4 && fy >= (prop.stackedOnSettled ? 0.94 : 0.96)) {
                      _propCross.multiplyScalar(1 / sinAng);
                      _propStepQ.setFromAxisAngle(_propCross, Math.asin(Math.min(1, sinAng)));
                      q.premultiply(_propStepQ).normalize();
                      syncPropBasis(prop);
                    }
                  }
                  if (anySupported && pos.y < prop.extY + 0.02 && pos.y > -0.05) {
                    pos.y = prop.extY;
                  }
                  prop.settled = true;
                  prop.vel.set(0, 0, 0);
                  prop.angVel.set(0, 0, 0);
                }
              } else if (
                (isFlatOnBroadSide || isStableLeaningMag) &&
                prop.supportedTime >= (isShell ? 0.42 : 0.62) &&
                vSq < (isShell ? 0.25 : 0.18) &&
                wSq < (isShell ? 0.95 : 0.75)
              ) {
                prop.settled = true;
                prop.vel.set(0, 0, 0);
                prop.angVel.set(0, 0, 0);
              } else {
                prop.sleepTimer = 0;
              }
            } else if (
              prop.kind === 'mag' &&
              hasVerticalSupport &&
              (prop.touchingProp || hasSideContact) &&
              prop.life > 1.6 &&
              prop.vel.lengthSq() < 0.045 &&
              prop.angVel.lengthSq() < 0.3
            ) {
              // Wedged magazine jammed upright/tilted against a wall or neighbor settles without perpetual twitching
              prop.settled = true;
              prop.vel.set(0, 0, 0);
              prop.angVel.set(0, 0, 0);
            } else {
              prop.sleepTimer = 0;
              if (!hasVerticalSupport) prop.supportedTime = 0;
            }
          }
        };

        // True OBB-vs-OBB SAT collision physics between all magazines & spent shell casings
        const projectBox = (p: GroundProp, axis: THREE.Vector3): number =>
          Math.abs(p.bx.dot(axis)) * p.halfExtents.x +
          Math.abs(p.by.dot(axis)) * p.halfExtents.y +
          Math.abs(p.bz.dot(axis)) * p.halfExtents.z;

        const supportCorner = (p: GroundProp, dir: THREE.Vector3, out: THREE.Vector3) => {
          const sx = p.bx.dot(dir) >= 0 ? p.halfExtents.x : -p.halfExtents.x;
          const sy = p.by.dot(dir) >= 0 ? p.halfExtents.y : -p.halfExtents.y;
          const sz = p.bz.dot(dir) >= 0 ? p.halfExtents.z : -p.halfExtents.z;
          out
            .copy(p.mesh.position)
            .addScaledVector(p.bx, sx)
            .addScaledVector(p.by, sy)
            .addScaledVector(p.bz, sz);
        };

        const resolvePropCollisions = () => {
          let anyUnsettled = false;
          for (let i = 0; i < droppedMags.length; i++) {
            if (!droppedMags[i].settled) { anyUnsettled = true; break; }
          }
          if (!anyUnsettled) {
            for (let i = 0; i < spentShells.length; i++) {
              if (!spentShells[i].settled) { anyUnsettled = true; break; }
            }
          }
          if (!anyUnsettled) return;

          _allGroundProps.length = 0;
          for (let i = 0; i < droppedMags.length; i++) {
            droppedMags[i].touchingProp = false;
            droppedMags[i].stackedOnSettled = false;
            droppedMags[i].supportProp = null;
            _allGroundProps.push(droppedMags[i]);
          }
          for (let i = 0; i < spentShells.length; i++) {
            spentShells[i].touchingProp = false;
            spentShells[i].stackedOnSettled = false;
            spentShells[i].supportProp = null;
            _allGroundProps.push(spentShells[i]);
          }

          const PROP_SLOP = 0.003;
          const count = _allGroundProps.length;
          for (let i = 0; i < count; i++) {
            const a = _allGroundProps[i];
            const pa = a.mesh.position;
            for (let j = i + 1; j < count; j++) {
              const b = _allGroundProps[j];
              if (a.settled && b.settled) continue;
              const pb = b.mesh.position;

              // Fast world-AABB broadphase
              if (
                Math.abs(pa.x - pb.x) >= a.extX + b.extX ||
                Math.abs(pa.y - pb.y) >= a.extY + b.extY ||
                Math.abs(pa.z - pb.z) >= a.extZ + b.extZ
              ) {
                continue;
              }

              _satDiff.subVectors(pb, pa);
              let minOverlap = Infinity;
              let separated = false;

              const testAxis = (ax: number, ay: number, az: number): boolean => {
                const lenSq = ax * ax + ay * ay + az * az;
                if (lenSq < 1e-6) return true;
                const invLen = 1 / Math.sqrt(lenSq);
                _satAxis.set(ax * invLen, ay * invLen, az * invLen);
                const ra = projectBox(a, _satAxis);
                const rb = projectBox(b, _satAxis);
                const dist = Math.abs(_satDiff.dot(_satAxis));
                const overlap = ra + rb - dist;
                if (overlap <= 0) {
                  separated = true;
                  return false;
                }
                if (overlap < minOverlap) {
                  minOverlap = overlap;
                  _satBestAxis.copy(_satAxis);
                }
                return true;
              };

              // Test 6 face axes (3 of A + 3 of B) and 9 edge-edge cross axes for exact OBB-vs-OBB SAT
              if (
                !testAxis(a.bx.x, a.bx.y, a.bx.z) ||
                !testAxis(a.by.x, a.by.y, a.by.z) ||
                !testAxis(a.bz.x, a.bz.y, a.bz.z) ||
                !testAxis(b.bx.x, b.bx.y, b.bx.z) ||
                !testAxis(b.by.x, b.by.y, b.by.z) ||
                !testAxis(b.bz.x, b.bz.y, b.bz.z)
              ) {
                continue;
              }
              const axesA = [a.bx, a.by, a.bz];
              const axesB = [b.bx, b.by, b.bz];
              for (let ai = 0; ai < 3 && !separated; ai++) {
                const ua = axesA[ai];
                for (let bi = 0; bi < 3; bi++) {
                  const ub = axesB[bi];
                  if (
                    !testAxis(
                      ua.y * ub.z - ua.z * ub.y,
                      ua.z * ub.x - ua.x * ub.z,
                      ua.x * ub.y - ua.y * ub.x,
                    )
                  ) {
                    break;
                  }
                }
              }
              if (separated || minOverlap <= 0) continue;

              // Orient normal from A -> B
              if (_satDiff.dot(_satBestAxis) < 0) {
                _satBestAxis.negate();
              }

              // Only wake settled neighbors on genuinely fast impacts (bullet-kicked mag/shell);
              // gently touching/resting magazines stay rock-solid static with zero jitter!
              const relSpeedSq =
                (b.vel.x - a.vel.x) * (b.vel.x - a.vel.x) +
                (b.vel.y - a.vel.y) * (b.vel.y - a.vel.y) +
                (b.vel.z - a.vel.z) * (b.vel.z - a.vel.z);
              if (relSpeedSq > 2.4 * 2.4) {
                if (a.settled) {
                  wakeProp(a, 0.01);
                  wakePropsAbove(a);
                }
                if (b.settled) {
                  wakeProp(b, 0.01);
                  wakePropsAbove(b);
                }
              }

              // Determine if this is a genuine flat vertical stack on top of a broad settled MAGAZINE.
              // Tiny cylindrical spent shell casings NEVER stack vertically on other casings — they always roll off to the floor!
              const aFlat = isPropFlatOnBroadSide(a, 0.94);
              const bFlat = isPropFlatOnBroadSide(b, 0.94);
              const aStackedOnB =
                b.kind === 'mag' &&
                b.settled &&
                bFlat &&
                _satBestAxis.y < -0.86 &&
                pa.y > pb.y + b.extY * 0.35 &&
                Math.abs(pa.x - pb.x) < b.extX * 0.56 &&
                Math.abs(pa.z - pb.z) < b.extZ * 0.56;
              const bStackedOnA =
                a.kind === 'mag' &&
                a.settled &&
                aFlat &&
                _satBestAxis.y > 0.86 &&
                pb.y > pa.y + a.extY * 0.35 &&
                Math.abs(pb.x - pa.x) < a.extX * 0.56 &&
                Math.abs(pb.z - pa.z) < a.extZ * 0.56;
              const isTrueStack = aStackedOnB || bStackedOnA;

              // Mark contact hints (touchingProp only damps horizontal jitter; stackedOnSettled permits resting flat on a broad mag)
              if (!a.settled) {
                a.touchingProp = true;
                if (aStackedOnB) {
                  a.stackedOnSettled = true;
                  a.supportProp = b;
                }
              }
              if (!b.settled) {
                b.touchingProp = true;
                if (bStackedOnA) {
                  b.stackedOnSettled = true;
                  b.supportProp = a;
                }
              }

              const invMA = a.settled ? 0 : 1 / a.mass;
              const invMB = b.settled ? 0 : 1 / b.mass;
              const invMSum = invMA + invMB;
              if (invMSum <= 0) continue;

              if (isTrueStack) {
                // Clean flush vertical stack with near-zero air gap — never lift/drop the settled base!
                const stackPen = Math.max(0, minOverlap - 0.0012);
                if (stackPen > 0) {
                  if (aStackedOnB && !a.settled) {
                    pa.y += stackPen;
                  } else if (bStackedOnA && !b.settled) {
                    pb.y += stackPen;
                  }
                }
                const moving = aStackedOnB ? a : b;
                if (moving.vel.y < 0) {
                  if (moving.vel.y < -0.95) moving.vel.y = -moving.vel.y * moving.bounce * 0.3;
                  else moving.vel.y = 0;
                }
                moving.vel.x *= 0.82;
                moving.vel.z *= 0.82;
                moving.angVel.multiplyScalar(0.78);
                continue;
              }

              // Non-stacked overlap: separate STRICTLY horizontally in XZ so gravity pulls BOTH magazines
              // all the way flat onto the ground instead of propping either one up mid-air on an edge!
              let horizLen = Math.hypot(_satBestAxis.x, _satBestAxis.z);
              if (horizLen > 0.2) {
                _satAxis.set(_satBestAxis.x / horizLen, 0, _satBestAxis.z / horizLen);
              } else {
                const dx = pb.x - pa.x;
                const dz = pb.z - pa.z;
                horizLen = Math.hypot(dx, dz);
                if (horizLen > 1e-4) {
                  _satAxis.set(dx / horizLen, 0, dz / horizLen);
                } else {
                  const sx = ((i + j) & 1) === 0 ? 1 : -1;
                  const sz = (j & 1) === 0 ? 0.7071 : -0.7071;
                  const inv = 1 / Math.hypot(sx, sz);
                  _satAxis.set(sx * inv, 0, sz * inv);
                }
              }

              // Penetration slop + gentle XZ positional correction (slide cleanly side-by-side without lifting or pile jitter!)
              const isSlowPropPair = a.vel.lengthSq() + b.vel.lengthSq() < 0.14;
              const isShellPair = a.kind === 'shell' || b.kind === 'shell';
              const effSlop = isSlowPropPair ? (isShellPair ? 0.0055 : 0.006) : PROP_SLOP;
              const pen = Math.max(0, minOverlap - effSlop);
              if (pen > 0) {
                const corrRate = isSlowPropPair ? (isShellPair ? 0.35 : 0.28) : 0.6;
                const corr = (Math.min(pen, 0.045) * corrRate) / invMSum;
                if (invMA > 0) {
                  pa.x -= _satAxis.x * corr * invMA;
                  pa.z -= _satAxis.z * corr * invMA;
                }
                if (invMB > 0) {
                  pb.x += _satAxis.x * corr * invMB;
                  pb.z += _satAxis.z * corr * invMB;
                }
              }

              // Contact point midway between deepest opposing support corners along the horizontal normal
              supportCorner(a, _satAxis, _satCornerA);
              _propTmp.copy(_satAxis).negate();
              supportCorner(b, _propTmp, _satCornerB);
              _propTmp.addVectors(_satCornerA, _satCornerB).multiplyScalar(0.5);

              _satRa.subVectors(_propTmp, pa);
              _satRb.subVectors(_propTmp, pb);

              _satCrossA.crossVectors(a.angVel, _satRa);
              _satVa.copy(a.vel).add(_satCrossA);
              _satCrossB.crossVectors(b.angVel, _satRb);
              _satVb.copy(b.vel).add(_satCrossB);
              _satRelV.subVectors(_satVb, _satVa);

              const vn = _satRelV.dot(_satAxis);
              if (vn >= 0) continue;

              const impactSpeed = -vn;
              // Deadzone kills perpetual low-speed ping-pong jitter when props rest beside each other
              if (impactSpeed < 0.18) {
                if (invMA > 0) {
                  a.vel.x *= 0.65;
                  a.vel.z *= 0.65;
                  a.angVel.multiplyScalar(0.62);
                }
                if (invMB > 0) {
                  b.vel.x *= 0.65;
                  b.vel.z *= 0.65;
                  b.angVel.multiplyScalar(0.62);
                }
                continue;
              }

              const e = impactSpeed > 1.0 ? Math.min(a.bounce, b.bounce) : 0;
              const mu = Math.max(a.friction, b.friction);

              let angTermA = 0;
              let angTermB = 0;
              const allowTorque = impactSpeed >= 0.55;
              if (invMA > 0 && allowTorque) {
                _propRCrossN.crossVectors(_satRa, _satAxis);
                applyInvInertiaWorld(a.mesh.quaternion, a.invInertia, _propRCrossN, _satInvIRa);
                _propCross.crossVectors(_satInvIRa, _satRa);
                angTermA = _propCross.dot(_satAxis);
              } else {
                _satInvIRa.set(0, 0, 0);
              }
              if (invMB > 0 && allowTorque) {
                _propRCrossN.crossVectors(_satRb, _satAxis);
                applyInvInertiaWorld(b.mesh.quaternion, b.invInertia, _propRCrossN, _satInvIRb);
                _propCross.crossVectors(_satInvIRb, _satRb);
                angTermB = _propCross.dot(_satAxis);
              } else {
                _satInvIRb.set(0, 0, 0);
              }

              const denomN = invMSum + angTermA + angTermB;
              const jn = (-(1 + e) * vn) / denomN;

              if (invMA > 0) {
                a.vel.addScaledVector(_satAxis, -jn * invMA);
                if (allowTorque) a.angVel.addScaledVector(_satInvIRa, -jn);
              }
              if (invMB > 0) {
                b.vel.addScaledVector(_satAxis, jn * invMB);
                if (allowTorque) b.angVel.addScaledVector(_satInvIRb, jn);
              }

              // Tangential Coulomb friction only on meaningful slides/impacts
              _propVt.copy(_satRelV).addScaledVector(_satAxis, -vn);
              const vtLen = _propVt.length();
              if (vtLen > 0.05) {
                _propT.copy(_propVt).multiplyScalar(1 / vtLen);
                let angTA = 0;
                let angTB = 0;
                if (invMA > 0 && allowTorque) {
                  _propRCrossN.crossVectors(_satRa, _propT);
                  applyInvInertiaWorld(a.mesh.quaternion, a.invInertia, _propRCrossN, _satInvIRa);
                  _propCross.crossVectors(_satInvIRa, _satRa);
                  angTA = _propCross.dot(_propT);
                }
                if (invMB > 0 && allowTorque) {
                  _propRCrossN.crossVectors(_satRb, _propT);
                  applyInvInertiaWorld(b.mesh.quaternion, b.invInertia, _propRCrossN, _satInvIRb);
                  _propCross.crossVectors(_satInvIRb, _satRb);
                  angTB = _propCross.dot(_propT);
                }
                let jt = -vtLen / (invMSum + angTA + angTB);
                const maxJt = mu * jn;
                if (jt > maxJt) jt = maxJt;
                else if (jt < -maxJt) jt = -maxJt;

                if (invMA > 0) {
                  a.vel.addScaledVector(_propT, -jt * invMA);
                  if (allowTorque) a.angVel.addScaledVector(_satInvIRa, -jt);
                }
                if (invMB > 0) {
                  b.vel.addScaledVector(_propT, jt * invMB);
                  if (allowTorque) b.angVel.addScaledVector(_satInvIRb, jt);
                }
              }
            }
          }
        };

        tickGroundPropLifetimes(spentShells);
        tickGroundPropLifetimes(droppedMags);
        propFixedAccum = Math.min(propFixedAccum + dt, 0.05);
        let propSteps = 0;
        while (propFixedAccum >= PROP_FIXED_DT && propSteps < 6) {
          stepGroundProps(spentShells, 15.5, PROP_FIXED_DT);
          stepGroundProps(droppedMags, 16.5, PROP_FIXED_DT);
          resolvePropCollisions();
          propFixedAccum -= PROP_FIXED_DT;
          propSteps += 1;
        }
        // Always run collision step if a small remainder dt occurs on high-Hz monitors so freshly spawned props settle seamlessly
        if (propSteps === 0 && propFixedAccum > 1e-4) {
          const rdt = propFixedAccum;
          stepGroundProps(spentShells, 15.5, rdt);
          stepGroundProps(droppedMags, 16.5, rdt);
          resolvePropCollisions();
          propFixedAccum = 0;
        }

        // Expanding blast core, shockwave ring, and fading ground scorch decals
        for (let i = blastEffects.length - 1; i >= 0; i--) {
          const fx = blastEffects[i];
          fx.life += dt;
          if (fx.life >= fx.maxLife) {
            dynamicGroup.remove(fx.mesh);
            fx.mat.dispose();
            blastEffects.splice(i, 1);
            continue;
          }
          const tNorm = fx.life / fx.maxLife;
          const easeOut = 1 - Math.pow(1 - tNorm, 3);
          fx.mesh.scale.setScalar(THREE.MathUtils.lerp(fx.startScale, fx.endScale, easeOut));
          fx.mat.opacity = Math.max(0, fx.baseOpacity * (1 - tNorm));
        }

        hitTimer = Math.max(0, hitTimer - dt);
        hitHeadshotTimer = Math.max(0, hitHeadshotTimer - dt);
        killTimer = Math.max(0, killTimer - dt);
        headshotBadgeTimer = Math.max(0, headshotBadgeTimer - dt);
        damageFlash = Math.max(0, damageFlash - dt * 1.15);
        healFlash = Math.max(0, healFlash - dt * 1.6);
        flashBlindTimer = Math.max(0, flashBlindTimer - dt * 0.55);
        bannerTimer = Math.max(0, bannerTimer - dt);
      }

      // Texel-snapped player-following shadow frustum: razor-sharp shadows with zero swimming
      if (sun.castShadow) {
        const rx = Math.round(playerPos.dot(_sunRight) / shadowTexelSize) * shadowTexelSize;
        const ry = Math.round(playerPos.dot(_sunUp) / shadowTexelSize) * shadowTexelSize;
        const dz = playerPos.dot(sunDir);
        sun.target.position
          .set(0, 0, 0)
          .addScaledVector(_sunRight, rx)
          .addScaledVector(_sunUp, ry)
          .addScaledVector(sunDir, dz);
        sun.position.copy(sun.target.position).addScaledVector(sunDir, 68);
      }

      // Sync dedicated Layer-1 FPS weapon soft-shadow key light & smoothly dim when standing in tree/boulder shade
      let inWorldShade = false;
      const sx0 = playerPos.x;
      const sy0 = playerPos.y - 0.12;
      const sz0 = playerPos.z;
      const invDx = Math.abs(sunDir.x) > 1e-5 ? 1 / sunDir.x : 1e9;
      const invDy = Math.abs(sunDir.y) > 1e-5 ? 1 / sunDir.y : 1e9;
      const invDz = Math.abs(sunDir.z) > 1e-5 ? 1 / sunDir.z : 1e9;
      for (let ci = 0; ci < colliders.length; ci++) {
        const c = colliders[ci];
        if (c.maxY <= sy0) continue;
        const t1 = (c.minX - sx0) * invDx;
        const t2 = (c.maxX - sx0) * invDx;
        const t3 = (c.minY - sy0) * invDy;
        const t4 = (c.maxY - sy0) * invDy;
        const t5 = (c.minZ - sz0) * invDz;
        const t6 = (c.maxZ - sz0) * invDz;
        const tMin = Math.max(Math.min(t1, t2), Math.min(t3, t4), Math.min(t5, t6));
        const tMax = Math.min(Math.max(t1, t2), Math.max(t3, t4), Math.max(t5, t6));
        if (tMax >= Math.max(tMin, 0.25) && tMin <= 55) {
          inWorldShade = true;
          break;
        }
      }
      vmShadeFactor = THREE.MathUtils.damp(vmShadeFactor, inWorldShade ? 0.38 : 1.0, 7.5, dt);
      vmSunLight.intensity = 1.68 * vmShadeFactor;
      camera.getWorldDirection(_vmCamFwd);
      vmSunLight.target.position.copy(camera.position).addScaledVector(_vmCamFwd, 0.46);
      vmSunLight.position.copy(vmSunLight.target.position).addScaledVector(sunDir, 1.85);

      env.update(elapsed, camera, false);
      volumetricFog.update(elapsed, camera);
      const curEyeH = THREE.MathUtils.lerp(PLAYER_HEIGHT, CROUCH_HEIGHT, crouchBlend);
      const curPlayerFootY = Math.max(0, playerPos.y - curEyeH);
      _tmpV1.set(playerPos.x, curPlayerFootY, playerPos.z);
      arena.update?.(elapsed, _tmpV1);

      // Update player operator rig (Layer 2 shadow-only in FPS; full Layer 0 operator with 3D gun in TPP / FRONT)
      const renderCamMode = cameraModeRef.current;
      const shouldRenderVmPass =
        !playerDying && (renderCamMode === 'fps' || tppCamBlend <= 0.45);
      const fpSpeed = Math.hypot(playerHorizVel.x, playerHorizVel.z);
      const fwdDot =
        fpSpeed > 0.2
          ? THREE.MathUtils.clamp((-playerHorizVel.x * Math.sin(yaw) - playerHorizVel.z * Math.cos(yaw)) / Math.max(fpSpeed, 1), -1, 1)
          : 1;
      const strafeDot =
        fpSpeed > 0.2
          ? THREE.MathUtils.clamp((playerHorizVel.x * Math.cos(yaw) - playerHorizVel.z * Math.sin(yaw)) / Math.max(fpSpeed, 1), -1, 1)
          : 0;
      const isTppOrFrontFallback = renderCamMode !== 'fps' && tppCamBlend > 0.35;
      _fpHeadAnimRot.x = isTppOrFrontFallback ? 0 : fpsEyeLockPitch;
      _fpHeadAnimRot.y = isTppOrFrontFallback ? 0 : fpsEyeLockYaw;
      _fpHeadAnimRot.z = isTppOrFrontFallback ? 0 : fpsEyeLockRoll;
      if (!fpBodyUpdatedThisFrame) {
        fpBody.update({
          x: playerPos.x,
          y: curPlayerFootY,
          z: playerPos.z,
          yaw,
          pitch: THREE.MathUtils.clamp(pitch + recoilCamPitch, -1.05, 1.05),
          walkSpeed: fpSpeed,
          stridePhase,
          grounded,
          velY: playerVel.y,
          crouchBlend,
          adsBlend,
          fwdNorm: fwdDot,
          strafeNorm: strafeDot,
          elapsedSec: elapsed,
          visible: !playerDying,
          cameraMode: (renderCamMode === 'fps' || tppCamBlend <= 0.35) ? 'fps' : renderCamMode,
          reloading,
          firing: inputRef.current.firing,
          headAnimRot: _fpHeadAnimRot,
        });
      }

      // Two-pass render: Pass 1 world (layer 0) updates shadow map ONCE per frame;
      // Pass 2 viewmodel weapon (layer 1) reuses that exact shadow map (eliminates double 2048x2048 shadow cost!)
      const savedNear = camera.near;
      const savedFar = camera.far;
      renderer.clear(true, true, true);
      camera.layers.set(0);
      if (sun.castShadow) {
        renderer.shadowMap.needsUpdate = true;
      }
      renderer.render(scene, camera);
      godRays.render(renderer, scene, camera, elapsed, godRayIgnoreObjects);

      if (shouldRenderVmPass) {
        renderer.clearDepth();
        camera.layers.set(1);
        camera.near = 0.035;
        camera.far = 4.5;
        camera.updateProjectionMatrix();
        if (muzzleFlashTimer > 0 && !playerDying) {
          syncMuzzleFlashTransform();
        }
        renderer.render(scene, camera);

        camera.near = savedNear;
        camera.far = savedFar;
        camera.updateProjectionMatrix();
        camera.layers.set(0);
      }

      // Update crosshair, eyelids & damage vignette via dirty-checked DOM refs (silky smooth, zero redundant repaints)
      const isAimingNow = !playerDying && adsBlend > 0.25;
      const cw = crosshairWrapRef.current;
      if (cw) {
        const nextDisplay =
          pausedRef.current ||
          gameOver ||
          playerDying ||
          isAimingNow ||
          (renderCamMode === 'front' && tppCamBlend > 0.15)
            ? 'none'
            : 'flex';
        if (nextDisplay !== lastCrossDisplay) {
          lastCrossDisplay = nextDisplay;
          cw.style.display = nextDisplay;
        }
      }
      updateEyelidOverlayDom(playerDying ? deathEyeClose : 0);
      const ci = crosshairInnerRef.current;
      if (ci) {
        const nextScale = killTimer > 0 ? 'scale(1.25)' : hitTimer > 0 ? 'scale(1.1)' : 'scale(1)';
        if (nextScale !== lastCrossScale) {
          lastCrossScale = nextScale;
          ci.style.transform = nextScale;
        }
      }
      const tickColor =
        killTimer > 0
          ? '#ff3b30'
          : hitTimer > 0
            ? '#ffd24d'
            : enemyAimedNow
              ? '#ff3b30'
              : '#ffffff';
      const adsCrosshairTighten = tppCamBlend > 0.45 ? THREE.MathUtils.lerp(1, 0.45, adsBlend) : 1;
      const gap = Math.round(crosshairSpreadNow * adsCrosshairTighten * 10) / 10;
      if (tickColor !== lastCrossColor) {
        lastCrossColor = tickColor;
        if (crosshairLeftRef.current) crosshairLeftRef.current.style.backgroundColor = tickColor;
        if (crosshairRightRef.current) crosshairRightRef.current.style.backgroundColor = tickColor;
        if (crosshairTopRef.current) crosshairTopRef.current.style.backgroundColor = tickColor;
        if (crosshairBottomRef.current) crosshairBottomRef.current.style.backgroundColor = tickColor;
      }
      if (gap !== lastCrossGap) {
        lastCrossGap = gap;
        if (crosshairLeftRef.current) crosshairLeftRef.current.style.transform = `translate(-${gap + 6}px, -50%)`;
        if (crosshairRightRef.current) crosshairRightRef.current.style.transform = `translate(${gap}px, -50%)`;
        if (crosshairTopRef.current) crosshairTopRef.current.style.transform = `translate(-50%, -${gap + 6}px)`;
        if (crosshairBottomRef.current) crosshairBottomRef.current.style.transform = `translate(-50%, ${gap}px)`;
      }
      const hm = hitmarkerWrapRef.current;
      if (hm) {
        const showHm = !pausedRef.current && !gameOver && !playerDying && (hitTimer > 0 || killTimer > 0);
        const isHs = hitHeadshotTimer > 0;
        const isKill = killTimer > 0;
        const hmState = showHm
          ? isKill && isHs
            ? 'crit_kill_hs'
            : isHs
              ? 'crit_hs'
              : isKill
                ? 'crit'
                : 'hit'
          : 'off';
        if (hmState !== lastHitmarkerState) {
          lastHitmarkerState = hmState;
          hm.style.display = showHm ? 'flex' : 'none';
          hm.style.color = isKill || isHs ? '#ff3b30' : '#ffd24d';
          hm.style.transform =
            isKill && isHs
              ? 'scale(1.38)'
              : isHs
                ? 'scale(1.26)'
                : isKill
                  ? 'scale(1.22)'
                  : 'scale(1)';
          if (hitmarkerRingRef.current) {
            hitmarkerRingRef.current.style.opacity = isHs ? '0.95' : '0';
            hitmarkerRingRef.current.style.transform = isHs ? 'scale(1.15)' : 'scale(0.6)';
            hitmarkerRingRef.current.style.borderColor =
              isKill && isHs ? '#ff3b30' : '#ffd24d';
          }
        }
      }
      const hsBadge = headshotBadgeRef.current;
      if (hsBadge) {
        const showHsBadge =
          !pausedRef.current && !gameOver && !playerDying && headshotBadgeTimer > 0;
        const nextHsVis = showHsBadge ? 'flex' : 'none';
        if (nextHsVis !== lastHeadshotBadgeVis) {
          lastHeadshotBadgeVis = nextHsVis;
          hsBadge.style.display = nextHsVis;
        }
        if (showHsBadge) {
          const pNorm = 1 - headshotBadgeTimer / headshotBadgeMaxDur;
          const popScale = pNorm < 0.14 ? 0.8 + (pNorm / 0.14) * 0.3 : 1.1 - Math.min(0.1, (pNorm - 0.14) * 0.25);
          const fadeOp = pNorm < 0.58 ? 1 : Math.max(0, 1 - (pNorm - 0.58) / 0.42);
          const risePx = Math.round(pNorm * 10);
          hsBadge.style.opacity = fadeOp.toFixed(2);
          hsBadge.style.transform = `translate3d(-50%, ${-risePx}px, 0) scale(${popScale.toFixed(2)})`;
          const key = `${headshotBadgeLabel}|${headshotBadgeDmg}|${headshotBadgeIsKill}|${headshotBadgeWasHelmet}`;
          if (key !== lastHeadshotBadgeKey) {
            lastHeadshotBadgeKey = key;
            if (headshotBadgeTextRef.current) {
              headshotBadgeTextRef.current.textContent = headshotBadgeLabel;
            }
            if (headshotBadgeDmgRef.current) {
              headshotBadgeDmgRef.current.textContent = `-${headshotBadgeDmg}`;
            }
            hsBadge.style.color = headshotBadgeIsKill
              ? '#ff453a'
              : headshotBadgeWasHelmet
                ? '#ffd24d'
                : '#ff7066';
          }
        }
      }
      // Project pooled 3D floating damage numbers (Minecraft Ten font) with GPU transforms only
      const hideAllDmg = pausedRef.current || gameOver || playerDying;
      camera.getWorldDirection(_dmgCamFwd);
      const vpW = renderer.domElement.clientWidth || window.innerWidth;
      const vpH = renderer.domElement.clientHeight || window.innerHeight;
      for (let di = 0; di < damageNumbers.length; di++) {
        const dn = damageNumbers[di];
        const el = dmgNumberRefs.current[di];
        if (!dn.active || !el) continue;
        if (!pausedRef.current) {
          dn.life += dt;
          if (dn.life >= dn.maxLife) {
            dn.active = false;
            if (dn.visible) {
              dn.visible = false;
              el.style.display = 'none';
            }
            continue;
          }
          dn.vel.y -= 3.8 * dt;
          const dDrag = Math.exp(-2.8 * dt);
          dn.vel.x *= dDrag;
          dn.vel.z *= dDrag;
          dn.pos.addScaledVector(dn.vel, dt);
        }
        if (hideAllDmg) {
          if (dn.visible) {
            dn.visible = false;
            el.style.display = 'none';
          }
          continue;
        }
        _dmgToPt.subVectors(dn.pos, camera.position);
        if (_dmgToPt.dot(_dmgCamFwd) <= 0.15) {
          if (dn.visible) {
            dn.visible = false;
            el.style.display = 'none';
          }
          continue;
        }
        _dmgProj.copy(dn.pos).project(camera);
        if (_dmgProj.z < -1 || _dmgProj.z > 1) {
          if (dn.visible) {
            dn.visible = false;
            el.style.display = 'none';
          }
          continue;
        }
        const sx = (_dmgProj.x * 0.5 + 0.5) * vpW;
        const sy = (-_dmgProj.y * 0.5 + 0.5) * vpH;
        const pNorm = dn.life / dn.maxLife;
        const popScale =
          (pNorm < 0.14
            ? 0.72 + (pNorm / 0.14) * 0.46
            : 1.18 - Math.min(0.24, (pNorm - 0.14) * 0.34)) * dn.baseScale;
        const fadeOp = pNorm < 0.52 ? 1 : Math.max(0, 1 - (pNorm - 0.52) / 0.48);
        if (!dn.visible) {
          dn.visible = true;
          el.style.display = 'block';
        }
        el.style.opacity = fadeOp.toFixed(2);
        el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%) scale(${popScale.toFixed(2)})`;
      }
      // Helper: GPU-only quantized opacity + visibility toggle (zero layout/paint cost)
      if (scopeVignetteRef.current) {
        const scopeStrength = adsBlend * 0.45;
        const showScope = scopeStrength > 0.01 && !gameOver && !playerDying;
        const nextVis = showScope ? 'visible' : 'hidden';
        const nextOp = showScope ? (Math.round(THREE.MathUtils.clamp(scopeStrength, 0, 1) * 100) / 100).toFixed(2) : '0';
        if (nextVis !== lastScopeVis) {
          lastScopeVis = nextVis;
          scopeVignetteRef.current.style.visibility = nextVis;
        }
        if (nextOp !== lastScopeOpacity) {
          lastScopeOpacity = nextOp;
          scopeVignetteRef.current.style.opacity = nextOp;
        }
      }
      const missingHpRatio = THREE.MathUtils.clamp((100 - hp) / 100, 0, 1);
      if (missingHpRatio > persistentBlood) {
        persistentBlood = THREE.MathUtils.damp(persistentBlood, missingHpRatio, 10, dt);
      } else {
        persistentBlood = THREE.MathUtils.damp(persistentBlood, missingHpRatio, 1.65, dt);
        if (missingHpRatio === 0 && persistentBlood < 0.006) {
          persistentBlood = 0;
        }
      }
      const lowHpActive = hp <= 35 && hp > 0 && !playerDying && !pausedRef.current && !gameOver;
      const heartRate = hp <= 20 ? 5.8 : 4.2;
      const heartPulse = hp <= 35 && hp > 0 ? Math.pow(Math.max(0, Math.sin(elapsed * heartRate)), 3) : 0;
      const heartIntensity = lowHpActive
        ? THREE.MathUtils.clamp(0.24 + ((35 - hp) / 35) * 0.62, 0.24, 0.86)
        : 0;
      soundEngine.setHeartbeatState(lowHpActive, heartIntensity, hp <= 20 ? 1.22 : 1.0);
      const bloodIntensity = THREE.MathUtils.clamp(
        Math.max(damageFlash, persistentBlood * (1 + heartPulse * 0.28) + damageFlash * 0.35),
        0,
        1,
      );
      if (damageVignetteRef.current) {
        const showDmg = bloodIntensity > 0.01;
        const nextVis = showDmg ? 'visible' : 'hidden';
        const nextOp = showDmg ? (Math.round(bloodIntensity * 100) / 100).toFixed(2) : '0';
        if (nextVis !== lastDmgVis) {
          lastDmgVis = nextVis;
          damageVignetteRef.current.style.visibility = nextVis;
        }
        if (nextOp !== lastDmgOpacity) {
          lastDmgOpacity = nextOp;
          damageVignetteRef.current.style.opacity = nextOp;
        }
      }
      if (healVignetteRef.current) {
        const showHeal = healFlash > 0.01;
        const nextVis = showHeal ? 'visible' : 'hidden';
        const nextOp = showHeal ? (Math.round(THREE.MathUtils.clamp(healFlash, 0, 1) * 100) / 100).toFixed(2) : '0';
        if (nextVis !== lastHealVis) {
          lastHealVis = nextVis;
          healVignetteRef.current.style.visibility = nextVis;
        }
        if (nextOp !== lastHealOpacity) {
          lastHealOpacity = nextOp;
          healVignetteRef.current.style.opacity = nextOp;
        }
      }
      if (bloodSplatterRef.current) {
        const showB1 = bloodIntensity > 0.01;
        const nextVis = showB1 ? 'visible' : 'hidden';
        const nextB1 = showB1
          ? (Math.round(THREE.MathUtils.clamp(Math.pow(bloodIntensity, 0.65) * 0.96, 0, 1) * 100) / 100).toFixed(2)
          : '0';
        if (nextVis !== lastBlood1Vis) {
          lastBlood1Vis = nextVis;
          bloodSplatterRef.current.style.visibility = nextVis;
        }
        if (nextB1 !== lastBlood1) {
          lastBlood1 = nextB1;
          bloodSplatterRef.current.style.opacity = nextB1;
        }
      }
      if (bloodMidRef.current) {
        const rawB2 = THREE.MathUtils.clamp((bloodIntensity - 0.16) / 0.44, 0, 1) * 0.96;
        const showB2 = rawB2 > 0.01;
        const nextVis = showB2 ? 'visible' : 'hidden';
        const nextB2 = showB2 ? (Math.round(rawB2 * 100) / 100).toFixed(2) : '0';
        if (nextVis !== lastBlood2Vis) {
          lastBlood2Vis = nextVis;
          bloodMidRef.current.style.visibility = nextVis;
        }
        if (nextB2 !== lastBlood2) {
          lastBlood2 = nextB2;
          bloodMidRef.current.style.opacity = nextB2;
        }
      }
      if (bloodHeavyRef.current) {
        const rawB3 = THREE.MathUtils.clamp((bloodIntensity - 0.44) / 0.4, 0, 1) * 0.96;
        const showB3 = rawB3 > 0.01;
        const nextVis = showB3 ? 'visible' : 'hidden';
        const nextB3 = showB3 ? (Math.round(rawB3 * 100) / 100).toFixed(2) : '0';
        if (nextVis !== lastBlood3Vis) {
          lastBlood3Vis = nextVis;
          bloodHeavyRef.current.style.visibility = nextVis;
        }
        if (nextB3 !== lastBlood3) {
          lastBlood3 = nextB3;
          bloodHeavyRef.current.style.opacity = nextB3;
        }
      }
      if (flashOverlayRef.current) {
        const flashVal = THREE.MathUtils.clamp(flashBlindTimer * 1.18, 0, 0.98);
        const showFlash = flashVal > 0.01 && !gameOver;
        const nextVis = showFlash ? 'visible' : 'hidden';
        const nextOp = showFlash ? (Math.round(flashVal * 100) / 100).toFixed(2) : '0';
        if (nextVis !== lastFlashVis) {
          lastFlashVis = nextVis;
          flashOverlayRef.current.style.visibility = nextVis;
        }
        if (nextOp !== lastFlashOpacity) {
          lastFlashOpacity = nextOp;
          flashOverlayRef.current.style.opacity = nextOp;
        }
      }

      // Render top-left square tactical minimap directly to canvas (zero React re-renders)
      const mmCanvas = minimapCanvasRef.current;
      if (mmCanvas && !pausedRef.current && !gameOver) {
        const mmCtx = mmCanvas.getContext('2d');
        if (mmCtx) {
          minimapEnemyBlips.length = enemies.length;
          for (let i = 0; i < enemies.length; i++) {
            const e = enemies[i];
            const slot = minimapEnemyBlips[i];
            const spotted = e.wasSeeingPlayer || e.seenTimer > 2.2;
            if (slot) {
              slot.x = e.pos.x;
              slot.z = e.pos.z;
              slot.yaw = e.yaw;
              slot.variant = e.variant;
              slot.spotted = spotted;
            } else {
              minimapEnemyBlips[i] = {
                x: e.pos.x,
                z: e.pos.z,
                yaw: e.yaw,
                variant: e.variant,
                spotted,
              };
            }
          }
          minimapTargetBlips.length = targets.length;
          for (let i = 0; i < targets.length; i++) {
            const t = targets[i];
            const slot = minimapTargetBlips[i];
            if (slot) {
              slot.x = t.mesh.position.x;
              slot.z = t.mesh.position.z;
            } else {
              minimapTargetBlips[i] = { x: t.mesh.position.x, z: t.mesh.position.z };
            }
          }
          minimapHazardBlips.length = tntBombs.length;
          for (let i = 0; i < tntBombs.length; i++) {
            const b = tntBombs[i];
            const slot = minimapHazardBlips[i];
            if (slot) {
              slot.x = b.pos.x;
              slot.z = b.pos.z;
              slot.kind = b.kind;
            } else {
              minimapHazardBlips[i] = { x: b.pos.x, z: b.pos.z, kind: b.kind };
            }
          }
          drawTacticalMinimap({
            ctx: mmCtx,
            size: mmCanvas.width,
            mapId,
            terrainCanvas: minimapTerrainCanvas,
            playerX: playerPos.x,
            playerZ: playerPos.z,
            playerYaw: yaw,
            colliders,
            staticColliderCount,
            enemies: minimapEnemyBlips,
            targets: minimapTargetBlips,
            hazards: minimapHazardBlips,
            elapsed,
          });
        }
      }

      // Only push React HUD updates when numeric/text HUD values actually change (~10Hz max)
      hudTimer += dt;
      if (hudTimer >= 0.1) {
        hudTimer = 0;
        const w = getCurrentWeapon();
        const activeBanner = bannerTimer > 0 ? banner : '';
        const tLeft = Math.ceil(timeLeft);
        const key = `${hp}|${ammo}|${reloading}|${kitCharges}|${medkits}|${score}|${kills}|${wave}|${enemies.length}|${tLeft}|${fpsDisplay}|${pausedRef.current}|${activeBanner}`;
        if (key !== lastHudKey) {
          lastHudKey = key;
          setHud({
            hp,
            maxHp: 100,
            armorDefense: equippedArmor.stats.defense,
            armorReductionPct: Math.round(equippedArmor.stats.damageReduction * 100),
            armorName: equippedArmor.name,
            helmetName: equippedHelmet.name,
            ammo,
            magSize: w.magSize,
            reloading,
            kitCharges,
            medkits,
            score,
            kills,
            wave,
            enemiesLeft: enemies.length,
            timeLeft: tLeft,
            fps: fpsDisplay,
            hitFlash: false,
            killFlash: false,
            damageFlash: 0,
            paused: pausedRef.current,
            banner: activeBanner,
            aiming: isAimingNow,
            enemyAimed: enemyAimedNow,
            crosshairSpread: crosshairSpreadNow,
          });
        }
      }

      scheduleNextFrame(renderer, isSoftwareGl, tick, (id, t) => {
        timerId = id;
        isTimeout = t;
      });
    };

    void _up;
    void _projQuat;

    scheduleNextFrame(renderer, isSoftwareGl, tick, (id, t) => {
      timerId = id;
      isTimeout = t;
    });

    return () => {
      disposed = true;
      if (isTimeout) clearTimeout(timerId);
      else cancelAnimationFrame(timerId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('mouseup', onMouseUp);
      renderer.domElement.removeEventListener('pointerdown', onPointerDownLook);
      window.removeEventListener('pointermove', onPointerMoveLook);
      window.removeEventListener('pointerup', onPointerUpLook);
      window.removeEventListener('pointercancel', onPointerUpLook);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('pointerlockerror', onPointerLockError);
      if (document.pointerLockElement) {
        lastPointerLockExitAtRef.current = performance.now();
        document.exitPointerLock?.();
      }
      rigDisposed = true;
      soundEngine.stopAk47Foley();
      soundEngine.stopHeartbeat();
      if (ak47Rig) {
        vmCarryOffset.remove(ak47Rig.root);
        ak47Rig.dispose();
        ak47Rig = null;
      }
      fpsSkinTex.dispose();
      leafTex0.dispose();
      leafTex1.dispose();
      leafTex2.dispose();
      leafMats.forEach((m) => m.dispose());
      muzzleFlashPlaneGeo.dispose();
      muzzleCoreGeo.dispose();
      muzzleFlashMat.dispose();
      muzzleCoreMat.dispose();
      clearDynamicEntities();
      bulletTipGeo.dispose();
      bulletBodyGeo.dispose();
      bulletStreakGeo.dispose();
      bulletCopperMat.dispose();
      bulletBrassMat.dispose();
      playerStreakMat.dispose();
      enemyBulletMat.dispose();
      enemyStreakMat.dispose();
      bulletHoleTex.dispose();
      bulletHoleGeo.dispose();
      sharedBulletHoleMat.dispose();
      gunSmokeMats.forEach((m) => m.dispose());
      impactDustMat.dispose();
      fuseSmokeMat.dispose();
      particleGeo.dispose();
      leafFlakeGeo.dispose();
      smokeCubeGeo.dispose();
      debrisGeo.dispose();
      blastCoreGeo.dispose();
      shockRingGeo.dispose();
      scorchGeo.dispose();
      particleMatCache.forEach((m) => m.dispose());
      targetGeo.dispose();
      blockGeo.dispose();
      tntGeo.dispose();
      targetMat.dispose();
      tntMats.forEach((m) => m.dispose());
      placedMat.dispose();
      oakTex.dispose();
      cobbleTex.dispose();
      obsidianTex.dispose();
      tntSideTex.dispose();
      tntTopTex.dispose();
      tntBottomTex.dispose();
      targetTex.dispose();
      fpBody.dispose();
      godRays.dispose();
      volumetricFog.dispose();
      env.dispose();
      arena.dispose();
      envTex?.dispose();
      vmSunLight.shadow.map?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, primaryWeapon.id, mapId]);

  // Touch handlers for virtual left joystick and right look area
  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    inputRef.current.joyActive = true;
    inputRef.current.joyId = e.pointerId;
    inputRef.current.joyOriginX = rect.left + rect.width / 2;
    inputRef.current.joyOriginY = rect.top + rect.height / 2;
    setJoyKnob({ x: 0, y: 0, active: true });
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!inputRef.current.joyActive || e.pointerId !== inputRef.current.joyId) return;
    const joyRect = clampTouchControlToViewport(
      'joystick',
      account.settings.touchHud.joystick,
      viewport.width,
      viewport.height,
    );
    const maxR = Math.max(18, joyRect.width * 0.3);
    const dx = e.clientX - inputRef.current.joyOriginX;
    const dy = e.clientY - inputRef.current.joyOriginY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    inputRef.current.moveX = kx / maxR;
    inputRef.current.moveZ = ky / maxR;
    setJoyKnob({ x: kx, y: ky, active: true });
  };

  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== inputRef.current.joyId) return;
    inputRef.current.joyActive = false;
    inputRef.current.joyId = -1;
    inputRef.current.moveX = 0;
    inputRef.current.moveZ = 0;
    inputRef.current.sprinting = false;
    setJoyKnob({ x: 0, y: 0, active: false });
  };

  const activeWeapon = primaryWeapon;
  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const armorPct = Math.max(0, Math.min(100, (hud.armorDefense / 85) * 100));
  const ammoPct = hud.magSize > 0 ? Math.max(0, Math.min(100, (hud.ammo / hud.magSize) * 100)) : 0;
  const lowAmmo = !hud.reloading && hud.ammo <= Math.ceil(hud.magSize * 0.25);

  const touchRect = (
    id:
      | 'joystick'
      | 'fire'
      | 'ads'
      | 'reload'
      | 'inspect'
      | 'jump'
      | 'crouch'
      | 'medkit'
      | 'kit'
      | 'vitals',
  ) =>
    clampTouchControlToViewport(
      id,
      account.settings.touchHud[id],
      viewport.width,
      viewport.height,
    );
  const vitalsRect = touchRect('vitals');

  return (
    <div className="game-touch-none relative h-full w-full overflow-hidden bg-[#1e1e1f] select-none">
      {/* Live 3D First-Person Arena */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Scope / ADS focus vignette — static GPU-composited gradient, opacity-only animation (zero repaints) */}
      <div
        ref={scopeVignetteRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[5]"
        style={{
          opacity: 0,
          visibility: 'hidden',
          willChange: 'opacity',
          transform: 'translateZ(0)',
          contain: 'strict',
          background:
            'radial-gradient(ellipse at center, rgba(0,0,0,0) 40%, rgba(0,0,0,0.24) 68%, rgba(0,0,0,0.60) 90%, rgba(0,0,0,0.74) 100%)',
        }}
      />

      {/* Damage red vignette — static GPU-composited gradient, opacity-only animation (zero box-shadow blur) */}
      <div
        ref={damageVignetteRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[6]"
        style={{
          opacity: 0,
          visibility: 'hidden',
          willChange: 'opacity',
          transform: 'translateZ(0)',
          contain: 'strict',
          background:
            'radial-gradient(ellipse at center, rgba(110,4,4,0) 38%, rgba(110,6,6,0.22) 68%, rgba(120,8,8,0.50) 88%, rgba(70,2,2,0.78) 100%)',
        }}
      />

      {/* Heal green vignette — static GPU-composited gradient, opacity-only animation */}
      <div
        ref={healVignetteRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[6]"
        style={{
          opacity: 0,
          visibility: 'hidden',
          willChange: 'opacity',
          transform: 'translateZ(0)',
          contain: 'strict',
          background:
            'radial-gradient(ellipse at center, rgba(99,194,65,0) 44%, rgba(99,194,65,0.16) 76%, rgba(99,194,65,0.55) 100%)',
        }}
      />

      {/* Flashbang blind white-out overlay */}
      <div
        ref={flashOverlayRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[14] bg-white"
        style={{
          opacity: 0,
          visibility: 'hidden',
          willChange: 'opacity',
          transform: 'translateZ(0)',
          contain: 'strict',
        }}
      />

      {/* Blocky Minecraft-style blood overlay — Tier 1 (GPU layer, hidden when idle) */}
      <div
        ref={bloodSplatterRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[7]"
        style={{
          opacity: 0,
          visibility: 'hidden',
          willChange: 'opacity',
          transform: 'translateZ(0)',
          contain: 'strict',
        }}
      >
        {/* Top-left crisp square pixels */}
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="absolute top-0 left-0 h-[44vmin] w-[44vmin] max-h-[48vh] max-w-[46vw]">
          <rect x="0" y="0" width="4" height="2" fill="#540404" />
          <rect x="0" y="2" width="2" height="2" fill="#540404" />
          <rect x="4" y="0" width="2" height="1" fill="#780808" />
          <rect x="2" y="2" width="1" height="1" fill="#9e1010" />
          <rect x="0" y="4" width="1" height="2" fill="#780808" />
          <rect x="5" y="2" width="1" height="1" fill="#780808" />
          <rect x="1" y="5" width="1" height="1" fill="#9e1010" />
          <rect x="7" y="0" width="1" height="1" fill="#780808" />
          <rect x="3" y="4" width="1" height="1" fill="#bd1c1c" />
        </svg>
        {/* Top-right crisp square pixels */}
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="absolute top-0 right-0 h-[44vmin] w-[44vmin] max-h-[48vh] max-w-[46vw]">
          <rect x="12" y="0" width="4" height="2" fill="#540404" />
          <rect x="14" y="2" width="2" height="3" fill="#540404" />
          <rect x="10" y="0" width="2" height="1" fill="#780808" />
          <rect x="13" y="2" width="1" height="1" fill="#9e1010" />
          <rect x="15" y="5" width="1" height="2" fill="#780808" />
          <rect x="11" y="2" width="1" height="1" fill="#9e1010" />
          <rect x="9" y="1" width="1" height="1" fill="#780808" />
          <rect x="13" y="4" width="1" height="1" fill="#bd1c1c" />
          <rect x="14" y="6" width="1" height="1" fill="#780808" />
        </svg>
        {/* Bottom-left crisp square pixels */}
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="absolute bottom-0 left-0 h-[44vmin] w-[44vmin] max-h-[48vh] max-w-[46vw]">
          <rect x="0" y="14" width="4" height="2" fill="#360202" />
          <rect x="0" y="12" width="2" height="2" fill="#540404" />
          <rect x="4" y="15" width="3" height="1" fill="#780808" />
          <rect x="2" y="13" width="2" height="1" fill="#780808" />
          <rect x="0" y="10" width="1" height="2" fill="#780808" />
          <rect x="1" y="11" width="1" height="1" fill="#9e1010" />
          <rect x="5" y="13" width="1" height="1" fill="#9e1010" />
          <rect x="3" y="11" width="1" height="1" fill="#bd1c1c" />
          <rect x="8" y="15" width="1" height="1" fill="#780808" />
        </svg>
        {/* Bottom-right crisp square pixels */}
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="absolute bottom-0 right-0 h-[44vmin] w-[44vmin] max-h-[48vh] max-w-[46vw]">
          <rect x="12" y="14" width="4" height="2" fill="#360202" />
          <rect x="14" y="11" width="2" height="3" fill="#540404" />
          <rect x="9" y="15" width="3" height="1" fill="#780808" />
          <rect x="12" y="13" width="2" height="1" fill="#780808" />
          <rect x="15" y="9" width="1" height="2" fill="#780808" />
          <rect x="13" y="12" width="1" height="1" fill="#9e1010" />
          <rect x="10" y="13" width="1" height="1" fill="#9e1010" />
          <rect x="11" y="14" width="1" height="1" fill="#540404" />
          <rect x="14" y="8" width="1" height="1" fill="#bd1c1c" />
        </svg>
      </div>

      {/* Blocky Minecraft-style blood overlay — Tier 2 (GPU layer, hidden when idle) */}
      <div
        ref={bloodMidRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[7]"
        style={{
          opacity: 0,
          visibility: 'hidden',
          willChange: 'opacity',
          transform: 'translateZ(0)',
          contain: 'strict',
        }}
      >
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="absolute top-0 left-0 h-[44vmin] w-[44vmin] max-h-[48vh] max-w-[46vw]">
          <rect x="0" y="0" width="6" height="2" fill="#360202" />
          <rect x="0" y="2" width="4" height="2" fill="#540404" />
          <rect x="6" y="0" width="4" height="1" fill="#540404" />
          <rect x="4" y="1" width="2" height="2" fill="#780808" />
          <rect x="0" y="4" width="2" height="4" fill="#540404" />
          <rect x="2" y="4" width="2" height="1" fill="#780808" />
          <rect x="2" y="5" width="1" height="2" fill="#9e1010" />
          <rect x="4" y="3" width="1" height="2" fill="#9e1010" />
          <rect x="6" y="1" width="2" height="1" fill="#780808" />
          <rect x="7" y="2" width="1" height="1" fill="#bd1c1c" />
          <rect x="0" y="8" width="1" height="2" fill="#780808" />
          <rect x="3" y="7" width="1" height="1" fill="#780808" />
          <rect x="10" y="0" width="2" height="1" fill="#780808" />
          <rect x="9" y="2" width="1" height="1" fill="#540404" />
          <rect x="6" y="4" width="1" height="1" fill="#9e1010" />
        </svg>
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="absolute top-0 right-0 h-[44vmin] w-[44vmin] max-h-[48vh] max-w-[46vw]">
          <rect x="10" y="0" width="6" height="2" fill="#360202" />
          <rect x="12" y="2" width="4" height="2" fill="#540404" />
          <rect x="6" y="0" width="4" height="1" fill="#540404" />
          <rect x="10" y="2" width="2" height="1" fill="#780808" />
          <rect x="14" y="4" width="2" height="4" fill="#540404" />
          <rect x="12" y="4" width="2" height="1" fill="#780808" />
          <rect x="12" y="5" width="1" height="2" fill="#9e1010" />
          <rect x="8" y="1" width="2" height="1" fill="#780808" />
          <rect x="8" y="3" width="1" height="1" fill="#bd1c1c" />
          <rect x="15" y="8" width="1" height="2" fill="#780808" />
          <rect x="11" y="6" width="1" height="1" fill="#780808" />
          <rect x="4" y="0" width="2" height="1" fill="#780808" />
          <rect x="13" y="7" width="1" height="1" fill="#540404" />
          <rect x="9" y="5" width="1" height="1" fill="#9e1010" />
        </svg>
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="absolute bottom-0 left-0 h-[44vmin] w-[44vmin] max-h-[48vh] max-w-[46vw]">
          <rect x="0" y="14" width="7" height="2" fill="#360202" />
          <rect x="0" y="11" width="4" height="3" fill="#540404" />
          <rect x="7" y="15" width="4" height="1" fill="#540404" />
          <rect x="4" y="12" width="2" height="2" fill="#780808" />
          <rect x="0" y="8" width="2" height="3" fill="#540404" />
          <rect x="2" y="9" width="1" height="2" fill="#780808" />
          <rect x="4" y="11" width="1" height="1" fill="#9e1010" />
          <rect x="6" y="13" width="2" height="1" fill="#780808" />
          <rect x="8" y="13" width="1" height="1" fill="#bd1c1c" />
          <rect x="0" y="6" width="1" height="2" fill="#780808" />
          <rect x="3" y="8" width="1" height="1" fill="#9e1010" />
          <rect x="11" y="15" width="2" height="1" fill="#780808" />
          <rect x="6" y="10" width="1" height="1" fill="#780808" />
        </svg>
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="absolute bottom-0 right-0 h-[44vmin] w-[44vmin] max-h-[48vh] max-w-[46vw]">
          <rect x="9" y="14" width="7" height="2" fill="#360202" />
          <rect x="12" y="11" width="4" height="3" fill="#540404" />
          <rect x="5" y="15" width="4" height="1" fill="#540404" />
          <rect x="10" y="12" width="2" height="2" fill="#780808" />
          <rect x="14" y="8" width="2" height="3" fill="#540404" />
          <rect x="13" y="9" width="1" height="2" fill="#780808" />
          <rect x="11" y="10" width="1" height="1" fill="#9e1010" />
          <rect x="8" y="13" width="2" height="1" fill="#780808" />
          <rect x="7" y="13" width="1" height="1" fill="#bd1c1c" />
          <rect x="15" y="6" width="1" height="2" fill="#780808" />
          <rect x="12" y="7" width="1" height="1" fill="#9e1010" />
          <rect x="3" y="15" width="2" height="1" fill="#780808" />
          <rect x="9" y="10" width="1" height="1" fill="#780808" />
        </svg>
      </div>

      {/* Blocky Minecraft-style blood overlay — Tier 3 (GPU layer, hidden when idle) */}
      <div
        ref={bloodHeavyRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[7]"
        style={{
          opacity: 0,
          visibility: 'hidden',
          willChange: 'opacity',
          transform: 'translateZ(0)',
          contain: 'strict',
        }}
      >
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="absolute top-0 left-0 h-[46vmin] w-[46vmin] max-h-[50vh] max-w-[48vw]">
          <rect x="0" y="0" width="8" height="3" fill="#360202" />
          <rect x="0" y="3" width="5" height="3" fill="#360202" />
          <rect x="0" y="6" width="3" height="4" fill="#540404" />
          <rect x="5" y="3" width="2" height="2" fill="#540404" />
          <rect x="8" y="0" width="5" height="2" fill="#540404" />
          <rect x="3" y="6" width="2" height="1" fill="#780808" />
          <rect x="4" y="7" width="1" height="3" fill="#780808" />
          <rect x="4" y="10" width="1" height="1" fill="#bd1c1c" />
          <rect x="7" y="4" width="1" height="2" fill="#780808" />
          <rect x="7" y="6" width="1" height="1" fill="#9e1010" />
          <rect x="9" y="2" width="2" height="1" fill="#780808" />
          <rect x="10" y="3" width="1" height="2" fill="#9e1010" />
          <rect x="10" y="6" width="1" height="1" fill="#bd1c1c" />
          <rect x="0" y="10" width="1" height="3" fill="#780808" />
          <rect x="2" y="11" width="1" height="1" fill="#540404" />
          <rect x="1" y="14" width="1" height="1" fill="#9e1010" />
        </svg>
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="absolute top-0 right-0 h-[46vmin] w-[46vmin] max-h-[50vh] max-w-[48vw]">
          <rect x="8" y="0" width="8" height="3" fill="#360202" />
          <rect x="11" y="3" width="5" height="3" fill="#360202" />
          <rect x="13" y="6" width="3" height="4" fill="#540404" />
          <rect x="9" y="3" width="2" height="2" fill="#540404" />
          <rect x="3" y="0" width="5" height="2" fill="#540404" />
          <rect x="11" y="6" width="2" height="1" fill="#780808" />
          <rect x="11" y="7" width="1" height="3" fill="#780808" />
          <rect x="11" y="11" width="1" height="1" fill="#bd1c1c" />
          <rect x="8" y="4" width="1" height="2" fill="#780808" />
          <rect x="5" y="2" width="2" height="1" fill="#780808" />
          <rect x="5" y="4" width="1" height="1" fill="#9e1010" />
          <rect x="15" y="10" width="1" height="3" fill="#780808" />
          <rect x="13" y="12" width="1" height="1" fill="#540404" />
          <rect x="14" y="14" width="1" height="1" fill="#9e1010" />
        </svg>
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="absolute bottom-0 left-0 h-[46vmin] w-[46vmin] max-h-[50vh] max-w-[48vw]">
          <rect x="0" y="13" width="8" height="3" fill="#360202" />
          <rect x="0" y="10" width="5" height="3" fill="#360202" />
          <rect x="0" y="6" width="3" height="4" fill="#540404" />
          <rect x="5" y="11" width="2" height="2" fill="#540404" />
          <rect x="8" y="14" width="6" height="2" fill="#540404" />
          <rect x="3" y="9" width="2" height="1" fill="#780808" />
          <rect x="6" y="10" width="2" height="1" fill="#780808" />
          <rect x="7" y="8" width="1" height="1" fill="#9e1010" />
          <rect x="9" y="12" width="2" height="1" fill="#780808" />
          <rect x="11" y="11" width="1" height="1" fill="#bd1c1c" />
          <rect x="0" y="3" width="1" height="3" fill="#780808" />
          <rect x="2" y="4" width="1" height="1" fill="#9e1010" />
          <rect x="5" y="6" width="1" height="1" fill="#780808" />
        </svg>
        <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="absolute bottom-0 right-0 h-[46vmin] w-[46vmin] max-h-[50vh] max-w-[48vw]">
          <rect x="8" y="13" width="8" height="3" fill="#360202" />
          <rect x="11" y="10" width="5" height="3" fill="#360202" />
          <rect x="13" y="6" width="3" height="4" fill="#540404" />
          <rect x="9" y="11" width="2" height="2" fill="#540404" />
          <rect x="2" y="14" width="6" height="2" fill="#540404" />
          <rect x="11" y="9" width="2" height="1" fill="#780808" />
          <rect x="8" y="10" width="2" height="1" fill="#780808" />
          <rect x="8" y="8" width="1" height="1" fill="#9e1010" />
          <rect x="5" y="12" width="2" height="1" fill="#780808" />
          <rect x="4" y="11" width="1" height="1" fill="#bd1c1c" />
          <rect x="15" y="3" width="1" height="3" fill="#780808" />
          <rect x="13" y="4" width="1" height="1" fill="#9e1010" />
          <rect x="10" y="6" width="1" height="1" fill="#780808" />
        </svg>
        {/* Top-edge hanging blocky pixel drips (square pixels on every aspect ratio) */}
        <svg viewBox="0 0 24 8" shapeRendering="crispEdges" className="absolute top-0 left-1/2 w-[clamp(180px,38vw,460px)] -translate-x-1/2">
          <rect x="3" y="0" width="2" height="2" fill="#540404" />
          <rect x="3" y="2" width="1" height="3" fill="#780808" />
          <rect x="3" y="6" width="1" height="1" fill="#bd1c1c" />
          <rect x="11" y="0" width="2" height="1" fill="#360202" />
          <rect x="12" y="1" width="1" height="2" fill="#780808" />
          <rect x="18" y="0" width="2" height="2" fill="#540404" />
          <rect x="19" y="2" width="1" height="4" fill="#780808" />
          <rect x="19" y="7" width="1" height="1" fill="#9e1010" />
        </svg>
      </div>

      {/* Realistic Death Eyelid Closing Overlay (soft feathered upper & lower eyelids + blackout tunnel blur) */}
      <div
        ref={deathEyeWrapRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[15] overflow-hidden"
        style={{ display: 'none' }}
      >
        <div
          ref={deathTunnelRef}
          className="absolute inset-0"
          style={{
            opacity: 0,
            background:
              'radial-gradient(ellipse at center, rgba(10,0,0,0.12) 22%, rgba(6,0,0,0.62) 64%, rgba(0,0,0,0.96) 100%)',
          }}
        />
        <div
          ref={topEyelidRef}
          className="absolute top-0 left-[-6%] w-[112%]"
          style={{
            height: '68vh',
            transform: 'translate3d(0, -100%, 0)',
            borderBottomLeftRadius: '50% 44px',
            borderBottomRightRadius: '50% 44px',
            background:
              'linear-gradient(to bottom, #010102 0%, #020203 72%, rgba(8,2,2,0.94) 86%, rgba(16,3,3,0.48) 94%, rgba(0,0,0,0) 100%)',
          }}
        />
        <div
          ref={bottomEyelidRef}
          className="absolute bottom-0 left-[-6%] w-[112%]"
          style={{
            height: '48vh',
            transform: 'translate3d(0, 100%, 0)',
            borderTopLeftRadius: '50% 34px',
            borderTopRightRadius: '50% 34px',
            background:
              'linear-gradient(to top, #010102 0%, #020203 70%, rgba(8,2,2,0.94) 85%, rgba(16,3,3,0.48) 93%, rgba(0,0,0,0) 100%)',
          }}
        />
        <div
          ref={deathBlackoutRef}
          className="absolute inset-0 bg-black"
          style={{ opacity: 0 }}
        />
      </div>

      {/* Center Crosshair (hidden while scoping ADS; no center dot; turns red when aimed at an enemy; updated via refs for silky 60fps) */}
      <div
        ref={crosshairWrapRef}
        className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center"
        style={{ display: !hud.paused && !result ? 'flex' : 'none' }}
      >
        <div ref={crosshairInnerRef} className="relative h-8 w-8">
          <span
            ref={crosshairLeftRef}
            className="absolute top-1/2 left-1/2 h-[1.5px] w-1.5 bg-white shadow-[0_1px_0_#000]"
            style={{ transform: 'translate(-9px, -50%)' }}
          />
          <span
            ref={crosshairRightRef}
            className="absolute top-1/2 left-1/2 h-[1.5px] w-1.5 bg-white shadow-[0_1px_0_#000]"
            style={{ transform: 'translate(3px, -50%)' }}
          />
          <span
            ref={crosshairTopRef}
            className="absolute top-1/2 left-1/2 h-1.5 w-[1.5px] bg-white shadow-[0_1px_0_#000]"
            style={{ transform: 'translate(-50%, -9px)' }}
          />
          <span
            ref={crosshairBottomRef}
            className="absolute top-1/2 left-1/2 h-1.5 w-[1.5px] bg-white shadow-[0_1px_0_#000]"
            style={{ transform: 'translate(-50%, 3px)' }}
          />
        </div>
      </div>

      {/* Crisp Diagonal X Hitmarker (visible both hipfire & scoped ADS; flares crimson with ring on headshot/kill) */}
      <div
        ref={hitmarkerWrapRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center transition-transform duration-75"
        style={{ display: 'none', color: '#ffd24d' }}
      >
        <div className="relative h-6 w-6 rotate-45">
          <span className="absolute top-1/2 left-0 h-[2px] w-1.5 -translate-y-1/2 bg-current shadow-[0_1px_0_#000]" />
          <span className="absolute top-1/2 right-0 h-[2px] w-1.5 -translate-y-1/2 bg-current shadow-[0_1px_0_#000]" />
          <span className="absolute top-0 left-1/2 h-1.5 w-[2px] -translate-x-1/2 bg-current shadow-[0_1px_0_#000]" />
          <span className="absolute bottom-0 left-1/2 h-1.5 w-[2px] -translate-x-1/2 bg-current shadow-[0_1px_0_#000]" />
        </div>
        <span
          ref={hitmarkerRingRef}
          className="absolute h-7 w-7 rounded-full border-2 border-[#ffd24d] transition-transform duration-100"
          style={{ opacity: 0, transform: 'scale(0.6)' }}
        />
      </div>

      {/* Tactical Floating Headshot Confirmation Badge */}
      <div
        ref={headshotBadgeRef}
        aria-hidden="true"
        className="pointer-events-none fixed top-[calc(50%+30px)] left-1/2 z-10 flex items-center gap-1.5 whitespace-nowrap font-mc-ten text-[11px] font-bold tracking-[0.14em] uppercase [text-shadow:0_2px_0_#000,0_0_8px_rgba(0,0,0,0.85)] sm:text-xs"
        style={{ display: 'none', opacity: 0, color: '#ff453a', transform: 'translate3d(-50%, 0, 0)' }}
      >
        <Skull className="h-3.5 w-3.5 shrink-0 drop-shadow-[0_1px_0_#000]" />
        <span ref={headshotBadgeTextRef}>HEADSHOT</span>
        <span
          ref={headshotBadgeDmgRef}
          className="text-[10px] text-[#ffd24d] tabular-nums sm:text-[11px]"
        />
      </div>

      {/* Pooled 3D Floating Damage Numbers (Minecraft Ten font) */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
        {Array.from({ length: 20 }).map((_, idx) => (
          <span
            key={idx}
            ref={(el) => {
              dmgNumberRefs.current[idx] = el;
            }}
            className="font-mc-ten absolute top-0 left-0 text-[13px] font-bold tracking-wider tabular-nums select-none [text-shadow:0_2px_0_#000,1px_1px_0_#000,-1px_-1px_0_#000,1px_-1px_0_#000,-1px_1px_0_#000] sm:text-[15px]"
            style={{ display: 'none', opacity: 0, willChange: 'transform, opacity' }}
          />
        ))}
      </div>

      {/* Top-right HUD — Edge-docked slanted Ore UI Pause button & match counters (all platforms) */}
      <div className="pointer-events-none fixed top-0 right-0 z-20 flex items-stretch">
        {(mode !== 'target_range' || account.settings.showFps) && (
          <div className="ore-dock-panel ore-skew-right -mr-[3px] flex min-h-[44px] items-center border-t-0 px-4 sm:min-h-[48px] sm:px-5">
            <div className="ore-unskew-right flex items-center gap-3 text-xs sm:text-sm">
              {mode === 'skirmish' ? (
                <>
                  <span className="font-mc-ten text-[#ffd24d]">W{hud.wave}/{MAX_WAVES}</span>
                  <span className="font-mc-ten text-white tabular-nums">LEFT: {hud.enemiesLeft}</span>
                  <span className="font-mc-ten text-[#8fe06a] tabular-nums">PTS: {hud.score}</span>
                </>
              ) : null}
              {account.settings.showFps && (
                <span className="font-mc-ten text-[#cfd4dc] tabular-nums">{hud.fps} FPS</span>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            pausedRef.current = !pausedRef.current;
            if (pausedRef.current) {
              soundEngine.stopHeartbeat();
            }
            if (document.pointerLockElement) {
              lastPointerLockExitAtRef.current = performance.now();
              document.exitPointerLock?.();
            }
            setHud((prev) => ({ ...prev, paused: pausedRef.current }));
            soundEngine.playClick();
          }}
          aria-label="Pause"
          className="ore-dock-btn ore-dock-stone ore-skew-right pointer-events-auto -mr-5 flex min-h-[44px] cursor-pointer items-center border-t-0 border-r-0 pl-4 pr-8 sm:min-h-[48px]"
        >
          <span className="ore-unskew-right flex items-center gap-1.5">
            <Pause className="h-4 w-4" />
            <span className="font-mc-ten text-xs uppercase sm:text-sm">Pause</span>
          </span>
        </button>
      </div>

      {/* Top-left Square Tactical Minimap */}
      {!hud.paused && !result && (
        <div
          aria-label="Tactical Minimap"
          className={`pointer-events-none fixed left-2 z-20 sm:left-3 ${
            isTouchHud ? 'top-2' : 'top-2.5 sm:top-3'
          }`}
        >
          <div
            className={`relative border-2 border-[#1e1e1f] bg-[#141619]/90 p-[2px] shadow-[0_3px_0_rgba(0,0,0,0.55)] ring-1 ring-inset ring-white/15 ${
              isTouchHud
                ? 'h-[86px] w-[86px]'
                : 'h-[112px] w-[112px] sm:h-[126px] sm:w-[126px]'
            }`}
          >
            <canvas
              ref={minimapCanvasRef}
              width={124}
              height={124}
              className="block h-full w-full"
            />
          </div>
        </div>
      )}

      {/* Training Hits Badge (top-center, flush to top edge with smooth rounded bottom corners on all devices) */}
      {mode === 'target_range' && !result && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex justify-center px-2">
          <div
            className={`flex items-center gap-1 whitespace-nowrap rounded-b-lg border-2 border-t-0 border-[#1e1e1f] bg-[#2a2c30]/94 shadow-[0_2px_0_rgba(0,0,0,0.45)] sm:rounded-b-xl ${
              isTouchHud
                ? 'px-2.5 py-1 text-[9px]'
                : 'px-3 py-1 text-[10px] sm:gap-1.5 sm:px-3.5 sm:py-1.5 sm:text-xs'
            }`}
          >
            <span className="font-mc-ten tracking-wide text-[#ffd24d] uppercase">
              Training Hits:
            </span>
            <span className="font-mc-ten leading-none text-[#8fe06a] tabular-nums">
              {hud.kills}
            </span>
          </div>
        </div>
      )}

      {/* FPS-style HP & 5-segment Armor bars with left-side HP label; customizable via HUD settings */}
      {!result && (
        <div
          className="pointer-events-none fixed z-20 flex items-end gap-2"
          style={{
            left: vitalsRect.left,
            top: vitalsRect.top,
            width: vitalsRect.width,
            height: vitalsRect.height,
            opacity: vitalsRect.opacity,
          }}
        >
          <span
            className={`font-mc-ten shrink-0 whitespace-nowrap leading-none tracking-wide tabular-nums [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] ${
              hud.hp <= 30 ? 'animate-pulse text-[#ff3b30]' : 'text-white'
            }`}
            style={{ fontSize: `${Math.max(10, Math.round(vitalsRect.height * 0.52))}px` }}
          >
            HP: {Math.round(hud.hp)}
          </span>
          <div className="flex h-full min-w-0 flex-1 flex-col gap-[3px]">
            <div className="grid h-[40%] w-full grid-cols-5 gap-[3px]">
              {[0, 1, 2, 3, 4].map((segIdx) => {
                const segFill = Math.max(0, Math.min(100, (armorPct - segIdx * 20) * 5));
                return (
                  <div
                    key={segIdx}
                    className="h-full w-full overflow-hidden bg-black/50 shadow-[inset_0_0_0_1px_rgba(0,0,0,0.7),0_1px_2px_rgba(0,0,0,0.65)]"
                  >
                    <div
                      className="h-full bg-[#38bdf8] transition-[width] duration-100"
                      style={{ width: `${segFill}%` }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex-1 w-full overflow-hidden bg-black/50 shadow-[inset_0_0_0_1px_rgba(0,0,0,0.7),0_1px_2px_rgba(0,0,0,0.65)]">
              <div
                className={`h-full transition-[width] duration-100 ${
                  hud.hp <= 30 ? 'animate-pulse bg-[#ff3b30]' : 'bg-white'
                }`}
                style={{ width: `${hpPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Bottom-right Utility Icons (transparent, left of ammo panel) + Compact Ammo Counter */}
      {!hud.paused && !result && (
        <div
          className={`pointer-events-none fixed right-0 bottom-0 z-20 flex items-end ${
            isTouchHud ? 'gap-2' : 'gap-2.5 sm:gap-3'
          }`}
        >
          {/* Floating Block Kit & Medkit icons — zero background, positioned left of ammo counter */}
          <div
            className={`flex items-center ${
              isTouchHud ? 'mb-1.5 gap-2' : 'mb-2.5 gap-2.5 sm:mb-2.5 sm:gap-3'
            }`}
          >
            <div
              className={`flex items-center text-[#ffd24d] ${
                isTouchHud ? 'gap-1 text-[11px]' : 'gap-1 text-xs sm:text-sm'
              }`}
            >
              <BlockKitIcon3D
                kitId={tacticalKit.id}
                alt={tacticalKit.name}
                className={`shrink-0 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] ${
                  isTouchHud ? 'h-5 w-5' : 'h-6 w-6 sm:h-7 sm:w-7'
                }`}
              />
              <span className="font-mc-ten tabular-nums [text-shadow:0_2px_0_#141516,0_2px_6px_rgba(0,0,0,0.85)]">
                {hud.kitCharges}
              </span>
              {!isTouchHud && (
                <span className="font-mc-ten text-[9px] text-[#e0e4ea] [text-shadow:0_1px_0_#141516]">
                  [B]
                </span>
              )}
            </div>
            <div
              className={`flex items-center text-[#8fe06a] ${
                isTouchHud ? 'gap-1 text-[11px]' : 'gap-1 text-xs sm:text-sm'
              }`}
            >
              <MedkitIcon3D
                alt="Medkit"
                className={`shrink-0 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] ${
                  isTouchHud ? 'h-5 w-5' : 'h-6 w-6 sm:h-7 sm:w-7'
                }`}
              />
              <span className="font-mc-ten tabular-nums [text-shadow:0_2px_0_#141516,0_2px_6px_rgba(0,0,0,0.85)]">
                {hud.medkits}
              </span>
              {!isTouchHud && (
                <span className="font-mc-ten text-[9px] text-[#e0e4ea] [text-shadow:0_1px_0_#141516]">
                  [H]
                </span>
              )}
            </div>
          </div>

          <div
            className={`ore-dock-panel ore-skew-right flex items-center border-r-0 border-b-0 ${
              isTouchHud
                ? '-mr-4 py-1 pl-2.5 pr-5.5'
                : '-mr-5 py-1.5 pl-3 pr-7 sm:py-1.5 sm:pl-3.5 sm:pr-7.5'
            }`}
          >
            <div
              className={`ore-unskew-right flex flex-col items-stretch ${
                isTouchHud ? 'w-[96px] gap-0.5' : 'w-[120px] gap-0.5 sm:w-[132px]'
              }`}
            >
              <WeaponSilhouetteIcon
                weaponId={activeWeapon.id}
                label={activeWeapon.name}
                className={`w-full text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] ${
                  isTouchHud ? 'h-6' : 'h-7 sm:h-8'
                }`}
              />
              <div className="flex items-baseline justify-between gap-1.5 leading-none">
                <span
                  className={`font-mc-ten shrink-0 leading-none text-[#8fe06a] uppercase ${
                    isTouchHud ? 'text-[8px]' : 'text-[9px] sm:text-[10px]'
                  }`}
                >
                  {activeWeapon.name}
                </span>
                <div
                  className={`font-mc-ten leading-none tabular-nums ${
                    isTouchHud ? 'text-xs' : 'text-sm sm:text-base'
                  } ${
                    hud.reloading
                      ? 'text-[#ffd24d]'
                      : lowAmmo
                        ? 'text-[#ff7b72]'
                        : 'text-white'
                  }`}
                >
                  {hud.reloading ? (
                    'RLD'
                  ) : (
                    <>
                      {hud.ammo}
                      <span
                        className={`text-[#9ea4ab] ${
                          isTouchHud ? 'text-[8px]' : 'text-[10px]'
                        }`}
                      >
                        /{hud.magSize}
                      </span>
                    </>
                  )}
                </div>
              </div>
              <div
                className={`mt-0.5 w-full border border-[#1e1e1f] bg-[#1a1b1d] ${
                  isTouchHud ? 'h-1' : 'h-1.5'
                }`}
              >
                <div
                  className={`h-full transition-all duration-75 ${
                    hud.reloading
                      ? 'bg-[#ffd24d]'
                      : lowAmmo
                        ? 'bg-[#ff453a]'
                        : 'bg-[#8fe06a]'
                  }`}
                  style={{ width: `${hud.reloading ? 100 : ammoPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* In-Game Announcement Banner (pure floating Minecraft text with crisp shadow, zero background) */}
      {hud.banner && !hud.paused && !result && (
        <div className="pointer-events-none fixed inset-x-0 top-16 z-30 flex justify-center px-4 sm:top-20">
          <div className="text-center select-none">
            <span className="font-mc-ten text-2xl tracking-widest text-[#ffd24d] uppercase [text-shadow:0_4px_0_#141516,0_6px_12px_rgba(0,0,0,0.85)] sm:text-4xl">
              {hud.banner}
            </span>
          </div>
        </div>
      )}

      {/* Windows / Desktop Action Keybind HUD strip (compact bottom-left grid so it never overlaps centered vitals bar) */}
      {!isTouchHud && account.settings.showKeybindGuide !== false && !hud.paused && !result && (
        <div className="pointer-events-none fixed bottom-0 left-0 z-20">
          <div className="ore-dock-panel ore-skew-left -ml-5 flex min-h-[38px] items-center border-b-0 border-l-0 pl-7 pr-4 py-1">
            <div className="ore-unskew-left grid grid-cols-2 gap-x-2.5 gap-y-0.5 text-[9.5px] leading-tight text-[#cfd4dc] lg:grid-cols-3 lg:text-[10.5px]">
              <span className="font-mc-ten whitespace-nowrap">
                <span className="text-[#ffd24d]">[LMB]</span> Fire
              </span>
              <span className="font-mc-ten whitespace-nowrap">
                <span className="text-[#ffd24d]">[RMB]</span> Scope
              </span>
              <span className="font-mc-ten whitespace-nowrap">
                <span className="text-[#ffd24d]">[R]</span> Reload
              </span>
              <span className="font-mc-ten whitespace-nowrap">
                <span className="text-[#ffd24d]">[F]</span> Inspect
              </span>
              <span className="font-mc-ten whitespace-nowrap">
                <span className="text-[#ffd24d]">[B]</span> Kit
              </span>
              <span className="font-mc-ten whitespace-nowrap">
                <span className="text-[#ffd24d]">[Space]</span> Jump
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Touch controls (ONLY shown on Android/tablet; pure keyboard + mouse on Windows/desktop) */}
      {isTouchHud && !hud.paused && !result && (
        <>
          {/* Virtual movement joystick */}
          {(() => {
            const r = touchRect('joystick');
            return (
              <div
                onPointerDown={handleJoyStart}
                onPointerMove={handleJoyMove}
                onPointerUp={handleJoyEnd}
                onPointerCancel={handleJoyEnd}
                style={{
                  left: r.left,
                  top: r.top,
                  width: r.width,
                  height: r.height,
                  opacity: r.opacity,
                }}
                className="fixed z-20 flex items-center justify-center border-[3px] border-[#1e1e1f] bg-[#2a2b2e]/70"
                aria-label="Move Joystick"
              >
                <div
                  className="h-[40%] w-[40%] border-[3px] border-[#1e1e1f] bg-[#63c241]/90 shadow-[inset_0_2px_0_#a1ef82]"
                  style={{
                    transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
                  }}
                />
              </div>
            );
          })()}

          {/* Inspect button */}
          {(() => {
            const r = touchRect('inspect');
            return (
              <button
                type="button"
                onPointerDown={() => {
                  soundEngine.unlock();
                  if (!inputRef.current.firing) {
                    inputRef.current.wantInspect = true;
                  }
                }}
                style={{
                  left: r.left,
                  top: r.top,
                  width: r.width,
                  height: r.height,
                  opacity: r.opacity,
                }}
                aria-label="Inspect weapon"
                className="ore-btn-stone fixed z-20 flex cursor-pointer items-center justify-center"
              >
                <Eye className="h-[44%] w-[44%]" />
              </button>
            );
          })()}

          {/* Reload button */}
          {(() => {
            const r = touchRect('reload');
            return (
              <button
                type="button"
                onPointerDown={() => {
                  soundEngine.unlock();
                  inputRef.current.wantReload = true;
                }}
                style={{
                  left: r.left,
                  top: r.top,
                  width: r.width,
                  height: r.height,
                  opacity: r.opacity,
                }}
                aria-label="Reload"
                className="ore-btn-stone fixed z-20 flex cursor-pointer items-center justify-center"
              >
                <RefreshCw className="h-[44%] w-[44%]" />
              </button>
            );
          })()}

          {/* Block Kit button */}
          {(() => {
            const r = touchRect('kit');
            return (
              <button
                type="button"
                onPointerDown={() => {
                  soundEngine.unlock();
                  inputRef.current.wantKit = true;
                }}
                style={{
                  left: r.left,
                  top: r.top,
                  width: r.width,
                  height: r.height,
                  opacity: r.opacity,
                }}
                aria-label="Use block kit"
                className="ore-btn-stone fixed z-20 flex cursor-pointer flex-col items-center justify-center"
              >
                <BlockKitIcon3D
                  kitId={tacticalKit.id}
                  alt={tacticalKit.name}
                  className="h-[48%] w-[48%] object-contain drop-shadow-[0_2px_3px_rgba(0,0,0,0.65)]"
                />
                <span className="font-mc-ten text-[8px] leading-none text-white tabular-nums">
                  {hud.kitCharges}
                </span>
              </button>
            );
          })()}

          {/* Jump button */}
          {(() => {
            const r = touchRect('jump');
            return (
              <button
                type="button"
                onPointerDown={() => {
                  inputRef.current.wantJump = true;
                }}
                style={{
                  left: r.left,
                  top: r.top,
                  width: r.width,
                  height: r.height,
                  opacity: r.opacity,
                }}
                className="ore-btn-stone font-mc-ten fixed z-20 flex cursor-pointer items-center justify-center text-[9px] uppercase"
              >
                Jump
              </button>
            );
          })()}

          {/* Crouch toggle button */}
          {(() => {
            const r = touchRect('crouch');
            return (
              <button
                type="button"
                onPointerDown={() => {
                  soundEngine.unlock();
                  const next = !inputRef.current.crouching;
                  inputRef.current.crouching = next;
                  setCrouchActive(next);
                }}
                style={{
                  left: r.left,
                  top: r.top,
                  width: r.width,
                  height: r.height,
                  opacity: r.opacity,
                }}
                aria-label="Crouch"
                className={`${
                  crouchActive ? 'ore-btn-green' : 'ore-btn-stone'
                } font-mc-ten fixed z-20 flex cursor-pointer items-center justify-center text-[7px] leading-none uppercase`}
              >
                Crouch
              </button>
            );
          })()}

          {/* Medkit heal button */}
          {(() => {
            const r = touchRect('medkit');
            const canHeal = hud.medkits > 0 && hud.hp < hud.maxHp;
            return (
              <button
                type="button"
                onPointerDown={() => {
                  soundEngine.unlock();
                  inputRef.current.wantMedkit = true;
                }}
                style={{
                  left: r.left,
                  top: r.top,
                  width: r.width,
                  height: r.height,
                  opacity: canHeal ? r.opacity : r.opacity * 0.7,
                }}
                aria-label="Use medkit"
                className={`${
                  canHeal ? 'ore-btn-green' : 'ore-btn-stone'
                } fixed z-20 flex cursor-pointer flex-col items-center justify-center`}
              >
                <MedkitIcon3D
                  alt="Medkit"
                  className="h-[44%] w-[44%] object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]"
                />
                <span className="font-mc-ten text-[8px] leading-none text-white tabular-nums">
                  {hud.medkits}
                </span>
              </button>
            );
          })()}

          {/* ADS toggle button */}
          {(() => {
            const r = touchRect('ads');
            return (
              <button
                type="button"
                onPointerDown={() => {
                  const next = !inputRef.current.aiming;
                  inputRef.current.aiming = next;
                  setAdsActive(next);
                }}
                style={{
                  left: r.left,
                  top: r.top,
                  width: r.width,
                  height: r.height,
                  opacity: r.opacity,
                }}
                aria-label="Aim down sights"
                className={`${
                  adsActive ? 'ore-btn-green' : 'ore-btn-stone'
                } fixed z-20 flex cursor-pointer items-center justify-center`}
              >
                <Focus className="h-[46%] w-[46%]" />
              </button>
            );
          })()}

          {/* Fire button (supports dragging thumb while shooting to pan camera/aim on Android) */}
          {(() => {
            const r = touchRect('fire');
            return (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  soundEngine.unlock();
                  inputRef.current.fireId = e.pointerId;
                  inputRef.current.fireLastX = e.clientX;
                  inputRef.current.fireLastY = e.clientY;
                  inputRef.current.firing = true;
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore browsers that reject synthetic pointer capture
                  }
                }}
                onPointerUp={(e) => {
                  if (e.pointerId === inputRef.current.fireId) {
                    inputRef.current.fireId = -1;
                    inputRef.current.firing = false;
                  }
                }}
                onPointerCancel={(e) => {
                  if (e.pointerId === inputRef.current.fireId) {
                    inputRef.current.fireId = -1;
                    inputRef.current.firing = false;
                  }
                }}
                onLostPointerCapture={(e) => {
                  if (e.pointerId === inputRef.current.fireId) {
                    inputRef.current.fireId = -1;
                    inputRef.current.firing = false;
                  }
                }}
                style={{
                  left: r.left,
                  top: r.top,
                  width: r.width,
                  height: r.height,
                  opacity: r.opacity,
                }}
                aria-label="Fire"
                className="ore-btn-green fixed z-20 flex cursor-pointer touch-none items-center justify-center"
              >
                <Crosshair className="h-[46%] w-[46%]" />
              </button>
            );
          })()}
        </>
      )}

      {/* Pause Modal */}
      {hud.paused && !result && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4">
          <div className="ore-panel w-full max-w-[360px] p-5 text-center">
            <h2 className="font-mc-ten text-2xl tracking-wider text-white uppercase">PAUSE</h2>
            <div className="mt-4 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  pausedRef.current = false;
                  setHud((prev) => ({ ...prev, paused: false }));
                  soundEngine.playClick();
                  if (window.matchMedia('(pointer: fine)').matches) {
                    requestCanvasPointerLock(mountRef.current?.querySelector('canvas'));
                  }
                }}
                className="ore-btn-green font-mc-ten flex min-h-[46px] cursor-pointer items-center justify-center gap-2 text-base uppercase"
              >
                <Play className="h-4 w-4 fill-current" />
                Resume
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextCam: CameraViewMode =
                    cameraModeUi === 'fps' ? 'tpp' : cameraModeUi === 'tpp' ? 'front' : 'fps';
                  cameraModeRef.current = nextCam;
                  setCameraModeUi(nextCam);
                  soundEngine.playClick();
                }}
                className="ore-btn-stone font-mc-ten flex min-h-[44px] cursor-pointer items-center justify-center gap-2 text-sm uppercase"
              >
                <Eye className="h-4 w-4" />
                Camera: {cameraModeUi === 'tpp' ? 'TPP' : cameraModeUi === 'front' ? 'FRONT' : 'FPS'}
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  restartSignalRef.current?.();
                }}
                className="ore-btn-stone font-mc-ten flex min-h-[44px] cursor-pointer items-center justify-center gap-2 text-sm uppercase"
              >
                <RotateCcw className="h-4 w-4" />
                Restart
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onExitMenu();
                }}
                className="ore-btn-stone font-mc-ten min-h-[44px] cursor-pointer text-sm uppercase"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Match Result Screen */}
      {result && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/76 p-4">
          <div className="ore-panel w-full max-w-[440px] p-5 text-center">
            <h2
              className={`font-mc-ten text-3xl tracking-wider uppercase [text-shadow:0_3px_0_#141516] ${
                result.victory ? 'text-[#63c241]' : 'text-[#ff6b61]'
              }`}
            >
              {result.victory ? 'Victory!' : 'Match Over'}
            </h2>
            {result.leveledUp && (
              <p className="font-mc-ten mt-1.5 text-sm text-[#ffd24d] uppercase">
                Level Up! Now LV. {result.newLevel}
              </p>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <div className="ore-inset p-2.5">
                <div className="font-mc-ten text-[10px] text-[#9ea4ab]">Score</div>
                <div className="font-mc-ten text-lg text-white tabular-nums">{result.score}</div>
              </div>
              <div className="ore-inset p-2.5">
                <div className="font-mc-ten text-[10px] text-[#9ea4ab]">
                  {mode === 'target_range' ? 'Hits' : 'Elims'}
                </div>
                <div className="font-mc-ten text-lg text-white tabular-nums">{result.kills}</div>
              </div>
              <div className="ore-inset p-2.5">
                <div className="font-mc-ten text-[10px] text-[#9ea4ab]">Accuracy</div>
                <div className="font-mc-ten text-lg text-white tabular-nums">
                  {result.accuracy}%
                </div>
              </div>
              <div className="ore-inset p-2.5">
                <div className="font-mc-ten text-[10px] text-[#9ea4ab]">
                  {mode === 'target_range' ? 'Bullseyes' : 'Headshots'}
                </div>
                <div className="font-mc-ten text-lg text-[#ff6b61] tabular-nums">
                  {result.headshots ?? 0}
                  {result.kills > 0
                    ? ` (${Math.min(100, Math.round(((result.headshots ?? 0) / result.kills) * 100))}%)`
                    : ''}
                </div>
              </div>
              <div className="ore-inset p-2.5">
                <div className="font-mc-ten text-[10px] text-[#9ea4ab]">XP Earned</div>
                <div className="font-mc-ten text-lg text-[#63c241] tabular-nums">
                  +{result.xpEarned}
                </div>
              </div>
              <div className="ore-inset p-2.5">
                <div className="font-mc-ten text-[10px] text-[#9ea4ab]">Coins</div>
                <div className="font-mc-ten text-lg text-[#ffd24d] tabular-nums">
                  +{result.coinsEarned}
                </div>
              </div>
            </div>

            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onExitMenu();
                }}
                className="ore-btn-stone font-mc-ten min-h-[46px] flex-1 cursor-pointer text-sm uppercase"
              >
                Menu
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  restartSignalRef.current?.();
                }}
                className="ore-btn-green font-mc-ten min-h-[46px] flex-1 cursor-pointer text-sm uppercase"
              >
                Play Again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
