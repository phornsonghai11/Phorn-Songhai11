import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  Clock,
  Cloud,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Languages,
  Lock,
  LogIn,
  LogOut,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Trash,
} from 'lucide-react';
import { AccountModal } from './components/AccountModal';
import { AutoTargetEngine } from './components/AutoTargetEngine';
import { CalendarHeatmapView } from './components/CalendarHeatmapView';
import { CloudSyncModal, JournalBackupPayload } from './components/CloudSyncModal';
import { EntryModal } from './components/EntryModal';
import { ExcelSheetView } from './components/ExcelSheetView';
import { ExtrasAndCalculator } from './components/ExtrasAndCalculator';
import { LotCalculatorView } from './components/LotCalculatorView';
import { MT5AutoSyncModal, MT5SyncLiveStatus } from './components/MT5AutoSyncModal';
import { NumberInput } from './components/NumberInput';
import { OverviewDashboard } from './components/OverviewDashboard';
import { PreTradeChecklistView } from './components/PreTradeChecklistView';
import { PrintReportModal } from './components/PrintReportModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from './firebase';
import {
  AccountType,
  CurrencyDisplayMode,
  CurrencySettings,
  DashboardTab,
  EntryCategory,
  TargetSettings,
  TargetSyncMode,
  TimeFilter,
  TradeDirection,
  TradingAccount,
  TradingEntry,
  TradingSession,
} from './types/trading';
import {
  EN_WEEKDAYS_SHORT,
  KHMER_WEEKDAYS_SHORT,
  computeDailyAggregates,
  computePeriodStats,
  createStarterAccounts,
  createStarterEntries,
  deleteLocalChecklist,
  deleteLocalScreenshot,
  exportToExcelWorkbook,
  filterEntriesByTime,
  filterNonDuplicateEntries,
  formatKhmerDate,
  getDefaultTargetSettings,
  getTodayISO,
  loadMaxTradesPerDay,
  saveMaxTradesPerDay,
  syncTargetSettings,
  toISODate,
} from './utils/tradingMath';
import {
  MT5AutoSyncConfig,
  MT5SyncedTradePayload,
  convertSyncedPayloadToEntry,
  isGoldSymbol,
  loadMT5AutoSyncConfig,
  saveMT5AutoSyncConfig,
} from './utils/mt5AutoSync';
import {
  decodeSyncCode,
  loadVaultSnapshot,
  saveVaultSnapshot,
} from './utils/syncBackup';
import {
  LockCredentials,
  createPasswordSalt,
  hashPassword,
  isSessionUnlocked,
  loadLocalLockMeta,
  saveLocalLockMeta,
  setSessionUnlocked,
  verifyPassword,
} from './utils/passwordLock';
import { useLanguage } from './contexts/LanguageContext';

const STORAGE_ACCOUNTS_KEY = 'xauusd_ledger_accounts_v1';
const STORAGE_ENTRIES_KEY = 'xauusd_ledger_entries_v1';
const STORAGE_TARGETS_LEGACY_KEY = 'xauusd_ledger_targets_v1';
const STORAGE_PREFS_KEY = 'xauusd_ledger_prefs_v1';
const STORAGE_UNSYNCED_KEY = 'xauusd_unsynced_local_v1';
const STORAGE_AUTOLOCK_KEY = 'xauusd_autolock_minutes_v1';
const STORAGE_PRETRADE_DRAFT_KEY = 'xauusd_excel_pretrade_draft_v1';
const OWNER_EMAIL = 'phornsonghai11@gmail.com';

function markUnsyncedLocal(flag: boolean) {
  try {
    if (flag) {
      localStorage.setItem(STORAGE_UNSYNCED_KEY, '1');
    } else {
      localStorage.removeItem(STORAGE_UNSYNCED_KEY);
    }
  } catch {
    // ignore storage quota
  }
}

function hasUnsyncedLocal(): boolean {
  try {
    return localStorage.getItem(STORAGE_UNSYNCED_KEY) === '1';
  } catch {
    return false;
  }
}

interface StoredPrefs {
  currencyMode: CurrencyDisplayMode;
  khrRate: number;
  activeAccountId: string;
}

function sanitizeId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}-${Date.now()}`;
}

function sanitizeStringList(raw: unknown, maxItems = 10): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim().slice(0, 64))
    .slice(0, maxItems);
}

function loadInitialAutoLockMinutes(): number {
  try {
    const raw = localStorage.getItem(STORAGE_AUTOLOCK_KEY);
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 0 && n <= 120) return Math.round(n);
    }
  } catch {
    // ignore
  }
  return 5;
}

function loadInitialPreTradeDraftIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_PRETRADE_DRAFT_KEY);
    if (raw) {
      return sanitizeStringList(JSON.parse(raw), 10);
    }
  } catch {
    // ignore
  }
  return [];
}

function toAccountCreatePayload(acc: TradingAccount, ownerId: string) {
  return {
    ownerId,
    name: (acc.name || 'Trading Account').slice(0, 80),
    accountType: acc.accountType || AccountType.REAL,
    broker: (acc.broker || '').slice(0, 80),
    startingCapital: Math.min(100000000, Math.max(1, Number(acc.startingCapital) || 1000)),
    syncMode: acc.syncMode || TargetSyncMode.FROM_DAILY,
    dailyTargetAmount: Math.max(0, Number(acc.dailyTargetAmount) || 0),
    monthlyTargetAmount: Math.max(0, Number(acc.monthlyTargetAmount) || 0),
    yearlyTargetAmount: Math.max(0, Number(acc.yearlyTargetAmount) || 0),
    dailyTargetPercent: Math.max(0, Number(acc.dailyTargetPercent) || 0),
    tradingDaysPerMonth: Math.min(31, Math.max(1, Math.round(Number(acc.tradingDaysPerMonth) || 22))),
    maxDailyLossPercent: Math.min(100, Math.max(0.1, Number(acc.maxDailyLossPercent) || 3)),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function toAccountUpdatePayload(acc: TradingAccount) {
  return {
    name: (acc.name || 'Trading Account').slice(0, 80),
    accountType: acc.accountType || AccountType.REAL,
    broker: (acc.broker || '').slice(0, 80),
    startingCapital: Math.min(100000000, Math.max(1, Number(acc.startingCapital) || 1000)),
    syncMode: acc.syncMode || TargetSyncMode.FROM_DAILY,
    dailyTargetAmount: Math.max(0, Number(acc.dailyTargetAmount) || 0),
    monthlyTargetAmount: Math.max(0, Number(acc.monthlyTargetAmount) || 0),
    yearlyTargetAmount: Math.max(0, Number(acc.yearlyTargetAmount) || 0),
    dailyTargetPercent: Math.max(0, Number(acc.dailyTargetPercent) || 0),
    tradingDaysPerMonth: Math.min(31, Math.max(1, Math.round(Number(acc.tradingDaysPerMonth) || 22))),
    maxDailyLossPercent: Math.min(100, Math.max(0.1, Number(acc.maxDailyLossPercent) || 3)),
    updatedAt: serverTimestamp(),
  };
}

function toEntryCreatePayload(entry: TradingEntry, ownerId: string) {
  const payload: Record<string, unknown> = {
    ownerId,
    accountId: sanitizeId(entry.accountId, 'acc'),
    date: /^\d{4}-\d{2}-\d{2}$/.test(entry.date) ? entry.date : getTodayISO(),
    category: entry.category || EntryCategory.TRADE,
    direction: entry.direction || TradeDirection.NONE,
    session: entry.session || TradingSession.GENERAL,
    lotSize: Math.min(10000, Math.max(0, Number(entry.lotSize) || 0)),
    grossAmount: Number(entry.grossAmount) || 0,
    fee: Math.max(0, Math.abs(Number(entry.fee) || 0)),
    setup: String(entry.setup || '').slice(0, 100),
    note: String(entry.note || '').slice(0, 500),
    emotion: String(entry.emotion || '').slice(0, 80),
    mistakeTag: String(entry.mistakeTag || '').slice(0, 80),
    chartUrl: String(entry.chartUrl || '').slice(0, 500),
    checklistRuleIds: sanitizeStringList(entry.checklistRuleIds, 10),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (typeof entry.entryPrice === 'number' && Number.isFinite(entry.entryPrice) && entry.entryPrice >= 0) {
    payload.entryPrice = entry.entryPrice;
  }
  if (typeof entry.exitPrice === 'number' && Number.isFinite(entry.exitPrice) && entry.exitPrice >= 0) {
    payload.exitPrice = entry.exitPrice;
  }
  if (typeof entry.pips === 'number' && Number.isFinite(entry.pips)) {
    payload.pips = entry.pips;
  }
  return payload;
}

function toEntryUpdatePayload(entry: TradingEntry) {
  const payload: Record<string, unknown> = {
    date: /^\d{4}-\d{2}-\d{2}$/.test(entry.date) ? entry.date : getTodayISO(),
    category: entry.category || EntryCategory.TRADE,
    direction: entry.direction || TradeDirection.NONE,
    session: entry.session || TradingSession.GENERAL,
    lotSize: Math.min(10000, Math.max(0, Number(entry.lotSize) || 0)),
    grossAmount: Number(entry.grossAmount) || 0,
    fee: Math.max(0, Math.abs(Number(entry.fee) || 0)),
    setup: String(entry.setup || '').slice(0, 100),
    note: String(entry.note || '').slice(0, 500),
    emotion: String(entry.emotion || '').slice(0, 80),
    mistakeTag: String(entry.mistakeTag || '').slice(0, 80),
    chartUrl: String(entry.chartUrl || '').slice(0, 500),
    checklistRuleIds: sanitizeStringList(entry.checklistRuleIds, 10),
    updatedAt: serverTimestamp(),
  };

  if (typeof entry.entryPrice === 'number' && Number.isFinite(entry.entryPrice) && entry.entryPrice >= 0) {
    payload.entryPrice = entry.entryPrice;
  } else {
    payload.entryPrice = deleteField();
  }
  if (typeof entry.exitPrice === 'number' && Number.isFinite(entry.exitPrice) && entry.exitPrice >= 0) {
    payload.exitPrice = entry.exitPrice;
  } else {
    payload.exitPrice = deleteField();
  }
  if (typeof entry.pips === 'number' && Number.isFinite(entry.pips)) {
    payload.pips = entry.pips;
  } else {
    payload.pips = deleteField();
  }
  return payload;
}

function loadInitialAccounts(): TradingAccount[] {
  try {
    const saved = localStorage.getItem(STORAGE_ACCOUNTS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
    const legacyTargets = localStorage.getItem(STORAGE_TARGETS_LEGACY_KEY);
    if (legacyTargets) {
      const parsedTargets = JSON.parse(legacyTargets) as TargetSettings;
      return [
        {
          id: 'acc-real',
          name: 'គណនីផ្ទាល់ខ្លួន (Real)',
          accountType: AccountType.REAL,
          broker: 'Exness Standard',
          ...syncTargetSettings(parsedTargets, getDefaultTargetSettings()),
        },
      ];
    }
  } catch {
    // Fallback
  }
  return createStarterAccounts();
}

function loadInitialEntries(defaultAccountId: string): TradingEntry[] {
  try {
    const saved = localStorage.getItem(STORAGE_ENTRIES_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => ({
          ...item,
          id: sanitizeId(item.id, 'row'),
          accountId: item.accountId ? sanitizeId(item.accountId, 'acc') : defaultAccountId,
          emotion: item.emotion || '',
          mistakeTag: item.mistakeTag || '',
          chartUrl: item.chartUrl || '',
          checklistRuleIds: sanitizeStringList(item.checklistRuleIds, 10),
        }));
      }
    }
  } catch {
    // Fallback
  }
  return createStarterEntries(defaultAccountId);
}

function loadInitialPrefs(fallbackAccountId: string): StoredPrefs {
  try {
    const saved = localStorage.getItem(STORAGE_PREFS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        currencyMode: Object.values(CurrencyDisplayMode).includes(parsed.currencyMode)
          ? parsed.currencyMode
          : CurrencyDisplayMode.BOTH,
        khrRate: Math.min(100000, Math.max(100, Number(parsed.khrRate) || 4100)),
        activeAccountId: parsed.activeAccountId || fallbackAccountId,
      };
    }
  } catch {
    // Fallback
  }
  return {
    currencyMode: CurrencyDisplayMode.BOTH,
    khrRate: 4100,
    activeAccountId: fallbackAccountId,
  };
}

export default function App() {
  const { lang, setLang, t } = useLanguage();
  const [accounts, setAccounts] = useState<TradingAccount[]>(loadInitialAccounts);
  const [prefs, setPrefs] = useState<StoredPrefs>(() =>
    loadInitialPrefs(loadInitialAccounts()[0]?.id || 'acc-real'),
  );
  const [entries, setEntries] = useState<TradingEntry[]>(() =>
    loadInitialEntries(loadInitialAccounts()[0]?.id || 'acc-real'),
  );

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAuthBusy, setIsAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [isManualSyncing, setIsManualSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [lockCreds, setLockCreds] = useState<LockCredentials | null>(loadLocalLockMeta);
  const [prefsLoadedFromCloud, setPrefsLoadedFromCloud] = useState(false);
  const [isPasswordUnlocked, setIsPasswordUnlocked] = useState<boolean>(isSessionUnlocked);
  const [forceResetPassword, setForceResetPassword] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isPasswordBusy, setIsPasswordBusy] = useState(false);

  const hasCloudPrefsRef = useRef(false);
  const lockCredsRef = useRef(lockCreds);
  const accountsRef = useRef(accounts);
  const entriesRef = useRef(entries);
  const prefsRef = useRef(prefs);
  lockCredsRef.current = lockCreds;
  accountsRef.current = accounts;
  entriesRef.current = entries;
  prefsRef.current = prefs;

  const [activeTab, setActiveTabState] = useState<DashboardTab>(() => {
    try {
      const saved = sessionStorage.getItem('xauusd_active_tab');
      if (saved && Object.values(DashboardTab).includes(saved as DashboardTab)) {
        return saved as DashboardTab;
      }
    } catch {
      // ignore
    }
    return DashboardTab.OVERVIEW;
  });
  const setActiveTab = (tab: DashboardTab) => {
    setActiveTabState(tab);
    try {
      sessionStorage.setItem('xauusd_active_tab', tab);
    } catch {
      // ignore
    }
  };
  const [timeFilter, setTimeFilter] = useState<TimeFilter>(TimeFilter.THIS_MONTH);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isCloudSyncModalOpen, setIsCloudSyncModalOpen] = useState(false);
  const [isMt5AutoSyncOpen, setIsMt5AutoSyncOpen] = useState(false);
  const [mt5AutoSyncConfig, setMt5AutoSyncConfig] =
    useState<MT5AutoSyncConfig>(loadMT5AutoSyncConfig);
  const [mt5PendingTrades, setMt5PendingTrades] = useState<MT5SyncedTradePayload[]>([]);
  const [mt5SyncStatus, setMt5SyncStatus] = useState<MT5SyncLiveStatus>({
    sseConnected: false,
    lastPingAt: null,
    lastSyncAt: null,
    lastSource: null,
    lastAccountLabel: null,
    recentSyncedCount: 0,
  });
  const [incomingSyncPayload, setIncomingSyncPayload] = useState<JournalBackupPayload | null>(null);
  const [modalDefaultDate, setModalDefaultDate] = useState<string | undefined>(undefined);
  const [editingEntry, setEditingEntry] = useState<TradingEntry | null>(null);
  const [maxTradesPerDay, setMaxTradesPerDay] = useState<number>(loadMaxTradesPerDay);
  const [autoLockMinutes, setAutoLockMinutes] = useState<number>(loadInitialAutoLockMinutes);
  const [preTradeDraftIds, setPreTradeDraftIds] = useState<string[]>(loadInitialPreTradeDraftIds);
  const [now, setNow] = useState<Date>(() => new Date());

  const maxTradesPerDayRef = useRef(maxTradesPerDay);
  const autoLockMinutesRef = useRef(autoLockMinutes);
  const preTradeDraftIdsRef = useRef(preTradeDraftIds);
  const mt5AutoSyncConfigRef = useRef(mt5AutoSyncConfig);
  const userRef = useRef(user);
  const timeFilterRef = useRef(timeFilter);
  maxTradesPerDayRef.current = maxTradesPerDay;
  autoLockMinutesRef.current = autoLockMinutes;
  preTradeDraftIdsRef.current = preTradeDraftIds;
  mt5AutoSyncConfigRef.current = mt5AutoSyncConfig;
  userRef.current = user;
  timeFilterRef.current = timeFilter;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    saveMaxTradesPerDay(maxTradesPerDay);
  }, [maxTradesPerDay]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_AUTOLOCK_KEY, String(autoLockMinutes));
    } catch {
      // ignore quota
    }
  }, [autoLockMinutes]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PRETRADE_DRAFT_KEY, JSON.stringify(preTradeDraftIds));
    } catch {
      // ignore quota
    }
  }, [preTradeDraftIds]);

  // Persist locally as offline/signed-out cache
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ACCOUNTS_KEY, JSON.stringify(accounts));
    } catch {
      // ignore quota
    }
  }, [accounts]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ENTRIES_KEY, JSON.stringify(entries));
    } catch {
      // ignore quota
    }
  }, [entries]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore quota
    }
  }, [prefs]);

  // Dual-layer IndexedDB Vault auto-backup (recovers automatically if localStorage is wiped)
  useEffect(() => {
    const hasLocalStorage =
      Boolean(localStorage.getItem(STORAGE_ACCOUNTS_KEY)) ||
      Boolean(localStorage.getItem(STORAGE_ENTRIES_KEY));
    if (hasLocalStorage) return;

    let cancelled = false;
    void loadVaultSnapshot().then((vault) => {
      if (cancelled || !vault || user) return;
      if (vault.accounts?.length > 0) setAccounts(vault.accounts);
      if (vault.entries?.length > 0) setEntries(vault.entries);
      if (vault.prefs) setPrefs(vault.prefs);
      if (vault.maxTradesPerDay) setMaxTradesPerDay(vault.maxTradesPerDay);
      if (typeof vault.autoLockMinutes === 'number') setAutoLockMinutes(vault.autoLockMinutes);
      if (Array.isArray(vault.preTradeDraftIds)) setPreTradeDraftIds(vault.preTradeDraftIds);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void saveVaultSnapshot({
        version: 1,
        exportedAt: new Date().toISOString(),
        accounts,
        entries,
        prefs,
        maxTradesPerDay,
        autoLockMinutes,
        preTradeDraftIds,
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [accounts, entries, prefs, maxTradesPerDay, autoLockMinutes, preTradeDraftIds]);

  // Detect free #sync=... link opened from Telegram / Messenger / another device
  useEffect(() => {
    const checkHashSync = async () => {
      const hash = window.location.hash;
      if (!hash.startsWith('#sync=')) return;
      try {
        const decoded = await decodeSyncCode(hash, prefsRef.current, maxTradesPerDay);
        setIncomingSyncPayload(decoded);
        setIsCloudSyncModalOpen(true);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Sync link invalid');
      } finally {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      }
    };

    void checkHashSync();
    window.addEventListener('hashchange', checkHashSync);
    return () => window.removeEventListener('hashchange', checkHashSync);
  }, [maxTradesPerDay]);

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === prefs.activeAccountId) || accounts[0],
    [accounts, prefs.activeAccountId],
  );

  const activeAccountId = activeAccount?.id || 'acc-real';
  const activeAccountIdRef = useRef(activeAccountId);
  activeAccountIdRef.current = activeAccountId;

  const currency: CurrencySettings = useMemo(
    () => ({
      currencyMode: prefs.currencyMode,
      khrRate: Math.min(100000, Math.max(100, Number(prefs.khrRate) || 4100)),
    }),
    [prefs.currencyMode, prefs.khrRate],
  );

  const targets: TargetSettings = useMemo(
    () =>
      activeAccount || {
        ...getDefaultTargetSettings(5000),
      },
    [activeAccount],
  );

  // Firebase Auth & Real-time Firestore Cloud Sync
  useEffect(() => {
    let unsubPrefs: (() => void) | null = null;
    let unsubAccounts: (() => void) | null = null;
    let unsubEntries: (() => void) | null = null;

    const cleanupListeners = () => {
      unsubPrefs?.();
      unsubAccounts?.();
      unsubEntries?.();
      unsubPrefs = null;
      unsubAccounts = null;
      unsubEntries = null;
    };

    const unsubAuth = onAuthStateChanged(auth, async (currentUser) => {
      cleanupListeners();
      setCloudSynced(false);
      hasCloudPrefsRef.current = false;

      if (!currentUser) {
        setUser(null);
        setAuthReady(true);
        setPrefsLoadedFromCloud(false);
        return;
      }

      const signedEmail = (currentUser.email || '').trim().toLowerCase();
      const isAuthorizedOwner = Boolean(currentUser.emailVerified && signedEmail === OWNER_EMAIL);

      if (!isAuthorizedOwner) {
        setUser(null);
        setAuthReady(true);
        setAuthErrorCode('auth/owner-only');
        setAuthError(
          'គណនី Gmail នេះមិនមានសិទ្ធិបើកកម្មវិធីនេះទេ។ កម្មវិធីនេះចាក់សោសម្រាប់តែម្ចាស់គណនីប៉ុណ្ណោះ!',
        );
        try {
          await signOut(auth);
        } catch {
          // ignore sign-out error
        }
        return;
      }

      setAuthError(null);
      setAuthErrorCode(null);
      setUser(currentUser);
      setAuthReady(true);

      const uid = currentUser.uid;

      try {
        // 1. Ensure user profile doc exists
        const userRef = doc(db, 'users', uid);
        const userSnap = await getDoc(userRef);
        const profileBase = {
          email: (currentUser.email || '').slice(0, 200),
          displayName: (currentUser.displayName || 'Trader').slice(0, 120),
          ...(currentUser.photoURL ? { photoURL: currentUser.photoURL.slice(0, 500) } : {}),
        };
        if (!userSnap.exists()) {
          await setDoc(userRef, {
            uid,
            ...profileBase,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(userRef, {
            ...profileBase,
            updatedAt: serverTimestamp(),
          });
        }

        // 2. Sync or merge local data safely so local trades entered before sign-in are never lost
        const accQuery = query(
          collection(db, 'users', uid, 'accounts'),
          where('ownerId', '==', uid),
          limit(50),
        );
        const existingAccSnap = await getDocs(accQuery);
        const localAccounts =
          accountsRef.current.length > 0 ? accountsRef.current : createStarterAccounts();
        const localEntries = entriesRef.current;
        const localPrefs = prefsRef.current;

        if (existingAccSnap.empty) {
          const validActiveId = localAccounts.some((a) => a.id === localPrefs.activeAccountId)
            ? localPrefs.activeAccountId
            : localAccounts[0].id;

          const ops: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];
          for (const acc of localAccounts) {
            const accId = sanitizeId(acc.id, 'acc');
            ops.push({
              ref: doc(db, 'users', uid, 'accounts', accId),
              data: toAccountCreatePayload(acc, uid),
            });
          }
          ops.push({
            ref: doc(db, 'users', uid, 'preferences', 'main'),
            data: {
              ownerId: uid,
              currencyMode: localPrefs.currencyMode,
              khrRate: Math.min(100000, Math.max(100, Number(localPrefs.khrRate) || 4100)),
              activeAccountId: sanitizeId(validActiveId, 'acc'),
              maxTradesPerDay: Math.min(50, Math.max(1, Math.round(maxTradesPerDayRef.current || 3))),
              autoLockMinutes: Math.min(120, Math.max(0, Math.round(autoLockMinutesRef.current ?? 5))),
              preTradeDraftIds: sanitizeStringList(preTradeDraftIdsRef.current, 10),
              updatedAt: serverTimestamp(),
            },
          });

          const accIdSet = new Set(localAccounts.map((a) => sanitizeId(a.id, 'acc')));
          for (const entry of localEntries) {
            const entryId = sanitizeId(entry.id, 'row');
            const targetAccId = accIdSet.has(sanitizeId(entry.accountId, 'acc'))
              ? sanitizeId(entry.accountId, 'acc')
              : sanitizeId(validActiveId, 'acc');
            ops.push({
              ref: doc(db, 'users', uid, 'entries', entryId),
              data: toEntryCreatePayload({ ...entry, accountId: targetAccId }, uid),
            });
          }

          for (let i = 0; i < ops.length; i += 400) {
            const batch = writeBatch(db);
            for (const op of ops.slice(i, i + 400)) {
              batch.set(op.ref, op.data);
            }
            await batch.commit();
          }
          hasCloudPrefsRef.current = true;
          markUnsyncedLocal(false);
          setLastSyncedAt(new Date());
        } else if (hasUnsyncedLocal()) {
          // Cloud already has accounts AND this device has offline/unsynced changes: merge only those into Cloud
          const existingEntriesSnap = await getDocs(
            query(collection(db, 'users', uid, 'entries'), where('ownerId', '==', uid), limit(5000)),
          );
          const cloudAccIds = new Set(existingAccSnap.docs.map((d) => d.id));
          const cloudEntryIds = new Set(existingEntriesSnap.docs.map((d) => d.id));
          const firstCloudAccId = existingAccSnap.docs[0].id;

          const missingLocalEntries = localEntries.filter((e) => {
            const eid = sanitizeId(e.id, 'row');
            return !eid.startsWith('seed-') && !cloudEntryIds.has(eid);
          });

          const neededAccIds = new Set(
            missingLocalEntries.map((e) => sanitizeId(e.accountId, 'acc')),
          );
          const missingLocalAccounts = localAccounts.filter((a) => {
            const aid = sanitizeId(a.id, 'acc');
            if (cloudAccIds.has(aid)) return false;
            return (aid !== 'acc-real' && aid !== 'acc-prop') || neededAccIds.has(aid);
          });

          if (missingLocalAccounts.length > 0 || missingLocalEntries.length > 0) {
            const ops: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];
            const availableAccIds = new Set([
              ...cloudAccIds,
              ...missingLocalAccounts.map((a) => sanitizeId(a.id, 'acc')),
            ]);

            for (const acc of missingLocalAccounts) {
              const aid = sanitizeId(acc.id, 'acc');
              ops.push({
                ref: doc(db, 'users', uid, 'accounts', aid),
                data: toAccountCreatePayload(acc, uid),
              });
            }
            for (const entry of missingLocalEntries) {
              const eid = sanitizeId(entry.id, 'row');
              const rawAccId = sanitizeId(entry.accountId, 'acc');
              const targetAccId = availableAccIds.has(rawAccId) ? rawAccId : firstCloudAccId;
              ops.push({
                ref: doc(db, 'users', uid, 'entries', eid),
                data: toEntryCreatePayload({ ...entry, accountId: targetAccId }, uid),
              });
            }

            for (let i = 0; i < ops.length; i += 400) {
              const batch = writeBatch(db);
              for (const op of ops.slice(i, i + 400)) {
                batch.set(op.ref, op.data);
              }
              await batch.commit();
            }

            setSyncNotice(
              `បានរួមបញ្ចូលទិន្នន័យក្នុងម៉ាស៊ីន (${missingLocalAccounts.length} គណនី, ${missingLocalEntries.length} កំណត់ត្រា) ទៅកាន់ Cloud រួចរាល់!`,
            );
          }
          markUnsyncedLocal(false);
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
        } catch (loggedErr) {
          const msg = loggedErr instanceof Error ? loggedErr.message : String(loggedErr);
          console.warn('Initial cloud merge warning (attaching live listeners anyway):', msg);
          setSyncNotice(
            t(
              'កំពុងភ្ជាប់ទិន្នន័យពី Cloud... សូមរង់ចាំបន្តិច ឬចុចប៊ូតុង Sync',
              'Connecting to Cloud data... tap Sync if data does not appear.',
            ),
          );
        }
      }

      // 3. Attach real-time listeners (bounded with limit for quota efficiency)
      const prefDocRef = doc(db, 'users', uid, 'preferences', 'main');
      unsubPrefs = onSnapshot(
        prefDocRef,
        (snap) => {
          setPrefsLoadedFromCloud(true);
          if (snap.exists()) {
            hasCloudPrefsRef.current = true;
            const d = snap.data();
            setPrefs({
              currencyMode: Object.values(CurrencyDisplayMode).includes(d.currencyMode)
                ? d.currencyMode
                : CurrencyDisplayMode.BOTH,
              khrRate: Number(d.khrRate) || 4100,
              activeAccountId: String(d.activeAccountId || 'acc-real'),
            });
            const cloudHash = typeof d.lockPasswordHash === 'string' ? d.lockPasswordHash : '';
            const cloudSalt = typeof d.lockPasswordSalt === 'string' ? d.lockPasswordSalt : '';
            if (cloudHash && cloudSalt) {
              const creds = { hash: cloudHash, salt: cloudSalt };
              setLockCreds(creds);
              saveLocalLockMeta(creds);
            } else {
              setLockCreds(null);
              saveLocalLockMeta(null);
            }
            if (typeof d.maxTradesPerDay === 'number' && d.maxTradesPerDay >= 1 && d.maxTradesPerDay <= 50) {
              setMaxTradesPerDay(Math.round(d.maxTradesPerDay));
            }
            if (typeof d.autoLockMinutes === 'number' && d.autoLockMinutes >= 0 && d.autoLockMinutes <= 120) {
              setAutoLockMinutes(Math.round(d.autoLockMinutes));
            }
            if (Array.isArray(d.preTradeDraftIds)) {
              setPreTradeDraftIds(sanitizeStringList(d.preTradeDraftIds, 10));
            }
            setLastSyncedAt(new Date());
          }
        },
        (error) => {
          setPrefsLoadedFromCloud(true);
          handleFirestoreError(error, OperationType.GET, `users/${uid}/preferences/main`);
        },
      );

      const accListQuery = query(
        collection(db, 'users', uid, 'accounts'),
        where('ownerId', '==', uid),
        limit(50),
      );
      unsubAccounts = onSnapshot(
        accListQuery,
        (snap) => {
          const list: TradingAccount[] = snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              name: String(d.name || 'Account'),
              accountType: (d.accountType as AccountType) || AccountType.REAL,
              broker: String(d.broker || ''),
              startingCapital: Number(d.startingCapital) || 1000,
              syncMode: (d.syncMode as TargetSyncMode) || TargetSyncMode.FROM_DAILY,
              dailyTargetAmount: Number(d.dailyTargetAmount) || 0,
              monthlyTargetAmount: Number(d.monthlyTargetAmount) || 0,
              yearlyTargetAmount: Number(d.yearlyTargetAmount) || 0,
              dailyTargetPercent: Number(d.dailyTargetPercent) || 0,
              tradingDaysPerMonth: Number(d.tradingDaysPerMonth) || 22,
              maxDailyLossPercent: Number(d.maxDailyLossPercent) || 3,
            };
          });
          if (list.length > 0) {
            setAccounts(list.sort((a, b) => a.id.localeCompare(b.id)));
          }
          setCloudSynced(true);
          setLastSyncedAt(new Date());
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, `users/${uid}/accounts`);
        },
      );

      const entryListQuery = query(
        collection(db, 'users', uid, 'entries'),
        where('ownerId', '==', uid),
        limit(5000),
      );
      unsubEntries = onSnapshot(
        entryListQuery,
        (snap) => {
          const list: TradingEntry[] = snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              accountId: String(d.accountId || 'acc-real'),
              date: String(d.date || getTodayISO()),
              category: (d.category as EntryCategory) || EntryCategory.TRADE,
              direction: (d.direction as TradeDirection) || TradeDirection.NONE,
              session: (d.session as TradingSession) || TradingSession.GENERAL,
              lotSize: Number(d.lotSize) || 0,
              entryPrice: typeof d.entryPrice === 'number' ? d.entryPrice : undefined,
              exitPrice: typeof d.exitPrice === 'number' ? d.exitPrice : undefined,
              pips: typeof d.pips === 'number' ? d.pips : undefined,
              grossAmount: Number(d.grossAmount) || 0,
              fee: Number(d.fee) || 0,
              setup: String(d.setup || ''),
              note: String(d.note || ''),
              emotion: String(d.emotion || ''),
              mistakeTag: String(d.mistakeTag || ''),
              chartUrl: String(d.chartUrl || ''),
              checklistRuleIds: sanitizeStringList(d.checklistRuleIds, 10),
            };
          });
          setEntries(
            list.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)),
          );
          setCloudSynced(true);
          setLastSyncedAt(new Date());
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, `users/${uid}/entries`);
        },
      );
    });

    return () => {
      cleanupListeners();
      unsubAuth();
    };
  }, []);

  // Filter entries for currently selected account
  const accountEntries = useMemo(
    () => entries.filter((e) => e.accountId === activeAccountId),
    [entries, activeAccountId],
  );

  const filteredEntries = useMemo(
    () => filterEntriesByTime(accountEntries, timeFilter),
    [accountEntries, timeFilter],
  );

  const periodStats = useMemo(
    () => computePeriodStats(filteredEntries, targets.startingCapital),
    [filteredEntries, targets.startingCapital],
  );

  const allStats = useMemo(
    () => computePeriodStats(accountEntries, targets.startingCapital),
    [accountEntries, targets.startingCapital],
  );

  const dailyAggs = useMemo(
    () => computeDailyAggregates(filteredEntries, targets.startingCapital),
    [filteredEntries, targets.startingCapital],
  );

  const allDailyAggs = useMemo(
    () => computeDailyAggregates(accountEntries, targets.startingCapital),
    [accountEntries, targets.startingCapital],
  );

  const { todayPnL, monthPnL, yearPnL, todayTradeCount } = useMemo(() => {
    const todayEntries = filterEntriesByTime(accountEntries, TimeFilter.TODAY);
    const monthEntries = filterEntriesByTime(accountEntries, TimeFilter.THIS_MONTH);
    const yearEntries = filterEntriesByTime(accountEntries, TimeFilter.THIS_YEAR);

    return {
      todayPnL: computePeriodStats(todayEntries, targets.startingCapital).netTradingPnL,
      monthPnL: computePeriodStats(monthEntries, targets.startingCapital).netTradingPnL,
      yearPnL: computePeriodStats(yearEntries, targets.startingCapital).netTradingPnL,
      todayTradeCount: todayEntries.filter((e) => e.category === EntryCategory.TRADE).length,
    };
  }, [accountEntries, targets.startingCapital]);

  const syncPrefsToCloud = useCallback(
    async (
      nextPrefs: StoredPrefs,
      extraPatch?: {
        maxTradesPerDay?: number;
        autoLockMinutes?: number;
        preTradeDraftIds?: string[];
      },
    ) => {
      if (!user) return;
      const prefRef = doc(db, 'users', user.uid, 'preferences', 'main');
      const nextMaxTrades = Math.min(
        50,
        Math.max(1, Math.round(extraPatch?.maxTradesPerDay ?? maxTradesPerDayRef.current ?? 3)),
      );
      const nextAutoLock = Math.min(
        120,
        Math.max(0, Math.round(extraPatch?.autoLockMinutes ?? autoLockMinutesRef.current ?? 5)),
      );
      const nextDraftIds = sanitizeStringList(
        extraPatch?.preTradeDraftIds ?? preTradeDraftIdsRef.current,
        10,
      );
      try {
        if (!hasCloudPrefsRef.current) {
          await setDoc(prefRef, {
            ownerId: user.uid,
            currencyMode: nextPrefs.currencyMode,
            khrRate: Math.min(100000, Math.max(100, Number(nextPrefs.khrRate) || 4100)),
            activeAccountId: sanitizeId(nextPrefs.activeAccountId, 'acc'),
            maxTradesPerDay: nextMaxTrades,
            autoLockMinutes: nextAutoLock,
            preTradeDraftIds: nextDraftIds,
            ...(lockCredsRef.current
              ? {
                  lockPasswordHash: lockCredsRef.current.hash,
                  lockPasswordSalt: lockCredsRef.current.salt,
                }
              : {}),
            updatedAt: serverTimestamp(),
          });
          hasCloudPrefsRef.current = true;
        } else {
          await updateDoc(prefRef, {
            currencyMode: nextPrefs.currencyMode,
            khrRate: Math.min(100000, Math.max(100, Number(nextPrefs.khrRate) || 4100)),
            activeAccountId: sanitizeId(nextPrefs.activeAccountId, 'acc'),
            ...(extraPatch?.maxTradesPerDay !== undefined ? { maxTradesPerDay: nextMaxTrades } : {}),
            ...(extraPatch?.autoLockMinutes !== undefined ? { autoLockMinutes: nextAutoLock } : {}),
            ...(extraPatch?.preTradeDraftIds !== undefined ? { preTradeDraftIds: nextDraftIds } : {}),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/preferences/main`);
      }
    },
    [user],
  );

  const handleUpdatePrefs = (patch: Partial<StoredPrefs>) => {
    const next: StoredPrefs = {
      ...prefs,
      ...patch,
      khrRate: Math.min(100000, Math.max(100, Number(patch.khrRate ?? prefs.khrRate) || 4100)),
    };
    setPrefs(next);
    if (!user) markUnsyncedLocal(true);
    void syncPrefsToCloud(next);
  };

  const handleUpdateMaxTradesPerDay = (nextMax: number) => {
    const clamped = Math.min(50, Math.max(1, Math.round(Number(nextMax) || 1)));
    setMaxTradesPerDay(clamped);
    if (!user) {
      markUnsyncedLocal(true);
      return;
    }
    void syncPrefsToCloud(prefsRef.current, { maxTradesPerDay: clamped });
  };

  const handleUpdateAutoLockMinutes = (mins: number) => {
    const clamped = Math.min(120, Math.max(0, Math.round(Number(mins) || 0)));
    setAutoLockMinutes(clamped);
    if (!user) {
      markUnsyncedLocal(true);
      return;
    }
    void syncPrefsToCloud(prefsRef.current, { autoLockMinutes: clamped });
  };

  const handleUpdatePreTradeDraftIds = (nextIds: string[]) => {
    const clean = sanitizeStringList(nextIds, 10);
    setPreTradeDraftIds(clean);
    if (!user) {
      markUnsyncedLocal(true);
      return;
    }
    void syncPrefsToCloud(prefsRef.current, { preTradeDraftIds: clean });
  };

  const handleUpdateAccount = async (id: string, patch: Partial<TradingAccount>) => {
    const targetAcc = accounts.find((a) => a.id === id);
    if (!targetAcc) return;
    const synced = syncTargetSettings(patch, targetAcc);
    setAccounts((prev) => prev.map((a) => (a.id === id ? synced : a)));

    if (!user) {
      markUnsyncedLocal(true);
      return;
    }

    const accRef = doc(db, 'users', user.uid, 'accounts', id);
    try {
      await updateDoc(accRef, toAccountUpdatePayload(synced));
      setLastSyncedAt(new Date());
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'not-found') {
        try {
          await setDoc(accRef, toAccountCreatePayload(synced, user.uid));
          setLastSyncedAt(new Date());
          return;
        } catch (createErr) {
          markUnsyncedLocal(true);
          handleFirestoreError(createErr, OperationType.CREATE, `users/${user.uid}/accounts/${id}`);
        }
      }
      markUnsyncedLocal(true);
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/accounts/${id}`);
    }
  };

  const handleUpdateTargets = (patch: Partial<TargetSettings>) => {
    if (!activeAccount) return;
    void handleUpdateAccount(activeAccount.id, patch);
  };

  const handleCreateAccount = async (newAcc: TradingAccount) => {
    const cleanAcc: TradingAccount = {
      ...newAcc,
      id: sanitizeId(newAcc.id, 'acc'),
    };
    setAccounts((prev) => [...prev, cleanAcc]);

    if (!user) {
      markUnsyncedLocal(true);
      return;
    }

    try {
      await setDoc(
        doc(db, 'users', user.uid, 'accounts', cleanAcc.id),
        toAccountCreatePayload(cleanAcc, user.uid),
      );
      setLastSyncedAt(new Date());
    } catch (err) {
      markUnsyncedLocal(true);
      handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/accounts/${cleanAcc.id}`);
    }
  };

  const handleDeleteAccount = async (id: string) => {
    if (accounts.length <= 1) return;
    const remaining = accounts.filter((a) => a.id !== id);
    const removedEntries = entries.filter((e) => e.accountId === id);
    setAccounts(remaining);
    setEntries((prev) => prev.filter((e) => e.accountId !== id));
    for (const r of removedEntries) {
      deleteLocalScreenshot(r.id);
      deleteLocalChecklist(r.id);
    }

    if (prefs.activeAccountId === id && remaining[0]) {
      handleUpdatePrefs({ activeAccountId: remaining[0].id });
    }

    if (!user) {
      markUnsyncedLocal(true);
      return;
    }

    try {
      for (let i = 0; i < removedEntries.length; i += 400) {
        const batch = writeBatch(db);
        for (const r of removedEntries.slice(i, i + 400)) {
          batch.delete(doc(db, 'users', user.uid, 'entries', r.id));
        }
        await batch.commit();
      }
      await deleteDoc(doc(db, 'users', user.uid, 'accounts', id));
      setLastSyncedAt(new Date());
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/accounts/${id}`);
    }
  };

  const handleSaveModalEntry = async (entry: TradingEntry) => {
    const cleanEntry: TradingEntry = {
      ...entry,
      id: sanitizeId(entry.id, 'entry'),
      accountId: sanitizeId(entry.accountId || activeAccountId, 'acc'),
    };
    const exists = entries.some((e) => e.id === cleanEntry.id);

    setEntries((prev) =>
      exists ? prev.map((e) => (e.id === cleanEntry.id ? cleanEntry : e)) : [cleanEntry, ...prev],
    );

    if (!user) {
      markUnsyncedLocal(true);
      return;
    }

    const ref = doc(db, 'users', user.uid, 'entries', cleanEntry.id);
    try {
      if (exists) {
        await updateDoc(ref, toEntryUpdatePayload(cleanEntry));
      } else {
        await setDoc(ref, toEntryCreatePayload(cleanEntry, user.uid));
      }
      setLastSyncedAt(new Date());
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (exists && code === 'not-found') {
        try {
          await setDoc(ref, toEntryCreatePayload(cleanEntry, user.uid));
          setLastSyncedAt(new Date());
          return;
        } catch (createErr) {
          markUnsyncedLocal(true);
          handleFirestoreError(
            createErr,
            OperationType.CREATE,
            `users/${user.uid}/entries/${cleanEntry.id}`,
          );
        }
      }
      markUnsyncedLocal(true);
      handleFirestoreError(
        err,
        exists ? OperationType.UPDATE : OperationType.CREATE,
        `users/${user.uid}/entries/${cleanEntry.id}`,
      );
    }
  };

  const handleUpdateEntry = async (id: string, patch: Partial<TradingEntry>) => {
    const existing = entries.find((e) => e.id === id);
    if (!existing) return;
    const updated: TradingEntry = { ...existing, ...patch };
    setEntries((prev) => prev.map((e) => (e.id === id ? updated : e)));

    if (!user) {
      markUnsyncedLocal(true);
      return;
    }

    const entryRef = doc(db, 'users', user.uid, 'entries', id);
    try {
      await updateDoc(entryRef, toEntryUpdatePayload(updated));
      setLastSyncedAt(new Date());
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'not-found') {
        try {
          await setDoc(entryRef, toEntryCreatePayload(updated, user.uid));
          setLastSyncedAt(new Date());
          return;
        } catch (createErr) {
          markUnsyncedLocal(true);
          handleFirestoreError(createErr, OperationType.CREATE, `users/${user.uid}/entries/${id}`);
        }
      }
      markUnsyncedLocal(true);
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/entries/${id}`);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== id));
    deleteLocalScreenshot(id);
    deleteLocalChecklist(id);

    if (!user) {
      markUnsyncedLocal(true);
      return;
    }

    try {
      await deleteDoc(doc(db, 'users', user.uid, 'entries', id));
      setLastSyncedAt(new Date());
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/entries/${id}`);
    }
  };

  const handleQuickAddExcelRow = async () => {
    const blankRow: TradingEntry = {
      id: `row-${Date.now()}`,
      accountId: activeAccountId,
      date: getTodayISO(),
      category: EntryCategory.TRADE,
      direction: TradeDirection.BUY,
      session: TradingSession.LONDON,
      lotSize: 0.1,
      grossAmount: 0,
      fee: 0,
      setup: 'SMC / Order Block',
      note: '',
      emotion: 'ស្ងប់ស្ងាត់ / តាមផែនការ',
      mistakeTag: 'គ្មានកំហុស (Disciplined)',
      chartUrl: '',
    };
    setEntries((prev) => [blankRow, ...prev]);

    if (!user) {
      markUnsyncedLocal(true);
      return;
    }

    try {
      await setDoc(
        doc(db, 'users', user.uid, 'entries', blankRow.id),
        toEntryCreatePayload(blankRow, user.uid),
      );
      setLastSyncedAt(new Date());
    } catch (err) {
      markUnsyncedLocal(true);
      handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/entries/${blankRow.id}`);
    }
  };

  const handleDeleteEntriesBatch = async (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    setEntries((prev) => prev.filter((e) => !idSet.has(e.id)));
    for (const id of ids) {
      deleteLocalScreenshot(id);
      deleteLocalChecklist(id);
    }

    if (!user) {
      markUnsyncedLocal(true);
      return;
    }

    try {
      for (let i = 0; i < ids.length; i += 400) {
        const batch = writeBatch(db);
        for (const id of ids.slice(i, i + 400)) {
          batch.delete(doc(db, 'users', user.uid, 'entries', id));
        }
        await batch.commit();
      }
      setLastSyncedAt(new Date());
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/entries`);
    }
  };

  const handleImportEntries = async (
    imported: TradingEntry[],
    options?: { allowDuplicates?: boolean; accountIdOverride?: string },
  ) => {
    const targetAccountId = options?.accountIdOverride || activeAccountIdRef.current;
    const existingIds = new Set(entriesRef.current.map((e) => e.id));
    const preNormalized = imported.map((item, idx) => {
      let id = sanitizeId(item.id || `imp-${Date.now()}-${idx}`, 'imp');
      if (existingIds.has(id)) {
        id = sanitizeId(`${id}-${Date.now()}-${idx}`, 'imp');
      }
      existingIds.add(id);
      return {
        ...item,
        id,
        accountId: targetAccountId,
      };
    });
    const normalized = options?.allowDuplicates
      ? preNormalized
      : filterNonDuplicateEntries(accountEntries, preNormalized).freshEntries;
    if (normalized.length === 0) return;

    setEntries((prev) => [...normalized, ...prev]);

    // Ensure imported historical trades (e.g. from older months) are immediately visible
    if (filterEntriesByTime(normalized, timeFilterRef.current).length < normalized.length) {
      setTimeFilter(TimeFilter.ALL);
    }

    const currentUser = userRef.current;
    if (!currentUser) {
      markUnsyncedLocal(true);
      return;
    }

    try {
      for (let i = 0; i < normalized.length; i += 400) {
        const batch = writeBatch(db);
        for (const item of normalized.slice(i, i + 400)) {
          batch.set(
            doc(db, 'users', currentUser.uid, 'entries', item.id),
            toEntryCreatePayload(item, currentUser.uid),
          );
        }
        await batch.commit();
      }
      setLastSyncedAt(new Date());
    } catch (err) {
      markUnsyncedLocal(true);
      handleFirestoreError(err, OperationType.WRITE, `users/${currentUser.uid}/entries`);
    }
  };

  const handleUpdateMt5AutoSyncConfig = (next: MT5AutoSyncConfig) => {
    setMt5AutoSyncConfig(next);
    saveMT5AutoSyncConfig(next);
  };

  const processIncomingMt5Trades = async (
    incoming: MT5SyncedTradePayload[],
    forceImport = false,
  ) => {
    if (!Array.isArray(incoming) || incoming.length === 0) return;
    const cfg = mt5AutoSyncConfigRef.current;

    if (!forceImport && !cfg.autoImport) {
      setMt5PendingTrades((prev) => {
        const seen = new Set(prev.map((t) => t.ticket));
        const merged = [...prev];
        for (const item of incoming) {
          if (!seen.has(item.ticket)) {
            seen.add(item.ticket);
            merged.push(item);
          }
        }
        return merged;
      });
      return;
    }

    const targetAccountId = activeAccountIdRef.current;
    const existingIds = new Set(entriesRef.current.map((e) => e.id));
    const toImport: TradingEntry[] = [];
    const ackTickets: string[] = [];

    for (const payload of incoming) {
      ackTickets.push(payload.ticket);
      const isCashflow = payload.type === 'DEPOSIT' || payload.type === 'WITHDRAWAL';
      if (isCashflow && !cfg.includeCashflow) continue;
      if (!isCashflow && cfg.goldOnly && !isGoldSymbol(payload.symbol)) continue;

      const converted = convertSyncedPayloadToEntry(payload, targetAccountId);
      if (!existingIds.has(converted.id)) {
        existingIds.add(converted.id);
        toImport.push(converted);
      }
    }

    if (toImport.length > 0) {
      await handleImportEntries(toImport, {
        allowDuplicates: true,
        accountIdOverride: targetAccountId,
      });
      setMt5SyncStatus((prev) => ({
        ...prev,
        recentSyncedCount: prev.recentSyncedCount + toImport.length,
      }));
      setSyncNotice(
        t(
          `បានទាញ Auto Sync ${toImport.length} ជួរពី MT5 Desktop/VPS ចូលក្នុងតារាងរួចរាល់!`,
          `Auto-Synced ${toImport.length} trade(s) from MT5 Desktop/VPS!`,
        ),
      );
      window.setTimeout(() => setSyncNotice(null), 5000);
    }

    if (ackTickets.length > 0 && cfg.syncKey.length >= 12) {
      const ackSet = new Set(ackTickets);
      setMt5PendingTrades((prev) => prev.filter((item) => !ackSet.has(item.ticket)));
      try {
        await fetch('/api/mt5-sync/ack', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Sync-Key': cfg.syncKey,
          },
          body: JSON.stringify({ syncKey: cfg.syncKey, tickets: ackTickets }),
        });
      } catch {
        // ignore transient network errors
      }
    }
  };

  const processIncomingMt5TradesRef = useRef(processIncomingMt5Trades);
  processIncomingMt5TradesRef.current = processIncomingMt5Trades;

  const refreshMt5SyncStatus = async () => {
    const key = mt5AutoSyncConfigRef.current.syncKey;
    if (!key || key.length < 12) return;
    try {
      const resp = await fetch(`/api/mt5-sync/status?key=${encodeURIComponent(key)}`);
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        ok?: boolean;
        pendingTrades?: MT5SyncedTradePayload[];
        lastPingAt?: string | null;
        lastSyncAt?: string | null;
        lastSource?: string | null;
        lastAccountLabel?: string | null;
      };
      if (!data.ok) return;
      setMt5SyncStatus((prev) => ({
        ...prev,
        lastPingAt: data.lastPingAt ?? prev.lastPingAt,
        lastSyncAt: data.lastSyncAt ?? prev.lastSyncAt,
        lastSource: data.lastSource ?? prev.lastSource,
        lastAccountLabel: data.lastAccountLabel ?? prev.lastAccountLabel,
      }));
      if (Array.isArray(data.pendingTrades) && data.pendingTrades.length > 0) {
        await processIncomingMt5TradesRef.current(data.pendingTrades, false);
      }
    } catch {
      // ignore offline
    }
  };

  const handleSendMt5TestTrade = async () => {
    const key = mt5AutoSyncConfigRef.current.syncKey;
    if (!key || key.length < 12) {
      throw new Error('Sync Key must be at least 12 characters');
    }
    const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const resp = await fetch('/api/mt5-sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sync-Key': key,
      },
      body: JSON.stringify({
        syncKey: key,
        source: 'MT5 Test Ping',
        account: 'CXMDirect-Test',
        trades: [
          {
            ticket: `test_${Date.now()}`,
            symbol: 'XAUUSD',
            type: 'BUY',
            volume: 0.05,
            openPrice: 2650.0,
            closePrice: 2655.0,
            profit: 25.0,
            commission: -0.35,
            swap: 0,
            openTime: nowIso,
            closeTime: nowIso,
            comment: 'Test Auto Sync',
          },
        ],
      }),
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
  };

  useEffect(() => {
    const syncKey = mt5AutoSyncConfig.syncKey;
    if (!mt5AutoSyncConfig.enabled || !syncKey || syncKey.length < 12) {
      setMt5SyncStatus((prev) => ({ ...prev, sseConnected: false }));
      return;
    }

    let es: EventSource | null = null;
    try {
      es = new EventSource(`/api/mt5-sync/stream?key=${encodeURIComponent(syncKey)}`);
      es.onopen = () => {
        setMt5SyncStatus((prev) => ({ ...prev, sseConnected: true }));
      };
      es.onerror = () => {
        setMt5SyncStatus((prev) => ({ ...prev, sseConnected: false }));
      };
      es.addEventListener('init', (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data) as {
            pendingTrades?: MT5SyncedTradePayload[];
            lastPingAt?: string | null;
            lastSyncAt?: string | null;
            lastSource?: string | null;
            lastAccountLabel?: string | null;
          };
          setMt5SyncStatus((prev) => ({
            ...prev,
            sseConnected: true,
            lastPingAt: payload.lastPingAt ?? prev.lastPingAt,
            lastSyncAt: payload.lastSyncAt ?? prev.lastSyncAt,
            lastSource: payload.lastSource ?? prev.lastSource,
            lastAccountLabel: payload.lastAccountLabel ?? prev.lastAccountLabel,
          }));
          if (Array.isArray(payload.pendingTrades) && payload.pendingTrades.length > 0) {
            void processIncomingMt5TradesRef.current(payload.pendingTrades, false);
          }
        } catch {
          // ignore malformed payload
        }
      });
      es.addEventListener('status', (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data) as {
            lastPingAt?: string | null;
            lastSyncAt?: string | null;
            lastSource?: string | null;
            lastAccountLabel?: string | null;
          };
          setMt5SyncStatus((prev) => ({
            ...prev,
            lastPingAt: payload.lastPingAt ?? prev.lastPingAt,
            lastSyncAt: payload.lastSyncAt ?? prev.lastSyncAt,
            lastSource: payload.lastSource ?? prev.lastSource,
            lastAccountLabel: payload.lastAccountLabel ?? prev.lastAccountLabel,
          }));
        } catch {
          // ignore
        }
      });
      es.addEventListener('trades', (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data) as {
            trades?: MT5SyncedTradePayload[];
            lastPingAt?: string | null;
            lastSyncAt?: string | null;
            lastSource?: string | null;
            lastAccountLabel?: string | null;
          };
          setMt5SyncStatus((prev) => ({
            ...prev,
            lastPingAt: payload.lastPingAt ?? prev.lastPingAt,
            lastSyncAt: payload.lastSyncAt ?? prev.lastSyncAt,
            lastSource: payload.lastSource ?? prev.lastSource,
            lastAccountLabel: payload.lastAccountLabel ?? prev.lastAccountLabel,
          }));
          if (Array.isArray(payload.trades) && payload.trades.length > 0) {
            void processIncomingMt5TradesRef.current(payload.trades, false);
          }
        } catch {
          // ignore
        }
      });
    } catch {
      setMt5SyncStatus((prev) => ({ ...prev, sseConnected: false }));
    }

    return () => {
      es?.close();
    };
  }, [mt5AutoSyncConfig.syncKey, mt5AutoSyncConfig.enabled]);

  const handleOpenAddModal = (date?: string) => {
    setEditingEntry(null);
    setModalDefaultDate(date);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (entry: TradingEntry) => {
    setEditingEntry(entry);
    setModalDefaultDate(entry.date);
    setIsModalOpen(true);
  };

  const handleResetDemo = async () => {
    const starterAccs = createStarterAccounts();
    const starterEnts = createStarterEntries(starterAccs[0].id);
    const starterPrefs: StoredPrefs = {
      currencyMode: prefs.currencyMode,
      khrRate: prefs.khrRate,
      activeAccountId: starterAccs[0].id,
    };
    setAccounts(starterAccs);
    setEntries(starterEnts);
    setPrefs(starterPrefs);

    if (!user) return;

    try {
      for (let i = 0; i < entries.length; i += 400) {
        const delBatch = writeBatch(db);
        for (const existing of entries.slice(i, i + 400)) {
          delBatch.delete(doc(db, 'users', user.uid, 'entries', existing.id));
        }
        await delBatch.commit();
      }
      for (let i = 0; i < accounts.length; i += 400) {
        const delAccBatch = writeBatch(db);
        for (const existingAcc of accounts.slice(i, i + 400)) {
          delAccBatch.delete(doc(db, 'users', user.uid, 'accounts', existingAcc.id));
        }
        await delAccBatch.commit();
      }
      const createOps: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [
        ...starterAccs.map((acc) => ({
          ref: doc(db, 'users', user.uid, 'accounts', acc.id),
          data: toAccountCreatePayload(acc, user.uid),
        })),
        ...starterEnts.map((ent) => ({
          ref: doc(db, 'users', user.uid, 'entries', ent.id),
          data: toEntryCreatePayload(ent, user.uid),
        })),
      ];
      for (let i = 0; i < createOps.length; i += 400) {
        const batch = writeBatch(db);
        for (const op of createOps.slice(i, i + 400)) {
          batch.set(op.ref, op.data);
        }
        await batch.commit();
      }
      await syncPrefsToCloud(starterPrefs);
      setLastSyncedAt(new Date());
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }
  };

  const handleClearAll = async () => {
    const toDelete = accountEntries;
    setEntries((prev) => prev.filter((e) => e.accountId !== activeAccountId));
    for (const e of toDelete) {
      deleteLocalScreenshot(e.id);
      deleteLocalChecklist(e.id);
    }

    if (user && toDelete.length > 0) {
      try {
        for (let i = 0; i < toDelete.length; i += 400) {
          const batch = writeBatch(db);
          for (const e of toDelete.slice(i, i + 400)) {
            batch.delete(doc(db, 'users', user.uid, 'entries', e.id));
          }
          await batch.commit();
        }
        setLastSyncedAt(new Date());
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/entries`);
      }
    }
  };

  const handleManualSyncNow = async () => {
    if (!user) {
      await handleGoogleSignIn();
      return;
    }

    setIsManualSyncing(true);
    setAuthError(null);
    setSyncNotice(null);
    const uid = user.uid;

    try {
      const [cloudAccSnap, cloudEntrySnap] = await Promise.all([
        getDocs(query(collection(db, 'users', uid, 'accounts'), where('ownerId', '==', uid), limit(50))),
        getDocs(query(collection(db, 'users', uid, 'entries'), where('ownerId', '==', uid), limit(5000))),
      ]);

      const shouldPushLocal = cloudAccSnap.empty || hasUnsyncedLocal();
      if (shouldPushLocal) {
        const cloudAccIds = new Set(cloudAccSnap.docs.map((d) => d.id));
        const cloudEntryIds = new Set(cloudEntrySnap.docs.map((d) => d.id));
        const accIdSet = new Set(accounts.map((a) => sanitizeId(a.id, 'acc')));
        const fallbackAccId = accounts[0] ? sanitizeId(accounts[0].id, 'acc') : 'acc-real';

        const createOps: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];
        const updateOps: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];

        for (const acc of accounts) {
          const aid = sanitizeId(acc.id, 'acc');
          const accRef = doc(db, 'users', uid, 'accounts', aid);
          if (cloudAccIds.has(aid)) {
            updateOps.push({ ref: accRef, data: toAccountUpdatePayload(acc) });
          } else {
            createOps.push({ ref: accRef, data: toAccountCreatePayload(acc, uid) });
          }
        }

        for (const entry of entries) {
          const eid = sanitizeId(entry.id, 'row');
          if (eid.startsWith('seed-') && !cloudAccSnap.empty) continue;
          const targetAccId = accIdSet.has(sanitizeId(entry.accountId, 'acc'))
            ? sanitizeId(entry.accountId, 'acc')
            : fallbackAccId;
          const entryRef = doc(db, 'users', uid, 'entries', eid);
          if (cloudEntryIds.has(eid)) {
            updateOps.push({
              ref: entryRef,
              data: toEntryUpdatePayload({ ...entry, accountId: targetAccId }),
            });
          } else {
            createOps.push({
              ref: entryRef,
              data: toEntryCreatePayload({ ...entry, accountId: targetAccId }, uid),
            });
          }
        }

        for (let i = 0; i < createOps.length; i += 400) {
          const batch = writeBatch(db);
          for (const op of createOps.slice(i, i + 400)) {
            batch.set(op.ref, op.data);
          }
          await batch.commit();
        }
        for (let i = 0; i < updateOps.length; i += 400) {
          const batch = writeBatch(db);
          for (const op of updateOps.slice(i, i + 400)) {
            batch.update(op.ref, op.data);
          }
          await batch.commit();
        }

        await syncPrefsToCloud(prefs);
      }

      // Re-pull latest cloud accounts & entries so Phone and Desktop converge immediately
      const [latestAccSnap, latestEntrySnap] = await Promise.all([
        getDocs(query(collection(db, 'users', uid, 'accounts'), where('ownerId', '==', uid), limit(50))),
        getDocs(query(collection(db, 'users', uid, 'entries'), where('ownerId', '==', uid), limit(5000))),
      ]);
      const fallbackAccId = latestAccSnap.docs[0]?.id || accounts[0]?.id || 'acc-real';
      if (!latestAccSnap.empty) {
        const syncedAccounts: TradingAccount[] = latestAccSnap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              name: String(d.name || 'Account'),
              accountType: (d.accountType as AccountType) || AccountType.REAL,
              broker: String(d.broker || ''),
              startingCapital: Number(d.startingCapital) || 1000,
              syncMode: (d.syncMode as TargetSyncMode) || TargetSyncMode.FROM_DAILY,
              dailyTargetAmount: Number(d.dailyTargetAmount) || 0,
              monthlyTargetAmount: Number(d.monthlyTargetAmount) || 0,
              yearlyTargetAmount: Number(d.yearlyTargetAmount) || 0,
              dailyTargetPercent: Number(d.dailyTargetPercent) || 0,
              tradingDaysPerMonth: Number(d.tradingDaysPerMonth) || 22,
              maxDailyLossPercent: Number(d.maxDailyLossPercent) || 3,
            };
          })
          .sort((a, b) => a.id.localeCompare(b.id));
        setAccounts(syncedAccounts);
      }
      const syncedEntries: TradingEntry[] = latestEntrySnap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          accountId: String(d.accountId || fallbackAccId),
          date: String(d.date || getTodayISO()),
          category: (d.category as EntryCategory) || EntryCategory.TRADE,
          direction: (d.direction as TradeDirection) || TradeDirection.NONE,
          session: (d.session as TradingSession) || TradingSession.GENERAL,
          lotSize: Number(d.lotSize) || 0,
          entryPrice: typeof d.entryPrice === 'number' ? d.entryPrice : undefined,
          exitPrice: typeof d.exitPrice === 'number' ? d.exitPrice : undefined,
          pips: typeof d.pips === 'number' ? d.pips : undefined,
          grossAmount: Number(d.grossAmount) || 0,
          fee: Number(d.fee) || 0,
          setup: String(d.setup || ''),
          note: String(d.note || ''),
          emotion: String(d.emotion || ''),
          mistakeTag: String(d.mistakeTag || ''),
          chartUrl: String(d.chartUrl || ''),
          checklistRuleIds: sanitizeStringList(d.checklistRuleIds, 10),
        };
      });
      setEntries(
        syncedEntries.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)),
      );

      markUnsyncedLocal(false);
      setCloudSynced(true);
      setLastSyncedAt(new Date());
      setSyncNotice(
        t(
          `Sync ទៅ Google Cloud ជោគជ័យ (${latestAccSnap.size || accounts.length} គណនី, ${syncedEntries.length} កំណត់ត្រា)!`,
          `Synced with Google Cloud (${latestAccSnap.size || accounts.length} accounts, ${syncedEntries.length} entries)!`,
        ),
      );
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
      } catch (loggedErr) {
        const msg = loggedErr instanceof Error ? loggedErr.message : String(loggedErr);
        setAuthError(
          t(
            `Sync មានបញ្ហាបណ្ដោះអាសន្ន: ${msg}`,
            `Sync warning: ${msg}`,
          ),
        );
      }
    } finally {
      setIsManualSyncing(false);
    }
  };

  const handleRestoreBackup = async (
    payload: JournalBackupPayload,
    mode: 'MERGE' | 'REPLACE',
  ) => {
    if (mode === 'REPLACE') {
      const nextAccounts =
        payload.accounts.length > 0 ? payload.accounts : createStarterAccounts();
      const validActiveId = nextAccounts.some((a) => a.id === payload.prefs.activeAccountId)
        ? payload.prefs.activeAccountId
        : nextAccounts[0].id;
      const nextPrefs: StoredPrefs = {
        currencyMode: payload.prefs.currencyMode,
        khrRate: payload.prefs.khrRate,
        activeAccountId: validActiveId,
      };
      const nextAccSet = new Set(nextAccounts.map((a) => a.id));
      const nextEntries = payload.entries.map((e) => ({
        ...e,
        accountId: nextAccSet.has(e.accountId) ? e.accountId : validActiveId,
      }));

      const prevEntries = entries;
      const prevAccounts = accounts;
      setAccounts(nextAccounts);
      setEntries(nextEntries);
      setPrefs(nextPrefs);
      if (payload.maxTradesPerDay) setMaxTradesPerDay(payload.maxTradesPerDay);
      if (typeof payload.autoLockMinutes === 'number') setAutoLockMinutes(payload.autoLockMinutes);
      if (Array.isArray(payload.preTradeDraftIds)) setPreTradeDraftIds(payload.preTradeDraftIds);

      if (!user) {
        markUnsyncedLocal(true);
        return;
      }

      try {
        for (let i = 0; i < prevEntries.length; i += 400) {
          const delBatch = writeBatch(db);
          for (const e of prevEntries.slice(i, i + 400)) {
            delBatch.delete(doc(db, 'users', user.uid, 'entries', e.id));
          }
          await delBatch.commit();
        }
        for (let i = 0; i < prevAccounts.length; i += 400) {
          const delAccBatch = writeBatch(db);
          for (const a of prevAccounts.slice(i, i + 400)) {
            delAccBatch.delete(doc(db, 'users', user.uid, 'accounts', a.id));
          }
          await delAccBatch.commit();
        }
        const ops: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [
          ...nextAccounts.map((acc) => ({
            ref: doc(db, 'users', user.uid, 'accounts', acc.id),
            data: toAccountCreatePayload(acc, user.uid),
          })),
          ...nextEntries.map((ent) => ({
            ref: doc(db, 'users', user.uid, 'entries', ent.id),
            data: toEntryCreatePayload(ent, user.uid),
          })),
        ];
        for (let i = 0; i < ops.length; i += 400) {
          const batch = writeBatch(db);
          for (const op of ops.slice(i, i + 400)) {
            batch.set(op.ref, op.data);
          }
          await batch.commit();
        }
        await syncPrefsToCloud(nextPrefs);
        markUnsyncedLocal(false);
        setLastSyncedAt(new Date());
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      }
      return;
    }

    // MERGE mode: preserve existing accounts & entries and add missing ones
    const existingAccMap = new Map(accounts.map((a) => [a.id, a]));
    const addedAccounts: TradingAccount[] = [];
    for (const acc of payload.accounts) {
      if (!existingAccMap.has(acc.id)) {
        addedAccounts.push(acc);
        existingAccMap.set(acc.id, acc);
      }
    }
    const mergedAccounts = [...accounts, ...addedAccounts];
    const fallbackAccId = mergedAccounts[0]?.id || activeAccountId;

    const existingEntryIds = new Set(entries.map((e) => e.id));
    const addedEntries: TradingEntry[] = [];
    for (const ent of payload.entries) {
      if (!existingEntryIds.has(ent.id)) {
        addedEntries.push({
          ...ent,
          accountId: existingAccMap.has(ent.accountId) ? ent.accountId : fallbackAccId,
        });
        existingEntryIds.add(ent.id);
      }
    }
    const mergedEntries = [...addedEntries, ...entries].sort((a, b) =>
      b.date.localeCompare(a.date),
    );

    setAccounts(mergedAccounts);
    setEntries(mergedEntries);

    if (!user) {
      markUnsyncedLocal(true);
      return;
    }

    try {
      const ops: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [
        ...addedAccounts.map((acc) => ({
          ref: doc(db, 'users', user.uid, 'accounts', acc.id),
          data: toAccountCreatePayload(acc, user.uid),
        })),
        ...addedEntries.map((ent) => ({
          ref: doc(db, 'users', user.uid, 'entries', ent.id),
          data: toEntryCreatePayload(ent, user.uid),
        })),
      ];
      for (let i = 0; i < ops.length; i += 400) {
        const batch = writeBatch(db);
        for (const op of ops.slice(i, i + 400)) {
          batch.set(op.ref, op.data);
        }
        await batch.commit();
      }
      markUnsyncedLocal(false);
      setLastSyncedAt(new Date());
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthErrorCode(null);
    setSyncNotice(null);
    setIsAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || null;
      setAuthErrorCode(code);
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthError(
          t(
            `Domain (${host}) មិនទាន់បានអនុញ្ញាតក្នុង Firebase នៅឡើយទេ។ សូមបន្ថែម Domain នេះទៅក្នុង Firebase Authorized domains (តាមជំហានខាងក្រោម) ឬប្រើ QR ផ្ទេរទិន្នន័យភ្លាមៗ!`,
            `Domain (${host}) is not authorized in Firebase yet. Add it to Firebase Authorized domains below, or use the instant QR transfer.`,
          ),
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          t(
            'Browser បានបិទផ្ទាំង Popup សូមអនុញ្ញាត Popup (ឬបើកក្នុង Chrome/Safari) រួចចុចភ្ជាប់ Gmail ម្ដងទៀត។',
            'Popup was blocked by browser. Please allow popups and try Gmail Sign-In again.',
          ),
        );
      } else if (code === 'auth/popup-closed-by-user') {
        setAuthError(
          t(
            'អ្នកបានបិទផ្ទាំងជ្រើសរើស Gmail មុនពេលភ្ជាប់រួចរាល់។ សូមចុចម្ដងទៀតដើម្បីភ្ជាប់ Auto-Sync។',
            'Sign-in popup was closed before completing. Please try again.',
          ),
        );
      } else {
        setAuthError(
          err instanceof Error ? err.message : 'មិនអាចភ្ជាប់គណនី Google បានទេ សូមសាកល្បងម្តងទៀត។',
        );
      }
      if (user) {
        setIsCloudSyncModalOpen(true);
      }
    } finally {
      setIsAuthBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setAuthError(null);
    setSyncNotice(null);
    setSessionUnlocked(false);
    setIsPasswordUnlocked(false);
    setForceResetPassword(false);
    setPasswordInput('');
    setConfirmPasswordInput('');
    setPasswordError(null);
    try {
      await signOut(auth);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'មានបញ្ហាក្នុងការចាកចេញ។');
    }
  };

  const handleSetAppPassword = async (newPassword: string) => {
    if (!user) return;
    const salt = createPasswordSalt();
    const hash = await hashPassword(newPassword, salt);
    const creds: LockCredentials = { hash, salt };
    const prefRef = doc(db, 'users', user.uid, 'preferences', 'main');
    try {
      if (!hasCloudPrefsRef.current) {
        await setDoc(prefRef, {
          ownerId: user.uid,
          currencyMode: prefsRef.current.currencyMode,
          khrRate: Math.min(100000, Math.max(100, Number(prefsRef.current.khrRate) || 4100)),
          activeAccountId: sanitizeId(prefsRef.current.activeAccountId, 'acc'),
          maxTradesPerDay: Math.min(50, Math.max(1, Math.round(maxTradesPerDayRef.current || 3))),
          autoLockMinutes: Math.min(120, Math.max(0, Math.round(autoLockMinutesRef.current ?? 5))),
          preTradeDraftIds: sanitizeStringList(preTradeDraftIdsRef.current, 10),
          lockPasswordHash: hash,
          lockPasswordSalt: salt,
          updatedAt: serverTimestamp(),
        });
        hasCloudPrefsRef.current = true;
      } else {
        await updateDoc(prefRef, {
          lockPasswordHash: hash,
          lockPasswordSalt: salt,
          updatedAt: serverTimestamp(),
        });
      }
      setLockCreds(creds);
      saveLocalLockMeta(creds);
      setSessionUnlocked(true);
      setIsPasswordUnlocked(true);
      setForceResetPassword(false);
      setPasswordInput('');
      setConfirmPasswordInput('');
      setPasswordError(null);
      setLastSyncedAt(new Date());
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/preferences/main`);
    }
  };

  const handleRemoveAppPassword = async () => {
    if (!user) return;
    const prefRef = doc(db, 'users', user.uid, 'preferences', 'main');
    try {
      if (hasCloudPrefsRef.current) {
        await updateDoc(prefRef, {
          lockPasswordHash: '',
          lockPasswordSalt: '',
          updatedAt: serverTimestamp(),
        });
      }
      setLockCreds(null);
      saveLocalLockMeta(null);
      setSessionUnlocked(true);
      setIsPasswordUnlocked(true);
      setForceResetPassword(false);
      setPasswordInput('');
      setPasswordError(null);
      setLastSyncedAt(new Date());
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/preferences/main`);
    }
  };

  const handleLockAppNow = useCallback(() => {
    setSessionUnlocked(false);
    setIsPasswordUnlocked(false);
    setForceResetPassword(false);
    setPasswordInput('');
    setConfirmPasswordInput('');
    setPasswordError(null);
  }, []);

  // Auto-Lock Inactivity & Sleep/Visibility Timer
  useEffect(() => {
    const ownerSignedIn = Boolean(
      user && user.emailVerified && (user.email || '').trim().toLowerCase() === OWNER_EMAIL,
    );
    if (!ownerSignedIn || !lockCreds || !isPasswordUnlocked || autoLockMinutes <= 0) {
      return;
    }

    const timeoutMs = autoLockMinutes * 60_000;
    let lastActivityAt = Date.now();
    let lastRecorded = lastActivityAt;

    const checkIdleAndLock = (): boolean => {
      if (Date.now() - lastActivityAt >= timeoutMs) {
        handleLockAppNow();
        return true;
      }
      return false;
    };

    const onActivity = () => {
      if (checkIdleAndLock()) return;
      const ts = Date.now();
      if (ts - lastRecorded > 2000) {
        lastRecorded = ts;
        lastActivityAt = ts;
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (!checkIdleAndLock()) {
          lastActivityAt = Date.now();
          lastRecorded = lastActivityAt;
        }
      }
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'mousemove',
      'scroll',
      'touchstart',
    ];
    for (const ev of events) {
      window.addEventListener(ev, onActivity, { passive: true });
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    const intervalId = window.setInterval(() => {
      void checkIdleAndLock();
    }, 10_000);

    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, onActivity);
      }
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [user, lockCreds, isPasswordUnlocked, autoLockMinutes, handleLockAppNow]);

  const handleUnlockWithPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lockCreds) return;
    setPasswordError(null);
    setIsPasswordBusy(true);
    try {
      const ok = await verifyPassword(passwordInput.trim(), lockCreds.salt, lockCreds.hash);
      if (!ok) {
        setPasswordError(
          t('ពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ សូមសាកល្បងម្ដងទៀត!', 'Incorrect password. Please try again.'),
        );
        return;
      }
      setSessionUnlocked(true);
      setIsPasswordUnlocked(true);
      setPasswordInput('');
    } finally {
      setIsPasswordBusy(false);
    }
  };

  const handleCreatePasswordOnLockScreen = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    const trimmed = passwordInput.trim();
    if (trimmed.length < 4) {
      setPasswordError(
        t('ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៤ តួ ឬ ៤ ខ្ទង់។', 'Password must be at least 4 characters.'),
      );
      return;
    }
    if (trimmed !== confirmPasswordInput.trim()) {
      setPasswordError(
        t('ពាក្យសម្ងាត់ទាំងពីរមិនដូចគ្នាទេ។', 'Passwords do not match.'),
      );
      return;
    }
    setIsPasswordBusy(true);
    try {
      await handleSetAppPassword(trimmed);
    } catch (err) {
      setPasswordError(
        err instanceof Error ? err.message : t('មិនអាចរក្សាទុកពាក្យសម្ងាត់បានទេ។', 'Failed to save password.'),
      );
    } finally {
      setIsPasswordBusy(false);
    }
  };

  const handleResetPasswordViaGmail = async () => {
    setPasswordError(null);
    setIsAuthBusy(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const email = (result.user.email || '').trim().toLowerCase();
      if (result.user.emailVerified && email === OWNER_EMAIL) {
        setForceResetPassword(true);
        setPasswordInput('');
        setConfirmPasswordInput('');
      }
    } catch (err) {
      const code = (err as { code?: string })?.code;
      setPasswordError(
        code === 'auth/popup-blocked'
          ? t('Browser បានបិទផ្ទាំង Popup សូមអនុញ្ញាត Popup រួចសាកល្បងម្ដងទៀត។', 'Popup blocked. Allow popups and try again.')
          : t('មិនអាចផ្ទៀងផ្ទាត់ Gmail បានទេ។', 'Could not verify Gmail.'),
      );
    } finally {
      setIsAuthBusy(false);
    }
  };

  const navItems = [
    {
      id: DashboardTab.OVERVIEW,
      label: t('ទិដ្ឋភាពទូទៅ', 'Overview'),
      title: t('ទិដ្ឋភាពទូទៅ', 'Overview'),
      activeClass: 'border-indigo-500 bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-sm',
      idleClass: 'border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:border-indigo-400 hover:bg-indigo-100/80',
    },
    {
      id: DashboardTab.PRE_TRADE_CHECKLIST,
      label: t('Pre-Trade Checklist', 'Pre-Trade Checklist'),
      title: t('Pre-Trade Checklist (វិន័យមុនចូល Order)', 'Pre-Trade Checklist (Discipline Rules)'),
      activeClass: 'border-teal-500 bg-gradient-to-r from-teal-600 to-cyan-600 text-white shadow-sm',
      idleClass: 'border-teal-200 bg-teal-50/75 text-teal-800 hover:border-teal-400 hover:bg-teal-100/80',
    },
    {
      id: DashboardTab.EXCEL,
      label: t('តារាង Excel', 'Excel Sheet'),
      title: t('តារាង Excel', 'Excel Sheet'),
      activeClass: 'border-emerald-500 bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-sm',
      idleClass: 'border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:border-emerald-400 hover:bg-emerald-100/80',
    },
    {
      id: DashboardTab.CALENDAR,
      label: t('ប្រតិទិន P&L', 'P&L Calendar'),
      title: t('ប្រតិទិន P&L', 'P&L Calendar'),
      activeClass: 'border-violet-500 bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-sm',
      idleClass: 'border-violet-200 bg-violet-50/70 text-violet-700 hover:border-violet-400 hover:bg-violet-100/80',
    },
    {
      id: DashboardTab.TARGETS,
      label: t('គោលដៅស្វ័យប្រវត្តិ', 'Auto Targets'),
      title: t('គោលដៅស្វ័យប្រវត្តិ', 'Auto Targets'),
      activeClass: 'border-amber-500 bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-sm',
      idleClass: 'border-amber-200 bg-amber-50/80 text-amber-800 hover:border-amber-400 hover:bg-amber-100/80',
    },
    {
      id: DashboardTab.TOOLS,
      label: t('គណនា & មុខងារ', 'Analytics & Tools'),
      title: t('គណនា & មុខងារ', 'Analytics & Tools'),
      activeClass: 'border-cyan-500 bg-gradient-to-r from-cyan-600 to-sky-600 text-white shadow-sm',
      idleClass: 'border-cyan-200 bg-cyan-50/70 text-cyan-800 hover:border-cyan-400 hover:bg-cyan-100/80',
    },
    {
      id: DashboardTab.LOT_CALCULATOR,
      label: t('គណនា Lot & Risk', 'Lot & Risk Calc'),
      title: t('គណនា Lot & Risk', 'Lot & Risk Calc'),
      activeClass: 'border-rose-500 bg-gradient-to-r from-rose-600 to-pink-600 text-white shadow-sm',
      idleClass: 'border-rose-200 bg-rose-50/70 text-rose-700 hover:border-rose-400 hover:bg-rose-100/80',
    },
  ];

  const isOwnerAuthenticated = Boolean(
    user && user.emailVerified && (user.email || '').trim().toLowerCase() === OWNER_EMAIL,
  );

  if (!authReady || (isOwnerAuthenticated && !prefsLoadedFromCloud && !lockCreds && !isPasswordUnlocked)) {
    return (
      <>
        <div className="min-h-screen flex items-center justify-center bg-slate-950 text-white p-6">
          <div className="max-w-sm w-full rounded-3xl border border-slate-800 bg-slate-900/90 p-8 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-400/30 text-amber-400 flex items-center justify-center">
              <ShieldCheck className="w-7 h-7 animate-pulse" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-extrabold tracking-tight">XAUUSD Pro Journal</h1>
              <p className="text-xs text-slate-400">
                {t('កំពុងផ្ទៀងផ្ទាត់សិទ្ធិ និងសោសុវត្ថិភាព...', 'Verifying owner & security lock...')}
              </p>
            </div>
          </div>
        </div>
        <OfflineIndicator />
      </>
    );
  }

  const needsPasswordSetup = isOwnerAuthenticated && (forceResetPassword || (!lockCreds && prefsLoadedFromCloud && !isPasswordUnlocked));
  const needsPasswordUnlock = isOwnerAuthenticated && Boolean(lockCreds) && !isPasswordUnlocked && !forceResetPassword;

  if (!isOwnerAuthenticated || needsPasswordSetup || needsPasswordUnlock) {
    return (
      <>
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white p-4">
          <div className="max-w-md w-full rounded-3xl border border-slate-800 bg-slate-900/95 backdrop-blur-md p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-300 text-xs font-bold">
                <Lock className="w-3.5 h-3.5" />
                {t('ការពារ ២ ជាន់ (Gmail + Password)', '2-Layer Security')}
              </span>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-slate-700 bg-slate-800/80 text-xs">
                <button
                  type="button"
                  onClick={() => setLang('km')}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                    lang === 'km' ? 'bg-teal-600 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  ខ្មែរ
                </button>
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                    lang === 'en' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  EN
                </button>
              </div>
            </div>

            {/* 2-Step Visual Indicator */}
            <div className="grid grid-cols-2 gap-2 text-[11px] font-semibold">
              <div
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border ${
                  isOwnerAuthenticated
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                }`}
              >
                {isOwnerAuthenticated ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <LogIn className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{t('១. ផ្ទៀងផ្ទាត់ Gmail', '1. Verify Gmail')}</span>
              </div>
              <div
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border ${
                  isOwnerAuthenticated
                    ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                    : 'border-slate-700 bg-slate-800/60 text-slate-400'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span>{t('២. ពាក្យសម្ងាត់ (Password)', '2. App Password')}</span>
              </div>
            </div>

            <div className="text-center space-y-2">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-amber-500 via-orange-500 to-rose-500 text-white flex items-center justify-center shadow-lg shadow-amber-500/20">
                {isOwnerAuthenticated ? <KeyRound className="w-7 h-7" /> : <Lock className="w-7 h-7" />}
              </div>
              <h1 className="text-xl font-extrabold tracking-tight text-white">
                XAUUSD Pro Journal
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {!isOwnerAuthenticated
                  ? t(
                      'ជំហានទី ១៖ សូមផ្ទៀងផ្ទាត់គណនី Gmail ម្ចាស់កម្មវិធីដើម្បីចូលប្រើ និង Auto-Sync។',
                      'Step 1: Verify your owner Gmail account to unlock and auto-sync.',
                    )
                  : needsPasswordSetup
                    ? t(
                        'ជំហានទី ២៖ បង្កើតពាក្យសម្ងាត់ផ្ទាល់ខ្លួន (Password) ដើម្បីការពារបន្ថែមទាំងលើកុំព្យូទ័រ និងទូរស័ព្ទ។',
                        'Step 2: Create a personal App Password for 2-layer protection on PC & Phone.',
                      )
                    : t(
                        'Gmail បានផ្ទៀងផ្ទាត់រួចរាល់! សូមបញ្ចូលពាក្យសម្ងាត់ (Password) ដើម្បីដោះសោ។',
                        'Gmail verified! Enter your App Password to unlock.',
                      )}
              </p>
            </div>

            {(authError || passwordError) && (
              <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-400/40 text-xs text-rose-200 flex items-start gap-2.5 leading-relaxed">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{passwordError || authError}</span>
              </div>
            )}

            {!isOwnerAuthenticated ? (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isAuthBusy}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-white font-bold text-sm shadow-lg shadow-amber-500/20 hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                {isAuthBusy
                  ? t('កំពុងផ្ទៀងផ្ទាត់ Gmail...', 'Verifying Gmail...')
                  : t('ផ្ទៀងផ្ទាត់ Gmail ម្ចាស់កម្មវិធី', 'Verify Owner Gmail')}
              </button>
            ) : needsPasswordSetup ? (
              <form onSubmit={(e) => void handleCreatePasswordOnLockScreen(e)} className="space-y-3">
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    autoFocus
                    placeholder={t('បង្កើតពាក្យសម្ងាត់ (យ៉ាងតិច 4 ខ្ទង់/តួ)', 'Create password (min 4 chars)')}
                    className="w-full px-4 py-3 pr-11 rounded-2xl border border-slate-700 bg-slate-800/80 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={t('បង្ហាញ/លាក់ពាក្យសម្ងាត់', 'Toggle password visibility')}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPasswordInput}
                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                  placeholder={t('បញ្ជាក់ពាក្យសម្ងាត់ម្ដងទៀត', 'Confirm password')}
                  className="w-full px-4 py-3 rounded-2xl border border-slate-700 bg-slate-800/80 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
                <button
                  type="submit"
                  disabled={isPasswordBusy}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-white font-bold text-sm shadow-lg shadow-amber-500/20 hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-60"
                >
                  <KeyRound className="w-4 h-4" />
                  {t('រក្សាទុក Password និងចូលកម្មវិធី', 'Save Password & Enter')}
                </button>
                <div className="flex items-center justify-between pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setSessionUnlocked(true);
                      setIsPasswordUnlocked(true);
                      setForceResetPassword(false);
                    }}
                    className="text-slate-400 hover:text-slate-200 underline cursor-pointer"
                  >
                    {t('ចូលប្រើដោយ Gmail សិន', 'Skip for now (Gmail only)')}
                  </button>
                  <button
                    type="button"
                    onClick={handleGoogleSignOut}
                    className="text-slate-400 hover:text-rose-300 cursor-pointer"
                  >
                    {t('ចាកចេញ Gmail', 'Sign Out')}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={(e) => void handleUnlockWithPassword(e)} className="space-y-3">
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    autoFocus
                    placeholder={t('បញ្ចូលពាក្យសម្ងាត់ (Password)', 'Enter your App Password')}
                    className="w-full px-4 py-3 pr-11 rounded-2xl border border-slate-700 bg-slate-800/80 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={t('បង្ហាញ/លាក់ពាក្យសម្ងាត់', 'Toggle password visibility')}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={isPasswordBusy}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-white font-bold text-sm shadow-lg shadow-amber-500/20 hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-60"
                >
                  <Lock className="w-4 h-4" />
                  {t('ដោះសោចូលកម្មវិធី', 'Unlock with Password')}
                </button>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    disabled={isAuthBusy}
                    onClick={() => void handleResetPasswordViaGmail()}
                    className="text-amber-300 hover:text-amber-200 underline cursor-pointer disabled:opacity-60"
                  >
                    {t('ភ្លេច Password? ផ្ទៀងផ្ទាត់ Gmail កំណត់ថ្មី', 'Forgot password? Re-verify Gmail')}
                  </button>
                  <button
                    type="button"
                    onClick={handleGoogleSignOut}
                    className="text-slate-400 hover:text-rose-300 cursor-pointer"
                  >
                    {t('ចាកចេញ Gmail', 'Sign Out')}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
        <OfflineIndicator />
      </>
    );
  }

  return (
    <>
      <div className="min-h-screen flex flex-col bg-[#f4f7fb] text-slate-900 no-print">
        {/* 3-Zone Top Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/90">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2.5 xl:gap-4">
            {/* Zone 1: Brand Wordmark */}
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab(DashboardTab.OVERVIEW);
              }}
              className="px-3 py-1.5 rounded-xl border border-amber-400 bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-white shadow-sm hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
            >
              <span className="text-sm sm:text-base font-extrabold tracking-tight">
                XAUUSD Pro Journal
              </span>
            </a>

            {/* Zone 2: Primary Navigation Links */}
            <nav className="hidden lg:flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    title={item.title}
                    onClick={() => setActiveTab(item.id)}
                    className={`px-2.5 xl:px-3 py-1.5 rounded-xl border text-xs xl:text-[13px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      active ? item.activeClass : item.idleClass
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: Single Primary Action */}
            <div className="shrink-0">
              <button
                onClick={() => handleOpenAddModal()}
                className={`inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-xl border text-white text-xs sm:text-sm font-semibold shadow-sm hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 cursor-pointer ${
                  todayTradeCount >= maxTradesPerDay
                    ? 'border-rose-500 bg-gradient-to-r from-rose-600 to-amber-600'
                    : 'border-indigo-500 bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600'
                }`}
              >
                <Plus className="w-4 h-4" />
                {t('កត់ត្រា Trade', 'Log Trade')}
                {todayTradeCount > 0 && (
                  <span className="ml-0.5 font-mono text-[11px] bg-white/20 px-1.5 py-0.5 rounded-md">
                    {todayTradeCount}/{maxTradesPerDay}
                  </span>
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Mobile Nav Strip */}
        <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-2 overflow-x-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                  active ? item.activeClass : item.idleClass
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Workspace Toolbar */}
        <div className="max-w-[1400px] w-full mx-auto px-4 sm:px-6 pt-5 pb-2 space-y-2.5">
          <div className="bg-white rounded-2xl border border-slate-200/90 px-4 py-3 flex flex-col gap-3 shadow-xs">
            {/* Row 1: Account Switcher, Currency & Cloud Sync */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-1.5 text-xs">
                  <Briefcase className="w-4 h-4 text-indigo-600 shrink-0" />
                  <select
                    value={activeAccountId}
                    onChange={(e) => handleUpdatePrefs({ activeAccountId: e.target.value })}
                    aria-label="ជ្រើសរើសគណនី Trading"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} (${acc.startingCapital.toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={() => setIsAccountModalOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t('គ្រប់គ្រងគណនី', 'Accounts')}
                </button>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                  {[
                    { id: CurrencyDisplayMode.USD, label: 'USD' },
                    { id: CurrencyDisplayMode.BOTH, label: t('USD+រៀល', 'USD+KHR') },
                    { id: CurrencyDisplayMode.KHR, label: t('រៀល', 'KHR') },
                  ].map((cm) => (
                    <button
                      key={cm.id}
                      onClick={() => handleUpdatePrefs({ currencyMode: cm.id })}
                      className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        prefs.currencyMode === cm.id
                          ? 'bg-white text-indigo-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {cm.label}
                    </button>
                  ))}
                </div>

                <div className="inline-flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500 font-medium whitespace-nowrap">1$ =</span>
                  <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2 py-1">
                    <NumberInput
                      min={100}
                      max={100000}
                      step={10}
                      value={currency.khrRate}
                      onChange={(val) => handleUpdatePrefs({ khrRate: val })}
                      ariaLabel={t('អត្រាប្តូរប្រាក់រៀល', 'KHR exchange rate')}
                      className="w-16 bg-transparent font-mono tabular-nums font-bold text-slate-800 focus:outline-none text-right"
                    />
                    <span className="text-slate-500 ml-1">៛</span>
                  </div>
                </div>
              </div>

              {/* Language Switcher, Live Date & Time + Google Cloud Auth Controls */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Language Switcher: ខ្មែរ / EN */}
                <div
                  role="group"
                  aria-label={t('ប្តូរភាសា', 'Change Language')}
                  className="inline-flex items-center gap-1 p-1 rounded-xl border border-teal-300 bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 shadow-xs text-xs shrink-0"
                >
                  <Languages className="w-3.5 h-3.5 text-teal-600 ml-1 mr-0.5 shrink-0" />
                  <button
                    type="button"
                    onClick={() => setLang('km')}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      lang === 'km'
                        ? 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white shadow-xs'
                        : 'text-teal-800 hover:bg-white/80'
                    }`}
                  >
                    ខ្មែរ
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap ${
                      lang === 'en'
                        ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-xs'
                        : 'text-indigo-800 hover:bg-white/80'
                    }`}
                  >
                    EN
                  </button>
                </div>

                <div
                  aria-label={t('កាលបរិច្ឆេទ និងម៉ោងបច្ចុប្បន្ន', 'Current Date and Time')}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-sky-300 bg-gradient-to-r from-sky-50 via-indigo-50 to-fuchsia-50 text-xs shadow-xs whitespace-nowrap shrink-0"
                >
                  <span className="inline-flex items-center gap-1 font-semibold text-indigo-700">
                    <CalendarDays className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                    {lang === 'en'
                      ? EN_WEEKDAYS_SHORT[now.getDay()]
                      : KHMER_WEEKDAYS_SHORT[now.getDay()]}{' '}
                    {formatKhmerDate(toISODate(now), lang)}
                  </span>
                  <span className="text-slate-300">|</span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums font-bold text-fuchsia-700">
                    <Clock className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                    {now.toLocaleTimeString('en-US', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                      hour12: true,
                    })}
                  </span>
                </div>

                <PWAInstallButton />

                {user ? (
                  <div className="inline-flex items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setIsCloudSyncModalOpen(true)}
                      title={t('ស្កេន QR ភ្ជាប់ទូរស័ព្ទ & មើល Auto-Sync', 'Phone QR & Auto-Sync Status')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 font-semibold cursor-pointer transition-colors"
                    >
                      <Cloud className="w-3.5 h-3.5" />
                      {cloudSynced ? t('Auto-Sync សកម្ម', 'Auto-Synced') : t('កំពុង Sync...', 'Syncing...')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCloudSyncModalOpen(true)}
                      title={t('បង្ហាញ QR Code ភ្ជាប់ទូរស័ព្ទ', 'Show Phone Connect QR Code')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-50 border border-teal-200 hover:bg-teal-100 text-teal-700 font-semibold cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{t('QR ទូរស័ព្ទ', 'Phone QR')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleManualSyncNow()}
                      disabled={isManualSyncing}
                      title={t('Sync ទិន្នន័យឥឡូវនេះ', 'Sync Now')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200 hover:bg-emerald-50 text-emerald-700 font-semibold cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isManualSyncing ? 'animate-spin' : ''}`} />
                      <span className="hidden sm:inline">{t('Sync', 'Sync')}</span>
                    </button>
                    <span className="text-slate-700 font-medium hidden xl:inline">
                      {user.email || user.displayName}
                    </span>
                    <button
                      type="button"
                      onClick={() => (lockCreds ? handleLockAppNow() : setIsCloudSyncModalOpen(true))}
                      title={
                        lockCreds
                          ? t('ចាក់សោអេក្រង់ភ្លាមៗ (Password)', 'Lock Screen Now')
                          : t('កំណត់ពាក្យសម្ងាត់ការពារ ២ ជាន់', 'Set App Password')
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">
                        {lockCreds ? t('ចាក់សោ', 'Lock') : t('ដាក់ Password', 'Set Password')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleGoogleSignOut}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      {t('ចាកចេញ', 'Sign Out')}
                    </button>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsCloudSyncModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-teal-600 to-emerald-600 text-white hover:opacity-95 text-xs font-semibold shadow-xs transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      {t('ភ្ជាប់ទូរស័ព្ទ / Sync', 'Connect Phone / Sync')}
                    </button>
                    <button
                      type="button"
                      onClick={handleGoogleSignIn}
                      disabled={!authReady || isAuthBusy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      {isAuthBusy
                        ? t('កំពុងភ្ជាប់...', 'Connecting...')
                        : t('ភ្ជាប់ Gmail', 'Connect Gmail')}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Row 2: Time Filters, Starting Capital, Export & PDF Report */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    {
                      id: TimeFilter.TODAY,
                      label: t('ថ្ងៃនេះ', 'Today'),
                      activeClass:
                        'border-amber-500 bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm',
                      idleClass:
                        'border-amber-200 bg-amber-50/80 text-amber-800 hover:border-amber-400 hover:bg-amber-100/80',
                    },
                    {
                      id: TimeFilter.THIS_MONTH,
                      label: t('ខែនេះ', 'This Month'),
                      activeClass:
                        'border-indigo-500 bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-sm',
                      idleClass:
                        'border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:border-indigo-400 hover:bg-indigo-100/80',
                    },
                    {
                      id: TimeFilter.THIS_YEAR,
                      label: t('ឆ្នាំនេះ', 'This Year'),
                      activeClass:
                        'border-emerald-500 bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-sm',
                      idleClass:
                        'border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:border-emerald-400 hover:bg-emerald-100/80',
                    },
                    {
                      id: TimeFilter.ALL,
                      label: t('ទាំងអស់', 'All Time'),
                      activeClass:
                        'border-violet-500 bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-sm',
                      idleClass:
                        'border-violet-200 bg-violet-50/70 text-violet-700 hover:border-violet-400 hover:bg-violet-100/80',
                    },
                  ].map((tf) => {
                    const active = timeFilter === tf.id;
                    return (
                      <button
                        key={tf.id}
                        onClick={() => setTimeFilter(tf.id)}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                          active ? tf.activeClass : tf.idleClass
                        }`}
                      >
                        {tf.label}
                      </button>
                    );
                  })}
                </div>

                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl border border-fuchsia-300 bg-gradient-to-r from-indigo-50 via-violet-50 to-fuchsia-50 shadow-xs focus-within:ring-2 focus-within:ring-violet-500/30 focus-within:border-violet-500 text-xs">
                  <span className="font-bold bg-gradient-to-r from-indigo-700 to-fuchsia-700 bg-clip-text text-transparent whitespace-nowrap">
                    {t('ដើមទុនគោល:', 'Starting Capital:')}
                  </span>
                  <div className="inline-flex items-center rounded-lg border border-violet-200 bg-white px-2 py-0.5">
                    <span className="text-violet-600 font-mono font-bold mr-1">$</span>
                    <NumberInput
                      min={1}
                      step="any"
                      value={targets.startingCapital}
                      onChange={(val) => handleUpdateTargets({ startingCapital: val })}
                      ariaLabel={t('ដើមទុនចាប់ផ្តើម', 'Starting Capital')}
                      className="w-24 bg-transparent font-mono tabular-nums font-bold text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setIsPrintModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {t('របាយការណ៍ PDF', 'PDF Report')}
                </button>

                <button
                  onClick={() =>
                    exportToExcelWorkbook(
                      accountEntries,
                      targets,
                      allStats,
                      activeAccount?.name || 'XAUUSD Account',
                      currency.khrRate,
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t('ទាញយក Excel (.xlsx)', 'Export Excel (.xlsx)')}
                </button>

                <button
                  onClick={handleResetDemo}
                  title={t('បញ្ចូលទិន្នន័យគំរូឡើងវិញ', 'Reload starter demo data')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t('ទិន្នន័យគំរូ', 'Demo Data')}
                </button>

                <button
                  onClick={handleClearAll}
                  title={t('សម្អាតកំណត់ត្រាក្នុងគណនីនេះ', 'Clear all entries in this account')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash className="w-3.5 h-3.5" />
                  {t('សម្អាត', 'Clear')}
                </button>
              </div>
            </div>
          </div>

          {authError && (
            <div className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
              {authError}
            </div>
          )}
        </div>

        {/* Main Content */}
        <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-4">
          {activeTab === DashboardTab.OVERVIEW && (
            <OverviewDashboard
              filteredEntries={filteredEntries}
              allEntries={accountEntries}
              periodStats={periodStats}
              dailyAggs={dailyAggs}
              todayPnL={todayPnL}
              monthPnL={monthPnL}
              yearPnL={yearPnL}
              targets={targets}
              currency={currency}
              onNavigate={setActiveTab}
              onAddEntry={() => handleOpenAddModal()}
              onEditEntry={handleOpenEditModal}
              onDeleteEntry={handleDeleteEntry}
            />
          )}

          {activeTab === DashboardTab.PRE_TRADE_CHECKLIST && (
            <PreTradeChecklistView
              todayTradeCount={todayTradeCount}
              maxTradesPerDay={maxTradesPerDay}
              todayPnL={todayPnL}
              startingCapital={targets.startingCapital}
              maxDailyLossPercent={targets.maxDailyLossPercent}
              currency={currency}
              checkedIds={preTradeDraftIds}
              onChangeCheckedIds={handleUpdatePreTradeDraftIds}
              onLogTrade={() => handleOpenAddModal()}
              onOpenLotCalculator={() => setActiveTab(DashboardTab.LOT_CALCULATOR)}
              onUpdateMaxDailyLossPercent={(pct) =>
                handleUpdateTargets({ maxDailyLossPercent: pct })
              }
              onChangeMaxTradesPerDay={handleUpdateMaxTradesPerDay}
            />
          )}

          {activeTab === DashboardTab.EXCEL && (
            <ExcelSheetView
              entries={filteredEntries}
              allEntries={accountEntries}
              targets={targets}
              stats={allStats}
              currency={currency}
              accountName={activeAccount?.name || 'XAUUSD Account'}
              activeAccountId={activeAccountId}
              onUpdateEntry={handleUpdateEntry}
              onEditEntry={handleOpenEditModal}
              onDeleteEntry={handleDeleteEntry}
              onDeleteEntriesBatch={handleDeleteEntriesBatch}
              onQuickAddRow={handleQuickAddExcelRow}
              onImportEntries={handleImportEntries}
              onOpenMt5AutoSync={() => setIsMt5AutoSyncOpen(true)}
              mt5AutoSyncPendingCount={mt5PendingTrades.length}
              mt5AutoSyncConnected={mt5SyncStatus.sseConnected}
            />
          )}

          {activeTab === DashboardTab.CALENDAR && (
            <CalendarHeatmapView
              entries={accountEntries}
              dailyAggs={allDailyAggs}
              startingCapital={targets.startingCapital}
              currency={currency}
              maxTradesPerDay={maxTradesPerDay}
              onChangeMaxTradesPerDay={handleUpdateMaxTradesPerDay}
              onAddEntryForDate={(date) => handleOpenAddModal(date)}
              onEditEntry={handleOpenEditModal}
              onDeleteEntry={handleDeleteEntry}
            />
          )}

          {activeTab === DashboardTab.TARGETS && (
            <AutoTargetEngine
              targets={targets}
              currency={currency}
              todayPnL={todayPnL}
              monthPnL={monthPnL}
              yearPnL={yearPnL}
              onUpdateTargets={handleUpdateTargets}
            />
          )}

          {activeTab === DashboardTab.TOOLS && (
            <ExtrasAndCalculator
              entries={accountEntries}
              stats={allStats}
              currentEquity={allStats.currentEquity}
              currency={currency}
              onOpenLotCalculator={() => setActiveTab(DashboardTab.LOT_CALCULATOR)}
            />
          )}

          {activeTab === DashboardTab.LOT_CALCULATOR && (
            <LotCalculatorView
              currentEquity={allStats.currentEquity}
              startingCapital={targets.startingCapital}
              maxDailyLossPercent={targets.maxDailyLossPercent}
            />
          )}
        </main>

        {/* Clean Quiet Footer */}
        <footer className="max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-5 text-xs text-slate-400 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 mt-6">
          <span>
            {t(
              'XAUUSD Pro Journal · កត់ត្រាចំណូល ចំណាយ និងគោលដៅជួញដូរប្រចាំថ្ងៃ',
              'XAUUSD Pro Journal · Daily Trading Income, Expense & Profit Target Tracker',
            )}
          </span>
          <span>
            {user
              ? t(
                  `ទិន្នន័យ Sync ដោយស្វ័យប្រវត្តិតាម Gmail (${user.email || ''}) · អាចទាញយកជា Excel ឬ PDF គ្រប់ពេល`,
                  `Auto-synced via Gmail (${user.email || ''}) · Export Excel or PDF anytime`,
                )
              : t(
                  'ទិន្នន័យរក្សាទុក ២ ជាន់ក្នុង Browser · ភ្ជាប់ Gmail ឬប្រើ Sync Link ដើម្បី Sync ឆ្លងឧបករណ៍ដោយឥតគិតថ្លៃ',
                  'Dual-saved locally · Connect Gmail or use Free Sync Link to sync across devices',
                )}
          </span>
        </footer>
      </div>

      <EntryModal
        isOpen={isModalOpen}
        defaultDate={modalDefaultDate}
        editingEntry={editingEntry}
        activeAccountId={activeAccountId}
        accountEntries={accountEntries}
        maxTradesPerDay={maxTradesPerDay}
        startingCapital={targets.startingCapital}
        currency={currency}
        onClose={() => {
          setIsModalOpen(false);
          setEditingEntry(null);
        }}
        onSave={handleSaveModalEntry}
      />

      <AccountModal
        isOpen={isAccountModalOpen}
        accounts={accounts}
        activeAccountId={activeAccountId}
        currency={currency}
        onClose={() => setIsAccountModalOpen(false)}
        onSelectAccount={(accountId) => handleUpdatePrefs({ activeAccountId: accountId })}
        onCreateAccount={handleCreateAccount}
        onUpdateAccount={handleUpdateAccount}
        onDeleteAccount={handleDeleteAccount}
      />

      {activeAccount && (
        <PrintReportModal
          isOpen={isPrintModalOpen}
          account={activeAccount}
          entries={filteredEntries}
          stats={periodStats}
          timeFilter={timeFilter}
          currency={currency}
          onClose={() => setIsPrintModalOpen(false)}
        />
      )}

      <CloudSyncModal
        isOpen={isCloudSyncModalOpen}
        user={user}
        authReady={authReady}
        isAuthBusy={isAuthBusy}
        cloudSynced={cloudSynced}
        isManualSyncing={isManualSyncing}
        lastSyncedAt={lastSyncedAt}
        syncNotice={syncNotice}
        authError={authError}
        authErrorCode={authErrorCode}
        incomingSyncPayload={incomingSyncPayload}
        accounts={accounts}
        entries={entries}
        prefs={prefs}
        maxTradesPerDay={maxTradesPerDay}
        autoLockMinutes={autoLockMinutes}
        hasAppPassword={Boolean(lockCreds)}
        onClose={() => setIsCloudSyncModalOpen(false)}
        onClearIncomingSync={() => setIncomingSyncPayload(null)}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleSignOut={handleGoogleSignOut}
        onSyncNow={handleManualSyncNow}
        onRestoreBackup={handleRestoreBackup}
        onSetAppPassword={handleSetAppPassword}
        onRemoveAppPassword={handleRemoveAppPassword}
        onChangeAutoLockMinutes={handleUpdateAutoLockMinutes}
        onLockAppNow={handleLockAppNow}
      />

      <MT5AutoSyncModal
        isOpen={isMt5AutoSyncOpen}
        onClose={() => setIsMt5AutoSyncOpen(false)}
        config={mt5AutoSyncConfig}
        onUpdateConfig={handleUpdateMt5AutoSyncConfig}
        syncStatus={mt5SyncStatus}
        pendingTrades={mt5PendingTrades}
        onImportPendingNow={() => void processIncomingMt5Trades(mt5PendingTrades, true)}
        onSendTestTrade={handleSendMt5TestTrade}
        onRefreshStatus={refreshMt5SyncStatus}
        accountName={activeAccount?.name || 'XAUUSD Account'}
      />

      <OfflineIndicator />
    </>
  );
}
