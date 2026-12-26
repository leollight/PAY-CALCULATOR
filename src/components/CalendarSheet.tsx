import React from 'react';
import {
  ANNUAL_LEAVE,
  BLANK_LABEL,
  CALENDAR_SHIFT_OPTIONS,
  CycleComparisonItem,
  CyclePayrollSummary,
  CycleStore,
  OFF,
  PaymentCycle,
  ShiftType,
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
  sameCalendarDate,
} from '../utils/dateCycle';
import {
  buildDateHoverNote,
  buildHoursHoverNote,
  colorsForShift,
  computeWeeklyHours,
  emptyRecord,
  exactNumber,
  formatCurrency,
  formatHoursOneDecimal,
  isWorkShift,
  normalizeRecord,
  pluralise,
} from '../utils/payrollEngine';
import { CycleComparisonBarChart } from './CycleComparisonBarChart';
import { ShiftSelectCell } from './SheetDropdown';

interface CalendarSheetProps {
  cycle: PaymentCycle;
  store: CycleStore;
  payroll: CyclePayrollSummary;
  comparison: CycleComparisonItem[];
  isLocked: boolean;
  onSelectShift: (dateKey: string, shift: ShiftType, slot: 1 | 2) => void;
  onClickHours: (dateKey: string, slot: 1 | 2, shift: ShiftType, note: string) => void;
  onClearSlot: (dateKey: string, slot: 's1' | 's2' | 'all') => void;
  onSelectCycle: (cycleKey: string) => void;
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const CalendarSheet: React.FC<CalendarSheetProps> = React.memo(
  ({
    cycle,
    store,
    payroll,
    comparison,
    isLocked,
    onSelectShift,
    onClickHours,
    onClearSlot,
    onSelectCycle,
  }) => {
    const today = middayDate(new Date());

    const formatSleepLabel = (sleeps: number): string => {
      if (sleeps === 0) return '0 Sleep';
      if (sleeps === 1) return '1 Sleep';
      return `${sleeps} Sleeps`;
    };

    const handleDropdownChange = (dateKey: string, slot: 1 | 2, rawVal: string) => {
      if (isLocked) return;
      // Selecting Off in either slot makes BOTH slots Off
      if (rawVal === OFF) {
        onClearSlot(dateKey, 'all');
        return;
      }
      if (!rawVal || rawVal === BLANK_LABEL) {
        onClearSlot(dateKey, slot === 1 ? 's1' : 's2');
        return;
      }
      onSelectShift(dateKey, rawVal as ShiftType, slot);
    };

    const renderRightSummaryCell = (globalRowIdx: number) => {
      // Rows 3..8 (indices 0..5): Plain white background under SHIFTS..AMOUNT down to Total Hours row
      if (globalRowIdx < TRACKED_SHIFTS.length) {
        const sh = TRACKED_SHIFTS[globalRowIdx];
        return (
          <>
            <td className="border-r-[3px] border-b-[3px] border-black bg-white px-1 text-center font-extrabold text-black truncate">
              {sh}
            </td>
            <td className="border-r-[3px] border-b-[3px] border-black bg-white px-1 text-center font-num font-extrabold text-black">
              {payroll.counts[sh] || 0}
            </td>
            <td className="border-r-[3px] border-b-[3px] border-black bg-white px-1 text-center font-num font-extrabold text-black">
              {exactNumber(payroll.hours[sh] || 0)}
            </td>
            <td className="border-b-[3px] border-black bg-white px-1 text-center font-num font-extrabold text-black truncate">
              {formatCurrency(payroll.amounts[sh] || 0)}
            </td>
          </>
        );
      }

      // Row 9 (index 6): 2 bordered cells — "Off: X" | "Worked: Y" in plain white until Total Hours row
      if (globalRowIdx === 6) {
        return (
          <>
            <td
              colSpan={2}
              className="border-r-[3px] border-b-[3px] border-black bg-white px-2 text-center font-num font-extrabold text-black"
            >
              Off: {payroll.dayOffCount}
            </td>
            <td
              colSpan={2}
              className="border-b-[3px] border-black bg-white px-2 text-center font-num font-extrabold text-black"
            >
              Worked: {payroll.workedDays}
            </td>
          </>
        );
      }

      // Row 10 (index 7): Single merged centred cell — "Total Hours: 244"
      if (globalRowIdx === 7) {
        return (
          <td
            colSpan={4}
            className="sheet-weekly-gray border-b-[3px] border-black px-2 text-center font-num font-extrabold text-black"
          >
            Total Hours: {exactNumber(payroll.totalHours)}
          </td>
        );
      }

      // Row 11 (index 8): Single merged centred cell — "Grosspay: £3,107.35"
      if (globalRowIdx === 8) {
        return (
          <td
            colSpan={4}
            className="sheet-gross-teal border-b-[3px] border-black px-2 text-center font-num font-extrabold text-white"
          >
            Grosspay: {formatCurrency(payroll.grossPay)}
          </td>
        );
      }

      // Row 12 (index 9): Single merged centred cell — "Deductions: £680.25"
      if (globalRowIdx === 9) {
        return (
          <td
            colSpan={4}
            className="sheet-ded-red border-b-[3px] border-black px-2 text-center font-num font-extrabold text-white"
          >
            Deductions: {formatCurrency(payroll.totalDeductions)}
          </td>
        );
      }

      // Row 13 (index 10): Single merged centred cell — "Netpay: £2,427.10"
      if (globalRowIdx === 10) {
        return (
          <td
            colSpan={4}
            className="sheet-net-green border-b-[3px] border-black px-2 text-center font-num font-extrabold text-white"
          >
            Netpay: {formatCurrency(payroll.netPay)}
          </td>
        );
      }

      // Rows 14..27 (index 11..24): Bar chart aligned tight to top right beneath Netpay
      if (globalRowIdx === 11) {
        return (
          <td
            colSpan={4}
            rowSpan={14}
            className="border-b-[3px] border-black bg-white align-top p-1 pt-1.5"
          >
            <CycleComparisonBarChart items={comparison} compact onSelectCycle={onSelectCycle} />
          </td>
        );
      }

      return null;
    };

    const renderColGroup = () => (
      <colgroup>
        {WEEKDAYS.map((day) => (
          <col key={day} style={{ width: '9.0%' }} />
        ))}
        {/* H: Weekly Hours = 7.4% */}
        <col style={{ width: '7.4%' }} />
        {/* I: Spacer = 0.8% */}
        <col style={{ width: '0.8%' }} />
        {/* J..M: Summary & Chart = 28.8% */}
        <col style={{ width: '11.6%' }} />
        <col style={{ width: '4.4%' }} />
        <col style={{ width: '5.0%' }} />
        <col style={{ width: '7.8%' }} />
      </colgroup>
    );

    return (
      <div className="w-full overflow-x-hidden">
        <div className="w-full bg-white shadow-[0_8px_28px_rgba(15,23,42,0.12)] border-[3px] border-black">
          {/* FROZEN TOP 2 ROWS — Strictly above the vertical scrollbar */}
          <div className="flex w-full bg-white">
            <div className="flex-1 min-w-0">
              <table className="w-full table-fixed border-separate border-spacing-0 text-[clamp(9.5px,0.74vw,12px)] leading-tight">
                {renderColGroup()}
                <thead>
                  {/* Row 1: Title + Cycle Date Range */}
                  <tr>
                    <th
                      colSpan={8}
                      className="sheet-banner-green border-r-[3px] border-b-[3px] border-black px-3 py-2.5 text-center text-[clamp(14px,1.25vw,19px)] font-extrabold tracking-[0.07em] text-white"
                    >
                      {cycle.title}
                    </th>
                    <th
                      className="border-r-[3px] border-black bg-[#eef2f6] p-0"
                      aria-hidden="true"
                    />
                    <th
                      colSpan={4}
                      className="sheet-banner-green border-b-[3px] border-black px-2 py-2.5 text-center text-[clamp(10.5px,0.88vw,13.5px)] font-extrabold tracking-[0.05em] text-white"
                    >
                      {cycle.dateRangeLabel}
                    </th>
                  </tr>

                  {/* Row 2: Weekdays + Weekly Hours + Summary Headers (Frozen Boundary) */}
                  <tr className="h-[34px]">
                    {WEEKDAYS.map((day) => (
                      <th
                        key={day}
                        className="sheet-header-blue border-r-[3px] border-b-[3px] border-black px-1 text-center font-extrabold tracking-[0.03em] text-white"
                      >
                        {day}
                      </th>
                    ))}
                    <th className="sheet-weekly-gray border-r-[3px] border-b-[3px] border-black px-0.5 text-center text-[clamp(9.5px,0.72vw,11.5px)] font-extrabold text-black">
                      Weekly Hours
                    </th>
                    <th
                      className="border-r-[3px] border-black bg-[#eef2f6] p-0"
                      aria-hidden="true"
                    />
                    <th className="sheet-header-blue border-r-[3px] border-b-[3px] border-black px-1 text-center font-extrabold tracking-[0.04em] text-white">
                      SHIFTS
                    </th>
                    <th className="sheet-header-blue border-r-[3px] border-b-[3px] border-black px-0.5 text-center font-extrabold tracking-[0.04em] text-white">
                      DAYS
                    </th>
                    <th className="sheet-header-blue border-r-[3px] border-b-[3px] border-black px-0.5 text-center font-extrabold tracking-[0.04em] text-white">
                      HOURS
                    </th>
                    <th className="sheet-header-blue border-b-[3px] border-black px-1 text-center font-extrabold tracking-[0.04em] text-white">
                      AMOUNT
                    </th>
                  </tr>
                </thead>
              </table>
            </div>
            {/* 10px gutter cap so frozen header columns align identically with the scrollable body below */}
            <div className="flex w-[10px] shrink-0 flex-col" aria-hidden="true">
              <div className="sheet-banner-green flex-1 border-b-[3px] border-black" />
              <div className="sheet-header-blue h-[34px] shrink-0 border-b-[3px] border-black" />
            </div>
          </div>

          {/* SCROLLABLE 5-WEEK BODY — Vertical scrollbar begins right below Row 2 */}
          <div className="w-full max-h-[calc(100vh-236px)] overflow-y-scroll overflow-x-hidden">
            <table className="w-full table-fixed border-separate border-spacing-0 text-[clamp(9.5px,0.74vw,12px)] leading-tight">
              {renderColGroup()}
              <tbody>
                {Array.from({ length: NUMBER_OF_WEEKS }).map((_, weekIdx) => {
                  const isLastWeek = weekIdx === NUMBER_OF_WEEKS - 1;
                  const weekly = computeWeeklyHours(store, cycle, weekIdx);
                  const weekDays = Array.from({ length: DAYS_PER_WEEK }).map((__, dayIdx) => {
                    const dt = gridCellDate(cycle, weekIdx, dayIdx);
                    const inCycle = isInCycle(dt, cycle);
                    const key = makeDateKey(dt);
                    const rec = inCycle && store[key] ? normalizeRecord(store[key]) : emptyRecord();
                    const isToday = inCycle && sameCalendarDate(dt, today);
                    return { dt, inCycle, key, rec, isToday };
                  });

                  return [0, 1, 2, 3, 4].map((subRow) => {
                    const globalRowIdx = weekIdx * 5 + subRow;
                    const isVeryLastRow = isLastWeek && subRow === 4;
                    return (
                      <tr key={`${weekIdx}-${subRow}`} className="h-[25px]">
                        {weekDays.map((cell, dayIdx) => {
                          if (!cell.inCycle) {
                            if (subRow !== 0) return null;
                            return (
                              <td
                                key={`out-${weekIdx}-${dayIdx}`}
                                rowSpan={5}
                                className="border-r-[3px] border-b-[3px] border-black bg-[#cccccc] text-center align-middle select-none"
                                title="Outside active payment cycle"
                              >
                                <span className="text-[36px] font-extrabold leading-none text-[#cc0000]">
                                  X
                                </span>
                              </td>
                            );
                          }

                          const { dt, key, rec, isToday } = cell;
                          const isDayOff = !isWorkShift(rec.s1) && !isWorkShift(rec.s2);

                          // Sub-row 0: Date
                          if (subRow === 0) {
                            return (
                              <td
                                key={`d-${key}`}
                                className={`border-r-[3px] border-b-[2px] border-black px-1 text-center font-extrabold select-none ${
                                  isToday ? 'bg-[#ff0000] text-white' : 'bg-[#b7e1cd] text-black'
                                }`}
                                title={buildDateHoverNote(dt, rec)}
                              >
                                {formatDayMonthShort(dt)}
                              </td>
                            );
                          }

                          // Sub-row 1: Shift 1 Dropdown (with Off option)
                          if (subRow === 1) {
                            const s1Theme = colorsForShift(rec.s1);
                            return (
                              <td
                                key={`s1-${key}`}
                                className="border-r-[3px] border-r-black border-b-[1.5px] border-b-slate-500 p-0 text-center"
                                style={{ backgroundColor: s1Theme.background, color: s1Theme.font }}
                              >
                                <ShiftSelectCell
                                  compact
                                  ariaLabel={`${formatDayMonthShort(dt)} shift 1`}
                                  disabled={isLocked}
                                  value={isDayOff ? OFF : rec.s1}
                                  options={CALENDAR_SHIFT_OPTIONS}
                                  onChange={(val) => handleDropdownChange(key, 1, val)}
                                />
                              </td>
                            );
                          }

                          // Sub-row 2: Hours 1 (with "Hrs")
                          if (subRow === 2) {
                            const s1Theme = colorsForShift(rec.s1);
                            const hasS1 = isWorkShift(rec.s1);
                            const isAl = rec.s1 === ANNUAL_LEAVE;
                            const label = isAl
                              ? '-'
                              : hasS1
                                ? `${formatHoursOneDecimal(rec.h1)} Hrs`
                                : '';
                            return (
                              <td
                                key={`h1-${key}`}
                                className="border-r-[3px] border-r-black border-b-[1.5px] border-b-slate-500 p-0 text-center"
                                style={{
                                  backgroundColor: hasS1 ? s1Theme.background : '#ffffff',
                                  color: hasS1 ? s1Theme.hoursFont : '#000000',
                                }}
                                title={
                                  hasS1
                                    ? `${buildHoursHoverNote(rec.s1, rec.n1, dt)}${
                                        !isLocked ? '\nClick to edit timing' : ''
                                      }`
                                    : undefined
                                }
                              >
                                {hasS1 ? (
                                  <button
                                    type="button"
                                    disabled={isLocked}
                                    onClick={() => onClickHours(key, 1, rec.s1, rec.n1)}
                                    className="w-full h-[24px] text-center font-num font-extrabold hover:underline disabled:cursor-default cursor-pointer"
                                    style={{ color: s1Theme.hoursFont }}
                                  >
                                    {label}
                                  </button>
                                ) : (
                                  <div className="h-[24px]" />
                                )}
                              </td>
                            );
                          }

                          // Sub-row 3: Shift 2 Dropdown (ALWAYS includes Off; if day is Off, Slot 2 is Off too!)
                          if (subRow === 3) {
                            const s2Theme = colorsForShift(rec.s2);
                            const disableSlot2 = isLocked || rec.s1 === ANNUAL_LEAVE;
                            const slot2Val = isDayOff ? OFF : rec.s2 || '';
                            return (
                              <td
                                key={`s2-${key}`}
                                className="border-r-[3px] border-r-black border-b-[1.5px] border-b-slate-500 p-0 text-center"
                                style={{
                                  backgroundColor: rec.s2 ? s2Theme.background : '#ffffff',
                                  color: rec.s2 ? s2Theme.font : '#000000',
                                }}
                              >
                                <ShiftSelectCell
                                  compact
                                  ariaLabel={`${formatDayMonthShort(dt)} shift 2`}
                                  disabled={disableSlot2}
                                  value={slot2Val}
                                  options={CALENDAR_SHIFT_OPTIONS}
                                  onChange={(val) => handleDropdownChange(key, 2, val)}
                                />
                              </td>
                            );
                          }

                          // Sub-row 4: Hours 2 (with "Hrs") — Continuous thick bottom border on every week including Week 5
                          const s2Theme = colorsForShift(rec.s2);
                          const hasS2 = isWorkShift(rec.s2);
                          const label2 = hasS2 ? `${formatHoursOneDecimal(rec.h2)} Hrs` : '';
                          return (
                            <td
                              key={`h2-${key}`}
                              className="border-r-[3px] border-b-[3px] border-black p-0 text-center"
                              style={{
                                backgroundColor: hasS2 ? s2Theme.background : '#ffffff',
                                color: hasS2 ? s2Theme.hoursFont : '#000000',
                              }}
                              title={
                                hasS2
                                  ? `${buildHoursHoverNote(rec.s2, rec.n2, dt)}${
                                      !isLocked ? '\nClick to edit timing' : ''
                                    }`
                                  : undefined
                              }
                            >
                              {hasS2 ? (
                                <button
                                  type="button"
                                  disabled={isLocked}
                                  onClick={() => onClickHours(key, 2, rec.s2, rec.n2)}
                                  className="w-full h-[24px] text-center font-num font-extrabold hover:underline disabled:cursor-default cursor-pointer"
                                  style={{ color: s2Theme.hoursFont }}
                                >
                                  {label2}
                                </button>
                              ) : (
                                <div className="h-[24px]" />
                              )}
                            </td>
                          );
                        })}

                        {/* Col H: Weekly Hours — ALWAYS includes + X Sleep(s), plain background, larger & bolder */}
                        {subRow === 0 && (
                          <td
                            rowSpan={5}
                            className="border-r-[3px] border-b-[3px] border-black bg-white px-1 text-center align-middle"
                          >
                            <div className="flex flex-col items-center justify-center gap-0.5 font-num text-center">
                              <span className="text-[clamp(12px,1.02vw,15.5px)] font-black leading-tight text-black">
                                {pluralise(Number(exactNumber(weekly.hours)), 'Hour', 'Hours')}
                              </span>
                              <span className="text-[clamp(13px,1.1vw,16px)] font-black leading-none text-[#ff0000]">
                                +
                              </span>
                              <span className="text-[clamp(12px,1.02vw,15.5px)] font-black leading-tight text-[#614e1c]">
                                {formatSleepLabel(weekly.sleeps)}
                              </span>
                            </div>
                          </td>
                        )}

                        {/* Col I: Spacer (with continuous bottom border on final row) */}
                        <td
                          className={`border-r-[3px] ${isVeryLastRow ? 'border-b-[3px]' : ''} border-black bg-[#eef2f6] p-0`}
                          aria-hidden="true"
                        />

                        {/* Cols J..M: Summary & Expandable 3D Bar Chart */}
                        {renderRightSummaryCell(globalRowIdx)}
                      </tr>
                    );
                  });
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }
);

CalendarSheet.displayName = 'CalendarSheet';
