import React, { useEffect, useMemo, useState } from 'react';
import { TimePickerModalRequest } from '../types/payroll';
import { colorsForShift, isNightShift } from '../utils/payrollEngine';

interface TimePickerModalProps {
  request: TimePickerModalRequest;
  onConfirm: (startTime24: string, endTime24: string) => void;
  onCancel: () => void;
}

type ClockStage = 'start_hour' | 'start_min' | 'end_hour' | 'end_min';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseInitial24(time24: string | undefined, fallbackH: number, fallbackM: number, fallbackAp: 'AM' | 'PM') {
  if (!time24) return { h: fallbackH, m: fallbackM, ap: fallbackAp };
  const parts = time24.split(':');
  if (parts.length !== 2) return { h: fallbackH, m: fallbackM, ap: fallbackAp };
  const h24 = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h24) || isNaN(m)) return { h: fallbackH, m: fallbackM, ap: fallbackAp };
  const ap: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { h: h12, m: Math.round(m / 5) * 5 % 60, ap };
}

function toMinutes24(h: number, m: number, ap: 'AM' | 'PM'): number {
  let h24 = h % 12;
  if (ap === 'PM') h24 += 12;
  return h24 * 60 + m;
}

function toTime24(h: number, m: number, ap: 'AM' | 'PM'): string {
  let h24 = h % 12;
  if (ap === 'PM') h24 += 12;
  return `${pad2(h24)}:${pad2(m)}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export const TimePickerModal: React.FC<TimePickerModalProps> = ({
  request,
  onConfirm,
  onCancel,
}) => {
  const night = isNightShift(request.shift);
  const theme = colorsForShift(request.shift);
  const accent = theme.accentHex;
  const accentSoft = hexToRgba(accent, 0.14);
  const accentTrans = hexToRgba(accent, 0.24);

  const initStart = useMemo(
    () => parseInitial24(request.initialStart24, night ? 9 : 7, 0, night ? 'PM' : 'AM'),
    [request.initialStart24, night]
  );
  const initEnd = useMemo(
    () => parseInitial24(request.initialEnd24, 7, 0, night ? 'AM' : 'PM'),
    [request.initialEnd24, night]
  );

  const [stage, setStage] = useState<ClockStage>('start_hour');
  const [startHour, setStartHour] = useState(initStart.h);
  const [startMin, setStartMin] = useState(initStart.m);
  const [startAmPm, setStartAmPm] = useState<'AM' | 'PM'>(initStart.ap);
  const [endHour, setEndHour] = useState(initEnd.h);
  const [endMin, setEndMin] = useState(initEnd.m);
  const [endAmPm, setEndAmPm] = useState<'AM' | 'PM'>(initEnd.ap);
  const [error, setError] = useState('');

  const sMin = toMinutes24(startHour, startMin, startAmPm);
  const rawEMin = toMinutes24(endHour, endMin, endAmPm);
  const effectiveEMin = night && rawEMin <= sMin ? rawEMin + 24 * 60 : rawEMin;
  const isValid = effectiveEMin > sMin;

  const durationLabel = useMemo(() => {
    if (!isValid) return '';
    const diff = effectiveEMin - sMin;
    const hrs = Math.floor(diff / 60);
    const mins = diff % 60;
    let str = `${hrs} ${hrs === 1 ? 'hour' : 'hours'}`;
    if (mins > 0) str += `, ${mins} mins`;
    if (night && effectiveEMin >= 24 * 60) str += ' (ends next morning)';
    return `Shift: ${str}`;
  }, [effectiveEMin, isValid, night, sMin]);

  const handleSubmit = (
    sh = startHour,
    sm = startMin,
    sap = startAmPm,
    eh = endHour,
    em = endMin,
    eap = endAmPm
  ) => {
    const sm24 = toMinutes24(sh, sm, sap);
    const em24 = toMinutes24(eh, em, eap);
    if (em24 === sm24 || (!night && em24 < sm24)) {
      setError('End time must be after start time on the same day.');
      return;
    }
    setError('');
    onConfirm(toTime24(sh, sm, sap), toTime24(eh, em, eap));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
      if (e.key === 'Enter') handleSubmit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const isStartStage = stage === 'start_hour' || stage === 'start_min';
  const isHourStage = stage === 'start_hour' || stage === 'end_hour';
  const activeAmPm = isStartStage ? startAmPm : endAmPm;
  const currentVal =
    stage === 'start_hour'
      ? startHour
      : stage === 'start_min'
        ? startMin
        : stage === 'end_hour'
          ? endHour
          : endMin;

  const promptText =
    stage === 'start_hour'
      ? '1. Select Start Hour'
      : stage === 'start_min'
        ? '2. Select Start Minute'
        : stage === 'end_hour'
          ? '3. Select End Hour'
          : '4. Select End Minute';

  const clockSize = 224;
  const center = clockSize / 2;
  const radius = 86;
  const handAngle = isHourStage ? currentVal * 30 : (currentVal / 60) * 360;

  const numbers = isHourStage
    ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
    : [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

  const handleNumberPick = (val: number) => {
    setError('');
    if (stage === 'start_hour') {
      setStartHour(val);
      setStage('start_min');
    } else if (stage === 'start_min') {
      setStartMin(val);
      setStage('end_hour');
    } else if (stage === 'end_hour') {
      setEndHour(val);
      setStage('end_min');
    } else {
      setEndMin(val);
      handleSubmit(startHour, startMin, startAmPm, endHour, val, endAmPm);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className="w-full max-w-[390px] rounded-xl border border-slate-200 bg-[#f8f9fa] p-5 shadow-2xl select-none"
        style={{ borderTopWidth: '5px', borderTopColor: accent }}
      >
        <div className="text-center mb-3">
          <div className="text-[16px] font-extrabold tracking-tight" style={{ color: accent }}>
            {request.shift}
          </div>
          <div className="text-xs font-medium text-slate-500 mt-0.5">{request.dateLabel}</div>
        </div>

        {/* Start & End Cards */}
        <div className="flex items-center justify-center gap-2.5 mb-3">
          <button
            type="button"
            onClick={() => setStage(stage === 'start_hour' ? 'start_min' : 'start_hour')}
            className="flex-1 rounded-lg border-2 px-3 py-2 text-center transition-colors cursor-pointer"
            style={{
              borderColor: isStartStage ? accent : '#dadce0',
              backgroundColor: isStartStage ? accentSoft : '#ffffff',
            }}
          >
            <div
              className="text-[10px] font-bold uppercase tracking-wider"
              style={{ color: isStartStage ? accent : '#5f6368' }}
            >
              Start Time
            </div>
            <div
              className="font-num text-[17px] font-bold mt-0.5"
              style={{ color: isStartStage ? accent : '#202124' }}
            >
              {pad2(startHour)}:{pad2(startMin)} {startAmPm}
            </div>
          </button>

          <span className="text-slate-400 font-bold text-base" aria-hidden="true">
            →
          </span>

          <button
            type="button"
            onClick={() => {
              if (isStartStage) setStage('end_hour');
              else if (stage === 'end_hour') setStage('end_min');
              else handleSubmit();
            }}
            className="flex-1 rounded-lg border-2 px-3 py-2 text-center transition-colors cursor-pointer"
            style={{
              borderColor: !isStartStage ? accent : '#dadce0',
              backgroundColor: !isStartStage ? accentSoft : '#ffffff',
            }}
          >
            <div
              className="text-[10px] font-bold uppercase tracking-wider"
              style={{ color: !isStartStage ? accent : '#5f6368' }}
            >
              End Time
            </div>
            <div
              className="font-num text-[17px] font-bold mt-0.5"
              style={{ color: !isStartStage ? accent : '#202124' }}
            >
              {pad2(endHour)}:{pad2(endMin)} {endAmPm}
            </div>
          </button>
        </div>

        {/* Step Prompt + AM/PM Toggle */}
        <div className="flex items-center justify-between gap-2 px-1 mb-3">
          <div className="text-[13px] font-semibold text-slate-700">{promptText}</div>
          <div className="flex items-center gap-1 rounded-full bg-[#e8eaed] p-0.5">
            {(['AM', 'PM'] as const).map((ap) => {
              const active = activeAmPm === ap;
              return (
                <button
                  key={ap}
                  type="button"
                  onClick={() => {
                    if (isStartStage) setStartAmPm(ap);
                    else setEndAmPm(ap);
                    setError('');
                  }}
                  className="min-w-[52px] rounded-full px-3.5 py-1.5 text-sm font-extrabold transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? accent : 'transparent',
                    color: active ? '#ffffff' : '#5f6368',
                  }}
                >
                  {ap}
                </button>
              );
            })}
          </div>
        </div>

        {/* Analog Clock Face */}
        <div
          className="relative mx-auto rounded-full bg-white shadow-[0_2px_10px_rgba(0,0,0,0.08),inset_0_0_0_1px_#e2e5e9]"
          style={{ width: clockSize, height: clockSize }}
        >
          <div
            className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full z-10"
            style={{ backgroundColor: accent }}
          />
          <div
            className="absolute bottom-1/2 left-1/2 w-[2px] origin-bottom transition-transform duration-200 ease-out z-[2]"
            style={{
              height: 78,
              backgroundColor: accent,
              transform: `translateX(-50%) rotate(${handAngle}deg)`,
            }}
          >
            <div
              className="absolute -top-4 -left-[15px] h-8 w-8 rounded-full"
              style={{ backgroundColor: accentTrans }}
            />
          </div>

          {numbers.map((num, idx) => {
            const angle = ((isHourStage ? num : idx) * 30 - 90) * (Math.PI / 180);
            const x = center + radius * Math.cos(angle);
            const y = center + radius * Math.sin(angle);
            const selected = num === currentVal;
            return (
              <button
                key={num}
                type="button"
                onClick={() => handleNumberPick(num)}
                className="absolute -ml-4 -mt-4 flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-semibold transition-colors z-[4] cursor-pointer"
                style={{
                  left: x,
                  top: y,
                  backgroundColor: selected ? accent : 'transparent',
                  color: selected ? '#ffffff' : '#3c4043',
                }}
              >
                {isHourStage ? num : pad2(num)}
              </button>
            );
          })}
        </div>

        {/* Footer & Actions */}
        <div className="mt-4 text-center">
          <div className="min-h-[18px] text-xs font-bold" style={{ color: accent }}>
            {durationLabel}
          </div>
          {(error || !isValid) && (
            <div className="min-h-[16px] text-[11px] font-semibold text-[#d93025] mt-0.5">
              {error || 'End time must be after start time on the same day.'}
            </div>
          )}

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!isValid}
              onClick={() => handleSubmit()}
              className="flex-1 rounded-lg px-4 py-2 text-xs font-bold text-white transition-opacity disabled:opacity-45 cursor-pointer"
              style={{ backgroundColor: accent }}
            >
              Save Shift Time
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
