import { useEffect, useRef, type RefObject } from 'react';

interface SpectrumVisualizerProps {
  analyserRef: RefObject<AnalyserNode | null>;
  isPlaying: boolean;
  height?: number;
  barCount?: number;
  showPeakHold?: boolean;
  className?: string;
}

export function SpectrumVisualizer({
  analyserRef,
  isPlaying,
  height = 160,
  barCount = 48,
  showPeakHold = true,
  className = '',
}: SpectrumVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peaksRef = useRef<number[]>(new Array(barCount).fill(0));
  const smoothRef = useRef<number[]>(new Array(barCount).fill(0));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(100, Math.floor(rect.width));
      const h = Math.max(40, Math.floor(rect.height || height));

      if (canvas.width !== width * dpr || canvas.height !== h * dpr) {
        canvas.width = width * dpr;
        canvas.height = h * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, h);

      // Horizontal reference grid lines (subtle studio dB scale)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      for (let row = 1; row < 4; row += 1) {
        const y = Math.round((h / 4) * row) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      const analyser = analyserRef.current;
      let freqData: Uint8Array<ArrayBuffer> | null = null;
      if (analyser && isPlaying) {
        freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        analyser.getByteFrequencyData(freqData);
      }

      const gap = width < 480 ? 3 : 4;
      const totalGap = gap * (barCount - 1);
      const barWidth = Math.max(2, (width - totalGap) / barCount);

      const peaks = peaksRef.current;
      const smooth = smoothRef.current;

      // Gradient fill: muted warm gold at base -> bright tungsten amber at peak
      const grad = ctx.createLinearGradient(0, h, 0, 0);
      grad.addColorStop(0, 'rgba(229, 169, 60, 0.25)');
      grad.addColorStop(0.55, 'rgba(229, 169, 60, 0.72)');
      grad.addColorStop(1, '#F3C15D');

      for (let i = 0; i < barCount; i += 1) {
        let target = 0.025;
        if (freqData && isPlaying) {
          // Logarithmic-ish mapping so bass & mids both look expressive
          const ratio = i / Math.max(1, barCount - 1);
          const binIndex = Math.min(
            freqData.length - 1,
            Math.floor(Math.pow(ratio, 1.45) * (freqData.length * 0.78))
          );
          const sample = freqData[binIndex] ?? 0;
          target = Math.max(0.03, sample / 255);
        }

        // Smooth attack & natural decay
        const current = smooth[i] ?? 0;
        const speed = target > current ? 0.42 : 0.12;
        const nextVal = current + (target - current) * (prefersReduced ? 1 : speed);
        smooth[i] = nextVal;

        const barH = Math.max(2, nextVal * (h - 10));
        const x = i * (barWidth + gap);
        const y = h - barH;

        ctx.fillStyle = isPlaying ? grad : 'rgba(255, 255, 255, 0.12)';
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(x, y, barWidth, barH, [2, 2, 0, 0]);
        } else {
          ctx.rect(x, y, barWidth, barH);
        }
        ctx.fill();

        if (showPeakHold) {
          const prevPeak = peaks[i] ?? 0;
          const nextPeak = nextVal > prevPeak ? nextVal : Math.max(0.02, prevPeak - 0.008);
          peaks[i] = nextPeak;
          const peakY = h - Math.max(3, nextPeak * (h - 10)) - 2;
          if (isPlaying && nextPeak > 0.05) {
            ctx.fillStyle = 'rgba(243, 193, 93, 0.9)';
            ctx.fillRect(x, peakY, barWidth, 2);
          }
        }
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [analyserRef, isPlaying, height, barCount, showPeakHold]);

  return (
    <canvas
      ref={canvasRef}
      style={{ height }}
      className={`w-full block ${className}`}
      aria-label="Analisador de espectro de áudio em tempo real"
    />
  );
}

interface MiniWaveformProps {
  analyserRef: RefObject<AnalyserNode | null>;
  isPlaying: boolean;
}

export function MiniWaveform({ analyserRef, isPlaying }: MiniWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const bars = 12;
    const w = 52;
    const h = 20;

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const analyser = analyserRef.current;
      let freq: Uint8Array<ArrayBuffer> | null = null;
      if (analyser && isPlaying) {
        freq = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        analyser.getByteFrequencyData(freq);
      }

      const barW = 2.5;
      const gap = (w - bars * barW) / (bars - 1);
      for (let i = 0; i < bars; i += 1) {
        const val =
          freq && isPlaying
            ? Math.max(0.14, (freq[Math.min(freq.length - 1, i * 4)] ?? 0) / 255)
            : 0.14;
        const barH = Math.max(2, val * (h - 2));
        const x = i * (barW + gap);
        const y = (h - barH) / 2;
        ctx.fillStyle = isPlaying ? '#E5A93C' : 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(x, y, barW, barH, 1.5);
        } else {
          ctx.rect(x, y, barW, barH);
        }
        ctx.fill();
      }
      ctx.restore();
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [analyserRef, isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: 52, height: 20 }}
      className="shrink-0"
      aria-hidden="true"
    />
  );
}
