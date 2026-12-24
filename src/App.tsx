import { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BlockForceIntro } from './components/BlockForceIntro';
import { BlockForceLogin } from './components/BlockForceLogin';
import { BlockForceMenu } from './components/BlockForceMenu';
import { BlockForceGame } from './components/BlockForceGame';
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
  createGuestAccount,
  loadAccount,
  saveAccount,
} from './lib/blockForceStore';
import { soundEngine } from './lib/soundEngine';

type Screen = 'intro' | 'login' | 'menu' | 'skirmish' | 'target_range';

export default function App() {
  const [screen, setScreen] = useState<Screen>('intro');
  const [account, setAccount] = useState<PlayerAccount | null>(() => loadAccount());

  useEffect(() => {
    if (account) {
      soundEngine.configure(account.settings.sfxEnabled, account.settings.masterVolume);
    }
  }, [account]);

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
    setScreen(mode);
  }, []);

  const handleResetAccount = useCallback(() => {
    clearAccount();
    setAccount(null);
    setScreen('login');
  }, []);

  return (
    <ErrorBoundary>
      {screen === 'intro' ? (
        <BlockForceIntro onComplete={handleIntroComplete} />
      ) : screen === 'login' || !account ? (
        <BlockForceLogin onCreateGuest={handleCreateGuest} />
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
          onReplayIntro={() => setScreen('intro')}
          onResetAccount={handleResetAccount}
        />
      ) : (
        <BlockForceGame
          mode={screen}
          account={account}
          onFinishMatch={handleFinishMatch}
          onExitMenu={() => setScreen('menu')}
        />
      )}
    </ErrorBoundary>
  );
}
