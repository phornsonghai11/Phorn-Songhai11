import React from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Coins,
  Flame,
  Pencil,
  ShieldCheck,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  CurrencySettings,
  DailyAggregate,
  DashboardTab,
  EntryCategory,
  PeriodStats,
  TargetSettings,
  TradeDirection,
  TradingEntry,
} from '../types/trading';
import {
  MISTAKE_GROUPS,
  formatKhmerDate,
  formatPercent,
  formatPrimaryMoney,
  formatSecondaryKHR,
  formatSignedPrimaryMoney,
  formatSignedUSD,
  formatUSD,
  getCategoryLabel,
  getNetAmount,
  getSessionLabel,
} from '../utils/tradingMath';
import { useLanguage } from '../contexts/LanguageContext';
import {
  DailyPnLBarChart,
  EquityCurveChart,
  SessionBreakdownChart,
  WinLossDonutChart,
} from './Charts';

interface OverviewDashboardProps {
  filteredEntries: TradingEntry[];
  allEntries: TradingEntry[];
  periodStats: PeriodStats;
  dailyAggs: DailyAggregate[];
  todayPnL: number;
  monthPnL: number;
  yearPnL: number;
  targets: TargetSettings;
  currency: CurrencySettings;
  onNavigate: (tab: DashboardTab) => void;
  onAddEntry: () => void;
  onEditEntry: (entry: TradingEntry) => void;
  onDeleteEntry: (id: string) => void;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  filteredEntries,
  allEntries,
  periodStats,
  dailyAggs,
  todayPnL,
  monthPnL,
  yearPnL,
  targets,
  currency,
  onNavigate,
  onAddEntry,
  onEditEntry,
  onDeleteEntry,
}) => {
  const { lang, t } = useLanguage();
  const maxDailyLossAmount = (targets.startingCapital * targets.maxDailyLossPercent) / 100;
  const dailyLossUsedPct =
    todayPnL < 0 && maxDailyLossAmount > 0
      ? Math.min(100, (Math.abs(todayPnL) / maxDailyLossAmount) * 100)
      : 0;
  const isNearDailyLimit = dailyLossUsedPct >= 75;

  const targetProgress = [
    {
      label: t('គោលដៅប្រចាំថ្ងៃ (Daily)', 'Daily Target'),
      actual: todayPnL,
      goal: targets.dailyTargetAmount,
      barClass: 'from-amber-400 via-orange-500 to-rose-500',
      textAccent: 'text-amber-700',
    },
    {
      label: t('គោលដៅប្រចាំខែ (Monthly)', 'Monthly Target'),
      actual: monthPnL,
      goal: targets.monthlyTargetAmount,
      barClass: 'from-indigo-500 via-violet-500 to-fuchsia-500',
      textAccent: 'text-indigo-700',
    },
    {
      label: t('គោលដៅប្រចាំឆ្នាំ (Yearly)', 'Yearly Target'),
      actual: yearPnL,
      goal: targets.yearlyTargetAmount,
      barClass: 'from-emerald-500 via-teal-500 to-cyan-500',
      textAccent: 'text-emerald-700',
    },
  ];

  const recentEntries = [...filteredEntries]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 7);

  if (allEntries.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center mb-4">
          <Coins className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-bold text-slate-900 mb-2">
          {t('មិនទាន់មានកំណត់ត្រា Trading XAUUSD នៅឡើយទេ', 'No XAUUSD Trading Entries Yet')}
        </h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto mb-6">
          {t(
            'ចាប់ផ្តើមកត់ត្រាប្រតិបត្តិការ Buy/Sell មាស (XAUUSD) ឬចំណូលចំណាយប្រចាំថ្ងៃរបស់អ្នក ដើម្បីមើលក្រាហ្វិក និងតាមដានគោលដៅស្វ័យប្រវត្តិ។',
            'Start logging your XAUUSD Buy/Sell trades or daily cashflows to view charts and track auto-synced targets.',
          )}
        </p>
        <button
          onClick={onAddEntry}
          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-sm font-semibold hover:opacity-95 transition-opacity cursor-pointer"
        >
          {t('+ កត់ត្រា Trade ដំបូង', '+ Log First Trade')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top 4 Colorful KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Net Trading P&L & ROI */}
        <div className="relative overflow-hidden bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-400 via-teal-500 to-cyan-500" />
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">
                {t('ប្រាក់ចំណេញ/ខាតសុទ្ធ (Net P&L)', 'Net Trading P&L')}
              </p>
              <p
                className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${
                  periodStats.netTradingPnL >= 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {formatSignedPrimaryMoney(periodStats.netTradingPnL, currency)}
              </p>
              {formatSecondaryKHR(periodStats.netTradingPnL, currency) && (
                <p className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                  {formatSecondaryKHR(periodStats.netTradingPnL, currency)}
                </p>
              )}
            </div>
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                periodStats.netTradingPnL >= 0
                  ? 'bg-emerald-50 text-emerald-600'
                  : 'bg-rose-50 text-rose-600'
              }`}
            >
              {periodStats.netTradingPnL >= 0 ? (
                <ArrowUpRight className="w-5 h-5" />
              ) : (
                <ArrowDownRight className="w-5 h-5" />
              )}
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">{t('ROI ធៀបដើមទុន', 'ROI vs Capital')}</span>
            <span
              className={`font-mono tabular-nums font-semibold ${
                periodStats.roiPercent >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {formatPercent(periodStats.roiPercent, true)} · Equity {formatPrimaryMoney(periodStats.currentEquity, currency)}
            </span>
          </div>
        </div>

        {/* KPI 2: Win Rate vs Loss Rate % */}
        <div className="relative overflow-hidden bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-indigo-500 via-violet-500 to-purple-500" />
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">
                {t('ភាគរយឈ្នះ / ចាញ់ (Win vs Loss)', 'Win Rate vs Loss Rate')}
              </p>
              <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-2xl font-bold text-indigo-700">
                  {periodStats.winRate.toFixed(1)}%
                </span>
                <span className="text-xs font-semibold text-rose-600">
                  / {t('ខាត', 'Loss')} {periodStats.lossRate.toFixed(1)}%
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="text-slate-500">
              {t('ឈ្នះ', 'W')} {periodStats.wins} · {t('ចាញ់', 'L')} {periodStats.losses} ({periodStats.totalTrades} {t('ជើង', 'trades')})
            </span>
            <span className="font-semibold text-violet-700">
              PF {periodStats.profitFactor.toFixed(2)}
            </span>
          </div>
        </div>

        {/* KPI 3: Gross Income vs Loss & Expenses */}
        <div className="relative overflow-hidden bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-amber-400 via-orange-500 to-pink-500" />
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">
                {t('ចំណូល vs ចំណាយសរុប (Cashflow)', 'Total Income vs Expenses')}
              </p>
              <p
                className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${
                  periodStats.netOverallIncome >= 0 ? 'text-slate-900' : 'text-rose-600'
                }`}
              >
                {formatSignedPrimaryMoney(periodStats.netOverallIncome, currency)}
              </p>
              {formatSecondaryKHR(periodStats.netOverallIncome, currency) && (
                <p className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                  {formatSecondaryKHR(periodStats.netOverallIncome, currency)}
                </p>
              )}
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Coins className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="text-emerald-700 font-medium">
              {t('ចូល', 'In')} +{formatPrimaryMoney(periodStats.grossProfit, currency)}
            </span>
            <span className="text-rose-600 font-medium">
              {t('ខាត/ចំណាយ', 'Out')} -{formatPrimaryMoney(periodStats.grossLoss + periodStats.totalExpenses, currency)}
            </span>
          </div>
        </div>

        {/* KPI 4: Today P&L & Daily Risk Guardrail */}
        <div className="relative overflow-hidden bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-sky-400 via-blue-500 to-indigo-500" />
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">
                {t('លទ្ធផលថ្ងៃនេះ & ដែនកំណត់ខាត', "Today's P&L & Daily Loss Limit")}
              </p>
              <p
                className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${
                  todayPnL >= 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {formatSignedPrimaryMoney(todayPnL, currency)}
              </p>
              {formatSecondaryKHR(todayPnL, currency) && (
                <p className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                  {formatSecondaryKHR(todayPnL, currency)}
                </p>
              )}
            </div>
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isNearDailyLimit ? 'bg-rose-50 text-rose-600' : 'bg-sky-50 text-sky-600'
              }`}
            >
              {isNearDailyLimit ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <ShieldCheck className="w-5 h-5" />
              )}
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="text-slate-500">
              {t('កម្រិតខាតអតិបរមា', 'Max Daily Loss')} {targets.maxDailyLossPercent}% ({formatPrimaryMoney(maxDailyLossAmount, currency)})
            </span>
            <span className={`font-semibold ${isNearDailyLimit ? 'text-rose-600' : 'text-sky-700'}`}>
              {isNearDailyLimit ? t('ប្រុងប្រយ័ត្ន!', 'Caution!') : t('សុវត្ថិភាព', 'Safe')}
            </span>
          </div>
        </div>
      </div>

      {/* Automatic Daily / Monthly / Yearly Profit Target Strip */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center">
              <Target className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {t('វឌ្ឍនភាពគោលដៅប្រាក់ចំណេញស្វ័យប្រវត្តិ (ប្រចាំថ្ងៃ · ខែ · ឆ្នាំ)', 'Automatic Profit Target Progress (Daily · Monthly · Yearly)')}
              </h2>
              <p className="text-xs text-slate-500">
                {t('ដើមទុនគោល', 'Capital')} {formatUSD(targets.startingCapital)} · {t('គណនាដោយស្វ័យប្រវត្តិ', 'Auto-synced')} {targets.tradingDaysPerMonth} {t('ថ្ងៃជួញដូរ/ខែ', 'trading days/month')}
              </p>
            </div>
          </div>
          <button
            onClick={() => onNavigate(DashboardTab.TARGETS)}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t('កំណត់គោលដៅស្វ័យប្រវត្តិ →', 'Configure Auto Targets →')}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {targetProgress.map((item) => {
            const pct = item.goal > 0 ? Math.max(0, (item.actual / item.goal) * 100) : 0;
            const cappedPct = Math.min(100, pct);
            const remaining = Math.max(0, item.goal - item.actual);
            const achieved = item.actual >= item.goal && item.goal > 0;

            return (
              <div key={item.label} className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">{item.label}</span>
                  <span className={`font-mono tabular-nums font-bold ${item.textAccent}`}>
                    {pct.toFixed(1)}%
                  </span>
                </div>
                <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${item.barClass} transition-all duration-300`}
                    style={{ width: `${cappedPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className={item.actual >= 0 ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}>
                    {formatSignedPrimaryMoney(item.actual, currency)} / {formatPrimaryMoney(item.goal, currency)}
                  </span>
                  {achieved ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-sans font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {t('សម្រេចគោលដៅ!', 'Target Hit!')}
                    </span>
                  ) : (
                    <span className="text-slate-500 font-sans">
                      {t('នៅខ្វះ', 'Remaining')} {formatPrimaryMoney(remaining, currency)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {t('ក្រាហ្វកំណើនដើមទុន & គោលដៅ (Equity Curve)', 'Equity Growth & Target Pace (Equity Curve)')}
              </h3>
              <p className="text-xs text-slate-500">
                {t('ប្រៀបធៀបសមតុល្យជាក់ស្តែងជាមួយផែនការគោលដៅប្រចាំថ្ងៃ', 'Compare actual account equity against your daily target pace')}
              </p>
            </div>
            <TrendingUp className="w-5 h-5 text-indigo-500 shrink-0" />
          </div>
          <EquityCurveChart
            dailyAggs={dailyAggs}
            startingCapital={targets.startingCapital}
            dailyTargetAmount={targets.dailyTargetAmount}
          />
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {t('សមាមាត្រឈ្នះ/ចាញ់ & ចំណាយ', 'Win/Loss Ratio & Costs')}
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              {t('ភាគរយឈ្នះ (Win Rate) និងសមាមាត្រចំណូលធៀបការខាត', 'Win rate and profit-to-loss distribution')}
            </p>
            <WinLossDonutChart stats={periodStats} />
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
            <div>
              <span className="text-slate-500 font-sans block">{t('មធ្យមពេលឈ្នះ (Avg Win)', 'Avg Win')}</span>
              <span className="text-sm font-bold text-emerald-600">{formatUSD(periodStats.avgWin)}</span>
            </div>
            <div>
              <span className="text-slate-500 font-sans block">{t('មធ្យមពេលចាញ់ (Avg Loss)', 'Avg Loss')}</span>
              <span className="text-sm font-bold text-rose-600">-{formatUSD(periodStats.avgLoss)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Charts Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs">
          <div className="mb-3">
            <h3 className="text-base font-bold text-slate-900">
              {t('ប្រាក់ចំណេញ និងខាតប្រចាំថ្ងៃ (Daily P&L Bars)', 'Daily Profit & Loss (Daily P&L Bars)')}
            </h3>
            <p className="text-xs text-slate-500">
              {t('បង្ហាញពីលទ្ធផល Trading XAUUSD សុទ្ធក្នុងថ្ងៃនីមួយៗ', 'Net XAUUSD trading P&L per day')}
            </p>
          </div>
          <DailyPnLBarChart dailyAggs={dailyAggs} />
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {t('លទ្ធផលតាមម៉ោងទីផ្សារ (XAUUSD Sessions)', 'Performance by Market Session')}
                </h3>
                <p className="text-xs text-slate-500">
                  {t('ដឹងថាម៉ោងជួញដូរណាដែលរកចំណូលបានខ្ពស់បំផុត', 'Identify which XAUUSD trading session performs best')}
                </p>
              </div>
              <Flame className="w-5 h-5 text-amber-500 shrink-0" />
            </div>
            <SessionBreakdownChart entries={filteredEntries} />
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-3 gap-3 text-xs">
            <div>
              <span className="text-slate-500 block">{t('ថ្ងៃចំណេញខ្ពស់បំផុត', 'Best Day')}</span>
              <span className="font-mono tabular-nums font-bold text-emerald-600">
                {periodStats.bestDay ? formatSignedUSD(periodStats.bestDay.amount) : '$0.00'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">{t('ថ្ងៃខាតច្រើនបំផុត', 'Worst Day')}</span>
              <span className="font-mono tabular-nums font-bold text-rose-600">
                {periodStats.worstDay ? formatSignedUSD(periodStats.worstDay.amount) : '$0.00'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">{t('ឈ្នះជាប់ៗគ្នាច្រើនបំផុត', 'Best Win Streak')}</span>
              <span className="font-mono tabular-nums font-bold text-indigo-700">
                {periodStats.longestWinStreak} {t('ដង', 'wins')} ({t('បច្ចុប្បន្ន', 'now')} {periodStats.currentWinStreak})
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Trades & Cashflow Preview */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {t('ប្រតិបត្តិការថ្មីៗ (Recent XAUUSD Trades & Cashflow)', 'Recent XAUUSD Trades & Cashflow')}
            </h3>
            <p className="text-xs text-slate-500">
              {t(
                'បង្ហាញ 7 ជួរចុងក្រោយ · ចុច "បើកតារាង Excel" ដើម្បីកែសម្រួលដោយផ្ទាល់ដូច Excel',
                'Showing last 7 entries · Click "Open Full Excel Sheet" for inline editing',
              )}
            </p>
          </div>
          <button
            onClick={() => onNavigate(DashboardTab.EXCEL)}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-emerald-500 to-teal-600 hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t('បើកតារាង Excel ពេញលេញ →', 'Open Full Excel Sheet →')}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-4">{t('កាលបរិច្ឆេទ', 'Date')}</th>
                <th className="py-2.5 px-4">{t('ប្រភេទ / ទិសដៅ', 'Type / Side')}</th>
                <th className="py-2.5 px-4">Session</th>
                <th className="py-2.5 px-4 text-right">Lot</th>
                <th className="py-2.5 px-4 text-right">{t('តម្លៃទិញ/លក់ → បិទ', 'Entry → Exit')}</th>
                <th className="py-2.5 px-4 text-right">Fee</th>
                <th className="py-2.5 px-4 text-right">{t('សុទ្ធ Net ($)', 'Net ($)')}</th>
                <th className="py-2.5 px-4 text-right">{t('% ដើមទុន', '% Cap')}</th>
                <th className="py-2.5 px-4">{t('Setup & កំណត់ចំណាំ', 'Setup & Notes')}</th>
                <th className="py-2.5 px-4 text-center">{t('កែ / លុប', 'Edit / Del')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentEntries.map((entry) => {
                const net = getNetAmount(entry);
                const pct =
                  targets.startingCapital > 0 ? (net / targets.startingCapital) * 100 : 0;
                const hasPrices =
                  entry.category === EntryCategory.TRADE &&
                  ((typeof entry.entryPrice === 'number' && entry.entryPrice > 0) ||
                    (typeof entry.exitPrice === 'number' && entry.exitPrice > 0));
                const fmtPrice = (p?: number) =>
                  typeof p === 'number' && p > 0 ? (p >= 50 ? p.toFixed(2) : Number(p.toFixed(5)).toString()) : '—';
                return (
                  <tr key={entry.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatKhmerDate(entry.date, lang)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {entry.category === EntryCategory.TRADE ? (
                        <span
                          className={`font-semibold ${
                            entry.direction === TradeDirection.BUY
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                          }`}
                        >
                          XAUUSD {entry.direction}
                        </span>
                      ) : (
                        <span className="font-medium text-amber-700">
                          {getCategoryLabel(entry.category, lang)}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                      {getSessionLabel(entry.session, lang)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {entry.lotSize > 0 ? entry.lotSize.toFixed(2) : '-'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {hasPrices ? `${fmtPrice(entry.entryPrice)} → ${fmtPrice(entry.exitPrice)}` : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                      {entry.fee > 0 ? `-${formatUSD(entry.fee)}` : '$0.00'}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold ${
                        net >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      <div>{formatSignedPrimaryMoney(net, currency)}</div>
                      {formatSecondaryKHR(net, currency) && (
                        <div className="text-[10px] font-normal text-slate-400">
                          {formatSecondaryKHR(net, currency)}
                        </div>
                      )}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums font-medium ${
                        pct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatPercent(pct, true)}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 max-w-xs truncate">
                      {entry.setup}
                      {entry.mistakeTag && !MISTAKE_GROUPS.disciplined.includes(entry.mistakeTag)
                        ? ` · ${entry.mistakeTag}`
                        : ''}
                      {entry.note ? ` · ${entry.note}` : ''}
                    </td>
                    <td className="py-2.5 px-4 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => onEditEntry(entry)}
                          title={t('កែសម្រួលកំណត់ត្រានេះ', 'Edit this entry')}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => onDeleteEntry(entry.id)}
                          title={t('លុបកំណត់ត្រានេះ', 'Delete this entry')}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
