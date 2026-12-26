import React, { useState } from 'react';
import { Download, Monitor, WifiOff, X, CheckCircle2 } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 rounded-md bg-[#00a933] px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#008f2b] transition-colors cursor-pointer"
        title="Install as a standalone offline Windows PC desktop app"
      >
        <Download className="h-3.5 w-3.5" />
        <span>Install on PC</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="w-full max-w-[420px] rounded-xl border border-slate-200 border-t-[5px] border-t-[#0a53a8] bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Monitor className="h-5 w-5 text-[#0a53a8]" />
                <h3 className="text-base font-extrabold text-slate-900">
                  Use Offline on Windows PC
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                aria-label="Close install guide"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
              This app stores all of your shifts, rates, and payment cycles locally on your device
              and works without an internet connection once installed.
            </p>

            {isIOS ? (
              <ol className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                <li>1. Tap the <strong>Share</strong> button in Safari.</li>
                <li>2. Select <strong>Add to Home Screen</strong>.</li>
                <li>3. Launch directly from your home screen anytime offline.</li>
              </ol>
            ) : (
              <ol className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                <li>
                  1. Open this app directly in <strong>Microsoft Edge</strong> or{' '}
                  <strong>Google Chrome</strong> on your Windows PC.
                </li>
                <li>
                  2. Click the <strong>Install App</strong> icon on the right side of the browser
                  address bar (or click <strong>Menu → Apps → Install this site as an app</strong>).
                </li>
                <li>
                  3. Pin <strong>Pay Calculator</strong> to your Windows Taskbar or Desktop for
                  one-click local offline access.
                </li>
              </ol>
            )}

            <div className="mt-3 flex items-center gap-2 text-[11px] font-semibold text-[#158466]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Use Backup JSON in the toolbar anytime to save a copy to your PC folder.</span>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg bg-[#0a53a8] px-4 py-2 text-xs font-bold text-white hover:bg-[#08448a] transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900"
    >
      <WifiOff className="h-3.5 w-3.5 text-amber-700" />
      <span>Offline mode — changes are saved locally on this device.</span>
    </div>
  );
};
