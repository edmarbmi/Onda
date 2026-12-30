import type { RefObject } from 'react';
import { Power, RotateCcw, Info } from 'lucide-react';
import { EQ_FREQUENCIES, EQ_PRESETS } from '../data/stations';
import { SpectrumVisualizer } from './SpectrumVisualizer';

interface EqualizerPanelProps {
  analyserRef: RefObject<AnalyserNode | null>;
  isPlaying: boolean;
  eqActiveOnStream: boolean;
  eq: {
    enabled: boolean;
    gains: number[];
    preamp: number;
    bassBoost: number;
    presetId: string;
  };
  onSetBandGain: (index: number, gain: number) => void;
  onSetPreamp: (db: number) => void;
  onSetBassBoost: (db: number) => void;
  onToggleEnabled: () => void;
  onApplyPreset: (id: string, gains: number[], preamp: number, bassBoost: number) => void;
  onReset: () => void;
}

function formatDb(value: number): string {
  if (value === 0) return '0.0';
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}`;
}

export function EqualizerPanel({
  analyserRef,
  isPlaying,
  eqActiveOnStream,
  eq,
  onSetBandGain,
  onSetPreamp,
  onSetBassBoost,
  onToggleEnabled,
  onApplyPreset,
  onReset,
}: EqualizerPanelProps) {
  return (
    <section className="space-y-8">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F2F3F5]">
            Equalizador de Som
          </h1>
          <p className="text-sm text-[#989FA9] mt-1">
            Ajuste fino em 10 bandas com pré-amplificador, reforço de graves e analisador de espectro ao vivo.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium text-[#C8CDD6] bg-[#1C1F26] hover:bg-[#22262E] border border-white/[0.08] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restaurar Flat
          </button>
          <button
            type="button"
            onClick={onToggleEnabled}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              eq.enabled
                ? 'bg-[#E5A93C] text-[#0E0F12] hover:bg-[#F3C15D]'
                : 'bg-[#1C1F26] text-[#989FA9] border border-white/[0.08] hover:text-[#F2F3F5]'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            {eq.enabled ? 'Ativo' : 'Em Bypass'}
          </button>
        </div>
      </div>

      {!eqActiveOnStream && isPlaying && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-lg bg-[#1C1F26] border border-[#E5A93C]/25 text-xs text-[#E5C98B]">
          <Info className="w-4 h-4 shrink-0 text-[#E5A93C]" />
          <span>
            Esta estação está em modo de compatibilidade direta. O equalizador e o espectro ficam disponíveis automaticamente nas rádios transmitidas via proxy de áudio.
          </span>
        </div>
      )}

      {/* Real-time Spectrum Analyzer */}
      <div className="rounded-xl bg-[#15171C] border border-white/[0.08] p-5">
        <div className="flex items-center justify-between mb-3 text-xs text-[#989FA9]">
          <span className="font-medium text-[#C8CDD6]">Espectro de Frequências</span>
          <span className="font-mono tabular-nums">
            {isPlaying ? 'Capturando saída ativa' : 'Inicie uma rádio para visualizar'}
          </span>
        </div>
        <div className="relative">
          <SpectrumVisualizer analyserRef={analyserRef} isPlaying={isPlaying} height={160} barCount={52} />
          <div className="flex items-center justify-between mt-2 text-[11px] font-mono text-[#6C737F] tabular-nums">
            <span>32 Hz</span>
            <span>250 Hz</span>
            <span>1 kHz</span>
            <span>4 kHz</span>
            <span>16 kHz</span>
          </div>
        </div>
      </div>

      {/* Presets bar */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs text-[#989FA9]">
          <span>Predefinições</span>
          {eq.presetId === 'custom' && (
            <span className="text-[#E5A93C]">Ajuste personalizado salvo</span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {EQ_PRESETS.map((preset) => {
            const active = eq.presetId === preset.id && eq.enabled;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyPreset(preset.id, preset.gains, preset.preamp, preset.bassBoost)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#E5A93C] text-[#0E0F12]'
                    : 'bg-[#1C1F26] text-[#C8CDD6] hover:bg-[#22262E] border border-white/[0.06]'
                }`}
              >
                {preset.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* 10-Band Fader Rack */}
      <div className="rounded-xl bg-[#15171C] border border-white/[0.08] p-5 sm:p-6">
        <div className="overflow-x-auto pb-2">
          <div className="grid grid-cols-10 gap-2 min-w-[640px] items-center">
            {EQ_FREQUENCIES.map((band, index) => {
              const gain = eq.gains[index] ?? 0;
              return (
                <div key={band.frequency} className="flex flex-col items-center gap-3">
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      !eq.enabled
                        ? 'text-[#6C737F]'
                        : gain !== 0
                          ? 'text-[#E5A93C]'
                          : 'text-[#989FA9]'
                    }`}
                  >
                    {formatDb(gain)}
                  </span>

                  <div className="relative h-[190px] w-10 flex items-center justify-center">
                    {/* Center 0dB tick */}
                    <div
                      className="absolute left-1 right-1 h-px bg-white/15 pointer-events-none"
                      style={{ top: '50%' }}
                    />
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={gain}
                      disabled={!eq.enabled}
                      aria-label={`Frequência ${band.label} Hz`}
                      onChange={(e) => onSetBandGain(index, Number(e.target.value))}
                      className={`eq-fader ${!eq.enabled ? 'eq-disabled opacity-50' : ''}`}
                    />
                  </div>

                  <span className="font-mono text-[11px] text-[#989FA9] tabular-nums">
                    {band.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Hairline divider + Preamp / Bass Boost row */}
        <div className="mt-6 pt-5 border-t border-white/[0.08] grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="eq-preamp" className="font-medium text-[#C8CDD6]">
                Pré-amplificador
              </label>
              <span className="font-mono text-[#E5A93C] tabular-nums">
                {formatDb(eq.preamp)} dB
              </span>
            </div>
            <input
              id="eq-preamp"
              type="range"
              min={-6}
              max={6}
              step={0.5}
              value={eq.preamp}
              disabled={!eq.enabled}
              onChange={(e) => onSetPreamp(Number(e.target.value))}
              className="studio-slider w-full disabled:opacity-40"
            />
            <div className="flex justify-between text-[11px] font-mono text-[#6C737F] tabular-nums">
              <span>-6 dB</span>
              <span>0 dB</span>
              <span>+6 dB</span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="eq-bass" className="font-medium text-[#C8CDD6]">
                Reforço de graves (95 Hz)
              </label>
              <span className="font-mono text-[#E5A93C] tabular-nums">
                +{eq.bassBoost.toFixed(1)} dB
              </span>
            </div>
            <input
              id="eq-bass"
              type="range"
              min={0}
              max={8}
              step={0.5}
              value={eq.bassBoost}
              disabled={!eq.enabled}
              onChange={(e) => onSetBassBoost(Number(e.target.value))}
              className="studio-slider w-full disabled:opacity-40"
            />
            <div className="flex justify-between text-[11px] font-mono text-[#6C737F] tabular-nums">
              <span>0 dB</span>
              <span>+4 dB</span>
              <span>+8 dB</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
