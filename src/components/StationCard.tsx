import { Heart, Pause, Play, Loader2 } from 'lucide-react';
import { StationArtwork } from './StationArtwork';
import type { RadioStation } from '../types/radio';

interface StationCardProps {
  station: RadioStation;
  isCurrent: boolean;
  isPlaying: boolean;
  isBuffering: boolean;
  isFavorite: boolean;
  onPlay: (station: RadioStation) => void;
  onToggleFavorite: (station: RadioStation) => void;
}

export function StationCard({
  station,
  isCurrent,
  isPlaying,
  isBuffering,
  isFavorite,
  onPlay,
  onToggleFavorite,
}: StationCardProps) {
  const activePlaying = isCurrent && isPlaying;
  const activeBuffering = isCurrent && isBuffering;

  return (
    <article
      className={`group rounded-xl bg-[#15171C] hover:bg-[#1C1F26] border transition-colors p-3.5 flex flex-col gap-3 ${
        isCurrent ? 'border-[#E5A93C]/50' : 'border-white/[0.06] hover:border-white/[0.12]'
      }`}
    >
      <div className="relative">
        <button
          type="button"
          onClick={() => onPlay(station)}
          className="block w-full text-left cursor-pointer rounded-lg overflow-hidden focus-visible:outline-2 focus-visible:outline-[#E5A93C]"
          aria-label={`${activePlaying ? 'Pausar' : 'Reproduzir'} ${station.name}`}
        >
          <StationArtwork station={station} size="lg" />
          <div
            className={`absolute inset-0 flex items-center justify-center bg-black/40 transition-opacity ${
              isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}
          >
            <span className="w-11 h-11 rounded-full bg-[#E5A93C] text-[#0E0F12] flex items-center justify-center shadow-lg transition-transform group-hover:scale-105">
              {activeBuffering ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : activePlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </span>
          </div>
        </button>
      </div>

      <div className="flex items-start justify-between gap-2 min-w-0">
        <button
          type="button"
          onClick={() => onPlay(station)}
          className="min-w-0 text-left flex-1 cursor-pointer"
        >
          <h3
            className={`text-sm font-semibold truncate leading-snug ${
              isCurrent ? 'text-[#E5A93C]' : 'text-[#F2F3F5]'
            }`}
          >
            {station.name}
          </h3>
          <div className="flex items-center gap-1.5 text-xs text-[#989FA9] mt-1 truncate">
            <span className="truncate">{station.country}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate capitalize">{station.genre}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums shrink-0">{station.bitrate}k</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onToggleFavorite(station)}
          aria-label={isFavorite ? `Remover ${station.name} dos favoritos` : `Favoritar ${station.name}`}
          className={`p-1.5 rounded-md shrink-0 transition-colors cursor-pointer ${
            isFavorite
              ? 'text-[#E5A93C] hover:bg-[#E5A93C]/10'
              : 'text-[#6C737F] hover:text-[#F2F3F5] hover:bg-white/[0.06]'
          }`}
        >
          <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
        </button>
      </div>
    </article>
  );
}
