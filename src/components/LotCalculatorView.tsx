import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  Coins,
  Layers,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  formatPercent,
  formatUSD,
} from '../utils/tradingMath';
import { NumberInput } from './NumberInput';
import { useLanguage } from '../contexts/LanguageContext';

interface LotCalculatorViewProps {
  currentEquity: number;
  startingCapital: number;
  maxDailyLossPercent: number;
}

type CalcMode = 'PRICE' | 'DISTANCE';
type DistanceUnit = 'USD_POINTS' | 'PIPS';
type TradeSide = 'BUY' | 'SELL';

export const LotCalculatorView: React.FC<LotCalculatorViewProps> = ({
  currentEquity,
  startingCapital,
  maxDailyLossPercent,
}) => {
  const { t } = useLanguage();
  const [balance, setBalance] = useState<number>(Math.max(10, Math.round(currentEquity)));
  const [riskMode, setRiskMode] = useState<'PERCENT' | 'FIXED_USD'>('PERCENT');
  const [riskPercent, setRiskPercent] = useState<number>(1);
  const [riskFixedUSD, setRiskFixedUSD] = useState<number>(50);

  const [calcMode, setCalcMode] = useState<CalcMode>('PRICE');
  const [side, setSide] = useState<TradeSide>('BUY');
  const [entryPrice, setEntryPrice] = useState<number>(2680);
  const [stopLossPrice, setStopLossPrice] = useState<number>(2675);
  const [takeProfitPrice, setTakeProfitPrice] = useState<number>(2690);

  const [distanceUnit, setDistanceUnit] = useState<DistanceUnit>('USD_POINTS');
  const [slDistanceInput, setSlDistanceInput] = useState<number>(5);
  const [leverage, setLeverage] = useState<number>(2000);
  const [contractOz, setContractOz] = useState<number>(100); // 100 oz = Standard XAUUSD Lot

  // Compute Risk USD and Risk %
  const effectiveRiskUSD =
    riskMode === 'PERCENT' ? (balance * riskPercent) / 100 : riskFixedUSD;
  const effectiveRiskPercent =
    balance > 0 ? (effectiveRiskUSD / balance) * 100 : 0;

  // Compute SL distance in Gold $ move and Pips (1.00 move = 10 pips)
  const { slGoldMove, slPips, tpGoldMove, tpPips, isPriceValid, actualRR } = useMemo(() => {
    if (calcMode === 'PRICE') {
      const slDiff =
        side === 'BUY' ? entryPrice - stopLossPrice : stopLossPrice - entryPrice;
      const tpDiff =
        side === 'BUY' ? takeProfitPrice - entryPrice : entryPrice - takeProfitPrice;
      const valid = entryPrice > 0 && slDiff > 0;
      const move = valid ? slDiff : 0;
      const tpMove = tpDiff > 0 ? tpDiff : 0;
      return {
        slGoldMove: move,
        slPips: move * 10,
        tpGoldMove: tpMove,
        tpPips: tpMove * 10,
        isPriceValid: valid,
        actualRR: move > 0 && tpMove > 0 ? tpMove / move : 0,
      };
    }

    const move =
      distanceUnit === 'USD_POINTS' ? slDistanceInput : slDistanceInput / 10;
    return {
      slGoldMove: Math.max(0, move),
      slPips: Math.max(0, move * 10),
      tpGoldMove: Math.max(0, move * 2),
      tpPips: Math.max(0, move * 20),
      isPriceValid: move > 0,
      actualRR: 2,
    };
  }, [
    calcMode,
    side,
    entryPrice,
    stopLossPrice,
    takeProfitPrice,
    distanceUnit,
    slDistanceInput,
  ]);

  // XAUUSD Lot formula:
  // Risk ($) = Lot * ContractOz * slGoldMove ($)
  // => Lot = Risk ($) / (ContractOz * slGoldMove)
  const rawLot =
    slGoldMove > 0 && contractOz > 0
      ? effectiveRiskUSD / (contractOz * slGoldMove)
      : 0;
  const recommendedLot = Math.floor(rawLot * 100) / 100; // Safe floor to 0.01 lot
  const exactLot = rawLot;
  const actualRiskAtFloorLot = recommendedLot * contractOz * slGoldMove;

  const refPrice = entryPrice > 0 ? entryPrice : 2680;
  const requiredMargin =
    leverage > 0 ? (recommendedLot * contractOz * refPrice) / leverage : 0;
  const marginRatioPct = balance > 0 ? (requiredMargin / balance) * 100 : 0;

  const isOverDailyLimit = effectiveRiskPercent > maxDailyLossPercent;
  const isHighRisk = effectiveRiskPercent >= 3;

  const rrRows = [1, 1.5, 2, 3, 4, 5].map((rr) => {
    const tpMove = slGoldMove * rr;
    const tpPipsVal = tpMove * 10;
    const profitUSD = actualRiskAtFloorLot > 0 ? actualRiskAtFloorLot * rr : effectiveRiskUSD * rr;
    const gainPct = balance > 0 ? (profitUSD / balance) * 100 : 0;
    const targetPrice =
      calcMode === 'PRICE' && entryPrice > 0
        ? side === 'BUY'
          ? entryPrice + tpMove
          : entryPrice - tpMove
        : null;
    return { rr, tpMove, tpPipsVal, profitUSD, gainPct, targetPrice };
  });

  return (
    <div className="space-y-6">
      {/* Header Banner Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 text-white flex items-center justify-center shrink-0">
            <Calculator className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              {t(
                'ម៉ាស៊ីនគណនា Lot Size & ហានិភ័យ (XAUUSD Gold Calculator)',
                'XAUUSD Gold Lot Size & Risk Calculator',
              )}
            </h1>
            <p className="text-xs text-slate-500">
              {t(
                'គណនាទំហំ Lot ច្បាស់លាស់តាមតម្លៃ Entry/SL ឬចម្ងាយ Pips ដើម្បីគ្រប់គ្រងហានិភ័យ និងគណនា Margin ស្វ័យប្រវត្តិ',
                'Calculate exact Lot Size from Entry/SL prices or Pips distance with auto Margin & R:R targets',
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setBalance(Math.max(1, Number(currentEquity.toFixed(2))))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {t('ប្រើសមតុល្យបច្ចុប្បន្ន', 'Use Current Equity')} ({formatUSD(currentEquity)})
          </button>
          <button
            onClick={() => setBalance(Math.max(1, Number(startingCapital.toFixed(2))))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {t('ប្រើដើមទុនគោល', 'Use Starting Capital')} ({formatUSD(startingCapital)})
          </button>
        </div>
      </div>

      {/* Main 2-Column Calculator Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Inputs Panel (7 cols) */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
          {/* Account & Contract Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t('សមតុល្យគណនី Balance ($)', 'Account Balance ($)')}
              </label>
              <NumberInput
                min={1}
                step="any"
                value={balance}
                onChange={setBalance}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono tabular-nums text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t('ប្រភេទគណនី (Contract Size)', 'Account Contract Size')}
              </label>
              <select
                value={contractOz}
                onChange={(e) => setContractOz(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value={100}>Standard (1 Lot = 100 oz)</option>
                <option value={10}>Mini (1 Lot = 10 oz)</option>
                <option value={1}>Cent / Micro (1 Lot = 1 oz)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t('អានុភាព Leverage', 'Account Leverage')}
              </label>
              <select
                value={leverage}
                onChange={(e) => setLeverage(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value={100}>1 : 100</option>
                <option value={200}>1 : 200</option>
                <option value={500}>1 : 500</option>
                <option value={1000}>1 : 1000</option>
                <option value={2000}>1 : 2000</option>
              </select>
            </div>
          </div>

          {/* Risk Selection */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-800">
                {t('កម្រិតហានិភ័យដែលហ៊ានខាត (Risk per Trade)', 'Risk per Trade')}
              </label>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setRiskMode('PERCENT')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    riskMode === 'PERCENT'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  {t('គិតជា %', 'By %')}
                </button>
                <button
                  type="button"
                  onClick={() => setRiskMode('FIXED_USD')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    riskMode === 'FIXED_USD'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  {t('គិតជា $ ថេរ', 'Fixed $')}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              {riskMode === 'PERCENT' ? (
                <div>
                  <NumberInput
                    min={0.05}
                    max={50}
                    step="any"
                    value={riskPercent}
                    onChange={setRiskPercent}
                    className="w-full px-3 py-2 rounded-xl border border-rose-300 bg-rose-50/30 font-mono tabular-nums text-sm font-bold text-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
              ) : (
                <div>
                  <NumberInput
                    min={0.5}
                    step="any"
                    value={riskFixedUSD}
                    onChange={setRiskFixedUSD}
                    className="w-full px-3 py-2 rounded-xl border border-rose-300 bg-rose-50/30 font-mono tabular-nums text-sm font-bold text-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                {[0.5, 1, 1.5, 2, 3, 5].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => {
                      setRiskMode('PERCENT');
                      setRiskPercent(pct);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold border transition-colors cursor-pointer ${
                      riskMode === 'PERCENT' && riskPercent === pct
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* SL Calculation Mode */}
          <div className="pt-4 border-t border-slate-100 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-800">
                {t('វិធីគណនាចម្ងាយ Stop Loss', 'Stop Loss Input Method')}
              </label>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setCalcMode('PRICE')}
                  className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                    calcMode === 'PRICE'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  {t('តាមតម្លៃ Entry / SL ផ្ទាល់', 'By Entry / SL Price')}
                </button>
                <button
                  type="button"
                  onClick={() => setCalcMode('DISTANCE')}
                  className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                    calcMode === 'DISTANCE'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  {t('តាមចម្ងាយ $ ឬ Pips', 'By $ Move or Pips')}
                </button>
              </div>
            </div>

            {calcMode === 'PRICE' ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSide('BUY');
                      if (stopLossPrice >= entryPrice) {
                        setStopLossPrice(Number((entryPrice - 5).toFixed(2)));
                      }
                      if (takeProfitPrice <= entryPrice) {
                        setTakeProfitPrice(Number((entryPrice + 10).toFixed(2)));
                      }
                    }}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                      side === 'BUY'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <ArrowUpRight className="w-4 h-4" />
                    BUY (Long XAUUSD)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSide('SELL');
                      if (stopLossPrice <= entryPrice) {
                        setStopLossPrice(Number((entryPrice + 5).toFixed(2)));
                      }
                      if (takeProfitPrice >= entryPrice) {
                        setTakeProfitPrice(Number((entryPrice - 10).toFixed(2)));
                      }
                    }}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                      side === 'SELL'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <ArrowDownRight className="w-4 h-4" />
                    SELL (Short XAUUSD)
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t('តម្លៃចូល Entry Price', 'Entry Price')}
                    </label>
                    <NumberInput
                      min={1}
                      step="any"
                      value={entryPrice}
                      onChange={setEntryPrice}
                      className="w-full px-3 py-2 rounded-xl border border-indigo-300 font-mono tabular-nums text-sm font-bold text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-rose-700 mb-1.5">
                      {t('តម្លៃកាត់ខាត Stop Loss', 'Stop Loss Price')}
                    </label>
                    <NumberInput
                      min={1}
                      step="any"
                      value={stopLossPrice}
                      onChange={setStopLossPrice}
                      className="w-full px-3 py-2 rounded-xl border border-rose-300 font-mono tabular-nums text-sm font-bold text-rose-800 focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-emerald-700 mb-1.5">
                      {t('តម្លៃយកចំណេញ Take Profit', 'Take Profit Price')}
                    </label>
                    <NumberInput
                      min={1}
                      step="any"
                      value={takeProfitPrice}
                      onChange={setTakeProfitPrice}
                      className="w-full px-3 py-2 rounded-xl border border-emerald-300 font-mono tabular-nums text-sm font-bold text-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {!isPriceValid && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {side === 'BUY'
                      ? t(
                          'សម្រាប់ BUY៖ តម្លៃ Stop Loss ត្រូវតែទាបជាងតម្លៃ Entry!',
                          'For BUY: Stop Loss price must be lower than Entry price!',
                        )
                      : t(
                          'សម្រាប់ SELL៖ តម្លៃ Stop Loss ត្រូវតែខ្ពស់ជាងតម្លៃ Entry!',
                          'For SELL: Stop Loss price must be higher than Entry price!',
                        )}
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t('ខ្នាត Stop Loss', 'Stop Loss Unit')}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDistanceUnit('USD_POINTS')}
                      className={`py-2 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                        distanceUnit === 'USD_POINTS'
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {t('$ ចលនាមាស', '$ Gold Move')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDistanceUnit('PIPS')}
                      className={`py-2 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                        distanceUnit === 'PIPS'
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      Pips (1$ = 10 Pips)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-amber-700 mb-1.5">
                    {t('ចម្ងាយ Stop Loss', 'Stop Loss Distance')} ({distanceUnit === 'USD_POINTS' ? '$' : 'Pips'})
                  </label>
                  <NumberInput
                    min={0.1}
                    step="any"
                    value={slDistanceInput}
                    onChange={setSlDistanceInput}
                    className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-amber-50/30 font-mono tabular-nums text-sm font-bold text-amber-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Result Panel (5 cols) */}
        <div className="lg:col-span-5 space-y-5">
          {/* Primary Vibrant Output Card */}
          <div className="rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 text-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-2 mb-4">
              <span className="text-xs font-semibold text-white/85">
                {t('ទំហំ Lot សុវត្ថិភាពដែលគួរប្រើ', 'Recommended Safe Lot Size')}
              </span>
              <span className="text-xs font-mono text-white/90">
                Exact: {exactLot.toFixed(3)} Lot
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-4 pb-5 border-b border-white/20">
              <div>
                <div className="text-5xl font-extrabold font-mono tabular-nums tracking-tight">
                  {recommendedLot.toFixed(2)}
                </div>
                <div className="text-xs text-white/85 mt-1">
                  Recommended Lot Size ({contractOz} oz/Lot)
                </div>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="text-xl font-bold text-rose-200">
                  -{formatUSD(actualRiskAtFloorLot > 0 ? actualRiskAtFloorLot : effectiveRiskUSD)}
                </div>
                <div className="text-xs text-white/85">
                  Risk {effectiveRiskPercent.toFixed(2)}% · SL {slGoldMove.toFixed(2)}$ ({slPips.toFixed(0)} Pips)
                </div>
              </div>
            </div>

            {/* Split Lot & Margin Row */}
            <div className="grid grid-cols-3 gap-3 pt-4 text-center font-mono tabular-nums">
              <div>
                <div className="text-[11px] font-sans text-white/80">{t('បំបែក 2 ជើង', 'Split 2 Orders')}</div>
                <div className="text-sm font-bold mt-0.5">
                  2 × {(recommendedLot / 2).toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-sans text-white/80">{t('បំបែក 3 ជើង', 'Split 3 Orders')}</div>
                <div className="text-sm font-bold mt-0.5">
                  3 × {(recommendedLot / 3).toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-sans text-white/80">{t('Margin ប្រើប្រាស់', 'Required Margin')}</div>
                <div className="text-sm font-bold mt-0.5 text-amber-200">
                  {formatUSD(requiredMargin)}
                </div>
              </div>
            </div>
          </div>

          {/* Safety Guardrail & Quick Stats Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <div className="flex items-start gap-3">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  isOverDailyLimit
                    ? 'bg-rose-50 text-rose-600'
                    : isHighRisk
                    ? 'bg-amber-50 text-amber-600'
                    : 'bg-emerald-50 text-emerald-600'
                }`}
              >
                {isOverDailyLimit || isHighRisk ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <ShieldCheck className="w-5 h-5" />
                )}
              </div>
              <div className="text-xs space-y-1">
                <div className="font-bold text-slate-900">
                  {isOverDailyLimit
                    ? t(
                        `ប្រយ័ត្ន! ហានិភ័យលើសដែនកំណត់ប្រចាំថ្ងៃ (${maxDailyLossPercent}%)`,
                        `Warning! Risk exceeds Max Daily Loss (${maxDailyLossPercent}%)`,
                      )
                    : isHighRisk
                    ? t(
                        'ហានិភ័យមធ្យម-ខ្ពស់ (គួររក្សា 1% - 2% ក្នុង ១ Order)',
                        'Medium-High Risk (Keep 1% - 2% per trade)',
                      )
                    : t(
                        'ការគ្រប់គ្រងហានិភ័យល្អប្រសើរ និងសុវត្ថិភាព',
                        'Optimal & Safe Risk Management',
                      )}
                </div>
                <p className="text-slate-600">
                  {t(
                    `Margin ត្រូវការ ${formatUSD(requiredMargin)} (${marginRatioPct.toFixed(1)}% នៃដើមទុននៅ Leverage 1:${leverage})។`,
                    `Required Margin ${formatUSD(requiredMargin)} (${marginRatioPct.toFixed(1)}% of balance at 1:${leverage}).`,
                  )}
                  {calcMode === 'PRICE' && actualRR > 0 && (
                    <>
                      {' '}
                      {t('ផលធៀប R:R នៃ TP របស់អ្នកគឺ', 'Your TP Risk-to-Reward ratio is')}{' '}
                      <strong className="text-indigo-700 font-mono">1 : {actualRR.toFixed(2)}</strong>{' '}
                      ({t('ចំណេញរំពឹងទុក', 'est. profit')}{' '}
                      <strong className="text-emerald-600 font-mono">
                        +{formatUSD(recommendedLot * contractOz * tpGoldMove)}
                      </strong>
                      , {tpPips.toFixed(0)} Pips).
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
              <div className="p-2.5 rounded-xl bg-slate-50">
                <span className="text-slate-500 font-sans block">
                  {t('តម្លៃក្នុង 0.01 Lot (នៅ SL នេះ)', 'Risk per 0.01 Lot (at SL)')}
                </span>
                <span className="font-bold text-slate-900">
                  {formatUSD(0.01 * contractOz * slGoldMove)}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50">
                <span className="text-slate-500 font-sans block">
                  {t('តម្លៃក្នុង 0.10 Lot (នៅ SL នេះ)', 'Risk per 0.10 Lot (at SL)')}
                </span>
                <span className="font-bold text-slate-900">
                  {formatUSD(0.1 * contractOz * slGoldMove)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Take Profit R:R Ladder Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Coins className="w-5 h-5 text-amber-500" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {t(
                  'តារាងគោលដៅ Take Profit តាមសមាមាត្រ Risk-to-Reward (R:R Ladder)',
                  'Take Profit R:R Target Ladder',
                )}
              </h3>
              <p className="text-xs text-slate-500">
                {t(
                  `គណនាដោយផ្អែកលើ ${recommendedLot.toFixed(2)} Lot និង Stop Loss ${slGoldMove.toFixed(2)}$ (${slPips.toFixed(0)} Pips)`,
                  `Calculated from ${recommendedLot.toFixed(2)} Lot & Stop Loss $${slGoldMove.toFixed(2)} (${slPips.toFixed(0)} Pips)`,
                )}
              </p>
            </div>
          </div>
          <Layers className="w-4 h-4 text-slate-400" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-4">{t('សមាមាត្រ R:R', 'R:R Ratio')}</th>
                {calcMode === 'PRICE' && <th className="py-2.5 px-4 text-right">{t('តម្លៃ TP Price', 'TP Price')}</th>}
                <th className="py-2.5 px-4 text-right">{t('ចម្ងាយមាស ($)', 'Gold Move ($)')}</th>
                <th className="py-2.5 px-4 text-right">{t('ចម្ងាយ Pips', 'Pips')}</th>
                <th className="py-2.5 px-4 text-right">{t('ប្រាក់ចំណេញរំពឹងទុក ($)', 'Projected Profit ($)')}</th>
                <th className="py-2.5 px-4 text-right">{t('កំណើនគណនី (%)', 'Account Gain (%)')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {rrRows.map((row) => (
                <tr key={row.rr} className="hover:bg-slate-50/80">
                  <td className="py-2.5 px-4 font-bold text-indigo-700">
                    1 : {row.rr}
                    {row.rr === 2 && (
                      <span className="ml-2 font-sans text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-0.5">
                        <CheckCircle2 className="w-3 h-3" /> {t('ណែនាំ', 'Recommended')}
                      </span>
                    )}
                  </td>
                  {calcMode === 'PRICE' && (
                    <td className="py-2.5 px-4 text-right font-bold text-slate-900">
                      {row.targetPrice !== null ? row.targetPrice.toFixed(2) : '-'}
                    </td>
                  )}
                  <td className="py-2.5 px-4 text-right text-slate-700">
                    ${row.tpMove.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-4 text-right text-slate-600">
                    {row.tpPipsVal.toFixed(0)} pips
                  </td>
                  <td className="py-2.5 px-4 text-right font-bold text-emerald-600">
                    +{formatUSD(row.profitUSD)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-semibold text-emerald-700">
                    {formatPercent(row.gainPct, true)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
