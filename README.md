# Pay Calculator & Shift Calendar

A local-first UK shift payroll calculator, 5-week shift calendar, interactive clock picker, `.xlsx` spreadsheet importer/exporter, and schedule screenshot importer.

## Run Locally on Windows PC (Right Now)

Prerequisites: **Node.js 20+** (Node 22 recommended).

1. Install dependencies:
   ```bash
   npm install
   ```
2. (Optional — only needed for Schedule Screenshot OCR import) Copy `.env.example` to `.env` and add your `GEMINI_API_KEY`:
   ```bash
   copy .env.example .env
   ```
3. Build and start locally:
   ```bash
   npm run build
   npm start
   ```
4. Open `http://localhost:3000` in **Microsoft Edge** or **Google Chrome**, then click **Install on PC** (or the browser address-bar Install icon) to pin it as a standalone offline Windows desktop app.

For development mode:
```bash
npm run dev
```

## Build as a Native Windows Desktop `.exe` or Mobile App (Android / iOS)

This repository includes **`AI_BUILD_GUIDE.md`** with complete architecture specs, Electron (Windows `.exe`) and Capacitor (Android/iOS) packaging blueprints, mobile export/permission hooks, and all payroll/styling guardrails.

Open this repository in **Antigravity** (or any AI coding agent) and ask it to follow `AI_BUILD_GUIDE.md`.
