import React, { useMemo, useState } from 'react';
import { DailyAggregate, EntryCategory, PeriodStats, TradingEntry, TradingSession } from '../types/trading';
import {
  formatKhmerDate,
  formatPercent,
  formatSignedUSD,
  formatUSD,
  getNetAmount,
  getSessionLabel,
} from '../utils/tradingMath';
import { useLanguage } from '../contexts/LanguageContext';

interface EquityCurveChartProps {
  dailyAggs: DailyAggregate[];
  startingCapital: number;
  dailyTargetAmount: number;
}

export const EquityCurveChart: React.FC<EquityCurveChartProps> = ({
  dailyAggs,
  startingCapital,
  dailyTargetAmount,
}) => {
  const { lang, t } = useLanguage();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const points = useMemo(() => {
    if (dailyAggs.length === 0) return [];
    const base = [{ date: 'Start', equity: startingCapital, net: 0, pct: 0 }];
    dailyAggs.forEach((d, idx) => {
      base.push({
        date: d.date,
        equity: d.cumulativeEquity,
        net: d.netTradingPnL,
        pct: d.returnPercent,
      });
      void idx;
    });
    return base;
  }, [dailyAggs, startingCapital]);

  if (points.length <= 1) {
    return (
      <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-sm bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
        <span>
          {t(
            'មិនទាន់មានទិន្នន័យគ្រប់គ្រាន់សម្រាប់គូសក្រាហ្វ Equity នៅឡើយទេ',
            'Not enough data to plot Equity Curve yet',
          )}
        </span>
      </div>
    );
  }

  const width = 680;
  const height = 250;
  const padL = 64;
  const padR = 20;
  const padT = 22;
  const padB = 34;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const targetPoints = points.map((_, idx) => startingCapital + idx * dailyTargetAmount);
  const allValues = [...points.map((p) => p.equity), ...targetPoints];
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const spread = Math.max(100, rawMax - rawMin);
  const minVal = rawMin - spread * 0.12;
  const maxVal = rawMax + spread * 0.12;

  const getX = (idx: number) => padL + (idx / Math.max(1, points.length - 1)) * chartW;
  const getY = (val: number) => padT + ((maxVal - val) / (maxVal - minVal)) * chartH;

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(p.equity).toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${getX(points.length - 1).toFixed(1)} ${(padT + chartH).toFixed(1)} L ${getX(0).toFixed(1)} ${(padT + chartH).toFixed(1)} Z`;

  const targetPath = targetPoints
    .map((val, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(val).toFixed(1)}`)
    .join(' ');

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => minVal + (maxVal - minVal) * t);
  const activePoint = hoverIdx !== null ? points[hoverIdx] : points[points.length - 1];

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-indigo-700">
            <span className="w-3 h-1.5 rounded-full bg-gradient-to-r from-indigo-500 to-cyan-500 inline-block" />
            {t('សមតុល្យជាក់ស្តែង (Equity)', 'Actual Equity')}
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-amber-600">
            <span className="w-3 h-0.5 border-t-2 border-dashed border-amber-500 inline-block" />
            {t('គោលដៅរំពឹងទុក (Target Pace)', 'Target Pace')}
          </span>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-600">
          <span>
            {activePoint.date === 'Start' ? t('ដើមទុនដំបូង', 'Start') : formatKhmerDate(activePoint.date, lang)}
          </span>
          <span className="font-semibold text-indigo-700">{formatUSD(activePoint.equity)}</span>
          {activePoint.date !== 'Start' && (
            <span className={activePoint.net >= 0 ? 'text-emerald-600 font-semibold' : 'text-rose-600 font-semibold'}>
              ({formatSignedUSD(activePoint.net)})
            </span>
          )}
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-64 overflow-visible select-none">
        <defs>
          <linearGradient id="equityAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.32" />
            <stop offset="60%" stopColor="#06b6d4" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#6366f1" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="equityStrokeGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#4f46e5" />
            <stop offset="50%" stopColor="#0ea5e9" />
            <stop offset="100%" stopColor="#10b981" />
          </linearGradient>
        </defs>

        {yTicks.map((val, idx) => {
          const y = getY(val);
          return (
            <g key={idx}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                ${Math.round(val).toLocaleString()}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill="url(#equityAreaGrad)" />
        <path
          d={targetPath}
          fill="none"
          stroke="#f59e0b"
          strokeWidth="2"
          strokeDasharray="6 4"
          opacity="0.85"
        />
        <path
          d={linePath}
          fill="none"
          stroke="url(#equityStrokeGrad)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {points.map((p, idx) => {
          const cx = getX(idx);
          const cy = getY(p.equity);
          const isHovered = hoverIdx === idx;
          return (
            <g key={idx}>
              {isHovered && (
                <line
                  x1={cx}
                  y1={padT}
                  x2={cx}
                  y2={padT + chartH}
                  stroke="#6366f1"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
              )}
              <circle
                cx={cx}
                cy={cy}
                r={isHovered ? 5.5 : 3.2}
                fill={p.net < 0 ? '#f43f5e' : '#10b981'}
                stroke="#ffffff"
                strokeWidth="2"
              />
              <rect
                x={cx - chartW / Math.max(points.length * 2, 4)}
                y={padT}
                width={chartW / Math.max(points.length, 2)}
                height={chartH}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            </g>
          );
        })}

        {/* X Axis Date Labels */}
        {points
          .filter((_, idx) => idx === 0 || idx === points.length - 1 || idx === Math.floor(points.length / 2))
          .map((p) => {
            const origIdx = points.indexOf(p);
            return (
              <text
                key={origIdx}
                x={getX(origIdx)}
                y={height - 8}
                textAnchor={origIdx === 0 ? 'start' : origIdx === points.length - 1 ? 'end' : 'middle'}
                className="fill-slate-400 text-[10px] font-mono"
              >
                {p.date === 'Start' ? t('ចាប់ផ្តើម', 'Start') : p.date.slice(5)}
              </text>
            );
          })}
      </svg>
    </div>
  );
};

interface DailyPnLBarChartProps {
  dailyAggs: DailyAggregate[];
}

export const DailyPnLBarChart: React.FC<DailyPnLBarChartProps> = ({ dailyAggs }) => {
  const { t } = useLanguage();
  const [hovered, setHovered] = useState<DailyAggregate | null>(null);
  const recentDays = useMemo(() => dailyAggs.slice(-18), [dailyAggs]);

  if (recentDays.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-slate-400 text-sm bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
        {t('មិនទាន់មានទិន្នន័យចំណេញ/ខាតប្រចាំថ្ងៃ', 'No daily P&L data yet')}
      </div>
    );
  }

  const width = 640;
  const height = 240;
  const padL = 58;
  const padR = 14;
  const padT = 20;
  const padB = 34;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const maxAbs = Math.max(
    50,
    ...recentDays.map((d) => Math.abs(d.netTradingPnL)),
  );
  const zeroY = padT + chartH / 2;
  const halfH = chartH / 2;
  const barSlot = chartW / recentDays.length;
  const barW = Math.min(28, Math.max(10, barSlot * 0.62));

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
            {t('ថ្ងៃចំណេញ (Profit)', 'Winning Day')}
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-rose-700">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
            {t('ថ្ងៃខាត (Loss)', 'Losing Day')}
          </span>
        </div>
        <div className="font-mono tabular-nums text-slate-600 min-h-[18px]">
          {hovered ? (
            <span>
              {hovered.date} ·{' '}
              <strong className={hovered.netTradingPnL >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                {formatSignedUSD(hovered.netTradingPnL)}
              </strong>{' '}
              ({formatPercent(hovered.returnPercent, true)}) · {hovered.tradeCount} Trades
            </span>
          ) : (
            <span className="text-slate-400">
              {t('ដាក់ Mouse លើសសរដើម្បីមើលលម្អិត', 'Hover over bars for details')}
            </span>
          )}
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-60 overflow-visible select-none">
        <defs>
          <linearGradient id="winBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#06b6d4" />
          </linearGradient>
          <linearGradient id="lossBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fb7185" />
            <stop offset="100%" stopColor="#e11d48" />
          </linearGradient>
        </defs>

        {/* Grid lines */}
        {[maxAbs, maxAbs / 2, 0, -maxAbs / 2, -maxAbs].map((val, idx) => {
          const y = zeroY - (val / maxAbs) * (halfH - 8);
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke={val === 0 ? '#94a3b8' : '#e2e8f0'}
                strokeWidth={val === 0 ? 1.2 : 1}
                strokeDasharray={val === 0 ? undefined : '3 3'}
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                {val === 0 ? '$0' : `${val > 0 ? '+' : '-'}$${Math.round(Math.abs(val))}`}
              </text>
            </g>
          );
        })}

        {recentDays.map((day, idx) => {
          const val = day.netTradingPnL;
          const barHeight = Math.max(3, (Math.abs(val) / maxAbs) * (halfH - 8));
          const x = padL + idx * barSlot + (barSlot - barW) / 2;
          const y = val >= 0 ? zeroY - barHeight : zeroY;
          const isHover = hovered?.date === day.date;

          return (
            <g
              key={day.date}
              className="cursor-pointer"
              onMouseEnter={() => setHovered(day)}
              onMouseLeave={() => setHovered(null)}
            >
              <rect
                x={x}
                y={y}
                width={barW}
                height={barHeight}
                rx={4}
                fill={val >= 0 ? 'url(#winBarGrad)' : 'url(#lossBarGrad)'}
                opacity={isHover ? 1 : 0.88}
              />
              {(idx % Math.ceil(recentDays.length / 6) === 0 || idx === recentDays.length - 1) && (
                <text
                  x={x + barW / 2}
                  y={height - 8}
                  textAnchor="middle"
                  className="fill-slate-400 text-[10px] font-mono"
                >
                  {day.date.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};

interface WinLossDonutChartProps {
  stats: PeriodStats;
}

export const WinLossDonutChart: React.FC<WinLossDonutChartProps> = ({ stats }) => {
  const { t } = useLanguage();
  const decided = stats.wins + stats.losses;
  const winPct = decided > 0 ? (stats.wins / decided) * 100 : 0;
  const lossPct = decided > 0 ? (stats.losses / decided) * 100 : 0;

  const radius = 56;
  const stroke = 16;
  const circumference = 2 * Math.PI * radius;
  const winLen = (winPct / 100) * circumference;
  const lossLen = circumference - winLen;

  const totalFlow = stats.grossProfit + stats.grossLoss + stats.totalExpenses + stats.totalFees;
  const profitShare = totalFlow > 0 ? (stats.grossProfit / totalFlow) * 100 : 0;
  const lossShare = totalFlow > 0 ? (stats.grossLoss / totalFlow) * 100 : 0;
  const costShare = totalFlow > 0 ? ((stats.totalExpenses + stats.totalFees) / totalFlow) * 100 : 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 148 148" className="w-full h-full -rotate-90">
          <circle
            cx="74"
            cy="74"
            r={radius}
            fill="none"
            stroke="#f1f5f9"
            strokeWidth={stroke}
          />
          {decided > 0 && (
            <>
              <circle
                cx="74"
                cy="74"
                r={radius}
                fill="none"
                stroke="#f43f5e"
                strokeWidth={stroke}
                strokeDasharray={`${lossLen} ${circumference}`}
                strokeDashoffset={-winLen}
                strokeLinecap="butt"
              />
              <circle
                cx="74"
                cy="74"
                r={radius}
                fill="none"
                stroke="#10b981"
                strokeWidth={stroke}
                strokeDasharray={`${winLen} ${circumference}`}
                strokeLinecap="round"
              />
            </>
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {winPct.toFixed(0)}%
          </span>
          <span className="text-[11px] font-medium text-slate-500">
            {t('អត្រាឈ្នះ Win', 'Win Rate')}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-3.5">
        <div className="grid grid-cols-2 gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200/70">
            <div className="text-[11px] font-medium text-emerald-700">{t('ឈ្នះ (Wins)', 'Wins')}</div>
            <div className="mt-0.5 flex items-baseline justify-between font-mono tabular-nums">
              <span className="text-base font-bold text-emerald-900">
                {stats.wins} {t('ដង', 'trades')}
              </span>
              <span className="text-xs font-semibold text-emerald-600">{formatPercent(winPct)}</span>
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-rose-50/80 border border-rose-200/70">
            <div className="text-[11px] font-medium text-rose-700">{t('ចាញ់ (Losses)', 'Losses')}</div>
            <div className="mt-0.5 flex items-baseline justify-between font-mono tabular-nums">
              <span className="text-base font-bold text-rose-900">
                {stats.losses} {t('ដង', 'trades')}
              </span>
              <span className="text-xs font-semibold text-rose-600">{formatPercent(lossPct)}</span>
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-600 font-medium">
              {t('សមាមាត្រចំណូល vs ខាត និងចំណាយ', 'Profit vs Loss & Costs')}
            </span>
            <span className="font-mono tabular-nums text-slate-500">PF {stats.profitFactor.toFixed(2)}</span>
          </div>
          <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex">
            <div
              className="bg-gradient-to-r from-emerald-500 to-teal-400 transition-all"
              style={{ width: `${profitShare}%` }}
              title={`${t('ចំណេញដុល', 'Gross Profit')}: ${formatUSD(stats.grossProfit)}`}
            />
            <div
              className="bg-gradient-to-r from-rose-500 to-pink-500 transition-all"
              style={{ width: `${lossShare}%` }}
              title={`${t('ខាតដុល', 'Gross Loss')}: ${formatUSD(stats.grossLoss)}`}
            />
            <div
              className="bg-amber-400 transition-all"
              style={{ width: `${costShare}%` }}
              title={`${t('ចំណាយ & Fee', 'Costs & Fees')}: ${formatUSD(stats.totalExpenses + stats.totalFees)}`}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
            <span className="text-emerald-700">
              {t('ចំណេញ', 'Profit')}: {formatUSD(stats.grossProfit)} ({profitShare.toFixed(0)}%)
            </span>
            <span className="text-rose-700">
              {t('ខាត', 'Loss')}: {formatUSD(stats.grossLoss)} ({lossShare.toFixed(0)}%)
            </span>
            <span className="text-amber-700">
              {t('ចំណាយ', 'Fees/Exp')}: {formatUSD(stats.totalExpenses + stats.totalFees)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

interface SessionBreakdownChartProps {
  entries: TradingEntry[];
}

export const SessionBreakdownChart: React.FC<SessionBreakdownChartProps> = ({ entries }) => {
  const { lang } = useLanguage();
  const sessionStats = useMemo(() => {
    const sessions = [
      TradingSession.LONDON,
      TradingSession.NEW_YORK,
      TradingSession.OVERLAP,
      TradingSession.ASIAN,
    ];
    const colors: Record<TradingSession, string> = {
      [TradingSession.LONDON]: 'from-indigo-500 to-blue-500',
      [TradingSession.NEW_YORK]: 'from-amber-500 to-orange-500',
      [TradingSession.OVERLAP]: 'from-emerald-500 to-teal-500',
      [TradingSession.ASIAN]: 'from-violet-500 to-purple-500',
      [TradingSession.GENERAL]: 'from-slate-500 to-slate-400',
    };

    const trades = entries.filter((e) => e.category === EntryCategory.TRADE);
    return sessions.map((session) => {
      const list = trades.filter((t) => t.session === session);
      const net = list.reduce((acc, t) => acc + getNetAmount(t), 0);
      const wins = list.filter((t) => getNetAmount(t) > 0).length;
      const winRate = list.length > 0 ? (wins / list.length) * 100 : 0;
      return {
        session,
        label: getSessionLabel(session, lang),
        count: list.length,
        net,
        winRate,
        gradient: colors[session],
      };
    });
  }, [entries, lang]);

  const maxAbs = Math.max(100, ...sessionStats.map((s) => Math.abs(s.net)));

  return (
    <div className="space-y-3.5">
      {sessionStats.map((s) => {
        const pctWidth = Math.min(100, Math.max(6, (Math.abs(s.net) / maxAbs) * 100));
        return (
          <div key={s.session} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-800">{s.label}</span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-500 font-mono tabular-nums">
                  {s.count} Trades · Win {s.winRate.toFixed(0)}%
                </span>
              </div>
              <span
                className={`font-mono tabular-nums font-semibold ${
                  s.net >= 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {formatSignedUSD(s.net)}
              </span>
            </div>
            <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full bg-gradient-to-r ${
                  s.net < 0 ? 'from-rose-500 to-pink-500' : s.gradient
                }`}
                style={{ width: `${s.count === 0 ? 0 : pctWidth}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
