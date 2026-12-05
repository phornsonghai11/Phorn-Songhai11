import React, { useState } from 'react';
import { Briefcase, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { AccountType, CurrencySettings, TradingAccount } from '../types/trading';
import {
  formatPrimaryMoney,
  getAccountTypeLabel,
  getDefaultTargetSettings,
} from '../utils/tradingMath';
import { NumberInput } from './NumberInput';
import { useLanguage } from '../contexts/LanguageContext';

interface AccountModalProps {
  isOpen: boolean;
  accounts: TradingAccount[];
  activeAccountId: string;
  currency: CurrencySettings;
  onClose: () => void;
  onSelectAccount: (accountId: string) => void;
  onCreateAccount: (account: TradingAccount) => void;
  onUpdateAccount: (id: string, patch: Partial<TradingAccount>) => void;
  onDeleteAccount: (id: string) => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  accounts,
  activeAccountId,
  currency,
  onClose,
  onSelectAccount,
  onCreateAccount,
  onUpdateAccount,
  onDeleteAccount,
}) => {
  const { lang, t } = useLanguage();
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<AccountType>(AccountType.REAL);
  const [broker, setBroker] = useState('');
  const [startingCapital, setStartingCapital] = useState<number>(1000);
  const [editingId, setEditingId] = useState<string | null>(null);

  if (!isOpen) return null;

  const startEdit = (acc: TradingAccount) => {
    setEditingId(acc.id);
    setName(acc.name);
    setAccountType(acc.accountType);
    setBroker(acc.broker);
    setStartingCapital(acc.startingCapital);
  };

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setAccountType(AccountType.REAL);
    setBroker('');
    setStartingCapital(1000);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;

    if (editingId) {
      onUpdateAccount(editingId, {
        name: cleanName.slice(0, 80),
        accountType,
        broker: broker.trim().slice(0, 80),
        startingCapital: Math.max(1, startingCapital),
      });
      resetForm();
      return;
    }

    const newAccount: TradingAccount = {
      id: `acc-${Date.now()}`,
      name: cleanName.slice(0, 80),
      accountType,
      broker: broker.trim().slice(0, 80) || 'Exness / Standard',
      ...getDefaultTargetSettings(Math.max(1, startingCapital)),
    };
    onCreateAccount(newAccount);
    onSelectAccount(newAccount.id);
    resetForm();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden">
        <div className="px-6 py-4 bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Briefcase className="w-5 h-5" />
            <div>
              <h2 className="text-base font-bold">
                {t('គ្រប់គ្រងគណនី Trading ច្រើន (Multi-Account)', 'Multi-Account Manager')}
              </h2>
              <p className="text-xs text-white/85">
                {t(
                  'ញែកគណនី Real, Cent, Prop Firm (FTMO/FundedNext) ឬ Demo ដាច់ដោយឡែកពីគ្នា',
                  'Keep Real, Cent, Prop Firm (FTMO/FundedNext) & Demo accounts cleanly separated',
                )}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/20 transition-colors cursor-pointer"
            aria-label={t('បិទ', 'Close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Existing Accounts List */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-slate-700">
              {t(`បញ្ជីគណនីរបស់អ្នក (${accounts.length})`, `Your Accounts (${accounts.length})`)}
            </h3>
            {accounts.map((acc) => {
              const isActive = acc.id === activeAccountId;
              return (
                <div
                  key={acc.id}
                  className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 transition-all ${
                    isActive
                      ? 'border-indigo-500 bg-indigo-50/50'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectAccount(acc.id);
                      onClose();
                    }}
                    className="flex-1 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{acc.name}</span>
                      {isActive && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700">
                          <Check className="w-3.5 h-3.5" /> {t('កំពុងប្រើ', 'Active')}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                      {getAccountTypeLabel(acc.accountType, lang)} · {acc.broker || '-'} ·{' '}
                      {t('ដើមទុន', 'Capital')}{' '}
                      <strong className="text-slate-800">
                        {formatPrimaryMoney(acc.startingCapital, currency)}
                      </strong>
                    </div>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEdit(acc)}
                      title={t('កែសម្រួលគណនី', 'Edit Account')}
                      className="p-2 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    {accounts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteAccount(acc.id)}
                        title={t('លុបគណនី', 'Delete Account')}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Add / Edit Account Form */}
          <form
            onSubmit={handleSubmit}
            className="pt-4 border-t border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingId ? t('កែសម្រួលគណនី', 'Edit Account') : t('បង្កើតគណនីថ្មី', 'Create New Account')}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  {t('បោះបង់ការកែប្រែ', 'Cancel Edit')}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('ឈ្មោះគណនី *', 'Account Name *')}
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('ឧ. Exness Gold Real ឬ FTMO 50K', 'e.g. Exness Gold Real or FTMO 50K')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('ប្រភេទគណនី', 'Account Type')}
                </label>
                <select
                  value={accountType}
                  onChange={(e) => setAccountType(e.target.value as AccountType)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value={AccountType.REAL}>{getAccountTypeLabel(AccountType.REAL, lang)}</option>
                  <option value={AccountType.PROP_FIRM}>{getAccountTypeLabel(AccountType.PROP_FIRM, lang)}</option>
                  <option value={AccountType.CENT}>{getAccountTypeLabel(AccountType.CENT, lang)}</option>
                  <option value={AccountType.DEMO}>{getAccountTypeLabel(AccountType.DEMO, lang)}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('ឈ្មោះ Broker / Prop Firm', 'Broker / Prop Firm')}
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={broker}
                  onChange={(e) => setBroker(e.target.value)}
                  placeholder={t('ឧ. Exness, IC Markets, FTMO...', 'e.g. Exness, IC Markets, FTMO...')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('ដើមទុនចាប់ផ្តើម (USD)', 'Starting Capital (USD)')}
                </label>
                <NumberInput
                  min={1}
                  step="any"
                  value={startingCapital}
                  onChange={setStartingCapital}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono tabular-nums text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {editingId
                  ? t('រក្សាទុកការកែប្រែគណនី', 'Save Account Changes')
                  : t('បន្ថែមគណនីថ្មី', 'Add New Account')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
