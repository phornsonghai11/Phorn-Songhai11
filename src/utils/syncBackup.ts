import {
  AccountType,
  CurrencyDisplayMode,
  EntryCategory,
  TargetSyncMode,
  TradeDirection,
  TradingAccount,
  TradingEntry,
  TradingSession,
} from '../types/trading';
import { getDefaultTargetSettings, getTodayISO, syncTargetSettings } from './tradingMath';

export interface JournalBackupPayload {
  version: number;
  exportedAt: string;
  accounts: TradingAccount[];
  entries: TradingEntry[];
  prefs: {
    currencyMode: CurrencyDisplayMode;
    khrRate: number;
    activeAccountId: string;
  };
  maxTradesPerDay?: number;
  autoLockMinutes?: number;
  preTradeDraftIds?: string[];
}

const VAULT_DB_NAME = 'xauusd_pro_journal_vault';
const VAULT_STORE_NAME = 'snapshots';
const VAULT_LATEST_KEY = 'latest';

function sanitizeId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}-${Date.now()}`;
}

export function normalizeBackupPayload(
  rawInput: unknown,
  fallbackPrefs: { currencyMode: CurrencyDisplayMode; khrRate: number; activeAccountId: string },
  fallbackMaxTrades: number,
): JournalBackupPayload {
  if (!rawInput || typeof rawInput !== 'object') {
    throw new Error('ទម្រង់ទិន្នន័យ Sync មិនត្រឹមត្រូវទេ។');
  }
  const raw = rawInput as Record<string, unknown>;
  const rawAccounts = Array.isArray(raw.accounts) ? raw.accounts : [];
  const rawEntries = Array.isArray(raw.entries) ? raw.entries : [];

  if (rawAccounts.length === 0 && rawEntries.length === 0) {
    throw new Error('មិនមានទិន្នន័យគណនី ឬកំណត់ត្រាក្នុងទិន្នន័យនេះទេ។');
  }

  const normalizedAccounts: TradingAccount[] = rawAccounts.map((accItem, idx) => {
    const a = (accItem || {}) as Record<string, unknown>;
    const defaults = getDefaultTargetSettings(Number(a.startingCapital) || 5000);
    const synced = syncTargetSettings(
      {
        startingCapital: Number(a.startingCapital) || defaults.startingCapital,
        syncMode: Object.values(TargetSyncMode).includes(a.syncMode as TargetSyncMode)
          ? (a.syncMode as TargetSyncMode)
          : TargetSyncMode.FROM_DAILY,
        dailyTargetAmount: Number(a.dailyTargetAmount ?? defaults.dailyTargetAmount),
        monthlyTargetAmount: Number(a.monthlyTargetAmount ?? defaults.monthlyTargetAmount),
        yearlyTargetAmount: Number(a.yearlyTargetAmount ?? defaults.yearlyTargetAmount),
        dailyTargetPercent: Number(a.dailyTargetPercent ?? defaults.dailyTargetPercent),
        tradingDaysPerMonth: Number(a.tradingDaysPerMonth ?? defaults.tradingDaysPerMonth),
        maxDailyLossPercent: Number(a.maxDailyLossPercent ?? defaults.maxDailyLossPercent),
      },
      defaults,
    );
    return {
      id: sanitizeId(String(a.id || `acc-bak-${idx}`), 'acc'),
      name: String(a.name || `Account ${idx + 1}`).slice(0, 80),
      accountType: Object.values(AccountType).includes(a.accountType as AccountType)
        ? (a.accountType as AccountType)
        : AccountType.REAL,
      broker: String(a.broker || '').slice(0, 80),
      ...synced,
    };
  });

  const fallbackAccId =
    normalizedAccounts[0]?.id || fallbackPrefs.activeAccountId || 'acc-real';

  const normalizedEntries: TradingEntry[] = rawEntries.map((entryItem, idx) => {
    const item = (entryItem || {}) as Record<string, unknown>;
    return {
      id: sanitizeId(String(item.id || `bak-${Date.now()}-${idx}`), 'bak'),
      accountId: sanitizeId(String(item.accountId || fallbackAccId), 'acc'),
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(item.date || ''))
        ? String(item.date)
        : getTodayISO(),
      category: Object.values(EntryCategory).includes(item.category as EntryCategory)
        ? (item.category as EntryCategory)
        : EntryCategory.TRADE,
      direction: Object.values(TradeDirection).includes(item.direction as TradeDirection)
        ? (item.direction as TradeDirection)
        : TradeDirection.NONE,
      session: Object.values(TradingSession).includes(item.session as TradingSession)
        ? (item.session as TradingSession)
        : TradingSession.GENERAL,
      lotSize: Math.min(10000, Math.max(0, Number(item.lotSize) || 0)),
      entryPrice: typeof item.entryPrice === 'number' ? item.entryPrice : undefined,
      exitPrice: typeof item.exitPrice === 'number' ? item.exitPrice : undefined,
      pips: typeof item.pips === 'number' ? item.pips : undefined,
      grossAmount: Number(item.grossAmount) || 0,
      fee: Math.max(0, Math.abs(Number(item.fee) || 0)),
      setup: String(item.setup || '').slice(0, 100),
      note: String(item.note || '').slice(0, 500),
      emotion: String(item.emotion || '').slice(0, 80),
      mistakeTag: String(item.mistakeTag || '').slice(0, 80),
      chartUrl: String(item.chartUrl || '').slice(0, 500),
      ...(Array.isArray(item.checklistRuleIds)
        ? {
            checklistRuleIds: item.checklistRuleIds
              .filter((r): r is string => typeof r === 'string' && r.length > 0)
              .map((r) => r.slice(0, 64))
              .slice(0, 10),
          }
        : {}),
    };
  });

  const rawPrefs = (raw.prefs || {}) as Record<string, unknown>;
  return {
    version: Number(raw.version) || 1,
    exportedAt: String(raw.exportedAt || ''),
    accounts: normalizedAccounts,
    entries: normalizedEntries,
    prefs: {
      currencyMode: Object.values(CurrencyDisplayMode).includes(
        rawPrefs.currencyMode as CurrencyDisplayMode,
      )
        ? (rawPrefs.currencyMode as CurrencyDisplayMode)
        : fallbackPrefs.currencyMode,
      khrRate: Math.min(
        100000,
        Math.max(100, Number(rawPrefs.khrRate) || fallbackPrefs.khrRate),
      ),
      activeAccountId: String(rawPrefs.activeAccountId || fallbackAccId),
    },
    maxTradesPerDay:
      typeof raw.maxTradesPerDay === 'number' && raw.maxTradesPerDay >= 1
        ? Math.min(50, Math.round(raw.maxTradesPerDay))
        : fallbackMaxTrades,
    ...(typeof raw.autoLockMinutes === 'number' &&
    Number.isFinite(raw.autoLockMinutes) &&
    raw.autoLockMinutes >= 0
      ? { autoLockMinutes: Math.min(120, Math.round(raw.autoLockMinutes)) }
      : {}),
    ...(Array.isArray(raw.preTradeDraftIds)
      ? {
          preTradeDraftIds: raw.preTradeDraftIds
            .filter((r): r is string => typeof r === 'string' && r.length > 0)
            .map((r) => r.slice(0, 64))
            .slice(0, 10),
        }
      : {}),
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const binary = atob(b64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function encodeSyncCode(payload: JournalBackupPayload): Promise<string> {
  const json = JSON.stringify(payload);
  const utf8Bytes = new TextEncoder().encode(json);

  if (typeof CompressionStream !== 'undefined') {
    try {
      const stream = new Blob([utf8Bytes])
        .stream()
        .pipeThrough(new CompressionStream('gzip'));
      const compressedBuffer = await new Response(stream).arrayBuffer();
      const compressedBytes = new Uint8Array(compressedBuffer);
      return `XAUUSD_GZ1:${bytesToBase64Url(compressedBytes)}`;
    } catch {
      // fall back to uncompressed encoding
    }
  }

  return `XAUUSD_RAW1:${bytesToBase64Url(utf8Bytes)}`;
}

export async function decodeSyncCode(
  input: string,
  fallbackPrefs: { currencyMode: CurrencyDisplayMode; khrRate: number; activeAccountId: string },
  fallbackMaxTrades: number,
): Promise<JournalBackupPayload> {
  let trimmed = input.trim();
  if (!trimmed) {
    throw new Error('សូមបញ្ចូលកូដ Sync ឬ Link Sync ជាមុនសិន។');
  }

  // Extract #sync=... if user pasted a full Sync Link URL
  const hashMarker = '#sync=';
  const markerIdx = trimmed.indexOf(hashMarker);
  if (markerIdx !== -1) {
    trimmed = decodeURIComponent(trimmed.slice(markerIdx + hashMarker.length).trim());
  }

  let jsonText = '';
  if (trimmed.startsWith('XAUUSD_GZ1:')) {
    const rawCode = trimmed.slice('XAUUSD_GZ1:'.length);
    const bytes = base64UrlToBytes(rawCode);
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Browser នេះមិនគាំទ្រការពន្លា GZIP Sync Code ទេ សូមប្រើឯកសារ .json ជំនួស។');
    }
    const stream = new Blob([bytes.buffer as ArrayBuffer])
      .stream()
      .pipeThrough(new DecompressionStream('gzip'));
    jsonText = await new Response(stream).text();
  } else if (trimmed.startsWith('XAUUSD_RAW1:')) {
    const rawCode = trimmed.slice('XAUUSD_RAW1:'.length);
    const bytes = base64UrlToBytes(rawCode);
    jsonText = new TextDecoder().decode(bytes);
  } else if (trimmed.startsWith('{')) {
    jsonText = trimmed;
  } else {
    throw new Error('កូដ Sync មិនត្រឹមត្រូវទេ (ត្រូវចាប់ផ្តើមដោយ XAUUSD_GZ1: ឬ XAUUSD_RAW1:)។');
  }

  const parsed = JSON.parse(jsonText);
  return normalizeBackupPayload(parsed, fallbackPrefs, fallbackMaxTrades);
}

function openVaultDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(VAULT_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(VAULT_STORE_NAME)) {
          db.createObjectStore(VAULT_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveVaultSnapshot(payload: JournalBackupPayload): Promise<void> {
  const db = await openVaultDB();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(VAULT_STORE_NAME, 'readwrite');
      tx.objectStore(VAULT_STORE_NAME).put(payload, VAULT_LATEST_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadVaultSnapshot(): Promise<JournalBackupPayload | null> {
  const db = await openVaultDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(VAULT_STORE_NAME, 'readonly');
      const req = tx.objectStore(VAULT_STORE_NAME).get(VAULT_LATEST_KEY);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as JournalBackupPayload) || null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}
