import {
  EntryCategory,
  TradeDirection,
  TradingEntry,
  TradingSession,
} from '../types/trading';
import { MTParseResult } from './mtImporter';
import { getTodayISO } from './tradingMath';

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

function sanitizeId(raw: string, fallbackPrefix = 'mt'): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 110);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}-${Date.now()}`;
}

function isGoldSymbol(symbol: string): boolean {
  const s = symbol.trim().toUpperCase();
  return s.includes('XAU') || s.includes('GOLD');
}

function inferTradingSession(hour: number): TradingSession {
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return TradingSession.LONDON;
  if (hour >= 0 && hour < 8) return TradingSession.ASIAN;
  if (hour >= 8 && hour < 13) return TradingSession.LONDON;
  if (hour >= 13 && hour < 17) return TradingSession.OVERLAP;
  return TradingSession.NEW_YORK;
}

async function compressScreenshotForOCR(
  file: File,
): Promise<{ mimeType: string; data: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  // Load into Image to resize oversized mobile screenshots cleanly while keeping numbers sharp
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Invalid image format'));
    image.src = dataUrl;
  });

  const maxSide = 1600;
  let { width, height } = img;
  if (width > maxSide || height > maxSide) {
    if (width >= height) {
      height = Math.round((height * maxSide) / width);
      width = maxSide;
    } else {
      width = Math.round((width * maxSide) / height);
      height = maxSide;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas unavailable');
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const outputUrl = canvas.toDataURL('image/jpeg', 0.88);
  const commaIdx = outputUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? outputUrl.slice(commaIdx + 1) : outputUrl;
  return {
    mimeType: 'image/jpeg',
    data: base64,
  };
}

export async function scanMTScreenshots(
  files: File[],
  activeAccountId: string,
): Promise<MTParseResult> {
  const selected = files.slice(0, 5);
  if (selected.length === 0) {
    throw new Error('No screenshot selected');
  }

  const compressedImages = await Promise.all(selected.map(compressScreenshotForOCR));

  const res = await fetch('/api/parse-mt-screenshot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      images: compressedImages,
      defaultDate: getTodayISO(),
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    trades?: ExtractedMTTrade[];
    error?: string;
  };

  if (!res.ok) {
    throw new Error(payload.error || `Server error (${res.status})`);
  }

  const rawTrades = Array.isArray(payload.trades) ? payload.trades : [];
  const xauusdEntries: TradingEntry[] = [];
  const otherTradeEntries: TradingEntry[] = [];
  const cashflowEntries: TradingEntry[] = [];
  const seenIds = new Set<string>();
  let skippedRows = 0;

  rawTrades.forEach((item, idx) => {
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(String(item.date || ''))
      ? String(item.date)
      : getTodayISO();
    const cleanTicket = String(item.ticket || '').replace(/[#\s]/g, '').trim();
    const profit = Number(item.profit) || 0;
    const commission = Number(item.commission) || 0;
    const swap = Number(item.swap) || 0;

    if (item.type === 'DEPOSIT' || item.type === 'WITHDRAWAL') {
      if (profit === 0) {
        skippedRows += 1;
        return;
      }
      const isDeposit = item.type === 'DEPOSIT' || profit > 0;
      const idSeed = cleanTicket
        ? `mt-bal-${cleanTicket}`
        : `mt-img-bal-${cleanDate}-${isDeposit ? 'dep' : 'wd'}-${Math.round(Math.abs(profit) * 100)}-${idx}`;
      const id = sanitizeId(idSeed, 'mt-bal');
      if (seenIds.has(id)) return;
      seenIds.add(id);

      cashflowEntries.push({
        id,
        accountId: activeAccountId,
        date: cleanDate,
        category: isDeposit ? EntryCategory.DEPOSIT : EntryCategory.WITHDRAWAL,
        direction: TradeDirection.NONE,
        session: TradingSession.GENERAL,
        lotSize: 0,
        grossAmount: isDeposit ? Math.abs(profit) : -Math.abs(profit),
        fee: 0,
        setup: isDeposit ? 'ដាក់ប្រាក់ Broker' : 'ដកប្រាក់ Broker',
        note: cleanTicket ? `MT5 Photo #${cleanTicket}` : 'MT5 Photo Balance',
        emotion: '',
        mistakeTag: '',
        chartUrl: '',
      });
      return;
    }

    if (item.type !== 'BUY' && item.type !== 'SELL') {
      skippedRows += 1;
      return;
    }

    const direction = item.type === 'BUY' ? TradeDirection.BUY : TradeDirection.SELL;
    const symbol = String(item.symbol || 'XAUUSD').trim().toUpperCase();
    const lotSize = Math.max(0, Number(item.lotSize) || 0);
    const entryPrice = Math.max(0, Number(item.entryPrice) || 0);
    const exitPrice = Math.max(0, Number(item.exitPrice) || 0);

    const netFeeImpact = commission + swap;
    let grossAmount = Number(profit.toFixed(2));
    let fee = 0;
    if (netFeeImpact <= 0) {
      fee = Number(Math.abs(netFeeImpact).toFixed(2));
    } else {
      grossAmount = Number((profit + netFeeImpact).toFixed(2));
      fee = 0;
    }

    const gold = !symbol || isGoldSymbol(symbol);
    let pips: number | undefined;
    if (gold && entryPrice > 0 && exitPrice > 0) {
      const diff = direction === TradeDirection.BUY ? exitPrice - entryPrice : entryPrice - exitPrice;
      pips = Math.round(diff * 10);
    }

    const idSeed = cleanTicket
      ? `mt-${cleanTicket}`
      : `mt-img-${cleanDate}-${symbol}-${item.type}-${Math.round(lotSize * 100)}-${Math.round(entryPrice * 100)}-${Math.round(profit * 100)}`;
    let id = sanitizeId(idSeed, 'mt-img');
    if (seenIds.has(id)) {
      id = sanitizeId(`${id}-${idx}`, 'mt-img');
    }
    seenIds.add(id);

    const noteParts = [
      symbol || 'XAUUSD',
      cleanTicket ? `#${cleanTicket}` : 'MT5 Photo',
    ].filter(Boolean);

    const entry: TradingEntry = {
      id,
      accountId: activeAccountId,
      date: cleanDate,
      category: EntryCategory.TRADE,
      direction,
      session: inferTradingSession(Number(item.hour)),
      lotSize: Number(lotSize.toFixed(2)),
      ...(entryPrice > 0 ? { entryPrice } : {}),
      ...(exitPrice > 0 ? { exitPrice } : {}),
      ...(pips !== undefined ? { pips } : {}),
      grossAmount,
      fee,
      setup: 'MT5 Photo Import',
      note: noteParts.join(' · ').slice(0, 500),
      emotion: '',
      mistakeTag: '',
      chartUrl: '',
    };

    if (gold) {
      xauusdEntries.push(entry);
    } else {
      otherTradeEntries.push(entry);
    }
  });

  return {
    formatLabel: 'MT5',
    xauusdEntries,
    otherTradeEntries,
    cashflowEntries,
    skippedRows,
  };
}
