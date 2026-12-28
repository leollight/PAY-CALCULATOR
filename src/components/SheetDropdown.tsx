import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Calendar as CalendarIcon, Check, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { BLANK_LABEL, OFF, PaymentCycle } from '../types/payroll';
import {
  formatDayMonthLong,
  formatDayMonthShort,
  isInCycle,
  makeDateKey,
  middayDate,
  parseDateKey,
  sameCalendarDate,
} from '../utils/dateCycle';
import { colorsForShift } from '../utils/payrollEngine';

interface ShiftSelectCellProps {
  value: string;
  options: string[];
  placeholder?: string;
  disabled?: boolean;
  compact?: boolean;
  touchFriendly?: boolean;
  tall?: boolean;
  ariaLabel: string;
  title?: string;
  onChange: (value: string) => void;
}

export const ShiftSelectCell: React.FC<ShiftSelectCellProps> = React.memo(
  ({
    value,
    options,
    placeholder = '',
    disabled = false,
    compact = false,
    touchFriendly = false,
    tall = false,
    ariaLabel,
    title,
    onChange,
  }) => {
    const [open, setOpen] = useState(false);
    const [coords, setCoords] = useState<{ top: number; left: number; width: number; flipUp: boolean } | null>(null);
    const btnRef = useRef<HTMLButtonElement | null>(null);
    const menuRef = useRef<HTMLDivElement | null>(null);

    const theme = value ? colorsForShift(value) : null;
    const isLightText = theme?.font === '#ffffff' || theme?.font === '#ffe5a0';

    const updatePosition = () => {
      if (!btnRef.current) return;
      const rect = btnRef.current.getBoundingClientRect();
      const menuHeight = Math.min(options.length * 32 + 12, 290);
      const spaceBelow = window.innerHeight - rect.bottom;
      const flipUp = spaceBelow < menuHeight && rect.top > menuHeight;
      const desiredW = Math.max(rect.width, 168);
      const maxLeft = window.innerWidth - desiredW - 8;
      setCoords({
        top: flipUp ? rect.top - 4 : rect.bottom + 3,
        left: Math.max(8, Math.min(rect.left, maxLeft)),
        width: desiredW,
        flipUp,
      });
    };

    useLayoutEffect(() => {
      if (!open) return;
      updatePosition();
    }, [open]);

    useEffect(() => {
      if (!open) return;
      const onDown = (e: MouseEvent) => {
        const target = e.target as Node;
        if (btnRef.current?.contains(target) || menuRef.current?.contains(target)) return;
        setOpen(false);
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setOpen(false);
      };
      const onScrollOrResize = (e: Event) => {
        if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) return;
        setOpen(false);
      };
      window.addEventListener('mousedown', onDown);
      window.addEventListener('keydown', onKey);
      window.addEventListener('scroll', onScrollOrResize, true);
      window.addEventListener('resize', onScrollOrResize);
      return () => {
        window.removeEventListener('mousedown', onDown);
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('scroll', onScrollOrResize, true);
        window.removeEventListener('resize', onScrollOrResize);
      };
    }, [open]);

    const displayLabel = value || placeholder;
    const isMutedPlaceholder = !value && !!placeholder;

    return (
      <>
        <button
          ref={btnRef}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel}
          aria-expanded={open}
          title={title}
          onClick={() => {
            if (!disabled) setOpen((v) => !v);
          }}
          className={`group relative flex w-full items-center justify-between gap-1 px-2 text-left font-bold outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black disabled:cursor-not-allowed ${
            tall
              ? 'min-h-[86px] rounded-lg border border-black/15 text-[13px]'
              : touchFriendly
                ? 'min-h-[40px] rounded-lg border border-black/15 text-[12.5px]'
                : compact
                  ? 'h-[23px] px-1.5 text-[clamp(9.5px,0.72vw,11.5px)]'
                  : 'h-[25px] px-1.5 text-[clamp(10px,0.78vw,12px)]'
          } ${!disabled ? 'cursor-pointer hover:brightness-[0.94]' : ''}`}
          style={{
            backgroundColor: theme ? theme.background : 'transparent',
            color: isMutedPlaceholder ? '#64748b' : theme ? theme.font : '#0f172a',
          }}
        >
          <span className={`flex-1 truncate text-center ${isMutedPlaceholder ? 'font-medium opacity-75' : ''}`}>
            {displayLabel}
          </span>
          {!disabled && (
            <span
              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-sm transition-opacity ${
                open ? 'opacity-100' : value ? 'opacity-70 group-hover:opacity-100' : 'opacity-40 group-hover:opacity-90'
              }`}
              style={{
                backgroundColor: isLightText ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.07)',
              }}
            >
              <ChevronDown
                className={`h-3 w-3 transition-transform duration-100 ${open ? 'rotate-180' : ''}`}
                style={{ color: theme ? theme.font : '#334155' }}
              />
            </span>
          )}
        </button>

        {open &&
          coords &&
          createPortal(
            <div
              ref={menuRef}
              role="listbox"
              aria-label={ariaLabel}
              className="fixed z-[90] overflow-hidden rounded-lg border-2 border-black bg-white p-1 shadow-[0_12px_32px_rgba(15,23,42,0.28)]"
              style={{
                left: coords.left,
                top: coords.top,
                width: coords.width,
                transform: coords.flipUp ? 'translateY(-100%)' : undefined,
              }}
            >
              <div className="flex flex-col gap-0.5 max-h-[280px] overflow-y-auto">
                {options.map((opt) => {
                  const isBlank = opt === BLANK_LABEL;
                  const isOff = opt === OFF;
                  const optTheme = !isBlank && !isOff ? colorsForShift(opt) : null;
                  const selected = value === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        setOpen(false);
                        onChange(opt);
                      }}
                      className="relative flex w-full items-center justify-center rounded-md border px-2.5 py-1.5 text-center text-[12px] font-bold transition-transform active:scale-[0.99] cursor-pointer hover:brightness-95"
                      style={{
                        backgroundColor: optTheme
                          ? optTheme.background
                          : isBlank
                            ? '#f8fafc'
                            : '#ffffff',
                        color: optTheme ? optTheme.font : '#0f172a',
                        borderColor: selected
                          ? '#000000'
                          : optTheme
                            ? 'rgba(0,0,0,0.18)'
                            : '#cbd5e1',
                      }}
                    >
                      <span className="truncate text-center">
                        {isBlank ? '➖ Clear Shift' : opt}
                      </span>
                      {selected && <Check className="absolute right-2 h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>,
            document.body
          )}
      </>
    );
  }
);

ShiftSelectCell.displayName = 'ShiftSelectCell';

const CAL_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const CAL_WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

interface DateSelectCellProps {
  cycle: PaymentCycle;
  value: string;
  displayText?: string;
  placeholder?: string;
  isToday?: boolean;
  disabled?: boolean;
  touchFriendly?: boolean;
  ariaLabel: string;
  title?: string;
  onSelectDate: (dateKey: string) => string | null;
}

export const DateSelectCell: React.FC<DateSelectCellProps> = React.memo(
  ({
    cycle,
    value,
    displayText,
    placeholder = '+ Date',
    isToday = false,
    disabled = false,
    touchFriendly = false,
    ariaLabel,
    title,
    onSelectDate,
  }) => {
    const [open, setOpen] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [coords, setCoords] = useState<{ top: number; left: number; flipUp: boolean } | null>(null);
    const btnRef = useRef<HTMLButtonElement | null>(null);
    const menuRef = useRef<HTMLDivElement | null>(null);

    const initialFocus = useMemo(() => {
      const parsed = value ? parseDateKey(value) : null;
      if (parsed) return { year: parsed.getFullYear(), month: parsed.getMonth() };
      return { year: cycle.start.getFullYear(), month: cycle.start.getMonth() };
    }, [value, cycle.start]);

    const [viewYear, setViewYear] = useState(initialFocus.year);
    const [viewMonth, setViewMonth] = useState(initialFocus.month);

    const today = useMemo(() => middayDate(new Date()), []);

    const handleToggleOpen = () => {
      if (open) {
        setOpen(false);
        return;
      }
      setViewYear(initialFocus.year);
      setViewMonth(initialFocus.month);
      setErrorMsg(
        disabled
          ? `ERR_CYCLE_LOCKED: Unlock ${cycle.shortTitle} to select or move dates.`
          : null
      );
      setOpen(true);
    };

    useLayoutEffect(() => {
      if (!open || !btnRef.current) return;
      const rect = btnRef.current.getBoundingClientRect();
      const popupH = 330;
      const popupW = 286;
      const spaceBelow = window.innerHeight - rect.bottom;
      const flipUp = spaceBelow < popupH && rect.top > popupH;
      const maxLeft = window.innerWidth - popupW - 10;
      setCoords({
        top: flipUp ? Math.max(10, rect.top - 4) : Math.min(window.innerHeight - popupH - 10, rect.bottom + 4),
        left: Math.max(10, Math.min(rect.left, maxLeft)),
        flipUp,
      });
    }, [open]);

    useEffect(() => {
      if (!open) return;
      const onDown = (e: MouseEvent) => {
        const target = e.target as Node;
        if (btnRef.current?.contains(target) || menuRef.current?.contains(target)) return;
        setOpen(false);
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setOpen(false);
      };
      const onScrollOrResize = (e: Event) => {
        if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) return;
        setOpen(false);
      };
      window.addEventListener('mousedown', onDown);
      window.addEventListener('keydown', onKey);
      window.addEventListener('scroll', onScrollOrResize, true);
      window.addEventListener('resize', onScrollOrResize);
      return () => {
        window.removeEventListener('mousedown', onDown);
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('scroll', onScrollOrResize, true);
        window.removeEventListener('resize', onScrollOrResize);
      };
    }, [open]);

    const stepMonth = (delta: number) => {
      const next = new Date(viewYear, viewMonth + delta, 1, 12, 0, 0);
      setViewYear(next.getFullYear());
      setViewMonth(next.getMonth());
    };

    const calendarCells = useMemo(() => {
      const firstOfMonth = new Date(viewYear, viewMonth, 1, 12, 0, 0);
      const mondayOffset = (firstOfMonth.getDay() + 6) % 7;
      const gridStart = new Date(viewYear, viewMonth, 1 - mondayOffset, 12, 0, 0);
      const days: { date: Date; key: string; inMonth: boolean; inCycle: boolean; isTodayCell: boolean }[] = [];
      for (let i = 0; i < 42; i++) {
        const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i, 12, 0, 0);
        days.push({
          date: d,
          key: makeDateKey(d),
          inMonth: d.getMonth() === viewMonth,
          inCycle: isInCycle(d, cycle),
          isTodayCell: sameCalendarDate(d, today),
        });
      }
      return days;
    }, [viewYear, viewMonth, cycle, today]);

    const handlePickDay = (date: Date, dateKey: string, withinCycle: boolean) => {
      if (disabled) {
        setErrorMsg(`ERR_CYCLE_LOCKED: Unlock ${cycle.shortTitle} to edit dates.`);
        return;
      }
      if (!withinCycle) {
        setErrorMsg(
          `ERR_OUT_OF_CYCLE: ${formatDayMonthShort(date)} is outside ${cycle.dateRangeLabel}.`
        );
        return;
      }
      const err = onSelectDate(dateKey);
      if (err) {
        setErrorMsg(err);
        return;
      }
      setErrorMsg(null);
      setOpen(false);
    };

    const labelText = useMemo(() => {
      if (displayText) return displayText;
      if (value) {
        const parsed = parseDateKey(value);
        return parsed ? formatDayMonthLong(parsed) : value;
      }
      return placeholder;
    }, [displayText, value, placeholder]);

    const hasValue = !!value || !!displayText;

    return (
      <>
        <button
          ref={btnRef}
          type="button"
          aria-label={ariaLabel}
          aria-expanded={open}
          title={title}
          onClick={handleToggleOpen}
          className={`group flex w-full items-center justify-between gap-1 font-bold outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black cursor-pointer ${
            touchFriendly
              ? 'min-h-[40px] rounded-lg px-2 text-[12px]'
              : 'h-[25px] px-1.5 text-[clamp(10px,0.76vw,11.5px)]'
          } ${
            isToday
              ? 'text-white hover:brightness-95'
              : hasValue
                ? 'text-black hover:brightness-95'
                : 'text-slate-500 hover:bg-[#b7e1cd]/55'
          }`}
        >
          <span className={`flex-1 truncate text-center ${!hasValue ? 'font-semibold text-slate-500' : ''}`}>
            {labelText}
          </span>
          <CalendarIcon
            className={`h-3 w-3 shrink-0 transition-opacity ${
              isToday
                ? 'text-white opacity-85'
                : open
                  ? 'text-[#0a53a8] opacity-100'
                  : hasValue
                    ? 'text-slate-700 opacity-50 group-hover:opacity-100'
                    : 'text-slate-600 opacity-45 group-hover:opacity-100'
            }`}
          />
        </button>

        {open &&
          coords &&
          createPortal(
            <div
              ref={menuRef}
              role="dialog"
              aria-label={ariaLabel}
              className="fixed z-[95] w-[286px] overflow-hidden rounded-xl border-[2.5px] border-black bg-white shadow-[0_16px_40px_rgba(15,23,42,0.34)] select-none"
              style={{
                left: coords.left,
                top: coords.top,
                transform: coords.flipUp ? 'translateY(-100%)' : undefined,
              }}
            >
              {/* Calendar Top Header */}
              <div className="sheet-header-blue flex items-center justify-between border-b-2 border-black px-2.5 py-2 text-white">
                <button
                  type="button"
                  onClick={() => stepMonth(-1)}
                  className="flex h-6 w-6 items-center justify-center rounded border border-white/40 bg-black/15 hover:bg-white hover:text-black cursor-pointer"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <div className="flex flex-col items-center text-center">
                  <span className="text-[12.5px] font-extrabold leading-tight">
                    {CAL_MONTH_NAMES[viewMonth]} {viewYear}
                  </span>
                  <span className="text-[9.5px] font-bold text-blue-100 tracking-wide">
                    Cycle: {cycle.dateRangeLabel}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => stepMonth(1)}
                    className="flex h-6 w-6 items-center justify-center rounded border border-white/40 bg-black/15 hover:bg-white hover:text-black cursor-pointer"
                    aria-label="Next month"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="flex h-6 w-6 items-center justify-center rounded border border-white/40 bg-black/15 hover:bg-white hover:text-black cursor-pointer"
                    aria-label="Close calendar"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Quick Cycle Month Jump Tabs */}
              <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50 text-[10.5px] font-extrabold">
                {[cycle.start, cycle.end].map((anchor, i) => {
                  const active = viewYear === anchor.getFullYear() && viewMonth === anchor.getMonth();
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setViewYear(anchor.getFullYear());
                        setViewMonth(anchor.getMonth());
                      }}
                      className={`py-1 text-center cursor-pointer transition-colors ${
                        i === 0 ? 'border-r border-slate-200' : ''
                      } ${
                        active
                          ? 'bg-[#b7e1cd] text-black'
                          : 'text-slate-600 hover:bg-slate-200/70 hover:text-black'
                      }`}
                    >
                      {CAL_MONTH_NAMES[anchor.getMonth()].slice(0, 3)} {anchor.getFullYear()}
                    </button>
                  );
                })}
              </div>

              {/* Weekday Labels */}
              <div className="grid grid-cols-7 border-b border-slate-200 bg-white px-2 pt-1.5 pb-1">
                {CAL_WEEKDAYS.map((wd) => (
                  <div key={wd} className="text-center text-[10px] font-extrabold text-slate-500">
                    {wd}
                  </div>
                ))}
              </div>

              {/* 6-Week Calendar Grid */}
              <div className="grid grid-cols-7 gap-1 p-2 bg-white">
                {calendarCells.map((cell) => {
                  const isSelected = cell.key === value;
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      onClick={() => handlePickDay(cell.date, cell.key, cell.inCycle)}
                      className={`flex h-7 w-full items-center justify-center rounded-md border text-[11px] font-num font-extrabold transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-black bg-[#0a53a8] text-white shadow-sm'
                          : cell.isTodayCell && cell.inCycle
                            ? 'border-black bg-[#ff0000] text-white hover:brightness-95'
                            : cell.inCycle
                              ? 'border-[#7ec4a2] bg-[#e6f6ee] text-black hover:border-black hover:bg-[#b7e1cd]'
                              : cell.inMonth
                                ? 'border-transparent bg-slate-100 text-slate-400 hover:border-red-300 hover:bg-red-50 hover:text-red-600'
                                : 'border-transparent bg-white text-slate-300 hover:border-red-200 hover:bg-red-50 hover:text-red-500'
                      }`}
                      title={
                        cell.inCycle
                          ? formatDayMonthLong(cell.date)
                          : `Outside cycle (${cycle.dateRangeLabel})`
                      }
                    >
                      {cell.date.getDate()}
                    </button>
                  );
                })}
              </div>

              {/* Inline Error Code Banner */}
              {errorMsg && (
                <div
                  role="alert"
                  className="mx-2 mb-2 flex items-start gap-1.5 rounded-md border-2 border-[#cc0000] bg-red-50 px-2 py-1.5 text-left text-[10.5px] font-extrabold text-[#b91c1c]"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#cc0000]" />
                  <span className="leading-snug">{errorMsg}</span>
                </div>
              )}
            </div>,
            document.body
          )}
      </>
    );
  }
);

DateSelectCell.displayName = 'DateSelectCell';

