import { Cast, Pause, Play, X, Volume2, Radio } from 'lucide-react';
import type { CastState, RadioStation } from '../types/radio';

interface ChromecastModalProps {
  open: boolean;
  onClose: () => void;
  castState: CastState;
  currentStation: RadioStation | null;
  trackTitle: string;
  onStartCast: () => void;
  onStopCast: () => void;
  onToggleCastPlay: () => void;
  onCastVolumeChange: (v: number) => void;
}

export function ChromecastModal({
  open,
  onClose,
  castState,
  currentStation,
  trackTitle,
  onStartCast,
  onStopCast,
  onToggleCastPlay,
  onCastVolumeChange,
}: ChromecastModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="chromecast-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl bg-[#15171C] border border-white/[0.1] p-6 shadow-2xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#E5A93C]/15 flex items-center justify-center text-[#E5A93C]">
              <Cast className="w-5 h-5" />
            </div>
            <div>
              <h2 id="chromecast-modal-title" className="text-lg font-semibold text-[#F2F3F5]">
                Chromecast
              </h2>
              <p className="text-xs text-[#989FA9]">
                {castState.isConnected
                  ? `Conectado a ${castState.deviceName || 'dispositivo externo'}`
                  : 'Transmissão de áudio na rede local'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela Chromecast"
            className="p-1.5 rounded-md text-[#989FA9] hover:text-[#F2F3F5] hover:bg-white/[0.06] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {castState.isConnected ? (
          <div className="space-y-4">
            <div className="rounded-lg bg-[#1C1F26] border border-white/[0.06] p-4 flex items-center gap-3">
              <Radio className="w-5 h-5 text-[#E5A93C] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#F2F3F5] truncate">
                  {currentStation?.name || 'Rádio selecionada'}
                </p>
                <p className="text-xs text-[#989FA9] truncate">
                  {trackTitle || 'Transmissão ao vivo'}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[#989FA9]">
                <span className="inline-flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5" />
                  Volume na TV / Caixa
                </span>
                <span className="font-mono tabular-nums">
                  {Math.round(castState.volume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={castState.volume}
                onChange={(e) => onCastVolumeChange(Number(e.target.value))}
                className="studio-slider w-full"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onToggleCastPlay}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#E5A93C] hover:bg-[#F3C15D] text-[#0E0F12] text-sm font-semibold transition-colors cursor-pointer"
              >
                {castState.isRemotePlaying ? (
                  <>
                    <Pause className="w-4 h-4" /> Pausar
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" /> Reproduzir
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onStopCast}
                className="px-4 py-2.5 rounded-lg bg-[#1C1F26] hover:bg-[#22262E] text-[#F2F3F5] border border-white/[0.08] text-sm font-medium transition-colors cursor-pointer"
              >
                Desconectar
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {castState.error && (
              <p className="text-xs text-amber-200 bg-[#2A2215] border border-[#E5A93C]/25 rounded-lg px-3.5 py-2.5">
                {castState.error}
              </p>
            )}

            <p className="text-sm text-[#C8CDD6] leading-relaxed">
              {castState.sdkAvailable && castState.hasDevices
                ? 'Dispositivos Chromecast disponíveis foram detectados na sua rede Wi-Fi.'
                : 'O suporte a Google Cast está pronto neste app. Se nenhum receptor aparecer automaticamente no navegador ou nesta janela incorporada:'}
            </p>

            <ul className="space-y-2 text-xs text-[#989FA9] list-disc pl-5 leading-relaxed">
              <li>Abra o app diretamente em uma aba do Google Chrome ou Microsoft Edge.</li>
              <li>Verifique se o Chromecast ou caixa Google Nest está na mesma rede Wi-Fi.</li>
              <li>
                Você também pode usar o menu do navegador{' '}
                <span className="text-[#F2F3F5]">Transmitir (Cast)</span> ou AirPlay no Safari.
              </li>
            </ul>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={onStartCast}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#E5A93C] hover:bg-[#F3C15D] text-[#0E0F12] text-sm font-semibold transition-colors cursor-pointer"
              >
                <Cast className="w-4 h-4" />
                Procurar dispositivos
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-lg bg-[#1C1F26] hover:bg-[#22262E] text-[#C8CDD6] border border-white/[0.08] text-sm font-medium transition-colors cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
