import { useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Link2,
  LogOut,
  RefreshCw,
  Search,
  Send,
  Swords,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  FriendRequestItem,
  PlayerAccount,
  PublicPlayerSummary,
  TeamLobbyState,
} from '../types/blockForce';
import { getSkinSpec } from '../lib/blockForceStore';
import { soundEngine } from '../lib/soundEngine';

type DrawerTab = 'friends' | 'add' | 'team';

interface FriendsDrawerProps {
  open: boolean;
  onToggleOpen: () => void;
  account: PlayerAccount;
  wsConnected: boolean;
  wsOffline: boolean;
  onReconnect: () => void;
  team: TeamLobbyState | null;
  friends: PublicPlayerSummary[];
  incomingRequests: FriendRequestItem[];
  outgoingRequests: FriendRequestItem[];
  searchResults: PublicPlayerSummary[];
  notice: string;
  onSearch: (query: string) => void;
  onSendFriendRequest: (target: PublicPlayerSummary) => void;
  onRespondRequest: (req: FriendRequestItem, accept: boolean) => void;
  onRemoveFriend: (friendIdNumber: string) => void;
  onJoinTeamCode: (code: string) => boolean;
  onKickMember: (targetIdNumber: string) => void;
  onRegenerateTeamCode: () => void;
  onInviteFriend: (friendIdNumber: string) => void;
  onLeaveTeam: () => void;
  onStartDuel: () => void;
}

export function FriendsDrawer({
  open,
  onToggleOpen,
  account,
  wsConnected,
  wsOffline,
  onReconnect,
  team,
  friends,
  incomingRequests,
  outgoingRequests,
  searchResults,
  notice,
  onSearch,
  onSendFriendRequest,
  onRespondRequest,
  onRemoveFriend,
  onJoinTeamCode,
  onKickMember,
  onRegenerateTeamCode,
  onInviteFriend,
  onLeaveTeam,
  onStartDuel,
}: FriendsDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>('friends');
  const [searchInput, setSearchInput] = useState('');
  const [teamCodeInput, setTeamCodeInput] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const myTeamCode = team?.teamCode ?? 'BF-...';
  const members = team?.members ?? [];
  const isHost = !team || team.hostIdNumber === account.idNumber;
  const teammateCount = Math.max(0, members.length - 1);
  const friendIds = new Set(friends.map((f) => f.idNumber));
  const outgoingIds = new Set(outgoingRequests.map((r) => r.toIdNumber));

  const copyText = async (key: string, value: string) => {
    soundEngine.playClick();
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
    } catch {
      // Ignore clipboard failures silently
    }
  };

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    soundEngine.playClick();
    onSearch(searchInput);
  };

  const handleSubmitTeamCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = teamCodeInput.trim();
    if (!cleaned) return;
    soundEngine.playClick();
    const sent = onJoinTeamCode(cleaned);
    if (sent) {
      setTeamCodeInput('');
    }
  };

  return (
    <>
      {/* Subtle backdrop on small mobile screens when drawer is expanded */}
      {open && (
        <div
          aria-hidden="true"
          onClick={() => {
            soundEngine.playClick();
            onToggleOpen();
          }}
          className="fixed inset-0 z-20 bg-black/35 sm:hidden"
        />
      )}

      {/* Docked right-edge Show / Hide Tab Button (compact on all devices and bounded above Select Mode) */}
      <div
        className={`pointer-events-none fixed top-9 right-0 bottom-[74px] z-30 flex items-center transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] sm:top-11 sm:bottom-[98px] md:top-12 md:bottom-[116px] ${
          open ? '-translate-x-[min(86vw,340px)]' : 'translate-x-0'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onToggleOpen();
          }}
          aria-label={open ? 'Hide Friends Menu' : 'Show Friends Menu'}
          aria-expanded={open}
          className={`ore-dock-btn ${
            open ? 'ore-dock-stone' : 'ore-dock-blue'
          } ore-friends-tab pointer-events-auto flex max-h-full cursor-pointer flex-col items-center gap-0.5 border-r-0 px-1 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-white sm:px-1.5 sm:py-1.5 md:py-2`}
        >
          <span className="relative flex items-center justify-center">
            <Users className="h-3 w-3 sm:h-3.5 sm:w-3.5 md:h-4 md:w-4" />
            {incomingRequests.length > 0 && (
              <span className="font-mc-ten absolute -top-1 -right-1.5 flex h-3 min-w-[12px] items-center justify-center bg-[#d9462d] px-0.5 text-[7px] leading-none text-white tabular-nums sm:h-3.5 sm:min-w-[14px] sm:text-[8px]">
                {incomingRequests.length}
              </span>
            )}
          </span>
          <span className="font-mc-ten text-[7px] leading-none tracking-tight uppercase [writing-mode:vertical-rl] sm:text-[8px] sm:tracking-wider md:text-[9px]">
            Friends
          </span>
          {open ? (
            <ChevronRight className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
          ) : (
            <ChevronLeft className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
          )}
        </button>
      </div>

      {/* Collapsible Right-Side Friends Drawer */}
      <aside
        aria-label="Friends Menu"
        className={`fixed top-9 right-0 bottom-[74px] z-30 flex w-[min(86vw,340px)] flex-col transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] sm:top-11 sm:bottom-[98px] md:top-12 md:bottom-[116px] ${
          open ? 'translate-x-0' : 'pointer-events-none translate-x-full'
        }`}
      >
        <div className="ore-panel ore-friends-panel flex h-full w-full flex-col overflow-hidden border-r-0 text-white">
          {/* Drawer Header */}
          <div className="ore-header flex shrink-0 items-center justify-between gap-2 px-3 py-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 shrink-0 text-[#63c241]" />
                <h2 className="font-mc-ten truncate text-sm tracking-wider uppercase sm:text-base">
                  Friends
                </h2>
              </div>
              <div className="font-mc-ten mt-0.5 flex items-center gap-1.5 text-[10px] text-[#cfd4dc]">
                <span
                  className={
                    wsConnected
                      ? 'text-[#8fe06a]'
                      : wsOffline
                        ? 'text-[#ffb4a2]'
                        : 'text-[#ffd24d]'
                  }
                >
                  {wsConnected
                    ? 'Live Server'
                    : wsOffline
                      ? 'Server Offline'
                      : 'Connecting...'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">Team {members.length}/4</span>
                {!wsConnected && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onReconnect();
                    }}
                    className="font-mc-ten ml-1 inline-flex cursor-pointer items-center gap-0.5 text-[#ffd24d] underline"
                  >
                    <RefreshCw className="h-2.5 w-2.5" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onToggleOpen();
              }}
              aria-label="Hide Friends Menu"
              className="ore-btn-stone flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Compact Identity & Team Code Strip */}
          <div className="ore-inset mx-2.5 mt-2 shrink-0 px-2.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-mc-ten truncate text-xs text-white">
                  {account.name}
                </div>
                <div className="font-mc-ten text-[10px] text-[#9ea4ab] tabular-nums">
                  ID {account.idNumber}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void copyText('id', account.idNumber)}
                className="ore-btn-stone font-mc-ten flex shrink-0 cursor-pointer items-center gap-1 px-2 py-1 text-[10px] uppercase"
              >
                {copiedKey === 'id' ? (
                  <Check className="h-3 w-3 text-[#8fe06a]" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>{copiedKey === 'id' ? 'Copied' : 'Copy ID'}</span>
              </button>
            </div>

            <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-[#1e1e1f] pt-1.5">
              <div className="font-mc-ten text-[10px] text-[#cfd4dc]">
                Team Code:{' '}
                <span className="text-[#ffd24d] tabular-nums">{myTeamCode}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void copyText('team', myTeamCode)}
                  className="ore-btn-stone font-mc-ten flex cursor-pointer items-center gap-1 px-2 py-1 text-[10px] uppercase"
                >
                  {copiedKey === 'team' ? (
                    <Check className="h-3 w-3 text-[#8fe06a]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedKey === 'team' ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!team?.teamCode) return;
                    const inviteUrl = `${window.location.origin}/?lobby=${encodeURIComponent(team.teamCode)}`;
                    void copyText('link', inviteUrl);
                  }}
                  disabled={!team?.teamCode}
                  title="Copy direct lobby invite link"
                  className="ore-btn-stone font-mc-ten flex cursor-pointer items-center gap-1 px-2 py-1 text-[10px] uppercase disabled:opacity-50"
                >
                  {copiedKey === 'link' ? (
                    <Check className="h-3 w-3 text-[#8fe06a]" />
                  ) : (
                    <Link2 className="h-3 w-3" />
                  )}
                  <span>{copiedKey === 'link' ? 'Copied' : 'Link'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* 3-Tab Navigation */}
          <div className="mx-2.5 mt-2 grid shrink-0 grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setTab('friends');
              }}
              className={`font-mc-ten min-h-[34px] cursor-pointer px-1.5 py-1 text-[10px] tracking-wider uppercase sm:text-[11px] ${
                tab === 'friends' ? 'ore-btn-green' : 'ore-btn-stone'
              }`}
            >
              Friends ({friends.length})
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setTab('add');
              }}
              className={`font-mc-ten min-h-[34px] cursor-pointer px-1.5 py-1 text-[10px] tracking-wider uppercase sm:text-[11px] ${
                tab === 'add' ? 'ore-btn-green' : 'ore-btn-stone'
              }`}
            >
              Add Friend
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setTab('team');
              }}
              className={`font-mc-ten min-h-[34px] cursor-pointer px-1.5 py-1 text-[10px] tracking-wider uppercase sm:text-[11px] ${
                tab === 'team' ? 'ore-btn-green' : 'ore-btn-stone'
              }`}
            >
              Team Code
            </button>
          </div>

          {notice && (
            <div className="ore-warning mx-2.5 mt-2 shrink-0 px-2.5 py-1.5">
              <p className="font-mc-ten text-[10px] leading-snug text-[#ffe39c]">
                {notice}
              </p>
            </div>
          )}

          {/* Scrollable Body */}
          <div className="ore-scroll min-h-0 flex-1 overflow-y-auto p-2.5">
            {tab === 'friends' && (
              <div className="space-y-2.5">
                {/* Pending Incoming Requests fallback list */}
                {incomingRequests.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="font-mc-ten text-[10px] tracking-wider text-[#ffd24d] uppercase">
                      Incoming Requests ({incomingRequests.length})
                    </div>
                    {incomingRequests.map((req) => (
                      <div key={req.id} className="ore-inset p-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-mc-ten truncate text-xs text-white">
                              {req.fromName}
                            </div>
                            <div className="font-mc-ten text-[10px] text-[#9ea4ab] tabular-nums">
                              ID {req.fromIdNumber} · LV.{req.fromLevel}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              aria-label="Decline"
                              onClick={() => {
                                soundEngine.playClick();
                                onRespondRequest(req, false);
                              }}
                              className="ore-btn-stone flex h-8 w-8 cursor-pointer items-center justify-center"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Accept"
                              onClick={() => {
                                soundEngine.playClaim();
                                onRespondRequest(req, true);
                              }}
                              className="ore-btn-green flex h-8 w-8 cursor-pointer items-center justify-center"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Current Lobby Squad */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-mc-ten text-[10px] tracking-wider text-[#cfd4dc] uppercase">
                      In This Lobby ({members.length}/4)
                    </span>
                    {teammateCount > 0 && !isHost && (
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          onLeaveTeam();
                        }}
                        className="ore-btn-stone font-mc-ten flex cursor-pointer items-center gap-1 px-2 py-0.5 text-[10px] uppercase"
                      >
                        <LogOut className="h-3 w-3" />
                        <span>Leave</span>
                      </button>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {(members.length > 0
                      ? members
                      : [
                          {
                            idNumber: account.idNumber,
                            name: account.name,
                            level: account.level,
                            wardrobe: account.wardrobe,
                            primaryWeapon: account.loadout.primary,
                            isHost: true,
                            online: true,
                          },
                        ]
                    ).map((m) => {
                      const skin = getSkinSpec(m.wardrobe.skin);
                      return (
                        <div
                          key={m.idNumber}
                          className="ore-inset flex items-center justify-between gap-2 px-2.5 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="h-6 w-6 shrink-0 border-2 border-[#1e1e1f]"
                              style={{ backgroundColor: skin.shirt }}
                            />
                            <div className="min-w-0">
                              <div className="font-mc-ten truncate text-xs text-white">
                                {m.name}{' '}
                                {m.isHost && (
                                  <span className="text-[#ffd24d]">[Host]</span>
                                )}
                              </div>
                              <div className="font-mc-ten text-[10px] text-[#9ea4ab] tabular-nums">
                                ID {m.idNumber} · LV.{m.level} ·{' '}
                                {m.primaryWeapon === 'awp' ? 'AWP' : m.primaryWeapon === 'm870' ? 'M870' : 'AK-47'}
                              </div>
                            </div>
                          </div>
                          {isHost && m.idNumber !== account.idNumber && (
                            <button
                              type="button"
                              aria-label={`Kick ${m.name}`}
                              title="Remove from lobby"
                              onClick={() => {
                                soundEngine.playClick();
                                onKickMember(m.idNumber);
                              }}
                              className="ore-btn-stone flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center text-[#ffb4a2]"
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Quick Party Duel Launch (strictly 1v1 / 2 players only) */}
                {teammateCount === 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onStartDuel();
                    }}
                    className="ore-btn-green font-mc-ten flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 px-3 py-2 text-xs tracking-wider uppercase"
                  >
                    <Swords className="h-4 w-4" />
                    <span>Start 1v1 Duel</span>
                  </button>
                )}

                {teammateCount > 1 && isHost && (
                  <div className="ore-warning space-y-1.5 p-2.5 text-center">
                    <div className="font-mc-ten flex items-center justify-center gap-1.5 text-[11px] tracking-wider text-[#ffe39c] uppercase">
                      <Swords className="h-3.5 w-3.5 shrink-0" />
                      <span>1v1 Duel Is For 2 Players</span>
                    </div>
                    <p className="font-mc-ten text-[10px] leading-snug text-[#cfd4dc]">
                      Your lobby currently has {members.length} players. Keep only 2 players to start a 1v1 Duel.
                    </p>
                  </div>
                )}

                {/* Friends List */}
                <div>
                  <div className="font-mc-ten mb-1.5 text-[10px] tracking-wider text-[#cfd4dc] uppercase">
                    Friends List
                  </div>
                  {friends.length === 0 ? (
                    <div className="ore-inset p-3 text-center">
                      <p className="font-mc-ten text-[11px] leading-relaxed text-[#9ea4ab]">
                        No friends yet. Open the Add Friend tab to search by player ID or name.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {friends.map((f) => {
                        const inMyLobby = members.some((m) => m.idNumber === f.idNumber);
                        const skin = getSkinSpec(f.wardrobe.skin);
                        return (
                          <div
                            key={f.idNumber}
                            className="ore-inset flex items-center justify-between gap-2 p-2"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className="h-6 w-6 shrink-0 border-2 border-[#1e1e1f]"
                                style={{ backgroundColor: skin.shirt }}
                              />
                              <div className="min-w-0">
                                <div className="font-mc-ten truncate text-xs text-white">
                                  {f.name}
                                </div>
                                <div className="font-mc-ten text-[10px] text-[#9ea4ab] tabular-nums">
                                  <span
                                    className={
                                      f.online ? 'text-[#8fe06a]' : 'text-[#80858c]'
                                    }
                                  >
                                    {f.inMatch
                                      ? 'In Duel'
                                      : f.online
                                        ? 'Online'
                                        : 'Offline'}
                                  </span>{' '}
                                  · ID {f.idNumber}
                                </div>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              {f.online && !inMyLobby && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      soundEngine.playClick();
                                      onInviteFriend(f.idNumber);
                                    }}
                                    title="Invite to Lobby"
                                    className="ore-btn-green font-mc-ten cursor-pointer px-2 py-1 text-[10px] uppercase"
                                  >
                                    Invite
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      soundEngine.playClick();
                                      onJoinTeamCode(f.teamCode);
                                    }}
                                    title="Join Friend's Lobby"
                                    className="ore-btn-stone font-mc-ten cursor-pointer px-2 py-1 text-[10px] uppercase"
                                  >
                                    Join
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                aria-label="Remove friend"
                                onClick={() => {
                                  soundEngine.playClick();
                                  onRemoveFriend(f.idNumber);
                                }}
                                className="ore-btn-stone flex h-7 w-7 cursor-pointer items-center justify-center text-[#ffb4a2]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === 'add' && (
              <div className="space-y-3">
                <form onSubmit={handleSubmitSearch} className="flex items-stretch gap-1.5">
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search ID or Name..."
                    maxLength={20}
                    className="ore-inset font-mc-ten min-w-0 flex-1 px-2.5 py-2 text-xs text-white placeholder-[#7f848c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#63c241]"
                  />
                  <button
                    type="submit"
                    aria-label="Search Player"
                    className="ore-btn-green flex w-10 shrink-0 cursor-pointer items-center justify-center"
                  >
                    <Search className="h-4 w-4" />
                  </button>
                </form>

                {searchResults.length === 0 ? (
                  <div className="ore-inset p-3 text-center">
                    <p className="font-mc-ten text-[11px] leading-relaxed text-[#9ea4ab]">
                      Enter an 8-digit player ID or name to send a friend request.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {searchResults.map((p) => {
                      const alreadyFriend = friendIds.has(p.idNumber);
                      const sent = outgoingIds.has(p.idNumber);
                      const skin = getSkinSpec(p.wardrobe.skin);
                      return (
                        <div
                          key={p.idNumber}
                          className="ore-inset flex items-center justify-between gap-2 p-2"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="h-6 w-6 shrink-0 border-2 border-[#1e1e1f]"
                              style={{ backgroundColor: skin.shirt }}
                            />
                            <div className="min-w-0">
                              <div className="font-mc-ten truncate text-xs text-white">
                                {p.name}
                              </div>
                              <div className="font-mc-ten text-[10px] text-[#9ea4ab] tabular-nums">
                                ID {p.idNumber} · LV.{p.level} ·{' '}
                                {p.online ? 'Online' : 'Offline'}
                              </div>
                            </div>
                          </div>
                          {alreadyFriend ? (
                            <span className="font-mc-ten shrink-0 px-2 text-[10px] text-[#8fe06a] uppercase">
                              Friend
                            </span>
                          ) : sent ? (
                            <span className="font-mc-ten shrink-0 px-2 text-[10px] text-[#ffd24d] uppercase">
                              Sent
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                soundEngine.playClick();
                                onSendFriendRequest(p);
                              }}
                              className="ore-btn-green font-mc-ten flex shrink-0 cursor-pointer items-center gap-1 px-2.5 py-1.5 text-[10px] uppercase"
                            >
                              <UserPlus className="h-3.5 w-3.5" />
                              <span>Add</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === 'team' && (
              <div className="space-y-3">
                <div className="ore-inset p-3 text-center">
                  <div className="font-mc-ten text-[10px] tracking-wider text-[#9ea4ab] uppercase">
                    Your Team Code
                  </div>
                  <div className="font-mc-ten mt-1 text-2xl tracking-[0.14em] text-[#ffd24d] tabular-nums">
                    {myTeamCode}
                  </div>
                  <p className="font-mc-ten mt-1 text-[10px] leading-relaxed text-[#cfd4dc]">
                    Share this code with friends so they can join your bunker lobby.
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      disabled={!wsConnected}
                      onClick={() => void copyText('bigteam', myTeamCode)}
                      className="ore-btn-stone font-mc-ten inline-flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs uppercase disabled:opacity-50"
                    >
                      {copiedKey === 'bigteam' ? (
                        <Check className="h-3.5 w-3.5 text-[#8fe06a]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedKey === 'bigteam' ? 'Copied!' : 'Copy Code'}</span>
                    </button>
                    {isHost && (
                      <button
                        type="button"
                        disabled={!wsConnected}
                        onClick={() => {
                          soundEngine.playClick();
                          onRegenerateTeamCode();
                        }}
                        className="ore-btn-stone font-mc-ten inline-flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs uppercase disabled:opacity-50"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>New Code</span>
                      </button>
                    )}
                  </div>
                </div>

                <form onSubmit={handleSubmitTeamCode} className="ore-inset space-y-2 p-3">
                  <label
                    htmlFor="bf-team-code-input"
                    className="font-mc-ten block text-xs text-white uppercase"
                  >
                    Join With Team Code
                  </label>
                  <div className="flex items-stretch gap-1.5">
                    <input
                      id="bf-team-code-input"
                      type="text"
                      value={teamCodeInput}
                      onChange={(e) => setTeamCodeInput(e.target.value.toUpperCase())}
                      placeholder="BF-7K2M or 7K2M"
                      maxLength={12}
                      className="ore-inset font-mc-ten min-w-0 flex-1 px-2.5 py-2 text-xs tracking-wider text-white uppercase placeholder-[#7f848c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#63c241]"
                    />
                    <button
                      type="submit"
                      className="ore-btn-green font-mc-ten flex shrink-0 cursor-pointer items-center gap-1 px-3 py-2 text-xs uppercase"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Join</span>
                    </button>
                  </div>
                  {!wsConnected && (
                    <p className="font-mc-ten text-[10px] leading-snug text-[#ffb4a2]">
                      {wsOffline
                        ? 'Multiplayer server is unreachable on this deployment.'
                        : 'Connecting to multiplayer server...'}
                    </p>
                  )}
                </form>

                {teammateCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onLeaveTeam();
                    }}
                    className="ore-btn-stone font-mc-ten flex min-h-[38px] w-full cursor-pointer items-center justify-center gap-2 px-3 py-2 text-xs uppercase"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Leave Team Lobby</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
