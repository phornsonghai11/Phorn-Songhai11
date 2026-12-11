import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import type { Request, Response } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

interface ScreenshotImageInput {
  mimeType: string;
  data: string;
}

interface ParseScreenshotBody {
  images?: ScreenshotImageInput[];
  defaultDate?: string;
}

interface ExtractedMTTrade {
  type: 'BUY' | 'SELL' | 'DEPOSIT' | 'WITHDRAWAL';
  symbol: string;
  date: string;
  hour: number;
  lotSize: number;
  entryPrice: number;
  exitPrice: number;
  profit: number;
  commission: number;
  swap: number;
  ticket: string;
}

const aiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/parse-mt-screenshot', async (req: Request, res: Response) => {
    try {
      if (!aiClient) {
        res.status(500).json({
          error:
            'Server is missing GEMINI_API_KEY. Please configure GEMINI_API_KEY in environment secrets.',
        });
        return;
      }

      const body = (req.body || {}) as ParseScreenshotBody;
      const rawImages = Array.isArray(body.images) ? body.images : [];
      if (rawImages.length === 0 || rawImages.length > 5) {
        res.status(400).json({
          error: 'Please upload between 1 and 5 MT4/MT5 history screenshots.',
        });
        return;
      }

      const validImages: ScreenshotImageInput[] = [];
      for (const img of rawImages) {
        const mimeType = String(img?.mimeType || '').toLowerCase().trim();
        const data = String(img?.data || '').trim();
        if (!ALLOWED_MIME_TYPES.has(mimeType)) {
          res.status(400).json({
            error: `Unsupported image type: ${mimeType || 'unknown'}. Use PNG, JPEG, or WebP.`,
          });
          return;
        }
        if (!data || data.length > 6_000_000) {
          res.status(400).json({
            error: 'Each image must be non-empty and under 4.5MB after compression.',
          });
          return;
        }
        validImages.push({ mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType, data });
      }

      const fallbackDate =
        typeof body.defaultDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.defaultDate)
          ? body.defaultDate
          : new Date().toISOString().slice(0, 10);

      const imageParts = validImages.map((img) => ({
        inlineData: {
          mimeType: img.mimeType,
          data: img.data,
        },
      }));

      const promptText = [
        'Extract all closed trade history rows and deposit/withdrawal balance rows visible in these MetaTrader 4 / MetaTrader 5 (MT4/MT5) mobile or desktop screenshots.',
        'Important rules:',
        '1. DO NOT extract account summary header/footer totals (such as total "Profit:", total "Deposit:", total "Balance:", "Credit:", "Swap:", "Commission:" summary rows). ONLY extract individual executed positions/deals/orders and individual balance deposit/withdrawal entries.',
        '2. If the same trade appears across multiple overlapping screenshots (same symbol, time, lotSize, entryPrice, exitPrice, profit, or ticket), include it ONLY ONCE.',
        '3. Look carefully at sign and color: blue/green profit numbers are positive; red numbers or numbers with "-" are negative losses.',
        '4. For MT5 mobile rows formatted like "XAUUSD, buy 0.10" or "XAUUSD, sell 0.25", extract symbol="XAUUSD", type="BUY" or "SELL", lotSize=0.10 or 0.25.',
        '5. If price arrows like "2645.10 → 2651.80" are shown, entryPrice is the first price and exitPrice is the second price; otherwise 0.',
        `6. Format date as YYYY-MM-DD (convert YYYY.MM.DD like 2026.12.10 to 2026-12-10). If no date is shown on a row, use "${fallbackDate}".`,
        '7. Extract the hour (0-23) from the timestamp if visible, else -1.',
        '8. If commission or swap are shown inside an expanded trade row, include them (typically negative numbers like -0.70); otherwise 0.',
        '9. For "Balance" rows, set type="DEPOSIT" if amount > 0 or type="WITHDRAWAL" if amount < 0, symbol="BALANCE", lotSize=0.',
      ].join('\n');

      const response = await aiClient.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [...imageParts, { text: promptText }],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are a precise financial OCR extractor for MetaTrader 4 and MetaTrader 5 (MT4/MT5) mobile and desktop trade history screenshots. Return clean JSON matching the schema without inventing numbers.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              trades: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    type: {
                      type: Type.STRING,
                      enum: ['BUY', 'SELL', 'DEPOSIT', 'WITHDRAWAL'],
                    },
                    symbol: { type: Type.STRING },
                    date: { type: Type.STRING },
                    hour: { type: Type.INTEGER },
                    lotSize: { type: Type.NUMBER },
                    entryPrice: { type: Type.NUMBER },
                    exitPrice: { type: Type.NUMBER },
                    profit: { type: Type.NUMBER },
                    commission: { type: Type.NUMBER },
                    swap: { type: Type.NUMBER },
                    ticket: { type: Type.STRING },
                  },
                  required: [
                    'type',
                    'symbol',
                    'date',
                    'hour',
                    'lotSize',
                    'entryPrice',
                    'exitPrice',
                    'profit',
                    'commission',
                    'swap',
                    'ticket',
                  ],
                },
              },
            },
            required: ['trades'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      let parsed: { trades?: ExtractedMTTrade[] } = {};
      try {
        parsed = JSON.parse(rawText) as { trades?: ExtractedMTTrade[] };
      } catch {
        res.status(502).json({
          error: 'Failed to parse structured trade data from the screenshot response.',
        });
        return;
      }

      const trades = Array.isArray(parsed.trades) ? parsed.trades : [];
      res.json({ trades });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unexpected server error reading screenshot.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req: Request, res: Response, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${port}`);
  });
}

void startServer();
