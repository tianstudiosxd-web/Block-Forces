export type PrimaryWeaponId = 'ak47' | 'awp' | 'm870';
export type TacticalKitId =
  | 'oak_planks'
  | 'cobblestone'
  | 'obsidian'
  | 'tnt_charge'
  | 'frag_grenade'
  | 'flashbang';
export type ArenaMapId = 'emerald_island' | 'cargo_depot';

export type ArmorVestId = 'none' | 'ala_spc' | 'emr_6b45' | 'lbt_6094';
export type ArmorHelmetId = 'none' | 'cap_black' | 'ocf_gpnvg18' | 'maska1_killa';

export interface ArmorVestStats {
  defense: number;         // 0 - 100 rating
  damageReduction: number; // 0.0 - 0.45 fraction
  durability: number;      // 0 - 100 armor integrity
  mobility: number;        // 0 - 100 agility/speed %
  blastResist: number;     // 0 - 100 explosive resistance %
  special: string;         // tactical perk/description
}

export interface ArmorHelmetStats {
  headProtection: number;  // 0 - 100 headshot defense score
  headReduction: number;   // 0.0 - 0.65 headshot damage reduction fraction
  ricochet: number;        // 0 - 100 deflection/ricochet rating %
  mobility: number;        // 0 - 100 agility %
  special: string;         // helmet perk/description
}

export type SkinId =
  | 'zack'
  | 'terrorist'
  | 'sunchi'
  | 'rayga'
  | 'counter_terrorist'
  | 'bolt';

export type HeadgearId =
  | 'none'
  | 'iron_helmet'
  | 'diamond_visor'
  | 'netherite_crown'
  | 'tactical_goggles';

export type WeaponFinishId = 'classic' | 'iron' | 'gold' | 'diamond' | 'emerald';

export type GameModeId = 'skirmish' | 'target_range' | 'duel';

export type GraphicsQuality = 'performance' | 'balanced' | 'fancy';

export interface LoadoutConfig {
  primary: PrimaryWeaponId;
  tactical: TacticalKitId;
  armor: ArmorVestId;
  helmet: ArmorHelmetId;
}

export interface WardrobeConfig {
  skin: SkinId;
  headgear: HeadgearId;
  weaponFinish: WeaponFinishId;
}

export interface MailReward {
  coins?: number;
  xp?: number;
}

export interface MailItem {
  id: string;
  sender: string;
  subject: string;
  body: string;
  date: string;
  read: boolean;
  claimed: boolean;
  reward?: MailReward;
}

export type TouchHudControlId =
  | 'joystick'
  | 'fire'
  | 'ads'
  | 'reload'
  | 'inspect'
  | 'jump'
  | 'crouch'
  | 'medkit'
  | 'kit';

export interface TouchHudButtonConfig {
  /** Normalized center X position (0..1) inside viewport */
  x: number;
  /** Normalized center Y position (0..1) inside viewport */
  y: number;
  /** Scale multiplier (0.65..1.55) */
  scale: number;
  /** Opacity multiplier (0.20..1.00) */
  opacity?: number;
}

export type TouchHudLayout = Record<TouchHudControlId, TouchHudButtonConfig>;

export type CameraViewMode = 'fps' | 'tpp' | 'front';

export interface GameSettings {
  settingsVersion?: number;
  masterVolume: number; // 0..1
  sfxEnabled: boolean;
  sensitivity: number; // 0.4..2.0
  autoFire: boolean;
  invertY: boolean;
  graphics: GraphicsQuality;
  showFps: boolean;
  showKeybindGuide: boolean;
  cameraMode: CameraViewMode;
  selectedMap?: ArenaMapId;
  touchHud: TouchHudLayout;
}

export interface PlayerAccount {
  username?: string;
  name: string;
  idNumber: string; // 8-digit string e.g. "48291034"
  createdAt: number;
  level: number;
  xp: number;
  coins: number;
  kills: number;
  wins: number;
  matches: number;
  bestRangeScore: number;
  loadout: LoadoutConfig;
  wardrobe: WardrobeConfig;
  mails: MailItem[];
  settings: GameSettings;
}

export interface WeaponSpec {
  id: PrimaryWeaponId;
  name: string;
  slot: 'primary';
  damage: number;
  fireRate: number; // shots per second
  magSize: number;
  reloadSec: number;
  emptyReloadSec: number;
  pellets: number;
  spread: number; // base hipfire spread
  adsSpreadMult: number; // spread multiplier during ADS/scope
  sprayHeatPerShot: number; // bloom heat added per continuous shot (0..1)
  maxSpraySpread: number; // additional spread at max sustained spray heat
  sprayRecoveryRate: number; // heat decay per second after releasing fire
  recoilVertical: number; // upward camera kick per shot (radians)
  recoilHorizontal: number; // side weave/sway magnitude per shot (radians)
  recoilMaxClimb: number; // max vertical camera recoil climb (radians)
  recoilRecoveryRate: number; // camera recoil return speed
  adsRecoilMult: number; // recoil multiplier during ADS/scope
  recoilKickback: number; // viewmodel Z kickback impulse
  range: number;
  speed: number;
  color: string;
  accent: string;
  role: string;
}

export interface TacticalKitSpec {
  id: TacticalKitId;
  name: string;
  charges: number;
  hp: number;
  blockColor: string;
  accent: string;
  explosive?: boolean;
  kitKind?: 'block' | 'tnt' | 'frag' | 'flash';
  description?: string;
  role: string;
}

export interface ArenaMapSpec {
  id: ArenaMapId;
  name: string;
  subtitle: string;
  detail: string;
  accent: string;
}

export interface SkinSpec {
  id: SkinId;
  name: string;
  textureUrl: string;
  skin: string;
  hair: string;
  shirt: string;
  armor: string;
  pants: string;
  boots: string;
  accent: string;
}

export interface HeadgearSpec {
  id: HeadgearId;
  name: string;
  color: string;
  accent: string;
}

export interface WeaponFinishSpec {
  id: WeaponFinishId;
  name: string;
  metal: string;
  trim: string;
  roughness: number;
  metalness: number;
}

export interface GameResult {
  mode: 'skirmish' | 'target_range' | 'duel';
  victory: boolean;
  score: number;
  kills: number;
  wave: number;
  accuracy: number;
  xpEarned: number;
  coinsEarned: number;
  leveledUp: boolean;
  newLevel: number;
}

export interface PublicPlayerSummary {
  idNumber: string;
  name: string;
  level: number;
  wardrobe: WardrobeConfig;
  primaryWeapon: PrimaryWeaponId;
  armor?: ArmorVestId;
  helmet?: ArmorHelmetId;
  teamCode: string;
  online: boolean;
  inMatch?: boolean;
}

export interface FriendRequestItem {
  id: string;
  fromIdNumber: string;
  fromName: string;
  fromLevel: number;
  fromWardrobe: WardrobeConfig;
  fromPrimaryWeapon: PrimaryWeaponId;
  toIdNumber: string;
  toName: string;
  createdAt: number;
}

export interface LobbyInviteItem {
  id: string;
  fromIdNumber: string;
  fromName: string;
  fromLevel: number;
  teamCode: string;
  createdAt: number;
}

export interface LobbyMember {
  idNumber: string;
  name: string;
  level: number;
  wardrobe: WardrobeConfig;
  primaryWeapon: PrimaryWeaponId;
  armor?: ArmorVestId;
  helmet?: ArmorHelmetId;
  isHost: boolean;
  online: boolean;
}

export interface TeamLobbyState {
  teamCode: string;
  hostIdNumber: string;
  members: LobbyMember[];
}

export interface DuelPlayerSnapshot {
  idNumber: string;
  name: string;
  level: number;
  wardrobe: WardrobeConfig;
  primaryWeapon: PrimaryWeaponId;
  armor?: ArmorVestId;
  helmet?: ArmorHelmetId;
  slot: 0 | 1;
  hp: number;
  maxHp: number;
  alive: boolean;
  kills: number;
  deaths: number;
  roundWins: number;
}

export interface DuelRoomSnapshot {
  roomId: string;
  phase: 'countdown' | 'fighting' | 'round_end' | 'match_end';
  round: number;
  maxRounds: number;
  winsNeeded: number;
  countdownSec: number;
  roundWinnerId: string | null;
  matchWinnerId: string | null;
  players: [DuelPlayerSnapshot, DuelPlayerSnapshot];
}

export interface DuelTransformPacket {
  roomId: string;
  idNumber: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouch: boolean;
  aiming: boolean;
  walkSpeed: number;
  weaponId: PrimaryWeaponId;
}

