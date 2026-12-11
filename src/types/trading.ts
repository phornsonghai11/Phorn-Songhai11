export enum EntryCategory {
  TRADE = 'TRADE',
  EXPENSE = 'EXPENSE',
  DEPOSIT = 'DEPOSIT',
  WITHDRAWAL = 'WITHDRAWAL',
}

export enum TradeDirection {
  BUY = 'BUY',
  SELL = 'SELL',
  NONE = 'NONE',
}

export enum TradingSession {
  ASIAN = 'ASIAN',
  LONDON = 'LONDON',
  NEW_YORK = 'NEW_YORK',
  OVERLAP = 'OVERLAP',
  GENERAL = 'GENERAL',
}

export enum TargetSyncMode {
  FROM_DAILY = 'FROM_DAILY',
  FROM_MONTHLY = 'FROM_MONTHLY',
  FROM_YEARLY = 'FROM_YEARLY',
  COMPOUND_PERCENT = 'COMPOUND_PERCENT',
}

export enum DashboardTab {
  OVERVIEW = 'OVERVIEW',
  PRE_TRADE_CHECKLIST = 'PRE_TRADE_CHECKLIST',
  EXCEL = 'EXCEL',
  CALENDAR = 'CALENDAR',
  TARGETS = 'TARGETS',
  TOOLS = 'TOOLS',
  LOT_CALCULATOR = 'LOT_CALCULATOR',
}

export enum TimeFilter {
  TODAY = 'TODAY',
  THIS_MONTH = 'THIS_MONTH',
  THIS_YEAR = 'THIS_YEAR',
  ALL = 'ALL',
}

export enum CurrencyDisplayMode {
  USD = 'USD',
  BOTH = 'BOTH',
  KHR = 'KHR',
}

export enum AccountType {
  REAL = 'REAL',
  CENT = 'CENT',
  PROP_FIRM = 'PROP_FIRM',
  DEMO = 'DEMO',
}

export interface CurrencySettings {
  currencyMode: CurrencyDisplayMode;
  khrRate: number;
}

export interface TargetSettings {
  startingCapital: number;
  syncMode: TargetSyncMode;
  dailyTargetAmount: number;
  monthlyTargetAmount: number;
  yearlyTargetAmount: number;
  dailyTargetPercent: number;
  tradingDaysPerMonth: number;
  maxDailyLossPercent: number;
}

export interface TradingAccount extends TargetSettings {
  id: string;
  name: string;
  accountType: AccountType;
  broker: string;
}

export interface TradingEntry {
  id: string;
  accountId: string;
  date: string; // YYYY-MM-DD
  category: EntryCategory;
  direction: TradeDirection;
  session: TradingSession;
  lotSize: number;
  entryPrice?: number;
  exitPrice?: number;
  pips?: number;
  grossAmount: number; // Positive for profit/deposit, negative for trade loss/expense/withdrawal
  fee: number; // Commission + Swap (always stored >= 0, subtracted from gross)
  setup: string;
  note: string;
  emotion?: string;
  mistakeTag?: string;
  chartUrl?: string;
  checklistRuleIds?: string[];
}

export interface DailyAggregate {
  date: string;
  tradeCount: number;
  wins: number;
  losses: number;
  grossProfit: number;
  grossLoss: number;
  fees: number;
  expenses: number;
  deposits: number;
  withdrawals: number;
  netTradingPnL: number;
  netCashflow: number;
  returnPercent: number;
  cumulativeEquity: number;
}

export interface PeriodStats {
  totalTrades: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number;
  lossRate: number;
  grossProfit: number;
  grossLoss: number;
  totalFees: number;
  totalExpenses: number;
  totalDeposits: number;
  totalWithdrawals: number;
  netTradingPnL: number;
  netOverallIncome: number; // Trading P&L - Expenses
  profitFactor: number;
  avgWin: number;
  avgLoss: number;
  expectancy: number;
  roiPercent: number;
  lossPercentOfCapital: number;
  currentEquity: number;
  maxDrawdownAmount: number;
  maxDrawdownPercent: number;
  bestDay: { date: string; amount: number } | null;
  worstDay: { date: string; amount: number } | null;
  currentWinStreak: number;
  longestWinStreak: number;
  totalLots: number;
}
