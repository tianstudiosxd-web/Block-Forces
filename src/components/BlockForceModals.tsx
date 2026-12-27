import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Crosshair,
  Lock,
  Mail,
  MailOpen,
  Maximize2,
  Minimize2,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  ArenaMapId,
  GameModeId,
  GameSettings,
  GraphicsQuality,
  LoadoutConfig,
  MailItem,
  PlayerAccount,
  WardrobeConfig,
} from '../types/blockForce';
import {
  ARENA_MAPS,
  PRIMARY_WEAPONS,
  SKINS,
  TACTICAL_KITS,
  sanitizePlayerName,
  xpRequiredForLevel,
} from '../lib/blockForceStore';
import { soundEngine } from '../lib/soundEngine';
import { useIsTouchHudDevice } from '../lib/touchHud';
import { getCachedSkinThumbnail, renderSkinThumbnail } from '../lib/characterThumbnail';
import {
  preloadSkinImages,
  subscribeSkinTextureUpdates,
} from '../lib/minecraftHumanoid';
import {
  ARMOR_HELMETS,
  ARMOR_VESTS,
  getArmorHelmetSpec,
  getArmorVestSpec,
} from '../lib/armorModel';
import { TouchHudEditor } from './TouchHudEditor';
import { ArmorIcon3D } from './ArmorIcon3D';
import { BlockKitIcon3D } from './BlockKitIcon3D';
import { WeaponIcon3D } from './WeaponIcon3D';
import modeSkirmishPreview from '../assets/images/mode_skirmish_preview_1798354196977.jpg';
import modeRangePreview from '../assets/images/mode_range_preview_1798354195719.jpg';
import mapFlatWorldPreview from '../assets/images/map_flat_world_preview_1798359802654.jpg';

const MAP_PREVIEW_IMAGES: Record<ArenaMapId, string> = {
  flat_world: mapFlatWorldPreview,
};

function OreModalShell({
  title,
  onClose,
  maxWidth = 'max-w-[780px]',
  bodyScrollable = true,
  compact = false,
  children,
}: {
  title: string;
  onClose: () => void;
  maxWidth?: string;
  bodyScrollable?: boolean;
  compact?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`ore-modal-backdrop fixed inset-0 z-40 flex items-center justify-center bg-black/72 select-none ${
        compact ? 'p-1.5 sm:p-2.5' : 'p-2 sm:p-3.5'
      }`}
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          soundEngine.playClick();
          onClose();
        }
      }}
    >
      <div
        className={`ore-panel ore-modal-panel flex ${compact ? 'max-h-[90dvh]' : 'max-h-[92dvh]'} w-full ${maxWidth} flex-col overflow-hidden text-white`}
      >
        <div
          className={`ore-header flex shrink-0 items-center justify-between gap-2 ${
            compact ? 'px-2.5 py-1.5' : 'px-3 py-2 sm:px-4 sm:py-2.5'
          }`}
        >
          <h2
            className={`font-mc-ten truncate tracking-wider text-white [text-shadow:0_2px_0_#1e1e1f] ${
              compact ? 'text-sm sm:text-base' : 'text-lg sm:text-2xl'
            }`}
          >
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close modal"
            onClick={() => {
              soundEngine.playClick();
              onClose();
            }}
            className={`ore-btn-stone flex shrink-0 cursor-pointer items-center justify-center ${
              compact ? 'h-7 w-7' : 'h-8 w-8 sm:h-9 sm:w-9'
            }`}
          >
            <X className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
          </button>
        </div>
        <div
          className={
            bodyScrollable
              ? `ore-scroll min-h-0 flex-1 overflow-y-auto ${compact ? 'p-2' : 'p-2.5 sm:p-3.5'}`
              : `flex min-h-0 flex-1 flex-col overflow-hidden ${compact ? 'p-2' : 'p-2.5 sm:p-3.5'}`
          }
        >
          {children}
        </div>
      </div>
    </div>
  );
}

/* ────────────────────── MODE SELECT MODAL ────────────────────── */
export function ModeSelectModal({
  selectedMode,
  onSelectMode,
  selectedMap = 'flat_world',
  onSelectMap,
  onClose,
}: {
  selectedMode: GameModeId | null;
  onSelectMode: (mode: GameModeId | null) => void;
  selectedMap?: ArenaMapId;
  onSelectMap?: (mapId: ArenaMapId) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<'mode' | 'map'>('mode');
  const [chosenMode, setChosenMode] = useState<GameModeId | null>(
    selectedMode === 'target_range' ? 'target_range' : null,
  );

  const modes: Array<{
    id: GameModeId;
    title: string;
    subtitle: string;
    detail: string;
    color: string;
    icon: React.ReactNode;
    preview: string;
    primary?: boolean;
    locked?: boolean;
  }> = [
    {
      id: 'skirmish',
      title: 'Skirmish Arena',
      subtitle: 'Locked',
      detail: 'Bot combat mode is currently locked while the arena is being rebuilt.',
      color: 'bg-[#464a50]',
      icon: <Lock className="h-5 w-5 sm:h-6 sm:w-6" />,
      preview: modeSkirmishPreview,
      locked: true,
    },
    {
      id: 'target_range',
      title: 'Target Range',
      subtitle: 'Training',
      detail: 'Practice shooting against smooth moving redstone targets on Flat World.',
      color: 'bg-[#2d5d9f]',
      icon: <Crosshair className="h-5 w-5 sm:h-6 sm:w-6" />,
      preview: modeRangePreview,
      primary: true,
    },
  ];

  const activeModeObj = modes.find((m) => m.id === chosenMode) ?? null;

  const cardHeightClass = 'h-[clamp(240px,64dvh,410px)]';

  return (
    <OreModalShell
      title={step === 'mode' ? 'Select Mode' : 'Select Map'}
      onClose={onClose}
      maxWidth="max-w-[580px]"
    >
      <div className="flex flex-col gap-2">
        <div className="flex h-8 shrink-0 items-center justify-between gap-2">
          {step === 'map' ? (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setStep('mode');
              }}
              className="ore-btn-stone font-mc-ten inline-flex h-7 cursor-pointer items-center gap-1.5 px-2.5 text-[11px] uppercase sm:text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
          ) : (
            <span className="font-mc-ten text-[11px] tracking-wide text-[#9ea4ab] uppercase sm:text-xs">
              Step 1 / 2
            </span>
          )}
          <span className="font-mc-ten truncate text-[11px] tracking-wide text-[#8fe06a] uppercase sm:text-xs">
            {step === 'map' && activeModeObj ? activeModeObj.title : 'Choose Mode'}
          </span>
        </div>

        {step === 'mode' ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {modes.map((m) => {
              const isLocked = Boolean(m.locked);
              const isSelected = !isLocked && selectedMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={isLocked}
                  aria-disabled={isLocked}
                  onClick={() => {
                    if (isLocked) return;
                    soundEngine.playClick();
                    setChosenMode(m.id);
                    onSelectMode(m.id);
                    if (onSelectMap) {
                      setStep('map');
                    } else {
                      onClose();
                    }
                  }}
                  className={`group flex ${cardHeightClass} w-full flex-col gap-2 overflow-hidden p-3 text-left transition-colors focus:outline-none sm:gap-2.5 sm:p-4 ${
                    isLocked
                      ? 'ore-inset cursor-not-allowed opacity-75'
                      : isSelected
                        ? 'cursor-pointer border-[3px] border-[#63c241] bg-[#262d26] focus-visible:ring-2 focus-visible:ring-[#63c241]'
                        : 'ore-inset cursor-pointer hover:bg-[#323438] focus-visible:ring-2 focus-visible:ring-[#63c241]'
                  }`}
                >
                  <div className="flex shrink-0 flex-col items-start gap-1.5 sm:gap-2">
                    <div
                      className={`ore-frame flex h-8 w-8 shrink-0 items-center justify-center text-white sm:h-10 sm:w-10 ${m.color}`}
                    >
                      {m.icon}
                    </div>
                    <div className="flex flex-col gap-0.5 sm:gap-1">
                      <h3 className="font-mc-ten text-sm leading-tight tracking-wide text-white uppercase [text-shadow:0_2px_0_#141516] sm:text-lg">
                        {m.title}
                      </h3>
                      <p
                        className={`font-mc-ten text-[10px] leading-none tracking-wide sm:text-xs ${
                          isLocked ? 'text-[#9ea4ab]' : 'text-[#8fe06a]'
                        }`}
                      >
                        {m.subtitle}
                      </p>
                    </div>
                  </div>

                  <div className="relative min-h-0 w-full flex-1 overflow-hidden border-2 border-[#1e1e1f] bg-[#141517]">
                    <img
                      src={m.preview}
                      alt={`${m.title} preview`}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className={`h-full w-full object-cover object-center ${
                        isLocked
                          ? 'grayscale brightness-50'
                          : 'transition-transform duration-200 group-hover:scale-105'
                      }`}
                    />
                    {isLocked && (
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/35">
                        <div className="ore-frame flex h-9 w-9 items-center justify-center bg-[#23252a]/90 text-[#d0d5dd] sm:h-10 sm:w-10">
                          <Lock className="h-4 w-4 sm:h-5 sm:w-5" />
                        </div>
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_12px_rgba(0,0,0,0.45)]" />
                  </div>

                  <div className="flex w-full shrink-0 flex-col gap-1.5 sm:gap-2">
                    <p className="font-sans text-[10.5px] leading-snug text-[#cfd4dc] sm:text-[11.5px]">
                      {m.detail}
                    </p>
                    <div
                      className={`flex min-h-[34px] w-full items-center justify-center gap-1.5 px-3 py-1 font-mc-ten text-xs tracking-wider uppercase sm:min-h-[38px] sm:text-sm ${
                        isLocked
                          ? 'ore-btn-stone opacity-70'
                          : isSelected || m.primary
                            ? 'ore-btn-green'
                            : 'ore-btn-stone'
                      }`}
                    >
                      {isLocked ? (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          Locked
                        </>
                      ) : (
                        'Select'
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex justify-center">
            {ARENA_MAPS.map((mapSpec) => {
              const active = selectedMap === mapSpec.id;
              return (
                <button
                  key={mapSpec.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onSelectMap?.(mapSpec.id);
                    onClose();
                  }}
                  className={`group flex ${cardHeightClass} w-[calc(50%-6px)] cursor-pointer flex-col gap-2 overflow-hidden p-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#63c241] sm:w-[calc(50%-8px)] sm:gap-2.5 sm:p-4 ${
                    active
                      ? 'border-[3px] border-[#63c241] bg-[#262d26]'
                      : 'ore-inset hover:bg-[#323438]'
                  }`}
                >
                  <div className="flex shrink-0 flex-col items-start gap-1.5 sm:gap-2">
                    <span
                      className="ore-frame h-8 w-8 shrink-0 sm:h-10 sm:w-10"
                      style={{ backgroundColor: mapSpec.accent }}
                    />
                    <div className="flex flex-col gap-0.5 sm:gap-1">
                      <h3 className="font-mc-ten text-sm leading-tight tracking-wide text-white uppercase [text-shadow:0_2px_0_#141516] sm:text-lg">
                        {mapSpec.name}
                      </h3>
                      <p className="font-mc-ten text-[10px] leading-none tracking-wide text-[#8fe06a] uppercase sm:text-xs">
                        {mapSpec.subtitle}
                      </p>
                    </div>
                  </div>

                  <div className="relative min-h-0 w-full flex-1 overflow-hidden border-2 border-[#1e1e1f] bg-[#141517]">
                    <img
                      src={MAP_PREVIEW_IMAGES[mapSpec.id]}
                      alt={`${mapSpec.name} preview`}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="h-full w-full object-cover object-center transition-transform duration-200 group-hover:scale-105"
                    />
                    <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_12px_rgba(0,0,0,0.45)]" />
                  </div>

                  <div className="flex w-full shrink-0 flex-col gap-1.5 sm:gap-2">
                    <p className="font-sans text-[10.5px] leading-snug text-[#cfd4dc] sm:text-[11.5px]">
                      {mapSpec.detail}
                    </p>
                    <div
                      className={`flex min-h-[34px] w-full items-center justify-center px-3 py-1 font-mc-ten text-xs tracking-wider uppercase sm:min-h-[38px] sm:text-sm ${
                        active ? 'ore-btn-green' : 'ore-btn-stone'
                      }`}
                    >
                      Select
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </OreModalShell>
  );
}

/* ────────────────────── LOADOUT MODAL ────────────────────── */
export function LoadoutModal({
  loadout,
  onChange,
  onClose,
}: {
  loadout: LoadoutConfig;
  onChange: (next: LoadoutConfig) => void;
  onClose: () => void;
}) {
  const isTouch = useIsTouchHudDevice();
  const [tab, setTab] = useState<'primary' | 'armor' | 'helmet' | 'tactical'>('primary');
  const activePrimary = PRIMARY_WEAPONS.find((w) => w.id === loadout.primary) || PRIMARY_WEAPONS[0];
  const activeTactical = TACTICAL_KITS.find((t) => t.id === loadout.tactical) || TACTICAL_KITS[0];
  const activeArmor = getArmorVestSpec(loadout.armor);
  const activeHelmet = getArmorHelmetSpec(loadout.helmet);

  const renderStatBar = (
    label: string,
    val: number,
    max: number,
    displayValue: string,
    equipped: boolean,
  ) => {
    const pct = Math.max(8, Math.min(100, Math.round((val / max) * 100)));
    return (
      <div className={`flex items-center ${isTouch ? 'gap-1.5' : 'gap-2.5'}`}>
        <span
          className={`shrink-0 font-sans font-medium leading-none ${
            isTouch ? 'w-[46px] text-[9px]' : 'w-[62px] text-[11px]'
          } ${equipped ? 'text-[#e5f5e0]' : 'text-[#c5cbd4]'}`}
        >
          {label}
        </span>
        <div
          className={`${isTouch ? 'h-1' : 'h-1.5'} min-w-0 flex-1 overflow-hidden border border-[#141516] bg-[#17181a]`}
        >
          <div
            className={`h-full transition-[width] duration-200 ${
              equipped ? 'bg-[#d1d5db]' : 'bg-[#9ca3af]'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <span
          className={`shrink-0 text-right font-mono font-semibold leading-none text-white tabular-nums ${
            isTouch ? 'w-[30px] text-[9px]' : 'w-[40px] text-[11px]'
          }`}
        >
          {displayValue}
        </span>
      </div>
    );
  };

  return (
    <OreModalShell
      title="Loadout"
      onClose={onClose}
      maxWidth={isTouch ? 'max-w-[600px]' : 'max-w-[960px]'}
      bodyScrollable={false}
      compact={isTouch}
    >
      {/* Slot tabs (same 4-column layout on Windows, Android phone & tablet) */}
      <div className={`grid shrink-0 grid-cols-4 ${isTouch ? 'mb-1.5 gap-1.5' : 'mb-2.5 gap-2'}`}>
        {(
          [
            { id: 'primary', label: 'Primary' },
            { id: 'armor', label: 'Armor' },
            { id: 'helmet', label: 'Helmet' },
            { id: 'tactical', label: 'Block Kit' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setTab(t.id);
            }}
            className={`font-mc-ten shrink-0 cursor-pointer whitespace-nowrap tracking-wider uppercase ${
              isTouch ? 'min-h-[26px] px-1.5 py-0.5 text-[9.5px]' : 'min-h-[38px] px-2.5 py-1.5 text-sm'
            } ${tab === t.id ? 'ore-btn-green' : 'ore-btn-stone'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Currently equipped summary bar (same 4-column layout on Windows, Android phone & tablet) */}
      <div
        className={`ore-inset grid shrink-0 grid-cols-4 items-center ${
          isTouch ? 'mb-1.5 gap-1 px-2 py-1' : 'mb-3 gap-2 px-3 py-1.5'
        }`}
      >
        <div className={`flex min-w-0 items-center ${isTouch ? 'gap-1' : 'gap-2'}`}>
          <div className={`flex shrink-0 items-center justify-center ${isTouch ? 'h-5 w-7' : 'h-8 w-12'}`}>
            <WeaponIcon3D
              weaponId={activePrimary.id}
              alt={activePrimary.name}
              className="h-full w-full object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]"
            />
          </div>
          <div className="min-w-0">
            <div className={`font-sans font-medium leading-tight text-[#9ea4ab] ${isTouch ? 'text-[7.5px]' : 'text-[10px]'}`}>
              Primary
            </div>
            <div className={`font-mc-ten truncate leading-tight text-white ${isTouch ? 'text-[9px]' : 'text-xs'}`}>
              {activePrimary.name}
            </div>
          </div>
        </div>
        <div className={`flex min-w-0 items-center border-l-2 border-[#1e1e1f] ${isTouch ? 'gap-1 pl-1.5' : 'gap-2 pl-2.5'}`}>
          <div className={`flex shrink-0 items-center justify-center ${isTouch ? 'h-5 w-5' : 'h-8 w-8'}`}>
            <ArmorIcon3D
              slot="armor"
              itemId={activeArmor.id}
              alt={activeArmor.name}
              className="h-full w-full object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]"
            />
          </div>
          <div className="min-w-0">
            <div className={`truncate font-sans font-medium leading-tight text-[#9ea4ab] ${isTouch ? 'text-[7.5px]' : 'text-[10px]'}`}>
              {isTouch ? 'Armor' : `Armor · ${activeArmor.stats.defense > 0 ? `${activeArmor.stats.defense} DEF` : 'None'}`}
            </div>
            <div className={`font-mc-ten truncate leading-tight text-white ${isTouch ? 'text-[9px]' : 'text-xs'}`}>
              {activeArmor.name}
            </div>
          </div>
        </div>
        <div className={`flex min-w-0 items-center border-l-2 border-[#1e1e1f] ${isTouch ? 'gap-1 pl-1.5' : 'gap-2 pl-2.5'}`}>
          <div className={`flex shrink-0 items-center justify-center ${isTouch ? 'h-5 w-5' : 'h-8 w-8'}`}>
            <ArmorIcon3D
              slot="helmet"
              itemId={activeHelmet.id}
              alt={activeHelmet.name}
              className="h-full w-full object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]"
            />
          </div>
          <div className="min-w-0">
            <div className={`truncate font-sans font-medium leading-tight text-[#9ea4ab] ${isTouch ? 'text-[7.5px]' : 'text-[10px]'}`}>
              {isTouch ? 'Helmet' : `Helmet · ${activeHelmet.stats.headProtection > 0 ? `${activeHelmet.stats.headProtection} HEAD` : 'None'}`}
            </div>
            <div className={`font-mc-ten truncate leading-tight text-white ${isTouch ? 'text-[9px]' : 'text-xs'}`}>
              {activeHelmet.name}
            </div>
          </div>
        </div>
        <div className={`flex min-w-0 items-center border-l-2 border-[#1e1e1f] ${isTouch ? 'gap-1 pl-1.5' : 'gap-2 pl-2.5'}`}>
          <div className={`flex shrink-0 items-center justify-center ${isTouch ? 'h-5 w-5' : 'h-8 w-8'}`}>
            <BlockKitIcon3D
              kitId={activeTactical.id}
              alt={activeTactical.name}
              className="h-full w-full object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]"
            />
          </div>
          <div className="min-w-0">
            <div className={`font-sans font-medium leading-tight text-[#9ea4ab] ${isTouch ? 'text-[7.5px]' : 'text-[10px]'}`}>
              Kit
            </div>
            <div className={`font-mc-ten truncate leading-tight text-white ${isTouch ? 'text-[9px]' : 'text-xs'}`}>
              {activeTactical.name}
            </div>
          </div>
        </div>
      </div>

      {tab === 'primary' && (() => {
        const recoilScore = Math.min(
          100,
          Math.round(
            activePrimary.recoilVertical * 1120 +
              activePrimary.recoilHorizontal * 1000 +
              activePrimary.recoilMaxClimb * 34 +
              activePrimary.sprayRecoilRamp * 12,
          ),
        );
        const spreadScore = Math.min(
          100,
          Math.round(
            activePrimary.spread * 520 +
              activePrimary.maxSpraySpread * 180 +
              activePrimary.spraySpreadRamp * 12,
          ),
        );
        return (
          <div className={`flex min-h-0 flex-1 flex-col overflow-hidden ${isTouch ? 'gap-1.5' : 'gap-2.5'}`}>
            {/* Independently scrollable 4-column landscape weapon grid (identical on Windows & Android/tablet) */}
            <div className="ore-scroll min-h-0 flex-1 overflow-y-auto pr-1 pb-0.5">
              <div className={`grid grid-cols-4 ${isTouch ? 'gap-1.5' : 'gap-2.5'}`}>
                {PRIMARY_WEAPONS.map((w) => {
                  const equipped = loadout.primary === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onChange({ ...loadout, primary: w.id as LoadoutConfig['primary'] });
                      }}
                      className={`group flex aspect-[16/10] w-full cursor-pointer flex-col overflow-hidden text-left ${
                        isTouch ? 'p-1.5' : 'p-2.5'
                      } ${equipped ? 'ore-tile-active' : 'ore-inset hover:bg-[#313336]'}`}
                    >
                      <div className="flex shrink-0 items-center justify-between gap-1">
                        <h3
                          className={`font-mc-ten truncate leading-none text-white ${
                            isTouch ? 'text-[10px]' : 'text-[15px]'
                          }`}
                        >
                          {w.name}
                        </h3>
                        {equipped ? (
                          <Check className={`${isTouch ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'} shrink-0 text-white`} />
                        ) : (
                          <span
                            className={`shrink-0 font-mono leading-none text-[#aeb5bf] ${
                              isTouch ? 'text-[8px]' : 'text-[10px]'
                            }`}
                          >
                            {w.range}m
                          </span>
                        )}
                      </div>

                      <div className="relative my-0.5 flex min-h-0 flex-1 items-center justify-center overflow-hidden px-0.5">
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_52%,rgba(255,255,255,0.08),transparent_72%)]"
                        />
                        <WeaponIcon3D
                          weaponId={w.id}
                          alt={`${w.name} 3D model`}
                          className="relative z-10 h-full w-full object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.72)] transition-transform duration-150 group-hover:scale-[1.04]"
                        />
                      </div>

                      <div className="flex shrink-0 items-center justify-between gap-1">
                        <p
                          className={`truncate font-sans font-medium leading-none ${
                            isTouch ? 'text-[7.5px]' : 'text-[10px]'
                          } ${equipped ? 'text-[#ddf2d6]' : 'text-[#aeb5bf]'}`}
                        >
                          {w.role}
                        </p>
                        {equipped && !isTouch && (
                          <span className="font-mc-ten shrink-0 text-[9px] leading-none tracking-wide text-white uppercase">
                            Equipped
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Pinned selected weapon stats panel (2-column layout on both Windows & Android/tablet) */}
            <div className={`ore-inset shrink-0 ${isTouch ? 'p-1.5 px-2' : 'p-2.5 sm:p-3'}`}>
              <div className={`flex items-baseline justify-between gap-2 ${isTouch ? 'mb-1' : 'mb-2'}`}>
                <div className="flex min-w-0 items-baseline gap-1.5">
                  <h3 className={`font-mc-ten truncate leading-none text-white ${isTouch ? 'text-xs' : 'text-base'}`}>
                    {activePrimary.name}
                  </h3>
                  <span className={`truncate font-sans font-medium text-[#b6bdc6] ${isTouch ? 'text-[9px]' : 'text-[11px]'}`}>
                    {activePrimary.role} · {activePrimary.effectiveRange}m eff. / {activePrimary.range}m max
                  </span>
                </div>
                <span
                  className={`font-mc-ten shrink-0 tracking-wide text-[#76dc50] uppercase ${
                    isTouch ? 'text-[8px]' : 'text-[10px]'
                  }`}
                >
                  Equipped
                </span>
              </div>
              <div className={`grid grid-cols-2 ${isTouch ? 'gap-x-3 gap-y-1' : 'gap-x-5 gap-y-1.5'}`}>
                {renderStatBar(
                  'Damage',
                  activePrimary.damage * activePrimary.pellets,
                  120,
                  `${activePrimary.damage * activePrimary.pellets}`,
                  true,
                )}
                {renderStatBar('Mag Size', activePrimary.magSize, 35, `${activePrimary.magSize}`, true)}
                {renderStatBar(
                  'Fire Rate',
                  activePrimary.fireRate,
                  11.5,
                  `${activePrimary.fireRate.toFixed(1)}/s`,
                  true,
                )}
                {renderStatBar('Recoil', recoilScore, 100, `${recoilScore}`, true)}
                {renderStatBar('Range', activePrimary.range, 220, `${activePrimary.range}m`, true)}
                {renderStatBar('Spread', spreadScore, 100, `${spreadScore}`, true)}
              </div>
            </div>
          </div>
        );
      })()}

      {tab === 'armor' && (
        <div className={`flex min-h-0 flex-1 flex-col overflow-hidden ${isTouch ? 'gap-1.5' : 'gap-2.5'}`}>
          {/* Independently scrollable 4-column landscape armor grid (identical on Windows & Android/tablet) */}
          <div className="ore-scroll min-h-0 flex-1 overflow-y-auto pr-1 pb-0.5">
            <div className={`grid grid-cols-4 ${isTouch ? 'gap-1.5' : 'gap-2.5'}`}>
              {ARMOR_VESTS.map((v) => {
                const equipped = loadout.armor === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onChange({ ...loadout, armor: v.id });
                    }}
                    className={`group flex aspect-[16/10] w-full cursor-pointer flex-col overflow-hidden text-left ${
                      isTouch ? 'p-1.5' : 'p-2.5'
                    } ${equipped ? 'ore-tile-active' : 'ore-inset hover:bg-[#313336]'}`}
                  >
                    <div className="flex shrink-0 items-center justify-between gap-1">
                      <h3
                        className={`font-mc-ten truncate leading-none text-white ${
                          isTouch ? 'text-[10px]' : 'text-[15px]'
                        }`}
                      >
                        {v.name}
                      </h3>
                      {equipped ? (
                        <Check className={`${isTouch ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'} shrink-0 text-white`} />
                      ) : (
                        <span
                          className={`shrink-0 font-mono leading-none text-[#aeb5bf] ${
                            isTouch ? 'text-[8px]' : 'text-[10px]'
                          }`}
                        >
                          {v.stats.defense}
                        </span>
                      )}
                    </div>

                    <div className="relative my-0.5 flex min-h-0 flex-1 items-center justify-center overflow-hidden px-0.5">
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_52%,rgba(255,255,255,0.08),transparent_72%)]"
                      />
                      <ArmorIcon3D
                        slot="armor"
                        itemId={v.id}
                        alt={`${v.name} 3D model`}
                        className="relative z-10 h-full w-full object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.72)] transition-transform duration-150 group-hover:scale-[1.04]"
                      />
                    </div>

                    <div className="flex shrink-0 items-center justify-between gap-1">
                      <p
                        className={`truncate font-sans font-medium leading-none ${
                          isTouch ? 'text-[7.5px]' : 'text-[10px]'
                        } ${equipped ? 'text-[#ddf2d6]' : 'text-[#aeb5bf]'}`}
                      >
                        {v.role}
                      </p>
                      {equipped && !isTouch && (
                        <span className="font-mc-ten shrink-0 text-[9px] leading-none tracking-wide text-white uppercase">
                          Equipped
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pinned selected armor stats panel (2-column layout on both Windows & Android/tablet) */}
          <div className={`ore-inset shrink-0 ${isTouch ? 'p-1.5 px-2' : 'p-2.5 sm:p-3'}`}>
            <div className={`flex items-baseline justify-between gap-2 ${isTouch ? 'mb-1' : 'mb-2'}`}>
              <div className="flex min-w-0 items-baseline gap-1.5">
                <h3 className={`font-mc-ten truncate leading-none text-white ${isTouch ? 'text-xs' : 'text-base'}`}>
                  {activeArmor.name}
                </h3>
                <span className={`truncate font-sans font-medium text-[#b6bdc6] ${isTouch ? 'text-[9px]' : 'text-[11px]'}`}>
                  {activeArmor.role}
                </span>
              </div>
              <span
                className={`font-mc-ten shrink-0 tracking-wide text-[#76dc50] uppercase ${
                  isTouch ? 'text-[8px]' : 'text-[10px]'
                }`}
              >
                Equipped
              </span>
            </div>
            <div className={`grid grid-cols-2 ${isTouch ? 'gap-x-3 gap-y-1' : 'gap-x-5 gap-y-1.5'}`}>
              {renderStatBar('Defense', activeArmor.stats.defense, 100, `${activeArmor.stats.defense}`, true)}
              {renderStatBar('Mobility', activeArmor.stats.mobility, 100, `${activeArmor.stats.mobility}%`, true)}
              {renderStatBar(
                'Dmg Red.',
                Math.round(activeArmor.stats.damageReduction * 100),
                50,
                activeArmor.stats.damageReduction > 0
                  ? `-${Math.round(activeArmor.stats.damageReduction * 100)}%`
                  : '0%',
                true,
              )}
              {renderStatBar(
                'Blast Res.',
                activeArmor.stats.blastResist,
                100,
                `${activeArmor.stats.blastResist}%`,
                true,
              )}
            </div>
            <div
              className={`border-t border-[#1e1e1f] font-medium leading-tight text-[#cfd4dc] ${
                isTouch ? 'mt-1 pt-1 text-[8.5px]' : 'mt-2 pt-1.5 text-[10.5px]'
              }`}
            >
              <span className={`font-mc-ten mr-1.5 text-[#ffd24d] uppercase ${isTouch ? 'text-[8px]' : 'text-[10px]'}`}>
                Trait:
              </span>
              {activeArmor.stats.special}
            </div>
          </div>
        </div>
      )}

      {tab === 'helmet' && (
        <div className={`flex min-h-0 flex-1 flex-col overflow-hidden ${isTouch ? 'gap-1.5' : 'gap-2.5'}`}>
          {/* Independently scrollable 4-column landscape helmet grid (identical on Windows & Android/tablet) */}
          <div className="ore-scroll min-h-0 flex-1 overflow-y-auto pr-1 pb-0.5">
            <div className={`grid grid-cols-4 ${isTouch ? 'gap-1.5' : 'gap-2.5'}`}>
              {ARMOR_HELMETS.map((h) => {
                const equipped = loadout.helmet === h.id;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onChange({ ...loadout, helmet: h.id });
                    }}
                    className={`group flex aspect-[16/10] w-full cursor-pointer flex-col overflow-hidden text-left ${
                      isTouch ? 'p-1.5' : 'p-2.5'
                    } ${equipped ? 'ore-tile-active' : 'ore-inset hover:bg-[#313336]'}`}
                  >
                    <div className="flex shrink-0 items-center justify-between gap-1">
                      <h3
                        className={`font-mc-ten truncate leading-none text-white ${
                          isTouch ? 'text-[10px]' : 'text-[15px]'
                        }`}
                      >
                        {h.name}
                      </h3>
                      {equipped ? (
                        <Check className={`${isTouch ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'} shrink-0 text-white`} />
                      ) : (
                        <span
                          className={`shrink-0 font-mono leading-none text-[#aeb5bf] ${
                            isTouch ? 'text-[8px]' : 'text-[10px]'
                          }`}
                        >
                          {h.stats.headProtection}
                        </span>
                      )}
                    </div>

                    <div className="relative my-0.5 flex min-h-0 flex-1 items-center justify-center overflow-hidden px-0.5">
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_52%,rgba(255,255,255,0.08),transparent_72%)]"
                      />
                      <ArmorIcon3D
                        slot="helmet"
                        itemId={h.id}
                        alt={`${h.name} 3D model`}
                        className="relative z-10 h-full w-full object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.72)] transition-transform duration-150 group-hover:scale-[1.04]"
                      />
                    </div>

                    <div className="flex shrink-0 items-center justify-between gap-1">
                      <p
                        className={`truncate font-sans font-medium leading-none ${
                          isTouch ? 'text-[7.5px]' : 'text-[10px]'
                        } ${equipped ? 'text-[#ddf2d6]' : 'text-[#aeb5bf]'}`}
                      >
                        {h.role}
                      </p>
                      {equipped && !isTouch && (
                        <span className="font-mc-ten shrink-0 text-[9px] leading-none tracking-wide text-white uppercase">
                          Equipped
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pinned selected helmet stats panel (2-column layout on both Windows & Android/tablet) */}
          <div className={`ore-inset shrink-0 ${isTouch ? 'p-1.5 px-2' : 'p-2.5 sm:p-3'}`}>
            <div className={`flex items-baseline justify-between gap-2 ${isTouch ? 'mb-1' : 'mb-2'}`}>
              <div className="flex min-w-0 items-baseline gap-1.5">
                <h3 className={`font-mc-ten truncate leading-none text-white ${isTouch ? 'text-xs' : 'text-base'}`}>
                  {activeHelmet.name}
                </h3>
                <span className={`truncate font-sans font-medium text-[#b6bdc6] ${isTouch ? 'text-[9px]' : 'text-[11px]'}`}>
                  {activeHelmet.role}
                </span>
              </div>
              <span
                className={`font-mc-ten shrink-0 tracking-wide text-[#76dc50] uppercase ${
                  isTouch ? 'text-[8px]' : 'text-[10px]'
                }`}
              >
                Equipped
              </span>
            </div>
            <div className={`grid grid-cols-2 ${isTouch ? 'gap-x-3 gap-y-1' : 'gap-x-5 gap-y-1.5'}`}>
              {renderStatBar(
                'Head Armor',
                activeHelmet.stats.headProtection,
                100,
                `${activeHelmet.stats.headProtection}`,
                true,
              )}
              {renderStatBar('Ricochet', activeHelmet.stats.ricochet, 50, `${activeHelmet.stats.ricochet}%`, true)}
              {renderStatBar(
                'Head Red.',
                Math.round(activeHelmet.stats.headReduction * 100),
                75,
                activeHelmet.stats.headReduction > 0
                  ? `-${Math.round(activeHelmet.stats.headReduction * 100)}%`
                  : '0%',
                true,
              )}
              {renderStatBar('Mobility', activeHelmet.stats.mobility, 100, `${activeHelmet.stats.mobility}%`, true)}
            </div>
            <div
              className={`border-t border-[#1e1e1f] font-medium leading-tight text-[#cfd4dc] ${
                isTouch ? 'mt-1 pt-1 text-[8.5px]' : 'mt-2 pt-1.5 text-[10.5px]'
              }`}
            >
              <span className={`font-mc-ten mr-1.5 text-[#ffd24d] uppercase ${isTouch ? 'text-[8px]' : 'text-[10px]'}`}>
                Trait:
              </span>
              {activeHelmet.stats.special}
            </div>
          </div>
        </div>
      )}

      {tab === 'tactical' && (
        <div className="ore-scroll min-h-0 flex-1 overflow-y-auto pr-1 pb-1">
          <div className={`grid grid-cols-2 ${isTouch ? 'gap-1.5' : 'gap-2.5'}`}>
          {TACTICAL_KITS.map((kit) => {
            const equipped = loadout.tactical === kit.id;
            return (
              <button
                key={kit.id}
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onChange({ ...loadout, tactical: kit.id });
                }}
                className={`flex cursor-pointer items-center text-left ${
                  isTouch ? 'gap-2 p-1.5' : 'gap-3 p-2.5 sm:p-3'
                } ${equipped ? 'ore-tile-active' : 'ore-inset hover:bg-[#313336]'}`}
              >
                <div className={`flex shrink-0 items-center justify-center ${isTouch ? 'h-8 w-8' : 'h-12 w-12'}`}>
                  <BlockKitIcon3D
                    kitId={kit.id}
                    alt={kit.name}
                    className={`${isTouch ? 'h-8 w-8' : 'h-12 w-12'} object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.55)]`}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className={`font-mc-ten truncate leading-tight text-white ${isTouch ? 'text-xs' : 'text-sm sm:text-base'}`}>
                    {kit.name}
                  </h3>
                  <p
                    className={`mt-0.5 font-sans text-[11px] font-medium leading-tight tabular-nums ${
                      equipped ? 'text-[#ddf2d6]' : 'text-[#b6bdc6]'
                    }`}
                  >
                    {kit.role} · {kit.charges} charges
                  </p>
                  <p
                    className={`mt-1 font-sans text-[11px] leading-tight tabular-nums ${
                      equipped ? 'text-white/90' : 'text-[#cfd4dc]'
                    }`}
                  >
                    {kit.description ??
                      (kit.explosive
                        ? 'Throws an explosive TNT charge'
                        : `Block Durability: ${kit.hp} HP`)}
                  </p>
                </div>
                <div className="font-mc-ten shrink-0 text-xs uppercase text-white">
                  {equipped ? <Check className="h-5 w-5" /> : <Shield className="h-4 w-4 text-[#9ea4ab]" />}
                </div>
              </button>
            );
          })}
          </div>
        </div>
      )}
    </OreModalShell>
  );
}

/* ────────────────────── WARDROBE MODAL ────────────────────── */
export function WardrobeModal({
  wardrobe,
  onChange,
  onClose,
}: {
  wardrobe: WardrobeConfig;
  onChange: (next: WardrobeConfig) => void;
  onClose: () => void;
}) {
  const [skinTick, setSkinTick] = useState(0);
  const [thumbs, setThumbs] = useState<Record<string, string | null>>(() => {
    const initial: Record<string, string | null> = {};
    for (const s of SKINS) {
      initial[s.id] = getCachedSkinThumbnail(s.id);
    }
    return initial;
  });

  useEffect(() => {
    preloadSkinImages(SKINS);
    return subscribeSkinTextureUpdates(() => {
      setSkinTick((n) => n + 1);
    });
  }, []);

  // Render any uncached 3D skin portraits one-by-one after paint so opening Wardrobe never hitches
  useEffect(() => {
    let cancelled = false;
    let idx = 0;
    let timerId = 0;

    const renderNext = () => {
      if (cancelled) return;
      while (idx < SKINS.length) {
        const s = SKINS[idx++];
        const cached = getCachedSkinThumbnail(s.id);
        if (cached) {
          setThumbs((prev) => (prev[s.id] === cached ? prev : { ...prev, [s.id]: cached }));
          continue;
        }
        const rendered = renderSkinThumbnail(s.id);
        if (rendered) {
          setThumbs((prev) => (prev[s.id] === rendered ? prev : { ...prev, [s.id]: rendered }));
        }
        timerId = window.setTimeout(renderNext, 16);
        return;
      }
    };

    timerId = window.setTimeout(renderNext, 24);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [skinTick]);

  return (
    <OreModalShell title="Wardrobe" onClose={onClose} maxWidth="max-w-[780px]">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {SKINS.map((s) => {
          const active = wardrobe.skin === s.id;
          const thumb = thumbs[s.id] ?? null;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onChange({ ...wardrobe, skin: s.id });
              }}
              className={`flex cursor-pointer flex-col items-center gap-1 p-2 text-center ${
                active ? 'ore-tile-active' : 'ore-inset hover:bg-[#313336]'
              }`}
            >
              <div className="flex h-24 w-20 items-center justify-center sm:h-28 sm:w-24">
                {thumb ? (
                  <img
                    src={thumb}
                    alt={s.name}
                    draggable={false}
                    className="h-full w-full object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.55)]"
                  />
                ) : (
                  <span className="font-mc-ten text-[10px] tracking-wider text-[#9ea4ab] uppercase">
                    Loading
                  </span>
                )}
              </div>
              <span className="font-mc-ten text-xs leading-tight text-white sm:text-sm">{s.name}</span>
            </button>
          );
        })}
      </div>
    </OreModalShell>
  );
}

/* ────────────────────── MAIL BOX MODAL ────────────────────── */
export function MailModal({
  mails,
  onMarkRead,
  onClaim,
  onClaimAll,
  onDeleteRead,
  onClose,
}: {
  mails: MailItem[];
  onMarkRead: (id: string) => void;
  onClaim: (id: string) => void;
  onClaimAll: () => void;
  onDeleteRead: () => void;
  onClose: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string>(mails[0]?.id ?? '');
  const selected = mails.find((m) => m.id === selectedId) || mails[0];
  const hasClaimable = mails.some((m) => m.reward && !m.claimed);

  const handleSelect = (mail: MailItem) => {
    soundEngine.playClick();
    setSelectedId(mail.id);
    if (!mail.read) onMarkRead(mail.id);
  };

  return (
    <OreModalShell title="System Mail Box" onClose={onClose} maxWidth="max-w-[820px]">
      <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          disabled={!hasClaimable}
          onClick={() => {
            soundEngine.playClaim();
            onClaimAll();
          }}
          className={`font-mc-ten min-h-[38px] px-3 py-1.5 text-xs tracking-wider uppercase ${
            hasClaimable ? 'ore-btn-green cursor-pointer' : 'ore-btn-locked cursor-not-allowed'
          }`}
        >
          Claim All
        </button>
        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onDeleteRead();
          }}
          className="ore-btn-stone font-mc-ten flex min-h-[38px] cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs tracking-wider uppercase"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear Read
        </button>
      </div>

      {mails.length === 0 ? (
        <div className="ore-inset flex flex-col items-center justify-center py-8 text-center">
          <MailOpen className="mb-1.5 h-8 w-8 text-[#7e848c]" />
          <p className="font-mc-ten text-base text-[#cfd4dc]">Mail box is empty</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <div className="space-y-1.5 sm:col-span-5">
            {mails.map((mail) => {
              const active = selected?.id === mail.id;
              return (
                <button
                  key={mail.id}
                  type="button"
                  onClick={() => handleSelect(mail)}
                  className={`flex w-full cursor-pointer items-start gap-2 p-2 text-left ${
                    active ? 'ore-tile-active' : 'ore-inset hover:bg-[#313336]'
                  }`}
                >
                  {mail.read ? (
                    <MailOpen className="mt-0.5 h-4 w-4 shrink-0 text-[#cfd4dc]" />
                  ) : (
                    <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#ffd24d]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-mc-ten truncate text-xs text-white sm:text-sm">
                      {mail.subject}
                    </div>
                    <div className="font-mc-ten mt-0.5 flex items-center justify-between gap-2 text-[10px] text-[#cfd4dc]">
                      <span className="truncate">{mail.sender}</span>
                      <span>{mail.date}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="ore-inset flex flex-col gap-2.5 p-3 sm:col-span-7">
            {selected && (
              <>
                <div>
                  <div className="border-b-2 border-[#1e1e1f] pb-2">
                    <h3 className="font-mc-ten text-base text-white sm:text-lg">{selected.subject}</h3>
                    <p className="font-mc-ten mt-0.5 text-xs text-[#8fe06a]">
                      From: {selected.sender} · {selected.date}
                    </p>
                  </div>
                  <p className="font-mc-ten mt-2 text-xs leading-snug text-[#e4e6eb] sm:text-sm">
                    {selected.body}
                  </p>
                </div>

                {selected.reward && (
                  <div className="border-t-2 border-[#1e1e1f] pt-2.5">
                    <div className="mb-2 flex flex-wrap items-center gap-2.5 text-xs">
                      <span className="font-mc-ten text-[#9ea4ab]">Reward:</span>
                      {selected.reward.coins ? (
                        <span className="font-mc-ten text-[#ffd24d] tabular-nums">
                          {selected.reward.coins} Coins
                        </span>
                      ) : null}
                      {selected.reward.xp ? (
                        <span className="font-mc-ten text-[#63c241] tabular-nums">
                          +{selected.reward.xp} XP
                        </span>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      disabled={selected.claimed}
                      onClick={() => {
                        soundEngine.playClaim();
                        onClaim(selected.id);
                      }}
                      className={`font-mc-ten min-h-[42px] w-full px-4 py-2 text-sm tracking-wider uppercase ${
                        selected.claimed
                          ? 'ore-btn-locked cursor-not-allowed'
                          : 'ore-btn-green cursor-pointer'
                      }`}
                    >
                      {selected.claimed ? 'Claimed' : 'Claim Reward'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </OreModalShell>
  );
}

/* ────────────────────── SETTINGS MODAL ────────────────────── */
export function SettingsModal({
  settings,
  onChange,
  onReplayIntro,
  onResetAccount,
  onClose,
}: {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onReplayIntro: () => void;
  onResetAccount: () => void;
  onClose: () => void;
}) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [editingHud, setEditingHud] = useState(false);
  const isTouchHudDevice = useIsTouchHudDevice();
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(document.fullscreenElement));

  const toggleFullscreen = async () => {
    soundEngine.playClick();
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        if (typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.lock === 'function') {
          await screen.orientation.lock('landscape').catch(() => {});
        }
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        if (typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.unlock === 'function') {
          try { screen.orientation.unlock(); } catch {}
        }
        setIsFullscreen(false);
      }
    } catch {
      // Fullscreen may be restricted inside some iframes
    }
  };

  return (
    <OreModalShell title="Settings" onClose={onClose} maxWidth="max-w-[680px]">
      <div className="space-y-2.5">
        {/* Audio */}
        <section className="ore-inset space-y-2 p-2.5">
          <h3 className="font-mc-ten text-sm tracking-wider text-[#8fe06a] uppercase">Audio</h3>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mc-ten text-xs text-white sm:text-sm">Sound Effects</span>
            <button
              type="button"
              onClick={() => {
                const next = !settings.sfxEnabled;
                onChange({ ...settings, sfxEnabled: next });
                soundEngine.configure(next, settings.masterVolume);
                if (next) soundEngine.playClick();
              }}
              className={`font-mc-ten flex min-h-[38px] cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs uppercase ${
                settings.sfxEnabled ? 'ore-btn-green' : 'ore-btn-stone'
              }`}
            >
              {settings.sfxEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              {settings.sfxEnabled ? 'On' : 'Off'}
            </button>
          </div>
          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="font-mc-ten text-[#cfd4dc]">Master Volume</span>
              <span className="font-mc-ten text-white tabular-nums">
                {Math.round(settings.masterVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(settings.masterVolume * 100)}
              onChange={(e) => {
                const v = Number(e.target.value) / 100;
                soundEngine.configure(settings.sfxEnabled, v);
                onChange({ ...settings, masterVolume: v });
              }}
              className="h-3 w-full cursor-pointer accent-[#63c241]"
            />
          </div>
        </section>

        {/* Controls */}
        <section className="ore-inset space-y-2 p-2.5">
          <h3 className="font-mc-ten text-sm tracking-wider text-[#68b6ff] uppercase">Controls</h3>
          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="font-mc-ten text-[#cfd4dc]">Aim Sensitivity</span>
              <span className="font-mc-ten text-white tabular-nums">
                {settings.sensitivity.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min={4}
              max={20}
              value={Math.round(settings.sensitivity * 10)}
              onChange={(e) => onChange({ ...settings, sensitivity: Number(e.target.value) / 10 })}
              className="h-3 w-full cursor-pointer accent-[#68b6ff]"
            />
          </div>
          {isTouchHudDevice && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mc-ten text-xs text-white sm:text-sm">Mobile Auto-Fire</span>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onChange({ ...settings, autoFire: !settings.autoFire });
                  }}
                  className={`font-mc-ten min-h-[38px] cursor-pointer px-4 py-1.5 text-xs uppercase ${
                    settings.autoFire ? 'ore-btn-green' : 'ore-btn-stone'
                  }`}
                >
                  {settings.autoFire ? 'On' : 'Off'}
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mc-ten text-xs text-white sm:text-sm">
                  HUD Layout (Position, Size &amp; Opacity)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setEditingHud(true);
                  }}
                  className="ore-btn-green font-mc-ten flex min-h-[38px] cursor-pointer items-center gap-1.5 px-3.5 py-1.5 text-xs uppercase"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  Edit HUD
                </button>
              </div>
            </>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mc-ten text-xs text-white sm:text-sm">Invert Look Y</span>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onChange({ ...settings, invertY: !settings.invertY });
              }}
              className={`font-mc-ten min-h-[38px] cursor-pointer px-4 py-1.5 text-xs uppercase ${
                settings.invertY ? 'ore-btn-green' : 'ore-btn-stone'
              }`}
            >
              {settings.invertY ? 'On' : 'Off'}
            </button>
          </div>
        </section>

        {/* Display */}
        <section className="ore-inset space-y-2 p-2.5">
          <h3 className="font-mc-ten text-sm tracking-wider text-[#ffd24d] uppercase">Display</h3>
          <div>
            <div className="mb-1.5 font-mc-ten text-xs text-[#cfd4dc]">Camera Mode</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'fps', label: 'FPS' },
                  { id: 'tpp', label: 'TPP' },
                  { id: 'front', label: 'FRONT' },
                ] as const
              ).map((camOpt) => {
                const active = (settings.cameraMode ?? 'fps') === camOpt.id;
                return (
                  <button
                    key={camOpt.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onChange({ ...settings, cameraMode: camOpt.id });
                    }}
                    className={`font-mc-ten min-h-[38px] cursor-pointer px-2 py-1 text-xs uppercase ${
                      active ? 'ore-btn-green' : 'ore-btn-stone'
                    }`}
                  >
                    {camOpt.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <div className="mb-1.5 font-mc-ten text-xs text-[#cfd4dc]">Graphics Quality</div>
            <div className="grid grid-cols-3 gap-2">
              {(['performance', 'balanced', 'fancy'] as GraphicsQuality[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onChange({ ...settings, graphics: q });
                  }}
                  className={`font-mc-ten min-h-[38px] cursor-pointer px-2 py-1 text-xs uppercase ${
                    settings.graphics === q ? 'ore-btn-green' : 'ore-btn-stone'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mc-ten text-xs text-white sm:text-sm">Fullscreen</span>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="ore-btn-stone font-mc-ten flex min-h-[38px] cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs uppercase"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              {isFullscreen ? 'Exit' : 'Enter'}
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mc-ten text-xs text-white sm:text-sm">Show FPS</span>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onChange({ ...settings, showFps: !settings.showFps });
              }}
              className={`font-mc-ten min-h-[38px] cursor-pointer px-4 py-1.5 text-xs uppercase ${
                settings.showFps ? 'ore-btn-green' : 'ore-btn-stone'
              }`}
            >
              {settings.showFps ? 'On' : 'Off'}
            </button>
          </div>
          {!isTouchHudDevice && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mc-ten text-xs text-white sm:text-sm">Keybind Guide</span>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onChange({
                    ...settings,
                    showKeybindGuide: settings.showKeybindGuide === false ? true : false,
                  });
                }}
                className={`font-mc-ten min-h-[38px] cursor-pointer px-4 py-1.5 text-xs uppercase ${
                  settings.showKeybindGuide !== false ? 'ore-btn-green' : 'ore-btn-stone'
                }`}
              >
                {settings.showKeybindGuide !== false ? 'On' : 'Off'}
              </button>
            </div>
          )}
        </section>

        {/* System actions */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onReplayIntro();
            }}
            className="ore-btn-stone font-mc-ten flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 px-3 py-2 text-xs uppercase"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Replay Intro
          </button>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setConfirmReset(true);
              }}
              className="ore-btn-stone font-mc-ten min-h-[42px] cursor-pointer px-3 py-2 text-xs uppercase text-[#ffb4a2]"
            >
              Log Out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onResetAccount();
              }}
              className="font-mc-ten min-h-[42px] cursor-pointer border-[3px] border-[#1e1e1f] bg-[#a82828] px-3 py-2 text-xs uppercase text-white shadow-[inset_0_3px_0_#d94b4b,inset_0_-4px_0_#6b1717]"
            >
              Confirm Log Out
            </button>
          )}
        </div>
      </div>
      {editingHud && (
        <TouchHudEditor
          initialLayout={settings.touchHud}
          onSave={(nextLayout) => {
            onChange({ ...settings, touchHud: nextLayout });
            setEditingHud(false);
          }}
          onClose={() => setEditingHud(false)}
        />
      )}
    </OreModalShell>
  );
}

/* ────────────────────── PROFILE MODAL ────────────────────── */
export function ProfileModal({
  account,
  onRename,
  onClose,
}: {
  account: PlayerAccount;
  onRename: (newName: string) => void;
  onClose: () => void;
}) {
  const [nameInput, setNameInput] = useState(account.name);
  const [copied, setCopied] = useState(false);
  const needed = xpRequiredForLevel(account.level);
  const pct = Math.min(100, Math.round((account.xp / needed) * 100));

  const handleCopyId = () => {
    soundEngine.playClick();
    navigator.clipboard?.writeText(account.idNumber).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizePlayerName(nameInput);
    if (cleaned.length < 2) return;
    soundEngine.playClaim();
    onRename(cleaned);
    onClose();
  };

  return (
    <OreModalShell title="Player Profile" onClose={onClose} maxWidth="max-w-[560px]">
      <div className="space-y-2.5">
        <div className="ore-inset flex flex-wrap items-center justify-between gap-2 p-2.5">
          <div>
            <div className="font-mc-ten text-xl text-white">{account.name}</div>
            <div className="font-mc-ten mt-0.5 flex items-center gap-2 text-xs text-[#cfd4dc] tabular-nums">
              <span>ID: {account.idNumber}</span>
              <button
                type="button"
                onClick={handleCopyId}
                className="ore-btn-stone flex cursor-pointer items-center gap-1 px-2 py-0.5 text-[10px] uppercase"
              >
                {copied ? <Check className="h-3 w-3 text-[#63c241]" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
          <div className="text-right">
            <div className="font-mc-ten text-lg text-[#ffd24d] tabular-nums">
              LV. {account.level}
            </div>
            <div className="font-mc-ten text-xs text-[#8fe06a] tabular-nums">
              {account.coins} Coins
            </div>
          </div>
        </div>

        <div>
          <div className="mb-1 flex justify-between text-xs">
            <span className="font-mc-ten text-[#cfd4dc]">Account XP</span>
            <span className="font-mc-ten text-white tabular-nums">
              {account.xp} / {needed}
            </span>
          </div>
          <div className="h-4 w-full border-2 border-[#1e1e1f] bg-[#1a1b1d]">
            <div className="h-full bg-[#63c241]" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'Matches', value: account.matches },
            { label: 'Wins', value: account.wins },
            { label: 'Elims', value: account.kills },
            { label: 'Best Range', value: account.bestRangeScore },
          ].map((stat) => (
            <div key={stat.label} className="ore-inset p-2 text-center">
              <div className="font-mc-ten text-[10px] text-[#9ea4ab]">{stat.label}</div>
              <div className="font-mc-ten mt-0.5 text-lg text-white tabular-nums">{stat.value}</div>
            </div>
          ))}
        </div>

        <form onSubmit={handleSaveName} className="ore-inset space-y-2 p-2.5">
          <label htmlFor="bf-rename-input" className="font-mc-ten block text-xs text-[#cfd4dc]">
            Change Player Name
          </label>
          <div className="flex gap-2">
            <input
              id="bf-rename-input"
              type="text"
              maxLength={18}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="ore-inset font-mc-ten min-w-0 flex-1 px-3 py-2 text-sm text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#63c241]"
            />
            <button
              type="submit"
              className="ore-btn-green font-mc-ten min-h-[40px] cursor-pointer px-4 py-1.5 text-xs uppercase"
            >
              Save
            </button>
          </div>
        </form>
      </div>
    </OreModalShell>
  );
}
