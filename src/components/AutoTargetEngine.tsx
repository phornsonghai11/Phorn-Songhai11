import React, { useMemo } from 'react';
import { CheckCircle2, RefreshCw, ShieldAlert, Sparkles, Target, TrendingUp } from 'lucide-react';
import { CurrencySettings, TargetSettings, TargetSyncMode } from '../types/trading';
import {
  formatPercent,
  formatPrimaryMoney,
  formatSecondaryKHR,
  formatSignedPrimaryMoney,
  getCompoundProjection,
} from '../utils/tradingMath';
import { NumberInput } from './NumberInput';
import { useLanguage } from '../contexts/LanguageContext';

interface AutoTargetEngineProps {
  targets: TargetSettings;
  currency: CurrencySettings;
  todayPnL: number;
  monthPnL: number;
  yearPnL: number;
  onUpdateTargets: (patch: Partial<TargetSettings>) => void;
}

export const AutoTargetEngine: React.FC<AutoTargetEngineProps> = ({
  targets,
  currency,
  todayPnL,
  monthPnL,
  yearPnL,
  onUpdateTargets,
}) => {
  const { lang, t } = useLanguage();

  const compoundRows = useMemo(
    () =>
      getCompoundProjection(
        targets.startingCapital,
        targets.dailyTargetPercent,
        targets.tradingDaysPerMonth,
        12,
      ),
    [targets.startingCapital, targets.dailyTargetPercent, targets.tradingDaysPerMonth],
  );

  const linearRows = useMemo(() => {
    return Array.from({ length: 12 }, (_, idx) => {
      const m = idx + 1;
      const startBalance = targets.startingCapital + idx * targets.monthlyTargetAmount;
      const profitEarned = targets.monthlyTargetAmount;
      const endBalance = startBalance + profitEarned;
      const roiPercent =
        targets.startingCapital > 0
          ? ((endBalance - targets.startingCapital) / targets.startingCapital) * 100
          : 0;
      return { month: m, startBalance, profitEarned, endBalance, roiPercent };
    });
  }, [targets.startingCapital, targets.monthlyTargetAmount]);

  const projectionRows =
    targets.syncMode === TargetSyncMode.COMPOUND_PERCENT ? compoundRows : linearRows;
  const maxBalance = Math.max(100, ...projectionRows.map((r) => r.endBalance));

  const syncModes = [
    {
      id: TargetSyncMode.FROM_DAILY,
      title: t('គណនាពីគោលដៅថ្ងៃ → ខែ → ឆ្នាំ', 'Calculate Daily → Monthly → Yearly'),
      desc: t('បញ្ចូលប្រាក់ចំណេញចង់បានក្នុង ១ ថ្ងៃ', 'Enter your desired profit per trading day'),
    },
    {
      id: TargetSyncMode.FROM_MONTHLY,
      title: t('គណនាពីគោលដៅខែ → ថ្ងៃ → ឆ្នាំ', 'Calculate Monthly → Daily → Yearly'),
      desc: t('បញ្ចូលប្រាក់ចំណេញចង់បានក្នុង ១ ខែ', 'Enter your desired profit per month'),
    },
    {
      id: TargetSyncMode.FROM_YEARLY,
      title: t('គណនាពីគោលដៅឆ្នាំ → ខែ → ថ្ងៃ', 'Calculate Yearly → Monthly → Daily'),
      desc: t('បញ្ចូលប្រាក់ចំណេញចង់បានក្នុង ១ ឆ្នាំ', 'Enter your desired profit per year'),
    },
    {
      id: TargetSyncMode.COMPOUND_PERCENT,
      title: t('កំណើនស្វ័យប្រវត្តិ % (Compounding)', 'Auto Compounding % Growth'),
      desc: t('គិតជា % លើដើមទុនប្រចាំថ្ងៃ (កើនទ្វេ)', 'Daily % return compounded over time'),
    },
  ];

  const cards = [
    {
      title: t('គោលដៅប្រចាំថ្ងៃ (Daily)', 'Daily Target'),
      goal: targets.dailyTargetAmount,
      actual: todayPnL,
      sub: t(
        `${targets.dailyTargetPercent.toFixed(2)}% នៃដើមទុន`,
        `${targets.dailyTargetPercent.toFixed(2)}% of capital`,
      ),
      grad: 'from-amber-400 to-orange-500',
      badge: 'text-amber-700 bg-amber-50',
    },
    {
      title: t('គោលដៅប្រចាំខែ (Monthly)', 'Monthly Target'),
      goal: targets.monthlyTargetAmount,
      actual: monthPnL,
      sub: t(
        `ផ្អែកលើ ${targets.tradingDaysPerMonth} ថ្ងៃជួញដូរ/ខែ`,
        `Based on ${targets.tradingDaysPerMonth} trading days/mo`,
      ),
      grad: 'from-indigo-500 to-violet-600',
      badge: 'text-indigo-700 bg-indigo-50',
    },
    {
      title: t('គោលដៅប្រចាំឆ្នាំ (Yearly)', 'Yearly Target'),
      goal: targets.yearlyTargetAmount,
      actual: yearPnL,
      sub: t(
        `${targets.tradingDaysPerMonth * 12} ថ្ងៃជួញដូរ/ឆ្នាំ`,
        `${targets.tradingDaysPerMonth * 12} trading days/yr`,
      ),
      grad: 'from-emerald-500 to-teal-600',
      badge: 'text-emerald-700 bg-emerald-50',
    },
  ];

  const maxDailyLossAmt = (targets.startingCapital * targets.maxDailyLossPercent) / 100;

  return (
    <div className="space-y-6">
      {/* Configuration Panel */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center">
              <Target className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {t(
                  'ប្រព័ន្ធកំណត់គោលដៅប្រាក់ចំណេញស្វ័យប្រវត្តិ (ថ្ងៃ · ខែ · ឆ្នាំ)',
                  'Auto-Synced Profit Targets (Daily · Monthly · Yearly)',
                )}
              </h2>
              <p className="text-xs text-slate-500">
                {t(
                  'កែតម្លៃតែ ១ ចំណុច ប្រព័ន្ធនឹងគណនាគោលដៅថ្ងៃ ខែ និងឆ្នាំផ្សេងទៀតដោយស្វ័យប្រវត្តិភ្លាមៗ',
                  'Edit any single target and the system automatically syncs Daily, Monthly & Yearly projections',
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-indigo-700 font-semibold">
            <RefreshCw className="w-4 h-4" />
            {t('Auto-Sync កំពុងដំណើរការ', 'Auto-Sync Active')}
          </div>
        </div>

        {/* Mode Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 my-5">
          {syncModes.map((m) => {
            const active = targets.syncMode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => onUpdateTargets({ syncMode: m.id })}
                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                  active
                    ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/20'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-bold text-slate-900">{m.title}</div>
                <div className="text-[11px] text-slate-500 mt-1">{m.desc}</div>
              </button>
            );
          })}
        </div>

        {/* Interactive Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {t('ដើមទុនចាប់ផ្តើម ($)', 'Starting Capital ($)')}
            </label>
            <NumberInput
              min={1}
              step="any"
              value={targets.startingCapital}
              onChange={(val) => onUpdateTargets({ startingCapital: val })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono tabular-nums text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {t('ថ្ងៃជួញដូរ / ខែ', 'Trading Days / Mo')}
            </label>
            <NumberInput
              min={1}
              max={31}
              step={1}
              value={targets.tradingDaysPerMonth}
              onChange={(val) => onUpdateTargets({ tradingDaysPerMonth: val })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono tabular-nums text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-amber-700 mb-1.5">
              {t('គោលដៅប្រចាំថ្ងៃ ($)', 'Daily Target ($)')}
            </label>
            <NumberInput
              min={0.1}
              step="any"
              value={targets.dailyTargetAmount}
              disabled={targets.syncMode !== TargetSyncMode.FROM_DAILY}
              onChange={(val) => onUpdateTargets({ dailyTargetAmount: val })}
              className={`w-full px-3 py-2 rounded-xl border font-mono tabular-nums text-sm font-bold focus:outline-none focus:ring-2 focus:ring-amber-500 ${
                targets.syncMode === TargetSyncMode.FROM_DAILY
                  ? 'border-amber-400 bg-amber-50/40 text-amber-900'
                  : 'border-slate-200 bg-slate-50 text-slate-500'
              }`}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-indigo-700 mb-1.5">
              {t('គោលដៅប្រចាំខែ ($)', 'Monthly Target ($)')}
            </label>
            <NumberInput
              min={0.1}
              step="any"
              value={targets.monthlyTargetAmount}
              disabled={targets.syncMode !== TargetSyncMode.FROM_MONTHLY}
              onChange={(val) => onUpdateTargets({ monthlyTargetAmount: val })}
              className={`w-full px-3 py-2 rounded-xl border font-mono tabular-nums text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                targets.syncMode === TargetSyncMode.FROM_MONTHLY
                  ? 'border-indigo-400 bg-indigo-50/40 text-indigo-900'
                  : 'border-slate-200 bg-slate-50 text-slate-500'
              }`}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-emerald-700 mb-1.5">
              {t('គោលដៅប្រចាំឆ្នាំ ($)', 'Yearly Target ($)')}
            </label>
            <NumberInput
              min={0.1}
              step="any"
              value={targets.yearlyTargetAmount}
              disabled={targets.syncMode !== TargetSyncMode.FROM_YEARLY}
              onChange={(val) => onUpdateTargets({ yearlyTargetAmount: val })}
              className={`w-full px-3 py-2 rounded-xl border font-mono tabular-nums text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                targets.syncMode === TargetSyncMode.FROM_YEARLY
                  ? 'border-emerald-400 bg-emerald-50/40 text-emerald-900'
                  : 'border-slate-200 bg-slate-50 text-slate-500'
              }`}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-violet-700 mb-1.5">
              {t('% ប្រចាំថ្ងៃ / Max Loss %', 'Daily % / Max Loss %')}
            </label>
            <div className="flex items-center gap-1.5">
              <NumberInput
                min={0.05}
                step="any"
                value={targets.dailyTargetPercent}
                disabled={targets.syncMode !== TargetSyncMode.COMPOUND_PERCENT}
                onChange={(val) => onUpdateTargets({ dailyTargetPercent: val })}
                title={t('គោលដៅ % ប្រចាំថ្ងៃ', 'Daily Target %')}
                className={`w-1/2 px-2 py-2 rounded-xl border font-mono tabular-nums text-sm font-bold focus:outline-none ${
                  targets.syncMode === TargetSyncMode.COMPOUND_PERCENT
                    ? 'border-violet-400 bg-violet-50/40 text-violet-900'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              />
              <NumberInput
                min={0.1}
                max={50}
                step="any"
                value={targets.maxDailyLossPercent}
                onChange={(val) => onUpdateTargets({ maxDailyLossPercent: val })}
                title={t('ដែនកំណត់ខាតអតិបរមាប្រចាំថ្ងៃ %', 'Max Daily Loss %')}
                className="w-1/2 px-2 py-2 rounded-xl border border-rose-300 bg-rose-50/40 font-mono tabular-nums text-sm font-bold text-rose-800 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5 text-rose-700 font-medium">
            <ShieldAlert className="w-4 h-4" />
            {t('ដែនកំណត់ខាតប្រចាំថ្ងៃ (Max Daily Loss):', 'Max Daily Loss Limit:')}{' '}
            {targets.maxDailyLossPercent}% ={' '}
            <strong className="font-mono tabular-nums">
              {formatPrimaryMoney(maxDailyLossAmt, currency)}
            </strong>
          </span>
          <span>·</span>
          <span>
            {t(
              'សមាមាត្រ R:R គោលដៅប្រចាំថ្ងៃធៀបដែនកំណត់ខាត:',
              'Daily Target vs Max Loss R:R:',
            )}{' '}
            <strong className="font-mono tabular-nums text-slate-800">
              1 : {(targets.dailyTargetPercent / Math.max(0.1, targets.maxDailyLossPercent)).toFixed(2)}
            </strong>
          </span>
        </div>
      </div>

      {/* Live Target Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {cards.map((c) => {
          const pct = c.goal > 0 ? Math.max(0, (c.actual / c.goal) * 100) : 0;
          const achieved = c.actual >= c.goal && c.goal > 0;
          const goalKhr = formatSecondaryKHR(c.goal, currency);
          return (
            <div key={c.title} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-sm font-bold text-slate-900">{c.title}</h3>
                <span className={`px-2 py-0.5 rounded-md text-xs font-mono font-bold ${c.badge}`}>
                  {pct.toFixed(1)}%
                </span>
              </div>
              <div className="flex items-baseline justify-between font-mono tabular-nums mb-2">
                <div>
                  <span className="text-2xl font-bold text-slate-900 block">
                    {formatPrimaryMoney(c.goal, currency)}
                  </span>
                  {goalKhr && (
                    <span className="text-[11px] text-slate-400 block">
                      {goalKhr.replace(/^\+/, '')}
                    </span>
                  )}
                </div>
                <span
                  className={`text-sm font-bold ${
                    c.actual >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {t('ជាក់ស្តែង', 'Actual')} {formatSignedPrimaryMoney(c.actual, currency)}
                </span>
              </div>
              <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden mb-3">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${c.grad}`}
                  style={{ width: `${Math.min(100, pct)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{c.sub}</span>
                {achieved ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t('គ្រប់គោលដៅ', 'Goal Reached')}
                  </span>
                ) : (
                  <span className="font-mono tabular-nums">
                    {t('ខ្វះ', 'Remaining')} {formatPrimaryMoney(Math.max(0, c.goal - c.actual), currency)}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* 12-Month Growth Projection Table & Visual */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-white flex items-center justify-center">
              {targets.syncMode === TargetSyncMode.COMPOUND_PERCENT ? (
                <Sparkles className="w-4 h-4" />
              ) : (
                <TrendingUp className="w-4 h-4" />
              )}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {t(
                  'ផែនការកំណើនដើមទុនរយៈពេល ១២ ខែ (12-Month Projection)',
                  '12-Month Capital Growth Projection',
                )}
              </h3>
              <p className="text-xs text-slate-500">
                {targets.syncMode === TargetSyncMode.COMPOUND_PERCENT
                  ? t(
                      `គណនាបែប Compounding ${targets.dailyTargetPercent}% ក្នុង ១ ថ្ងៃ (${targets.tradingDaysPerMonth} ថ្ងៃ/ខែ)`,
                      `Compounding ${targets.dailyTargetPercent}% per day (${targets.tradingDaysPerMonth} trading days/month)`,
                    )
                  : t(
                      `គណនាបែបថេរ ${formatPrimaryMoney(targets.monthlyTargetAmount, currency)} ក្នុង ១ ខែ`,
                      `Linear target of ${formatPrimaryMoney(targets.monthlyTargetAmount, currency)} per month`,
                    )}
              </p>
            </div>
          </div>
        </div>

        {/* Colorful 12-Month Visual Bars */}
        <div className="grid grid-cols-12 gap-2 items-end h-44 px-2 pt-4 pb-2 bg-slate-50/80 rounded-xl border border-slate-200/70 mb-5">
          {projectionRows.map((row) => {
            const heightPct = Math.max(12, (row.endBalance / maxBalance) * 100);
            return (
              <div key={row.month} className="flex flex-col items-center h-full justify-end group">
                <div className="text-[10px] font-mono tabular-nums text-slate-600 mb-1 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                  {formatPrimaryMoney(row.endBalance, currency)}
                </div>
                <div
                  className="w-full max-w-[34px] rounded-t-lg bg-gradient-to-t from-indigo-600 via-cyan-500 to-emerald-400 transition-all group-hover:opacity-90"
                  style={{ height: `${heightPct}%` }}
                  title={
                    lang === 'en'
                      ? `Month ${row.month}: ${formatPrimaryMoney(row.endBalance, currency)}`
                      : `ខែទី ${row.month}: ${formatPrimaryMoney(row.endBalance, currency)}`
                  }
                />
                <span className="mt-1.5 text-[10px] font-mono font-semibold text-slate-600">
                  M{row.month}
                </span>
              </div>
            );
          })}
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-y border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-4">{t('ខែ (Month)', 'Month')}</th>
                <th className="py-2.5 px-4 text-right">{t('ដើមទុនដើមខែ', 'Start Balance')}</th>
                <th className="py-2.5 px-4 text-right">{t('ចំណេញរំពឹងទុកប្រចាំខែ', 'Projected Monthly Profit')}</th>
                <th className="py-2.5 px-4 text-right">{t('សមតុល្យចុងខែ', 'End Balance')}</th>
                <th className="py-2.5 px-4 text-right">{t('កំណើន ROI សរុប', 'Cumulative ROI')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {projectionRows.map((row) => (
                <tr key={row.month} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-sans font-semibold text-slate-800">
                    {lang === 'en' ? `Month ${row.month}` : `ខែទី ${row.month}`}
                  </td>
                  <td className="py-2.5 px-4 text-right text-slate-600">
                    {formatPrimaryMoney(row.startBalance, currency)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-semibold text-emerald-600">
                    {formatSignedPrimaryMoney(row.profitEarned, currency)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-bold text-indigo-700">
                    {formatPrimaryMoney(row.endBalance, currency)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-semibold text-amber-700">
                    {formatPercent(row.roiPercent, true)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
