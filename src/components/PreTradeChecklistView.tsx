import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Pencil,
  Plus,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { CurrencySettings } from '../types/trading';
import {
  PRE_TRADE_CHECKLIST_ITEMS,
  formatPrimaryMoney,
} from '../utils/tradingMath';
import { useLanguage } from '../contexts/LanguageContext';
import { NumberInput } from './NumberInput';

const PRETRADE_DRAFT_KEY = 'xauusd_excel_pretrade_draft_v1';

interface PreTradeChecklistViewProps {
  todayTradeCount: number;
  maxTradesPerDay: number;
  todayPnL: number;
  startingCapital: number;
  maxDailyLossPercent: number;
  currency: CurrencySettings;
  checkedIds?: string[];
  onChangeCheckedIds?: (nextIds: string[]) => void;
  onLogTrade: () => void;
  onOpenLotCalculator: () => void;
  onUpdateMaxDailyLossPercent: (pct: number) => void;
  onChangeMaxTradesPerDay: (maxTrades: number) => void;
}

export const PreTradeChecklistView: React.FC<PreTradeChecklistViewProps> = ({
  todayTradeCount,
  maxTradesPerDay,
  todayPnL,
  startingCapital,
  maxDailyLossPercent,
  currency,
  checkedIds: controlledCheckedIds,
  onChangeCheckedIds,
  onLogTrade,
  onOpenLotCalculator,
  onUpdateMaxDailyLossPercent,
  onChangeMaxTradesPerDay,
}) => {
  const { lang, t } = useLanguage();

  const [localCheckedIds, setLocalCheckedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(PRETRADE_DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  const checkedIds = controlledCheckedIds ?? localCheckedIds;

  const setCheckedIds = (updater: string[] | ((prev: string[]) => string[])) => {
    const next = typeof updater === 'function' ? updater(checkedIds) : updater;
    if (onChangeCheckedIds) {
      onChangeCheckedIds(next);
    } else {
      setLocalCheckedIds(next);
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem(PRETRADE_DRAFT_KEY, JSON.stringify(checkedIds));
    } catch {
      // ignore
    }
  }, [checkedIds]);

  const toggleRule = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const allReady = checkedIds.length === PRE_TRADE_CHECKLIST_ITEMS.length;
  const reachedCap = todayTradeCount >= maxTradesPerDay;
  const maxDailyLossAmount = (startingCapital * maxDailyLossPercent) / 100;
  const breachedDailyLoss = todayPnL <= -maxDailyLossAmount && maxDailyLossAmount > 0;
  const progressPct = (checkedIds.length / PRE_TRADE_CHECKLIST_ITEMS.length) * 100;

  const handleUsdLossChange = (usdAmount: number) => {
    const safeCapital = Math.max(1, startingCapital);
    const pct = Number(Math.min(100, Math.max(0.1, (usdAmount / safeCapital) * 100)).toFixed(2));
    onUpdateMaxDailyLossPercent(pct);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-teal-200/90 p-5 sm:p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shrink-0">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              {t(
                'Pre-Trade Checklist (វិន័យមុនចូល Order)',
                'Pre-Trade Checklist (Discipline Before Entry)',
              )}
            </h1>
            <p className="text-xs text-slate-500">
              {t(
                'ផ្ទៀងផ្ទាត់លក្ខខណ្ឌទាំង ៥ មុនចុច Buy ឬ Sell XAUUSD ដើម្បីការពារដើមទុន និងកាត់បន្ថយកំហុស FOMO',
                'Verify all 5 execution rules before entering XAUUSD to protect capital and avoid FOMO',
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenLotCalculator}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Calculator className="w-3.5 h-3.5" />
            {t('គណនា Lot & Risk', 'Lot & Risk Calc')}
          </button>
          <button
            type="button"
            onClick={onLogTrade}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white hover:opacity-95 text-xs font-semibold transition-opacity cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('កត់ត្រា Trade', 'Log Trade')}
          </button>
        </div>
      </div>

      {/* Daily Discipline & Guardrail Status */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div
          className={`rounded-2xl border p-4 bg-white shadow-xs ${
            reachedCap ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500 font-medium">
              {t('ចំនួន Trade ថ្ងៃនេះ (Daily Cap)', 'Today Trades (Daily Cap)')}
            </span>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg ${
                reachedCap
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {reachedCap ? t('គ្រប់កំណត់', 'Limit Reached') : t('នៅមានសិទ្ធិ', 'Available')}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span
              className={`text-2xl font-extrabold font-mono tabular-nums ${
                reachedCap ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              {todayTradeCount} / {maxTradesPerDay}
            </span>
            <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
              <Pencil className="w-3 h-3 text-slate-400" />
              <span>{t('កំណត់', 'Cap')}:</span>
              <NumberInput
                min={1}
                max={50}
                step={1}
                value={maxTradesPerDay}
                onChange={(val) => onChangeMaxTradesPerDay(Math.max(1, Math.round(val)))}
                ariaLabel={t('កំណត់ចំនួន Trade អតិបរមាប្រចាំថ្ងៃ', 'Max trades per day')}
                className="w-11 bg-transparent font-mono font-bold text-slate-900 text-right focus:outline-none"
              />
            </label>
          </div>
        </div>

        <div
          className={`rounded-2xl border p-4 bg-white shadow-xs ${
            breachedDailyLoss ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500 font-medium">
              {t('ដែនកំណត់ខាតប្រចាំថ្ងៃ (Max Loss)', 'Max Daily Loss Guardrail')}
            </span>
            <span className="text-[11px] text-slate-400 font-mono">
              {maxDailyLossPercent}% × ${startingCapital.toLocaleString('en-US', { maximumFractionDigits: 0 })}
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-xl font-extrabold font-mono tabular-nums text-rose-600">
              -{formatPrimaryMoney(maxDailyLossAmount, currency)}
            </span>
            <span className="text-xs font-mono font-semibold text-slate-500">
              ({maxDailyLossPercent}%)
            </span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="flex items-center justify-between gap-1 px-2 py-1 rounded-lg bg-rose-50/60 border border-rose-200/80 text-xs">
              <span className="text-rose-700 font-semibold">-USD</span>
              <NumberInput
                min={1}
                max={Math.max(1, startingCapital)}
                step="any"
                value={Number(maxDailyLossAmount.toFixed(2))}
                onChange={handleUsdLossChange}
                ariaLabel={t('ដែនកំណត់ខាតប្រចាំថ្ងៃជាដុល្លារ', 'Max daily loss in USD')}
                className="w-16 bg-transparent font-mono font-bold text-rose-700 text-right focus:outline-none"
              />
            </label>
            <label className="flex items-center justify-between gap-1 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <span className="text-slate-600 font-semibold">%</span>
              <NumberInput
                min={0.1}
                max={100}
                step={0.5}
                value={maxDailyLossPercent}
                onChange={(val) =>
                  onUpdateMaxDailyLossPercent(Number(Math.min(100, Math.max(0.1, val)).toFixed(2)))
                }
                ariaLabel={t('ដែនកំណត់ខាតប្រចាំថ្ងៃជាភាគរយ', 'Max daily loss percentage')}
                className="w-14 bg-transparent font-mono font-bold text-slate-900 text-right focus:outline-none"
              />
            </label>
          </div>
        </div>

        <div className="rounded-2xl border border-teal-200 p-4 bg-white shadow-xs">
          <div className="text-xs text-slate-500 font-medium">
            {t('ភាពរួចរាល់ Checklist', 'Checklist Readiness')}
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span
              className={`text-2xl font-extrabold font-mono tabular-nums ${
                allReady ? 'text-emerald-600' : 'text-amber-600'
              }`}
            >
              {checkedIds.length} / {PRE_TRADE_CHECKLIST_ITEMS.length}
            </span>
            <span className="text-xs font-mono font-bold text-teal-700">
              {progressPct.toFixed(0)}%
            </span>
          </div>
        </div>
      </div>

      {/* Warning Banners if Daily Cap or Daily Loss Breached */}
      {(reachedCap || breachedDailyLoss) && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 text-xs flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-bold text-sm">
              {t('សញ្ញាព្រមានវិន័យប្រចាំថ្ងៃ!', 'Daily Discipline Alert!')}
            </div>
            <p className="text-rose-800 leading-relaxed">
              {reachedCap &&
                t(
                  `ថ្ងៃនេះអ្នកបាន Trade គ្រប់កំណត់ ${todayTradeCount}/${maxTradesPerDay} ជើងហើយ។ `,
                  `You have reached your ${todayTradeCount}/${maxTradesPerDay} daily trade limit. `,
                )}
              {breachedDailyLoss &&
                t(
                  `ការខាតថ្ងៃនេះដល់ដែនកំណត់ Max Daily Loss (${maxDailyLossPercent}%) ហើយ។ `,
                  `Today's drawdown has hit your Max Daily Loss (${maxDailyLossPercent}%). `,
                )}
              {t(
                'គួរឈប់សម្រាក បិទ Chart និងរក្សាដើមទុនសម្រាប់ថ្ងៃស្អែក។',
                'Step away from the charts and protect your capital for tomorrow.',
              )}
            </p>
          </div>
        </div>
      )}

      {/* Main Interactive Checklist Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldCheck className="w-4 h-4 text-teal-600" />
            <span>
              {t(
                'លក្ខខណ្ឌ ៥ ចំណុចមុនចូល Order XAUUSD',
                '5-Step Pre-Trade Execution Rules',
              )}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setCheckedIds([])}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t('សម្អាត', 'Reset')}
            </button>
            <button
              type="button"
              onClick={() =>
                setCheckedIds(
                  allReady ? [] : PRE_TRADE_CHECKLIST_ITEMS.map((item) => item.id),
                )
              }
              className="px-3 py-1.5 rounded-lg bg-teal-50 text-teal-700 border border-teal-200 hover:bg-teal-100 text-xs font-semibold transition-colors cursor-pointer"
            >
              {allReady ? t('ដក Tick ទាំងអស់', 'Uncheck All') : t('Tick ទាំងអស់', 'Check All')}
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              allReady
                ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                : 'bg-gradient-to-r from-amber-400 to-orange-500'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="space-y-2.5">
          {PRE_TRADE_CHECKLIST_ITEMS.map((item, idx) => {
            const checked = checkedIds.includes(item.id);
            return (
              <label
                key={item.id}
                className={`flex items-start gap-3 p-3.5 rounded-xl border transition-all cursor-pointer ${
                  checked
                    ? 'bg-emerald-50/60 border-emerald-300 shadow-xs'
                    : 'bg-slate-50/60 border-slate-200 hover:bg-white hover:border-slate-300'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleRule(item.id)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-700">
                      #{idx + 1}
                    </span>
                    <span>{lang === 'en' ? item.titleEn : item.title}</span>
                    {checked && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 ml-auto" />}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {lang === 'en' ? item.hintEn : item.hint}
                  </p>
                </div>
              </label>
            );
          })}
        </div>

        <div
          className={`px-4 py-3 rounded-xl text-xs font-semibold text-center ${
            allReady && !reachedCap && !breachedDailyLoss
              ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white'
              : reachedCap || breachedDailyLoss
              ? 'bg-rose-100 text-rose-800 border border-rose-200'
              : 'bg-slate-100 text-slate-700'
          }`}
        >
          {allReady
            ? reachedCap || breachedDailyLoss
              ? t(
                  'Setup ត្រឹមត្រូវ តែអ្នកដល់ដែនកំណត់វិន័យថ្ងៃនេះហើយ — គួរឈប់ Trade សិន!',
                  'Setup is valid, but you hit today’s discipline limit — consider stopping!',
                )
              : t(
                  'រួចរាល់ 100%! Setup មានវិន័យគ្រប់ជ្រុងជ្រោយ អាចចូល Order និងដាក់ SL ច្បាស់លាស់បាន',
                  '100% Ready! Disciplined setup confirmed — execute with a fixed Stop Loss',
                )
            : t(
                `សូមពិនិត្យ និង Tick ឱ្យគ្រប់ ${PRE_TRADE_CHECKLIST_ITEMS.length} លក្ខខណ្ឌមុនចូល Order`,
                `Review and check all ${PRE_TRADE_CHECKLIST_ITEMS.length} rules before entering`,
              )}
        </div>
      </div>
    </div>
  );
};
