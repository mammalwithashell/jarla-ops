# Jarla Ops

A mobile-first, installable **PWA** for managing relationship sprints, **Doing The Work** check-ins, outing retrospectives & highlights, **Jarla Time** activity picking, and household lists—built with **FastAPI + React + Tailwind CSS v4** with hands-free **Google Calendar** automation and full two-way **Google Sheets** write-back.

## Stack

- **Backend**: Python 3.12 + **FastAPI** + Pydantic + SQLite (`backend/main.py`, Swagger docs at `/docs`)
- **Frontend**: **React 19 + TypeScript + Vite 8 + Tailwind CSS v4**
- **Automation**: Built-in FastAPI `asyncio` background worker (`backend/automation.py`) + Google Service Account (or OAuth 2.0)

## Quick Start

```bash
# 1. Install frontend dependencies
npm install

# 2. Set up Python virtual environment & FastAPI backend
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt

# 3. Copy environment template
cp .env.example .env

# 4. Run FastAPI (port 8000) + Vite (port 5173) together
npm run dev
```

For production (e.g., DigitalOcean App Platform or a Droplet):

```bash
npm run build
npm run start   # FastAPI serves /api/*, background automation, and the React PWA from dist/
```

## Hands-Free Google Setup (Service Account — \$0, Never Expires)

1. In [Google Cloud Console](https://console.cloud.google.com/), create a free project (no billing required).
2. Enable **Google Calendar API** and **Google Sheets API**.
3. Go to **IAM & Admin → Service Accounts → Create Service Account**, then create a **JSON Key** (downloads a `.json` file).
4. Share your **Jarla** Google Calendar (*Make changes to events*) and **Jarla Sheet** (*Editor*) with the service account email (`...@...iam.gserviceaccount.com`).
5. In `.env`, set:
   - `GOOGLE_SERVICE_ACCOUNT_FILE=/path/to/service-account.json` (or `GOOGLE_SERVICE_ACCOUNT_JSON` with raw/base64 JSON on DigitalOcean)
   - `JARLA_CALENDAR_ID=...`
   - `JARLA_SHEET_ID=...`

## Two-Way Google Sheets Tabs

Every edit in the PWA writes back cleanly to your Jarla Sheet in the background:

- **Existing tabs (two-way synced)**: `Activity Bank`, `Viewing Backlog`, `Freezer Contents`, `Purchases`, `Carlas Tea Catalog`
- **Auto-created readable log tabs**:
  - `Outing Log` (`Date | Sprint | Title | Type | Counts For Quota | Highlight | Memory Note | Location | Source`)
  - `Doing The Work` (`Date | Sprint | Status | James Mood | Carla Mood | Topics | Went Well | Could Improve | Next Sprint Plan`)
  - `Sprints` (`Code | Start | End | Type | Quota Target | Quota Completed | Highlights`)

## Calendar Automation

- **Rolling Sprint Markers**: Automatically stamps missing `B{block}S{sprint}WA` / `B{block}S{sprint}WB` Sunday markers 4 sprints ahead (idempotent via `extendedProperties`).
- **Periodic Pull Sync**: Pulls new phone-added calendar events and Sheet edits every 20 minutes (configurable in **Sync & Automation**).
- **Smart Ritual Sync**: 1-tap **Attach to Jarla Time** (updates next Tuesday's `Jarla Time` description) and **Push to Invite** (syncs topics to next Friday's `Doing The Work` invite).
