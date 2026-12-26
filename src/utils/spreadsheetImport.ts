import {
  ANNUAL_LEAVE,
  CycleStore,
  PaymentCycle,
  ShiftType,
  SLEEP_IN,
  WAKING_NIGHT,
} from '../types/payroll';
import {
  buildPaymentCycle,
  cycleForDate,
  getCycleStartDate,
  isInCycle,
  makeDateKey,
} from './dateCycle';
import {
  emptyRecord,
  isWorkShift,
  normalizeRecord,
  normalizeShift,
} from './payrollEngine';

const MONTHS_LONG = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

const MONTHS_SHORT = [
  'jan', 'feb', 'mar', 'apr', 'may', 'jun',
  'jul', 'aug', 'sep', 'oct', 'nov', 'dec',
];

const MONTH_NAME_REGEX =
  '(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)';

export interface ImportedCyclePayload {
  cycle: PaymentCycle;
  store: CycleStore;
  shiftCount: number;
  mergeMode?: 'replace' | 'merge';
}

function parseMonthIndex(raw: string): number {
  const low = raw.trim().toLowerCase().replace(/\.$/, '');
  const longIdx = MONTHS_LONG.indexOf(low);
  if (longIdx >= 0) return longIdx;
  if (low === 'sept') return 8;
  return MONTHS_SHORT.indexOf(low.slice(0, 3));
}

function parseCycleTitle(text: string): PaymentCycle | null {
  const s = String(text || '').trim();
  if (!s) return null;

  // Match "JANUARY 2027 PAYMENT CYCLE", "DEC 2026", "NOVEMBER 2025 PAYMENT CYCLE", etc.
  const re = new RegExp(`\\b${MONTH_NAME_REGEX}\\.?\\s+(20\\d{2})\\b`, 'i');
  const m = s.match(re);
  if (m) {
    const endMonth = parseMonthIndex(m[1]);
    const endYear = parseInt(m[2], 10);
    if (endMonth >= 0 && !isNaN(endYear)) {
      // Payment cycle named "JANUARY 2027" starts 21 Dec 2026 (endMonth - 1)
      return buildPaymentCycle(getCycleStartDate(endYear, endMonth - 1));
    }
  }
  return null;
}

/**
 * Parse a date that explicitly includes a 4-digit year so we can infer the cycle
 * even if Row 1 title is missing or formatted unusually.
 */
function parseFullDateWithYear(raw: string): Date | null {
  const s = String(raw || '')
    .trim()
    .replace(/^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*[,\s]+/i, '')
    .trim();
  if (!s) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const mIso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (mIso) {
    const y = parseInt(mIso[1], 10);
    const mo = parseInt(mIso[2], 10) - 1;
    const d = parseInt(mIso[3], 10);
    const dt = new Date(y, mo, d, 12, 0, 0, 0);
    if (dt.getFullYear() === y && dt.getMonth() === mo && dt.getDate() === d) return dt;
  }

  // DD Month YYYY or DD-Mon-YYYY
  const reDmy = new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-/.]+${MONTH_NAME_REGEX}\\.?[\\s\\-/.,]+(20\\d{2})$`, 'i');
  const mDmy = s.match(reDmy);
  if (mDmy) {
    const d = parseInt(mDmy[1], 10);
    const mo = parseMonthIndex(mDmy[2]);
    const y = parseInt(mDmy[3], 10);
    if (mo >= 0 && d >= 1 && d <= 31) {
      const dt = new Date(y, mo, d, 12, 0, 0, 0);
      if (dt.getMonth() === mo && dt.getDate() === d) return dt;
    }
  }

  // Month DD, YYYY
  const reMdy = new RegExp(`^${MONTH_NAME_REGEX}\\.?[\\s\\-]+(\\d{1,2})(?:st|nd|rd|th)?[\\s,]+(20\\d{2})$`, 'i');
  const mMdy = s.match(reMdy);
  if (mMdy) {
    const mo = parseMonthIndex(mMdy[1]);
    const d = parseInt(mMdy[2], 10);
    const y = parseInt(mMdy[3], 10);
    if (mo >= 0 && d >= 1 && d <= 31) {
      const dt = new Date(y, mo, d, 12, 0, 0, 0);
      if (dt.getMonth() === mo && dt.getDate() === d) return dt;
    }
  }

  // DD/MM/YYYY (UK) or MM/DD/YYYY (US fallback)
  const mSlash = s.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](20\d{2})$/);
  if (mSlash) {
    const a = parseInt(mSlash[1], 10);
    const b = parseInt(mSlash[2], 10);
    const y = parseInt(mSlash[3], 10);
    if (b >= 1 && b <= 12 && a >= 1 && a <= 31) {
      const dt = new Date(y, b - 1, a, 12, 0, 0, 0);
      if (dt.getMonth() === b - 1 && dt.getDate() === a) return dt;
    }
    if (a >= 1 && a <= 12 && b >= 1 && b <= 31) {
      const dt = new Date(y, a - 1, b, 12, 0, 0, 0);
      if (dt.getMonth() === a - 1 && dt.getDate() === b) return dt;
    }
  }

  return null;
}

function parseDateInCycle(raw: string, cycle: PaymentCycle): Date | null {
  const s = String(raw || '')
    .trim()
    .replace(/^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*[,\s]+/i, '')
    .trim();
  if (!s) return null;

  const tryDayMonth = (day: number, mon: number, explicitYear?: number): Date | null => {
    if (mon < 0 || mon > 11 || day < 1 || day > 31) return null;
    const years = explicitYear
      ? [explicitYear]
      : [cycle.start.getFullYear(), cycle.end.getFullYear()];
    for (const yr of years) {
      const dt = new Date(yr, mon, day, 12, 0, 0, 0);
      if (dt.getMonth() === mon && dt.getDate() === day && isInCycle(dt, cycle)) {
        return dt;
      }
    }
    return null;
  };

  // Format: "21 December", "21 Dec", "21-Dec", "21-Dec-2026", "21st Dec 26", "21 December 2026"
  const reDmy = new RegExp(
    `^(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-/.]+${MONTH_NAME_REGEX}\\.?(?:[\\s\\-/.,]+(\\d{2,4}))?$`,
    'i'
  );
  const m1 = s.match(reDmy);
  if (m1) {
    const day = parseInt(m1[1], 10);
    const mon = parseMonthIndex(m1[2]);
    const yr = m1[3] ? (m1[3].length === 2 ? 2000 + parseInt(m1[3], 10) : parseInt(m1[3], 10)) : undefined;
    const hit = tryDayMonth(day, mon, yr);
    if (hit) return hit;
  }

  // Format: "Dec 21", "December 21, 2026", "Dec-21"
  const reMdy = new RegExp(
    `^${MONTH_NAME_REGEX}\\.?[\\s\\-]+(\\d{1,2})(?:st|nd|rd|th)?(?:[\\s,]+(\\d{2,4}))?$`,
    'i'
  );
  const m2 = s.match(reMdy);
  if (m2) {
    const mon = parseMonthIndex(m2[1]);
    const day = parseInt(m2[2], 10);
    const yr = m2[3] ? (m2[3].length === 2 ? 2000 + parseInt(m2[3], 10) : parseInt(m2[3], 10)) : undefined;
    const hit = tryDayMonth(day, mon, yr);
    if (hit) return hit;
  }

  // Format: YYYY-MM-DD or YYYY/MM/DD
  const mIso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (mIso) {
    const hit = tryDayMonth(parseInt(mIso[3], 10), parseInt(mIso[2], 10) - 1, parseInt(mIso[1], 10));
    if (hit) return hit;
  }

  // Format: DD/MM/YYYY, DD/MM/YY, DD/MM, or US MM/DD/YYYY fallback
  const mSlash = s.match(/^(\d{1,2})[/. -](\d{1,2})(?:[/. -](\d{2,4}))?$/);
  if (mSlash) {
    const a = parseInt(mSlash[1], 10);
    const b = parseInt(mSlash[2], 10);
    const yr = mSlash[3]
      ? mSlash[3].length === 2
        ? 2000 + parseInt(mSlash[3], 10)
        : parseInt(mSlash[3], 10)
      : undefined;
    // Try UK DD/MM first
    const uk = tryDayMonth(a, b - 1, yr);
    if (uk) return uk;
    // Fallback to US MM/DD if Google Sheets exported in US locale
    const us = tryDayMonth(b, a - 1, yr);
    if (us) return us;
  }

  return null;
}

function parseHoursValue(raw: string | number | undefined): number | null {
  if (typeof raw === 'number' && isFinite(raw)) {
    return Math.round(raw * 100) / 100;
  }
  const s = String(raw ?? '').trim();
  if (!s || s === '-') return null;

  // HH:MM duration format (e.g. "14:30" -> 14.5)
  const mColon = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (mColon) {
    const h = parseInt(mColon[1], 10);
    const mins = parseInt(mColon[2], 10);
    if (isFinite(h) && isFinite(mins)) {
      return Math.round((h + mins / 60) * 100) / 100;
    }
  }

  // Numeric with optional "Hrs" / "Hours" suffix
  const clean = s.replace(/\s*(hours?|hrs?)\.?$/i, '').replace(/,/g, '').trim();
  const n = parseFloat(clean);
  if (!isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

function parseCsvRows(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && clean[i + 1] === '\n') i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function insertImportedShift(
  store: CycleStore,
  key: string,
  shift: ShiftType,
  hoursVal: number | '',
  noteVal: string
): void {
  const rec = store[key] ? normalizeRecord(store[key]) : emptyRecord();
  if (!isWorkShift(rec.s1)) {
    rec.s1 = shift;
    rec.h1 = hoursVal;
    rec.n1 = noteVal;
    rec.r1 = '';
  } else if (rec.s1 === shift) {
    if (shift !== ANNUAL_LEAVE) {
      rec.h1 = Math.round(((Number(rec.h1) || 0) + (Number(hoursVal) || 0)) * 100) / 100;
    } else if (hoursVal !== '' && rec.h1 === '') {
      rec.h1 = hoursVal;
      rec.n1 = noteVal;
    }
  } else if (!isWorkShift(rec.s2)) {
    rec.s2 = shift;
    rec.h2 = hoursVal;
    rec.n2 = noteVal;
    rec.r2 = '';
  } else if (rec.s2 === shift) {
    if (shift !== ANNUAL_LEAVE) {
      rec.h2 = Math.round(((Number(rec.h2) || 0) + (Number(hoursVal) || 0)) * 100) / 100;
    }
  }
  store[key] = normalizeRecord(rec);
}

function detectCycleFromGrid(grid: string[][], dateCol: number, startRow: number): PaymentCycle | null {
  // 1. Check banner rows for cycle title (e.g. "JANUARY 2027 PAYMENT CYCLE")
  for (let r = 0; r < Math.min(4, grid.length); r++) {
    for (const cell of grid[r] || []) {
      const c = parseCycleTitle(cell);
      if (c) return c;
    }
  }
  // 2. Fallback: infer cycle directly from full dates (with year) in the Date column
  for (let r = startRow; r < grid.length; r++) {
    const raw = String(grid[r]?.[dateCol] || '').trim();
    if (!raw || /^total\b/i.test(raw)) continue;
    const fullDt = parseFullDateWithYear(raw);
    if (fullDt) return cycleForDate(fullDt);
  }
  return null;
}

function parsePayCalculatorGrid(
  grid: string[][],
  fallbackCycle: PaymentCycle
): ImportedCyclePayload | null {
  // Locate header row containing "Date" and "Shift"
  let startRow = -1;
  let dateCol = 0;
  let shiftCol = 1;
  let hoursCol = 2;

  for (let r = 0; r < Math.min(10, grid.length); r++) {
    const row = grid[r] || [];
    for (let c = 0; c < Math.min(row.length, 8); c++) {
      const a = String(row[c] || '').trim().toLowerCase();
      const b = String(row[c + 1] || '').trim().toLowerCase();
      if (a === 'date' && b === 'shift') {
        startRow = r + 1;
        dateCol = c;
        shiftCol = c + 1;
        hoursCol = c + 2;
        break;
      }
    }
    if (startRow >= 0) break;
  }

  if (startRow < 0) return null;

  const detectedCycle = detectCycleFromGrid(grid, dateCol, startRow);
  const cycle = detectedCycle || fallbackCycle;
  const store: CycleStore = {};
  let shiftCount = 0;
  let lastValidDate: Date | null = null;

  for (let r = startRow; r < grid.length; r++) {
    const row = grid[r] || [];
    const dateRaw = String(row[dateCol] || '').trim();
    const shiftRaw = String(row[shiftCol] || '').trim();
    const hrsRaw = row[hoursCol];

    // Stop at TOTAL row
    if (/^total\b/i.test(dateRaw)) break;

    // Completely blank row resets merged-date carryover
    if (!dateRaw && !shiftRaw && !String(hrsRaw || '').trim()) {
      lastValidDate = null;
      continue;
    }

    const shift = normalizeShift(shiftRaw);
    if (!isWorkShift(shift)) {
      // If date cell is valid even without shift, track it; otherwise keep scanning
      if (dateRaw) {
        const parsed = parseDateInCycle(dateRaw, cycle);
        if (parsed) lastValidDate = parsed;
      }
      continue;
    }

    // Resolve date: parse directly, or carry forward from immediately preceding row if Date cell was vertically merged
    let dt: Date | null = dateRaw ? parseDateInCycle(dateRaw, cycle) : lastValidDate;
    if (!dt) continue;
    lastValidDate = dt;

    const key = makeDateKey(dt);
    const hrsNum = parseHoursValue(hrsRaw);

    const hoursVal: number | '' =
      shift === ANNUAL_LEAVE
        ? hrsNum !== null && hrsNum > 0
          ? hrsNum
          : ''
        : hrsNum !== null && hrsNum > 0
          ? hrsNum
          : shift === SLEEP_IN
            ? 9.0
            : shift === WAKING_NIGHT
              ? 10.0
              : 0;

    if (shift !== ANNUAL_LEAVE && (hoursVal === '' || hoursVal <= 0)) continue;

    const noteVal =
      shift === ANNUAL_LEAVE
        ? hoursVal !== ''
          ? 'AL_START'
          : 'AL_SINGLE'
        : shift === SLEEP_IN
          ? '10:00pm–7:00am'
          : shift === WAKING_NIGHT
            ? '9:00pm–7:00am'
            : '';

    insertImportedShift(store, key, shift, hoursVal, noteVal);
    shiftCount++;
  }

  if (shiftCount === 0 && !detectedCycle) return null;
  return {
    cycle,
    store,
    shiftCount,
  };
}

/**
 * Fallback parser for a Calendar sheet (Sheet B: Monday..Sunday, 5 rows per week).
 * Handles users who export the Calendar tab as CSV or an .xlsx where Pay Calculator is absent.
 */
function parseCalendarGrid(
  grid: string[][],
  fallbackCycle: PaymentCycle
): ImportedCyclePayload | null {
  let headerRow = -1;
  let monCol = 0;

  for (let r = 0; r < Math.min(6, grid.length); r++) {
    const row = grid[r] || [];
    for (let c = 0; c < Math.min(row.length, 6); c++) {
      if (
        String(row[c] || '').trim().toLowerCase() === 'monday' &&
        String(row[c + 1] || '').trim().toLowerCase() === 'tuesday'
      ) {
        headerRow = r;
        monCol = c;
        break;
      }
    }
    if (headerRow >= 0) break;
  }

  if (headerRow < 0) return null;

  let detectedCycle: PaymentCycle | null = null;
  for (let r = 0; r <= headerRow; r++) {
    for (const cell of grid[r] || []) {
      const c = parseCycleTitle(cell);
      if (c) {
        detectedCycle = c;
        break;
      }
    }
    if (detectedCycle) break;
  }
  if (!detectedCycle) {
    // Check date rows of the 5-week grid for full dates with years
    for (let w = 0; w < 6; w++) {
      const rDate = headerRow + 1 + w * 5;
      if (rDate >= grid.length) break;
      for (let d = 0; d < 7; d++) {
        const dt = parseFullDateWithYear(String(grid[rDate]?.[monCol + d] || ''));
        if (dt) {
          detectedCycle = cycleForDate(dt);
          break;
        }
      }
      if (detectedCycle) break;
    }
  }

  const cycle = detectedCycle || fallbackCycle;
  const store: CycleStore = {};
  let shiftCount = 0;

  for (let w = 0; w < 6; w++) {
    const baseR = headerRow + 1 + w * 5;
    if (baseR + 4 >= grid.length) break;

    for (let d = 0; d < 7; d++) {
      const col = monCol + d;
      const dateRaw = String(grid[baseR]?.[col] || '').trim();
      if (!dateRaw || dateRaw.toUpperCase() === 'X') continue;
      const dt = parseDateInCycle(dateRaw, cycle);
      if (!dt) continue;
      const key = makeDateKey(dt);

      const pairs: [string, string][] = [
        [String(grid[baseR + 1]?.[col] || ''), String(grid[baseR + 2]?.[col] || '')],
        [String(grid[baseR + 3]?.[col] || ''), String(grid[baseR + 4]?.[col] || '')],
      ];

      for (const [sRaw, hRaw] of pairs) {
        const shift = normalizeShift(sRaw);
        if (!isWorkShift(shift)) continue;
        const hrsNum = parseHoursValue(hRaw);
        const hoursVal: number | '' =
          shift === ANNUAL_LEAVE
            ? hrsNum !== null && hrsNum > 0
              ? hrsNum
              : ''
            : hrsNum !== null && hrsNum > 0
              ? hrsNum
              : shift === SLEEP_IN
                ? 9.0
                : shift === WAKING_NIGHT
                  ? 10.0
                  : 0;
        if (shift !== ANNUAL_LEAVE && (hoursVal === '' || hoursVal <= 0)) continue;
        const noteVal =
          shift === ANNUAL_LEAVE
            ? hoursVal !== ''
              ? 'AL_START'
              : 'AL_MID'
            : shift === SLEEP_IN
              ? '10:00pm–7:00am'
              : shift === WAKING_NIGHT
                ? '9:00pm–7:00am'
                : '';
        insertImportedShift(store, key, shift, hoursVal, noteVal);
        shiftCount++;
      }
    }
  }

  if (shiftCount === 0 && !detectedCycle) return null;
  return { cycle, store, shiftCount };
}

/* ==================== BROWSER-NATIVE XLSX ZIP READER ==================== */

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const readPromise = new Response(ds.readable).arrayBuffer();
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  await writer.write(copy);
  await writer.close();
  return new Uint8Array(await readPromise);
}

function normalizeZipPath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
}

async function readZipEntries(buffer: ArrayBuffer): Promise<Map<string, string>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const dec = new TextDecoder('utf-8');
  const entries = new Map<string, string>();

  // Locate End of Central Directory (EOCD)
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return entries;

  const cdCount = view.getUint16(eocd + 10, true);
  let pos = view.getUint32(eocd + 16, true);

  const tasks: Array<Promise<[string, string] | null>> = [];

  for (let i = 0; i < cdCount; i++) {
    if (pos + 46 > bytes.length || view.getUint32(pos, true) !== 0x02014b50) break;
    const method = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const name = dec.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    const norm = normalizeZipPath(name);
    const isNeeded =
      norm === 'xl/workbook.xml' ||
      norm === 'xl/_rels/workbook.xml.rels' ||
      norm === 'xl/sharedstrings.xml' ||
      norm === 'xl/styles.xml' ||
      (norm.startsWith('xl/worksheets/') && norm.endsWith('.xml'));
    if (!isNeeded) continue;
    if (localOffset + 30 > bytes.length) continue;

    const lNameLen = view.getUint16(localOffset + 26, true);
    const lExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    if (dataStart + compSize > bytes.length) continue;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    tasks.push(
      (async () => {
        try {
          const contentBytes = method === 8 ? await inflateRaw(rawSlice) : rawSlice;
          return [norm, dec.decode(contentBytes)] as [string, string];
        } catch {
          return null;
        }
      })()
    );
  }

  const decoded = await Promise.all(tasks);
  for (const pair of decoded) {
    if (pair) entries.set(pair[0], pair[1]);
  }
  return entries;
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '').toUpperCase();
  if (!letters) return -1;
  let n = 0;
  for (let i = 0; i < letters.length; i++) {
    n = n * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, n - 1);
}

function parseCellRef(ref: string): { row: number; col: number } | null {
  const m = ref.match(/^([A-Za-z]+)(\d+)$/);
  if (!m) return null;
  return {
    col: colRefToIndex(m[1]),
    row: parseInt(m[2], 10) - 1,
  };
}

/**
 * Convert Excel / Google Sheets serial number to an exact calendar date string.
 * CRITICAL: Uses Math.floor(serial + 1e-6) — NOT Math.round — because Google Sheets
 * stores midday dates (12:00:00) as .5 fractional days! Math.round(.5) shifted
 * every date forward by +1 day and dropped the final day of the cycle.
 */
function excelSerialToDateLabel(serial: number, is1904 = false): string {
  const wholeDays = Math.floor(serial + 1e-6);
  const baseUtc = is1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const utcMs = baseUtc + wholeDays * 86400000;
  const d = new Date(utcMs);
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function isDateFormatCode(code: string): boolean {
  const stripped = code
    .replace(/"[^"]*"/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\\./g, '')
    .toLowerCase();
  if (/[£$€%]/.test(stripped)) return false;
  return /[dy]/.test(stripped) || (stripped.includes('m') && !stripped.includes('0'));
}

function parseDateStyleIndices(stylesXml: string | undefined): Set<number> {
  const dateStyles = new Set<number>();
  if (!stylesXml) return dateStyles;
  const doc = new DOMParser().parseFromString(stylesXml, 'application/xml');

  const customFmtIsDate = new Map<number, boolean>();
  const numFmts = Array.from(doc.getElementsByTagNameNS('*', 'numFmt'));
  for (const nf of numFmts) {
    const id = parseInt(nf.getAttribute('numFmtId') || '-1', 10);
    const code = nf.getAttribute('formatCode') || '';
    if (id >= 0) customFmtIsDate.set(id, isDateFormatCode(code));
  }

  const cellXfsNode = doc.getElementsByTagNameNS('*', 'cellXfs')[0];
  if (!cellXfsNode) return dateStyles;
  const xfs = Array.from(cellXfsNode.getElementsByTagNameNS('*', 'xf'));
  xfs.forEach((xf, idx) => {
    const fmtId = parseInt(xf.getAttribute('numFmtId') || '0', 10);
    const builtInDate = (fmtId >= 14 && fmtId <= 22) || (fmtId >= 45 && fmtId <= 47);
    if (builtInDate || customFmtIsDate.get(fmtId)) {
      dateStyles.add(idx);
    }
  });
  return dateStyles;
}

function parseSharedStrings(ssXml: string | undefined): string[] {
  const sharedStrings: string[] = [];
  if (!ssXml) return sharedStrings;
  const doc = new DOMParser().parseFromString(ssXml, 'application/xml');
  const sis = Array.from(doc.getElementsByTagNameNS('*', 'si'));
  for (const si of sis) {
    let txt = '';
    const children = Array.from(si.children);
    for (const ch of children) {
      const local = ch.localName.toLowerCase();
      if (local === 'rph') continue; // Skip phonetic ruby runs
      if (local === 't') {
        txt += ch.textContent || '';
      } else if (local === 'r') {
        const ts = Array.from(ch.getElementsByTagNameNS('*', 't'));
        for (const tn of ts) txt += tn.textContent || '';
      }
    }
    sharedStrings.push(txt);
  }
  return sharedStrings;
}

interface SheetRefInfo {
  name: string;
  path: string;
}

function resolveWorkbookSheets(zip: Map<string, string>): { sheets: SheetRefInfo[]; is1904: boolean } {
  const sheets: SheetRefInfo[] = [];
  let is1904 = false;

  const wbXml = zip.get('xl/workbook.xml');
  const relsXml = zip.get('xl/_rels/workbook.xml.rels');
  if (!wbXml) return { sheets, is1904 };

  const parser = new DOMParser();
  const wbDoc = parser.parseFromString(wbXml, 'application/xml');
  const wbPr = wbDoc.getElementsByTagNameNS('*', 'workbookPr')[0];
  if (wbPr && wbPr.getAttribute('date1904') === '1') {
    is1904 = true;
  }

  const relMap = new Map<string, string>();
  if (relsXml) {
    const relDoc = parser.parseFromString(relsXml, 'application/xml');
    const rels = Array.from(relDoc.getElementsByTagNameNS('*', 'Relationship'));
    for (const rel of rels) {
      const id = rel.getAttribute('Id') || '';
      const target = rel.getAttribute('Target') || '';
      if (id && target) {
        const cleaned = target.replace(/^\/+/, '');
        const full = cleaned.toLowerCase().startsWith('xl/') ? cleaned : `xl/${cleaned}`;
        relMap.set(id, normalizeZipPath(full));
      }
    }
  }

  const sheetNodes = Array.from(wbDoc.getElementsByTagNameNS('*', 'sheet'));
  sheetNodes.forEach((sn, idx) => {
    const name = sn.getAttribute('name') || `Sheet${idx + 1}`;
    const rId =
      sn.getAttribute('r:id') ||
      sn.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ||
      '';
    const targetPath = relMap.get(rId) || `xl/worksheets/sheet${idx + 1}.xml`;
    sheets.push({ name, path: targetPath });
  });

  return { sheets, is1904 };
}

function parseWorksheetXmlToGrid(
  xmlText: string,
  sharedStrings: string[],
  dateStyles: Set<number>,
  is1904: boolean
): string[][] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const rows: string[][] = [];
  const rowNodes = Array.from(doc.getElementsByTagNameNS('*', 'row'));

  let nextRowIdx = 0;
  for (const rn of rowNodes) {
    const rAttr = rn.getAttribute('r');
    const rIdx = rAttr ? parseInt(rAttr, 10) - 1 : nextRowIdx;
    if (rIdx < 0) continue;
    nextRowIdx = rIdx + 1;
    while (rows.length <= rIdx) rows.push([]);

    const cells = Array.from(rn.getElementsByTagNameNS('*', 'c'));
    let nextColIdx = 0;
    for (const c of cells) {
      const ref = c.getAttribute('r') || '';
      const parsedCol = ref ? colRefToIndex(ref) : nextColIdx;
      const cIdx = parsedCol >= 0 ? parsedCol : nextColIdx;
      nextColIdx = cIdx + 1;

      const t = (c.getAttribute('t') || '').trim();
      const sAttr = c.getAttribute('s');
      const styleIdx = sAttr !== null ? parseInt(sAttr, 10) : -1;
      let val = '';

      if (t === 's') {
        const vNode = c.getElementsByTagNameNS('*', 'v')[0];
        const idx = parseInt(vNode?.textContent || '-1', 10);
        val = idx >= 0 && sharedStrings[idx] !== undefined ? sharedStrings[idx] : '';
      } else if (t === 'inlineStr') {
        val = Array.from(c.getElementsByTagNameNS('*', 't'))
          .map((tn) => tn.textContent || '')
          .join('');
      } else if (t === 'str') {
        const vNode = c.getElementsByTagNameNS('*', 'v')[0];
        val = vNode?.textContent || '';
      } else if (t === 'e') {
        val = '';
      } else {
        const vNode = c.getElementsByTagNameNS('*', 'v')[0];
        const raw = (vNode?.textContent || '').trim();
        if (raw && /^-?\d+(\.\d+)?$/.test(raw)) {
          const num = parseFloat(raw);
          const isStyledDate = styleIdx >= 0 && dateStyles.has(styleIdx);
          // Decode Excel date serials when styled as date OR in Col A within 2000..2064 range
          if ((isStyledDate && num >= 30000 && num <= 75000) || (cIdx === 0 && num >= 36526 && num <= 65000)) {
            val = excelSerialToDateLabel(num, is1904);
          } else {
            val = raw;
          }
        } else {
          val = raw;
        }
      }
      rows[rIdx][cIdx] = val;
    }
  }

  // Propagate vertically merged date cells in Column A (e.g. A4:A5 when 2 shifts share 1 merged Date cell)
  const mergeNodes = Array.from(doc.getElementsByTagNameNS('*', 'mergeCell'));
  for (const mn of mergeNodes) {
    const ref = mn.getAttribute('ref') || '';
    const parts = ref.split(':');
    if (parts.length !== 2) continue;
    const start = parseCellRef(parts[0]);
    const end = parseCellRef(parts[1]);
    if (!start || !end) continue;
    if (start.col === 0 && end.col === 0 && start.row >= 3 && end.row > start.row) {
      const topVal = rows[start.row]?.[0] || '';
      if (topVal) {
        for (let r = start.row + 1; r <= end.row; r++) {
          while (rows.length <= r) rows.push([]);
          if (!rows[r][0]) rows[r][0] = topVal;
        }
      }
    }
  }

  return rows;
}

export async function parseImportedSpreadsheetFile(
  file: File,
  fallbackCycle: PaymentCycle
): Promise<ImportedCyclePayload | null> {
  const all = await parseImportedSpreadsheetFileAll(file, fallbackCycle);
  return all[0] || null;
}

/**
 * Parses a .csv or .xlsx file and returns EVERY distinct payment cycle found
 * (including multi-tab .xlsx workbooks that contain multiple monthly cycles).
 */
export async function parseImportedSpreadsheetFileAll(
  file: File,
  fallbackCycle: PaymentCycle
): Promise<ImportedCyclePayload[]> {
  const name = file.name.toLowerCase();

  if (name.endsWith('.csv') || file.type === 'text/csv') {
    const text = await file.text();
    const grid = parseCsvRows(text);
    const calcRes = parsePayCalculatorGrid(grid, fallbackCycle);
    if (calcRes && calcRes.shiftCount > 0) return [{ ...calcRes, mergeMode: 'replace' }];
    const calRes = parseCalendarGrid(grid, fallbackCycle);
    if (calRes && calRes.shiftCount > 0) return [{ ...calRes, mergeMode: 'replace' }];
    const single = calcRes || calRes;
    return single ? [{ ...single, mergeMode: 'replace' }] : [];
  }

  if (name.endsWith('.xlsx')) {
    const buf = await file.arrayBuffer();
    const zip = await readZipEntries(buf);
    if (zip.size === 0) return [];

    const sharedStrings = parseSharedStrings(zip.get('xl/sharedstrings.xml'));
    const dateStyles = parseDateStyleIndices(zip.get('xl/styles.xml'));
    const { sheets, is1904 } = resolveWorkbookSheets(zip);

    // Order candidate sheets: explicit "Pay Calculator" first, then other non-Settings sheets, then Calendar
    const orderedCandidates: SheetRefInfo[] = [];
    const seenPaths = new Set<string>();
    const pushIfNew = (s: SheetRefInfo) => {
      if (!seenPaths.has(s.path) && zip.has(s.path)) {
        seenPaths.add(s.path);
        orderedCandidates.push(s);
      }
    };

    for (const s of sheets) {
      if (/pay\s*calc|sheet\s*a|calculator/i.test(s.name)) pushIfNew(s);
    }
    for (const s of sheets) {
      if (!/settings|sheet\s*c/i.test(s.name)) pushIfNew(s);
    }
    if (orderedCandidates.length === 0) {
      for (const path of zip.keys()) {
        if (path.startsWith('xl/worksheets/') && path.endsWith('.xml')) {
          pushIfNew({ name: path, path });
        }
      }
    }

    const byCycleKey = new Map<string, ImportedCyclePayload>();
    const parsedGrids: { cand: SheetRefInfo; grid: string[][] }[] = [];

    // 1. Try Pay Calculator parser on ALL candidate sheets (supports multi-month workbooks)
    for (const cand of orderedCandidates) {
      const xml = zip.get(cand.path);
      if (!xml) continue;
      const grid = parseWorksheetXmlToGrid(xml, sharedStrings, dateStyles, is1904);
      parsedGrids.push({ cand, grid });
      const parsed = parsePayCalculatorGrid(grid, fallbackCycle);
      if (parsed && parsed.shiftCount > 0) {
        const existing = byCycleKey.get(parsed.cycle.startKey);
        if (!existing || parsed.shiftCount >= existing.shiftCount) {
          byCycleKey.set(parsed.cycle.startKey, { ...parsed, mergeMode: 'replace' });
        }
      }
    }

    // 2. Try Calendar grid parser on any sheets whose cycle wasn't already populated by Pay Calculator
    for (const { grid } of parsedGrids) {
      const parsed = parseCalendarGrid(grid, fallbackCycle);
      if (parsed && parsed.shiftCount > 0 && !byCycleKey.has(parsed.cycle.startKey)) {
        byCycleKey.set(parsed.cycle.startKey, { ...parsed, mergeMode: 'replace' });
      }
    }

    return Array.from(byCycleKey.values()).sort((a, b) =>
      a.cycle.startKey.localeCompare(b.cycle.startKey)
    );
  }

  return [];
}

export function isSameShiftValue(a: ShiftType, b: ShiftType): boolean {
  return normalizeShift(a) === normalizeShift(b);
}
