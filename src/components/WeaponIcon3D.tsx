import { memo, useEffect, useState } from 'react';
import { Crosshair } from 'lucide-react';
import type { PrimaryWeaponId } from '../types/blockForce';
import {
  getCachedWeaponThumbnail,
  renderWeaponThumbnail,
} from '../lib/weaponThumbnail';

interface WeaponIcon3DProps {
  weaponId: PrimaryWeaponId;
  alt?: string;
  className?: string;
}

/**
 * Displays a crisp 3D showcase render of the real Bedrock weapon model,
 * cached once as a transparent PNG data URL.
 */
export const WeaponIcon3D = memo(function WeaponIcon3D({
  weaponId,
  alt = '',
  className = 'h-24 w-full object-contain',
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
        aria-hidden="true"
        className={`flex items-center justify-center text-[#7a828c] ${className}`}
      >
        <Crosshair className="h-5 w-5 animate-pulse opacity-60" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      className={className}
    />
  );
});
