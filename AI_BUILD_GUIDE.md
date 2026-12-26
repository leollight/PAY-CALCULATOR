# AI Build & Packaging Guide (Windows Desktop + Mobile App)

This guide is written so you can hand this entire repository directly to **Antigravity** (or any AI coding agent such as Cursor, Windsurf, Claude Code, or Codex) to package it as:

1. A **local Windows PC desktop app** (standalone `.exe` installer via Electron, or local PWA), and
2. A **mobile app** for **Android (`.apk` / `.aab`)** and **iOS** via Capacitor.

---

## Quick Prompt to Paste into Antigravity or Another AI

Copy and paste this prompt after opening this folder/repo in Antigravity:

> Read `AI_BUILD_GUIDE.md` and package this Pay Calculator & Shift Calendar app as:
> 1. A standalone Windows PC desktop app (Electron `.exe` / portable build) that runs completely locally with its own bundled Express server on localhost (no external hosting needed).
> 2. A Capacitor mobile app (`android` and `ios`) wrapping the built `dist/` app with mobile-friendly touch scrolling/layout while keeping all desktop spreadsheet colors, formulas, charts, thin/thick border rules, `.xlsx` import/export, JSON backup/restore, and screenshot import intact.
> Follow all non-negotiable business rules and styling rules in `AI_BUILD_GUIDE.md`.

---

## 1. Current Architecture Summary

| Layer | Technology | Entry Point / Key Files |
| :--- | :--- | :--- |
| **Frontend UI** | React 19 + TypeScript + Tailwind CSS v4 + Vite 8 + `lucide-react` | `src/App.tsx`, `src/components/*` |
| **Payroll Engine & Rules** | Pure TypeScript (100% client-side & offline-capable) | `src/utils/payrollEngine.ts`, `src/utils/dateCycle.ts`, `src/hooks/usePayrollStore.ts` |
| **Spreadsheet I/O** | Zero-dependency native `.xlsx` exporter & multi-tab `.xlsx`/`.csv` importer | `src/utils/xlsxExport.ts`, `src/utils/spreadsheetImport.ts` |
| **Screenshot OCR Import** | Client-side 1280px JPEG compression + fingerprint cache -> Express `/api/parse-schedule-screenshots` -> `@google/genai` (`gemini-3.5-flash-lite`, `thinking_level: "minimal"`, batched up to 6 images/call) | `src/utils/screenshotImport.ts`, `server.ts` |
| **Local Storage & Offline PWA** | Browser `localStorage` + JSON Backup/Restore + Workbox PWA (`vite-plugin-pwa`) | `src/hooks/usePayrollStore.ts`, `vite.config.ts`, `public/pwa-*.png` |
| **Backend Server** | Express 4 + Vite middleware in dev / static `dist/` in prod | `server.ts` |

### Key Files Map
- `src/components/PayCalculatorSheet.tsx` — **Sheet A**: Frozen 2-row banner/headers, dynamic input rows (auto-grows/shrinks to 1 blank row after last shift), popup calendar Date picker, Shift dropdown, Hours clock modal trigger, Rate/Amount, Totals, Tax/NI/Pension row, Summary table, 3D NetPay Pie Chart, expandable 3D Cycle Comparison Bar Chart.
- `src/components/CalendarSheet.tsx` — **Sheet B**: Frozen 2-row header, 5-week Monday–Sunday grid with 2 shift slots per day (including `Off` sync), Weekly Hours (+ Sleep count), right-side shift breakdown table (white background down to Total Hours), Summary, and expandable 3D Bar Chart.
- `src/components/SettingsSheet.tsx` — **Sheet C**: Hourly rates per shift type + UK tax/NI/pension thresholds.
- `src/components/TimePickerModal.tsx` — Interactive clock picker for shift start/end times.
- `src/components/AnnualLeaveModal.tsx` — Multi-day Annual Leave booking & overlap detection.
- `src/components/ConflictWarningModal.tsx` — Overlap conflict resolver (overwrite clears conflicting shift).
- `src/utils/screenshotImport.ts` — Order-independent year solver, UK Bank Holiday mapper, strict chronological sorting, deduplication, and `VITE_API_BASE_URL` support.

---

## 2. Target A: Standalone Windows PC Desktop App (Electron)

### Goal
Produce a double-clickable Windows installer (`PayCalculator-Setup.exe`) and portable `.exe` that:
- Runs 100% locally on Windows 10/11 (no browser needed).
- Launches the bundled Express server from `server.ts` (compiled to JS via `esbuild` or run with Electron's Node runtime) on a free localhost port (e.g., `127.0.0.1:0` or `3000`).
- Opens a full-width frameless or standard maximized `BrowserWindow` pointing at that local server URL so `localStorage`, `.xlsx` downloads, JSON backup/restore, and `/api/parse-schedule-screenshots` all work natively.
- Persists user data safely across app updates (Electron's `userData` directory + existing `localStorage`, optionally mirrored to a local JSON file in `app.getPath('userData')`).

### Step-by-Step Instructions for AI Agent
1. **Install Electron tooling** as devDependencies:
   - `electron`, `electron-builder`
2. **Bundle `server.ts` for production desktop**:
   - Export a `startAppServer(port?: number): Promise<{ url: string; close: () => Promise<void> }>` helper from `server.ts` (keeping CLI auto-start when run directly).
   - Add an `esbuild` script (`npm run build:server`) compiling `server.ts` to `dist-electron/server.mjs` (or `.cjs`) with `platform: 'node'`.
3. **Create `electron/main.ts`** (compiled to `dist-electron/main.cjs`):
   - Call `startAppServer(0)` to bind Express to `127.0.0.1` on an ephemeral port and serve `dist/`.
   - Load `GEMINI_API_KEY` from `.env` in `app.getPath('userData')` (or OS environment variable) for optional screenshot OCR. Keep all other features (Pay Calculator, Calendar, Settings, `.xlsx` import/export, JSON backup/restore) 100% offline.
   - Open `BrowserWindow` maximized (`width: 1440, height: 900`, `minWidth: 1100`, `minHeight: 700`, `icon: public/pwa-512x512.png`), with `webPreferences: { contextIsolation: true, nodeIntegration: false }`.
   - Handle `session.defaultSession.on('will-download', ...)` cleanly so `.xlsx` and `.json` exports open the native Windows Save dialog.
   - Shut down the local HTTP server gracefully on `app.on('before-quit')`.
4. **Configure `electron-builder` in `package.json`**:
   - `appId`: `com.paycalculator.shiftcalendar`
   - `productName`: `Pay Calculator`
   - `win.target`: `["nsis", "portable"]`
   - `files`: `["dist/**/*", "dist-electron/**/*", "public/pwa-512x512.png"]`
   - Add script: `"dist:win": "npm run build && npm run build:electron && electron-builder --win"`

---

## 3. Target B: Native Mobile App (Android & iOS via Capacitor)

### Goal
Wrap the Vite production bundle (`dist/`) into native **Android (`.apk`/`.aab`)** and **iOS** apps using **Capacitor 6/7**, with touch-friendly responsive presentation on phones/tablets while preserving desktop PC layout at `>= 1024px`.

### Step-by-Step Instructions for AI Agent
1. **Install Capacitor & native plugins**:
   - `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/ios`
   - `@capacitor/filesystem`, `@capacitor/share` (for exporting `.xlsx` and `.json` backups on Android/iOS instead of `<a download>` which iOS WebViews restrict!)
   - `@capacitor/status-bar`, `@capacitor/splash-screen`
2. **Create `capacitor.config.ts`**:
   - `appId`: `com.paycalculator.shiftcalendar`
   - `appName`: `Pay Calculator`
   - `webDir`: `dist`
   - `server.androidScheme`: `'https'`
3. **Wire Mobile Export / Share Helper**:
   - Wrap the download triggers in `src/hooks/usePayrollStore.ts` (`exportCycleXlsx` and `exportBackupJson`): when `Capacitor.isNativePlatform()` is true, write the `.xlsx` / `.json` file to `Directory.Cache` via `@capacitor/filesystem` and open the native OS share sheet via `@capacitor/share`. On web/desktop, keep the existing Blob `<a download>` flow.
4. **Wire Screenshot OCR Backend URL**:
   - `src/utils/screenshotImport.ts` already reads `import.meta.env.VITE_API_BASE_URL` and `server.ts` already allows `capacitor://` and `http(s)://localhost` CORS origins.
   - Build mobile bundles with `VITE_API_BASE_URL=https://<your-deployed-cloud-run-or-lan-server-url>` so phone screenshot imports decode over HTTPS (while keeping `GEMINI_API_KEY` strictly on the server, never inside the mobile APK/IPA!).
   - Ensure Android `READ_MEDIA_IMAGES` / photo picker and iOS `NSPhotoLibraryUsageDescription` permissions are configured so multi-screenshot import works seamlessly from the phone's gallery.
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

1. **Payment Cycles**: Always run from the **21st of the previous month to the 20th of the named month** (e.g., `JANUARY 2027 PAYMENT CYCLE` = `21 Dec 2026 – 20 Jan 2027`).
2. **Settings Isolation**: Importing `.xlsx`, `.csv`, or schedule screenshots must **never overwrite** the user's Settings hourly rates or tax/NI/pension thresholds.
3. **Sheet A Borders**:
   - Thick black borders (`3px` in UI, `medium` in `.xlsx`) separate columns, headers, totals, and rows with different dates.
   - **Thin black border** (`1px` in UI, `thin` in `.xlsx`) separates consecutive rows that share the **same date**.
4. **Sheet A Behavior**:
   - Frozen top 2 rows (title banner + column headers), scrollable body beneath.
   - Always ends with exactly **1 blank input row** after the last filled shift (auto-grows on fill, auto-shrinks on clear).
   - Incomplete date-only rows (date picked without shift/hours) auto-clear on tab switch, cycle switch, lock, refresh, or reload.
   - Clicking a Date cell opens the interactive cycle-aware popup calendar with error codes (`ERR_OUT_OF_CYCLE`, `ERR_CYCLE_LOCKED`).
5. **Sheet B (Calendar) Behavior**:
   - Frozen top 2 rows, 5-week Monday–Sunday layout, 2 dropdown shift slots per day including `Off` (setting either slot to `Off` sets the day Off; overwriting a conflict clears the conflicting shift).
   - Weekly hours always show `+ 0 Sleep` / `+ 1 Sleep` / `+ 2 Sleeps` in bold, larger text on plain background.
   - Right-side SHIFTS breakdown table has a **plain white background** down to the `Total Hours` row.
6. **Charts**:
   - 3D NetPay & Deductions Pie Chart pulled close below Row 4 figures on Sheet A.
   - 3D Payment Cycles Comparison Bar Chart with white 3D edge lines and paired percentages (`Net%` + `Deductions%` = `100%`) on both Sheet A and Sheet B, clickable to expand into a full modal with `X` close button.
7. **Screenshot Import**:
   - Completely **upload-order-independent**: resolves years globally from visible date headings + weekdays, maps daytime shifts on actual UK Bank Holidays to `🏦 Bank Holiday` while keeping `Sleep In` as `🌙 Sleep-In`, deduplicates overlapping screenshots, and sorts strictly chronologically (`Date -> Daytime before Night -> Start Time`).
8. **Security**: Never expose `GEMINI_API_KEY` in client/browser/mobile bundles; always proxy screenshot decoding through `server.ts`.
