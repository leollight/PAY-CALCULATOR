import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  FileSpreadsheet,
  Loader2,
  Lock,
  Monitor,
  RefreshCw,
  RotateCcw,
  Settings as SettingsIcon,
  Smartphone,
  Table2,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { AnnualLeaveModal } from './components/AnnualLeaveModal';
import { CalendarSheet } from './components/CalendarSheet';
import { ClearCycleModal } from './components/ClearCycleModal';
import { ConflictWarningModal } from './components/ConflictWarningModal';
import { MobilePhoneApp } from './components/MobilePhoneApp';
import { PayCalculatorSheet } from './components/PayCalculatorSheet';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { SettingsSheet } from './components/SettingsSheet';
import { TimePickerModal } from './components/TimePickerModal';
import { usePayrollStore } from './hooks/usePayrollStore';
import {
  ActiveSheetTab,
  ANNUAL_LEAVE,
  AnnualLeaveModalRequest,
  CalculatorRow,
  OverlapConflictPayload,
  ShiftType,
  SLEEP_IN,
  TimePickerModalRequest,
  TRAINING,
  WAKING_NIGHT,
} from './types/payroll';
import { formatShortWeekdayDate, parseDateKey } from './utils/dateCycle';
import {
  extractTimeRanges,
  parseAnyTimeMinutes,
} from './utils/payrollEngine';

function minsTo24(m: number): string {
  const norm = ((m % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const mm = norm % 60;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function extractInitial24Pair(
  shift: ShiftType,
  note: string
): { start24: string; end24: string } {
  const ranges = extractTimeRanges(note);
  if (ranges.length > 0) {
    const parts = ranges[0].split(/\s*[-–—]\s*/);
    if (parts.length >= 2) {
      const s = parseAnyTimeMinutes(parts[0]);
      const e = parseAnyTimeMinutes(parts[1]);
      if (s !== null && e !== null) {
        return { start24: minsTo24(s), end24: minsTo24(e) };
      }
    }
  }
  if (shift === SLEEP_IN) return { start24: '22:00', end24: '07:00' };
  if (shift === WAKING_NIGHT) return { start24: '21:00', end24: '07:00' };
  if (shift === TRAINING) return { start24: '10:00', end24: '12:00' };
  return { start24: '07:00', end24: '19:00' };
}

function formatLabelForKey(dateKey: string): string {
  const dt = parseDateKey(dateKey);
  return dt ? formatShortWeekdayDate(dt) : dateKey;
}

export default function App() {
  const store = usePayrollStore();
  const [activeTab, setActiveTab] = useState<ActiveSheetTab>('calculator');
  const [showHiddenCols, setShowHiddenCols] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [timePickerReq, setTimePickerReq] = useState<TimePickerModalRequest | null>(null);
  const [alReq, setAlReq] = useState<AnnualLeaveModalRequest | null>(null);
  const [conflict, setConflict] = useState<OverlapConflictPayload | null>(null);
  const [showClearModal, setShowClearModal] = useState(false);

  // Detect real mobile viewport (< 768px) vs desktop Phone Preview switcher
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );
  const [isPhonePreview, setIsPhonePreview] = useState(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.sessionStorage.getItem('paycalc_view_mode');
      return saved ? saved === 'phone' : true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    setIsMobileViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const togglePhonePreview = useCallback((next: boolean) => {
    setIsPhonePreview(next);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem('paycalc_view_mode', next ? 'phone' : 'desktop');
      } catch {
        // Ignore restricted storage errors
      }
    }
  }, []);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sheetImportInputRef = useRef<HTMLInputElement | null>(null);

  const clearUnfinishedInputs = useCallback(() => {
    setTimePickerReq(null);
    setAlReq(null);
    setConflict(null);
    setRefreshNonce((n) => n + 1);
  }, []);

  const handleTabChange = useCallback(
    (tab: ActiveSheetTab) => {
      if (tab !== activeTab) {
        clearUnfinishedInputs();
        setActiveTab(tab);
      }
    },
    [activeTab, clearUnfinishedInputs]
  );

  const handleNavigateCycle = useCallback(
    (action: 'prev' | 'next' | 'current' | string) => {
      clearUnfinishedInputs();
      store.navigateCycle(action);
    },
    [clearUnfinishedInputs, store]
  );

  const handleRefresh = useCallback(() => {
    clearUnfinishedInputs();
    setIsRefreshing(true);
    store.refreshWorkbook();
    window.setTimeout(() => setIsRefreshing(false), 450);
  }, [clearUnfinishedInputs, store]);

  const handleShiftSelection = useCallback(
    (
      dateKey: string,
      shift: ShiftType,
      slot?: 1 | 2,
      mode: 'add' | 'edit' = 'add'
    ) => {
      const res = store.saveShift({ dateKey, shift, slot, mode });
      if (res.conflict) {
        setConflict(res.conflict);
        return;
      }
      if (res.openAnnualLeave) {
        setAlReq({ defaultStartKey: dateKey, allowOverwrite: false });
        return;
      }
      if (res.openTimePicker) {
        const defaults = extractInitial24Pair(shift, '');
        setTimePickerReq({
          dateKey,
          dateLabel: formatLabelForKey(dateKey),
          shift,
          slot,
          mode,
          initialStart24: defaults.start24,
          initialEnd24: defaults.end24,
          overwriteMode: 'none',
        });
      }
    },
    [store]
  );

  const handleClickCalculatorHours = useCallback(
    (row: CalculatorRow) => {
      if (store.isLocked) return;
      if (row.shift === ANNUAL_LEAVE) {
        setAlReq({ defaultStartKey: row.dateKey, allowOverwrite: true });
        return;
      }
      const pair = extractInitial24Pair(row.shift, row.note);
      setTimePickerReq({
        dateKey: row.dateKey,
        dateLabel: formatLabelForKey(row.dateKey),
        shift: row.shift,
        slot: row.slotIndex,
        mode: 'edit',
        initialStart24: pair.start24,
        initialEnd24: pair.end24,
        isEditingHours: true,
        overwriteMode: 'none',
      });
    },
    [store.isLocked]
  );

  const handleClickCalendarHours = useCallback(
    (dateKey: string, slot: 1 | 2, shift: ShiftType, note: string) => {
      if (store.isLocked) return;
      if (shift === ANNUAL_LEAVE) {
        setAlReq({ defaultStartKey: dateKey, allowOverwrite: true });
        return;
      }
      const pair = extractInitial24Pair(shift, note);
      setTimePickerReq({
        dateKey,
        dateLabel: formatLabelForKey(dateKey),
        shift,
        slot,
        mode: 'edit',
        initialStart24: pair.start24,
        initialEnd24: pair.end24,
        isEditingHours: true,
        overwriteMode: 'none',
      });
    },
    [store.isLocked]
  );

  const handleClearCalculatorRow = useCallback(
    (dateKey: string, slotIdx: 1 | 2) => {
      store.clearDateSlot(dateKey, slotIdx === 1 ? 's1' : 's2');
    },
    [store]
  );

  const handleCalendarShiftSelection = useCallback(
    (dateKey: string, shift: ShiftType, slot: 1 | 2) => {
      handleShiftSelection(dateKey, shift, slot, 'edit');
    },
    [handleShiftSelection]
  );

  const handleConfirmTimePicker = (startTime24: string, endTime24: string) => {
    if (!timePickerReq) return;
    const res = store.saveShift({
      dateKey: timePickerReq.dateKey,
      shift: timePickerReq.shift,
      slot: timePickerReq.slot,
      mode: timePickerReq.mode,
      startTime24,
      endTime24,
      isEditingHours: timePickerReq.isEditingHours,
      overwriteMode: timePickerReq.overwriteMode || 'none',
    });
    setTimePickerReq(null);
    if (res.conflict) {
      setConflict(res.conflict);
    }
  };

  const handleConfirmAnnualLeave = (
    hours: number,
    startKey: string,
    endKey: string
  ): string | null => {
    const res = store.saveAnnualLeave(hours, startKey, endKey, !!alReq?.allowOverwrite);
    if (!res.ok) return res.error || 'Could not save Annual Leave.';
    setAlReq(null);
    return null;
  };

  const handleConflictChangeTime = () => {
    if (!conflict?.pendingRequest) {
      setConflict(null);
      return;
    }
    const pr = conflict.pendingRequest;
    const defaults = extractInitial24Pair(pr.shift, '');
    setConflict(null);
    setTimePickerReq({
      dateKey: pr.dateKey,
      dateLabel: formatLabelForKey(pr.dateKey),
      shift: pr.shift,
      slot: pr.slot,
      mode: pr.mode || 'add',
      initialStart24: pr.startTime24 || defaults.start24,
      initialEnd24: pr.endTime24 || defaults.end24,
      isEditingHours: pr.isEditingHours,
      overwriteMode: 'none',
    });
  };

  const handleConflictOverwrite = () => {
    if (!conflict) return;
    const currentConflict = conflict;
    const pr = currentConflict.pendingRequest;
    setConflict(null);
    if (!pr) return;

    if (currentConflict.mode === 'leaveSelected') {
      setAlReq({ defaultStartKey: pr.dateKey, allowOverwrite: true });
      return;
    }

    const overwriteMode =
      currentConflict.mode === 'leaveBooked'
        ? 'leaveBooked'
        : currentConflict.mode === 'night'
          ? 'night'
          : 'overlap';

    const res = store.saveShift({ ...pr, overwriteMode });
    if (res.conflict) {
      setConflict(res.conflict);
      return;
    }
    if (res.openTimePicker) {
      const defaults = extractInitial24Pair(pr.shift, '');
      setTimePickerReq({
        dateKey: pr.dateKey,
        dateLabel: formatLabelForKey(pr.dateKey),
        shift: pr.shift,
        slot: pr.slot,
        mode: pr.mode || 'add',
        initialStart24: pr.startTime24 || defaults.start24,
        initialEnd24: pr.endTime24 || defaults.end24,
        isEditingHours: pr.isEditingHours,
        overwriteMode,
      });
    }
  };

  const tabs: { id: ActiveSheetTab; label: string; icon: React.ReactNode }[] = [
    { id: 'calculator', label: 'Pay Calculator', icon: <Table2 className="h-3.5 w-3.5" /> },
    { id: 'calendar', label: 'Calendar', icon: <CalendarIcon className="h-3.5 w-3.5" /> },
    { id: 'settings', label: 'Settings', icon: <SettingsIcon className="h-3.5 w-3.5" /> },
  ];

  const sharedFileInputsAndModals = (
    <>
      <input
        ref={sheetImportInputRef}
        type="file"
        accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,image/*,.png,.jpg,.jpeg,.webp"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            store.importSpreadsheetFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) store.importBackupJson(f);
          e.target.value = '';
        }}
      />

      {timePickerReq && (
        <TimePickerModal
          request={timePickerReq}
          onConfirm={handleConfirmTimePicker}
          onCancel={() => setTimePickerReq(null)}
        />
      )}

      {alReq && (
        <AnnualLeaveModal
          cycle={store.activeCycle}
          defaultStartKey={alReq.defaultStartKey}
          onConfirm={handleConfirmAnnualLeave}
          onCancel={() => setAlReq(null)}
        />
      )}

      {conflict && (
        <ConflictWarningModal
          conflict={conflict}
          onChangeTime={handleConflictChangeTime}
          onOverwrite={handleConflictOverwrite}
          onCancel={() => setConflict(null)}
        />
      )}

      {showClearModal && (
        <ClearCycleModal
          cycle={store.activeCycle}
          onConfirm={() => {
            store.clearCurrentCycle();
            setShowClearModal(false);
          }}
          onCancel={() => setShowClearModal(false)}
        />
      )}
    </>
  );

  const mobileAppElement = (previewMode: boolean) => (
    <MobilePhoneApp
      isPreview={previewMode}
      activeTab={activeTab}
      cycle={store.activeCycle}
      activeStore={store.activeStore}
      payroll={store.payroll}
      comparison={store.comparison}
      rates={store.activeRates}
      thresholds={store.activeThresholds}
      isLocked={store.isLocked}
      isImporting={store.isImporting}
      isRefreshing={isRefreshing}
      showHiddenCols={showHiddenCols}
      refreshNonce={refreshNonce}
      toast={store.toast}
      onDismissToast={store.dismissToast}
      onTabChange={handleTabChange}
      onNavigateCycle={handleNavigateCycle}
      onToggleLock={store.toggleCycleLock}
      onRefresh={handleRefresh}
      onToggleHiddenCols={() => setShowHiddenCols((v) => !v)}
      onTriggerImportSheet={() => sheetImportInputRef.current?.click()}
      onExportXlsx={store.exportCycleXlsx}
      onExportBackup={store.exportBackupJson}
      onTriggerRestoreBackup={() => fileInputRef.current?.click()}
      onOpenClearCycle={() => setShowClearModal(true)}
      onSelectShift={handleShiftSelection}
      onMoveShiftDate={store.moveShiftDate}
      onClickCalculatorHours={handleClickCalculatorHours}
      onClearCalculatorRow={handleClearCalculatorRow}
      onCalendarSelectShift={handleCalendarShiftSelection}
      onClickCalendarHours={handleClickCalendarHours}
      onClearDateSlot={store.clearDateSlot}
      onUpdateRates={store.updateCycleRates}
      onUpdateThresholds={store.updateCycleThresholds}
    />
  );

  // Real Mobile Screen (< 768px): Native full-screen phone experience (no device frame)
  if (isMobileViewport) {
    return (
      <>
        <OfflineIndicator />
        {mobileAppElement(false)}
        {sharedFileInputsAndModals}
      </>
    );
  }

  // Desktop Phone Preview Mode: Live interactive 390x844 phone viewport with 1-click return to Desktop View
  if (isPhonePreview) {
    return (
      <div className="min-h-screen w-full overflow-x-hidden flex flex-col bg-[#e2e8f0] text-slate-900">
        <OfflineIndicator />

        {/* Clean 3-Zone Top Bar */}
        <header className="sticky top-0 z-30 border-b-2 border-slate-300 bg-white">
          <div className="flex w-full items-center justify-between gap-6 px-4 py-2">
            <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded bg-[#00a933] border-2 border-black text-xs font-extrabold text-white">
                £
              </span>
              <span className="text-[15px] font-extrabold tracking-tight text-slate-950">
                Pay Calculator
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
              <Smartphone className="h-4 w-4 text-[#0a53a8]" />
              <span>Interactive Phone Preview · 390 × 844</span>
            </div>

            <div className="flex items-center shrink-0">
              <button
                type="button"
                onClick={() => togglePhonePreview(false)}
                className="inline-flex items-center gap-1.5 rounded-md border-2 border-[#0a53a8] bg-[#0a53a8] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-[#084287] whitespace-nowrap cursor-pointer"
              >
                <Monitor className="h-3.5 w-3.5" />
                <span>Desktop View</span>
              </button>
            </div>
          </div>
        </header>

        {/* Centered Live 390px Interactive Phone Frame */}
        <main className="flex flex-1 items-center justify-center p-4 sm:p-6">
          <div className="relative flex h-[min(844px,calc(100vh-88px))] w-[390px] max-w-full flex-col overflow-hidden rounded-[40px] border-[10px] border-slate-900 bg-[#f1f5f9] shadow-[0_24px_64px_rgba(15,23,42,0.28)]">
            {/* Subtle top speaker notch bar */}
            <div className="flex h-6 shrink-0 items-center justify-between bg-white px-6 pt-1 text-[10px] font-extrabold text-slate-900">
              <span>9:41</span>
              <div className="h-3.5 w-20 rounded-full bg-slate-900" aria-hidden="true" />
              <span>100%</span>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              {mobileAppElement(true)}
            </div>
          </div>
        </main>

        {sharedFileInputsAndModals}
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full overflow-x-hidden flex flex-col bg-[#e6ecf2] text-slate-900">
      <OfflineIndicator />

      {/* Clean 3-Zone Desktop Header Bar */}
      <header className="sticky top-0 z-30 border-b-2 border-slate-300 bg-white">
        <div className="flex w-full items-center justify-between gap-8 px-3 sm:px-4 py-2">
          {/* Zone 1: Single-line Brand Wordmark */}
          <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded bg-[#00a933] border-2 border-black text-xs font-extrabold text-white">
              £
            </span>
            <span className="text-[15px] font-extrabold tracking-tight text-slate-950">
              Pay Calculator
            </span>
          </div>

          {/* Zone 2: Clean Single-line Sheet Navigation */}
          <nav aria-label="Workbook sheets" className="flex items-center gap-6">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  className={`inline-flex items-center gap-1.5 border-b-2 py-1 text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'border-[#0a53a8] text-[#0a53a8]'
                      : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-950'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <PWAInstallButton />
          </div>
        </div>
      </header>

      {/* Workspace Action Toolbar (Cleanly Grouped & Uncrowded) */}
      <div className="w-full border-b-2 border-slate-300 bg-[#f4f7fa]">
        <div className="flex w-full flex-wrap items-center justify-between gap-y-2 gap-x-4 px-3 sm:px-4 py-2">
          {/* Left Zone: Cycle Navigation & View Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Group 1: Cycle Navigation */}
            <div className="inline-flex items-center rounded-md border-2 border-slate-400 bg-white overflow-hidden shadow-xs">
              <button
                type="button"
                onClick={() => handleNavigateCycle('prev')}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-extrabold text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                title="Previous payment cycle"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                onClick={() => handleNavigateCycle('current')}
                className="inline-flex items-center gap-1 border-x border-slate-300 px-2.5 py-1 text-xs font-extrabold text-[#0a53a8] hover:bg-blue-50 whitespace-nowrap shrink-0 cursor-pointer"
                title="Jump to current payment cycle"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Current Cycle</span>
              </button>
              <button
                type="button"
                onClick={() => handleNavigateCycle('next')}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-extrabold text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                title="Next payment cycle"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Group 2: Cycle State & Refresh */}
            <div className="inline-flex items-center rounded-md border-2 border-slate-400 bg-white overflow-hidden shadow-xs">
              <button
                type="button"
                onClick={store.toggleCycleLock}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer ${
                  store.isLocked
                    ? 'bg-amber-50 text-amber-950 hover:bg-amber-100'
                    : 'bg-white text-slate-800 hover:bg-slate-100'
                }`}
                title={
                  store.isLocked
                    ? 'Unlock this cycle to allow editing'
                    : 'Lock this cycle as read-only'
                }
              >
                {store.isLocked ? (
                  <>
                    <Lock className="h-3.5 w-3.5 text-amber-700" />
                    <span>Locked</span>
                  </>
                ) : (
                  <>
                    <Unlock className="h-3.5 w-3.5 text-[#158466]" />
                    <span>Unlocked</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleRefresh}
                className="inline-flex items-center gap-1.5 border-l border-slate-300 bg-white px-2.5 py-1 text-xs font-extrabold text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                title="Refresh sheet and clear any incomplete inputs"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-[#0a53a8] ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {activeTab === 'calculator' && (
              <button
                type="button"
                onClick={() => setShowHiddenCols((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-md border-2 px-2.5 py-1 text-xs font-extrabold whitespace-nowrap shrink-0 shadow-xs cursor-pointer ${
                  showHiddenCols
                    ? 'border-[#0a53a8] bg-[#0a53a8] text-white'
                    : 'border-slate-400 bg-white text-slate-800 hover:bg-slate-100'
                }`}
                title="Show or hide Pension Amount (G), Pension Relief (H), and Employer Contribution (J)"
              >
                <Columns3 className="h-3.5 w-3.5" />
                <span>{showHiddenCols ? 'Hide G, H, J' : 'Show G, H, J'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => togglePhonePreview(true)}
              className="inline-flex items-center gap-1.5 rounded-md border-2 border-slate-400 bg-white px-2.5 py-1 text-xs font-extrabold text-slate-800 hover:border-[#0a53a8] hover:text-[#0a53a8] whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
              title="Preview the touch-friendly Phone version"
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>Phone Preview</span>
            </button>
          </div>

          {/* Right Zone: Sheet Import/Export + Workbook Backup/Restore/Clear */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Group 3: Sheet Import (↓) & Export */}
            <div className="inline-flex items-center rounded-md border-2 border-[#0a53a8] bg-white overflow-hidden shadow-xs">
              <button
                type="button"
                disabled={store.isImporting}
                onClick={() => sheetImportInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 bg-white px-3 py-1 text-xs font-extrabold text-[#0a53a8] hover:bg-blue-50 disabled:opacity-60 disabled:cursor-wait whitespace-nowrap shrink-0 cursor-pointer"
                title="Import one or more spreadsheets (.xlsx, .csv) or schedule screenshots (.png, .jpg) and arrange them into their payment cycles"
              >
                {store.isImporting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>{store.isImporting ? 'Importing...' : 'Import Sheet'}</span>
              </button>

              <button
                type="button"
                onClick={store.exportCycleXlsx}
                className="inline-flex items-center gap-1.5 border-l-2 border-[#0a53a8] bg-[#158466] px-3 py-1 text-xs font-extrabold text-white hover:bg-[#116d54] whitespace-nowrap shrink-0 cursor-pointer"
                title="Export complete styled 3-sheet spreadsheet (.xlsx) for Excel & Google Sheets"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Export .xlsx</span>
              </button>
            </div>

            {/* Group 4: Local Workbook Backup (↑), Restore (↺), & Clear Cycle */}
            <div className="inline-flex items-center rounded-md border-2 border-slate-400 bg-white overflow-hidden shadow-xs">
              <button
                type="button"
                onClick={store.exportBackupJson}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-extrabold text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                title="Save complete workbook JSON backup to your Windows PC"
              >
                <Upload className="h-3.5 w-3.5 text-[#0a53a8]" />
                <span>Backup</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 border-x border-slate-300 px-2.5 py-1 text-xs font-extrabold text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                title="Restore workbook from a local JSON backup file"
              >
                <RotateCcw className="h-3.5 w-3.5 text-slate-700" />
                <span>Restore</span>
              </button>

              <button
                type="button"
                disabled={store.isLocked}
                onClick={() => setShowClearModal(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-extrabold text-[#d93025] hover:bg-red-50 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
                title="Clear all shifts for the active payment cycle"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear Cycle</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Edge-to-Edge PC Spreadsheet Canvas (Vertical scroll only, zero horizontal scroll) */}
      <main className="flex-1 w-full px-2 sm:px-3 pt-2.5 pb-12 overflow-x-hidden">
        {activeTab === 'calculator' && (
          <PayCalculatorSheet
            cycle={store.activeCycle}
            payroll={store.payroll}
            comparison={store.comparison}
            isLocked={store.isLocked}
            showHiddenCols={showHiddenCols}
            refreshNonce={refreshNonce}
            onSelectShift={handleShiftSelection}
            onMoveShiftDate={store.moveShiftDate}
            onClickHours={handleClickCalculatorHours}
            onClearRow={handleClearCalculatorRow}
            onSelectCycle={handleNavigateCycle}
          />
        )}

        {activeTab === 'calendar' && (
          <CalendarSheet
            cycle={store.activeCycle}
            store={store.activeStore}
            payroll={store.payroll}
            comparison={store.comparison}
            isLocked={store.isLocked}
            onSelectShift={handleCalendarShiftSelection}
            onClickHours={handleClickCalendarHours}
            onClearSlot={store.clearDateSlot}
            onSelectCycle={handleNavigateCycle}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsSheet
            key={store.activeCycle.startKey}
            cycle={store.activeCycle}
            rates={store.activeRates}
            thresholds={store.activeThresholds}
            comparison={store.comparison}
            isLocked={store.isLocked}
            onUpdateRates={store.updateCycleRates}
            onUpdateThresholds={store.updateCycleThresholds}
            onSelectCycle={handleNavigateCycle}
          />
        )}
      </main>

      {/* Bottom Desktop Sheet Tabs Bar */}
      <footer className="fixed bottom-0 inset-x-0 z-20 border-t-2 border-slate-400 bg-[#dde4ec] px-3 sm:px-4">
        <div className="flex w-full items-center justify-between">
          <div className="flex items-end gap-1 pt-1">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-t-md border-x-2 border-t-2 px-4 py-1 text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-black bg-white text-[#0a53a8] -mb-[2px] border-b-2 border-b-white'
                      : 'border-slate-400/70 bg-slate-200/80 text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
          <div className="hidden sm:flex items-center gap-3 text-[11.5px] font-bold text-slate-700 py-1">
            <span>{store.activeCycle.shortTitle}</span>
            <span aria-hidden="true">·</span>
            <span className="font-num text-[#158466]">
              Gross £{store.payroll.grossPay.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-num text-[#008f2b]">
              Net £{store.payroll.netPay.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
        </div>
      </footer>

      {/* Clean Hairline Toast Notification */}
      {store.toast && (
        <div
          role="status"
          className="fixed bottom-12 right-4 z-40 max-w-[340px] rounded-lg border-2 border-black bg-white px-4 py-3 shadow-xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-extrabold text-slate-950">{store.toast.title}</div>
              <div className="mt-0.5 text-[11.5px] font-medium text-slate-600 leading-snug">
                {store.toast.message}
              </div>
            </div>
            <button
              type="button"
              onClick={store.dismissToast}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {sharedFileInputsAndModals}
    </div>
  );
}
