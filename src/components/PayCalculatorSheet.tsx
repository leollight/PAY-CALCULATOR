import React, { useEffect, useMemo, useState } from 'react';
import {
  BLANK_LABEL,
  CALCULATOR_SHIFT_OPTIONS,
  CalculatorRow,
  CycleComparisonItem,
  CyclePayrollSummary,
  PaymentCycle,
  ShiftType,
} from '../types/payroll';
import { getCycleDates, makeDateKey } from '../utils/dateCycle';
import {
  colorsForShift,
  exactNumber,
  formatCurrency,
} from '../utils/payrollEngine';
import { CycleComparisonBarChart } from './CycleComparisonBarChart';
import { NetPayPieChart } from './NetPayPieChart';
import { DateSelectCell, ShiftSelectCell } from './SheetDropdown';

interface PayCalculatorSheetProps {
  cycle: PaymentCycle;
  payroll: CyclePayrollSummary;
  comparison: CycleComparisonItem[];
  isLocked: boolean;
  showHiddenCols: boolean;
  refreshNonce?: number;
  onSelectShift: (dateKey: string, shift: ShiftType, existingSlot?: 1 | 2, mode?: 'add' | 'edit') => void;
  onMoveShiftDate: (fromDateKey: string, slotIndex: 1 | 2, toDateKey: string) => { ok: boolean; error?: string };
  onClickHours: (row: CalculatorRow) => void;
  onClearRow: (dateKey: string, slotIndex: 1 | 2) => void;
  onSelectCycle: (cycleKey: string) => void;
}

export const PayCalculatorSheet: React.FC<PayCalculatorSheetProps> = React.memo(
  ({
    cycle,
    payroll,
    comparison,
    isLocked,
    showHiddenCols,
    refreshNonce = 0,
    onSelectShift,
    onMoveShiftDate,
    onClickHours,
    onClearRow,
    onSelectCycle,
  }) => {
    const [draftDates, setDraftDates] = useState<Record<number, string>>({});

    // Clear incomplete date-only inputs whenever the user navigates away, changes cycle, locks, or refreshes
    useEffect(() => {
      setDraftDates({});
    }, [cycle.startKey, refreshNonce, isLocked]);

    const firstCycleDateKey = useMemo(() => {
      const dates = getCycleDates(cycle);
      return dates[0] ? makeDateKey(dates[0]) : cycle.startKey;
    }, [cycle]);

    // Always ends 1 blank row after the last filled row; grows on fill and shrinks on clear!
    const inputRowCount = payroll.calculatorRows.length + 1;

    // Exact shared column percentages so frozen 2-row header and scrollable 3-zone body align to the sub-pixel
    const leftPct = showHiddenCols ? '33.4%' : '36.8%';
    const midPct = showHiddenCols ? '42.4%' : '36.2%';
    const spacerPct = showHiddenCols ? '0.8%' : '0.9%';
    const rightPct = showHiddenCols ? '23.4%' : '26.1%';

    const leftSubCols = showHiddenCols
      ? '22.2% 32.9% 12.0% 15.0% 17.9%'
      : '22.5% 32.6% 12.0% 15.0% 17.9%';
    const midSubCols = showHiddenCols
      ? '12.7% 12.0% 12.0% 13.3% 12.7% 11.8% 12.5% 13.0%'
      : '20.2% 20.7% 18.5% 20.4% 20.2%';
    const rightSubCols = showHiddenCols
      ? '45.3% 31.6% 23.1%'
      : '45.6% 31.4% 23.0%';

    const pctOfGross = (val: number): string => {
      if (payroll.grossPay <= 0) return '0.0%';
      return `${((val / payroll.grossPay) * 100).toFixed(1)}%`;
    };

    const netPctVal = payroll.grossPay > 0 ? Math.round(payroll.netPct * 10) / 10 : 0;
    const dedPctVal = payroll.grossPay > 0 ? Math.round((100 - netPctVal) * 10) / 10 : 0;

    const summaryRows: {
      label: string;
      value: string;
      pct: string;
      bgClass: string;
      textClass: string;
    }[] = [
      {
        label: 'Gross Pay',
        value: formatCurrency(payroll.grossPay),
        pct: '-',
        bgClass: 'sheet-gross-teal',
        textClass: 'text-white',
      },
      {
        label: 'Pension Deduction',
        value: formatCurrency(payroll.pensionDeduction),
        pct: pctOfGross(payroll.pensionDeduction),
        bgClass: 'bg-white',
        textClass: 'text-black',
      },
      {
        label: 'Tax',
        value: formatCurrency(payroll.incomeTax),
        pct: pctOfGross(payroll.incomeTax),
        bgClass: 'bg-white',
        textClass: 'text-black',
      },
      {
        label: 'National Insurance',
        value: formatCurrency(payroll.nationalInsurance),
        pct: pctOfGross(payroll.nationalInsurance),
        bgClass: 'bg-white',
        textClass: 'text-black',
      },
      {
        label: 'Total Deductions',
        value: formatCurrency(payroll.totalDeductions),
        pct: `${dedPctVal.toFixed(1)}%`,
        bgClass: 'sheet-ded-red',
        textClass: 'text-white',
      },
      {
        label: 'Net Pay',
        value: formatCurrency(payroll.netPay),
        pct: `${netPctVal.toFixed(1)}%`,
        bgClass: 'sheet-net-green',
        textClass: 'text-white',
      },
    ];

    const handleBlankDateChange = (rowIdx: number, newDateKey: string): string | null => {
      setDraftDates((prev) => ({ ...prev, [rowIdx]: newDateKey }));
      return null;
    };

    const handleBlankShiftChange = (rowIdx: number, rawVal: string) => {
      if (isLocked || !rawVal || rawVal === BLANK_LABEL) return;
      const chosenDate = draftDates[rowIdx] || firstCycleDateKey;
      if (!chosenDate) return;
      setDraftDates((prev) => {
        const copy = { ...prev };
        delete copy[rowIdx];
        return copy;
      });
      onSelectShift(chosenDate, rawVal as ShiftType, undefined, 'add');
    };

    const handleExistingShiftChange = (row: CalculatorRow, rawVal: string) => {
      if (isLocked) return;
      if (!rawVal || rawVal === BLANK_LABEL) {
        onClearRow(row.dateKey, row.slotIndex);
        return;
      }
      onSelectShift(row.dateKey, rawVal as ShiftType, row.slotIndex, 'edit');
    };

    return (
      <div className="w-full overflow-x-hidden">
        <div className="w-full bg-white shadow-[0_8px_28px_rgba(15,23,42,0.12)] border-[3px] border-black text-[clamp(10px,0.78vw,12.5px)] leading-tight">
          {/* FROZEN TOP 2 ROWS — Strictly above the scroll container */}
          <div className="w-full bg-white">
            {/* Row 1: Cycle Title + Cycle Date Range Banner */}
            <div className="flex w-full">
              <div
                className="grid flex-1 min-w-0"
                style={{ gridTemplateColumns: `calc(${leftPct} + ${midPct}) ${spacerPct} ${rightPct}` }}
              >
                <div className="sheet-banner-green border-r-[3px] border-b-[3px] border-black px-3 py-2.5 text-center text-[clamp(14px,1.25vw,19px)] font-extrabold tracking-[0.07em] text-white">
                  {cycle.title}
                </div>
                <div className="border-r-[3px] border-black bg-[#eef2f6]" aria-hidden="true" />
                <div className="sheet-banner-green border-b-[3px] border-black px-2 py-2.5 text-center text-[clamp(10.5px,0.88vw,13.5px)] font-extrabold tracking-[0.05em] text-white flex items-center justify-center">
                  {cycle.dateRangeLabel}
                </div>
              </div>
              {/* 10px gutter cap aligning frozen header with body vertical scrollbar */}
              <div className="sheet-banner-green w-[10px] shrink-0 border-b-[3px] border-black" aria-hidden="true" />
            </div>

            {/* Row 2: Column Headers (Frozen Boundary — vertical scroller begins right below this line) */}
            <div className="flex w-full">
              <div
                className="grid flex-1 min-w-0"
                style={{ gridTemplateColumns: `${leftPct} ${midPct} ${spacerPct} ${rightPct}` }}
              >
                {/* Left A..E Headers */}
                <div className="grid" style={{ gridTemplateColumns: leftSubCols }}>
                  <div className="sheet-header-blue flex h-[36px] items-center justify-center border-r-[3px] border-b-[3px] border-black px-1 text-center font-extrabold tracking-[0.03em] text-white">
                    Date
                  </div>
                  <div className="sheet-header-blue flex h-[36px] items-center justify-center border-r-[3px] border-b-[3px] border-black px-1 text-center font-extrabold tracking-[0.03em] text-white">
                    Shift
                  </div>
                  <div className="sheet-header-blue flex h-[36px] items-center justify-center border-r-[3px] border-b-[3px] border-black px-1 text-center font-extrabold tracking-[0.03em] text-white">
                    Hours
                  </div>
                  <div className="sheet-header-blue flex h-[36px] items-center justify-center border-r-[3px] border-b-[3px] border-black px-1 text-center font-extrabold tracking-[0.03em] text-white">
                    Rate
                  </div>
                  <div className="sheet-header-blue flex h-[36px] items-center justify-center border-r-[3px] border-b-[3px] border-black px-1 text-center font-extrabold tracking-[0.03em] text-white">
                    Amount
                  </div>
                </div>

                {/* Middle F..M Headers */}
                <div className="grid" style={{ gridTemplateColumns: midSubCols }}>
                  <div className="sheet-header-blue flex h-[36px] items-center justify-center border-r-[3px] border-b-[3px] border-black px-1 text-center font-extrabold text-white">
                    Gross pay
                  </div>
                  {showHiddenCols && (
                    <div className="sheet-header-blue flex h-[36px] items-center justify-center border-r-[3px] border-b-[3px] border-black px-0.5 text-center text-[clamp(9px,0.68vw,11px)] font-extrabold text-white">
                      Pension Amt
                    </div>
                  )}
                  {showHiddenCols && (
                    <div className="sheet-header-blue flex h-[36px] items-center justify-center border-r-[3px] border-b-[3px] border-black px-0.5 text-center text-[clamp(9px,0.68vw,11px)] font-extrabold text-white">
                      Pension Relief
                    </div>
                  )}
                  <div className="sheet-header-blue flex h-[36px] items-center justify-center border-r-[3px] border-b-[3px] border-black px-0.5 text-center text-[clamp(9.5px,0.72vw,11.5px)] font-extrabold text-white">
                    Pension Ded.
                  </div>
                  {showHiddenCols && (
                    <div className="sheet-header-blue flex h-[36px] items-center justify-center border-r-[3px] border-b-[3px] border-black px-0.5 text-center text-[clamp(9px,0.68vw,11px)] font-extrabold text-white">
                      Employer
                    </div>
                  )}
                  <div className="sheet-header-blue flex h-[36px] items-center justify-center border-r-[3px] border-b-[3px] border-black px-1 text-center font-extrabold text-white">
                    Tax
                  </div>
                  <div className="sheet-header-blue flex h-[36px] items-center justify-center border-r-[3px] border-b-[3px] border-black px-0.5 text-center text-[clamp(9.5px,0.72vw,11.5px)] font-extrabold text-white">
                    National Ins.
                  </div>
                  <div className="sheet-header-blue flex h-[36px] items-center justify-center border-r-[3px] border-b-[3px] border-black px-1 text-center font-extrabold text-white">
                    Net Pay
                  </div>
                </div>

                {/* Spacer Col N */}
                <div className="border-r-[3px] border-black bg-[#eef2f6]" aria-hidden="true" />

                {/* Right O..Q Headers */}
                <div className="grid" style={{ gridTemplateColumns: rightSubCols }}>
                  <div className="sheet-header-blue col-span-2 flex h-[36px] items-center justify-center border-r-[3px] border-b-[3px] border-black px-2 text-center font-extrabold tracking-[0.06em] text-white">
                    SUMMARY
                  </div>
                  <div className="sheet-header-blue flex h-[36px] items-center justify-center border-b-[3px] border-black px-1 text-center text-[clamp(9.5px,0.72vw,11.5px)] font-extrabold text-white">
                    Percent %
                  </div>
                </div>
              </div>
              {/* 10px gutter cap aligning Row 2 with body vertical scrollbar */}
              <div className="sheet-header-blue w-[10px] shrink-0 border-b-[3px] border-black" aria-hidden="true" />
            </div>
          </div>

          {/* SCROLLABLE BODY — Starts strictly after Row 2 */}
          <div className="w-full max-h-[calc(100vh-236px)] overflow-y-scroll overflow-x-hidden">
            <div
              className="grid w-full items-stretch border-b-[3px] border-black"
              style={{ gridTemplateColumns: `${leftPct} ${midPct} ${spacerPct} ${rightPct}` }}
            >
              {/* LEFT ZONE: Dynamic Input Rows A..E + TOTAL Row */}
              <div className="flex flex-col border-r-[3px] border-black bg-white">
                {Array.from({ length: inputRowCount }).map((_, idx) => {
                  const row = payroll.calculatorRows[idx] || null;
                  const nextRow = payroll.calculatorRows[idx + 1] || null;
                  const isSameDateAsNext = !!(row && nextRow && row.dateKey === nextRow.dateKey);
                  const shiftTheme = row ? colorsForShift(row.shift) : null;
                  const draftDate = draftDates[idx] || '';

                  return (
                    <div
                      key={idx}
                      className={`grid h-[28px] border-black ${
                        isSameDateAsNext ? 'border-b' : 'border-b-[3px]'
                      }`}
                      style={{ gridTemplateColumns: leftSubCols }}
                    >
                      {/* Col A: Interactive Popup Calendar Date Picker */}
                      <div
                        className={`flex items-center justify-center border-r-[3px] border-black text-center font-bold overflow-hidden ${
                          row
                            ? row.isToday
                              ? 'bg-[#ff0000] text-white'
                              : 'bg-[#b7e1cd] text-black'
                            : draftDate
                              ? 'bg-[#b7e1cd] text-black'
                              : 'bg-white text-slate-600'
                        }`}
                      >
                        <DateSelectCell
                          cycle={cycle}
                          ariaLabel={`Row ${idx + 4} date`}
                          disabled={isLocked}
                          value={row ? row.dateKey : draftDate}
                          displayText={row ? row.dateLabel : undefined}
                          isToday={!!row?.isToday}
                          placeholder={!isLocked ? '+ Date' : ''}
                          title={
                            row
                              ? `${row.dateHoverNote}\nClick to open calendar and change date`
                              : isLocked
                                ? 'Cycle is locked'
                                : 'Click to open calendar and pick a cycle date'
                          }
                          onSelectDate={(newDateKey) => {
                            if (row) {
                              const res = onMoveShiftDate(row.dateKey, row.slotIndex, newDateKey);
                              return res.ok ? null : res.error || 'ERR_MOVE_FAILED: Unable to move shift.';
                            }
                            return handleBlankDateChange(idx, newDateKey);
                          }}
                        />
                      </div>

                      {/* Col B: Shift Dropdown */}
                      <div
                        className="flex items-center justify-center border-r-[3px] border-black overflow-hidden"
                        style={
                          shiftTheme
                            ? { backgroundColor: shiftTheme.background, color: shiftTheme.font }
                            : { backgroundColor: '#ffffff', color: '#000000' }
                        }
                      >
                        <ShiftSelectCell
                          ariaLabel={`Row ${idx + 4} shift`}
                          title={
                            row
                              ? row.shiftHoverNote
                              : isLocked
                                ? 'Cycle is locked'
                                : 'Choose shift type'
                          }
                          disabled={isLocked}
                          value={row ? row.shift : ''}
                          options={CALCULATOR_SHIFT_OPTIONS}
                          placeholder={!row && draftDate && !isLocked ? 'Select shift' : ''}
                          onChange={(val) =>
                            row
                              ? handleExistingShiftChange(row, val)
                              : handleBlankShiftChange(idx, val)
                          }
                        />
                      </div>

                      {/* Col C: Hours */}
                      <div
                        className="flex items-center justify-center border-r-[3px] border-black overflow-hidden"
                        style={
                          shiftTheme
                            ? { backgroundColor: shiftTheme.background, color: shiftTheme.hoursFont }
                            : { backgroundColor: '#ffffff', color: '#000000' }
                        }
                        title={
                          row
                            ? `${row.hoursHoverNote}${
                                !isLocked
                                  ? row.isAl
                                    ? '\nClick to edit Annual Leave'
                                    : '\nClick to adjust shift timing'
                                  : ''
                              }`
                            : undefined
                        }
                      >
                        {row ? (
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => onClickHours(row)}
                            className="w-full h-full px-0.5 font-num font-extrabold text-center hover:underline disabled:cursor-default cursor-pointer"
                            style={{ color: shiftTheme?.hoursFont }}
                          >
                            {row.hoursDisplay}
                          </button>
                        ) : null}
                      </div>

                      {/* Col D: Rate */}
                      <div className="flex items-center justify-center border-r-[3px] border-black bg-white px-1 text-center font-num font-bold text-slate-950 truncate">
                        {row ? formatCurrency(row.rate) : ''}
                      </div>

                      {/* Col E: Amount */}
                      <div className="flex items-center justify-center bg-white px-1 text-center font-num font-extrabold text-slate-950 truncate">
                        {row ? (row.amount > 0 || !row.isAl ? formatCurrency(row.amount) : '£0.00') : ''}
                      </div>
                    </div>
                  );
                })}

                {/* TOTAL Row immediately underneath the final blank input row */}
                <div
                  className="grid h-[34px] border-b-[3px] border-black"
                  style={{ gridTemplateColumns: leftSubCols }}
                >
                  <div className="sheet-weekly-gray col-span-4 flex items-center justify-center border-r-[3px] border-black px-2 text-center font-num text-[clamp(11px,0.85vw,13px)] font-extrabold tracking-[0.05em] text-black">
                    TOTAL: {exactNumber(payroll.totalHours)} HOURS
                  </div>
                  <div className="sheet-gross-teal flex items-center justify-center px-1 text-center font-num text-[clamp(11px,0.85vw,13px)] font-extrabold text-white truncate">
                    {formatCurrency(payroll.grossPay)}
                  </div>
                </div>
                <div className="flex-1 bg-white" />
              </div>

              {/* MIDDLE ZONE: Row 4 Payroll Figures + Pie Chart pulled up close underneath */}
              <div className="flex flex-col border-r-[3px] border-black bg-white">
                <div
                  className="grid h-[28px] border-b-[3px] border-black"
                  style={{ gridTemplateColumns: midSubCols }}
                >
                  <div className="sheet-gross-teal flex items-center justify-center border-r-[3px] border-black px-1 text-center font-num font-extrabold text-white truncate">
                    {formatCurrency(payroll.grossPay)}
                  </div>
                  {showHiddenCols && (
                    <div className="flex items-center justify-center border-r-[3px] border-black bg-white px-1 text-center font-num font-bold text-black truncate">
                      {formatCurrency(payroll.pensionContribution)}
                    </div>
                  )}
                  {showHiddenCols && (
                    <div className="flex items-center justify-center border-r-[3px] border-black bg-white px-1 text-center font-num font-bold text-black truncate">
                      {formatCurrency(payroll.pensionTaxRelief)}
                    </div>
                  )}
                  <div className="flex items-center justify-center border-r-[3px] border-black bg-white px-1 text-center font-num font-extrabold text-black truncate">
                    {formatCurrency(payroll.pensionDeduction)}
                  </div>
                  {showHiddenCols && (
                    <div className="flex items-center justify-center border-r-[3px] border-black bg-white px-1 text-center font-num font-bold text-black truncate">
                      {formatCurrency(payroll.employerContribution)}
                    </div>
                  )}
                  <div className="flex items-center justify-center border-r-[3px] border-black bg-white px-1 text-center font-num font-extrabold text-black truncate">
                    {formatCurrency(payroll.incomeTax)}
                  </div>
                  <div className="flex items-center justify-center border-r-[3px] border-black bg-white px-1 text-center font-num font-extrabold text-black truncate">
                    {formatCurrency(payroll.nationalInsurance)}
                  </div>
                  <div className="sheet-net-green flex items-center justify-center px-1 text-center font-num font-extrabold text-white truncate">
                    {formatCurrency(payroll.netPay)}
                  </div>
                </div>

                {/* Pie Chart pulled straight up close to Row 4 figures */}
                <div className="flex-1 flex flex-col justify-start bg-white pt-1">
                  <NetPayPieChart
                    netPay={payroll.netPay}
                    deductions={payroll.totalDeductions}
                    grossPay={payroll.grossPay}
                  />
                </div>
              </div>

              {/* SPACER COLUMN N */}
              <div className="border-r-[3px] border-black bg-[#eef2f6]" aria-hidden="true" />

              {/* RIGHT ZONE: Summary Table O4:Q9 + Bar Chart pulled up close underneath */}
              <div className="flex flex-col bg-white">
                {summaryRows.map((sr) => (
                  <div
                    key={sr.label}
                    className="grid h-[28px] border-b-[3px] border-black"
                    style={{ gridTemplateColumns: rightSubCols }}
                  >
                    <div
                      className={`${sr.bgClass} ${sr.textClass} flex items-center justify-center border-r-[3px] border-black px-1.5 text-center font-extrabold truncate`}
                    >
                      {sr.label}
                    </div>
                    <div
                      className={`${sr.bgClass} ${sr.textClass} flex items-center justify-center border-r-[3px] border-black px-1 text-center font-num font-extrabold truncate`}
                    >
                      {sr.value}
                    </div>
                    <div
                      className={`${sr.bgClass} ${sr.textClass} flex items-center justify-center px-1 text-center font-num font-extrabold truncate`}
                    >
                      {sr.pct}
                    </div>
                  </div>
                ))}

                {/* Bar Chart pulled straight up close below Net Pay */}
                <div className="flex-1 flex flex-col justify-start bg-white pt-1">
                  <CycleComparisonBarChart
                    items={comparison}
                    compact
                    onSelectCycle={onSelectCycle}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
);

PayCalculatorSheet.displayName = 'PayCalculatorSheet';
