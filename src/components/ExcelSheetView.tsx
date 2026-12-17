import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Camera,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Server,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CurrencySettings,
  EntryCategory,
  PeriodStats,
  TargetSettings,
  TradeDirection,
  TradingEntry,
  TradingSession,
} from '../types/trading';
import {
  EMOTION_GROUPS,
  EMOTION_PRESETS,
  MISTAKE_GROUPS,
  MISTAKE_PRESETS,
  SETUP_PRESETS,
  exportToCSV,
  exportToExcelWorkbook,
  filterNonDuplicateEntries,
  formatPercent,
  formatPrimaryMoney,
  formatSecondaryKHR,
  formatSignedPrimaryMoney,
  formatUSD,
  getEntryFingerprint,
  getNetAmount,
  getScreenshotMap,
  getTodayISO,
} from '../utils/tradingMath';
import { MTParseResult, parseMTReportFile } from '../utils/mtImporter';
import { scanMTScreenshots } from '../utils/mtScreenshotClient';
import { NumberInput } from './NumberInput';
import { useLanguage } from '../contexts/LanguageContext';

interface ExcelSheetViewProps {
  entries: TradingEntry[];
  allEntries: TradingEntry[];
  targets: TargetSettings;
  stats: PeriodStats;
  currency: CurrencySettings;
  accountName: string;
  activeAccountId: string;
  onUpdateEntry: (id: string, patch: Partial<TradingEntry>) => void;
  onEditEntry: (entry: TradingEntry) => void;
  onDeleteEntry: (id: string) => void;
  onDeleteEntriesBatch?: (ids: string[]) => void;
  onQuickAddRow: () => void;
  onImportEntries: (imported: TradingEntry[], options?: { allowDuplicates?: boolean }) => void;
  onOpenMt5AutoSync?: () => void;
  mt5AutoSyncPendingCount?: number;
  mt5AutoSyncConnected?: boolean;
}

interface ScannedImportSummary {
  entries: TradingEntry[];
  skippedDuplicates: number;
  otherSkippedCount: number;
}

interface ScanReviewState {
  rows: TradingEntry[];
  imageIndexById: Record<string, number>;
  warningsById: Record<string, string>;
  skippedDuplicates: number;
  otherSkippedCount: number;
  scannedFileCount: number;
}

function recomputeScanRowWarning(entry: TradingEntry): string | undefined {
  if (entry.category !== EntryCategory.TRADE) return undefined;
  if (!Number.isFinite(entry.lotSize) || entry.lotSize <= 0) return 'Lot = 0';
  if (
    typeof entry.entryPrice !== 'number' ||
    entry.entryPrice <= 0 ||
    typeof entry.exitPrice !== 'number' ||
    entry.exitPrice <= 0
  ) {
    return 'ខ្វះតម្លៃទិញ/លក់';
  }
  const upperNote = (entry.note || '').toUpperCase();
  const isGold =
    upperNote.includes('XAU') || upperNote.includes('GOLD') || entry.setup === 'MT5 Photo Import';
  if (!isGold) return undefined;

  const diff =
    entry.direction === TradeDirection.BUY
      ? entry.exitPrice - entry.entryPrice
      : entry.entryPrice - entry.exitPrice;
  const expectedUsd = diff * entry.lotSize * 100;
  const expectedCent = expectedUsd / 100;
  const tolUsd = Math.max(12, Math.abs(expectedUsd) * 0.35);
  const tolCent = Math.max(0.25, Math.abs(expectedCent) * 0.35);
  if (
    Math.abs(entry.grossAmount - expectedUsd) > tolUsd &&
    Math.abs(entry.grossAmount - expectedCent) > tolCent
  ) {
    return 'តម្លៃមិនស៊ីនឹង P&L';
  }
  return undefined;
}

const formatPriceLabel = (price?: number): string => {
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return '';
  return price >= 50 ? price.toFixed(2) : Number(price.toFixed(5)).toString();
};

const PriceCellInput: React.FC<{
  value?: number;
  disabled?: boolean;
  onChange: (value?: number) => void;
}> = ({ value, disabled = false, onChange }) => {
  const [draft, setDraft] = React.useState<string>(() => formatPriceLabel(value));
  const [focused, setFocused] = React.useState(false);

  React.useEffect(() => {
    if (!focused) {
      setDraft(formatPriceLabel(value));
    }
  }, [value, focused]);

  if (disabled) {
    return <span className="block px-2 text-right text-slate-300">-</span>;
  }

  return (
    <input
      type="number"
      step="any"
      min={0}
      value={draft}
      placeholder="—"
      onFocus={(e) => {
        setFocused(true);
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw.trim() === '') {
          onChange(undefined);
          return;
        }
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed > 0) {
          onChange(parsed);
        }
      }}
      onBlur={() => {
        setFocused(false);
        const raw = draft.trim();
        if (!raw) {
          setDraft('');
          onChange(undefined);
          return;
        }
        const parsed = Number(raw);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          setDraft(formatPriceLabel(value));
          return;
        }
        setDraft(formatPriceLabel(parsed));
        if (parsed !== value) {
          onChange(parsed);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      className="w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 text-right font-mono tabular-nums text-slate-700"
    />
  );
};

type SortKey = 'date' | 'net' | 'lotSize' | 'grossAmount';

export const ExcelSheetView: React.FC<ExcelSheetViewProps> = ({
  entries,
  allEntries,
  targets,
  stats,
  currency,
  accountName,
  activeAccountId,
  onUpdateEntry,
  onEditEntry,
  onDeleteEntry,
  onDeleteEntriesBatch,
  onQuickAddRow,
  onImportEntries,
  onOpenMt5AutoSync,
  mt5AutoSyncPendingCount = 0,
  mt5AutoSyncConnected = false,
}) => {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortAsc, setSortAsc] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [isScanningPhoto, setIsScanningPhoto] = useState(false);
  const [scanProgress, setScanProgress] = useState<number>(0);
  const [mtPreview, setMtPreview] = useState<MTParseResult | null>(null);
  const [scanReview, setScanReview] = useState<ScanReviewState | null>(null);
  const [lastScannedImport, setLastScannedImport] = useState<ScannedImportSummary | null>(null);
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(() => new Set());
  const [includeOtherSymbols, setIncludeOtherSymbols] = useState(false);
  const [includeMtCashflow, setIncludeMtCashflow] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mtInputRef = useRef<HTMLInputElement>(null);
  const mtPhotoInputRef = useRef<HTMLInputElement>(null);

  const screenshotMap = useMemo(() => getScreenshotMap(), [entries]);

  // Calculate cumulative equity chronologically for all entries so each row shows real balance after that entry
  const equityMap = useMemo(() => {
    const chrono = [...allEntries].sort((a, b) => a.date.localeCompare(b.date));
    let running = targets.startingCapital;
    const map = new Map<string, number>();
    for (const item of chrono) {
      running += getNetAmount(item);
      map.set(item.id, running);
    }
    return map;
  }, [allEntries, targets.startingCapital]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = entries.filter((e) => {
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        e.date.includes(q) ||
        e.setup.toLowerCase().includes(q) ||
        e.note.toLowerCase().includes(q) ||
        (e.emotion || '').toLowerCase().includes(q) ||
        (e.mistakeTag || '').toLowerCase().includes(q) ||
        e.direction.toLowerCase().includes(q) ||
        e.session.toLowerCase().includes(q)
      );
    });

    return filtered.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'date') cmp = a.date.localeCompare(b.date);
      else if (sortKey === 'net') cmp = getNetAmount(a) - getNetAmount(b);
      else if (sortKey === 'lotSize') cmp = a.lotSize - b.lotSize;
      else if (sortKey === 'grossAmount') cmp = a.grossAmount - b.grossAmount;
      return sortAsc ? cmp : -cmp;
    });
  }, [entries, search, categoryFilter, sortKey, sortAsc]);

  const totals = useMemo(() => {
    let lots = 0;
    let gross = 0;
    let fees = 0;
    let net = 0;
    for (const r of rows) {
      lots += Number(r.lotSize) || 0;
      gross += r.grossAmount;
      fees += Math.abs(r.fee);
      net += getNetAmount(r);
    }
    const pct = targets.startingCapital > 0 ? (net / targets.startingCapital) * 100 : 0;
    return { lots, gross, fees, net, pct };
  }, [rows, targets.startingCapital]);

  const scanReviewSummary = useMemo(() => {
    if (!scanReview) return null;
    let tradeCount = 0;
    let totalLots = 0;
    let totalNet = 0;
    let winCount = 0;
    let lossCount = 0;

    const existingFps = new Set(allEntries.map((e) => getEntryFingerprint(e)));
    const reviewFpCounts = new Map<string, number>();
    for (const r of scanReview.rows) {
      const fp = getEntryFingerprint(r);
      reviewFpCounts.set(fp, (reviewFpCounts.get(fp) ?? 0) + 1);
    }

    const matchIds = new Set<string>();
    for (const r of scanReview.rows) {
      const fp = getEntryFingerprint(r);
      if (existingFps.has(fp) || (reviewFpCounts.get(fp) ?? 0) > 1) {
        matchIds.add(r.id);
      }
      if (r.category === EntryCategory.TRADE) {
        tradeCount += 1;
        totalLots += Number(r.lotSize) || 0;
        const net = getNetAmount(r);
        totalNet += net;
        if (net >= 0) winCount += 1;
        else lossCount += 1;
      }
    }
    return { tradeCount, totalLots, totalNet, winCount, lossCount, matchIds };
  }, [scanReview, allEntries]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(!sortAsc);
    else {
      setSortKey(key);
      setSortAsc(false);
    }
  };

  const selectedVisibleIds = useMemo(
    () => rows.filter((r) => selectedRowIds.has(r.id)).map((r) => r.id),
    [rows, selectedRowIds],
  );
  const allVisibleSelected = rows.length > 0 && selectedVisibleIds.length === rows.length;

  const toggleSelectAllVisible = () => {
    setSelectedRowIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const r of rows) next.delete(r.id);
      } else {
        for (const r of rows) next.add(r.id);
      }
      return next;
    });
  };

  const toggleSelectRow = (id: string) => {
    setSelectedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDeleteSelectedRows = () => {
    if (selectedVisibleIds.length === 0) return;
    const count = selectedVisibleIds.length;
    if (onDeleteEntriesBatch) {
      onDeleteEntriesBatch(selectedVisibleIds);
    } else {
      for (const id of selectedVisibleIds) {
        onDeleteEntry(id);
      }
    }
    setSelectedRowIds((prev) => {
      const next = new Set(prev);
      for (const id of selectedVisibleIds) next.delete(id);
      return next;
    });
    setImportMsg(
      t(`បានលុប ${count} ជួរដែលបានជ្រើសរើសរួចរាល់។`, `Deleted ${count} selected row(s).`),
    );
    setTimeout(() => setImportMsg(null), 4000);
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (file.name.endsWith('.json')) {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
          const normalized: TradingEntry[] = parsed.map((item, idx) => ({
            ...item,
            id: String(item.id || `imp-${Date.now()}-${idx}`),
            accountId: activeAccountId,
            date: /^\d{4}-\d{2}-\d{2}$/.test(String(item.date)) ? item.date : getTodayISO(),
            emotion: String(item.emotion || ''),
            mistakeTag: String(item.mistakeTag || ''),
            chartUrl: String(item.chartUrl || ''),
          }));
          const { freshEntries, skippedDuplicates } = filterNonDuplicateEntries(
            allEntries,
            normalized,
          );
          if (freshEntries.length > 0) {
            onImportEntries(freshEntries);
            setImportMsg(
              t(
                `បាននាំចូល ${freshEntries.length} ជួរដោយជោគជ័យ${skippedDuplicates > 0 ? ` (បិទទិន្នន័យស្ទួន ${skippedDuplicates})` : ''}!`,
                `Imported ${freshEntries.length} rows${skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicate(s) blocked)` : ''}!`,
              ),
            );
          } else {
            setImportMsg(
              t(
                `ទិន្នន័យទាំង ${normalized.length} ជួរមានរួចហើយ (បានបិទទិន្នន័យស្ទួន)។`,
                `All ${normalized.length} rows already exist (duplicates blocked).`,
              ),
            );
          }
        }
      } else {
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length < 2) {
          setImportMsg('ឯកសារ CSV មិនមានទិន្នន័យគ្រប់គ្រាន់ទេ។');
          return;
        }
        const imported: TradingEntry[] = [];
        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
          if (cols.length < 9) continue;
          imported.push({
            id: `imp-${Date.now()}-${i}`,
            accountId: activeAccountId,
            date: /^\d{4}-\d{2}-\d{2}$/.test(cols[0]) ? cols[0] : getTodayISO(),
            category: (Object.values(EntryCategory).includes(cols[1] as EntryCategory)
              ? cols[1]
              : EntryCategory.TRADE) as EntryCategory,
            direction: (Object.values(TradeDirection).includes(cols[2] as TradeDirection)
              ? cols[2]
              : TradeDirection.BUY) as TradeDirection,
            session: (Object.values(TradingSession).includes(cols[3] as TradingSession)
              ? cols[3]
              : TradingSession.LONDON) as TradingSession,
            lotSize: Number(cols[4]) || 0.1,
            entryPrice: cols[5] ? Number(cols[5]) : undefined,
            exitPrice: cols[6] ? Number(cols[6]) : undefined,
            pips: cols[7] ? Number(cols[7]) : undefined,
            grossAmount: Number(cols[8]) || 0,
            fee: Math.abs(Number(cols[9]) || 0),
            setup: cols[12] || 'Imported',
            note: cols[13] || '',
            emotion: cols[14] || '',
            mistakeTag: cols[15] || '',
            chartUrl: cols[16] || '',
          });
        }
        if (imported.length > 0) {
          const { freshEntries, skippedDuplicates } = filterNonDuplicateEntries(
            allEntries,
            imported,
          );
          if (freshEntries.length > 0) {
            onImportEntries(freshEntries);
            setImportMsg(
              t(
                `បាននាំចូល ${freshEntries.length} ជួរពី CSV${skippedDuplicates > 0 ? ` (បិទទិន្នន័យស្ទួន ${skippedDuplicates})` : ''}!`,
                `Imported ${freshEntries.length} rows from CSV${skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicate(s) blocked)` : ''}!`,
              ),
            );
          } else {
            setImportMsg(
              t(
                `ទិន្នន័យទាំង ${imported.length} ជួរពី CSV មានរួចហើយ (បានបិទទិន្នន័យស្ទួន)។`,
                `All ${imported.length} CSV rows already exist (duplicates blocked).`,
              ),
            );
          }
        }
      }
    } catch {
      setImportMsg('មិនអាចអានឯកសារបានទេ សូមពិនិត្យទម្រង់ CSV/JSON។');
    }
    e.target.value = '';
    setTimeout(() => setImportMsg(null), 4000);
  };

  const handleMtFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const result = await parseMTReportFile(file, activeAccountId);
      const totalFound =
        result.xauusdEntries.length +
        result.otherTradeEntries.length +
        result.cashflowEntries.length;
      if (totalFound === 0) {
        setImportMsg(
          t(
            'រកមិនឃើញប្រវត្តិ Trade ក្នុងឯកសារ MT4/MT5 នេះទេ។ សូមប្រាកដថាជាឯកសារ Report (.xlsx / .xls / .csv) ពី MT4 ឬ MT5។',
            'No MT4/MT5 trades found in this file. Please export History/Positions Report (.xlsx/.xls/.csv).',
          ),
        );
        setTimeout(() => setImportMsg(null), 5000);
        return;
      }
      setIncludeOtherSymbols(result.xauusdEntries.length === 0 && result.otherTradeEntries.length > 0);
      setIncludeMtCashflow(result.cashflowEntries.length > 0);
      setMtPreview(result);
    } catch {
      setImportMsg(
        t(
          'មិនអាចអានឯកសារ MT4/MT5 បានទេ សូមពិនិត្យទម្រង់ .xlsx / .xls / .csv ម្ដងទៀត។',
          'Failed to parse MT4/MT5 report file.',
        ),
      );
      setTimeout(() => setImportMsg(null), 5000);
    }
  };

  const handleMtPhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setIsScanningPhoto(true);
    setScanProgress(0);
    setImportMsg(null);
    setMtPreview(null);
    setScanReview(null);
    setLastScannedImport(null);
    try {
      const result = await scanMTScreenshots(files, activeAccountId, setScanProgress);
      const totalFound =
        result.xauusdEntries.length +
        result.otherTradeEntries.length +
        result.cashflowEntries.length;
      if (totalFound === 0) {
        setImportMsg(
          t(
            'រកមិនឃើញកំណត់ត្រា Trade ក្នុងរូបភាព Screenshot នេះទេ។ សូមប្រើរូបភាពផ្ទាំង History នៃ MT4/MT5 ដែលមើលច្បាស់។',
            'No trades found in the screenshot(s). Please upload a clear MT4/MT5 History screenshot.',
          ),
        );
        setTimeout(() => setImportMsg(null), 5500);
        return;
      }

      const useOtherTrades =
        result.xauusdEntries.length === 0 && result.otherTradeEntries.length > 0;
      const candidates: TradingEntry[] = [
        ...result.xauusdEntries,
        ...(useOtherTrades ? result.otherTradeEntries : []),
        ...result.cashflowEntries,
      ];
      const otherSkippedCount = useOtherTrades ? 0 : result.otherTradeEntries.length;

      if (candidates.length > 0) {
        setScanReview({
          rows: candidates,
          imageIndexById: result.imageIndexById,
          warningsById: result.warningsById,
          skippedDuplicates: 0,
          otherSkippedCount,
          scannedFileCount: result.scannedFileCount,
        });
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : '';
      setImportMsg(
        t(
          `មិនអាចស្កេនរូបភាព MT5 បានទេ${detail ? `: ${detail}` : '។'}`,
          `Failed to scan MT5 screenshot${detail ? `: ${detail}` : '.'}`,
        ),
      );
      setTimeout(() => setImportMsg(null), 6500);
    } finally {
      setIsScanningPhoto(false);
      setScanProgress(0);
    }
  };

  const handleUpdateReviewRow = (entryId: string, patch: Partial<TradingEntry>) => {
    setScanReview((prev) => {
      if (!prev) return null;
      const nextWarnings = { ...prev.warningsById };
      const nextRows = prev.rows.map((row) => {
        if (row.id !== entryId) return row;
        const updated: TradingEntry = { ...row, ...patch };
        if (
          updated.category === EntryCategory.TRADE &&
          typeof updated.entryPrice === 'number' &&
          updated.entryPrice > 0 &&
          typeof updated.exitPrice === 'number' &&
          updated.exitPrice > 0
        ) {
          updated.pips = Math.round(
            (updated.direction === TradeDirection.BUY
              ? updated.exitPrice - updated.entryPrice
              : updated.entryPrice - updated.exitPrice) * 10,
          );
        }
        const warn = recomputeScanRowWarning(updated);
        if (warn) nextWarnings[entryId] = warn;
        else delete nextWarnings[entryId];
        return updated;
      });
      return { ...prev, rows: nextRows, warningsById: nextWarnings };
    });
  };

  const handleRemoveReviewRow = (entryId: string) => {
    setScanReview((prev) => {
      if (!prev) return null;
      const nextRows = prev.rows.filter((r) => r.id !== entryId);
      if (nextRows.length === 0) return null;
      const nextWarnings = { ...prev.warningsById };
      delete nextWarnings[entryId];
      return { ...prev, rows: nextRows, warningsById: nextWarnings };
    });
  };

  const handleConfirmScanReview = () => {
    if (!scanReview || scanReview.rows.length === 0) return;
    onImportEntries(scanReview.rows, { allowDuplicates: true });
    setLastScannedImport({
      entries: scanReview.rows,
      skippedDuplicates: 0,
      otherSkippedCount: scanReview.otherSkippedCount,
    });
    setScanReview(null);
  };

  const handleUndoScannedImport = () => {
    if (!lastScannedImport) return;
    const ids = lastScannedImport.entries.map((entry) => entry.id);
    if (onDeleteEntriesBatch) {
      onDeleteEntriesBatch(ids);
    } else {
      for (const id of ids) {
        onDeleteEntry(id);
      }
    }
    setLastScannedImport(null);
    setImportMsg(
      t(
        `បានដកកំណត់ត្រាដែលទើបស្កេន ${ids.length} ជួរចេញវិញរួចរាល់។`,
        `Undid auto-import of ${ids.length} scanned rows.`,
      ),
    );
    setTimeout(() => setImportMsg(null), 4000);
  };

  const handleRemovePreviewRow = (entryId: string) => {
    setMtPreview((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        xauusdEntries: prev.xauusdEntries.filter((r) => r.id !== entryId),
        otherTradeEntries: prev.otherTradeEntries.filter((r) => r.id !== entryId),
        cashflowEntries: prev.cashflowEntries.filter((r) => r.id !== entryId),
      };
    });
  };

  const handleConfirmMtImport = () => {
    if (!mtPreview) return;
    const candidates: TradingEntry[] = [
      ...mtPreview.xauusdEntries,
      ...(includeOtherSymbols ? mtPreview.otherTradeEntries : []),
      ...(includeMtCashflow ? mtPreview.cashflowEntries : []),
    ];
    const { freshEntries, skippedDuplicates } = filterNonDuplicateEntries(allEntries, candidates);

    if (freshEntries.length > 0) {
      onImportEntries(freshEntries);
      setImportMsg(
        t(
          `បាននាំចូល ${freshEntries.length} ជួរពី ${mtPreview.formatLabel} ជោគជ័យ${skippedDuplicates > 0 ? ` (បិទទិន្នន័យស្ទួន ${skippedDuplicates})` : ''}!`,
          `Imported ${freshEntries.length} rows from ${mtPreview.formatLabel}${skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicate(s) blocked)` : ''}!`,
        ),
      );
    } else {
      setImportMsg(
        t(
          `កំណត់ត្រាទាំង ${candidates.length} មានរួចហើយក្នុងតារាង (បានបិទទិន្នន័យស្ទួន)។`,
          `All ${candidates.length} rows already exist in this account (duplicates blocked).`,
        ),
      );
    }
    setMtPreview(null);
    setTimeout(() => setImportMsg(null), 5000);
  };

  const netKhrTotal = formatSecondaryKHR(totals.net, currency);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      {/* Excel Toolbar */}
      <div className="p-4 border-b border-slate-200 bg-gradient-to-r from-emerald-50/70 via-white to-indigo-50/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {t('តារាង Excel កត់ត្រា XAUUSD Trading', 'XAUUSD Trading Excel Sheet')} · {accountName}
            </h2>
            <p className="text-xs text-slate-500">
              {t(
                'ចុចផ្ទាល់លើប្រអប់ណាមួយដើម្បីកែសម្រួលដូច Excel · រួមបញ្ចូល Emotion, កំហុស & រៀល (KHR)',
                'Click any cell to edit inline · Includes Psychology, Mistakes & KHR conversion',
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onQuickAddRow}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t('បន្ថែមជួរថ្មី', 'Add Row')}
          </button>

          <button
            onClick={() =>
              exportToExcelWorkbook(allEntries, targets, stats, accountName, currency.khrRate)
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {t('ទាញយក Excel (.xlsx)', 'Export Excel (.xlsx)')}
          </button>

          <button
            onClick={() => exportToCSV(rows, targets.startingCapital)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>

          <button
            onClick={() => mtPhotoInputRef.current?.click()}
            disabled={isScanningPhoto}
            title={t('ថតឬជ្រើសរូប Screenshot MT4/MT5 លើទូរស័ព្ទ (រហូតដល់ 8 រូប)', 'Upload up to 8 MT4/MT5 History screenshots')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-amber-500 to-orange-600 hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 shadow-xs"
          >
            {isScanningPhoto ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Camera className="w-3.5 h-3.5" />
            )}
            {isScanningPhoto
              ? t(`កំពុងអានរូប (${scanProgress}%)...`, `Scanning (${scanProgress}%)...`)
              : t('ស្កេនរូប MT5 (ឥតគិតថ្លៃ)', 'Scan MT5 Photo (Free)')}
          </button>
          <input
            ref={mtPhotoInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleMtPhotoSelect}
            className="hidden"
          />

          <button
            onClick={() => mtInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-300 hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            {t('នាំចូល MT4/MT5', 'Import MT4/MT5')}
          </button>
          {onOpenMt5AutoSync && (
            <button
              type="button"
              onClick={onOpenMt5AutoSync}
              title={t('ភ្ជាប់ Auto Sync ផ្ទាល់ពី MT5 Desktop / VPS', 'Connect live Auto Sync from MT5 Desktop / VPS')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-300 hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  mt5AutoSyncConnected ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                }`}
              />
              <Server className="w-3.5 h-3.5" />
              {t('Auto Sync VPS', 'Auto Sync VPS')}
              {mt5AutoSyncPendingCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold">
                  {mt5AutoSyncPendingCount}
                </span>
              )}
            </button>
          )}
          <input
            ref={mtInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.htm,.html"
            onChange={handleMtFileSelect}
            className="hidden"
          />

          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            {t('នាំចូល CSV/JSON', 'Import CSV/JSON')}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.json"
            onChange={handleFileImport}
            className="hidden"
          />
        </div>
      </div>

      {mtPreview && (
        <div className="px-4 py-3.5 bg-teal-50/90 border-b border-teal-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-teal-950">
              <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
              <span>
                {t(
                  `រកឃើញប្រវត្តិ ${mtPreview.formatLabel}: XAUUSD/GOLD ${mtPreview.xauusdEntries.length} Trades`,
                  `Detected ${mtPreview.formatLabel} History: ${mtPreview.xauusdEntries.length} XAUUSD/GOLD trades`,
                )}
              </span>
              {mtPreview.otherTradeEntries.length > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-white border border-teal-200 text-slate-700 font-semibold">
                  +{mtPreview.otherTradeEntries.length} {t('គូផ្សេងទៀត', 'other pairs')}
                </span>
              )}
              {mtPreview.cashflowEntries.length > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-white border border-teal-200 text-slate-700 font-semibold">
                  +{mtPreview.cashflowEntries.length} {t('ដាក់/ដកប្រាក់', 'deposits/withdrawals')}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-teal-900">
              {mtPreview.otherTradeEntries.length > 0 && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeOtherSymbols}
                    onChange={(e) => setIncludeOtherSymbols(e.target.checked)}
                    className="rounded border-teal-300 text-teal-600"
                  />
                  <span>
                    {t(
                      `រួមបញ្ចូលគូផ្សេង (${mtPreview.otherTradeEntries.length})`,
                      `Include other symbols (${mtPreview.otherTradeEntries.length})`,
                    )}
                  </span>
                </label>
              )}
              {mtPreview.cashflowEntries.length > 0 && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeMtCashflow}
                    onChange={(e) => setIncludeMtCashflow(e.target.checked)}
                    className="rounded border-teal-300 text-teal-600"
                  />
                    <span>
                      {t(
                        `រួមបញ្ចូលដាក់/ដកប្រាក់ (${mtPreview.cashflowEntries.length})`,
                        `Include deposits/withdrawals (${mtPreview.cashflowEntries.length})`,
                      )}
                    </span>
                  </label>
                )}
              </div>
              {(() => {
                const sampleRows = [
                  ...mtPreview.xauusdEntries,
                  ...(includeOtherSymbols ? mtPreview.otherTradeEntries : []),
                  ...(includeMtCashflow ? mtPreview.cashflowEntries : []),
                ];
                if (sampleRows.length === 0) return null;
                return (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {sampleRows.slice(0, 8).map((row) => {
                      const net = getNetAmount(row);
                      return (
                        <span
                          key={row.id}
                          className="inline-flex items-center gap-1.5 pl-2 pr-1 py-0.5 rounded-lg bg-white border border-teal-200/80 text-[11px] font-mono text-slate-700"
                        >
                          <span>{row.date}</span>
                          <span className="font-bold">
                            {row.category === EntryCategory.TRADE
                              ? `${row.direction} ${row.lotSize.toFixed(2)}`
                              : row.category}
                          </span>
                          <span
                            className={`font-bold ${
                              net >= 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {formatSignedPrimaryMoney(net, currency)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemovePreviewRow(row.id)}
                            title={t('ដកជួរនេះចេញ', 'Remove row')}
                            className="p-0.5 rounded hover:bg-slate-100 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      );
                    })}
                    {sampleRows.length > 8 && (
                      <span className="text-[11px] font-semibold text-teal-800">
                        +{sampleRows.length - 8} {t('ទៀត', 'more')}
                      </span>
                    )}
                  </div>
                );
              })()}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleConfirmMtImport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {t('បញ្ជាក់ការនាំចូល', 'Confirm Import')}
            </button>
            <button
              type="button"
              onClick={() => setMtPreview(null)}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-600 text-xs font-semibold cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              {t('បោះបង់', 'Cancel')}
            </button>
          </div>
        </div>
      )}

      {scanReview && (
        <div className="px-4 py-3.5 bg-amber-50/90 border-b border-amber-200 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-amber-950">
                <Camera className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  {t(
                    `ពិនិត្យលទ្ធផលស្កេន (${scanReview.scannedFileCount} រូប) · រកឃើញ ${scanReview.rows.length} ជួរ`,
                    `Review Scanned Trades (${scanReview.scannedFileCount} photo(s)) · ${scanReview.rows.length} rows`,
                  )}
                </span>
                {scanReview.skippedDuplicates > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-white border border-amber-200 text-slate-600 font-semibold">
                    {t(
                      `បិទស្ទួន ${scanReview.skippedDuplicates}`,
                      `${scanReview.skippedDuplicates} duplicate(s) blocked`,
                    )}
                  </span>
                )}
                {Object.keys(scanReview.warningsById).length > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 border border-rose-300 text-rose-800 font-semibold">
                    <AlertTriangle className="w-3 h-3" />
                    {t(
                      `សូមផ្ទៀងផ្ទាត់ ${Object.keys(scanReview.warningsById).length} ជួរ`,
                      `Check ${Object.keys(scanReview.warningsById).length} flagged row(s)`,
                    )}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-amber-900/85">
                {t(
                  'អ្នកអាចកែថ្ងៃ, Lot, តម្លៃទិញ/លក់ ឬចំណេញ/ខាត ផ្ទាល់ក្នុងតារាងខាងក្រោម មុនពេលចុចបញ្ចូលក្នុងតារាងធំ។',
                  'Edit date, Lot, Entry/Exit price, or P&L directly below before saving to your journal.',
                )}
              </p>
              {scanReviewSummary && (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-semibold">
                  <span className="px-2 py-0.5 rounded-md bg-white border border-amber-200 text-slate-700 font-mono">
                    {t('Trade:', 'Trades:')} {scanReviewSummary.tradeCount} ({scanReviewSummary.winCount}W / {scanReviewSummary.lossCount}L)
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-white border border-amber-200 text-slate-700 font-mono">
                    Lot: {scanReviewSummary.totalLots.toFixed(2)}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md bg-white border font-mono font-bold ${
                      scanReviewSummary.totalNet >= 0
                        ? 'border-emerald-200 text-emerald-700'
                        : 'border-rose-200 text-rose-700'
                    }`}
                  >
                    {t('សរុប Trade P&L:', 'Trade P&L Sum:')}{' '}
                    {formatSignedPrimaryMoney(scanReviewSummary.totalNet, currency)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleConfirmScanReview}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer shadow-xs"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {t(
                  `បញ្ចូលក្នុងតារាងទាំងអស់ (${scanReview.rows.length})`,
                  `Save All (${scanReview.rows.length})`,
                )}
              </button>
              <button
                type="button"
                onClick={() => setScanReview(null)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-600 text-xs font-semibold cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                {t('បោះបង់', 'Cancel')}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[360px] rounded-xl border border-amber-200/90 bg-white">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-amber-100/80 border-b border-amber-200 text-amber-950 font-semibold">
                <tr>
                  <th className="py-2 px-2.5 border-r border-amber-200/70 whitespace-nowrap">
                    {t('រូប', 'Photo')}
                  </th>
                  <th className="py-2 px-2.5 border-r border-amber-200/70 min-w-[122px]">
                    {t('ថ្ងៃ', 'Date')}
                  </th>
                  <th className="py-2 px-2.5 border-r border-amber-200/70 min-w-[82px]">
                    {t('ទិសដៅ', 'Side')}
                  </th>
                  <th className="py-2 px-2.5 border-r border-amber-200/70 text-right min-w-[74px]">
                    Lot
                  </th>
                  <th className="py-2 px-2.5 border-r border-amber-200/70 text-right min-w-[92px]">
                    {t('តម្លៃទិញ/ចូល', 'Entry ($)')}
                  </th>
                  <th className="py-2 px-2.5 border-r border-amber-200/70 text-right min-w-[92px]">
                    {t('តម្លៃលក់/បិទ', 'Exit ($)')}
                  </th>
                  <th className="py-2 px-2.5 border-r border-amber-200/70 text-right min-w-[94px]">
                    {t('ដុល / P&L ($)', 'Gross ($)')}
                  </th>
                  <th className="py-2 px-2.5 border-r border-amber-200/70 min-w-[110px]">
                    {t('ពិនិត្យ', 'Check')}
                  </th>
                  <th className="py-2 px-2 text-center w-12">{t('លុប', 'Del')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {scanReview.rows.map((row) => {
                  const isTradeRow = row.category === EntryCategory.TRADE;
                  const imgNum = (scanReview.imageIndexById[row.id] ?? 0) + 1;
                  const warn = scanReview.warningsById[row.id];
                  return (
                    <tr
                      key={row.id}
                      className={warn ? 'bg-rose-50/60 hover:bg-rose-50' : 'hover:bg-slate-50'}
                    >
                      <td className="py-1.5 px-2.5 border-r border-slate-200 whitespace-nowrap">
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px] font-semibold">
                          #{imgNum}
                        </span>
                      </td>
                      <td className="p-1 border-r border-slate-200">
                        <input
                          type="date"
                          value={row.date}
                          onChange={(e) => handleUpdateReviewRow(row.id, { date: e.target.value })}
                          className="w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-amber-500 font-mono tabular-nums text-slate-800"
                        />
                      </td>
                      <td className="p-1 border-r border-slate-200">
                        {isTradeRow ? (
                          <select
                            value={row.direction}
                            onChange={(e) =>
                              handleUpdateReviewRow(row.id, {
                                direction: e.target.value as TradeDirection,
                              })
                            }
                            className={`w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-amber-500 font-bold ${
                              row.direction === TradeDirection.BUY
                                ? 'text-emerald-700'
                                : 'text-rose-700'
                            }`}
                          >
                            <option value={TradeDirection.BUY}>BUY</option>
                            <option value={TradeDirection.SELL}>SELL</option>
                          </select>
                        ) : (
                          <span className="inline-block px-2 py-1 text-[11px] font-semibold text-indigo-700">
                            {row.category === EntryCategory.DEPOSIT
                              ? t('ដាក់ប្រាក់', 'Deposit')
                              : t('ដកប្រាក់', 'Withdraw')}
                          </span>
                        )}
                      </td>
                      <td className="p-1 border-r border-slate-200">
                        <NumberInput
                          step="0.01"
                          min={0}
                          value={row.lotSize}
                          disabled={!isTradeRow}
                          onChange={(val) => handleUpdateReviewRow(row.id, { lotSize: val })}
                          className="w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-amber-500 text-right font-mono tabular-nums text-slate-800 disabled:opacity-40"
                        />
                      </td>
                      <td className="p-1 border-r border-slate-200">
                        <PriceCellInput
                          value={row.entryPrice}
                          disabled={!isTradeRow}
                          onChange={(nextEntry) =>
                            handleUpdateReviewRow(row.id, { entryPrice: nextEntry })
                          }
                        />
                      </td>
                      <td className="p-1 border-r border-slate-200">
                        <PriceCellInput
                          value={row.exitPrice}
                          disabled={!isTradeRow}
                          onChange={(nextExit) =>
                            handleUpdateReviewRow(row.id, { exitPrice: nextExit })
                          }
                        />
                      </td>
                      <td className="p-1 border-r border-slate-200">
                        <NumberInput
                          step="any"
                          value={row.grossAmount}
                          onChange={(val) => handleUpdateReviewRow(row.id, { grossAmount: val })}
                          className={`w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-amber-500 text-right font-mono tabular-nums font-bold ${
                            row.grossAmount >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        />
                      </td>
                      <td className="py-1.5 px-2.5 border-r border-slate-200 whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          {warn ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[11px] font-semibold">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              {warn}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[11px] font-semibold">
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              OK
                            </span>
                          )}
                          {scanReviewSummary?.matchIds.has(row.id) && (
                            <span
                              title={t(
                                'មានតម្លៃដូចជួរផ្សេងទៀត (រក្សាទុកទាំងអស់ — លុបចោលបានបើស្ទួនរូប)',
                                'Same price/P&L as another row (kept all — remove if photo overlap)',
                              )}
                              className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-semibold"
                            >
                              {t('តម្លៃដូចគ្នា', 'Same')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveReviewRow(row.id)}
                          title={t('ដកជួរនេះចេញ', 'Remove row')}
                          className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {lastScannedImport && (
        <div className="px-4 py-3.5 bg-emerald-50/90 border-b border-emerald-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-emerald-950">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                {t(
                  `បានស្កេន និងបញ្ចូលក្នុងតារាងរួចរាល់: ${lastScannedImport.entries.length} កំណត់ត្រា`,
                  `Scanned & Saved ${lastScannedImport.entries.length} rows into the table`,
                )}
              </span>
              {lastScannedImport.skippedDuplicates > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-white border border-emerald-200 text-slate-600 font-semibold">
                  {t(
                    `រំលងស្ទួន ${lastScannedImport.skippedDuplicates}`,
                    `${lastScannedImport.skippedDuplicates} duplicate(s) skipped`,
                  )}
                </span>
              )}
              {lastScannedImport.otherSkippedCount > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-white border border-emerald-200 text-slate-600 font-semibold">
                  {t(
                    `រំលងគូផ្សេង ${lastScannedImport.otherSkippedCount}`,
                    `${lastScannedImport.otherSkippedCount} non-gold skipped`,
                  )}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {lastScannedImport.entries.slice(0, 10).map((row) => {
                const net = getNetAmount(row);
                const hasPrices =
                  typeof row.entryPrice === 'number' &&
                  row.entryPrice > 0 &&
                  typeof row.exitPrice === 'number' &&
                  row.exitPrice > 0;
                return (
                  <span
                    key={row.id}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-white border border-emerald-200/90 text-[11px] font-mono text-slate-700"
                  >
                    <span>{row.date}</span>
                    <span className="font-bold">
                      {row.category === EntryCategory.TRADE
                        ? `${row.direction} ${row.lotSize.toFixed(2)}`
                        : row.category}
                    </span>
                    {hasPrices && (
                      <span className="text-slate-500">
                        ({formatPriceLabel(row.entryPrice)} → {formatPriceLabel(row.exitPrice)})
                      </span>
                    )}
                    <span className={`font-bold ${net >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {formatSignedPrimaryMoney(net, currency)}
                    </span>
                  </span>
                );
              })}
              {lastScannedImport.entries.length > 10 && (
                <span className="text-[11px] font-semibold text-emerald-800">
                  +{lastScannedImport.entries.length - 10} {t('ទៀត', 'more')}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleUndoScannedImport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-rose-300 hover:bg-rose-50 text-rose-700 text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t('មិនធ្វើវិញ (Undo)', 'Undo')}
            </button>
            <button
              type="button"
              onClick={() => setLastScannedImport(null)}
              title={t('បិទ', 'Dismiss')}
              className="p-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-500 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {importMsg && (
        <div className="px-4 py-2 bg-indigo-50 border-b border-indigo-200 text-xs font-medium text-indigo-800">
          {importMsg}
        </div>
      )}

      {/* Search & Category Filter Row */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-200/70 p-1 rounded-xl">
          {[
            { id: 'ALL', label: t('ទាំងអស់', 'All') },
            { id: EntryCategory.TRADE, label: t('ជួញដូរ XAUUSD', 'XAUUSD Trades') },
            { id: EntryCategory.EXPENSE, label: t('ចំណាយ', 'Expenses') },
            { id: EntryCategory.DEPOSIT, label: t('ដាក់ប្រាក់', 'Deposits') },
            { id: EntryCategory.WITHDRAWAL, label: t('ដកប្រាក់', 'Withdrawals') },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setCategoryFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                categoryFilter === tab.id
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {selectedVisibleIds.length > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleDeleteSelectedRows}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t(
                  `លុប ${selectedVisibleIds.length} ជួរដែលបានជ្រើស`,
                  `Delete ${selectedVisibleIds.length} selected`,
                )}
              </button>
              <button
                type="button"
                onClick={() => setSelectedRowIds(new Set())}
                className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-medium cursor-pointer"
              >
                {t('បោះបង់', 'Clear')}
              </button>
            </div>
          )}

          <div className="relative flex-1 sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('ស្វែងរកតាមថ្ងៃ, Setup, កំហុស ឬចំណាំ...', 'Search by date, setup, mistake, or note...')}
              className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            />
          </div>
        </div>
      </div>

      {/* Spreadsheet Grid */}
      <div className="overflow-x-auto max-h-[600px]">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-300 text-slate-700 font-semibold">
            <tr>
              <th className="py-2.5 px-2 border-r border-slate-200 text-center w-9">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAllVisible}
                  aria-label={t('ជ្រើសទាំងអស់', 'Select all')}
                  className="rounded border-slate-300 text-indigo-600 cursor-pointer"
                />
              </th>
              <th className="py-2.5 px-2.5 border-r border-slate-200 text-center w-10">#</th>
              <th className="py-2.5 px-2.5 border-r border-slate-200 min-w-[130px]">
                <button
                  onClick={() => toggleSort('date')}
                  className="inline-flex items-center gap-1 hover:text-indigo-700 cursor-pointer"
                >
                  {t('កាលបរិច្ឆេទ', 'Date')}
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-2.5 border-r border-slate-200 min-w-[135px]">{t('ប្រភេទ', 'Type')}</th>
              <th className="py-2.5 px-2.5 border-r border-slate-200 min-w-[80px]">{t('ទិសដៅ', 'Side')}</th>
              <th className="py-2.5 px-2.5 border-r border-slate-200 min-w-[115px]">Session</th>
              <th className="py-2.5 px-2.5 border-r border-slate-200 text-right min-w-[75px]">
                <button
                  onClick={() => toggleSort('lotSize')}
                  className="inline-flex items-center gap-1 hover:text-indigo-700 cursor-pointer ml-auto"
                >
                  Lot
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-2.5 border-r border-slate-200 text-right min-w-[96px]">
                {t('តម្លៃទិញ/ចូល', 'Entry ($)')}
              </th>
              <th className="py-2.5 px-2.5 border-r border-slate-200 text-right min-w-[96px]">
                {t('តម្លៃលក់/បិទ', 'Exit ($)')}
              </th>
              <th className="py-2.5 px-2.5 border-r border-slate-200 text-right min-w-[92px]">
                <button
                  onClick={() => toggleSort('grossAmount')}
                  className="inline-flex items-center gap-1 hover:text-indigo-700 cursor-pointer ml-auto"
                >
                  {t('ដុល Gross ($)', 'Gross ($)')}
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-2.5 border-r border-slate-200 text-right min-w-[75px]">
                Fee ($)
              </th>
              <th className="py-2.5 px-2.5 border-r border-slate-200 text-right min-w-[115px]">
                <button
                  onClick={() => toggleSort('net')}
                  className="inline-flex items-center gap-1 hover:text-indigo-700 cursor-pointer ml-auto"
                >
                  {t('សុទ្ធ Net', 'Net')}
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-2.5 border-r border-slate-200 text-right min-w-[80px]">
                {t('% ដើមទុន', '% Cap')}
              </th>
              <th className="py-2.5 px-2.5 border-r border-slate-200 text-right min-w-[115px]">
                {t('សមតុល្យ', 'Equity')}
              </th>
              <th className="py-2.5 px-2.5 border-r border-slate-200 min-w-[150px]">{t('Setup / ប្រភព', 'Setup / Source')}</th>
              <th className="py-2.5 px-2.5 border-r border-slate-200 min-w-[155px]">{t('អារម្មណ៍ Emotion', 'Psychology')}</th>
              <th className="py-2.5 px-2.5 border-r border-slate-200 min-w-[160px]">{t('កំហុស Mistake', 'Mistake / Rule')}</th>
              <th className="py-2.5 px-2.5 border-r border-slate-200 min-w-[175px]">{t('កំណត់ចំណាំ (Note)', 'Notes')}</th>
              <th className="py-2.5 px-2 text-center w-24">{t('Chart / កែ / លុប', 'Actions')}</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={19} className="py-10 text-center text-slate-400">
                  {t(
                    'រកមិនឃើញទិន្នន័យត្រូវនឹងការស្វែងរកទេ។ ចុច "+ បន្ថែមជួរថ្មី" ដើម្បីកត់ត្រា។',
                    'No matching rows found. Click "+ Add Row" to create an entry.',
                  )}
                </td>
              </tr>
            ) : (
              rows.map((entry, idx) => {
                const net = getNetAmount(entry);
                const pct =
                  targets.startingCapital > 0 ? (net / targets.startingCapital) * 100 : 0;
                const equity = equityMap.get(entry.id) ?? targets.startingCapital;
                const isTrade = entry.category === EntryCategory.TRADE;
                const netKhr = formatSecondaryKHR(net, currency);
                const eqKhr = formatSecondaryKHR(equity, currency);
                const hasScreenshot = Boolean(screenshotMap[entry.id]);
                const isSelected = selectedRowIds.has(entry.id);

                return (
                  <tr
                    key={entry.id}
                    className={`hover:bg-indigo-50/35 transition-colors ${
                      isSelected
                        ? 'bg-indigo-50/75'
                        : idx % 2 === 1
                          ? 'bg-slate-50/40'
                          : 'bg-white'
                    }`}
                  >
                    <td className="py-1.5 px-2 border-r border-slate-200 text-center">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectRow(entry.id)}
                        aria-label={`Select row ${idx + 1}`}
                        className="rounded border-slate-300 text-indigo-600 cursor-pointer"
                      />
                    </td>
                    <td className="py-1.5 px-2 border-r border-slate-200 text-center font-mono text-slate-400 tabular-nums">
                      {idx + 1}
                    </td>

                    {/* Date */}
                    <td className="p-1 border-r border-slate-200">
                      <input
                        type="date"
                        value={entry.date}
                        onChange={(e) => onUpdateEntry(entry.id, { date: e.target.value })}
                        className="w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono tabular-nums text-slate-800"
                      />
                    </td>

                    {/* Category */}
                    <td className="p-1 border-r border-slate-200">
                      <select
                        value={entry.category}
                        onChange={(e) => {
                          const cat = e.target.value as EntryCategory;
                          onUpdateEntry(entry.id, {
                            category: cat,
                            direction:
                              cat === EntryCategory.TRADE
                                ? entry.direction === TradeDirection.NONE
                                  ? TradeDirection.BUY
                                  : entry.direction
                                : TradeDirection.NONE,
                            lotSize: cat === EntryCategory.TRADE ? entry.lotSize || 0.1 : 0,
                          });
                        }}
                        className="w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 font-medium"
                      >
                        <option value={EntryCategory.TRADE}>ជួញដូរ XAUUSD</option>
                        <option value={EntryCategory.EXPENSE}>ចំណាយផ្សេងៗ</option>
                        <option value={EntryCategory.DEPOSIT}>ដាក់ប្រាក់</option>
                        <option value={EntryCategory.WITHDRAWAL}>ដកប្រាក់</option>
                      </select>
                    </td>

                    {/* Direction */}
                    <td className="p-1 border-r border-slate-200">
                      {isTrade ? (
                        <select
                          value={entry.direction}
                          onChange={(e) => {
                            const nextDir = e.target.value as TradeDirection;
                            const nextPips =
                              entry.entryPrice && entry.exitPrice
                                ? Math.round(
                                    (nextDir === TradeDirection.BUY
                                      ? entry.exitPrice - entry.entryPrice
                                      : entry.entryPrice - entry.exitPrice) * 10,
                                  )
                                : entry.pips;
                            onUpdateEntry(entry.id, {
                              direction: nextDir,
                              pips: nextPips,
                            });
                          }}
                          className={`w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 font-bold ${
                            entry.direction === TradeDirection.BUY
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                          }`}
                        >
                          <option value={TradeDirection.BUY}>BUY</option>
                          <option value={TradeDirection.SELL}>SELL</option>
                        </select>
                      ) : (
                        <span className="block px-2 text-slate-400">-</span>
                      )}
                    </td>

                    {/* Session */}
                    <td className="p-1 border-r border-slate-200">
                      <select
                        value={entry.session}
                        onChange={(e) =>
                          onUpdateEntry(entry.id, { session: e.target.value as TradingSession })
                        }
                        className="w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-700"
                      >
                        <option value={TradingSession.LONDON}>London</option>
                        <option value={TradingSession.NEW_YORK}>New York</option>
                        <option value={TradingSession.OVERLAP}>LDN-NY Overlap</option>
                        <option value={TradingSession.ASIAN}>Asian</option>
                        <option value={TradingSession.GENERAL}>ទូទៅ</option>
                      </select>
                    </td>

                    {/* Lot */}
                    <td className="p-1 border-r border-slate-200">
                      <NumberInput
                        step="0.01"
                        min={0}
                        value={entry.lotSize}
                        disabled={!isTrade}
                        onChange={(val) => onUpdateEntry(entry.id, { lotSize: val })}
                        className="w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 text-right font-mono tabular-nums text-slate-800 disabled:opacity-40"
                      />
                    </td>

                    {/* Entry Price */}
                    <td className="p-1 border-r border-slate-200">
                      <PriceCellInput
                        value={entry.entryPrice}
                        disabled={!isTrade}
                        onChange={(nextEntry) => {
                          const nextPips =
                            nextEntry && entry.exitPrice
                              ? Math.round(
                                  (entry.direction === TradeDirection.BUY
                                    ? entry.exitPrice - nextEntry
                                    : nextEntry - entry.exitPrice) * 10,
                                )
                              : undefined;
                          onUpdateEntry(entry.id, { entryPrice: nextEntry, pips: nextPips });
                        }}
                      />
                    </td>

                    {/* Exit Price */}
                    <td className="p-1 border-r border-slate-200">
                      <PriceCellInput
                        value={entry.exitPrice}
                        disabled={!isTrade}
                        onChange={(nextExit) => {
                          const nextPips =
                            entry.entryPrice && nextExit
                              ? Math.round(
                                  (entry.direction === TradeDirection.BUY
                                    ? nextExit - entry.entryPrice
                                    : entry.entryPrice - nextExit) * 10,
                                )
                              : undefined;
                          onUpdateEntry(entry.id, { exitPrice: nextExit, pips: nextPips });
                        }}
                      />
                    </td>

                    {/* Gross Amount */}
                    <td className="p-1 border-r border-slate-200">
                      <NumberInput
                        step="any"
                        value={entry.grossAmount}
                        onChange={(val) => onUpdateEntry(entry.id, { grossAmount: val })}
                        className={`w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 text-right font-mono tabular-nums font-semibold ${
                          entry.grossAmount >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      />
                    </td>

                    {/* Fee */}
                    <td className="p-1 border-r border-slate-200">
                      <NumberInput
                        step="any"
                        min={0}
                        value={entry.fee}
                        onChange={(val) => onUpdateEntry(entry.id, { fee: val })}
                        className="w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 text-right font-mono tabular-nums text-slate-600"
                      />
                    </td>

                    {/* Computed Net */}
                    <td
                      className={`py-1.5 px-2.5 border-r border-slate-200 text-right font-mono tabular-nums font-bold ${
                        net >= 0 ? 'text-emerald-600 bg-emerald-50/40' : 'text-rose-600 bg-rose-50/40'
                      }`}
                    >
                      <div>{formatSignedPrimaryMoney(net, currency)}</div>
                      {netKhr && <div className="text-[10px] font-normal text-slate-500">{netKhr}</div>}
                    </td>

                    {/* Computed % */}
                    <td
                      className={`py-1.5 px-2.5 border-r border-slate-200 text-right font-mono tabular-nums font-semibold ${
                        pct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatPercent(pct, true)}
                    </td>

                    {/* Running Equity */}
                    <td className="py-1.5 px-2.5 border-r border-slate-200 text-right font-mono tabular-nums font-semibold text-indigo-700">
                      <div>{formatPrimaryMoney(equity, currency)}</div>
                      {eqKhr && (
                        <div className="text-[10px] font-normal text-slate-500">
                          {eqKhr.replace(/^\+/, '')}
                        </div>
                      )}
                    </td>

                    {/* Setup */}
                    <td className="p-1 border-r border-slate-200">
                      <input
                        type="text"
                        list="setup-presets-list"
                        value={entry.setup}
                        onChange={(e) => onUpdateEntry(entry.id, { setup: e.target.value })}
                        className="w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800"
                      />
                    </td>

                    {/* Emotion */}
                    <td className="p-1 border-r border-slate-200">
                      <select
                        value={entry.emotion || ''}
                        onChange={(e) => onUpdateEntry(entry.id, { emotion: e.target.value })}
                        className="w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-700"
                      >
                        <option value="">-- អារម្មណ៍ --</option>
                        <optgroup label="អារម្មណ៍ល្អ / មានវិន័យ">
                          {EMOTION_GROUPS.positive.map((em) => (
                            <option key={em} value={em}>
                              {em}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="អារម្មណ៍ប៉ះពាល់ការជួញដូរ">
                          {EMOTION_GROUPS.negative.map((em) => (
                            <option key={em} value={em}>
                              {em}
                            </option>
                          ))}
                        </optgroup>
                        {entry.emotion && !EMOTION_PRESETS.includes(entry.emotion) && (
                          <option value={entry.emotion}>{entry.emotion}</option>
                        )}
                      </select>
                    </td>

                    {/* Mistake Tag */}
                    <td className="p-1 border-r border-slate-200">
                      <select
                        value={entry.mistakeTag || ''}
                        onChange={(e) => onUpdateEntry(entry.id, { mistakeTag: e.target.value })}
                        className={`w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 ${
                          entry.mistakeTag &&
                          !MISTAKE_GROUPS.disciplined.includes(entry.mistakeTag)
                            ? 'text-amber-700 font-medium'
                            : 'text-slate-700'
                        }`}
                      >
                        <option value="">-- កំហុស/វិន័យ --</option>
                        <optgroup label="វិន័យល្អ (Disciplined)">
                          {MISTAKE_GROUPS.disciplined.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="កំហុសគួរជៀសវាង (Mistakes)">
                          {MISTAKE_GROUPS.mistakes.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </optgroup>
                        {entry.mistakeTag && !MISTAKE_PRESETS.includes(entry.mistakeTag) && (
                          <option value={entry.mistakeTag}>{entry.mistakeTag}</option>
                        )}
                      </select>
                    </td>

                    {/* Note */}
                    <td className="p-1 border-r border-slate-200">
                      <input
                        type="text"
                        value={entry.note}
                        onChange={(e) => onUpdateEntry(entry.id, { note: e.target.value })}
                        placeholder="បន្ថែមចំណាំ..."
                        className="w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-600"
                      />
                    </td>

                    {/* Chart / Edit / Delete */}
                    <td className="py-1.5 px-2 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-0.5">
                        {hasScreenshot && (
                          <button
                            onClick={() => onEditEntry(entry)}
                            title="មានរូបភាព Chart Screenshot — ចុចដើម្បីមើល"
                            className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition-colors cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {entry.chartUrl && (
                          <a
                            href={entry.chartUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="បើកតំណ TradingView Chart"
                            className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          onClick={() => onEditEntry(entry)}
                          title="បើកផ្ទាំងកែសម្រួលលម្អិត"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => onDeleteEntry(entry.id)}
                          title="លុបជួរនេះ"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>

          {/* Grand Total Footer */}
          <tfoot className="sticky bottom-0 z-10 bg-slate-900 text-white font-semibold border-t-2 border-slate-700">
            <tr>
              <td colSpan={6} className="py-3 px-4 text-xs">
                {t(`សរុបរួម (Grand Total · ${rows.length} ជួរ)`, `Grand Total · ${rows.length} rows`)}
              </td>
              <td className="py-3 px-2.5 text-right font-mono tabular-nums text-xs">
                {totals.lots.toFixed(2)}
              </td>
              <td colSpan={2} className="py-3 px-2.5 text-right font-mono tabular-nums text-xs text-slate-400">
                —
              </td>
              <td className="py-3 px-2.5 text-right font-mono tabular-nums text-xs">
                {formatSignedPrimaryMoney(totals.gross, currency)}
              </td>
              <td className="py-3 px-2.5 text-right font-mono tabular-nums text-xs text-amber-300">
                -{formatUSD(totals.fees)}
              </td>
              <td
                className={`py-3 px-2.5 text-right font-mono tabular-nums text-xs font-bold ${
                  totals.net >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                <div>{formatSignedPrimaryMoney(totals.net, currency)}</div>
                {netKhrTotal && (
                  <div className="text-[10px] font-normal text-slate-300">{netKhrTotal}</div>
                )}
              </td>
              <td
                className={`py-3 px-2.5 text-right font-mono tabular-nums text-xs font-bold ${
                  totals.pct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatPercent(totals.pct, true)}
              </td>
              <td colSpan={6} className="py-3 px-4 text-right text-xs text-slate-300 font-mono tabular-nums">
                {t('សមតុល្យចុងក្រោយ:', 'Ending Equity:')} {formatPrimaryMoney(stats.currentEquity, currency)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <datalist id="setup-presets-list">
        {SETUP_PRESETS.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  );
};
