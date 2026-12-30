import { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Check,
  Trash2,
  Mic,
  MicOff,
  Loader2,
  Music,
  Disc3,
  AlertCircle,
} from 'lucide-react';
import type { RadioStation, TrackHistoryItem, TranscriptEntry } from '../types/radio';

interface TranscriptionPanelProps {
  station: RadioStation | null;
  isPlaying: boolean;
  trackTitle: string;
  trackHistory: TrackHistoryItem[];
  autoEnabled: boolean;
  isCapturing: boolean;
  entries: TranscriptEntry[];
  error: string | null;
  onToggleAuto: () => void;
  onCaptureOnce: () => void;
  onClear: () => void;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '--:--';
  }
}

export function TranscriptionPanel({
  station,
  isPlaying,
  trackTitle,
  trackHistory,
  autoEnabled,
  isCapturing,
  entries,
  error,
  onToggleAuto,
  onCaptureOnce,
  onClear,
}: TranscriptionPanelProps) {
  const [copied, setCopied] = useState(false);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [entries.length]);

  const handleCopy = async () => {
    const text = entries
      .filter((e) => !e.isSilence)
      .map((e) => `[${formatTime(e.capturedAt)}] ${e.stationName}: ${e.text}`)
      .join('\n\n');
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F2F3F5]">
            Transcrição ao Vivo
          </h1>
          <p className="text-sm text-[#989FA9] mt-1">
            Ouve trechos reais da rádio em reprodução para transcrever letras de músicas e falas em tempo real.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            disabled={!station || isCapturing}
            onClick={onCaptureOnce}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#1C1F26] hover:bg-[#22262E] text-[#F2F3F5] border border-white/[0.08] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isCapturing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E5A93C]" />
            ) : (
              <Mic className="w-3.5 h-3.5 text-[#E5A93C]" />
            )}
            Capturar agora
          </button>

          <button
            type="button"
            disabled={!station}
            onClick={onToggleAuto}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              autoEnabled
                ? 'bg-[#E5A93C] text-[#0E0F12] hover:bg-[#F3C15D]'
                : 'bg-[#1C1F26] text-[#C8CDD6] border border-white/[0.08] hover:text-[#F2F3F5]'
            }`}
          >
            {autoEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
            {autoEnabled ? 'Pausar ao vivo' : 'Ativar ao vivo'}
          </button>
        </div>
      </div>

      {/* Main split: Live feed + Identified track history */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 rounded-xl bg-[#15171C] border border-white/[0.08] flex flex-col min-h-[420px]">
          {/* Active station bar */}
          <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-[#989FA9]">
                {autoEnabled && isPlaying && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E5A93C] shrink-0" />
                )}
                <span className="truncate">
                  {station ? `${station.name} · ${station.country}` : 'Nenhuma estação selecionada'}
                </span>
              </div>
              <p className="text-sm font-medium text-[#F2F3F5] truncate mt-0.5">
                {trackTitle || (station ? 'Aguardando metadados da faixa...' : 'Escolha uma rádio para começar')}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={entries.length === 0}
                onClick={handleCopy}
                title="Copiar transcrição"
                className="p-2 rounded-md text-[#989FA9] hover:text-[#F2F3F5] hover:bg-white/[0.06] disabled:opacity-30 transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4 text-[#E5A93C]" /> : <Copy className="w-4 h-4" />}
              </button>
              <button
                type="button"
                disabled={entries.length === 0}
                onClick={onClear}
                title="Limpar transcrição"
                className="p-2 rounded-md text-[#989FA9] hover:text-[#F2F3F5] hover:bg-white/[0.06] disabled:opacity-30 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {error && (
            <div className="mx-5 mt-4 flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#2A1919] border border-red-400/20 text-xs text-red-200">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Transcript stream */}
          <div className="flex-1 px-5 py-5 space-y-5 overflow-y-auto max-h-[520px]">
            {entries.length === 0 ? (
              <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center px-6">
                <Disc3
                  className={`w-8 h-8 mb-3 ${
                    isCapturing ? 'animate-spin text-[#E5A93C]' : 'text-[#6C737F]'
                  }`}
                />
                <h2 className="text-base font-medium text-[#F2F3F5]">
                  {isCapturing
                    ? 'Capturando e transcrevendo áudio ao vivo...'
                    : 'Pronto para transcrever'}
                </h2>
                <p className="text-sm text-[#989FA9] max-w-md mt-1.5 leading-relaxed">
                  {station
                    ? 'Clique em "Ativar ao vivo" para capturar trechos automaticamente a cada 15 segundos ou use "Capturar agora" para um único trecho.'
                    : 'Selecione e reproduza qualquer estação do mundo para ativar a transcrição em tempo real.'}
                </p>
              </div>
            ) : (
              entries.map((entry) => (
                <article
                  key={entry.id}
                  className="pb-4 border-b border-white/[0.05] last:border-b-0 last:pb-0"
                >
                  <div className="flex items-center gap-2 text-xs text-[#6C737F] mb-1.5">
                    <span className="font-mono tabular-nums">{formatTime(entry.capturedAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#989FA9]">{entry.stationName}</span>
                    {entry.trackTitle && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate text-[#C8CDD6]">{entry.trackTitle}</span>
                      </>
                    )}
                  </div>
                  {entry.isInstrumental ? (
                    <p className="text-sm italic text-[#989FA9] flex items-center gap-2">
                      <Music className="w-3.5 h-3.5 text-[#E5A93C]" />
                      Trecho instrumental sem vocal identificado.
                    </p>
                  ) : entry.isSilence ? (
                    <p className="text-sm italic text-[#6C737F]">
                      Pausa ou silêncio detectado neste trecho.
                    </p>
                  ) : (
                    <p className="text-[15px] leading-relaxed text-[#F2F3F5] whitespace-pre-line">
                      {entry.text}
                    </p>
                  )}
                </article>
              ))
            )}

            {isCapturing && entries.length > 0 && (
              <div className="flex items-center gap-2 text-xs text-[#E5A93C] pt-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Ouvindo próximo trecho da transmissão...</span>
              </div>
            )}
            <div ref={feedEndRef} />
          </div>
        </div>

        {/* Side panel: Track history identified via ICY metadata */}
        <aside className="rounded-xl bg-[#15171C] border border-white/[0.08] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#F2F3F5]">Faixas identificadas</h2>
            <span className="font-mono text-xs text-[#6C737F] tabular-nums">
              {trackHistory.length}
            </span>
          </div>

          {trackHistory.length === 0 ? (
            <p className="text-xs text-[#989FA9] leading-relaxed py-4">
              Os títulos das músicas enviados pela estação aparecerão aqui automaticamente conforme a programação avançar.
            </p>
          ) : (
            <ul className="divide-y divide-white/[0.06]">
              {trackHistory.map((item) => (
                <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="text-sm text-[#F2F3F5] font-medium leading-snug line-clamp-2">
                    {item.title}
                  </p>
                  <div className="flex items-center gap-2 text-xs text-[#6C737F] mt-1">
                    <span className="truncate">{item.stationName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums shrink-0">
                      {formatTime(item.detectedAt)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </section>
  );
}
