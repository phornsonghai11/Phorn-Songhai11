import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Award,
  Brain,
  Calculator,
  Calendar,
  Clock,
  FileSpreadsheet,
  Layers,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import {
  CurrencySettings,
  EntryCategory,
  PeriodStats,
  TradingEntry,
  TradingSession,
} from '../types/trading';
import {
  MISTAKE_GROUPS,
  formatPercent,
  formatPrimaryMoney,
  formatSecondaryKHR,
  formatSignedPrimaryMoney,
  getNetAmount,
} from '../utils/tradingMath';
import { NumberInput } from './NumberInput';
import { useLanguage } from '../contexts/LanguageContext';

interface ExtrasAndCalculatorProps {
  entries: TradingEntry[];
  stats: PeriodStats;
  currentEquity: number;
  currency: CurrencySettings;
  onOpenLotCalculator?: () => void;
}

export const ExtrasAndCalculator: React.FC<ExtrasAndCalculatorProps> = ({
  entries,
  stats,
  currentEquity,
  currency,
  onOpenLotCalculator,
}) => {
  const { t } = useLanguage();
  const [balance, setBalance] = useState<number>(Math.max(100, Math.round(currentEquity)));
  const [riskPercent, setRiskPercent] = useState<number>(1);
  const [slPoints, setSlPoints] = useState<number>(5);

  const riskUSD = (balance * riskPercent) / 100;
  const safeLot = slPoints > 0 ? riskUSD / (slPoints * 100) : 0;
  const slPips = slPoints * 10;

  const setupStats = useMemo(() => {
    const trades = entries.filter((e) => e.category === EntryCategory.TRADE);
    const map = new Map<
      string,
      {
        setup: string;
        count: number;
        wins: number;
        losses: number;
        grossWin: number;
        grossLoss: number;
        net: number;
        lots: number;
      }
    >();

    for (const tr of trades) {
      const key = tr.setup?.trim() || t('ទូទៅ (Unspecified)', 'Unspecified');
      const row = map.get(key) ?? {
        setup: key,
        count: 0,
        wins: 0,
        losses: 0,
        grossWin: 0,
        grossLoss: 0,
        net: 0,
        lots: 0,
      };
      const net = getNetAmount(tr);
      row.count += 1;
      if (net > 0) {
        row.wins += 1;
        row.grossWin += net;
      } else if (net < 0) {
        row.losses += 1;
        row.grossLoss += Math.abs(net);
      }
      row.net += net;
      row.lots += tr.lotSize || 0;
      map.set(key, row);
    }

    return Array.from(map.values()).sort((a, b) => b.net - a.net);
  }, [entries, t]);

  const { sessionStats, bestCombo } = useMemo(() => {
    const trades = entries.filter((e) => e.category === EntryCategory.TRADE);
    const sessionOrder: TradingSession[] = [
      TradingSession.ASIAN,
      TradingSession.LONDON,
      TradingSession.OVERLAP,
      TradingSession.NEW_YORK,
      TradingSession.GENERAL,
    ];
    const sessionMeta: Record<
      TradingSession,
      { labelKm: string; labelEn: string; hours: string; badgeClass: string }
    > = {
      [TradingSession.ASIAN]: {
        labelKm: 'Asian Session (អាស៊ី)',
        labelEn: 'Asian Session',
        hours: '06:00 - 14:00 ICT',
        badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
      },
      [TradingSession.LONDON]: {
        labelKm: 'London Session (ឡុងដ៍)',
        labelEn: 'London Session',
        hours: '14:00 - 19:00 ICT',
        badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      },
      [TradingSession.OVERLAP]: {
        labelKm: 'London/NY Overlap',
        labelEn: 'London/NY Overlap',
        hours: '19:00 - 23:00 ICT',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      },
      [TradingSession.NEW_YORK]: {
        labelKm: 'New York Session (ញូវយ៉ក)',
        labelEn: 'New York Session',
        hours: '23:00 - 04:00 ICT',
        badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
      },
      [TradingSession.GENERAL]: {
        labelKm: 'ទូទៅ (General)',
        labelEn: 'General',
        hours: 'All Hours',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      },
    };

    const sMap = new Map<
      TradingSession,
      {
        session: TradingSession;
        count: number;
        wins: number;
        losses: number;
        grossWin: number;
        grossLoss: number;
        net: number;
        lots: number;
        setupNet: Map<string, { count: number; wins: number; net: number }>;
      }
    >();

    for (const s of sessionOrder) {
      sMap.set(s, {
        session: s,
        count: 0,
        wins: 0,
        losses: 0,
        grossWin: 0,
        grossLoss: 0,
        net: 0,
        lots: 0,
        setupNet: new Map(),
      });
    }

    for (const tr of trades) {
      const sess = sessionOrder.includes(tr.session) ? tr.session : TradingSession.GENERAL;
      const bucket = sMap.get(sess)!;
      const net = getNetAmount(tr);
      bucket.count += 1;
      if (net > 0) {
        bucket.wins += 1;
        bucket.grossWin += net;
      } else if (net < 0) {
        bucket.losses += 1;
        bucket.grossLoss += Math.abs(net);
      }
      bucket.net += net;
      bucket.lots += tr.lotSize || 0;

      const setupKey = tr.setup?.trim() || t('ទូទៅ', 'General');
      const sb = bucket.setupNet.get(setupKey) ?? { count: 0, wins: 0, net: 0 };
      sb.count += 1;
      if (net > 0) sb.wins += 1;
      sb.net += net;
      bucket.setupNet.set(setupKey, sb);
    }

    interface TopCombo {
      sessionLabel: string;
      setup: string;
      net: number;
      winRate: number;
      count: number;
    }
    let topCombo: TopCombo | null = null;
    const rows = [];

    for (const r of sMap.values()) {
      if (r.count === 0) continue;
      const meta = sessionMeta[r.session];
      const sortedSetups = Array.from(r.setupNet.entries()).sort((a, b) => b[1].net - a[1].net);
      const topSetup = sortedSetups[0];
      if (topSetup && (!topCombo || topSetup[1].net > topCombo.net)) {
        topCombo = {
          sessionLabel: t(meta.labelKm, meta.labelEn),
          setup: topSetup[0],
          net: topSetup[1].net,
          winRate: topSetup[1].count > 0 ? (topSetup[1].wins / topSetup[1].count) * 100 : 0,
          count: topSetup[1].count,
        };
      }
      const pf = r.grossLoss > 0 ? r.grossWin / r.grossLoss : r.grossWin > 0 ? Infinity : 0;
      rows.push({
        ...r,
        label: t(meta.labelKm, meta.labelEn),
        hours: meta.hours,
        badgeClass: meta.badgeClass,
        winRate: r.count > 0 ? (r.wins / r.count) * 100 : 0,
        profitFactor: pf,
        bestSetup: topSetup ? topSetup[0] : null,
      });
    }

    rows.sort((a, b) => b.net - a.net);

    return { sessionStats: rows, bestCombo: topCombo };
  }, [entries, t]);

  const { emotionStats, mistakeStats } = useMemo(() => {
    const trades = entries.filter((e) => e.category === EntryCategory.TRADE);
    const emoMap = new Map<string, { label: string; count: number; wins: number; net: number }>();
    const misMap = new Map<string, { label: string; count: number; wins: number; net: number }>();

    for (const tr of trades) {
      const net = getNetAmount(tr);
      const emoKey = tr.emotion?.trim() || t('មិនបានបញ្ជាក់', 'Unspecified');
      const eRow = emoMap.get(emoKey) ?? { label: emoKey, count: 0, wins: 0, net: 0 };
      eRow.count += 1;
      if (net > 0) eRow.wins += 1;
      eRow.net += net;
      emoMap.set(emoKey, eRow);

      const misKey = tr.mistakeTag?.trim() || t('គ្មានកំហុស (Disciplined)', 'No Mistake (Disciplined)');
      const mRow = misMap.get(misKey) ?? { label: misKey, count: 0, wins: 0, net: 0 };
      mRow.count += 1;
      if (net > 0) mRow.wins += 1;
      mRow.net += net;
      misMap.set(misKey, mRow);
    }

    return {
      emotionStats: Array.from(emoMap.values()).sort((a, b) => b.net - a.net),
      mistakeStats: Array.from(misMap.values()).sort((a, b) => a.net - b.net),
    };
  }, [entries, t]);

  const bonusFunctions = [
    {
      icon: Calculator,
      title: t(
        '1. ម៉ាស៊ីនគណនា Lot Size & Risk (XAUUSD)',
        '1. XAUUSD Lot Size & Risk Calculator',
      ),
      desc: t(
        'គណនាទំហំ Lot សុវត្ថិភាពដោយស្វ័យប្រវត្តិ ផ្អែកលើដើមទុន ភាគរយហានិភ័យ (1%-2%) និង Stop Loss មាស ($/Pips) កុំឱ្យ Over-lot។',
        'Automatically calculates safe lot size based on equity, risk % (1%-2%), and gold Stop Loss ($/Pips) to prevent over-lotting.',
      ),
      color: 'from-indigo-500 to-blue-600',
    },
    {
      icon: ShieldCheck,
      title: t(
        '2. ប្រព័ន្ធការពារការខាតបង់ (Daily Loss Guardrail)',
        '2. Daily Loss Guardrail',
      ),
      desc: t(
        'កំណត់ដែនកំណត់ខាតអតិបរមាប្រចាំថ្ងៃ (ឧ. 3%)។ ពេលជិតដល់ដែនកំណត់ ប្រព័ន្ធនឹងជូនដំណឹងឱ្យឈប់ Trade ដើម្បីការពារដើមទុន។',
        'Set a max daily drawdown cap (e.g., 3%). Get alerted before breaching your daily capital limit.',
      ),
      color: 'from-rose-500 to-pink-600',
    },
    {
      icon: Activity,
      title: t(
        '3. វិភាគម៉ោងទីផ្សារ & យុទ្ធសាស្ត្រ (Session & Setup Edge)',
        '3. Session & Setup Edge Analytics',
      ),
      desc: t(
        'តាមដានថា Asian, London, ឬ New York និង Setup ណាខ្លះ (SMC, Breakout, Liquidity Sweep) ដែលរកចំណេញ និង Win Rate ខ្ពស់ជាងគេ។',
        'Discover which sessions (Asian, London, NY) and setups (SMC, Breakout, Liquidity Sweep) produce your highest net profit and win rate.',
      ),
      color: 'from-amber-500 to-orange-600',
    },
    {
      icon: Target,
      title: t(
        '4. គណនាកំណើនប្រាក់កើនទ្វេ (Compounding 12 ខែ)',
        '4. 12-Month Compounding Engine',
      ),
      desc: t(
        'កំណត់ % ចំណេញប្រចាំថ្ងៃ (ឧ. 1% ឬ 2%/ថ្ងៃ) រួចមើលគម្រោងកំណើនដើមទុនរយៈពេល ១២ ខែដោយស្វ័យប្រវត្តិ។',
        'Set a daily % target (e.g. 1% or 2%/day) and project your 12-month compounded account growth automatically.',
      ),
      color: 'from-emerald-500 to-teal-600',
    },
    {
      icon: Calendar,
      title: t(
        '5. ប្រតិទិន P&L និងសរុបប្រចាំសប្តាហ៍',
        '5. P&L Heatmap Calendar & Weekly Totals',
      ),
      desc: t(
        'មើលពណ៌បៃតង/ក្រហមប្រចាំថ្ងៃនៅលើប្រតិទិន រួមជាមួយបន្ទះសរុបប្រាក់ចំណេញប្រចាំសប្តាហ៍នីមួយៗ។',
        'Visualize daily green/red trading days on the calendar alongside weekly net P&L summaries.',
      ),
      color: 'from-violet-500 to-purple-600',
    },
    {
      icon: FileSpreadsheet,
      title: t(
        '6. Excel (.xlsx), PDF Report & Cloud Sync',
        '6. Excel (.xlsx), PDF Report & Cloud Sync',
      ),
      desc: t(
        'ទាញយក Excel ៣ ផ្ទាំង បោះពុម្ពរបាយការណ៍ PDF តាមគណនី (Real/Prop/Demo) គិតជា USD & រៀល និង Sync លើ Google Cloud។',
        'Export 3-sheet Excel workbooks, print multi-account PDF reports in USD & KHR, and sync across devices.',
      ),
      color: 'from-cyan-500 to-sky-600',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top 2-column split: Lot Calculator + Strategy Leaderboard */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* XAUUSD Lot Size & Risk Calculator */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 text-white flex items-center justify-center shrink-0">
                <Calculator className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {t(
                    'ម៉ាស៊ីនគណនា XAUUSD Lot Size & Risk/Reward',
                    'XAUUSD Lot Size & Risk/Reward Calculator',
                  )}
                </h2>
                <p className="text-xs text-slate-500">
                  {t(
                    'គណនា Lot សមស្របមុនចូល Order (1.00 Lot = $100 ក្នុង $1.00 ចលនាមាស)',
                    'Calculate safe lot size before entering (1.00 Lot = $100 per $1.00 gold move)',
                  )}
                </p>
              </div>
            </div>
            {onOpenLotCalculator && (
              <button
                onClick={onOpenLotCalculator}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t('បើកផ្ទាំងគណនាលម្អិត →', 'Open Full Calculator →')}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t('ដើមទុនគណនី ($)', 'Account Balance ($)')}
              </label>
              <NumberInput
                min={1}
                step="any"
                value={balance}
                onChange={(val) => setBalance(val)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono tabular-nums text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t('ហានិភ័យ Risk (%)', 'Risk (%)')}
              </label>
              <NumberInput
                min={0.1}
                max={25}
                step="any"
                value={riskPercent}
                onChange={(val) => setRiskPercent(val)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono tabular-nums text-sm font-bold text-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t('Stop Loss ($ ចលនាមាស)', 'Stop Loss ($ Gold Move)')}
              </label>
              <NumberInput
                min={0.1}
                step="any"
                value={slPoints}
                onChange={(val) => setSlPoints(val)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono tabular-nums text-sm font-bold text-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          <div className="p-4 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 text-white grid grid-cols-3 gap-4 text-center">
            <div>
              <div className="text-[11px] opacity-85">{t('ទំហំ Lot ណែនាំ', 'Recommended Lot')}</div>
              <div className="text-2xl font-bold font-mono tabular-nums mt-0.5">
                {safeLot.toFixed(2)}
              </div>
              <div className="text-[10px] opacity-80">Standard Lot</div>
            </div>
            <div>
              <div className="text-[11px] opacity-85">{t('ប្រាក់ហានិភ័យ (SL)', 'Risk Amount (SL)')}</div>
              <div className="text-2xl font-bold font-mono tabular-nums mt-0.5">
                -{formatPrimaryMoney(riskUSD, currency)}
              </div>
              <div className="text-[10px] opacity-80 font-mono">{slPips.toFixed(0)} Pips</div>
            </div>
            <div>
              <div className="text-[11px] opacity-85">{t('គោលដៅ 1:2 RR', '1:2 RR Target')}</div>
              <div className="text-2xl font-bold font-mono tabular-nums mt-0.5 text-emerald-300">
                +{formatPrimaryMoney(riskUSD * 2, currency)}
              </div>
              <div className="text-[10px] opacity-80 font-mono">{(slPips * 2).toFixed(0)} Pips</div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3 text-xs font-mono tabular-nums">
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 text-center">
              <span className="text-slate-500 font-sans block">TP 1:1 RR</span>
              <span className="font-bold text-emerald-700">
                +{formatPrimaryMoney(riskUSD, currency)}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 text-center">
              <span className="text-slate-500 font-sans block">TP 1:2 RR</span>
              <span className="font-bold text-emerald-700">
                +{formatPrimaryMoney(riskUSD * 2, currency)}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 text-center">
              <span className="text-slate-500 font-sans block">TP 1:3 RR</span>
              <span className="font-bold text-emerald-700">
                +{formatPrimaryMoney(riskUSD * 3, currency)}
              </span>
            </div>
          </div>
        </div>

        {/* Setup / Strategy Performance + Risk Metrics */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {t('ចំណាត់ថ្នាក់យុទ្ធសាស្ត្រ (Setup Performance)', 'Setup Performance Ranking')}
                </h2>
                <p className="text-xs text-slate-500">
                  {t(
                    'ប្រៀបធៀប Setup ណាដែលផ្តល់ប្រាក់ចំណេញ និង Win Rate ល្អបំផុត',
                    'Compare which setups yield the highest net profit and win rate',
                  )}
                </p>
              </div>
            </div>

            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {setupStats.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">
                  {t('មិនទាន់មានទិន្នន័យ Setup នៅឡើយទេ', 'No setup data yet')}
                </p>
              ) : (
                setupStats.map((s) => {
                  const wr = s.count > 0 ? (s.wins / s.count) * 100 : 0;
                  const pf =
                    s.grossLoss > 0
                      ? (s.grossWin / s.grossLoss).toFixed(2)
                      : s.grossWin > 0
                        ? '∞'
                        : '0.00';
                  const avgNet = s.count > 0 ? s.net / s.count : 0;
                  return (
                    <div
                      key={s.setup}
                      className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/70 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">{s.setup}</div>
                          <div className="text-slate-500 font-mono tabular-nums text-[11px]">
                            {s.count} Trades ({s.wins}W/{s.losses}L) · PF {pf} · {s.lots.toFixed(2)} Lots
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div
                            className={`font-mono tabular-nums font-bold text-sm ${
                              s.net >= 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {formatSignedPrimaryMoney(s.net, currency)}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            Avg {formatSignedPrimaryMoney(avgNet, currency)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              wr >= 50 ? 'bg-emerald-500' : 'bg-amber-500'
                            }`}
                            style={{ width: `${Math.min(100, wr)}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] font-bold text-slate-600 w-10 text-right">
                          {wr.toFixed(0)}%
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-3 gap-3 text-xs font-mono tabular-nums">
            <div>
              <span className="text-slate-500 font-sans block">Max Drawdown</span>
              <span className="font-bold text-rose-600">
                -{formatPrimaryMoney(stats.maxDrawdownAmount, currency)} (
                {formatPercent(stats.maxDrawdownPercent)})
              </span>
            </div>
            <div>
              <span className="text-slate-500 font-sans block">Expectancy / Trade</span>
              <span className={`font-bold ${stats.expectancy >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                {formatSignedPrimaryMoney(stats.expectancy, currency)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 font-sans block">Total Volume</span>
              <span className="font-bold text-indigo-700">{stats.totalLots.toFixed(2)} Lots</span>
            </div>
          </div>
        </div>
      </div>

      {/* Detailed Session Performance Breakdown + Best Session x Setup Edge */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {t(
                  'វិភាគម៉ោងទីផ្សារ XAUUSD (Session Performance Breakdown)',
                  'XAUUSD Trading Session Performance Breakdown',
                )}
              </h2>
              <p className="text-xs text-slate-500">
                {t(
                  'ប្រៀបធៀប Win Rate, Profit Factor និងប្រាក់ចំណេញរវាង Asian, London, Overlap និង New York',
                  'Compare Win Rate, Profit Factor & Net P&L across Asian, London, Overlap & New York',
                )}
              </p>
            </div>
          </div>

          {bestCombo && (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 text-xs">
              <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
              <div>
                <span className="text-emerald-800 font-medium">
                  {t('គូ Session × Setup ល្អបំផុត:', 'Best Edge:')}
                </span>{' '}
                <strong className="text-emerald-950">
                  {bestCombo.sessionLabel} · {bestCombo.setup}
                </strong>{' '}
                <span className="font-mono font-bold text-emerald-700">
                  ({formatSignedPrimaryMoney(bestCombo.net, currency)} · {bestCombo.winRate.toFixed(0)}% WR)
                </span>
              </div>
            </div>
          )}
        </div>

        {sessionStats.length === 0 ? (
          <p className="text-xs text-slate-400 py-8 text-center">
            {t('មិនទាន់មានកំណត់ត្រា Trade ដើម្បីវិភាគ Session នៅឡើយទេ', 'No trade data yet for session analytics')}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
            {sessionStats.map((row) => {
              const khrSub = formatSecondaryKHR(row.net, currency);
              const pfLabel =
                row.profitFactor === Infinity ? '∞' : row.profitFactor.toFixed(2);
              return (
                <div
                  key={row.session}
                  className="p-4 rounded-2xl border border-slate-200/90 bg-slate-50/50 hover:bg-white transition-colors space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-lg border text-[11px] font-bold ${row.badgeClass}`}
                      >
                        {row.label}
                      </span>
                      <div className="text-[11px] text-slate-400 font-mono mt-1">{row.hours}</div>
                    </div>
                    <div className="text-right">
                      <div
                        className={`text-base font-extrabold font-mono tabular-nums ${
                          row.net >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {formatSignedPrimaryMoney(row.net, currency)}
                      </div>
                      {khrSub && (
                        <div className="text-[10px] font-mono text-slate-400">{khrSub}</div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500">
                        Win Rate ({row.wins}W / {row.losses}L)
                      </span>
                      <span className="font-mono font-bold text-slate-800">
                        {row.winRate.toFixed(0)}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          row.winRate >= 50 ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                        style={{ width: `${Math.min(100, row.winRate)}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/70 text-[11px] font-mono tabular-nums">
                    <div>
                      <span className="text-slate-400 font-sans block">Trades</span>
                      <span className="font-bold text-slate-800">{row.count}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 font-sans block">PF</span>
                      <span className="font-bold text-indigo-700">{pfLabel}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 font-sans block">Lots</span>
                      <span className="font-bold text-slate-800">{row.lots.toFixed(2)}</span>
                    </div>
                  </div>

                  {row.bestSetup && (
                    <div className="text-[11px] text-slate-600 bg-white rounded-lg border border-slate-200/80 px-2.5 py-1.5 truncate">
                      <span className="text-slate-400">{t('Setup ល្អ:', 'Top:')}</span>{' '}
                      <span className="font-semibold text-slate-800">{row.bestSetup}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Psychology & Mistake Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white flex items-center justify-center shrink-0">
              <Brain className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {t('វិភាគចិត្តសាស្ត្រ Trading (Emotion Analytics)', 'Trading Psychology & Emotion Analytics')}
              </h3>
              <p className="text-xs text-slate-500">
                {t(
                  'ស្វែងយល់ថាអារម្មណ៍ណាជួយឱ្យអ្នកឈ្នះ ឬធ្វើឱ្យបាត់បង់ប្រាក់',
                  'See which emotional states drive wins vs. unnecessary losses',
                )}
              </p>
            </div>
          </div>

          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
            {emotionStats.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                {t('មិនទាន់មានទិន្នន័យចិត្តសាស្ត្រនៅឡើយទេ', 'No psychology data yet')}
              </p>
            ) : (
              emotionStats.map((row) => {
                const wr = row.count > 0 ? (row.wins / row.count) * 100 : 0;
                return (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50/80 border border-slate-200/70 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900">{row.label}</div>
                      <div className="text-slate-500 font-mono tabular-nums">
                        {row.count} Trades · Win {wr.toFixed(0)}%
                      </div>
                    </div>
                    <div
                      className={`font-mono tabular-nums font-bold text-sm ${
                        row.net >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {formatSignedPrimaryMoney(row.net, currency)}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 text-white flex items-center justify-center shrink-0">
              <AlertOctagon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {t('វិភាគកំហុសញឹកញាប់ (Mistake Cost Breakdown)', 'Mistake Cost Breakdown')}
              </h3>
              <p className="text-xs text-slate-500">
                {t(
                  'រកមើលកំហុសដែលធ្វើឱ្យខាតប្រាក់ច្រើនជាងគេ ដើម្បីកែតម្រូវវិន័យ Trading',
                  'Identify costly trading mistakes to strengthen execution discipline',
                )}
              </p>
            </div>
          </div>

          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
            {mistakeStats.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                {t('មិនទាន់មានទិន្នន័យកំហុសនៅឡើយទេ', 'No mistake tags logged yet')}
              </p>
            ) : (
              mistakeStats.map((row) => {
                const wr = row.count > 0 ? (row.wins / row.count) * 100 : 0;
                const isDisciplined = MISTAKE_GROUPS.disciplined.includes(row.label);
                return (
                  <div
                    key={row.label}
                    className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-xs ${
                      isDisciplined
                        ? 'bg-emerald-50/40 border-emerald-200/80'
                        : 'bg-rose-50/35 border-rose-200/70'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-slate-900">{row.label}</div>
                      <div className="text-slate-500 font-mono tabular-nums">
                        {row.count} Trades · Win {wr.toFixed(0)}%
                      </div>
                    </div>
                    <div
                      className={`font-mono tabular-nums font-bold text-sm ${
                        row.net >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {formatSignedPrimaryMoney(row.net, currency)}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Guide of Extra Helpful Functions */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <div className="flex items-center gap-2.5 mb-5">
          <Award className="w-5 h-5 text-amber-500" />
          <h3 className="text-base font-bold text-slate-900">
            {t(
              'មុខងារបន្ថែមសំខាន់ៗសម្រាប់ XAUUSD Trader ដែលមានស្រាប់ក្នុងកម្មវិធីនេះ',
              'Built-in Pro Tools for XAUUSD Traders',
            )}
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {bonusFunctions.map((fn) => {
            const Icon = fn.icon;
            return (
              <div
                key={fn.title}
                className="p-4 rounded-xl border border-slate-200/90 bg-slate-50/40 hover:bg-white transition-colors"
              >
                <div
                  className={`w-9 h-9 rounded-lg bg-gradient-to-br ${fn.color} text-white flex items-center justify-center mb-3`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <h4 className="text-sm font-bold text-slate-900 mb-1.5">{fn.title}</h4>
                <p className="text-xs text-slate-600 leading-relaxed">{fn.desc}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
