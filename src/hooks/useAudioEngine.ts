import { useCallback, useEffect, useRef, useState } from 'react';
import { EQ_FREQUENCIES } from '../data/stations';
import type { RadioStation } from '../types/radio';

interface EqSettings {
  enabled: boolean;
  gains: number[];
  preamp: number;
  bassBoost: number;
  presetId: string;
}

const DEFAULT_EQ: EqSettings = {
  enabled: true,
  gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  preamp: 0,
  bassBoost: 0,
  presetId: 'flat',
};

const EQ_STORAGE_KEY = 'onda_global_eq_v1';
const VOL_STORAGE_KEY = 'onda_global_vol_v2';

function loadSavedEq(): EqSettings {
  try {
    const raw = localStorage.getItem(EQ_STORAGE_KEY);
    if (!raw) return DEFAULT_EQ;
    const parsed = JSON.parse(raw) as Partial<EqSettings>;
    if (!Array.isArray(parsed.gains) || parsed.gains.length !== 10) return DEFAULT_EQ;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      gains: parsed.gains.map((g) => Math.max(-12, Math.min(12, Number(g) || 0))),
      preamp: Math.max(-6, Math.min(6, Number(parsed.preamp) || 0)),
      bassBoost: Math.max(0, Math.min(8, Number(parsed.bassBoost) || 0)),
      presetId: typeof parsed.presetId === 'string' ? parsed.presetId : 'custom',
    };
  } catch {
    return DEFAULT_EQ;
  }
}

export function useAudioEngine() {
  // Primary element: connected to Web Audio API EQ + AnalyserNode (same-origin /api/stream)
  const eqAudioRef = useRef<HTMLAudioElement | null>(null);
  // Secondary fallback element: pure native HTML5 audio WITHOUT crossOrigin or Web Audio capture,
  // so streams that fail proxy/CORS or run in strict AudioContext environments still play loud & clear.
  const directAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeModeRef = useRef<'eq' | 'direct'>('eq');
  const activeStationRef = useRef<RadioStation | null>(null);
  const playRequestIdRef = useRef(0);

  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const preampRef = useRef<GainNode | null>(null);
  const bassShelfRef = useRef<BiquadFilterNode | null>(null);
  const filtersRef = useRef<BiquadFilterNode[]>([]);
  const analyserRef = useRef<AnalyserNode | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [eqActiveOnStream, setEqActiveOnStream] = useState(true);
  const [eq, setEq] = useState<EqSettings>(() => loadSavedEq());
  const [volume, setVolumeState] = useState<number>(() => {
    try {
      localStorage.removeItem('onda_global_vol_v1');
      const raw = localStorage.getItem(VOL_STORAGE_KEY);
      if (raw === null || raw.trim() === '') return 0.85;
      const saved = Number(raw);
      return Number.isFinite(saved) && saved >= 0 && saved <= 1 ? saved : 0.85;
    } catch {
      return 0.85;
    }
  });
  const [isMuted, setIsMuted] = useState(false);

  const eqRef = useRef(eq);
  eqRef.current = eq;

  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  const mutedRef = useRef(isMuted);
  mutedRef.current = isMuted;

  useEffect(() => {
    try {
      localStorage.setItem(EQ_STORAGE_KEY, JSON.stringify(eq));
    } catch {
      // Ignore storage errors
    }
  }, [eq]);

  useEffect(() => {
    try {
      localStorage.setItem(VOL_STORAGE_KEY, String(volume));
    } catch {
      // Ignore storage errors
    }
  }, [volume]);

  const applyEqToGraph = useCallback((settings: EqSettings) => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    const now = ctx.currentTime;

    if (preampRef.current) {
      const db = settings.enabled ? settings.preamp : 0;
      const linear = Math.pow(10, db / 20);
      preampRef.current.gain.setTargetAtTime(linear, now, 0.03);
    }

    if (bassShelfRef.current) {
      const bassDb = settings.enabled ? settings.bassBoost : 0;
      bassShelfRef.current.gain.setTargetAtTime(bassDb, now, 0.03);
    }

    filtersRef.current.forEach((filter, idx) => {
      const target = settings.enabled ? (settings.gains[idx] ?? 0) : 0;
      filter.gain.setTargetAtTime(target, now, 0.03);
    });
  }, []);

  useEffect(() => {
    applyEqToGraph(eq);
  }, [eq, applyEqToGraph]);

  const stopElement = (el: HTMLAudioElement | null) => {
    if (!el) return;
    try {
      el.pause();
      el.removeAttribute('src');
      el.load();
    } catch {
      // Ignore cleanup errors
    }
  };

  // Initialize Web Audio graph lazily on user gesture. Returns true if context is ready/running.
  const ensureAudioGraph = useCallback((): boolean => {
    const audioEl = eqAudioRef.current;
    if (!audioEl) return false;

    try {
      if (!ctxRef.current) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return false;

        const ctx = new AudioCtx();
        ctxRef.current = ctx;

        const source = ctx.createMediaElementSource(audioEl);
        sourceRef.current = source;

        const preamp = ctx.createGain();
        preampRef.current = preamp;

        const bassShelf = ctx.createBiquadFilter();
        bassShelf.type = 'lowshelf';
        bassShelf.frequency.value = 95;
        bassShelf.gain.value = 0;
        bassShelfRef.current = bassShelf;

        const filters = EQ_FREQUENCIES.map((band, index) => {
          const filter = ctx.createBiquadFilter();
          if (index === 0) filter.type = 'lowshelf';
          else if (index === EQ_FREQUENCIES.length - 1) filter.type = 'highshelf';
          else {
            filter.type = 'peaking';
            filter.Q.value = 1.4;
          }
          filter.frequency.value = band.frequency;
          filter.gain.value = 0;
          return filter;
        });
        filtersRef.current = filters;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.82;
        analyser.minDecibels = -85;
        analyser.maxDecibels = -12;
        analyserRef.current = analyser;

        let node: AudioNode = source;
        node.connect(preamp);
        node = preamp;
        node.connect(bassShelf);
        node = bassShelf;
        for (const f of filters) {
          node.connect(f);
          node = f;
        }
        node.connect(analyser);
        analyser.connect(ctx.destination);

        applyEqToGraph(eqRef.current);
      }

      if (ctxRef.current.state === 'suspended') {
        void ctxRef.current.resume().catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }, [applyEqToGraph]);

  const fallbackToDirect = useCallback(async (station: RadioStation, reqId: number) => {
    if (playRequestIdRef.current !== reqId) return;
    const directAudio = directAudioRef.current;
    if (!directAudio) return;

    stopElement(eqAudioRef.current);
    activeModeRef.current = 'direct';
    setEqActiveOnStream(false);

    directAudio.volume = mutedRef.current ? 0 : volumeRef.current;
    directAudio.src = station.streamUrl;
    directAudio.load();

    try {
      await directAudio.play();
      if (playRequestIdRef.current === reqId) {
        setIsPlaying(true);
        setIsBuffering(false);
        setStreamError(null);
      }
    } catch (err) {
      if (playRequestIdRef.current !== reqId) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setIsBuffering(false);
      setIsPlaying(false);
      setStreamError('Não foi possível conectar a esta estação. Tente outra rádio.');
    }
  }, []);

  // Create both audio elements once on mount
  useEffect(() => {
    const eqAudio = new Audio();
    eqAudio.preload = 'none';
    eqAudio.crossOrigin = 'anonymous';
    eqAudio.volume = volumeRef.current;
    eqAudio.setAttribute('playsinline', 'true');
    eqAudioRef.current = eqAudio;

    const directAudio = new Audio();
    directAudio.preload = 'none';
    directAudio.volume = volumeRef.current;
    directAudio.setAttribute('playsinline', 'true');
    directAudioRef.current = directAudio;

    const bindListeners = (el: HTMLAudioElement, mode: 'eq' | 'direct') => {
      const onPlaying = () => {
        if (activeModeRef.current !== mode) return;
        setIsPlaying(true);
        setIsBuffering(false);
        setStreamError(null);
      };
      const onPause = () => {
        if (activeModeRef.current !== mode) return;
        setIsPlaying(false);
        setIsBuffering(false);
      };
      const onWaiting = () => {
        if (activeModeRef.current !== mode) return;
        setIsBuffering(true);
      };
      const onError = () => {
        if (activeModeRef.current !== mode) return;
        const station = activeStationRef.current;
        if (!el.getAttribute('src')) return; // Ignore reset errors from removeAttribute('src')
        if (mode === 'eq' && station) {
          void fallbackToDirect(station, playRequestIdRef.current);
          return;
        }
        setIsBuffering(false);
        setIsPlaying(false);
        setStreamError('Estação temporariamente fora do ar ou bloqueada pelo navegador.');
      };

      el.addEventListener('playing', onPlaying);
      el.addEventListener('pause', onPause);
      el.addEventListener('waiting', onWaiting);
      el.addEventListener('error', onError);

      return () => {
        el.removeEventListener('playing', onPlaying);
        el.removeEventListener('pause', onPause);
        el.removeEventListener('waiting', onWaiting);
        el.removeEventListener('error', onError);
      };
    };

    const unbindEq = bindListeners(eqAudio, 'eq');
    const unbindDirect = bindListeners(directAudio, 'direct');

    return () => {
      unbindEq();
      unbindDirect();
      stopElement(eqAudio);
      stopElement(directAudio);
      if (ctxRef.current) {
        ctxRef.current.close().catch(() => {});
        ctxRef.current = null;
      }
    };
  }, [fallbackToDirect]);

  // Sync volume & mute to both elements
  useEffect(() => {
    const nextVol = isMuted ? 0 : volume;
    if (eqAudioRef.current) eqAudioRef.current.volume = nextVol;
    if (directAudioRef.current) directAudioRef.current.volume = nextVol;
  }, [volume, isMuted]);

  const playStation = useCallback(
    async (station: RadioStation) => {
      const eqAudio = eqAudioRef.current;
      const directAudio = directAudioRef.current;
      if (!eqAudio || !directAudio) return;

      const reqId = ++playRequestIdRef.current;
      activeStationRef.current = station;
      setStreamError(null);
      setIsBuffering(true);

      // Stop whichever element was previously playing cleanly
      stopElement(directAudio);
      stopElement(eqAudio);

      // Initialize Web Audio graph synchronously inside user click handler
      const graphOk = ensureAudioGraph();

      if (!graphOk) {
        await fallbackToDirect(station, reqId);
        return;
      }

      activeModeRef.current = 'eq';
      setEqActiveOnStream(true);

      // Ensure AudioContext resumes if suspended
      if (ctxRef.current?.state === 'suspended') {
        try {
          await ctxRef.current.resume();
        } catch {
          // If AudioContext cannot resume, fall back to direct native playback
          await fallbackToDirect(station, reqId);
          return;
        }
      }

      // On standalone APK/WebView (no local Express proxy), connect directly to the HTTPS stream
      const isStandaloneApp =
        typeof window !== 'undefined' &&
        ['file:', 'capacitor:', 'ionic:'].includes(window.location.protocol);
      if (isStandaloneApp) {
        await fallbackToDirect(station, reqId);
        return;
      }

      // Stream via same-origin proxy first so EQ + spectrum + CORS all work seamlessly
      const proxyUrl = `/api/stream?url=${encodeURIComponent(station.streamUrl)}`;
      eqAudio.volume = mutedRef.current ? 0 : volumeRef.current;
      eqAudio.src = proxyUrl;
      eqAudio.load();

      try {
        await eqAudio.play();
        if (playRequestIdRef.current !== reqId) return;
        // Double-check AudioContext isn't stuck suspended (which produces silence!)
        const activeCtx = ctxRef.current;
        if (activeCtx && activeCtx.state !== 'running') {
          await activeCtx.resume().catch(() => {});
          if ((activeCtx.state as AudioContextState) !== 'running') {
            await fallbackToDirect(station, reqId);
            return;
          }
        }
        setIsPlaying(true);
        setIsBuffering(false);
        setStreamError(null);
      } catch (err) {
        if (playRequestIdRef.current !== reqId) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (err instanceof DOMException && err.name === 'NotAllowedError') {
          setIsBuffering(false);
          setIsPlaying(false);
          setStreamError('Clique em Reproduzir novamente para liberar o áudio no navegador.');
          return;
        }
        // Any proxy/decode failure falls back cleanly to pure native direct stream
        await fallbackToDirect(station, reqId);
      }
    },
    [ensureAudioGraph, fallbackToDirect]
  );

  const pause = useCallback(() => {
    playRequestIdRef.current += 1;
    eqAudioRef.current?.pause();
    directAudioRef.current?.pause();
    setIsPlaying(false);
    setIsBuffering(false);
  }, []);

  const resume = useCallback(
    async (station?: RadioStation | null) => {
      const target = station || activeStationRef.current;
      const activeEl = activeModeRef.current === 'direct' ? directAudioRef.current : eqAudioRef.current;
      if (!activeEl) return;

      if (!activeEl.getAttribute('src') && target) {
        await playStation(target);
        return;
      }

      if (activeModeRef.current === 'eq' && ctxRef.current?.state === 'suspended') {
        await ctxRef.current.resume().catch(() => {});
      }

      setIsBuffering(true);
      setStreamError(null);
      try {
        await activeEl.play();
        setIsPlaying(true);
        setIsBuffering(false);
      } catch {
        if (target) await playStation(target);
      }
    },
    [playStation]
  );

  const setVolume = useCallback(
    (nextVol: number) => {
      const clamped = Math.max(0, Math.min(1, nextVol));
      setVolumeState(clamped);
      if (clamped > 0 && mutedRef.current) setIsMuted(false);
    },
    []
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const setBandGain = useCallback((index: number, gain: number) => {
    const clamped = Math.max(-12, Math.min(12, Math.round(gain * 2) / 2));
    setEq((prev) => {
      const nextGains = [...prev.gains];
      nextGains[index] = clamped;
      return { ...prev, gains: nextGains, presetId: 'custom' };
    });
  }, []);

  const setPreamp = useCallback((db: number) => {
    const clamped = Math.max(-6, Math.min(6, Math.round(db * 2) / 2));
    setEq((prev) => ({ ...prev, preamp: clamped }));
  }, []);

  const setBassBoost = useCallback((db: number) => {
    const clamped = Math.max(0, Math.min(8, Math.round(db * 2) / 2));
    setEq((prev) => ({ ...prev, bassBoost: clamped, presetId: 'custom' }));
  }, []);

  const toggleEqEnabled = useCallback(() => {
    setEq((prev) => ({ ...prev, enabled: !prev.enabled }));
  }, []);

  const applyPreset = useCallback((presetId: string, gains: number[], preamp: number, bassBoost: number) => {
    setEq((prev) => ({
      ...prev,
      enabled: true,
      presetId,
      gains: [...gains],
      preamp,
      bassBoost,
    }));
  }, []);

  const resetEq = useCallback(() => {
    setEq(DEFAULT_EQ);
  }, []);

  // Expose active audioRef (for Remote Playback / Chromecast fallback)
  const audioRef = activeModeRef.current === 'direct' ? directAudioRef : eqAudioRef;

  return {
    audioRef,
    analyserRef,
    isPlaying,
    isBuffering,
    streamError,
    eqActiveOnStream,
    eq,
    volume,
    isMuted,
    playStation,
    pause,
    resume,
    setVolume,
    toggleMute,
    setBandGain,
    setPreamp,
    setBassBoost,
    toggleEqEnabled,
    applyPreset,
    resetEq,
  };
}
