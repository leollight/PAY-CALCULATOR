import {
  ANNUAL_LEAVE,
  BANK_HOLIDAY,
  CycleStore,
  DAY_SHIFT,
  PaymentCycle,
  ShiftType,
  SLEEP_IN,
  TRAINING,
  WAKING_NIGHT,
} from '../types/payroll';
import { cycleForDate, makeDateKey, parseDateKey } from './dateCycle';
import {
  emptyRecord,
  formatClockTime12,
  isNightShift,
  isWorkShift,
  normalizeRecord,
  parseClockTime24,
} from './payrollEngine';
import type { ImportedCyclePayload } from './spreadsheetImport';

export interface DecodedVisibleDate {
  weekday?: string;
  day: number;
  month: number;
  explicitYear?: number;
}

export interface DecodedScreenshotShift {
  date?: string;
  weekday?: string;
  day: number;
  month: number;
  explicitYear?: number;
  shiftType: string;
  startTime24?: string;
  endTime24?: string;
  hours: number;
  rawTitle?: string;
}

const WEEKDAY_MAP: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

function getEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

/**
 * Actual UK Bank Holidays (Jan 1, Good Friday, Easter Monday, Early May BH,
 * Spring BH, Summer BH, Dec 25, Dec 26).
 */
export function isActualUkBankHoliday(dt: Date): boolean {
  const y = dt.getFullYear();
  const m = dt.getMonth() + 1;
  const d = dt.getDate();
  const dow = dt.getDay();

  if (m === 1 && d === 1) return true;
  if (m === 12 && (d === 25 || d === 26)) return true;

  const easter = getEasterSunday(y);
  const goodFriday = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() - 2, 12, 0, 0, 0);
  const easterMonday = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() + 1, 12, 0, 0, 0);
  if (
    (goodFriday.getMonth() + 1 === m && goodFriday.getDate() === d) ||
    (easterMonday.getMonth() + 1 === m && easterMonday.getDate() === d)
  ) {
    return true;
  }

  if (m === 5 && dow === 1 && d <= 7) return true;
  if (m === 5 && dow === 1 && d + 7 > 31) return true;
  if (m === 8 && dow === 1 && d + 7 > 31) return true;

  return false;
}

function mapShiftType(rawType: string, rawTitle: string, date: Date): ShiftType {
  const combined = `${rawType} ${rawTitle}`.toLowerCase();
  if (combined.includes('sleep')) return SLEEP_IN;
  if (combined.includes('waking') || (combined.includes('night') && !combined.includes('sleep'))) {
    return WAKING_NIGHT;
  }
  if (
    combined.includes('train') ||
    combined.includes('meet') ||
    combined.includes('induction') ||
    combined.includes('supervision') ||
    combined.includes('course')
  ) {
    return TRAINING;
  }
  if (combined.includes('annual') || combined.includes('leave') || combined.includes('pto')) {
    return ANNUAL_LEAVE;
  }
  if (combined.includes('bank holiday') || /\bbh\b/.test(combined)) {
    return BANK_HOLIDAY;
  }
  if (isActualUkBankHoliday(date)) {
    return BANK_HOLIDAY;
  }
  return DAY_SHIFT;
}

function parseWeekdayIndex(raw?: string): number {
  const key = String(raw || '').trim().toLowerCase();
  return key in WEEKDAY_MAP ? WEEKDAY_MAP[key] : -1;
}

/**
 * Globally resolves the exact year for every month present across ALL uploaded screenshots,
 * regardless of screenshot upload order (e.g. last-first, shuffled, or spanning Dec -> Jan).
 */
function buildMonthYearResolver(
  allObservations: DecodedVisibleDate[],
  referenceCycle: PaymentCycle
): (month: number, day: number, weekday?: string, explicitYear?: number, isoFallback?: string) => Date | null {
  const refEndYear = referenceCycle.end.getFullYear();
  const refStartYear = referenceCycle.start.getFullYear();
  const currentYear = new Date().getFullYear();

  // 1. Collect explicit (month -> year) anchors printed anywhere in ANY screenshot
  const explicitByMonth = new Map<number, number>();
  const monthsPresent = new Set<number>();

  for (const obs of allObservations) {
    if (obs.month >= 1 && obs.month <= 12) {
      monthsPresent.add(obs.month);
      if (obs.explicitYear && obs.explicitYear >= 2000 && obs.explicitYear <= 2099) {
        explicitByMonth.set(obs.month, obs.explicitYear);
      }
    }
  }

  // Propagate Dec <-> Jan explicit year boundaries (e.g. "Friday 1st January 2027" => Dec is 2026)
  if (explicitByMonth.has(1) && monthsPresent.has(12) && !explicitByMonth.has(12)) {
    explicitByMonth.set(12, explicitByMonth.get(1)! - 1);
  }
  if (explicitByMonth.has(12) && monthsPresent.has(1) && !explicitByMonth.has(1)) {
    explicitByMonth.set(1, explicitByMonth.get(12)! + 1);
  }
  // Propagate nearby months within the same calendar year if an explicit anchor exists
  if (explicitByMonth.size > 0) {
    for (const [anchorM, anchorY] of Array.from(explicitByMonth.entries())) {
      for (const m of monthsPresent) {
        if (explicitByMonth.has(m)) continue;
        if (anchorM === 1 && m >= 10) {
          explicitByMonth.set(m, anchorY - 1);
        } else if (anchorM === 12 && m <= 3) {
          explicitByMonth.set(m, anchorY + 1);
        } else if (Math.abs(m - anchorM) <= 5) {
          explicitByMonth.set(m, anchorY);
        }
      }
    }
  }

  // 2. For every month present, find the best calendar year using weekday alignment across ALL screenshots
  const inferredByMonth = new Map<number, number>();
  const candidateYears = Array.from(
    new Set([
      refEndYear,
      refStartYear,
      currentYear,
      refEndYear - 1,
      refEndYear + 1,
      currentYear - 1,
      currentYear + 1,
      refEndYear - 2,
      refEndYear + 2,
      refEndYear - 3,
      refEndYear + 3,
    ])
  );

  for (const m of monthsPresent) {
    if (explicitByMonth.has(m)) {
      inferredByMonth.set(m, explicitByMonth.get(m)!);
      continue;
    }

    const monthObs = allObservations.filter(
      (o) => o.month === m && o.day >= 1 && o.day <= 31 && parseWeekdayIndex(o.weekday) >= 0
    );

    if (monthObs.length > 0) {
      let bestYear = m === 12 && refStartYear !== refEndYear ? refStartYear : refEndYear;
      let bestScore = -1;
      let bestDistance = Number.POSITIVE_INFINITY;

      for (const yr of candidateYears) {
        let matches = 0;
        for (const o of monthObs) {
          const dt = new Date(yr, m - 1, o.day, 12, 0, 0, 0);
          if (dt.getMonth() === m - 1 && dt.getDate() === o.day && dt.getDay() === parseWeekdayIndex(o.weekday)) {
            matches++;
          }
        }
        const preferredRef = m === 12 && monthsPresent.has(1) ? refEndYear - 1 : refEndYear;
        const dist = Math.abs(yr - preferredRef);
        if (matches > bestScore || (matches === bestScore && dist < bestDistance)) {
          bestScore = matches;
          bestDistance = dist;
          bestYear = yr;
        }
      }
      if (bestScore > 0) {
        inferredByMonth.set(m, bestYear);
      }
    }
  }

  // Cross-check Dec/Jan year continuity if one was inferred via weekdays and the other had no weekday labels
  if (inferredByMonth.has(1) && monthsPresent.has(12) && !inferredByMonth.has(12)) {
    inferredByMonth.set(12, inferredByMonth.get(1)! - 1);
  }
  if (inferredByMonth.has(12) && monthsPresent.has(1) && !inferredByMonth.has(1)) {
    inferredByMonth.set(1, inferredByMonth.get(12)! + 1);
  }

  return (month, day, weekday, explicitYear, isoFallback) => {
    const parsedIso = parseDateKey(String(isoFallback || '').trim());
    const d = day >= 1 && day <= 31 ? day : parsedIso?.getDate() || 0;
    const m = month >= 1 && month <= 12 ? month : parsedIso ? parsedIso.getMonth() + 1 : 0;
    if (!d || !m) return parsedIso;

    if (explicitYear && explicitYear >= 2000 && explicitYear <= 2099) {
      const dt = new Date(explicitYear, m - 1, d, 12, 0, 0, 0);
      if (dt.getMonth() === m - 1 && dt.getDate() === d) return dt;
    }

    const dow = parseWeekdayIndex(weekday);

    // Prefer our globally solved month-year anchor (completely upload-order-independent)
    const globalYear = inferredByMonth.get(m);
    if (globalYear) {
      const dt = new Date(globalYear, m - 1, d, 12, 0, 0, 0);
      if (dt.getMonth() === m - 1 && dt.getDate() === d && (dow === -1 || dt.getDay() === dow)) {
        return dt;
      }
    }

    // Fallback: match weekday against candidate years
    if (dow >= 0) {
      for (const yr of candidateYears) {
        const dt = new Date(yr, m - 1, d, 12, 0, 0, 0);
        if (dt.getMonth() === m - 1 && dt.getDate() === d && dt.getDay() === dow) {
          return dt;
        }
      }
    }

    if (parsedIso && parsedIso.getMonth() === m - 1 && parsedIso.getDate() === d) {
      return parsedIso;
    }

    const fallbackYear = globalYear || (m === 12 && refStartYear !== refEndYear ? refStartYear : refEndYear);
    const fallback = new Date(fallbackYear, m - 1, d, 12, 0, 0, 0);
    return fallback.getMonth() === m - 1 && fallback.getDate() === d ? fallback : null;
  };
}

function normalizeTime24(raw?: string): string {
  const s = String(raw || '').trim();
  const m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return '';
  const h = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (h < 0 || h > 23 || mm < 0 || mm > 59) return '';
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

interface EncodedScreenshotImage {
  mimeType: string;
  base64: string;
  fileName: string;
  fingerprint: string;
}

const clientDecodeCache = new Map<
  string,
  { shifts: DecodedScreenshotShift[]; visibleDates: DecodedVisibleDate[] }
>();

function quickFingerprint(text: string): string {
  // Fast deterministic FNV-1a 64-bit-ish dual hash over length + samples + full stride
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const step = Math.max(1, Math.floor(text.length / 4096));
  for (let i = 0; i < text.length; i += step) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return `${text.length}:${(h1 >>> 0).toString(36)}:${(h2 >>> 0).toString(36)}`;
}

async function fileToBase64Image(file: File): Promise<EncodedScreenshotImage> {
  // Always downscale large mobile/desktop screenshots to max 1280px JPEG (q=0.78)
  // This reduces payload size 5x-10x and dramatically speeds up upload + vision decoding
  // while keeping roster text completely sharp.
  if (typeof document !== 'undefined' && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      const targetW = Math.max(1, Math.round(bitmap.width * scale));
      const targetH = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(bitmap, 0, 0, targetW, targetH);
        bitmap.close();
        const compressed = canvas.toDataURL('image/jpeg', 0.78);
        const base64 = compressed.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
        return {
          mimeType: 'image/jpeg',
          base64,
          fileName: file.name,
          fingerprint: `${file.size}:${quickFingerprint(base64)}`,
        };
      }
      bitmap.close();
    } catch {
      // Fallback to FileReader path below
    }
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read image ${file.name}`));
    reader.readAsDataURL(file);
  });

  if (typeof document !== 'undefined') {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode error'));
        el.src = dataUrl;
      });
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/jpeg', 0.78);
        const base64 = compressed.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
        return {
          mimeType: 'image/jpeg',
          base64,
          fileName: file.name,
          fingerprint: `${file.size}:${quickFingerprint(base64)}`,
        };
      }
    } catch {
      // Fall through to raw data URL
    }
  }

  const mimeMatch = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
  const mimeType = mimeMatch ? mimeMatch[1].toLowerCase() : file.type || 'image/jpeg';
  const base64 = dataUrl.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
  return {
    mimeType,
    base64,
    fileName: file.name,
    fingerprint: `${file.size}:${quickFingerprint(base64)}`,
  };
}

export function isImageFile(file: File): boolean {
  if (file.type && file.type.toLowerCase().startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|heic|heif)$/i.test(file.name);
}

interface NormalizedDecodedShift {
  date: Date;
  dateKey: string;
  shift: ShiftType;
  start24: string;
  end24: string;
  startMin: number;
  hours: number;
  note: string;
}

/**
 * Globally resolves years across all screenshots, deduplicates overlapping screenshots,
 * sorts strictly chronologically by Date -> Daytime before Night -> Start Time,
 * and groups every shift into its exact 21st–20th payment cycle regardless of upload order.
 */
export function groupDecodedShiftsByCycle(
  rawShifts: DecodedScreenshotShift[],
  referenceCycle: PaymentCycle,
  visibleDates: DecodedVisibleDate[] = []
): ImportedCyclePayload[] {
  const allObservations: DecodedVisibleDate[] = [
    ...visibleDates,
    ...rawShifts.map((s) => ({
      weekday: s.weekday,
      day: s.day,
      month: s.month,
      explicitYear: s.explicitYear,
    })),
  ];

  const resolveDate = buildMonthYearResolver(allObservations, referenceCycle);

  // 1. Resolve & normalize every extracted shift
  const normalizedList: NormalizedDecodedShift[] = [];
  for (const item of rawShifts) {
    const dt = resolveDate(item.month, item.day, item.weekday, item.explicitYear, item.date);
    if (!dt) continue;

    const dateKey = makeDateKey(dt);
    const shift = mapShiftType(item.shiftType || '', item.rawTitle || '', dt);
    const start24 = normalizeTime24(item.startTime24);
    const end24 = normalizeTime24(item.endTime24);

    let hoursNum =
      typeof item.hours === 'number' && isFinite(item.hours) ? Math.round(item.hours * 100) / 100 : 0;
    if (hoursNum <= 0 && start24 && end24) {
      const sMin = parseClockTime24(start24);
      const eMin = parseClockTime24(end24);
      if (sMin !== null && eMin !== null) {
        let diff = eMin - sMin;
        if (diff <= 0) diff += 24 * 60;
        hoursNum = Math.round((diff / 60) * 100) / 100;
      }
    }
    if (hoursNum <= 0) {
      if (shift === SLEEP_IN) hoursNum = 9.0;
      else if (shift === WAKING_NIGHT) hoursNum = 10.0;
      else if (shift !== ANNUAL_LEAVE) continue;
    }

    const note =
      start24 && end24
        ? `${formatClockTime12(start24)}–${formatClockTime12(end24)}`
        : shift === SLEEP_IN
          ? '10:00pm–7:00am'
          : shift === WAKING_NIGHT
            ? '9:00pm–7:00am'
            : shift === ANNUAL_LEAVE
              ? hoursNum > 0
                ? 'AL_START'
                : 'AL_SINGLE'
              : '';

    const parsedStart = start24 ? parseClockTime24(start24) : null;
    const defaultStart = shift === SLEEP_IN ? 22 * 60 : shift === WAKING_NIGHT ? 21 * 60 : 7 * 60;

    normalizedList.push({
      date: dt,
      dateKey,
      shift,
      start24,
      end24,
      startMin: parsedStart ?? defaultStart,
      hours: hoursNum,
      note,
    });
  }

  // 2. STRICT GLOBAL CHRONOLOGICAL SORT (completely independent of upload order!)
  //    Date ascending -> Daytime shifts before Night shifts -> Start time ascending -> Shift name
  normalizedList.sort((a, b) => {
    if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
    const aNight = isNightShift(a.shift) ? 1 : 0;
    const bNight = isNightShift(b.shift) ? 1 : 0;
    if (aNight !== bNight) return aNight - bNight;
    if (a.startMin !== b.startMin) return a.startMin - b.startMin;
    if (a.shift !== b.shift) return a.shift.localeCompare(b.shift);
    return b.hours - a.hours;
  });

  // 3. Smart deduplication across overlapping screenshots
  const deduped: NormalizedDecodedShift[] = [];
  for (const item of normalizedList) {
    const dupIdx = deduped.findIndex((existing) => {
      if (existing.dateKey !== item.dateKey || existing.shift !== item.shift) return false;
      // Same exact timing OR same hours (overlapping screenshot where one omitted clock time)
      if (existing.start24 && item.start24 && existing.start24 === item.start24 && existing.end24 === item.end24) {
        return true;
      }
      if (Math.abs(existing.hours - item.hours) < 0.01) {
        return true;
      }
      return false;
    });

    if (dupIdx >= 0) {
      // Keep whichever version has richer timing info
      if (!deduped[dupIdx].start24 && item.start24) {
        deduped[dupIdx] = item;
      }
      continue;
    }
    deduped.push(item);
  }

  // 4. Group strictly sorted shifts into their respective 21st–20th payment cycles
  const byCycle = new Map<string, { cycle: PaymentCycle; store: CycleStore; shiftCount: number }>();

  for (const item of deduped) {
    const targetCycle = cycleForDate(item.date);
    let bucket = byCycle.get(targetCycle.startKey);
    if (!bucket) {
      bucket = { cycle: targetCycle, store: {}, shiftCount: 0 };
      byCycle.set(targetCycle.startKey, bucket);
    }

    const rec = bucket.store[item.dateKey] ? normalizeRecord(bucket.store[item.dateKey]) : emptyRecord();
    const hoursVal: number | '' = item.shift === ANNUAL_LEAVE && item.hours <= 0 ? '' : item.hours;

    if (!isWorkShift(rec.s1)) {
      rec.s1 = item.shift;
      rec.h1 = hoursVal;
      rec.n1 = item.note;
      rec.r1 = '';
      bucket.shiftCount++;
    } else if (rec.s1 === item.shift) {
      if (item.shift !== ANNUAL_LEAVE && item.note !== rec.n1) {
        rec.h1 = Math.round(((Number(rec.h1) || 0) + (Number(hoursVal) || 0)) * 100) / 100;
        rec.n1 = rec.n1 && item.note ? `${rec.n1}, ${item.note}` : rec.n1 || item.note;
        bucket.shiftCount++;
      }
    } else if (!isWorkShift(rec.s2)) {
      rec.s2 = item.shift;
      rec.h2 = hoursVal;
      rec.n2 = item.note;
      rec.r2 = '';
      bucket.shiftCount++;
    } else if (rec.s2 === item.shift) {
      if (item.shift !== ANNUAL_LEAVE && item.note !== rec.n2) {
        rec.h2 = Math.round(((Number(rec.h2) || 0) + (Number(hoursVal) || 0)) * 100) / 100;
        rec.n2 = rec.n2 && item.note ? `${rec.n2}, ${item.note}` : rec.n2 || item.note;
        bucket.shiftCount++;
      }
    }

    bucket.store[item.dateKey] = normalizeRecord(rec);
  }

  return Array.from(byCycle.values())
    .filter((b) => b.shiftCount > 0)
    .sort((a, b) => a.cycle.startKey.localeCompare(b.cycle.startKey))
    .map((b) => {
      // Ensure CycleStore keys are strictly sorted chronologically
      const sortedStore: CycleStore = {};
      for (const k of Object.keys(b.store).sort()) {
        sortedStore[k] = b.store[k];
      }
      return {
        cycle: b.cycle,
        store: sortedStore,
        shiftCount: b.shiftCount,
        mergeMode: 'merge' as const,
      };
    });
}

export async function parseScheduleScreenshots(
  files: File[],
  referenceCycle: PaymentCycle
): Promise<{ payloads: ImportedCyclePayload[]; error?: string }> {
  if (!files.length) return { payloads: [] };

  const encodedAll = await Promise.all(files.map(fileToBase64Image));

  // Deduplicate identical screenshots and reuse already-decoded entries instantly
  const seenFp = new Set<string>();
  const rawShifts: DecodedScreenshotShift[] = [];
  const visibleDates: DecodedVisibleDate[] = [];
  const toDecode: EncodedScreenshotImage[] = [];

  for (const img of encodedAll) {
    if (seenFp.has(img.fingerprint)) continue;
    seenFp.add(img.fingerprint);

    const cached = clientDecodeCache.get(img.fingerprint);
    if (cached) {
      rawShifts.push(...cached.shifts);
      visibleDates.push(...cached.visibleDates);
    } else {
      toDecode.push(img);
    }
  }

  if (toDecode.length > 0) {
    const apiBase = String(import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
    const resp = await fetch(`${apiBase}/api/parse-schedule-screenshots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        images: toDecode.map((i) => ({
          mimeType: i.mimeType,
          base64: i.base64,
          fileName: i.fileName,
        })),
        referenceDate: referenceCycle.endKey,
      }),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      shifts?: DecodedScreenshotShift[];
      visibleDates?: DecodedVisibleDate[];
      perImage?: Array<{
        shifts?: DecodedScreenshotShift[];
        visibleDates?: DecodedVisibleDate[];
      }>;
      error?: string;
    };

    if (!resp.ok) {
      return {
        payloads: [],
        error: data.error || 'Could not decode schedule screenshots. Please try again.',
      };
    }

    if (Array.isArray(data.perImage) && data.perImage.length === toDecode.length) {
      data.perImage.forEach((entry, idx) => {
        const sList = Array.isArray(entry?.shifts) ? entry.shifts : [];
        const vList = Array.isArray(entry?.visibleDates) ? entry.visibleDates : [];
        clientDecodeCache.set(toDecode[idx].fingerprint, {
          shifts: sList,
          visibleDates: vList,
        });
        rawShifts.push(...sList);
        visibleDates.push(...vList);
      });
    } else {
      if (Array.isArray(data.shifts)) rawShifts.push(...data.shifts);
      if (Array.isArray(data.visibleDates)) visibleDates.push(...data.visibleDates);
    }
  }

  if (rawShifts.length === 0) {
    return {
      payloads: [],
      error: 'No scheduled shifts were found in the selected screenshot(s).',
    };
  }

  return {
    payloads: groupDecodedShiftsByCycle(rawShifts, referenceCycle, visibleDates),
  };
}
