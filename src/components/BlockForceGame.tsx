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
} from 'lucide-react';
import type { GameResult, PlayerAccount } from '../types/blockForce';
import { createMinecraftEnvironment } from '../lib/environment';
import {
  type ArenaCollider,
  type EnemyBotRig,
  applyStudioEnvironment,
  createBlockForceArena,
  createEnemyBot,
  createPixelBlockTexture,
  createStudioRenderer,
  detectSoftwareWebGL,
  scheduleNextFrame,
} from '../lib/blockForceScene';
import { type Ak47Rig, loadAk47Rig } from '../lib/bedrockModel';
import { getSkinSpec, getTacticalSpec, getWeaponSpec } from '../lib/blockForceStore';
import { createPlayerSkinTexture } from '../lib/minecraftHumanoid';
import { soundEngine } from '../lib/soundEngine';
import {
  clampTouchControlToViewport,
  useIsTouchHudDevice,
  useViewportSize,
} from '../lib/touchHud';
import { BlockKitIcon3D } from './BlockKitIcon3D';

interface BlockForceGameProps {
  mode: 'skirmish' | 'target_range';
  account: PlayerAccount;
  onFinishMatch: (result: Omit<GameResult, 'leveledUp' | 'newLevel'>) => GameResult;
  onExitMenu: () => void;
}

interface HudState {
  hp: number;
  maxHp: number;
  ammo: number;
  magSize: number;
  reloading: boolean;
  kitCharges: number;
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
}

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
  walkPhase: number;
}

interface TargetEntity {
  id: number;
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  phase: number;
  speed: number;
  amp: number;
}

interface Projectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  fromPlayer: boolean;
  damage: number;
}

interface TntBomb {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
  smokeAccum: number;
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
  kind: 'solid' | 'smoke' | 'ember';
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

const MAX_WAVES = 3;
const RANGE_DURATION = 60;
const PLAYER_RADIUS = 0.48;
const PLAYER_HEIGHT = 1.72;

export function BlockForceGame({
  mode,
  account,
  onFinishMatch,
  onExitMenu,
}: BlockForceGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(false);
  const restartSignalRef = useRef<(() => void) | null>(null);

  const primaryWeapon = getWeaponSpec(account.loadout.primary);
  const tacticalKit = getTacticalSpec(account.loadout.tactical);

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
    firing: false,
    aiming: false,
    wantJump: false,
    wantReload: false,
    wantKit: false,
    wantInspect: false,
    keys: new Set<string>(),
  });

  const isTouchHud = useIsTouchHudDevice();
  const viewport = useViewportSize();
  const [adsActive, setAdsActive] = useState(false);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0, active: false });
  const [result, setResult] = useState<GameResult | null>(null);
  const [hud, setHud] = useState<HudState>({
    hp: 100,
    maxHp: 100,
    ammo: primaryWeapon.magSize,
    magSize: primaryWeapon.magSize,
    reloading: false,
    kitCharges: tacticalKit.charges,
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
    banner: mode === 'skirmish' ? 'Wave 1' : 'Target Range',
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createStudioRenderer(container, isSoftwareGl, account.settings.graphics);
    const scene = new THREE.Scene();
    const horizon = new THREE.Color('#a4cef5');
    scene.fog = new THREE.Fog(horizon, 58, 195);
    const envTex = applyStudioEnvironment(renderer, scene);

    const camera = new THREE.PerspectiveCamera(
      account.settings.fov,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.04,
      450,
    );
    scene.add(camera);

    const sunDir = new THREE.Vector3(0.5, 0.48, 0.72).normalize();
    const hemi = new THREE.HemisphereLight('#c4e2ff', '#4b5f3d', 0.96);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff2d1', 2.15);
    sun.position.copy(sunDir).multiplyScalar(38);
    sun.castShadow = !isSoftwareGl && account.settings.graphics !== 'performance';
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -28;
    sun.shadow.camera.right = 28;
    sun.shadow.camera.top = 28;
    sun.shadow.camera.bottom = -28;
    scene.add(sun);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const env = createMinecraftEnvironment(24, maxAniso, sunDir, {
      horizonColor: horizon,
      fogNear: 58,
      fogFar: 195,
      isMobile: window.innerWidth < 900,
    });
    scene.add(env.group);

    const arena = createBlockForceArena(maxAniso);
    scene.add(arena.group);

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

    // Viewmodel AK-47 Bedrock rig attached to camera
    const vmPivot = new THREE.Group();
    // Base offset keeps iron sights centered at ADS and stock clear of camera near plane
    const vmBasePos = new THREE.Vector3(0, -1.235, -0.26);
    vmPivot.position.copy(vmBasePos);
    camera.add(vmPivot);

    // Subtle dedicated fill light for viewmodel readability in shadows
    const vmLight = new THREE.PointLight('#fff4de', 0.9, 3.2);
    vmLight.position.set(0.25, 0.25, -0.15);
    camera.add(vmLight);

    // Muzzle flash mesh driven from AK-47's muzzle_flash bone
    const muzzleFlashGeo = new THREE.BoxGeometry(0.11, 0.11, 0.14);
    const muzzleFlashMat = new THREE.MeshBasicMaterial({
      color: '#ffdf6b',
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const muzzleFlashMesh = new THREE.Mesh(muzzleFlashGeo, muzzleFlashMat);
    muzzleFlashMesh.visible = false;
    scene.add(muzzleFlashMesh);

    let ak47Rig: Ak47Rig | null = null;
    let rigDisposed = false;
    let muzzleFlashTimer = 0;
    let fireAlt = false;
    let adsBlend = 0;

    soundEngine.preloadAk47Sounds();

    const fpsSkinTex = createPlayerSkinTexture(getSkinSpec(account.wardrobe.skin));

    void loadAk47Rig({
      showHands: true,
      scaleMultiplier: 0.72,
      castShadow: false,
      receiveShadow: false,
      handTexture: fpsSkinTex,
      onSoundEffect: (effectName) => {
        soundEngine.playAk47Cue(effectName, 0.86, true);
      },
      onActionInterrupted: () => {
        soundEngine.stopAk47Foley();
      },
    })
      .then((rig) => {
        if (rigDisposed) {
          rig.dispose();
          return;
        }
        ak47Rig = rig;
        vmPivot.add(rig.root);
        rig.playAction('animation.ak47.draw');
      })
      .catch(() => {
        // Keep game running safely if asset fetch fails
      });

    // Pooled small geometries & explosion visual materials
    const projGeo = new THREE.BoxGeometry(0.14, 0.14, 0.42);
    const playerProjMat = new THREE.MeshBasicMaterial({ color: '#ffe570' });
    const enemyProjMat = new THREE.MeshBasicMaterial({ color: '#ff423d' });
    const particleGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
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
    const blockGeo = new THREE.BoxGeometry(1.8, 1.6, 0.75);
    const tntGeo = new THREE.BoxGeometry(0.65, 0.65, 0.65);

    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);

    const colliders: ArenaCollider[] = [...arena.colliders];
    const placedMeshes: THREE.Mesh[] = [];
    const enemies: EnemyEntity[] = [];
    const targets: TargetEntity[] = [];
    const projectiles: Projectile[] = [];
    const tntBombs: TntBomb[] = [];
    const particles: Particle[] = [];
    const blastEffects: BlastEffect[] = [];
    const particleMatCache = new Map<string, THREE.MeshBasicMaterial>();

    // Game mutable state
    const playerPos = new THREE.Vector3(0, PLAYER_HEIGHT, 16);
    const playerVel = new THREE.Vector3();
    let yaw = 0; // looking toward -Z
    let pitch = 0;
    let grounded = true;
    let hp = 100;
    let ammo = primaryWeapon.magSize;
    let reloading = false;
    let reloadTimer = 0;
    let fireCooldown = 0;
    let recoilKick = 0;
    let shakeTrauma = 0;
    let fovPunch = 0;
    let blastLightIntensity = 0;
    let kitCharges = tacticalKit.charges;
    let score = 0;
    let kills = 0;
    let shotsFired = 0;
    let shotsHit = 0;
    let wave = 1;
    let timeLeft = RANGE_DURATION;
    let gameOver = false;
    let hitTimer = 0;
    let killTimer = 0;
    let damageFlash = 0;
    let banner = mode === 'skirmish' ? 'Wave 1' : 'Target Range';
    let bannerTimer = 2.0;
    let nextId = 1;
    let waveTransitionTimer = 0;

    const getCurrentWeapon = () => primaryWeapon;

    const getPooledParticleMat = (colorHex: string): THREE.MeshBasicMaterial => {
      let mat = particleMatCache.get(colorHex);
      if (!mat) {
        mat = new THREE.MeshBasicMaterial({ color: colorHex });
        particleMatCache.set(colorHex, mat);
      }
      return mat;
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

    const spawnWave = (waveNum: number) => {
      const count = 3 + waveNum * 2;
      const spawns = [
        [-14, -14],
        [0, -18],
        [14, -14],
        [-18, -2],
        [18, -2],
        [-10, -19],
        [10, -19],
        [0, -11],
        [-6, -15],
        [6, -15],
      ];
      for (let i = 0; i < count; i++) {
        const sp = spawns[i % spawns.length];
        const variant: 'raider' | 'heavy' = i % 3 === 2 && waveNum >= 2 ? 'heavy' : 'raider';
        const rig = createEnemyBot(variant);
        const pos = new THREE.Vector3(
          sp[0] + (Math.random() - 0.5) * 1.6,
          0,
          sp[1] + (Math.random() - 0.5) * 1.6,
        );
        rig.group.position.copy(pos);
        dynamicGroup.add(rig.group);
        const maxHp = variant === 'heavy' ? 125 + waveNum * 15 : 65 + waveNum * 10;
        enemies.push({
          id: nextId++,
          rig,
          pos,
          hp: maxHp,
          maxHp,
          speed: variant === 'heavy' ? 2.1 : 3.0 + waveNum * 0.25,
          fireTimer: 1.2 + Math.random() * 1.4,
          strafeDir: Math.random() > 0.5 ? 1 : -1,
          variant,
          walkPhase: Math.random() * Math.PI * 2,
        });
      }
      banner = `Wave ${waveNum}`;
      bannerTimer = 2.0;
    };

    const spawnRangeTargets = () => {
      const rows = [
        [-10, 2.2, -10, 1.4, 2.6],
        [0, 2.6, -12, 1.9, 3.2],
        [10, 2.2, -10, 1.6, 2.6],
        [-12, 3.0, -16, 1.2, 4.0],
        [0, 3.4, -18, 2.1, 4.5],
        [12, 3.0, -16, 1.3, 4.0],
      ];
      for (let i = 0; i < rows.length; i++) {
        const [x, y, z, spd, amp] = rows[i];
        const mesh = new THREE.Mesh(targetGeo, targetMat);
        mesh.position.set(x, y, z);
        mesh.castShadow = true;
        dynamicGroup.add(mesh);
        targets.push({
          id: nextId++,
          mesh,
          basePos: new THREE.Vector3(x, y, z),
          phase: i * 1.1,
          speed: spd,
          amp,
        });
      }
    };

    const clearDynamicEntities = () => {
      enemies.forEach((e) => {
        dynamicGroup.remove(e.rig.group);
        e.rig.dispose();
      });
      enemies.length = 0;
      targets.forEach((t) => dynamicGroup.remove(t.mesh));
      targets.length = 0;
      projectiles.forEach((p) => dynamicGroup.remove(p.mesh));
      projectiles.length = 0;
      tntBombs.forEach((b) => {
        dynamicGroup.remove(b.mesh);
        if (Array.isArray(b.mesh.material)) {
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
      placedMeshes.forEach((pm) => dynamicGroup.remove(pm));
      placedMeshes.length = 0;
      colliders.length = 0;
      colliders.push(...arena.colliders);
    };

    const resetMatch = () => {
      clearDynamicEntities();
      playerPos.set(0, PLAYER_HEIGHT, mode === 'target_range' ? 6 : 16);
      playerVel.set(0, 0, 0);
      yaw = 0;
      pitch = 0;
      grounded = true;
      hp = 100;
      ammo = primaryWeapon.magSize;
      reloading = false;
      reloadTimer = 0;
      fireCooldown = 0;
      recoilKick = 0;
      shakeTrauma = 0;
      fovPunch = 0;
      blastLightIntensity = 0;
      blastFlashLight.intensity = 0;
      muzzleFlashTimer = 0;
      adsBlend = 0;
      kitCharges = tacticalKit.charges;
      score = 0;
      kills = 0;
      shotsFired = 0;
      shotsHit = 0;
      wave = 1;
      timeLeft = RANGE_DURATION;
      gameOver = false;
      hitTimer = 0;
      killTimer = 0;
      damageFlash = 0;
      waveTransitionTimer = 0;
      pausedRef.current = false;
      ak47Rig?.playAction('animation.ak47.draw');
      setResult(null);

      if (mode === 'skirmish') {
        spawnWave(1);
      } else {
        spawnRangeTargets();
        banner = 'Shoot Targets!';
        bannerTimer = 2.0;
      }
    };

    restartSignalRef.current = resetMatch;
    resetMatch();

    // Scratch vectors
    const _fwd = new THREE.Vector3();
    const _right = new THREE.Vector3();
    const _aimDir = new THREE.Vector3();
    const _moveVec = new THREE.Vector3();
    const _up = new THREE.Vector3(0, 1, 0);
    const _projQuat = new THREE.Quaternion();
    const _projTarget = new THREE.Vector3();
    const _camAnimRot = new THREE.Vector3();
    const _camAnimEuler = new THREE.Euler(0, 0, 0, 'ZYX');

    const finishGame = (victory: boolean) => {
      if (gameOver) return;
      gameOver = true;
      soundEngine.stopAk47Foley();
      document.exitPointerLock?.();
      const accuracy = shotsFired > 0 ? Math.min(100, Math.round((shotsHit / shotsFired) * 100)) : 0;
      const xpEarned =
        mode === 'skirmish'
          ? (victory ? 120 : 45) + kills * 18
          : 40 + Math.round(score / 8);
      const coinsEarned =
        mode === 'skirmish'
          ? (victory ? 180 : 60) + kills * 20
          : 50 + Math.round(score / 6);
      const full = onFinishMatch({
        mode,
        victory,
        score,
        kills,
        wave,
        accuracy,
        xpEarned,
        coinsEarned,
      });
      setResult(full);
      soundEngine.playClaim();
    };

    const resolveHorizontal = (pos: THREE.Vector3, radius: number) => {
      const bound = 22.4;
      pos.x = Math.max(-bound, Math.min(bound, pos.x));
      pos.z = Math.max(-bound, Math.min(bound, pos.z));
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (pos.y - PLAYER_HEIGHT >= c.maxY - 0.1 || pos.y < c.minY) continue;
        const cx = Math.max(c.minX, Math.min(pos.x, c.maxX));
        const cz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq < radius * radius) {
          const dist = Math.sqrt(dSq) || 0.001;
          const overlap = radius - dist;
          pos.x += (dx / dist) * overlap;
          pos.z += (dz / dist) * overlap;
        }
      }
    };

    const triggerReload = () => {
      const w = getCurrentWeapon();
      if (reloading || ammo >= w.magSize) return;
      const isEmpty = ammo <= 0;
      reloading = true;
      reloadTimer = isEmpty ? w.emptyReloadSec : w.reloadSec;
      const clipName = isEmpty
        ? adsBlend > 0.4
          ? 'animation.ak47.reload_ads'
          : 'animation.ak47.reload'
        : adsBlend > 0.4
          ? 'animation.ak47.tacreload_ads'
          : 'animation.ak47.tacreload';
      if (ak47Rig) {
        ak47Rig.playAction(clipName);
      } else {
        soundEngine.playReload();
      }
    };

    const fireWeapon = () => {
      const w = getCurrentWeapon();
      if (reloading || fireCooldown > 0) return;
      if (ammo <= 0) {
        triggerReload();
        return;
      }

      ammo -= 1;
      fireCooldown = 1 / w.fireRate;
      recoilKick = Math.min(1, recoilKick + (adsBlend > 0.4 ? 0.24 : 0.42));
      muzzleFlashTimer = 0.045;
      shotsFired += 1;
      soundEngine.playShot(w.id);

      fireAlt = !fireAlt;
      ak47Rig?.playAction(fireAlt ? 'animation.ak47.fire' : 'animation.ak47.fire2');

      camera.getWorldDirection(_aimDir);
      const spawnPos = camera.position.clone().addScaledVector(_aimDir, 0.85);
      spawnPos.y -= 0.08;
      if (ak47Rig) {
        ak47Rig.getMuzzleWorldPosition(muzzleFlashMesh.position);
        muzzleFlashMesh.rotation.set(
          Math.random() * Math.PI,
          Math.random() * Math.PI,
          Math.random() * Math.PI,
        );
        muzzleFlashMesh.scale.setScalar(0.8 + Math.random() * 0.45);
        muzzleFlashMesh.visible = true;
      }

      const spreadMult = adsBlend > 0.4 ? 0.35 : 1;
      for (let p = 0; p < w.pellets; p++) {
        const dir = _aimDir.clone();
        dir.x += (Math.random() - 0.5) * w.spread * spreadMult;
        dir.y += (Math.random() - 0.5) * w.spread * spreadMult;
        dir.z += (Math.random() - 0.5) * w.spread * spreadMult;
        dir.normalize();

        const mesh = new THREE.Mesh(projGeo, playerProjMat);
        mesh.position.copy(spawnPos);
        _projTarget.copy(spawnPos).add(dir);
        mesh.lookAt(_projTarget);
        dynamicGroup.add(mesh);

        projectiles.push({
          mesh,
          pos: spawnPos.clone(),
          vel: dir.multiplyScalar(w.speed),
          life: w.range / w.speed,
          fromPlayer: true,
          damage: w.damage,
        });
      }

      if (ammo === 0) triggerReload();
    };

    const useTacticalKit = () => {
      if (kitCharges <= 0) return;
      kitCharges -= 1;
      camera.getWorldDirection(_aimDir);

      if (tacticalKit.explosive) {
        // Clone shared TNT materials once per primed bomb so fuse blinking doesn't affect others
        const bombMats = tntMats.map((m) => m.clone());
        const mesh = new THREE.Mesh(tntGeo, bombMats);
        const start = camera.position.clone().addScaledVector(_aimDir, 0.9);
        mesh.position.copy(start);
        mesh.castShadow = true;
        dynamicGroup.add(mesh);
        tntBombs.push({
          mesh,
          pos: start,
          vel: _aimDir.clone().multiplyScalar(14).add(new THREE.Vector3(0, 4.5, 0)),
          fuse: 1.45,
          smokeAccum: 0,
        });
        soundEngine.playBlockDrop(2);
      } else {
        const horiz = new THREE.Vector3(_aimDir.x, 0, _aimDir.z).normalize();
        const bx = playerPos.x + horiz.x * 2.6;
        const bz = playerPos.z + horiz.z * 2.6;
        const mesh = new THREE.Mesh(blockGeo, placedMat);
        mesh.position.set(bx, 0.8, bz);
        mesh.rotation.y = Math.atan2(horiz.x, horiz.z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        dynamicGroup.add(mesh);
        placedMeshes.push(mesh);
        const cos = Math.abs(Math.cos(mesh.rotation.y));
        const halfX = 0.9 * cos + 0.4 * (1 - cos);
        const halfZ = 0.4 * cos + 0.9 * (1 - cos);
        colliders.push({
          minX: bx - halfX,
          maxX: bx + halfX,
          minY: 0,
          maxY: 1.6,
          minZ: bz - halfZ,
          maxZ: bz + halfZ,
          mesh,
        });
        soundEngine.playBlockDrop(0);
      }
    };

    // Keyboard & desktop pointer lock support
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        pausedRef.current = !pausedRef.current;
        if (pausedRef.current) {
          soundEngine.stopAk47Foley();
        }
        setHud((prev) => ({ ...prev, paused: pausedRef.current }));
        return;
      }
      soundEngine.unlock();
      inputRef.current.keys.add(e.code);
      if (e.code === 'Space') inputRef.current.wantJump = true;
      if (e.code === 'KeyR') inputRef.current.wantReload = true;
      if (e.code === 'KeyB' || e.code === 'KeyQ') inputRef.current.wantKit = true;
      if (e.code === 'KeyF') inputRef.current.wantInspect = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      inputRef.current.keys.delete(e.code);
    };
    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== renderer.domElement || pausedRef.current || gameOver) return;
      const sens = 0.0022 * account.settings.sensitivity * (adsBlend > 0.4 ? 0.68 : 1);
      yaw -= e.movementX * sens;
      const ySign = account.settings.invertY ? 1 : -1;
      pitch = Math.max(-1.05, Math.min(1.05, pitch + e.movementY * sens * ySign));
    };
    const onMouseDown = (e: MouseEvent) => {
      if (e.target !== renderer.domElement || pausedRef.current || gameOver) return;
      soundEngine.unlock();
      if (e.button === 0 && window.matchMedia('(pointer: fine)').matches) {
        if (!document.pointerLockElement) {
          try {
            renderer.domElement.requestPointerLock?.();
          } catch {
            // Pointer lock may be blocked in sandboxed iframes
          }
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
      if (pausedRef.current || gameOver) return;
      soundEngine.unlock();
      if (e.pointerType === 'mouse' && document.pointerLockElement === renderer.domElement) return;
      if (inputRef.current.lookId !== -1) return;
      inputRef.current.lookId = e.pointerId;
      inputRef.current.lookLastX = e.clientX;
      inputRef.current.lookLastY = e.clientY;
    };
    const onPointerMoveLook = (e: PointerEvent) => {
      if (pausedRef.current || gameOver) return;
      if (e.pointerId !== inputRef.current.lookId) return;
      const dx = e.clientX - inputRef.current.lookLastX;
      const dy = e.clientY - inputRef.current.lookLastY;
      inputRef.current.lookLastX = e.clientX;
      inputRef.current.lookLastY = e.clientY;
      const sens = (e.pointerType === 'touch' ? 0.0052 : 0.0034) * account.settings.sensitivity;
      yaw -= dx * sens;
      const ySign = account.settings.invertY ? 1 : -1;
      pitch = Math.max(-1.05, Math.min(1.05, pitch + dy * sens * ySign));
    };
    const onPointerUpLook = (e: PointerEvent) => {
      if (e.pointerId === inputRef.current.lookId) {
        inputRef.current.lookId = -1;
      }
    };

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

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
    window.addEventListener('resize', onResize);

    // Main loop
    const clock = new THREE.Clock();
    let elapsed = 0;
    let hudTimer = 0;
    let fpsAccum = 0;
    let fpsFrames = 0;
    let fpsDisplay = 60;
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

      if (!pausedRef.current && !gameOver) {
        // Discrete action triggers
        if (inputRef.current.wantReload) {
          inputRef.current.wantReload = false;
          triggerReload();
        }
        if (inputRef.current.wantKit) {
          inputRef.current.wantKit = false;
          useTacticalKit();
        }
        if (inputRef.current.wantInspect) {
          inputRef.current.wantInspect = false;
          if (!reloading && ak47Rig) {
            ak47Rig.playAction(ammo > 0 ? 'animation.ak47.inspect' : 'animation.ak47.emptyinspect');
          }
        }

        // Camera rotation from keyboard arrows fallback
        const keyTurn = 1.9 * account.settings.sensitivity * dt;
        if (inputRef.current.keys.has('ArrowLeft')) yaw += keyTurn;
        if (inputRef.current.keys.has('ArrowRight')) yaw -= keyTurn;

        // Movement input (WASD + virtual joystick)
        let mx = inputRef.current.moveX;
        let mz = inputRef.current.moveZ;
        if (inputRef.current.keys.has('KeyA')) mx -= 1;
        if (inputRef.current.keys.has('KeyD')) mx += 1;
        if (inputRef.current.keys.has('KeyW')) mz -= 1;
        if (inputRef.current.keys.has('KeyS')) mz += 1;

        _fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
        _right.set(Math.cos(yaw), 0, -Math.sin(yaw));
        _moveVec.set(0, 0, 0).addScaledVector(_fwd, -mz).addScaledVector(_right, mx);
        if (_moveVec.lengthSq() > 1) _moveVec.normalize();

        const speed = 8.4;
        playerPos.x += _moveVec.x * speed * dt;
        playerPos.z += _moveVec.z * speed * dt;

        if (inputRef.current.wantJump && grounded) {
          playerVel.y = 8.6;
          grounded = false;
        }
        inputRef.current.wantJump = false;

        playerVel.y -= 23.5 * dt;
        playerPos.y += playerVel.y * dt;
        if (playerPos.y <= PLAYER_HEIGHT) {
          playerPos.y = PLAYER_HEIGHT;
          playerVel.y = 0;
          grounded = true;
        }
        resolveHorizontal(playerPos, PLAYER_RADIUS);

        camera.position.copy(playerPos);
        const euler = new THREE.Euler(pitch, yaw, 0, 'YXZ');
        camera.quaternion.setFromEuler(euler);

        // Weapon cooldown / reload / auto-fire
        fireCooldown = Math.max(0, fireCooldown - dt);
        if (reloading) {
          reloadTimer -= dt;
          if (reloadTimer <= 0) {
            reloading = false;
            ammo = getCurrentWeapon().magSize;
          }
        }

        let shouldAutoFire = false;
        if (account.settings.autoFire && !reloading) {
          camera.getWorldDirection(_aimDir);
          for (const e of enemies) {
            const toE = e.pos.clone().add(new THREE.Vector3(0, 1.15, 0)).sub(camera.position).normalize();
            if (toE.dot(_aimDir) > 0.965) {
              shouldAutoFire = true;
              break;
            }
          }
          for (const t of targets) {
            const toT = t.mesh.position.clone().sub(camera.position).normalize();
            if (toT.dot(_aimDir) > 0.965) {
              shouldAutoFire = true;
              break;
            }
          }
        }

        if (inputRef.current.firing || shouldAutoFire) {
          fireWeapon();
        }

        // Viewmodel AK-47 Bedrock animation update, ADS blend, walk bob, & muzzle flash
        const moving = _moveVec.length() > 0.1 ? 1 : 0;
        const activeAnim = ak47Rig?.getActiveAction();
        const isAdsReload =
          activeAnim === 'animation.ak47.reload_ads' ||
          activeAnim === 'animation.ak47.tacreload_ads';
        const adsTarget = inputRef.current.aiming && (!reloading || isAdsReload) ? 1 : 0;
        adsBlend = THREE.MathUtils.damp(adsBlend, adsTarget, 14, dt);
        recoilKick = THREE.MathUtils.damp(recoilKick, 0, 12, dt);

        // Player blast knockback & horizontal friction when airborne or knocked
        playerVel.x = THREE.MathUtils.damp(playerVel.x, 0, 7.5, dt);
        playerVel.z = THREE.MathUtils.damp(playerVel.z, 0, 7.5, dt);
        if (Math.abs(playerVel.x) > 0.02 || Math.abs(playerVel.z) > 0.02) {
          playerPos.x += playerVel.x * dt;
          playerPos.z += playerVel.z * dt;
          resolveHorizontal(playerPos, PLAYER_RADIUS);
          camera.position.copy(playerPos);
        }

        // Explosion FOV punch & camera trauma shake
        fovPunch = THREE.MathUtils.damp(fovPunch, 0, 8.5, dt);
        const targetFov = account.settings.fov - adsBlend * 12 + fovPunch;
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 14, dt);
          camera.updateProjectionMatrix();
        }

        const bobScale = 1 - adsBlend * 0.85;
        const shakeAmt = shakeTrauma * shakeTrauma;
        const shakeX = (Math.sin(elapsed * 53) * 0.65 + Math.cos(elapsed * 89) * 0.35) * shakeAmt;
        const shakeY = (Math.cos(elapsed * 61) * 0.65 + Math.sin(elapsed * 97) * 0.35) * shakeAmt;
        const shakeRoll = Math.sin(elapsed * 47) * 0.055 * shakeAmt;

        if (shakeTrauma > 0.002) {
          camera.position.x += shakeX * 0.14;
          camera.position.y += shakeY * 0.14;
          _camAnimEuler.set(shakeY * 0.045, shakeX * 0.035, shakeRoll, 'ZYX');
          camera.quaternion.multiply(_projQuat.setFromEuler(_camAnimEuler));
          shakeTrauma = Math.max(0, shakeTrauma - dt * 2.15);
        }

        if (blastLightIntensity > 0.05) {
          blastLightIntensity = THREE.MathUtils.damp(blastLightIntensity, 0, 11, dt);
          blastFlashLight.intensity = blastLightIntensity;
        } else {
          blastFlashLight.intensity = 0;
        }

        vmPivot.position.set(
          vmBasePos.x + Math.sin(elapsed * 9.5) * 0.006 * moving * bobScale + shakeX * 0.015,
          vmBasePos.y + Math.abs(Math.cos(elapsed * 9.5)) * 0.007 * moving * bobScale + shakeY * 0.015,
          vmBasePos.z,
        );
        vmPivot.rotation.set(0, 0, shakeRoll * 0.4);

        if (ak47Rig) {
          ak47Rig.setAds(adsBlend);
          ak47Rig.update(dt);
          ak47Rig.getCameraRotationOffset(_camAnimRot);
          const camScale = 1 - adsBlend * 0.45;
          _camAnimEuler.set(
            _camAnimRot.x * camScale,
            _camAnimRot.y * camScale,
            _camAnimRot.z * camScale,
            'ZYX',
          );
          camera.quaternion.multiply(_projQuat.setFromEuler(_camAnimEuler));
        }

        if (muzzleFlashTimer > 0) {
          muzzleFlashTimer = Math.max(0, muzzleFlashTimer - dt);
          if (ak47Rig) {
            ak47Rig.getMuzzleWorldPosition(muzzleFlashMesh.position);
          }
          muzzleFlashMesh.visible = muzzleFlashTimer > 0;
        } else {
          muzzleFlashMesh.visible = false;
        }

        // Update primed TNT charges (with authentic Minecraft white flash & rising fuse smoke)
        for (let i = tntBombs.length - 1; i >= 0; i--) {
          const b = tntBombs[i];
          b.fuse -= dt;
          b.vel.y -= 20 * dt;
          b.pos.addScaledVector(b.vel, dt);
          if (b.pos.y < 0.32) {
            b.pos.y = 0.32;
            b.vel.y *= -0.35;
            b.vel.x *= 0.65;
            b.vel.z *= 0.65;
          }
          b.mesh.position.copy(b.pos);
          b.mesh.rotation.x += 5 * dt;
          b.mesh.rotation.y += 2.2 * dt;

          // Classic Minecraft TNT swell & white flash pulse before detonation
          const blinkRate = b.fuse < 0.45 ? 36 : 16;
          const flashOn = Math.sin(elapsed * blinkRate) > 0;
          const bombMats = b.mesh.material as THREE.MeshStandardMaterial[];
          for (const bm of bombMats) {
            bm.emissive.set(flashOn ? '#ffffff' : '#000000');
            bm.emissiveIntensity = flashOn ? (b.fuse < 0.45 ? 0.95 : 0.65) : 0;
          }
          b.mesh.scale.setScalar(1 + (b.fuse < 0.45 ? (flashOn ? 0.14 : 0.04) : 0));

          // Sizzling fuse smoke trail
          b.smokeAccum += dt;
          if (b.smokeAccum >= 0.075) {
            b.smokeAccum = 0;
            const fuseMat = new THREE.MeshBasicMaterial({
              color: '#dcd9d0',
              transparent: true,
              opacity: 0.75,
            });
            const fuseSmoke = new THREE.Mesh(particleGeo, fuseMat);
            fuseSmoke.position.set(b.pos.x, b.pos.y + 0.42, b.pos.z);
            dynamicGroup.add(fuseSmoke);
            particles.push({
              mesh: fuseSmoke,
              vel: new THREE.Vector3(
                (Math.random() - 0.5) * 0.6,
                1.6 + Math.random() * 1.1,
                (Math.random() - 0.5) * 0.6,
              ),
              rotVel: new THREE.Vector3(1.5, 1.5, 1.5),
              life: 0,
              maxLife: 0.45,
              gravity: -1.4,
              drag: 1.5,
              bounce: 0,
              baseScale: 1.05,
              kind: 'smoke',
              ownedMat: fuseMat,
            });
          }

          if (b.fuse <= 0) {
            spawnExplosion(b.pos);
            // AoE blast damage & knockback
            for (let eIdx = enemies.length - 1; eIdx >= 0; eIdx--) {
              const e = enemies[eIdx];
              const d = e.pos.distanceTo(b.pos);
              if (d < 7.2) {
                e.hp -= Math.round(195 * (1 - d / 8.0));
                const away = e.pos.clone().sub(b.pos);
                away.y = 0;
                if (away.lengthSq() > 0.001) {
                  away.normalize();
                  e.pos.addScaledVector(away, (1 - d / 7.2) * 2.2);
                  resolveHorizontal(e.pos, 0.55);
                }
                if (e.hp <= 0) {
                  kills += 1;
                  score += e.variant === 'heavy' ? 180 : 120;
                  killTimer = 0.25;
                  spawnParticles(e.pos.clone().add(new THREE.Vector3(0, 1, 0)), '#ff4b3a', 12, 6);
                  dynamicGroup.remove(e.rig.group);
                  e.rig.dispose();
                  enemies.splice(eIdx, 1);
                }
              }
            }
            dynamicGroup.remove(b.mesh);
            bombMats.forEach((bm) => bm.dispose());
            tntBombs.splice(i, 1);
          }
        }

        // Mode-specific simulation
        if (mode === 'skirmish') {
          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            const toPlayer = new THREE.Vector3(playerPos.x - e.pos.x, 0, playerPos.z - e.pos.z);
            const dist = toPlayer.length() || 0.001;
            const dir = toPlayer.multiplyScalar(1 / dist);
            const perp = new THREE.Vector3(-dir.z * e.strafeDir, 0, dir.x * e.strafeDir);

            const move = new THREE.Vector3();
            if (dist > 7.5) move.add(dir);
            else if (dist < 4.5) move.addScaledVector(dir, -0.7);
            move.addScaledVector(perp, 0.55);
            if (move.lengthSq() > 0.01) move.normalize();

            e.pos.x += move.x * e.speed * dt;
            e.pos.z += move.z * e.speed * dt;
            resolveHorizontal(e.pos, 0.55);

            e.walkPhase += dt * e.speed * 3.1;
            e.rig.group.position.copy(e.pos);
            e.rig.group.rotation.y = Math.atan2(playerPos.x - e.pos.x, playerPos.z - e.pos.z);
            e.rig.leftLeg.rotation.x = Math.sin(e.walkPhase) * 0.45;
            e.rig.rightLeg.rotation.x = -Math.sin(e.walkPhase) * 0.45;

            e.fireTimer -= dt;
            if (e.fireTimer <= 0 && dist < 34) {
              e.fireTimer = e.variant === 'heavy' ? 1.55 : 1.9 + Math.random() * 0.8;
              soundEngine.playEnemyShot(dist);
              const start = e.pos.clone().add(new THREE.Vector3(0, 1.35, 0));
              const aim = playerPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.9, -0.25, (Math.random() - 0.5) * 0.9)).sub(start).normalize();
              const mesh = new THREE.Mesh(projGeo, enemyProjMat);
              mesh.position.copy(start);
              _projTarget.copy(start).add(aim);
              mesh.lookAt(_projTarget);
              dynamicGroup.add(mesh);
              projectiles.push({
                mesh,
                pos: start,
                vel: aim.multiplyScalar(22),
                life: 2.0,
                fromPlayer: false,
                damage: e.variant === 'heavy' ? 11 : 7,
              });
            }
          }

          if (enemies.length === 0) {
            if (wave >= MAX_WAVES) {
              finishGame(true);
            } else {
              waveTransitionTimer += dt;
              if (waveTransitionTimer >= 1.2) {
                waveTransitionTimer = 0;
                wave += 1;
                hp = Math.min(100, hp + 35);
                kitCharges = Math.min(tacticalKit.charges, kitCharges + 2);
                spawnWave(wave);
              }
            }
          }
        } else {
          // Target Range mode
          timeLeft = Math.max(0, timeLeft - dt);
          for (const t of targets) {
            t.mesh.position.x = t.basePos.x + Math.sin(elapsed * t.speed + t.phase) * t.amp;
            t.mesh.position.y = t.basePos.y + Math.sin(elapsed * 1.4 + t.phase) * 0.35;
          }
          if (timeLeft <= 0) {
            finishGame(score >= 300);
          }
        }

        // Update projectiles & hits
        for (let i = projectiles.length - 1; i >= 0; i--) {
          const p = projectiles[i];
          p.life -= dt;
          p.pos.addScaledVector(p.vel, dt);
          p.mesh.position.copy(p.pos);

          let remove = p.life <= 0 || p.pos.y <= 0;

          // Collide with arena cover
          if (!remove) {
            for (const c of colliders) {
              if (
                p.pos.x >= c.minX &&
                p.pos.x <= c.maxX &&
                p.pos.y >= c.minY &&
                p.pos.y <= c.maxY &&
                p.pos.z >= c.minZ &&
                p.pos.z <= c.maxZ
              ) {
                spawnParticles(p.pos, '#d9d9d9', 3, 2.5);
                remove = true;
                break;
              }
            }
          }

          if (!remove && p.fromPlayer) {
            if (mode === 'skirmish') {
              for (let eIdx = enemies.length - 1; eIdx >= 0; eIdx--) {
                const e = enemies[eIdx];
                const dx = p.pos.x - e.pos.x;
                const dz = p.pos.z - e.pos.z;
                if (dx * dx + dz * dz < 0.72 * 0.72 && p.pos.y >= 0 && p.pos.y <= 2.35) {
                  e.hp -= p.damage;
                  shotsHit += 1;
                  hitTimer = 0.14;
                  remove = true;
                  if (e.hp <= 0) {
                    kills += 1;
                    score += e.variant === 'heavy' ? 180 : 120;
                    killTimer = 0.25;
                    soundEngine.playHit(true);
                    spawnParticles(p.pos, '#ff453a', 10, 6);
                    dynamicGroup.remove(e.rig.group);
                    e.rig.dispose();
                    enemies.splice(eIdx, 1);
                  } else {
                    soundEngine.playHit(false);
                    spawnParticles(p.pos, '#ffd24d', 4, 3.5);
                  }
                  break;
                }
              }
            } else {
              for (const t of targets) {
                if (p.pos.distanceTo(t.mesh.position) < 0.92) {
                  shotsHit += 1;
                  score += 50;
                  kills += 1;
                  hitTimer = 0.14;
                  killTimer = 0.2;
                  soundEngine.playHit(true);
                  spawnParticles(t.mesh.position, '#ff594d', 8, 5);
                  // Respawn target at shifted offset
                  t.basePos.x = (Math.random() - 0.5) * 20;
                  t.basePos.y = 2.0 + Math.random() * 2.2;
                  remove = true;
                  break;
                }
              }
            }
          } else if (!remove && !p.fromPlayer) {
            if (p.pos.distanceTo(playerPos) < 0.95) {
              hp = Math.max(0, hp - p.damage);
              damageFlash = 0.55;
              remove = true;
              if (hp <= 0) {
                finishGame(false);
              }
            }
          }

          if (remove) {
            dynamicGroup.remove(p.mesh);
            projectiles.splice(i, 1);
          }
        }

        // Particles update (handles billowing smoke, bouncy embers, and voxel shrapnel)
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
            if (pt.kind === 'smoke') pt.vel.y *= Math.exp(-0.9 * dt);
          }
          pt.vel.y -= pt.gravity * dt;
          pt.mesh.position.addScaledVector(pt.vel, dt);
          pt.mesh.rotation.x += pt.rotVel.x * dt;
          pt.mesh.rotation.y += pt.rotVel.y * dt;
          pt.mesh.rotation.z += pt.rotVel.z * dt;

          if (pt.bounce > 0 && pt.mesh.position.y < 0.12) {
            pt.mesh.position.y = 0.12;
            pt.vel.y = Math.abs(pt.vel.y) * pt.bounce;
            pt.vel.x *= 0.72;
            pt.vel.z *= 0.72;
          }

          if (pt.kind === 'smoke') {
            // Puff expands as it billows upward, then shrinks gently while fading
            const swell = tNorm < 0.25 ? 0.65 + (tNorm / 0.25) * 0.9 : 1.55 + (tNorm - 0.25) * 0.55;
            pt.mesh.scale.setScalar(pt.baseScale * swell);
            if (pt.ownedMat) {
              pt.ownedMat.opacity = Math.max(0, 0.88 * (1 - tNorm * tNorm));
            }
          } else {
            const sc = Math.max(0.01, pt.baseScale * (1 - tNorm));
            pt.mesh.scale.setScalar(sc);
          }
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
        killTimer = Math.max(0, killTimer - dt);
        damageFlash = Math.max(0, damageFlash - dt * 1.8);
        bannerTimer = Math.max(0, bannerTimer - dt);
      }

      env.update(elapsed, camera, false);
      renderer.render(scene, camera);

      hudTimer += dt;
      if (hudTimer >= 0.08) {
        hudTimer = 0;
        const w = getCurrentWeapon();
        setHud({
          hp,
          maxHp: 100,
          ammo,
          magSize: w.magSize,
          reloading,
          kitCharges,
          score,
          kills,
          wave,
          enemiesLeft: enemies.length,
          timeLeft: Math.ceil(timeLeft),
          fps: fpsDisplay,
          hitFlash: hitTimer > 0,
          killFlash: killTimer > 0,
          damageFlash,
          paused: pausedRef.current,
          banner: bannerTimer > 0 ? banner : '',
        });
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
      window.removeEventListener('resize', onResize);
      document.exitPointerLock?.();
      rigDisposed = true;
      soundEngine.stopAk47Foley();
      if (ak47Rig) {
        vmPivot.remove(ak47Rig.root);
        ak47Rig.dispose();
        ak47Rig = null;
      }
      fpsSkinTex.dispose();
      muzzleFlashGeo.dispose();
      muzzleFlashMat.dispose();
      clearDynamicEntities();
      projGeo.dispose();
      playerProjMat.dispose();
      enemyProjMat.dispose();
      particleGeo.dispose();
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
      env.dispose();
      arena.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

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
    const maxR = Math.max(24, (40 * joyRect.width) / 112);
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
    setJoyKnob({ x: 0, y: 0, active: false });
  };

  const activeWeapon = primaryWeapon;
  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const ammoPct = hud.magSize > 0 ? Math.max(0, Math.min(100, (hud.ammo / hud.magSize) * 100)) : 0;
  const lowAmmo = !hud.reloading && hud.ammo <= Math.ceil(hud.magSize * 0.25);

  const touchRect = (id: 'joystick' | 'fire' | 'ads' | 'reload' | 'inspect' | 'jump' | 'kit') =>
    clampTouchControlToViewport(
      id,
      account.settings.touchHud[id],
      viewport.width,
      viewport.height,
    );

  return (
    <div className="game-touch-none relative h-full w-full overflow-hidden bg-[#1e1e1f] select-none">
      {/* Live 3D First-Person Arena */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Damage red vignette */}
      {hud.damageFlash > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            boxShadow: `inset 0 0 110px rgba(220, 38, 38, ${hud.damageFlash * 0.85})`,
          }}
        />
      )}

      {/* Center Crosshair */}
      {!hud.paused && !result && (
        <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
          <div
            className={`relative h-6 w-6 transition-transform duration-75 ${
              hud.killFlash ? 'scale-125' : hud.hitFlash ? 'scale-110' : 'scale-100'
            }`}
          >
            <span
              className={`absolute top-1/2 left-0 h-[2px] w-2 -translate-y-1/2 ${
                hud.killFlash ? 'bg-[#ff423d]' : hud.hitFlash ? 'bg-[#ffd24d]' : 'bg-white'
              } shadow-[0_1px_0_#000]`}
            />
            <span
              className={`absolute top-1/2 right-0 h-[2px] w-2 -translate-y-1/2 ${
                hud.killFlash ? 'bg-[#ff423d]' : hud.hitFlash ? 'bg-[#ffd24d]' : 'bg-white'
              } shadow-[0_1px_0_#000]`}
            />
            <span
              className={`absolute top-0 left-1/2 h-2 w-[2px] -translate-x-1/2 ${
                hud.killFlash ? 'bg-[#ff423d]' : hud.hitFlash ? 'bg-[#ffd24d]' : 'bg-white'
              } shadow-[0_1px_0_#000]`}
            />
            <span
              className={`absolute bottom-0 left-1/2 h-2 w-[2px] -translate-x-1/2 ${
                hud.killFlash ? 'bg-[#ff423d]' : hud.hitFlash ? 'bg-[#ffd24d]' : 'bg-white'
              } shadow-[0_1px_0_#000]`}
            />
          </div>
        </div>
      )}

      {/* Top-left HUD — Edge-docked slanted Ore UI counters (Pause button only on Android/tablet; Esc on Windows) */}
      <div className="pointer-events-none fixed top-0 left-0 z-20 flex items-stretch">
        {isTouchHud && (
          <button
            type="button"
            onClick={() => {
              pausedRef.current = !pausedRef.current;
              document.exitPointerLock?.();
              setHud((prev) => ({ ...prev, paused: pausedRef.current }));
              soundEngine.playClick();
            }}
            aria-label="Pause"
            className="ore-dock-btn ore-dock-stone ore-skew-left pointer-events-auto -ml-5 flex min-h-[44px] cursor-pointer items-center border-t-0 pl-8 pr-4 sm:min-h-[48px]"
          >
            <span className="ore-unskew-left flex items-center gap-1.5">
              <Pause className="h-4 w-4" />
              <span className="font-mc-ten text-xs uppercase sm:text-sm">Pause</span>
            </span>
          </button>
        )}

        <div
          className={`ore-dock-panel ore-skew-left flex min-h-[44px] items-center border-t-0 sm:min-h-[48px] ${
            isTouchHud ? '-ml-[3px] px-4 sm:px-5' : '-ml-5 pl-8 pr-5'
          }`}
        >
          <div className="ore-unskew-left flex items-center gap-3 text-xs sm:text-sm">
            {mode === 'skirmish' ? (
              <>
                <span className="font-mc-ten text-[#ffd24d]">W{hud.wave}/{MAX_WAVES}</span>
                <span className="font-mc-ten text-white tabular-nums">LEFT: {hud.enemiesLeft}</span>
              </>
            ) : (
              <span className="font-mc-ten text-[#ffd24d] tabular-nums">{hud.timeLeft}s</span>
            )}
            <span className="font-mc-ten text-[#8fe06a] tabular-nums">PTS: {hud.score}</span>
            {account.settings.showFps && (
              <span className="font-mc-ten text-[#cfd4dc] tabular-nums">{hud.fps} FPS</span>
            )}
          </div>
        </div>
      </div>

      {/* Top-right HP bar (compact on Android/tablet so it never crowds touch buttons) */}
      <div className="pointer-events-none fixed top-0 right-0 z-20">
        <div
          className={`ore-dock-panel ore-skew-right flex items-center border-t-0 border-r-0 ${
            isTouchHud
              ? '-mr-4 min-h-[32px] pl-3.5 pr-6'
              : '-mr-5 min-h-[46px] pl-5 pr-8 sm:min-h-[50px]'
          }`}
        >
          <div className={`ore-unskew-right ${isTouchHud ? 'w-24' : 'w-36 sm:w-48'}`}>
            <div
              className={`flex items-baseline justify-between gap-1.5 ${
                isTouchHud ? 'mb-0.5' : 'mb-1 gap-2'
              }`}
            >
              <span
                className={`font-mc-ten tracking-wider text-[#ff8a80] uppercase ${
                  isTouchHud ? 'text-[9px]' : 'text-[11px]'
                }`}
              >
                HP
              </span>
              <span
                className={`font-mc-ten leading-none text-white tabular-nums ${
                  isTouchHud ? 'text-[10px]' : 'text-xs sm:text-sm'
                }`}
              >
                {hud.hp}
                <span className={`text-[#9ea4ab] ${isTouchHud ? 'text-[8px]' : 'text-[10px]'}`}>
                  /{hud.maxHp}
                </span>
              </span>
            </div>
            <div
              className={`w-full border-[#1e1e1f] bg-[#1a1b1d] ${
                isTouchHud ? 'h-2 border' : 'h-3 border-2'
              }`}
            >
              <div
                className={`h-full transition-all duration-100 ${
                  hud.hp <= 30 ? 'bg-[#ff453a]' : 'bg-[#e0483e]'
                }`}
                style={{ width: `${hpPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Bottom-right Ammo Counter (compact on Android/tablet so it never overlaps controls) */}
      {!hud.paused && !result && (
        <div className="pointer-events-none fixed right-0 bottom-0 z-20">
          <div
            className={`ore-dock-panel ore-skew-right flex items-center border-r-0 border-b-0 ${
              isTouchHud
                ? '-mr-4 min-h-[36px] py-1 pl-3.5 pr-6'
                : '-mr-5 min-h-[54px] pl-5 pr-8 sm:min-h-[62px]'
            }`}
          >
            <div className="ore-unskew-right flex flex-col items-end">
              <div className={`flex items-center ${isTouchHud ? 'gap-2' : 'gap-3'}`}>
                <div
                  className={`flex items-center text-[#ffd24d] ${
                    isTouchHud ? 'gap-1 text-[10px]' : 'gap-1.5 text-[11px]'
                  }`}
                >
                  <BlockKitIcon3D
                    kitId={tacticalKit.id}
                    alt={tacticalKit.name}
                    className={`shrink-0 object-contain drop-shadow-[0_2px_3px_rgba(0,0,0,0.65)] ${
                      isTouchHud ? 'h-4 w-4' : 'h-6 w-6 sm:h-7 sm:w-7'
                    }`}
                  />
                  <span className="font-mc-ten tabular-nums">{hud.kitCharges}</span>
                  {!isTouchHud && (
                    <span className="font-mc-ten text-[9px] text-[#9ea4ab]">[B]</span>
                  )}
                </div>
                <div
                  className={`font-mc-ten leading-none tabular-nums ${
                    isTouchHud ? 'text-sm' : 'text-xl sm:text-2xl'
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
                          isTouchHud ? 'text-[10px]' : 'text-xs sm:text-sm'
                        }`}
                      >
                        /{hud.magSize}
                      </span>
                    </>
                  )}
                </div>
              </div>
              <div
                className={`flex items-center ${
                  isTouchHud ? 'mt-0.5 w-24 gap-1.5' : 'mt-1.5 w-36 gap-2 sm:w-44'
                }`}
              >
                <span
                  className={`font-mc-ten shrink-0 leading-none text-[#8fe06a] uppercase ${
                    isTouchHud ? 'text-[8px]' : 'text-[10px]'
                  }`}
                >
                  {activeWeapon.name}
                </span>
                <div
                  className={`flex-1 border border-[#1e1e1f] bg-[#1a1b1d] ${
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
        </div>
      )}

      {/* Wave/Mode Banner */}
      {hud.banner && !hud.paused && !result && (
        <div className="pointer-events-none fixed inset-x-0 top-16 z-20 flex justify-center">
          <div className="ore-panel px-5 py-2">
            <span className="font-mc-ten text-lg tracking-widest text-[#ffd24d] uppercase sm:text-2xl">
              {hud.banner}
            </span>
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
                style={{ left: r.left, top: r.top, width: r.width, height: r.height }}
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
                  inputRef.current.wantInspect = true;
                }}
                style={{ left: r.left, top: r.top, width: r.width, height: r.height }}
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
                style={{ left: r.left, top: r.top, width: r.width, height: r.height }}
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
                style={{ left: r.left, top: r.top, width: r.width, height: r.height }}
                aria-label="Use block kit"
                className="ore-btn-stone fixed z-20 flex cursor-pointer flex-col items-center justify-center"
              >
                <BlockKitIcon3D
                  kitId={tacticalKit.id}
                  alt={tacticalKit.name}
                  className="h-[48%] w-[48%] object-contain drop-shadow-[0_2px_3px_rgba(0,0,0,0.65)]"
                />
                <span className="font-mc-ten text-[10px] leading-none text-white tabular-nums">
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
                style={{ left: r.left, top: r.top, width: r.width, height: r.height }}
                className="ore-btn-stone font-mc-ten fixed z-20 flex cursor-pointer items-center justify-center text-[11px] uppercase"
              >
                Jump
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
                style={{ left: r.left, top: r.top, width: r.width, height: r.height }}
                aria-label="Aim down sights"
                className={`${
                  adsActive ? 'ore-btn-green' : 'ore-btn-stone'
                } fixed z-20 flex cursor-pointer items-center justify-center`}
              >
                <Focus className="h-[46%] w-[46%]" />
              </button>
            );
          })()}

          {/* Fire button */}
          {(() => {
            const r = touchRect('fire');
            return (
              <button
                type="button"
                onPointerDown={() => {
                  soundEngine.unlock();
                  inputRef.current.firing = true;
                }}
                onPointerUp={() => {
                  inputRef.current.firing = false;
                }}
                onPointerCancel={() => {
                  inputRef.current.firing = false;
                }}
                onPointerLeave={() => {
                  inputRef.current.firing = false;
                }}
                style={{ left: r.left, top: r.top, width: r.width, height: r.height }}
                aria-label="Fire"
                className="ore-btn-green fixed z-20 flex cursor-pointer items-center justify-center"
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
            <h2 className="font-mc-ten text-2xl tracking-wider text-white uppercase">Paused</h2>
            <p className="font-mc-ten mt-2 text-xs text-[#cfd4dc]">
              WASD Move · Mouse/Drag Aim · RMB ADS · B Kit · R Reload · F Inspect
            </p>
            <div className="mt-4 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  pausedRef.current = false;
                  setHud((prev) => ({ ...prev, paused: false }));
                  soundEngine.playClick();
                }}
                className="ore-btn-green font-mc-ten flex min-h-[46px] cursor-pointer items-center justify-center gap-2 text-base uppercase"
              >
                <Play className="h-4 w-4 fill-current" />
                Resume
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
                  {mode === 'skirmish' ? 'Elims' : 'Hits'}
                </div>
                <div className="font-mc-ten text-lg text-white tabular-nums">{result.kills}</div>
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
