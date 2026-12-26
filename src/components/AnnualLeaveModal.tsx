import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PaymentCycle } from '../types/payroll';
import {
  formatShortWeekdayDate,
  getMonthLabel,
  makeDateKey,
  parseDateKey,
} from '../utils/dateCycle';

interface AnnualLeaveModalProps {
  cycle: PaymentCycle;
  defaultStartKey: string;
  onConfirm: (hours: number, startKey: string, endKey: string) => string | null;
  onCancel: () => void;
}

export const AnnualLeaveModal: React.FC<AnnualLeaveModalProps> = ({
  cycle,
  defaultStartKey,
  onConfirm,
  onCancel,
}) => {
  const [stage, setStage] = useState<1 | 2>(1);
  const [hoursText, setHoursText] = useState('');
  const [hoursVal, setHoursVal] = useState(0);
  const [err1, setErr1] = useState('');
  const [err2, setErr2] = useState('');

  const validDefaultStart =
    defaultStartKey >= cycle.startKey && defaultStartKey <= cycle.endKey
      ? defaultStartKey
      : cycle.startKey;

  const [startKey, setStartKey] = useState(validDefaultStart);
  const [endKey, setEndKey] = useState('');
  const [focusField, setFocusField] = useState<'start' | 'end'>('end');

  const inputRef = useRef<HTMLInputElement | null>(null);

  const months = useMemo(() => {
    const out: { year: number; month: number }[] = [];
    let curY = cycle.start.getFullYear();
    let curM = cycle.start.getMonth();
    const endY = cycle.end.getFullYear();
    const endM = cycle.end.getMonth();
    while (curY < endY || (curY === endY && curM <= endM)) {
      out.push({ year: curY, month: curM });
      curM++;
      if (curM > 11) {
        curM = 0;
        curY++;
      }
    }
    return out;
  }, [cycle]);

  const [monthIdx, setMonthIdx] = useState(() => {
    const d = parseDateKey(validDefaultStart) || cycle.start;
    const idx = months.findIndex((m) => m.year === d.getFullYear() && m.month === d.getMonth());
    return idx >= 0 ? idx : 0;
  });

  useEffect(() => {
    if (stage === 1) {
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [stage]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const handleContinue = () => {
    const parsed = parseFloat(hoursText.trim());
    if (!isFinite(parsed) || parsed <= 0) {
      setErr1('Please enter valid Annual Leave hours greater than 0.');
      inputRef.current?.focus();
      return;
    }
    setErr1('');
    setHoursVal(Math.round(parsed * 100) / 100);
    setFocusField('end');
    setStage(2);
  };

  const handleDateTap = (key: string) => {
    setErr2('');
    if (focusField === 'start') {
      setStartKey(key);
      if (endKey && endKey < key) setEndKey('');
      setFocusField('end');
      return;
    }
    if (key < startKey) {
      setErr2('End Date cannot be before Start Date.');
      return;
    }
    setEndKey(key);
    const maybeErr = onConfirm(hoursVal, startKey, key);
    if (maybeErr) {
      setErr2(maybeErr);
      setEndKey('');
    }
  };

  const activeMonth = months[monthIdx] || months[0];
  const firstOfMonth = new Date(activeMonth.year, activeMonth.month, 1, 12, 0, 0, 0);
  const mondayOffset = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(activeMonth.year, activeMonth.month + 1, 0, 12, 0, 0, 0).getDate();

  const startDateObj = parseDateKey(startKey);
  const endDateObj = parseDateKey(endKey);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-[380px] rounded-xl border border-slate-200 border-t-[5px] border-t-[#00838f] bg-white p-5 shadow-2xl select-none text-center">
        <div className="mb-3">
          <div className="text-[16px] font-extrabold text-[#00838f]">🌴 Annual Leave</div>
          <div className="text-xs font-semibold text-slate-500 mt-0.5">{cycle.dateRangeLabel}</div>
        </div>

        {stage === 1 ? (
          <div>
            <label htmlFor="al-hours-input" className="block text-[13px] font-bold text-slate-800 mb-2">
              Enter Annual Leave Hours
            </label>
            <input
              ref={inputRef}
              id="al-hours-input"
              type="number"
              inputMode="decimal"
              step="0.25"
              min="0.25"
              placeholder="e.g. 40"
              value={hoursText}
              onChange={(e) => {
                setHoursText(e.target.value);
                setErr1('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleContinue();
                }
              }}
              className="w-full rounded-lg border-2 border-slate-300 bg-slate-50 px-3 py-2.5 text-center font-num text-xl font-bold text-slate-900 outline-none focus:border-[#00838f] focus:bg-white transition-colors"
            />
            <div className="min-h-[18px] text-[11px] font-semibold text-[#d93025] mt-1.5">{err1}</div>
            <button
              type="button"
              onClick={handleContinue}
              className="mt-2 w-full rounded-lg bg-[#00838f] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#006f79] transition-colors cursor-pointer"
            >
              Continue
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="mt-3 text-xs font-medium text-slate-500 underline hover:text-slate-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-center gap-2 mb-3">
              <button
                type="button"
                onClick={() => setFocusField('start')}
                className="flex-1 rounded-lg border-2 px-2 py-1.5 text-center transition-colors cursor-pointer"
                style={{
                  borderColor: focusField === 'start' ? '#00838f' : '#dadce0',
                  backgroundColor: focusField === 'start' ? '#e0f7fa' : '#ffffff',
                }}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Start Date
                </div>
                <div className="text-[13px] font-bold text-slate-900 mt-0.5 truncate">
                  {startDateObj ? formatShortWeekdayDate(startDateObj) : 'Select date'}
                </div>
              </button>
              <span className="text-slate-400 font-bold" aria-hidden="true">
                →
              </span>
              <button
                type="button"
                onClick={() => setFocusField('end')}
                className="flex-1 rounded-lg border-2 px-2 py-1.5 text-center transition-colors cursor-pointer"
                style={{
                  borderColor: focusField === 'end' ? '#00838f' : '#dadce0',
                  backgroundColor: focusField === 'end' ? '#e0f7fa' : '#ffffff',
                }}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  End Date
                </div>
                <div className="text-[13px] font-bold text-slate-900 mt-0.5 truncate">
                  {endDateObj ? formatShortWeekdayDate(endDateObj) : 'Select date'}
                </div>
              </button>
            </div>

            <div className="text-xs font-bold text-slate-700 mb-2">
              {focusField === 'start' ? '1. Select Start Date' : '2. Select End Date'}
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <div className="flex items-center justify-between mb-2">
                <button
                  type="button"
                  disabled={monthIdx <= 0}
                  onClick={() => setMonthIdx((i) => Math.max(0, i - 1))}
                  className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white text-sm font-bold text-slate-700 disabled:opacity-35 cursor-pointer"
                >
                  ‹
                </button>
                <div className="text-[13px] font-bold text-slate-900">
                  {getMonthLabel(activeMonth.year, activeMonth.month)}
                </div>
                <button
                  type="button"
                  disabled={monthIdx >= months.length - 1}
                  onClick={() => setMonthIdx((i) => Math.min(months.length - 1, i + 1))}
                  className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white text-sm font-bold text-slate-700 disabled:opacity-35 cursor-pointer"
                >
                  ›
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1 mb-1">
                {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
                  <div key={d} className="text-[10px] font-bold text-slate-500 py-0.5">
                    {d}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: mondayOffset }).map((_, i) => (
                  <div key={`blank-${i}`} className="h-8" />
                ))}
                {Array.from({ length: daysInMonth }).map((_, idx) => {
                  const day = idx + 1;
                  const key = makeDateKey(new Date(activeMonth.year, activeMonth.month, day, 12, 0, 0, 0));
                  const inCycle = key >= cycle.startKey && key <= cycle.endKey;
                  const disabledForEnd = focusField === 'end' && key < startKey;
                  const disabled = !inCycle || disabledForEnd;
                  const isEdge = key === startKey || (!!endKey && key === endKey);
                  const isInRange = !!endKey && key > startKey && key < endKey;

                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleDateTap(key)}
                      className={`h-8 rounded-md text-xs font-semibold transition-colors ${
                        disabled
                          ? 'bg-slate-200/70 text-slate-400 cursor-not-allowed'
                          : isEdge
                            ? 'bg-[#00838f] text-white font-extrabold cursor-pointer'
                            : isInRange
                              ? 'bg-[#e0f7fa] text-[#00838f] font-bold cursor-pointer'
                              : 'bg-white text-slate-800 hover:bg-[#e0f7fa] hover:text-[#00838f] border border-transparent hover:border-[#00838f] cursor-pointer'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-center gap-2 text-xs font-bold text-[#00838f]">
              <span>Hours: {hoursVal} hrs</span>
              <button
                type="button"
                onClick={() => setStage(1)}
                className="text-[11px] font-semibold text-slate-500 underline hover:text-slate-800 cursor-pointer"
              >
                Edit Hours
              </button>
            </div>
            <div className="min-h-[18px] text-[11px] font-semibold text-[#d93025] mt-1">{err2}</div>
            <button
              type="button"
              onClick={onCancel}
              className="mt-1 text-xs font-medium text-slate-500 underline hover:text-slate-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
