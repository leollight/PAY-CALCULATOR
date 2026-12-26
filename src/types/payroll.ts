export const BLANK_LABEL = '➖';
export const OFF = 'Off';
export const DAY_SHIFT = '☀️ Day';
export const SLEEP_IN = '🌙 Sleep-In';
export const WAKING_NIGHT = '🌓 Waking Night';
export const TRAINING = '💻 Training/Meeting';
export const BANK_HOLIDAY = '🏦 Bank Holiday';
export const ANNUAL_LEAVE = '🌴 Annual Leave';

export type ShiftType =
  | ''
  | typeof OFF
  | typeof DAY_SHIFT
  | typeof SLEEP_IN
  | typeof WAKING_NIGHT
  | typeof TRAINING
  | typeof BANK_HOLIDAY
  | typeof ANNUAL_LEAVE;

export const CALENDAR_SHIFT_OPTIONS: string[] = [
  BLANK_LABEL,
  OFF,
  DAY_SHIFT,
  SLEEP_IN,
  WAKING_NIGHT,
  TRAINING,
  BANK_HOLIDAY,
  ANNUAL_LEAVE,
];

export const CALCULATOR_SHIFT_OPTIONS: string[] = [
  BLANK_LABEL,
  DAY_SHIFT,
  SLEEP_IN,
  WAKING_NIGHT,
  TRAINING,
  BANK_HOLIDAY,
  ANNUAL_LEAVE,
];

export const TRACKED_SHIFTS: ShiftType[] = [
  DAY_SHIFT,
  SLEEP_IN,
  WAKING_NIGHT,
  TRAINING,
  BANK_HOLIDAY,
  ANNUAL_LEAVE,
];

export interface ShiftColorTheme {
  background: string;
  font: string;
  hoursFont: string;
  accentHex: string;
  kind: 'day' | 'sleep' | 'waking' | 'training' | 'bank' | 'leave' | 'off';
}

export const SHIFT_COLORS: Record<string, ShiftColorTheme> = {
  [DAY_SHIFT]: {
    background: '#e6e6e6',
    font: '#000000',
    hoursFont: '#000000',
    accentHex: '#5f6368',
    kind: 'day',
  },
  [SLEEP_IN]: {
    background: '#614e1c',
    font: '#ffe5a0',
    hoursFont: '#ffffff',
    accentHex: '#614e1c',
    kind: 'sleep',
  },
  [WAKING_NIGHT]: {
    background: '#3d3d3d',
    font: '#ffffff',
    hoursFont: '#ffffff',
    accentHex: '#3d3d3d',
    kind: 'waking',
  },
  [TRAINING]: {
    background: '#00a933',
    font: '#ffffff',
    hoursFont: '#ffffff',
    accentHex: '#00a933',
    kind: 'training',
  },
  [BANK_HOLIDAY]: {
    background: '#0a53a8',
    font: '#ffffff',
    hoursFont: '#ffffff',
    accentHex: '#0a53a8',
    kind: 'bank',
  },
  [ANNUAL_LEAVE]: {
    background: '#00ffff',
    font: '#000000',
    hoursFont: '#000000',
    accentHex: '#00838f',
    kind: 'leave',
  },
  [OFF]: {
    background: '#ffffff',
    font: '#000000',
    hoursFont: '#000000',
    accentHex: '#5f6368',
    kind: 'off',
  },
};

export const EMPTY_SHIFT_COLOR: ShiftColorTheme = {
  background: '#ffffff',
  font: '#000000',
  hoursFont: '#000000',
  accentHex: '#5f6368',
  kind: 'off',
};

export const PALETTE = {
  headerBg: '#0a53a8',
  headerFont: '#ffffff',
  weeklyHeaderBg: '#c0c0c0',
  weeklyHeaderFont: '#000000',
  titleBg: '#00a933',
  dateBg: '#b7e1cd',
  todayBg: '#ff0000',
  netPayBg: '#00a933',
  netPayFont: '#ffffff',
  grossPayBg: '#158466',
  deductionsBg: '#ff0000',
  unoccupiedBg: '#cccccc',
  unoccupiedX: '#cc0000',
  totalBg: '#cccccc',
  settingsHeaderBg: '#1f4e78',
  settingsHeaderFont: '#ffffff',
} as const;

export const AUTOMATIC_HOURS: Record<string, number> = {
  [SLEEP_IN]: 9.0,
  [WAKING_NIGHT]: 10.0,
};

export const DEFAULT_NIGHT_NOTES: Record<string, string> = {
  [SLEEP_IN]: '10:00pm–7:00am',
  [WAKING_NIGHT]: '9:00pm–7:00am',
};

export interface DayRecord {
  s1: ShiftType;
  h1: number | '';
  n1: string;
  r1: number | '';
  s2: ShiftType;
  h2: number | '';
  n2: string;
  r2: number | '';
}

export type CycleStore = Record<string, DayRecord>;

export interface AnnualLeaveBooking {
  id: string;
  startKey: string;
  endKey: string;
  hours: number;
}

export interface CycleRates {
  day: number;
  sleep: number;
  bh: number;
}

export interface CycleThresholds {
  tf: number; // Tax-free threshold
  pt: number; // Pension threshold
}

export interface PaymentCycle {
  start: Date;
  end: Date;
  startKey: string;
  endKey: string;
  title: string; // e.g. "JANUARY 2027 PAYMENT CYCLE"
  shortTitle: string; // e.g. "JANUARY 2027"
  dateRangeLabel: string; // e.g. "(21 DECEMBER - 20 JANUARY)"
  payLabel: string; // e.g. "JAN PAY"
}

export interface CalculatorRow {
  dateKey: string;
  dateLabel: string; // e.g. "21 December"
  fullDateLabel: string; // e.g. "Mon, 21 Dec 2026"
  shift: ShiftType;
  hours: number | null;
  hoursDisplay: string;
  rate: number;
  amount: number;
  note: string;
  isAl: boolean;
  isToday: boolean;
  slotIndex: 1 | 2;
  dateHoverNote: string;
  shiftHoverNote: string;
  hoursHoverNote: string;
}

export interface CyclePayrollSummary {
  counts: Record<string, number>;
  hours: Record<string, number>;
  amounts: Record<string, number>;
  workedDays: number;
  dayOffCount: number;
  totalHours: number;
  grossPay: number;
  pensionContribution: number;
  pensionTaxRelief: number;
  pensionDeduction: number;
  employerContribution: number;
  taxableIncome: number;
  incomeTax: number;
  nationalInsurance: number;
  totalDeductions: number;
  netPay: number;
  netPct: number;
  dedPct: number;
  calculatorRows: CalculatorRow[];
}

export interface CycleComparisonItem {
  cycleKey: string;
  label: string;
  netPay: number;
  deductions: number;
  grossPay: number;
  netPct: number;
  dedPct: number;
  isCurrent: boolean;
}

export type ActiveSheetTab = 'calculator' | 'calendar' | 'settings';

export interface OverlapConflictPayload {
  mode: 'normal' | 'night' | 'leaveBooked' | 'leaveSelected' | 'limit';
  title: string;
  message: string;
  conflicting?: {
    dateKey: string;
    dateLabel: string;
    shift: ShiftType;
    time: string;
    note?: string;
    crossDay?: boolean;
  };
  proposed?: {
    dateKey: string;
    dateLabel: string;
    shift: ShiftType;
    time: string;
  };
  pendingRequest?: {
    dateKey: string;
    shift: ShiftType;
    slot?: 1 | 2;
    mode?: 'add' | 'edit';
    startTime24?: string;
    endTime24?: string;
    isEditingHours?: boolean;
  };
}

export interface TimePickerModalRequest {
  dateKey: string;
  dateLabel: string;
  shift: ShiftType;
  slot?: 1 | 2;
  mode: 'add' | 'edit';
  initialStart24?: string;
  initialEnd24?: string;
  isEditingHours?: boolean;
  authorizedOverwrite?: boolean;
  overwriteMode?: 'none' | 'leaveBooked' | 'night' | 'overlap';
}

export interface AnnualLeaveModalRequest {
  defaultStartKey: string;
  allowOverwrite?: boolean;
}

export interface PersistedWorkbookState {
  version: number;
  selectedCycleKey: string;
  stores: Record<string, CycleStore>;
  alBookings: Record<string, AnnualLeaveBooking[]>;
  rateBase: CycleRates;
  rateEvents: Record<string, CycleRates>;
  rateOverrides: Record<string, CycleRates>;
  thresholdBase: CycleThresholds;
  thresholdEvents: Record<string, CycleThresholds>;
  thresholdOverrides: Record<string, CycleThresholds>;
  lockStates: Record<string, 'LOCKED' | 'UNLOCKED'>;
}
