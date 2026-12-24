import type { PlayerAccount } from '../types/blockForce';
import {
  createDefaultLoadout,
  createDefaultSettings,
  createDefaultWardrobe,
  createInitialMails,
  sanitizePlayerName,
  saveAccount,
} from './blockForceStore';
import { sanitizeTouchHudLayout } from './touchHud';

export interface ServerAccountPayload {
  username?: string;
  name: string;
  idNumber: string;
  createdAt: number;
  level: number;
  xp: number;
  coins: number;
  kills: number;
  wins: number;
  matches: number;
  bestRangeScore: number;
  loadout: PlayerAccount['loadout'];
  wardrobe: PlayerAccount['wardrobe'];
  mails?: PlayerAccount['mails'];
}

// Keep session token strictly in memory (never in localStorage/sessionStorage).
// Persistence across page reloads is handled by the HttpOnly session cookie.
let inMemorySessionToken: string | null = null;

export function getSessionToken(): string | null {
  return inMemorySessionToken;
}

export function clearSessionToken(): void {
  inMemorySessionToken = null;
}

function buildHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'BlockForce',
  };
  if (inMemorySessionToken) {
    headers.Authorization = `Bearer ${inMemorySessionToken}`;
  }
  return headers;
}

function hydrateAccount(
  data: ServerAccountPayload,
  existing?: PlayerAccount | null,
): PlayerAccount {
  const cleanName = sanitizePlayerName(data.name || data.username || 'Operator') || 'Operator';
  const mails =
    Array.isArray(data.mails) && data.mails.length > 0
      ? data.mails
      : existing?.mails && existing.mails.length > 0
        ? existing.mails
        : createInitialMails(cleanName, data.idNumber);

  const account: PlayerAccount = {
    username: data.username || existing?.username || cleanName,
    name: cleanName,
    idNumber: data.idNumber,
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
    level: typeof data.level === 'number' && data.level >= 1 ? data.level : 1,
    xp: typeof data.xp === 'number' && data.xp >= 0 ? data.xp : 0,
    coins: typeof data.coins === 'number' && data.coins >= 0 ? data.coins : 300,
    kills: typeof data.kills === 'number' ? data.kills : 0,
    wins: typeof data.wins === 'number' ? data.wins : 0,
    matches: typeof data.matches === 'number' ? data.matches : 0,
    bestRangeScore: typeof data.bestRangeScore === 'number' ? data.bestRangeScore : 0,
    loadout: {
      ...createDefaultLoadout(),
      ...(data.loadout ?? {}),
    },
    wardrobe: {
      ...createDefaultWardrobe(),
      ...(data.wardrobe ?? {}),
    },
    mails,
    settings: existing?.settings
      ? {
          ...createDefaultSettings(),
          ...existing.settings,
          touchHud: sanitizeTouchHudLayout(existing.settings.touchHud),
        }
      : createDefaultSettings(),
  };

  saveAccount(account);
  return account;
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const json = (await res.json()) as { error?: unknown };
    if (typeof json?.error === 'string' && json.error.trim()) {
      return json.error;
    }
  } catch {
    // Ignore JSON parse errors
  }
  return fallback;
}

export async function registerGameAccount(
  username: string,
  password: string,
): Promise<PlayerAccount> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildHeaders(),
    body: JSON.stringify({ username: username.trim(), password }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Gagal membuat akun. Silakan coba lagi.'));
  }
  const data = (await res.json()) as {
    sessionToken?: string;
    account: ServerAccountPayload;
  };
  if (typeof data.sessionToken === 'string' && data.sessionToken) {
    inMemorySessionToken = data.sessionToken;
  }
  return hydrateAccount(data.account);
}

export async function loginGameAccount(
  username: string,
  password: string,
  existing?: PlayerAccount | null,
): Promise<PlayerAccount> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildHeaders(),
    body: JSON.stringify({ username: username.trim(), password }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Username atau password salah.'));
  }
  const data = (await res.json()) as {
    sessionToken?: string;
    account: ServerAccountPayload;
  };
  if (typeof data.sessionToken === 'string' && data.sessionToken) {
    inMemorySessionToken = data.sessionToken;
  }
  return hydrateAccount(data.account, existing);
}

export async function fetchActiveSession(
  existing?: PlayerAccount | null,
): Promise<PlayerAccount | null> {
  try {
    const res = await fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'same-origin',
      headers: buildHeaders(),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      sessionToken?: string;
      account: ServerAccountPayload;
    };
    if (typeof data.sessionToken === 'string' && data.sessionToken) {
      inMemorySessionToken = data.sessionToken;
    }
    return hydrateAccount(data.account, existing);
  } catch {
    return null;
  }
}

export async function syncGameAccount(account: PlayerAccount): Promise<void> {
  try {
    await fetch('/api/account/sync', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: buildHeaders(),
      body: JSON.stringify({
        name: account.name,
        level: account.level,
        xp: account.xp,
        coins: account.coins,
        kills: account.kills,
        wins: account.wins,
        matches: account.matches,
        bestRangeScore: account.bestRangeScore,
        loadout: account.loadout,
        wardrobe: account.wardrobe,
        mails: account.mails,
      }),
    });
  } catch {
    // Offline or transient sync failure is safe; local save already succeeded
  }
}

export async function logoutGameAccount(): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildHeaders(),
    });
  } catch {
    // Ignore logout network errors
  } finally {
    clearSessionToken();
  }
}
