import { memo, useEffect, useState, type CSSProperties } from 'react';
import type { PrimaryWeaponId } from '../../types/blockForce';
import {
  getCachedWeaponThumbnail,
  renderWeaponThumbnail,
} from '../../lib/ui/weaponThumbnail';

interface WeaponIcon3DProps {
  weaponId: PrimaryWeaponId;
  alt?: string;
  className?: string;
  style?: CSSProperties;
}

/**
 * Displays a crisp 3D showcase render of the real Bedrock weapon model,
 * cached once as a transparent PNG data URL.
 */
export const WeaponIcon3D = memo(function WeaponIcon3D({
  weaponId,
  alt = '',
  className = 'h-24 w-full object-contain',
  style,
}: WeaponIcon3DProps) {
  const [src, setSrc] = useState<string | null>(() => getCachedWeaponThumbnail(weaponId));

  useEffect(() => {
    let active = true;
    const cached = getCachedWeaponThumbnail(weaponId);
    if (cached) {
      setSrc(cached);
      return;
    }
    void renderWeaponThumbnail(weaponId).then((url) => {
      if (active && url) {
        setSrc(url);
      }
    });
    return () => {
      active = false;
    };
  }, [weaponId]);

  if (!src) {
    return (
      <div
        className={`flex items-center justify-center text-[#9ea4ab] ${className}`}
        style={style}
      >
        <span className="font-mc-ten text-[8px] leading-none tracking-wider uppercase sm:text-[10px]">
          Loading
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      className={className}
      style={style}
    />
  );
});
