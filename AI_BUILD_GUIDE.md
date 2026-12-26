# AI Build & Packaging Guide (100% Offline Windows Desktop + Mobile App)

This guide is written so you can hand this entire repository directly to **Antigravity** (or any AI coding agent such as Cursor, Windsurf, Claude Code, or Codex) to package it as:

1. A **100% offline Windows PC desktop app** (standalone `.exe` installer via Electron, or local PWA), and
2. A **100% offline mobile app** for **Android (`.apk` / `.aab`)** and **iOS** via Capacitor.

> **Zero API keys & zero internet required:** Every single feature — Pay Calculator, Calendar, Settings, `.xlsx` import/export, JSON backup/restore, 3D charts, AND **Schedule Screenshot OCR** (bundled local Tesseract.js WASM + `eng.traineddata.gz` in `public/ocr/`) — runs completely locally on-device with no external server or API key.

---

## Quick Prompt to Paste into Antigravity or Another AI

Copy and paste this prompt after opening this folder/repo in Antigravity:

> Read `AI_BUILD_GUIDE.md` and package this 100% offline Pay Calculator & Shift Calendar app (no API keys or cloud backend required) as:
> 1. A standalone Windows PC desktop app (Electron `.exe` / portable build) serving the built `dist/` folder locally (including `dist/ocr/*` for offline screenshot OCR).
> 2. A Capacitor mobile app (`android` and `ios`) wrapping the built `dist/` app (including `dist/ocr/*` for offline screenshot OCR) with mobile-friendly touch scrolling/layout while keeping all desktop spreadsheet colors, formulas, charts, thin/thick border rules, `.xlsx` import/export, JSON backup/restore, and screenshot import intact.
> Follow all non-negotiable business rules and styling rules in `AI_BUILD_GUIDE.md`.

---

## 1. Current Architecture Summary

| Layer | Technology | Entry Point / Key Files |
| :--- | :--- | :--- |
| **Frontend UI** | React 19 + TypeScript + Tailwind CSS v4 + Vite 8 + `lucide-react` | `src/App.tsx`, `src/components/*` |
| **Payroll Engine & Rules** | Pure TypeScript (100% client-side & offline) | `src/utils/payrollEngine.ts`, `src/utils/dateCycle.ts`, `src/hooks/usePayrollStore.ts` |
| **Spreadsheet I/O** | Zero-dependency native `.xlsx` exporter & multi-tab `.xlsx`/`.csv` importer | `src/utils/xlsxExport.ts`, `src/utils/spreadsheetImport.ts` |
| **Offline Screenshot OCR** | 100% on-device `tesseract.js` WASM worker pool + local bundled `public/ocr/` (`worker.min.js`, `tesseract-core-*-lstm.wasm.js`, `eng.traineddata.gz`) + dark-mode auto-inversion + deterministic roster parser | `src/utils/screenshotImport.ts`, `src/utils/localOcrParser.ts`, `public/ocr/*` |
| **Local Storage & Offline PWA** | Browser `localStorage` + JSON Backup/Restore + Workbox PWA precaching `ocr/` (`vite-plugin-pwa`) | `src/hooks/usePayrollStore.ts`, `vite.config.ts`, `public/pwa-*.png` |
| **Local Web Server** | Lightweight Express static/dev server (no API keys or external calls) | `server.ts` |

### Key Files Map
- `src/components/PayCalculatorSheet.tsx` — **Sheet A**: Frozen 2-row banner/headers, dynamic input rows (auto-grows/shrinks to 1 blank row after last shift), popup calendar Date picker, Shift dropdown, Hours clock modal trigger, Rate/Amount, Totals, Tax/NI/Pension row, Summary table, 3D NetPay Pie Chart, expandable 3D Cycle Comparison Bar Chart.
- `src/components/CalendarSheet.tsx` — **Sheet B**: Frozen 2-row header, 5-week Monday–Sunday grid with 2 shift slots per day (including `Off` sync), Weekly Hours (+ Sleep count), right-side shift breakdown table (white background down to Total Hours), Summary, and expandable 3D Bar Chart.
- `src/components/SettingsSheet.tsx` — **Sheet C**: Hourly rates per shift type + UK tax/NI/pension thresholds.
- `src/components/TimePickerModal.tsx` — Interactive clock picker for shift start/end times.
- `src/components/AnnualLeaveModal.tsx` — Multi-day Annual Leave booking & overlap detection.
- `src/components/ConflictWarningModal.tsx` — Overlap conflict resolver (overwrite clears conflicting shift).
- `src/utils/localOcrParser.ts` — Pure deterministic OCR roster text parser supporting multi-shift days, off days, UK/US/ISO date headings, 12h/24h times, and scrolled top-of-screen orphan cards.
- `src/utils/screenshotImport.ts` — Offline Tesseract WASM worker pool, canvas dark-mode auto-inversion, order-independent year solver, UK Bank Holiday mapper, strict chronological sorting, and deduplication.

---

## 2. Target A: Standalone Windows PC Desktop App (Electron)

### Goal
Produce a double-clickable Windows installer (`PayCalculator-Setup.exe`) and portable `.exe` that:
- Runs **100% offline** on Windows 10/11 (no internet, no API keys, no browser needed).
- Serves `dist/` locally on `127.0.0.1` (ephemeral port via Node `http`/Express) so `localStorage`, Web Workers (`/ocr/worker.min.js`), WASM OCR (`/ocr/*.wasm.js`), `eng.traineddata.gz`, `.xlsx` downloads, and JSON backup/restore all work natively with zero `file://` CORS issues.
- Persists user data safely across app updates (Electron's `userData` directory + `localStorage`).

### Step-by-Step Instructions for AI Agent
1. **Install Electron tooling** as devDependencies:
   - `electron`, `electron-builder`
2. **Create `electron/main.ts`** (compiled to `dist-electron/main.cjs`):
   - Start a minimal local static server serving `dist/` on `http://127.0.0.1:<ephemeral-port>` (ensuring `.wasm`, `.gz`, `.js` MIME types are served cleanly so offline OCR workers run at full speed).
   - Open `BrowserWindow` maximized (`width: 1440, height: 900`, `minWidth: 1100`, `minHeight: 700`, `icon: public/pwa-512x512.png`), with `webPreferences: { contextIsolation: true, nodeIntegration: false }`.
   - Handle `session.defaultSession.on('will-download', ...)` cleanly so `.xlsx` and `.json` exports open the native Windows Save dialog.
   - Close the local HTTP server gracefully on `app.on('before-quit')`.
3. **Configure `electron-builder` in `package.json`**:
   - `appId`: `com.paycalculator.shiftcalendar`
   - `productName`: `Pay Calculator`
   - `win.target`: `["nsis", "portable"]`
   - `files`: `["dist/**/*", "dist-electron/**/*", "public/pwa-512x512.png"]`
   - Add script: `"dist:win": "npm run build && npm run build:electron && electron-builder --win"`

---

## 3. Target B: Native Mobile App (Android & iOS via Capacitor)

### Goal
Wrap the Vite production bundle (`dist/`, which includes `dist/ocr/*`) into **100% offline** native **Android (`.apk`/`.aab`)** and **iOS** apps using **Capacitor 6/7**, with touch-friendly responsive presentation on phones/tablets while preserving the exact desktop PC layout at `>= 1024px`.

### Step-by-Step Instructions for AI Agent
1. **Install Capacitor & native plugins**:
   - `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/ios`
   - `@capacitor/filesystem`, `@capacitor/share` (for exporting `.xlsx` and `.json` backups on Android/iOS instead of `<a download>`)
   - `@capacitor/status-bar`, `@capacitor/splash-screen`
2. **Create `capacitor.config.ts`**:
   - `appId`: `com.paycalculator.shiftcalendar`
   - `appName`: `Pay Calculator`
   - `webDir`: `dist`
   - `server.androidScheme`: `'https'`
3. **Wire Mobile Export / Share Helper**:
   - Wrap the download triggers in `src/hooks/usePayrollStore.ts` (`exportCycleXlsx` and `exportBackupJson`): when `Capacitor.isNativePlatform()` is true, write the `.xlsx` / `.json` file to `Directory.Cache` via `@capacitor/filesystem` and open the native OS share sheet via `@capacitor/share`. On web/desktop, keep the existing Blob `<a download>` flow.
4. **Offline Screenshot Import Permissions (No Backend Server Needed!)**:
   - Screenshot OCR already runs 100% locally inside the WebView using bundled `dist/ocr/*` assets with zero network calls and zero API keys.
   - Ensure Android photo picker / `READ_MEDIA_IMAGES` and iOS `NSPhotoLibraryUsageDescription` permissions are configured so multi-screenshot import works seamlessly from the phone's gallery.
5. **Responsive Mobile Layout Polish (`< 1024px` only — DO NOT alter desktop `>= 1024px`)**:
   - Respect `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` (`viewport-fit=cover` is already enabled in `index.html`).
   - On narrow phone screens (`< 768px`), stack Sheet A's 3 horizontal zones (Shift Table, Tax Breakdown + Pie Chart, Summary + Bar Chart) vertically with touch-friendly `min-h-[36px]` tap targets and horizontal pan only inside wide tables where needed, while keeping the exact desktop 3-zone edge-to-edge layout intact on PC screens.
   - Keep the bottom tab bar (`Pay Calculator` / `Calendar` / `Settings`) ergonomic above mobile home indicators.
6. **Build Commands**:
   - `npm run build && npx cap sync`
   - Android: `npx cap open android` (or `./gradlew assembleRelease` in `android/`)
   - iOS (macOS): `npx cap open ios`

---

## 4. Non-Negotiable Business & Design Rules (Do Not Break)

Any AI modifying or packaging this app **must preserve** all of the following:

1. **100% Local & Offline**: Never require an API key, login, or internet connection for any feature (including screenshot importing). Keep `public/ocr/` bundled inside `dist/ocr/`.
2. **Payment Cycles**: Always run from the **21st of the previous month to the 20th of the named month** (e.g., `JANUARY 2027 PAYMENT CYCLE` = `21 Dec 2026 – 20 Jan 2027`).
3. **Settings Isolation**: Importing `.xlsx`, `.csv`, or schedule screenshots must **never overwrite** the user's Settings hourly rates or tax/NI/pension thresholds.
4. **Sheet A Borders**:
   - Thick black borders (`3px` in UI, `medium` in `.xlsx`) separate columns, headers, totals, and rows with different dates.
   - **Thin black border** (`1px` in UI, `thin` in `.xlsx`) separates consecutive rows that share the **same date**.
5. **Sheet A Behavior**:
   - Frozen top 2 rows (title banner + column headers), scrollable body beneath.
   - Always ends with exactly **1 blank input row** after the last filled shift (auto-grows on fill, auto-shrinks on clear).
   - Incomplete date-only rows (date picked without shift/hours) auto-clear on tab switch, cycle switch, lock, refresh, or reload.
   - Clicking a Date cell opens the interactive cycle-aware popup calendar with error codes (`ERR_OUT_OF_CYCLE`, `ERR_CYCLE_LOCKED`).
6. **Sheet B (Calendar) Behavior**:
   - Frozen top 2 rows, 5-week Monday–Sunday layout, 2 dropdown shift slots per day including `Off` (setting either slot to `Off` sets the day Off; overwriting a conflict clears the conflicting shift).
   - Weekly hours always show `+ 0 Sleep` / `+ 1 Sleep` / `+ 2 Sleeps` in bold, larger text on plain background.
   - Right-side SHIFTS breakdown table has a **plain white background** down to the `Total Hours` row.
7. **Charts**:
   - 3D NetPay & Deductions Pie Chart pulled close below Row 4 figures on Sheet A.
   - 3D Payment Cycles Comparison Bar Chart with white 3D edge lines and paired percentages (`Net%` + `Deductions%` = `100%`) on both Sheet A and Sheet B, clickable to expand into a full modal with `X` close button.
8. **Screenshot Import**:
   - Completely **upload-order-independent**: resolves years globally from visible date headings + weekdays, maps daytime shifts on actual UK Bank Holidays to `🏦 Bank Holiday` while keeping `Sleep In` as `🌙 Sleep-In`, deduplicates overlapping screenshots, and sorts strictly chronologically (`Date -> Daytime before Night -> Start Time`).
