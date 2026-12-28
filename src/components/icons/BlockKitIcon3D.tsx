import { memo, useEffect, useState } from 'react';
import type { TacticalKitId } from '../../types/blockForce';
import {
  isBlockKitRealTexReady,
  renderBlockKitThumbnail,
} from '../../lib/ui/characterThumbnail';
import { subscribeRealTextureUpdates } from '../../lib/models/mcRealTextures';

interface BlockKitIcon3DProps {
  kitId: TacticalKitId;
  alt?: string;
  className?: string;
}

/**
 * Displays a crisp 3D isometric Minecraft block icon rendered from the real Block Kit cube.
 * Automatically re-renders when authentic Minecraft 26.3 PNG textures finish downloading.
 */
export const BlockKitIcon3D = memo(function BlockKitIcon3D({
  kitId,
  alt = '',
  className = 'h-12 w-12 object-contain',
}: BlockKitIcon3DProps) {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (isBlockKitRealTexReady(kitId)) return;
    return subscribeRealTextureUpdates(() => {
      setTick((t) => t + 1);
    });
  }, [kitId]);

  const src = renderBlockKitThumbnail(kitId);
  if (!src) {
    return (
      <div className={`flex items-center justify-center text-[#9ea4ab] ${className}`}>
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
    />
  );
});
