import { useCallback, useEffect, useRef, useState } from 'react';
import type { RadioStation, TranscriptEntry } from '../types/radio';

interface UseLiveTranscriptionOptions {
  station: RadioStation | null;
  isPlaying: boolean;
  trackTitle: string;
}

export function useLiveTranscription({
  station,
  isPlaying,
  trackTitle,
}: UseLiveTranscriptionOptions) {
  const [autoEnabled, setAutoEnabled] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [entries, setEntries] = useState<TranscriptEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [lastCapturedAt, setLastCapturedAt] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const activeStationIdRef = useRef<string | null>(station?.id ?? null);

  useEffect(() => {
    activeStationIdRef.current = station?.id ?? null;
  }, [station?.id]);

  const captureOnce = useCallback(async () => {
    if (!station || inFlightRef.current) return;
    inFlightRef.current = true;
    setIsCapturing(true);
    setError(null);
    const requestedStationId = station.id;

    try {
      const response = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          streamUrl: station.streamUrl,
          stationName: station.name,
          trackTitle,
        }),
      });

      const data = (await response.json()) as {
        text?: string;
        isInstrumental?: boolean;
        isSilence?: boolean;
        capturedAt?: string;
        error?: string;
      };

      if (!response.ok) {
        setError(data.error || 'Erro ao transcrever o trecho de áudio.');
        return;
      }

      // Discard result if user changed station mid-request
      if (activeStationIdRef.current !== requestedStationId) return;

      const timestamp = data.capturedAt || new Date().toISOString();
      setLastCapturedAt(timestamp);

      const newEntry: TranscriptEntry = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        stationId: station.id,
        stationName: station.name,
        trackTitle: trackTitle || undefined,
        text: data.text?.trim() || '',
        isInstrumental: Boolean(data.isInstrumental),
        isSilence: Boolean(data.isSilence),
        capturedAt: timestamp,
      };

      setEntries((prev) => {
        // Avoid pushing consecutive identical silence/instrumental blocks endlessly
        const last = prev[prev.length - 1];
        if (
          last &&
          last.stationId === newEntry.stationId &&
          ((last.isInstrumental && newEntry.isInstrumental) ||
            (last.isSilence && newEntry.isSilence) ||
            (newEntry.text && last.text === newEntry.text))
        ) {
          return prev;
        }
        return [...prev.slice(-49), newEntry];
      });
    } catch {
      setError('Falha de rede ao enviar áudio para transcrição.');
    } finally {
      inFlightRef.current = false;
      setIsCapturing(false);
    }
  }, [station, trackTitle]);

  // Auto-transcribe loop while enabled and playing
  useEffect(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (!autoEnabled || !isPlaying || !station) {
      return;
    }

    // Immediate first capture when turning on live transcription
    void captureOnce();

    timerRef.current = window.setInterval(() => {
      if (!inFlightRef.current) {
        void captureOnce();
      }
    }, 15000);

    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [autoEnabled, isPlaying, station, captureOnce]);

  const toggleAuto = useCallback(() => {
    setError(null);
    setAutoEnabled((prev) => !prev);
  }, []);

  const clearEntries = useCallback(() => {
    setEntries([]);
    setError(null);
  }, []);

  return {
    autoEnabled,
    isCapturing,
    entries,
    error,
    lastCapturedAt,
    toggleAuto,
    setAutoEnabled,
    captureOnce,
    clearEntries,
  };
}
