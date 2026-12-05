import React, { useState } from 'react';
import { Check, Copy, Download, Share, Smartphone, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { t } = useLanguage();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  };

  const getShareableUrl = () => {
    const { origin, pathname, search } = window.location;
    return `${origin}${pathname}${search}`;
  };

  const handleCopyAppUrl = async () => {
    try {
      await navigator.clipboard.writeText(getShareableUrl());
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title={t('ដំឡើងកម្មវិធីលើទូរស័ព្ទ (Install App)', 'Install App on Phone')}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-gradient-to-r from-amber-50 to-orange-50 text-amber-800 hover:from-amber-100 hover:to-orange-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 text-amber-600" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 text-amber-600" />
        )}
        <span>{t('ដំឡើងលើទូរស័ព្ទ', 'Install App')}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-rose-500 text-white flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {t('ដំឡើង XAUUSD Pro Journal លើទូរស័ព្ទ', 'Install XAUUSD Pro Journal on Phone')}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {t(
                      'ប្រើដូច App ពេញលេញ និងដំណើរការបានទោះគ្មានអ៊ីនធឺណិត',
                      'Use as a full-screen app with offline support',
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label={t('បិទ', 'Close')}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 space-y-2 text-xs text-slate-700">
                <div className="font-bold text-sky-900 flex items-center gap-1.5">
                  <Share className="w-4 h-4 text-sky-600" />
                  {t('សម្រាប់ iPhone / iPad (Safari):', 'For iPhone / iPad (Safari):')}
                </div>
                <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                  <li>
                    {t(
                      'បើក Link កម្មវិធីនេះក្នុង Safari (បើនៅក្នុង App ផ្សេង សូមចុច Open in Safari)។',
                      'Open this app URL directly in Safari.',
                    )}
                  </li>
                  <li>
                    {t(
                      'ចុចប៊ូតុង Share (សញ្ញាព្រួញឡើងលើ) នៅខាងក្រោម ឬខាងលើ Safari។',
                      'Tap the Share icon in the Safari toolbar.',
                    )}
                  </li>
                  <li>
                    {t(
                      'អូសចុះក្រោម រួចចុច «Add to Home Screen» ហើយចុច Add។',
                      'Scroll down, tap "Add to Home Screen", then tap Add.',
                    )}
                  </li>
                </ol>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-slate-700">
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1.5">
                  <div className="font-bold text-emerald-900">
                    {t('សម្រាប់ Android (Chrome / Edge):', 'For Android (Chrome / Edge):')}
                  </div>
                  <ol className="list-decimal list-inside space-y-1 leading-relaxed">
                    <li>
                      {t(
                        'បើក Link កម្មវិធីនេះដោយផ្ទាល់ក្នុង Chrome លើទូរស័ព្ទ។',
                        'Open this app link directly in mobile Chrome.',
                      )}
                    </li>
                    <li>
                      {t(
                        'ចុចសញ្ញាចុច ៣ (⋮) នៅជ្រុងខាងស្តាំលើ → ជ្រើស «Install app» ឬ «Add to Home screen»។',
                        'Tap menu (⋮) top-right → select "Install app" or "Add to Home screen".',
                      )}
                    </li>
                  </ol>
                </div>

                <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 space-y-1.5">
                  <div className="font-bold text-sky-900">
                    {t('សម្រាប់ iPhone / iPad (Safari):', 'For iPhone / iPad (Safari):')}
                  </div>
                  <p className="leading-relaxed">
                    {t(
                      'បើកក្នុង Safari → ចុចប៊ូតុង Share (↑) → ជ្រើស «Add to Home Screen»។',
                      'Open in Safari → tap Share (↑) → select "Add to Home Screen".',
                    )}
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-1.5 pt-1">
              <label className="block text-[11px] font-semibold text-slate-600">
                {t('Link បច្ចុប្បន្ន (ត្រូវប្រើជាមួយ Gmail ដូចគ្នា ឬចុច Share App ក្នុង AI Studio):', 'Current App Link (sign in with same Gmail or publish via Share App):')}
              </label>
              <input
                type="text"
                readOnly
                value={getShareableUrl()}
                onClick={(e) => e.currentTarget.select()}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono text-[11px] text-slate-800 select-all focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleCopyAppUrl()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold cursor-pointer"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedUrl ? t('បានចម្លង Link!', 'Link Copied!') : t('ចម្លង Link បើកលើទូរស័ព្ទ', 'Copy App Link')}
              </button>

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-xs font-semibold cursor-pointer"
              >
                {t('យល់ព្រម', 'Done')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const { t } = useLanguage();
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white shadow-lg no-print">
      <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
      {t(
        'គ្មានអ៊ីនធឺណិត (Offline) — កំពុងរក្សាទុកទិន្នន័យក្នុងម៉ាស៊ីន',
        'Offline Mode — Saving locally in device',
      )}
    </div>
  );
};
