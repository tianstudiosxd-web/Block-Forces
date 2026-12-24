import { useCallback, useEffect, useRef, useState } from 'react';
import { Swords, X } from 'lucide-react';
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
import { soundEngine } from './lib/soundEngine';

type Screen = 'intro' | 'login' | 'menu' | 'skirmish' | 'target_range' | 'duel';

export default function App() {
  const [screen, setScreen] = useState<Screen>('intro');
  const [account, setAccount] = useState<PlayerAccount | null>(() => loadAccount());
  const [loginNotice, setLoginNotice] = useState('');
  const [loginMode, setLoginMode] = useState<'register' | 'login'>('register');

  // Realtime WebSocket multiplayer & social state (zero Firebase)
  const [wsConnected, setWsConnected] = useState(false);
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

  const seenPopupIdsRef = useRef<Set<string>>(new Set());
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const accountRef = useRef<PlayerAccount | null>(account);
  accountRef.current = account;
  const teamRef = useRef<TeamLobbyState | null>(team);
  teamRef.current = team;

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
        const s = payload as { connected?: boolean };
        setWsConnected(Boolean(s.connected));
        return;
      }
      if (type === 'auth:required') {
        const s = payload as { message?: string };
        setLoginMode('login');
        setLoginNotice(
          s.message || 'Silakan masuk ulang dengan username & password akunmu.',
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
        const s = payload as { waiting?: boolean };
        setDuelSearching(Boolean(s.waiting));
        return;
      }
      if (type === 'duel:matched') {
        const room = payload as DuelRoomSnapshot;
        setDuelSearching(false);
        setDuelRoom(room);
        setScreen('duel');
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
      showNotice(`Akun ${created.name} berhasil dibuat! Siap mabar & Duel 1v1.`);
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
      showNotice(`Selamat datang kembali, ${loggedIn.name}!`);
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
      showNotice(accept ? `${req.fromName} ditambahkan ke daftar teman.` : 'Permintaan ditolak.');
    },
    [showNotice],
  );

  const handleRemoveFriend = useCallback((friendIdNumber: string) => {
    multiplayerClient.removeFriend(friendIdNumber);
  }, []);

  const handleJoinTeamCode = useCallback((code: string) => {
    multiplayerClient.joinTeamCode(code);
  }, []);

  const handleInviteFriend = useCallback((friendIdNumber: string) => {
    multiplayerClient.inviteFriendToLobby(friendIdNumber);
  }, []);

  const handleLeaveTeam = useCallback(() => {
    multiplayerClient.leaveTeam();
  }, []);

  const handlePopupAccept = useCallback(
    (alert: PopupAlert) => {
      if (alert.kind === 'friend_request') {
        handleRespondRequest(alert.data, true);
      } else {
        handleJoinTeamCode(alert.data.teamCode);
      }
    },
    [handleJoinTeamCode, handleRespondRequest],
  );

  const handlePopupDecline = useCallback(
    (alert: PopupAlert) => {
      if (alert.kind === 'friend_request') {
        handleRespondRequest(alert.data, false);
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
        const members = teamRef.current?.members ?? [];
        if (members.length > 2) {
          showNotice('Mode Duel 1v1 hanya untuk 2 pemain. Kurangi anggota tim menjadi 2 orang.');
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
      setScreen(mode);
    },
    [showNotice],
  );

  const handleCancelDuelQueue = useCallback(() => {
    multiplayerClient.cancelDuelQueue();
    setDuelSearching(false);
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
            onInviteFriend={handleInviteFriend}
            onLeaveTeam={handleLeaveTeam}
          />

          {/* Duel 1v1 Quick-Match Staging Overlay */}
          {duelSearching && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/68 p-4">
              <div className="ore-panel w-full max-w-[380px] p-5 text-center text-white">
                <div className="ore-frame mx-auto flex h-12 w-12 items-center justify-center bg-[#b33827]">
                  <Swords className="h-6 w-6 text-white" />
                </div>
                <h2 className="font-mc-ten mt-3 text-xl tracking-wider uppercase [text-shadow:0_2px_0_#141516]">
                  Mencari Lawan Duel 1v1
                </h2>
                <p className="font-mc-ten mt-1.5 text-xs leading-relaxed text-[#cfd4dc]">
                  Menunggu pemain lain masuk antrean, atau ajak teman bergabung menggunakan Kode Tim:
                </p>
                <div className="ore-inset mt-3 px-3 py-2">
                  <span className="font-mc-ten text-lg tracking-[0.14em] text-[#ffd24d] tabular-nums">
                    {team?.teamCode ?? 'BF-...'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    handleCancelDuelQueue();
                  }}
                  className="ore-btn-stone font-mc-ten mt-4 flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 text-xs tracking-wider uppercase"
                >
                  <X className="h-4 w-4" />
                  <span>Batal</span>
                </button>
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
