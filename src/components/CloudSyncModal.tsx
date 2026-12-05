import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Cloud,
  CloudOff,
  Copy,
  Download,
  HardDrive,
  Link2,
  LogIn,
  LogOut,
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
  incomingSyncPayload: JournalBackupPayload | null;
  accounts: TradingAccount[];
  entries: TradingEntry[];
  prefs: {
    currencyMode: CurrencyDisplayMode;
    khrRate: number;
    activeAccountId: string;
  };
  maxTradesPerDay: number;
  onClose: () => void;
  onClearIncomingSync: () => void;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onSyncNow: () => Promise<void>;
  onRestoreBackup: (payload: JournalBackupPayload, mode: 'MERGE' | 'REPLACE') => Promise<void>;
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
  incomingSyncPayload,
  accounts,
  entries,
  prefs,
  maxTradesPerDay,
  onClose,
  onClearIncomingSync,
  onGoogleSignIn,
  onGoogleSignOut,
  onSyncNow,
  onRestoreBackup,
}) => {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingBackup, setPendingBackup] = useState<JournalBackupPayload | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [backupSuccess, setBackupSuccess] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  const [pasteCode, setPasteCode] = useState('');
  const [copiedType, setCopiedType] = useState<'CODE' | 'LINK' | null>(null);
  const [isEncoding, setIsEncoding] = useState(false);

  useEffect(() => {
    if (incomingSyncPayload) {
      setPendingBackup(incomingSyncPayload);
      setBackupError(null);
      setBackupSuccess(null);
    }
  }, [incomingSyncPayload]);

  if (!isOpen) return null;

  const buildCurrentPayload = (): JournalBackupPayload => ({
    version: 1,
    exportedAt: new Date().toISOString(),
    accounts,
    entries,
    prefs,
    maxTradesPerDay,
  });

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
                {t('Sync ទិន្នន័យ & Backup ឥតគិតថ្លៃ ១០០%', '100% Free Sync & Data Backup')}
              </h2>
              <p className="text-xs text-slate-500">
                {t(
                  'Sync ឆ្លងឧបករណ៍ដោយមិនបាច់បង់ប្រាក់ + រក្សាទុកស្វ័យប្រវត្តិ ២ ជាន់ក្នុងម៉ាស៊ីន',
                  'Sync across devices free with zero billing + dual local protection',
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
          {/* Dual Local Vault Notice + Quick Stats */}
          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="bg-teal-50/70 rounded-xl border border-teal-200/80 px-3 py-2.5">
              <div className="text-teal-700 font-medium">{t('ការការពារក្នុងម៉ាស៊ីន', 'Local Vault')}</div>
              <div className="text-xs font-bold text-teal-900 mt-1">
                {t('រក្សាទុក ២ ជាន់ (Auto)', 'Dual Auto-Saved')}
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

          {/* Pending Confirm Banner (from Sync Link / Code / JSON File) */}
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
                      'ជ្រើសរើស «បញ្ចូលបន្ថែម (Merge)» ដើម្បីរក្សាទុកទិន្នន័យចាស់ទាំងអស់ និងបន្ថែមទិន្នន័យថ្មី។',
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

          {/* 1. 100% Free Cross-Device Sync Link & Code (Zero Cloud Billing) */}
          <div className="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50/60 to-emerald-50/40 p-4 space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {t(
                      '១. Sync ឆ្លងទូរស័ព្ទ ↔ កុំព្យូទ័រ (ឥតគិតថ្លៃ ១០០%)',
                      '1. Free Cross-Device Sync Link & Code',
                    )}
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    {t(
                      'មិនបាច់បង់ប្រាក់ ឬភ្ជាប់កាតធនាគារទេ! ចម្លង Sync Link ផ្ញើទៅ Telegram Saved Messages របស់អ្នក រួចបើកលើឧបករណ៍ផ្សេងដើម្បី Sync ភ្លាមៗ។',
                      'No billing or sign-up needed! Copy your Sync Link to Telegram/Messenger and open it on your phone or another PC.',
                    )}
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-teal-100 text-teal-800 whitespace-nowrap shrink-0">
                {t('ឥតគិតថ្លៃ', 'Free')}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isEncoding}
                onClick={() => void handleCopySyncLinkOrCode('LINK')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 text-white hover:bg-teal-700 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {copiedType === 'LINK' ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                {copiedType === 'LINK'
                  ? t('បានចម្លង Link!', 'Link Copied!')
                  : t('ចម្លង Sync Link (ផ្ញើតាម Telegram)', 'Copy Sync Link')}
              </button>

              <button
                type="button"
                disabled={isEncoding}
                onClick={() => void handleCopySyncLinkOrCode('CODE')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-teal-300 text-teal-800 hover:bg-teal-50 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {copiedType === 'CODE' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedType === 'CODE'
                  ? t('បានចម្លង Code!', 'Code Copied!')
                  : t('ចម្លង Sync Code', 'Copy Sync Code')}
              </button>
            </div>

            {/* Paste Sync Code/Link */}
            <div className="pt-2 border-t border-teal-200/70 space-y-2">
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

          {/* 2. File Backup & Restore (.json) */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-slate-50/60">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <HardDrive className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {t('២. ឯកសារ Backup ផ្ទាល់ខ្លួន (.json)', '2. Personal Backup File (.json)')}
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

          {/* 3. Free Gmail Auto-Sync */}
          <div className="rounded-2xl border border-indigo-200 p-4 space-y-3 bg-indigo-50/30">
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
                    {t('៣. ភ្ជាប់ចូល Gmail ដើម្បី Sync ស្វ័យប្រវត្តិ (ឥតគិតថ្លៃ)', '3. Connect Gmail for Auto-Sync (Free)')}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    {user ? (
                      <>
                        {t('កំពុងភ្ជាប់ Gmail:', 'Connected Gmail:')}{' '}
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
                        'ភ្ជាប់ដោយប្រើគណនី Gmail របស់អ្នកដោយឥតគិតថ្លៃ (កញ្ចប់ Free Tier 50,000 reads/ថ្ងៃ — មិនទាមទារបង់ប្រាក់ ឬកាតធនាគារទេ) ដើម្បី Sync ស្វ័យប្រវត្តិរវាងទូរស័ព្ទ និងកុំព្យូទ័រ។',
                        'Sign in with your Gmail free (Free Tier 50,000 reads/day — no credit card required) to auto-sync between phone and PC.',
                      )
                    )}
                  </p>
                </div>
              </div>
              {user && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800">
                  {cloudSynced ? t('Synced', 'Synced') : t('Syncing...', 'Syncing...')}
                </span>
              )}
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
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
                    : t('ភ្ជាប់ចូល Gmail (ឥតគិតថ្លៃ)', 'Sign in with Gmail (Free)')}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
