# Grocy Studio — Home Stock OS (Web & Mobile)

A full-fledged household inventory, operations, and voice-controlled management platform built around **Grocy**, **OpenAI Whisper**, and **REA** (Evidence-Provenance Understanding & System Architecture).

## Architecture Overview

```
e:\important project\version of home stock\
├── grocy/                  # Upstream Grocy reference (grocy.openapi.json, migrations, services)
├── whisper/                # Local OpenAI Whisper repository (speech-to-text engine)
├── rea/                    # REA methodology & reverse-engineering reference
├── packages/shared/        # Shared TypeScript contracts & GrocyStudioClient SDK
├── apps/
│   ├── backend/            # FastAPI + SQLite Grocy-compatible ledger + Whisper + REA Engine
│   ├── web/                # React 19 + Vite + Tailwind CSS Web & PWA Command Center
│   └── mobile/             # Expo React Native Mobile App (Native Mic + Barcode Camera)
└── package.json            # Monorepo workspace scripts
```

### 1. Grocy Core Ledger (`apps/backend/grocy_service.py`)
Implements Grocy's OpenAPI domain models and FIFO inventory logic in SQLite:
- Stock lots, best-before tracking, opened vs unopened states, transfers, inventory adjustments
- Auditable `stock_log` journal with 1-click **Undo** (`/api/stock/transactions/{id}/undo`)
- Volatile stock calculation (`due_products`, `overdue_products`, `expired_products`, `missing_products`)
- Shopping list auto-fill & direct purchase-to-stock
- Recipes with live ingredient fulfillment & consumption
- Chores, Batteries, Tasks, Equipment, Barcodes & iCal calendar export

### 2. Whisper Voice-to-Text (`apps/backend/whisper_service.py`)
Connects directly to the workspace `whisper/` package and `ffmpeg`:
- Accepts audio recordings (`.webm`, `.m4a`, `.wav`, `.mp3`) via `POST /api/voice/transcribe`
- Runs `whisper.transcribe` locally when PyTorch (`torch`) is installed
- Automatically supports browser Web Speech API live dictation & direct command bar when running without local GPU/PyTorch weights

### 3. REA Provenance & Fast Understanding (`apps/backend/rea_engine.py`)
Every voice or natural-language command passes through 4 explicit stages:
1. **Observation**: Raw transcript, source, language, model, audio segments
2. **Derivation**: Extracted quantity, Grocy unit, relative/ISO date, location, and fuzzy entity scores
3. **Inference**: Exact Grocy REST endpoint, payload, confidence score, and fail-closed ambiguity guard
4. **Execution & System Map**: Audited execution with `GET /api/rea/system-map` live introspection

---

## Quick Start

### 1. Start the FastAPI Backend (Port `8000`)
```powershell
npm run dev:backend
```

### 2. Start the Web & Mobile PWA (Port `5173`)
```powershell
npm run dev:web
```
Open `http://localhost:5173` in your browser (press `Ctrl+K` / `Cmd+K` anytime to launch the Whisper Voice HUD).

### 3. Run the Expo React Native Mobile App
```powershell
cd apps/mobile
npm install
npx expo start
```
*(In the mobile app's **REA** tab, set your host machine's LAN IP, e.g. `http://192.168.1.20:8000`, when testing on a physical phone.)*

### 4. Optional: Enable Offline Local PyTorch Whisper Models
```powershell
pip install torch
```
Once `torch` is installed, `/api/voice/status` automatically switches to `whisper_local`.

### 5. Run Verification Tests
```powershell
python apps/backend/tests/test_backend.py
npm run build:web
```
