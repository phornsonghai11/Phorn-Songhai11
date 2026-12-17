import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  CurrencyDisplayMode,
  CurrencySettings,
  DailyAggregate,
  EntryCategory,
  TradeDirection,
  TradingEntry,
} from '../types/trading';
import {
  EN_MONTHS,
  EN_WEEKDAYS_SHORT,
  KHMER_MONTHS,
  KHMER_WEEKDAYS_SHORT,
  MISTAKE_GROUPS,
  PRE_TRADE_CHECKLIST_ITEMS,
  formatKhmerDate,
  formatPercent,
  formatPrimaryMoney,
  formatSecondaryKHR,
  formatSignedPrimaryMoney,
  getCategoryLabel,
  getChecklistMap,
  getNetAmount,
  getScreenshotMap,
  getSessionLabel,
  getTodayISO,
} from '../utils/tradingMath';
import { useLanguage } from '../contexts/LanguageContext';
import { NumberInput } from './NumberInput';

interface CalendarHeatmapViewProps {
  entries: TradingEntry[];
  dailyAggs: DailyAggregate[];
  startingCapital: number;
  currency: CurrencySettings;
  maxTradesPerDay: number;
  onChangeMaxTradesPerDay: (val: number) => void;
  onAddEntryForDate: (date: string) => void;
  onEditEntry: (entry: TradingEntry) => void;
  onDeleteEntry: (id: string) => void;
}

export const CalendarHeatmapView: React.FC<CalendarHeatmapViewProps> = ({
  entries,
  dailyAggs,
  startingCapital,
  currency,
  maxTradesPerDay,
  onChangeMaxTradesPerDay,
  onAddEntryForDate,
  onEditEntry,
  onDeleteEntry,
}) => {
  const { lang, t } = useLanguage();
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth()); // 0-indexed
  const [selectedDate, setSelectedDate] = useState<string>(getTodayISO());

  const screenshotMap = useMemo(() => getScreenshotMap(), [entries]);
  const checklistMap = useMemo(() => getChecklistMap(), [entries]);

  const aggByDate = useMemo(() => {
    const map = new Map<string, DailyAggregate>();
    for (const d of dailyAggs) map.set(d.date, d);
    return map;
  }, [dailyAggs]);

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;

  const getDayPercent = (pnl: number, fallbackPct = 0) =>
    startingCapital > 0 ? (pnl / startingCapital) * 100 : fallbackPct;

  const formatMobileCellMoney = (value: number) => {
    const abs = Math.abs(value);
    const sign = value > 0 ? '+' : value < 0 ? '-' : '';
    if (currency.currencyMode === CurrencyDisplayMode.KHR) {
      const riel = Math.round(abs * currency.khrRate);
      if (riel >= 1_000_000) return `${sign}${(riel / 1_000_000).toFixed(1)}M`;
      if (riel >= 1_000) return `${sign}${Math.round(riel / 1_000)}K`;
      return `${sign}${riel}`;
    }
    if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(1)}K`;
    if (abs >= 100) return `${sign}$${Math.round(abs)}`;
    return `${sign}$${abs.toFixed(0)}`;
  };

  const monthSummary = useMemo(() => {
    let pnl = 0;
    let trades = 0;
    let winDays = 0;
    let lossDays = 0;
    for (const d of dailyAggs) {
      if (d.date.startsWith(monthPrefix)) {
        pnl += d.netTradingPnL;
        trades += d.tradeCount;
        if (d.netTradingPnL > 0) winDays += 1;
        else if (d.netTradingPnL < 0) lossDays += 1;
      }
    }
    const pct = startingCapital > 0 ? (pnl / startingCapital) * 100 : 0;
    return { pnl, trades, winDays, lossDays, pct };
  }, [dailyAggs, monthPrefix, startingCapital]);

  const latestTradeMonth = useMemo(() => {
    const tradeDays = dailyAggs.filter((d) => d.tradeCount > 0);
    if (tradeDays.length === 0) return null;
    const latest = tradeDays[tradeDays.length - 1].date;
    const [y, m] = latest.split('-').map(Number);
    if (!y || !m) return null;
    return { year: y, month: m - 1, date: latest };
  }, [dailyAggs]);

  const weeks = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const lastDay = new Date(viewYear, viewMonth + 1, 0);
    const startWeekday = firstDay.getDay(); // 0=Sun
    const daysInMonth = lastDay.getDate();

    const cells: Array<{ date: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ date: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ date: iso, dayNum: d });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ date: null, dayNum: null });
    }

    const grouped: Array<{
      days: typeof cells;
      weekPnL: number;
      weekTrades: number;
    }> = [];
    for (let i = 0; i < cells.length; i += 7) {
      const slice = cells.slice(i, i + 7);
      let weekPnL = 0;
      let weekTrades = 0;
      for (const c of slice) {
        if (c.date) {
          const agg = aggByDate.get(c.date);
          if (agg) {
            weekPnL += agg.netTradingPnL;
            weekTrades += agg.tradeCount;
          }
        }
      }
      grouped.push({ days: slice, weekPnL, weekTrades });
    }
    return grouped;
  }, [viewYear, viewMonth, aggByDate]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const selectedDayEntries = useMemo(
    () => entries.filter((e) => e.date === selectedDate),
    [entries, selectedDate],
  );
  const selectedDayAgg = aggByDate.get(selectedDate);
  const selectedDayKhr = selectedDayAgg
    ? formatSecondaryKHR(selectedDayAgg.netTradingPnL, currency)
    : null;
  const selectedDayPct = selectedDayAgg
    ? getDayPercent(selectedDayAgg.netTradingPnL, selectedDayAgg.returnPercent)
    : 0;

  const mobileWeekdays = lang === 'en' ? ['S', 'M', 'T', 'W', 'T', 'F', 'S'] : ['អា', 'ច', 'អ', 'ព', 'ព្រ', 'សុ', 'ស'];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-4 gap-5">
      {/* Calendar Matrix */}
      <div className="xl:col-span-3 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-gradient-to-r from-indigo-50/70 via-white to-amber-50/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white flex items-center justify-center shrink-0">
              <CalendarIcon className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {t('ប្រតិទិនតាមដានចំណេញ និងខាតប្រចាំថ្ងៃ (Daily P&L Calendar)', 'Daily Profit & Loss Calendar')}
              </h2>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {lang === 'en' ? `${EN_MONTHS[viewMonth]} ${viewYear}` : `ខែ ${KHMER_MONTHS[viewMonth]} ${viewYear}`} ·{' '}
                {t('សរុប', 'Net')}{' '}
                <span className={monthSummary.pnl >= 0 ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
                  {formatSignedPrimaryMoney(monthSummary.pnl, currency)} ({formatPercent(monthSummary.pct, true)})
                </span>{' '}
                · {t('ថ្ងៃឈ្នះ', 'Win Days')} {monthSummary.winDays} / {t('ថ្ងៃចាញ់', 'Loss Days')} {monthSummary.lossDays}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {monthSummary.trades === 0 &&
              latestTradeMonth &&
              (latestTradeMonth.year !== viewYear || latestTradeMonth.month !== viewMonth) && (
                <button
                  type="button"
                  onClick={() => {
                    setViewYear(latestTradeMonth.year);
                    setViewMonth(latestTradeMonth.month);
                    setSelectedDate(latestTradeMonth.date);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold cursor-pointer"
                >
                  {t('ទៅខែមាន Trade', 'Jump to Trades')}
                </button>
              )}

            <div className="inline-flex items-center gap-1.5 text-xs bg-white px-2.5 py-1 rounded-lg border border-slate-200">
              <span className="text-slate-600 font-semibold whitespace-nowrap">
                {t('កម្រិត Trade/ថ្ងៃ:', 'Max Trades/Day:')}
              </span>
              <NumberInput
                min={1}
                max={50}
                step={1}
                value={maxTradesPerDay}
                onChange={(val) => onChangeMaxTradesPerDay(Math.max(1, Math.min(50, Math.round(val))))}
                ariaLabel={t('កម្រិតអតិបរមា Trade ក្នុង ១ ថ្ងៃ', 'Max trades per day')}
                className="w-10 text-center font-mono tabular-nums font-bold text-indigo-700 focus:outline-none"
              />
              <span className="text-slate-400">Trades</span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={prevMonth}
                className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                aria-label={t('ខែមុន', 'Previous Month')}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 py-1.5 text-xs font-bold text-slate-800 min-w-[115px] text-center">
                {lang === 'en' ? `${EN_MONTHS[viewMonth]} ${viewYear}` : `${KHMER_MONTHS[viewMonth]} ${viewYear}`}
              </span>
              <button
                onClick={nextMonth}
                className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                aria-label={t('ខែបន្ទាប់', 'Next Month')}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Full-Width 7-Column Calendar (Zero Horizontal Cutoff) */}
        <div className="md:hidden p-2.5 space-y-3">
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-slate-500">
            {mobileWeekdays.map((day, i) => (
              <div key={i} className="py-1">
                {day}
              </div>
            ))}
          </div>

          <div className="space-y-1">
            {weeks.map((week, wIdx) => (
              <div key={wIdx} className="grid grid-cols-7 gap-1">
                {week.days.map((cell, cIdx) => {
                  if (!cell.date || !cell.dayNum) {
                    return (
                      <div
                        key={cIdx}
                        className="min-h-[62px] rounded-lg bg-slate-50/70 border border-slate-100"
                      />
                    );
                  }
                  const agg = aggByDate.get(cell.date);
                  const hasTrades = Boolean(agg && agg.tradeCount > 0);
                  const pnl = agg?.netTradingPnL ?? 0;
                  const isSelected = selectedDate === cell.date;
                  const isToday = cell.date === getTodayISO();

                  let bgClass = 'bg-white border-slate-200';
                  let pnlText = 'text-slate-400';
                  if (hasTrades) {
                    if (pnl > 0) {
                      bgClass = 'bg-emerald-50/90 border-emerald-300';
                      pnlText = 'text-emerald-700';
                    } else if (pnl < 0) {
                      bgClass = 'bg-rose-50/90 border-rose-300';
                      pnlText = 'text-rose-700';
                    } else {
                      bgClass = 'bg-amber-50/80 border-amber-300';
                      pnlText = 'text-amber-700';
                    }
                  }

                  return (
                    <button
                      key={cell.date}
                      type="button"
                      onClick={() => setSelectedDate(cell.date!)}
                      className={`min-h-[62px] p-1 rounded-lg border text-left flex flex-col justify-between transition-all cursor-pointer overflow-hidden ${bgClass} ${
                        isSelected ? 'ring-2 ring-indigo-600 ring-offset-1' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between w-full gap-0.5">
                        <span
                          className={`text-[11px] font-mono tabular-nums font-bold leading-none ${
                            isToday
                              ? 'px-1 py-0.5 rounded bg-indigo-600 text-white'
                              : 'text-slate-700'
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        {hasTrades && agg && (
                          <span
                            className={`text-[9px] font-mono tabular-nums leading-none ${
                              agg.tradeCount > maxTradesPerDay
                                ? 'text-rose-600 font-bold'
                                : 'text-slate-500'
                            }`}
                          >
                            {agg.tradeCount}T
                          </span>
                        )}
                      </div>

                      {hasTrades ? (
                        <div className={`text-[10px] font-bold font-mono tabular-nums tracking-tight leading-tight ${pnlText}`}>
                          {formatMobileCellMoney(pnl)}
                        </div>
                      ) : (
                        <div className="text-[10px] text-slate-300 leading-none">-</div>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Mobile Weekly Summary Strip */}
          <div className="pt-2 border-t border-slate-100">
            <div className="text-[11px] font-bold text-slate-600 mb-1.5">
              {t('សរុបតាមសប្តាហ៍ (Weekly Summary)', 'Weekly Summary')}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {weeks.map((week, wIdx) => (
                <div
                  key={wIdx}
                  className={`px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                    week.weekTrades > 0
                      ? week.weekPnL >= 0
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                      : 'bg-slate-50 border-slate-200 text-slate-400'
                  }`}
                >
                  <div>
                    <div className="text-[10px] font-semibold">
                      {t('សប្តាហ៍', 'W')} {wIdx + 1}
                    </div>
                    <div className="text-[10px] font-mono opacity-80">{week.weekTrades}T</div>
                  </div>
                  <div className="font-bold font-mono tabular-nums text-xs">
                    {week.weekTrades > 0
                      ? formatSignedPrimaryMoney(week.weekPnL, currency)
                      : formatPrimaryMoney(0, currency)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Desktop 8-Column Calendar Matrix */}
        <div className="hidden md:block p-4 overflow-x-auto">
          <div className="min-w-[640px]">
            {/* Header Row */}
            <div className="grid grid-cols-8 gap-2 mb-2 text-center text-xs font-bold text-slate-500">
              {(lang === 'en' ? EN_WEEKDAYS_SHORT : KHMER_WEEKDAYS_SHORT).map((day) => (
                <div key={day} className="py-1.5">
                  {day}
                </div>
              ))}
              <div className="py-1.5 text-indigo-700">{t('សរុបសប្តាហ៍', 'Weekly')}</div>
            </div>

            {/* Weeks */}
            <div className="space-y-2">
              {weeks.map((week, wIdx) => (
                <div key={wIdx} className="grid grid-cols-8 gap-2">
                  {week.days.map((cell, cIdx) => {
                    if (!cell.date || !cell.dayNum) {
                      return (
                        <div
                          key={cIdx}
                          className="h-24 rounded-xl bg-slate-50/70 border border-slate-100"
                        />
                      );
                    }
                    const agg = aggByDate.get(cell.date);
                    const hasTrades = agg && agg.tradeCount > 0;
                    const pnl = agg?.netTradingPnL ?? 0;
                    const isSelected = selectedDate === cell.date;
                    const isToday = cell.date === getTodayISO();
                    const dayPct = agg ? getDayPercent(pnl, agg.returnPercent) : 0;

                    let bgClass = 'bg-white border-slate-200 hover:border-indigo-300';
                    let pnlText = 'text-slate-400';
                    if (hasTrades) {
                      if (pnl > 0) {
                        bgClass =
                          'bg-gradient-to-br from-emerald-50 to-teal-50/80 border-emerald-300 hover:border-emerald-500';
                        pnlText = 'text-emerald-700';
                      } else if (pnl < 0) {
                        bgClass =
                          'bg-gradient-to-br from-rose-50 to-pink-50/80 border-rose-300 hover:border-rose-500';
                        pnlText = 'text-rose-700';
                      } else {
                        bgClass = 'bg-amber-50/70 border-amber-300';
                        pnlText = 'text-amber-700';
                      }
                    }

                    return (
                      <button
                        key={cell.date}
                        onClick={() => setSelectedDate(cell.date!)}
                        className={`h-24 p-2 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer ${bgClass} ${
                          isSelected ? 'ring-2 ring-indigo-600 ring-offset-1' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <span
                            className={`text-xs font-mono tabular-nums font-bold ${
                              isToday
                                ? 'px-1.5 py-0.5 rounded bg-indigo-600 text-white'
                                : 'text-slate-700'
                            }`}
                          >
                            {cell.dayNum}
                          </span>
                          {hasTrades && (
                            <span
                              className={`text-[10px] font-mono tabular-nums ${
                                agg.tradeCount > maxTradesPerDay
                                  ? 'text-rose-600 font-bold'
                                  : agg.tradeCount === maxTradesPerDay
                                  ? 'text-indigo-700 font-bold'
                                  : 'text-slate-500'
                              }`}
                              title={`ជួញដូរ ${agg.tradeCount} / ${maxTradesPerDay} Trades ក្នុងថ្ងៃនេះ`}
                            >
                              {agg.tradeCount}/{maxTradesPerDay}T
                            </span>
                          )}
                        </div>

                        {hasTrades ? (
                          <div className="space-y-0.5">
                            <div
                              className={`text-xs font-bold font-mono tabular-nums truncate ${pnlText}`}
                            >
                              {formatSignedPrimaryMoney(pnl, currency)}
                            </div>
                            <div className="text-[10px] font-mono tabular-nums text-slate-500">
                              {formatPercent(dayPct, true)}
                            </div>
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-300">-</div>
                        )}
                      </button>
                    );
                  })}

                  {/* Weekly Summary Column */}
                  <div
                    className={`h-24 p-2.5 rounded-xl border flex flex-col justify-between ${
                      week.weekTrades > 0
                        ? week.weekPnL >= 0
                          ? 'bg-emerald-600 text-white border-emerald-700'
                          : 'bg-rose-600 text-white border-rose-700'
                        : 'bg-slate-50 border-slate-200 text-slate-400'
                    }`}
                  >
                    <span className="text-[10px] font-semibold opacity-90">
                      {t('សប្តាហ៍', 'Week')} {wIdx + 1}
                    </span>
                    <div>
                      <div className="text-xs font-bold font-mono tabular-nums truncate">
                        {week.weekTrades > 0
                          ? formatSignedPrimaryMoney(week.weekPnL, currency)
                          : formatPrimaryMoney(0, currency)}
                      </div>
                      <div className="text-[10px] opacity-85 font-mono tabular-nums">
                        {week.weekTrades} Trades
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Selected Day Inspector */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <p className="text-xs text-slate-500">
                {t('ព័ត៌មានលម្អិតប្រចាំថ្ងៃ', 'Daily Trade Breakdown')}
              </p>
              <h3 className="text-base font-bold text-slate-900">
                {formatKhmerDate(selectedDate, lang)}
              </h3>
            </div>
            <button
              onClick={() => onAddEntryForDate(selectedDate)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('កត់ត្រា', 'Log')}
            </button>
          </div>

          {selectedDayAgg ? (
            <div className="space-y-3 my-4">
              <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                  <span className="text-slate-500 font-sans block">{t('សុទ្ធថ្ងៃនេះ', 'Day Net')}</span>
                  <span
                    className={`text-base font-bold ${
                      selectedDayAgg.netTradingPnL >= 0 ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {formatSignedPrimaryMoney(selectedDayAgg.netTradingPnL, currency)}
                  </span>
                  {selectedDayKhr && (
                    <span className="block text-[10px] text-slate-500 mt-0.5">{selectedDayKhr}</span>
                  )}
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                  <span className="text-slate-500 font-sans block">{t('ភាគរយ % ថ្ងៃ', 'Day Return %')}</span>
                  <span
                    className={`text-base font-bold ${
                      selectedDayPct >= 0 ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {formatPercent(selectedDayPct, true)}
                  </span>
                </div>
              </div>

              {/* Daily Max Trades Discipline Meter (Example: 5 Trades / Day) */}
              <div
                className={`p-3 rounded-xl border text-xs ${
                  selectedDayAgg.tradeCount > maxTradesPerDay
                    ? 'bg-rose-50/70 border-rose-200'
                    : 'bg-indigo-50/50 border-indigo-200/80'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                    {selectedDayAgg.tradeCount > maxTradesPerDay ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    )}
                    {t('ចំនួន Trade ថ្ងៃនេះ', 'Trades Today')}
                  </span>
                  <span
                    className={`font-mono tabular-nums font-bold ${
                      selectedDayAgg.tradeCount > maxTradesPerDay
                        ? 'text-rose-700'
                        : 'text-indigo-700'
                    }`}
                  >
                    {selectedDayAgg.tradeCount} / {maxTradesPerDay} Trades
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-white/90 overflow-hidden mb-1.5 border border-slate-200/70">
                  <div
                    className={`h-full rounded-full transition-all ${
                      selectedDayAgg.tradeCount > maxTradesPerDay
                        ? 'bg-rose-500'
                        : selectedDayAgg.tradeCount === maxTradesPerDay
                        ? 'bg-amber-500'
                        : 'bg-indigo-500'
                    }`}
                    style={{
                      width: `${Math.min(100, (selectedDayAgg.tradeCount / maxTradesPerDay) * 100)}%`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-600 font-mono tabular-nums">
                  <span className="font-sans">
                    {t('ឈ្នះ', 'W')} {selectedDayAgg.wins} · {t('ចាញ់', 'L')} {selectedDayAgg.losses}
                  </span>
                  <span className="font-sans font-medium">
                    {selectedDayAgg.tradeCount > maxTradesPerDay
                      ? t(
                          `លើសកំណត់ +${selectedDayAgg.tradeCount - maxTradesPerDay} (Overtrade)`,
                          `Over limit +${selectedDayAgg.tradeCount - maxTradesPerDay} (Overtrade)`,
                        )
                      : selectedDayAgg.tradeCount === maxTradesPerDay
                      ? t(`គ្រប់ ${maxTradesPerDay} Trades/ថ្ងៃ`, `Hit ${maxTradesPerDay} Trades/Day cap`)
                      : t(
                          `នៅសល់ ${maxTradesPerDay - selectedDayAgg.tradeCount} ជើងទៀត`,
                          `${maxTradesPerDay - selectedDayAgg.tradeCount} trades left`,
                        )}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="my-4 p-4 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1.5 text-xs text-slate-600">
              <div className="font-semibold text-slate-800 text-center">
                {t('មិនទាន់មានកំណត់ត្រាសម្រាប់ថ្ងៃនេះទេ', 'No entries recorded for this day')}
              </div>
              <div className="text-[11px] text-slate-500 text-center">
                {t('ឧទាហរណ៍វិន័យ៖ កំណត់ត្រាអតិបរមា', 'Discipline rule: max')}{' '}
                <strong className="font-mono text-indigo-700">
                  {maxTradesPerDay} {t('Trades / ថ្ងៃ', 'Trades / Day')}
                </strong>{' '}
                {t(
                  '(ឈប់ភ្លាមពេលគ្រប់ ' + maxTradesPerDay + ' ជើង ដើម្បីការពារដើមទុន)',
                  `(stop after ${maxTradesPerDay} trades to protect capital)`,
                )}
              </div>
            </div>
          )}

          <div className="mb-3 px-3 py-2 rounded-lg bg-amber-50/70 border border-amber-200/80 text-[11px] text-amber-900 leading-relaxed">
            {lang === 'en' ? (
              <>
                <strong>Example ({maxTradesPerDay} Trades/Day):</strong> Cap trades at{' '}
                <span className="font-mono font-bold">{maxTradesPerDay}</span> per day · Risk 1%–2% per
                setup and close charts once trade #{maxTradesPerDay} finishes.
              </>
            ) : (
              <>
                <strong>ឧទាហរណ៍ (Example {maxTradesPerDay} Trades/Day):</strong> កំណត់ Trade អតិបរមា{' '}
                <span className="font-mono font-bold">{maxTradesPerDay}</span> ជើងក្នុង ១ ថ្ងៃ · រាល់ជើងនីមួយៗប្រើ Risk
                1%–2% ហើយបិទកុំព្យូទ័រឈប់ Trade ពេលគ្រប់ជើងទី {maxTradesPerDay}។
              </>
            )}
          </div>

          <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
            {(() => {
              let tradeIndex = 0;
              return selectedDayEntries.map((entry) => {
                const isTrade = entry.category === EntryCategory.TRADE;
                if (isTrade) tradeIndex += 1;
                const isOverDailyCap = isTrade && tradeIndex > maxTradesPerDay;
                const net = getNetAmount(entry);
                const entryKhr = formatSecondaryKHR(net, currency);
                const shot = screenshotMap[entry.id];
                const checklistIds = checklistMap[entry.id] || [];

                return (
                  <div
                    key={entry.id}
                    className={`p-3 rounded-xl border space-y-1.5 text-xs ${
                      isOverDailyCap
                        ? 'border-rose-300 bg-rose-50/35'
                        : 'border-slate-200/80 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800">
                        {isTrade && (
                          <span className="font-mono text-indigo-700 mr-1.5">#{tradeIndex}</span>
                        )}
                        {isTrade
                          ? `XAUUSD ${entry.direction === TradeDirection.BUY ? 'BUY' : 'SELL'}`
                          : getCategoryLabel(entry.category, lang)}
                        {isOverDailyCap && (
                          <span className="ml-1.5 text-[10px] font-semibold text-rose-600">
                            ({t(`លើស ${maxTradesPerDay}/ថ្ងៃ`, `Over ${maxTradesPerDay}/day`)})
                          </span>
                        )}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <div className="text-right font-mono tabular-nums">
                          <span
                            className={`font-bold block ${
                              net >= 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {formatSignedPrimaryMoney(net, currency)}
                          </span>
                          {entryKhr && (
                            <span className="text-[10px] text-slate-400 block">{entryKhr}</span>
                          )}
                        </div>
                        <button
                          onClick={() => onEditEntry(entry)}
                          title={t('កែសម្រួល', 'Edit')}
                          className="p-1 rounded text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => onDeleteEntry(entry.id)}
                          title={t('លុប', 'Delete')}
                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="text-slate-500 flex items-center justify-between">
                      <span>
                        {getSessionLabel(entry.session, lang)}
                        {entry.lotSize > 0 ? ` · ${entry.lotSize.toFixed(2)} Lot` : ''}
                      </span>
                      <span className="font-medium text-slate-700">{entry.setup}</span>
                    </div>
                    {isTrade &&
                      ((typeof entry.entryPrice === 'number' && entry.entryPrice > 0) ||
                        (typeof entry.exitPrice === 'number' && entry.exitPrice > 0)) && (
                        <div className="text-[11px] font-mono tabular-nums text-slate-600 flex items-center justify-between bg-slate-50 px-2 py-1 rounded-lg border border-slate-100">
                          <span className="font-sans text-slate-500">
                            {t('តម្លៃទិញ/លក់ → បិទ', 'Entry → Exit')}
                          </span>
                          <span className="font-semibold text-slate-800">
                            {typeof entry.entryPrice === 'number' && entry.entryPrice > 0
                              ? entry.entryPrice >= 50
                                ? entry.entryPrice.toFixed(2)
                                : entry.entryPrice
                              : '—'}{' '}
                            →{' '}
                            {typeof entry.exitPrice === 'number' && entry.exitPrice > 0
                              ? entry.exitPrice >= 50
                                ? entry.exitPrice.toFixed(2)
                                : entry.exitPrice
                              : '—'}
                          </span>
                        </div>
                      )}
                    {(entry.emotion || entry.mistakeTag || checklistIds.length > 0) && (
                      <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {entry.emotion && <span>{entry.emotion}</span>}
                        {entry.mistakeTag && !MISTAKE_GROUPS.disciplined.includes(entry.mistakeTag) && (
                          <span className="text-amber-700 font-medium">· {entry.mistakeTag}</span>
                        )}
                        {checklistIds.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold font-mono">
                            <ClipboardCheck className="w-3 h-3" />
                            {checklistIds.length}/{PRE_TRADE_CHECKLIST_ITEMS.length}
                          </span>
                        )}
                      </div>
                    )}
                    {entry.note && <p className="text-slate-600">{entry.note}</p>}
                    {shot && (
                      <img
                        src={shot}
                        alt="Trade Chart"
                        className="w-full max-h-28 object-cover rounded-lg border border-slate-200 mt-1"
                      />
                    )}
                    {entry.chartUrl && (
                      <a
                        href={entry.chartUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800"
                      >
                        <ExternalLink className="w-3 h-3" />
                        {t('មើល Chart Link', 'Open Chart Link')}
                      </a>
                    )}
                  </div>
                );
              });
            })()}
          </div>
        </div>
      </div>
    </div>
  );
};
