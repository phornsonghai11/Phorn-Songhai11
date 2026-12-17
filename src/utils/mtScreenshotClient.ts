import { PSM, createWorker } from 'tesseract.js';
import {
  EntryCategory,
  TradeDirection,
  TradingEntry,
  TradingSession,
} from '../types/trading';
import { MTParseResult } from './mtImporter';
import { getTodayISO } from './tradingMath';

export interface MTPhotoScanResult extends MTParseResult {
  imageIndexById: Record<string, number>;
  warningsById: Record<string, string>;
  overlapDuplicatesRemoved: number;
  scannedFileCount: number;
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

function normalizeNumberToken(raw: string): number {
  let str = raw
    .trim()
    .replace(/[−–—]/g, '-')
    .replace(/\s+/g, '')
    .replace(/O/g, '0');
  if (!str) return 0;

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
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[¢€]/g, 'C')
    .replace(/[^A-Z0-9._-]/g, '');
  if (/^XAU[A-Z0-9]{2,5}$/.test(cleaned) || cleaned.includes('XAUVSD') || cleaned.includes('XAUU5D')) {
    return cleaned.replace('XAUVSD', 'XAUUSD').replace('XAUU5D', 'XAUUSD');
  }
  return cleaned || 'XAUUSD';
}

interface PreprocessedImage {
  canvas: HTMLCanvasElement;
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
}

async function preprocessScreenshotForOCR(file: File): Promise<PreprocessedImage> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Invalid image file'));
      image.src = objectUrl;
    });

    // Only upscale genuinely low-res images; HD mobile screenshots (800px+) are sharper at native 1x
    const scale = img.width < 750 ? 2 : 1;
    const maxDim = 2200;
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

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    // Measure average brightness to detect dark-mode vs light-mode MT5 screenshots
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;
    let sumLuma = 0;
    const sampleCount = Math.max(1, Math.floor(d.length / 16));
    for (let i = 0; i < d.length; i += 16) {
      sumLuma += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    }
    const avgLuma = sumLuma / sampleCount;
    const isDarkMode = avgLuma < 128;

    // Use max/min RGB channel so red loss numbers (-109.30) and blue buy text stay crisp dark on white,
    // with gentle pivot=190 & contrast=1.22 so anti-aliased 1 vs 7 stroke edges remain undistorted.
    const contrast = 1.22;
    const pivot = 190;

    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const val = isDarkMode ? 255 - Math.max(r, g, b) : Math.min(r, g, b);
      const enhanced = Math.min(255, Math.max(0, (val - pivot) * contrast + pivot));
      d[i] = enhanced;
      d[i + 1] = enhanced;
      d[i + 2] = enhanced;
    }
    ctx.putImageData(imgData, 0, 0);

    return {
      canvas,
      pixels: d,
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const SUMMARY_LINE_RE =
  /^(profit|deposit|withdrawal|credit|swap|commission|balance|trades|positions|orders|deals)\b\s*(?::|(?![\s\S]*\d{4}[.\-/]\d{1,2}[.\-/]\d{1,2})[+-−–—\d\s.,]*$)/i;
const TRADE_ANCHOR_RE =
  /\b([A-Z]{4,10}[a-z0-9¢€]{0,4}(?:[._-][A-Z0-9]{1,5})?)[,\s]+(buy|sell)\b(?:\s+(?:in|out))?[,\s]+([0-9O]+(?:[.,][0-9O]+)?)/i;
const BALANCE_ANCHOR_RE = /^(balance|deposit|withdrawal)\b(?![\s]*:)/i;
const DATE_TIME_RE =
  /(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::\d{2})?)?/;

// Supports optional space thousands separator in prices, e.g. "4 519.16 -> 4 530.20"
const PRICE_NUM_PART = '(\\d{1,3}(?:[ \\u00A0]\\d{3})*[.,]\\d{1,5}|\\d{1,5}[.,]\\d{1,5})';
const PRICE_ARROW_RE = new RegExp(
  `${PRICE_NUM_PART}\\s*(?:->|→|=>|»|›|>|~|=|to|\\s[-–—]\\s|[-–—])\\s*${PRICE_NUM_PART}`,
);
const PRICE_LOOSE_PAIR_RE = new RegExp(
  `(?<![+-])${PRICE_NUM_PART}\\s+(?:[^0-9+\\-\\s]{1,3}\\s+)?(?<![+-])${PRICE_NUM_PART}`,
);

interface OCRVisualLine {
  text: string;
  leftText: string;
  rightText: string;
}

function normalizeOCRLineText(raw: string): string {
  return raw
    .trim()
    .replace(/[−–]\s*(?=\d)/g, '-')
    .replace(/^[−–]\s+(?=\d)/, '-');
}

function extractEntryExitPrices(blockLines: OCRVisualLine[]): {
  entryPrice: number;
  exitPrice: number;
  matchedSlice: string;
} {
  for (const ln of blockLines) {
    const candidate = ln.leftText || ln.text;
    if (SUMMARY_LINE_RE.test(candidate)) continue;
    if (/^(s\s*\/\s*l|t\s*\/\s*p|sl|tp|comm|swap|id|order)/i.test(candidate)) continue;

    const withoutDt = candidate.replace(DATE_TIME_RE, ' ');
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
  let cleaned = line
    .replace(DATE_TIME_RE, ' ')
    .replace(PRICE_ARROW_RE, ' ')
    .replace(TRADE_ANCHOR_RE, ' ');
  if (priceSliceToStrip) {
    cleaned = cleaned.replace(priceSliceToStrip, ' ');
  }

  const matches = cleaned.match(
    /[+-−–]?\s*\d{1,3}(?:[ \u00A0]\d{3})*(?:[.,]\d{2})|[+-−–]?\s*\d+[.,]\d{2}/g,
  );
  if (!matches) return [];
  return matches.map(normalizeNumberToken).filter((n) => Number.isFinite(n));
}

function isSamePrice(value: number, entryPrice: number, exitPrice: number): boolean {
  if (entryPrice > 0 && Math.abs(value - entryPrice) < 0.02) return true;
  if (exitPrice > 0 && Math.abs(value - exitPrice) < 0.02) return true;
  return false;
}

function parseVisualLinesToResults(
  visualLines: OCRVisualLine[],
  activeAccountId: string,
  imageIndex: number,
  batchStamp: string,
  seenIds: Set<string>,
): {
  xauusdEntries: TradingEntry[];
  otherTradeEntries: TradingEntry[];
  cashflowEntries: TradingEntry[];
  skippedRows: number;
  warningsById: Record<string, string>;
  imageIndexById: Record<string, number>;
} {
  interface RawBlock {
    kind: 'TRADE' | 'BALANCE';
    lines: OCRVisualLine[];
  }

  const blocks: RawBlock[] = [];
  let current: RawBlock | null = null;

  for (const rawLine of visualLines) {
    const lineText = normalizeOCRLineText(rawLine.text);
    if (!lineText) continue;

    const line: OCRVisualLine = {
      text: lineText,
      leftText: normalizeOCRLineText(rawLine.leftText),
      rightText: normalizeOCRLineText(rawLine.rightText),
    };

    if (SUMMARY_LINE_RE.test(line.text)) {
      current = null;
      continue;
    }

    if (TRADE_ANCHOR_RE.test(line.text)) {
      if (current) blocks.push(current);
      current = { kind: 'TRADE', lines: [line] };
      continue;
    }

    if (BALANCE_ANCHOR_RE.test(line.text)) {
      if (current) blocks.push(current);
      current = { kind: 'BALANCE', lines: [line] };
      continue;
    }

    if (current && current.lines.length < 7) {
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);

  const xauusdEntries: TradingEntry[] = [];
  const otherTradeEntries: TradingEntry[] = [];
  const cashflowEntries: TradingEntry[] = [];
  const warningsById: Record<string, string> = {};
  const imageIndexById: Record<string, number> = {};
  let skippedRows = 0;
  const fallbackDate = getTodayISO();

  blocks.forEach((block, idx) => {
    const joined = block.lines.map((l) => l.text).join(' \n ');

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
      // Summary lines have no date; real Balance/Deposit/Withdrawal entries always carry YYYY.MM.DD
      if (!dtMatch) {
        skippedRows += 1;
        return;
      }
      const anchorMatch = block.lines[0].text.match(BALANCE_ANCHOR_RE);
      const kindWord = (anchorMatch?.[1] || 'balance').toLowerCase();

      const rightNums = block.lines.flatMap((l) => extractTrailingMoneyValues(l.rightText));
      const allNums =
        rightNums.length > 0
          ? rightNums
          : extractTrailingMoneyValues(block.lines.map((l) => l.text).join(' '));
      const amount = allNums[allNums.length - 1] ?? 0;
      if (amount === 0) {
        skippedRows += 1;
        return;
      }
      const isDeposit = kindWord === 'deposit' || (kindWord !== 'withdrawal' && amount > 0);
      let id = sanitizeId(
        `mt-img-bal-${batchStamp}-${imageIndex}-${idx}-${date}-${isDeposit ? 'dep' : 'wd'}-${Math.round(Math.abs(amount) * 100)}`,
        'mt-bal',
      );
      let salt = 1;
      while (seenIds.has(id)) {
        id = sanitizeId(`${id}-${salt++}`, 'mt-bal');
      }
      seenIds.add(id);

      imageIndexById[id] = imageIndex;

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
    const anchor = block.lines[0].text.match(TRADE_ANCHOR_RE);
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
      if (/comm/i.test(ln.text)) {
        const vals = extractTrailingMoneyValues(ln.rightText || ln.text, matchedSlice);
        if (vals.length > 0) commission = vals[vals.length - 1];
      } else if (/swap/i.test(ln.text)) {
        const vals = extractTrailingMoneyValues(ln.rightText || ln.text, matchedSlice);
        if (vals.length > 0) swap = vals[vals.length - 1];
      }
    }

    // Prefer 2D right-aligned column values so left-column prices can NEVER be mistaken for P&L
    const rightProfitCandidates: number[] = [];
    const fallbackProfitCandidates: number[] = [];

    for (let li = 0; li < block.lines.length; li++) {
      const ln = block.lines[li];
      if (/^(s\s*\/\s*l|t\s*\/\s*p|sl|tp|comm|swap|id|order)/i.test(ln.text)) continue;

      if (ln.rightText) {
        const rVals = extractTrailingMoneyValues(ln.rightText, matchedSlice);
        for (const v of rVals) {
          if (!isSamePrice(v, entryPrice, exitPrice)) {
            rightProfitCandidates.push(v);
          }
        }
      }

      const fVals = extractTrailingMoneyValues(ln.text, matchedSlice);
      for (const v of fVals) {
        if (!isSamePrice(v, entryPrice, exitPrice)) {
          fallbackProfitCandidates.push(v);
        }
      }
    }

    const profitCandidates =
      rightProfitCandidates.length > 0 ? rightProfitCandidates : fallbackProfitCandidates;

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

    let id = sanitizeId(
      `mt-img-${batchStamp}-${imageIndex}-${idx}-${date}-${symbol}-${direction}-${Math.round(lotSize * 100)}-${Math.round(profit * 100)}`,
      'mt-img',
    );
    let salt = 1;
    while (seenIds.has(id)) {
      id = sanitizeId(`${id}-${salt++}`, 'mt-img');
    }
    seenIds.add(id);

    let warning = '';
    if (lotSize <= 0) {
      warning = 'Lot = 0';
    } else if (entryPrice <= 0 || exitPrice <= 0) {
      warning = 'ខ្វះតម្លៃចូល/បិទ';
    } else if (gold) {
      const diff =
        direction === TradeDirection.BUY ? exitPrice - entryPrice : entryPrice - exitPrice;
      const expectedUsd = diff * lotSize * 100;
      const expectedCent = expectedUsd / 100;
      const tolUsd = Math.max(12, Math.abs(expectedUsd) * 0.35);
      const tolCent = Math.max(0.25, Math.abs(expectedCent) * 0.35);
      if (Math.abs(profit - expectedUsd) > tolUsd && Math.abs(profit - expectedCent) > tolCent) {
        warning = 'តម្លៃមិនស៊ីនឹង P&L';
      }
    }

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

    if (warning) {
      warningsById[id] = warning;
    }
    imageIndexById[id] = imageIndex;

    if (gold) {
      xauusdEntries.push(entry);
    } else {
      otherTradeEntries.push(entry);
    }
  });

  return {
    xauusdEntries,
    otherTradeEntries,
    cashflowEntries,
    skippedRows,
    warningsById,
    imageIndexById,
  };
}

interface RecognizedSymbolLike {
  text?: string;
  confidence?: number;
  bbox?: { x0: number; y0: number; x1: number; y1: number };
}

interface RecognizedWordLike {
  text?: string;
  confidence?: number;
  bbox?: { x0: number; y0: number; x1: number; y1: number };
  symbols?: RecognizedSymbolLike[];
}

function disambiguateOneAndSevenSymbol(
  sym: RecognizedSymbolLike,
  medianWideDigitWidth: number,
  pixels: Uint8ClampedArray,
  canvasWidth: number,
  canvasHeight: number,
): string {
  const ch = String(sym.text || '');
  if ((ch !== '1' && ch !== '7') || !sym.bbox) return ch;

  const x0 = Math.max(0, Math.floor(sym.bbox.x0));
  const y0 = Math.max(0, Math.floor(sym.bbox.y0));
  const x1 = Math.min(canvasWidth, Math.ceil(sym.bbox.x1));
  const y1 = Math.min(canvasHeight, Math.ceil(sym.bbox.y1));
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < 3 || h < 10) return ch;

  const wh = w / h;
  const relW = medianWideDigitWidth > 0 ? w / medianWideDigitWidth : 0;

  // Analyze dark-ink geometry on white-background preprocessed canvas
  const topEnd = y0 + Math.max(2, Math.floor(h * 0.24));
  const botStart = y0 + Math.floor(h * 0.72);
  let topInkSum = 0;
  let topXWeighted = 0;
  let topColsHit = 0;
  for (let x = x0; x < x1; x++) {
    let colMaxInk = 0;
    for (let y = y0; y < topEnd; y++) {
      const gray = pixels[(y * canvasWidth + x) * 4];
      const ink = Math.max(0, 210 - gray) / 210;
      if (ink > colMaxInk) colMaxInk = ink;
      topInkSum += ink;
      topXWeighted += ink * ((x - x0 + 0.5) / w);
    }
    if (colMaxInk > 0.22) topColsHit += 1;
  }

  let botInkSum = 0;
  let botXWeighted = 0;
  let botLeftInk = 0;
  let botLeftCount = 0;
  let botRightInk = 0;
  let botRightCount = 0;
  for (let x = x0; x < x1; x++) {
    const nx = (x - x0 + 0.5) / w;
    for (let y = botStart; y < y1; y++) {
      const gray = pixels[(y * canvasWidth + x) * 4];
      const ink = Math.max(0, 210 - gray) / 210;
      botInkSum += ink;
      botXWeighted += ink * nx;
      if (nx < 0.52) {
        botLeftInk += ink;
        botLeftCount += 1;
      } else if (nx >= 0.58) {
        botRightInk += ink;
        botRightCount += 1;
      }
    }
  }

  if (topInkSum <= 0.05 || botInkSum <= 0.05) return ch;

  const topXCenter = topXWeighted / topInkSum;
  const botXCenter = botXWeighted / botInkSum;
  const topSpanRatio = topColsHit / w;
  const botLeftAvg = botLeftCount > 0 ? botLeftInk / botLeftCount : 0;
  const botRightAvg = botRightCount > 0 ? botRightInk / botRightCount : 0;

  if (ch === '7') {
    const isNarrowLikeOne = wh <= 0.42 || (relW > 0 && relW <= 0.7);
    const stemOnRightLikeOne =
      botXCenter >= topXCenter - 0.03 || botRightAvg >= botLeftAvg * 1.1;
    if (isNarrowLikeOne && stemOnRightLikeOne) {
      return '1';
    }
  } else {
    const isWideLikeSeven = wh >= 0.47 && (relW === 0 || relW >= 0.8);
    const slantedSevenShape =
      topSpanRatio >= 0.72 &&
      botXCenter <= topXCenter - 0.09 &&
      botLeftAvg > botRightAvg * 1.25;
    if (isWideLikeSeven && slantedSevenShape) {
      return '7';
    }
  }

  return ch;
}

function correctNumericWordOneSeven(
  word: RecognizedWordLike,
  lineWideMedianW: number,
  pixels: Uint8ClampedArray | null,
  canvasWidth: number,
  canvasHeight: number,
): string {
  const rawText = String(word.text || '').trim();
  if (!pixels || !rawText || !/[17]/.test(rawText) || !/^[0-9.,:+-]+$/.test(rawText)) {
    return rawText;
  }
  const syms = word.symbols || [];
  if (syms.length === 0 || syms.map((s) => String(s.text || '')).join('') !== rawText) {
    return rawText;
  }

  const wordWideWidths = syms
    .filter((s) => /[02345689]/.test(String(s.text || '')) && s.bbox)
    .map((s) => (s.bbox?.x1 ?? 0) - (s.bbox?.x0 ?? 0))
    .filter((w) => w > 0)
    .sort((a, b) => a - b);

  const medW =
    wordWideWidths.length > 0
      ? wordWideWidths[Math.floor(wordWideWidths.length / 2)]
      : lineWideMedianW;

  return syms
    .map((s) => disambiguateOneAndSevenSymbol(s, medW, pixels, canvasWidth, canvasHeight))
    .join('');
}

function extractVisualLinesFromRecognition(
  data: {
    text?: string;
    blocks?: Array<{
      paragraphs?: Array<{
        lines?: Array<{
          text?: string;
          words?: RecognizedWordLike[];
        }>;
      }>;
    }> | null;
  },
  preprocessed: PreprocessedImage,
): OCRVisualLine[] {
  const imageWidth = preprocessed.width;
  const imageHeight = preprocessed.height;
  const pixels = preprocessed.pixels;
  const visualLines: OCRVisualLine[] = [];

  // Collect ALL words across all blocks and cluster strictly by horizontal yCenter so
  // dense scrolled screenshots (which lack the top Summary divider) can NEVER split into
  // separate left/right columns and scramble prices or P&L across rows.
  const allBoundedWords: Array<{ word: RecognizedWordLike; yCenter: number; h: number }> = [];
  if (Array.isArray(data.blocks) && data.blocks.length > 0) {
    for (const block of data.blocks) {
      for (const para of block.paragraphs || []) {
        for (const line of para.lines || []) {
          for (const w of line.words || []) {
            const wt = String(w.text || '').trim();
            if (!wt || !w.bbox) continue;
            allBoundedWords.push({
              word: w,
              yCenter: (w.bbox.y0 + w.bbox.y1) / 2,
              h: Math.max(8, w.bbox.y1 - w.bbox.y0),
            });
          }
        }
      }
    }
  }

  if (allBoundedWords.length > 0) {
    allBoundedWords.sort((a, b) => a.yCenter - b.yCenter);

    interface RowCluster {
      items: Array<{ word: RecognizedWordLike; yCenter: number; h: number }>;
      avgY: number;
      avgH: number;
    }
    const rows: RowCluster[] = [];
    for (const item of allBoundedWords) {
      const lastRow = rows[rows.length - 1];
      if (lastRow && Math.abs(item.yCenter - lastRow.avgY) <= Math.max(8, lastRow.avgH * 0.55)) {
        const n = lastRow.items.length;
        lastRow.avgY = (lastRow.avgY * n + item.yCenter) / (n + 1);
        lastRow.avgH = (lastRow.avgH * n + item.h) / (n + 1);
        lastRow.items.push(item);
      } else {
        rows.push({ items: [item], avgY: item.yCenter, avgH: item.h });
      }
    }

    for (const row of rows) {
      const rawWords = row.items
        .map((it) => it.word)
        .sort((a, b) => (a.bbox?.x0 ?? 0) - (b.bbox?.x0 ?? 0));

      const lineWideWidths = rawWords
        .flatMap((w) => w.symbols || [])
        .filter((s) => /[02345689]/.test(String(s.text || '')) && s.bbox)
        .map((s) => (s.bbox?.x1 ?? 0) - (s.bbox?.x0 ?? 0))
        .filter((w) => w > 0)
        .sort((a, b) => a - b);
      const lineWideMedianW =
        lineWideWidths.length > 0 ? lineWideWidths[Math.floor(lineWideWidths.length / 2)] : 0;

      const words = rawWords.map((w) => ({
        bbox: w.bbox,
        text: correctNumericWordOneSeven(w, lineWideMedianW, pixels, imageWidth, imageHeight),
      }));

      const correctedLineText = words.map((w) => w.text).join(' ');
      if (!correctedLineText) continue;

      if (imageWidth > 0) {
        const firstX0 = words[0].bbox?.x0 ?? 0;
        if (firstX0 >= imageWidth * 0.58) {
          visualLines.push({
            text: correctedLineText,
            leftText: '',
            rightText: correctedLineText,
          });
          continue;
        }

        let bestGapIdx = -1;
        let bestGapWidth = imageWidth * 0.1;
        for (let wi = 0; wi < words.length - 1; wi++) {
          const curX1 = words[wi].bbox?.x1 ?? 0;
          const nextX0 = words[wi + 1].bbox?.x0 ?? 0;
          const gap = nextX0 - curX1;
          if (nextX0 >= imageWidth * 0.48 && gap > bestGapWidth) {
            bestGapWidth = gap;
            bestGapIdx = wi;
          }
        }

        if (bestGapIdx !== -1) {
          const leftWords = words.slice(0, bestGapIdx + 1).map((w) => w.text);
          const rightWords = words.slice(bestGapIdx + 1).map((w) => w.text);
          visualLines.push({
            text: correctedLineText,
            leftText: leftWords.join(' '),
            rightText: rightWords.join(' '),
          });
        } else {
          visualLines.push({
            text: correctedLineText,
            leftText: correctedLineText,
            rightText: '',
          });
        }
      } else {
        visualLines.push({
          text: correctedLineText,
          leftText: correctedLineText,
          rightText: '',
        });
      }
    }
  }

  if (visualLines.length === 0 && data.text) {
    for (const raw of data.text.split(/\r?\n/)) {
      const trimmed = raw.trim();
      if (trimmed) {
        visualLines.push({ text: trimmed, leftText: trimmed, rightText: '' });
      }
    }
  }

  return visualLines;
}

export async function scanMTScreenshots(
  files: File[],
  activeAccountId: string,
  onProgress?: (percent: number) => void,
): Promise<MTPhotoScanResult> {
  const selected = files.slice(0, 8);
  if (selected.length === 0) {
    throw new Error('No screenshot selected');
  }

  onProgress?.(4);

  let currentFileIdx = 0;
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        const overall = ((currentFileIdx + m.progress) / selected.length) * 92 + 5;
        onProgress?.(Math.min(97, Math.max(5, Math.round(overall))));
      }
    },
  });

  try {
    await worker.setParameters({
      user_defined_dpi: '300',
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
    });

    const allXauusd: TradingEntry[] = [];
    const allOther: TradingEntry[] = [];
    const allCashflow: TradingEntry[] = [];
    const warningsById: Record<string, string> = {};
    const imageIndexById: Record<string, number> = {};
    let totalSkipped = 0;
    let overlapDuplicatesRemoved = 0;

    const batchStamp = Date.now().toString(36);
    const sharedSeenIds = new Set<string>();

    for (let i = 0; i < selected.length; i++) {
      currentFileIdx = i;
      const preprocessed = await preprocessScreenshotForOCR(selected[i]);
      try {
        const { data } = await worker.recognize(
          preprocessed.canvas,
          {},
          { blocks: true, text: true },
        );
        const visualLines = extractVisualLinesFromRecognition(data, preprocessed);
        const parsed = parseVisualLinesToResults(
          visualLines,
          activeAccountId,
          i,
          batchStamp,
          sharedSeenIds,
        );

        allXauusd.push(...parsed.xauusdEntries);
        allOther.push(...parsed.otherTradeEntries);
        allCashflow.push(...parsed.cashflowEntries);
        totalSkipped += parsed.skippedRows;

        Object.assign(warningsById, parsed.warningsById);
        Object.assign(imageIndexById, parsed.imageIndexById);
      } finally {
        // Release canvas backing buffer immediately to prevent mobile Chrome RAM exhaustion on >2 images
        preprocessed.canvas.width = 0;
        preprocessed.canvas.height = 0;
      }

      onProgress?.(Math.min(98, Math.round(((i + 1) / selected.length) * 94 + 4)));
      if (i < selected.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
    }

    onProgress?.(100);
    return {
      formatLabel: 'MT5',
      xauusdEntries: allXauusd,
      otherTradeEntries: allOther,
      cashflowEntries: allCashflow,
      skippedRows: totalSkipped,
      warningsById,
      imageIndexById,
      overlapDuplicatesRemoved,
      scannedFileCount: selected.length,
    };
  } finally {
    await worker.terminate();
  }
}
