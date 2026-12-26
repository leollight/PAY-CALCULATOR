import type { DecodedScreenshotShift, DecodedVisibleDate } from './screenshotImport';

export interface ParsedOcrScreenshot {
  visibleDates: DecodedVisibleDate[];
  shifts: DecodedScreenshotShift[];
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const WEEKDAY_CANONICAL: Record<string, string> = {
  sun: 'Sunday',
  sunday: 'Sunday',
  mon: 'Monday',
  monday: 'Monday',
  tue: 'Tuesday',
  tues: 'Tuesday',
  tuesday: 'Tuesday',
  wed: 'Wednesday',
  weds: 'Wednesday',
  wednesday: 'Wednesday',
  thu: 'Thursday',
  thur: 'Thursday',
  thurs: 'Thursday',
  thursday: 'Thursday',
  fri: 'Friday',
  friday: 'Friday',
  sat: 'Saturday',
  saturday: 'Saturday',
};

const WEEKDAY_PATTERN =
  '(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tues|Tue|Weds|Wed|Thurs|Thur|Thu|Fri|Sat|Sun)';
const MONTH_PATTERN =
  '(?:January|February|March|April|May|June|July|August|September|October|November|December|Sept|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)';

// e.g. "Monday 4th January 2027", "Thursday 24th December", "Fri, 25 Dec 2026"
const HEADING_DMY_RE = new RegExp(
  `\\b(${WEEKDAY_PATTERN})\\b[,.\\s]+([0-3]?\\d)(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN})\\b(?:[,.\\s]+(20\\d{2}))?`,
  'i'
);

// e.g. "Monday, January 4th, 2027"
const HEADING_MDY_RE = new RegExp(
  `\\b(${WEEKDAY_PATTERN})\\b[,.\\s]+(${MONTH_PATTERN})\\b\\s+([0-3]?\\d)(?:st|nd|rd|th)?(?:[,.\\s]+(20\\d{2}))?`,
  'i'
);

// e.g. "Mon 24/12/2026" or "24/12/2026" or "2026-12-24"
const HEADING_UK_NUM_RE = new RegExp(
  `^(?:(${WEEKDAY_PATTERN})[,.\\s]+)?([0-3]?\\d)[/\\-]([01]?\\d)[/\\-](20\\d{2}|\\d{2})\\b`,
  'i'
);
const HEADING_ISO_RE = new RegExp(
  `^(?:(${WEEKDAY_PATTERN})[,.\\s]+)?(20\\d{2})-([01]\\d)-([0-3]\\d)\\b`,
  'i'
);

// Header/navigation lines in mobile roster apps that should never be treated as shift cards
const NAV_NOISE_RE =
  /^(?:<\s*)?(?:my\s+schedule|view\s+roster|last\s+week|this\s+week|next\s+week|week\s+starting)\b/i;

const OFF_DAY_RE =
  /(?:nothing\s+scheduled|no\s+shifts?\s+scheduled|view\s+available\s+shifts|day\s+off|not\s+scheduled|unavailable)/i;

// Known shift card title keywords
const SHIFT_TITLE_RE =
  /\b(sleep\s*-?\s*in|sleepover|core\s+night\s+sleep|waking\s+night|night\s+shift|shift\s+run|day\s+shift|early\s+shift|late\s+shift|long\s+day|bank\s+holiday|annual\s+leave|paid\s+leave|training|meeting|induction|supervision|course|e-?learning|holiday)\b/i;

// Standalone card header line (starts a brand-new shift card on the same day)
const NEW_CARD_HEADER_RE =
  /^\s*[^a-zA-Z0-9]{0,2}(shift\s+run|sleep\s*-?\s*in|sleepover|waking\s+night|night\s+shift|day\s+shift|early(?:\s+shift)?|late(?:\s+shift)?|long\s+day|bank\s+holiday|annual\s+leave|training(?:\s*\/\s*meeting)?|meeting|induction|supervision|course)\s*$/i;

// Time range: 24h ("07:00 - 21:00", "22:00–07:00", "7.00 - 17.00") or 12h ("7:00am - 5:00pm", "10pm - 7am")
const TIME_RANGE_RE =
  /\b([0-2]?\d)(?:[:.]([0-5]\d))?\s*(am|pm)?\s*[-–—~to]+\s*([0-2]?\d)(?:[:.]([0-5]\d))?\s*(am|pm)?\b/i;

// Explicit duration e.g. "(14 hours)", "(9.5 hrs)", "(10 hour)", "(14h)"
const DURATION_RE = /\(\s*(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\s*\)/i;
const INLINE_DURATION_RE = /\b(\d+(?:\.\d+)?)\s*(?:hours?|hrs)\b/i;

function to24h(hStr: string, mStr: string | undefined, mer: string | undefined): string | null {
  let h = parseInt(hStr, 10);
  const m = mStr ? parseInt(mStr, 10) : 0;
  if (!Number.isFinite(h) || !Number.isFinite(m) || m < 0 || m > 59) return null;

  const merLower = (mer || '').toLowerCase();
  if (merLower === 'am' || merLower === 'pm') {
    if (h < 1 || h > 12) return null;
    if (merLower === 'am' && h === 12) h = 0;
    else if (merLower === 'pm' && h !== 12) h += 12;
  } else {
    // Reject bare numbers without minutes unless meridiem is specified
    if (mStr === undefined) return null;
    if (h < 0 || h > 23) return null;
  }

  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function durationFrom24h(start24: string, end24: string): number {
  const [sh, sm] = start24.split(':').map(Number);
  const [eh, em] = end24.split(':').map(Number);
  let diff = eh * 60 + em - (sh * 60 + sm);
  if (diff <= 0) diff += 24 * 60;
  return Math.round((diff / 60) * 100) / 100;
}

function parseTimeLine(line: string): { startTime24: string; endTime24: string; hours: number } | null {
  // Normalize common OCR digit confusions inside time tokens (e.g. O7:00 -> 07:00)
  const cleaned = line
    .replace(/\b[Oo](\d[:.][0-5]\d)/g, '0$1')
    .replace(/(\d[:.])[Oo](\d)/g, '$10$2')
    .replace(/(\d[:.]\d)[Oo]\b/g, '$10');

  const m = cleaned.match(TIME_RANGE_RE);
  if (!m) return null;

  const start24 = to24h(m[1], m[2], m[3]);
  const end24 = to24h(m[4], m[5], m[6]);
  if (!start24 || !end24) return null;

  const computedHours = durationFrom24h(start24, end24);
  const durMatch = cleaned.match(DURATION_RE) || cleaned.match(INLINE_DURATION_RE);
  let hours = computedHours;

  if (durMatch) {
    const parsedDur = parseFloat(durMatch[1]);
    if (Number.isFinite(parsedDur) && parsedDur > 0 && parsedDur <= 24) {
      // Use printed duration when close to or matching computed clock duration
      if (Math.abs(parsedDur - computedHours) <= 2) {
        hours = Math.round(parsedDur * 100) / 100;
      }
    }
  }

  return { startTime24: start24, endTime24: end24, hours };
}

function parseDayHeading(line: string): DecodedVisibleDate | null {
  const trimmed = line.trim();
  if (!trimmed || NAV_NOISE_RE.test(trimmed)) return null;
  // Ignore lines that look like week-tab navigation rows (e.g. "This Week Next Week 4th January")
  if (/\b(?:last\s+week|this\s+week|next\s+week|week\s+starting)\b/i.test(trimmed)) return null;

  // Fix common OCR confusion in ordinal days like "lst" -> "1st", "2lst" -> "21st"
  const norm = trimmed
    .replace(/\bl(st|nd|rd|th)\b/gi, '1$1')
    .replace(/\b([123])l(st|nd|rd|th)\b/gi, '$11$2');

  let m = norm.match(HEADING_DMY_RE);
  if (m) {
    const weekday = WEEKDAY_CANONICAL[m[1].toLowerCase()];
    const day = parseInt(m[2], 10);
    const month = MONTH_MAP[m[3].toLowerCase()];
    const explicitYear = m[4] ? parseInt(m[4], 10) : 0;
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      return { weekday, day, month, explicitYear };
    }
  }

  m = norm.match(HEADING_MDY_RE);
  if (m) {
    const weekday = WEEKDAY_CANONICAL[m[1].toLowerCase()];
    const month = MONTH_MAP[m[2].toLowerCase()];
    const day = parseInt(m[3], 10);
    const explicitYear = m[4] ? parseInt(m[4], 10) : 0;
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      return { weekday, day, month, explicitYear };
    }
  }

  m = norm.match(HEADING_ISO_RE);
  if (m) {
    const weekday = m[1] ? WEEKDAY_CANONICAL[m[1].toLowerCase()] : undefined;
    const explicitYear = parseInt(m[2], 10);
    const month = parseInt(m[3], 10);
    const day = parseInt(m[4], 10);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      return { weekday, day, month, explicitYear };
    }
  }

  m = norm.match(HEADING_UK_NUM_RE);
  if (m) {
    const weekday = m[1] ? WEEKDAY_CANONICAL[m[1].toLowerCase()] : undefined;
    const day = parseInt(m[2], 10);
    const month = parseInt(m[3], 10);
    let yr = parseInt(m[4], 10);
    if (yr < 100) yr += 2000;
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      return { weekday, day, month, explicitYear: yr };
    }
  }

  return null;
}

function classifyShiftType(contextText: string, startTime24?: string, endTime24?: string): {
  shiftType: string;
  rawTitle: string;
} {
  const lower = contextText.toLowerCase();

  if (/\bsleep\s*-?\s*in\b|\bsleepover\b|\bnight\s+sleep\b|\bsleep\b/.test(lower)) {
    return { shiftType: 'Sleep-In', rawTitle: 'Sleep In' };
  }
  if (/\bwaking\s+night\b|\bnight\s+shift\b|\bcore\s+night\b/.test(lower)) {
    return { shiftType: 'Waking Night', rawTitle: 'Waking Night' };
  }
  if (/\b(?:training|meeting|induction|supervision|course|e-?learning)\b/.test(lower)) {
    return { shiftType: 'Training/Meeting', rawTitle: 'Training/Meeting' };
  }
  if (/\b(?:annual\s+leave|paid\s+leave|pto)\b/.test(lower)) {
    return { shiftType: 'Annual Leave', rawTitle: 'Annual Leave' };
  }
  if (/\bbank\s+holiday\b|\bbh\b/.test(lower)) {
    return { shiftType: 'Bank Holiday', rawTitle: 'Bank Holiday' };
  }
  // Note: "Holiday" alone (without "Bank") maps to Annual Leave
  if (/\bholiday\b/.test(lower)) {
    return { shiftType: 'Annual Leave', rawTitle: 'Annual Leave' };
  }

  // Fallback heuristic if OCR dropped the title on an overnight 22:00-07:00 sleep card
  if (startTime24 === '22:00' && endTime24 === '07:00') {
    return { shiftType: 'Sleep-In', rawTitle: 'Sleep In' };
  }

  return { shiftType: 'Day', rawTitle: 'Shift Run' };
}

function previousCalendarDay(d: DecodedVisibleDate): DecodedVisibleDate {
  const yr = d.explicitYear && d.explicitYear >= 2000 ? d.explicitYear : 2026;
  const dt = new Date(yr, d.month - 1, d.day - 1, 12, 0, 0, 0);
  const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  let prevWeekday: string | undefined;
  if (d.weekday) {
    const idx = weekdays.indexOf(d.weekday);
    if (idx >= 0) prevWeekday = weekdays[(idx + 6) % 7];
  }
  return {
    weekday: prevWeekday,
    day: dt.getDate(),
    month: dt.getMonth() + 1,
    explicitYear: d.explicitYear ? dt.getFullYear() : 0,
  };
}

interface PendingCard {
  lines: string[];
  time?: { startTime24: string; endTime24: string; hours: number };
}

function extractCardsFromDayLines(dayHeading: DecodedVisibleDate, lines: string[]): DecodedScreenshotShift[] {
  const meaningful = lines
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !NAV_NOISE_RE.test(l));

  if (meaningful.length === 0) return [];

  // Check if the day section has any time ranges or Annual Leave
  const hasAnyTime = meaningful.some((l) => parseTimeLine(l) !== null);
  const joinedAll = meaningful.join(' ');
  if (!hasAnyTime) {
    if (OFF_DAY_RE.test(joinedAll)) return [];
    if (/\b(?:annual\s+leave|paid\s+leave|pto)\b/i.test(joinedAll)) {
      const dur = joinedAll.match(DURATION_RE) || joinedAll.match(INLINE_DURATION_RE);
      const hrs = dur ? parseFloat(dur[1]) : 0;
      return [
        {
          weekday: dayHeading.weekday,
          day: dayHeading.day,
          month: dayHeading.month,
          explicitYear: dayHeading.explicitYear || 0,
          shiftType: 'Annual Leave',
          hours: Number.isFinite(hrs) ? hrs : 0,
          rawTitle: 'Annual Leave',
        },
      ];
    }
    return [];
  }

  // Split day lines into individual shift cards
  const cards: PendingCard[] = [];
  let current: PendingCard = { lines: [] };

  for (let i = 0; i < meaningful.length; i++) {
    const line = meaningful[i];
    if (OFF_DAY_RE.test(line)) continue;

    const time = parseTimeLine(line);
    if (time) {
      if (current.time) {
        // Previous card already had a time -> flush it and start a new card
        cards.push(current);
        current = { lines: [line], time };
      } else {
        current.lines.push(line);
        current.time = time;
      }
      continue;
    }

    // If current card already has its time range and this line is a new standalone card header
    // (like "Sleep In" or "Shift Run"), flush current card and begin the next one!
    if (current.time && NEW_CARD_HEADER_RE.test(line)) {
      cards.push(current);
      current = { lines: [line] };
      continue;
    }

    // Also if current card already has its time range and there is STILL another time range
    // ahead in this day section, split right before a line that looks like a new card title
    if (current.time) {
      const hasFutureTime = meaningful.slice(i + 1).some((fl) => parseTimeLine(fl) !== null);
      if (hasFutureTime && SHIFT_TITLE_RE.test(line) && !/\bcore\s+night\s+sleep\b/i.test(line)) {
        cards.push(current);
        current = { lines: [line] };
        continue;
      }
    }

    current.lines.push(line);
  }

  if (current.time || current.lines.some((l) => /\bannual\s+leave\b/i.test(l))) {
    cards.push(current);
  }

  const shifts: DecodedScreenshotShift[] = [];
  for (const card of cards) {
    const text = card.lines.join(' ');
    if (card.time) {
      const { shiftType, rawTitle } = classifyShiftType(text, card.time.startTime24, card.time.endTime24);
      shifts.push({
        weekday: dayHeading.weekday,
        day: dayHeading.day,
        month: dayHeading.month,
        explicitYear: dayHeading.explicitYear || 0,
        shiftType,
        startTime24: card.time.startTime24,
        endTime24: card.time.endTime24,
        hours: card.time.hours,
        rawTitle,
      });
    } else if (/\b(?:annual\s+leave|paid\s+leave)\b/i.test(text)) {
      const dur = text.match(DURATION_RE) || text.match(INLINE_DURATION_RE);
      const hrs = dur ? parseFloat(dur[1]) : 0;
      shifts.push({
        weekday: dayHeading.weekday,
        day: dayHeading.day,
        month: dayHeading.month,
        explicitYear: dayHeading.explicitYear || 0,
        shiftType: 'Annual Leave',
        hours: Number.isFinite(hrs) ? hrs : 0,
        rawTitle: 'Annual Leave',
      });
    }
  }

  return shifts;
}

/**
 * Pure offline parser that turns raw Tesseract OCR text from a care-worker
 * schedule screenshot into structured visibleDates + shifts ready for global
 * year resolution, deduplication, and chronological sorting.
 */
export function parseOcrRosterText(rawText: string): ParsedOcrScreenshot {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const visibleDates: DecodedVisibleDate[] = [];
  const shifts: DecodedScreenshotShift[] = [];

  const sections: Array<{ heading: DecodedVisibleDate | null; lines: string[] }> = [];
  let activeSection: { heading: DecodedVisibleDate | null; lines: string[] } = {
    heading: null,
    lines: [],
  };

  for (const line of lines) {
    const heading = parseDayHeading(line);
    if (heading) {
      if (activeSection.heading || activeSection.lines.length > 0) {
        sections.push(activeSection);
      }
      visibleDates.push(heading);
      activeSection = { heading, lines: [] };
    } else {
      activeSection.lines.push(line);
    }
  }
  if (activeSection.heading || activeSection.lines.length > 0) {
    sections.push(activeSection);
  }

  const firstVisible = visibleDates[0] || null;

  for (const sec of sections) {
    if (sec.heading) {
      shifts.push(...extractCardsFromDayLines(sec.heading, sec.lines));
    } else if (firstVisible) {
      // Top-of-screenshot orphan shift card whose day heading scrolled off the top
      const orphanTimePresent = sec.lines.some((l) => parseTimeLine(l) !== null);
      if (orphanTimePresent) {
        const prevDay = previousCalendarDay(firstVisible);
        shifts.push(...extractCardsFromDayLines(prevDay, sec.lines));
      }
    }
  }

  return { visibleDates, shifts };
}
