import type {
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
} from '../types/blockForce';
import {
  cloneDefaultTouchHudLayout,
  sanitizeTouchHudLayout,
} from './touchHud';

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
    spread: 0.016,
    adsSpreadMult: 0.32,
    sprayHeatPerShot: 0.145,
    maxSpraySpread: 0.082,
    sprayRecoveryRate: 2.15,
    recoilVertical: 0.015,
    recoilHorizontal: 0.0085,
    recoilMaxClimb: 0.24,
    recoilRecoveryRate: 9.8,
    adsRecoilMult: 0.65,
    recoilKickback: 0.045,
    range: 110,
    speed: 130,
    color: '#3f3d3b',
    accent: '#8a5233',
    role: 'Assault Rifle',
  },
  {
    id: 'awp',
    name: 'AI AWP',
    slot: 'primary',
    damage: 115,
    fireRate: 0.72,
    magSize: 5,
    reloadSec: 3.0,
    emptyReloadSec: 3.72,
    pellets: 1,
    spread: 0.042,
    adsSpreadMult: 0.04,
    sprayHeatPerShot: 0.25,
    maxSpraySpread: 0.055,
    sprayRecoveryRate: 2.8,
    recoilVertical: 0.052,
    recoilHorizontal: 0.006,
    recoilMaxClimb: 0.16,
    recoilRecoveryRate: 5.5,
    adsRecoilMult: 0.52,
    recoilKickback: 0.095,
    range: 220,
    speed: 240,
    color: '#46523a',
    accent: '#232629',
    role: 'Bolt-Action Sniper',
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
    role: 'Blast Damage',
  },
];

export const SKINS: SkinSpec[] = [
  {
    id: 'steve_forge',
    name: 'Forge Operator',
    skin: '#c68f68',
    hair: '#4a2f1d',
    shirt: '#2a9ab0',
    armor: '#3f464d',
    pants: '#363b8a',
    boots: '#515459',
    accent: '#63c241',
  },
  {
    id: 'emerald_scout',
    name: 'Emerald Scout',
    skin: '#d4a37c',
    hair: '#2b241d',
    shirt: '#2b7a38',
    armor: '#263829',
    pants: '#363c38',
    boots: '#202421',
    accent: '#67e87a',
  },
  {
    id: 'netherite_guard',
    name: 'Netherite Guard',
    skin: '#b88363',
    hair: '#1e1b1f',
    shirt: '#443a40',
    armor: '#2c2529',
    pants: '#30282c',
    boots: '#1e181b',
    accent: '#f08b4c',
  },
  {
    id: 'enderman_spec',
    name: 'Ender Spec',
    skin: '#242029',
    hair: '#15121a',
    shirt: '#1c1822',
    armor: '#30283d',
    pants: '#191620',
    boots: '#110f16',
    accent: '#c768ff',
  },
  {
    id: 'blaze_striker',
    name: 'Blaze Striker',
    skin: '#d99e6e',
    hair: '#5c2414',
    shirt: '#d67e1c',
    armor: '#472a18',
    pants: '#3d2c28',
    boots: '#291d1a',
    accent: '#ffe14d',
  },
  {
    id: 'frost_ranger',
    name: 'Frost Ranger',
    skin: '#e0b89e',
    hair: '#5c6b78',
    shirt: '#3988c4',
    armor: '#2c4254',
    pants: '#3a4f63',
    boots: '#23303d',
    accent: '#8fe9ff',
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
    masterVolume: 0.7,
    sfxEnabled: true,
    sensitivity: 1.0,
    autoFire: false,
    invertY: false,
    graphics: 'balanced',
    showFps: false,
    fov: 74,
    touchHud: cloneDefaultTouchHudLayout(),
  };
}

export function createDefaultLoadout(): LoadoutConfig {
  return {
    primary: 'ak47',
    tactical: 'cobblestone',
  };
}

export function createDefaultWardrobe(): WardrobeConfig {
  return {
    skin: 'steve_forge',
    headgear: 'tactical_goggles',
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
      body: `Halo ${playerName}! Akun Block Force kamu sudah siap dengan ID #${idNumber}. Klaim supply crate selamat datang ini untuk bersiap mabar & Duel 1v1!`,
      date: today,
      read: false,
      claimed: false,
      reward: { coins: 500, xp: 60 },
    },
    {
      id: 'mail_dev_note',
      sender: 'System',
      subject: 'Info Akun & Mabar',
      body: 'Gunakan username & password yang kamu buat untuk masuk kembali di perangkat mana saja. Fitur Teman, Kode Tim (maks 4 orang), dan Duel 1v1 langsung aktif tanpa perlu login email.',
      date: today,
      read: false,
      claimed: true,
    },
    {
      id: 'mail_starter_kit',
      sender: 'Armory Team',
      subject: 'Starter Training Bonus',
      body: 'Try Target Range or Skirmish from the PLAY menu! Every match grants XP toward your account level and coins for future armory drops.',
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
      },
      wardrobe: {
        skin:
          parsed.wardrobe?.skin && SKINS.some((s) => s.id === parsed.wardrobe?.skin)
            ? parsed.wardrobe.skin
            : createDefaultWardrobe().skin,
        headgear:
          parsed.wardrobe?.headgear && HEADGEAR.some((h) => h.id === parsed.wardrobe?.headgear)
            ? parsed.wardrobe.headgear
            : createDefaultWardrobe().headgear,
        weaponFinish:
          parsed.wardrobe?.weaponFinish &&
          WEAPON_FINISHES.some((f) => f.id === parsed.wardrobe?.weaponFinish)
            ? parsed.wardrobe.weaponFinish
            : createDefaultWardrobe().weaponFinish,
      },
      mails: Array.isArray(parsed.mails) ? parsed.mails : [],
      settings: {
        ...createDefaultSettings(),
        ...(parsed.settings ?? {}),
        touchHud: sanitizeTouchHudLayout(parsed.settings?.touchHud),
      },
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
