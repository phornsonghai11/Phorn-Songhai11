import * as XLSX from 'xlsx';
import {
  AccountType,
  CurrencyDisplayMode,
  CurrencySettings,
  DailyAggregate,
  EntryCategory,
  PeriodStats,
  TargetSettings,
  TargetSyncMode,
  TimeFilter,
  TradeDirection,
  TradingAccount,
  TradingEntry,
  TradingSession,
} from '../types/trading';

export const KHMER_MONTHS = [
  'មករា',
  'កុម្ភៈ',
  'មីនា',
  'មេសា',
  'ឧសភា',
  'មិថុនា',
  'កក្កដា',
  'សីហា',
  'កញ្ញា',
  'តុលា',
  'វិច្ឆិកា',
  'ធ្នូ',
];

export const EN_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export const KHMER_WEEKDAYS_SHORT = ['អាទិត្យ', 'ចន្ទ', 'អង្គារ', 'ពុធ', 'ព្រហស្បតិ៍', 'សុក្រ', 'សៅរ៍'];
export const EN_WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const SETUP_PRESETS = [
  'SMC / Order Block',
  'Breakout & Retest',
  'Liquidity Sweep',
  'Support / Resistance',
  'Trend Following',
  'Scalping M5/M15',
  'News / CPI / FOMC',
  'ចំណាយប្រតិបត្តិការ',
  'ដាក់/ដកប្រាក់',
];

export const EMOTION_GROUPS = {
  positive: [
    'ស្ងប់ស្ងាត់ / តាមផែនការ',
    'មានទំនុកចិត្តខ្ពស់',
    'អត់ធ្មត់រង់ចាំ Confirmation',
  ],
  negative: [
    'FOMO / ប្រញាប់ចូល',
    'Revenge Trade / ចង់សងវិញ',
    'ភ័យ / បិទលឿនពេក',
    'លោភលន់ / មិនយក TP',
    'ស្ទាក់ស្ទើរ / សង្ស័យច្រើន',
  ],
};

export const EMOTION_PRESETS = [
  ...EMOTION_GROUPS.positive,
  ...EMOTION_GROUPS.negative,
];

export const MISTAKE_GROUPS = {
  disciplined: [
    'គ្មានកំហុស (Disciplined)',
    'គោរព Risk & SL ១០០%',
  ],
  mistakes: [
    'Over-lot (ដាក់ Lot ធំពេក)',
    'Overtrade (ចូលច្រើនដងពេក)',
    'មិនបានដាក់ Stop Loss',
    'រំកិល Stop Loss ចេញ',
    'ចូលមុន Confirmation',
    'បិទ Order មុនដល់ TP',
    'Trade ម៉ោងព័ត៌មានមិនប្រយ័ត្ន',
  ],
};

export const MISTAKE_PRESETS = [
  ...MISTAKE_GROUPS.disciplined,
  ...MISTAKE_GROUPS.mistakes,
];

export interface PreTradeChecklistItem {
  id: string;
  title: string;
  titleEn: string;
  hint: string;
  hintEn: string;
}

export const PRE_TRADE_CHECKLIST_ITEMS: PreTradeChecklistItem[] = [
  {
    id: 'trend',
    title: 'ពិនិត្យ Trend & Structure (H4 / H1 / M15)',
    titleEn: 'Check Trend & Market Structure (H4 / H1 / M15)',
    hint: 'ដឹងច្បាស់ថាទីផ្សារកំពុងឡើង ចុះ ឬ Sideway មិនចូលបញ្ច្រាស Trend ដោយគ្មានហេតុផល',
    hintEn: 'Know clear market bias (bullish, bearish, or range) before entering',
  },
  {
    id: 'level',
    title: 'រង់ចាំ Price ចូល Key Level ឬ Liquidity Sweep',
    titleEn: 'Wait for Price at Key Level / Liquidity Sweep',
    hint: 'ចូលនៅ Order Block, Supply/Demand ឬ Support/Resistance សំខាន់',
    hintEn: 'Enter only at Order Block, Supply/Demand, or major S/R zones',
  },
  {
    id: 'confirmation',
    title: 'មាន Confirmation ច្បាស់លាស់ (BOS / CHoCH / Candle)',
    titleEn: 'Clear Entry Confirmation (BOS / CHoCH / Candle)',
    hint: 'រង់ចាំបិទទៀន Confirmation សិន មុនចុច Buy ឬ Sell',
    hintEn: 'Wait for candle close confirmation before clicking Buy or Sell',
  },
  {
    id: 'risk',
    title: 'ដាក់ Stop Loss ច្បាស់ & Risk ≤ 1%–2%',
    titleEn: 'Fixed Stop Loss & Risk ≤ 1%–2%',
    hint: 'គណនា Lot Size ត្រឹមត្រូវ និង RR យ៉ាងតិច 1:2 (ហាមរំកិល SL ចេញ)',
    hintEn: 'Use proper Lot Size, target min 1:2 RR, and never widen Stop Loss',
  },
  {
    id: 'emotion_news',
    title: 'គ្មានព័ត៌មានក្រហមជិតចេញ & អារម្មណ៍ស្ងប់ស្ងាត់',
    titleEn: 'No Red-Folder News Risk & Calm Mindset',
    hint: 'ពិនិត្យម៉ោង CPI/NFP/FOMC និងមិនចូល Order ដោយ FOMO ឬ Revenge Trade',
    hintEn: 'Check CPI/NFP/FOMC schedule and avoid FOMO or Revenge Trading',
  },
];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  [AccountType.REAL]: 'គណនីផ្ទាល់ខ្លួន (Real)',
  [AccountType.CENT]: 'គណនី Cent',
  [AccountType.PROP_FIRM]: 'គណនី Prop Firm',
  [AccountType.DEMO]: 'គណនីសាកល្បង (Demo)',
};

export const ACCOUNT_TYPE_LABELS_EN: Record<AccountType, string> = {
  [AccountType.REAL]: 'Personal Live (Real)',
  [AccountType.CENT]: 'Cent Account',
  [AccountType.PROP_FIRM]: 'Prop Firm Funded',
  [AccountType.DEMO]: 'Practice (Demo)',
};

export function getAccountTypeLabel(accountType: AccountType, lang: 'km' | 'en' = 'km'): string {
  return lang === 'en' ? ACCOUNT_TYPE_LABELS_EN[accountType] : ACCOUNT_TYPE_LABELS[accountType];
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayISO(): string {
  return toISODate(new Date());
}

export function shiftDaysISO(baseDate: Date, deltaDays: number): string {
  const d = new Date(baseDate);
  d.setDate(d.getDate() + deltaDays);
  return toISODate(d);
}

function formatCompactUSDAmount(abs: number): string {
  if (abs >= 999_995) {
    const m = Number((abs / 1_000_000).toFixed(2));
    return `${m}M`;
  }
  if (abs >= 999.995) {
    const k = Number((abs / 1_000).toFixed(2));
    return `${k}K`;
  }
  return abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatUSD(value: number): string {
  const abs = Math.abs(value);
  const formatted = formatCompactUSDAmount(abs);
  return value < 0 ? `-$${formatted}` : `$${formatted}`;
}

export function formatSignedUSD(value: number): string {
  if (Math.abs(value) < 0.005) return '$0.00';
  const formatted = formatCompactUSDAmount(Math.abs(value));
  return value > 0 ? `+$${formatted}` : `-$${formatted}`;
}

export function formatKHR(usdValue: number, khrRate = 4100): string {
  const riel = Math.round(usdValue * khrRate);
  const abs = Math.abs(riel).toLocaleString('en-US');
  return riel < 0 ? `-${abs} ៛` : `${abs} ៛`;
}

export function formatSignedKHR(usdValue: number, khrRate = 4100): string {
  const riel = Math.round(usdValue * khrRate);
  if (riel === 0) return '0 ៛';
  const abs = Math.abs(riel).toLocaleString('en-US');
  return riel > 0 ? `+${abs} ៛` : `-${abs} ៛`;
}

export function formatPrimaryMoney(usdValue: number, currency: CurrencySettings): string {
  if (currency.currencyMode === CurrencyDisplayMode.KHR) {
    return formatKHR(usdValue, currency.khrRate);
  }
  return formatUSD(usdValue);
}

export function formatSignedPrimaryMoney(usdValue: number, currency: CurrencySettings): string {
  if (currency.currencyMode === CurrencyDisplayMode.KHR) {
    return formatSignedKHR(usdValue, currency.khrRate);
  }
  return formatSignedUSD(usdValue);
}

export function formatSecondaryKHR(usdValue: number, currency: CurrencySettings): string | null {
  if (currency.currencyMode === CurrencyDisplayMode.BOTH) {
    return formatSignedKHR(usdValue, currency.khrRate);
  }
  return null;
}

export function formatPercent(value: number, withSign = false): string {
  const fixed = Math.abs(value).toFixed(2);
  if (!withSign) return `${value < 0 ? '-' : ''}${fixed}%`;
  if (Math.abs(value) < 0.005) return '0.00%';
  return value > 0 ? `+${fixed}%` : `-${fixed}%`;
}

export function formatKhmerDate(isoDate: string, lang: 'km' | 'en' = 'km'): string {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const monthLabel = lang === 'en' ? (EN_MONTHS[m - 1] ?? m) : (KHMER_MONTHS[m - 1] ?? m);
  return `${String(d).padStart(2, '0')} ${monthLabel} ${y}`;
}

export function getCategoryLabel(category: EntryCategory, lang: 'km' | 'en' = 'km'): string {
  switch (category) {
    case EntryCategory.TRADE:
      return lang === 'en' ? 'XAUUSD Trade' : 'ជួញដូរ XAUUSD';
    case EntryCategory.EXPENSE:
      return lang === 'en' ? 'Expense' : 'ចំណាយផ្សេងៗ';
    case EntryCategory.DEPOSIT:
      return lang === 'en' ? 'Deposit' : 'ដាក់ប្រាក់ (Deposit)';
    case EntryCategory.WITHDRAWAL:
      return lang === 'en' ? 'Withdrawal' : 'ដកប្រាក់ (Withdraw)';
  }
}

export function getSessionLabel(session: TradingSession, lang: 'km' | 'en' = 'km'): string {
  switch (session) {
    case TradingSession.ASIAN:
      return 'Asian';
    case TradingSession.LONDON:
      return 'London';
    case TradingSession.NEW_YORK:
      return 'New York';
    case TradingSession.OVERLAP:
      return 'LDN-NY Overlap';
    case TradingSession.GENERAL:
      return lang === 'en' ? 'General' : 'ទូទៅ';
  }
}

export function getNetAmount(entry: TradingEntry): number {
  if (entry.category === EntryCategory.EXPENSE) {
    return -Math.abs(entry.grossAmount) - Math.abs(entry.fee);
  }
  if (entry.category === EntryCategory.WITHDRAWAL) {
    return -Math.abs(entry.grossAmount) - Math.abs(entry.fee);
  }
  if (entry.category === EntryCategory.DEPOSIT) {
    return Math.abs(entry.grossAmount) - Math.abs(entry.fee);
  }
  return entry.grossAmount - Math.abs(entry.fee);
}

export function filterEntriesByTime(
  entries: TradingEntry[],
  filter: TimeFilter,
  selectedMonth?: string,
  selectedYear?: string,
): TradingEntry[] {
  const today = getTodayISO();
  const currentMonth = selectedMonth || today.slice(0, 7);
  const currentYear = selectedYear || today.slice(0, 4);

  return entries.filter((entry) => {
    if (filter === TimeFilter.TODAY) return entry.date === today;
    if (filter === TimeFilter.THIS_MONTH) return entry.date.startsWith(currentMonth);
    if (filter === TimeFilter.THIS_YEAR) return entry.date.startsWith(currentYear);
    return true;
  });
}

export function computeDailyAggregates(
  entries: TradingEntry[],
  startingCapital: number,
): DailyAggregate[] {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const map = new Map<string, DailyAggregate>();

  for (const entry of sorted) {
    const existing = map.get(entry.date) ?? {
      date: entry.date,
      tradeCount: 0,
      wins: 0,
      losses: 0,
      grossProfit: 0,
      grossLoss: 0,
      fees: 0,
      expenses: 0,
      deposits: 0,
      withdrawals: 0,
      netTradingPnL: 0,
      netCashflow: 0,
      returnPercent: 0,
      cumulativeEquity: startingCapital,
    };

    const net = getNetAmount(entry);
    if (entry.category === EntryCategory.TRADE) {
      existing.tradeCount += 1;
      existing.fees += Math.abs(entry.fee);
      if (net > 0) {
        existing.wins += 1;
        existing.grossProfit += Math.max(0, entry.grossAmount);
      } else if (net < 0) {
        existing.losses += 1;
        existing.grossLoss += Math.abs(Math.min(0, entry.grossAmount));
      }
      existing.netTradingPnL += net;
      existing.netCashflow += net;
    } else if (entry.category === EntryCategory.EXPENSE) {
      const exp = Math.abs(entry.grossAmount) + Math.abs(entry.fee);
      existing.expenses += exp;
      existing.netCashflow -= exp;
    } else if (entry.category === EntryCategory.DEPOSIT) {
      const dep = Math.abs(entry.grossAmount) - Math.abs(entry.fee);
      existing.deposits += dep;
      existing.netCashflow += dep;
    } else if (entry.category === EntryCategory.WITHDRAWAL) {
      const wdr = Math.abs(entry.grossAmount) + Math.abs(entry.fee);
      existing.withdrawals += wdr;
      existing.netCashflow -= wdr;
    }

    map.set(entry.date, existing);
  }

  let runningEquity = startingCapital;
  const result: DailyAggregate[] = [];
  for (const agg of Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date))) {
    const prevEquity = runningEquity > 0 ? runningEquity : startingCapital;
    runningEquity += agg.netCashflow;
    agg.cumulativeEquity = runningEquity;
    agg.returnPercent = prevEquity > 0 ? (agg.netTradingPnL / prevEquity) * 100 : 0;
    result.push(agg);
  }

  return result;
}

export function computePeriodStats(
  entries: TradingEntry[],
  startingCapital: number,
): PeriodStats {
  const trades = entries.filter((e) => e.category === EntryCategory.TRADE);
  const sortedTrades = [...trades].sort((a, b) => a.date.localeCompare(b.date));

  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let totalFees = 0;
  let netTradingPnL = 0;
  let totalLots = 0;
  let currentWinStreak = 0;
  let longestWinStreak = 0;

  for (const t of sortedTrades) {
    const net = getNetAmount(t);
    totalFees += Math.abs(t.fee);
    totalLots += Number(t.lotSize) || 0;
    netTradingPnL += net;

    if (net > 0.005) {
      wins += 1;
      grossProfit += net;
      currentWinStreak += 1;
      if (currentWinStreak > longestWinStreak) longestWinStreak = currentWinStreak;
    } else if (net < -0.005) {
      losses += 1;
      grossLoss += Math.abs(net);
      currentWinStreak = 0;
    } else {
      breakeven += 1;
    }
  }

  let totalExpenses = 0;
  let totalDeposits = 0;
  let totalWithdrawals = 0;

  for (const e of entries) {
    if (e.category === EntryCategory.EXPENSE) {
      totalExpenses += Math.abs(e.grossAmount) + Math.abs(e.fee);
    } else if (e.category === EntryCategory.DEPOSIT) {
      totalDeposits += Math.abs(e.grossAmount) - Math.abs(e.fee);
    } else if (e.category === EntryCategory.WITHDRAWAL) {
      totalWithdrawals += Math.abs(e.grossAmount) + Math.abs(e.fee);
    }
  }

  const totalTrades = trades.length;
  const decided = wins + losses;
  const winRate = decided > 0 ? (wins / decided) * 100 : 0;
  const lossRate = decided > 0 ? (losses / decided) * 100 : 0;
  const avgWin = wins > 0 ? grossProfit / wins : 0;
  const avgLoss = losses > 0 ? grossLoss / losses : 0;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 99.9 : 0;
  const expectancy = totalTrades > 0 ? netTradingPnL / totalTrades : 0;
  const netOverallIncome = netTradingPnL - totalExpenses;

  const baseCapital = startingCapital + totalDeposits > 0 ? startingCapital + totalDeposits : 1;
  const roiPercent = (netTradingPnL / (startingCapital > 0 ? startingCapital : baseCapital)) * 100;
  const lossPercentOfCapital =
    startingCapital > 0 ? ((grossLoss + totalExpenses) / startingCapital) * 100 : 0;

  const dailyAggs = computeDailyAggregates(entries, startingCapital);
  let peakEquity = startingCapital;
  let maxDrawdownAmount = 0;
  let maxDrawdownPercent = 0;
  let bestDay: { date: string; amount: number } | null = null;
  let worstDay: { date: string; amount: number } | null = null;

  for (const day of dailyAggs) {
    if (day.cumulativeEquity > peakEquity) {
      peakEquity = day.cumulativeEquity;
    }
    const dd = peakEquity - day.cumulativeEquity;
    if (dd > maxDrawdownAmount) {
      maxDrawdownAmount = dd;
      maxDrawdownPercent = peakEquity > 0 ? (dd / peakEquity) * 100 : 0;
    }
    if (day.tradeCount > 0) {
      if (!bestDay || day.netTradingPnL > bestDay.amount) {
        bestDay = { date: day.date, amount: day.netTradingPnL };
      }
      if (!worstDay || day.netTradingPnL < worstDay.amount) {
        worstDay = { date: day.date, amount: day.netTradingPnL };
      }
    }
  }

  const currentEquity =
    dailyAggs.length > 0
      ? dailyAggs[dailyAggs.length - 1].cumulativeEquity
      : startingCapital;

  return {
    totalTrades,
    wins,
    losses,
    breakeven,
    winRate,
    lossRate,
    grossProfit,
    grossLoss,
    totalFees,
    totalExpenses,
    totalDeposits,
    totalWithdrawals,
    netTradingPnL,
    netOverallIncome,
    profitFactor,
    avgWin,
    avgLoss,
    expectancy,
    roiPercent,
    lossPercentOfCapital,
    currentEquity,
    maxDrawdownAmount,
    maxDrawdownPercent,
    bestDay,
    worstDay,
    currentWinStreak,
    longestWinStreak,
    totalLots,
  };
}

export function syncTargetSettings<T extends TargetSettings>(
  next: Partial<T>,
  prev: T,
): T {
  const merged: T = { ...prev, ...next };
  const cap = Math.max(1, Number(merged.startingCapital) || 1);
  merged.startingCapital = Number(cap.toFixed(2));
  const daysPerMonth = Math.max(1, Math.min(31, Number(merged.tradingDaysPerMonth) || 22));
  merged.tradingDaysPerMonth = daysPerMonth;
  const daysPerYear = daysPerMonth * 12;

  if (merged.syncMode === TargetSyncMode.FROM_DAILY) {
    const daily = Math.max(0.1, Number(merged.dailyTargetAmount) || 0);
    merged.dailyTargetAmount = Number(daily.toFixed(2));
    merged.monthlyTargetAmount = Number((daily * daysPerMonth).toFixed(2));
    merged.yearlyTargetAmount = Number((daily * daysPerYear).toFixed(2));
    merged.dailyTargetPercent = Number(((daily / cap) * 100).toFixed(2));
  } else if (merged.syncMode === TargetSyncMode.FROM_MONTHLY) {
    const monthly = Math.max(0.1, Number(merged.monthlyTargetAmount) || 0);
    merged.monthlyTargetAmount = Number(monthly.toFixed(2));
    merged.dailyTargetAmount = Number((monthly / daysPerMonth).toFixed(2));
    merged.yearlyTargetAmount = Number((monthly * 12).toFixed(2));
    merged.dailyTargetPercent = Number(((merged.dailyTargetAmount / cap) * 100).toFixed(2));
  } else if (merged.syncMode === TargetSyncMode.FROM_YEARLY) {
    const yearly = Math.max(0.1, Number(merged.yearlyTargetAmount) || 0);
    merged.yearlyTargetAmount = Number(yearly.toFixed(2));
    merged.monthlyTargetAmount = Number((yearly / 12).toFixed(2));
    merged.dailyTargetAmount = Number((yearly / daysPerYear).toFixed(2));
    merged.dailyTargetPercent = Number(((merged.dailyTargetAmount / cap) * 100).toFixed(2));
  } else if (merged.syncMode === TargetSyncMode.COMPOUND_PERCENT) {
    const pct = Math.max(0.05, Number(merged.dailyTargetPercent) || 1);
    merged.dailyTargetPercent = Number(pct.toFixed(2));
    const daily = (cap * pct) / 100;
    const rate = pct / 100;
    const monthlyCompound = cap * Math.pow(1 + rate, daysPerMonth) - cap;
    const yearlyCompound = cap * Math.pow(1 + rate, daysPerYear) - cap;
    merged.dailyTargetAmount = Number(daily.toFixed(2));
    merged.monthlyTargetAmount = Number(monthlyCompound.toFixed(2));
    merged.yearlyTargetAmount = Number(yearlyCompound.toFixed(2));
  }

  return merged;
}

export interface CompoundRow {
  month: number;
  startBalance: number;
  profitEarned: number;
  endBalance: number;
  roiPercent: number;
}

export function getCompoundProjection(
  startingCapital: number,
  dailyPercent: number,
  tradingDaysPerMonth: number,
  months = 12,
): CompoundRow[] {
  const rows: CompoundRow[] = [];
  let balance = startingCapital;
  const r = dailyPercent / 100;

  for (let m = 1; m <= months; m++) {
    const startBalance = balance;
    const endBalance = startBalance * Math.pow(1 + r, tradingDaysPerMonth);
    const profitEarned = endBalance - startBalance;
    const roiPercent = startingCapital > 0 ? ((endBalance - startingCapital) / startingCapital) * 100 : 0;
    rows.push({
      month: m,
      startBalance,
      profitEarned,
      endBalance,
      roiPercent,
    });
    balance = endBalance;
  }
  return rows;
}

export function getDefaultTargetSettings(startingCapital = 5000): TargetSettings {
  return syncTargetSettings(
    {
      startingCapital,
      syncMode: TargetSyncMode.FROM_DAILY,
      dailyTargetAmount: Number((startingCapital * 0.02).toFixed(2)),
      tradingDaysPerMonth: 22,
      maxDailyLossPercent: 3,
    },
    {
      startingCapital,
      syncMode: TargetSyncMode.FROM_DAILY,
      dailyTargetAmount: 100,
      monthlyTargetAmount: 2200,
      yearlyTargetAmount: 26400,
      dailyTargetPercent: 2,
      tradingDaysPerMonth: 22,
      maxDailyLossPercent: 3,
    },
  );
}

export function createStarterAccounts(): TradingAccount[] {
  return [
    {
      id: 'acc-real',
      name: 'គណនីផ្ទាល់ខ្លួន (Real)',
      accountType: AccountType.REAL,
      broker: 'Exness Standard',
      ...getDefaultTargetSettings(5000),
    },
    {
      id: 'acc-prop',
      name: 'Prop Firm 10K Challenge',
      accountType: AccountType.PROP_FIRM,
      broker: 'FTMO / FundedNext',
      ...getDefaultTargetSettings(10000),
    },
  ];
}

export function createStarterEntries(defaultAccountId = 'acc-real'): TradingEntry[] {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();

  const entries: TradingEntry[] = [
    {
      id: 'seed-1',
      accountId: defaultAccountId,
      date: shiftDaysISO(now, -22),
      category: EntryCategory.TRADE,
      direction: TradeDirection.BUY,
      session: TradingSession.LONDON,
      lotSize: 0.25,
      entryPrice: 2634.5,
      exitPrice: 2641.8,
      pips: 73,
      grossAmount: 182.5,
      fee: 7.5,
      setup: 'SMC / Order Block',
      note: 'London open bullish OB bounce',
      emotion: 'ស្ងប់ស្ងាត់ / តាមផែនការ',
      mistakeTag: 'គ្មានកំហុស (Disciplined)',
      chartUrl: '',
    },
    {
      id: 'seed-2',
      accountId: defaultAccountId,
      date: shiftDaysISO(now, -20),
      category: EntryCategory.TRADE,
      direction: TradeDirection.SELL,
      session: TradingSession.NEW_YORK,
      lotSize: 0.2,
      entryPrice: 2648.0,
      exitPrice: 2652.5,
      pips: -45,
      grossAmount: -90.0,
      fee: 6.0,
      setup: 'Liquidity Sweep',
      note: 'Hit SL during NY volatility spike',
      emotion: 'FOMO / ប្រញាប់ចូល',
      mistakeTag: 'ចូលមុន Confirmation',
      chartUrl: '',
    },
    {
      id: 'seed-3',
      accountId: defaultAccountId,
      date: shiftDaysISO(now, -18),
      category: EntryCategory.EXPENSE,
      direction: TradeDirection.NONE,
      session: TradingSession.GENERAL,
      lotSize: 0,
      grossAmount: -29.0,
      fee: 0,
      setup: 'ចំណាយប្រតិបត្តិការ',
      note: 'ថ្លៃ TradingView & VPS ប្រចាំខែ',
      emotion: '',
      mistakeTag: '',
      chartUrl: '',
    },
    {
      id: 'seed-4',
      accountId: defaultAccountId,
      date: shiftDaysISO(now, -16),
      category: EntryCategory.TRADE,
      direction: TradeDirection.BUY,
      session: TradingSession.OVERLAP,
      lotSize: 0.3,
      entryPrice: 2651.2,
      exitPrice: 2659.4,
      pips: 82,
      grossAmount: 246.0,
      fee: 9.0,
      setup: 'Breakout & Retest',
      note: 'Clean retest of H1 resistance turned support',
      emotion: 'មានទំនុកចិត្តខ្ពស់',
      mistakeTag: 'គ្មានកំហុស (Disciplined)',
      chartUrl: '',
    },
    {
      id: 'seed-5',
      accountId: defaultAccountId,
      date: shiftDaysISO(now, -13),
      category: EntryCategory.TRADE,
      direction: TradeDirection.SELL,
      session: TradingSession.LONDON,
      lotSize: 0.25,
      entryPrice: 2667.4,
      exitPrice: 2661.0,
      pips: 64,
      grossAmount: 160.0,
      fee: 7.5,
      setup: 'Support / Resistance',
      note: 'Rejection from daily supply zone',
      emotion: 'ស្ងប់ស្ងាត់ / តាមផែនការ',
      mistakeTag: 'គ្មានកំហុស (Disciplined)',
      chartUrl: '',
    },
    {
      id: 'seed-6',
      accountId: defaultAccountId,
      date: shiftDaysISO(now, -10),
      category: EntryCategory.TRADE,
      direction: TradeDirection.BUY,
      session: TradingSession.ASIAN,
      lotSize: 0.15,
      entryPrice: 2658.0,
      exitPrice: 2654.0,
      pips: -40,
      grossAmount: -60.0,
      fee: 4.5,
      setup: 'Scalping M5/M15',
      note: 'Early Asian range fakeout',
      emotion: 'ភ័យ / បិទលឿនពេក',
      mistakeTag: 'Overtrade (ចូលច្រើនដងពេក)',
      chartUrl: '',
    },
    {
      id: 'seed-7',
      accountId: defaultAccountId,
      date: shiftDaysISO(now, -8),
      category: EntryCategory.TRADE,
      direction: TradeDirection.BUY,
      session: TradingSession.NEW_YORK,
      lotSize: 0.35,
      entryPrice: 2660.5,
      exitPrice: 2669.5,
      pips: 90,
      grossAmount: 315.0,
      fee: 10.5,
      setup: 'News / CPI / FOMC',
      note: 'Post-news pullback entry with tight SL',
      emotion: 'មានទំនុកចិត្តខ្ពស់',
      mistakeTag: 'គ្មានកំហុស (Disciplined)',
      chartUrl: '',
    },
    {
      id: 'seed-8',
      accountId: defaultAccountId,
      date: shiftDaysISO(now, -6),
      category: EntryCategory.TRADE,
      direction: TradeDirection.SELL,
      session: TradingSession.OVERLAP,
      lotSize: 0.2,
      entryPrice: 2678.0,
      exitPrice: 2672.0,
      pips: 60,
      grossAmount: 120.0,
      fee: 6.0,
      setup: 'SMC / Order Block',
      note: 'M15 CHoCH confirmation',
      emotion: 'ស្ងប់ស្ងាត់ / តាមផែនការ',
      mistakeTag: 'គ្មានកំហុស (Disciplined)',
      chartUrl: '',
    },
    {
      id: 'seed-9',
      accountId: defaultAccountId,
      date: shiftDaysISO(now, -4),
      category: EntryCategory.TRADE,
      direction: TradeDirection.BUY,
      session: TradingSession.NEW_YORK,
      lotSize: 0.25,
      entryPrice: 2671.0,
      exitPrice: 2667.2,
      pips: -38,
      grossAmount: -95.0,
      fee: 7.5,
      setup: 'Trend Following',
      note: 'Stopped out before reversal',
      emotion: 'Revenge Trade / ចង់សងវិញ',
      mistakeTag: 'Over-lot (ដាក់ Lot ធំពេក)',
      chartUrl: '',
    },
    {
      id: 'seed-10',
      accountId: defaultAccountId,
      date: shiftDaysISO(now, -2),
      category: EntryCategory.TRADE,
      direction: TradeDirection.BUY,
      session: TradingSession.LONDON,
      lotSize: 0.3,
      entryPrice: 2674.0,
      exitPrice: 2681.5,
      pips: 75,
      grossAmount: 225.0,
      fee: 9.0,
      setup: 'Breakout & Retest',
      note: 'Strong London momentum continuation',
      emotion: 'ស្ងប់ស្ងាត់ / តាមផែនការ',
      mistakeTag: 'គ្មានកំហុស (Disciplined)',
      chartUrl: '',
    },
    {
      id: 'seed-11',
      accountId: defaultAccountId,
      date: shiftDaysISO(now, -1),
      category: EntryCategory.TRADE,
      direction: TradeDirection.SELL,
      session: TradingSession.NEW_YORK,
      lotSize: 0.25,
      entryPrice: 2685.2,
      exitPrice: 2680.4,
      pips: 48,
      grossAmount: 120.0,
      fee: 7.5,
      setup: 'Liquidity Sweep',
      note: 'Asia high sweep + NY drop',
      emotion: 'ស្ងប់ស្ងាត់ / តាមផែនការ',
      mistakeTag: 'គ្មានកំហុស (Disciplined)',
      chartUrl: '',
    },
    {
      id: 'seed-12',
      accountId: defaultAccountId,
      date: toISODate(now),
      category: EntryCategory.TRADE,
      direction: TradeDirection.BUY,
      session: TradingSession.LONDON,
      lotSize: 0.2,
      entryPrice: 2681.0,
      exitPrice: 2685.5,
      pips: 45,
      grossAmount: 90.0,
      fee: 6.0,
      setup: 'SMC / Order Block',
      note: 'ចំណេញព្រឹកថ្ងៃនេះ (London Session)',
      emotion: 'ស្ងប់ស្ងាត់ / តាមផែនការ',
      mistakeTag: 'គ្មានកំហុស (Disciplined)',
      chartUrl: '',
    },
    {
      id: 'seed-13',
      accountId: defaultAccountId,
      date: toISODate(new Date(y, Math.max(0, m - 2), 12)),
      category: EntryCategory.TRADE,
      direction: TradeDirection.BUY,
      session: TradingSession.OVERLAP,
      lotSize: 0.3,
      entryPrice: 2580.0,
      exitPrice: 2594.0,
      pips: 140,
      grossAmount: 420.0,
      fee: 9.0,
      setup: 'Trend Following',
      note: 'Monthly swing catch on XAUUSD',
      emotion: 'មានទំនុកចិត្តខ្ពស់',
      mistakeTag: 'គ្មានកំហុស (Disciplined)',
      chartUrl: '',
    },
    {
      id: 'seed-14',
      accountId: defaultAccountId,
      date: toISODate(new Date(y, Math.max(0, m - 1), 8)),
      category: EntryCategory.TRADE,
      direction: TradeDirection.SELL,
      session: TradingSession.NEW_YORK,
      lotSize: 0.25,
      entryPrice: 2615.0,
      exitPrice: 2603.0,
      pips: 120,
      grossAmount: 300.0,
      fee: 7.5,
      setup: 'Support / Resistance',
      note: 'Weekly resistance reversal',
      emotion: 'ស្ងប់ស្ងាត់ / តាមផែនការ',
      mistakeTag: 'គ្មានកំហុស (Disciplined)',
      chartUrl: '',
    },
    {
      id: 'seed-15',
      accountId: 'acc-prop',
      date: shiftDaysISO(now, -3),
      category: EntryCategory.TRADE,
      direction: TradeDirection.BUY,
      session: TradingSession.LONDON,
      lotSize: 0.5,
      entryPrice: 2668.0,
      exitPrice: 2675.0,
      pips: 70,
      grossAmount: 350.0,
      fee: 15.0,
      setup: 'SMC / Order Block',
      note: 'Prop firm evaluation phase 1 trade',
      emotion: 'ស្ងប់ស្ងាត់ / តាមផែនការ',
      mistakeTag: 'គ្មានកំហុស (Disciplined)',
      chartUrl: '',
    },
    {
      id: 'seed-ex5-1',
      accountId: defaultAccountId,
      date: shiftDaysISO(now, -3),
      category: EntryCategory.TRADE,
      direction: TradeDirection.BUY,
      session: TradingSession.ASIAN,
      lotSize: 0.1,
      entryPrice: 2668.0,
      exitPrice: 2671.5,
      pips: 35,
      grossAmount: 35.0,
      fee: 3.0,
      setup: 'Support / Resistance',
      note: 'ជើងទី ១ (Asian Range Bounce) — Example 5 Trades/Day',
      emotion: 'ស្ងប់ស្ងាត់ / តាមផែនការ',
      mistakeTag: 'គ្មានកំហុស (Disciplined)',
      chartUrl: '',
    },
    {
      id: 'seed-ex5-2',
      accountId: defaultAccountId,
      date: shiftDaysISO(now, -3),
      category: EntryCategory.TRADE,
      direction: TradeDirection.SELL,
      session: TradingSession.LONDON,
      lotSize: 0.15,
      entryPrice: 2674.0,
      exitPrice: 2677.0,
      pips: -30,
      grossAmount: -45.0,
      fee: 4.5,
      setup: 'Liquidity Sweep',
      note: 'ជើងទី ២ (SL Hit) — Example 5 Trades/Day',
      emotion: 'FOMO / ប្រញាប់ចូល',
      mistakeTag: 'ចូលមុន Confirmation',
      chartUrl: '',
    },
    {
      id: 'seed-ex5-3',
      accountId: defaultAccountId,
      date: shiftDaysISO(now, -3),
      category: EntryCategory.TRADE,
      direction: TradeDirection.BUY,
      session: TradingSession.LONDON,
      lotSize: 0.2,
      entryPrice: 2672.5,
      exitPrice: 2678.5,
      pips: 60,
      grossAmount: 120.0,
      fee: 6.0,
      setup: 'SMC / Order Block',
      note: 'ជើងទី ៣ (London OB Confirmation) — Example 5 Trades/Day',
      emotion: 'មានទំនុកចិត្តខ្ពស់',
      mistakeTag: 'គោរព Risk & SL ១០០%',
      chartUrl: '',
    },
    {
      id: 'seed-ex5-4',
      accountId: defaultAccountId,
      date: shiftDaysISO(now, -3),
      category: EntryCategory.TRADE,
      direction: TradeDirection.SELL,
      session: TradingSession.OVERLAP,
      lotSize: 0.15,
      entryPrice: 2681.0,
      exitPrice: 2683.5,
      pips: -25,
      grossAmount: -37.5,
      fee: 4.5,
      setup: 'Breakout & Retest',
      note: 'ជើងទី ៤ (Minor Pullback SL) — Example 5 Trades/Day',
      emotion: 'ស្ងប់ស្ងាត់ / តាមផែនការ',
      mistakeTag: 'គ្មានកំហុស (Disciplined)',
      chartUrl: '',
    },
    {
      id: 'seed-ex5-5',
      accountId: defaultAccountId,
      date: shiftDaysISO(now, -3),
      category: EntryCategory.TRADE,
      direction: TradeDirection.BUY,
      session: TradingSession.NEW_YORK,
      lotSize: 0.2,
      entryPrice: 2679.0,
      exitPrice: 2686.5,
      pips: 75,
      grossAmount: 150.0,
      fee: 6.0,
      setup: 'Trend Following',
      note: 'ជើងទី ៥ (NY Session 1:2.5 RR) — ឈប់ Trade គ្រប់ ៥ ជើង/ថ្ងៃ',
      emotion: 'ស្ងប់ស្ងាត់ / តាមផែនការ',
      mistakeTag: 'គ្មានកំហុស (Disciplined)',
      chartUrl: '',
    },
  ];

  return entries;
}

// Local chart screenshot storage (keeps Firestore documents small & clean)
const SCREENSHOT_STORAGE_KEY = 'xauusd_ledger_screenshots_v1';

export function getScreenshotMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(SCREENSHOT_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {};
}

export function saveLocalScreenshot(entryId: string, dataUrl: string) {
  try {
    const map = getScreenshotMap();
    map[entryId] = dataUrl;
    localStorage.setItem(SCREENSHOT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function deleteLocalScreenshot(entryId: string) {
  try {
    const map = getScreenshotMap();
    if (entryId in map) {
      delete map[entryId];
      localStorage.setItem(SCREENSHOT_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore
  }
}

const CHECKLIST_STORAGE_KEY = 'xauusd_ledger_checklist_v1';
const MAX_TRADES_STORAGE_KEY = 'xauusd_ledger_max_trades_day_v1';

export function getChecklistMap(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(CHECKLIST_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {};
}

export function saveLocalChecklist(entryId: string, checkedIds: string[]) {
  try {
    const map = getChecklistMap();
    if (checkedIds.length === 0) {
      delete map[entryId];
    } else {
      map[entryId] = checkedIds;
    }
    localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function deleteLocalChecklist(entryId: string) {
  try {
    const map = getChecklistMap();
    if (entryId in map) {
      delete map[entryId];
      localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore
  }
}

export function loadMaxTradesPerDay(): number {
  try {
    const saved = localStorage.getItem(MAX_TRADES_STORAGE_KEY);
    if (saved) {
      const num = Number(saved);
      if (num >= 1 && num <= 50) return Math.round(num);
    }
  } catch {
    // ignore
  }
  return 5;
}

export function saveMaxTradesPerDay(value: number) {
  try {
    const clamped = Math.max(1, Math.min(50, Math.round(value || 5)));
    localStorage.setItem(MAX_TRADES_STORAGE_KEY, String(clamped));
  } catch {
    // ignore
  }
}

export function compressImageToDataURL(file: File, maxWidth = 840): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.68));
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Cannot read file'));
    reader.readAsDataURL(file);
  });
}

export function exportToExcelWorkbook(
  entries: TradingEntry[],
  targets: TargetSettings,
  stats: PeriodStats,
  accountName = 'XAUUSD Account',
  khrRate = 4100,
) {
  const wb = XLSX.utils.book_new();

  const ledgerRows = [...entries]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((e, index) => {
      const net = getNetAmount(e);
      const pct = targets.startingCapital > 0 ? (net / targets.startingCapital) * 100 : 0;
      return {
        'ល.រ': index + 1,
        'គណនី (Account)': accountName,
        'កាលបរិច្ឆេទ (Date)': e.date,
        'ប្រភេទ (Category)': getCategoryLabel(e.category),
        'ទិសដៅ (Buy/Sell)': e.direction === TradeDirection.NONE ? '-' : e.direction,
        'Session': getSessionLabel(e.session),
        'Lot Size': e.lotSize || 0,
        'Entry Price': e.entryPrice ?? '',
        'Exit Price': e.exitPrice ?? '',
        'Pips': e.pips ?? '',
        'ដុល Gross ($)': Number(e.grossAmount.toFixed(2)),
        'Fee/Swap ($)': Number(e.fee.toFixed(2)),
        'សុទ្ធ Net ($)': Number(net.toFixed(2)),
        'សុទ្ធ Net (រៀល)': Math.round(net * khrRate),
        'ភាគរយ % (vs Capital)': Number(pct.toFixed(2)),
        'យុទ្ធសាស្ត្រ Setup': e.setup,
        'អារម្មណ៍ Emotion': e.emotion || '',
        'កំហុស Mistake': e.mistakeTag || '',
        'កំណត់ចំណាំ Note': e.note,
      };
    });

  const wsLedger = XLSX.utils.json_to_sheet(ledgerRows);
  wsLedger['!cols'] = [
    { wch: 6 },
    { wch: 22 },
    { wch: 13 },
    { wch: 18 },
    { wch: 10 },
    { wch: 14 },
    { wch: 10 },
    { wch: 12 },
    { wch: 12 },
    { wch: 8 },
    { wch: 15 },
    { wch: 13 },
    { wch: 14 },
    { wch: 16 },
    { wch: 16 },
    { wch: 20 },
    { wch: 22 },
    { wch: 22 },
    { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(wb, wsLedger, 'XAUUSD_Ledger');

  const dailyAggs = computeDailyAggregates(entries, targets.startingCapital);
  const dailyRows = dailyAggs.map((d) => ({
    'កាលបរិច្ឆេទ (Date)': d.date,
    'ចំនួន Trades': d.tradeCount,
    'ឈ្នះ (Wins)': d.wins,
    'ចាញ់ (Losses)': d.losses,
    'ចំណេញដុល ($)': Number(d.grossProfit.toFixed(2)),
    'ខាតដុល ($)': Number(d.grossLoss.toFixed(2)),
    'Fee/Commission ($)': Number(d.fees.toFixed(2)),
    'ចំណាយផ្សេងៗ ($)': Number(d.expenses.toFixed(2)),
    'Net Trading P&L ($)': Number(d.netTradingPnL.toFixed(2)),
    'Net Trading P&L (រៀល)': Math.round(d.netTradingPnL * khrRate),
    'Daily Return (%)': Number(d.returnPercent.toFixed(2)),
    'សមតុល្យសរុប Equity ($)': Number(d.cumulativeEquity.toFixed(2)),
  }));
  const wsDaily = XLSX.utils.json_to_sheet(dailyRows);
  XLSX.utils.book_append_sheet(wb, wsDaily, 'Daily_PnL');

  const summaryRows = [
    { 'សូចនាករ (Metric)': 'ឈ្មោះគណនី (Account)', 'USD ($)': accountName, 'រៀល (KHR)': `1$ = ${khrRate} ៛` },
    { 'សូចនាករ (Metric)': 'ដើមទុនចាប់ផ្តើម (Starting Capital)', 'USD ($)': formatUSD(targets.startingCapital), 'រៀល (KHR)': formatKHR(targets.startingCapital, khrRate) },
    { 'សូចនាករ (Metric)': 'សមតុល្យបច្ចុប្បន្ន (Current Equity)', 'USD ($)': formatUSD(stats.currentEquity), 'រៀល (KHR)': formatKHR(stats.currentEquity, khrRate) },
    { 'សូចនាករ (Metric)': 'ប្រាក់ចំណេញ/ខាត Trading សុទ្ធ', 'USD ($)': formatSignedUSD(stats.netTradingPnL), 'រៀល (KHR)': formatSignedKHR(stats.netTradingPnL, khrRate) },
    { 'សូចនាករ (Metric)': 'ភាគរយ ROI សរុប (%)', 'USD ($)': formatPercent(stats.roiPercent, true), 'រៀល (KHR)': '-' },
    { 'សូចនាករ (Metric)': 'អត្រាឈ្នះ (Win Rate %)', 'USD ($)': formatPercent(stats.winRate), 'រៀល (KHR)': '-' },
    { 'សូចនាករ (Metric)': 'Profit Factor', 'USD ($)': stats.profitFactor.toFixed(2), 'រៀល (KHR)': '-' },
    { 'សូចនាករ (Metric)': 'គោលដៅប្រចាំថ្ងៃ (Daily Target)', 'USD ($)': formatUSD(targets.dailyTargetAmount), 'រៀល (KHR)': formatKHR(targets.dailyTargetAmount, khrRate) },
    { 'សូចនាករ (Metric)': 'គោលដៅប្រចាំខែ (Monthly Target)', 'USD ($)': formatUSD(targets.monthlyTargetAmount), 'រៀល (KHR)': formatKHR(targets.monthlyTargetAmount, khrRate) },
    { 'សូចនាករ (Metric)': 'គោលដៅប្រចាំឆ្នាំ (Yearly Target)', 'USD ($)': formatUSD(targets.yearlyTargetAmount), 'រៀល (KHR)': formatKHR(targets.yearlyTargetAmount, khrRate) },
  ];
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 38 }, { wch: 22 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary_Targets');

  XLSX.writeFile(wb, `XAUUSD_Pro_Journal_${getTodayISO()}.xlsx`);
}

export function exportToCSV(entries: TradingEntry[], startingCapital: number) {
  const headers = [
    'Date',
    'Category',
    'Direction',
    'Session',
    'LotSize',
    'EntryPrice',
    'ExitPrice',
    'Pips',
    'GrossAmount',
    'Fee',
    'NetAmount',
    'PercentOfCapital',
    'Setup',
    'Note',
    'Emotion',
    'MistakeTag',
    'ChartUrl',
  ];
  const rows = [...entries]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((e) => {
      const net = getNetAmount(e);
      const pct = startingCapital > 0 ? (net / startingCapital) * 100 : 0;
      return [
        e.date,
        e.category,
        e.direction,
        e.session,
        e.lotSize,
        e.entryPrice ?? '',
        e.exitPrice ?? '',
        e.pips ?? '',
        e.grossAmount.toFixed(2),
        e.fee.toFixed(2),
        net.toFixed(2),
        pct.toFixed(2),
        `"${(e.setup || '').replace(/"/g, '""')}"`,
        `"${(e.note || '').replace(/"/g, '""')}"`,
        `"${(e.emotion || '').replace(/"/g, '""')}"`,
        `"${(e.mistakeTag || '').replace(/"/g, '""')}"`,
        `"${(e.chartUrl || '').replace(/"/g, '""')}"`,
      ].join(',');
    });

  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `XAUUSD_Pro_Journal_${getTodayISO()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function getEntryFingerprint(entry: TradingEntry): string {
  const lot = (Number(entry.lotSize) || 0).toFixed(2);
  const net = getNetAmount(entry).toFixed(2);
  const base = `${entry.date}|${entry.category}|${entry.direction}|${lot}|${net}`;
  if (
    typeof entry.entryPrice === 'number' &&
    entry.entryPrice > 0 &&
    typeof entry.exitPrice === 'number' &&
    entry.exitPrice > 0
  ) {
    return `${base}|${entry.entryPrice.toFixed(2)}|${entry.exitPrice.toFixed(2)}`;
  }
  return base;
}

export function filterNonDuplicateEntries(
  existing: TradingEntry[],
  incoming: TradingEntry[],
): { freshEntries: TradingEntry[]; skippedDuplicates: number } {
  const seenIds = new Set(existing.map((e) => e.id));
  const existingFpCounts = new Map<string, number>();
  for (const item of existing) {
    const fp = getEntryFingerprint(item);
    existingFpCounts.set(fp, (existingFpCounts.get(fp) ?? 0) + 1);
  }

  const seenIncomingCounts = new Map<string, number>();
  const freshEntries: TradingEntry[] = [];
  let skippedDuplicates = 0;

  for (const item of incoming) {
    if (seenIds.has(item.id)) {
      skippedDuplicates += 1;
      continue;
    }

    const fp = getEntryFingerprint(item);
    const seenCount = seenIncomingCounts.get(fp) ?? 0;
    const existingCount = existingFpCounts.get(fp) ?? 0;
    seenIncomingCounts.set(fp, seenCount + 1);

    if (seenCount < existingCount) {
      skippedDuplicates += 1;
      continue;
    }

    seenIds.add(item.id);
    freshEntries.push(item);
  }

  return { freshEntries, skippedDuplicates };
}

