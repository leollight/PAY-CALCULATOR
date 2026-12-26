import {
  BANK_HOLIDAY,
  CycleStore,
  DAY_SHIFT,
  PersistedWorkbookState,
  SLEEP_IN,
  TRAINING,
} from '../types/payroll';

/**
 * Exact data imported from the user's attached spreadsheet:
 * JANUARY 2027 PAYMENT CYCLE (21 December 2026 - 20 January 2027)
 * Total: 244 Hours | Gross Pay: £3,107.35 | Deductions: £680.25 | Net Pay: £2,427.10
 */
export const SEED_CYCLE_KEY = '2026-12-21';

export const SEED_JAN_2027_STORE: CycleStore = {
  '2026-12-21': {
    s1: DAY_SHIFT, h1: 14.0, n1: '7:00am–9:00pm', r1: '',
    s2: SLEEP_IN, h2: 9.0, n2: '10:00pm–7:00am', r2: '',
  },
  '2026-12-23': {
    s1: DAY_SHIFT, h1: 14.0, n1: '7:00am–9:00pm', r1: '',
    s2: '', h2: '', n2: '', r2: '',
  },
  '2026-12-24': {
    s1: DAY_SHIFT, h1: 10.0, n1: '7:00am–5:00pm', r1: '',
    s2: '', h2: '', n2: '', r2: '',
  },
  '2026-12-25': {
    s1: BANK_HOLIDAY, h1: 10.0, n1: '7:00am–5:00pm', r1: 26.2,
    s2: SLEEP_IN, h2: 9.0, n2: '10:00pm–7:00am', r2: '',
  },
  '2026-12-28': {
    s1: DAY_SHIFT, h1: 10.0, n1: '7:00am–5:00pm', r1: '',
    s2: '', h2: '', n2: '', r2: '',
  },
  '2026-12-29': {
    s1: DAY_SHIFT, h1: 10.0, n1: '7:00am–5:00pm', r1: '',
    s2: '', h2: '', n2: '', r2: '',
  },
  '2027-01-02': {
    s1: DAY_SHIFT, h1: 14.0, n1: '7:00am–9:00pm', r1: '',
    s2: '', h2: '', n2: '', r2: '',
  },
  '2027-01-03': {
    s1: DAY_SHIFT, h1: 14.0, n1: '7:00am–9:00pm', r1: '',
    s2: '', h2: '', n2: '', r2: '',
  },
  '2027-01-04': {
    s1: SLEEP_IN, h1: 9.0, n1: '10:00pm–7:00am', r1: '',
    s2: '', h2: '', n2: '', r2: '',
  },
  '2027-01-06': {
    s1: DAY_SHIFT, h1: 14.0, n1: '7:00am–9:00pm', r1: '',
    s2: '', h2: '', n2: '', r2: '',
  },
  '2027-01-07': {
    s1: DAY_SHIFT, h1: 10.0, n1: '7:00am–5:00pm', r1: '',
    s2: '', h2: '', n2: '', r2: '',
  },
  '2027-01-08': {
    s1: DAY_SHIFT, h1: 10.0, n1: '7:00am–5:00pm', r1: '',
    s2: '', h2: '', n2: '', r2: '',
  },
  '2027-01-11': {
    s1: DAY_SHIFT, h1: 10.0, n1: '7:00am–5:00pm', r1: '',
    s2: SLEEP_IN, h2: 9.0, n2: '10:00pm–7:00am', r2: '',
  },
  '2027-01-12': {
    s1: DAY_SHIFT, h1: 10.0, n1: '7:00am–5:00pm', r1: '',
    s2: '', h2: '', n2: '', r2: '',
  },
  '2027-01-13': {
    s1: TRAINING, h1: 7.0, n1: '9:00am–4:00pm', r1: '',
    s2: '', h2: '', n2: '', r2: '',
  },
  '2027-01-16': {
    s1: DAY_SHIFT, h1: 14.0, n1: '7:00am–9:00pm', r1: '',
    s2: '', h2: '', n2: '', r2: '',
  },
  '2027-01-17': {
    s1: DAY_SHIFT, h1: 14.0, n1: '7:00am–9:00pm', r1: '',
    s2: SLEEP_IN, h2: 9.0, n2: '10:00pm–7:00am', r2: '',
  },
  '2027-01-20': {
    s1: DAY_SHIFT, h1: 14.0, n1: '7:00am–9:00pm', r1: '',
    s2: '', h2: '', n2: '', r2: '',
  },
};

export function createInitialWorkbookState(): PersistedWorkbookState {
  return {
    version: 86,
    selectedCycleKey: SEED_CYCLE_KEY,
    stores: {
      [SEED_CYCLE_KEY]: structuredClone(SEED_JAN_2027_STORE),
    },
    alBookings: {},
    rateBase: {
      day: 13.1,
      sleep: 8.21,
      bh: 26.2,
    },
    rateEvents: {},
    rateOverrides: {},
    thresholdBase: {
      tf: 1047.5,
      pt: 520.0,
    },
    thresholdEvents: {},
    thresholdOverrides: {},
    lockStates: {},
  };
}
