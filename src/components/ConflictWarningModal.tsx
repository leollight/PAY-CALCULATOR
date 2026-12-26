import React, { useEffect } from 'react';
import { OverlapConflictPayload } from '../types/payroll';
import { colorsForShift } from '../utils/payrollEngine';

interface ConflictWarningModalProps {
  conflict: OverlapConflictPayload;
  onChangeTime: () => void;
  onOverwrite: () => void;
  onCancel: () => void;
}

export const ConflictWarningModal: React.FC<ConflictWarningModalProps> = ({
  conflict,
  onChangeTime,
  onOverwrite,
  onCancel,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const isLimit = conflict.mode === 'limit';
  const isLeaveBooked = conflict.mode === 'leaveBooked';
  const isNight = conflict.mode === 'night';
  const isNormal = conflict.mode === 'normal';

  const confTheme = conflict.conflicting ? colorsForShift(conflict.conflicting.shift) : null;
  const propTheme = conflict.proposed ? colorsForShift(conflict.proposed.shift) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className="w-full max-w-[340px] rounded-xl border border-slate-200 bg-white p-4 shadow-2xl text-center"
        style={{
          borderTopWidth: '5px',
          borderTopColor: isLimit ? '#e37400' : '#d93025',
        }}
      >
        <div className="text-2xl leading-none mb-1.5">
          {isLeaveBooked ? '🌴' : isLimit ? '⛔' : '⚠️'}
        </div>
        <div
          className="text-[14px] font-extrabold uppercase tracking-tight mb-3"
          style={{ color: isLimit ? '#e37400' : '#d93025' }}
        >
          {conflict.title}
        </div>

        {conflict.conflicting && confTheme && (
          <div
            className="rounded-lg px-3 py-2 mb-2 text-center"
            style={{ backgroundColor: confTheme.background, color: confTheme.font }}
          >
            <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-85">
              Conflicting Shift
            </div>
            <div className="text-[13px] font-bold mt-0.5">
              {conflict.conflicting.shift}
              {!isNight && conflict.conflicting.dateLabel ? ` → ${conflict.conflicting.dateLabel}` : ''}
            </div>
            {!isNight && conflict.conflicting.time && (
              <div className="font-num text-xs font-extrabold uppercase mt-0.5">
                {conflict.conflicting.time}
              </div>
            )}
          </div>
        )}

        {conflict.proposed && propTheme && (
          <div
            className="rounded-lg px-3 py-2 mb-2 text-center"
            style={{ backgroundColor: propTheme.background, color: propTheme.font }}
          >
            <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-85">
              Selected Shift
            </div>
            <div className="text-[13px] font-bold mt-0.5">
              {conflict.proposed.shift}
              {!isNight && conflict.proposed.dateLabel ? ` → ${conflict.proposed.dateLabel}` : ''}
            </div>
            {!isNight && conflict.proposed.time && (
              <div className="font-num text-xs font-extrabold uppercase mt-0.5">
                {conflict.proposed.time}
              </div>
            )}
          </div>
        )}

        <p className="text-xs font-medium text-slate-700 leading-relaxed my-2.5">{conflict.message}</p>

        <div className="flex flex-col gap-2 mt-3">
          {isLimit ? (
            <button
              type="button"
              onClick={onCancel}
              className="w-full rounded-lg bg-[#e37400] px-4 py-2 text-xs font-bold text-white hover:opacity-90 transition-opacity cursor-pointer"
            >
              OK
            </button>
          ) : (
            <>
              {isNormal && (
                <button
                  type="button"
                  onClick={onChangeTime}
                  className="w-full rounded-lg px-4 py-2 text-xs font-bold transition-opacity hover:opacity-90 cursor-pointer"
                  style={{
                    backgroundColor: propTheme?.background || '#5f6368',
                    color: propTheme?.font || '#ffffff',
                  }}
                >
                  Change Shift Time
                </button>
              )}
              {(isNight || conflict.mode === 'leaveSelected') && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="w-full rounded-lg px-4 py-2 text-xs font-bold transition-opacity hover:opacity-90 cursor-pointer"
                  style={{
                    backgroundColor: propTheme?.background || '#5f6368',
                    color: propTheme?.font || '#ffffff',
                  }}
                >
                  Change Shift
                </button>
              )}
              <button
                type="button"
                onClick={onOverwrite}
                className="w-full rounded-lg bg-[#d93025] px-4 py-2 text-xs font-bold text-white hover:bg-[#b92319] transition-colors cursor-pointer"
              >
                Overwrite Conflicting Shift
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
