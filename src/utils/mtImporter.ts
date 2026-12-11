import * as XLSX from 'xlsx';
import {
  EntryCategory,
  TradeDirection,
  TradingEntry,
  TradingSession,
} from '../types/trading';
import { getTodayISO } from './tradingMath';

export interface MTParseResult {
  formatLabel: 'MT5' | 'MT4' | 'JOURNAL_CSV';
  xauusdEntries: TradingEntry[];
  otherTradeEntries: TradingEntry[];
  cashflowEntries: TradingEntry[];
  skippedRows: number;
}

function sanitizeId(raw: string, fallbackPrefix = 'mt'): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 110);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}-${Date.now()}`;
}

function parseNumericCell(val: unknown): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0;
  }
  if (val === null || val === undefined) return 0;
  let str = String(val)
    .trim()
    .replace(/\u2212/g, '-') // unicode minus
    .replace(/\s+/g, '');
  if (!str) return 0;

  // Handle European comma decimal (e.g. "125,50" when no dot exists) vs thousands commas ("1,250.50")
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

  const parsed = Number(str);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseMTDateAndHour(val: unknown): { date: string; hour: number | null } {
  if (typeof val === 'number' && Number.isFinite(val) && val > 20000 && val < 90000) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const y = String(parsed.y).padStart(4, '0');
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      return {
        date: `${y}-${m}-${d}`,
        hour: typeof parsed.H === 'number' ? parsed.H : null,
      };
    }
  }

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return { date: `${y}-${m}-${d}`, hour: val.getHours() };
  }

  const str = String(val ?? '').trim();
  if (!str) return { date: getTodayISO(), hour: null };

  // Match YYYY.MM.DD or YYYY-MM-DD or YYYY/MM/DD with optional HH:MM
  const ymd = str.match(/(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{1,2}))?/);
  if (ymd) {
    const y = ymd[1];
    const m = ymd[2].padStart(2, '0');
    const d = ymd[3].padStart(2, '0');
    const hour = ymd[4] !== undefined ? Math.min(23, Math.max(0, Number(ymd[4]))) : null;
    return { date: `${y}-${m}-${d}`, hour };
  }

  // Match DD.MM.YYYY or DD/MM/YYYY with optional HH:MM
  const dmy = str.match(/(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})(?:[T\s]+(\d{1,2}):(\d{1,2}))?/);
  if (dmy) {
    const p1 = Number(dmy[1]);
    const p2 = Number(dmy[2]);
    // Assume DD/MM/YYYY unless second part > 12 (US MM/DD/YYYY)
    const day = p2 > 12 ? p1 : p1;
    const month = p2 > 12 ? p1 : p2;
    const realMonth = p2 > 12 ? p1 : month;
    const realDay = p2 > 12 ? p2 : day;
    const hour = dmy[4] !== undefined ? Math.min(23, Math.max(0, Number(dmy[4]))) : null;
    return {
      date: `${dmy[3]}-${String(realMonth).padStart(2, '0')}-${String(realDay).padStart(2, '0')}`,
      hour,
    };
  }

  return { date: getTodayISO(), hour: null };
}

function inferTradingSession(hour: number | null): TradingSession {
  if (hour === null || !Number.isFinite(hour)) return TradingSession.LONDON;
  if (hour >= 0 && hour < 8) return TradingSession.ASIAN;
  if (hour >= 8 && hour < 13) return TradingSession.LONDON;
  if (hour >= 13 && hour < 17) return TradingSession.OVERLAP;
  return TradingSession.NEW_YORK;
}

function isGoldSymbol(symbol: string): boolean {
  const s = symbol.trim().toUpperCase();
  return s.includes('XAU') || s.includes('GOLD');
}

function normHeader(cell: unknown): string {
  return String(cell ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

interface MTColumns {
  ticketIdx: number;
  openTimeIdx: number;
  closeTimeIdx: number;
  typeIdx: number;
  directionIdx: number; // MT5 Deals "Direction" (in / out)
  symbolIdx: number;
  volumeIdx: number;
  openPriceIdx: number;
  closePriceIdx: number;
  commissionIdx: number;
  taxesIdx: number;
  swapIdx: number;
  profitIdx: number;
  commentIdx: number;
}

function detectMTColumns(headerRow: unknown[]): MTColumns | null {
  const cols = headerRow.map(normHeader);
  const typeIdx = cols.findIndex((c) => c === 'type');
  const profitIdx = cols.findIndex((c) => c === 'profit' || c === 'p/l' || c === 'net profit');
  if (typeIdx === -1 || profitIdx === -1) return null;

  const ticketIdx = cols.findIndex(
    (c) => c === 'position' || c === 'ticket' || c === 'deal' || c === 'order',
  );
  const symbolIdx = cols.findIndex((c) => c === 'symbol' || c === 'item' || c === 'pair');
  const volumeIdx = cols.findIndex((c) => c === 'volume' || c === 'size' || c === 'lots' || c === 'lot');
  const directionIdx = cols.findIndex((c) => c === 'direction');

  const timeIndices = cols
    .map((c, idx) => ({ c, idx }))
    .filter((x) => x.c === 'time' || x.c === 'open time' || x.c === 'close time');

  const openTimeCol = cols.findIndex((c) => c === 'open time');
  const closeTimeCol = cols.findIndex((c) => c === 'close time');
  const openTimeIdx = openTimeCol !== -1 ? openTimeCol : (timeIndices[0]?.idx ?? -1);
  const closeTimeIdx =
    closeTimeCol !== -1
      ? closeTimeCol
      : timeIndices.length > 1
        ? timeIndices[1].idx
        : openTimeIdx;

  const priceIndices = cols
    .map((c, idx) => ({ c, idx }))
    .filter((x) => x.c === 'price' || x.c === 'open price' || x.c === 'close price');

  const openPriceIdx = priceIndices[0]?.idx ?? -1;
  const closePriceIdx = priceIndices.length > 1 ? priceIndices[1].idx : -1;

  const commissionIdx = cols.findIndex((c) => c.startsWith('comm'));
  const taxesIdx = cols.findIndex((c) => c.startsWith('tax'));
  const swapIdx = cols.findIndex((c) => c === 'swap' || c === 'swaps');
  const commentIdx = cols.findIndex((c) => c === 'comment' || c === 'note');

  if (openTimeIdx === -1 && closeTimeIdx === -1) return null;

  return {
    ticketIdx,
    openTimeIdx,
    closeTimeIdx,
    typeIdx,
    directionIdx,
    symbolIdx,
    volumeIdx,
    openPriceIdx,
    closePriceIdx,
    commissionIdx,
    taxesIdx,
    swapIdx,
    profitIdx,
    commentIdx,
  };
}

function buildRowObject(
  row: unknown[],
  cols: MTColumns,
  activeAccountId: string,
  rowIndex: number,
  sourceTag: 'MT5' | 'MT4',
): {
  kind: 'XAUUSD' | 'OTHER_TRADE' | 'CASHFLOW' | 'SKIP';
  entry?: TradingEntry;
} {
  const rawType = normHeader(cols.typeIdx >= 0 ? row[cols.typeIdx] : '');
  if (!rawType) return { kind: 'SKIP' };

  // Skip MT5 summary/header lines
  if (
    rawType === 'type' ||
    rawType.startsWith('total') ||
    rawType.startsWith('summary') ||
    rawType.startsWith('closed p/l')
  ) {
    return { kind: 'SKIP' };
  }

  const rawTicket = cols.ticketIdx >= 0 ? String(row[cols.ticketIdx] ?? '').trim() : '';
  const rawSymbol = cols.symbolIdx >= 0 ? String(row[cols.symbolIdx] ?? '').trim() : '';
  const rawComment = cols.commentIdx >= 0 ? String(row[cols.commentIdx] ?? '').trim() : '';

  const timeVal =
    (cols.closeTimeIdx >= 0 ? row[cols.closeTimeIdx] : undefined) ||
    (cols.openTimeIdx >= 0 ? row[cols.openTimeIdx] : undefined);
  const { date, hour } = parseMTDateAndHour(timeVal);

  const profit = parseNumericCell(row[cols.profitIdx]);
  const commission = cols.commissionIdx >= 0 ? parseNumericCell(row[cols.commissionIdx]) : 0;
  const swap = cols.swapIdx >= 0 ? parseNumericCell(row[cols.swapIdx]) : 0;
  const taxes = cols.taxesIdx >= 0 ? parseNumericCell(row[cols.taxesIdx]) : 0;

  // Handle Balance / Deposit / Withdrawal rows
  if (rawType === 'balance' || rawType === 'deposit' || rawType === 'withdrawal') {
    if (profit === 0) return { kind: 'SKIP' };
    const isDeposit = rawType === 'deposit' || (rawType !== 'withdrawal' && profit >= 0);
    const idSeed = rawTicket ? `mt-bal-${rawTicket}` : `mt-bal-${date}-${rowIndex}-${Math.round(Math.abs(profit * 100))}`;
    return {
      kind: 'CASHFLOW',
      entry: {
        id: sanitizeId(idSeed, 'mt-bal'),
        accountId: activeAccountId,
        date,
        category: isDeposit ? EntryCategory.DEPOSIT : EntryCategory.WITHDRAWAL,
        direction: TradeDirection.NONE,
        session: TradingSession.GENERAL,
        lotSize: 0,
        grossAmount: isDeposit ? Math.abs(profit) : -Math.abs(profit),
        fee: 0,
        setup: isDeposit ? 'ដាក់ប្រាក់ Broker' : 'ដកប្រាក់ Broker',
        note: rawComment ? `${sourceTag}: ${rawComment}`.slice(0, 500) : `${sourceTag} Balance #${rawTicket || rowIndex}`,
        emotion: '',
        mistakeTag: '',
        chartUrl: '',
      },
    };
  }

  const isBuy = rawType === 'buy' || rawType.startsWith('buy ');
  const isSell = rawType === 'sell' || rawType.startsWith('sell ');
  if (!isBuy && !isSell) {
    // Skip pending orders (buy limit, sell stop, etc.), credit, canceled
    return { kind: 'SKIP' };
  }

  // If parsing MT5 Deals table, skip opening "in" deals with 0 profit/swap/commission
  if (cols.directionIdx >= 0) {
    const dir = normHeader(row[cols.directionIdx]);
    if (dir === 'in' && profit === 0 && swap === 0) {
      return { kind: 'SKIP' };
    }
  }

  const direction = isBuy ? TradeDirection.BUY : TradeDirection.SELL;
  const lotSize = Math.max(0, parseNumericCell(cols.volumeIdx >= 0 ? row[cols.volumeIdx] : 0));
  const entryPrice = cols.openPriceIdx >= 0 ? parseNumericCell(row[cols.openPriceIdx]) : 0;
  const exitPrice = cols.closePriceIdx >= 0 ? parseNumericCell(row[cols.closePriceIdx]) : 0;

  // Compute exact gross & fee so (grossAmount - fee) === (profit + commission + swap + taxes)
  const netFeeImpact = commission + swap + taxes;
  let grossAmount = Number(profit.toFixed(2));
  let fee = 0;
  if (netFeeImpact <= 0) {
    fee = Number(Math.abs(netFeeImpact).toFixed(2));
  } else {
    grossAmount = Number((profit + netFeeImpact).toFixed(2));
    fee = 0;
  }

  const gold = !rawSymbol || isGoldSymbol(rawSymbol);
  let pips: number | undefined;
  if (gold && entryPrice > 0 && exitPrice > 0) {
    const diff = direction === TradeDirection.BUY ? exitPrice - entryPrice : entryPrice - exitPrice;
    pips = Math.round(diff * 10);
  }

  const idSeed = rawTicket
    ? `mt-${rawTicket}`
    : `mt-${date}-${rowIndex}-${Math.round(Math.abs(profit * 100))}`;

  const noteParts = [
    rawSymbol ? rawSymbol.toUpperCase() : 'XAUUSD',
    rawTicket ? `#${rawTicket}` : '',
    rawComment,
  ].filter(Boolean);

  const entry: TradingEntry = {
    id: sanitizeId(idSeed, 'mt'),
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
    setup: `${sourceTag} Imported`,
    note: noteParts.join(' · ').slice(0, 500),
    emotion: '',
    mistakeTag: '',
    chartUrl: '',
  };

  return {
    kind: gold ? 'XAUUSD' : 'OTHER_TRADE',
    entry,
  };
}

export async function parseMTReportFile(
  file: File,
  activeAccountId: string,
): Promise<MTParseResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });

  const xauusdEntries: TradingEntry[] = [];
  const otherTradeEntries: TradingEntry[] = [];
  const cashflowEntries: TradingEntry[] = [];
  const seenIds = new Set<string>();
  let skippedRows = 0;
  let detectedFormat: 'MT5' | 'MT4' | 'JOURNAL_CSV' = 'MT5';

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      raw: true,
    });
    if (!Array.isArray(matrix) || matrix.length === 0) continue;

    let activeCols: MTColumns | null = null;
    let currentSection: 'POSITIONS' | 'DEALS' | 'ORDERS' | 'MT4_CLOSED' | 'UNKNOWN' = 'UNKNOWN';
    let hasPositionsSection = false;

    // First pass: check if this sheet has a "Positions" section (MT5)
    for (let r = 0; r < matrix.length; r++) {
      const firstCell = normHeader(matrix[r]?.[0]);
      if (firstCell === 'positions') {
        hasPositionsSection = true;
        break;
      }
    }

    for (let r = 0; r < matrix.length; r++) {
      const row = matrix[r];
      if (!Array.isArray(row) || row.every((c) => String(c ?? '').trim() === '')) {
        continue;
      }

      const firstCell = normHeader(row[0]);

      // Track MT5 / MT4 section boundaries
      if (firstCell === 'positions') {
        currentSection = 'POSITIONS';
        activeCols = null;
        detectedFormat = 'MT5';
        continue;
      }
      if (firstCell === 'orders' || firstCell === 'open positions' || firstCell === 'working orders') {
        currentSection = 'ORDERS';
        activeCols = null;
        continue;
      }
      if (firstCell === 'deals') {
        currentSection = 'DEALS';
        activeCols = null;
        detectedFormat = 'MT5';
        continue;
      }
      if (firstCell.startsWith('closed transactions')) {
        currentSection = 'MT4_CLOSED';
        activeCols = null;
        detectedFormat = 'MT4';
        continue;
      }
      if (firstCell.startsWith('open trades') || firstCell.startsWith('summary') || firstCell.startsWith('closed p/l')) {
        activeCols = null;
        continue;
      }

      // Detect column header rows
      const maybeHeader = detectMTColumns(row);
      if (maybeHeader) {
        activeCols = maybeHeader;
        const headerTexts = row.map(normHeader);
        if (headerTexts.includes('position') || headerTexts.includes('deal')) {
          detectedFormat = 'MT5';
        } else if (headerTexts.includes('ticket') && headerTexts.includes('item')) {
          detectedFormat = 'MT4';
        }
        continue;
      }

      if (!activeCols) continue;
      if (currentSection === 'ORDERS') continue;

      const parsed = buildRowObject(
        row,
        activeCols,
        activeAccountId,
        r,
        detectedFormat === 'MT4' ? 'MT4' : 'MT5',
      );

      if (parsed.kind === 'SKIP' || !parsed.entry) {
        skippedRows += 1;
        continue;
      }

      // In MT5 reports with BOTH Positions and Deals, take trades from Positions
      // and take only balance (deposit/withdrawal) rows from Deals to avoid duplicating trades.
      if (hasPositionsSection && currentSection === 'DEALS' && parsed.kind !== 'CASHFLOW') {
        continue;
      }

      if (seenIds.has(parsed.entry.id)) continue;
      seenIds.add(parsed.entry.id);

      if (parsed.kind === 'XAUUSD') {
        xauusdEntries.push(parsed.entry);
      } else if (parsed.kind === 'OTHER_TRADE') {
        otherTradeEntries.push(parsed.entry);
      } else if (parsed.kind === 'CASHFLOW') {
        cashflowEntries.push(parsed.entry);
      }
    }
  }

  return {
    formatLabel: detectedFormat,
    xauusdEntries,
    otherTradeEntries,
    cashflowEntries,
    skippedRows,
  };
}
