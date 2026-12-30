import { useState } from 'react';
import { Radio } from 'lucide-react';
import { STUDIO_ARTWORK } from '../data/stations';
import type { RadioStation } from '../types/radio';

interface StationArtworkProps {
  station: RadioStation;
  size?: 'sm' | 'md' | 'lg' | 'fill';
  className?: string;
}

const ACCENT_PALETTES = [
  ['#2A2218', '#15171C', '#E5A93C'],
  ['#1B222C', '#14161B', '#7BA0C7'],
  ['#261E1B', '#15161A', '#D48A6A'],
  ['#1E2421', '#14161A', '#7AB095'],
  ['#242029', '#14161A', '#A896C9'],
  ['#24221B', '#14161A', '#C8AD6E'],
] as const;

function getStationPalette(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return ACCENT_PALETTES[Math.abs(hash) % ACCENT_PALETTES.length];
}

function getFallbackGenreArtwork(genre: string): string | null {
  const g = genre.toLowerCase();
  if (g.includes('jazz') || g.includes('soul') || g.includes('blues')) return STUDIO_ARTWORK.jazz;
  if (g.includes('electr') || g.includes('eletr') || g.includes('ambient') || g.includes('lo-fi') || g.includes('chill')) {
    return STUDIO_ARTWORK.electronic;
  }
  if (g.includes('bossa') || g.includes('mpb') || g.includes('samba') || g.includes('brasil')) {
    return STUDIO_ARTWORK.brasil;
  }
  if (g.includes('class') || g.includes('cláss') || g.includes('orchestr')) {
    return STUDIO_ARTWORK.classical;
  }
  return null;
}

export function StationArtwork({ station, size = 'md', className = '' }: StationArtworkProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const genrePhoto = station.artwork ? null : getFallbackGenreArtwork(station.genre);

  const [bgTop, bgBottom, lineAccent] = getStationPalette(station.id);

  const sizeClasses =
    size === 'sm'
      ? 'w-11 h-11 rounded-md'
      : size === 'md'
        ? 'w-14 h-14 rounded-lg'
        : size === 'lg'
          ? 'w-full aspect-square rounded-lg'
          : 'w-full h-full';

  // Full studio photography (generated asset)
  if (station.artwork && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-[#15171C] shrink-0 ${sizeClasses} ${className}`}>
        <img
          src={station.artwork}
          alt={station.name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  // Subtle typographic analog-dial visual with optional favicon or genre photography
  const showFavicon = !station.artwork && station.favicon && !imgFailed && size !== 'fill';
  const showGenrePhoto = Boolean(genrePhoto) && (size === 'lg' || size === 'fill');

  if (showGenrePhoto && genrePhoto) {
    return (
      <div className={`relative overflow-hidden bg-[#15171C] shrink-0 ${sizeClasses} ${className}`}>
        <img
          src={genrePhoto}
          alt={station.name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-85"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0E0F12]/80 via-[#0E0F12]/20 to-transparent" />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden shrink-0 flex items-center justify-center border border-white/[0.06] ${sizeClasses} ${className}`}
      style={{
        background: `linear-gradient(145deg, ${bgTop} 0%, ${bgBottom} 100%)`,
      }}
    >
      {/* Subtle analog broadcast dial rings */}
      <svg
        viewBox="0 0 120 120"
        className="absolute inset-0 w-full h-full opacity-25"
        aria-hidden="true"
      >
        <circle cx="60" cy="60" r="46" fill="none" stroke={lineAccent} strokeWidth="0.7" strokeDasharray="3 5" />
        <circle cx="60" cy="60" r="34" fill="none" stroke={lineAccent} strokeWidth="0.6" />
        <line x1="12" y1="60" x2="108" y2="60" stroke="rgba(255,255,255,0.12)" strokeWidth="0.6" />
      </svg>

      {showFavicon ? (
        <img
          src={station.favicon}
          alt={station.name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="relative z-10 w-[68%] h-[68%] object-contain rounded-sm"
        />
      ) : (
        <div className="relative z-10 flex flex-col items-center justify-center text-center px-1">
          {size === 'sm' || size === 'md' ? (
            <span
              className="font-mono text-xs font-semibold tracking-wider"
              style={{ color: lineAccent }}
            >
              {station.countryCode && station.countryCode !== 'XX'
                ? station.countryCode
                : 'FM'}
            </span>
          ) : (
            <>
              <Radio className="w-5 h-5 mb-2 opacity-80" style={{ color: lineAccent }} />
              <span className="font-display font-semibold text-sm text-[#F2F3F5] leading-tight line-clamp-2 max-w-[140px]">
                {station.name}
              </span>
              <span
                className="font-mono text-[11px] mt-1 tracking-wider"
                style={{ color: lineAccent }}
              >
                {station.countryCode || 'GL'} · {station.bitrate}k
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
