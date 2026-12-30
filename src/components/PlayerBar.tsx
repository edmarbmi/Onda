import type { RefObject } from 'react';
import {
  Cast,
  Heart,
  Loader2,
  Mic,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { StationArtwork } from './StationArtwork';
import { MiniWaveform } from './SpectrumVisualizer';
import type { AppView, CastState, RadioStation } from '../types/radio';

interface PlayerBarProps {
  station: RadioStation | null;
  trackTitle: string;
  isPlaying: boolean;
  isBuffering: boolean;
  isFavorite: boolean;
  volume: number;
  isMuted: boolean;
  eqEnabled: boolean;
  transcriptActive: boolean;
  activeView: AppView;
  castState: CastState;
  analyserRef: RefObject<AnalyserNode | null>;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleFavorite: () => void;
  onVolumeChange: (v: number) => void;
  onToggleMute: () => void;
  onNavigateView: (view: AppView) => void;
  onOpenCast: () => void;
}

export function PlayerBar({
  station,
  trackTitle,
  isPlaying,
  isBuffering,
  isFavorite,
  volume,
  isMuted,
  eqEnabled,
  transcriptActive,
  activeView,
  castState,
  analyserRef,
  onTogglePlay,
  onPrev,
  onNext,
  onToggleFavorite,
  onVolumeChange,
  onToggleMute,
  onNavigateView,
  onOpenCast,
}: PlayerBarProps) {
  return (
    <footer
      className="fixed bottom-0 left-0 right-0 z-40 h-[72px] sm:h-[76px] bg-[#111317]/95 backdrop-blur-md border-t border-white/[0.08] px-3 sm:px-6 flex items-center justify-between gap-3 sm:gap-6"
      aria-label="Reprodutor de rádio"
    >
      {/* Left: Station & live song metadata */}
      <div className="flex items-center gap-3 min-w-0 flex-1 max-w-[360px]">
        {station ? (
          <>
            <StationArtwork station={station} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <p className="text-sm font-semibold text-[#F2F3F5] truncate">{station.name}</p>
              </div>
              <p className="text-xs text-[#989FA9] truncate">
                {castState.isConnected
                  ? `Transmitindo em ${castState.deviceName || 'Chromecast'}`
                  : trackTitle || `${station.country} · ${station.genre}`}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleFavorite}
              aria-label={isFavorite ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
              className={`hidden sm:inline-flex p-2 rounded-md shrink-0 transition-colors cursor-pointer ${
                isFavorite
                  ? 'text-[#E5A93C] hover:bg-[#E5A93C]/10'
                  : 'text-[#6C737F] hover:text-[#F2F3F5] hover:bg-white/[0.06]'
              }`}
            >
              <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
            </button>
          </>
        ) : (
          <p className="text-xs text-[#6C737F] truncate">Escolha uma estação para ouvir ao vivo</p>
        )}
      </div>

      {/* Center: Playback controls + compact live waveform */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <button
          type="button"
          onClick={onPrev}
          disabled={!station}
          aria-label="Estação anterior"
          className="hidden sm:inline-flex p-2 rounded-full text-[#989FA9] hover:text-[#F2F3F5] hover:bg-white/[0.06] disabled:opacity-30 transition-colors cursor-pointer"
        >
          <SkipBack className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onTogglePlay}
          disabled={!station}
          aria-label={isPlaying ? 'Pausar transmissão' : 'Reproduzir transmissão'}
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#E5A93C] hover:bg-[#F3C15D] text-[#0E0F12] flex items-center justify-center shadow-md disabled:opacity-35 transition-colors cursor-pointer shrink-0"
        >
          {isBuffering ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : isPlaying ? (
            <Pause className="w-5 h-5 fill-current" />
          ) : (
            <Play className="w-5 h-5 fill-current ml-0.5" />
          )}
        </button>

        <button
          type="button"
          onClick={onNext}
          disabled={!station}
          aria-label="Próxima estação"
          className="p-2 rounded-full text-[#989FA9] hover:text-[#F2F3F5] hover:bg-white/[0.06] disabled:opacity-30 transition-colors cursor-pointer"
        >
          <SkipForward className="w-4 h-4" />
        </button>

        <div className="hidden lg:flex items-center pl-2">
          <MiniWaveform analyserRef={analyserRef} isPlaying={isPlaying} />
        </div>
      </div>

      {/* Right: EQ, Live Transcript, Chromecast, Volume */}
      <div className="flex items-center justify-end gap-1 sm:gap-2 flex-1 max-w-[340px]">
        <button
          type="button"
          onClick={() => onNavigateView(activeView === 'equalizer' ? 'explore' : 'equalizer')}
          title="Equalizador de som"
          aria-label="Equalizador de som"
          className={`p-2 rounded-md transition-colors cursor-pointer shrink-0 ${
            activeView === 'equalizer'
              ? 'text-[#E5A93C] bg-[#E5A93C]/12'
              : eqEnabled
                ? 'text-[#C8CDD6] hover:text-[#F2F3F5] hover:bg-white/[0.06]'
                : 'text-[#6C737F] hover:text-[#F2F3F5] hover:bg-white/[0.06]'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => onNavigateView(activeView === 'transcription' ? 'explore' : 'transcription')}
          title="Transcrição ao vivo"
          aria-label="Transcrição ao vivo"
          className={`p-2 rounded-md transition-colors cursor-pointer shrink-0 ${
            activeView === 'transcription' || transcriptActive
              ? 'text-[#E5A93C] bg-[#E5A93C]/12'
              : 'text-[#C8CDD6] hover:text-[#F2F3F5] hover:bg-white/[0.06]'
          }`}
        >
          <Mic className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onOpenCast}
          title="Transmitir via Chromecast"
          aria-label="Transmitir via Chromecast"
          className={`hidden sm:inline-flex p-2 rounded-md transition-colors cursor-pointer shrink-0 ${
            castState.isConnected
              ? 'text-[#E5A93C] bg-[#E5A93C]/12'
              : 'text-[#C8CDD6] hover:text-[#F2F3F5] hover:bg-white/[0.06]'
          }`}
        >
          <Cast className="w-4 h-4" />
        </button>

        <div className="hidden md:flex items-center gap-2 pl-2 border-l border-white/[0.08]">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Ativar som' : 'Silenciar'}
            className="p-1.5 rounded-md text-[#989FA9] hover:text-[#F2F3F5] transition-colors cursor-pointer"
          >
            {isMuted || volume === 0 ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={isMuted ? 0 : volume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            aria-label="Controle de volume"
            className="studio-slider w-20"
          />
        </div>
      </div>
    </footer>
  );
}
