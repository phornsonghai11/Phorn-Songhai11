import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(__dirname, '.mt5-sync');
const QUEUE_FILE = path.join(DATA_DIR, 'queue.json');

export interface MT5SyncedTradePayload {
  ticket: string;
  symbol: string;
  type: 'BUY' | 'SELL' | 'DEPOSIT' | 'WITHDRAWAL';
  volume: number;
  openPrice: number;
  closePrice: number;
  profit: number;
  commission: number;
  swap: number;
  openTime: string;
  closeTime: string;
  account?: string;
  broker?: string;
  comment?: string;
  receivedAt: string;
}

interface SyncKeyBucket {
  pending: MT5SyncedTradePayload[];
  ackedTickets: string[];
  lastPingAt: string | null;
  lastSyncAt: string | null;
  lastSource: string | null;
  lastAccountLabel: string | null;
}

type QueueStore = Record<string, SyncKeyBucket>;

const sseClients = new Map<string, Set<Response>>();
let store: QueueStore = {};

function ensureDataDir(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch {
    // ignore read-only fs errors
  }
}

function loadStore(): void {
  ensureDataDir();
  try {
    if (fs.existsSync(QUEUE_FILE)) {
      const raw = fs.readFileSync(QUEUE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        store = parsed as QueueStore;
      }
    }
  } catch {
    store = {};
  }
}

function saveStore(): void {
  ensureDataDir();
  try {
    fs.writeFileSync(QUEUE_FILE, JSON.stringify(store), 'utf8');
  } catch {
    // ignore disk errors
  }
}

function sanitizeSyncKey(raw: unknown): string {
  const cleaned = String(raw || '').trim();
  if (!/^[a-zA-Z0-9_-]{12,96}$/.test(cleaned)) {
    return '';
  }
  return cleaned;
}

function getBucket(syncKey: string): SyncKeyBucket {
  if (!store[syncKey]) {
    store[syncKey] = {
      pending: [],
      ackedTickets: [],
      lastPingAt: null,
      lastSyncAt: null,
      lastSource: null,
      lastAccountLabel: null,
    };
  }
  return store[syncKey];
}

function normalizeDateTimeString(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  // Normalize MT5 "2026.12.17 14:32:10" -> "2026-12-17 14:32:10"
  return s.replace(/^(\d{4})\.(\d{1,2})\.(\d{1,2})/, (_, y, m, d) => {
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  });
}

function normalizeTradeType(raw: unknown, profit: number): MT5SyncedTradePayload['type'] {
  const t = String(raw || '')
    .trim()
    .toUpperCase();
  if (t.includes('SELL')) return 'SELL';
  if (t.includes('BUY')) return 'BUY';
  if (t.includes('DEPOSIT')) return 'DEPOSIT';
  if (t.includes('WITHDRAW')) return 'WITHDRAWAL';
  if (t.includes('BALANCE')) return profit >= 0 ? 'DEPOSIT' : 'WITHDRAWAL';
  return 'BUY';
}

function toFiniteNumber(raw: unknown, fallback = 0): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeIncomingTrades(body: unknown): MT5SyncedTradePayload[] {
  if (!body || typeof body !== 'object') return [];
  const obj = body as Record<string, unknown>;
  const rawList: unknown[] = Array.isArray(obj.trades)
    ? obj.trades
    : Array.isArray(obj.deals)
      ? obj.deals
      : obj.ticket !== undefined || obj.profit !== undefined
        ? [obj]
        : [];

  const nowIso = new Date().toISOString();
  const topAccount = typeof obj.account === 'string' ? obj.account.slice(0, 80) : undefined;
  const topBroker = typeof obj.broker === 'string' ? obj.broker.slice(0, 80) : undefined;

  const result: MT5SyncedTradePayload[] = [];
  for (const item of rawList.slice(0, 500)) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const rawTicket = String(r.ticket ?? r.positionId ?? r.order ?? r.id ?? '').trim();
    if (!rawTicket) continue;
    const ticket = rawTicket.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
    const profit = toFiniteNumber(r.profit, 0);
    const type = normalizeTradeType(r.type ?? r.direction ?? r.action, profit);
    const symbol = String(r.symbol || (type === 'DEPOSIT' || type === 'WITHDRAWAL' ? 'BALANCE' : 'XAUUSD'))
      .trim()
      .toUpperCase()
      .slice(0, 24);

    result.push({
      ticket,
      symbol,
      type,
      volume: Math.max(0, toFiniteNumber(r.volume ?? r.lots ?? r.lotSize, 0)),
      openPrice: Math.max(0, toFiniteNumber(r.openPrice ?? r.entryPrice ?? r.priceOpen, 0)),
      closePrice: Math.max(0, toFiniteNumber(r.closePrice ?? r.exitPrice ?? r.priceClose, 0)),
      profit,
      commission: toFiniteNumber(r.commission, 0),
      swap: toFiniteNumber(r.swap, 0),
      openTime: normalizeDateTimeString(r.openTime ?? r.timeOpen),
      closeTime: normalizeDateTimeString(r.closeTime ?? r.timeClose ?? r.time ?? r.date),
      account: typeof r.account === 'string' ? r.account.slice(0, 80) : topAccount,
      broker: typeof r.broker === 'string' ? r.broker.slice(0, 80) : topBroker,
      comment: typeof r.comment === 'string' ? r.comment.slice(0, 200) : undefined,
      receivedAt: nowIso,
    });
  }
  return result;
}

function extractSyncKey(req: Request): string {
  const headerKey = req.header('x-sync-key');
  const authHeader = req.header('authorization');
  const bearerKey = authHeader?.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7)
    : undefined;
  const queryKey = typeof req.query.key === 'string' ? req.query.key : undefined;
  const bodyKey =
    req.body && typeof req.body === 'object'
      ? (req.body as Record<string, unknown>).syncKey ?? (req.body as Record<string, unknown>).key
      : undefined;

  return sanitizeSyncKey(headerKey || bearerKey || queryKey || bodyKey);
}

function broadcastSSE(syncKey: string, event: string, data: unknown): void {
  const clients = sseClients.get(syncKey);
  if (!clients || clients.size === 0) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) {
    try {
      res.write(payload);
    } catch {
      clients.delete(res);
    }
  }
}

loadStore();

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', true);

  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Sync-Key');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'xauusd-journal-mt5-sync', time: new Date().toISOString() });
  });

  app.post('/api/mt5-sync', (req, res) => {
    const syncKey = extractSyncKey(req);
    if (!syncKey) {
      res.status(401).json({
        ok: false,
        error: 'Invalid or missing Sync Key (must be 12-96 alphanumeric/_/- characters).',
      });
      return;
    }

    const bucket = getBucket(syncKey);
    const nowIso = new Date().toISOString();
    const bodyObj =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const sourceLabel =
      typeof bodyObj.source === 'string' ? bodyObj.source.slice(0, 60) : 'MT5 Desktop/VPS';
    const accountLabel =
      typeof bodyObj.account === 'string'
        ? bodyObj.account.slice(0, 80)
        : typeof bodyObj.broker === 'string'
          ? bodyObj.broker.slice(0, 80)
          : bucket.lastAccountLabel;

    bucket.lastPingAt = nowIso;
    bucket.lastSource = sourceLabel;
    if (accountLabel) {
      bucket.lastAccountLabel = accountLabel;
    }

    if (bodyObj.ping === true) {
      saveStore();
      broadcastSSE(syncKey, 'status', {
        lastPingAt: bucket.lastPingAt,
        lastSyncAt: bucket.lastSyncAt,
        lastSource: bucket.lastSource,
        lastAccountLabel: bucket.lastAccountLabel,
        pendingCount: bucket.pending.length,
      });
      res.json({ ok: true, pong: true, pendingCount: bucket.pending.length, serverTime: nowIso });
      return;
    }

    const incoming = normalizeIncomingTrades(req.body);
    if (incoming.length === 0) {
      saveStore();
      res.status(400).json({ ok: false, error: 'No valid trades found in payload.' });
      return;
    }

    const pendingTickets = new Set(bucket.pending.map((t) => t.ticket));
    const ackedTickets = new Set(bucket.ackedTickets);
    const allowResend = bodyObj.force === true;

    const added: MT5SyncedTradePayload[] = [];
    for (const trade of incoming) {
      if (pendingTickets.has(trade.ticket)) continue;
      if (!allowResend && ackedTickets.has(trade.ticket)) continue;
      pendingTickets.add(trade.ticket);
      bucket.pending.push(trade);
      added.push(trade);
    }

    if (bucket.pending.length > 1000) {
      bucket.pending = bucket.pending.slice(-1000);
    }
    if (added.length > 0) {
      bucket.lastSyncAt = nowIso;
    }
    saveStore();

    if (added.length > 0) {
      broadcastSSE(syncKey, 'trades', {
        trades: added,
        pendingCount: bucket.pending.length,
        lastSyncAt: bucket.lastSyncAt,
        lastPingAt: bucket.lastPingAt,
        lastSource: bucket.lastSource,
        lastAccountLabel: bucket.lastAccountLabel,
      });
    }

    res.json({
      ok: true,
      received: incoming.length,
      queued: added.length,
      pendingCount: bucket.pending.length,
      serverTime: nowIso,
    });
  });

  app.get('/api/mt5-sync/status', (req, res) => {
    const syncKey = extractSyncKey(req);
    if (!syncKey) {
      res.status(401).json({ ok: false, error: 'Invalid or missing Sync Key.' });
      return;
    }
    const bucket = getBucket(syncKey);
    res.json({
      ok: true,
      pendingCount: bucket.pending.length,
      pendingTrades: bucket.pending,
      lastPingAt: bucket.lastPingAt,
      lastSyncAt: bucket.lastSyncAt,
      lastSource: bucket.lastSource,
      lastAccountLabel: bucket.lastAccountLabel,
      connectedWatchers: sseClients.get(syncKey)?.size ?? 0,
    });
  });

  app.get('/api/mt5-sync/stream', (req, res) => {
    const syncKey = extractSyncKey(req);
    if (!syncKey) {
      res.status(401).json({ ok: false, error: 'Invalid or missing Sync Key.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let clients = sseClients.get(syncKey);
    if (!clients) {
      clients = new Set();
      sseClients.set(syncKey, clients);
    }
    clients.add(res);

    const bucket = getBucket(syncKey);
    res.write(
      `event: init\ndata: ${JSON.stringify({
        pendingTrades: bucket.pending,
        pendingCount: bucket.pending.length,
        lastPingAt: bucket.lastPingAt,
        lastSyncAt: bucket.lastSyncAt,
        lastSource: bucket.lastSource,
        lastAccountLabel: bucket.lastAccountLabel,
      })}\n\n`,
    );

    const keepAlive = setInterval(() => {
      try {
        res.write(`event: ping\ndata: ${JSON.stringify({ t: Date.now() })}\n\n`);
      } catch {
        clearInterval(keepAlive);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      clients?.delete(res);
      if (clients && clients.size === 0) {
        sseClients.delete(syncKey);
      }
    });
  });

  app.post('/api/mt5-sync/ack', (req, res) => {
    const syncKey = extractSyncKey(req);
    if (!syncKey) {
      res.status(401).json({ ok: false, error: 'Invalid or missing Sync Key.' });
      return;
    }
    const bodyObj =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const tickets = Array.isArray(bodyObj.tickets)
      ? bodyObj.tickets.map((t) => String(t).trim()).filter(Boolean)
      : [];

    if (tickets.length === 0) {
      res.json({ ok: true, remaining: getBucket(syncKey).pending.length });
      return;
    }

    const bucket = getBucket(syncKey);
    const ackSet = new Set(tickets);
    bucket.pending = bucket.pending.filter((item) => !ackSet.has(item.ticket));

    const existingAck = new Set(bucket.ackedTickets);
    for (const t of tickets) {
      if (!existingAck.has(t)) {
        existingAck.add(t);
        bucket.ackedTickets.push(t);
      }
    }
    if (bucket.ackedTickets.length > 2500) {
      bucket.ackedTickets = bucket.ackedTickets.slice(-2500);
    }
    saveStore();

    res.json({ ok: true, remaining: bucket.pending.length });
  });

  app.post('/api/mt5-sync/reset', (req, res) => {
    const syncKey = extractSyncKey(req);
    if (!syncKey) {
      res.status(401).json({ ok: false, error: 'Invalid or missing Sync Key.' });
      return;
    }
    const bucket = getBucket(syncKey);
    bucket.pending = [];
    bucket.ackedTickets = [];
    saveStore();
    res.json({ ok: true });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`XAUUSD Pro Journal server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
