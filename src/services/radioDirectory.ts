import type { RadioStation } from '../types/radio';

// Verified working Radio Browser HTTPS mirrors with Access-Control-Allow-Origin: *
const RADIO_BROWSER_MIRRORS = [
  'https://all.api.radio-browser.info',
  'https://de1.api.radio-browser.info',
  'https://de2.api.radio-browser.info',
  'https://at1.api.radio-browser.info',
  'https://fi1.api.radio-browser.info',
];

const LAST_MIRROR_KEY = 'onda_global_rb_mirror_v1';
const DIR_CACHE_KEY = 'onda_global_dir_cache_v1';
const CACHE_TTL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 6000;

const memCache = new Map<string, { timestamp: number; stations: RadioStation[] }>();
let backendStatus: 'unknown' | 'available' | 'unavailable' = 'unknown';

interface DirectoryQuery {
  name?: string;
  countrycode?: string;
  tag?: string;
  limit?: number;
}

function getOrderedMirrors(): string[] {
  try {
    const saved = localStorage.getItem(LAST_MIRROR_KEY);
    if (saved && RADIO_BROWSER_MIRRORS.includes(saved)) {
      return [saved, ...RADIO_BROWSER_MIRRORS.filter((m) => m !== saved)];
    }
  } catch {
    // Ignore storage errors
  }
  return [...RADIO_BROWSER_MIRRORS];
}

function saveWorkingMirror(mirror: string): void {
  try {
    localStorage.setItem(LAST_MIRROR_KEY, mirror);
  } catch {
    // Ignore storage errors
  }
}

function readLocalFallbackCache(): RadioStation[] {
  try {
    const raw = localStorage.getItem(DIR_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalFallbackCache(stations: RadioStation[]): void {
  if (stations.length === 0) return;
  try {
    localStorage.setItem(DIR_CACHE_KEY, JSON.stringify(stations.slice(0, 24)));
  } catch {
    // Ignore quota errors
  }
}

function normalizeStations(raw: unknown): RadioStation[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .filter((s) => {
      const url = typeof s.url_resolved === 'string' ? s.url_resolved : '';
      const codec = typeof s.codec === 'string' ? s.codec.toUpperCase() : '';
      const hls = Number(s.hls) === 1;
      return (
        url.startsWith('https://') &&
        !hls &&
        (codec.includes('MP3') || codec.includes('AAC') || codec.includes('OGG') || codec === '')
      );
    })
    .map((s) => ({
      id: `rb_${String(s.stationuuid || '')}`,
      name: String(s.name || 'Estação sem nome').trim().slice(0, 80),
      streamUrl: String(s.url_resolved || '').trim(),
      country: String(s.country || 'Internacional').trim().slice(0, 50),
      countryCode: String(s.countrycode || 'XX').trim().toUpperCase().slice(0, 2),
      language: String(s.language || '').trim().slice(0, 40),
      genre: String(s.tags || '').split(',')[0]?.trim().slice(0, 32) || 'Variedades',
      tags: String(s.tags || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 4),
      bitrate: Number(s.bitrate) || 128,
      codec: String(s.codec || 'MP3').toUpperCase().slice(0, 8),
      favicon:
        typeof s.favicon === 'string' && s.favicon.startsWith('https://') ? s.favicon : '',
      votes: Number(s.votes) || 0,
      clicks: Number(s.clickcount) || 0,
      homepage:
        typeof s.homepage === 'string' && s.homepage.startsWith('https://') ? s.homepage : '',
      source: 'directory' as const,
    }));
}

async function fetchJsonWithTimeout(url: string, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'GET',
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

async function queryRadioBrowserDirect(params: URLSearchParams): Promise<RadioStation[]> {
  const mirrors = getOrderedMirrors();
  let lastError: unknown = null;

  for (const mirror of mirrors) {
    try {
      const url = `${mirror}/json/stations/search?${params.toString()}`;
      const res = await fetchJsonWithTimeout(url);
      if (!res.ok) {
        lastError = new Error(`HTTP ${res.status}`);
        continue;
      }
      const data = await res.json();
      const stations = normalizeStations(data);
      saveWorkingMirror(mirror);
      return stations;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Nenhum servidor do diretório respondeu.');
}

function isStandaloneProtocol(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.location.protocol;
  return proto === 'file:' || proto === 'capacitor:' || proto === 'ionic:';
}

function buildSearchParams(query: DirectoryQuery, includeTag = true): URLSearchParams {
  const params = new URLSearchParams({
    hidebroken: 'true',
    is_https: 'true',
    limit: String(query.limit ?? 24),
    order: 'clickcount',
    reverse: 'true',
  });
  const cleanName = (query.name || '').trim();
  if (cleanName) params.set('name', cleanName);
  if (query.countrycode) params.set('countrycode', query.countrycode.trim().toUpperCase());
  if (includeTag && query.tag) params.set('tag', query.tag.trim().toLowerCase());
  return params;
}

export interface DirectoryResult {
  stations: RadioStation[];
  fromCache: boolean;
}

export async function searchGlobalStations(
  query: DirectoryQuery,
  options?: { forceRefresh?: boolean }
): Promise<DirectoryResult> {
  const params = buildSearchParams(query, true);
  const cacheKey = params.toString();

  if (!options?.forceRefresh) {
    const cached = memCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return { stations: cached.stations, fromCache: true };
    }
  }

  const isDefaultQuery = !query.name && !query.countrycode && !query.tag;

  // Try backend /api/stations only once when not running inside a standalone APK/WebView
  if (!isStandaloneProtocol() && backendStatus !== 'unavailable') {
    try {
      const apiParams = new URLSearchParams({ limit: String(query.limit ?? 24), order: 'clickcount' });
      if (query.name?.trim()) apiParams.set('name', query.name.trim());
      if (query.countrycode) apiParams.set('countrycode', query.countrycode);
      if (query.tag) apiParams.set('tag', query.tag);

      const res = await fetchJsonWithTimeout(`/api/stations?${apiParams.toString()}`, 4500);
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && ct.includes('application/json')) {
        const payload = (await res.json()) as { stations?: RadioStation[] };
        backendStatus = 'available';
        const stations = Array.isArray(payload.stations) ? payload.stations : [];
        memCache.set(cacheKey, { timestamp: Date.now(), stations });
        if (isDefaultQuery) writeLocalFallbackCache(stations);
        return { stations, fromCache: false };
      }
      // Static APK/WebView (404 or index.html returned): remember and skip proxy on future calls
      if (res.status === 404 || ct.includes('text/html')) {
        backendStatus = 'unavailable';
      }
    } catch {
      backendStatus = 'unavailable';
    }
  }

  // Direct multi-mirror Radio Browser HTTPS query (works seamlessly in Web & APK/WebView)
  try {
    let stations = await queryRadioBrowserDirect(params);

    // If user combined name + tag and got zero hits, retry searching by name cleanly
    if (stations.length === 0 && query.name?.trim() && query.tag) {
      stations = await queryRadioBrowserDirect(buildSearchParams(query, false));
    }

    memCache.set(cacheKey, { timestamp: Date.now(), stations });
    if (isDefaultQuery) writeLocalFallbackCache(stations);
    return { stations, fromCache: false };
  } catch (err) {
    // Graceful offline cache fallback for default directory view
    if (isDefaultQuery) {
      const fallback = readLocalFallbackCache();
      if (fallback.length > 0) {
        return { stations: fallback, fromCache: true };
      }
    }
    throw err;
  }
}
