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
  private currentAccount: PlayerAccount | null = null;
  private currentSessionToken: string | null = null;
  private intentionalClose = false;
  public connected = false;

  public connect(account: PlayerAccount, sessionToken?: string | null) {
    this.currentAccount = account;
    if (sessionToken !== undefined) this.currentSessionToken = sessionToken;
    this.intentionalClose = false;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send('player:register', this.buildProfilePayload(account, this.currentSessionToken));
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.connected = true;
      this.emit('ws:status', { connected: true });
      if (this.currentAccount) {
        this.send('player:register', this.buildProfilePayload(this.currentAccount, this.currentSessionToken));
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
      this.emit('ws:status', { connected: false });
      if (!this.intentionalClose && this.currentAccount) {
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => {
          if (this.currentAccount) {
            this.connect(this.currentAccount, this.currentSessionToken);
          }
        }, 1500);
      }
    };

    ws.onerror = () => {
      // Handled by onclose reconnect
    };
  }

  public disconnect() {
    this.intentionalClose = true;
    this.currentAccount = null;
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

  public send(type: string, payload: unknown = {}) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, payload }));
    }
  }

  public searchPlayers(query: string) {
    this.send('social:search', { query });
  }

  public sendFriendRequest(toIdNumber: string) {
    this.send('social:friend_request', { toIdNumber });
  }

  public respondFriendRequest(requestId: string, accept: boolean) {
    this.send('social:friend_respond', { requestId, accept });
  }

  public removeFriend(friendIdNumber: string) {
    this.send('social:remove_friend', { friendIdNumber });
  }

  public joinTeamCode(teamCode: string) {
    this.send('team:join_code', { teamCode });
  }

  public inviteFriendToLobby(toIdNumber: string) {
    this.send('team:invite_friend', { toIdNumber });
  }

  public leaveTeam() {
    this.send('team:leave', {});
  }

  public startPartyDuel() {
    this.send('duel:start_party', {});
  }

  public joinDuelQueue() {
    this.send('duel:queue', {});
  }

  public cancelDuelQueue() {
    this.send('duel:cancel_queue', {});
  }

  public sendDuelMove(packet: Omit<DuelTransformPacket, 'idNumber'>) {
    this.send('duel:move', packet);
  }

  public sendDuelShoot(
    roomId: string,
    origin: [number, number, number],
    dir: [number, number, number],
    weaponId: PrimaryWeaponId,
  ) {
    this.send('duel:shoot', { roomId, origin, dir, weaponId });
  }

  public sendDuelHit(roomId: string, weaponId: PrimaryWeaponId, headshot: boolean) {
    this.send('duel:hit', { roomId, weaponId, headshot });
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
    this.send('duel:place_block', { roomId, kind, x, y, z, vx, vy, vz });
  }

  public leaveDuel() {
    this.send('duel:leave', {});
  }

  private buildProfilePayload(account: PlayerAccount, sessionToken: string | null) {
    return {
      idNumber: account.idNumber,
      sessionToken,
      name: account.name,
      level: account.level,
      wardrobe: account.wardrobe,
      primaryWeapon: account.loadout.primary,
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
