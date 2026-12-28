import { useRef, useState } from 'react';
import {
  Box,
  Crosshair,
  Eye,
  Focus,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type { TouchHudControlId, TouchHudLayout } from '../../types/blockForce';
import {
  TOUCH_HUD_BASE_SIZES,
  TOUCH_HUD_DEFAULT_OPACITY,
  TOUCH_HUD_MAX_OPACITY,
  TOUCH_HUD_MAX_SCALE,
  TOUCH_HUD_MIN_OPACITY,
  TOUCH_HUD_MIN_SCALE,
  TOUCH_HUD_ORDER,
  clampTouchControlToViewport,
  cloneDefaultTouchHudLayout,
  useIsTouchHudDevice,
  useViewportSize,
} from '../../lib/core/touchHud';
import { soundEngine } from '../../lib/core/soundEngine';
import { MedkitIcon3D } from '../icons/MedkitIcon3D';

interface TouchHudEditorProps {
  initialLayout: TouchHudLayout;
  onSave: (nextLayout: TouchHudLayout) => void;
  onClose: () => void;
}

export function TouchHudEditor({
  initialLayout,
  onSave,
  onClose,
}: TouchHudEditorProps) {
  const viewport = useViewportSize();
  const isTouchHudDevice = useIsTouchHudDevice();
  const visibleIds: TouchHudControlId[] = isTouchHudDevice ? TOUCH_HUD_ORDER : ['vitals'];
  const [draft, setDraft] = useState<TouchHudLayout>(() => {
    const copy = cloneDefaultTouchHudLayout();
    for (const id of TOUCH_HUD_ORDER) {
      copy[id] = { ...initialLayout[id] };
    }
    return copy;
  });
  const [selectedId, setSelectedId] = useState<TouchHudControlId>('vitals');
  const dragRef = useRef<{
    id: TouchHudControlId;
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const selectedCfg = draft[selectedId];
  const selectedClamped = clampTouchControlToViewport(
    selectedId,
    selectedCfg,
    viewport.width,
    viewport.height,
  );

  const handleControlPointerDown = (
    id: TouchHudControlId,
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedId(id);
    const rect = clampTouchControlToViewport(
      id,
      draft[id],
      viewport.width,
      viewport.height,
    );
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    dragRef.current = {
      id,
      pointerId: e.pointerId,
      offsetX: e.clientX - centerX,
      offsetY: e.clientY - centerY,
    };
  };

  const handleControlPointerMove = (
    id: TouchHudControlId,
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== id || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const rawCx = e.clientX - drag.offsetX;
    const rawCy = e.clientY - drag.offsetY;
    const clamped = clampTouchControlToViewport(
      id,
      {
        x: rawCx / Math.max(1, viewport.width),
        y: rawCy / Math.max(1, viewport.height),
        scale: draft[id].scale,
        opacity: draft[id].opacity,
      },
      viewport.width,
      viewport.height,
    );
    setDraft((prev) => ({
      ...prev,
      [id]: {
        x: clamped.x,
        y: clamped.y,
        scale: clamped.scale,
        opacity: prev[id]?.opacity ?? clamped.opacity,
      },
    }));
  };

  const handleControlPointerEnd = (
    id: TouchHudControlId,
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    const drag = dragRef.current;
    if (drag && drag.id === id && drag.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  };

  const handleScaleChange = (nextScale: number) => {
    const clamped = clampTouchControlToViewport(
      selectedId,
      {
        x: draft[selectedId].x,
        y: draft[selectedId].y,
        scale: nextScale,
        opacity: draft[selectedId].opacity,
      },
      viewport.width,
      viewport.height,
    );
    setDraft((prev) => ({
      ...prev,
      [selectedId]: {
        x: clamped.x,
        y: clamped.y,
        scale: clamped.scale,
        opacity: prev[selectedId]?.opacity ?? clamped.opacity,
      },
    }));
  };

  const handleOpacityChange = (nextOpacity: number) => {
    const clampedOpacity = Math.max(
      TOUCH_HUD_MIN_OPACITY,
      Math.min(TOUCH_HUD_MAX_OPACITY, nextOpacity),
    );
    setDraft((prev) => ({
      ...prev,
      [selectedId]: {
        ...prev[selectedId],
        opacity: clampedOpacity,
      },
    }));
  };

  const handleReset = () => {
    soundEngine.playClick();
    setDraft(cloneDefaultTouchHudLayout());
  };

  const handleSave = () => {
    soundEngine.playClaim();
    const finalLayout = cloneDefaultTouchHudLayout();
    for (const id of TOUCH_HUD_ORDER) {
      const clamped = clampTouchControlToViewport(
        id,
        draft[id],
        viewport.width,
        viewport.height,
      );
      finalLayout[id] = {
        x: clamped.x,
        y: clamped.y,
        scale: clamped.scale,
        opacity: draft[id].opacity ?? clamped.opacity,
      };
    }
    onSave(finalLayout);
  };

  const renderControlVisual = (id: TouchHudControlId) => {
    if (id === 'joystick') {
      return (
        <div className="flex h-full w-full items-center justify-center border-[3px] border-[#1e1e1f] bg-[#2a2b2e]/80">
          <div className="h-[40%] w-[40%] border-[3px] border-[#1e1e1f] bg-[#63c241]/90 shadow-[inset_0_2px_0_#a1ef82]" />
        </div>
      );
    }
    if (id === 'fire') {
      return (
        <div className="ore-btn-green flex h-full w-full items-center justify-center">
          <Crosshair className="h-[46%] w-[46%]" />
        </div>
      );
    }
    if (id === 'ads') {
      return (
        <div className="ore-btn-stone flex h-full w-full items-center justify-center">
          <Focus className="h-[46%] w-[46%]" />
        </div>
      );
    }
    if (id === 'jump') {
      return (
        <div className="ore-btn-stone font-mc-ten flex h-full w-full items-center justify-center text-[9px] uppercase">
          Jump
        </div>
      );
    }
    if (id === 'crouch') {
      return (
        <div className="ore-btn-stone font-mc-ten flex h-full w-full items-center justify-center text-[7px] leading-none uppercase">
          Crouch
        </div>
      );
    }
    if (id === 'medkit') {
      return (
        <div className="ore-btn-stone flex h-full w-full flex-col items-center justify-center">
          <MedkitIcon3D
            alt="Medkit"
            className="h-[44%] w-[44%] object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]"
          />
          <span className="font-mc-ten text-[8px] leading-none text-white">2</span>
        </div>
      );
    }
    if (id === 'reload') {
      return (
        <div className="ore-btn-stone flex h-full w-full items-center justify-center">
          <RefreshCw className="h-[44%] w-[44%]" />
        </div>
      );
    }
    if (id === 'kit') {
      return (
        <div className="ore-btn-stone flex h-full w-full flex-col items-center justify-center">
          <Box className="h-[36%] w-[36%] text-[#ffd24d]" />
          <span className="font-mc-ten text-[8px] leading-none text-white">5</span>
        </div>
      );
    }
    if (id === 'vitals') {
      return (
        <div className="flex h-full w-full items-end gap-2">
          <span className="font-mc-ten shrink-0 whitespace-nowrap text-[12px] leading-none tracking-wide text-white tabular-nums [text-shadow:0_1px_2px_rgba(0,0,0,0.95)]">
            HP: 88
          </span>
          <div className="flex h-full min-w-0 flex-1 flex-col gap-[3px]">
            <div className="grid h-[40%] w-full grid-cols-5 gap-[3px]">
              {[100, 100, 100, 60, 0].map((fill, segIdx) => (
                <div
                  key={segIdx}
                  className="h-full w-full overflow-hidden bg-black/50 shadow-[inset_0_0_0_1px_rgba(0,0,0,0.7),0_1px_2px_rgba(0,0,0,0.65)]"
                >
                  <div className="h-full bg-[#38bdf8]" style={{ width: `${fill}%` }} />
                </div>
              ))}
            </div>
            <div className="flex-1 w-full overflow-hidden bg-black/50 shadow-[inset_0_0_0_1px_rgba(0,0,0,0.7),0_1px_2px_rgba(0,0,0,0.65)]">
              <div className="h-full w-[88%] bg-white" />
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="ore-btn-stone flex h-full w-full items-center justify-center">
        <Eye className="h-[44%] w-[44%]" />
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[70] touch-none overflow-hidden bg-[#18212b]/90 select-none"
      role="dialog"
      aria-label="Edit HUD Layout"
    >
      {/* Subtle safe-area grid guide */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-[10px] border-2 border-dashed border-white/20"
      />

      {/* Non-interactive reference crosshair */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 flex items-center justify-center opacity-35"
      >
        <div className="relative h-6 w-6">
          <span className="absolute top-1/2 left-0 h-[2px] w-2 -translate-y-1/2 bg-white" />
          <span className="absolute top-1/2 right-0 h-[2px] w-2 -translate-y-1/2 bg-white" />
          <span className="absolute top-0 left-1/2 h-2 w-[2px] -translate-x-1/2 bg-white" />
          <span className="absolute bottom-0 left-1/2 h-2 w-[2px] -translate-x-1/2 bg-white" />
        </div>
      </div>

      {/* Reference bottom-right Ammo Counter outline */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed right-0 bottom-0 opacity-45"
      >
        <div className="ore-dock-panel ore-skew-right -mr-4 flex min-h-[36px] items-center border-r-0 border-b-0 py-1 pl-3.5 pr-6">
          <div className="ore-unskew-right flex w-24 flex-col items-end">
            <div className="font-mc-ten text-sm leading-none text-white tabular-nums">
              30<span className="text-[10px] text-[#9ea4ab]">/30</span>
            </div>
            <div className="font-mc-ten mt-0.5 text-[8px] leading-none text-[#8fe06a]">AK-47</div>
          </div>
        </div>
      </div>

      {/* Top compact toolbar */}
      <div className="fixed top-2 left-1/2 z-[80] w-[min(94vw,520px)] -translate-x-1/2">
        <div className="ore-panel space-y-2.5 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-mc-ten truncate text-xs tracking-wider text-[#ffd24d] uppercase">
                Edit HUD · {TOUCH_HUD_BASE_SIZES[selectedId].label}
              </div>
              <div className="font-mc-ten text-[10px] text-[#b9c0c7]">
                {isTouchHudDevice ? 'Drag controls & resize' : 'Drag bar · Adjust size & opacity'}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleReset}
                className="ore-btn-stone font-mc-ten flex min-h-[34px] cursor-pointer items-center gap-1 px-2.5 text-[11px] uppercase"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onClose();
                }}
                className="ore-btn-stone font-mc-ten min-h-[34px] cursor-pointer px-2.5 text-[11px] uppercase"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="ore-btn-green font-mc-ten min-h-[34px] cursor-pointer px-3 text-[11px] uppercase"
              >
                Save
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 pt-0.5 sm:grid-cols-2 sm:gap-4">
            {/* Size control */}
            <div className="flex items-center gap-2">
              <span className="font-mc-ten shrink-0 text-[10px] text-[#cfd4dc] uppercase sm:text-[11px]">
                Size
              </span>
              <input
                type="range"
                min={Math.round(TOUCH_HUD_MIN_SCALE * 100)}
                max={Math.round(TOUCH_HUD_MAX_SCALE * 100)}
                step={5}
                value={Math.round(selectedClamped.scale * 100)}
                onChange={(e) => handleScaleChange(Number(e.target.value) / 100)}
                className="h-2.5 w-full cursor-pointer accent-[#63c241]"
              />
              <span className="font-mc-ten w-10 shrink-0 text-right text-[11px] text-white tabular-nums sm:text-xs">
                {Math.round(selectedClamped.scale * 100)}%
              </span>
            </div>

            {/* Opacity control */}
            <div className="flex items-center gap-2">
              <span className="font-mc-ten shrink-0 text-[10px] text-[#cfd4dc] uppercase sm:text-[11px]">
                Opacity
              </span>
              <input
                type="range"
                min={Math.round(TOUCH_HUD_MIN_OPACITY * 100)}
                max={Math.round(TOUCH_HUD_MAX_OPACITY * 100)}
                step={5}
                value={Math.round((draft[selectedId]?.opacity ?? selectedClamped.opacity) * 100)}
                onChange={(e) => handleOpacityChange(Number(e.target.value) / 100)}
                className="h-2.5 w-full cursor-pointer accent-[#63c241]"
              />
              <span className="font-mc-ten w-10 shrink-0 text-right text-[11px] text-white tabular-nums sm:text-xs">
                {Math.round((draft[selectedId]?.opacity ?? selectedClamped.opacity) * 100)}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Draggable & resizable HUD controls */}
      {visibleIds.map((id) => {
        const rect = clampTouchControlToViewport(
          id,
          draft[id],
          viewport.width,
          viewport.height,
        );
        const isSelected = id === selectedId;
        return (
          <div
            key={id}
            onPointerDown={(e) => handleControlPointerDown(id, e)}
            onPointerMove={(e) => handleControlPointerMove(id, e)}
            onPointerUp={(e) => handleControlPointerEnd(id, e)}
            onPointerCancel={(e) => handleControlPointerEnd(id, e)}
            style={{
              left: rect.left,
              top: rect.top,
              width: rect.width,
              height: rect.height,
              opacity: id === 'vitals' ? rect.opacity : isSelected ? Math.max(0.65, rect.opacity) : rect.opacity,
            }}
            className={`fixed z-[75] cursor-grab active:cursor-grabbing ${
              isSelected
                ? 'ring-[2px] ring-[#ffd24d] ring-offset-2 ring-offset-transparent'
                : 'ring-1 ring-white/40'
            }`}
            aria-label={`Move ${TOUCH_HUD_BASE_SIZES[id].label}`}
          >
            {renderControlVisual(id)}
          </div>
        );
      })}
    </div>
  );
}
