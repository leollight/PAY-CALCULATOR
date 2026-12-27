import React, { useEffect, useRef, useState } from 'react';
import {
  CycleComparisonItem,
  CycleRates,
  CycleThresholds,
  PaymentCycle,
} from '../types/payroll';
import { formatCurrency } from '../utils/payrollEngine';

interface SettingsSheetProps {
  cycle: PaymentCycle;
  rates: CycleRates;
  thresholds: CycleThresholds;
  comparison: CycleComparisonItem[];
  isLocked: boolean;
  onUpdateRates: (next: CycleRates, silent?: boolean, targetCycleKey?: string) => boolean;
  onUpdateThresholds: (next: CycleThresholds, silent?: boolean, targetCycleKey?: string) => boolean;
  onSelectCycle: (cycleKey: string) => void;
}

const FORMULA_WORDING_ROWS: { label: string; formula: string }[] = [
  { label: 'Pension Contribution', formula: '(Gross Pay − Pension Threshold) × 5%' },
  { label: 'Pension Tax Relief', formula: '20% × Pension Contribution' },
  { label: 'Pension Deduction', formula: 'Pension Contribution − Pension Tax Relief' },
  { label: 'Employer Contribution', formula: '(Gross Pay − Pension Threshold) × 3%' },
  { label: 'Taxable Income', formula: 'Gross Pay − Tax-free Threshold' },
  { label: 'Income Tax', formula: 'Taxable Income × 20%' },
  { label: 'National Insurance', formula: 'Taxable Income × 8%' },
  { label: 'Net Pay', formula: 'Gross Pay − (Pension Deduction + Income Tax + National Insurance)' },
];

export const SettingsSheet: React.FC<SettingsSheetProps> = React.memo(
  ({
    cycle,
    rates,
    thresholds,
    comparison,
    isLocked,
    onUpdateRates,
    onUpdateThresholds,
    onSelectCycle,
  }) => {
    const [dayRate, setDayRate] = useState(rates.day.toFixed(2));
    const [sleepRate, setSleepRate] = useState(rates.sleep.toFixed(2));
    const [bhRate, setBhRate] = useState(rates.bh.toFixed(2));
    const [taxFree, setTaxFree] = useState(thresholds.tf.toFixed(2));
    const [pensionThresh, setPensionThresh] = useState(thresholds.pt.toFixed(2));
    const dirtyRatesRef = useRef(false);
    const dirtyThresholdsRef = useRef(false);
    const editingRateRef = useRef(false);
    const editingThreshRef = useRef(false);

    useEffect(() => {
      if (!editingRateRef.current) {
        setDayRate(rates.day.toFixed(2));
        setSleepRate(rates.sleep.toFixed(2));
        setBhRate(rates.bh.toFixed(2));
      }
    }, [rates.day, rates.sleep, rates.bh]);

    useEffect(() => {
      if (!editingThreshRef.current) {
        setTaxFree(thresholds.tf.toFixed(2));
        setPensionThresh(thresholds.pt.toFixed(2));
      }
    }, [thresholds.tf, thresholds.pt]);

    const tryLiveRates = (dStr: string, sStr: string, bStr: string) => {
      if (isLocked) return;
      editingRateRef.current = true;
      dirtyRatesRef.current = true;
      const d = parseFloat(dStr);
      const s = parseFloat(sStr);
      const b = parseFloat(bStr);
      if (isFinite(d) && isFinite(s) && isFinite(b) && d > 0 && s > 0 && b > 0) {
        onUpdateRates(
          {
            day: Math.round(d * 100) / 100,
            sleep: Math.round(s * 100) / 100,
            bh: Math.round(b * 100) / 100,
          },
          true,
          cycle.startKey
        );
      }
    };

    const tryLiveThresholds = (tfStr: string, ptStr: string) => {
      if (isLocked) return;
      editingThreshRef.current = true;
      dirtyThresholdsRef.current = true;
      const tf = parseFloat(tfStr);
      const pt = parseFloat(ptStr);
      if (isFinite(tf) && isFinite(pt) && tf >= 0 && pt >= 0) {
        onUpdateThresholds(
          {
            tf: Math.round(tf * 100) / 100,
            pt: Math.round(pt * 100) / 100,
          },
          true,
          cycle.startKey
        );
      }
    };

    const commitRatesOnBlur = () => {
      editingRateRef.current = false;
      const d = parseFloat(dayRate);
      const s = parseFloat(sleepRate);
      const b = parseFloat(bhRate);
      if (!isFinite(d) || !isFinite(s) || !isFinite(b) || d <= 0 || s <= 0 || b <= 0) {
        dirtyRatesRef.current = false;
        setDayRate(rates.day.toFixed(2));
        setSleepRate(rates.sleep.toFixed(2));
        setBhRate(rates.bh.toFixed(2));
        return;
      }
      const next = {
        day: Math.round(d * 100) / 100,
        sleep: Math.round(s * 100) / 100,
        bh: Math.round(b * 100) / 100,
      };
      setDayRate(next.day.toFixed(2));
      setSleepRate(next.sleep.toFixed(2));
      setBhRate(next.bh.toFixed(2));
      if (dirtyRatesRef.current) {
        dirtyRatesRef.current = false;
        onUpdateRates(next, false, cycle.startKey);
      }
    };

    const commitThresholdsOnBlur = () => {
      editingThreshRef.current = false;
      const tf = parseFloat(taxFree);
      const pt = parseFloat(pensionThresh);
      if (!isFinite(tf) || !isFinite(pt) || tf < 0 || pt < 0) {
        dirtyThresholdsRef.current = false;
        setTaxFree(thresholds.tf.toFixed(2));
        setPensionThresh(thresholds.pt.toFixed(2));
        return;
      }
      const next = {
        tf: Math.round(tf * 100) / 100,
        pt: Math.round(pt * 100) / 100,
      };
      setTaxFree(next.tf.toFixed(2));
      setPensionThresh(next.pt.toFixed(2));
      if (dirtyThresholdsRef.current) {
        dirtyThresholdsRef.current = false;
        onUpdateThresholds(next, false, cycle.startKey);
      }
    };

    return (
      <div className="w-full overflow-x-hidden pb-3">
        <div className="w-full bg-white shadow-[0_8px_28px_rgba(15,23,42,0.12)] border-[3px] border-black">
          <table className="sheet-grid w-full text-[clamp(11px,0.82vw,12.5px)] leading-tight">
            <colgroup>
              {/* Balanced & identical Column A and Column B widths */}
              <col style={{ width: '22%' }} />
              <col style={{ width: '22%' }} />
              {/* Center blank framed spacer C..E */}
              <col style={{ width: '20%' }} />
              {/* Right 3-cycle summary columns F, G, H */}
              <col style={{ width: '12%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '12%' }} />
            </colgroup>

            <thead>
              <tr>
                <th
                  colSpan={6}
                  className="sheet-header-navy border-[3px] border-black px-4 py-3 text-center text-[clamp(14px,1.25vw,19px)] font-extrabold tracking-[0.06em] text-white"
                >
                  {cycle.title}
                </th>
              </tr>
              <tr className="h-[18px]">
                <td colSpan={6} className="border-x-[3px] border-b-[3px] border-black bg-white" />
              </tr>
            </thead>

            <tbody>
              {/* Row 4: Section Headers */}
              <tr className="h-[34px]">
                <th
                  colSpan={2}
                  className="sheet-header-navy border-[3px] border-black px-3 text-center font-extrabold tracking-[0.06em] text-white"
                >
                  RATES
                </th>
                <td rowSpan={16} className="border-[3px] border-black bg-white" />
                <th className="sheet-header-navy border-[3px] border-black px-2 text-center font-extrabold tracking-[0.04em] text-white">
                  PAYMENT CYCLE
                </th>
                <th className="sheet-header-navy border-[3px] border-black px-2 text-center font-extrabold tracking-[0.04em] text-white">
                  NET PAY
                </th>
                <th className="sheet-header-navy border-[3px] border-black px-2 text-center font-extrabold tracking-[0.04em] text-white">
                  DEDUCTIONS
                </th>
              </tr>

              {/* Row 5: Day Rate + Cycle 0 */}
              <tr className="h-[34px]">
                <td className="border-[3px] border-black bg-white px-3 text-center font-extrabold text-black">
                  Day Rate
                </td>
                <td className="border-[3px] border-black bg-[#f8fafc] p-0 focus-within:bg-blue-50/70">
                  <div className="flex items-center justify-center px-2">
                    <span className="font-num font-extrabold text-slate-600 mr-0.5">£</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      disabled={isLocked}
                      value={dayRate}
                      onChange={(e) => {
                        setDayRate(e.target.value);
                        tryLiveRates(e.target.value, sleepRate, bhRate);
                      }}
                      onBlur={commitRatesOnBlur}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                      }}
                      className="w-24 bg-transparent py-1 text-center font-num font-extrabold text-black outline-none disabled:opacity-55"
                      aria-label="Day Rate"
                    />
                  </div>
                </td>
                {comparison[0] && (
                  <>
                    <td
                      onClick={() => onSelectCycle(comparison[0].cycleKey)}
                      className="border-[3px] border-black bg-white px-2 text-center font-extrabold text-[#0a53a8] hover:underline cursor-pointer"
                    >
                      {comparison[0].label}
                    </td>
                    <td className="border-[3px] border-black bg-white px-2 text-center font-num font-extrabold text-[#00a933]">
                      {formatCurrency(comparison[0].netPay)}
                    </td>
                    <td className="border-[3px] border-black bg-white px-2 text-center font-num font-extrabold text-[#ff0000]">
                      {formatCurrency(comparison[0].deductions)}
                    </td>
                  </>
                )}
              </tr>

              {/* Row 6: Sleep-In Rate + Cycle 1 (Current) */}
              <tr className="h-[34px]">
                <td className="border-[3px] border-black bg-white px-3 text-center font-extrabold text-black">
                  Sleep-In Rate
                </td>
                <td className="border-[3px] border-black bg-[#f8fafc] p-0 focus-within:bg-blue-50/70">
                  <div className="flex items-center justify-center px-2">
                    <span className="font-num font-extrabold text-slate-600 mr-0.5">£</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      disabled={isLocked}
                      value={sleepRate}
                      onChange={(e) => {
                        setSleepRate(e.target.value);
                        tryLiveRates(dayRate, e.target.value, bhRate);
                      }}
                      onBlur={commitRatesOnBlur}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                      }}
                      className="w-24 bg-transparent py-1 text-center font-num font-extrabold text-black outline-none disabled:opacity-55"
                      aria-label="Sleep-In Rate"
                    />
                  </div>
                </td>
                {comparison[1] && (
                  <>
                    <td className="border-[3px] border-black bg-[#b7e1cd] px-2 text-center font-extrabold text-black">
                      {comparison[1].label}
                    </td>
                    <td className="sheet-net-green border-[3px] border-black px-2 text-center font-num font-extrabold text-white">
                      {formatCurrency(comparison[1].netPay)}
                    </td>
                    <td className="sheet-ded-red border-[3px] border-black px-2 text-center font-num font-extrabold text-white">
                      {formatCurrency(comparison[1].deductions)}
                    </td>
                  </>
                )}
              </tr>

              {/* Row 7: Bank Holiday Rate + Cycle 2 */}
              <tr className="h-[34px]">
                <td className="border-[3px] border-black bg-white px-3 text-center font-extrabold text-black">
                  Bank Holiday Rate
                </td>
                <td className="border-[3px] border-black bg-[#f8fafc] p-0 focus-within:bg-blue-50/70">
                  <div className="flex items-center justify-center px-2">
                    <span className="font-num font-extrabold text-slate-600 mr-0.5">£</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      disabled={isLocked}
                      value={bhRate}
                      onChange={(e) => {
                        setBhRate(e.target.value);
                        tryLiveRates(dayRate, sleepRate, e.target.value);
                      }}
                      onBlur={commitRatesOnBlur}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                      }}
                      className="w-24 bg-transparent py-1 text-center font-num font-extrabold text-black outline-none disabled:opacity-55"
                      aria-label="Bank Holiday Rate"
                    />
                  </div>
                </td>
                {comparison[2] && (
                  <>
                    <td
                      onClick={() => onSelectCycle(comparison[2].cycleKey)}
                      className="border-[3px] border-black bg-white px-2 text-center font-extrabold text-[#0a53a8] hover:underline cursor-pointer"
                    >
                      {comparison[2].label}
                    </td>
                    <td className="border-[3px] border-black bg-white px-2 text-center font-num font-extrabold text-[#00a933]">
                      {formatCurrency(comparison[2].netPay)}
                    </td>
                    <td className="border-[3px] border-black bg-white px-2 text-center font-num font-extrabold text-[#ff0000]">
                      {formatCurrency(comparison[2].deductions)}
                    </td>
                  </>
                )}
              </tr>

              {/* Row 8: Blank spacer on A:B + Clean empty framed F8:H19 */}
              <tr className="h-[18px]">
                <td colSpan={2} className="border-[3px] border-black bg-white" />
                <td colSpan={3} rowSpan={12} className="border-[3px] border-black bg-white" />
              </tr>

              {/* Row 9: FORMULA USED Header */}
              <tr className="h-[34px]">
                <th
                  colSpan={2}
                  className="sheet-header-navy border-[3px] border-black px-3 text-center font-extrabold tracking-[0.06em] text-white"
                >
                  FORMULA USED
                </th>
              </tr>

              {/* Row 10: Tax-free Threshold */}
              <tr className="h-[34px]">
                <td className="border-[3px] border-black bg-white px-3 text-center font-extrabold text-black">
                  Tax-free Threshold
                </td>
                <td className="border-[3px] border-black bg-[#f8fafc] p-0 focus-within:bg-blue-50/70">
                  <div className="flex items-center justify-center px-2">
                    <span className="font-num font-extrabold text-slate-600 mr-0.5">£</span>
                    <input
                      type="number"
                      step="0.50"
                      min="0"
                      disabled={isLocked}
                      value={taxFree}
                      onChange={(e) => {
                        setTaxFree(e.target.value);
                        tryLiveThresholds(e.target.value, pensionThresh);
                      }}
                      onBlur={commitThresholdsOnBlur}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                      }}
                      className="w-28 bg-transparent py-1 text-center font-num font-extrabold text-black outline-none disabled:opacity-55"
                      aria-label="Tax-free Threshold"
                    />
                  </div>
                </td>
              </tr>

              {/* Row 11: Pension Threshold */}
              <tr className="h-[34px]">
                <td className="border-[3px] border-black bg-white px-3 text-center font-extrabold text-black">
                  Pension Threshold
                </td>
                <td className="border-[3px] border-black bg-[#f8fafc] p-0 focus-within:bg-blue-50/70">
                  <div className="flex items-center justify-center px-2">
                    <span className="font-num font-extrabold text-slate-600 mr-0.5">£</span>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      disabled={isLocked}
                      value={pensionThresh}
                      onChange={(e) => {
                        setPensionThresh(e.target.value);
                        tryLiveThresholds(taxFree, e.target.value);
                      }}
                      onBlur={commitThresholdsOnBlur}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                      }}
                      className="w-28 bg-transparent py-1 text-center font-num font-extrabold text-black outline-none disabled:opacity-55"
                      aria-label="Pension Threshold"
                    />
                  </div>
                </td>
              </tr>

              {/* Rows 12..19: Text-only labels in Col A, formula wording in Col B, plain white & centred */}
              {FORMULA_WORDING_ROWS.map((fr) => (
                <tr key={fr.label} className="h-[34px]">
                  <td className="border-[3px] border-black bg-white px-3 py-1 text-center font-extrabold text-black">
                    {fr.label}
                  </td>
                  <td className="border-[3px] border-black bg-white px-3 py-1 text-center font-bold text-black">
                    {fr.formula}
                  </td>
                </tr>
              ))}

              {/* Row 20: Clean empty Navy Footer */}
              <tr className="h-[26px]">
                <td colSpan={6} className="sheet-header-navy border-[3px] border-black" />
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  }
);

SettingsSheet.displayName = 'SettingsSheet';
