import { PaymentCycle } from '../types/payroll';

export const CYCLE_START_DAY = 21;
export const CYCLE_END_DAY = 20;
export const NUMBER_OF_WEEKS = 5;
export const DAYS_PER_WEEK = 7;

const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function middayDate(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0);
  return d;
}

export function makeDateKey(date: Date): string {
  const d = middayDate(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDateKey(key: string): Date | null {
  const parts = String(key || '').split('-');
  if (parts.length !== 3) return null;
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  if (isNaN(y) || isNaN(m) || isNaN(d)) return null;
  const dt = new Date(y, m, d, 12, 0, 0, 0);
  if (dt.getFullYear() !== y || dt.getMonth() !== m || dt.getDate() !== d) return null;
  return dt;
}

export function addDays(date: Date, days: number): Date {
  const d = middayDate(date);
  d.setDate(d.getDate() + days);
  return middayDate(d);
}

export function sameCalendarDate(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function getCycleStartDate(year: number, month: number): Date {
  return new Date(year, month, CYCLE_START_DAY, 12, 0, 0, 0);
}

export function getCycleEndDate(startDate: Date): Date {
  return new Date(startDate.getFullYear(), startDate.getMonth() + 1, CYCLE_END_DAY, 12, 0, 0, 0);
}

export function buildPaymentCycle(startDate: Date): PaymentCycle {
  const start = middayDate(startDate);
  const end = getCycleEndDate(start);
  const endMonthLong = MONTHS_LONG[end.getMonth()].toUpperCase();
  const endMonthShort = MONTHS_SHORT[end.getMonth()].toUpperCase();
  const startMonthLong = MONTHS_LONG[start.getMonth()].toUpperCase();
  return {
    start,
    end,
    startKey: makeDateKey(start),
    endKey: makeDateKey(end),
    shortTitle: `${endMonthLong} ${end.getFullYear()}`,
    title: `${endMonthLong} ${end.getFullYear()} PAYMENT CYCLE`,
    dateRangeLabel: `(${start.getDate()} ${startMonthLong} - ${end.getDate()} ${endMonthLong})`,
    payLabel: `${endMonthShort} PAY`,
  };
}

export function getCurrentPaymentCycle(now: Date = new Date()): PaymentCycle {
  const today = middayDate(now);
  const start =
    today.getDate() >= CYCLE_START_DAY
      ? getCycleStartDate(today.getFullYear(), today.getMonth())
      : getCycleStartDate(today.getFullYear(), today.getMonth() - 1);
  return buildPaymentCycle(start);
}

export function cycleFromStartKey(startKey: string): PaymentCycle {
  const parsed = parseDateKey(startKey);
  if (!parsed) return getCurrentPaymentCycle();
  return buildPaymentCycle(parsed);
}

export function cycleForDate(date: Date): PaymentCycle {
  const d = middayDate(date);
  const start =
    d.getDate() >= CYCLE_START_DAY
      ? getCycleStartDate(d.getFullYear(), d.getMonth())
      : getCycleStartDate(d.getFullYear(), d.getMonth() - 1);
  return buildPaymentCycle(start);
}

export function shiftCycleByMonths(cycle: PaymentCycle, deltaMonths: number): PaymentCycle {
  const nextStart = getCycleStartDate(cycle.start.getFullYear(), cycle.start.getMonth() + deltaMonths);
  return buildPaymentCycle(nextStart);
}

export function getCycleDates(cycle: PaymentCycle): Date[] {
  const dates: Date[] = [];
  let cur = new Date(cycle.start);
  while (cur.getTime() <= cycle.end.getTime()) {
    dates.push(new Date(cur));
    cur = addDays(cur, 1);
  }
  return dates;
}

export function isInCycle(date: Date, cycle: PaymentCycle): boolean {
  const t = middayDate(date).getTime();
  return t >= cycle.start.getTime() && t <= cycle.end.getTime();
}

export function isCycleEnded(cycle: PaymentCycle, now: Date = new Date()): boolean {
  const today = middayDate(now);
  return cycle.end.getTime() < today.getTime();
}

/**
 * Exact v85 5-week Calendar Grid date mapping:
 * Normally week 0 starts on the Monday of cycle.start's week.
 * If a 30/31-day cycle spills into a 6th week, those last 1-2 day(s) wrap into
 * the empty boxes at the start of Week 1 so every cycle date fits in 5 weeks.
 */
export function gridCellDate(cycle: PaymentCycle, week: number, dayIndexMonFirst: number): Date {
  const mondayOffset = (cycle.start.getDay() + 6) % 7;
  const date = addDays(cycle.start, week * DAYS_PER_WEEK + dayIndexMonFirst - mondayOffset);
  if (week === 0 && date.getTime() < cycle.start.getTime()) {
    const wrapped = addDays(date, NUMBER_OF_WEEKS * DAYS_PER_WEEK);
    if (isInCycle(wrapped, cycle)) {
      return wrapped;
    }
  }
  return date;
}

export function formatDayMonthLong(date: Date): string {
  return `${date.getDate()} ${MONTHS_LONG[date.getMonth()]}`;
}

export function formatDayMonthShort(date: Date): string {
  return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
}

export function formatShortWeekdayDate(date: Date): string {
  return `${DAYS_SHORT[date.getDay()]} ${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
}

export function formatFullHoverDate(date: Date): string {
  return `${DAYS_SHORT[date.getDay()]}, ${date.getDate()} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}.`;
}

export function formatCycleSpanLabel(cycle: PaymentCycle): string {
  return `${cycle.start.getDate()} ${MONTHS_SHORT[cycle.start.getMonth()]} ${cycle.start.getFullYear()} – ${cycle.end.getDate()} ${MONTHS_SHORT[cycle.end.getMonth()]} ${cycle.end.getFullYear()}`;
}

export function dateKeysInRange(startKey: string, endKey: string): string[] {
  const s = parseDateKey(startKey);
  const e = parseDateKey(endKey);
  if (!s || !e || s.getTime() > e.getTime()) return [];
  const out: string[] = [];
  let cur = new Date(s);
  while (cur.getTime() <= e.getTime()) {
    out.push(makeDateKey(cur));
    cur = addDays(cur, 1);
  }
  return out;
}

export function getMonthLabel(year: number, monthIndex: number): string {
  return `${MONTHS_LONG[monthIndex]} ${year}`;
}
