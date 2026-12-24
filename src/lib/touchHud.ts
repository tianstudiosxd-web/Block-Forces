import { useEffect, useState } from 'react';
import type {
  TouchHudButtonConfig,
  TouchHudControlId,
  TouchHudLayout,
} from '../types/blockForce';

export const TOUCH_HUD_MIN_SCALE = 0.65;
export const TOUCH_HUD_MAX_SCALE = 1.55;
export const TOUCH_HUD_SAFE_MARGIN = 10;
export const TOUCH_HUD_MIN_OPACITY = 0.2;
export const TOUCH_HUD_MAX_OPACITY = 1.0;
export const TOUCH_HUD_DEFAULT_OPACITY = 0.9;

export const TOUCH_HUD_ORDER: TouchHudControlId[] = [
  'joystick',
  'fire',
  'ads',
  'jump',
  'crouch',
  'medkit',
  'reload',
  'kit',
  'inspect',
];

export const TOUCH_HUD_BASE_SIZES: Record<
  TouchHudControlId,
  { w: number; h: number; label: string }
> = {
  joystick: { w: 112, h: 112, label: 'Joystick' },
  fire: { w: 72, h: 72, label: 'Fire' },
  ads: { w: 54, h: 54, label: 'ADS' },
  jump: { w: 58, h: 58, label: 'Jump' },
  crouch: { w: 52, h: 52, label: 'Crouch' },
  medkit: { w: 50, h: 50, label: 'Medkit' },
  reload: { w: 50, h: 50, label: 'Reload' },
  kit: { w: 50, h: 50, label: 'Kit' },
  inspect: { w: 48, h: 48, label: 'Inspect' },
};

export const DEFAULT_TOUCH_HUD_LAYOUT: TouchHudLayout = {
  joystick: { x: 0.14, y: 0.72, scale: 1.0, opacity: 0.85 },
  fire: { x: 0.87, y: 0.62, scale: 1.0, opacity: 0.9 },
  ads: { x: 0.76, y: 0.60, scale: 1.0, opacity: 0.9 },
  jump: { x: 0.91, y: 0.42, scale: 1.0, opacity: 0.9 },
  crouch: { x: 0.91, y: 0.80, scale: 1.0, opacity: 0.9 },
  medkit: { x: 0.67, y: 0.43, scale: 1.0, opacity: 0.9 },
  reload: { x: 0.76, y: 0.77, scale: 1.0, opacity: 0.9 },
  kit: { x: 0.67, y: 0.77, scale: 1.0, opacity: 0.9 },
  inspect: { x: 0.67, y: 0.60, scale: 1.0, opacity: 0.85 },
};

export function cloneDefaultTouchHudLayout(): TouchHudLayout {
  return {
    joystick: { ...DEFAULT_TOUCH_HUD_LAYOUT.joystick },
    fire: { ...DEFAULT_TOUCH_HUD_LAYOUT.fire },
    ads: { ...DEFAULT_TOUCH_HUD_LAYOUT.ads },
    jump: { ...DEFAULT_TOUCH_HUD_LAYOUT.jump },
    crouch: { ...DEFAULT_TOUCH_HUD_LAYOUT.crouch },
    medkit: { ...DEFAULT_TOUCH_HUD_LAYOUT.medkit },
    reload: { ...DEFAULT_TOUCH_HUD_LAYOUT.reload },
    kit: { ...DEFAULT_TOUCH_HUD_LAYOUT.kit },
    inspect: { ...DEFAULT_TOUCH_HUD_LAYOUT.inspect },
  };
}

export function sanitizeTouchHudLayout(raw: unknown): TouchHudLayout {
  const base = cloneDefaultTouchHudLayout();
  if (!raw || typeof raw !== 'object') return base;
  const record = raw as Record<string, Partial<TouchHudButtonConfig> | undefined>;
  for (const id of TOUCH_HUD_ORDER) {
    const entry = record[id];
    if (!entry || typeof entry !== 'object') continue;
    const x = typeof entry.x === 'number' && Number.isFinite(entry.x) ? entry.x : base[id].x;
    const y = typeof entry.y === 'number' && Number.isFinite(entry.y) ? entry.y : base[id].y;
    const scale =
      typeof entry.scale === 'number' && Number.isFinite(entry.scale)
        ? Math.max(TOUCH_HUD_MIN_SCALE, Math.min(TOUCH_HUD_MAX_SCALE, entry.scale))
        : base[id].scale;
    const opacity =
      typeof entry.opacity === 'number' && Number.isFinite(entry.opacity)
        ? Math.max(TOUCH_HUD_MIN_OPACITY, Math.min(TOUCH_HUD_MAX_OPACITY, entry.opacity))
        : (base[id].opacity ?? TOUCH_HUD_DEFAULT_OPACITY);
    base[id] = {
      x: Math.max(0, Math.min(1, x)),
      y: Math.max(0, Math.min(1, y)),
      scale,
      opacity,
    };
  }
  return base;
}

export interface ClampedTouchRect {
  left: number;
  top: number;
  width: number;
  height: number;
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

/**
 * Strictly clamps a touch HUD control inside the viewport safe bounds so it never
 * clips or disappears off any screen edge or corner, even when scaled larger.
 */
export function clampTouchControlToViewport(
  id: TouchHudControlId,
  cfg: TouchHudButtonConfig,
  viewportW: number,
  viewportH: number,
  margin = TOUCH_HUD_SAFE_MARGIN,
): ClampedTouchRect {
  const vw = Math.max(1, viewportW);
  const vh = Math.max(1, viewportH);
  const base = TOUCH_HUD_BASE_SIZES[id];
  const scale = Math.max(TOUCH_HUD_MIN_SCALE, Math.min(TOUCH_HUD_MAX_SCALE, cfg.scale));
  // Never let a single button exceed the viewport minus safe margins
  const maxFitScale = Math.min(
    (vw - margin * 2) / base.w,
    (vh - margin * 2) / base.h,
  );
  const effectiveScale = Math.max(0.4, Math.min(scale, maxFitScale));
  const width = base.w * effectiveScale;
  const height = base.h * effectiveScale;

  const minCx = margin + width / 2;
  const maxCx = Math.max(minCx, vw - margin - width / 2);
  const minCy = margin + height / 2;
  const maxCy = Math.max(minCy, vh - margin - height / 2);

  const cx = Math.max(minCx, Math.min(maxCx, cfg.x * vw));
  const cy = Math.max(minCy, Math.min(maxCy, cfg.y * vh));

  const opacity =
    typeof cfg.opacity === 'number' && Number.isFinite(cfg.opacity)
      ? Math.max(TOUCH_HUD_MIN_OPACITY, Math.min(TOUCH_HUD_MAX_OPACITY, cfg.opacity))
      : TOUCH_HUD_DEFAULT_OPACITY;

  return {
    left: cx - width / 2,
    top: cy - height / 2,
    width,
    height,
    x: cx / vw,
    y: cy / vh,
    scale,
    opacity,
  };
}

/**
 * Returns true for Android phones, tablets, iPads, and coarse-pointer touch devices.
 * Returns false on Windows/macOS/Linux mouse-and-keyboard desktops so no on-screen
 * buttons clutter desktop gameplay.
 */
export function isAndroidOrTabletDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isAndroid = /Android/i.test(ua);
  const isTabletUa = /iPad|Tablet|Silk|Kindle|PlayBook/i.test(ua);
  const isIpadOs = /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
  if (isAndroid || isTabletUa || isIpadOs) return true;

  // Desktop OS check: if fine pointer (mouse) is primary on non-Android/non-tablet, keep pure KB+M
  const hasFinePointer = window.matchMedia?.('(pointer: fine)').matches ?? false;
  if (hasFinePointer) return false;

  const hasCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return hasCoarsePointer;
}

export function useIsTouchHudDevice(): boolean {
  const [isTouch, setIsTouch] = useState<boolean>(() => isAndroidOrTabletDevice());

  useEffect(() => {
    const update = () => setIsTouch(isAndroidOrTabletDevice());
    const mqCoarse = window.matchMedia?.('(pointer: coarse)');
    const mqFine = window.matchMedia?.('(pointer: fine)');
    mqCoarse?.addEventListener?.('change', update);
    mqFine?.addEventListener?.('change', update);
    window.addEventListener('resize', update);
    return () => {
      mqCoarse?.removeEventListener?.('change', update);
      mqFine?.removeEventListener?.('change', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return isTouch;
}

export function useViewportSize(): { width: number; height: number } {
  const [size, setSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  useEffect(() => {
    const onResize = () => {
      setSize({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  return size;
}
