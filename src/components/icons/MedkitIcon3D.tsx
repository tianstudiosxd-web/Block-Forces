import { memo } from 'react';
import { Plus } from 'lucide-react';
import { renderMedkitThumbnail } from '../../lib/ui/medkitThumbnail';

interface MedkitIcon3DProps {
  alt?: string;
  className?: string;
}

/**
 * Displays a crisp, realistic 3D PBR Medkit icon rendered once via Three.js
 * and cached as a transparent PNG data URL (zero WebGL overhead during gameplay).
 */
export const MedkitIcon3D = memo(function MedkitIcon3D({
  alt = 'Medkit',
  className = 'h-10 w-10 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]',
}: MedkitIcon3DProps) {
  const src = renderMedkitThumbnail();
  if (!src) {
    return (
      <span
        className={`flex items-center justify-center border border-[#1e1e1f] bg-[#f4f6f8] ${className}`}
      >
        <Plus className="h-[72%] w-[72%] stroke-[3.2] text-[#d61c28]" />
      </span>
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
