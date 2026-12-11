import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  ImagePlus,
  Link as LinkIcon,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  CurrencySettings,
  EntryCategory,
  TradeDirection,
  TradingEntry,
  TradingSession,
} from '../types/trading';
import {
  EMOTION_GROUPS,
  EMOTION_PRESETS,
  MISTAKE_GROUPS,
  MISTAKE_PRESETS,
  PRE_TRADE_CHECKLIST_ITEMS,
  SETUP_PRESETS,
  compressImageToDataURL,
  deleteLocalChecklist,
  deleteLocalScreenshot,
  formatKhmerDate,
  formatPercent,
  formatSecondaryKHR,
  formatSignedPrimaryMoney,
  getChecklistMap,
  getScreenshotMap,
  getTodayISO,
  saveLocalChecklist,
  saveLocalScreenshot,
} from '../utils/tradingMath';
import { useLanguage } from '../contexts/LanguageContext';

interface EntryModalProps {
  isOpen: boolean;
  defaultDate?: string;
  editingEntry?: TradingEntry | null;
  activeAccountId: string;
  accountEntries: TradingEntry[];
  maxTradesPerDay: number;
  startingCapital: number;
  currency: CurrencySettings;
  onClose: () => void;
  onSave: (entry: TradingEntry) => void;
}

export const EntryModal: React.FC<EntryModalProps> = ({
  isOpen,
  defaultDate,
  editingEntry,
  activeAccountId,
  accountEntries,
  maxTradesPerDay,
  startingCapital,
  currency,
  onClose,
  onSave,
}) => {
  const { lang, t } = useLanguage();
  const [date, setDate] = useState(defaultDate || getTodayISO());
  const [category, setCategory] = useState<EntryCategory>(EntryCategory.TRADE);
  const [direction, setDirection] = useState<TradeDirection>(TradeDirection.BUY);
  const [session, setSession] = useState<TradingSession>(TradingSession.LONDON);
  const [lotSize, setLotSize] = useState<string>('0.20');
  const [entryPrice, setEntryPrice] = useState<string>('');
  const [exitPrice, setExitPrice] = useState<string>('');
  const [outcomeMode, setOutcomeMode] = useState<'WIN' | 'LOSS'>('WIN');
  const [amountInput, setAmountInput] = useState<string>('120');
  const [feeInput, setFeeInput] = useState<string>('0');
  const [setup, setSetup] = useState<string>('SMC / Order Block');
  const [note, setNote] = useState<string>('');
  const [emotion, setEmotion] = useState<string>('ស្ងប់ស្ងាត់ / តាមផែនការ');
  const [mistakeTag, setMistakeTag] = useState<string>('គ្មានកំហុស (Disciplined)');
  const [customEmotionMode, setCustomEmotionMode] = useState<boolean>(false);
  const [customMistakeMode, setCustomMistakeMode] = useState<boolean>(false);
  const [chartUrl, setChartUrl] = useState<string>('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string>('');
  const [screenshotRemoved, setScreenshotRemoved] = useState<boolean>(false);
  const [checkedRuleIds, setCheckedRuleIds] = useState<string[]>([]);
  const imgInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    if (editingEntry) {
      setDate(editingEntry.date);
      setCategory(editingEntry.category);
      setDirection(
        editingEntry.direction === TradeDirection.NONE
          ? TradeDirection.BUY
          : editingEntry.direction,
      );
      setSession(editingEntry.session);
      setLotSize(String(editingEntry.lotSize ?? 0));
      setEntryPrice(editingEntry.entryPrice !== undefined ? String(editingEntry.entryPrice) : '');
      setExitPrice(editingEntry.exitPrice !== undefined ? String(editingEntry.exitPrice) : '');
      setOutcomeMode(editingEntry.grossAmount >= 0 ? 'WIN' : 'LOSS');
      setAmountInput(String(Math.abs(editingEntry.grossAmount)));
      setFeeInput(String(Math.abs(editingEntry.fee)));
      setSetup(editingEntry.setup || '');
      setNote(editingEntry.note || '');
      const editEmotion = editingEntry.emotion || '';
      const editMistake = editingEntry.mistakeTag || '';
      setEmotion(editEmotion);
      setMistakeTag(editMistake);
      setCustomEmotionMode(Boolean(editEmotion) && !EMOTION_PRESETS.includes(editEmotion));
      setCustomMistakeMode(Boolean(editMistake) && !MISTAKE_PRESETS.includes(editMistake));
      setChartUrl(editingEntry.chartUrl || '');
      const localMap = getScreenshotMap();
      setScreenshotDataUrl(localMap[editingEntry.id] || '');
      setScreenshotRemoved(false);
      const checklistMap = getChecklistMap();
      setCheckedRuleIds(
        Array.isArray(editingEntry.checklistRuleIds)
          ? editingEntry.checklistRuleIds
          : checklistMap[editingEntry.id] || [],
      );
    } else {
      setDate(defaultDate || getTodayISO());
      setCategory(EntryCategory.TRADE);
      setDirection(TradeDirection.BUY);
      setSession(TradingSession.LONDON);
      setLotSize('0.20');
      setEntryPrice('');
      setExitPrice('');
      setOutcomeMode('WIN');
      setAmountInput('120');
      setFeeInput('0');
      setSetup('SMC / Order Block');
      setNote('');
      setEmotion('ស្ងប់ស្ងាត់ / តាមផែនការ');
      setMistakeTag('គ្មានកំហុស (Disciplined)');
      setCustomEmotionMode(false);
      setCustomMistakeMode(false);
      setChartUrl('');
      setScreenshotDataUrl('');
      setScreenshotRemoved(false);
      setCheckedRuleIds([]);
    }
  }, [isOpen, defaultDate, editingEntry]);

  const existingTradesOnDate = useMemo(() => {
    return accountEntries.filter(
      (e) =>
        e.category === EntryCategory.TRADE &&
        e.date === date &&
        (!editingEntry || e.id !== editingEntry.id),
    ).length;
  }, [accountEntries, date, editingEntry]);

  if (!isOpen) return null;

  const isEditing = Boolean(editingEntry);
  const parsedGrossAbs = Math.abs(Number(amountInput) || 0);
  const parsedFee = Math.abs(Number(feeInput) || 0);

  let signedGross = parsedGrossAbs;
  if (category === EntryCategory.TRADE) {
    signedGross = outcomeMode === 'WIN' ? parsedGrossAbs : -parsedGrossAbs;
  } else if (category === EntryCategory.EXPENSE || category === EntryCategory.WITHDRAWAL) {
    signedGross = -parsedGrossAbs;
  }

  const netPreview = signedGross - parsedFee;
  const pctPreview = startingCapital > 0 ? (netPreview / startingCapital) * 100 : 0;
  const khrPreview = formatSecondaryKHR(netPreview, currency);

  const ePrice = Number(entryPrice);
  const xPrice = Number(exitPrice);
  let computedPips: number | undefined;
  if (category === EntryCategory.TRADE && ePrice > 0 && xPrice > 0) {
    const diff = direction === TradeDirection.BUY ? xPrice - ePrice : ePrice - xPrice;
    computedPips = Math.round(diff * 10);
  }

  const handleImagePick = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataURL(file);
      setScreenshotDataUrl(compressed);
      setScreenshotRemoved(false);
    } catch {
      // Ignore invalid image
    }
    ev.target.value = '';
  };

  const isOverDailyTradeCap =
    category === EntryCategory.TRADE && existingTradesOnDate >= maxTradesPerDay;
  const isFinalDailyTrade =
    category === EntryCategory.TRADE && existingTradesOnDate === maxTradesPerDay - 1;
  const projectedTradeNumber = existingTradesOnDate + 1;
  const checklistScore = checkedRuleIds.length;
  const allRulesChecked = checklistScore === PRE_TRADE_CHECKLIST_ITEMS.length;

  const toggleChecklistRule = (ruleId: string) => {
    setCheckedRuleIds((prev) =>
      prev.includes(ruleId) ? prev.filter((id) => id !== ruleId) : [...prev, ruleId],
    );
  };

  const handleToggleAllChecklist = () => {
    if (allRulesChecked) {
      setCheckedRuleIds([]);
    } else {
      setCheckedRuleIds(PRE_TRADE_CHECKLIST_ITEMS.map((item) => item.id));
    }
  };

  const handleSubmit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const id = editingEntry ? editingEntry.id : `tr-${Date.now()}`;
    if (screenshotDataUrl) {
      saveLocalScreenshot(id, screenshotDataUrl);
    } else if (screenshotRemoved) {
      deleteLocalScreenshot(id);
    }

    if (category === EntryCategory.TRADE) {
      saveLocalChecklist(id, checkedRuleIds);
    } else {
      deleteLocalChecklist(id);
    }

    const savedEntry: TradingEntry = {
      id,
      accountId: editingEntry ? editingEntry.accountId : activeAccountId,
      date: date || getTodayISO(),
      category,
      direction: category === EntryCategory.TRADE ? direction : TradeDirection.NONE,
      session:
        category === EntryCategory.TRADE
          ? session === TradingSession.GENERAL
            ? TradingSession.LONDON
            : session
          : TradingSession.GENERAL,
      lotSize: category === EntryCategory.TRADE ? Math.max(0, Number(lotSize) || 0) : 0,
      entryPrice: ePrice > 0 ? ePrice : undefined,
      exitPrice: xPrice > 0 ? xPrice : undefined,
      pips: computedPips,
      grossAmount: signedGross,
      fee: parsedFee,
      setup: (
        setup.trim() ||
        (category === EntryCategory.EXPENSE ? 'ចំណាយប្រតិបត្តិការ' : 'ដាក់/ដកប្រាក់')
      ).slice(0, 100),
      note: note.trim().slice(0, 500),
      emotion: category === EntryCategory.TRADE ? emotion.trim().slice(0, 80) : '',
      mistakeTag: category === EntryCategory.TRADE ? mistakeTag.trim().slice(0, 80) : '',
      chartUrl: chartUrl.trim().slice(0, 500),
      checklistRuleIds: category === EntryCategory.TRADE ? checkedRuleIds.slice(0, 10) : [],
    };
    onSave(savedEntry);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden">
        <div className="px-6 py-4 bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 text-white flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold">
              {isEditing
                ? t(
                    'កែសម្រួលកំណត់ត្រា XAUUSD ឬ ចំណូល/ចំណាយ',
                    'Edit XAUUSD Trade or Cashflow Entry',
                  )
                : t(
                    'កត់ត្រា XAUUSD Trade ឬ ចំណូល/ចំណាយថ្មី',
                    'New XAUUSD Trade or Cashflow Entry',
                  )}
            </h2>
            <p className="text-xs text-white/85">
              {t(
                'បញ្ចូលទិន្នន័យ ចិត្តសាស្ត្រ និងរូបភាព Chart ដើម្បីវិភាគ និងរក្សាទុកស្វ័យប្រវត្តិ',
                'Log trade metrics, psychology, checklist & chart screenshot for auto-analytics',
              )}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/20 transition-colors cursor-pointer"
            aria-label={t('បិទ', 'Close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Category Segmented Tabs */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {t('ប្រភេទកំណត់ត្រា', 'Entry Category')}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-xl">
              {[
                { id: EntryCategory.TRADE, label: t('ជួញដូរ XAUUSD', 'XAUUSD Trade') },
                { id: EntryCategory.EXPENSE, label: t('ចំណាយផ្សេងៗ', 'Expense') },
                { id: EntryCategory.DEPOSIT, label: t('ដាក់ប្រាក់', 'Deposit') },
                { id: EntryCategory.WITHDRAWAL, label: t('ដកប្រាក់', 'Withdrawal') },
              ].map((cat) => (
                <button
                  type="button"
                  key={cat.id}
                  onClick={() => setCategory(cat.id)}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    category === cat.id
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('កាលបរិច្ឆេទ (Date)', 'Date')}
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {category === EntryCategory.TRADE && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('លទ្ធផល (ចំណេញ / ខាត)', 'Trade Outcome (Win / Loss)')}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setOutcomeMode('WIN')}
                    className={`py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      outcomeMode === 'WIN'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-600 border-slate-300'
                    }`}
                  >
                    {t('+ ចំណេញ (Win)', '+ Profit (Win)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutcomeMode('LOSS')}
                    className={`py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      outcomeMode === 'LOSS'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white text-slate-600 border-slate-300'
                    }`}
                  >
                    {t('- ខាត (Loss)', '- Loss')}
                  </button>
                </div>
              </div>
            )}
          </div>

          {category === EntryCategory.TRADE && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                isOverDailyTradeCap
                  ? 'bg-rose-50 border-rose-300 text-rose-900'
                  : isFinalDailyTrade
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-indigo-50/60 border-indigo-200 text-indigo-900'
              }`}
            >
              {isOverDailyTradeCap || isFinalDailyTrade ? (
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    isOverDailyTradeCap ? 'text-rose-600' : 'text-amber-600'
                  }`}
                />
              ) : (
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600" />
              )}
              <div className="space-y-0.5">
                <div className="font-bold">
                  {isOverDailyTradeCap
                    ? t(
                        `ព្រមាន Overtrade! ថ្ងៃ ${formatKhmerDate(date, 'km')} មាន ${existingTradesOnDate}/${maxTradesPerDay} Trades រួចហើយ (ជើងទី #${projectedTradeNumber})`,
                        `Overtrade Warning! ${formatKhmerDate(date, 'en')} already has ${existingTradesOnDate}/${maxTradesPerDay} trades (Trade #${projectedTradeNumber})`,
                      )
                    : isFinalDailyTrade
                    ? t(
                        `ជើងទី #${projectedTradeNumber}/${maxTradesPerDay} — នេះជា Trade ចុងក្រោយប្រចាំថ្ងៃ ${formatKhmerDate(date, 'km')}!`,
                        `Trade #${projectedTradeNumber}/${maxTradesPerDay} — Final allowed trade for ${formatKhmerDate(date, 'en')}!`,
                      )
                    : t(
                        `វិន័យប្រចាំថ្ងៃ៖ ជើងទី #${projectedTradeNumber} / ${maxTradesPerDay} Trades (${formatKhmerDate(date, 'km')})`,
                        `Daily Discipline: Trade #${projectedTradeNumber} / ${maxTradesPerDay} (${formatKhmerDate(date, 'en')})`,
                      )}
                </div>
                <p className="text-[11px] opacity-85">
                  {isOverDailyTradeCap
                    ? t(
                        `អ្នកកំពុងលើសកម្រិត ${maxTradesPerDay} Trades/ថ្ងៃ។ សូមពិនិត្យមើលកុំឱ្យជា Revenge Trade ឬ FOMO ដើម្បីការពារដើមទុន។`,
                        `You are exceeding ${maxTradesPerDay} trades/day. Avoid Revenge Trading or FOMO to protect your capital.`,
                      )
                    : isFinalDailyTrade
                    ? t(
                        `ក្រោយចប់ជើងទី ${maxTradesPerDay} នេះ គួរឈប់ Trade ភ្លាមសម្រាប់ថ្ងៃនេះ។`,
                        `After completing trade #${maxTradesPerDay}, stop trading for the rest of the day.`,
                      )
                    : t(
                        `រក្សា Risk 1%–2% ក្នុង ១ ជើង និងឈប់ពេលគ្រប់ ${maxTradesPerDay} Trades។`,
                        `Keep risk at 1%–2% per trade and stop once you reach ${maxTradesPerDay} trades.`,
                      )}
                </p>
              </div>
            </div>
          )}

          {category === EntryCategory.TRADE && (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('ទិសដៅ', 'Direction')}
                  </label>
                  <select
                    value={direction}
                    onChange={(e) => setDirection(e.target.value as TradeDirection)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value={TradeDirection.BUY}>BUY (Long)</option>
                    <option value={TradeDirection.SELL}>SELL (Short)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Session</label>
                  <select
                    value={session === TradingSession.GENERAL ? TradingSession.LONDON : session}
                    onChange={(e) => setSession(e.target.value as TradingSession)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value={TradingSession.LONDON}>London</option>
                    <option value={TradingSession.NEW_YORK}>New York</option>
                    <option value={TradingSession.OVERLAP}>LDN-NY Overlap</option>
                    <option value={TradingSession.ASIAN}>Asian</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Lot Size</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={lotSize}
                    onChange={(e) => setLotSize(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('តម្លៃចូល Entry (Optional)', 'Entry Price (Optional)')}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder={t('ឧ. 2680.50', 'e.g. 2680.50')}
                    value={entryPrice}
                    onChange={(e) => setEntryPrice(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('តម្លៃបិទ Exit (Optional)', 'Exit Price (Optional)')}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder={t('ឧ. 2686.00', 'e.g. 2686.00')}
                    value={exitPrice}
                    onChange={(e) => setExitPrice(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            </>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {category === EntryCategory.TRADE
                  ? t('ទឹកប្រាក់ដុល Gross ($)', 'Gross Amount ($)')
                  : t('ចំនួនទឹកប្រាក់ ($)', 'Amount ($)')}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono tabular-nums font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('ថ្លៃសេវា Commission / Swap ($)', 'Commission / Swap Fee ($)')}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={feeInput}
                onChange={(e) => setFeeInput(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('យុទ្ធសាស្ត្រ Setup / ប្រភព', 'Setup / Source')}
              </label>
              <input
                type="text"
                list="modal-setup-presets"
                maxLength={100}
                value={setup}
                onChange={(e) => setSetup(e.target.value)}
                placeholder={t('ជ្រើសរើស ឬវាយ Setup...', 'Select or type Setup...')}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <datalist id="modal-setup-presets">
                {SETUP_PRESETS.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('កំណត់ចំណាំ (Note)', 'Notes')}
              </label>
              <input
                type="text"
                maxLength={500}
                placeholder={t('ឧ. ចូលតាមផែនការ 1:2 RR...', 'e.g. Executed plan 1:2 RR...')}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Psychology, Mistake Tags & Chart Snapshot */}
          {category === EntryCategory.TRADE && (
            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-3">
                <div className="text-xs font-bold text-slate-800">
                  {t(
                    'ចិត្តសាស្ត្រ & វិន័យពេល Trade (Psychology & Discipline List)',
                    'Trading Psychology & Discipline',
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-violet-700 mb-1">
                      {t('អារម្មណ៍ពេល Trade (Psychology)', 'Emotion / Mindset')}
                    </label>
                    <select
                      value={customEmotionMode ? '__CUSTOM__' : emotion}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__CUSTOM__') {
                          setCustomEmotionMode(true);
                          setEmotion('');
                        } else {
                          setCustomEmotionMode(false);
                          setEmotion(val);
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-violet-200 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500"
                    >
                      <option value="">{t('-- មិនបញ្ជាក់ --', '-- Unspecified --')}</option>
                      <optgroup label={t('អារម្មណ៍ល្អ / មានវិន័យ', 'Calm / Disciplined')}>
                        {EMOTION_GROUPS.positive.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label={t('អារម្មណ៍ប៉ះពាល់ការជួញដូរ', 'Risky Emotions')}>
                        {EMOTION_GROUPS.negative.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </optgroup>
                      <option value="__CUSTOM__">{t('+ បន្ថែមអារម្មណ៍ផ្សេងទៀត...', '+ Add Custom Emotion...')}</option>
                    </select>
                    {customEmotionMode && (
                      <input
                        type="text"
                        maxLength={80}
                        value={emotion}
                        onChange={(e) => setEmotion(e.target.value)}
                        placeholder={t('វាយបញ្ចូលអារម្មណ៍ផ្សេង...', 'Enter custom emotion...')}
                        className="mt-2 w-full px-3 py-1.5 rounded-lg border border-violet-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-violet-500"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-rose-700 mb-1">
                      {t('កំហុស / វិន័យ Trade (Mistake & Discipline)', 'Mistake / Discipline Tag')}
                    </label>
                    <select
                      value={customMistakeMode ? '__CUSTOM__' : mistakeTag}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__CUSTOM__') {
                          setCustomMistakeMode(true);
                          setMistakeTag('');
                        } else {
                          setCustomMistakeMode(false);
                          setMistakeTag(val);
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-rose-200 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500"
                    >
                      <option value="">{t('-- មិនបញ្ជាក់ --', '-- Unspecified --')}</option>
                      <optgroup label={t('វិន័យល្អ (Disciplined)', 'Disciplined')}>
                        {MISTAKE_GROUPS.disciplined.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label={t('កំហុសគួរជៀសវាង (Mistakes)', 'Mistakes to Avoid')}>
                        {MISTAKE_GROUPS.mistakes.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </optgroup>
                      <option value="__CUSTOM__">{t('+ បន្ថែមកំហុស/វិន័យផ្សេងទៀត...', '+ Add Custom Tag...')}</option>
                    </select>
                    {customMistakeMode && (
                      <input
                        type="text"
                        maxLength={80}
                        value={mistakeTag}
                        onChange={(e) => setMistakeTag(e.target.value)}
                        placeholder={t('វាយបញ្ចូលកំហុស ឬវិន័យផ្សេង...', 'Enter custom mistake or discipline tag...')}
                        className="mt-2 w-full px-3 py-1.5 rounded-lg border border-rose-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Pre-Trade Checklist (វិន័យមុនចូល Order) */}
              <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200/80 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                    <ClipboardCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{t('Pre-Trade Checklist (វិន័យមុនចូល Order)', 'Pre-Trade Discipline Checklist')}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[11px] font-mono tabular-nums font-bold px-2 py-0.5 rounded-md ${
                        allRulesChecked
                          ? 'bg-emerald-600 text-white'
                          : checklistScore >= 3
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {checklistScore}/{PRE_TRADE_CHECKLIST_ITEMS.length}{' '}
                      {allRulesChecked ? t('រួចរាល់ 100%', '100% Ready') : t('លក្ខខណ្ឌ', 'Rules')}
                    </span>
                    <button
                      type="button"
                      onClick={handleToggleAllChecklist}
                      className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 underline cursor-pointer"
                    >
                      {allRulesChecked ? t('ដក Tick ទាំងអស់', 'Uncheck All') : t('Tick ទាំងអស់', 'Check All')}
                    </button>
                  </div>
                </div>

                <div className="h-1.5 w-full rounded-full bg-white overflow-hidden border border-emerald-200/60">
                  <div
                    className={`h-full rounded-full transition-all ${
                      allRulesChecked ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                    style={{
                      width: `${(checklistScore / PRE_TRADE_CHECKLIST_ITEMS.length) * 100}%`,
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  {PRE_TRADE_CHECKLIST_ITEMS.map((item, idx) => {
                    const checked = checkedRuleIds.includes(item.id);
                    return (
                      <label
                        key={item.id}
                        className={`flex items-start gap-2.5 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-white border-emerald-300 text-slate-900'
                            : 'bg-white/60 border-slate-200/80 text-slate-700 hover:bg-white'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleChecklistRule(item.id)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold flex items-center gap-1.5">
                            <span className="font-mono text-[11px] text-slate-400">#{idx + 1}</span>
                            <span>{lang === 'en' ? item.titleEn : item.title}</span>
                            {checked && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {lang === 'en' ? item.hintEn : item.hint}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Chart URL + Screenshot Upload */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('តំណភ្ជាប់ Chart (TradingView Link - Optional)', 'Chart URL (TradingView - Optional)')}
                  </label>
                  <div className="relative">
                    <LinkIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="url"
                      maxLength={500}
                      value={chartUrl}
                      onChange={(e) => setChartUrl(e.target.value)}
                      placeholder="https://www.tradingview.com/x/..."
                      className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('រូបភាព Chart Screenshot (ក្នុងឧបករណ៍)', 'Chart Screenshot (Local Device)')}
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => imgInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      <ImagePlus className="w-4 h-4 text-indigo-600" />
                      {screenshotDataUrl
                        ? t('ប្តូររូបភាព Chart', 'Replace Screenshot')
                        : t('ផ្ទុករូបភាព Chart', 'Upload Screenshot')}
                    </button>
                    {screenshotDataUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setScreenshotDataUrl('');
                          setScreenshotRemoved(true);
                        }}
                        className="p-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title={t('លុបរូបភាព', 'Remove Image')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                    <input
                      ref={imgInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleImagePick}
                      className="hidden"
                    />
                  </div>
                </div>
              </div>

              {screenshotDataUrl && (
                <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
                  <img
                    src={screenshotDataUrl}
                    alt="Trade Chart Screenshot"
                    className="w-full max-h-44 object-contain"
                  />
                </div>
              )}
            </div>
          )}

          {/* Live Summary Preview */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
            <span className="font-sans font-semibold text-slate-600">
              {t('លទ្ធផលសុទ្ធ Net Preview', 'Net Preview')}
              {computedPips !== undefined ? ` (${computedPips} Pips)` : ''}:
            </span>
            <div className="flex items-center gap-2">
              <span className={`text-base font-bold ${netPreview >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                {formatSignedPrimaryMoney(netPreview, currency)}
              </span>
              {khrPreview && <span className="text-slate-500">({khrPreview})</span>}
              <span className={`font-semibold ${pctPreview >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                ({formatPercent(pctPreview, true)})
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {t('បោះបង់', 'Cancel')}
            </button>
            <button
              type="submit"
              className={`px-5 py-2 rounded-xl text-white text-xs font-semibold hover:opacity-95 transition-opacity cursor-pointer ${
                isOverDailyTradeCap && !isEditing
                  ? 'bg-gradient-to-r from-rose-600 to-amber-600'
                  : 'bg-gradient-to-r from-indigo-600 to-violet-600'
              }`}
            >
              {isEditing
                ? t('រក្សាទុកការកែប្រែ', 'Save Changes')
                : isOverDailyTradeCap
                ? t(`រក្សាទុកទោះលើស ${maxTradesPerDay}/ថ្ងៃ`, `Save Anyway (Over ${maxTradesPerDay}/day)`)
                : t('រក្សាទុកកំណត់ត្រា', 'Save Entry')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
