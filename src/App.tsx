import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, RefreshCw, Swords, X } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BlockForceIntro } from './components/BlockForceIntro';
import { BlockForceLogin } from './components/BlockForceLogin';
import { BlockForceMenu } from './components/BlockForceMenu';
import { BlockForceGame } from './components/BlockForceGame';
import { FriendRequestToast, type PopupAlert } from './components/FriendRequestToast';
import type {
  DuelRoomSnapshot,
  FriendRequestItem,
  GameModeId,
  GameResult,
  GameSettings,
  LoadoutConfig,
  LobbyInviteItem,
  PlayerAccount,
  PublicPlayerSummary,
  TeamLobbyState,
  WardrobeConfig,
} from './types/blockForce';
import {
  addXpAndCoins,
  applyMatchResult,
  clearAccount,
  getArenaMapSpec,
  loadAccount,
  saveAccount,
} from './lib/blockForceStore';
import {
  fetchActiveSession,
  getSessionToken,
  loginGameAccount,
  logoutGameAccount,
  registerGameAccount,
  syncGameAccount,
} from './lib/gameAuth';
import { multiplayerClient, type SocialStatePayload } from './lib/multiplayerClient';
import { preloadWeaponAssets } from './lib/bedrockModel';
import { soundEngine } from './lib/soundEngine';

type Screen = 'intro' | 'login' | 'menu' | 'skirmish' | 'target_range' | 'duel';

export default function App() {
  const [screen, setScreen] = useState<Screen>('intro');
  const [account, setAccount] = useState<PlayerAccount | null>(() => loadAccount());
  const [loginNotice, setLoginNotice] = useState('');
  const [loginMode, setLoginMode] = useState<'register' | 'login'>('register');

  // Realtime WebSocket multiplayer & social state (zero Firebase)
  const [wsConnected, setWsConnected] = useState(false);
  const [wsOffline, setWsOffline] = useState(false);
  const [serverStats, setServerStats] = useState<{ onlineCount: number; duelQueueCount: number }>({
    onlineCount: 0,
    duelQueueCount: 0,
  });
  const [team, setTeam] = useState<TeamLobbyState | null>(null);
  const [friends, setFriends] = useState<PublicPlayerSummary[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestItem[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestItem[]>([]);
  const [searchResults, setSearchResults] = useState<PublicPlayerSummary[]>([]);
  const [socialNotice, setSocialNotice] = useState('');
  const [popupQueue, setPopupQueue] = useState<PopupAlert[]>([]);

  // Duel 1v1 state
  const [duelRoom, setDuelRoom] = useState<DuelRoomSnapshot | null>(null);
  const [duelSearching, setDuelSearching] = useState(false);
  const [matchFound, setMatchFound] = useState(false);
  const [copiedDuelCode, setCopiedDuelCode] = useState(false);

  const seenPopupIdsRef = useRef<Set<string>>(new Set());
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const accountRef = useRef<PlayerAccount | null>(account);
  accountRef.current = account;
  const teamRef = useRef<TeamLobbyState | null>(team);
  teamRef.current = team;
  const botMatchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const botEnterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const duelEnterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingLobbyCodeRef = useRef<string | null>(null);

  const showNotice = useCallback((message: string) => {
    setSocialNotice(message);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      setSocialNotice('');
    }, 3600);
  }, []);

  const enqueuePopup = useCallback((alert: PopupAlert) => {
    const id = alert.data.id;
    if (seenPopupIdsRef.current.has(id)) return;
    seenPopupIdsRef.current.add(id);
    setPopupQueue((prev) => {
      if (prev.some((p) => p.data.id === id)) return prev;
      return [...prev, alert];
    });
  }, []);

  useEffect(() => {
    if (account) {
      soundEngine.configure(account.settings.sfxEnabled, account.settings.masterVolume);
    }
  }, [account]);

  // Capture shareable ?lobby=BF-XXXX query parameter once on boot
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const code = url.searchParams.get('lobby')?.trim();
      if (code) {
        pendingLobbyCodeRef.current = code;
        url.searchParams.delete('lobby');
        const nextUrl = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // Ignore invalid URL environments
    }
  }, []);

  // Auto-join pending lobby invite link once connected inside menu
  useEffect(() => {
    if (!wsConnected || !account || screen !== 'menu') return;
    const code = pendingLobbyCodeRef.current;
    if (!code) return;
    pendingLobbyCodeRef.current = null;
    multiplayerClient.joinTeamCode(code);
    showNotice(`Joining lobby ${code}...`);
  }, [wsConnected, account, screen, showNotice]);

  // Sync authoritative duel room snapshot immediately when duel arena mounts
  useEffect(() => {
    if (screen === 'duel' && wsConnected) {
      multiplayerClient.requestDuelSync();
    }
  }, [screen, wsConnected]);

  // Hydrate server session on boot (via HttpOnly cookie) if present
  useEffect(() => {
    let active = true;
    void fetchActiveSession(accountRef.current).then((serverAccount) => {
      if (!active || !serverAccount) return;
      setAccount(serverAccount);
      if (multiplayerClient.connected) {
        multiplayerClient.connect(serverAccount, getSessionToken());
      }
    });
    return () => {
      active = false;
      if (botMatchTimerRef.current) clearTimeout(botMatchTimerRef.current);
      if (botEnterTimerRef.current) clearTimeout(botEnterTimerRef.current);
      if (duelEnterTimerRef.current) clearTimeout(duelEnterTimerRef.current);
    };
  }, []);

  // Sync updated profile to server account store & WebSocket
  useEffect(() => {
    if (!account) return;
    if (multiplayerClient.connected) {
      multiplayerClient.updateProfile(account, getSessionToken());
    }
    const timer = setTimeout(() => {
      void syncGameAccount(account);
    }, 500);
    return () => clearTimeout(timer);
  }, [account]);

  // Connect WebSocket multiplayer client whenever player account is active
  useEffect(() => {
    if (!account) {
      multiplayerClient.disconnect();
      setWsConnected(false);
      setTeam(null);
      return;
    }

    const unsub = multiplayerClient.subscribe((type, payload) => {
      if (type === 'ws:status') {
        const s = payload as { connected?: boolean; offline?: boolean };
        setWsConnected(Boolean(s.connected));
        setWsOffline(Boolean(s.offline));
        if (!s.connected && s.offline) {
          setDuelSearching(false);
        }
        return;
      }
      if (type === 'server:stats') {
        const s = payload as { onlineCount?: number; duelQueueCount?: number };
        setServerStats({
          onlineCount: Number(s.onlineCount) || 0,
          duelQueueCount: Number(s.duelQueueCount) || 0,
        });
        return;
      }
      if (type === 'auth:required') {
        const s = payload as { message?: string };
        setLoginMode('login');
        setLoginNotice(
          s.message || 'Please sign in again with your username and password.',
        );
        setScreen('login');
        return;
      }
      if (type === 'team:state') {
        setTeam(payload as TeamLobbyState);
        return;
      }
      if (type === 'social:state') {
        const s = payload as SocialStatePayload;
        setFriends(s.friends ?? []);
        setIncomingRequests(s.incomingRequests ?? []);
        setOutgoingRequests(s.outgoingRequests ?? []);
        return;
      }
      if (type === 'social:search_results') {
        const s = payload as { results?: PublicPlayerSummary[] };
        setSearchResults(s.results ?? []);
        return;
      }
      if (type === 'social:notice') {
        const s = payload as { message?: string };
        if (s.message) showNotice(s.message);
        return;
      }
      if (type === 'social:friend_request_popup') {
        const req = payload as FriendRequestItem;
        if (req?.id) {
          enqueuePopup({ kind: 'friend_request', data: req });
        }
        return;
      }
      if (type === 'team:invite_popup') {
        const inv = payload as LobbyInviteItem;
        if (inv?.id) {
          enqueuePopup({ kind: 'lobby_invite', data: inv });
        }
        return;
      }
      if (type === 'duel:queued') {
        const s = payload as { waiting?: boolean; onlineCount?: number; duelQueueCount?: number };
        setDuelSearching(Boolean(s.waiting));
        if (typeof s.onlineCount === 'number' || typeof s.duelQueueCount === 'number') {
          setServerStats((prev) => ({
            onlineCount: typeof s.onlineCount === 'number' ? s.onlineCount : prev.onlineCount,
            duelQueueCount:
              typeof s.duelQueueCount === 'number' ? s.duelQueueCount : prev.duelQueueCount,
          }));
        }
        return;
      }
      if (type === 'duel:matched') {
        const room = payload as DuelRoomSnapshot;
        const primary = accountRef.current?.loadout.primary;
        if (primary) {
          preloadWeaponAssets(primary);
          soundEngine.preloadWeaponSounds(primary);
        }
        soundEngine.playMatchFoundExplosion();
        setMatchFound(true);
        if (duelEnterTimerRef.current) clearTimeout(duelEnterTimerRef.current);
        duelEnterTimerRef.current = setTimeout(() => {
          duelEnterTimerRef.current = null;
          setMatchFound(false);
          setDuelSearching(false);
          setDuelRoom(room);
          setScreen('duel');
        }, 700);
        return;
      }
    });

    multiplayerClient.connect(account, getSessionToken());

    return () => {
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.idNumber, enqueuePopup, showNotice]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      if (duelEnterTimerRef.current) clearTimeout(duelEnterTimerRef.current);
      multiplayerClient.disconnect();
    };
  }, []);

  const handleIntroComplete = useCallback(() => {
    const existing = loadAccount();
    if (existing) {
      setAccount(existing);
      setScreen('menu');
    } else {
      setLoginMode('register');
      setLoginNotice('');
      setScreen('login');
    }
  }, []);

  const handleRegister = useCallback(
    async (username: string, password: string) => {
      const created = await registerGameAccount(username, password);
      setLoginNotice('');
      setAccount(created);
      multiplayerClient.connect(created, getSessionToken());
      setScreen('menu');
      showNotice(`Account ${created.name} created! Ready for Squad Play & 1v1 Duels.`);
    },
    [showNotice],
  );

  const handleLogin = useCallback(
    async (username: string, password: string) => {
      const loggedIn = await loginGameAccount(username, password, accountRef.current);
      setLoginNotice('');
      setAccount(loggedIn);
      multiplayerClient.connect(loggedIn, getSessionToken());
      setScreen('menu');
      showNotice(`Welcome back, ${loggedIn.name}!`);
    },
    [showNotice],
  );

  const updateAccount = useCallback((updater: (prev: PlayerAccount) => PlayerAccount) => {
    setAccount((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      saveAccount(next);
      return next;
    });
  }, []);

  const handleUpdateLoadout = useCallback(
    (loadout: LoadoutConfig) => updateAccount((prev) => ({ ...prev, loadout })),
    [updateAccount],
  );

  const handleUpdateWardrobe = useCallback(
    (wardrobe: WardrobeConfig) => updateAccount((prev) => ({ ...prev, wardrobe })),
    [updateAccount],
  );

  const handleUpdateSettings = useCallback(
    (settings: GameSettings) => updateAccount((prev) => ({ ...prev, settings })),
    [updateAccount],
  );

  const handleRename = useCallback(
    (name: string) => updateAccount((prev) => ({ ...prev, name })),
    [updateAccount],
  );

  const handleMarkMailRead = useCallback(
    (id: string) =>
      updateAccount((prev) => ({
        ...prev,
        mails: prev.mails.map((m) => (m.id === id ? { ...m, read: true } : m)),
      })),
    [updateAccount],
  );

  const handleClaimMail = useCallback(
    (id: string) =>
      updateAccount((prev) => {
        const target = prev.mails.find((m) => m.id === id);
        if (!target || target.claimed || !target.reward) return prev;
        const { account: progressed } = addXpAndCoins(
          prev,
          target.reward.xp ?? 0,
          target.reward.coins ?? 0,
        );
        return {
          ...progressed,
          mails: progressed.mails.map((m) =>
            m.id === id ? { ...m, read: true, claimed: true } : m,
          ),
        };
      }),
    [updateAccount],
  );

  const handleClaimAllMails = useCallback(
    () =>
      updateAccount((prev) => {
        let totalXp = 0;
        let totalCoins = 0;
        const nextMails = prev.mails.map((m) => {
          if (m.reward && !m.claimed) {
            totalXp += m.reward.xp ?? 0;
            totalCoins += m.reward.coins ?? 0;
            return { ...m, read: true, claimed: true };
          }
          return m;
        });
        const { account: progressed } = addXpAndCoins(prev, totalXp, totalCoins);
        return { ...progressed, mails: nextMails };
      }),
    [updateAccount],
  );

  const handleDeleteReadMails = useCallback(
    () =>
      updateAccount((prev) => ({
        ...prev,
        mails: prev.mails.filter((m) => !m.read || (m.reward && !m.claimed)),
      })),
    [updateAccount],
  );

  const handleFinishMatch = useCallback(
    (result: Omit<GameResult, 'leveledUp' | 'newLevel'>): GameResult => {
      if (!account) {
        return { ...result, leveledUp: false, newLevel: 1 };
      }
      const { account: next, fullResult } = applyMatchResult(account, result);
      setAccount(next);
      return fullResult;
    },
    [account],
  );

  const handleSearchPlayers = useCallback((query: string) => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults([]);
      return;
    }
    multiplayerClient.searchPlayers(trimmed);
  }, []);

  const handleSendFriendRequest = useCallback((target: PublicPlayerSummary) => {
    multiplayerClient.sendFriendRequest(target.idNumber);
  }, []);

  const handleRespondRequest = useCallback(
    (req: FriendRequestItem, accept: boolean) => {
      multiplayerClient.respondFriendRequest(req.id, accept);
      setIncomingRequests((prev) => prev.filter((r) => r.id !== req.id));
      showNotice(accept ? `${req.fromName} was added to your friends list.` : 'Friend request declined.');
    },
    [showNotice],
  );

  const handleRemoveFriend = useCallback((friendIdNumber: string) => {
    multiplayerClient.removeFriend(friendIdNumber);
  }, []);

  const handleReconnect = useCallback(() => {
    multiplayerClient.reconnectNow();
    showNotice('Reconnecting to multiplayer server...');
  }, [showNotice]);

  const handleJoinTeamCode = useCallback(
    (code: string): boolean => {
      const ok = multiplayerClient.joinTeamCode(code);
      if (!ok) {
        multiplayerClient.reconnectNow();
        showNotice('Not connected to multiplayer server yet. Reconnecting...');
      }
      return ok;
    },
    [showNotice],
  );

  const handleKickMember = useCallback((targetIdNumber: string) => {
    multiplayerClient.kickMember(targetIdNumber);
  }, []);

  const handleRegenerateTeamCode = useCallback(() => {
    multiplayerClient.regenerateTeamCode();
  }, []);

  const handleInviteFriend = useCallback(
    (friendIdNumber: string) => {
      if (!multiplayerClient.inviteFriendToLobby(friendIdNumber)) {
        showNotice('Multiplayer server is not connected yet.');
      }
    },
    [showNotice],
  );

  const handleLeaveTeam = useCallback(() => {
    multiplayerClient.leaveTeam();
  }, []);

  const handlePopupAccept = useCallback(
    (alert: PopupAlert) => {
      if (alert.kind === 'friend_request') {
        handleRespondRequest(alert.data, true);
      } else {
        const ok = multiplayerClient.respondLobbyInvite(
          alert.data.id,
          true,
          alert.data.teamCode,
        );
        if (!ok) {
          multiplayerClient.reconnectNow();
          showNotice('Not connected to multiplayer server yet. Reconnecting...');
        }
      }
    },
    [handleRespondRequest, showNotice],
  );

  const handlePopupDecline = useCallback(
    (alert: PopupAlert) => {
      if (alert.kind === 'friend_request') {
        handleRespondRequest(alert.data, false);
      } else {
        multiplayerClient.respondLobbyInvite(alert.data.id, false, alert.data.teamCode);
      }
    },
    [handleRespondRequest],
  );

  const handlePopupDismissComplete = useCallback((id: string) => {
    setPopupQueue((prev) => prev.filter((p) => p.data.id !== id));
  }, []);

  const handleLaunchMode = useCallback(
    (mode: GameModeId) => {
      if (mode === 'duel') {
        if (!multiplayerClient.connected) {
          multiplayerClient.reconnectNow();
          showNotice(
            '1v1 Duel requires a live multiplayer server connection. Reconnecting...',
          );
          setDuelSearching(true);
          return;
        }
        const members = teamRef.current?.members ?? [];
        if (members.length > 2) {
          showNotice('1v1 Duel is for 2 players only. Reduce your team to 2 players.');
          return;
        }
        const teammates = members.filter(
          (m) => m.idNumber !== accountRef.current?.idNumber && m.online,
        );
        if (teammates.length === 1) {
          multiplayerClient.startPartyDuel();
        } else {
          setDuelSearching(true);
          multiplayerClient.joinDuelQueue();
        }
        return;
      }

      const primary = accountRef.current?.loadout.primary;
      if (primary) {
        preloadWeaponAssets(primary);
        soundEngine.preloadWeaponSounds(primary);
      }

      // Mode vs bot (skirmish / target_range):
      // Preload assets during brief queue & MATCH FOUND flash so game entry is snappy and smooth
      if (botMatchTimerRef.current) clearTimeout(botMatchTimerRef.current);
      if (botEnterTimerRef.current) clearTimeout(botEnterTimerRef.current);
      botMatchTimerRef.current = setTimeout(() => {
        soundEngine.playMatchFoundExplosion();
        setMatchFound(true);
        botEnterTimerRef.current = setTimeout(() => {
          setMatchFound(false);
          setScreen(mode);
        }, 650);
      }, 360);
    },
    [showNotice],
  );

  const handleCancelDuelQueue = useCallback(() => {
    multiplayerClient.cancelDuelQueue();
    if (botMatchTimerRef.current) clearTimeout(botMatchTimerRef.current);
    if (botEnterTimerRef.current) clearTimeout(botEnterTimerRef.current);
    if (duelEnterTimerRef.current) clearTimeout(duelEnterTimerRef.current);
    setDuelSearching(false);
    setMatchFound(false);
  }, []);

  const handleResetAccount = useCallback(() => {
    void logoutGameAccount();
    multiplayerClient.disconnect();
    clearAccount();
    setAccount(null);
    setTeam(null);
    setFriends([]);
    setIncomingRequests([]);
    setOutgoingRequests([]);
    setSearchResults([]);
    setPopupQueue([]);
    seenPopupIdsRef.current.clear();
    setDuelRoom(null);
    setDuelSearching(false);
    setLoginMode('login');
    setLoginNotice('');
    setScreen('login');
  }, []);

  const activePopup = screen === 'menu' ? popupQueue[0] ?? null : null;

  return (
    <ErrorBoundary>
      {screen === 'intro' ? (
        <BlockForceIntro onComplete={handleIntroComplete} />
      ) : screen === 'login' || !account ? (
        <BlockForceLogin
          initialUsername={account?.username || account?.name || ''}
          initialMode={loginMode}
          initialNotice={loginNotice}
          onRegister={handleRegister}
          onLogin={handleLogin}
        />
      ) : screen === 'menu' ? (
        <>
          <BlockForceMenu
            account={account}
            onUpdateLoadout={handleUpdateLoadout}
            onUpdateWardrobe={handleUpdateWardrobe}
            onUpdateSettings={handleUpdateSettings}
            onRename={handleRename}
            onMarkMailRead={handleMarkMailRead}
            onClaimMail={handleClaimMail}
            onClaimAllMails={handleClaimAllMails}
            onDeleteReadMails={handleDeleteReadMails}
            onLaunchMode={handleLaunchMode}
            onReplayIntro={() => setScreen('intro')}
            onResetAccount={handleResetAccount}
            wsConnected={wsConnected}
            wsOffline={wsOffline}
            onReconnect={handleReconnect}
            team={team}
            friends={friends}
            incomingRequests={incomingRequests}
            outgoingRequests={outgoingRequests}
            searchResults={searchResults}
            socialNotice={socialNotice}
            onSearchPlayers={handleSearchPlayers}
            onSendFriendRequest={handleSendFriendRequest}
            onRespondRequest={handleRespondRequest}
            onRemoveFriend={handleRemoveFriend}
            onJoinTeamCode={handleJoinTeamCode}
            onKickMember={handleKickMember}
            onRegenerateTeamCode={handleRegenerateTeamCode}
            onInviteFriend={handleInviteFriend}
            onLeaveTeam={handleLeaveTeam}
            duelSearching={duelSearching}
            matchFound={matchFound}
            onCancelDuelQueue={handleCancelDuelQueue}
          />

          {/* Match Found Notification Overlay */}
          {matchFound && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75">
              <div className="text-center">
                <div className="font-mc-ten text-5xl tracking-widest text-[#ffd24d] uppercase [text-shadow:0_4px_0_#141516] sm:text-7xl">
                  MATCH FOUND
                </div>
                <div className="font-mc-ten mt-2 text-sm tracking-wider text-white [text-shadow:0_2px_0_#141516] uppercase">
                  Entering {getArenaMapSpec(account.settings.selectedMap).name}...
                </div>
              </div>
            </div>
          )}

          {/* Smooth Right-Edge Sliding Friend Request / Lobby Invite Toast */}
          <FriendRequestToast
            popup={activePopup}
            onAccept={handlePopupAccept}
            onDecline={handlePopupDecline}
            onDismissComplete={handlePopupDismissComplete}
          />
        </>
      ) : (
        <BlockForceGame
          mode={screen}
          account={account}
          duelRoom={screen === 'duel' ? duelRoom : null}
          onFinishMatch={handleFinishMatch}
          onUpdateSettings={handleUpdateSettings}
          onExitMenu={() => {
            setDuelRoom(null);
            setDuelSearching(false);
            setScreen('menu');
          }}
        />
      )}
    </ErrorBoundary>
  );
}
