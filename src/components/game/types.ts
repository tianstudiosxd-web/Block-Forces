import type * as THREE from 'three';
import type {
  GameModeId,
  GameResult,
  GameSettings,
  PlayerAccount,
  PrimaryWeaponId,
} from '../../types/blockForce';
import type { ArenaCollider, EnemyBotRig } from '../../lib/world/blockForceScene';

export interface BlockForceGameProps {
  mode: GameModeId;
  account: PlayerAccount;
  onFinishMatch: (result: Omit<GameResult, 'leveledUp' | 'newLevel'>) => GameResult;
  onUpdateSettings?: (settings: GameSettings) => void;
  onExitMenu: () => void;
}

export interface HudState {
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

export type BotAIState =
  | 'engage'
  | 'take_cover'
  | 'cover_hide'
  | 'cover_peek'
  | 'flank'
  | 'patrol'
  | 'alert_turn';

export interface EnemyEntity {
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

export interface TargetEntity {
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

export interface Projectile {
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

export interface TntBomb {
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

export interface Particle {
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

export interface BlastEffect {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
}

export interface BulletHole {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

export const MAX_WAVES = 3;
export const RANGE_DURATION = 60;
export const PLAYER_RADIUS = 0.48;
export const PLAYER_HEIGHT = 1.72;
export const CROUCH_HEIGHT = 1.2;
export const MEDKIT_START_CHARGES = 2;
export const MEDKIT_MAX_CHARGES = 3;
export const MEDKIT_HEAL_AMOUNT = 45;
export const MEDKIT_COOLDOWN = 0.85;
export const DEFAULT_GAME_FOV = 65;
