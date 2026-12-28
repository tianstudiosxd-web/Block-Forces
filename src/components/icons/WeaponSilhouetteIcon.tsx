import { memo, useEffect, useState } from 'react';
import type { PrimaryWeaponId } from '../../types/blockForce';
import {
  getCachedWeaponSilhouette,
  renderWeaponSilhouette,
} from '../../lib/ui/weaponThumbnail';

interface WeaponSilhouetteIconProps {
  weaponId: PrimaryWeaponId;
  className?: string;
  label?: string;
}

/**
 * Displays a crisp flat-white orthographic side-profile silhouette projected
 * directly from the actual Bedrock weapon model (AK-47 / AWP) and cached once as a PNG.
 */
export const WeaponSilhouetteIcon = memo(function WeaponSilhouetteIcon({
  weaponId,
  className = 'h-7 w-full object-contain',
  label,
}: WeaponSilhouetteIconProps) {
  const [src, setSrc] = useState<string | null>(() => getCachedWeaponSilhouette(weaponId));

  useEffect(() => {
    let active = true;
    const cached = getCachedWeaponSilhouette(weaponId);
    if (cached) {
      setSrc(cached);
      return;
    }
    setSrc(null);
    void renderWeaponSilhouette(weaponId).then((url) => {
      if (active && url) {
        setSrc(url);
      }
    });
    return () => {
      active = false;
    };
  }, [weaponId]);

  if (!src) {
    return <div aria-hidden="true" className={className} />;
  }

  return (
    <img
      src={src}
      alt={label ?? weaponId}
      draggable={false}
      className={`object-contain ${className}`}
    />
  );
});
