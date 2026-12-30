import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Cast,
  Clock,
  Compass,
  Heart,
  Loader2,
  Menu,
  Mic,
  Pause,
  Play,
  Search,
  SlidersHorizontal,
  X,
  AlertCircle,
} from 'lucide-react';
import { COUNTRIES, CURATED_STATIONS, GENRES, STUDIO_ARTWORK } from './data/stations';
import appIcon from './assets/images/onda_global_icon_1798572431751.jpg';
import { useAudioEngine } from './hooks/useAudioEngine';
import { useChromecast } from './hooks/useChromecast';
import { useLiveTranscription } from './hooks/useLiveTranscription';
import { searchGlobalStations } from './services/radioDirectory';
import { StationArtwork } from './components/StationArtwork';
import { StationCard } from './components/StationCard';
import { SpectrumVisualizer } from './components/SpectrumVisualizer';
import { EqualizerPanel } from './components/EqualizerPanel';
import { TranscriptionPanel } from './components/TranscriptionPanel';
import { ChromecastModal } from './components/ChromecastModal';
import { PlayerBar } from './components/PlayerBar';
import type { AppView, RadioStation, TrackHistoryItem } from './types/radio';

const FAVORITES_KEY = 'onda_global_favorites_v1';
const RECENTS_KEY = 'onda_global_recents_v1';

function loadStoredStations(key: string): RadioStation[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const VIEW_LABELS: Record<AppView, string> = {
  explore: 'Explorar',
  favorites: 'Favoritas',
  recent: 'Recentes',
  equalizer: 'Equalizador',
  transcription: 'Transcrição',
};

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('explore');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [castModalOpen, setCastModalOpen] = useState(false);

  const [favorites, setFavorites] = useState<RadioStation[]>(() => loadStoredStations(FAVORITES_KEY));
  const [recents, setRecents] = useState<RadioStation[]>(() => loadStoredStations(RECENTS_KEY));

  const [currentStation, setCurrentStation] = useState<RadioStation | null>(CURATED_STATIONS[0] ?? null);
  const [directoryStations, setDirectoryStations] = useState<RadioStation[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [directoryRetry, setDirectoryRetry] = useState(0);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedCountry, setSelectedCountry] = useState('');
  const [selectedGenre, setSelectedGenre] = useState('');

  // Live ICY track metadata
  const [trackTitle, setTrackTitle] = useState('');
  const [trackHistory, setTrackHistory] = useState<TrackHistoryItem[]>([]);

  const audio = useAudioEngine();
  const cast = useChromecast(audio.audioRef);
  const transcription = useLiveTranscription({
    station: currentStation,
    isPlaying: audio.isPlaying,
    trackTitle,
  });

  // Persist favorites & recents
  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
    } catch {
      // Ignore quota errors
    }
  }, [favorites]);

  useEffect(() => {
    try {
      localStorage.setItem(RECENTS_KEY, JSON.stringify(recents));
    } catch {
      // Ignore quota errors
    }
  }, [recents]);

  // Debounce search input
  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQuery(searchQuery.trim()), 320);
    return () => window.clearTimeout(id);
  }, [searchQuery]);

  // Fetch global live stations via resilient multi-mirror directory service (Web + APK/WebView)
  useEffect(() => {
    let cancelled = false;
    const loadDirectory = async () => {
      setDirectoryLoading(true);
      setDirectoryError(null);
      try {
        const result = await searchGlobalStations(
          {
            name: debouncedQuery,
            countrycode: selectedCountry,
            tag: selectedGenre,
            limit: 24,
          },
          { forceRefresh: directoryRetry > 0 }
        );
        if (!cancelled) {
          setDirectoryStations(result.stations);
        }
      } catch {
        if (!cancelled) {
          setDirectoryError('Sem conexão com o diretório global no momento.');
        }
      } finally {
        if (!cancelled) setDirectoryLoading(false);
      }
    };

    void loadDirectory();
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, selectedCountry, selectedGenre, directoryRetry]);

  // Poll ICY Now Playing metadata for current playing station
  useEffect(() => {
    if (!currentStation || !audio.isPlaying) return;
    let cancelled = false;

    const fetchNowPlaying = async () => {
      try {
        const res = await fetch(`/api/now-playing?url=${encodeURIComponent(currentStation.streamUrl)}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { title?: string };
        const cleanTitle = (data.title || '').trim();
        if (!cancelled && cleanTitle) {
          setTrackTitle(cleanTitle);
          setTrackHistory((prev) => {
            if (prev[0]?.title === cleanTitle && prev[0]?.stationId === currentStation.id) {
              return prev;
            }
            return [
              {
                id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                title: cleanTitle,
                stationName: currentStation.name,
                stationId: currentStation.id,
                detectedAt: new Date().toISOString(),
              },
              ...prev.slice(0, 29),
            ];
          });
        }
      } catch {
        // Silent metadata polling failure
      }
    };

    void fetchNowPlaying();
    const id = window.setInterval(() => void fetchNowPlaying(), 20000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [currentStation, audio.isPlaying]);

  const favoriteIds = useMemo(() => new Set(favorites.map((s) => s.id)), [favorites]);

  const filteredCurated = useMemo(() => {
    const q = debouncedQuery.toLowerCase();
    return CURATED_STATIONS.filter((st) => {
      if (selectedCountry && st.countryCode !== selectedCountry) return false;
      if (selectedGenre) {
        const g = selectedGenre.toLowerCase();
        const hay = `${st.genre} ${st.tags.join(' ')}`.toLowerCase();
        const matchMap: Record<string, string[]> = {
          electronic: ['eletrônica', 'electronic', 'ambient', 'downtempo', 'house', 'techno'],
          classical: ['clássica', 'classical', 'orquestra'],
          news: ['notícias', 'news', 'jornalismo'],
          chill: ['chill', 'lo-fi', 'mellow', 'ambient'],
          mpb: ['mpb', 'bossa', 'brasil'],
          soul: ['soul', 'blues', 'jazz'],
        };
        const keywords = matchMap[g] ?? [g];
        if (!keywords.some((kw) => hay.includes(kw))) return false;
      }
      if (q) {
        const searchHay = `${st.name} ${st.country} ${st.city || ''} ${st.genre} ${st.tags.join(' ')}`.toLowerCase();
        if (!searchHay.includes(q)) return false;
      }
      return true;
    });
  }, [debouncedQuery, selectedCountry, selectedGenre]);

  const combinedQueue = useMemo(() => {
    const seen = new Set<string>();
    const list: RadioStation[] = [];
    for (const s of [...filteredCurated, ...directoryStations, ...favorites]) {
      if (!seen.has(s.id)) {
        seen.add(s.id);
        list.push(s);
      }
    }
    return list.length > 0 ? list : CURATED_STATIONS;
  }, [filteredCurated, directoryStations, favorites]);

  const handlePlayStation = useCallback(
    async (station: RadioStation) => {
      if (currentStation?.id === station.id && audio.isPlaying) {
        audio.pause();
        return;
      }
      if (currentStation?.id !== station.id) {
        setTrackTitle('');
      }
      setCurrentStation(station);
      setRecents((prev) => [station, ...prev.filter((s) => s.id !== station.id)].slice(0, 20));
      if (cast.castState.isConnected) {
        await cast.loadStationToCast(station);
      } else {
        await audio.playStation(station);
      }
    },
    [audio, cast, currentStation]
  );

  const handleTogglePlay = useCallback(async () => {
    if (!currentStation) return;
    if (cast.castState.isConnected) {
      cast.toggleCastPlayPause();
      return;
    }
    if (audio.isPlaying) {
      audio.pause();
    } else {
      await audio.resume(currentStation);
    }
  }, [audio, cast, currentStation]);

  const handleStepStation = useCallback(
    (direction: -1 | 1) => {
      if (!combinedQueue.length) return;
      const idx = currentStation ? combinedQueue.findIndex((s) => s.id === currentStation.id) : -1;
      const nextIdx =
        idx === -1 ? 0 : (idx + direction + combinedQueue.length) % combinedQueue.length;
      const target = combinedQueue[nextIdx];
      if (target) void handlePlayStation(target);
    },
    [combinedQueue, currentStation, handlePlayStation]
  );

  const handleToggleFavorite = useCallback((station: RadioStation) => {
    setFavorites((prev) => {
      const exists = prev.some((s) => s.id === station.id);
      if (exists) return prev.filter((s) => s.id !== station.id);
      return [station, ...prev];
    });
  }, []);

  const handleOpenCast = useCallback(async () => {
    if (cast.castState.isConnected || !cast.castState.sdkAvailable) {
      setCastModalOpen(true);
      return;
    }
    const result = await cast.startCastSession(currentStation, trackTitle);
    if (result === 'fallback') {
      setCastModalOpen(true);
    }
  }, [cast, currentStation, trackTitle]);

  // Global Space shortcut for play/pause
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        void handleTogglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay]);

  const navigate = (view: AppView) => {
    setActiveView(view);
    setMobileMenuOpen(false);
  };

  const navItems: Array<{ id: AppView; label: string; icon: typeof Compass; count?: number }> = [
    { id: 'explore', label: 'Explorar', icon: Compass },
    { id: 'favorites', label: 'Favoritas', icon: Heart, count: favorites.length },
    { id: 'recent', label: 'Recentes', icon: Clock },
    { id: 'equalizer', label: 'Equalizador', icon: SlidersHorizontal },
    { id: 'transcription', label: 'Transcrição', icon: Mic },
  ];

  const heroStation = currentStation || CURATED_STATIONS[0];
  const heroIsCurrent = Boolean(heroStation && currentStation?.id === heroStation.id);
  const heroFav = Boolean(heroStation && favoriteIds.has(heroStation.id));

  return (
    <div className="min-h-screen bg-[#0E0F12] text-[#F2F3F5] flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/65 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 lg:z-20 h-screen w-[248px] shrink-0 bg-[#111317] border-r border-white/[0.07] flex flex-col transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Wordmark */}
        <div className="h-16 px-6 flex items-center justify-between border-b border-white/[0.06] shrink-0">
          <button
            type="button"
            onClick={() => navigate('explore')}
            className="font-display text-xl font-bold tracking-tight text-[#F2F3F5] whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2.5"
          >
            <span className="w-8 h-8 rounded-lg overflow-hidden shrink-0 ring-1 ring-white/10 bg-[#111317] flex items-center justify-center">
              <img
                src={appIcon}
                alt="Onda Global"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover scale-[1.12]"
              />
            </span>
            Onda Global
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Fechar menu"
            className="lg:hidden p-1.5 text-[#989FA9] hover:text-[#F2F3F5] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nav Links */}
        <nav className="px-3 py-4 space-y-1" aria-label="Navegação principal">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#1C1F26] text-[#F2F3F5]'
                    : 'text-[#989FA9] hover:text-[#F2F3F5] hover:bg-white/[0.04]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#E5A93C]' : ''}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className="font-mono text-xs text-[#6C737F] tabular-nums">{item.count}</span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Pinned Favorites Quick Access */}
        <div className="mt-2 pt-4 px-4 border-t border-white/[0.06] flex-1 overflow-y-auto pb-24">
          <div className="flex items-center justify-between mb-3 px-2">
            <span className="text-xs font-medium text-[#6C737F]">Acesso rápido</span>
          </div>
          {favorites.length === 0 ? (
            <p className="text-xs text-[#6C737F] px-2 leading-relaxed">
              Favorite estações para acessá-las rapidamente por aqui.
            </p>
          ) : (
            <ul className="space-y-1">
              {favorites.slice(0, 8).map((st) => {
                const active = currentStation?.id === st.id;
                return (
                  <li key={st.id}>
                    <button
                      type="button"
                      onClick={() => void handlePlayStation(st)}
                      className={`w-full flex items-center gap-2.5 px-2 py-2 rounded-md text-left transition-colors cursor-pointer ${
                        active ? 'bg-white/[0.06] text-[#E5A93C]' : 'text-[#C8CDD6] hover:bg-white/[0.04]'
                      }`}
                    >
                      <span className="font-mono text-[10px] text-[#6C737F] w-5 shrink-0">
                        {st.countryCode || 'GL'}
                      </span>
                      <span className="text-xs font-medium truncate flex-1">{st.name}</span>
                      {active && audio.isPlaying && (
                        <Pause className="w-3 h-3 shrink-0 fill-current" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col pb-[88px]">
        {/* Top Bar (3-zone contract: Title / Search / Chromecast CTA) */}
        <header className="sticky top-0 z-30 h-16 bg-[#0E0F12]/90 backdrop-blur-md border-b border-white/[0.07] px-4 sm:px-8 flex items-center justify-between gap-4 sm:gap-8">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu"
              className="lg:hidden p-2 -ml-2 rounded-md text-[#C8CDD6] hover:bg-white/[0.06] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-display font-semibold text-base text-[#F2F3F5] whitespace-nowrap">
              {VIEW_LABELS[activeView]}
            </span>
          </div>

          <div className="flex-1 max-w-md relative">
            <Search className="w-4 h-4 text-[#6C737F] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (activeView !== 'explore') setActiveView('explore');
              }}
              placeholder="Buscar rádios por nome, país ou gênero..."
              className="w-full h-9 pl-10 pr-8 rounded-lg bg-[#15171C] border border-white/[0.08] focus:border-[#E5A93C]/60 focus:outline-none text-sm text-[#F2F3F5] placeholder:text-[#6C737F] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6C737F] hover:text-[#F2F3F5] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleOpenCast()}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              cast.castState.isConnected
                ? 'bg-[#E5A93C] text-[#0E0F12]'
                : 'bg-[#1C1F26] hover:bg-[#22262E] text-[#F2F3F5] border border-white/[0.08]'
            }`}
          >
            <Cast className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {cast.castState.isConnected ? 'Conectado' : 'Chromecast'}
            </span>
          </button>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-10">
          {audio.streamError && (
            <div className="flex items-center gap-2.5 px-4 py-3 rounded-lg bg-[#2A1919] border border-red-400/20 text-xs text-red-200">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
              <span>{audio.streamError}</span>
            </div>
          )}

          {activeView === 'explore' && (
            <>
              {/* Hero Spotlight */}
              {heroStation && (
                <section className="relative rounded-2xl overflow-hidden bg-[#15171C] border border-white/[0.08] min-h-[260px] sm:min-h-[300px] flex flex-col justify-between">
                  <img
                    src={heroStation.artwork || STUDIO_ARTWORK.hero}
                    alt={heroStation.name}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-55"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#0E0F12]/95 via-[#0E0F12]/75 to-[#0E0F12]/35" />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0E0F12]/90 via-transparent to-transparent" />

                  <div className="relative z-10 p-6 sm:p-8 max-w-2xl space-y-4">
                    <div className="flex items-center gap-2 text-xs text-[#C8CDD6]">
                      <span>{heroStation.country}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{heroStation.genre}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {heroStation.codec} {heroStation.bitrate} kbps
                      </span>
                    </div>

                    <h1 className="text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-[#F2F3F5] [text-wrap:balance]">
                      {heroStation.name}
                    </h1>

                    <p className="text-sm text-[#C8CDD6] max-w-xl leading-relaxed">
                      {trackTitle
                        ? `Tocando agora: ${trackTitle}`
                        : heroStation.description ||
                          'Transmissão ao vivo de alta fidelidade com equalizador de 10 bandas e transcrição em tempo real.'}
                    </p>

                    <div className="flex items-center gap-3 pt-1 flex-wrap">
                      <button
                        type="button"
                        onClick={() => void handlePlayStation(heroStation)}
                        className="inline-flex items-center gap-2.5 px-6 py-2.5 rounded-lg bg-[#E5A93C] hover:bg-[#F3C15D] text-[#0E0F12] text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {heroIsCurrent && audio.isBuffering ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : heroIsCurrent && audio.isPlaying ? (
                          <Pause className="w-4 h-4 fill-current" />
                        ) : (
                          <Play className="w-4 h-4 fill-current" />
                        )}
                        {heroIsCurrent && audio.isPlaying ? 'Pausar transmissão' : 'Ouvir agora'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleFavorite(heroStation)}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-[#F2F3F5] text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Heart
                          className={`w-4 h-4 ${heroFav ? 'fill-[#E5A93C] text-[#E5A93C]' : ''}`}
                        />
                        {heroFav ? 'Favorita' : 'Favoritar'}
                      </button>

                      <button
                        type="button"
                        onClick={() => navigate('transcription')}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-transparent hover:bg-white/[0.08] text-[#C8CDD6] text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Mic className="w-4 h-4 text-[#E5A93C]" />
                        Ver transcrição
                      </button>
                    </div>
                  </div>

                  {/* Subtle bottom real-time spectrum strip */}
                  <div className="relative z-10 px-6 sm:px-8 pb-3 opacity-80">
                    <SpectrumVisualizer
                      analyserRef={audio.analyserRef}
                      isPlaying={audio.isPlaying}
                      height={42}
                      barCount={64}
                      showPeakHold={false}
                    />
                  </div>
                </section>
              )}

              {/* Filters Toolbar */}
              <section className="space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {GENRES.map((genre) => {
                      const active = selectedGenre === genre.id;
                      return (
                        <button
                          key={genre.id || 'all'}
                          type="button"
                          onClick={() => setSelectedGenre(genre.id)}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? 'bg-[#E5A93C] text-[#0E0F12]'
                              : 'bg-[#15171C] text-[#C8CDD6] hover:bg-[#1C1F26] border border-white/[0.06]'
                          }`}
                        >
                          {genre.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <label htmlFor="country-filter" className="text-xs text-[#989FA9] whitespace-nowrap">
                      País:
                    </label>
                    <select
                      id="country-filter"
                      value={selectedCountry}
                      onChange={(e) => setSelectedCountry(e.target.value)}
                      className="h-9 px-3 rounded-lg bg-[#15171C] border border-white/[0.08] text-xs text-[#F2F3F5] focus:border-[#E5A93C]/60 focus:outline-none cursor-pointer"
                    >
                      {COUNTRIES.map((c) => (
                        <option key={c.code || 'all'} value={c.code} className="bg-[#15171C]">
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>

              {/* Curated World Highlights */}
              {filteredCurated.length > 0 && (
                <section className="space-y-4">
                  <div className="flex items-baseline justify-between gap-4">
                    <h2 className="text-xl font-semibold text-[#F2F3F5]">
                      Destaques do mundo
                    </h2>
                    <span className="text-xs text-[#989FA9] font-mono tabular-nums">
                      {filteredCurated.length} estações
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                    {filteredCurated.map((station) => (
                      <StationCard
                        key={station.id}
                        station={station}
                        isCurrent={currentStation?.id === station.id}
                        isPlaying={audio.isPlaying}
                        isBuffering={audio.isBuffering}
                        isFavorite={favoriteIds.has(station.id)}
                        onPlay={(st) => void handlePlayStation(st)}
                        onToggleFavorite={handleToggleFavorite}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Live Global Directory Table */}
              <section className="space-y-4">
                <div className="flex items-baseline justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-semibold text-[#F2F3F5]">
                      Diretório global ao vivo
                    </h2>
                    <p className="text-xs text-[#989FA9] mt-0.5">
                      Mais ouvidas mundialmente em transmissão HTTPS direta.
                    </p>
                  </div>
                  {directoryLoading && (
                    <Loader2 className="w-4 h-4 animate-spin text-[#E5A93C] shrink-0" />
                  )}
                </div>

                {directoryError ? (
                  <div className="rounded-xl bg-[#15171C] border border-white/[0.08] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <p className="text-sm text-[#989FA9]">
                      {directoryError} As estações em destaque acima continuam disponíveis.
                    </p>
                    <button
                      type="button"
                      onClick={() => setDirectoryRetry((n) => n + 1)}
                      className="px-4 py-2 rounded-lg bg-[#E5A93C] hover:bg-[#F3C15D] text-[#0E0F12] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Tentar novamente
                    </button>
                  </div>
                ) : directoryLoading && directoryStations.length === 0 ? (
                  <div className="rounded-xl bg-[#15171C] border border-white/[0.08] divide-y divide-white/[0.05]">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="px-4 py-3.5 flex items-center gap-4 animate-pulse">
                        <div className="w-10 h-10 rounded-md bg-white/[0.06]" />
                        <div className="flex-1 space-y-2">
                          <div className="h-3.5 w-48 rounded bg-white/[0.06]" />
                          <div className="h-3 w-32 rounded bg-white/[0.04]" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : directoryStations.length === 0 ? (
                  <div className="rounded-xl bg-[#15171C] border border-white/[0.08] p-8 text-center">
                    <p className="text-sm text-[#989FA9]">
                      Nenhuma estação encontrada para os filtros atuais.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedCountry('');
                        setSelectedGenre('');
                      }}
                      className="mt-3 px-4 py-2 rounded-lg bg-[#1C1F26] hover:bg-[#22262E] text-xs font-medium text-[#F2F3F5] border border-white/[0.08] cursor-pointer"
                    >
                      Limpar filtros
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl bg-[#15171C] border border-white/[0.08] overflow-hidden">
                    <div className="divide-y divide-white/[0.06]">
                      {directoryStations.map((st) => {
                        const active = currentStation?.id === st.id;
                        const fav = favoriteIds.has(st.id);
                        return (
                          <div
                            key={st.id}
                            className={`px-4 py-3 flex items-center gap-3 sm:gap-4 transition-colors ${
                              active ? 'bg-[#1C1F26]' : 'hover:bg-white/[0.03]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => void handlePlayStation(st)}
                              aria-label={`${active && audio.isPlaying ? 'Pausar' : 'Reproduzir'} ${st.name}`}
                              className="relative shrink-0 cursor-pointer group"
                            >
                              <StationArtwork station={st} size="sm" />
                              <span
                                className={`absolute inset-0 rounded-md bg-black/55 flex items-center justify-center transition-opacity ${
                                  active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                                }`}
                              >
                                {active && audio.isBuffering ? (
                                  <Loader2 className="w-4 h-4 text-[#E5A93C] animate-spin" />
                                ) : active && audio.isPlaying ? (
                                  <Pause className="w-4 h-4 text-[#E5A93C] fill-current" />
                                ) : (
                                  <Play className="w-4 h-4 text-[#F2F3F5] fill-current ml-0.5" />
                                )}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => void handlePlayStation(st)}
                              className="flex-1 min-w-0 text-left cursor-pointer"
                            >
                              <p
                                className={`text-sm font-medium truncate ${
                                  active ? 'text-[#E5A93C]' : 'text-[#F2F3F5]'
                                }`}
                              >
                                {st.name}
                              </p>
                              <div className="flex items-center gap-1.5 text-xs text-[#989FA9] truncate mt-0.5">
                                <span className="truncate">{st.country}</span>
                                <span aria-hidden="true">·</span>
                                <span className="truncate capitalize">{st.genre}</span>
                              </div>
                            </button>

                            <span className="hidden md:inline-block font-mono text-xs text-[#6C737F] tabular-nums shrink-0">
                              {st.codec} · {st.bitrate}k
                            </span>

                            <button
                              type="button"
                              onClick={() => handleToggleFavorite(st)}
                              aria-label={fav ? `Remover ${st.name} dos favoritos` : `Favoritar ${st.name}`}
                              className={`p-2 rounded-md shrink-0 transition-colors cursor-pointer ${
                                fav
                                  ? 'text-[#E5A93C] hover:bg-[#E5A93C]/10'
                                  : 'text-[#6C737F] hover:text-[#F2F3F5] hover:bg-white/[0.06]'
                              }`}
                            >
                              <Heart className={`w-4 h-4 ${fav ? 'fill-current' : ''}`} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            </>
          )}

          {activeView === 'favorites' && (
            <section className="space-y-6">
              <div>
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F2F3F5]">
                  Suas estações favoritas
                </h1>
                <p className="text-sm text-[#989FA9] mt-1">
                  Salvas localmente neste navegador para acesso rápido a qualquer momento.
                </p>
              </div>

              {favorites.length === 0 ? (
                <div className="rounded-xl bg-[#15171C] border border-white/[0.08] py-16 px-6 text-center space-y-3">
                  <Heart className="w-8 h-8 text-[#6C737F] mx-auto" />
                  <h2 className="text-base font-medium text-[#F2F3F5]">
                    Nenhuma rádio favoritada ainda
                  </h2>
                  <p className="text-sm text-[#989FA9] max-w-sm mx-auto">
                    Toque no coração em qualquer estação ao explorar para salvá-la aqui.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('explore')}
                    className="mt-2 px-5 py-2.5 rounded-lg bg-[#E5A93C] hover:bg-[#F3C15D] text-[#0E0F12] text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Explorar rádios
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                  {favorites.map((st) => (
                    <StationCard
                      key={st.id}
                      station={st}
                      isCurrent={currentStation?.id === st.id}
                      isPlaying={audio.isPlaying}
                      isBuffering={audio.isBuffering}
                      isFavorite={true}
                      onPlay={(station) => void handlePlayStation(station)}
                      onToggleFavorite={handleToggleFavorite}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {activeView === 'recent' && (
            <section className="space-y-6">
              <div>
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F2F3F5]">
                  Ouvidas recentemente
                </h1>
                <p className="text-sm text-[#989FA9] mt-1">
                  Retome rapidamente as últimas rádios que você sintonizou.
                </p>
              </div>

              {recents.length === 0 ? (
                <div className="rounded-xl bg-[#15171C] border border-white/[0.08] py-16 px-6 text-center space-y-3">
                  <Clock className="w-8 h-8 text-[#6C737F] mx-auto" />
                  <h2 className="text-base font-medium text-[#F2F3F5]">
                    Seu histórico está vazio
                  </h2>
                  <p className="text-sm text-[#989FA9]">
                    Comece a ouvir qualquer rádio para registrar aqui.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                  {recents.map((st) => (
                    <StationCard
                      key={st.id}
                      station={st}
                      isCurrent={currentStation?.id === st.id}
                      isPlaying={audio.isPlaying}
                      isBuffering={audio.isBuffering}
                      isFavorite={favoriteIds.has(st.id)}
                      onPlay={(station) => void handlePlayStation(station)}
                      onToggleFavorite={handleToggleFavorite}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {activeView === 'equalizer' && (
            <EqualizerPanel
              analyserRef={audio.analyserRef}
              isPlaying={audio.isPlaying}
              eqActiveOnStream={audio.eqActiveOnStream}
              eq={audio.eq}
              onSetBandGain={audio.setBandGain}
              onSetPreamp={audio.setPreamp}
              onSetBassBoost={audio.setBassBoost}
              onToggleEnabled={audio.toggleEqEnabled}
              onApplyPreset={audio.applyPreset}
              onReset={audio.resetEq}
            />
          )}

          {activeView === 'transcription' && (
            <TranscriptionPanel
              station={currentStation}
              isPlaying={audio.isPlaying}
              trackTitle={trackTitle}
              trackHistory={trackHistory}
              autoEnabled={transcription.autoEnabled}
              isCapturing={transcription.isCapturing}
              entries={transcription.entries}
              error={transcription.error}
              onToggleAuto={transcription.toggleAuto}
              onCaptureOnce={() => void transcription.captureOnce()}
              onClear={transcription.clearEntries}
            />
          )}
        </main>
      </div>

      {/* Persistent Bottom Player Dock */}
      <PlayerBar
        station={currentStation}
        trackTitle={trackTitle}
        isPlaying={cast.castState.isConnected ? cast.castState.isRemotePlaying : audio.isPlaying}
        isBuffering={audio.isBuffering}
        isFavorite={Boolean(currentStation && favoriteIds.has(currentStation.id))}
        volume={cast.castState.isConnected ? cast.castState.volume : audio.volume}
        isMuted={cast.castState.isConnected ? cast.castState.isMuted : audio.isMuted}
        eqEnabled={audio.eq.enabled}
        transcriptActive={transcription.autoEnabled}
        activeView={activeView}
        castState={cast.castState}
        analyserRef={audio.analyserRef}
        onTogglePlay={() => void handleTogglePlay()}
        onPrev={() => handleStepStation(-1)}
        onNext={() => handleStepStation(1)}
        onToggleFavorite={() => currentStation && handleToggleFavorite(currentStation)}
        onVolumeChange={(v) => {
          if (cast.castState.isConnected) cast.setCastVolume(v);
          else audio.setVolume(v);
        }}
        onToggleMute={audio.toggleMute}
        onNavigateView={navigate}
        onOpenCast={() => void handleOpenCast()}
      />

      {/* Chromecast Control / Status Modal */}
      <ChromecastModal
        open={castModalOpen}
        onClose={() => setCastModalOpen(false)}
        castState={cast.castState}
        currentStation={currentStation}
        trackTitle={trackTitle}
        onStartCast={() => void cast.startCastSession(currentStation, trackTitle)}
        onStopCast={cast.stopCastSession}
        onToggleCastPlay={cast.toggleCastPlayPause}
        onCastVolumeChange={cast.setCastVolume}
      />
    </div>
  );
}
