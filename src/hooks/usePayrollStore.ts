import { useCallback, useEffect, useMemo, useState } from 'react';
import { createInitialWorkbookState } from '../data/seedData';
import {
  ANNUAL_LEAVE,
  AnnualLeaveBooking,
  BANK_HOLIDAY,
  CycleComparisonItem,
  CycleRates,
  CycleStore,
  CycleThresholds,
  DayRecord,
  OFF,
  OverlapConflictPayload,
  PaymentCycle,
  PersistedWorkbookState,
  ShiftType,
  SLEEP_IN,
  WAKING_NIGHT,
} from '../types/payroll';
import {
  cycleForDate,
  cycleFromStartKey,
  dateKeysInRange,
  formatShortWeekdayDate,
  getCurrentPaymentCycle,
  isCycleEnded,
  isInCycle,
  makeDateKey,
  parseDateKey,
  shiftCycleByMonths,
} from '../utils/dateCycle';
import {
  computeCyclePayroll,
  emptyRecord,
  exactNumber,
  findCrossDayOverlap,
  findOverlappingInterval,
  formatClockTime12,
  formatCurrency,
  getShiftTimeIntervals,
  isNightShift,
  isWorkShift,
  mergeSameShiftTiming,
  normalizeRecord,
  normalizeShift,
  parseClockTime24,
  splitAnnualLeaveHours,
  TimeInterval,
} from '../utils/payrollEngine';
import { generateStyledWorkbookXlsx } from '../utils/xlsxExport';
import { ImportedCyclePayload, parseImportedSpreadsheetFileAll } from '../utils/spreadsheetImport';
import { isImageFile, parseScheduleScreenshots } from '../utils/screenshotImport';

const STORAGE_KEY = 'PAY_CALCULATOR_LOCAL_WORKBOOK_V86';

function loadWorkbook(): PersistedWorkbookState {
  const base = createInitialWorkbookState();
  const currentCycleKey = getCurrentPaymentCycle().startKey;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { ...base, selectedCycleKey: currentCycleKey };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedWorkbookState>;
    if (!parsed || typeof parsed !== 'object' || !parsed.stores) {
      return { ...base, selectedCycleKey: currentCycleKey };
    }
    return {
      ...base,
      ...parsed,
      // Always open the app on the current payment cycle while retaining all saved cycles
      selectedCycleKey: currentCycleKey,
      rateBase: parsed.rateBase || base.rateBase,
      rateEvents: parsed.rateEvents || {},
      rateOverrides: parsed.rateOverrides || {},
      thresholdBase: parsed.thresholdBase || base.thresholdBase,
      thresholdEvents: parsed.thresholdEvents || {},
      thresholdOverrides: parsed.thresholdOverrides || {},
      lockStates: parsed.lockStates || {},
      alBookings: parsed.alBookings || {},
    };
  } catch {
    return { ...base, selectedCycleKey: currentCycleKey };
  }
}

function resolveRatesForCycle(state: PersistedWorkbookState, cycleKey: string): CycleRates {
  if (state.rateOverrides[cycleKey]) return state.rateOverrides[cycleKey];
  const eventKeys = Object.keys(state.rateEvents)
    .filter((k) => k <= cycleKey)
    .sort();
  if (eventKeys.length) return state.rateEvents[eventKeys[eventKeys.length - 1]];
  return state.rateBase;
}

function resolveThresholdsForCycle(state: PersistedWorkbookState, cycleKey: string): CycleThresholds {
  if (state.thresholdOverrides[cycleKey]) return state.thresholdOverrides[cycleKey];
  const eventKeys = Object.keys(state.thresholdEvents)
    .filter((k) => k <= cycleKey)
    .sort();
  if (eventKeys.length) return state.thresholdEvents[eventKeys[eventKeys.length - 1]];
  return state.thresholdBase;
}

function isCycleLockedState(state: PersistedWorkbookState, cycle: PaymentCycle): boolean {
  const explicit = state.lockStates[cycle.startKey];
  if (explicit === 'LOCKED') return true;
  if (explicit === 'UNLOCKED') return false;
  return isCycleEnded(cycle);
}

function retagAnnualLeaveSegment(
  store: CycleStore,
  segKeys: string[],
  totalHours: number
): AnnualLeaveBooking | null {
  if (!segKeys.length) return null;
  if (segKeys.length === 1) {
    const k = segKeys[0];
    store[k] = {
      s1: ANNUAL_LEAVE, h1: '', n1: 'AL_SINGLE', r1: '',
      s2: '', h2: '', n2: '', r2: '',
    };
    return { id: `al_${Date.now()}_${k}`, startKey: k, endKey: k, hours: 0 };
  }
  const split = splitAnnualLeaveHours(totalHours);
  segKeys.forEach((k, idx) => {
    const isStart = idx === 0;
    const isEnd = idx === segKeys.length - 1;
    store[k] = {
      s1: ANNUAL_LEAVE,
      h1: isStart ? split.firstHalf : isEnd ? split.secondHalf : '',
      n1: isStart ? 'AL_START' : isEnd ? 'AL_END' : 'AL_MID',
      r1: '',
      s2: '', h2: '', n2: '', r2: '',
    };
  });
  return {
    id: `al_${Date.now()}_${segKeys[0]}`,
    startKey: segKeys[0],
    endKey: segKeys[segKeys.length - 1],
    hours: split.total,
  };
}

function detachDatesFromAlBookings(
  bookings: AnnualLeaveBooking[],
  store: CycleStore,
  dateKeysToRemove: string[]
): AnnualLeaveBooking[] {
  const removeSet = new Set(dateKeysToRemove);
  const next: AnnualLeaveBooking[] = [];
  for (const b of bookings) {
    const allKeys = dateKeysInRange(b.startKey, b.endKey);
    if (!allKeys.some((k) => removeSet.has(k))) {
      next.push(b);
      continue;
    }
    const origCount = allKeys.length || 1;
    let curSeg: string[] = [];
    const flush = () => {
      if (!curSeg.length) return;
      const segHours =
        curSeg.length === 1
          ? 0
          : Math.round((b.hours * (curSeg.length / origCount)) * 100) / 100;
      const tagged = retagAnnualLeaveSegment(store, curSeg, segHours);
      if (tagged) next.push(tagged);
      curSeg = [];
    };
    for (const k of allKeys) {
      if (removeSet.has(k)) flush();
      else curSeg.push(k);
    }
    flush();
  }
  return next;
}

export interface SaveShiftRequest {
  dateKey: string;
  shift: ShiftType;
  slot?: 1 | 2;
  mode?: 'add' | 'edit';
  startTime24?: string;
  endTime24?: string;
  overwriteMode?: 'none' | 'leaveBooked' | 'night' | 'overlap';
  isEditingHours?: boolean;
}

export interface SaveShiftResult {
  ok: boolean;
  conflict?: OverlapConflictPayload;
  lockedMessage?: string;
  openTimePicker?: boolean;
  openAnnualLeave?: boolean;
}

export function usePayrollStore() {
  const [state, setState] = useState<PersistedWorkbookState>(loadWorkbook);
  const [toast, setToast] = useState<{ title: string; message: string } | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  useEffect(() => {
    const persistNow = () => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Ignore storage quota issues
      }
    };
    // Save immediately so imports and edits are never lost when leaving or navigating
    persistNow();
    window.addEventListener('beforeunload', persistNow);
    return () => {
      window.removeEventListener('beforeunload', persistNow);
    };
  }, [state]);

  const showToast = useCallback((title: string, message: string) => {
    setToast({ title, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const activeCycle = useMemo(
    () => cycleFromStartKey(state.selectedCycleKey),
    [state.selectedCycleKey]
  );

  const isLocked = useMemo(
    () => isCycleLockedState(state, activeCycle),
    [state, activeCycle]
  );

  const isEnded = useMemo(() => isCycleEnded(activeCycle), [activeCycle]);

  const activeStore: CycleStore = useMemo(
    () => state.stores[activeCycle.startKey] || {},
    [state.stores, activeCycle.startKey]
  );

  const activeRates: CycleRates = useMemo(
    () => resolveRatesForCycle(state, activeCycle.startKey),
    [state, activeCycle.startKey]
  );

  const activeThresholds: CycleThresholds = useMemo(
    () => resolveThresholdsForCycle(state, activeCycle.startKey),
    [state, activeCycle.startKey]
  );

  const payroll = useMemo(
    () => computeCyclePayroll(activeStore, activeCycle, activeRates, activeThresholds),
    [activeStore, activeCycle, activeRates, activeThresholds]
  );

  const comparison: CycleComparisonItem[] = useMemo(() => {
    const prevCycle = shiftCycleByMonths(activeCycle, -1);
    const nextCycle = shiftCycleByMonths(activeCycle, 1);
    const cycles = [
      { c: prevCycle, current: false },
      { c: activeCycle, current: true },
      { c: nextCycle, current: false },
    ];
    return cycles.map(({ c, current }) => {
      if (current) {
        return {
          cycleKey: c.startKey,
          label: c.payLabel,
          netPay: payroll.netPay,
          deductions: payroll.totalDeductions,
          grossPay: payroll.grossPay,
          netPct: payroll.netPct,
          dedPct: payroll.dedPct,
          isCurrent: true,
        };
      }
      const st = state.stores[c.startKey] || {};
      const hasData = Object.values(st).some((r) => isWorkShift(r.s1) || isWorkShift(r.s2));
      if (!hasData) {
        return {
          cycleKey: c.startKey,
          label: c.payLabel,
          netPay: 0,
          deductions: 0,
          grossPay: 0,
          netPct: 0,
          dedPct: 0,
          isCurrent: false,
        };
      }
      const p = computeCyclePayroll(
        st,
        c,
        resolveRatesForCycle(state, c.startKey),
        resolveThresholdsForCycle(state, c.startKey)
      );
      return {
        cycleKey: c.startKey,
        label: c.payLabel,
        netPay: p.netPay,
        deductions: p.totalDeductions,
        grossPay: p.grossPay,
        netPct: p.netPct,
        dedPct: p.dedPct,
        isCurrent: false,
      };
    });
  }, [activeCycle, payroll, state]);

  const navigateCycle = useCallback((action: 'prev' | 'next' | 'current' | string) => {
    setState((prev) => {
      const cur = cycleFromStartKey(prev.selectedCycleKey);
      let nextCycle: PaymentCycle;
      if (action === 'prev') nextCycle = shiftCycleByMonths(cur, -1);
      else if (action === 'next') nextCycle = shiftCycleByMonths(cur, 1);
      else if (action === 'current') nextCycle = getCurrentPaymentCycle();
      else nextCycle = cycleFromStartKey(action);

      // Re-lock an ended cycle automatically if we navigate away from a temporary unlock
      const nextLockStates = { ...prev.lockStates };
      if (isCycleEnded(cur) && nextLockStates[cur.startKey] === 'UNLOCKED') {
        delete nextLockStates[cur.startKey];
      }
      return {
        ...prev,
        selectedCycleKey: nextCycle.startKey,
        lockStates: nextLockStates,
      };
    });
  }, []);

  const toggleCycleLock = useCallback(() => {
    setState((prev) => {
      const cur = cycleFromStartKey(prev.selectedCycleKey);
      const locked = isCycleLockedState(prev, cur);
      const nextStatus: 'LOCKED' | 'UNLOCKED' = locked ? 'UNLOCKED' : 'LOCKED';
      showToast(
        locked ? 'Cycle Unlocked' : 'Cycle Locked',
        locked
          ? `The payment cycle for ${cur.shortTitle} is now unlocked for changes.`
          : `The payment cycle for ${cur.shortTitle} is now locked and read-only.`
      );
      return {
        ...prev,
        lockStates: {
          ...prev.lockStates,
          [cur.startKey]: nextStatus,
        },
      };
    });
  }, [showToast]);

  const clearCurrentCycle = useCallback(() => {
    if (isLocked) {
      showToast('Cycle Locked', `Unlock ${activeCycle.shortTitle} before clearing shifts.`);
      return;
    }
    setState((prev) => {
      const nextStores = { ...prev.stores };
      delete nextStores[activeCycle.startKey];
      const nextAl = { ...prev.alBookings };
      delete nextAl[activeCycle.startKey];
      return { ...prev, stores: nextStores, alBookings: nextAl };
    });
    showToast(
      'Payment Cycle Cleared',
      `All shift inputs for ${activeCycle.shortTitle} have been cleared across Pay Calculator and Calendar.`
    );
  }, [activeCycle, isLocked, showToast]);

  const clearDateSlot = useCallback(
    (dateKey: string, target: 'all' | 's1' | 's2') => {
      if (isLocked) {
        showToast('Cycle Locked', `Unlock ${activeCycle.shortTitle} to edit shifts.`);
        return;
      }
      setState((prev) => {
        const store = { ...(prev.stores[activeCycle.startKey] || {}) };
        const bookings = [...(prev.alBookings[activeCycle.startKey] || [])];
        const rec = store[dateKey] ? normalizeRecord(store[dateKey]) : emptyRecord();
        let nextBookings = bookings;

        if (rec.s1 === ANNUAL_LEAVE || target === 'all') {
          if (rec.s1 === ANNUAL_LEAVE) {
            delete store[dateKey];
            nextBookings = detachDatesFromAlBookings(bookings, store, [dateKey]);
          } else {
            delete store[dateKey];
          }
        } else if (target === 's1') {
          const updated = normalizeRecord({ ...rec, s1: '', h1: '', n1: '', r1: '' });
          if (!updated.s1 && !updated.s2) delete store[dateKey];
          else store[dateKey] = updated;
        } else if (target === 's2') {
          const updated = normalizeRecord({ ...rec, s2: '', h2: '', n2: '', r2: '' });
          if (!updated.s1 && !updated.s2) delete store[dateKey];
          else store[dateKey] = updated;
        }

        return {
          ...prev,
          stores: { ...prev.stores, [activeCycle.startKey]: store },
          alBookings: { ...prev.alBookings, [activeCycle.startKey]: nextBookings },
        };
      });
    },
    [activeCycle, isLocked, showToast]
  );

  const saveShift = useCallback(
    (req: SaveShiftRequest): SaveShiftResult => {
      if (isLocked) {
        return {
          ok: false,
          lockedMessage: `The payment cycle for ${activeCycle.shortTitle} is locked and read-only. Unlock cycle to make changes.`,
        };
      }

      const date = parseDateKey(req.dateKey);
      if (!date || !isInCycle(date, activeCycle)) {
        return { ok: false };
      }

      const shift = normalizeShift(req.shift);
      if (!shift || shift === OFF) {
        clearDateSlot(req.dateKey, req.mode === 'edit' && req.slot ? (`s${req.slot}` as 's1' | 's2') : 'all');
        return { ok: true };
      }

      const currentRec = activeStore[req.dateKey] ? normalizeRecord(activeStore[req.dateKey]) : emptyRecord();
      const dateLabel = formatShortWeekdayDate(date);
      const overwriteMode = req.overwriteMode || 'none';
      const isEditingSlot = req.mode === 'edit' && (req.slot === 1 || req.slot === 2);

      // 1. Annual Leave selected
      if (shift === ANNUAL_LEAVE) {
        const existingWork =
          isWorkShift(currentRec.s1) && currentRec.s1 !== ANNUAL_LEAVE
            ? { shift: currentRec.s1, note: currentRec.n1 }
            : isWorkShift(currentRec.s2) && currentRec.s2 !== ANNUAL_LEAVE
              ? { shift: currentRec.s2, note: currentRec.n2 }
              : null;

        if (existingWork && overwriteMode !== 'leaveBooked' && overwriteMode !== 'overlap') {
          const ivs = getShiftTimeIntervals(existingWork.shift, existingWork.note);
          return {
            ok: false,
            conflict: {
              mode: 'leaveSelected',
              title: 'SHIFT OVERLAP DETECTED!',
              message: 'Shifts cannot overlap.',
              conflicting: {
                dateKey: req.dateKey,
                dateLabel,
                shift: existingWork.shift,
                time: ivs[0]?.label || existingWork.note || '',
              },
              proposed: {
                dateKey: req.dateKey,
                dateLabel,
                shift: ANNUAL_LEAVE,
                time: '',
              },
              pendingRequest: req,
            },
          };
        }
        return { ok: true, openAnnualLeave: true };
      }

      // 2. Annual Leave already booked on this date
      if (currentRec.s1 === ANNUAL_LEAVE && overwriteMode !== 'leaveBooked' && overwriteMode !== 'overlap') {
        return {
          ok: false,
          conflict: {
            mode: 'leaveBooked',
            title: 'ANNUAL LEAVE ALREADY BOOKED',
            message: "You can't work while on leave.",
            conflicting: {
              dateKey: req.dateKey,
              dateLabel,
              shift: ANNUAL_LEAVE,
              time: '',
            },
            proposed: {
              dateKey: req.dateKey,
              dateLabel,
              shift,
              time: '',
            },
            pendingRequest: req,
          },
        };
      }

      // 3. Night-shift restriction (at most one night shift per date)
      if (isNightShift(shift)) {
        const existingNightSlot =
          (!isEditingSlot || req.slot !== 1) && isNightShift(currentRec.s1)
            ? 1
            : (!isEditingSlot || req.slot !== 2) && isNightShift(currentRec.s2)
              ? 2
              : 0;
        if (existingNightSlot) {
          const existingNight = existingNightSlot === 1 ? currentRec.s1 : currentRec.s2;
          if (existingNight === shift && !req.isEditingHours) {
            // Exact duplicate night shift: silently ignore
            return { ok: true };
          }
          if (existingNight !== shift && overwriteMode !== 'night' && overwriteMode !== 'overlap') {
            return {
              ok: false,
              conflict: {
                mode: 'night',
                title: 'NIGHT SHIFT OVERLAP',
                message: 'Only one Night shift is permitted per date.',
                conflicting: {
                  dateKey: req.dateKey,
                  dateLabel,
                  shift: existingNight,
                  time: '',
                },
                proposed: {
                  dateKey: req.dateKey,
                  dateLabel,
                  shift,
                  time: '',
                },
                pendingRequest: req,
              },
            };
          }
        }
      }

      // 4. Max 2 distinct shift types per date
      if (
        !isEditingSlot &&
        currentRec.s1 !== ANNUAL_LEAVE &&
        isWorkShift(currentRec.s1) &&
        isWorkShift(currentRec.s2) &&
        currentRec.s1 !== shift &&
        currentRec.s2 !== shift &&
        overwriteMode === 'none'
      ) {
        return {
          ok: false,
          conflict: {
            mode: 'limit',
            title: 'SHIFT LIMIT EXCEEDED',
            message: `A maximum of two different shift types is permitted per date (${dateLabel}). Your existing shifts have been kept.`,
          },
        };
      }

      // 5. Determine start/end time (if manual shift and missing times, ask UI to open clock)
      let start24 = req.startTime24 || '';
      let end24 = req.endTime24 || '';
      if (!start24 || !end24) {
        if (shift === SLEEP_IN) {
          start24 = '22:00';
          end24 = '07:00';
        } else if (shift === WAKING_NIGHT) {
          start24 = '21:00';
          end24 = '07:00';
        } else {
          return { ok: true, openTimePicker: true };
        }
      }

      const startMin = parseClockTime24(start24);
      const endMin = parseClockTime24(end24);
      if (startMin === null || endMin === null) return { ok: false };

      let durMins = endMin - startMin;
      if (durMins <= 0) durMins += 24 * 60;
      const hours = Math.round((durMins / 60) * 100) / 100;
      const note = `${formatClockTime12(start24)}–${formatClockTime12(end24)}`;
      const proposedInterval: TimeInterval = {
        start: startMin,
        end: endMin <= startMin ? endMin + 24 * 60 : endMin,
        label: note,
      };

      // 6. Overlap checks (same-day and cross-day overnight)
      const getRecordForAnyDate = (d: Date): DayRecord | null => {
        const c = cycleForDate(d);
        const st = state.stores[c.startKey];
        if (!st) return null;
        return st[makeDateKey(d)] || null;
      };

      if (overwriteMode !== 'overlap') {
        const slotsToCheck: { idx: 1 | 2; s: ShiftType; n: string }[] = [
          { idx: 1, s: currentRec.s1, n: currentRec.n1 },
          { idx: 2, s: currentRec.s2, n: currentRec.n2 },
        ];
        for (const sl of slotsToCheck) {
          if (!isWorkShift(sl.s) || sl.s === ANNUAL_LEAVE) continue;
          if (isEditingSlot && sl.idx === req.slot) continue;
          if (req.isEditingHours && sl.s === shift) continue;
          if (overwriteMode === 'night' && isNightShift(sl.s)) continue;
          const ov = findOverlappingInterval(proposedInterval, sl.s, sl.n);
          if (ov) {
            return {
              ok: false,
              conflict: {
                mode: 'normal',
                title: 'SHIFT OVERLAP DETECTED!',
                message: 'Shifts cannot overlap.',
                conflicting: {
                  dateKey: req.dateKey,
                  dateLabel,
                  shift: sl.s,
                  time: ov.label,
                  note: sl.n,
                  crossDay: false,
                },
                proposed: {
                  dateKey: req.dateKey,
                  dateLabel,
                  shift,
                  time: note,
                },
                pendingRequest: { ...req, startTime24: start24, endTime24: end24 },
              },
            };
          }
        }

        const crossOv = findCrossDayOverlap(date, proposedInterval, shift, getRecordForAnyDate);
        if (crossOv) {
          return {
            ok: false,
            conflict: {
              mode: 'normal',
              title: 'SHIFT OVERLAP DETECTED!',
              message: crossOv.message,
              conflicting: {
                dateKey: makeDateKey(crossOv.date),
                dateLabel: formatShortWeekdayDate(crossOv.date),
                shift: crossOv.shift,
                time: crossOv.time,
                note: crossOv.note,
                crossDay: true,
              },
              proposed: {
                dateKey: req.dateKey,
                dateLabel,
                shift,
                time: note,
              },
              pendingRequest: { ...req, startTime24: start24, endTime24: end24 },
            },
          };
        }
      }

      // 7. Commit the shift to store (completely clearing conflicting shifts when overwrite confirmed)
      setState((prev) => {
        const nextStores = { ...prev.stores };
        const activeKey = activeCycle.startKey;
        const store = { ...(nextStores[activeKey] || {}) };
        nextStores[activeKey] = store;
        let bookings = [...(prev.alBookings[activeKey] || [])];
        let rec = store[req.dateKey] ? normalizeRecord(store[req.dateKey]) : emptyRecord();

        if (rec.s1 === ANNUAL_LEAVE) {
          delete store[req.dateKey];
          bookings = detachDatesFromAlBookings(bookings, store, [req.dateKey]);
          rec = emptyRecord();
        }

        if (overwriteMode === 'night') {
          if (isNightShift(rec.s1)) { rec.s1 = ''; rec.h1 = ''; rec.n1 = ''; rec.r1 = ''; }
          if (isNightShift(rec.s2)) { rec.s2 = ''; rec.h2 = ''; rec.n2 = ''; rec.r2 = ''; }
          rec = normalizeRecord(rec);
        }

        const bhRate: number | '' = '';

        if (overwriteMode === 'overlap') {
          // Clear the slot currently being edited (if editing) AND every overlapping slot on the same date
          const slot1Conflicts =
            isWorkShift(rec.s1) &&
            ((isEditingSlot && req.slot === 1) || !!findOverlappingInterval(proposedInterval, rec.s1, rec.n1));
          const slot2Conflicts =
            isWorkShift(rec.s2) &&
            ((isEditingSlot && req.slot === 2) || !!findOverlappingInterval(proposedInterval, rec.s2, rec.n2));

          if (slot1Conflicts) { rec.s1 = ''; rec.h1 = ''; rec.n1 = ''; rec.r1 = ''; }
          if (slot2Conflicts) { rec.s2 = ''; rec.h2 = ''; rec.n2 = ''; rec.r2 = ''; }
          rec = normalizeRecord(rec);

          // Remove ALL cross-day conflicting shifts (previous evening OR next morning, same cycle OR adjacent cycle)
          for (let guard = 0; guard < 4; guard++) {
            const lookup = (d: Date) => {
              const c = cycleForDate(d);
              const targetStore = c.startKey === activeKey ? store : nextStores[c.startKey];
              return targetStore?.[makeDateKey(d)] || null;
            };
            const cd = findCrossDayOverlap(date, proposedInterval, shift, lookup);
            if (!cd) break;
            const cdCycle = cycleForDate(cd.date);
            const cdKey = makeDateKey(cd.date);
            const targetStore =
              cdCycle.startKey === activeKey
                ? store
                : { ...(nextStores[cdCycle.startKey] || {}) };
            const cdRec = targetStore[cdKey] ? normalizeRecord(targetStore[cdKey]) : emptyRecord();
            if (cdRec.s1 === cd.shift) { cdRec.s1 = ''; cdRec.h1 = ''; cdRec.n1 = ''; cdRec.r1 = ''; }
            else if (cdRec.s2 === cd.shift) { cdRec.s2 = ''; cdRec.h2 = ''; cdRec.n2 = ''; cdRec.r2 = ''; }
            else break;
            const cleanedCd = normalizeRecord(cdRec);
            if (!cleanedCd.s1 && !cleanedCd.s2) delete targetStore[cdKey];
            else targetStore[cdKey] = cleanedCd;
            nextStores[cdCycle.startKey] = targetStore;
          }

          // Place the new shift cleanly into the first free slot after clearing conflicts
          if (!isWorkShift(rec.s1)) {
            rec.s1 = shift; rec.h1 = hours; rec.n1 = note; rec.r1 = bhRate;
          } else {
            rec.s2 = shift; rec.h2 = hours; rec.n2 = note; rec.r2 = bhRate;
          }
        } else if (isEditingSlot && req.slot === 1) {
          rec.s1 = shift; rec.h1 = hours; rec.n1 = note; rec.r1 = bhRate;
        } else if (isEditingSlot && req.slot === 2) {
          rec.s2 = shift; rec.h2 = hours; rec.n2 = note; rec.r2 = bhRate;
        } else if (rec.s1 === shift) {
          if (req.isEditingHours) {
            rec.h1 = hours; rec.n1 = note;
          } else {
            const mg = mergeSameShiftTiming(rec.n1, note, hours);
            rec.h1 = mg.hours; rec.n1 = mg.note;
          }
          rec.r1 = rec.r1 || bhRate;
        } else if (rec.s2 === shift) {
          if (req.isEditingHours) {
            rec.h2 = hours; rec.n2 = note;
          } else {
            const mg = mergeSameShiftTiming(rec.n2, note, hours);
            rec.h2 = mg.hours; rec.n2 = mg.note;
          }
          rec.r2 = rec.r2 || bhRate;
        } else if (!isWorkShift(rec.s1)) {
          rec.s1 = shift; rec.h1 = hours; rec.n1 = note; rec.r1 = bhRate;
        } else {
          rec.s2 = shift; rec.h2 = hours; rec.n2 = note; rec.r2 = bhRate;
        }

        const clean = normalizeRecord(rec);
        if (!clean.s1 && !clean.s2) delete store[req.dateKey];
        else store[req.dateKey] = clean;

        nextStores[activeKey] = store;
        return {
          ...prev,
          stores: nextStores,
          alBookings: { ...prev.alBookings, [activeKey]: bookings },
        };
      });

      return { ok: true };
    },
    [activeCycle, activeRates.bh, activeStore, clearDateSlot, isLocked, state.stores]
  );

  const moveShiftDate = useCallback(
    (fromDateKey: string, slotIndex: 1 | 2, toDateKey: string): { ok: boolean; error?: string } => {
      if (isLocked) {
        return { ok: false, error: `ERR_CYCLE_LOCKED: Unlock ${activeCycle.shortTitle} to change dates.` };
      }
      if (fromDateKey === toDateKey) return { ok: true };
      const targetDate = parseDateKey(toDateKey);
      if (!targetDate || !isInCycle(targetDate, activeCycle)) {
        return {
          ok: false,
          error: `ERR_OUT_OF_CYCLE: Selected date is outside ${activeCycle.title} ${activeCycle.dateRangeLabel}.`,
        };
      }
      const sourceRec = activeStore[fromDateKey] ? normalizeRecord(activeStore[fromDateKey]) : emptyRecord();
      const shift = slotIndex === 1 ? sourceRec.s1 : sourceRec.s2;
      const hrs = slotIndex === 1 ? sourceRec.h1 : sourceRec.h2;
      const note = slotIndex === 1 ? sourceRec.n1 : sourceRec.n2;
      const rate = slotIndex === 1 ? sourceRec.r1 : sourceRec.r2;
      if (!isWorkShift(shift)) return { ok: false };

      const destRec = activeStore[toDateKey] ? normalizeRecord(activeStore[toDateKey]) : emptyRecord();
      if (destRec.s1 === ANNUAL_LEAVE || (shift === ANNUAL_LEAVE && isWorkShift(destRec.s1))) {
        return {
          ok: false,
          error: `ERR_DATE_CONFLICT: ${formatShortWeekdayDate(targetDate)} already has a conflicting shift.`,
        };
      }
      if (isWorkShift(destRec.s1) && isWorkShift(destRec.s2) && destRec.s1 !== shift && destRec.s2 !== shift) {
        return {
          ok: false,
          error: `ERR_SHIFT_LIMIT: ${formatShortWeekdayDate(targetDate)} already has 2 shifts.`,
        };
      }

      setState((prev) => {
        const key = activeCycle.startKey;
        const store = { ...(prev.stores[key] || {}) };
        let bookings = [...(prev.alBookings[key] || [])];

        // Remove from source date
        const src = store[fromDateKey] ? normalizeRecord(store[fromDateKey]) : emptyRecord();
        if (src.s1 === ANNUAL_LEAVE) {
          delete store[fromDateKey];
          bookings = detachDatesFromAlBookings(bookings, store, [fromDateKey]);
        } else if (slotIndex === 1) {
          const updated = normalizeRecord({ ...src, s1: '', h1: '', n1: '', r1: '' });
          if (!updated.s1 && !updated.s2) delete store[fromDateKey];
          else store[fromDateKey] = updated;
        } else {
          const updated = normalizeRecord({ ...src, s2: '', h2: '', n2: '', r2: '' });
          if (!updated.s1 && !updated.s2) delete store[fromDateKey];
          else store[fromDateKey] = updated;
        }

        // Insert on destination date
        const dst = store[toDateKey] ? normalizeRecord(store[toDateKey]) : emptyRecord();
        if (!isWorkShift(dst.s1)) {
          dst.s1 = shift; dst.h1 = hrs; dst.n1 = note; dst.r1 = rate;
        } else {
          dst.s2 = shift; dst.h2 = hrs; dst.n2 = note; dst.r2 = rate;
        }
        store[toDateKey] = normalizeRecord(dst);

        return {
          ...prev,
          stores: { ...prev.stores, [key]: store },
          alBookings: { ...prev.alBookings, [key]: bookings },
        };
      });

      return { ok: true };
    },
    [activeCycle, activeStore, isLocked]
  );

  const saveAnnualLeave = useCallback(
    (hours: number, startKey: string, endKey: string, allowOverwrite = false): { ok: boolean; error?: string } => {
      if (isLocked) {
        return { ok: false, error: `Cycle ${activeCycle.shortTitle} is locked.` };
      }
      const keys = dateKeysInRange(startKey, endKey);
      if (!keys.length) return { ok: false, error: 'Select a valid Start Date and End Date.' };

      for (const k of keys) {
        const rec = activeStore[k];
        if (rec && ((isWorkShift(rec.s1) && rec.s1 !== ANNUAL_LEAVE) || (isWorkShift(rec.s2) && rec.s2 !== ANNUAL_LEAVE))) {
          if (!allowOverwrite) {
            const dt = parseDateKey(k);
            return {
              ok: false,
              error: `${dt ? formatShortWeekdayDate(dt) : k} already has ${rec.s1} scheduled. Choose dates without other shifts or clear them first.`,
            };
          }
        }
      }

      setState((prev) => {
        const store = { ...(prev.stores[activeCycle.startKey] || {}) };
        let bookings = [...(prev.alBookings[activeCycle.startKey] || [])];
        bookings = detachDatesFromAlBookings(bookings, store, keys);
        const tagged = retagAnnualLeaveSegment(store, keys, hours);
        if (tagged) bookings.push(tagged);
        return {
          ...prev,
          stores: { ...prev.stores, [activeCycle.startKey]: store },
          alBookings: { ...prev.alBookings, [activeCycle.startKey]: bookings },
        };
      });
      return { ok: true };
    },
    [activeCycle, activeStore, isLocked]
  );

  const updateCycleRates = useCallback(
    (nextRates: CycleRates, silent = false, targetCycleKey?: string) => {
      const key = targetCycleKey || activeCycle.startKey;
      const targetCycle = key === activeCycle.startKey ? activeCycle : cycleFromStartKey(key);
      const targetLocked = key === activeCycle.startKey ? isLocked : isCycleLockedState(state, targetCycle);

      if (targetLocked) {
        if (!silent) {
          showToast('Cycle Locked', `Unlock ${targetCycle.shortTitle} before editing rates.`);
        }
        return false;
      }
      if (nextRates.day <= 0 || nextRates.sleep <= 0 || nextRates.bh <= 0) {
        if (!silent) {
          showToast('Invalid Rate', 'All hourly rates must be greater than £0.00.');
        }
        return false;
      }
      setState((prev) => {
        const prevEffective = resolveRatesForCycle(prev, key);
        const dayChanged = Math.abs(nextRates.day - prevEffective.day) > 1e-6;
        const sleepChanged = Math.abs(nextRates.sleep - prevEffective.sleep) > 1e-6;
        const bhChanged = Math.abs(nextRates.bh - prevEffective.bh) > 1e-6;

        // Apply strictly from this cycle (key) forward; never modify previous cycles (< key) or rateBase
        const nextRateEvents: Record<string, CycleRates> = {
          ...prev.rateEvents,
          [key]: { ...nextRates },
        };
        const nextRateOverrides: Record<string, CycleRates> = { ...prev.rateOverrides };
        delete nextRateOverrides[key];

        for (const k of Object.keys(nextRateOverrides)) {
          if (k > key) {
            const ov = nextRateOverrides[k];
            nextRateOverrides[k] = {
              day: dayChanged ? nextRates.day : ov.day,
              sleep: sleepChanged ? nextRates.sleep : ov.sleep,
              bh: bhChanged ? nextRates.bh : ov.bh,
            };
          }
        }
        for (const k of Object.keys(nextRateEvents)) {
          if (k > key) {
            const ev = nextRateEvents[k];
            nextRateEvents[k] = {
              day: dayChanged ? nextRates.day : ev.day,
              sleep: sleepChanged ? nextRates.sleep : ev.sleep,
              bh: bhChanged ? nextRates.bh : ev.bh,
            };
          }
        }

        // Clear any legacy per-shift static Bank Holiday rate on this cycle and future cycles (>= key)
        let nextStores = prev.stores;
        if (bhChanged) {
          let storesMutated = false;
          const updatedStores: Record<string, CycleStore> = { ...prev.stores };
          for (const cycleKey of Object.keys(updatedStores)) {
            if (cycleKey < key) continue;
            const cStore = updatedStores[cycleKey];
            let cycleMutated = false;
            const cleanedStore: CycleStore = { ...cStore };
            for (const dKey of Object.keys(cleanedStore)) {
              const rec = cleanedStore[dKey];
              if (rec && (rec.r1 !== '' || rec.r2 !== '')) {
                cleanedStore[dKey] = { ...rec, r1: '', r2: '' };
                cycleMutated = true;
              }
            }
            if (cycleMutated) {
              updatedStores[cycleKey] = cleanedStore;
              storesMutated = true;
            }
          }
          if (storesMutated) nextStores = updatedStores;
        }

        return {
          ...prev,
          stores: nextStores,
          rateEvents: nextRateEvents,
          rateOverrides: nextRateOverrides,
        };
      });
      if (!silent) {
        showToast(
          'Rates Updated',
          `Applied from ${targetCycle.shortTitle} forward. Previous cycles retain their earlier rates.`
        );
      }
      return true;
    },
    [activeCycle, isLocked, showToast, state]
  );

  const updateCycleThresholds = useCallback(
    (nextThresholds: CycleThresholds, silent = false, targetCycleKey?: string) => {
      const key = targetCycleKey || activeCycle.startKey;
      const targetCycle = key === activeCycle.startKey ? activeCycle : cycleFromStartKey(key);
      const targetLocked = key === activeCycle.startKey ? isLocked : isCycleLockedState(state, targetCycle);

      if (targetLocked) {
        if (!silent) {
          showToast('Cycle Locked', `Unlock ${targetCycle.shortTitle} before editing thresholds.`);
        }
        return false;
      }
      if (nextThresholds.tf < 0 || nextThresholds.pt < 0) {
        if (!silent) {
          showToast('Invalid Threshold', 'Thresholds must be £0.00 or higher.');
        }
        return false;
      }
      setState((prev) => {
        const prevEffective = resolveThresholdsForCycle(prev, key);
        const tfChanged = Math.abs(nextThresholds.tf - prevEffective.tf) > 1e-6;
        const ptChanged = Math.abs(nextThresholds.pt - prevEffective.pt) > 1e-6;

        // Apply strictly from this cycle (key) forward; never modify previous cycles (< key) or thresholdBase
        const nextThresholdEvents: Record<string, CycleThresholds> = {
          ...prev.thresholdEvents,
          [key]: { ...nextThresholds },
        };
        const nextThresholdOverrides: Record<string, CycleThresholds> = {
          ...prev.thresholdOverrides,
        };
        delete nextThresholdOverrides[key];

        for (const k of Object.keys(nextThresholdOverrides)) {
          if (k > key) {
            const ov = nextThresholdOverrides[k];
            nextThresholdOverrides[k] = {
              tf: tfChanged ? nextThresholds.tf : ov.tf,
              pt: ptChanged ? nextThresholds.pt : ov.pt,
            };
          }
        }
        for (const k of Object.keys(nextThresholdEvents)) {
          if (k > key) {
            const ev = nextThresholdEvents[k];
            nextThresholdEvents[k] = {
              tf: tfChanged ? nextThresholds.tf : ev.tf,
              pt: ptChanged ? nextThresholds.pt : ev.pt,
            };
          }
        }

        return {
          ...prev,
          thresholdEvents: nextThresholdEvents,
          thresholdOverrides: nextThresholdOverrides,
        };
      });
      if (!silent) {
        showToast(
          'Thresholds Updated',
          `Applied from ${targetCycle.shortTitle} forward. Previous cycles retain their earlier thresholds.`
        );
      }
      return true;
    },
    [activeCycle, isLocked, showToast, state]
  );

  const exportBackupJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PayCalculator_Backup_${activeCycle.endKey}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup Saved', 'Saved local JSON backup file to your PC.');
  }, [state, activeCycle.endKey, showToast]);

  const importBackupJson = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '')) as PersistedWorkbookState;
          if (!parsed || typeof parsed !== 'object' || !parsed.stores || !parsed.rateBase) {
            showToast('Invalid File', 'That file does not match a Pay Calculator backup.');
            return;
          }
          setState(parsed);
          showToast('Backup Restored', 'Loaded all payment cycles and settings from your backup.');
        } catch {
          showToast('Restore Failed', 'Could not read the JSON backup file.');
        }
      };
      reader.readAsText(file);
    },
    [showToast]
  );

  const importSpreadsheetFiles = useCallback(
    async (files: FileList | File[]) => {
      const fileArr = Array.from(files);
      if (!fileArr.length) return;

      const imageFiles = fileArr.filter((f) => isImageFile(f));
      const sheetFiles = fileArr.filter((f) => !isImageFile(f));

      setIsImporting(true);
      try {
        const payloads: ImportedCyclePayload[] = [];
        let screenshotError = '';

        // Parse all selected spreadsheets (.xlsx / .csv) AND decode screenshots concurrently
        const [sheetResults, imgRes] = await Promise.all([
          Promise.all(sheetFiles.map((f) => parseImportedSpreadsheetFileAll(f, activeCycle))),
          imageFiles.length > 0
            ? parseScheduleScreenshots(imageFiles, activeCycle)
            : Promise.resolve({ payloads: [] as ImportedCyclePayload[], error: undefined }),
        ]);

        for (const parsedList of sheetResults) {
          payloads.push(...parsedList);
        }
        if (imgRes.error) screenshotError = imgRes.error;
        payloads.push(...imgRes.payloads);

        if (!payloads.length) {
          showToast(
            'Import Failed',
            screenshotError ||
              'Could not read shifts from the selected file(s). Select .xlsx, .csv spreadsheets, or schedule screenshots (.png, .jpg) and try again.'
          );
          return;
        }

        const uniqueCycles = new Set<string>();
        let totalShifts = 0;
        let lastImportedKey = '';

        for (const p of payloads) {
          uniqueCycles.add(p.cycle.startKey);
          totalShifts += p.shiftCount;
          if (!lastImportedKey || p.cycle.startKey > lastImportedKey) {
            lastImportedKey = p.cycle.startKey;
          }
        }

        setState((prev) => {
          const nextStores = { ...prev.stores };
          const nextAlBookings = { ...prev.alBookings };
          const nextRateOverrides = { ...prev.rateOverrides };
          const nextThreshOverrides = { ...prev.thresholdOverrides };

          const mergeCycleStore = (existing: CycleStore, incoming: CycleStore): CycleStore => {
            const combined: CycleStore = { ...existing };
            for (const [dateKey, incRaw] of Object.entries(incoming)) {
              const inc = normalizeRecord(incRaw);
              const cur = combined[dateKey] ? normalizeRecord(combined[dateKey]) : emptyRecord();
              const incomingSlots: { s: ShiftType; h: number | ''; n: string; r: number | '' }[] = [];
              if (isWorkShift(inc.s1)) incomingSlots.push({ s: inc.s1, h: inc.h1, n: inc.n1, r: inc.r1 });
              if (isWorkShift(inc.s2)) incomingSlots.push({ s: inc.s2, h: inc.h2, n: inc.n2, r: inc.r2 });

              for (const slot of incomingSlots) {
                if (!isWorkShift(cur.s1)) {
                  cur.s1 = slot.s; cur.h1 = slot.h; cur.n1 = slot.n; cur.r1 = slot.r;
                } else if (cur.s1 === slot.s) {
                  cur.h1 = slot.h; cur.n1 = slot.n || cur.n1; cur.r1 = slot.r;
                } else if (isNightShift(slot.s) && isNightShift(cur.s1)) {
                  cur.s1 = slot.s; cur.h1 = slot.h; cur.n1 = slot.n; cur.r1 = slot.r;
                } else if (!isWorkShift(cur.s2)) {
                  cur.s2 = slot.s; cur.h2 = slot.h; cur.n2 = slot.n; cur.r2 = slot.r;
                } else if (cur.s2 === slot.s || (isNightShift(slot.s) && isNightShift(cur.s2))) {
                  cur.s2 = slot.s; cur.h2 = slot.h; cur.n2 = slot.n || cur.n2; cur.r2 = slot.r;
                } else if (!isNightShift(slot.s) && !isNightShift(cur.s1)) {
                  cur.s1 = slot.s; cur.h1 = slot.h; cur.n1 = slot.n; cur.r1 = slot.r;
                }
              }
              combined[dateKey] = normalizeRecord(cur);
            }
            const sortedOut: CycleStore = {};
            for (const k of Object.keys(combined).sort()) {
              sortedOut[k] = combined[k];
            }
            return sortedOut;
          };

          for (const p of payloads) {
            const key = p.cycle.startKey;
            if (p.mergeMode === 'merge') {
              nextStores[key] = mergeCycleStore(nextStores[key] || {}, p.store);
            } else {
              nextStores[key] = p.store;
              nextAlBookings[key] = [];
            }
            // Never alter Settings rates/thresholds; clear any stale per-cycle import override
            delete nextRateOverrides[key];
            delete nextThreshOverrides[key];
          }

          return {
            ...prev,
            selectedCycleKey: lastImportedKey || prev.selectedCycleKey,
            stores: nextStores,
            alBookings: nextAlBookings,
            rateOverrides: nextRateOverrides,
            thresholdOverrides: nextThreshOverrides,
          };
        });

        const cycleCount = uniqueCycles.size;
        const sourceLabel =
          imageFiles.length > 0 && sheetFiles.length > 0
            ? 'Files & Screenshots Imported'
            : imageFiles.length > 0
              ? 'Schedule Screenshots Imported'
              : 'Spreadsheet Imported';

        showToast(
          sourceLabel,
          `Imported ${totalShifts} ${totalShifts === 1 ? 'shift' : 'shifts'} into ${cycleCount} payment ${cycleCount === 1 ? 'cycle' : 'cycles'} using your Settings rates.`
        );
      } catch (err) {
        showToast(
          'Import Error',
          err instanceof Error ? err.message : 'Something went wrong while importing files.'
        );
      } finally {
        setIsImporting(false);
      }
    },
    [activeCycle, showToast]
  );

  const refreshWorkbook = useCallback(() => {
    setState((prev) => ({ ...prev }));
    showToast('Refreshed', `Recalculated ${activeCycle.shortTitle} and cleared any unfinished inputs.`);
  }, [activeCycle.shortTitle, showToast]);

  const exportCycleXlsx = useCallback(() => {
    const bytes = generateStyledWorkbookXlsx({
      cycle: activeCycle,
      store: activeStore,
      rates: activeRates,
      thresholds: activeThresholds,
      payroll,
      comparison,
    });
    const blob = new Blob([bytes.buffer as ArrayBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Salary_Pay_Calculator_${activeCycle.shortTitle.replace(/\s+/g, '_')}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(
      'Spreadsheet Exported',
      `Exported ${activeCycle.shortTitle} (.xlsx) with Pay Calculator, Calendar, and Settings tabs.`
    );
  }, [activeCycle, activeStore, activeRates, activeThresholds, payroll, comparison, showToast]);

  return {
    activeCycle,
    activeStore,
    activeRates,
    activeThresholds,
    payroll,
    comparison,
    isLocked,
    isEnded,
    isImporting,
    toast,
    dismissToast: () => setToast(null),
    navigateCycle,
    toggleCycleLock,
    clearCurrentCycle,
    clearDateSlot,
    saveShift,
    moveShiftDate,
    saveAnnualLeave,
    updateCycleRates,
    updateCycleThresholds,
    exportBackupJson,
    importBackupJson,
    importSpreadsheetFiles,
    exportCycleXlsx,
    refreshWorkbook,
  };
}
