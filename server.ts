import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import fs from 'node:fs';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.use(express.json({ limit: '6mb' }));

// Shared Gemini Audio Client (v1beta required for gemini-3.5-transcribe)
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Verified working Radio Browser HTTPS mirrors
const RADIO_BROWSER_MIRRORS = [
  'https://all.api.radio-browser.info',
  'https://de1.api.radio-browser.info',
  'https://de2.api.radio-browser.info',
  'https://at1.api.radio-browser.info',
  'https://fi1.api.radio-browser.info',
];

const stationCache = new Map<string, { timestamp: number; data: unknown }>();
const CACHE_TTL_MS = 5 * 60 * 1000;
const STREAM_USER_AGENT = 'OndaGlobal/1.0 (+https://ondaglobal.app)';

const ALLOWED_AUDIO_MIME_PREFIXES = ['audio/', 'application/ogg', 'application/octet-stream'];
const ALLOWED_UPLOAD_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/aac',
  'audio/ogg',
  'audio/webm',
  'audio/mp4',
  'audio/wav',
  'audio/x-wav',
  'audio/flac',
]);

function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA
    if (normalized.startsWith('fe80:')) return true; // Link-local
    if (normalized.startsWith('ff')) return true; // Multicast
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice(7);
      if (net.isIPv4(mapped)) return isPrivateOrReservedIp(mapped);
    }
    return false;
  }
  return true;
}

async function validateExternalUrl(rawUrl: string): Promise<URL> {
  if (typeof rawUrl !== 'string' || rawUrl.length > 2048) {
    throw new Error('URL inválida.');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Formato de URL inválido.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Apenas endereços HTTP ou HTTPS são permitidos.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs com credenciais embutidas não são permitidas.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error('Endereço de destino não permitido.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Endereço IP privado não permitido.');
    }
    return parsed;
  }

  const resolved = await dns.lookup(host, { all: true, verbatim: true });
  if (!resolved.length) {
    throw new Error('Não foi possível resolver o host da rádio.');
  }
  for (const entry of resolved) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new Error('Endereço de destino bloqueado por segurança.');
    }
  }
  return parsed;
}

async function fetchWithSafeRedirects(
  initialUrl: string,
  headers: Record<string, string>,
  signal: AbortSignal,
  maxRedirects = 5
): Promise<{ response: globalThis.Response; finalUrl: string }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const validated = await validateExternalUrl(currentUrl);
    const response = await fetch(validated.toString(), {
      method: 'GET',
      headers,
      redirect: 'manual',
      signal,
    });

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error('Redirecionamento inválido recebido da estação.');
      }
      // Consume body to release socket before following redirect
      await response.body?.cancel().catch(() => {});
      currentUrl = new URL(location, validated).toString();
      continue;
    }

    return { response, finalUrl: validated.toString() };
  }

  throw new Error('Muitos redirecionamentos na estação de rádio.');
}

function parseIcyTitle(rawMeta: string): string {
  const match = rawMeta.match(/StreamTitle='([^']*)'/i);
  if (!match || !match[1]) return '';
  return match[1].replace(/\u0000/g, '').trim().slice(0, 240);
}

function detectAudioMimeFromContentType(contentType: string, urlStr: string): string {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('aac') || urlStr.toLowerCase().includes('.aac')) return 'audio/aac';
  if (ct.includes('ogg') || urlStr.toLowerCase().includes('.ogg')) return 'audio/ogg';
  if (ct.includes('flac')) return 'audio/flac';
  if (ct.includes('webm')) return 'audio/webm';
  return 'audio/mp3';
}

function sanitizeQueryString(val: unknown, maxLen = 80): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen).replace(/[^\p{L}\p{N}\s\-_.]/gu, '');
}

// Track active proxy streams to prevent socket buildup
let activeProxyStreams = 0;
const MAX_CONCURRENT_PROXY_STREAMS = 12;

// -----------------------------------------------------------------------------
// API: Health Check
// -----------------------------------------------------------------------------
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, geminiConfigured: Boolean(process.env.GEMINI_API_KEY) });
});

// -----------------------------------------------------------------------------
// API: Search / List Global Stations via Radio Browser
// -----------------------------------------------------------------------------
app.get('/api/stations', async (req: Request, res: Response) => {
  const name = sanitizeQueryString(req.query.name, 60);
  const tag = sanitizeQueryString(req.query.tag, 40).toLowerCase();
  const countrycode = sanitizeQueryString(req.query.countrycode, 4).toUpperCase();
  const limitRaw = Number(req.query.limit);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 6), 60) : 36;
  const orderParam = typeof req.query.order === 'string' && req.query.order === 'votes' ? 'votes' : 'clickcount';

  const params = new URLSearchParams({
    hidebroken: 'true',
    is_https: 'true',
    limit: String(limit),
    order: orderParam,
    reverse: 'true',
  });
  if (name) params.set('name', name);
  if (tag) params.set('tag', tag);
  if (countrycode) params.set('countrycode', countrycode);

  const cacheKey = params.toString();
  const cached = stationCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    res.json({ stations: cached.data, source: 'cache' });
    return;
  }

  let lastError: string | null = null;
  for (const mirror of RADIO_BROWSER_MIRRORS) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    try {
      const apiUrl = `${mirror}/json/stations/search?${params.toString()}`;
      const response = await fetch(apiUrl, {
        headers: { 'User-Agent': STREAM_USER_AGENT, Accept: 'application/json' },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!response.ok) {
        lastError = `Status ${response.status}`;
        continue;
      }
      const raw = (await response.json()) as Array<Record<string, unknown>>;
      if (!Array.isArray(raw)) continue;

      const stations = raw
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
          source: 'directory',
        }));

      stationCache.set(cacheKey, { timestamp: Date.now(), data: stations });
      res.json({ stations, source: 'radio-browser' });
      return;
    } catch (err) {
      clearTimeout(timeout);
      lastError = err instanceof Error ? err.message : 'Erro desconhecido';
    }
  }

  res.status(502).json({
    error: 'Diretório global temporariamente indisponível.',
    detail: lastError,
    stations: [],
  });
});

// -----------------------------------------------------------------------------
// API: Safe CORS-enabled Audio Stream Proxy (for Web Audio EQ & AnalyserNode)
// -----------------------------------------------------------------------------
app.get('/api/stream', async (req: Request, res: Response) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
  if (!rawUrl) {
    res.status(400).json({ error: 'Parâmetro url ausente.' });
    return;
  }

  if (activeProxyStreams >= MAX_CONCURRENT_PROXY_STREAMS) {
    res.status(429).json({ error: 'Limite de conexões de áudio simultâneas atingido.' });
    return;
  }

  const abortController = new AbortController();
  const connectTimeout = setTimeout(() => abortController.abort(), 12000);

  let streamActive = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  try {
    const { response } = await fetchWithSafeRedirects(
      rawUrl,
      {
        'User-Agent': STREAM_USER_AGENT,
        Accept: 'audio/*, */*;q=0.5',
        'Icy-MetaData': '0',
      },
      abortController.signal
    );
    clearTimeout(connectTimeout);

    if (!response.ok || !response.body) {
      res.status(502).json({ error: `Estação indisponível (HTTP ${response.status}).` });
      return;
    }

    const contentType = (response.headers.get('content-type') || 'audio/mpeg').toLowerCase();
    const isAllowedAudio = ALLOWED_AUDIO_MIME_PREFIXES.some((prefix) =>
      contentType.startsWith(prefix)
    );
    if (!isAllowedAudio) {
      await response.body.cancel().catch(() => {});
      res.status(415).json({ error: 'O endereço informado não retorna um stream de áudio válido.' });
      return;
    }

    streamActive = true;
    activeProxyStreams += 1;

    res.setHeader('Content-Type', contentType.startsWith('audio/') ? contentType : 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Accel-Buffering', 'no');
    const origin = req.headers.origin;
    const expectedHost = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
    if (origin && expectedHost) {
      try {
        if (new URL(origin).host === expectedHost) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Vary', 'Origin');
        }
      } catch {
        // Ignore malformed Origin header
      }
    }
    res.flushHeaders();

    const reader = response.body.getReader();
    while (!abortController.signal.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value && !res.destroyed) {
        const canContinue = res.write(Buffer.from(value));
        if (!canContinue) {
          await new Promise<void>((resolve) => {
            res.once('drain', resolve);
            abortController.signal.addEventListener('abort', () => resolve(), { once: true });
          });
        }
      }
    }
    reader.cancel().catch(() => {});
    if (!res.writableEnded) res.end();
  } catch (err) {
    clearTimeout(connectTimeout);
    if (!res.headersSent) {
      const message = err instanceof Error ? err.message : 'Falha ao conectar ao stream.';
      res.status(502).json({ error: message });
    } else if (!res.writableEnded) {
      res.end();
    }
  } finally {
    if (streamActive) {
      activeProxyStreams = Math.max(0, activeProxyStreams - 1);
    }
  }
});

// -----------------------------------------------------------------------------
// API: Live Now-Playing ICY Metadata Reader
// -----------------------------------------------------------------------------
app.get('/api/now-playing', async (req: Request, res: Response) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
  if (!rawUrl) {
    res.status(400).json({ error: 'Parâmetro url ausente.' });
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    const { response } = await fetchWithSafeRedirects(
      rawUrl,
      {
        'User-Agent': STREAM_USER_AGENT,
        'Icy-MetaData': '1',
      },
      controller.signal
    );

    if (!response.ok || !response.body) {
      clearTimeout(timeout);
      res.json({ title: '', stationName: '', bitrate: null });
      return;
    }

    const metaintHeader = response.headers.get('icy-metaint');
    const icyName = (response.headers.get('icy-name') || '').trim().slice(0, 120);
    const icyBr = response.headers.get('icy-br');
    const metaint = metaintHeader ? Number(metaintHeader) : 0;

    if (!Number.isFinite(metaint) || metaint <= 0 || metaint > 262144) {
      await response.body.cancel().catch(() => {});
      clearTimeout(timeout);
      res.json({ title: '', stationName: icyName, bitrate: icyBr ? Number(icyBr) : null });
      return;
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    const targetBytes = metaint + 512;

    while (totalBytes < targetBytes && !controller.signal.aborted) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      totalBytes += value.byteLength;
      if (totalBytes >= metaint + 1) {
        const buffer = Buffer.concat(chunks.map((c) => Buffer.from(c)));
        const metaLengthByte = buffer[metaint] ?? 0;
        const metaLength = metaLengthByte * 16;
        if (metaLength === 0) {
          break;
        }
        if (buffer.length >= metaint + 1 + metaLength) {
          const metaStr = buffer
            .subarray(metaint + 1, metaint + 1 + metaLength)
            .toString('utf8');
          const title = parseIcyTitle(metaStr);
          await reader.cancel().catch(() => {});
          clearTimeout(timeout);
          res.json({ title, stationName: icyName, bitrate: icyBr ? Number(icyBr) : null });
          return;
        }
      }
    }

    await reader.cancel().catch(() => {});
    clearTimeout(timeout);
    res.json({ title: '', stationName: icyName, bitrate: icyBr ? Number(icyBr) : null });
  } catch {
    clearTimeout(timeout);
    res.json({ title: '', stationName: '', bitrate: null });
  }
});

// -----------------------------------------------------------------------------
// API: Live Audio Transcription via Gemini 3.5 Transcribe
// -----------------------------------------------------------------------------
let activeTranscriptions = 0;
const MAX_CONCURRENT_TRANSCRIPTIONS = 4;

app.post('/api/transcribe', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'A chave da API de transcrição não está configurada no ambiente.',
    });
    return;
  }

  if (activeTranscriptions >= MAX_CONCURRENT_TRANSCRIPTIONS) {
    res.status(429).json({
      error: 'Muitas transcrições em andamento. Aguarde alguns instantes.',
    });
    return;
  }

  activeTranscriptions += 1;
  try {
    const { streamUrl, audioBase64, mimeType, stationName, trackTitle } = req.body ?? {};

    let finalBase64 = '';
    let finalMime = 'audio/mp3';

    if (typeof audioBase64 === 'string' && audioBase64.length > 100) {
      if (audioBase64.length > 5_500_000) {
        res.status(413).json({ error: 'Trecho de áudio excede o tamanho permitido.' });
        return;
      }
      const normalizedMime = typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : 'audio/webm';
      finalMime = ALLOWED_UPLOAD_MIMES.has(normalizedMime) ? normalizedMime : 'audio/webm';
      finalBase64 = audioBase64;
    } else if (typeof streamUrl === 'string' && streamUrl.length > 0) {
      // Server-side live sample capture (pure raw audio without ICY metadata framing)
      const captureController = new AbortController();
      const captureTimeout = setTimeout(() => captureController.abort(), 9500);

      try {
        const { response, finalUrl } = await fetchWithSafeRedirects(
          streamUrl,
          {
            'User-Agent': STREAM_USER_AGENT,
            Accept: 'audio/*',
          },
          captureController.signal
        );

        if (!response.ok || !response.body) {
          clearTimeout(captureTimeout);
          res.status(502).json({
            error: `Não foi possível capturar áudio da rádio (HTTP ${response.status}).`,
          });
          return;
        }

        const contentType = (response.headers.get('content-type') || 'audio/mpeg').toLowerCase();
        const isAllowedAudio = ALLOWED_AUDIO_MIME_PREFIXES.some((prefix) =>
          contentType.startsWith(prefix)
        );
        if (!isAllowedAudio) {
          await response.body.cancel().catch(() => {});
          clearTimeout(captureTimeout);
          res.status(415).json({ error: 'A estação não está transmitindo áudio compatível.' });
          return;
        }

        finalMime = detectAudioMimeFromContentType(contentType, finalUrl);
        const reader = response.body.getReader();
        const chunks: Buffer[] = [];
        let total = 0;
        const maxBytes = 240 * 1024; // ~10-15s at 128-192kbps

        while (total < maxBytes && !captureController.signal.aborted) {
          try {
            const { value, done } = await reader.read();
            if (done || !value) break;
            chunks.push(Buffer.from(value));
            total += value.byteLength;
          } catch {
            break;
          }
        }
        await reader.cancel().catch(() => {});
        clearTimeout(captureTimeout);

        const audioBuffer = Buffer.concat(chunks);
        if (audioBuffer.byteLength < 12 * 1024) {
          res.status(422).json({
            error: 'Áudio capturado muito curto para transcrever. Tente novamente.',
          });
          return;
        }
        finalBase64 = audioBuffer.toString('base64');
      } catch (err) {
        clearTimeout(captureTimeout);
        const msg = err instanceof Error ? err.message : 'Erro ao capturar trecho da rádio.';
        res.status(502).json({ error: msg });
        return;
      }
    } else {
      res.status(400).json({ error: 'Informe uma estação ou trecho de áudio para transcrever.' });
      return;
    }

    const contextHint = [
      typeof stationName === 'string' && stationName.trim() ? `Estação: ${stationName.trim().slice(0, 80)}` : '',
      typeof trackTitle === 'string' && trackTitle.trim() ? `Faixa anunciada: ${trackTitle.trim().slice(0, 120)}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    const instruction =
      'Transcreva fielmente os versos cantados ou falas ouvidas neste trecho ao vivo de rádio, no idioma original falado ou cantado. ' +
      'Não invente letras e não adicione explicações. ' +
      'Se o trecho contiver apenas música instrumental sem voz humana, responda exatamente: [Instrumental]. ' +
      'Se houver apenas ruído ou silêncio, responda exatamente: [Silêncio].' +
      (contextHint ? ` (${contextHint})` : '');

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: finalBase64,
          mime_type: finalMime,
        },
        {
          type: 'text',
          text: instruction,
        },
      ],
      store: false,
    });

    const transcript = (interaction.output_text ?? '').trim();
    const isInstrumental = /^\[?\s*instrumental\s*\]?$/i.test(transcript);
    const isSilence = /^\[?\s*sil[êe]ncio\s*\]?$/i.test(transcript) || transcript.length === 0;

    res.json({
      text: transcript,
      isInstrumental,
      isSilence,
      mimeType: finalMime,
      capturedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Transcription error:', err);
    const rawMsg = err instanceof Error ? err.message : String(err);
    let userMsg = 'Falha ao transcrever o áudio ao vivo.';
    if (rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('401') || rawMsg.includes('403')) {
      userMsg = 'Chave de API inválida ou sem permissão. Verifique em Settings > Secrets.';
    } else if (rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')) {
      userMsg = 'Limite de requisições atingido temporariamente. Tente novamente em instantes.';
    } else if (rawMsg.includes('400')) {
      userMsg = 'Formato de áudio não reconhecido pelo serviço de transcrição.';
    }
    res.status(502).json({ error: userMsg });
  } finally {
    activeTranscriptions = Math.max(0, activeTranscriptions - 1);
  }
});

// -----------------------------------------------------------------------------
// Static / Vite Integration
// -----------------------------------------------------------------------------
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Onda Global server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
