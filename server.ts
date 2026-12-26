import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const distDir = path.resolve(__dirname, 'dist');
const forceDev = process.argv.includes('--dev') || process.env.NODE_ENV === 'development';
const isProd =
  !forceDev &&
  (process.env.NODE_ENV === 'production' || fs.existsSync(path.join(distDir, 'index.html')));

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface IncomingImage {
  mimeType: string;
  base64: string;
  fileName?: string;
}

interface VisibleDateRaw {
  weekday?: string;
  day: number;
  month: number;
  explicitYear?: number;
}

interface ExtractedShiftRaw {
  date?: string;
  weekday?: string;
  day: number;
  month: number;
  explicitYear?: number;
  shiftType: string;
  startTime24?: string;
  endTime24?: string;
  hours: number;
  rawTitle?: string;
}

interface SingleImageDecodeResult {
  visibleDates: VisibleDateRaw[];
  shifts: ExtractedShiftRaw[];
}

interface BatchDecodeResponse {
  screenshots?: Array<{
    index?: number;
    visibleDates?: VisibleDateRaw[];
    shifts?: ExtractedShiftRaw[];
  }>;
}

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/heic',
  'image/heif',
]);

// Server-side LRU cache keyed by SHA-256 of image bytes so duplicate/re-imported screenshots resolve in 0ms
const MAX_CACHE_ENTRIES = 240;
const imageDecodeCache = new Map<string, SingleImageDecodeResult>();

function hashBase64(b64: string): string {
  return crypto.createHash('sha256').update(b64).digest('hex');
}

function cacheSet(key: string, val: SingleImageDecodeResult): void {
  if (imageDecodeCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = imageDecodeCache.keys().next().value;
    if (oldest !== undefined) imageDecodeCache.delete(oldest);
  }
  imageDecodeCache.set(key, val);
}

const SYSTEM_INSTRUCTION = `You are a fast, high-precision UK care-worker shift roster screenshot parser.
Each screenshot is labeled "=== SCREENSHOT #N ===" and is strictly INDEPENDENT — never copy shifts or dates from one screenshot into another.

For EACH screenshot, read top-to-bottom:
1. visibleDates: EVERY day heading visible anywhere in that screenshot (including off days and cut-off headings at the bottom): weekday, day (1-31), month (1-12), explicitYear (4-digit year ONLY if printed on that heading, else 0).
2. shifts: EVERY visible scheduled work shift card in that screenshot, attached to the day heading directly above it.
   - If a shift card appears at the very top BEFORE the first visible day heading, assign it to the calendar day immediately BEFORE that first visible heading.
   - Skip "Nothing scheduled today", "Off", "Day Off", or "View available shifts" with no shift card.
   - Skip cut-off headings at the bottom that have no shift card below them.
   - If a day has TWO shift cards (e.g. Shift Run AND Sleep In), output BOTH entries with the exact same day/month/weekday.
3. shiftType (EXACTLY one of these 6 values):
   - "Day": Standard daytime shifts ("Shift Run", "Day Shift", "Early", "Late", "Long Day", etc.).
   - "Sleep-In": "Sleep In", "Sleep-In", "Core Night Sleep", "Sleepover" (ALWAYS keep "Sleep-In" even on Christmas Day or Bank Holidays!).
   - "Waking Night": "Waking Night", "Night Shift", "Core Night" (when NOT Sleep In).
   - "Training/Meeting": "Training", "Meeting", "Supervision", "Induction", "Course".
   - "Bank Holiday": Explicitly labelled "Bank Holiday"/"BH" OR a daytime Shift Run on an official UK Bank Holiday (25 Dec, 26 Dec, 1 Jan, Good Friday, Easter Monday, May/Aug BH).
   - "Annual Leave": "Annual Leave", "Holiday", "AL", "Paid Leave", "PTO".
4. Extract exact 24h startTime24 (HH:MM), endTime24 (HH:MM), decimal hours, and rawTitle. Output ONLY valid JSON.`;

const BATCH_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    screenshots: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          index: { type: 'integer' },
          visibleDates: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                weekday: { type: 'string' },
                day: { type: 'integer' },
                month: { type: 'integer' },
                explicitYear: { type: 'integer' },
              },
              required: ['day', 'month'],
            },
          },
          shifts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                weekday: { type: 'string' },
                day: { type: 'integer' },
                month: { type: 'integer' },
                explicitYear: { type: 'integer' },
                shiftType: {
                  type: 'string',
                  enum: ['Day', 'Sleep-In', 'Waking Night', 'Training/Meeting', 'Bank Holiday', 'Annual Leave'],
                },
                startTime24: { type: 'string' },
                endTime24: { type: 'string' },
                hours: { type: 'number' },
                rawTitle: { type: 'string' },
              },
              required: ['day', 'month', 'shiftType', 'hours'],
            },
          },
        },
        required: ['index', 'visibleDates', 'shifts'],
      },
    },
  },
  required: ['screenshots'],
};

async function decodeImageBatch(
  batch: Array<{ img: IncomingImage; hash: string }>,
  referenceDate: string
): Promise<SingleImageDecodeResult[]> {
  const input: Array<
    { type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string }
  > = [];

  batch.forEach((entry, idx) => {
    const normalizedMime = entry.img.mimeType === 'image/jpg' ? 'image/jpeg' : entry.img.mimeType;
    input.push({ type: 'text', text: `=== SCREENSHOT #${idx + 1} ===` });
    input.push({
      type: 'image',
      mime_type: normalizedMime,
      data: entry.img.base64,
    });
  });

  input.push({
    type: 'text',
    text: `Extract each screenshot (#1 to #${batch.length}) independently into screenshots[]. Reference date: ${referenceDate}.`,
  });

  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input,
        system_instruction: SYSTEM_INSTRUCTION,
        generation_config: {
          thinking_level: 'minimal',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: BATCH_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const rawText = (interaction.output_text || '').trim();
      if (!rawText) {
        return batch.map(() => ({ visibleDates: [], shifts: [] }));
      }
      const parsed = JSON.parse(rawText) as BatchDecodeResponse;
      const list = Array.isArray(parsed.screenshots) ? parsed.screenshots : [];

      const byIndex = new Map<number, SingleImageDecodeResult>();
      list.forEach((item, pos) => {
        const idx1 = typeof item?.index === 'number' && item.index >= 1 && item.index <= batch.length
          ? item.index
          : pos + 1;
        byIndex.set(idx1, {
          visibleDates: Array.isArray(item?.visibleDates) ? item.visibleDates : [],
          shifts: Array.isArray(item?.shifts) ? item.shifts : [],
        });
      });

      return batch.map((entry, i) => {
        const res = byIndex.get(i + 1) || { visibleDates: [], shifts: [] };
        cacheSet(entry.hash, res);
        return res;
      });
    } catch (err: unknown) {
      lastErr = err;
      const status =
        (err as { status?: number; statusCode?: number })?.status ||
        (err as { statusCode?: number })?.statusCode;
      if (status && status >= 400 && status < 500 && status !== 429) {
        throw err;
      }
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastErr;
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIdx = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const current = nextIdx++;
      if (current >= items.length) break;
      results[current] = await worker(items[current]);
    }
  });
  await Promise.all(runners);
  return results;
}

// Zero-WebSocket Vite client shim served ONLY when DISABLE_HMR=true so Vite 8 never opens
// failing WebSocket connections in proxied/iframe previews while preserving CSS & module helpers.
const NOOP_VITE_CLIENT = `
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
      if (el.getAttribute('data-vite-dev-id') === id) el.remove();
    });
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style && style.parentNode) style.parentNode.removeChild(style);
  sheetsMap.delete(id);
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`;

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '60mb' }));

  // Allow local desktop (Electron/Tauri) and mobile (Capacitor) shells to reach /api/*
  app.use('/api', (req: Request, res: Response, next) => {
    const origin = req.headers.origin;
    const configuredOrigin = (process.env.CORS_ORIGIN || '').trim();
    const isLocalOrAppOrigin =
      typeof origin === 'string' &&
      (origin === configuredOrigin ||
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin) ||
        origin.startsWith('capacitor://') ||
        origin.startsWith('ionic://') ||
        origin.startsWith('app://'));

    if (origin && isLocalOrAppOrigin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/parse-schedule-screenshots', async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'Gemini API key is not configured in Settings > Secrets. Please configure GEMINI_API_KEY to decode schedule screenshots.',
        });
        return;
      }

      const body = req.body as { images?: IncomingImage[]; referenceDate?: string };
      const images = Array.isArray(body?.images) ? body.images : [];
      const referenceDate =
        typeof body?.referenceDate === 'string' && body.referenceDate.trim()
          ? body.referenceDate.trim()
          : new Date().toISOString().slice(0, 10);

      if (images.length === 0) {
        res.status(400).json({ error: 'No screenshot images were provided.' });
        return;
      }
      if (images.length > 30) {
        res.status(400).json({ error: 'Please import up to 30 screenshots at a time.' });
        return;
      }

      // Deduplicate identical images within this request and resolve cached results instantly
      const seenHashes = new Set<string>();
      const orderedUnique: Array<{ img: IncomingImage; hash: string }> = [];
      const resultByHash = new Map<string, SingleImageDecodeResult>();
      const uncached: Array<{ img: IncomingImage; hash: string }> = [];

      for (const img of images) {
        const mime = String(img?.mimeType || '').toLowerCase();
        const b64 = String(img?.base64 || '').replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '').trim();
        if (!ALLOWED_MIME_TYPES.has(mime) || !b64) continue;

        const hash = hashBase64(b64);
        if (seenHashes.has(hash)) continue;
        seenHashes.add(hash);

        const entry = { img: { mimeType: mime, base64: b64, fileName: img.fileName }, hash };
        orderedUnique.push(entry);

        const cached = imageDecodeCache.get(hash);
        if (cached) {
          resultByHash.set(hash, cached);
        } else {
          uncached.push(entry);
        }
      }

      if (orderedUnique.length === 0) {
        res.status(400).json({ error: 'Unsupported image format. Please upload PNG, JPG, or WebP screenshots.' });
        return;
      }

      // Pack up to 6 screenshots per ultra-fast gemini-3.5-flash-lite call and run batches in parallel
      const BATCH_SIZE = 6;
      const batches: Array<Array<{ img: IncomingImage; hash: string }>> = [];
      for (let i = 0; i < uncached.length; i += BATCH_SIZE) {
        batches.push(uncached.slice(i, i + BATCH_SIZE));
      }

      const decodedBatches = batches.length
        ? await runWithConcurrency(batches, 4, (batch) => decodeImageBatch(batch, referenceDate))
        : [];

      batches.forEach((batch, bIdx) => {
        const resList = decodedBatches[bIdx] || [];
        batch.forEach((entry, eIdx) => {
          resultByHash.set(entry.hash, resList[eIdx] || { visibleDates: [], shifts: [] });
        });
      });

      const allVisibleDates: VisibleDateRaw[] = [];
      const allShifts: ExtractedShiftRaw[] = [];
      const perImage: SingleImageDecodeResult[] = [];

      for (const entry of orderedUnique) {
        const r = resultByHash.get(entry.hash) || { visibleDates: [], shifts: [] };
        perImage.push(r);
        allVisibleDates.push(...r.visibleDates);
        allShifts.push(...r.shifts);
      }

      res.json({ shifts: allShifts, visibleDates: allVisibleDates, perImage });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to decode schedule screenshots.';
      const status =
        (err as { status?: number; statusCode?: number })?.status ||
        (err as { statusCode?: number })?.statusCode ||
        500;
      console.error('[parse-schedule-screenshots]', err);
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: msg,
      });
    }
  });

  if (!isProd) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    if (hmrDisabled) {
      app.get('/@vite/client', (_req: Request, res: Response) => {
        res.type('application/javascript; charset=utf-8').send(NOOP_VITE_CLIENT);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Pay Calculator server listening on http://0.0.0.0:${PORT} (${isProd ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
