import React from 'react';
import { Printer, X } from 'lucide-react';
import {
  CurrencySettings,
  EntryCategory,
  PeriodStats,
  TimeFilter,
  TradeDirection,
  TradingAccount,
  TradingEntry,
} from '../types/trading';
import {
  formatKHR,
  formatKhmerDate,
  formatPercent,
  formatSignedKHR,
  formatSignedUSD,
  formatUSD,
  getAccountTypeLabel,
  getCategoryLabel,
  getNetAmount,
  getSessionLabel,
  getTodayISO,
} from '../utils/tradingMath';
import { useLanguage } from '../contexts/LanguageContext';

interface PrintReportModalProps {
  isOpen: boolean;
  account: TradingAccount;
  entries: TradingEntry[];
  stats: PeriodStats;
  timeFilter: TimeFilter;
  currency: CurrencySettings;
  onClose: () => void;
}

export const PrintReportModal: React.FC<PrintReportModalProps> = ({
  isOpen,
  account,
  entries,
  stats,
  timeFilter,
  currency,
  onClose,
}) => {
  const { lang, t } = useLanguage();

  if (!isOpen) return null;

  const periodLabel =
    timeFilter === TimeFilter.TODAY
      ? t('ប្រចាំថ្ងៃនេះ', 'Today')
      : timeFilter === TimeFilter.THIS_MONTH
      ? t('ប្រចាំខែនេះ', 'This Month')
      : timeFilter === TimeFilter.THIS_YEAR
      ? t('ប្រចាំឆ្នាំនេះ', 'This Year')
      : t('ប្រវត្តិទាំងអស់', 'All Time');

  const sortedEntries = [...entries].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto print:static print:block print:p-0 print:bg-white print:overflow-visible">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden print-only-area">
        {/* Modal Header (hidden on print) */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-4 no-print">
          <div>
            <h2 className="text-base font-bold">
              {t('របាយការណ៍លទ្ធផល Trading XAUUSD (PDF Report)', 'XAUUSD Trading Performance Report (PDF)')}
            </h2>
            <p className="text-xs text-slate-300">
              {t(
                'ចុច "បោះពុម្ព / រក្សាទុក PDF" រួចជ្រើសរើស Save as PDF ដើម្បីរក្សាទុករបាយការណ៍',
                'Click "Print / Save PDF" and choose Save as PDF to export this statement',
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              {t('បោះពុម្ព / រក្សាទុក PDF', 'Print / Save PDF')}
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-white/15 transition-colors cursor-pointer"
              aria-label={t('បិទ', 'Close')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Report Content */}
        <div className="p-8 overflow-y-auto space-y-6 text-slate-900 print-only-area">
          {/* Report Masthead */}
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b-2 border-slate-900">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                XAUUSD Pro Journal — {t('របាយការណ៍ប្រតិបត្តិការជួញដូរ', 'Trading Statement Report')}
              </h1>
              <p className="text-xs text-slate-600 mt-1">
                {t('គណនី:', 'Account:')} <strong>{account.name}</strong> ({getAccountTypeLabel(account.accountType, lang)}) · Broker:{' '}
                {account.broker || '-'}
              </p>
            </div>
            <div className="text-right text-xs font-mono tabular-nums text-slate-600">
              <div className="font-sans font-bold text-slate-900">
                {t('រយៈពេល:', 'Period:')} {periodLabel}
              </div>
              <div>
                {t('ថ្ងៃចេញរបាយការណ៍:', 'Generated:')} {formatKhmerDate(getTodayISO(), lang)}
              </div>
              <div>
                {t('អត្រាប្តូរប្រាក់:', 'FX Rate:')} 1 USD = {currency.khrRate.toLocaleString()} ៛
              </div>
            </div>
          </div>

          {/* Summary KPI Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
              <div className="text-slate-500">{t('ដើមទុនគោល (Capital)', 'Starting Capital')}</div>
              <div className="text-base font-bold font-mono tabular-nums mt-1">
                {formatUSD(account.startingCapital)}
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                {formatKHR(account.startingCapital, currency.khrRate)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
              <div className="text-slate-500">{t('ប្រាក់ចំណេញ/ខាតសុទ្ធ (Net P&L)', 'Net Trading P&L')}</div>
              <div
                className={`text-base font-bold font-mono tabular-nums mt-1 ${
                  stats.netTradingPnL >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatSignedUSD(stats.netTradingPnL)} ({formatPercent(stats.roiPercent, true)})
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                {formatSignedKHR(stats.netTradingPnL, currency.khrRate)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
              <div className="text-slate-500">Win Rate & Profit Factor</div>
              <div className="text-base font-bold font-mono tabular-nums mt-1 text-indigo-700">
                {stats.winRate.toFixed(1)}% · PF {stats.profitFactor.toFixed(2)}
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                {t(
                  `ឈ្នះ ${stats.wins} / ចាញ់ ${stats.losses} (${stats.totalTrades} ជើង)`,
                  `${stats.wins}W / ${stats.losses}L (${stats.totalTrades} Trades)`,
                )}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
              <div className="text-slate-500">{t('សមតុល្យបច្ចុប្បន្ន (Equity)', 'Current Equity')}</div>
              <div className="text-base font-bold font-mono tabular-nums mt-1 text-slate-900">
                {formatUSD(stats.currentEquity)}
              </div>
              <div className="text-[11px] font-mono text-rose-600">
                Max DD: -{formatUSD(stats.maxDrawdownAmount)} ({formatPercent(stats.maxDrawdownPercent)})
              </div>
            </div>
          </div>

          {/* Target Summary */}
          <div className="p-4 rounded-xl border border-slate-200 text-xs grid grid-cols-3 gap-4 font-mono tabular-nums">
            <div>
              <span className="font-sans text-slate-500 block">{t('គោលដៅប្រចាំថ្ងៃ', 'Daily Target')}</span>
              <strong className="text-sm">{formatUSD(account.dailyTargetAmount)}</strong>
              <span className="text-slate-400 ml-1">
                ({formatKHR(account.dailyTargetAmount, currency.khrRate)})
              </span>
            </div>
            <div>
              <span className="font-sans text-slate-500 block">{t('គោលដៅប្រចាំខែ', 'Monthly Target')}</span>
              <strong className="text-sm">{formatUSD(account.monthlyTargetAmount)}</strong>
              <span className="text-slate-400 ml-1">
                ({formatKHR(account.monthlyTargetAmount, currency.khrRate)})
              </span>
            </div>
            <div>
              <span className="font-sans text-slate-500 block">{t('គោលដៅប្រចាំឆ្នាំ', 'Yearly Target')}</span>
              <strong className="text-sm">{formatUSD(account.yearlyTargetAmount)}</strong>
              <span className="text-slate-400 ml-1">
                ({formatKHR(account.yearlyTargetAmount, currency.khrRate)})
              </span>
            </div>
          </div>

          {/* Itemized Ledger */}
          <div>
            <h3 className="text-sm font-bold text-slate-900 mb-2">
              {t(
                `តារាងប្រតិបត្តិការលម្អិត (${sortedEntries.length} ជួរ)`,
                `Itemized Ledger (${sortedEntries.length} Rows)`,
              )}
            </h3>
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="bg-slate-100 border-y border-slate-300 text-slate-700 font-semibold">
                  <th className="py-2 px-2">{t('ថ្ងៃខែ', 'Date')}</th>
                  <th className="py-2 px-2">{t('ប្រភេទ', 'Type')}</th>
                  <th className="py-2 px-2">Session</th>
                  <th className="py-2 px-2 text-right">Lot</th>
                  <th className="py-2 px-2 text-right">Net ($)</th>
                  <th className="py-2 px-2 text-right">{t('Net (រៀល)', 'Net (KHR)')}</th>
                  <th className="py-2 px-2">{t('Setup & កំហុស/ចិត្តសាស្ត្រ', 'Setup & Psychology / Tag')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sortedEntries.map((e) => {
                  const net = getNetAmount(e);
                  return (
                    <tr key={e.id}>
                      <td className="py-1.5 px-2 font-mono tabular-nums whitespace-nowrap">
                        {e.date}
                      </td>
                      <td className="py-1.5 px-2 whitespace-nowrap">
                        {e.category === EntryCategory.TRADE
                          ? `XAUUSD ${e.direction === TradeDirection.BUY ? 'BUY' : 'SELL'}`
                          : getCategoryLabel(e.category, lang)}
                      </td>
                      <td className="py-1.5 px-2">{getSessionLabel(e.session, lang)}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                        {e.lotSize > 0 ? e.lotSize.toFixed(2) : '-'}
                      </td>
                      <td
                        className={`py-1.5 px-2 text-right font-mono tabular-nums font-bold ${
                          net >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatSignedUSD(net)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-600">
                        {formatSignedKHR(net, currency.khrRate)}
                      </td>
                      <td className="py-1.5 px-2 text-slate-600">
                        {e.setup}
                        {e.mistakeTag ? ` · ${e.mistakeTag}` : ''}
                        {e.note ? ` (${e.note})` : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
