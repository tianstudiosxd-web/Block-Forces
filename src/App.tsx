import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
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
  createDefaultWardrobe,
  createGuestAccount,
  loadAccount,
  sanitizePlayerName,
  saveAccount,
} from './lib/blockForceStore';
import {
  auth,
  formatAuthError,
  registerWithEmail,
  resendVerificationEmail,
  respondCloudFriendRequest,
  searchCloudPlayers,
  sendCloudFriendRequest,
  sendResetPassword,
  signInWithEmail,
  signOutFirebase,
  subscribeCloudFriends,
  subscribeIncomingCloudRequests,
  syncCloudAccount,
  type CloudFriendLink,
  type CloudFriendRequest,
  type CloudPlayerProfile,
} from './lib/firebase';
import { multiplayerClient, type SocialStatePayload } from './lib/multiplayerClient';
import { soundEngine } from './lib/soundEngine';

type Screen = 'intro' | 'login' | 'menu' | 'skirmish' | 'target_range' | 'duel';

function toSummaryFromCloud(p: CloudPlayerProfile): PublicPlayerSummary {
  const base = createDefaultWardrobe();
  return {
    idNumber: p.idNumber,
    uid: p.uid,
    name: p.name,
    level: p.level,
    wardrobe: {
      skin: p.skin as WardrobeConfig['skin'],
      headgear: p.headgear as WardrobeConfig['headgear'],
      weaponFinish: (p.weaponFinish || base.weaponFinish) as WardrobeConfig['weaponFinish'],
    },
    primaryWeapon: p.primaryWeapon,
    teamCode: p.teamCode,
    online: p.online,
  };
}

function toFriendReqFromCloud(r: CloudFriendRequest): FriendRequestItem {
  return {
    id: r.id,
    fromIdNumber: r.fromIdNumber,
    fromUid: r.fromUid,
    fromName: r.fromName,
    fromLevel: r.fromLevel,
    fromWardrobe: {
      skin: r.fromSkin as WardrobeConfig['skin'],
      headgear: r.fromHeadgear as WardrobeConfig['headgear'],
      weaponFinish: 'classic',
    },
    fromPrimaryWeapon: r.fromPrimaryWeapon,
    toIdNumber: r.toIdNumber,
    toUid: r.toUid,
    toName: r.toName,
    createdAt: Date.now(),
  };
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('intro');
  const [account, setAccount] = useState<PlayerAccount | null>(() => loadAccount());

  // Hybrid Realtime (WebSocket) + Cloud (Firebase Auth/Firestore) social state
  const [firebaseUid, setFirebaseUid] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [team, setTeam] = useState<TeamLobbyState | null>(null);
  const [wsFriends, setWsFriends] = useState<PublicPlayerSummary[]>([]);
  const [cloudFriends, setCloudFriends] = useState<CloudFriendLink[]>([]);
  const [wsIncoming, setWsIncoming] = useState<FriendRequestItem[]>([]);
  const [cloudIncoming, setCloudIncoming] = useState<CloudFriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestItem[]>([]);
  const [wsSearchResults, setWsSearchResults] = useState<PublicPlayerSummary[]>([]);
  const [cloudSearchResults, setCloudSearchResults] = useState<PublicPlayerSummary[]>([]);
  const [socialNotice, setSocialNotice] = useState('');
  const [popupQueue, setPopupQueue] = useState<PopupAlert[]>([]);

  // Duel 1v1 state
  const [duelRoom, setDuelRoom] = useState<DuelRoomSnapshot | null>(null);
  const [duelSearching, setDuelSearching] = useState(false);

  const cloudProfileRef = useRef<CloudPlayerProfile | null>(null);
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

  // Keep Firebase Auth state synced
  useEffect(() => {
    if (!auth) return;
    let unsubFriends: (() => void) | null = null;
    let unsubReqs: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      unsubFriends?.();
      unsubReqs?.();
      unsubFriends = null;
      unsubReqs = null;

      if (!user) {
        setFirebaseUid(null);
        setAuthEmail(null);
        setEmailVerified(false);
        setCloudFriends([]);
        setCloudIncoming([]);
        cloudProfileRef.current = null;
        return;
      }

      setFirebaseUid(user.uid);
      setAuthEmail(user.email ?? user.displayName ?? 'Email Account');
      setEmailVerified(Boolean(user.emailVerified));

      if (user.emailVerified) {
        unsubFriends = subscribeCloudFriends(user.uid, (list) => {
          setCloudFriends(list);
        });
        unsubReqs = subscribeIncomingCloudRequests(user.uid, (list) => {
          setCloudIncoming(list);
          for (const req of list) {
            enqueuePopup({ kind: 'friend_request', data: toFriendReqFromCloud(req) });
          }
        });

        const currentAcc = accountRef.current;
        if (currentAcc) {
          void syncCloudAccount(currentAcc, teamRef.current?.teamCode ?? 'BF-0000')
            .then((prof) => {
              if (prof) cloudProfileRef.current = prof;
            })
            .catch(() => {
              // Logged cleanly inside handleFirestoreError
            });
        }
      }
    });

    return () => {
      unsubAuth();
      unsubFriends?.();
      unsubReqs?.();
    };
  }, [enqueuePopup]);

  // Sync updated profile to Firestore & WebSocket server
  useEffect(() => {
    if (!account) return;
    if (multiplayerClient.connected) {
      multiplayerClient.updateProfile(account, firebaseUid);
    }
    if (firebaseUid && auth?.currentUser?.emailVerified) {
      const t = setTimeout(() => {
        void syncCloudAccount(account, teamRef.current?.teamCode ?? 'BF-0000')
          .then((prof) => {
            if (prof) cloudProfileRef.current = prof;
          })
          .catch(() => {
            // Handled inside firebase helper
          });
      }, 600);
      return () => clearTimeout(t);
    }
  }, [account, firebaseUid]);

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
      if (type === 'team:state') {
        setTeam(payload as TeamLobbyState);
        return;
      }
      if (type === 'social:state') {
        const s = payload as SocialStatePayload;
        setWsFriends(s.friends ?? []);
        setWsIncoming(s.incomingRequests ?? []);
        setOutgoingRequests(s.outgoingRequests ?? []);
        return;
      }
      if (type === 'social:search_results') {
        const s = payload as { results?: PublicPlayerSummary[] };
        setWsSearchResults(s.results ?? []);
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

    multiplayerClient.connect(account, firebaseUid);

    return () => {
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.idNumber, firebaseUid, enqueuePopup, showNotice]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      multiplayerClient.disconnect();
    };
  }, []);

  // Merge WebSocket & Firestore friends deduplicated by ID number
  const mergedFriends: PublicPlayerSummary[] = (() => {
    const map = new Map<string, PublicPlayerSummary>();
    for (const f of wsFriends) {
      map.set(f.idNumber, f);
    }
    for (const cf of cloudFriends) {
      if (!map.has(cf.friendIdNumber)) {
        map.set(cf.friendIdNumber, {
          idNumber: cf.friendIdNumber,
          uid: cf.friendUid,
          name: cf.friendName,
          level: cf.level,
          wardrobe: {
            skin: cf.skin as WardrobeConfig['skin'],
            headgear: cf.headgear as WardrobeConfig['headgear'],
            weaponFinish: 'classic',
          },
          primaryWeapon: cf.primaryWeapon,
          teamCode: '',
          online: false,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => Number(b.online) - Number(a.online));
  })();

  const mergedIncoming: FriendRequestItem[] = (() => {
    const map = new Map<string, FriendRequestItem>();
    for (const r of wsIncoming) map.set(r.fromIdNumber, r);
    for (const cr of cloudIncoming) {
      if (!map.has(cr.fromIdNumber)) {
        map.set(cr.fromIdNumber, toFriendReqFromCloud(cr));
      }
    }
    return Array.from(map.values());
  })();

  const mergedSearchResults: PublicPlayerSummary[] = (() => {
    const map = new Map<string, PublicPlayerSummary>();
    for (const p of wsSearchResults) map.set(p.idNumber, p);
    for (const cp of cloudSearchResults) {
      if (!map.has(cp.idNumber)) map.set(cp.idNumber, cp);
    }
    return Array.from(map.values()).sort((a, b) => Number(b.online) - Number(a.online));
  })();

  const handleIntroComplete = useCallback(() => {
    const existing = loadAccount();
    if (existing) {
      setAccount(existing);
      setScreen('menu');
    } else {
      setScreen('login');
    }
  }, []);

  const handleCreateGuest = useCallback((name: string) => {
    const created = createGuestAccount(name);
    setAccount(created);
    setScreen('menu');
  }, []);

  const finishEmailAuth = useCallback(
    async (
      user: { uid: string; email: string | null; displayName: string | null; emailVerified: boolean },
      preferredName?: string,
      isRegister = false,
    ) => {
      let acc = accountRef.current ?? loadAccount();
      if (!acc) {
        const displayName = sanitizePlayerName(
          preferredName || user.displayName || user.email?.split('@')[0] || 'Operator',
        );
        acc = createGuestAccount(displayName);
        setAccount(acc);
      }
      setFirebaseUid(user.uid);
      setAuthEmail(user.email ?? user.displayName ?? 'Email Account');
      setEmailVerified(Boolean(user.emailVerified));
      if (user.emailVerified) {
        try {
          const prof = await syncCloudAccount(acc, teamRef.current?.teamCode ?? 'BF-0000');
          if (prof) cloudProfileRef.current = prof;
          showNotice('Cloud Sync email aktif.');
        } catch {
          showNotice('Terhubung email, namun gagal menyinkronkan profil cloud.');
        }
      } else if (isRegister) {
        showNotice('Akun dibuat! Cek inbox email untuk verifikasi agar Cloud Sync aktif.');
      } else {
        showNotice('Masuk berhasil. Verifikasi email untuk mengaktifkan Cloud Sync.');
      }
      setScreen('menu');
    },
    [showNotice],
  );

  const handleEmailLogin = useCallback(
    async (email: string, password: string) => {
      const cred = await signInWithEmail(email, password);
      await finishEmailAuth(cred.user);
    },
    [finishEmailAuth],
  );

  const handleEmailRegister = useCallback(
    async (email: string, password: string, name: string) => {
      const cred = await registerWithEmail(email, password, name);
      await finishEmailAuth(cred.user, name, true);
    },
    [finishEmailAuth],
  );

  const handlePasswordReset = useCallback(async (email: string) => {
    await sendResetPassword(email);
  }, []);

  const handleResendVerification = useCallback(async () => {
    await resendVerificationEmail();
    showNotice('Link verifikasi telah dikirim ulang ke email Anda.');
  }, [showNotice]);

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

  const handleSearchPlayers = useCallback(
    (query: string) => {
      const trimmed = query.trim();
      if (!trimmed) {
        setWsSearchResults([]);
        setCloudSearchResults([]);
        return;
      }
      multiplayerClient.searchPlayers(trimmed);
      if (auth?.currentUser) {
        void searchCloudPlayers(trimmed)
          .then((list) => {
            setCloudSearchResults(list.map(toSummaryFromCloud));
          })
          .catch(() => {
            setCloudSearchResults([]);
          });
      }
    },
    [],
  );

  const handleSendFriendRequest = useCallback(
    (target: PublicPlayerSummary) => {
      multiplayerClient.sendFriendRequest(target.idNumber);
      if (target.uid && cloudProfileRef.current && auth?.currentUser?.emailVerified) {
        const toCloud: CloudPlayerProfile = {
          uid: target.uid,
          idNumber: target.idNumber,
          name: target.name,
          nameLower: target.name.toLowerCase(),
          level: target.level,
          xp: 0,
          coins: 0,
          kills: 0,
          wins: 0,
          matches: 0,
          skin: target.wardrobe.skin,
          headgear: target.wardrobe.headgear,
          weaponFinish: target.wardrobe.weaponFinish,
          primaryWeapon: target.primaryWeapon,
          tacticalKit: 'cobblestone',
          teamCode: target.teamCode || 'BF-0000',
          online: target.online,
        };
        void sendCloudFriendRequest(cloudProfileRef.current, toCloud).catch(() => {
          // Handled inside firebase helper
        });
      }
    },
    [],
  );

  const handleRespondRequest = useCallback(
    (req: FriendRequestItem, accept: boolean) => {
      if (wsIncoming.some((r) => r.id === req.id)) {
        multiplayerClient.respondFriendRequest(req.id, accept);
      }
      const cloudMatch = cloudIncoming.find(
        (cr) => cr.id === req.id || cr.fromIdNumber === req.fromIdNumber,
      );
      if (cloudMatch && cloudProfileRef.current && auth?.currentUser?.emailVerified) {
        void respondCloudFriendRequest(cloudMatch, cloudProfileRef.current, accept).catch(() => {
          // Handled inside firebase helper
        });
      }
      setWsIncoming((prev) => prev.filter((r) => r.id !== req.id));
      setCloudIncoming((prev) => prev.filter((r) => r.id !== req.id && r.fromIdNumber !== req.fromIdNumber));
      showNotice(accept ? `${req.fromName} ditambahkan ke daftar teman.` : 'Permintaan ditolak.');
    },
    [cloudIncoming, showNotice, wsIncoming],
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
    void signOutFirebase().catch(() => {});
    multiplayerClient.disconnect();
    clearAccount();
    setAccount(null);
    setTeam(null);
    setWsFriends([]);
    setCloudFriends([]);
    setWsIncoming([]);
    setCloudIncoming([]);
    setOutgoingRequests([]);
    setWsSearchResults([]);
    setCloudSearchResults([]);
    setPopupQueue([]);
    seenPopupIdsRef.current.clear();
    setDuelRoom(null);
    setDuelSearching(false);
    setScreen('login');
  }, []);

  const activePopup = screen === 'menu' ? popupQueue[0] ?? null : null;

  return (
    <ErrorBoundary>
      {screen === 'intro' ? (
        <BlockForceIntro onComplete={handleIntroComplete} />
      ) : screen === 'login' || !account ? (
        <BlockForceLogin
          onCreateGuest={handleCreateGuest}
          onEmailLogin={handleEmailLogin}
          onEmailRegister={handleEmailRegister}
          onPasswordReset={handlePasswordReset}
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
            authEmail={authEmail}
            emailVerified={emailVerified}
            onEmailLogin={async (email, password) => {
              try {
                await handleEmailLogin(email, password);
              } catch (err) {
                throw new Error(formatAuthError(err));
              }
            }}
            onEmailRegister={async (email, password, name) => {
              try {
                await handleEmailRegister(email, password, name);
              } catch (err) {
                throw new Error(formatAuthError(err));
              }
            }}
            onResendVerification={handleResendVerification}
            team={team}
            friends={mergedFriends}
            incomingRequests={mergedIncoming}
            outgoingRequests={outgoingRequests}
            searchResults={mergedSearchResults}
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
