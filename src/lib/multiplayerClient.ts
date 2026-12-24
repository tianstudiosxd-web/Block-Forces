import type {
  DuelRoomSnapshot,
  DuelTransformPacket,
  FriendRequestItem,
  LobbyInviteItem,
  PlayerAccount,
  PrimaryWeaponId,
  PublicPlayerSummary,
  TeamLobbyState,
} from '../types/blockForce';

type WsMessageHandler = (type: string, payload: unknown) => void;

class MultiplayerClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<WsMessageHandler>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingMessages: Array<{ type: string; payload: unknown }> = [];
  private currentAccount: PlayerAccount | null = null;
  private currentSessionToken: string | null = null;
  private intentionalClose = false;
  private failedAttempts = 0;
  public connected = false;
  public offline = false;

  public connect(account: PlayerAccount, sessionToken?: string | null) {
    this.currentAccount = account;
    if (sessionToken !== undefined) this.currentSessionToken = sessionToken;
    this.intentionalClose = false;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendRaw('player:register', this.buildProfilePayload(account, this.currentSessionToken));
      this.flushPending();
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      return;
    }

    const configuredWsUrl = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
    let url: string;
    if (configuredWsUrl) {
      url = configuredWsUrl;
    } else {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      let host = window.location.host;
      if (window.location.port === '3000' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
        // In preview runner environments, route WS to port 3000 explicitly if needed
        host = `${window.location.hostname}:3000`;
      }
      url = `${proto}//${host}/ws`;
    }
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.handleFailure();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      this.connected = true;
      this.offline = false;
      this.failedAttempts = 0;
      this.emit('ws:status', { connected: true, offline: false });
      if (this.currentAccount) {
        this.sendRaw(
          'player:register',
          this.buildProfilePayload(this.currentAccount, this.currentSessionToken),
        );
        this.flushPending();
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as { type: string; payload: unknown };
        if (msg?.type) {
          this.emit(msg.type, msg.payload);
        }
      } catch {
        // Ignore malformed packets
      }
    };

    ws.onclose = () => {
      this.connected = false;
      this.ws = null;
      if (this.intentionalClose || !this.currentAccount) {
        this.emit('ws:status', { connected: false, offline: false });
        return;
      }
      this.handleFailure();
    };

    ws.onerror = () => {
      // Handled by onclose reconnect
    };
  }

  private handleFailure() {
    this.failedAttempts += 1;
    const isOffline = this.failedAttempts >= 3;
    this.offline = isOffline;
    this.emit('ws:status', { connected: false, offline: isOffline });
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    const delay = isOffline ? 6000 : 1400;
    this.reconnectTimer = setTimeout(() => {
      if (this.currentAccount && !this.intentionalClose) {
        this.connect(this.currentAccount, this.currentSessionToken);
      }
    }, delay);
  }

  public reconnectNow() {
    if (!this.currentAccount) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.failedAttempts = 0;
    this.offline = false;
    this.emit('ws:status', { connected: this.connected, offline: false });
    this.connect(this.currentAccount, this.currentSessionToken);
  }

  public disconnect() {
    this.intentionalClose = true;
    this.currentAccount = null;
    this.pendingMessages = [];
    this.failedAttempts = 0;
    this.offline = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
  }

  public updateProfile(account: PlayerAccount, sessionToken?: string | null) {
    this.currentAccount = account;
    if (sessionToken !== undefined) this.currentSessionToken = sessionToken;
    this.send('player:update', this.buildProfilePayload(account, this.currentSessionToken));
  }

  public subscribe(handler: WsMessageHandler): () => void {
    this.listeners.add(handler);
    return () => {
      this.listeners.delete(handler);
    };
  }

  private sendRaw(type: string, payload: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, payload }));
      return true;
    }
    return false;
  }

  private flushPending() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const queue = this.pendingMessages.splice(0, this.pendingMessages.length);
    for (const item of queue) {
      this.ws.send(JSON.stringify(item));
    }
  }

  public send(type: string, payload: unknown = {}): boolean {
    if (this.sendRaw(type, payload)) {
      return true;
    }
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      // Queue non-realtime social/match actions until socket finishes opening
      if (type !== 'duel:move' && type !== 'duel:shoot' && type !== 'duel:place_block') {
        if (this.pendingMessages.length < 20) {
          this.pendingMessages.push({ type, payload });
        }
      }
      return true;
    }
    return false;
  }

  public searchPlayers(query: string): boolean {
    return this.send('social:search', { query });
  }

  public sendFriendRequest(toIdNumber: string): boolean {
    return this.send('social:friend_request', { toIdNumber });
  }

  public respondFriendRequest(requestId: string, accept: boolean): boolean {
    return this.send('social:friend_respond', { requestId, accept });
  }

  public removeFriend(friendIdNumber: string): boolean {
    return this.send('social:remove_friend', { friendIdNumber });
  }

  public joinTeamCode(teamCode: string): boolean {
    return this.send('team:join_code', { teamCode });
  }

  public kickMember(targetIdNumber: string): boolean {
    return this.send('team:kick', { targetIdNumber });
  }

  public regenerateTeamCode(): boolean {
    return this.send('team:regenerate_code', {});
  }

  public inviteFriendToLobby(toIdNumber: string): boolean {
    return this.send('team:invite_friend', { toIdNumber });
  }

  public respondLobbyInvite(inviteId: string, accept: boolean, teamCode?: string): boolean {
    return this.send('team:invite_respond', { inviteId, accept, teamCode });
  }

  public leaveTeam(): boolean {
    return this.send('team:leave', {});
  }

  public startPartyDuel(): boolean {
    return this.send('duel:start_party', {});
  }

  public joinDuelQueue(): boolean {
    return this.send('duel:queue', {});
  }

  public cancelDuelQueue(): boolean {
    return this.send('duel:cancel_queue', {});
  }

  public requestDuelSync(): boolean {
    return this.send('duel:request_sync', {});
  }

  public sendDuelMove(packet: Omit<DuelTransformPacket, 'idNumber'>) {
    this.sendRaw('duel:move', packet);
  }

  public sendDuelShoot(
    roomId: string,
    origin: [number, number, number],
    dir: [number, number, number],
    weaponId: PrimaryWeaponId,
  ) {
    this.sendRaw('duel:shoot', { roomId, origin, dir, weaponId });
  }

  public sendDuelHit(roomId: string, weaponId: PrimaryWeaponId, headshot: boolean) {
    this.sendRaw('duel:hit', { roomId, weaponId, headshot });
  }

  public sendDuelPlaceBlock(
    roomId: string,
    kind: string,
    x: number,
    y: number,
    z: number,
    vx = 0,
    vy = 0,
    vz = 0,
  ) {
    this.sendRaw('duel:place_block', { roomId, kind, x, y, z, vx, vy, vz });
  }

  public leaveDuel() {
    this.sendRaw('duel:leave', {});
  }

  private buildProfilePayload(account: PlayerAccount, sessionToken: string | null) {
    return {
      idNumber: account.idNumber,
      sessionToken,
      name: account.name,
      level: account.level,
      wardrobe: account.wardrobe,
      primaryWeapon: account.loadout.primary,
      armor: account.loadout.armor,
      helmet: account.loadout.helmet,
    };
  }

  private emit(type: string, payload: unknown) {
    for (const handler of this.listeners) {
      handler(type, payload);
    }
  }
}

export const multiplayerClient = new MultiplayerClient();

export interface SocialStatePayload {
  friends: PublicPlayerSummary[];
  incomingRequests: FriendRequestItem[];
  outgoingRequests: FriendRequestItem[];
}

export type {
  DuelRoomSnapshot,
  DuelTransformPacket,
  FriendRequestItem,
  LobbyInviteItem,
  PublicPlayerSummary,
  TeamLobbyState,
};
