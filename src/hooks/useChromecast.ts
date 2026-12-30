import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { CastState, RadioStation } from '../types/radio';

interface CastFrameworkWindow extends Window {
  __castApiIsAvailable?: boolean;
  cast?: {
    framework: {
      CastContext: {
        getInstance: () => {
          setOptions: (options: Record<string, unknown>) => void;
          requestSession: () => Promise<void>;
          getCurrentSession: () => {
            getCastDevice: () => { friendlyName: string };
            loadMedia: (request: unknown) => Promise<void>;
            endSession: (stopCasting: boolean) => void;
          } | null;
          getCastState: () => string;
          addEventListener: (type: string, handler: (event: Record<string, unknown>) => void) => void;
          removeEventListener: (type: string, handler: (event: Record<string, unknown>) => void) => void;
        };
      };
      CastContextEventType: {
        CAST_STATE_CHANGED: string;
        SESSION_STATE_CHANGED: string;
      };
      CastState: {
        NO_DEVICES_AVAILABLE: string;
        NOT_CONNECTED: string;
        CONNECTING: string;
        CONNECTED: string;
      };
      RemotePlayer: new () => {
        isPaused: boolean;
        volumeLevel: number;
        isMuted: boolean;
        isConnected: boolean;
      };
      RemotePlayerController: new (player: unknown) => {
        playOrPause: () => void;
        setVolumeLevel: () => void;
        muteOrUnmute: () => void;
        addEventListener: (type: string, handler: () => void) => void;
        removeEventListener: (type: string, handler: () => void) => void;
      };
      RemotePlayerEventType: {
        ANY_CHANGE: string;
      };
    };
  };
  chrome?: {
    cast?: {
      AutoJoinPolicy: {
        ORIGIN_SCOPED: string;
      };
      media: {
        MediaInfo: new (contentId: string, contentType: string) => {
          streamType: string;
          metadata: unknown;
        };
        StreamType: {
          LIVE: string;
        };
        MusicTrackMediaMetadata: new () => {
          title: string;
          artist: string;
          images: Array<{ url: string }>;
        };
        LoadRequest: new (mediaInfo: unknown) => unknown;
      };
    };
  };
}

export function useChromecast(audioRef: RefObject<HTMLAudioElement | null>) {
  const [state, setState] = useState<CastState>({
    sdkAvailable: false,
    hasDevices: false,
    isConnected: false,
    isConnecting: false,
    deviceName: null,
    remotePlaybackSupported: false,
    isRemotePlaying: false,
    volume: 0.8,
    isMuted: false,
    error: null,
  });

  const remotePlayerRef = useRef<{ isPaused: boolean; volumeLevel: number; isMuted: boolean } | null>(null);
  const remoteControllerRef = useRef<{
    playOrPause: () => void;
    setVolumeLevel: () => void;
    muteOrUnmute: () => void;
  } | null>(null);

  useEffect(() => {
    const win = window as CastFrameworkWindow;

    const initCastFramework = () => {
      try {
        if (!win.cast?.framework || !win.chrome?.cast) return;
        const context = win.cast.framework.CastContext.getInstance();
        context.setOptions({
          receiverApplicationId: 'CC1AD845', // Default Media Receiver
          autoJoinPolicy: win.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
        });

        const player = new win.cast.framework.RemotePlayer();
        const controller = new win.cast.framework.RemotePlayerController(player);
        remotePlayerRef.current = player;
        remoteControllerRef.current = controller;

        const syncCastState = () => {
          const castState = context.getCastState();
          const CastStates = win.cast!.framework.CastState;
          const session = context.getCurrentSession();
          const device = session?.getCastDevice?.();
          setState((prev) => ({
            ...prev,
            sdkAvailable: true,
            hasDevices: castState !== CastStates.NO_DEVICES_AVAILABLE,
            isConnecting: castState === CastStates.CONNECTING,
            isConnected: castState === CastStates.CONNECTED,
            deviceName: device?.friendlyName || null,
            isRemotePlaying: castState === CastStates.CONNECTED && !player.isPaused,
            volume: typeof player.volumeLevel === 'number' ? player.volumeLevel : prev.volume,
            isMuted: Boolean(player.isMuted),
          }));
        };

        context.addEventListener(
          win.cast.framework.CastContextEventType.CAST_STATE_CHANGED,
          syncCastState
        );
        controller.addEventListener(
          win.cast.framework.RemotePlayerEventType.ANY_CHANGE,
          syncCastState
        );
        syncCastState();
      } catch {
        setState((prev) => ({ ...prev, sdkAvailable: false }));
      }
    };

    if (win.__castApiIsAvailable) {
      initCastFramework();
    }

    const handleCastReady = (event: Event) => {
      const custom = event as CustomEvent<boolean>;
      if (custom.detail) {
        initCastFramework();
      }
    };
    window.addEventListener('cast-api-ready', handleCastReady);

    // Check Remote Playback API (AirPlay / Chromium native fallback)
    const audioEl = audioRef.current;
    if (audioEl && 'remote' in audioEl && typeof audioEl.remote?.prompt === 'function') {
      setState((prev) => ({ ...prev, remotePlaybackSupported: true }));
    }

    return () => {
      window.removeEventListener('cast-api-ready', handleCastReady);
    };
  }, [audioRef]);

  const loadStationToCast = useCallback(async (station: RadioStation, trackTitle?: string) => {
    const win = window as CastFrameworkWindow;
    const context = win.cast?.framework?.CastContext?.getInstance();
    const session = context?.getCurrentSession();
    if (!session || !win.chrome?.cast?.media) return false;

    const mime =
      station.codec.toUpperCase() === 'AAC'
        ? 'audio/aac'
        : station.codec.toUpperCase() === 'OGG'
          ? 'audio/ogg'
          : 'audio/mpeg';

    const mediaInfo = new win.chrome.cast.media.MediaInfo(station.streamUrl, mime);
    mediaInfo.streamType = win.chrome.cast.media.StreamType.LIVE;

    const metadata = new win.chrome.cast.media.MusicTrackMediaMetadata();
    metadata.title = trackTitle || station.name;
    metadata.artist = `${station.name} · ${station.country}`;
    if (station.artwork && window.location.protocol.startsWith('http')) {
      try {
        metadata.images = [{ url: new URL(station.artwork, window.location.href).toString() }];
      } catch {
        // Ignore invalid image URL
      }
    }
    mediaInfo.metadata = metadata;

    const request = new win.chrome.cast.media.LoadRequest(mediaInfo);
    await session.loadMedia(request);
    return true;
  }, []);

  const startCastSession = useCallback(
    async (station: RadioStation | null, trackTitle?: string): Promise<'connected' | 'fallback' | 'cancelled'> => {
      setState((prev) => ({ ...prev, error: null }));
      const win = window as CastFrameworkWindow;

      if (win.cast?.framework) {
        try {
          const context = win.cast.framework.CastContext.getInstance();
          await context.requestSession();
          if (station) {
            await loadStationToCast(station, trackTitle);
          }
          return 'connected';
        } catch (err) {
          const code = typeof err === 'string' ? err : err instanceof Error ? err.message : '';
          if (code === 'cancel') return 'cancelled';
          setState((prev) => ({
            ...prev,
            error: 'Nenhum dispositivo Chromecast encontrado na rede local.',
          }));
          return 'fallback';
        }
      }

      // Secondary fallback: Remote Playback API (e.g. AirPlay / Cast browser prompt)
      const audioEl = audioRef.current;
      if (audioEl && 'remote' in audioEl && typeof audioEl.remote?.prompt === 'function') {
        try {
          await audioEl.remote.prompt();
          return 'connected';
        } catch {
          return 'fallback';
        }
      }

      return 'fallback';
    },
    [audioRef, loadStationToCast]
  );

  const stopCastSession = useCallback(() => {
    const win = window as CastFrameworkWindow;
    try {
      const session = win.cast?.framework?.CastContext?.getInstance().getCurrentSession();
      session?.endSession(true);
    } catch {
      // Ignore disconnect errors
    }
  }, []);

  const toggleCastPlayPause = useCallback(() => {
    remoteControllerRef.current?.playOrPause();
  }, []);

  const setCastVolume = useCallback((vol: number) => {
    if (!remotePlayerRef.current || !remoteControllerRef.current) return;
    remotePlayerRef.current.volumeLevel = Math.max(0, Math.min(1, vol));
    remoteControllerRef.current.setVolumeLevel();
  }, []);

  return {
    castState: state,
    startCastSession,
    stopCastSession,
    loadStationToCast,
    toggleCastPlayPause,
    setCastVolume,
  };
}
