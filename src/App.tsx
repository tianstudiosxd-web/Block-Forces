import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BlockForceIntro } from './components/menu/BlockForceIntro';
import { BlockForceLogin } from './components/menu/BlockForceLogin';
import { BlockForceMenu } from './components/menu/BlockForceMenu';
import { BlockForceGame } from './components/game/BlockForceGame';
import type {
  GameModeId,
  GameResult,
  GameSettings,
  LoadoutConfig,
  PlayerAccount,
  WardrobeConfig,
} from './types/blockForce';
import {
  addXpAndCoins,
  applyMatchResult,
  clearAccount,
  loadAccount,
  saveAccount,
} from './lib/core/blockForceStore';
import {
  fetchActiveSession,
  loginGameAccount,
  logoutGameAccount,
  registerGameAccount,
  syncGameAccount,
} from './lib/core/gameAuth';
import { preloadWeaponAssets } from './lib/models/bedrockModel';
import { soundEngine } from './lib/core/soundEngine';

type Screen = 'intro' | 'login' | 'menu' | 'skirmish' | 'target_range';

export default function App() {
  const [screen, setScreen] = useState<Screen>('intro');
  const [account, setAccount] = useState<PlayerAccount | null>(() => loadAccount());
  const [loginNotice, setLoginNotice] = useState('');
  const [loginMode, setLoginMode] = useState<'register' | 'login'>('register');
  const [matchFound, setMatchFound] = useState(false);

  const accountRef = useRef<PlayerAccount | null>(account);
  accountRef.current = account;
  const botMatchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const botEnterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    });
    return () => {
      active = false;
      if (botMatchTimerRef.current) clearTimeout(botMatchTimerRef.current);
      if (botEnterTimerRef.current) clearTimeout(botEnterTimerRef.current);
    };
  }, []);

  // Sync updated profile to server account store
  useEffect(() => {
    if (!account) return;
    const timer = setTimeout(() => {
      void syncGameAccount(account);
    }, 500);
    return () => clearTimeout(timer);
  }, [account]);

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

  const handleRegister = useCallback(async (username: string, password: string) => {
    const created = await registerGameAccount(username, password);
    setLoginNotice('');
    setAccount(created);
    setScreen('menu');
  }, []);

  const handleLogin = useCallback(async (username: string, password: string) => {
    const loggedIn = await loginGameAccount(username, password, accountRef.current);
    setLoginNotice('');
    setAccount(loggedIn);
    setScreen('menu');
  }, []);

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

  const handleLaunchMode = useCallback((mode: GameModeId) => {
    const primary = accountRef.current?.loadout.primary;
    if (primary) {
      preloadWeaponAssets(primary);
      soundEngine.preloadWeaponSounds(primary);
    }

    if (botMatchTimerRef.current) clearTimeout(botMatchTimerRef.current);
    if (botEnterTimerRef.current) clearTimeout(botEnterTimerRef.current);
    botMatchTimerRef.current = setTimeout(() => {
      soundEngine.playMatchFoundExplosion();
      setMatchFound(true);
      botEnterTimerRef.current = setTimeout(() => {
        setMatchFound(false);
        setScreen(mode);
      }, 750);
    }, 1050);
  }, []);

  const handleCancelQueue = useCallback(() => {
    if (botMatchTimerRef.current) clearTimeout(botMatchTimerRef.current);
    if (botEnterTimerRef.current) clearTimeout(botEnterTimerRef.current);
    botMatchTimerRef.current = null;
    botEnterTimerRef.current = null;
    setMatchFound(false);
  }, []);

  const handleResetAccount = useCallback(() => {
    void logoutGameAccount();
    clearAccount();
    setAccount(null);
    setMatchFound(false);
    setLoginMode('login');
    setLoginNotice('');
    setScreen('login');
  }, []);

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
          onCancelQueue={handleCancelQueue}
          matchFound={matchFound}
          onReplayIntro={() => setScreen('intro')}
          onResetAccount={handleResetAccount}
        />
      ) : (
        <BlockForceGame
          mode={screen}
          account={account}
          onFinishMatch={handleFinishMatch}
          onUpdateSettings={handleUpdateSettings}
          onExitMenu={() => {
            setMatchFound(false);
            setScreen('menu');
          }}
        />
      )}
    </ErrorBoundary>
  );
}
