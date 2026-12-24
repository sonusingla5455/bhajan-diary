# मेरी भजन डायरी (Bhajan Diary)

A mobile-first Hindi/English devotional bhajan diary with lyrics, scales/sur, BPM, singer filters, favourites, Today List (setlist reordering & WhatsApp sharing), auto-transliteration, duplicate detection, and Google Sheets sync.

## Architecture & Flow

```text
┌─────────────────────────┐      HTTP / JSON      ┌──────────────────────────┐      HTTPS      ┌──────────────────────────┐
│   Angular 18 Frontend   │ ────────────────────▶ │  Node.js + Express API   │ ──────────────▶ │  Google Sheets Web App   │
│   (frontend/)           │   (local / hosted)    │  (backend/server.js)     │                 │  (Apps Script Backend)   │
│                         │                       └──────────────────────────┘                 └──────────────────────────┘
│  • Signals state        │                                                                                 ▲
│  • Offline localStorage │ ─────────────────────────────────── fallback (GitHub Pages static) ─────────────┘
│  • Hash routing         │
└─────────────────────────┘
```

### Repository Structure
- `index.html` & `dimpal.html` — Standalone single-file version served live on **GitHub Pages**:
  https://sonusingla5455.github.io/bhajan-diary/
- `backend/` — Node.js + Express REST API proxy for Google Sheets (`GET /api/health`, `GET /api/masters`, `GET /api/bhajans`, `POST /api/bhajans`, `PUT /api/bhajans/:id`, `DELETE /api/bhajans/:id`).
- `frontend/` — Full Angular 18 application (standalone components + signals + hash routing).

## Local Development

### 1. Start the Node.js Backend
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```
Runs at `http://localhost:3000` (health check: `http://localhost:3000/api/health`).

### 2. Start the Angular Frontend
```bash
cd frontend
npm install
npm start
```
Runs at `http://localhost:4200`. It connects to the local Node.js backend (`http://localhost:3000/api`) and automatically falls back to the Google Sheet API if the backend is offline.

### 3. Production Build (Angular)
```bash
cd frontend
npm run build -- --base-href /bhajan-diary/
```
In production builds, `environment.prod.ts` is used. On static hosts like GitHub Pages (`apiBaseUrl: ''`), the app talks directly to Google Sheets. If you host `backend/` on Render/Railway, set `apiBaseUrl` in `frontend/src/environments/environment.prod.ts` to your deployed backend URL.
