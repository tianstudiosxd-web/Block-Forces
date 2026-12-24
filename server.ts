import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';

type PrimaryWeaponId = 'ak47' | 'awp';

interface WardrobeConfig {
  skin: string;
  headgear: string;
  weaponFinish: string;
}

interface StoredPlayer {
  idNumber: string;
  uid: string | null;
  name: string;
  level: number;
  wardrobe: WardrobeConfig;
  primaryWeapon: PrimaryWeaponId;
  teamCode: string;
  inMatch: boolean;
  updatedAt: number;
}

interface StoredFriendRequest {
  id: string;
  fromIdNumber: string;
  fromUid: string | null;
  fromName: string;
  fromLevel: number;
  fromWardrobe: WardrobeConfig;
  fromPrimaryWeapon: PrimaryWeaponId;
  toIdNumber: string;
  toUid: string | null;
  toName: string;
  createdAt: number;
}

interface PersistedSocialData {
  players: Record<string, StoredPlayer>;
  friends: Record<string, string[]>;
  requests: StoredFriendRequest[];
}

interface TeamRoom {
  teamCode: string;
  hostIdNumber: string;
  memberIds: string[];
}

interface DuelPlayerState {
  idNumber: string;
  name: string;
  level: number;
  wardrobe: WardrobeConfig;
  primaryWeapon: PrimaryWeaponId;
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

const PORT = 3000;
const SOCIAL_STORE_PATH = path.resolve(process.cwd(), '.blockforce_social.json');

const players = new Map<string, StoredPlayer>();
const friendsMap = new Map<string, Set<string>>();
const pendingRequests = new Map<string, StoredFriendRequest>();
const socketsById = new Map<string, Set<WebSocket>>();
const socketPlayerId = new WeakMap<WebSocket, string>();
const teams = new Map<string, TeamRoom>();
const duelRooms = new Map<string, DuelRoom>();
const playerDuelRoom = new Map<string, string>();
const duelQueue: string[] = [];

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Operator';
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 18);
  return cleaned.length >= 2 ? cleaned : 'Operator';
}

function sanitizeId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  return cleaned;
}

function sanitizeWardrobe(raw: unknown): WardrobeConfig {
  const w = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    skin: typeof w.skin === 'string' ? w.skin.slice(0, 32) : 'steve_forge',
    headgear: typeof w.headgear === 'string' ? w.headgear.slice(0, 32) : 'tactical_goggles',
    weaponFinish: typeof w.weaponFinish === 'string' ? w.weaponFinish.slice(0, 32) : 'classic',
  };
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

function loadPersistedSocial() {
  try {
    if (!fs.existsSync(SOCIAL_STORE_PATH)) return;
    const raw = fs.readFileSync(SOCIAL_STORE_PATH, 'utf8');
    const data = JSON.parse(raw) as Partial<PersistedSocialData>;
    if (data.players && typeof data.players === 'object') {
      for (const [id, p] of Object.entries(data.players)) {
        if (p && typeof p.idNumber === 'string' && typeof p.name === 'string') {
          players.set(id, {
            ...p,
            teamCode: p.teamCode || generateTeamCode(),
            inMatch: false,
          });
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
          pendingRequests.set(req.id, req);
        }
      }
    }
  } catch {
    // Ignore malformed local store gracefully
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePersistSocial() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const payload: PersistedSocialData = {
        players: Object.fromEntries(players.entries()),
        friends: Object.fromEntries(
          Array.from(friendsMap.entries()).map(([k, v]) => [k, Array.from(v)]),
        ),
        requests: Array.from(pendingRequests.values()),
      };
      fs.writeFileSync(SOCIAL_STORE_PATH, JSON.stringify(payload), 'utf8');
    } catch {
      // Ignore write failure gracefully
    }
  }, 350);
}

loadPersistedSocial();

function isOnline(idNumber: string): boolean {
  const set = socketsById.get(idNumber);
  return Boolean(set && set.size > 0);
}

function toPublicSummary(p: StoredPlayer) {
  return {
    idNumber: p.idNumber,
    uid: p.uid,
    name: p.name,
    level: p.level,
    wardrobe: p.wardrobe,
    primaryWeapon: p.primaryWeapon,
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

function ensurePlayerTeam(idNumber: string): TeamRoom {
  const p = players.get(idNumber);
  if (p && p.teamCode && teams.has(p.teamCode)) {
    const existing = teams.get(p.teamCode)!;
    if (existing.memberIds.includes(idNumber)) return existing;
  }
  const code = p?.teamCode && !teams.has(p.teamCode) ? p.teamCode : generateTeamCode();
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

function leaveCurrentTeam(idNumber: string, createFresh = true) {
  const p = players.get(idNumber);
  if (!p) return;
  const oldCode = p.teamCode;
  const oldRoom = teams.get(oldCode);
  if (oldRoom) {
    oldRoom.memberIds = oldRoom.memberIds.filter((id) => id !== idNumber);
    if (oldRoom.memberIds.length === 0) {
      teams.delete(oldCode);
    } else {
      if (oldRoom.hostIdNumber === idNumber) {
        oldRoom.hostIdNumber = oldRoom.memberIds[0];
      }
      broadcastTeam(oldRoom);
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

function broadcastDuelState(room: DuelRoom, type = 'duel:state') {
  const snapshot = {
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
      slot: pl.slot,
      hp: pl.hp,
      maxHp: pl.maxHp,
      alive: pl.alive,
      kills: pl.kills,
      deaths: pl.deaths,
      roundWins: pl.roundWins,
    })),
  };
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

  // Clean up any stale duel room links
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
  beginDuelRound(room);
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
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, onlinePlayers: socketsById.size });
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

  wss.on('connection', (ws) => {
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
        const existing = players.get(idNumber);
        const primaryWeapon: PrimaryWeaponId =
          payload.primaryWeapon === 'awp' ? 'awp' : 'ak47';
        const profile: StoredPlayer = {
          idNumber,
          uid: typeof payload.uid === 'string' ? payload.uid.slice(0, 128) : existing?.uid ?? null,
          name: sanitizeName(payload.name),
          level:
            typeof payload.level === 'number' && Number.isFinite(payload.level)
              ? Math.max(1, Math.round(payload.level))
              : existing?.level ?? 1,
          wardrobe: sanitizeWardrobe(payload.wardrobe),
          primaryWeapon,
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

        const team = ensurePlayerTeam(idNumber);
        schedulePersistSocial();
        broadcastTeam(team);
        sendFriendsSnapshot(idNumber);
        notifyFriendsPresence(idNumber);
        return;
      }

      const myId = socketPlayerId.get(ws);
      if (!myId) return;
      const me = players.get(myId);
      if (!me) return;

      if (type === 'player:update') {
        if (typeof payload.name === 'string') me.name = sanitizeName(payload.name);
        if (typeof payload.level === 'number') me.level = Math.max(1, Math.round(payload.level));
        if (payload.wardrobe) me.wardrobe = sanitizeWardrobe(payload.wardrobe);
        if (payload.primaryWeapon === 'awp' || payload.primaryWeapon === 'ak47') {
          me.primaryWeapon = payload.primaryWeapon;
        }
        if (typeof payload.uid === 'string') me.uid = payload.uid.slice(0, 128);
        me.updatedAt = Date.now();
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
          sendJson(ws, 'social:notice', { message: 'Player tidak ditemukan.' });
          return;
        }
        const myFriends = friendsMap.get(myId);
        if (myFriends?.has(targetId)) {
          sendJson(ws, 'social:notice', { message: `${target.name} sudah ada di daftar teman.` });
          return;
        }

        // If target already sent us a request, auto-accept!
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
          sendJson(ws, 'social:notice', { message: `${target.name} kini menjadi temanmu.` });
          return;
        }

        const reqId = `${myId}_${targetId}`;
        const reqItem: StoredFriendRequest = {
          id: reqId,
          fromIdNumber: me.idNumber,
          fromUid: me.uid,
          fromName: me.name,
          fromLevel: me.level,
          fromWardrobe: me.wardrobe,
          fromPrimaryWeapon: me.primaryWeapon,
          toIdNumber: target.idNumber,
          toUid: target.uid,
          toName: target.name,
          createdAt: Date.now(),
        };
        pendingRequests.set(reqId, reqItem);
        schedulePersistSocial();
        sendFriendsSnapshot(myId);
        sendFriendsSnapshot(targetId);
        sendToPlayer(targetId, 'social:friend_request_popup', reqItem);
        sendJson(ws, 'social:notice', { message: `Permintaan teman terkirim ke ${target.name}.` });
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
        const rawCode = typeof payload.teamCode === 'string' ? payload.teamCode : '';
        let normalized = rawCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
        if (normalized.length === 4 && !normalized.startsWith('BF-')) {
          normalized = `BF-${normalized}`;
        }
        const targetRoom = teams.get(normalized);
        if (!targetRoom) {
          sendJson(ws, 'social:notice', { message: 'Kode tim tidak ditemukan atau sudah bubar.' });
          return;
        }
        if (targetRoom.memberIds.includes(myId)) {
          sendJson(ws, 'social:notice', { message: 'Kamu sudah berada di lobi tim ini.' });
          return;
        }
        if (targetRoom.memberIds.length >= 4) {
          sendJson(ws, 'social:notice', { message: 'Lobi tim sudah penuh (maks 4 pemain).' });
          return;
        }

        leaveCurrentTeam(myId, false);
        me.teamCode = targetRoom.teamCode;
        targetRoom.memberIds.push(myId);
        schedulePersistSocial();
        broadcastTeam(targetRoom);
        sendJson(ws, 'social:notice', { message: `Berhasil bergabung ke tim ${targetRoom.teamCode}.` });
        return;
      }

      if (type === 'team:invite_friend') {
        const targetId = sanitizeId(payload.toIdNumber);
        const target = players.get(targetId);
        if (!target || !isOnline(targetId)) {
          sendJson(ws, 'social:notice', { message: 'Teman sedang offline.' });
          return;
        }
        const team = ensurePlayerTeam(myId);
        if (team.memberIds.length >= 4) {
          sendJson(ws, 'social:notice', { message: 'Lobi tim sudah penuh (maks 4 pemain).' });
          return;
        }
        sendToPlayer(targetId, 'team:invite_popup', {
          id: `inv_${myId}_${Date.now()}`,
          fromIdNumber: me.idNumber,
          fromName: me.name,
          fromLevel: me.level,
          teamCode: team.teamCode,
          createdAt: Date.now(),
        });
        sendJson(ws, 'social:notice', { message: `Undangan lobi dikirim ke ${target.name}.` });
        return;
      }

      if (type === 'team:leave') {
        leaveCurrentTeam(myId, true);
        schedulePersistSocial();
        return;
      }

      if (type === 'duel:start_party') {
        const team = ensurePlayerTeam(myId);
        if (team.hostIdNumber !== myId) {
          sendJson(ws, 'social:notice', { message: 'Hanya host lobi yang bisa memulai Duel.' });
          return;
        }
        if (team.memberIds.length > 2) {
          sendJson(ws, 'social:notice', {
            message: 'Mode Duel 1v1 hanya untuk 2 pemain. Kurangi anggota tim menjadi 2 orang.',
          });
          return;
        }
        const opponentId = team.memberIds.find((id) => id !== myId && isOnline(id));
        if (!opponentId) {
          sendJson(ws, 'social:notice', {
            message: 'Belum ada teman online di lobi. Masuk antrean Duel cepat...',
          });
          if (!duelQueue.includes(myId)) duelQueue.push(myId);
          sendJson(ws, 'duel:queued', { waiting: true });
          if (duelQueue.length >= 2) {
            const p1 = duelQueue.shift()!;
            const p2 = duelQueue.shift()!;
            createDuelMatch(p1, p2);
          }
          return;
        }
        createDuelMatch(myId, opponentId);
        return;
      }

      if (type === 'duel:queue') {
        const team = ensurePlayerTeam(myId);
        if (team.memberIds.length > 2) {
          sendJson(ws, 'social:notice', {
            message: 'Mode Duel 1v1 hanya untuk 2 pemain. Kurangi anggota tim menjadi 2 orang.',
          });
          return;
        }
        if (!duelQueue.includes(myId)) {
          duelQueue.push(myId);
        }
        sendJson(ws, 'duel:queued', { waiting: true });
        while (duelQueue.length >= 2) {
          const p1 = duelQueue.shift()!;
          const p2 = duelQueue.shift()!;
          if (p1 !== p2 && isOnline(p1) && isOnline(p2)) {
            createDuelMatch(p1, p2);
          } else {
            if (isOnline(p1)) duelQueue.unshift(p1);
            break;
          }
        }
        return;
      }

      if (type === 'duel:cancel_queue') {
        const idx = duelQueue.indexOf(myId);
        if (idx >= 0) duelQueue.splice(idx, 1);
        sendJson(ws, 'duel:queued', { waiting: false });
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
          weaponId: payload.weaponId === 'awp' ? 'awp' : 'ak47',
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
          weaponId: payload.weaponId === 'awp' ? 'awp' : 'ak47',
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
        const weaponId: PrimaryWeaponId = payload.weaponId === 'awp' ? 'awp' : 'ak47';
        const minIntervalMs = weaponId === 'awp' ? 850 : 85;
        if (now - shooter.lastHitAt < minIntervalMs) return;
        shooter.lastHitAt = now;

        const headshot = Boolean(payload.headshot);
        const dmg =
          weaponId === 'awp'
            ? headshot
              ? 160
              : 115
            : headshot
              ? 64
              : 34;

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
          const team = teams.get(p?.teamCode ?? '');
          if (team) broadcastTeam(team);
          notifyFriendsPresence(idNumber);
        }
      }
    });
  });

  app.use((_req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });

  if (process.env.NODE_ENV !== 'production') {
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
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Block Force server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
