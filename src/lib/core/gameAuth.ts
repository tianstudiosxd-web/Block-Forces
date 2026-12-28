import type { GameSettings, PlayerAccount } from '../../types/blockForce';
import {
  createDefaultLoadout,
  createDefaultSettings,
  createDefaultWardrobe,
  createInitialMails,
  generatePlayerId,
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

interface LocalAccountRecord {
  idNumber: string;
  username: string;
  usernameLower: string;
  saltHex: string;
  hashHex: string;
  lastActiveAt?: number;
  accountData: ServerAccountPayload;
}

const LOCAL_ACCOUNTS_KEY = 'blockforce_local_accounts_v1';
const INACTIVE_ACCOUNT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 100_000;

// Keep server session token strictly in memory (never in localStorage/sessionStorage).
// Persistence across page reloads on full-stack hosts is handled by the HttpOnly session cookie.
let inMemorySessionToken: string | null = null;
let usingLocalFallback = false;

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

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const len = Math.floor(hex.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function hashLocalPassword(
  password: string,
  saltHex?: string,
): Promise<{ saltHex: string; hashHex: string }> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('This browser does not support local encryption on this non-HTTPS address.');
  }
  const saltBytes = saltHex
    ? hexToBytes(saltHex)
    : globalThis.crypto.getRandomValues(new Uint8Array(16));
  const saltBuffer = saltBytes.buffer.slice(
    saltBytes.byteOffset,
    saltBytes.byteOffset + saltBytes.byteLength,
  ) as ArrayBuffer;
  const encoder = new TextEncoder();
  const baseKey = await subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derived = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    256,
  );
  return {
    saltHex: saltHex ?? bytesToHex(saltBytes),
    hashHex: bytesToHex(new Uint8Array(derived)),
  };
}

function readLocalAccounts(): Record<string, LocalAccountRecord> {
  try {
    const raw = window.localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const map = parsed as Record<string, LocalAccountRecord>;
    const now = Date.now();
    let changed = false;
    for (const [key, rec] of Object.entries(map)) {
      if (!rec || typeof rec !== 'object') {
        delete map[key];
        changed = true;
        continue;
      }
      const lastActive =
        typeof rec.lastActiveAt === 'number' && Number.isFinite(rec.lastActiveAt)
          ? rec.lastActiveAt
          : typeof rec.accountData?.createdAt === 'number'
            ? rec.accountData.createdAt
            : now;
      if (now - lastActive >= INACTIVE_ACCOUNT_TTL_MS) {
        delete map[key];
        changed = true;
      }
    }
    if (changed) {
      writeLocalAccounts(map);
    }
    return map;
  } catch {
    return {};
  }
}

function writeLocalAccounts(map: Record<string, LocalAccountRecord>): void {
  try {
    window.localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function validateLocalCredentials(
  username: string,
  password: string,
): { cleaned: string; lower: string } {
  const cleaned = username.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 3 || cleaned.length > 18) {
    throw new Error('Username must be 3 to 18 characters.');
  }
  if (!/^[a-zA-Z0-9 _.-]+$/.test(cleaned)) {
    throw new Error(
      'Username can only contain letters, numbers, spaces, dots, hyphens, or underscores.',
    );
  }
  if (password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  if (password.length > 72) {
    throw new Error('Password must be 72 characters or fewer.');
  }
  return { cleaned, lower: cleaned.toLowerCase() };
}

async function registerLocalAccount(
  username: string,
  password: string,
): Promise<PlayerAccount> {
  const { cleaned, lower } = validateLocalCredentials(username, password);
  const store = readLocalAccounts();
  if (store[lower]) {
    throw new Error('Username is already taken. Choose another username or switch to Sign In.');
  }
  const existingIds = new Set(Object.values(store).map((rec) => rec.idNumber));
  let idNumber = generatePlayerId();
  for (let i = 0; i < 20 && existingIds.has(idNumber); i++) {
    idNumber = generatePlayerId();
  }
  const { saltHex, hashHex } = await hashLocalPassword(password);
  const payload: ServerAccountPayload = {
    username: cleaned,
    name: cleaned,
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
    mails: createInitialMails(cleaned, idNumber),
  };
  const now = Date.now();
  store[lower] = {
    idNumber,
    username: cleaned,
    usernameLower: lower,
    saltHex,
    hashHex,
    lastActiveAt: now,
    accountData: payload,
  };
  writeLocalAccounts(store);
  usingLocalFallback = true;
  inMemorySessionToken = null;
  const hydrated = hydrateAccount(payload);
  saveAccount(hydrated);
  return hydrated;
}

async function loginLocalAccount(
  username: string,
  password: string,
  existing?: PlayerAccount | null,
): Promise<PlayerAccount> {
  const lower = username.replace(/\s+/g, ' ').trim().toLowerCase();
  if (!lower || !password) {
    throw new Error('Enter your username and password.');
  }
  const store = readLocalAccounts();
  const record = store[lower];
  if (!record) {
    throw new Error('Invalid username or password.');
  }
  const { hashHex } = await hashLocalPassword(password, record.saltHex);
  const match = timingSafeEqualBytes(hexToBytes(hashHex), hexToBytes(record.hashHex));
  if (!match) {
    throw new Error('Invalid username or password.');
  }
  record.lastActiveAt = Date.now();
  writeLocalAccounts(store);
  usingLocalFallback = true;
  inMemorySessionToken = null;
  return hydrateAccount(record.accountData, existing);
}

function hydrateAccount(
  data: ServerAccountPayload,
  existing?: PlayerAccount | null,
): PlayerAccount {
  const cleanName = sanitizePlayerName(data.name || data.username || 'Operator') || 'Operator';
  const sameAccount = Boolean(existing && existing.idNumber === data.idNumber);
  const mails =
    Array.isArray(data.mails) && data.mails.length > 0
      ? data.mails
      : sameAccount && existing?.mails && existing.mails.length > 0
        ? existing.mails
        : createInitialMails(cleanName, data.idNumber);

  const account: PlayerAccount = {
    username: data.username || (sameAccount ? existing?.username : undefined) || cleanName,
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
      ? (() => {
          const { fov: _legacyFov, ...restSettings } = existing.settings as GameSettings & {
            fov?: unknown;
          };
          void _legacyFov;
          return {
            ...createDefaultSettings(),
            ...restSettings,
            settingsVersion: 2,
            cameraMode:
              (existing.settings.settingsVersion ?? 1) >= 2 &&
              (existing.settings.cameraMode === 'tpp' || existing.settings.cameraMode === 'front')
                ? existing.settings.cameraMode
                : 'fps',
            touchHud: sanitizeTouchHudLayout(existing.settings.touchHud),
          };
        })()
      : createDefaultSettings(),
  };

  saveAccount(account);
  return account;
}

function isUnavailableEndpointStatus(status: number): boolean {
  return status === 404 || status === 405 || status === 502 || status === 503 || status === 504;
}

function isJsonResponse(res: Response): boolean {
  const ct = res.headers.get('content-type') || '';
  return ct.toLowerCase().includes('application/json');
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
  const trimmed = username.trim();
  let res: Response;
  try {
    res = await fetch('/api/auth/register', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildHeaders(),
      body: JSON.stringify({ username: trimmed, password }),
    });
  } catch {
    // Backend unreachable (e.g., static Vercel deployment or offline browser)
    return registerLocalAccount(trimmed, password);
  }

  if (isUnavailableEndpointStatus(res.status) || !isJsonResponse(res)) {
    return registerLocalAccount(trimmed, password);
  }

  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Failed to create account. Please try again.'));
  }

  const data = (await res.json()) as {
    sessionToken?: string;
    account?: ServerAccountPayload;
  };
  if (!data?.account?.idNumber) {
    return registerLocalAccount(trimmed, password);
  }
  usingLocalFallback = false;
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
  const trimmed = username.trim();
  let res: Response;
  try {
    res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildHeaders(),
      body: JSON.stringify({ username: trimmed, password }),
    });
  } catch {
    return loginLocalAccount(trimmed, password, existing);
  }

  if (isUnavailableEndpointStatus(res.status) || !isJsonResponse(res)) {
    return loginLocalAccount(trimmed, password, existing);
  }

  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Invalid username or password.'));
  }

  const data = (await res.json()) as {
    sessionToken?: string;
    account?: ServerAccountPayload;
  };
  if (!data?.account?.idNumber) {
    return loginLocalAccount(trimmed, password, existing);
  }
  usingLocalFallback = false;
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
    if (!res.ok || !isJsonResponse(res)) return null;
    const data = (await res.json()) as {
      sessionToken?: string;
      account?: ServerAccountPayload;
    };
    if (!data?.account?.idNumber) return null;
    usingLocalFallback = false;
    if (typeof data.sessionToken === 'string' && data.sessionToken) {
      inMemorySessionToken = data.sessionToken;
    }
    return hydrateAccount(data.account, existing);
  } catch {
    return null;
  }
}

export async function syncGameAccount(account: PlayerAccount): Promise<void> {
  // Always keep local account registry updated if this account exists locally
  if (account.username) {
    const lower = account.username.replace(/\s+/g, ' ').trim().toLowerCase();
    const store = readLocalAccounts();
    if (store[lower] && store[lower].idNumber === account.idNumber) {
      store[lower].lastActiveAt = Date.now();
      store[lower].accountData = {
        username: account.username,
        name: account.name,
        idNumber: account.idNumber,
        createdAt: account.createdAt,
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
      };
      writeLocalAccounts(store);
    }
  }

  if (usingLocalFallback) return;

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
  const wasLocal = usingLocalFallback;
  usingLocalFallback = false;
  if (!wasLocal) {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildHeaders(),
      });
    } catch {
      // Ignore logout network errors
    }
  }
  clearSessionToken();
}
