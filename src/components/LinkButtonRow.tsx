import { useEffect, useState } from 'react';
import {
  BedDouble,
  Building2,
  Cake,
  CalendarCheck,
  Compass,
  Heart,
  MessageCircle,
  MoreVertical,
  Sparkles,
} from 'lucide-react';
import { useResolvedMediaUrl } from '../lib/useResolvedMediaUrl';
import type { HotelLinkItem } from '../types';

interface LinkButtonRowProps {
  link: HotelLinkItem;
  onOpenLink: (link: HotelLinkItem) => void;
  onOpenOptions: (link: HotelLinkItem) => void;
}

function getFallbackLinkIcon(title: string) {
  const lower = title.toLowerCase();
  if (lower.includes('book')) return CalendarCheck;
  if (lower.includes('profile')) return Building2;
  if (lower.includes('360') || lower.includes('tour')) return Compass;
  if (lower.includes('wedding')) return Heart;
  if (lower.includes('birthday')) return Cake;
  if (lower.includes('moment')) return Sparkles;
  if (lower.includes('room')) return BedDouble;
  if (lower.includes('whatsapp') || lower.includes('contact')) return MessageCircle;
  return Building2;
}

export function LinkButtonRow({
  link,
  onOpenLink,
  onOpenOptions,
}: LinkButtonRowProps) {
  const [imgError, setImgError] = useState(false);
  const resolvedThumbnailUrl = useResolvedMediaUrl(link.thumbnailUrl);
  const FallbackIcon = getFallbackLinkIcon(link.title);

  useEffect(() => {
    setImgError(false);
  }, [resolvedThumbnailUrl]);

  return (
    <div className="relative group w-full">
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpenLink(link)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenLink(link);
          }
        }}
        className="w-full min-h-[62px] rounded-full backdrop-blur-xl bg-white/[0.19] hover:bg-white/[0.28] active:scale-[0.99] border border-white/[0.26] shadow-[0_8px_28px_rgba(0,0,0,0.22)] px-2.5 py-2 flex items-center gap-3 cursor-pointer select-none transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
      >
        {/* Left circular thumbnail or contextual icon */}
        <div className="w-11 h-11 rounded-full overflow-hidden shrink-0 bg-gradient-to-br from-slate-700/80 to-slate-900/90 border border-white/25 flex items-center justify-center">
          {resolvedThumbnailUrl && !imgError ? (
            <img
              src={resolvedThumbnailUrl}
              alt={link.title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <FallbackIcon className="w-5 h-5 text-white/90" aria-hidden="true" />
          )}
        </div>

        {/* Center label */}
        <span className="flex-1 text-center text-[14px] sm:text-[15px] font-semibold text-white leading-snug px-1 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
          {link.title}
        </span>

        {/* Right three-dot menu trigger */}
        <button
          type="button"
          aria-label={`Opsi untuk ${link.title}`}
          onClick={(e) => {
            e.stopPropagation();
            onOpenOptions(link);
          }}
          className="w-11 h-11 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/15 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
        >
          <MoreVertical className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
