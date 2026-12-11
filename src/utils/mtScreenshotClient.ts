import { createWorker } from 'tesseract.js';
import {
  EntryCategory,
  TradeDirection,
  TradingEntry,
  TradingSession,
} from '../types/trading';
import { MTParseResult } from './mtImporter';
import { getTodayISO } from './tradingMath';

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

function normalizeNumberToken(raw: string): number {
  let str = raw
    .trim()
    .replace(/[−–—]/g, '-')
    .replace(/\s+/g, '')
    .replace(/O/g, '0');
  if (!str) return 0;

  // Handle comma decimal vs thousands separator
  if (str.includes(',') && !str.includes('.')) {
    const parts = str.split(',');
    if (parts.length === 2 && parts[1].length <= 3) {
      str = `${parts[0]}.${parts[1]}`;
    } else {
      str = str.replace(/,/g, '');
    }
  } else {
    str = str.replace(/,/g, '');
  }
  const n = Number(str);
  return Number.isFinite(n) ? n : 0;
}

function normalizeSymbolToken(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9._-]/g, '');
  if (/^XAU[A-Z0-9]{2,4}$/.test(cleaned) || cleaned.includes('XAUVSD') || cleaned.includes('XAUU5D')) {
    return cleaned.replace('XAUVSD', 'XAUUSD').replace('XAUU5D', 'XAUUSD');
  }
  return cleaned || 'XAUUSD';
}

async function preprocessScreenshotForOCR(file: File): Promise<HTMLCanvasElement> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Invalid image file'));
    image.src = dataUrl;
  });

  // Upscale mobile screenshots to improve decimal dot & minus sign recognition
  const scale = img.width < 1200 ? 2 : 1;
  const maxDim = 2600;
  let width = Math.round(img.width * scale);
  let height = Math.round(img.height * scale);
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  // Measure average brightness to auto-invert dark-mode MT5 screenshots
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;
  let sumLuma = 0;
  const sampleCount = Math.max(1, Math.floor(d.length / 16));
  for (let i = 0; i < d.length; i += 16) {
    sumLuma += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  }
  const avgLuma = sumLuma / sampleCount;
  const isDarkMode = avgLuma < 128;

  const contrast = 1.3;
  const intercept = 128 * (1 - contrast);

  for (let i = 0; i < d.length; i += 4) {
    let luma = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (isDarkMode) {
      luma = 255 - luma;
    }
    const enhanced = Math.min(255, Math.max(0, luma * contrast + intercept));
    d[i] = enhanced;
    d[i + 1] = enhanced;
    d[i + 2] = enhanced;
  }
  ctx.putImageData(imgData, 0, 0);

  return canvas;
}

const SUMMARY_LINE_RE =
  /^(profit|deposit|withdrawal|credit|swap|commission|balance|trades|positions|orders|deals)\s*[:]/i;
const TRADE_ANCHOR_RE =
  /\b([A-Z]{4,10}(?:[._-][A-Z0-9]{1,5})?)\b[,\s]+(buy|sell)\b(?:\s+(?:in|out))?[,\s]+([0-9O]+(?:[.,][0-9]+)?)/i;
const BALANCE_ANCHOR_RE = /^(balance|deposit|withdrawal)\b(?![\s]*:)/i;
const DATE_TIME_RE =
  /(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::\d{2})?)?/;
const PRICE_ARROW_RE =
  /(\d{1,5}[.,]\d{1,5})\s*(?:->|→|=>|»|›|>|~|=|to|\s[-–—]\s|[-–—])\s*(\d{1,5}[.,]\d{1,5})/;
const PRICE_LOOSE_PAIR_RE =
  /(?<![+-])(\d{2,5}[.,]\d{1,5})\s+(?:[^0-9+\-\s]{1,3}\s+)?(?<![+-])(\d{2,5}[.,]\d{1,5})/;

function extractEntryExitPrices(blockLines: string[]): {
  entryPrice: number;
  exitPrice: number;
  matchedSlice: string;
} {
  for (const ln of blockLines) {
    if (SUMMARY_LINE_RE.test(ln)) continue;
    if (/^(s\s*\/\s*l|t\s*\/\s*p|sl|tp|comm|swap|id|order)/i.test(ln)) continue;

    const withoutDt = ln.replace(DATE_TIME_RE, ' ');
    const arrowMatch = withoutDt.match(PRICE_ARROW_RE);
    if (arrowMatch) {
      const p1 = Number(normalizeNumberToken(arrowMatch[1]).toFixed(5));
      const p2 = Number(normalizeNumberToken(arrowMatch[2]).toFixed(5));
      if (p1 > 0 && p2 > 0 && Math.abs(p1 - p2) / Math.max(p1, p2) < 0.25) {
        return { entryPrice: p1, exitPrice: p2, matchedSlice: arrowMatch[0] };
      }
    }

    const withoutAnchor = withoutDt.replace(TRADE_ANCHOR_RE, ' ');
    const looseMatch = withoutAnchor.match(PRICE_LOOSE_PAIR_RE);
    if (looseMatch) {
      const p1 = Number(normalizeNumberToken(looseMatch[1]).toFixed(5));
      const p2 = Number(normalizeNumberToken(looseMatch[2]).toFixed(5));
      if (p1 > 0 && p2 > 0 && Math.abs(p1 - p2) / Math.max(p1, p2) < 0.15) {
        return { entryPrice: p1, exitPrice: p2, matchedSlice: looseMatch[0] };
      }
    }
  }
  return { entryPrice: 0, exitPrice: 0, matchedSlice: '' };
}

function extractTrailingMoneyValues(line: string, priceSliceToStrip = ''): number[] {
  // Remove date/time, price range, and trade anchor first so we don't confuse prices/dates with P&L
  let cleaned = line
    .replace(DATE_TIME_RE, ' ')
    .replace(PRICE_ARROW_RE, ' ')
    .replace(TRADE_ANCHOR_RE, ' ');
  if (priceSliceToStrip) {
    cleaned = cleaned.replace(priceSliceToStrip, ' ');
  }

  const matches = cleaned.match(/[+-−–]?\s*\d{1,3}(?:[ \u00A0]\d{3})*(?:[.,]\d{2})|[+-−–]?\s*\d+[.,]\d{2}/g);
  if (!matches) return [];
  return matches.map(normalizeNumberToken).filter((n) => Number.isFinite(n));
}

function parseOCRTextToResults(
  fullText: string,
  activeAccountId: string,
): {
  xauusdEntries: TradingEntry[];
  otherTradeEntries: TradingEntry[];
  cashflowEntries: TradingEntry[];
  skippedRows: number;
} {
  const lines = fullText
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/[−–]/g, '-'))
    .filter((l) => l.length > 0);

  interface RawBlock {
    kind: 'TRADE' | 'BALANCE';
    lines: string[];
  }

  const blocks: RawBlock[] = [];
  let current: RawBlock | null = null;

  for (const line of lines) {
    if (SUMMARY_LINE_RE.test(line)) {
      current = null;
      continue;
    }

    if (TRADE_ANCHOR_RE.test(line)) {
      if (current) blocks.push(current);
      current = { kind: 'TRADE', lines: [line] };
      continue;
    }

    if (BALANCE_ANCHOR_RE.test(line)) {
      if (current) blocks.push(current);
      current = { kind: 'BALANCE', lines: [line] };
      continue;
    }

    if (current && current.lines.length < 4) {
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);

  const xauusdEntries: TradingEntry[] = [];
  const otherTradeEntries: TradingEntry[] = [];
  const cashflowEntries: TradingEntry[] = [];
  const seenIds = new Set<string>();
  let skippedRows = 0;
  const fallbackDate = getTodayISO();

  blocks.forEach((block, idx) => {
    const joined = block.lines.join(' \n ');

    // Date & Hour
    const dtMatch = joined.match(DATE_TIME_RE);
    let date = fallbackDate;
    let hour = -1;
    if (dtMatch) {
      const y = dtMatch[1];
      const m = dtMatch[2].padStart(2, '0');
      const d = dtMatch[3].padStart(2, '0');
      date = `${y}-${m}-${d}`;
      if (dtMatch[4] !== undefined) {
        hour = Math.min(23, Math.max(0, Number(dtMatch[4])));
      }
    }

    if (block.kind === 'BALANCE') {
      const anchorMatch = block.lines[0].match(BALANCE_ANCHOR_RE);
      const kindWord = (anchorMatch?.[1] || 'balance').toLowerCase();
      const nums = extractTrailingMoneyValues(block.lines.join(' '));
      const amount = nums[nums.length - 1] ?? 0;
      if (amount === 0) {
        skippedRows += 1;
        return;
      }
      const isDeposit = kindWord === 'deposit' || (kindWord !== 'withdrawal' && amount > 0);
      const id = sanitizeId(
        `mt-img-bal-${date}-${isDeposit ? 'dep' : 'wd'}-${Math.round(Math.abs(amount) * 100)}`,
        'mt-bal',
      );
      if (seenIds.has(id)) return;
      seenIds.add(id);

      cashflowEntries.push({
        id,
        accountId: activeAccountId,
        date,
        category: isDeposit ? EntryCategory.DEPOSIT : EntryCategory.WITHDRAWAL,
        direction: TradeDirection.NONE,
        session: TradingSession.GENERAL,
        lotSize: 0,
        grossAmount: isDeposit ? Math.abs(amount) : -Math.abs(amount),
        fee: 0,
        setup: isDeposit ? 'ដាក់ប្រាក់ Broker' : 'ដកប្រាក់ Broker',
        note: 'MT5 Photo Balance',
        emotion: '',
        mistakeTag: '',
        chartUrl: '',
      });
      return;
    }

    // TRADE block
    const anchor = block.lines[0].match(TRADE_ANCHOR_RE);
    if (!anchor) {
      skippedRows += 1;
      return;
    }

    const symbol = normalizeSymbolToken(anchor[1]);
    const direction =
      anchor[2].toLowerCase() === 'buy' ? TradeDirection.BUY : TradeDirection.SELL;
    const lotSize = Math.max(0, normalizeNumberToken(anchor[3]));

    const { entryPrice, exitPrice, matchedSlice } = extractEntryExitPrices(block.lines);

    // Commission & swap if expanded in screenshot
    let commission = 0;
    let swap = 0;
    for (const ln of block.lines) {
      if (/comm/i.test(ln)) {
        const vals = extractTrailingMoneyValues(ln, matchedSlice);
        if (vals.length > 0) commission = vals[vals.length - 1];
      } else if (/swap/i.test(ln)) {
        const vals = extractTrailingMoneyValues(ln, matchedSlice);
        if (vals.length > 0) swap = vals[vals.length - 1];
      }
    }

    // Extract Profit: scan lines skipping commission/swap/SL/TP lines
    const profitCandidates: number[] = [];
    for (const ln of block.lines) {
      if (/^(s\s*\/\s*l|t\s*\/\s*p|sl|tp|comm|swap|id|order)/i.test(ln)) continue;
      const vals = extractTrailingMoneyValues(ln, matchedSlice);
      for (const v of vals) {
        profitCandidates.push(v);
      }
    }

    if (profitCandidates.length === 0) {
      skippedRows += 1;
      return;
    }

    let profit = profitCandidates[profitCandidates.length - 1];

    // Mathematical sign verification using entry vs exit price if both exist
    if (entryPrice > 0 && exitPrice > 0) {
      const priceDiff =
        direction === TradeDirection.BUY ? exitPrice - entryPrice : entryPrice - exitPrice;
      if (priceDiff < -0.25 && profit > 0) {
        profit = -Math.abs(profit);
      } else if (priceDiff > 0.25 && profit < 0 && Math.abs(profit) > 1) {
        profit = Math.abs(profit);
      }
    }

    const netFeeImpact = commission + swap;
    let grossAmount = Number(profit.toFixed(2));
    let fee = 0;
    if (netFeeImpact <= 0) {
      fee = Number(Math.abs(netFeeImpact).toFixed(2));
    } else {
      grossAmount = Number((profit + netFeeImpact).toFixed(2));
      fee = 0;
    }

    const gold = isGoldSymbol(symbol);
    let pips: number | undefined;
    if (gold && entryPrice > 0 && exitPrice > 0) {
      const diff =
        direction === TradeDirection.BUY ? exitPrice - entryPrice : entryPrice - exitPrice;
      pips = Math.round(diff * 10);
    }

    const baseId = sanitizeId(
      `mt-img-${date}-${symbol}-${direction}-${Math.round(lotSize * 100)}-${Math.round(entryPrice * 100)}-${Math.round(profit * 100)}`,
      'mt-img',
    );
    const id = seenIds.has(baseId) ? `${baseId}-${idx}` : baseId;
    seenIds.add(id);

    const entry: TradingEntry = {
      id,
      accountId: activeAccountId,
      date,
      category: EntryCategory.TRADE,
      direction,
      session: inferTradingSession(hour),
      lotSize: Number(lotSize.toFixed(2)),
      ...(entryPrice > 0 ? { entryPrice } : {}),
      ...(exitPrice > 0 ? { exitPrice } : {}),
      ...(pips !== undefined ? { pips } : {}),
      grossAmount,
      fee,
      setup: 'MT5 Photo Import',
      note: `${symbol} · MT5 Photo`.slice(0, 500),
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

  return { xauusdEntries, otherTradeEntries, cashflowEntries, skippedRows };
}

export async function scanMTScreenshots(
  files: File[],
  activeAccountId: string,
  onProgress?: (percent: number) => void,
): Promise<MTParseResult> {
  const selected = files.slice(0, 5);
  if (selected.length === 0) {
    throw new Error('No screenshot selected');
  }

  onProgress?.(5);

  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(Math.min(95, Math.max(10, Math.round(m.progress * 90))));
      }
    },
  });

  try {
    const texts: string[] = [];
    for (let i = 0; i < selected.length; i++) {
      const canvas = await preprocessScreenshotForOCR(selected[i]);
      const {
        data: { text },
      } = await worker.recognize(canvas);
      texts.push(text || '');
      onProgress?.(Math.min(98, Math.round(((i + 1) / selected.length) * 95)));
    }

    const merged = parseOCRTextToResults(texts.join('\n'), activeAccountId);
    onProgress?.(100);
    return {
      formatLabel: 'MT5',
      ...merged,
    };
  } finally {
    await worker.terminate();
  }
}
