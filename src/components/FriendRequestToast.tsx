import { useEffect, useRef, useState } from 'react';
import { Check, ShieldPlus, UserPlus, X } from 'lucide-react';
import type { FriendRequestItem, LobbyInviteItem } from '../types/blockForce';
import { soundEngine } from '../lib/soundEngine';

export type PopupAlert =
  | { kind: 'friend_request'; data: FriendRequestItem }
  | { kind: 'lobby_invite'; data: LobbyInviteItem };

interface FriendRequestToastProps {
  popup: PopupAlert | null;
  onAccept: (popup: PopupAlert) => void;
  onDecline: (popup: PopupAlert) => void;
  onDismissComplete: (id: string) => void;
}

const AUTO_RETRACT_MS = 8000;
const EXIT_ANIM_MS = 380;

export function FriendRequestToast({
  popup,
  onAccept,
  onDecline,
  onDismissComplete,
}: FriendRequestToastProps) {
  const [visible, setVisible] = useState(false);
  const [progressPct, setProgressPct] = useState(100);
  const closingRef = useRef(false);
  const activeId = popup?.data.id ?? null;

  useEffect(() => {
    if (!popup || !activeId) {
      setVisible(false);
      return;
    }
    closingRef.current = false;
    setVisible(false);
    setProgressPct(100);

    let rafEnter = 0;
    let rafEnter2 = 0;
    rafEnter = requestAnimationFrame(() => {
      rafEnter2 = requestAnimationFrame(() => {
        setVisible(true);
      });
    });

    const startTime = performance.now();
    const tickInterval = setInterval(() => {
      const elapsed = performance.now() - startTime;
      const left = Math.max(0, 100 - (elapsed / AUTO_RETRACT_MS) * 100);
      setProgressPct(left);
    }, 60);

    let unmountTimer: ReturnType<typeof setTimeout> | null = null;
    const autoRetractTimer = setTimeout(() => {
      if (closingRef.current) return;
      closingRef.current = true;
      setVisible(false);
      unmountTimer = setTimeout(() => {
        onDismissComplete(activeId);
      }, EXIT_ANIM_MS);
    }, AUTO_RETRACT_MS);

    return () => {
      cancelAnimationFrame(rafEnter);
      cancelAnimationFrame(rafEnter2);
      clearInterval(tickInterval);
      clearTimeout(autoRetractTimer);
      if (unmountTimer) clearTimeout(unmountTimer);
    };
  }, [activeId, onDismissComplete, popup]);

  if (!popup) return null;

  const triggerExit = (action: () => void) => {
    if (closingRef.current) return;
    closingRef.current = true;
    action();
    setVisible(false);
    const id = popup.data.id;
    setTimeout(() => {
      onDismissComplete(id);
    }, EXIT_ANIM_MS);
  };

  const isFriendReq = popup.kind === 'friend_request';
  const senderName = popup.data.fromName;
  const senderId = popup.data.fromIdNumber;
  const senderLevel = popup.data.fromLevel;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed top-12 right-2 z-40 w-[min(86vw,295px)] transition-all duration-[360ms] ease-[cubic-bezier(0.16,1,0.3,1)] sm:top-14 sm:right-3 ${
        visible
          ? 'translate-x-0 opacity-100'
          : 'pointer-events-none translate-x-[120%] opacity-0'
      }`}
    >
      <div className="ore-panel overflow-hidden p-2.5 text-white sm:p-3">
        <div className="flex items-start gap-2.5">
          <div
            className={`ore-frame flex h-9 w-9 shrink-0 items-center justify-center text-white ${
              isFriendReq ? 'bg-[#2d5d9f]' : 'bg-[#3c8527]'
            }`}
          >
            {isFriendReq ? (
              <UserPlus className="h-4 w-4" />
            ) : (
              <ShieldPlus className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-mc-ten text-[10px] tracking-wider text-[#8fe06a] uppercase">
              {isFriendReq ? 'Permintaan Pertemanan' : 'Undangan Lobi Tim'}
            </div>
            <div className="font-mc-ten mt-0.5 truncate text-sm text-white [text-shadow:0_2px_0_#141516]">
              {senderName}
            </div>
            <div className="font-mc-ten mt-0.5 flex items-center gap-1.5 text-[10px] text-[#cfd4dc] tabular-nums">
              <span>ID {senderId}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#ffd24d]">LV.{senderLevel}</span>
              {!isFriendReq && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#8fe06a]">{popup.data.teamCode}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              triggerExit(() => onDecline(popup));
            }}
            className="ore-btn-stone font-mc-ten flex min-h-[34px] cursor-pointer items-center justify-center gap-1 px-2 py-1 text-xs tracking-wider uppercase"
          >
            <X className="h-3.5 w-3.5 shrink-0" />
            <span>Decline</span>
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClaim();
              triggerExit(() => onAccept(popup));
            }}
            className="ore-btn-green font-mc-ten flex min-h-[34px] cursor-pointer items-center justify-center gap-1 px-2 py-1 text-xs tracking-wider uppercase"
          >
            <Check className="h-3.5 w-3.5 shrink-0" />
            <span>Accept</span>
          </button>
        </div>

        <div className="mt-2 h-1 w-full overflow-hidden border border-[#1e1e1f] bg-[#1a1b1d]">
          <div
            className="h-full bg-[#63c241] transition-[width] duration-75 linear"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    </div>
  );
}
