import express, { type Request, type Response } from 'express';
import http, { type IncomingMessage } from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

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

interface PersistedAccountData {
  accounts?: Record<string, StoredAccount>;
  sessions?: Record<string, StoredSession>;
}

const PORT = Number(process.env.PORT) || 3000;
const STORE_PATH = process.env.SOCIAL_STORE_PATH?.trim()
  ? path.resolve(process.env.SOCIAL_STORE_PATH.trim())
  : path.resolve(process.cwd(), '.blockforce_social.json');
const SESSION_COOKIE_NAME = 'bf_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const INACTIVE_ACCOUNT_TTL_MS = 30 * 24 * 60 * 60 * 1000; // Auto-purge accounts inactive for 30+ days
const INACTIVE_PURGE_INTERVAL_MS = 6 * 60 * 60 * 1000; // Check every 6 hours
const AUTH_RATE_WINDOW_MS = 60 * 1000;
const AUTH_RATE_MAX = 25;
const DUMMY_SALT = crypto.randomBytes(16).toString('hex');

const accountsById = new Map<string, StoredAccount>();
const accountsByUsername = new Map<string, StoredAccount>();
const sessions = new Map<string, StoredSession>();
const authRateMap = new Map<string, { count: number; resetAt: number }>();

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
    if (!accountsById.has(id)) return id;
  }
  return `${Math.floor(10000000 + Math.random() * 89999999)}`;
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
  schedulePersist();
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

function resolveSessionToken(req: IncomingMessage): string | null {
  const bearer = extractBearerToken(req);
  if (bearer) return bearer;
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  return cookieToken && cookieToken.length >= 16 ? cookieToken : null;
}

function getAuthenticatedAccount(req: IncomingMessage): { token: string; account: StoredAccount } | null {
  const token = resolveSessionToken(req);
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

function loadPersistedAccounts() {
  try {
    if (!fs.existsSync(STORE_PATH)) return;
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const data = JSON.parse(raw) as PersistedAccountData;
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
  } catch {
    // Ignore malformed local store gracefully
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function writeStoreSync() {
  try {
    pruneExpiredSessions();
    fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
    const payload: PersistedAccountData = {
      accounts: Object.fromEntries(accountsById.entries()),
      sessions: Object.fromEntries(sessions.entries()),
    };
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch {
    // Ignore write failure gracefully
  }
}

function persistNow() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  writeStoreSync();
}

function schedulePersist() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    writeStoreSync();
  }, 250);
}

function purgeInactiveAccounts(): number {
  const now = Date.now();
  const toDelete: StoredAccount[] = [];
  for (const acc of accountsById.values()) {
    if (now - acc.lastActiveAt >= INACTIVE_ACCOUNT_TTL_MS) {
      toDelete.push(acc);
    }
  }
  if (toDelete.length === 0) return 0;

  const purgedIds = new Set(toDelete.map((a) => a.idNumber));
  for (const acc of toDelete) {
    accountsById.delete(acc.idNumber);
    accountsByUsername.delete(acc.usernameLower);
  }
  for (const [token, sess] of sessions.entries()) {
    if (purgedIds.has(sess.idNumber)) {
      sessions.delete(token);
    }
  }
  persistNow();
  return toDelete.length;
}

loadPersistedAccounts();
purgeInactiveAccounts();

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '128kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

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

      const token = createSession(idNumber);
      setSessionCookie(req, res, token);
      persistNow();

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
      persistNow();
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
    schedulePersist();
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
      persistNow();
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
    schedulePersist();
    res.json({ ok: true, account: buildPublicAccountResponse(acc) });
  });

  const server = http.createServer(app);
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
    clearInterval(inactivePurgeTimer);
    persistNow();
    server.close(() => process.exit(0));
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

void startServer();
