import {
  ANNUAL_LEAVE,
  AUTOMATIC_HOURS,
  BANK_HOLIDAY,
  BLANK_LABEL,
  CalculatorRow,
  CyclePayrollSummary,
  CycleRates,
  CycleStore,
  CycleThresholds,
  DAY_SHIFT,
  DayRecord,
  DEFAULT_NIGHT_NOTES,
  EMPTY_SHIFT_COLOR,
  OFF,
  PaymentCycle,
  SHIFT_COLORS,
  ShiftColorTheme,
  ShiftType,
  SLEEP_IN,
  TRACKED_SHIFTS,
  TRAINING,
  WAKING_NIGHT,
} from '../types/payroll';
import {
  addDays,
  formatDayMonthLong,
  formatFullHoverDate,
  formatShortWeekdayDate,
  getCycleDates,
  gridCellDate,
  isInCycle,
  makeDateKey,
  middayDate,
  sameCalendarDate,
} from './dateCycle';

export const SLEEP_IN_COUNTED_HOURS = 9.0;

export function emptyRecord(): DayRecord {
  return { s1: '', h1: '', n1: '', r1: '', s2: '', h2: '', n2: '', r2: '' };
}

export function isAlTag(v: string | undefined): boolean {
  return /^AL_(START|MID|END|SINGLE)$/.test(String(v || '').trim());
}

export function normalizeShift(val: string | undefined | null): ShiftType {
  const raw = String(val ?? '').trim();
  if (!raw || raw === BLANK_LABEL || raw === '-') return '';
  const low = raw.toLowerCase();
  if (low === 'off' || low === 'day off' || low === 'days off') return OFF;
  if (low.includes('day') && !low.includes('holiday')) return DAY_SHIFT;
  if (low.includes('sleep')) return SLEEP_IN;
  if (low.includes('waking') || low.includes('night')) return WAKING_NIGHT;
  if (low.includes('training') || low.includes('meeting')) return TRAINING;
  if (low.includes('bank') || low.includes('holiday')) return BANK_HOLIDAY;
  if (low.includes('annual') || low.includes('leave')) return ANNUAL_LEAVE;
  return '';
}

export function isWorkShift(shift: string | undefined | null): boolean {
  const canon = normalizeShift(shift);
  return canon !== '' && canon !== OFF;
}

export function isNightShift(shift: string | undefined | null): boolean {
  const canon = normalizeShift(shift);
  return canon === SLEEP_IN || canon === WAKING_NIGHT;
}

export function automaticHoursFor(shift: string | undefined | null): number | null {
  const canon = normalizeShift(shift);
  return Object.prototype.hasOwnProperty.call(AUTOMATIC_HOURS, canon) ? AUTOMATIC_HOURS[canon] : null;
}

export function needsManualHours(shift: string | undefined | null): boolean {
  const canon = normalizeShift(shift);
  return isWorkShift(canon) && canon !== ANNUAL_LEAVE && automaticHoursFor(canon) === null;
}

export function colorsForShift(shift: string | undefined | null): ShiftColorTheme {
  const canon = normalizeShift(shift);
  return SHIFT_COLORS[canon] || EMPTY_SHIFT_COLOR;
}

export function recordIsEmpty(rec: DayRecord | undefined | null): boolean {
  return !rec || (!rec.s1 && !rec.s2);
}

export function formatShiftLabelForHover(shift: string): string {
  if (!shift) return '';
  const s = String(shift).replace(/^[^\w\s]+/g, '').trim();
  if (s.toLowerCase() === 'day' || s.toLowerCase() === 'day shift') return 'Day shift';
  return s;
}

export function formatCurrency(amount: number): string {
  const n = Number(amount) || 0;
  const abs = Math.abs(n);
  const formatted = abs.toLocaleString('en-GB', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return n < 0 ? `-£${formatted}` : `£${formatted}`;
}

export function formatCurrencyCompactZero(amount: number): string {
  const n = Number(amount) || 0;
  if (Math.abs(n) < 0.005) return '£0';
  return formatCurrency(n);
}

export function exactNumber(value: number): string {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  return String(rounded);
}

export function formatHoursOneDecimal(value: number | null | ''): string {
  if (value === '' || value === null || value === undefined || isNaN(Number(value))) return '';
  const n = Math.round(Number(value) * 100) / 100;
  return Number.isInteger(n) ? n.toFixed(1) : String(n);
}

export function durationText(hours: number | '' | null | undefined): string {
  if (hours === '' || hours === null || hours === undefined) return '';
  const num = Number(hours);
  if (isNaN(num) || num === 0) return '';
  const total = Math.round(num * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h} ${h === 1 ? 'Hour' : 'Hours'}`);
  if (m) parts.push(`${m} ${m === 1 ? 'Min' : 'Mins'}`);
  return parts.join(', ');
}

export function pluralise(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/* ==================== TIME PARSING & INTERVAL MERGING ==================== */

export interface TimeInterval {
  start: number;
  end: number; // may exceed 1440 for overnight shifts
  label: string;
}

export function parseAnyTimeMinutes(val: string): number | null {
  if (!val) return null;
  const s = String(val).trim().toLowerCase();
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const mins = m[2] ? parseInt(m[2], 10) : 0;
  const ampm = m[3];
  if (ampm === 'pm' && h < 12) h += 12;
  else if (ampm === 'am' && h === 12) h = 0;
  return h * 60 + mins;
}

export function minutesToClockLabel(m: number): string {
  const norm = ((m % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const mm = norm % 60;
  const ap = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(mm).padStart(2, '0')}${ap}`;
}

export function parseClockTime24(value: string): number | null {
  const m = String(value || '').match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

export function formatClockTime12(value24: string): string {
  const mins = parseClockTime24(value24);
  if (mins === null) return '';
  const h24 = Math.floor(mins / 60);
  const mm = mins % 60;
  const ap = h24 >= 12 ? 'pm' : 'am';
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(mm).padStart(2, '0')}${ap}`;
}

export function extractTimeRanges(str: string | undefined): string[] {
  if (!str) return [];
  const s = String(str).trim();
  if (isAlTag(s)) return [];
  const regex = /(\d{1,2}(?::\d{2})?)\s*(am|pm)?\s*[-–—]\s*(\d{1,2}(?::\d{2})?)\s*(am|pm)?/gi;
  const ranges: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = regex.exec(s)) !== null) {
    let am1 = (m[2] || '').toLowerCase();
    const am2 = (m[4] || '').toLowerCase();
    if (!am1 && am2) {
      const h1 = parseInt(m[1].split(':')[0], 10);
      const h2 = parseInt(m[3].split(':')[0], 10);
      if (am2 === 'am') am1 = 'am';
      else if (h1 === 12) am1 = 'pm';
      else if (h1 < 12 && h2 === 12) am1 = 'am';
      else if (h1 >= 7 && h1 <= 11) am1 = 'am';
      else am1 = 'pm';
    }
    const canon = (raw: string, am: string) => {
      const p = raw.split(':');
      const h = parseInt(p[0], 10);
      const mm = p.length > 1 ? parseInt(p[1], 10) : 0;
      return `${h}:${String(mm).padStart(2, '0')}${am}`;
    };
    const r = `${canon(m[1], am1)}–${canon(m[3], am2)}`;
    if (!ranges.includes(r)) ranges.push(r);
  }
  return ranges.sort((a, b) => {
    const pa = a.split(/[–—-]/);
    const pb = b.split(/[–—-]/);
    const ma = parseAnyTimeMinutes(pa[0]) ?? 0;
    const mb = parseAnyTimeMinutes(pb[0]) ?? 0;
    return ma - mb;
  });
}

export function rangesToIntervals(ranges: string[]): TimeInterval[] {
  const out: TimeInterval[] = [];
  for (const r of ranges) {
    const p = r.split(/\s*[-–—]\s*/);
    if (p.length < 2) continue;
    const a = parseAnyTimeMinutes(p[0]);
    let b = parseAnyTimeMinutes(p[1]);
    if (a === null || b === null) continue;
    if (b <= a) b += 1440;
    out.push({ start: a, end: b, label: `${minutesToClockLabel(a)}–${minutesToClockLabel(b)}` });
  }
  out.sort((x, y) => x.start - y.start || x.end - y.end);
  const merged: TimeInterval[] = [];
  for (const iv of out) {
    const last = merged[merged.length - 1];
    if (last && iv.start <= last.end) {
      last.end = Math.max(last.end, iv.end);
      last.label = `${minutesToClockLabel(last.start)}–${minutesToClockLabel(last.end)}`;
    } else {
      merged.push({ ...iv });
    }
  }
  return merged;
}

export function mergeSameShiftTiming(
  existingNote: string,
  newNote: string,
  newHours: number
): { note: string; hours: number } {
  const ivs = rangesToIntervals([...extractTimeRanges(existingNote), ...extractTimeRanges(newNote)]);
  if (!ivs.length) return { note: newNote, hours: newHours };
  const totalMins = ivs.reduce((acc, iv) => acc + (iv.end - iv.start), 0);
  return {
    note: ivs.map((iv) => iv.label).join('\n'),
    hours: Math.round((totalMins / 60) * 100) / 100,
  };
}

export function getShiftTimeIntervals(shift: ShiftType, note: string): TimeInterval[] {
  const norm = normalizeShift(shift);
  if (!norm || norm === OFF || norm === ANNUAL_LEAVE) return [];
  const ranges = extractTimeRanges(note);
  if (ranges.length) {
    return ranges
      .map((r) => {
        const p = r.split(/\s*[-–—]\s*/);
        const a = parseAnyTimeMinutes(p[0]);
        let b = parseAnyTimeMinutes(p[1]);
        if (a === null || b === null) return null;
        if (b <= a) b += 1440;
        return { start: a, end: b, label: r };
      })
      .filter((x): x is TimeInterval => x !== null);
  }
  if (norm === SLEEP_IN) {
    return [{ start: 22 * 60, end: (24 + 7) * 60, label: '10:00pm–7:00am' }];
  }
  if (norm === WAKING_NIGHT) {
    return [{ start: 21 * 60, end: (24 + 7) * 60, label: '9:00pm–7:00am' }];
  }
  return [];
}

export function doIntervalsOverlap(i1: TimeInterval, i2: TimeInterval): boolean {
  return i1.start < i2.end && i1.end > i2.start;
}

export function findOverlappingInterval(
  proposed: TimeInterval,
  shift: ShiftType,
  note: string
): TimeInterval | null {
  const list = getShiftTimeIntervals(shift, note);
  for (const iv of list) {
    if (doIntervalsOverlap(proposed, iv)) return iv;
  }
  return null;
}

export function findCrossDayOverlap(
  date: Date,
  proposed: TimeInterval,
  shiftName: ShiftType,
  getRecordForAnyDate: (d: Date) => DayRecord | null
): { date: Date; shift: ShiftType; time: string; note: string; message: string } | null {
  const prev = addDays(date, -1);
  const prevRec = getRecordForAnyDate(prev);
  if (prevRec) {
    const pSlots: [ShiftType, string][] = [
      [prevRec.s1, prevRec.n1],
      [prevRec.s2, prevRec.n2],
    ];
    for (const [sh, nt] of pSlots) {
      const ivs = getShiftTimeIntervals(sh, nt);
      for (const iv of ivs) {
        if (iv.end > 1440) {
          const spill: TimeInterval = { start: 0, end: iv.end - 1440, label: iv.label };
          if (doIntervalsOverlap(proposed, spill)) {
            const oS = Math.max(proposed.start, spill.start);
            const oE = Math.min(proposed.end, spill.end);
            const t = `${minutesToClockLabel(iv.start)}–${minutesToClockLabel(iv.end)}`;
            return {
              date: prev,
              shift: sh,
              time: t,
              note: nt,
              message: `${shiftName} on ${formatShortWeekdayDate(date)} (${minutesToClockLabel(proposed.start)}–${minutesToClockLabel(proposed.end)}) overlaps ${sh} that started ${formatShortWeekdayDate(prev)} ${t}. Overlap: ${minutesToClockLabel(oS)}–${minutesToClockLabel(oE)}.`,
            };
          }
        }
      }
    }
  }

  if (proposed.end > 1440) {
    const next = addDays(date, 1);
    const nextRec = getRecordForAnyDate(next);
    if (nextRec) {
      const nSlots: [ShiftType, string][] = [
        [nextRec.s1, nextRec.n1],
        [nextRec.s2, nextRec.n2],
      ];
      for (const [sh, nt] of nSlots) {
        const ivs = getShiftTimeIntervals(sh, nt);
        for (const iv of ivs) {
          const shifted: TimeInterval = { start: iv.start + 1440, end: iv.end + 1440, label: iv.label };
          if (doIntervalsOverlap(proposed, shifted)) {
            const oS = Math.max(proposed.start, shifted.start);
            const oE = Math.min(proposed.end, shifted.end);
            const t = `${minutesToClockLabel(iv.start)}–${minutesToClockLabel(iv.end)}`;
            return {
              date: next,
              shift: sh,
              time: t,
              note: nt,
              message: `${shiftName} runs into ${sh} on ${formatShortWeekdayDate(next)} (${t}). Overlap: ${minutesToClockLabel(oS)}–${minutesToClockLabel(oE)}.`,
            };
          }
        }
      }
    }
  }
  return null;
}

/* ==================== RECORD NORMALIZATION ==================== */

export function normalizeRecord(input: Partial<DayRecord> | null | undefined): DayRecord {
  let s1 = normalizeShift(input?.s1);
  let s2 = normalizeShift(input?.s2);
  let h1: number | '' = input?.h1 === '' || input?.h1 === undefined || input?.h1 === null ? '' : Number(input.h1);
  let h2: number | '' = input?.h2 === '' || input?.h2 === undefined || input?.h2 === null ? '' : Number(input.h2);
  let n1 = String(input?.n1 || '');
  let n2 = String(input?.n2 || '');
  let r1: number | '' = input?.r1 === '' || input?.r1 === undefined || input?.r1 === null ? '' : Number(input.r1);
  let r2: number | '' = input?.r2 === '' || input?.r2 === undefined || input?.r2 === null ? '' : Number(input.r2);

  if (typeof h1 === 'number' && isNaN(h1)) h1 = '';
  if (typeof h2 === 'number' && isNaN(h2)) h2 = '';

  if (!s1 && s2) {
    s1 = s2; h1 = h2; n1 = n2; r1 = r2;
    s2 = ''; h2 = ''; n2 = ''; r2 = '';
  }

  if (s1 === OFF && isWorkShift(s2)) {
    s1 = s2; h1 = h2; n1 = n2; r1 = r2;
    s2 = ''; h2 = ''; n2 = ''; r2 = '';
  }

  if (s1 === OFF) {
    return { s1: OFF, h1: '', n1: '', r1: '', s2: '', h2: '', n2: '', r2: '' };
  }
  if (!s1) return emptyRecord();

  if (s1 === ANNUAL_LEAVE || s2 === ANNUAL_LEAVE) {
    if (s2 === ANNUAL_LEAVE && s1 !== ANNUAL_LEAVE) {
      s1 = s2; h1 = h2; n1 = n2; r1 = r2;
    }
    s2 = ''; h2 = ''; n2 = ''; r2 = '';
    n1 = isAlTag(n1) ? n1.trim() : 'AL_SINGLE';
    if (n1 === 'AL_MID' || n1 === 'AL_SINGLE') h1 = '';
    return { s1, h1, n1, r1: '', s2: '', h2: '', n2: '', r2: '' };
  }

  if (s2 === OFF) {
    s2 = ''; h2 = ''; n2 = ''; r2 = '';
  }

  if (isNightShift(s1) && isNightShift(s2)) {
    s2 = ''; h2 = ''; n2 = ''; r2 = '';
  }

  // Night shift always moves to slot 2 when paired with a daytime shift
  if (isNightShift(s1) && isWorkShift(s2) && !isNightShift(s2)) {
    [s1, s2] = [s2, s1];
    [h1, h2] = [h2, h1];
    [n1, n2] = [n2, n1];
    [r1, r2] = [r2, r1];
  } else if (isWorkShift(s1) && isWorkShift(s2) && !isNightShift(s1) && !isNightShift(s2)) {
    // When two daytime shifts share the same date, place the earlier-starting shift in slot 1
    const iv1 = getShiftTimeIntervals(s1, n1);
    const iv2 = getShiftTimeIntervals(s2, n2);
    if (iv1.length > 0 && iv2.length > 0 && iv2[0].start < iv1[0].start) {
      [s1, s2] = [s2, s1];
      [h1, h2] = [h2, h1];
      [n1, n2] = [n2, n1];
      [r1, r2] = [r2, r1];
    }
  }

  const auto1 = automaticHoursFor(s1);
  if (auto1 !== null && h1 === '') h1 = auto1;
  if (s2) {
    const auto2 = automaticHoursFor(s2);
    if (auto2 !== null && h2 === '') h2 = auto2;
  } else {
    h2 = ''; n2 = ''; r2 = '';
  }

  if (s2 && s2 === s1) {
    const merged = mergeSameShiftTiming(n1, n2, (typeof h1 === 'number' ? h1 : 0) + (typeof h2 === 'number' ? h2 : 0));
    h1 = merged.hours;
    n1 = merged.note;
    if (r1 === '') r1 = r2;
    s2 = ''; h2 = ''; n2 = ''; r2 = '';
  }

  if (needsManualHours(s2) && (h2 === '' || h2 <= 0)) {
    s2 = ''; h2 = ''; n2 = ''; r2 = '';
  }
  if (needsManualHours(s1) && (h1 === '' || h1 <= 0)) {
    if (isWorkShift(s2)) {
      s1 = s2; h1 = h2; n1 = n2; r1 = r2;
      s2 = ''; h2 = ''; n2 = ''; r2 = '';
    } else {
      return emptyRecord();
    }
  }

  if (s1 === SLEEP_IN && !n1) n1 = DEFAULT_NIGHT_NOTES[SLEEP_IN];
  if (s1 === WAKING_NIGHT && !n1) n1 = DEFAULT_NIGHT_NOTES[WAKING_NIGHT];
  if (s2 === SLEEP_IN && !n2) n2 = DEFAULT_NIGHT_NOTES[SLEEP_IN];
  if (s2 === WAKING_NIGHT && !n2) n2 = DEFAULT_NIGHT_NOTES[WAKING_NIGHT];

  if (s1 !== BANK_HOLIDAY) r1 = '';
  if (s2 !== BANK_HOLIDAY) r2 = '';

  return { s1, h1, n1, r1, s2, h2, n2, r2 };
}

/* ==================== HOVER NOTES ==================== */

export function buildDateHoverNote(date: Date, rec: DayRecord): string {
  const dateStr = formatFullHoverDate(date);
  const shifts: { shift: ShiftType; ranges: string[] }[] = [];
  if (isWorkShift(rec.s1)) {
    shifts.push({ shift: rec.s1, ranges: extractTimeRanges(rec.n1) });
  }
  if (isWorkShift(rec.s2) && rec.s2 !== rec.s1) {
    shifts.push({ shift: rec.s2, ranges: extractTimeRanges(rec.n2) });
  }
  if (!shifts.length) return dateStr;
  const numbered = shifts.length > 1;
  const lines = [dateStr];
  shifts.forEach((item, idx) => {
    const label = formatShiftLabelForHover(item.shift);
    const prefix = numbered ? `${idx + 1}. ` : '';
    if (item.ranges.length) {
      lines.push(`${prefix}${label}; ${item.ranges.join(', ')}`);
    } else {
      lines.push(`${prefix}${label}`);
    }
  });
  return lines.join('\n');
}

export function buildHoursHoverNote(shift: ShiftType, note: string, date: Date): string {
  const label = formatShiftLabelForHover(shift);
  const ranges = extractTimeRanges(note);
  const dateStr = formatFullHoverDate(date);
  if (!ranges.length) return `${label}\n${dateStr}`;
  return `${label}; ${ranges.join(', ')}\n${dateStr}`;
}

/* ==================== ANNUAL LEAVE SPLITTING ==================== */

export function splitAnnualLeaveHours(totalHours: number): {
  firstHalf: number;
  secondHalf: number;
  total: number;
} {
  const h = Math.round(Number(totalHours) * 100) / 100;
  const firstHalf = Math.round((h / 2) * 100) / 100;
  const secondHalf = Math.round((h - firstHalf) * 100) / 100;
  return { firstHalf, secondHalf, total: h };
}

/* ==================== PAYROLL ENGINE ==================== */

export function countedHoursFor(shift: ShiftType, rawHours: number | ''): number {
  const canon = normalizeShift(shift);
  if (typeof rawHours === 'number' && !isNaN(rawHours)) return rawHours;
  if (canon === SLEEP_IN) return SLEEP_IN_COUNTED_HOURS;
  const auto = automaticHoursFor(canon);
  return auto !== null ? auto : 0;
}

export function rateForShift(shift: ShiftType, rates: CycleRates, explicitRate?: number | ''): number {
  const canon = normalizeShift(shift);
  if (canon === SLEEP_IN) return rates.sleep;
  if (canon === BANK_HOLIDAY) {
    return typeof explicitRate === 'number' && explicitRate > 0 ? explicitRate : rates.bh;
  }
  return rates.day;
}

export function computeCyclePayroll(
  store: CycleStore,
  cycle: PaymentCycle,
  rates: CycleRates,
  thresholds: CycleThresholds,
  today: Date = middayDate(new Date())
): CyclePayrollSummary {
  const counts: Record<string, number> = {};
  const hours: Record<string, number> = {};
  const amounts: Record<string, number> = {};

  for (const sh of TRACKED_SHIFTS) {
    counts[sh] = 0;
    hours[sh] = 0;
    amounts[sh] = 0;
  }

  let dayOffCount = 0;
  let workedDays = 0;
  let totalHours = 0;
  let grossPay = 0;
  const calculatorRows: CalculatorRow[] = [];

  for (const date of getCycleDates(cycle)) {
    const key = makeDateKey(date);
    const rec = store[key] ? normalizeRecord(store[key]) : emptyRecord();
    const isToday = sameCalendarDate(date, today);
    const seen: Record<string, boolean> = {};

    const slots: { shift: ShiftType; hours: number | ''; note: string; rate: number | ''; idx: 1 | 2 }[] = [
      { shift: rec.s1, hours: rec.h1, note: rec.n1, rate: rec.r1, idx: 1 },
      { shift: rec.s2, hours: rec.h2, note: rec.n2, rate: rec.r2, idx: 2 },
    ];

    for (const sl of slots) {
      if (!isWorkShift(sl.shift) || seen[sl.shift]) continue;
      seen[sl.shift] = true;
      counts[sl.shift]++;
      const hVal =
        sl.shift === ANNUAL_LEAVE
          ? typeof sl.hours === 'number'
            ? sl.hours
            : 0
          : countedHoursFor(sl.shift, sl.hours);
      hours[sl.shift] = Math.round((hours[sl.shift] + hVal) * 100) / 100;
      totalHours = Math.round((totalHours + hVal) * 100) / 100;
    }

    const distinct = Object.keys(seen);
    const isOnlyAl = distinct.length === 1 && distinct[0] === ANNUAL_LEAVE;
    if (distinct.length === 0) {
      dayOffCount++;
    } else if (!isOnlyAl) {
      workedDays++;
    }

    if (recordIsEmpty(rec) || rec.s1 === OFF) continue;

    const dateHoverNote = buildDateHoverNote(date, rec);

    if (rec.s1 === ANNUAL_LEAVE) {
      if (rec.n1 === 'AL_MID') continue; // Intermediate multi-day AL shows on Sheet B only
      const isSingle = rec.n1 === 'AL_SINGLE' || rec.h1 === '';
      const alH = typeof rec.h1 === 'number' ? rec.h1 : null;
      const alAmt = alH !== null ? alH * rates.day : 0;
      amounts[ANNUAL_LEAVE] += alAmt;
      grossPay += alAmt;
      calculatorRows.push({
        dateKey: key,
        dateLabel: formatDayMonthLong(date),
        fullDateLabel: formatFullHoverDate(date),
        shift: ANNUAL_LEAVE,
        hours: isSingle ? null : alH,
        hoursDisplay: isSingle || alH === null ? '-' : formatHoursOneDecimal(alH),
        rate: rates.day,
        amount: alAmt,
        note: rec.n1,
        isAl: true,
        isToday,
        slotIndex: 1,
        dateHoverNote,
        shiftHoverNote: `Annual Leave; ${formatFullHoverDate(date)}`,
        hoursHoverNote: buildHoursHoverNote(ANNUAL_LEAVE, '', date),
      });
      continue;
    }

    for (const sl of slots) {
      if (!isWorkShift(sl.shift)) continue;
      const hNum = countedHoursFor(sl.shift, sl.hours);
      const rt = rateForShift(sl.shift, rates, sl.rate);
      const amt = hNum * rt;
      amounts[sl.shift] += amt;
      grossPay += amt;
      calculatorRows.push({
        dateKey: key,
        dateLabel: formatDayMonthLong(date),
        fullDateLabel: formatFullHoverDate(date),
        shift: sl.shift,
        hours: hNum,
        hoursDisplay: formatHoursOneDecimal(hNum),
        rate: rt,
        amount: amt,
        note: sl.note,
        isAl: false,
        isToday,
        slotIndex: sl.idx,
        dateHoverNote,
        shiftHoverNote: `${formatShiftLabelForHover(sl.shift)}; ${formatFullHoverDate(date)}`,
        hoursHoverNote: buildHoursHoverNote(sl.shift, sl.note, date),
      });
    }
  }

  // Exact Google Sheets / Excel floating-point formula chain (no premature intermediate rounding)
  const pensionContribution = Math.max(grossPay - thresholds.pt, 0) * 0.05;
  const pensionTaxRelief = pensionContribution * 0.2;
  const pensionDeduction = pensionContribution - pensionTaxRelief;
  const employerContribution = Math.max(grossPay - thresholds.pt, 0) * 0.03;
  const taxableIncome = Math.max(grossPay - thresholds.tf, 0);
  const incomeTax = taxableIncome * 0.2;
  const nationalInsurance = taxableIncome * 0.08;
  const totalDeductions = pensionDeduction + incomeTax + nationalInsurance;
  const netPay = grossPay - totalDeductions;

  const netPct = grossPay > 0 ? (netPay / grossPay) * 100 : 0;
  const dedPct = grossPay > 0 ? (totalDeductions / grossPay) * 100 : 0;

  return {
    counts,
    hours,
    amounts,
    workedDays,
    dayOffCount,
    totalHours,
    grossPay,
    pensionContribution,
    pensionTaxRelief,
    pensionDeduction,
    employerContribution,
    taxableIncome,
    incomeTax,
    nationalInsurance,
    totalDeductions,
    netPay,
    netPct,
    dedPct,
    calculatorRows,
  };
}

export function computeWeeklyHours(
  store: CycleStore,
  cycle: PaymentCycle,
  weekIndex: number
): { hours: number; sleeps: number } {
  let hours = 0;
  let sleeps = 0;
  for (let d = 0; d < 7; d++) {
    const dt = gridCellDate(cycle, weekIndex, d);
    if (!isInCycle(dt, cycle)) continue;
    const key = makeDateKey(dt);
    const rec = store[key] ? normalizeRecord(store[key]) : emptyRecord();
    const seen: Record<string, boolean> = {};
    for (const [sh, hr] of [
      [rec.s1, rec.h1],
      [rec.s2, rec.h2],
    ] as [ShiftType, number | ''][]) {
      if (!isWorkShift(sh) || seen[sh]) continue;
      seen[sh] = true;
      if (sh === SLEEP_IN) {
        sleeps++;
      } else {
        const hVal = sh === ANNUAL_LEAVE ? (typeof hr === 'number' ? hr : 0) : countedHoursFor(sh, hr);
        hours = Math.round((hours + hVal) * 100) / 100;
      }
    }
  }
  return { hours, sleeps };
}
