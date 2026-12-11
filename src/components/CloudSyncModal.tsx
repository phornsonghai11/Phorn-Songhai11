import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  Cloud,
  CloudOff,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  Link2,
  Lock,
  LogIn,
  LogOut,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import {
  CurrencyDisplayMode,
  TradingAccount,
  TradingEntry,
} from '../types/trading';
import { useLanguage } from '../contexts/LanguageContext';
import { getTodayISO } from '../utils/tradingMath';
import {
  JournalBackupPayload,
  decodeSyncCode,
  encodeSyncCode,
  normalizeBackupPayload,
} from '../utils/syncBackup';

export type { JournalBackupPayload };

const FIREBASE_AUTH_DOMAINS_URL =
  'https://console.firebase.google.com/project/striped-bastion-515806-e2/authentication/settings';

interface CloudSyncModalProps {
  isOpen: boolean;
  user: User | null;
  authReady: boolean;
  isAuthBusy: boolean;
  cloudSynced: boolean;
  isManualSyncing: boolean;
  lastSyncedAt: Date | null;
  syncNotice: string | null;
  authError: string | null;
  authErrorCode?: string | null;
  incomingSyncPayload: JournalBackupPayload | null;
  accounts: TradingAccount[];
  entries: TradingEntry[];
  prefs: {
    currencyMode: CurrencyDisplayMode;
    khrRate: number;
    activeAccountId: string;
  };
  maxTradesPerDay: number;
  autoLockMinutes: number;
  hasAppPassword: boolean;
  onClose: () => void;
  onClearIncomingSync: () => void;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onSyncNow: () => Promise<void>;
  onRestoreBackup: (payload: JournalBackupPayload, mode: 'MERGE' | 'REPLACE') => Promise<void>;
  onSetAppPassword: (newPassword: string) => Promise<void>;
  onRemoveAppPassword: () => Promise<void>;
  onChangeAutoLockMinutes: (mins: number) => void;
  onLockAppNow: () => void;
}

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({
  isOpen,
  user,
  authReady,
  isAuthBusy,
  cloudSynced,
  isManualSyncing,
  lastSyncedAt,
  syncNotice,
  authError,
  authErrorCode,
  incomingSyncPayload,
  accounts,
  entries,
  prefs,
  maxTradesPerDay,
  autoLockMinutes,
  hasAppPassword,
  onClose,
  onClearIncomingSync,
  onGoogleSignIn,
  onGoogleSignOut,
  onSyncNow,
  onRestoreBackup,
  onSetAppPassword,
  onRemoveAppPassword,
  onChangeAutoLockMinutes,
  onLockAppNow,
}) => {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingBackup, setPendingBackup] = useState<JournalBackupPayload | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [backupSuccess, setBackupSuccess] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  const [pasteCode, setPasteCode] = useState('');
  const [copiedType, setCopiedType] = useState<'CODE' | 'LINK' | 'DOMAIN' | 'APP_URL' | null>(null);
  const [isEncoding, setIsEncoding] = useState(false);

  const [phoneQrMode, setPhoneQrMode] = useState<'AUTO_GMAIL' | 'INSTANT_QR'>('AUTO_GMAIL');
  const [appQrDataUrl, setAppQrDataUrl] = useState<string | null>(null);
  const [dataQrDataUrl, setDataQrDataUrl] = useState<string | null>(null);
  const [dataQrTooLarge, setDataQrTooLarge] = useState(false);

  const [newAppPassword, setNewAppPassword] = useState('');
  const [confirmAppPassword, setConfirmAppPassword] = useState('');
  const [showAppPassword, setShowAppPassword] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  const currentOriginUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://phorn-songhai11-1.onrender.com/';
  const currentHostname =
    typeof window !== 'undefined' ? window.location.hostname : 'phorn-songhai11-1.onrender.com';

  useEffect(() => {
    if (incomingSyncPayload) {
      setPendingBackup(incomingSyncPayload);
      setBackupError(null);
      setBackupSuccess(null);
    }
  }, [incomingSyncPayload]);

  // Generate QR codes when modal opens or mode/data changes
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    void QRCode.toDataURL(currentOriginUrl, {
      width: 192,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setAppQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setAppQrDataUrl(null);
      });

    if (phoneQrMode === 'INSTANT_QR') {
      const payload: JournalBackupPayload = {
        version: 1,
        exportedAt: new Date().toISOString(),
        accounts,
        entries,
        prefs,
        maxTradesPerDay,
      };
      void encodeSyncCode(payload)
        .then(async (code) => {
          const syncUrl = `${currentOriginUrl}#sync=${encodeURIComponent(code)}`;
          if (syncUrl.length > 1400) {
            if (!cancelled) {
              setDataQrDataUrl(null);
              setDataQrTooLarge(true);
            }
            return;
          }
          const qrUrl = await QRCode.toDataURL(syncUrl, {
            width: 210,
            margin: 1,
            errorCorrectionLevel: 'L',
            color: { dark: '#0f172a', light: '#ffffff' },
          });
          if (!cancelled) {
            setDataQrTooLarge(false);
            setDataQrDataUrl(qrUrl);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setDataQrDataUrl(null);
            setDataQrTooLarge(true);
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, phoneQrMode, currentOriginUrl, accounts, entries, prefs, maxTradesPerDay]);

  if (!isOpen) return null;

  const buildCurrentPayload = (): JournalBackupPayload => ({
    version: 1,
    exportedAt: new Date().toISOString(),
    accounts,
    entries,
    prefs,
    maxTradesPerDay,
    autoLockMinutes,
  });

  const handleCopyText = async (
    value: string,
    kind: 'DOMAIN' | 'APP_URL',
    successMessage: string,
  ) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedType(kind);
      setBackupSuccess(successMessage);
      window.setTimeout(() => setCopiedType(null), 2500);
    } catch {
      setBackupError(t('មិនអាចចម្លងបានទេ សូមចម្លងដោយដៃ។', 'Could not copy automatically.'));
    }
  };

  const handleCopySyncLinkOrCode = async (kind: 'CODE' | 'LINK') => {
    setBackupError(null);
    setBackupSuccess(null);
    setIsEncoding(true);
    try {
      const code = await encodeSyncCode(buildCurrentPayload());
      const value =
        kind === 'LINK'
          ? `${window.location.origin}${window.location.pathname}#sync=${encodeURIComponent(code)}`
          : code;
      await navigator.clipboard.writeText(value);
      setCopiedType(kind);
      setBackupSuccess(
        kind === 'LINK'
          ? t(
              'បានចម្លង Sync Link រួចរាល់! ផ្ញើ Link នេះទៅ Telegram/Messenger របស់អ្នក ហើយបើកលើទូរស័ព្ទ ឬកុំព្យូទ័រផ្សេងដើម្បី Sync ភ្លាមៗ។',
              'Sync Link copied! Send it to your Telegram/Messenger and open on another device to sync.',
            )
          : t(
              'បានចម្លង Sync Code រួចរាល់! យកទៅ Paste លើឧបករណ៍ផ្សេងដើម្បី Sync ទិន្នន័យ។',
              'Sync Code copied! Paste it on another device to sync.',
            ),
      );
      window.setTimeout(() => setCopiedType(null), 2500);
    } catch {
      setBackupError(
        t(
          'មិនអាចចម្លងទៅ Clipboard បានទេ សូមសាកល្បងទាញយកឯកសារ Backup (.json) ជំនួស។',
          'Could not copy to clipboard. Please download the .json backup file instead.',
        ),
      );
    } finally {
      setIsEncoding(false);
    }
  };

  const handleDecodePastedCode = async () => {
    setBackupError(null);
    setBackupSuccess(null);
    try {
      const parsed = await decodeSyncCode(pasteCode, prefs, maxTradesPerDay);
      setPendingBackup(parsed);
      setPasteCode('');
    } catch (err) {
      setBackupError(
        err instanceof Error
          ? err.message
          : t('កូដ Sync មិនត្រឹមត្រូវទេ។', 'Invalid Sync Code or Link.'),
      );
    }
  };

  const handleDownloadJsonBackup = () => {
    setBackupError(null);
    const payload = buildCurrentPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `XAUUSD_Journal_Backup_${getTodayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setBackupSuccess(
      t(
        `បានទាញយកឯកសារ Backup (${accounts.length} គណនី, ${entries.length} កំណត់ត្រា) រួចរាល់!`,
        `Downloaded backup (${accounts.length} accounts, ${entries.length} entries)!`,
      ),
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setBackupError(null);
    setBackupSuccess(null);
    setPendingBackup(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const raw = JSON.parse(text);
      const normalized = normalizeBackupPayload(raw, prefs, maxTradesPerDay);
      setPendingBackup(normalized);
    } catch (err) {
      setBackupError(
        err instanceof Error
          ? err.message
          : t('មិនអាចអានឯកសារ Backup នេះបានទេ។', 'Could not read this backup file.'),
      );
    }
  };

  const handleConfirmRestore = async (mode: 'MERGE' | 'REPLACE') => {
    if (!pendingBackup) return;
    setIsRestoring(true);
    setBackupError(null);
    try {
      await onRestoreBackup(pendingBackup, mode);
      setBackupSuccess(
        mode === 'MERGE'
          ? t(
              'បានបញ្ចូលទិន្នន័យបន្ថែម និង Sync ដោយជោគជ័យ!',
              'Merged and synced data successfully!',
            )
          : t(
              'បានស្តារទិន្នន័យជំនួសទាំងស្រុងដោយជោគជ័យ!',
              'Restored full data successfully!',
            ),
      );
      setPendingBackup(null);
      onClearIncomingSync();
    } catch (err) {
      setBackupError(
        err instanceof Error
          ? err.message
          : t('មានបញ្ហាក្នុងការស្តារទិន្នន័យ។', 'Failed to restore data.'),
      );
    } finally {
      setIsRestoring(false);
    }
  };

  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBackupError(null);
    setBackupSuccess(null);
    const trimmed = newAppPassword.trim();
    if (trimmed.length < 4) {
      setBackupError(
        t(
          'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៤ តួ ឬ ៤ ខ្ទង់។',
          'Password must be at least 4 characters.',
        ),
      );
      return;
    }
    if (trimmed !== confirmAppPassword.trim()) {
      setBackupError(
        t(
          'ពាក្យសម្ងាត់ទាំងពីរមិនដូចគ្នាទេ សូមពិនិត្យម្ដងទៀត។',
          'Passwords do not match. Please try again.',
        ),
      );
      return;
    }
    setIsSavingPassword(true);
    try {
      await onSetAppPassword(trimmed);
      setNewAppPassword('');
      setConfirmAppPassword('');
      setBackupSuccess(
        t(
          'បានរក្សាទុកពាក្យសម្ងាត់ការពារ ២ ជាន់ (Password + Gmail) ហើយ Sync ទៅទូរស័ព្ទរួចរាល់!',
          'App Password saved and synced across PC & Phone!',
        ),
      );
    } catch (err) {
      setBackupError(
        err instanceof Error
          ? err.message
          : t('មិនអាចរក្សាទុកពាក្យសម្ងាត់បានទេ។', 'Failed to save password.'),
      );
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleClearPassword = async () => {
    setBackupError(null);
    setBackupSuccess(null);
    setIsSavingPassword(true);
    try {
      await onRemoveAppPassword();
      setBackupSuccess(
        t(
          'បានដកពាក្យសម្ងាត់ចេញហើយ (នៅប្រើការផ្ទៀងផ្ទាត់ Gmail ដដែល)។',
          'App Password removed (Gmail verification remains active).',
        ),
      );
    } catch (err) {
      setBackupError(
        err instanceof Error ? err.message : t('មិនអាចដកពាក្យសម្ងាត់បានទេ។', 'Failed to remove password.'),
      );
    } finally {
      setIsSavingPassword(false);
    }
  };

  const isUnauthorizedDomain = authErrorCode === 'auth/unauthorized-domain';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-xl max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {t('ភ្ជាប់ទូរស័ព្ទស្វ័យប្រវត្តិ & Sync ឥតគិតថ្លៃ', 'Auto-Connect Phone & Free Sync')}
              </h2>
              <p className="text-xs text-slate-500">
                {t(
                  'ស្កេន QR ភ្ជាប់ទូរស័ព្ទ · Sync Real-Time តាម Gmail · រក្សាទុក ២ ជាន់ក្នុងម៉ាស៊ីន',
                  'Scan QR to connect phone · Gmail real-time sync · Dual local vault',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('បិទ', 'Close')}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Quick Stats */}
          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="bg-teal-50/70 rounded-xl border border-teal-200/80 px-3 py-2.5">
              <div className="text-teal-700 font-medium">{t('ស្ថានភាពទូរស័ព្ទ', 'Phone Sync')}</div>
              <div className="text-xs font-bold text-teal-900 mt-1">
                {user
                  ? t('Auto-Sync សកម្ម', 'Real-Time Active')
                  : t('ក្នុងម៉ាស៊ីន (2x Vault)', 'Local Vault Ready')}
              </div>
            </div>
            <div className="bg-slate-50 rounded-xl border border-slate-200 px-3 py-2.5">
              <div className="text-slate-500">{t('គណនី Trading', 'Accounts')}</div>
              <div className="text-base font-extrabold font-mono text-slate-900">{accounts.length}</div>
            </div>
            <div className="bg-slate-50 rounded-xl border border-slate-200 px-3 py-2.5">
              <div className="text-slate-500">{t('កំណត់ត្រាសរុប', 'Total Entries')}</div>
              <div className="text-base font-extrabold font-mono text-slate-900">{entries.length}</div>
            </div>
          </div>

          {/* Pending Confirm Banner (from Sync Link / QR / JSON File) */}
          {pendingBackup && (
            <div className="p-4 rounded-2xl bg-indigo-50 border-2 border-indigo-300 space-y-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-bold text-indigo-950">
                    {t(
                      `រកឃើញទិន្នន័យ Sync ត្រៀមបញ្ចូល: ${pendingBackup.accounts.length} គណនី · ${pendingBackup.entries.length} កំណត់ត្រា`,
                      `Sync Data Ready: ${pendingBackup.accounts.length} accounts · ${pendingBackup.entries.length} entries`,
                    )}
                  </div>
                  <p className="text-xs text-indigo-800 mt-0.5">
                    {t(
                      'ជ្រើសរើស «បញ្ចូលបន្ថែម (Merge)» ដើម្បីទទួលទិន្នន័យចូលទូរស័ព្ទភ្លាមៗដោយរក្សាទិន្នន័យចាស់ទាំងអស់។',
                      'Choose "Merge" to keep your current records and add missing ones safely.',
                    )}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isRestoring}
                  onClick={() => void handleConfirmRestore('MERGE')}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {t('បញ្ចូលបន្ថែម (Merge - សុវត្ថិភាព)', 'Merge (Keep Existing)')}
                </button>
                <button
                  type="button"
                  disabled={isRestoring}
                  onClick={() => void handleConfirmRestore('REPLACE')}
                  className="px-3.5 py-2 rounded-xl bg-amber-600 text-white hover:bg-amber-700 text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {t('ជំនួសទាំងអស់ (Replace)', 'Replace All')}
                </button>
                <button
                  type="button"
                  disabled={isRestoring}
                  onClick={() => {
                    setPendingBackup(null);
                    onClearIncomingSync();
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  {t('បោះបង់', 'Cancel')}
                </button>
              </div>
            </div>
          )}

          {backupError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{backupError}</span>
            </div>
          )}

          {backupSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{backupSuccess}</span>
            </div>
          )}

          {/* 1. Gmail Real-Time Auto-Sync (PC <-> Phone automatically) */}
          <div className="rounded-2xl border border-indigo-200 p-4 space-y-3 bg-indigo-50/40">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    user ? 'bg-emerald-600 text-white' : 'bg-indigo-600 text-white'
                  }`}
                >
                  {user ? <Cloud className="w-4 h-4" /> : <CloudOff className="w-4 h-4" />}
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {t(
                      '១. ភ្ជាប់ Gmail ដើម្បី Auto-Sync ទូរស័ព្ទ ↔ កុំព្យូទ័រ (Real-Time)',
                      '1. Connect Gmail for Live Auto-Sync (PC ↔ Phone)',
                    )}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    {user ? (
                      <>
                        {t('កំពុងភ្ជាប់ Auto-Sync លើ Gmail:', 'Auto-Sync active on Gmail:')}{' '}
                        <span className="font-semibold text-slate-900">
                          {user.displayName ? `${user.displayName} (${user.email})` : user.email}
                        </span>
                        {lastSyncedAt && (
                          <span className="ml-2 font-mono text-[11px] text-emerald-700">
                            ({lastSyncedAt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })})
                          </span>
                        )}
                      </>
                    ) : (
                      t(
                        'ភ្ជាប់ Gmail ដូចគ្នាលើកុំព្យូទ័រ និងទូរស័ព្ទ (ឥតគិតថ្លៃ ១០០%) — កត់ត្រា Trade លើកុំព្យូទ័រ លោតចូលទូរស័ព្ទភ្លាមៗដោយស្វ័យប្រវត្តិ!',
                        'Sign in with the same Gmail on PC & Phone (100% free) — trades sync automatically in real time!',
                      )
                    )}
                  </p>
                </div>
              </div>
              {user && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800">
                  {cloudSynced ? t('Auto-Sync សកម្ម', 'Live Synced') : t('កំពុង Sync...', 'Syncing...')}
                </span>
              )}
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2.5">
                <div className="font-semibold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>

                {isUnauthorizedDomain && (
                  <div className="bg-white/90 rounded-lg border border-rose-200 p-2.5 space-y-2 text-slate-700">
                    <div className="font-semibold text-slate-900">
                      {t(
                        'វិធីដោះស្រាយ ១០ វិនាទី (ធ្វើតែម្ដងគត់)៖',
                        '10-second one-time fix:',
                      )}
                    </div>
                    <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed">
                      <li>
                        {t('ចម្លង Domain នេះ៖', 'Copy this domain:')}{' '}
                        <code className="px-1.5 py-0.5 rounded bg-slate-100 font-mono text-indigo-700 font-bold">
                          {currentHostname}
                        </code>
                      </li>
                      <li>
                        {t(
                          'បើក Firebase Console → Authentication → Settings → Authorized domains → Add domain',
                          'Open Firebase Console → Authentication → Settings → Authorized domains → Add domain',
                        )}
                      </li>
                      <li>
                        {t(
                          'បិទផ្ទាំងនេះហើយចុច «ភ្ជាប់ចូល Gmail» ម្ដងទៀត!',
                          'Paste it, save, then click "Sign in with Gmail" again!',
                        )}
                      </li>
                    </ol>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            currentHostname,
                            'DOMAIN',
                            t(
                              `បានចម្លង ${currentHostname} រួចរាល់!`,
                              `Copied ${currentHostname}!`,
                            ),
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-[11px] font-semibold cursor-pointer"
                      >
                        {copiedType === 'DOMAIN' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedType === 'DOMAIN'
                          ? t('បានចម្លង!', 'Copied!')
                          : t('ចម្លង Domain', 'Copy Domain')}
                      </button>
                      <a
                        href={FIREBASE_AUTH_DOMAINS_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 text-[11px] font-semibold"
                      >
                        <ExternalLink className="w-3 h-3" />
                        {t('បើក Firebase Authorized Domains', 'Open Firebase Settings')}
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}

            {syncNotice && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{syncNotice}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {user ? (
                <>
                  <button
                    type="button"
                    onClick={() => void onSyncNow()}
                    disabled={isManualSyncing}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isManualSyncing ? 'animate-spin' : ''}`} />
                    {isManualSyncing ? t('កំពុង Sync...', 'Syncing...') : t('Sync ឥឡូវនេះ', 'Sync Now')}
                  </button>
                  <button
                    type="button"
                    onClick={onGoogleSignOut}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    {t('ចាកចេញ', 'Sign Out')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onGoogleSignIn}
                  disabled={!authReady || isAuthBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 text-white hover:opacity-95 text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  {isAuthBusy
                    ? t('កំពុងភ្ជាប់ Gmail...', 'Connecting Gmail...')
                    : t('ភ្ជាប់ចូល Gmail (Auto-Sync)', 'Sign in with Gmail (Auto-Sync)')}
                </button>
              )}
            </div>
          </div>

          {/* 1B. Two-Factor App Password Lock (Password + Gmail) */}
          <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {t('ពាក្យសម្ងាត់ការពារ ២ ជាន់ (Password + Gmail)', '2-Layer Security (Password + Gmail)')}
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    {hasAppPassword
                      ? t(
                          'បានបើកដំណើរការ! ទោះបីភ្ជាប់ Gmail រួចហើយ ក៏ត្រូវបញ្ចូល Password ម្ដងទៀតពេលបើកកម្មវិធីថ្មី (ទាំងលើកុំព្យូទ័រ និងទូរស័ព្ទ)។',
                          'Enabled! Both Gmail verification and your personal Password are required on new sessions across PC & Phone.',
                        )
                      : t(
                          'កំណត់ពាក្យសម្ងាត់ផ្ទាល់ខ្លួនបន្ថែមពីលើ Gmail ដើម្បីការពារទិន្នន័យកុំឱ្យអ្នកដទៃបើកមើលបាន។',
                          'Set a personal password on top of Gmail verification for 2-layer protection.',
                        )}
                  </p>
                </div>
              </div>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-lg whitespace-nowrap ${
                  hasAppPassword ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {hasAppPassword ? t('Password សកម្ម', 'Password Active') : t('មិនទាន់កំណត់', 'Not Set')}
              </span>
            </div>

            <form onSubmit={(e) => void handleSaveNewPassword(e)} className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="relative">
                  <input
                    type={showAppPassword ? 'text' : 'password'}
                    value={newAppPassword}
                    onChange={(e) => setNewAppPassword(e.target.value)}
                    placeholder={
                      hasAppPassword
                        ? t('ពាក្យសម្ងាត់ថ្មី (យ៉ាងតិច 4 ខ្ទង់)', 'New password (min 4 chars)')
                        : t('បង្កើតពាក្យសម្ងាត់ (យ៉ាងតិច 4 ខ្ទង់)', 'Create password (min 4 chars)')
                    }
                    className="w-full px-3 py-2 pr-9 rounded-xl border border-amber-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAppPassword((prev) => !prev)}
                    aria-label={t('បង្ហាញ/លាក់ពាក្យសម្ងាត់', 'Toggle password visibility')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showAppPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <input
                  type={showAppPassword ? 'text' : 'password'}
                  value={confirmAppPassword}
                  onChange={(e) => setConfirmAppPassword(e.target.value)}
                  placeholder={t('បញ្ជាក់ពាក្យសម្ងាត់ម្ដងទៀត', 'Confirm password')}
                  className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={isSavingPassword}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 text-white hover:bg-amber-700 text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {hasAppPassword
                    ? t('ផ្លាស់ប្តូរពាក្យសម្ងាត់', 'Update Password')
                    : t('បើកប្រើពាក្យសម្ងាត់', 'Enable Password Lock')}
                </button>

                {hasAppPassword && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onLockAppNow();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      {t('ចាក់សោឥឡូវនេះ', 'Lock Screen Now')}
                    </button>
                    <button
                      type="button"
                      disabled={isSavingPassword}
                      onClick={() => void handleClearPassword()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {t('ដក Password ចេញ', 'Remove Password')}
                    </button>
                  </>
                )}
              </div>

              <div className="pt-2.5 border-t border-amber-200/80 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs text-slate-700 font-medium">
                  <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>{t('ចាក់សោស្វ័យប្រវត្តិពេលទំនេរ (Auto-Lock):', 'Auto-Lock after inactivity:')}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    { value: 0, label: t('បិទ', 'Off') },
                    { value: 1, label: '1m' },
                    { value: 5, label: '5m' },
                    { value: 15, label: '15m' },
                    { value: 30, label: '30m' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeAutoLockMinutes(opt.value)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                        autoLockMinutes === opt.value
                          ? 'bg-amber-600 border-amber-600 text-white'
                          : 'bg-white border-amber-200 text-slate-700 hover:bg-amber-100/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </form>
          </div>

          {/* 2. QR Code Phone Connection (Scan with Phone Camera) */}
          <div className="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50/60 to-emerald-50/40 p-4 space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {t(
                      '២. ស្កេន QR Code ភ្ជាប់ទៅទូរស័ព្ទ',
                      '2. Scan QR Code to Connect Phone',
                    )}
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    {t(
                      'ប្រើកាមេរ៉ាទូរស័ព្ទស្កេន QR ខាងក្រោមដើម្បីបើកកម្មវិធីលើទូរស័ព្ទភ្លាមៗ ឬផ្ញើទិន្នន័យដោយមិនបាច់ Login។',
                      'Scan with your phone camera to open the app or transfer data immediately.',
                    )}
                  </p>
                </div>
              </div>
              <div className="inline-flex p-0.5 bg-white rounded-lg border border-teal-200 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setPhoneQrMode('AUTO_GMAIL')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                    phoneQrMode === 'AUTO_GMAIL'
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('QR បើកលើទូរស័ព្ទ', 'App QR')}
                </button>
                <button
                  type="button"
                  onClick={() => setPhoneQrMode('INSTANT_QR')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                    phoneQrMode === 'INSTANT_QR'
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('QR ផ្ទេរទិន្នន័យ', 'Data QR')}
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4 bg-white rounded-xl border border-teal-100 p-3.5">
              <div className="shrink-0 w-44 h-44 rounded-xl border border-slate-200 bg-white flex items-center justify-center p-2">
                {phoneQrMode === 'AUTO_GMAIL' ? (
                  appQrDataUrl ? (
                    <img
                      src={appQrDataUrl}
                      alt={t('QR Code បើកកម្មវិធីលើទូរស័ព្ទ', 'Phone App QR Code')}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <QrCode className="w-10 h-10 text-slate-300" />
                  )
                ) : dataQrDataUrl ? (
                  <img
                    src={dataQrDataUrl}
                    alt={t('QR Code ផ្ទេរទិន្នន័យទៅទូរស័ព្ទ', 'Data Transfer QR Code')}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="text-center px-2 space-y-1">
                    <QrCode className="w-8 h-8 text-amber-500 mx-auto" />
                    <p className="text-[11px] text-slate-600 leading-tight">
                      {dataQrTooLarge
                        ? t(
                            'ទិន្នន័យធំជាង QR — សូមចុច «ចម្លង Sync Link» ផ្ញើតាម Telegram',
                            'Too large for QR — use Copy Sync Link instead',
                          )
                        : t('កំពុងបង្កើត QR...', 'Generating QR...')}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex-1 space-y-2 text-xs text-slate-600">
                {phoneQrMode === 'AUTO_GMAIL' ? (
                  <>
                    <div className="font-bold text-slate-900">
                      {t('របៀបភ្ជាប់ Auto-Sync លើទូរស័ព្ទ៖', 'How to Auto-Sync on Phone:')}
                    </div>
                    <ol className="list-decimal list-inside space-y-1 leading-relaxed">
                      <li>{t('ស្កេន QR នេះដោយកាមេរ៉ាទូរស័ព្ទ', 'Scan this QR with phone camera')}</li>
                      <li>{t('ចុច «Install App» ដើម្បីដាក់លើអេក្រង់ទូរស័ព្ទ', 'Tap "Install App" on your phone')}</li>
                      <li>
                        {user
                          ? t(
                              `ចូល Gmail ដូចគ្នា (${user.email}) — ទិន្នន័យនឹង Auto-Sync ភ្លាមៗ!`,
                              `Sign in with ${user.email} — data syncs automatically!`,
                            )
                          : t(
                              'ភ្ជាប់ Gmail ដូចគ្នាទាំងកុំព្យូទ័រ និងទូរស័ព្ទ ដើម្បី Sync ស្វ័យប្រវត្តិ',
                              'Sign in with the same Gmail on PC & Phone for live auto-sync',
                            )}
                      </li>
                    </ol>
                  </>
                ) : (
                  <>
                    <div className="font-bold text-slate-900">
                      {t('ផ្ទេរទិន្នន័យភ្លាមៗដោយមិនបាច់ Login៖', 'Instant transfer without login:')}
                    </div>
                    <p className="leading-relaxed">
                      {t(
                        'ស្កេន QR Code នេះលើទូរស័ព្ទ រួចចុច «បញ្ចូលបន្ថែម (Merge)» ដើម្បីយកកំណត់ត្រាទាំងអស់ចូលទូរស័ព្ទភ្លាមៗ។',
                        'Scan this QR on your phone and tap Merge to import all records immediately.',
                      )}
                    </p>
                  </>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        currentOriginUrl,
                        'APP_URL',
                        t('បានចម្លង Link កម្មវិធីរួចរាល់!', 'App URL copied!'),
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
                  >
                    {copiedType === 'APP_URL' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedType === 'APP_URL'
                      ? t('បានចម្លង Link!', 'Copied!')
                      : t('ចម្លង Link កម្មវិធី', 'Copy App Link')}
                  </button>

                  <button
                    type="button"
                    disabled={isEncoding}
                    onClick={() => void handleCopySyncLinkOrCode('LINK')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 text-white hover:bg-teal-700 text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {copiedType === 'LINK' ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                    {copiedType === 'LINK'
                      ? t('បានចម្លង Link!', 'Link Copied!')
                      : t('ចម្លង Sync Link (Telegram)', 'Copy Sync Link')}
                  </button>

                  <button
                    type="button"
                    disabled={isEncoding}
                    onClick={() => void handleCopySyncLinkOrCode('CODE')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-teal-300 text-teal-800 hover:bg-teal-50 text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {copiedType === 'CODE' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedType === 'CODE'
                      ? t('បានចម្លង Code!', 'Code Copied!')
                      : t('ចម្លង Sync Code', 'Copy Sync Code')}
                  </button>
                </div>
              </div>
            </div>

            {/* Paste Sync Code/Link */}
            <div className="pt-1 space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                {t('ទទួលទិន្នន័យពីឧបករណ៍ផ្សេង (Paste Sync Code ឬ Link នៅទីនេះ):', 'Receive from another device (Paste Sync Code or Link):')}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={pasteCode}
                  onChange={(e) => setPasteCode(e.target.value)}
                  placeholder="XAUUSD_GZ1:... ឬ https://...#sync=..."
                  className="flex-1 px-3 py-2 rounded-xl border border-teal-200 bg-white text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                />
                <button
                  type="button"
                  onClick={() => void handleDecodePastedCode()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  {t('ទាញយក', 'Load')}
                </button>
              </div>
            </div>
          </div>

          {/* 3. File Backup & Restore (.json) */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-slate-50/60">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <HardDrive className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {t('៣. ឯកសារ Backup ផ្ទាល់ខ្លួន (.json)', '3. Personal Backup File (.json)')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t(
                    'ទាញយកទុកក្នុងទូរស័ព្ទ, កុំព្យូទ័រ ឬ Google Drive ផ្ទាល់ខ្លួន (ឥតគិតថ្លៃ) ហើយស្តារមកវិញបានគ្រប់ពេល។',
                    'Save directly to your phone, PC, or personal Google Drive and restore anytime.',
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleDownloadJsonBackup}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {t('ទាញយក Backup (.json)', 'Download Backup (.json)')}
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {t('ស្តារពីឯកសារ (.json)', 'Restore from File (.json)')}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
