export interface RadioStation {
  id: string;
  name: string;
  streamUrl: string;
  country: string;
  countryCode: string;
  city?: string;
  language?: string;
  genre: string;
  tags: string[];
  bitrate: number;
  codec: string;
  artwork?: string;
  favicon?: string;
  description?: string;
  votes?: number;
  clicks?: number;
  homepage?: string;
  source: 'curated' | 'directory' | 'custom';
}

export interface EqBand {
  frequency: number;
  label: string;
  gain: number;
  type: BiquadFilterType;
}

export interface EqPreset {
  id: string;
  name: string;
  gains: number[];
  preamp: number;
  bassBoost: number;
}

export interface TranscriptEntry {
  id: string;
  stationId: string;
  stationName: string;
  trackTitle?: string;
  text: string;
  isInstrumental: boolean;
  isSilence: boolean;
  capturedAt: string;
}

export interface TrackHistoryItem {
  id: string;
  title: string;
  stationName: string;
  stationId: string;
  detectedAt: string;
}

export type AppView = 'explore' | 'favorites' | 'recent' | 'equalizer' | 'transcription';

export interface CastState {
  sdkAvailable: boolean;
  hasDevices: boolean;
  isConnected: boolean;
  isConnecting: boolean;
  deviceName: string | null;
  remotePlaybackSupported: boolean;
  isRemotePlaying: boolean;
  volume: number;
  isMuted: boolean;
  error: string | null;
}
