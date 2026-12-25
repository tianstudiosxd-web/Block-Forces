import express, { type Request, type Response } from 'express';
import http, { type IncomingMessage } from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';

type PrimaryWeaponId = 'ak47' | 'awp' | 'm870';

function sanitizePrimaryWeapon(raw: unknown): PrimaryWeaponId {
  return raw === 'awp' ? 'awp' : raw === 'm870' ? 'm870' : 'ak47';
}

interface WardrobeConfig {
  skin: string;
  headgear: string;
  weaponFinish: string;
}

interface StoredLoadout {
  primary: PrimaryWeaponId;
  tactical: string;
  armor?: string;
  helmet?: string;
}

interface StoredAccountSnapshot {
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
  loadout: StoredLoadout;
  wardrobe: WardrobeConfig;
  mails?: unknown[];
}

interface StoredAccount {
  idNumber: string;
  username: string;
  usernameLower: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: number;
  updatedAt: number;
  lastActiveAt: number;
  accountData: StoredAccountSnapshot;
}

interface StoredSession {
  idNumber: string;
  expiresAt: number;
}

interface StoredPlayer {
  idNumber: string;
  name: string;
  level: number;
  wardrobe: WardrobeConfig;
  primaryWeapon: PrimaryWeaponId;
  armor: string;
  helmet: string;
  teamCode: string;
  inMatch: boolean;
  updatedAt: number;
}

interface StoredFriendRequest {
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

interface PersistedSocialData {
  players: Record<string, StoredPlayer>;
  accounts?: Record<string, StoredAccount>;
  sessions?: Record<string, StoredSession>;
  friends: Record<string, string[]>;
  requests: StoredFriendRequest[];
}

interface TeamRoom {
  teamCode: string;
  hostIdNumber: string;
  memberIds: string[];
}

interface StoredLobbyInvite {
  id: string;
  fromIdNumber: string;
  fromName: string;
  fromLevel: number;
  toIdNumber: string;
  teamCode: string;
  createdAt: number;
}

interface DuelPlayerState {
  idNumber: string;
  name: string;
  level: number;
  wardrobe: WardrobeConfig;
  primaryWeapon: PrimaryWeaponId;
  armor: string;
  helmet: string;
  slot: 0 | 1;
  hp: number;
  maxHp: number;
  alive: boolean;
  kills: number;
  deaths: number;
  roundWins: number;
  lastHitAt: number;
}

interface DuelRoom {
  roomId: string;
  phase: 'countdown' | 'fighting' | 'round_end' | 'match_end';
  round: number;
  maxRounds: number;
  winsNeeded: number;
  countdownSec: number;
  roundWinnerId: string | null;
  matchWinnerId: string | null;
  players: [DuelPlayerState, DuelPlayerState];
  timer: ReturnType<typeof setTimeout> | null;
  countdownInterval: ReturnType<typeof setInterval> | null;
}

const PORT = Number(process.env.PORT) || 3000;
const SOCIAL_STORE_PATH = process.env.SOCIAL_STORE_PATH?.trim()
  ? path.resolve(process.env.SOCIAL_STORE_PATH.trim())
  : path.resolve(process.cwd(), '.blockforce_social.json');
const SESSION_COOKIE_NAME = 'bf_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const INACTIVE_ACCOUNT_TTL_MS = 30 * 24 * 60 * 60 * 1000; // Auto-purge accounts inactive for 30+ days
const INACTIVE_PURGE_INTERVAL_MS = 6 * 60 * 60 * 1000; // Check every 6 hours
const AUTH_RATE_WINDOW_MS = 60 * 1000;
const AUTH_RATE_MAX = 25;
const DUMMY_SALT = crypto.randomBytes(16).toString('hex');

const players = new Map<string, StoredPlayer>();
const accountsById = new Map<string, StoredAccount>();
const accountsByUsername = new Map<string, StoredAccount>();
const sessions = new Map<string, StoredSession>();
const authRateMap = new Map<string, { count: number; resetAt: number }>();

const friendsMap = new Map<string, Set<string>>();
const pendingRequests = new Map<string, StoredFriendRequest>();
const pendingLobbyInvites = new Map<string, StoredLobbyInvite>();
const socketsById = new Map<string, Set<WebSocket>>();
const socketPlayerId = new WeakMap<WebSocket, string>();
const teams = new Map<string, TeamRoom>();
const duelRooms = new Map<string, DuelRoom>();
const playerDuelRoom = new Map<string, string>();
const duelQueue: string[] = [];
const disconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();

const TEAM_DISCONNECT_GRACE_MS = 6000;
const LOBBY_INVITE_TTL_MS = 2 * 60 * 1000;

function normalizeTeamCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.startsWith('BF') && cleaned.length === 6) {
    return `BF-${cleaned.slice(2)}`;
  }
  if (cleaned.length === 4) {
    return `BF-${cleaned}`;
  }
  if (cleaned.length >= 4 && cleaned.length <= 10) {
    return cleaned.startsWith('BF') ? `BF-${cleaned.slice(2)}` : cleaned;
  }
  return '';
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Operator';
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 18);
  return cleaned.length >= 2 ? cleaned : 'Operator';
}

function validateUsername(raw: unknown): { ok: true; username: string; lower: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Username is required.' };
  }
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 3 || cleaned.length > 18) {
    return { ok: false, error: 'Username must be 3 to 18 characters.' };
  }
  if (!/^[a-zA-Z0-9 _.-]+$/.test(cleaned)) {
    return { ok: false, error: 'Username can only contain letters, numbers, spaces, dots, hyphens, or underscores.' };
  }
  return { ok: true, username: cleaned, lower: cleaned.toLowerCase() };
}

function validatePassword(raw: unknown): { ok: true; password: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Password is required.' };
  }
  if (raw.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters.' };
  }
  if (raw.length > 72) {
    return { ok: false, error: 'Password must be 72 characters or fewer.' };
  }
  return { ok: true, password: raw };
}

function sanitizeId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
}

const VALID_SKINS = new Set([
  'zack',
  'terrorist',
  'sunchi',
  'rayga',
  'counter_terrorist',
  'bolt',
]);

function sanitizeWardrobe(raw: unknown): WardrobeConfig {
  const w = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawSkin = typeof w.skin === 'string' ? w.skin.slice(0, 32) : 'zack';
  return {
    skin: VALID_SKINS.has(rawSkin) ? rawSkin : 'zack',
    headgear: 'none',
    weaponFinish: typeof w.weaponFinish === 'string' ? w.weaponFinish.slice(0, 32) : 'classic',
  };
}

const VALID_ARMOR_VESTS = new Set(['none', 'ala_spc', 'emr_6b45', 'lbt_6094']);
const VALID_ARMOR_HELMETS = new Set(['none', 'cap_black', 'ocf_gpnvg18', 'maska1_killa']);

function sanitizeArmor(raw: unknown, fallback = 'ala_spc'): string {
  return typeof raw === 'string' && VALID_ARMOR_VESTS.has(raw) ? raw : fallback;
}

function sanitizeHelmet(raw: unknown, fallback = 'ocf_gpnvg18'): string {
  if (typeof raw === 'string') {
    if (VALID_ARMOR_HELMETS.has(raw)) return raw;
    if (raw === 'ca_chops') return 'cap_black';
    if (raw === 'lshz_2dtm_v1') return 'ocf_gpnvg18';
    if (raw === 'mch_fc') return 'maska1_killa';
  }
  return fallback;
}

function getArmorTorsoReduction(armor: unknown): number {
  if (armor === 'emr_6b45') return 0.40;
  if (armor === 'lbt_6094') return 0.30;
  if (armor === 'ala_spc') return 0.20;
  return 0.0;
}

function getHelmetHeadReduction(helmet: unknown): number {
  if (helmet === 'maska1_killa') return 0.60;
  if (helmet === 'ocf_gpnvg18') return 0.35;
  if (helmet === 'cap_black') return 0.10;
  return 0.0;
}

function sanitizeLoadout(raw: unknown): StoredLoadout {
  const l = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const primary: PrimaryWeaponId = sanitizePrimaryWeapon(l.primary);
  const tactical = typeof l.tactical === 'string' ? l.tactical.slice(0, 32) : 'cobblestone';
  const armor = sanitizeArmor(l.armor, 'ala_spc');
  const helmet = sanitizeHelmet(l.helmet, 'ocf_gpnvg18');
  return { primary, tactical, armor, helmet };
}

function clampInt(val: unknown, fallback: number, min = 0, max = 999999999): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function generateUniquePlayerId(): string {
  for (let i = 0; i < 40; i++) {
    const first = Math.floor(1 + Math.random() * 8);
    const rest = Math.floor(Math.random() * 10000000)
      .toString()
      .padStart(7, '0');
    const id = `${first}${rest}`;
    if (!accountsById.has(id) && !players.has(id)) return id;
  }
  return `${Math.floor(10000000 + Math.random() * 89999999)}`;
}

function generateTeamCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = 'BF-';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!teams.has(code)) return code;
  }
  return 'BF-' + Math.floor(1000 + Math.random() * 8999).toString();
}

function scryptAsync(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

async function hashPassword(password: string): Promise<{ salt: string; hash: string }> {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = await scryptAsync(password, salt);
  return { salt, hash: key.toString('hex') };
}

async function verifyPassword(password: string, salt: string, expectedHex: string): Promise<boolean> {
  const derived = await scryptAsync(password, salt);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function pruneExpiredSessions() {
  const now = Date.now();
  for (const [token, sess] of sessions.entries()) {
    if (sess.expiresAt <= now) {
      sessions.delete(token);
    }
  }
}

function createSession(idNumber: string): string {
  pruneExpiredSessions();
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, {
    idNumber,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  schedulePersistSocial();
  return token;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function extractBearerToken(req: IncomingMessage): string | null {
  const header = req.headers.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    return token.length >= 16 ? token : null;
  }
  return null;
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string') {
    return proto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return Boolean(req.secure);
}

function setSessionCookie(req: Request, res: Response, token: string) {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response) {
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function resolveSessionToken(req: IncomingMessage, overrideToken?: unknown): string | null {
  if (typeof overrideToken === 'string' && overrideToken.trim().length >= 16) {
    return overrideToken.trim();
  }
  const bearer = extractBearerToken(req);
  if (bearer) return bearer;
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  return cookieToken && cookieToken.length >= 16 ? cookieToken : null;
}

function getAuthenticatedAccount(req: IncomingMessage, overrideToken?: unknown): { token: string; account: StoredAccount } | null {
  const token = resolveSessionToken(req, overrideToken);
  if (!token) return null;
  const sess = sessions.get(token);
  if (!sess) return null;
  if (sess.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  const account = accountsById.get(sess.idNumber);
  if (!account) {
    sessions.delete(token);
    return null;
  }
  return { token, account };
}

function isSameOriginAllowed(req: Request): boolean {
  if (extractBearerToken(req)) return true;
  if (req.headers['x-requested-with'] === 'BlockForce') return true;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    return Boolean(expectedHost && originHost === expectedHost);
  } catch {
    return false;
  }
}

function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = authRateMap.get(ip);
  if (!entry || entry.resetAt <= now) {
    authRateMap.set(ip, { count: 1, resetAt: now + AUTH_RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= AUTH_RATE_MAX) return false;
  entry.count += 1;
  return true;
}

function buildPublicAccountResponse(acc: StoredAccount) {
  return {
    ...acc.accountData,
    username: acc.username,
    idNumber: acc.idNumber,
  };
}

function loadPersistedSocial() {
  try {
    if (!fs.existsSync(SOCIAL_STORE_PATH)) return;
    const raw = fs.readFileSync(SOCIAL_STORE_PATH, 'utf8');
    const data = JSON.parse(raw) as Partial<PersistedSocialData>;
    if (data.players && typeof data.players === 'object') {
      for (const [id, p] of Object.entries(data.players)) {
        if (p && typeof p.idNumber === 'string' && typeof p.name === 'string') {
          players.set(id, {
            idNumber: p.idNumber,
            name: sanitizeName(p.name),
            level: clampInt(p.level, 1, 1, 9999),
            wardrobe: sanitizeWardrobe(p.wardrobe),
            primaryWeapon: sanitizePrimaryWeapon(p.primaryWeapon),
            armor: sanitizeArmor((p as { armor?: unknown }).armor, 'ala_spc'),
            helmet: sanitizeHelmet((p as { helmet?: unknown }).helmet, 'ocf_gpnvg18'),
            teamCode: p.teamCode || generateTeamCode(),
            inMatch: false,
            updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : Date.now(),
          });
        }
      }
    }
    if (data.accounts && typeof data.accounts === 'object') {
      const now = Date.now();
      for (const acc of Object.values(data.accounts)) {
        if (
          acc &&
          typeof acc.idNumber === 'string' &&
          typeof acc.username === 'string' &&
          typeof acc.usernameLower === 'string' &&
          typeof acc.passwordSalt === 'string' &&
          typeof acc.passwordHash === 'string' &&
          acc.accountData
        ) {
          const normalizedLower = acc.usernameLower.toLowerCase();
          const lastActiveAt =
            typeof acc.lastActiveAt === 'number' && Number.isFinite(acc.lastActiveAt)
              ? acc.lastActiveAt
              : typeof acc.updatedAt === 'number' && Number.isFinite(acc.updatedAt)
                ? acc.updatedAt
                : typeof acc.createdAt === 'number' && Number.isFinite(acc.createdAt)
                  ? acc.createdAt
                  : now;
          const hydrated: StoredAccount = {
            ...acc,
            usernameLower: normalizedLower,
            lastActiveAt,
          };
          accountsById.set(hydrated.idNumber, hydrated);
          accountsByUsername.set(normalizedLower, hydrated);
        }
      }
    }
    if (data.sessions && typeof data.sessions === 'object') {
      const now = Date.now();
      for (const [token, sess] of Object.entries(data.sessions)) {
        if (
          sess &&
          typeof sess.idNumber === 'string' &&
          typeof sess.expiresAt === 'number' &&
          sess.expiresAt > now &&
          accountsById.has(sess.idNumber)
        ) {
          sessions.set(token, sess);
        }
      }
    }
    if (data.friends && typeof data.friends === 'object') {
      for (const [id, list] of Object.entries(data.friends)) {
        if (Array.isArray(list)) {
          friendsMap.set(id, new Set(list.filter((x) => typeof x === 'string')));
        }
      }
    }
    if (Array.isArray(data.requests)) {
      for (const req of data.requests) {
        if (req && typeof req.id === 'string') {
          pendingRequests.set(req.id, {
            id: req.id,
            fromIdNumber: req.fromIdNumber,
            fromName: sanitizeName(req.fromName),
            fromLevel: clampInt(req.fromLevel, 1, 1, 9999),
            fromWardrobe: sanitizeWardrobe(req.fromWardrobe),
            fromPrimaryWeapon: sanitizePrimaryWeapon(req.fromPrimaryWeapon),
            toIdNumber: req.toIdNumber,
            toName: sanitizeName(req.toName),
            createdAt: typeof req.createdAt === 'number' ? req.createdAt : Date.now(),
          });
        }
      }
    }
  } catch {
    // Ignore malformed local store gracefully
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function writeSocialStoreSync() {
  try {
    pruneExpiredSessions();
    fs.mkdirSync(path.dirname(SOCIAL_STORE_PATH), { recursive: true });
    const payload: PersistedSocialData = {
      players: Object.fromEntries(players.entries()),
      accounts: Object.fromEntries(accountsById.entries()),
      sessions: Object.fromEntries(sessions.entries()),
      friends: Object.fromEntries(
        Array.from(friendsMap.entries()).map(([k, v]) => [k, Array.from(v)]),
      ),
      requests: Array.from(pendingRequests.values()),
    };
    const tmpPath = `${SOCIAL_STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmpPath, SOCIAL_STORE_PATH);
  } catch {
    // Ignore write failure gracefully
  }
}

function persistSocialNow() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  writeSocialStoreSync();
}

function schedulePersistSocial() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    writeSocialStoreSync();
  }, 250);
}

function purgeInactiveAccounts(): number {
  const now = Date.now();
  const toDelete: StoredAccount[] = [];

  for (const acc of accountsById.values()) {
    if (isOnline(acc.idNumber)) continue;
    const lastActive = acc.lastActiveAt || acc.updatedAt || acc.createdAt || now;
    if (now - lastActive >= INACTIVE_ACCOUNT_TTL_MS) {
      toDelete.push(acc);
    }
  }

  if (toDelete.length === 0) return 0;

  const deletedIds = new Set<string>();
  for (const acc of toDelete) {
    deletedIds.add(acc.idNumber);
    accountsById.delete(acc.idNumber);
    accountsByUsername.delete(acc.usernameLower);
    players.delete(acc.idNumber);
    friendsMap.delete(acc.idNumber);
    const qIdx = duelQueue.indexOf(acc.idNumber);
    if (qIdx >= 0) duelQueue.splice(qIdx, 1);
  }

  for (const [token, sess] of sessions.entries()) {
    if (deletedIds.has(sess.idNumber)) {
      sessions.delete(token);
    }
  }

  for (const friendSet of friendsMap.values()) {
    for (const delId of deletedIds) {
      friendSet.delete(delId);
    }
  }

  for (const [reqId, req] of pendingRequests.entries()) {
    if (deletedIds.has(req.fromIdNumber) || deletedIds.has(req.toIdNumber)) {
      pendingRequests.delete(reqId);
    }
  }

  for (const [invId, inv] of pendingLobbyInvites.entries()) {
    if (deletedIds.has(inv.fromIdNumber) || deletedIds.has(inv.toIdNumber)) {
      pendingLobbyInvites.delete(invId);
    }
  }

  persistSocialNow();
  console.log(`Purged ${toDelete.length} account(s) inactive for 30+ days.`);
  return toDelete.length;
}

loadPersistedSocial();
purgeInactiveAccounts();

function isOnline(idNumber: string): boolean {
  const set = socketsById.get(idNumber);
  return Boolean(set && set.size > 0);
}

function toPublicSummary(p: StoredPlayer) {
  return {
    idNumber: p.idNumber,
    name: p.name,
    level: p.level,
    wardrobe: p.wardrobe,
    primaryWeapon: p.primaryWeapon,
    armor: p.armor,
    helmet: p.helmet,
    teamCode: p.teamCode,
    online: isOnline(p.idNumber),
    inMatch: p.inMatch,
  };
}

function sendJson(ws: WebSocket, type: string, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type, payload }));
  }
}

function sendToPlayer(idNumber: string, type: string, payload: unknown) {
  const set = socketsById.get(idNumber);
  if (!set) return;
  const serialized = JSON.stringify({ type, payload });
  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

function pruneDuelQueue() {
  const seen = new Set<string>();
  for (let i = duelQueue.length - 1; i >= 0; i--) {
    const id = duelQueue[i];
    if (!isOnline(id) || playerDuelRoom.has(id) || seen.has(id)) {
      duelQueue.splice(i, 1);
    } else {
      seen.add(id);
    }
  }
}

function broadcastServerStats() {
  pruneDuelQueue();
  const payload = {
    onlineCount: socketsById.size,
    duelQueueCount: duelQueue.length,
  };
  const serialized = JSON.stringify({ type: 'server:stats', payload });
  for (const set of socketsById.values()) {
    for (const ws of set) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(serialized);
      }
    }
  }
}

function ensurePlayerTeam(idNumber: string): TeamRoom {
  const p = players.get(idNumber);
  if (p && p.teamCode && teams.has(p.teamCode)) {
    const existing = teams.get(p.teamCode)!;
    if (existing.memberIds.includes(idNumber)) return existing;
    // If saved room still has space and no conflict, rejoin cleanly; else mint a fresh code
    if (existing.memberIds.length < 4 && existing.memberIds.every((mid) => isOnline(mid))) {
      const freshCode = generateTeamCode();
      const room: TeamRoom = {
        teamCode: freshCode,
        hostIdNumber: idNumber,
        memberIds: [idNumber],
      };
      teams.set(freshCode, room);
      p.teamCode = freshCode;
      return room;
    }
  }
  const code =
    p?.teamCode && !teams.has(p.teamCode) && normalizeTeamCode(p.teamCode) === p.teamCode
      ? p.teamCode
      : generateTeamCode();
  const room: TeamRoom = {
    teamCode: code,
    hostIdNumber: idNumber,
    memberIds: [idNumber],
  };
  teams.set(code, room);
  if (p) p.teamCode = code;
  return room;
}

function serializeTeam(room: TeamRoom) {
  const members = room.memberIds
    .map((id) => players.get(id))
    .filter((p): p is StoredPlayer => Boolean(p))
    .map((p) => ({
      idNumber: p.idNumber,
      name: p.name,
      level: p.level,
      wardrobe: p.wardrobe,
      primaryWeapon: p.primaryWeapon,
      armor: p.armor,
      helmet: p.helmet,
      isHost: p.idNumber === room.hostIdNumber,
      online: isOnline(p.idNumber),
    }));
  return {
    teamCode: room.teamCode,
    hostIdNumber: room.hostIdNumber,
    members,
  };
}

function broadcastTeam(room: TeamRoom) {
  const snap = serializeTeam(room);
  for (const memberId of room.memberIds) {
    sendToPlayer(memberId, 'team:state', snap);
  }
}

function prunePendingLobbyInvites() {
  const now = Date.now();
  for (const [invId, inv] of pendingLobbyInvites.entries()) {
    if (now - inv.createdAt > LOBBY_INVITE_TTL_MS) {
      pendingLobbyInvites.delete(invId);
      continue;
    }
    const room = teams.get(inv.teamCode);
    if (!room || room.memberIds.length >= 4) {
      pendingLobbyInvites.delete(invId);
    }
  }
}

function deliverPendingLobbyInvites(idNumber: string) {
  prunePendingLobbyInvites();
  for (const inv of pendingLobbyInvites.values()) {
    if (inv.toIdNumber !== idNumber) continue;
    sendToPlayer(idNumber, 'team:invite_popup', {
      id: inv.id,
      fromIdNumber: inv.fromIdNumber,
      fromName: inv.fromName,
      fromLevel: inv.fromLevel,
      teamCode: inv.teamCode,
      createdAt: inv.createdAt,
    });
  }
}

function joinTeamRoomByCode(
  myId: string,
  teamCode: string,
): { ok: true; room: TeamRoom; alreadyMember: boolean } | { ok: false; message: string } {
  const me = players.get(myId);
  if (!me) return { ok: false, message: 'Player profile not found.' };

  const normalized = normalizeTeamCode(teamCode);
  if (!normalized) {
    return { ok: false, message: 'Invalid team code format. Example: BF-7K2M or 7K2M.' };
  }
  const targetRoom = teams.get(normalized);
  if (!targetRoom) {
    return {
      ok: false,
      message: `Team code ${normalized} was not found or the host is offline.`,
    };
  }
  targetRoom.memberIds = targetRoom.memberIds.filter(
    (mid) => isOnline(mid) || disconnectTimers.has(mid),
  );
  if (targetRoom.memberIds.length === 0) {
    teams.delete(normalized);
    return { ok: false, message: `Team code ${normalized} is no longer active.` };
  }
  if (!targetRoom.memberIds.includes(targetRoom.hostIdNumber)) {
    targetRoom.hostIdNumber = targetRoom.memberIds[0];
  }
  if (targetRoom.memberIds.includes(myId)) {
    broadcastTeam(targetRoom);
    return { ok: true, room: targetRoom, alreadyMember: true };
  }
  if (targetRoom.memberIds.length >= 4) {
    return { ok: false, message: 'Team lobby is full (max 4 players).' };
  }

  const existingMembers = [...targetRoom.memberIds];
  leaveCurrentTeam(myId, false);
  me.teamCode = targetRoom.teamCode;
  targetRoom.memberIds.push(myId);

  for (const [invId, inv] of pendingLobbyInvites.entries()) {
    if (inv.toIdNumber === myId && inv.teamCode === targetRoom.teamCode) {
      pendingLobbyInvites.delete(invId);
    }
  }

  schedulePersistSocial();
  broadcastTeam(targetRoom);
  for (const memberId of existingMembers) {
    sendToPlayer(memberId, 'social:notice', {
      message: `${me.name} joined the lobby!`,
    });
  }
  return { ok: true, room: targetRoom, alreadyMember: false };
}

function leaveCurrentTeam(idNumber: string, createFresh = true) {
  const p = players.get(idNumber);
  if (!p) return;
  const oldCode = p.teamCode;
  const oldRoom = teams.get(oldCode);
  if (oldRoom) {
    const wasMember = oldRoom.memberIds.includes(idNumber);
    oldRoom.memberIds = oldRoom.memberIds.filter((id) => id !== idNumber);
    if (oldRoom.memberIds.length === 0) {
      teams.delete(oldCode);
    } else {
      if (oldRoom.hostIdNumber === idNumber) {
        oldRoom.hostIdNumber = oldRoom.memberIds[0];
      }
      broadcastTeam(oldRoom);
      if (wasMember) {
        for (const memberId of oldRoom.memberIds) {
          sendToPlayer(memberId, 'social:notice', {
            message: `${p.name} left the lobby.`,
          });
        }
      }
    }
  }
  if (createFresh) {
    p.teamCode = generateTeamCode();
    const fresh = ensurePlayerTeam(idNumber);
    broadcastTeam(fresh);
  }
}

function sendFriendsSnapshot(idNumber: string) {
  const friendIds = friendsMap.get(idNumber) ?? new Set<string>();
  const friendsList = Array.from(friendIds)
    .map((fid) => players.get(fid))
    .filter((fp): fp is StoredPlayer => Boolean(fp))
    .map(toPublicSummary);

  const incoming = Array.from(pendingRequests.values()).filter(
    (r) => r.toIdNumber === idNumber,
  );
  const outgoing = Array.from(pendingRequests.values()).filter(
    (r) => r.fromIdNumber === idNumber,
  );

  sendToPlayer(idNumber, 'social:state', {
    friends: friendsList,
    incomingRequests: incoming,
    outgoingRequests: outgoing,
  });
}

function notifyFriendsPresence(idNumber: string) {
  const friendIds = friendsMap.get(idNumber);
  if (!friendIds) return;
  for (const fid of friendIds) {
    if (isOnline(fid)) {
      sendFriendsSnapshot(fid);
    }
  }
}

function clearDuelTimers(room: DuelRoom) {
  if (room.timer) {
    clearTimeout(room.timer);
    room.timer = null;
  }
  if (room.countdownInterval) {
    clearInterval(room.countdownInterval);
    room.countdownInterval = null;
  }
}

function buildDuelSnapshot(room: DuelRoom) {
  return {
    roomId: room.roomId,
    phase: room.phase,
    round: room.round,
    maxRounds: room.maxRounds,
    winsNeeded: room.winsNeeded,
    countdownSec: room.countdownSec,
    roundWinnerId: room.roundWinnerId,
    matchWinnerId: room.matchWinnerId,
    players: room.players.map((pl) => ({
      idNumber: pl.idNumber,
      name: pl.name,
      level: pl.level,
      wardrobe: pl.wardrobe,
      primaryWeapon: pl.primaryWeapon,
      armor: pl.armor,
      helmet: pl.helmet,
      slot: pl.slot,
      hp: pl.hp,
      maxHp: pl.maxHp,
      alive: pl.alive,
      kills: pl.kills,
      deaths: pl.deaths,
      roundWins: pl.roundWins,
    })),
  };
}

function broadcastDuelState(room: DuelRoom, type = 'duel:state') {
  const snapshot = buildDuelSnapshot(room);
  for (const pl of room.players) {
    sendToPlayer(pl.idNumber, type, snapshot);
  }
}

function beginDuelRound(room: DuelRoom) {
  clearDuelTimers(room);
  room.phase = 'countdown';
  room.countdownSec = 3;
  room.roundWinnerId = null;
  for (const pl of room.players) {
    pl.hp = 100;
    pl.maxHp = 100;
    pl.alive = true;
    pl.lastHitAt = 0;
  }
  broadcastDuelState(room, 'duel:round_start');

  room.countdownInterval = setInterval(() => {
    if (!duelRooms.has(room.roomId)) {
      clearDuelTimers(room);
      return;
    }
    room.countdownSec -= 1;
    if (room.countdownSec <= 0) {
      clearDuelTimers(room);
      room.phase = 'fighting';
      room.countdownSec = 0;
      broadcastDuelState(room, 'duel:state');
    } else {
      broadcastDuelState(room, 'duel:state');
    }
  }, 850);
}

function createDuelMatch(p1Id: string, p2Id: string) {
  const p1 = players.get(p1Id);
  const p2 = players.get(p2Id);
  if (!p1 || !p2) return;

  for (const pid of [p1Id, p2Id]) {
    const oldRoomId = playerDuelRoom.get(pid);
    if (oldRoomId) {
      const oldRoom = duelRooms.get(oldRoomId);
      if (oldRoom) {
        clearDuelTimers(oldRoom);
        duelRooms.delete(oldRoomId);
      }
      playerDuelRoom.delete(pid);
    }
    const qIdx = duelQueue.indexOf(pid);
    if (qIdx >= 0) duelQueue.splice(qIdx, 1);
  }

  const roomId = `duel_${Date.now().toString(36)}_${Math.floor(Math.random() * 9999)}`;
  const room: DuelRoom = {
    roomId,
    phase: 'countdown',
    round: 1,
    maxRounds: 5,
    winsNeeded: 3,
    countdownSec: 3,
    roundWinnerId: null,
    matchWinnerId: null,
    players: [
      {
        idNumber: p1.idNumber,
        name: p1.name,
        level: p1.level,
        wardrobe: p1.wardrobe,
        primaryWeapon: p1.primaryWeapon,
        armor: p1.armor,
        helmet: p1.helmet,
        slot: 0,
        hp: 100,
        maxHp: 100,
        alive: true,
        kills: 0,
        deaths: 0,
        roundWins: 0,
        lastHitAt: 0,
      },
      {
        idNumber: p2.idNumber,
        name: p2.name,
        level: p2.level,
        wardrobe: p2.wardrobe,
        primaryWeapon: p2.primaryWeapon,
        armor: p2.armor,
        helmet: p2.helmet,
        slot: 1,
        hp: 100,
        maxHp: 100,
        alive: true,
        kills: 0,
        deaths: 0,
        roundWins: 0,
        lastHitAt: 0,
      },
    ],
    timer: null,
    countdownInterval: null,
  };

  p1.inMatch = true;
  p2.inMatch = true;
  duelRooms.set(roomId, room);
  playerDuelRoom.set(p1.idNumber, roomId);
  playerDuelRoom.set(p2.idNumber, roomId);

  broadcastDuelState(room, 'duel:matched');
  // Brief grace period so both clients finish the MATCH FOUND transition and mount the arena before countdown ticks
  room.timer = setTimeout(() => {
    if (!duelRooms.has(roomId)) return;
    beginDuelRound(room);
  }, 800);
}

function finishDuelForfeit(leavingPlayerId: string) {
  const roomId = playerDuelRoom.get(leavingPlayerId);
  if (!roomId) return;
  const room = duelRooms.get(roomId);
  if (!room) {
    playerDuelRoom.delete(leavingPlayerId);
    return;
  }

  clearDuelTimers(room);
  const survivor = room.players.find((pl) => pl.idNumber !== leavingPlayerId) ?? room.players[0];
  if (room.phase !== 'match_end') {
    room.phase = 'match_end';
    room.matchWinnerId = survivor.idNumber;
    room.roundWinnerId = survivor.idNumber;
    broadcastDuelState(room, 'duel:match_end');
  }
  for (const pl of room.players) {
    playerDuelRoom.delete(pl.idNumber);
    const sp = players.get(pl.idNumber);
    if (sp) sp.inMatch = false;
  }
  duelRooms.delete(roomId);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '128kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, onlinePlayers: socketsById.size });
  });

  // ── Username + Password Account Auth (Zero Firebase) ──
  app.post('/api/auth/register', async (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: 'Too many attempts. Please wait a moment and try again.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const userCheck = validateUsername(body.username);
    if (!userCheck.ok) {
      res.status(400).json({ error: userCheck.error });
      return;
    }
    const passCheck = validatePassword(body.password);
    if (!passCheck.ok) {
      res.status(400).json({ error: passCheck.error });
      return;
    }
    if (accountsByUsername.has(userCheck.lower)) {
      res.status(409).json({
        error: 'Username is already taken. Choose another username or switch to Sign In.',
      });
      return;
    }

    try {
      const { salt, hash } = await hashPassword(passCheck.password);
      const idNumber = generateUniquePlayerId();
      const now = Date.now();
      const snapshot: StoredAccountSnapshot = {
        name: userCheck.username,
        idNumber,
        createdAt: now,
        level: 1,
        xp: 0,
        coins: 300,
        kills: 0,
        wins: 0,
        matches: 0,
        bestRangeScore: 0,
        loadout: { primary: 'ak47', tactical: 'cobblestone', armor: 'ala_spc', helmet: 'ocf_gpnvg18' },
        wardrobe: {
          skin: 'zack',
          headgear: 'none',
          weaponFinish: 'classic',
        },
      };

      const storedAccount: StoredAccount = {
        idNumber,
        username: userCheck.username,
        usernameLower: userCheck.lower,
        passwordSalt: salt,
        passwordHash: hash,
        createdAt: now,
        updatedAt: now,
        lastActiveAt: now,
        accountData: snapshot,
      };
      accountsById.set(idNumber, storedAccount);
      accountsByUsername.set(userCheck.lower, storedAccount);

      const storedPlayer: StoredPlayer = {
        idNumber,
        name: userCheck.username,
        level: 1,
        wardrobe: snapshot.wardrobe,
        primaryWeapon: snapshot.loadout.primary,
        armor: snapshot.loadout.armor ?? 'ala_spc',
        helmet: snapshot.loadout.helmet ?? 'ocf_gpnvg18',
        teamCode: generateTeamCode(),
        inMatch: false,
        updatedAt: now,
      };
      players.set(idNumber, storedPlayer);

      const token = createSession(idNumber);
      setSessionCookie(req, res, token);
      persistSocialNow();

      res.status(201).json({
        ok: true,
        sessionToken: token,
        account: buildPublicAccountResponse(storedAccount),
      });
    } catch (err) {
      console.error('Register error:', err);
      res.status(500).json({ error: 'Failed to create account on server. Please try again.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: 'Too many attempts. Please wait a moment and try again.' });
      return;
    }

    const rawUser = typeof req.body?.username === 'string' ? req.body.username.replace(/\s+/g, ' ').trim().toLowerCase() : '';
    const rawPass = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!rawUser || !rawPass) {
      res.status(400).json({ error: 'Enter your username and password.' });
      return;
    }

    try {
      purgeInactiveAccounts();
      const account = accountsByUsername.get(rawUser);
      if (!account) {
        await scryptAsync(rawPass.slice(0, 72), DUMMY_SALT);
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }

      const valid = await verifyPassword(rawPass, account.passwordSalt, account.passwordHash);
      if (!valid) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }

      account.lastActiveAt = Date.now();
      const token = createSession(account.idNumber);
      setSessionCookie(req, res, token);
      persistSocialNow();
      res.json({
        ok: true,
        sessionToken: token,
        account: buildPublicAccountResponse(account),
      });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Failed to sign in on server. Please try again.' });
    }
  });

  app.get('/api/auth/me', (req, res) => {
    const authCtx = getAuthenticatedAccount(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Session is not active.' });
      return;
    }
    const now = Date.now();
    authCtx.account.lastActiveAt = now;
    const sess = sessions.get(authCtx.token);
    if (sess) sess.expiresAt = now + SESSION_TTL_MS;
    schedulePersistSocial();
    res.json({
      ok: true,
      sessionToken: authCtx.token,
      account: buildPublicAccountResponse(authCtx.account),
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    if (!isSameOriginAllowed(req)) {
      res.status(403).json({ error: 'Cross-origin request rejected.' });
      return;
    }
    const token = resolveSessionToken(req);
    if (token) {
      sessions.delete(token);
      persistSocialNow();
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.put('/api/account/sync', (req, res) => {
    if (!isSameOriginAllowed(req)) {
      res.status(403).json({ error: 'Cross-origin request rejected.' });
      return;
    }
    const authCtx = getAuthenticatedAccount(req);
    if (!authCtx) {
      res.status(401).json({ error: 'Session is not active.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const acc = authCtx.account;
    const prev = acc.accountData;

    const nextSnapshot: StoredAccountSnapshot = {
      name: typeof body.name === 'string' ? sanitizeName(body.name) : prev.name,
      idNumber: acc.idNumber,
      createdAt: prev.createdAt,
      level: clampInt(body.level, prev.level, 1, 9999),
      xp: clampInt(body.xp, prev.xp, 0, 100000000),
      coins: clampInt(body.coins, prev.coins, 0, 100000000),
      kills: clampInt(body.kills, prev.kills, 0, 10000000),
      wins: clampInt(body.wins, prev.wins, 0, 10000000),
      matches: clampInt(body.matches, prev.matches, 0, 10000000),
      bestRangeScore: clampInt(body.bestRangeScore, prev.bestRangeScore, 0, 10000000),
      loadout: body.loadout ? sanitizeLoadout(body.loadout) : prev.loadout,
      wardrobe: body.wardrobe ? sanitizeWardrobe(body.wardrobe) : prev.wardrobe,
      mails: Array.isArray(body.mails) ? body.mails.slice(0, 25) : prev.mails,
    };

    const now = Date.now();
    acc.accountData = nextSnapshot;
    acc.updatedAt = now;
    acc.lastActiveAt = now;

    const p = players.get(acc.idNumber);
    if (p) {
      p.name = nextSnapshot.name;
      p.level = nextSnapshot.level;
      p.wardrobe = nextSnapshot.wardrobe;
      p.primaryWeapon = nextSnapshot.loadout.primary;
      p.armor = nextSnapshot.loadout.armor ?? 'ala_spc';
      p.helmet = nextSnapshot.loadout.helmet ?? 'ocf_gpnvg18';
      p.updatedAt = now;
      const team = teams.get(p.teamCode);
      if (team) broadcastTeam(team);
      notifyFriendsPresence(acc.idNumber);
    }

    schedulePersistSocial();
    res.json({ ok: true, account: buildPublicAccountResponse(acc) });
  });

  app.get('/api/players/search', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const excludeId = typeof req.query.exclude === 'string' ? req.query.exclude : '';
    if (!q) {
      res.json({ players: [] });
      return;
    }
    const matches: ReturnType<typeof toPublicSummary>[] = [];
    for (const p of players.values()) {
      if (p.idNumber === excludeId) continue;
      if (
        p.idNumber.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q)
      ) {
        matches.push(toPublicSummary(p));
      }
      if (matches.length >= 20) break;
    }
    matches.sort((a, b) => Number(b.online) - Number(a.online));
    res.json({ players: matches });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const wsAlive = new WeakMap<WebSocket, boolean>();

  // Keep idle WebSocket connections alive through public proxies/load balancers
  const wsHeartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (wsAlive.get(client) === false) {
        client.terminate();
        continue;
      }
      wsAlive.set(client, false);
      try {
        client.ping();
      } catch {
        client.terminate();
      }
    }
  }, 25000);
  wsHeartbeat.unref?.();

  wss.on('connection', (ws, req) => {
    wsAlive.set(ws, true);
    ws.on('pong', () => {
      wsAlive.set(ws, true);
    });
    ws.on('message', (rawData) => {
      let msg: { type?: string; payload?: Record<string, unknown> };
      try {
        msg = JSON.parse(rawData.toString()) as { type?: string; payload?: Record<string, unknown> };
      } catch {
        return;
      }
      const type = msg.type;
      const payload = (msg.payload ?? {}) as Record<string, unknown>;
      if (!type) return;

      if (type === 'player:register') {
        const idNumber = sanitizeId(payload.idNumber);
        if (!idNumber) return;

        // Protect registered password accounts from WebSocket impersonation
        const protectedAccount = accountsById.get(idNumber);
        if (protectedAccount) {
          const authCtx = getAuthenticatedAccount(req, payload.sessionToken);
          if (!authCtx || authCtx.account.idNumber !== idNumber) {
            sendJson(ws, 'auth:required', {
              message: 'Please sign in again with your username and password to connect to multiplayer.',
            });
            return;
          }
          protectedAccount.lastActiveAt = Date.now();
        }

        const existing = players.get(idNumber);
        const primaryWeapon: PrimaryWeaponId = sanitizePrimaryWeapon(payload.primaryWeapon);
        const profile: StoredPlayer = {
          idNumber,
          name: sanitizeName(payload.name),
          level:
            typeof payload.level === 'number' && Number.isFinite(payload.level)
              ? Math.max(1, Math.round(payload.level))
              : existing?.level ?? 1,
          wardrobe: sanitizeWardrobe(payload.wardrobe),
          primaryWeapon,
          armor: sanitizeArmor(payload.armor, existing?.armor ?? 'ala_spc'),
          helmet: sanitizeHelmet(payload.helmet, existing?.helmet ?? 'ocf_gpnvg18'),
          teamCode: existing?.teamCode || generateTeamCode(),
          inMatch: false,
          updatedAt: Date.now(),
        };
        players.set(idNumber, profile);

        const prevId = socketPlayerId.get(ws);
        if (prevId && prevId !== idNumber) {
          socketsById.get(prevId)?.delete(ws);
        }
        socketPlayerId.set(ws, idNumber);
        if (!socketsById.has(idNumber)) socketsById.set(idNumber, new Set());
        socketsById.get(idNumber)!.add(ws);

        const pendingDisconnect = disconnectTimers.get(idNumber);
        if (pendingDisconnect) {
          clearTimeout(pendingDisconnect);
          disconnectTimers.delete(idNumber);
        }

        const team = ensurePlayerTeam(idNumber);
        schedulePersistSocial();
        broadcastTeam(team);
        sendFriendsSnapshot(idNumber);
        deliverPendingLobbyInvites(idNumber);
        notifyFriendsPresence(idNumber);
        broadcastServerStats();
        return;
      }

      const myId = socketPlayerId.get(ws);
      if (!myId) return;
      const me = players.get(myId);
      if (!me) return;

      if (type === 'player:update') {
        const now = Date.now();
        if (typeof payload.name === 'string') me.name = sanitizeName(payload.name);
        if (typeof payload.level === 'number') me.level = Math.max(1, Math.round(payload.level));
        if (payload.wardrobe) me.wardrobe = sanitizeWardrobe(payload.wardrobe);
        if (payload.primaryWeapon === 'awp' || payload.primaryWeapon === 'ak47' || payload.primaryWeapon === 'm870') {
          me.primaryWeapon = payload.primaryWeapon;
        }
        if (payload.armor !== undefined) {
          me.armor = sanitizeArmor(payload.armor, me.armor);
        }
        if (payload.helmet !== undefined) {
          me.helmet = sanitizeHelmet(payload.helmet, me.helmet);
        }
        me.updatedAt = now;
        const acc = accountsById.get(myId);
        if (acc) acc.lastActiveAt = now;
        schedulePersistSocial();
        const team = ensurePlayerTeam(myId);
        broadcastTeam(team);
        notifyFriendsPresence(myId);
        return;
      }

      if (type === 'social:search') {
        const q = typeof payload.query === 'string' ? payload.query.trim().toLowerCase() : '';
        if (!q) {
          sendJson(ws, 'social:search_results', { results: [] });
          return;
        }
        const results: ReturnType<typeof toPublicSummary>[] = [];
        for (const p of players.values()) {
          if (p.idNumber === myId) continue;
          if (
            p.idNumber.toLowerCase().includes(q) ||
            p.name.toLowerCase().includes(q)
          ) {
            results.push(toPublicSummary(p));
          }
          if (results.length >= 20) break;
        }
        results.sort((a, b) => Number(b.online) - Number(a.online));
        sendJson(ws, 'social:search_results', { results });
        return;
      }

      if (type === 'social:friend_request') {
        const targetId = sanitizeId(payload.toIdNumber);
        const target = players.get(targetId);
        if (!target || targetId === myId) {
          sendJson(ws, 'social:notice', { message: 'Player not found.' });
          return;
        }
        const myFriends = friendsMap.get(myId);
        if (myFriends?.has(targetId)) {
          sendJson(ws, 'social:notice', { message: `${target.name} is already on your friends list.` });
          return;
        }

        const reverseId = `${targetId}_${myId}`;
        if (pendingRequests.has(reverseId)) {
          pendingRequests.delete(reverseId);
          if (!friendsMap.has(myId)) friendsMap.set(myId, new Set());
          if (!friendsMap.has(targetId)) friendsMap.set(targetId, new Set());
          friendsMap.get(myId)!.add(targetId);
          friendsMap.get(targetId)!.add(myId);
          schedulePersistSocial();
          sendFriendsSnapshot(myId);
          sendFriendsSnapshot(targetId);
          sendJson(ws, 'social:notice', { message: `${target.name} is now your friend.` });
          return;
        }

        const reqId = `${myId}_${targetId}`;
        const reqItem: StoredFriendRequest = {
          id: reqId,
          fromIdNumber: me.idNumber,
          fromName: me.name,
          fromLevel: me.level,
          fromWardrobe: me.wardrobe,
          fromPrimaryWeapon: me.primaryWeapon,
          toIdNumber: target.idNumber,
          toName: target.name,
          createdAt: Date.now(),
        };
        pendingRequests.set(reqId, reqItem);
        schedulePersistSocial();
        sendFriendsSnapshot(myId);
        sendFriendsSnapshot(targetId);
        sendToPlayer(targetId, 'social:friend_request_popup', reqItem);
        sendJson(ws, 'social:notice', { message: `Friend request sent to ${target.name}.` });
        return;
      }

      if (type === 'social:friend_respond') {
        const reqId = typeof payload.requestId === 'string' ? payload.requestId : '';
        const accept = Boolean(payload.accept);
        const reqItem = pendingRequests.get(reqId);
        if (!reqItem || reqItem.toIdNumber !== myId) return;

        pendingRequests.delete(reqId);
        if (accept) {
          if (!friendsMap.has(myId)) friendsMap.set(myId, new Set());
          if (!friendsMap.has(reqItem.fromIdNumber)) {
            friendsMap.set(reqItem.fromIdNumber, new Set());
          }
          friendsMap.get(myId)!.add(reqItem.fromIdNumber);
          friendsMap.get(reqItem.fromIdNumber)!.add(myId);
        }
        schedulePersistSocial();
        sendFriendsSnapshot(myId);
        sendFriendsSnapshot(reqItem.fromIdNumber);
        return;
      }

      if (type === 'social:remove_friend') {
        const targetId = sanitizeId(payload.friendIdNumber);
        friendsMap.get(myId)?.delete(targetId);
        friendsMap.get(targetId)?.delete(myId);
        schedulePersistSocial();
        sendFriendsSnapshot(myId);
        sendFriendsSnapshot(targetId);
        return;
      }

      if (type === 'team:join_code') {
        const result = joinTeamRoomByCode(myId, typeof payload.teamCode === 'string' ? payload.teamCode : '');
        if (!result.ok) {
          sendJson(ws, 'social:notice', { message: result.message });
          return;
        }
        sendJson(ws, 'social:notice', {
          message: result.alreadyMember
            ? `You are already in team lobby ${result.room.teamCode}.`
            : `Joined team ${result.room.teamCode}.`,
        });
        return;
      }

      if (type === 'team:kick') {
        const targetId = sanitizeId(payload.targetIdNumber);
        const team = ensurePlayerTeam(myId);
        if (team.hostIdNumber !== myId) {
          sendJson(ws, 'social:notice', { message: 'Only the lobby host can remove members.' });
          return;
        }
        if (!targetId || targetId === myId || !team.memberIds.includes(targetId)) {
          return;
        }
        const targetPlayer = players.get(targetId);
        leaveCurrentTeam(targetId, isOnline(targetId));
        sendToPlayer(targetId, 'social:notice', {
          message: `You were removed from the team lobby by ${me.name}.`,
        });
        sendJson(ws, 'social:notice', {
          message: `${targetPlayer?.name ?? 'Player'} was removed from the lobby.`,
        });
        schedulePersistSocial();
        return;
      }

      if (type === 'team:regenerate_code') {
        const team = ensurePlayerTeam(myId);
        if (team.hostIdNumber !== myId && team.memberIds.length > 1) {
          sendJson(ws, 'social:notice', { message: 'Only the lobby host can regenerate the team code.' });
          return;
        }
        const oldCode = team.teamCode;
        const newCode = generateTeamCode();
        teams.delete(oldCode);
        team.teamCode = newCode;
        teams.set(newCode, team);
        for (const mid of team.memberIds) {
          const mp = players.get(mid);
          if (mp) mp.teamCode = newCode;
        }
        schedulePersistSocial();
        broadcastTeam(team);
        sendJson(ws, 'social:notice', { message: `New team code generated: ${newCode}` });
        return;
      }

      if (type === 'team:invite_friend') {
        prunePendingLobbyInvites();
        const targetId = sanitizeId(payload.toIdNumber);
        const target = players.get(targetId);
        if (!target || targetId === myId) {
          sendJson(ws, 'social:notice', { message: 'Player not found.' });
          return;
        }
        const team = ensurePlayerTeam(myId);
        if (team.memberIds.includes(targetId)) {
          sendJson(ws, 'social:notice', { message: `${target.name} is already in your lobby.` });
          return;
        }
        if (team.memberIds.length >= 4) {
          sendJson(ws, 'social:notice', { message: 'Team lobby is full (max 4 players).' });
          return;
        }

        let inv: StoredLobbyInvite | undefined;
        for (const existing of pendingLobbyInvites.values()) {
          if (
            existing.fromIdNumber === myId &&
            existing.toIdNumber === targetId &&
            existing.teamCode === team.teamCode
          ) {
            existing.fromName = me.name;
            existing.fromLevel = me.level;
            existing.createdAt = Date.now();
            inv = existing;
            break;
          }
        }
        if (!inv) {
          inv = {
            id: `inv_${myId}_${targetId}_${team.teamCode}_${Date.now().toString(36)}`,
            fromIdNumber: me.idNumber,
            fromName: me.name,
            fromLevel: me.level,
            toIdNumber: targetId,
            teamCode: team.teamCode,
            createdAt: Date.now(),
          };
          pendingLobbyInvites.set(inv.id, inv);
        }

        if (isOnline(targetId)) {
          sendToPlayer(targetId, 'team:invite_popup', {
            id: inv.id,
            fromIdNumber: inv.fromIdNumber,
            fromName: inv.fromName,
            fromLevel: inv.fromLevel,
            teamCode: inv.teamCode,
            createdAt: inv.createdAt,
          });
          sendJson(ws, 'social:notice', { message: `Lobby invite sent to ${target.name}.` });
        } else {
          sendJson(ws, 'social:notice', {
            message: `${target.name} is offline right now. Invite queued for 2 minutes.`,
          });
        }
        return;
      }

      if (type === 'team:invite_respond') {
        prunePendingLobbyInvites();
        const inviteId = typeof payload.inviteId === 'string' ? payload.inviteId : '';
        const accept = Boolean(payload.accept);
        const inv = pendingLobbyInvites.get(inviteId);
        if (!inv || inv.toIdNumber !== myId) {
          if (accept && typeof payload.teamCode === 'string') {
            const fallback = joinTeamRoomByCode(myId, payload.teamCode);
            if (!fallback.ok) {
              sendJson(ws, 'social:notice', { message: fallback.message });
            } else if (!fallback.alreadyMember) {
              sendJson(ws, 'social:notice', { message: `Joined team ${fallback.room.teamCode}.` });
            }
          }
          return;
        }

        pendingLobbyInvites.delete(inviteId);
        if (!accept) {
          sendToPlayer(inv.fromIdNumber, 'social:notice', {
            message: `${me.name} declined your lobby invite.`,
          });
          return;
        }

        const result = joinTeamRoomByCode(myId, inv.teamCode);
        if (!result.ok) {
          sendJson(ws, 'social:notice', { message: result.message });
          return;
        }
        sendJson(ws, 'social:notice', {
          message: result.alreadyMember
            ? `You are already in team lobby ${result.room.teamCode}.`
            : `Joined team ${result.room.teamCode}.`,
        });
        return;
      }

      if (type === 'team:leave') {
        leaveCurrentTeam(myId, true);
        schedulePersistSocial();
        return;
      }

      if (type === 'duel:start_party') {
        const team = ensurePlayerTeam(myId);
        const activeMembers = team.memberIds.filter((id) => isOnline(id));
        if (activeMembers.length > 2) {
          sendJson(ws, 'social:notice', {
            message: '1v1 Duel is for 2 players only. Reduce your team to 2 players.',
          });
          return;
        }
        const opponentId = activeMembers.find((id) => id !== myId);
        if (!opponentId) {
          sendJson(ws, 'social:notice', {
            message: 'No online friend in lobby yet. Entering 1v1 Duel queue...',
          });
          if (!duelQueue.includes(myId)) duelQueue.push(myId);
          pruneDuelQueue();
          while (duelQueue.length >= 2) {
            const p1 = duelQueue.shift()!;
            const p2 = duelQueue.shift()!;
            createDuelMatch(p1, p2);
          }
          if (duelQueue.includes(myId)) {
            sendJson(ws, 'duel:queued', {
              waiting: true,
              onlineCount: socketsById.size,
              duelQueueCount: duelQueue.length,
            });
          }
          broadcastServerStats();
          return;
        }
        createDuelMatch(myId, opponentId);
        broadcastServerStats();
        return;
      }

      if (type === 'duel:queue') {
        const team = ensurePlayerTeam(myId);
        const activeMembers = team.memberIds.filter((id) => isOnline(id));
        if (activeMembers.length > 2) {
          sendJson(ws, 'social:notice', {
            message: '1v1 Duel is for 2 players only. Reduce your team to 2 players.',
          });
          return;
        }
        // If exactly 2 online players are already in the same team lobby, match them immediately!
        const partyOpponent = activeMembers.find((id) => id !== myId && !playerDuelRoom.has(id));
        if (partyOpponent) {
          createDuelMatch(myId, partyOpponent);
          broadcastServerStats();
          return;
        }
        // Already in an active duel room? Re-send match snapshot cleanly
        const existingRoomId = playerDuelRoom.get(myId);
        if (existingRoomId && duelRooms.has(existingRoomId)) {
          broadcastDuelState(duelRooms.get(existingRoomId)!, 'duel:matched');
          return;
        }
        if (!duelQueue.includes(myId)) {
          duelQueue.push(myId);
        }
        pruneDuelQueue();
        while (duelQueue.length >= 2) {
          const p1 = duelQueue.shift()!;
          const p2 = duelQueue.shift()!;
          if (p1 !== p2 && isOnline(p1) && isOnline(p2)) {
            createDuelMatch(p1, p2);
          } else {
            if (isOnline(p1) && !playerDuelRoom.has(p1)) duelQueue.unshift(p1);
            if (isOnline(p2) && !playerDuelRoom.has(p2)) duelQueue.unshift(p2);
            break;
          }
        }
        if (duelQueue.includes(myId)) {
          sendJson(ws, 'duel:queued', {
            waiting: true,
            onlineCount: socketsById.size,
            duelQueueCount: duelQueue.length,
          });
        }
        broadcastServerStats();
        return;
      }

      if (type === 'duel:cancel_queue') {
        const idx = duelQueue.indexOf(myId);
        if (idx >= 0) duelQueue.splice(idx, 1);
        sendJson(ws, 'duel:queued', {
          waiting: false,
          onlineCount: socketsById.size,
          duelQueueCount: duelQueue.length,
        });
        broadcastServerStats();
        return;
      }

      if (type === 'duel:request_sync') {
        const roomId = playerDuelRoom.get(myId);
        if (!roomId) return;
        const room = duelRooms.get(roomId);
        if (!room) return;
        sendJson(ws, 'duel:state', buildDuelSnapshot(room));
        return;
      }

      if (type === 'duel:move') {
        const roomId = playerDuelRoom.get(myId);
        if (!roomId) return;
        const room = duelRooms.get(roomId);
        if (!room) return;
        const opponent = room.players.find((pl) => pl.idNumber !== myId);
        if (!opponent) return;
        sendToPlayer(opponent.idNumber, 'duel:opponent_move', {
          roomId,
          idNumber: myId,
          x: Number(payload.x) || 0,
          y: Number(payload.y) || 0,
          z: Number(payload.z) || 0,
          yaw: Number(payload.yaw) || 0,
          pitch: Number(payload.pitch) || 0,
          crouch: Boolean(payload.crouch),
          aiming: Boolean(payload.aiming),
          walkSpeed: Number(payload.walkSpeed) || 0,
          weaponId: sanitizePrimaryWeapon(payload.weaponId),
        });
        return;
      }

      if (type === 'duel:shoot') {
        const roomId = playerDuelRoom.get(myId);
        if (!roomId) return;
        const room = duelRooms.get(roomId);
        if (!room || room.phase !== 'fighting') return;
        const opponent = room.players.find((pl) => pl.idNumber !== myId);
        if (!opponent) return;
        sendToPlayer(opponent.idNumber, 'duel:opponent_shoot', {
          roomId,
          idNumber: myId,
          origin: payload.origin,
          dir: payload.dir,
          weaponId: sanitizePrimaryWeapon(payload.weaponId),
        });
        return;
      }

      if (type === 'duel:place_block') {
        const roomId = playerDuelRoom.get(myId);
        if (!roomId) return;
        const room = duelRooms.get(roomId);
        if (!room || room.phase !== 'fighting') return;
        const opponent = room.players.find((pl) => pl.idNumber !== myId);
        if (!opponent) return;
        sendToPlayer(opponent.idNumber, 'duel:opponent_block', {
          roomId,
          idNumber: myId,
          kind: payload.kind,
          x: Number(payload.x) || 0,
          y: Number(payload.y) || 0,
          z: Number(payload.z) || 0,
          vx: Number(payload.vx) || 0,
          vy: Number(payload.vy) || 0,
          vz: Number(payload.vz) || 0,
        });
        return;
      }

      if (type === 'duel:hit') {
        const roomId = playerDuelRoom.get(myId);
        if (!roomId) return;
        const room = duelRooms.get(roomId);
        if (!room || room.phase !== 'fighting') return;
        const shooter = room.players.find((pl) => pl.idNumber === myId);
        const target = room.players.find((pl) => pl.idNumber !== myId);
        if (!shooter || !target || !shooter.alive || !target.alive) return;

        const now = Date.now();
        const weaponId: PrimaryWeaponId = sanitizePrimaryWeapon(payload.weaponId);
        // Shotgun fires 12 pellets simultaneously, so allow tight burst arrivals while capping rifle/sniper fire rate
        const minIntervalMs = weaponId === 'awp' ? 850 : weaponId === 'm870' ? 10 : 85;
        if (now - shooter.lastHitAt < minIntervalMs) return;
        shooter.lastHitAt = now;

        const headshot = Boolean(payload.headshot);
        const baseDmg =
          weaponId === 'awp'
            ? headshot
              ? 160
              : 115
            : weaponId === 'm870'
              ? headshot
                ? 22
                : 14
              : headshot
                ? 64
                : 34;

        const reduction = headshot
          ? getHelmetHeadReduction(target.helmet)
          : getArmorTorsoReduction(target.armor);
        const dmg = Math.max(1, Math.round(baseDmg * (1 - reduction)));

        target.hp = Math.max(0, target.hp - dmg);
        if (target.hp <= 0) {
          target.alive = false;
          target.deaths += 1;
          shooter.kills += 1;
          shooter.roundWins += 1;
          room.roundWinnerId = shooter.idNumber;

          if (shooter.roundWins >= room.winsNeeded || room.round >= room.maxRounds) {
            room.phase = 'match_end';
            room.matchWinnerId = shooter.idNumber;
            broadcastDuelState(room, 'duel:match_end');
            clearDuelTimers(room);
            for (const pl of room.players) {
              playerDuelRoom.delete(pl.idNumber);
              const sp = players.get(pl.idNumber);
              if (sp) sp.inMatch = false;
            }
            duelRooms.delete(roomId);
          } else {
            room.phase = 'round_end';
            broadcastDuelState(room, 'duel:round_end');
            room.timer = setTimeout(() => {
              if (!duelRooms.has(roomId)) return;
              room.round += 1;
              beginDuelRound(room);
            }, 2600);
          }
        } else {
          broadcastDuelState(room, 'duel:state');
        }
        return;
      }

      if (type === 'duel:leave') {
        finishDuelForfeit(myId);
      }
    });

    ws.on('close', () => {
      const idNumber = socketPlayerId.get(ws);
      if (!idNumber) return;
      const set = socketsById.get(idNumber);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          socketsById.delete(idNumber);
          const qIdx = duelQueue.indexOf(idNumber);
          if (qIdx >= 0) duelQueue.splice(qIdx, 1);
          finishDuelForfeit(idNumber);
          const p = players.get(idNumber);
          if (p) p.inMatch = false;
          notifyFriendsPresence(idNumber);
          broadcastServerStats();

          // Grace window before removing disconnected player from team lobby
          const prevTimer = disconnectTimers.get(idNumber);
          if (prevTimer) clearTimeout(prevTimer);
          const timer = setTimeout(() => {
            disconnectTimers.delete(idNumber);
            if (!isOnline(idNumber)) {
              leaveCurrentTeam(idNumber, false);
              schedulePersistSocial();
            }
          }, TEAM_DISCONNECT_GRACE_MS);
          disconnectTimers.set(idNumber, timer);
        }
      }
    });
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    !fs.existsSync(path.resolve(process.cwd(), 'node_modules', 'vite'));

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true' ? { server } : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir, { index: 'index.html' }));
    app.use((req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API endpoint not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Block Force server listening on http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'})`,
    );
  });

  const inactivePurgeTimer = setInterval(() => {
    purgeInactiveAccounts();
  }, INACTIVE_PURGE_INTERVAL_MS);
  inactivePurgeTimer.unref?.();

  const shutdown = () => {
    clearInterval(wsHeartbeat);
    clearInterval(inactivePurgeTimer);
    persistSocialNow();
    wss.close();
    server.close(() => process.exit(0));
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

void startServer();
