import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns3,
  Download,
  FileSpreadsheet,
  Loader2,
  Lock,
  MoreHorizontal,
  RefreshCw,
  RotateCcw,
  Settings as SettingsIcon,
  Table2,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  ActiveSheetTab,
  ANNUAL_LEAVE,
  BLANK_LABEL,
  CALENDAR_SHIFT_OPTIONS,
  CALCULATOR_SHIFT_OPTIONS,
  CalculatorRow,
  CycleComparisonItem,
  CyclePayrollSummary,
  CycleRates,
  CycleStore,
  CycleThresholds,
  OFF,
  PaymentCycle,
  ShiftType,
  SLEEP_IN,
  TRACKED_SHIFTS,
} from '../types/payroll';
import {
  DAYS_PER_WEEK,
  formatDayMonthShort,
  gridCellDate,
  isInCycle,
  makeDateKey,
  middayDate,
  NUMBER_OF_WEEKS,
  parseDateKey,
  sameCalendarDate,
} from '../utils/dateCycle';
import {
  computeWeeklyHours,
  emptyRecord,
  exactNumber,
  formatCurrency,
  isWorkShift,
  normalizeRecord,
} from '../utils/payrollEngine';
import { CycleComparisonBarChart } from './CycleComparisonBarChart';
import { NetPayPieChart } from './NetPayPieChart';
import { DateSelectCell, ShiftSelectCell } from './SheetDropdown';

interface MobilePhoneAppProps {
  isPreview?: boolean;
  activeTab: ActiveSheetTab;
  cycle: PaymentCycle;
  activeStore: CycleStore;
  payroll: CyclePayrollSummary;
  comparison: CycleComparisonItem[];
  rates: CycleRates;
  thresholds: CycleThresholds;
  isLocked: boolean;
  isImporting: boolean;
  isRefreshing: boolean;
  showHiddenCols: boolean;
  refreshNonce: number;
  toast: { title: string; message: string } | null;
  onDismissToast: () => void;
  onTabChange: (tab: ActiveSheetTab) => void;
  onNavigateCycle: (action: 'prev' | 'next' | 'current' | string) => void;
  onToggleLock: () => void;
  onRefresh: () => void;
  onToggleHiddenCols: () => void;
  onTriggerImportSheet: () => void;
  onExportXlsx: () => void;
  onExportBackup: () => void;
  onTriggerRestoreBackup: () => void;
  onOpenClearCycle: () => void;
  onSelectShift: (
    dateKey: string,
    shift: ShiftType,
    slot?: 1 | 2,
    mode?: 'add' | 'edit'
  ) => void;
  onMoveShiftDate: (
    fromDateKey: string,
    slotIndex: 1 | 2,
    toDateKey: string
  ) => { ok: boolean; error?: string };
  onClickCalculatorHours: (row: CalculatorRow) => void;
  onClearCalculatorRow: (dateKey: string, slotIndex: 1 | 2) => void;
  onCalendarSelectShift: (dateKey: string, shift: ShiftType, slot: 1 | 2) => void;
  onClickCalendarHours: (
    dateKey: string,
    slot: 1 | 2,
    shift: ShiftType,
    note: string
  ) => void;
  onClearDateSlot: (dateKey: string, slot: 's1' | 's2' | 'all') => void;
  onUpdateRates: (nextRates: CycleRates, silent?: boolean, targetCycleKey?: string) => boolean;
  onUpdateThresholds: (
    nextThresholds: CycleThresholds,
    silent?: boolean,
    targetCycleKey?: string
  ) => boolean;
}

const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function formatNumericInput(val: number): string {
  return Number.isFinite(val) ? val.toFixed(2) : '0.00';
}

function formatSleepSuffix(sleeps: number): string {
  if (sleeps <= 0) return '';
  return sleeps === 1 ? ' + 1 Sleep' : ` + ${sleeps} Sleeps`;
}

export const MobilePhoneApp: React.FC<MobilePhoneAppProps> = ({
  isPreview = false,
  activeTab,
  cycle,
  activeStore,
  payroll,
  comparison,
  rates,
  thresholds,
  isLocked,
  isImporting,
  isRefreshing,
  showHiddenCols,
  refreshNonce,
  toast,
  onDismissToast,
  onTabChange,
  onNavigateCycle,
  onToggleLock,
  onRefresh,
  onToggleHiddenCols,
  onTriggerImportSheet,
  onExportXlsx,
  onExportBackup,
  onTriggerRestoreBackup,
  onOpenClearCycle,
  onSelectShift,
  onMoveShiftDate,
  onClickCalculatorHours,
  onClearCalculatorRow,
  onCalendarSelectShift,
  onClickCalendarHours,
  onClearDateSlot,
  onUpdateRates,
  onUpdateThresholds,
}) => {
  const [actionsOpen, setActionsOpen] = useState(false);
  const [pendingDate, setPendingDate] = useState('');
  const [selectedWeekIdx, setSelectedWeekIdx] = useState(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Settings local input state (strictly scoped to cycle.startKey)
  const [dayRate, setDayRate] = useState(formatNumericInput(rates.day));
  const [sleepRate, setSleepRate] = useState(formatNumericInput(rates.sleep));
  const [bhRate, setBhRate] = useState(formatNumericInput(rates.bh));
  const [taxFree, setTaxFree] = useState(formatNumericInput(thresholds.tf));
  const [pensionThresh, setPensionThresh] = useState(formatNumericInput(thresholds.pt));

  const editingCycleRef = useRef<string>(cycle.startKey);
  const ratesDirtyRef = useRef(false);
  const thresholdsDirtyRef = useRef(false);

  useEffect(() => {
    editingCycleRef.current = cycle.startKey;
    ratesDirtyRef.current = false;
    thresholdsDirtyRef.current = false;
    setDayRate(formatNumericInput(rates.day));
    setSleepRate(formatNumericInput(rates.sleep));
    setBhRate(formatNumericInput(rates.bh));
    setTaxFree(formatNumericInput(thresholds.tf));
    setPensionThresh(formatNumericInput(thresholds.pt));
  }, [cycle.startKey, rates.day, rates.sleep, rates.bh, thresholds.tf, thresholds.pt]);

  useEffect(() => {
    setPendingDate('');
  }, [cycle.startKey, refreshNonce]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [activeTab, cycle.startKey]);

  const today = useMemo(() => middayDate(new Date()), []);

  const grid = useMemo(() => {
    const weeks: Date[][] = [];
    for (let w = 0; w < NUMBER_OF_WEEKS; w++) {
      const row: Date[] = [];
      for (let d = 0; d < DAYS_PER_WEEK; d++) {
        row.push(gridCellDate(cycle, w, d));
      }
      weeks.push(row);
    }
    return weeks;
  }, [cycle]);

  const weeklyStats = useMemo(() => {
    return grid.map((week, wIdx) => {
      const { hours, sleeps } = computeWeeklyHours(activeStore, cycle, wIdx);
      let shiftCount = 0;
      let firstInCycle: Date | null = null;
      let lastInCycle: Date | null = null;

      for (const dt of week) {
        if (!isInCycle(dt, cycle)) continue;
        if (!firstInCycle) firstInCycle = dt;
        lastInCycle = dt;
        const rec = normalizeRecord(activeStore[makeDateKey(dt)] || emptyRecord());
        if (isWorkShift(rec.s1)) shiftCount++;
        if (isWorkShift(rec.s2)) shiftCount++;
      }

      const hrsWord = hours === 1 ? 'Hour' : 'Hours';
      const label = `${exactNumber(hours)} ${hrsWord}${formatSleepSuffix(sleeps)}`;

      return {
        totalHours: hours,
        sleepCount: sleeps,
        shiftCount,
        label,
        span:
          firstInCycle && lastInCycle
            ? `${formatDayMonthShort(firstInCycle)} – ${formatDayMonthShort(lastInCycle)}`
            : '',
      };
    });
  }, [grid, cycle, activeStore]);

  // Default to the week containing today (if in cycle), else first week with shifts, else week 0
  useEffect(() => {
    const todayWeek = grid.findIndex((week) =>
      week.some((dt) => isInCycle(dt, cycle) && sameCalendarDate(dt, today))
    );
    if (todayWeek >= 0) {
      setSelectedWeekIdx(todayWeek);
      return;
    }
    const firstWithShifts = weeklyStats.findIndex((w) => w.shiftCount > 0);
    setSelectedWeekIdx(firstWithShifts >= 0 ? firstWithShifts : 0);
  }, [cycle.startKey]);

  const commitRates = (dStr = dayRate, sStr = sleepRate, bStr = bhRate) => {
    if (isLocked || !ratesDirtyRef.current) return;
    const d = parseFloat(dStr);
    const s = parseFloat(sStr);
    const b = parseFloat(bStr);
    ratesDirtyRef.current = false;
    const next: CycleRates = {
      day: Number.isFinite(d) && d >= 0 ? d : rates.day,
      sleep: Number.isFinite(s) && s >= 0 ? s : rates.sleep,
      bh: Number.isFinite(b) && b >= 0 ? b : rates.bh,
    };
    setDayRate(formatNumericInput(next.day));
    setSleepRate(formatNumericInput(next.sleep));
    setBhRate(formatNumericInput(next.bh));
    if (next.day !== rates.day || next.sleep !== rates.sleep || next.bh !== rates.bh) {
      onUpdateRates(next, false, editingCycleRef.current);
    }
  };

  const commitThresholds = (tStr = taxFree, pStr = pensionThresh) => {
    if (isLocked || !thresholdsDirtyRef.current) return;
    const t = parseFloat(tStr);
    const p = parseFloat(pStr);
    thresholdsDirtyRef.current = false;
    const next: CycleThresholds = {
      tf: Number.isFinite(t) && t >= 0 ? t : thresholds.tf,
      pt: Number.isFinite(p) && p >= 0 ? p : thresholds.pt,
    };
    setTaxFree(formatNumericInput(next.tf));
    setPensionThresh(formatNumericInput(next.pt));
    if (next.tf !== thresholds.tf || next.pt !== thresholds.pt) {
      onUpdateThresholds(next, false, editingCycleRef.current);
    }
  };

  const grossForPct = payroll.grossPay > 0 ? payroll.grossPay : 0;
  const netPct = grossForPct > 0 ? (payroll.netPay / grossForPct) * 100 : 0;
  const dedPct = grossForPct > 0 ? (payroll.totalDeductions / grossForPct) * 100 : 0;
  const activeWeek = grid[selectedWeekIdx] || grid[0] || [];
  const activeWeekStats = weeklyStats[selectedWeekIdx] || weeklyStats[0];

  const tabs: { id: ActiveSheetTab; label: string; icon: React.ReactNode }[] = [
    { id: 'calculator', label: 'Pay Calc', icon: <Table2 className="h-5 w-5" /> },
    { id: 'calendar', label: 'Calendar', icon: <CalendarIcon className="h-5 w-5" /> },
    { id: 'settings', label: 'Settings', icon: <SettingsIcon className="h-5 w-5" /> },
  ];

  const handlePendingShiftSelect = (val: string) => {
    if (isLocked || !pendingDate) return;
    if (val === BLANK_LABEL) {
      setPendingDate('');
      return;
    }
    const chosenDate = pendingDate;
    setPendingDate('');
    onSelectShift(chosenDate, val as ShiftType, undefined, 'add');
  };

  const handleCalendarDropdownChange = (dateKey: string, slot: 1 | 2, rawVal: string) => {
    if (isLocked) return;
    // Selecting Off in either slot makes BOTH slots Off (matching Sheet B)
    if (rawVal === OFF) {
      onClearDateSlot(dateKey, 'all');
      return;
    }
    if (!rawVal || rawVal === BLANK_LABEL) {
      onClearDateSlot(dateKey, slot === 1 ? 's1' : 's2');
      return;
    }
    onCalendarSelectShift(dateKey, rawVal as ShiftType, slot);
  };

  return (
    <div
      className={`relative flex flex-col bg-[#f1f5f9] text-slate-900 select-none ${
        isPreview ? 'h-full w-full overflow-hidden' : 'min-h-[100dvh] w-full'
      }`}
    >
      {/* Compact Sticky Top Bar (52px — keeps aggregate sticky bars < 14% of viewport) */}
      <header className="sticky top-0 z-30 flex h-[52px] shrink-0 items-center justify-between border-b border-slate-300 bg-white/95 px-1.5 backdrop-blur-md">
        <button
          type="button"
          onClick={() => onNavigateCycle('prev')}
          aria-label="Previous payment cycle"
          className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-800 active:bg-slate-100 cursor-pointer"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => onNavigateCycle('current')}
          title="Tap to jump to current cycle"
          className="flex min-h-[44px] min-w-0 flex-1 flex-col items-center justify-center rounded-xl px-1 active:bg-slate-100 cursor-pointer"
        >
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[14px] font-extrabold tracking-tight text-slate-950">
              {cycle.shortTitle}
            </span>
            {isLocked && <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" />}
          </div>
          <span className="truncate text-[10.5px] font-semibold text-slate-500">
            {cycle.dateRangeLabel}
          </span>
        </button>

        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={() => onNavigateCycle('next')}
            aria-label="Next payment cycle"
            className="flex h-[44px] w-[44px] items-center justify-center rounded-xl text-slate-800 active:bg-slate-100 cursor-pointer"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setActionsOpen(true)}
            aria-label="Cycle actions and import/export"
            className="flex h-[44px] w-[44px] items-center justify-center rounded-xl text-slate-900 active:bg-slate-100 cursor-pointer"
          >
            {isImporting ? (
              <Loader2 className="h-5 w-5 animate-spin text-[#0a53a8]" />
            ) : (
              <MoreHorizontal className="h-5 w-5" />
            )}
          </button>
        </div>
      </header>

      {/* Scrollable Content Canvas */}
      <div
        ref={scrollRef}
        className={`flex-1 overflow-y-auto overflow-x-hidden px-3 pt-3 ${
          isPreview ? 'pb-4' : 'pb-[84px]'
        }`}
      >
        {/* Locked Notice Strip (only when locked) */}
        {isLocked && (
          <div className="mb-3 flex items-center justify-between rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-[12px] font-bold text-amber-950">
              <Lock className="h-4 w-4 shrink-0 text-amber-700" />
              <span>Cycle locked (read-only)</span>
            </div>
            <button
              type="button"
              onClick={onToggleLock}
              className="min-h-[36px] rounded-xl bg-amber-900 px-3 text-[11.5px] font-extrabold text-white active:scale-95 cursor-pointer"
            >
              Unlock
            </button>
          </div>
        )}

        {/* TAB 1: PAY CALCULATOR */}
        {activeTab === 'calculator' && (
          <div className="space-y-3">
            {/* Hero Pay Summary Card */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-slate-500">
                  Net Pay
                </span>
                <span className="font-num tabular-nums text-[12px] font-bold text-slate-600">
                  {exactNumber(payroll.totalHours)} hrs
                </span>
              </div>
              <div className="mt-0.5 font-num tabular-nums text-[30px] font-extrabold leading-tight tracking-tight text-[#00a933]">
                {formatCurrency(payroll.netPay)}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-100 pt-2.5 text-[12px] font-bold text-slate-700">
                <span className="font-num tabular-nums text-[#158466]">
                  Gross {formatCurrency(payroll.grossPay)}
                </span>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span className="font-num tabular-nums text-[#ff0000]">
                  Deductions {formatCurrency(payroll.totalDeductions)}
                </span>
              </div>
            </section>

            {/* Quick Action Strip (Import / Export) */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isImporting}
                onClick={onTriggerImportSheet}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#0a53a8]/30 bg-white px-3 text-[12.5px] font-extrabold text-[#0a53a8] shadow-xs active:scale-[0.98] disabled:opacity-60 cursor-pointer"
              >
                {isImporting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span>{isImporting ? 'Importing...' : 'Import Sheet'}</span>
              </button>
              <button
                type="button"
                onClick={onExportXlsx}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#158466] px-3 text-[12.5px] font-extrabold text-white shadow-xs active:scale-[0.98] cursor-pointer"
              >
                <FileSpreadsheet className="h-4 w-4" />
                <span>Export .xlsx</span>
              </button>
            </div>

            {/* Shifts Ledger Card */}
            <section className="overflow-hidden rounded-2xl border-2 border-slate-900 bg-white shadow-xs">
              <div className="sheet-header-blue flex items-center justify-between border-b-2 border-slate-900 px-3.5 py-2.5 text-white">
                <span className="text-[12px] font-extrabold tracking-[0.06em]">
                  SHIFTS ({payroll.calculatorRows.length})
                </span>
                <span className="text-[11px] font-bold text-blue-100">
                  Tap shift or hours to edit
                </span>
              </div>

              <div className="bg-white">
                {payroll.calculatorRows.length === 0 && (
                  <div className="px-4 py-6 text-center text-[12.5px] font-semibold text-slate-500">
                    No shifts logged yet. Pick a date below to add your first shift.
                  </div>
                )}

                {payroll.calculatorRows.map((row, idx) => {
                  const prevRow = idx > 0 ? payroll.calculatorRows[idx - 1] : null;
                  const sameDateAsPrev = !!prevRow && prevRow.dateKey === row.dateKey;
                  const parsedDt = parseDateKey(row.dateKey);
                  const shortDateText = parsedDt ? formatDayMonthShort(parsedDt) : row.dateLabel;
                  const isSleep = row.shift === SLEEP_IN;
                  const isAL = row.shift === ANNUAL_LEAVE;

                  return (
                    <div
                      key={`${row.dateKey}-${row.slotIndex}`}
                      className={`px-3 py-2.5 ${
                        idx === 0
                          ? ''
                          : sameDateAsPrev
                            ? 'border-t border-slate-200 bg-slate-50/40'
                            : 'border-t-2 border-slate-900'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        {/* Date Selector */}
                        <div
                          className={`w-[104px] shrink-0 rounded-lg border ${
                            row.isToday
                              ? 'border-black bg-[#ff0000]'
                              : 'border-[#7ec4a2] bg-[#b7e1cd]'
                          }`}
                        >
                          <DateSelectCell
                            cycle={cycle}
                            value={row.dateKey}
                            displayText={shortDateText}
                            isToday={row.isToday}
                            disabled={isLocked}
                            touchFriendly
                            ariaLabel={`Change date for ${row.shift}`}
                            onSelectDate={(newKey) => {
                              const res = onMoveShiftDate(row.dateKey, row.slotIndex, newKey);
                              return res.ok ? null : res.error || 'ERR_MOVE_FAILED';
                            }}
                          />
                        </div>

                        {/* Shift Dropdown */}
                        <div className="min-w-0 flex-1">
                          <ShiftSelectCell
                            value={row.shift}
                            options={CALCULATOR_SHIFT_OPTIONS}
                            disabled={isLocked}
                            touchFriendly
                            ariaLabel={`Shift for ${row.dateLabel}`}
                            onChange={(val) => {
                              if (val === BLANK_LABEL) {
                                onClearCalculatorRow(row.dateKey, row.slotIndex);
                                return;
                              }
                              onSelectShift(row.dateKey, val as ShiftType, row.slotIndex, 'edit');
                            }}
                          />
                        </div>
                      </div>

                      {/* Bottom metrics row: Hours button · Rate · Amount */}
                      <div className="mt-2 flex items-center justify-between gap-2 pl-0.5">
                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={() => onClickCalculatorHours(row)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[12px] font-bold text-slate-800 active:bg-slate-200 disabled:opacity-70 cursor-pointer"
                        >
                          <Clock className="h-3.5 w-3.5 text-[#0a53a8]" />
                          <span className="font-num tabular-nums">
                            {isSleep
                              ? 'Sleep-In'
                              : `${row.hours !== null ? exactNumber(row.hours) : row.hoursDisplay} hrs`}
                          </span>
                          {row.note && !isAL && (
                            <span className="font-num text-[11px] font-semibold text-slate-500">
                              · {row.note}
                            </span>
                          )}
                        </button>

                        <div className="flex items-baseline gap-2 font-num tabular-nums">
                          <span className="text-[11px] font-semibold text-slate-500">
                            {formatCurrency(row.rate)}
                          </span>
                          <span className="text-[14px] font-extrabold text-slate-950">
                            {formatCurrency(row.amount)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Single Blank Add-Shift Row */}
                <div className="border-t-2 border-slate-900 bg-[#f8fafc] px-3 py-3">
                  <div className="mb-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.07em] text-slate-500">
                    Add Shift
                  </div>
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-[116px] shrink-0 rounded-lg border ${
                        pendingDate
                          ? 'border-[#7ec4a2] bg-[#b7e1cd]'
                          : 'border-dashed border-slate-400 bg-white'
                      }`}
                    >
                      <DateSelectCell
                        cycle={cycle}
                        value={pendingDate}
                        placeholder="+ Date"
                        disabled={isLocked}
                        touchFriendly
                        ariaLabel="Pick date for new shift"
                        onSelectDate={(key) => {
                          setPendingDate(key);
                          return null;
                        }}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <ShiftSelectCell
                        value=""
                        placeholder={pendingDate ? 'Select shift...' : 'Pick date first'}
                        options={CALCULATOR_SHIFT_OPTIONS}
                        disabled={isLocked || !pendingDate}
                        touchFriendly
                        ariaLabel="Select shift type for new shift"
                        onChange={handlePendingShiftSelect}
                      />
                    </div>
                  </div>
                </div>

                {/* Total Footer Row */}
                <div className="flex items-center justify-between border-t-2 border-slate-900 bg-[#edf2f7] px-3.5 py-2.5">
                  <span className="text-[12px] font-extrabold tracking-wide text-slate-950">
                    TOTAL ({exactNumber(payroll.totalHours)} hrs)
                  </span>
                  <span className="font-num tabular-nums text-[15px] font-extrabold text-[#158466]">
                    {formatCurrency(payroll.grossPay)}
                  </span>
                </div>
              </div>
            </section>

            {/* Deductions & Net Pay Summary Card */}
            <section className="overflow-hidden rounded-2xl border-2 border-slate-900 bg-white shadow-xs">
              <div className="sheet-header-blue flex items-center justify-between border-b-2 border-slate-900 px-3.5 py-2 text-white">
                <span className="text-[12px] font-extrabold tracking-[0.06em]">
                  PAYSLIP BREAKDOWN
                </span>
                <button
                  type="button"
                  onClick={onToggleHiddenCols}
                  className="rounded-md border border-white/40 bg-black/15 px-2 py-0.5 text-[10.5px] font-bold text-white cursor-pointer"
                >
                  {showHiddenCols ? 'Hide G,H,J' : 'Show G,H,J'}
                </button>
              </div>
              <div className="divide-y divide-slate-200 text-[13px]">
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span className="font-bold text-slate-700">Gross Pay</span>
                  <span className="font-num tabular-nums font-extrabold text-[#158466]">
                    {formatCurrency(payroll.grossPay)}
                  </span>
                </div>
                {showHiddenCols && (
                  <>
                    <div className="flex items-center justify-between bg-slate-50 px-3.5 py-2 text-[12px]">
                      <span className="font-semibold text-slate-600">
                        Col G · Pension Amount (5%)
                      </span>
                      <span className="font-num tabular-nums font-bold text-slate-800">
                        {formatCurrency(payroll.pensionContribution)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between bg-slate-50 px-3.5 py-2 text-[12px]">
                      <span className="font-semibold text-slate-600">
                        Col H · Tax Relief (20%)
                      </span>
                      <span className="font-num tabular-nums font-bold text-slate-800">
                        {formatCurrency(payroll.pensionTaxRelief)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between bg-slate-50 px-3.5 py-2 text-[12px]">
                      <span className="font-semibold text-slate-600">
                        Col J · Employer (3%)
                      </span>
                      <span className="font-num tabular-nums font-bold text-slate-800">
                        {formatCurrency(payroll.employerContribution)}
                      </span>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span className="font-semibold text-slate-700">Pension Deduction</span>
                  <span className="font-num tabular-nums font-bold text-slate-900">
                    {formatCurrency(payroll.pensionDeduction)}
                  </span>
                </div>
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span className="font-semibold text-slate-700">Income Tax (20%)</span>
                  <span className="font-num tabular-nums font-bold text-slate-900">
                    {formatCurrency(payroll.incomeTax)}
                  </span>
                </div>
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <span className="font-semibold text-slate-700">National Insurance (8%)</span>
                  <span className="font-num tabular-nums font-bold text-slate-900">
                    {formatCurrency(payroll.nationalInsurance)}
                  </span>
                </div>
                <div className="flex items-center justify-between bg-red-50/60 px-3.5 py-2.5">
                  <span className="font-extrabold text-[#cc0000]">
                    Total Deductions ({dedPct.toFixed(1)}%)
                  </span>
                  <span className="font-num tabular-nums font-extrabold text-[#ff0000]">
                    {formatCurrency(payroll.totalDeductions)}
                  </span>
                </div>
                <div className="flex items-center justify-between bg-emerald-50/70 px-3.5 py-3">
                  <span className="text-[14px] font-extrabold text-[#007a24]">
                    Net Pay ({netPct.toFixed(1)}%)
                  </span>
                  <span className="font-num tabular-nums text-[16px] font-extrabold text-[#00a933]">
                    {formatCurrency(payroll.netPay)}
                  </span>
                </div>
              </div>
            </section>

            {/* 3D Charts */}
            <section className="overflow-hidden rounded-2xl border-2 border-slate-900 bg-white p-1.5 shadow-xs">
              <NetPayPieChart
                netPay={payroll.netPay}
                deductions={payroll.totalDeductions}
                grossPay={payroll.grossPay}
              />
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-1 shadow-xs">
              <CycleComparisonBarChart
                items={comparison}
                compact
                onSelectCycle={(key) => onNavigateCycle(key)}
              />
            </section>
          </div>
        )}

        {/* TAB 2: CALENDAR */}
        {activeTab === 'calendar' && (
          <div className="space-y-3">
            {/* 5-Week Selector Strip */}
            <section className="rounded-2xl border border-slate-200 bg-white p-2.5 shadow-xs">
              <div className="grid grid-cols-5 gap-1.5">
                {weeklyStats.map((wk, idx) => {
                  const selected = idx === selectedWeekIdx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedWeekIdx(idx)}
                      className={`flex min-h-[50px] flex-col items-center justify-center rounded-xl border px-1 py-1.5 transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#0a53a8] bg-[#0a53a8] text-white shadow-xs'
                          : 'border-slate-200 bg-slate-50 text-slate-800 active:bg-slate-200'
                      }`}
                    >
                      <span className="text-[10.5px] font-extrabold">Wk {idx + 1}</span>
                      <span
                        className={`font-num tabular-nums text-[10px] font-bold ${
                          selected ? 'text-blue-100' : 'text-slate-500'
                        }`}
                      >
                        {exactNumber(wk.totalHours)}h
                        {wk.sleepCount > 0 ? `+${wk.sleepCount}S` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Bold Weekly Summary Banner */}
              {activeWeekStats && (
                <div className="mt-2.5 flex items-center justify-between rounded-xl bg-slate-100 px-3 py-2">
                  <span className="text-[11.5px] font-bold text-slate-600">
                    Week {selectedWeekIdx + 1} · {activeWeekStats.span}
                  </span>
                  <span className="font-num text-[12.5px] font-extrabold text-slate-950">
                    {activeWeekStats.label}
                  </span>
                </div>
              )}
            </section>

            {/* 7-Day Interactive Shift Cards */}
            <section className="overflow-hidden rounded-2xl border-2 border-slate-900 bg-white shadow-xs">
              <div className="sheet-header-blue flex items-center justify-between border-b-2 border-slate-900 px-3.5 py-2 text-white">
                <span className="text-[12px] font-extrabold tracking-[0.06em]">
                  WEEK {selectedWeekIdx + 1} SCHEDULE
                </span>
                <span className="text-[10.5px] font-bold text-blue-100">2 slots per day</span>
              </div>

              <div className="divide-y divide-slate-200">
                {activeWeek.map((dt, dayIdx) => {
                  const inCycle = isInCycle(dt, cycle);
                  const dateKey = makeDateKey(dt);
                  const isTodayCell = inCycle && sameCalendarDate(dt, today);
                  const rec = inCycle
                    ? normalizeRecord(activeStore[dateKey] || emptyRecord())
                    : emptyRecord();
                  const s1 = rec.s1;
                  const s2 = rec.s2;
                  const h1 = typeof rec.h1 === 'number' ? rec.h1 : 0;
                  const h2 = typeof rec.h2 === 'number' ? rec.h2 : 0;

                  if (!inCycle) {
                    return (
                      <div
                        key={dateKey}
                        className="flex items-center justify-between bg-slate-50 px-3 py-2 text-[12px] text-slate-400"
                      >
                        <span className="font-bold">
                          {WEEKDAY_SHORT[dayIdx]} {formatDayMonthShort(dt)}
                        </span>
                        <span className="text-[11px] font-semibold">Outside cycle</span>
                      </div>
                    );
                  }

                  return (
                    <div key={dateKey} className="flex items-stretch gap-2.5 p-2.5">
                      {/* Left Date Column */}
                      <div
                        className={`flex w-[64px] shrink-0 flex-col items-center justify-center rounded-xl border px-1 py-2 text-center ${
                          isTodayCell
                            ? 'border-black bg-[#ff0000] text-white'
                            : 'border-[#7ec4a2] bg-[#b7e1cd] text-slate-950'
                        }`}
                      >
                        <span className="text-[10px] font-extrabold uppercase tracking-wide opacity-85">
                          {WEEKDAY_SHORT[dayIdx]}
                        </span>
                        <span className="font-num text-[13px] font-extrabold leading-tight">
                          {formatDayMonthShort(dt)}
                        </span>
                      </div>

                      {/* Right 2 Interactive Shift Slots */}
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        {/* Slot 1 */}
                        <div className="flex items-center gap-1.5">
                          <div className="min-w-0 flex-1">
                            <ShiftSelectCell
                              value={s1}
                              placeholder="Off / Slot 1"
                              options={CALENDAR_SHIFT_OPTIONS}
                              disabled={isLocked}
                              touchFriendly
                              ariaLabel={`Slot 1 for ${formatDayMonthShort(dt)}`}
                              onChange={(val) => handleCalendarDropdownChange(dateKey, 1, val)}
                            />
                          </div>
                          {isWorkShift(s1) && s1 !== SLEEP_IN && (
                            <button
                              type="button"
                              disabled={isLocked}
                              onClick={() => onClickCalendarHours(dateKey, 1, s1, rec.n1)}
                              className="flex min-h-[40px] min-w-[52px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-slate-50 px-2 font-num tabular-nums text-[12px] font-extrabold text-slate-900 active:bg-slate-200 cursor-pointer"
                            >
                              {exactNumber(h1)}h
                            </button>
                          )}
                        </div>

                        {/* Slot 2 */}
                        <div className="flex items-center gap-1.5">
                          <div className="min-w-0 flex-1">
                            <ShiftSelectCell
                              value={s2}
                              placeholder="Off / Slot 2"
                              options={CALENDAR_SHIFT_OPTIONS}
                              disabled={isLocked}
                              touchFriendly
                              ariaLabel={`Slot 2 for ${formatDayMonthShort(dt)}`}
                              onChange={(val) => handleCalendarDropdownChange(dateKey, 2, val)}
                            />
                          </div>
                          {isWorkShift(s2) && s2 !== SLEEP_IN && (
                            <button
                              type="button"
                              disabled={isLocked}
                              onClick={() => onClickCalendarHours(dateKey, 2, s2, rec.n2)}
                              className="flex min-h-[40px] min-w-[52px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-slate-50 px-2 font-num tabular-nums text-[12px] font-extrabold text-slate-900 active:bg-slate-200 cursor-pointer"
                            >
                              {exactNumber(h2)}h
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Plain-White Shift Breakdown Table (Matching Sheet B) */}
            <section className="overflow-hidden rounded-2xl border-2 border-slate-900 bg-white shadow-xs">
              <div className="sheet-header-blue border-b-2 border-slate-900 px-3.5 py-2 text-white">
                <span className="text-[12px] font-extrabold tracking-[0.06em]">
                  CYCLE SHIFT BREAKDOWN
                </span>
              </div>
              <div className="divide-y divide-slate-200 bg-white text-[12.5px]">
                {TRACKED_SHIFTS.map((sh) => {
                  const cnt = payroll.counts[sh] || 0;
                  const hrs = payroll.hours[sh] || 0;
                  const amt = payroll.amounts[sh] || 0;
                  return (
                    <div
                      key={sh}
                      className="grid grid-cols-[1fr_34px_56px_78px] items-center bg-white px-3 py-2"
                    >
                      <span className="truncate font-bold text-slate-900">{sh}</span>
                      <span className="text-center font-num tabular-nums font-bold text-slate-700">
                        {cnt}
                      </span>
                      <span className="text-right font-num tabular-nums font-bold text-slate-700">
                        {exactNumber(hrs)}h
                      </span>
                      <span className="text-right font-num tabular-nums font-extrabold text-slate-950">
                        {formatCurrency(amt)}
                      </span>
                    </div>
                  );
                })}
                <div className="grid grid-cols-2 divide-x divide-slate-200 bg-white text-center">
                  <div className="py-2 font-num font-extrabold text-slate-900">
                    Off: {payroll.dayOffCount}
                  </div>
                  <div className="py-2 font-num font-extrabold text-slate-900">
                    Worked: {payroll.workedDays}
                  </div>
                </div>
                <div className="flex items-center justify-between border-t-2 border-slate-900 bg-white px-3.5 py-2.5">
                  <span className="font-extrabold text-slate-950">Total Hours</span>
                  <span className="font-num tabular-nums font-extrabold text-slate-950">
                    {exactNumber(payroll.totalHours)} hrs
                  </span>
                </div>
                <div className="flex items-center justify-between bg-[#158466] px-3.5 py-2 text-white">
                  <span className="font-extrabold">Grosspay</span>
                  <span className="font-num tabular-nums font-extrabold">
                    {formatCurrency(payroll.grossPay)}
                  </span>
                </div>
                <div className="flex items-center justify-between bg-[#ff0000] px-3.5 py-2 text-white">
                  <span className="font-extrabold">Deductions</span>
                  <span className="font-num tabular-nums font-extrabold">
                    {formatCurrency(payroll.totalDeductions)}
                  </span>
                </div>
                <div className="flex items-center justify-between bg-[#00a933] px-3.5 py-2.5 text-white">
                  <span className="font-extrabold">Netpay</span>
                  <span className="font-num tabular-nums text-[15px] font-extrabold">
                    {formatCurrency(payroll.netPay)}
                  </span>
                </div>
              </div>
            </section>

            {/* Comparison Chart */}
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-1 shadow-xs">
              <CycleComparisonBarChart
                items={comparison}
                compact
                onSelectCycle={(key) => onNavigateCycle(key)}
              />
            </section>
          </div>
        )}

        {/* TAB 3: SETTINGS */}
        {activeTab === 'settings' && (
          <div className="space-y-3">
            {/* Forward-Only Scope Banner */}
            <div className="rounded-2xl border border-blue-200 bg-blue-50/80 px-3.5 py-2.5 text-[12px] font-semibold text-slate-800 leading-snug">
              Updates here apply from <strong className="text-[#0a53a8]">{cycle.shortTitle}</strong>{' '}
              forward. Previous cycles keep their earlier rates.
            </div>

            {/* Pay Rates Card */}
            <section className="overflow-hidden rounded-2xl border-2 border-slate-900 bg-white shadow-xs">
              <div className="sheet-header-blue border-b-2 border-slate-900 px-3.5 py-2 text-white">
                <span className="text-[12px] font-extrabold tracking-[0.06em]">
                  PAY RATES ({cycle.shortTitle} FORWARD)
                </span>
              </div>
              <div className="divide-y divide-slate-200 p-3 space-y-2.5">
                {[
                  {
                    id: 'mob-day-rate',
                    label: 'Day Rate',
                    suffix: '/ hr',
                    value: dayRate,
                    onChange: (v: string) => {
                      ratesDirtyRef.current = true;
                      setDayRate(v);
                    },
                    onCommit: () => commitRates(dayRate, sleepRate, bhRate),
                  },
                  {
                    id: 'mob-sleep-rate',
                    label: 'Sleep-In Rate',
                    suffix: '/ shift',
                    value: sleepRate,
                    onChange: (v: string) => {
                      ratesDirtyRef.current = true;
                      setSleepRate(v);
                    },
                    onCommit: () => commitRates(dayRate, sleepRate, bhRate),
                  },
                  {
                    id: 'mob-bh-rate',
                    label: 'Bank Holiday Rate',
                    suffix: '/ hr',
                    value: bhRate,
                    onChange: (v: string) => {
                      ratesDirtyRef.current = true;
                      setBhRate(v);
                    },
                    onCommit: () => commitRates(dayRate, sleepRate, bhRate),
                  },
                ].map((field, idx) => (
                  <div
                    key={field.id}
                    className={`flex items-center justify-between gap-3 ${
                      idx > 0 ? 'pt-2.5' : ''
                    }`}
                  >
                    <label htmlFor={field.id} className="text-[13px] font-bold text-slate-900">
                      {field.label}
                      <span className="ml-1 text-[11px] font-semibold text-slate-500">
                        {field.suffix}
                      </span>
                    </label>
                    <div className="relative flex w-[124px] items-center">
                      <span className="pointer-events-none absolute left-3 font-num text-[13px] font-extrabold text-slate-500">
                        £
                      </span>
                      <input
                        id={field.id}
                        type="text"
                        inputMode="decimal"
                        disabled={isLocked}
                        value={field.value}
                        onChange={(e) => field.onChange(e.target.value)}
                        onBlur={field.onCommit}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.currentTarget.blur();
                          }
                        }}
                        className="h-[44px] w-full rounded-xl border-2 border-slate-300 bg-white pl-7 pr-3 text-right font-num tabular-nums text-[14px] font-extrabold text-slate-950 outline-none focus:border-[#0a53a8] disabled:bg-slate-100 disabled:text-slate-500"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Thresholds Card */}
            <section className="overflow-hidden rounded-2xl border-2 border-slate-900 bg-white shadow-xs">
              <div className="sheet-header-blue border-b-2 border-slate-900 px-3.5 py-2 text-white">
                <span className="text-[12px] font-extrabold tracking-[0.06em]">
                  UK MONTHLY THRESHOLDS
                </span>
              </div>
              <div className="divide-y divide-slate-200 p-3 space-y-2.5">
                {[
                  {
                    id: 'mob-tax-free',
                    label: 'Tax-free Threshold',
                    value: taxFree,
                    onChange: (v: string) => {
                      thresholdsDirtyRef.current = true;
                      setTaxFree(v);
                    },
                    onCommit: () => commitThresholds(taxFree, pensionThresh),
                  },
                  {
                    id: 'mob-pension-thresh',
                    label: 'Pension Threshold',
                    value: pensionThresh,
                    onChange: (v: string) => {
                      thresholdsDirtyRef.current = true;
                      setPensionThresh(v);
                    },
                    onCommit: () => commitThresholds(taxFree, pensionThresh),
                  },
                ].map((field, idx) => (
                  <div
                    key={field.id}
                    className={`flex items-center justify-between gap-3 ${
                      idx > 0 ? 'pt-2.5' : ''
                    }`}
                  >
                    <label htmlFor={field.id} className="text-[13px] font-bold text-slate-900">
                      {field.label}
                    </label>
                    <div className="relative flex w-[124px] items-center">
                      <span className="pointer-events-none absolute left-3 font-num text-[13px] font-extrabold text-slate-500">
                        £
                      </span>
                      <input
                        id={field.id}
                        type="text"
                        inputMode="decimal"
                        disabled={isLocked}
                        value={field.value}
                        onChange={(e) => field.onChange(e.target.value)}
                        onBlur={field.onCommit}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.currentTarget.blur();
                          }
                        }}
                        className="h-[44px] w-full rounded-xl border-2 border-slate-300 bg-white pl-7 pr-3 text-right font-num tabular-nums text-[14px] font-extrabold text-slate-950 outline-none focus:border-[#0a53a8] disabled:bg-slate-100 disabled:text-slate-500"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 3-Cycle Summary Table */}
            <section className="overflow-hidden rounded-2xl border-2 border-slate-900 bg-white shadow-xs">
              <div className="sheet-header-blue border-b-2 border-slate-900 px-3.5 py-2 text-white">
                <span className="text-[12px] font-extrabold tracking-[0.06em]">
                  3-CYCLE SUMMARY
                </span>
              </div>
              <div className="grid grid-cols-[1fr_92px_92px] border-b border-slate-300 bg-slate-100 px-3 py-1.5 text-[10.5px] font-extrabold text-slate-700">
                <span>CYCLE</span>
                <span className="text-right">NET PAY</span>
                <span className="text-right">DEDUCTIONS</span>
              </div>
              <div className="divide-y divide-slate-200">
                {comparison.map((item) => (
                  <button
                    key={item.cycleKey}
                    type="button"
                    onClick={() => onNavigateCycle(item.cycleKey)}
                    className={`grid min-h-[46px] w-full grid-cols-[1fr_92px_92px] items-center px-3 text-left text-[12.5px] active:bg-blue-50 cursor-pointer ${
                      item.isCurrent ? 'bg-blue-50/70' : 'bg-white'
                    }`}
                  >
                    <span
                      className={`font-extrabold ${
                        item.isCurrent ? 'text-[#0a53a8]' : 'text-slate-900'
                      }`}
                    >
                      {item.label}
                    </span>
                    <span className="text-right font-num tabular-nums font-extrabold text-[#00a933]">
                      {formatCurrency(item.netPay)}
                    </span>
                    <span className="text-right font-num tabular-nums font-extrabold text-[#ff0000]">
                      {formatCurrency(item.deductions)}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Statutory Formula Reference */}
            <section className="rounded-2xl border border-slate-200 bg-white p-3.5 text-[11.5px] text-slate-600 space-y-1">
              <div className="font-extrabold text-slate-900">UK Payroll Formula Reference</div>
              <div>· Income Tax: 20% above Tax-free Threshold</div>
              <div>· National Insurance: 8% above Tax-free Threshold</div>
              <div>· Pension: 4% net employee deduction above Pension Threshold</div>
            </section>
          </div>
        )}
      </div>

      {/* Inline Mobile Toast (positioned cleanly above Bottom Tab Bar) */}
      {toast && (
        <div
          role="status"
          className={`${
            isPreview ? 'absolute bottom-[70px]' : 'fixed bottom-[76px]'
          } inset-x-3 z-40 rounded-2xl border-2 border-slate-900 bg-white px-3.5 py-2.5 shadow-xl`}
        >
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0">
              <div className="text-[12px] font-extrabold text-slate-950">{toast.title}</div>
              <div className="mt-0.5 text-[11.5px] font-medium text-slate-600 leading-snug">
                {toast.message}
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissToast}
              aria-label="Dismiss notification"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 active:bg-slate-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Slim Sticky Bottom Tab Bar (60px — total sticky bars = 112px < 15% of 844px) */}
      <nav
        aria-label="Mobile sheet navigation"
        className={`${
          isPreview ? 'sticky bottom-0' : 'fixed bottom-0 inset-x-0 pb-[env(safe-area-inset-bottom)]'
        } z-30 grid h-[60px] shrink-0 grid-cols-3 border-t border-slate-300 bg-white/95 backdrop-blur-md`}
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                active ? 'text-[#0a53a8]' : 'text-slate-500 active:text-slate-900'
              }`}
            >
              {active && (
                <span className="absolute top-0 h-[3px] w-12 rounded-b-full bg-[#0a53a8]" />
              )}
              {tab.icon}
              <span className="text-[10.5px] font-extrabold tracking-tight">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Action Drawer (Sheet Menu for Import, Export, Lock, Backup, Restore, Clear) */}
      {actionsOpen && (
        <div
          className={`${
            isPreview ? 'absolute' : 'fixed'
          } inset-0 z-50 flex items-end bg-black/50 backdrop-blur-[2px]`}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setActionsOpen(false);
          }}
        >
          <div className="w-full rounded-t-3xl bg-white pb-5 pt-2 shadow-2xl">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300" />
            <div className="flex items-center justify-between border-b border-slate-200 px-4 pb-2.5">
              <div>
                <div className="text-[14px] font-extrabold text-slate-950">
                  {cycle.shortTitle} Actions
                </div>
                <div className="text-[11px] font-semibold text-slate-500">
                  100% offline · Saved locally on this device
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActionsOpen(false)}
                aria-label="Close actions menu"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="divide-y divide-slate-100 px-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setActionsOpen(false);
                  onTriggerImportSheet();
                }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-left text-[13.5px] font-bold text-slate-900 active:bg-slate-100 cursor-pointer"
              >
                <Download className="h-4.5 w-4.5 text-[#0a53a8]" />
                <span>Import Sheet or Screenshots (.xlsx, .csv, image)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActionsOpen(false);
                  onExportXlsx();
                }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-left text-[13.5px] font-bold text-slate-900 active:bg-slate-100 cursor-pointer"
              >
                <FileSpreadsheet className="h-4.5 w-4.5 text-[#158466]" />
                <span>Export Styled Spreadsheet (.xlsx)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActionsOpen(false);
                  onToggleLock();
                }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-left text-[13.5px] font-bold text-slate-900 active:bg-slate-100 cursor-pointer"
              >
                {isLocked ? (
                  <Unlock className="h-4.5 w-4.5 text-[#158466]" />
                ) : (
                  <Lock className="h-4.5 w-4.5 text-amber-700" />
                )}
                <span>{isLocked ? 'Unlock Cycle for Editing' : 'Lock Cycle (Read-Only)'}</span>
              </button>

              {activeTab === 'calculator' && (
                <button
                  type="button"
                  onClick={() => {
                    setActionsOpen(false);
                    onToggleHiddenCols();
                  }}
                  className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-left text-[13.5px] font-bold text-slate-900 active:bg-slate-100 cursor-pointer"
                >
                  <Columns3 className="h-4.5 w-4.5 text-slate-700" />
                  <span>{showHiddenCols ? 'Hide Columns G, H, J' : 'Show Columns G, H, J'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setActionsOpen(false);
                  onRefresh();
                }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-left text-[13.5px] font-bold text-slate-900 active:bg-slate-100 cursor-pointer"
              >
                <RefreshCw
                  className={`h-4.5 w-4.5 text-[#0a53a8] ${isRefreshing ? 'animate-spin' : ''}`}
                />
                <span>Refresh Sheet</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActionsOpen(false);
                  onExportBackup();
                }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-left text-[13.5px] font-bold text-slate-900 active:bg-slate-100 cursor-pointer"
              >
                <Upload className="h-4.5 w-4.5 text-[#0a53a8]" />
                <span>Backup Workbook (.json)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActionsOpen(false);
                  onTriggerRestoreBackup();
                }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-left text-[13.5px] font-bold text-slate-900 active:bg-slate-100 cursor-pointer"
              >
                <RotateCcw className="h-4.5 w-4.5 text-slate-700" />
                <span>Restore Backup (.json)</span>
              </button>

              <button
                type="button"
                disabled={isLocked}
                onClick={() => {
                  setActionsOpen(false);
                  onOpenClearCycle();
                }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-left text-[13.5px] font-bold text-[#d93025] active:bg-red-50 disabled:opacity-45 cursor-pointer"
              >
                <Trash2 className="h-4.5 w-4.5" />
                <span>Clear All Shifts in {cycle.shortTitle}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
