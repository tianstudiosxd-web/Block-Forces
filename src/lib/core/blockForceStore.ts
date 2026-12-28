import type {
  ArenaMapId,
  ArenaMapSpec,
  GameResult,
  GameSettings,
  HeadgearId,
  HeadgearSpec,
  LoadoutConfig,
  MailItem,
  PlayerAccount,
  PrimaryWeaponId,
  SkinId,
  SkinSpec,
  TacticalKitId,
  TacticalKitSpec,
  WardrobeConfig,
  WeaponFinishId,
  WeaponFinishSpec,
  WeaponSpec,
} from '../../types/blockForce';
import {
  cloneDefaultTouchHudLayout,
  sanitizeTouchHudLayout,
} from './touchHud';
import { ARMOR_HELMETS, ARMOR_VESTS } from '../models/armorModel';

const ACCOUNT_STORAGE_KEY = 'blockforce_account_v1';

export const PRIMARY_WEAPONS: WeaponSpec[] = [
  {
    id: 'ak47',
    name: 'AK-47',
    slot: 'primary',
    damage: 34,
    fireRate: 9.2,
    magSize: 30,
    reloadSec: 2.4,
    emptyReloadSec: 3.05,
    pellets: 1,
    spread: 0.019,
    adsSpreadMult: 0.36,
    sprayHeatPerShot: 0.155,
    maxSpraySpread: 0.125,
    sprayRecoveryRate: 1.65,
    spraySpreadRamp: 1.55,
    sprayRecoilRamp: 1.0,
    recoilVertical: 0.014,
    recoilHorizontal: 0.0085,
    recoilMaxClimb: 0.42,
    recoilRecoveryRate: 6.4,
    adsRecoilMult: 0.68,
    recoilKickback: 0.042,
    effectiveRange: 40,
    range: 85,
    minDamageMult: 0.52,
    speed: 130,
    color: '#3f3d3b',
    accent: '#8a5233',
    role: 'Assault Rifle',
  },
  {
    id: 'awp',
    name: 'AWP',
    slot: 'primary',
    damage: 115,
    fireRate: 0.72,
    magSize: 5,
    reloadSec: 3.0,
    emptyReloadSec: 3.72,
    pellets: 1,
    spread: 0.135,
    adsSpreadMult: 0.008,
    sprayHeatPerShot: 0.28,
    maxSpraySpread: 0.16,
    sprayRecoveryRate: 2.0,
    spraySpreadRamp: 1.1,
    sprayRecoilRamp: 0.75,
    recoilVertical: 0.044,
    recoilHorizontal: 0.005,
    recoilMaxClimb: 0.24,
    recoilRecoveryRate: 4.2,
    adsRecoilMult: 0.55,
    recoilKickback: 0.088,
    effectiveRange: 120,
    range: 220,
    minDamageMult: 0.85,
    speed: 240,
    color: '#46523a',
    accent: '#232629',
    role: 'Bolt-Action Sniper',
  },
  {
    id: 'm870',
    name: 'M870',
    slot: 'primary',
    damage: 15,
    fireRate: 1.25,
    magSize: 8,
    reloadSec: 2.3,
    emptyReloadSec: 2.7,
    pellets: 12,
    spread: 0.088,
    adsSpreadMult: 0.54,
    sprayHeatPerShot: 0.22,
    maxSpraySpread: 0.185,
    sprayRecoveryRate: 2.1,
    spraySpreadRamp: 1.25,
    sprayRecoilRamp: 0.85,
    recoilVertical: 0.056,
    recoilHorizontal: 0.01,
    recoilMaxClimb: 0.34,
    recoilRecoveryRate: 4.8,
    adsRecoilMult: 0.7,
    recoilKickback: 0.098,
    effectiveRange: 10,
    range: 28,
    minDamageMult: 0.25,
    speed: 145,
    color: '#2e3136',
    accent: '#6e4228',
    role: 'Pump-Action Shotgun',
  },
];

export const TACTICAL_KITS: TacticalKitSpec[] = [
  {
    id: 'oak_planks',
    name: 'Oak Barricade',
    charges: 6,
    hp: 65,
    blockColor: '#b8945f',
    accent: '#8a683a',
    role: 'Fast Cover',
  },
  {
    id: 'cobblestone',
    name: 'Cobble Wall',
    charges: 5,
    hp: 110,
    blockColor: '#7f7f7f',
    accent: '#595959',
    role: 'Sturdy Cover',
  },
  {
    id: 'obsidian',
    name: 'Obsidian Block',
    charges: 3,
    hp: 240,
    blockColor: '#251a38',
    accent: '#5f428f',
    role: 'Heavy Shield',
  },
  {
    id: 'tnt_charge',
    name: 'TNT Charge',
    charges: 3,
    hp: 1,
    blockColor: '#d43c2c',
    accent: '#f5efe6',
    explosive: true,
    kitKind: 'tnt',
    description: 'Throws a primed explosive TNT block',
    role: 'Blast Damage',
  },
  {
    id: 'frag_grenade',
    name: 'Frag Grenade',
    charges: 3,
    hp: 1,
    blockColor: '#4c5f42',
    accent: '#d4a63f',
    explosive: true,
    kitKind: 'frag',
    description: 'Throws a bouncing HE grenade with lethal shrapnel blast',
    role: 'HE Fragmentation',
  },
  {
    id: 'flashbang',
    name: 'Flashbang',
    charges: 3,
    hp: 1,
    blockColor: '#9ea6b0',
    accent: '#38bdf8',
    explosive: true,
    kitKind: 'flash',
    description: 'Blinds and stuns nearby bots with a concussive flash',
    role: 'Tactical Stun',
  },
];

export const ARENA_MAPS: ArenaMapSpec[] = [
  {
    id: 'flat_world',
    name: 'Flat World',
    subtitle: 'Custom Ocean Island',
    detail: 'Flat grass island in the open sea with pro-builder spruce pines, natural boulders, and training range.',
    accent: '#63c241',
  },
];

export function getArenaMapSpec(id?: ArenaMapId | null): ArenaMapSpec {
  return ARENA_MAPS.find((m) => m.id === id) || ARENA_MAPS[0];
}

export const SKINS: SkinSpec[] = [
  {
    id: 'zack',
    name: 'Zack',
    textureUrl: '/assets/aistudio/Zack_f3808760.png',
    skin: '#f2c1a0',
    hair: '#4f301e',
    shirt: '#1f3f52',
    armor: '#262b2d',
    pants: '#3b2c1e',
    boots: '#241b13',
    accent: '#3b8fb8',
  },
  {
    id: 'terrorist',
    name: 'Terrorist',
    textureUrl: '/assets/aistudio/Terrorist_641ca3e5.png',
    skin: '#e0b898',
    hair: '#453b2c',
    shirt: '#7a6850',
    armor: '#2b471f',
    pants: '#2e2b26',
    boots: '#1e1c1a',
    accent: '#598c35',
  },
  {
    id: 'sunchi',
    name: 'Sunchi',
    textureUrl: '/assets/aistudio/Sunchi_237db007.png',
    skin: '#d9a07e',
    hair: '#241914',
    shirt: '#a82b2b',
    armor: '#242326',
    pants: '#456b7d',
    boots: '#1c1c1f',
    accent: '#4a8599',
  },
  {
    id: 'rayga',
    name: 'Rayga',
    textureUrl: '/assets/aistudio/Rayga_9232c5bb.png',
    skin: '#d9a07e',
    hair: '#2b1515',
    shirt: '#2a2c30',
    armor: '#363b40',
    pants: '#264452',
    boots: '#1b1c1f',
    accent: '#a32828',
  },
  {
    id: 'counter_terrorist',
    name: 'Counter Terrorist',
    textureUrl: '/assets/aistudio/Counter_Terrorist_8d9cba55.png',
    skin: '#cfa082',
    hair: '#222225',
    shirt: '#2b1c1e',
    armor: '#26282b',
    pants: '#1c1b1f',
    boots: '#151518',
    accent: '#78262b',
  },
  {
    id: 'bolt',
    name: 'Bolt',
    textureUrl: '/assets/aistudio/Bolt_c507e365.png',
    skin: '#f2be9d',
    hair: '#6b422a',
    shirt: '#e8eef2',
    armor: '#21272e',
    pants: '#252a30',
    boots: '#1c2024',
    accent: '#6be0f0',
  },
];

export const HEADGEAR: HeadgearSpec[] = [
  { id: 'none', name: 'No Helmet', color: 'transparent', accent: 'transparent' },
  { id: 'iron_helmet', name: 'Iron Helm', color: '#bfc4c9', accent: '#757a80' },
  { id: 'diamond_visor', name: 'Diamond Visor', color: '#39d2da', accent: '#1d7580' },
  { id: 'netherite_crown', name: 'Netherite Helm', color: '#42393e', accent: '#ffb74d' },
  { id: 'tactical_goggles', name: 'Block Goggles', color: '#323638', accent: '#63c241' },
];

export const WEAPON_FINISHES: WeaponFinishSpec[] = [
  { id: 'classic', name: 'Classic', metal: '#5b6168', trim: '#785a3a', roughness: 0.62, metalness: 0.3 },
  { id: 'iron', name: 'Iron', metal: '#ced4da', trim: '#6d737a', roughness: 0.38, metalness: 0.72 },
  { id: 'gold', name: 'Gold', metal: '#f2c144', trim: '#9e6b1d', roughness: 0.28, metalness: 0.85 },
  { id: 'diamond', name: 'Diamond', metal: '#4adede', trim: '#1d7585', roughness: 0.24, metalness: 0.78 },
  { id: 'emerald', name: 'Emerald', metal: '#4fd66a', trim: '#1f6b2e', roughness: 0.26, metalness: 0.76 },
];

export function getWeaponSpec(id: PrimaryWeaponId): WeaponSpec {
  return PRIMARY_WEAPONS.find((w) => w.id === id) || PRIMARY_WEAPONS[0];
}

export function computeWeaponRangeFalloff(weapon: WeaponSpec, dist: number): number {
  if (dist <= weapon.effectiveRange) return 1;
  if (dist >= weapon.range) return weapon.minDamageMult;
  const span = Math.max(0.01, weapon.range - weapon.effectiveRange);
  const t = (dist - weapon.effectiveRange) / span;
  return 1 - t * (1 - weapon.minDamageMult);
}

// Per-shot FPS recoil patterns: [pitchDeltaRad (+up), yawDeltaRad (0 = straight vertical, no directional bias)]
export const WEAPON_RECOIL_PATTERNS: Record<PrimaryWeaponId, ReadonlyArray<readonly [number, number]>> = {
  ak47: [
    [0.017, 0], [0.02, 0], [0.022, 0], [0.021, 0], [0.019, 0],
    [0.017, 0], [0.015, 0], [0.013, 0], [0.012, 0], [0.011, 0],
    [0.01, 0], [0.009, 0], [0.009, 0], [0.008, 0], [0.008, 0],
    [0.009, 0], [0.009, 0], [0.01, 0], [0.01, 0], [0.011, 0],
    [0.011, 0], [0.012, 0], [0.012, 0], [0.013, 0], [0.013, 0],
    [0.014, 0], [0.014, 0], [0.015, 0], [0.015, 0], [0.016, 0],
  ],
  awp: [
    [0.068, 0], [0.072, 0], [0.076, 0], [0.08, 0], [0.085, 0],
  ],
  m870: [
    [0.07, 0], [0.074, 0], [0.078, 0], [0.082, 0],
    [0.085, 0], [0.088, 0], [0.09, 0], [0.092, 0],
  ],
};

export function getRecoilPatternStep(id: PrimaryWeaponId, shotIndexZeroBased: number): readonly [number, number] {
  const pat = WEAPON_RECOIL_PATTERNS[id];
  return pat[Math.min(pat.length - 1, Math.max(0, shotIndexZeroBased))];
}

export function getTacticalSpec(id: TacticalKitId): TacticalKitSpec {
  return TACTICAL_KITS.find((t) => t.id === id) || TACTICAL_KITS[0];
}

export function getSkinSpec(id: SkinId): SkinSpec {
  return SKINS.find((s) => s.id === id) || SKINS[0];
}

export function getHeadgearSpec(id: HeadgearId): HeadgearSpec {
  return HEADGEAR.find((h) => h.id === id) || HEADGEAR[0];
}

export function getWeaponFinishSpec(id: WeaponFinishId): WeaponFinishSpec {
  return WEAPON_FINISHES.find((f) => f.id === id) || WEAPON_FINISHES[0];
}

export function xpRequiredForLevel(level: number): number {
  return 100 + (level - 1) * 65;
}

export function generatePlayerId(): string {
  // 8-digit player identity ID number
  const first = Math.floor(1 + Math.random() * 8);
  const rest = Math.floor(Math.random() * 10000000)
    .toString()
    .padStart(7, '0');
  return `${first}${rest}`;
}

export function randomGuestName(): string {
  const prefixes = ['Block', 'Craft', 'Iron', 'Ender', 'Red', 'Stone', 'Sky', 'Nether'];
  const suffixes = ['Hunter', 'Guard', 'Fox', 'Scout', 'Rider', 'Forge', 'Wolf', 'Core'];
  const p = prefixes[Math.floor(Math.random() * prefixes.length)];
  const s = suffixes[Math.floor(Math.random() * suffixes.length)];
  const n = Math.floor(10 + Math.random() * 89);
  return `${p}${s}${n}`;
}

export function createDefaultSettings(): GameSettings {
  return {
    settingsVersion: 2,
    masterVolume: 0.7,
    sfxEnabled: true,
    sensitivity: 1.0,
    autoFire: false,
    invertY: false,
    graphics: 'balanced',
    showFps: false,
    showKeybindGuide: true,
    cameraMode: 'fps',
    selectedMap: 'flat_world',
    touchHud: cloneDefaultTouchHudLayout(),
  };
}

export function createDefaultLoadout(): LoadoutConfig {
  return {
    primary: 'ak47',
    tactical: 'cobblestone',
    armor: 'ala_spc',
    helmet: 'ocf_gpnvg18',
  };
}

export function createDefaultWardrobe(): WardrobeConfig {
  return {
    skin: 'zack',
    headgear: 'none',
    weaponFinish: 'classic',
  };
}

export function createInitialMails(playerName: string, idNumber: string): MailItem[] {
  const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return [
    {
      id: 'mail_welcome',
      sender: 'Block Force',
      subject: 'Welcome to Block Force!',
      body: `Hello ${playerName}! Your Block Force account is ready with ID #${idNumber}. Claim this welcome supply crate to gear up for Skirmish vs Bots & Target Range training!`,
      date: today,
      read: false,
      claimed: false,
      reward: { coins: 500, xp: 60 },
    },
    {
      id: 'mail_dev_note',
      sender: 'System',
      subject: 'Account Info',
      body: 'Use your username and password to sign back in on any device and keep your loadout, wardrobe, and bot match progress.',
      date: today,
      read: false,
      claimed: true,
    },
    {
      id: 'mail_starter_kit',
      sender: 'Armory Team',
      subject: 'Starter Training Bonus',
      body: 'Try Target Range or Skirmish vs Bots from the PLAY menu! Every bot match grants XP toward your account level and coins for future armory drops.',
      date: today,
      read: false,
      claimed: false,
      reward: { coins: 250, xp: 40 },
    },
  ];
}

export function createGuestAccount(rawName: string): PlayerAccount {
  const cleanName = sanitizePlayerName(rawName) || randomGuestName();
  const idNumber = generatePlayerId();
  const account: PlayerAccount = {
    name: cleanName,
    idNumber,
    createdAt: Date.now(),
    level: 1,
    xp: 0,
    coins: 300,
    kills: 0,
    wins: 0,
    matches: 0,
    bestRangeScore: 0,
    loadout: createDefaultLoadout(),
    wardrobe: createDefaultWardrobe(),
    mails: createInitialMails(cleanName, idNumber),
    settings: createDefaultSettings(),
  };
  saveAccount(account);
  return account;
}

export function sanitizePlayerName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 18);
}

export function loadAccount(): PlayerAccount | null {
  try {
    const raw = window.localStorage.getItem(ACCOUNT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlayerAccount>;
    if (!parsed || typeof parsed.name !== 'string' || typeof parsed.idNumber !== 'string') {
      return null;
    }
    return {
      username: typeof parsed.username === 'string' ? sanitizePlayerName(parsed.username) : sanitizePlayerName(parsed.name) || 'Player',
      name: sanitizePlayerName(parsed.name) || 'Player',
      idNumber: parsed.idNumber,
      createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
      level: typeof parsed.level === 'number' && parsed.level >= 1 ? parsed.level : 1,
      xp: typeof parsed.xp === 'number' && parsed.xp >= 0 ? parsed.xp : 0,
      coins: typeof parsed.coins === 'number' && parsed.coins >= 0 ? parsed.coins : 0,
      kills: typeof parsed.kills === 'number' ? parsed.kills : 0,
      wins: typeof parsed.wins === 'number' ? parsed.wins : 0,
      matches: typeof parsed.matches === 'number' ? parsed.matches : 0,
      bestRangeScore: typeof parsed.bestRangeScore === 'number' ? parsed.bestRangeScore : 0,
      loadout: {
        primary:
          parsed.loadout?.primary &&
          PRIMARY_WEAPONS.some((w) => w.id === parsed.loadout?.primary)
            ? parsed.loadout.primary
            : 'ak47',
        tactical:
          parsed.loadout?.tactical &&
          TACTICAL_KITS.some((k) => k.id === parsed.loadout?.tactical)
            ? parsed.loadout.tactical
            : createDefaultLoadout().tactical,
        armor:
          parsed.loadout?.armor &&
          ARMOR_VESTS.some((v) => v.id === parsed.loadout?.armor)
            ? parsed.loadout.armor
            : createDefaultLoadout().armor,
        helmet: (() => {
          const rawHelmet = parsed.loadout?.helmet as string | undefined;
          if (rawHelmet && ARMOR_HELMETS.some((h) => h.id === rawHelmet)) {
            return rawHelmet as LoadoutConfig['helmet'];
          }
          if (rawHelmet === 'ca_chops') return 'cap_black';
          if (rawHelmet === 'lshz_2dtm_v1') return 'ocf_gpnvg18';
          if (rawHelmet === 'mch_fc') return 'maska1_killa';
          return createDefaultLoadout().helmet;
        })(),
      },
      wardrobe: {
        skin:
          parsed.wardrobe?.skin && SKINS.some((s) => s.id === parsed.wardrobe?.skin)
            ? parsed.wardrobe.skin
            : createDefaultWardrobe().skin,
        headgear: 'none',
        weaponFinish:
          parsed.wardrobe?.weaponFinish &&
          WEAPON_FINISHES.some((f) => f.id === parsed.wardrobe?.weaponFinish)
            ? parsed.wardrobe.weaponFinish
            : createDefaultWardrobe().weaponFinish,
      },
      mails: Array.isArray(parsed.mails) ? parsed.mails : [],
      settings: (() => {
        const { fov: _legacyFov, ...restSettings } = (parsed.settings ?? {}) as Partial<GameSettings> & {
          fov?: unknown;
        };
        void _legacyFov;
        return {
          ...createDefaultSettings(),
          ...restSettings,
          settingsVersion: 2,
          cameraMode:
            (parsed.settings?.settingsVersion ?? 1) >= 2 &&
            (parsed.settings?.cameraMode === 'tpp' || parsed.settings?.cameraMode === 'front')
              ? parsed.settings.cameraMode
              : 'fps',
          selectedMap:
            parsed.settings?.selectedMap &&
            ARENA_MAPS.some((m) => m.id === parsed.settings?.selectedMap)
              ? parsed.settings.selectedMap
              : 'flat_world',
          touchHud: sanitizeTouchHudLayout(parsed.settings?.touchHud),
        };
      })(),
    };
  } catch {
    return null;
  }
}

export function saveAccount(account: PlayerAccount): void {
  try {
    window.localStorage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify(account));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearAccount(): void {
  try {
    window.localStorage.removeItem(ACCOUNT_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function addXpAndCoins(
  account: PlayerAccount,
  xpGain: number,
  coinsGain: number,
): { account: PlayerAccount; leveledUp: boolean } {
  let level = account.level;
  let xp = account.xp + Math.max(0, Math.round(xpGain));
  let leveledUp = false;
  while (xp >= xpRequiredForLevel(level)) {
    xp -= xpRequiredForLevel(level);
    level += 1;
    leveledUp = true;
  }
  return {
    account: {
      ...account,
      level,
      xp,
      coins: account.coins + Math.max(0, Math.round(coinsGain)),
    },
    leveledUp,
  };
}

export function applyMatchResult(
  account: PlayerAccount,
  result: Omit<GameResult, 'leveledUp' | 'newLevel'>,
): { account: PlayerAccount; fullResult: GameResult } {
  if (result.mode === 'target_range') {
    return {
      account,
      fullResult: {
        ...result,
        score: 0,
        xpEarned: 0,
        coinsEarned: 0,
        leveledUp: false,
        newLevel: account.level,
      },
    };
  }
  const { account: progressed, leveledUp } = addXpAndCoins(
    account,
    result.xpEarned,
    result.coinsEarned,
  );
  const updated: PlayerAccount = {
    ...progressed,
    matches: progressed.matches + 1,
    kills: progressed.kills + result.kills,
    wins: progressed.wins + (result.victory ? 1 : 0),
  };
  saveAccount(updated);
  return {
    account: updated,
    fullResult: {
      ...result,
      leveledUp,
      newLevel: updated.level,
    },
  };
}
