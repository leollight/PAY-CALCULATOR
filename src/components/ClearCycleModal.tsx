import React, { useEffect } from 'react';
import { PaymentCycle } from '../types/payroll';

interface ClearCycleModalProps {
  cycle: PaymentCycle;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ClearCycleModal: React.FC<ClearCycleModalProps> = ({
  cycle,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-[380px] rounded-xl border border-slate-200 border-t-[5px] border-t-[#d93025] bg-white p-5 shadow-2xl">
        <h3 className="text-base font-extrabold text-slate-900">Clear Payment Cycle</h3>
        <p className="mt-2 text-xs leading-relaxed text-slate-600">
          Are you sure you want to clear all entered shift details for{' '}
          <span className="font-bold text-slate-900">{cycle.title}</span>?
        </p>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
          This clears all shift inputs across both Pay Calculator and Calendar for this cycle. Your
          rates, thresholds, formulas, and other cycles remain intact.
        </p>
        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-lg bg-[#d93025] px-4 py-2 text-xs font-bold text-white hover:bg-[#b92319] transition-colors cursor-pointer"
          >
            Clear Cycle Shifts
          </button>
        </div>
      </div>
    </div>
  );
};
