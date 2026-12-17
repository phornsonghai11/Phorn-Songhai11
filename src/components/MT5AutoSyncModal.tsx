import React, { useMemo, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  Download,
  RefreshCw,
  Send,
  Server,
  Terminal,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import {
  MT5AutoSyncConfig,
  MT5SyncedTradePayload,
  buildMql5ExpertAdvisor,
  buildPythonBridgeScript,
  buildWindowsBatLauncher,
  generateMT5SyncKey,
} from '../utils/mt5AutoSync';

export interface MT5SyncLiveStatus {
  sseConnected: boolean;
  lastPingAt: string | null;
  lastSyncAt: string | null;
  lastSource: string | null;
  lastAccountLabel: string | null;
  recentSyncedCount: number;
}

interface MT5AutoSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: MT5AutoSyncConfig;
  onUpdateConfig: (next: MT5AutoSyncConfig) => void;
  syncStatus: MT5SyncLiveStatus;
  pendingTrades: MT5SyncedTradePayload[];
  onImportPendingNow: () => void;
  onSendTestTrade: () => Promise<void>;
  onRefreshStatus: () => Promise<void>;
  accountName: string;
}

function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const MT5AutoSyncModal: React.FC<MT5AutoSyncModalProps> = ({
  isOpen,
  onClose,
  config,
  onUpdateConfig,
  syncStatus,
  pendingTrades,
  onImportPendingNow,
  onSendTestTrade,
  onRefreshStatus,
  accountName,
}) => {
  const { t } = useLanguage();
  const [setupTab, setSetupTab] = useState<'MQ5' | 'PYTHON'>('MQ5');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const webhookUrl = `${origin}/api/mt5-sync`;
  const isLocalhost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  const mq5Code = useMemo(
    () => buildMql5ExpertAdvisor(webhookUrl, config.syncKey),
    [webhookUrl, config.syncKey],
  );
  const pyCode = useMemo(
    () => buildPythonBridgeScript(webhookUrl, config.syncKey),
    [webhookUrl, config.syncKey],
  );

  if (!isOpen) return null;

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(label);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // ignore
    }
  };

  const handleTest = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      await onSendTestTrade();
      setTestResult(
        t(
          'ជោគជ័យ! បានសាកល្បងបញ្ជូន Trade មកកាន់ Journal ដោយជោគជ័យ។',
          'Success! Test trade synced live through the MT5 relay.',
        ),
      );
    } catch (err) {
      setTestResult(
        t(
          `បរាជ័យក្នុងការសាកល្បង: ${err instanceof Error ? err.message : 'Error'}`,
          `Test failed: ${err instanceof Error ? err.message : 'Error'}`,
        ),
      );
    } finally {
      setIsTesting(false);
    }
  };

  const lastPingRecent =
    syncStatus.lastPingAt &&
    Date.now() - new Date(syncStatus.lastPingAt).getTime() < 5 * 60 * 1000;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-gradient-to-r from-indigo-50 via-white to-emerald-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Server className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {t('Auto Sync ពី MT5 Desktop / VPS', 'MT5 Desktop / VPS Auto Sync')}
              </h3>
              <p className="text-xs text-slate-500">
                {t(
                  `ភ្ជាប់ផ្ទាល់ទៅគណនី «${accountName}» · រួមបញ្ចូល Commission & Swap ១០០%`,
                  `Syncs closed deals straight to «${accountName}» with exact Commission & Swap`,
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Live Status Card */}
          <div
            className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
              lastPingRecent
                ? 'bg-emerald-50/80 border-emerald-200'
                : syncStatus.sseConnected
                  ? 'bg-indigo-50/70 border-indigo-200'
                  : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex items-center gap-2.5 text-xs">
              {syncStatus.sseConnected ? (
                <Wifi
                  className={`w-4 h-4 shrink-0 ${
                    lastPingRecent ? 'text-emerald-600' : 'text-indigo-600'
                  }`}
                />
              ) : (
                <WifiOff className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <div>
                <div className="font-bold text-slate-900">
                  {lastPingRecent
                    ? t(
                        `បានភ្ជាប់ MT5 Desktop/VPS (${syncStatus.lastSource || 'MT5'}${syncStatus.lastAccountLabel ? ` · #${syncStatus.lastAccountLabel}` : ''})`,
                        `MT5 Connected (${syncStatus.lastSource || 'MT5'}${syncStatus.lastAccountLabel ? ` · #${syncStatus.lastAccountLabel}` : ''})`,
                      )
                    : syncStatus.sseConnected
                      ? t(
                          'កំពុងបើកស្ដាប់ Live — រង់ចាំ MT5 Desktop/VPS ផ្ញើទិន្នន័យមក',
                          'Live Relay Ready — Waiting for MT5 Desktop/VPS connection',
                        )
                      : t('មិនទាន់បានភ្ជាប់ Live Relay', 'Live Relay Disconnected')}
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5 flex flex-wrap items-center gap-3">
                  {syncStatus.lastSyncAt && (
                    <span>
                      {t('Sync ចុងក្រោយ:', 'Last trade:')}{' '}
                      {new Date(syncStatus.lastSyncAt).toLocaleString()}
                    </span>
                  )}
                  {syncStatus.recentSyncedCount > 0 && (
                    <span className="font-semibold text-emerald-700">
                      +{syncStatus.recentSyncedCount} {t('ជួរបានបញ្ចូលក្នុងវគ្គនេះ', 'synced')}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void onRefreshStatus()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {t('ពិនិត្យម្ដងទៀត', 'Refresh')}
            </button>
          </div>

          {pendingTrades.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-amber-950">
                {t(
                  `មាន ${pendingTrades.length} Trade កំពុងរង់ចាំបញ្ចូលក្នុងតារាង`,
                  `${pendingTrades.length} pending MT5 trade(s) ready to import`,
                )}
              </span>
              <button
                type="button"
                onClick={onImportPendingNow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {t('បញ្ចូលឥឡូវនេះ', 'Import Now')}
              </button>
            </div>
          )}

          {isLocalhost && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
              {t(
                'ចំណាំ: អ្នកកំពុងបើកលើ localhost។ ប្រសិនបើ MT5 នៅលើ VPS ផ្សេង សូមបើកវេបសាយតាម Link Cloud/Render របស់អ្នកដើម្បីឱ្យ VPS ភ្ជាប់មកដល់។',
                'Note: You are on localhost. If MT5 runs on a remote VPS, open your public Cloud/Render URL so the VPS can reach it.',
              )}
            </div>
          )}

          {/* Webhook URL & Sync Key */}
          <div className="grid grid-cols-1 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                1. Webhook URL ({t('ដាក់ក្នុង MT5 WebRequest / Script', 'Paste in MT5 WebRequest')})
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={webhookUrl}
                  className="flex-1 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-mono text-slate-800 select-all"
                />
                <button
                  type="button"
                  onClick={() => void copyText('url', webhookUrl)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
                >
                  {copiedField === 'url' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedField === 'url' ? t('បានចម្លង', 'Copied') : t('ចម្លង', 'Copy')}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                2. Secret Sync Key ({t('ប្រើ Key ដូចគ្នាបើបើកលើទូរស័ព្ទ និងកុំព្យូទ័រ', 'Use the same key across your devices')})
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={config.syncKey}
                  onChange={(e) =>
                    onUpdateConfig({
                      ...config,
                      syncKey: e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''),
                    })
                  }
                  placeholder="mt5_xxxxxxxxxxxx"
                  className="flex-1 min-w-[180px] px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-mono text-slate-800"
                />
                <button
                  type="button"
                  onClick={() => void copyText('key', config.syncKey)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
                >
                  {copiedField === 'key' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {t('ចម្លង', 'Copy')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig({ ...config, syncKey: generateMT5SyncKey() })
                  }
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {t('បង្កើតថ្មី', 'New Key')}
                </button>
              </div>
            </div>

            {/* Settings Checkboxes */}
            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.autoImport}
                  onChange={(e) => onUpdateConfig({ ...config, autoImport: e.target.checked })}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>{t('Auto-Save ចូលតារាង & Cloud ភ្លាមៗ', 'Auto-Save straight to Journal')}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.goldOnly}
                  onChange={(e) => onUpdateConfig({ ...config, goldOnly: e.target.checked })}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>{t('យកតែ XAUUSD / GOLD', 'XAUUSD / GOLD only')}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.includeCashflow}
                  onChange={(e) =>
                    onUpdateConfig({ ...config, includeCashflow: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>{t('ដាក់/ដកប្រាក់ (Balance)', 'Deposits / Withdrawals')}</span>
              </label>
            </div>
          </div>

          {/* Setup Methods Tabs */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex border-b border-slate-200 bg-slate-100/80 p-1 gap-1">
              <button
                type="button"
                onClick={() => setSetupTab('MQ5')}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                  setupTab === 'MQ5'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                {t('វិធីទី ១: MT5 Expert Advisor (.mq5)', 'Option 1: MT5 EA (.mq5)')}
              </button>
              <button
                type="button"
                onClick={() => setSetupTab('PYTHON')}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                  setupTab === 'PYTHON'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                {t('វិធីទី ២: Python Bridge (.py / VPS)', 'Option 2: Python Script (.py)')}
              </button>
            </div>

            {setupTab === 'MQ5' ? (
              <div className="p-4 space-y-3 bg-white text-xs text-slate-700">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => downloadTextFile('XAUUSD_Journal_AutoSync.mq5', mq5Code)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer shadow-xs"
                  >
                    <Download className="w-4 h-4" />
                    {t('ទាញយក XAUUSD_Journal_AutoSync.mq5', 'Download XAUUSD_Journal_AutoSync.mq5')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyText('mq5', mq5Code)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                  >
                    {copiedField === 'mq5' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedField === 'mq5' ? t('បានចម្លងកូដ', 'Copied Code') : t('ចម្លងកូដ .mq5', 'Copy Code')}
                  </button>
                </div>

                <ol className="list-decimal pl-5 space-y-1.5 text-[11px] leading-relaxed text-slate-600">
                  <li>
                    {t(
                      'បើក MT5 Desktop/VPS → ចូល Tools -> Options -> Expert Advisors → ធីក Allow WebRequest for listed URL ហើយបន្ថែម:',
                      'In MT5: Tools -> Options -> Expert Advisors -> enable Allow WebRequest for listed URL and add:',
                    )}{' '}
                    <code className="px-1.5 py-0.5 rounded bg-slate-100 text-indigo-700 font-mono">
                      {origin}
                    </code>
                  </li>
                  <li>
                    {t(
                      'ចូល File -> Open Data Folder -> MQL5 -> Experts ហើយដាក់ឯកសារ XAUUSD_Journal_AutoSync.mq5 ចូល។',
                      'Open File -> Open Data Folder -> MQL5 -> Experts and paste XAUUSD_Journal_AutoSync.mq5.',
                    )}
                  </li>
                  <li>
                    {t(
                      'ចុច F4 បើក MetaEditor → បើកឯកសារនោះ → ចុច F7 (Compile) រួចត្រឡប់មក MT5 ចុច Refresh។',
                      'Press F4 to open MetaEditor -> open the file -> press F7 (Compile), then Refresh in MT5 Navigator.',
                    )}
                  </li>
                  <li>
                    {t(
                      'អូស EA ដាក់លើ Chart XAUUSD ណាមួយ ហើយបើកប៊ូតុង Algo Trading — រាល់ពេលបិទ Order វានឹងលោតចូល Journal ភ្លាមៗ!',
                      'Drag the EA onto any chart and turn on Algo Trading — every closed trade syncs automatically!',
                    )}
                  </li>
                </ol>
              </div>
            ) : (
              <div className="p-4 space-y-3 bg-white text-xs text-slate-700">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => downloadTextFile('mt5_auto_sync.py', pyCode)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer shadow-xs"
                  >
                    <Download className="w-4 h-4" />
                    {t('ទាញយក mt5_auto_sync.py', 'Download mt5_auto_sync.py')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile('start_mt5_sync.bat', buildWindowsBatLauncher())
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t('ទាញយក start_mt5_sync.bat', 'Download start_mt5_sync.bat')}
                  </button>
                </div>

                <ol className="list-decimal pl-5 space-y-1.5 text-[11px] leading-relaxed text-slate-600">
                  <li>
                    {t(
                      'ដំឡើង Python (64-bit) លើ Windows PC ឬ VPS ហើយបើក MT5 Terminal (Login គណនី CXMDirect-Live)។',
                      'Install Python (64-bit) on your Windows PC/VPS and keep your MT5 Terminal logged in.',
                    )}
                  </li>
                  <li>
                    {t(
                      'ដាក់ឯកសារ mt5_auto_sync.py និង start_mt5_sync.bat ក្នុង Folder តែមួយ។',
                      'Place mt5_auto_sync.py and start_mt5_sync.bat in the same folder.',
                    )}
                  </li>
                  <li>
                    {t(
                      'ចុចពីរដងលើ start_mt5_sync.bat — វានឹងដំឡើង Library និងទាញប្រវត្តិ Trade ផ្ញើមក Journal រៀងរាល់ ៥ វិនាទី (មិនបាច់ Compile ក្នុង MT5 ទេ)។',
                      'Double-click start_mt5_sync.bat — it connects directly to MT5 and syncs closed trades every 5 seconds.',
                    )}
                  </li>
                </ol>
              </div>
            )}
          </div>

          {/* Test Relay Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => void handleTest()}
              disabled={isTesting || config.syncKey.length < 12}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {isTesting
                ? t('កំពុងសាកល្បង...', 'Testing...')
                : t('សាកល្បងផ្ញើ Trade តេស្ត (Test Sync)', 'Send Test Trade')}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
            >
              {t('បិទផ្ទាំងនេះ', 'Done')}
            </button>
          </div>

          {testResult && (
            <div className="px-3 py-2 rounded-lg bg-indigo-50 border border-indigo-200 text-xs font-medium text-indigo-900">
              {testResult}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
