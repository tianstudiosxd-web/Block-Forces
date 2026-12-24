import { memo, useEffect, useState } from 'react';
import { HardHat, Shield } from 'lucide-react';
import type { ArmorHelmetId, ArmorVestId } from '../types/blockForce';
import {
  getCachedArmorThumbnail,
  renderArmorThumbnail,
} from '../lib/armorThumbnail';

interface ArmorIcon3DProps {
  slot: 'armor' | 'helmet';
  itemId: ArmorVestId | ArmorHelmetId;
  alt?: string;
  className?: string;
}

/**
 * Displays a crisp 3D showcase render of the exact Bedrock armor/helmet model,
 * cached once as a transparent PNG data URL.
 */
export const ArmorIcon3D = memo(function ArmorIcon3D({
  slot,
  itemId,
  alt = '',
  className = 'h-24 w-full object-contain',
}: ArmorIcon3DProps) {
  const [src, setSrc] = useState<string | null>(() =>
    itemId === 'none' ? null : getCachedArmorThumbnail(slot, itemId),
  );

  useEffect(() => {
    if (itemId === 'none') {
      setSrc(null);
      return;
    }
    let active = true;
    const cached = getCachedArmorThumbnail(slot, itemId);
    if (cached) {
      setSrc(cached);
      return;
    }
    setSrc(null);
    void renderArmorThumbnail(slot, itemId).then((url) => {
      if (active && url) {
        setSrc(url);
      }
    });
    return () => {
      active = false;
    };
  }, [slot, itemId]);

  if (itemId === 'none') {
    return (
      <div
        aria-hidden="true"
        className={`flex items-center justify-center text-[#7a828c] ${className}`}
      >
        {slot === 'helmet' ? (
          <HardHat className="h-7 w-7 opacity-55" />
        ) : (
          <Shield className="h-7 w-7 opacity-55" />
        )}
      </div>
    );
  }

  if (!src) {
    return (
      <div
        aria-hidden="true"
        className={`flex items-center justify-center text-[#7a828c] ${className}`}
      >
        {slot === 'helmet' ? (
          <HardHat className="h-6 w-6 opacity-50" />
        ) : (
          <Shield className="h-6 w-6 opacity-50" />
        )}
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
