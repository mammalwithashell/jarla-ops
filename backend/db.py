from __future__ import annotations

import json
import os
import sqlite3
from pathlib import Path
from typing import Any

DATA_DIR = Path.cwd() / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA_DIR / "jarla.db"


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


DEFAULT_SETTINGS: dict[str, Any] = {
    "partnerA": "James",
    "partnerB": "Carla",
    "sprintAnchorDate": os.getenv("SPRINT_ANCHOR_DATE", "2026-07-05"),
    "sprintLengthDays": int(os.getenv("SPRINT_LENGTH_DAYS", "14")),
    "sprintsPerBlock": int(os.getenv("SPRINTS_PER_BLOCK", "4")),
    "defaultQuota": int(os.getenv("DEFAULT_QUOTA", "3")),
    "palletCleanserQuota": 1,
    "monthlyVetoes": 2,
    "calendarId": os.getenv("JARLA_CALENDAR_ID", ""),
    "sheetId": os.getenv("JARLA_SHEET_ID", ""),
    "noiseKeywords": [
        "in office",
        "stairmaster",
        "b12 injection",
        "dentist",
        "doctor",
        "obgyn",
        "eyeballs",
        "eye exam",
        "counseling",
        "therapist",
        "ent @",
        "roach traps",
        "flight to",
    ],
    "autoSyncEnabled": _env_bool("AUTO_SYNC_ENABLED", True),
    "autoSyncIntervalMinutes": int(os.getenv("AUTO_SYNC_INTERVAL_MINUTES", "20")),
    "autoStampMarkers": _env_bool("AUTO_STAMP_MARKERS", True),
    "autoStampSprintsAhead": int(os.getenv("AUTO_STAMP_SPRINTS_AHEAD", "4")),
    "autoWritebackSheet": _env_bool("AUTO_WRITEBACK_SHEET", True),
    "lastCalendarSync": "",
    "lastSheetSync": "",
    "lastSheetPush": "",
    "lastAutoRun": "",
    "lastAutoSummary": "",
    "lastAutoError": "",
}


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS settings (
              key TEXT PRIMARY KEY,
              value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS oauth_tokens (
              provider TEXT PRIMARY KEY,
              access_token TEXT NOT NULL,
              refresh_token TEXT,
              expires_at INTEGER,
              scope TEXT,
              email TEXT,
              updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sprints (
              code TEXT PRIMARY KEY,
              block_num INTEGER NOT NULL,
              sprint_num INTEGER NOT NULL,
              start_date TEXT NOT NULL,
              end_date TEXT NOT NULL,
              sprint_type TEXT NOT NULL DEFAULT 'regular',
              quota_target INTEGER NOT NULL DEFAULT 3,
              theme TEXT DEFAULT '',
              notes TEXT DEFAULT '',
              vetoes_james_used INTEGER NOT NULL DEFAULT 0,
              vetoes_carla_used INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS calendar_events (
              id TEXT PRIMARY KEY,
              summary TEXT NOT NULL,
              description TEXT DEFAULT '',
              location TEXT DEFAULT '',
              start_time TEXT NOT NULL,
              end_time TEXT NOT NULL,
              all_day INTEGER NOT NULL DEFAULT 0,
              color_id TEXT DEFAULT '',
              recurring_event_id TEXT DEFAULT '',
              event_category TEXT NOT NULL DEFAULT 'other',
              is_routine_noise INTEGER NOT NULL DEFAULT 0,
              html_link TEXT DEFAULT '',
              source TEXT NOT NULL DEFAULT 'calendar',
              updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS outing_logs (
              id TEXT PRIMARY KEY,
              calendar_event_id TEXT UNIQUE,
              title TEXT NOT NULL,
              date TEXT NOT NULL,
              sprint_code TEXT NOT NULL,
              status TEXT NOT NULL DEFAULT 'confirmed',
              outing_type TEXT NOT NULL DEFAULT 'date',
              counts_toward_quota INTEGER NOT NULL DEFAULT 1,
              is_highlight INTEGER NOT NULL DEFAULT 0,
              highlight_note TEXT DEFAULT '',
              vibe TEXT DEFAULT '',
              location TEXT DEFAULT '',
              activity_bank_item_id TEXT,
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS work_sessions (
              id TEXT PRIMARY KEY,
              date TEXT NOT NULL,
              sprint_code TEXT NOT NULL,
              status TEXT NOT NULL DEFAULT 'in_progress',
              james_mood INTEGER NOT NULL DEFAULT 4,
              james_note TEXT DEFAULT '',
              carla_mood INTEGER NOT NULL DEFAULT 4,
              carla_note TEXT DEFAULT '',
              agenda_topics TEXT NOT NULL DEFAULT '[]',
              went_well TEXT DEFAULT '',
              could_improve TEXT DEFAULT '',
              action_items TEXT NOT NULL DEFAULT '[]',
              next_sprint_plan TEXT DEFAULT '',
              calendar_event_id TEXT DEFAULT '',
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sheet_activities (
              id TEXT PRIMARY KEY,
              title TEXT NOT NULL,
              category TEXT NOT NULL,
              owner_lean TEXT NOT NULL DEFAULT 'both',
              times_done INTEGER NOT NULL DEFAULT 0,
              last_done_date TEXT DEFAULT '',
              notes TEXT DEFAULT '',
              is_vetoed INTEGER NOT NULL DEFAULT 0,
              vetoed_by TEXT DEFAULT '',
              created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sheet_viewing (
              id TEXT PRIMARY KEY,
              title TEXT NOT NULL,
              status TEXT NOT NULL DEFAULT 'backlog',
              picked_by TEXT DEFAULT 'both',
              notes TEXT DEFAULT '',
              created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sheet_freezer (
              id TEXT PRIMARY KEY,
              item TEXT NOT NULL,
              quantity_note TEXT DEFAULT '',
              in_stock INTEGER NOT NULL DEFAULT 1,
              created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sheet_purchases (
              id TEXT PRIMARY KEY,
              item TEXT NOT NULL,
              priority TEXT NOT NULL DEFAULT 'medium',
              status TEXT NOT NULL DEFAULT 'wishlist',
              notes TEXT DEFAULT '',
              created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sheet_teas (
              id TEXT PRIMARY KEY,
              name TEXT NOT NULL,
              tea_type TEXT DEFAULT '',
              delivery_method TEXT DEFAULT '',
              caffeine TEXT DEFAULT '',
              flavor_profile TEXT DEFAULT '',
              rating INTEGER DEFAULT 0,
              notes TEXT DEFAULT '',
              created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_calendar_start ON calendar_events(start_time);
            CREATE INDEX IF NOT EXISTS idx_outings_date ON outing_logs(date);
            CREATE INDEX IF NOT EXISTS idx_outings_sprint ON outing_logs(sprint_code);
            """
        )


def rows_to_dicts(rows: list[sqlite3.Row]) -> list[dict[str, Any]]:
    return [dict(r) for r in rows]


def _parse_bool(raw: str | None, fallback: bool) -> bool:
    if raw is None:
        return fallback
    return raw.strip().lower() in ("1", "true", "yes", "on")


def get_settings() -> dict[str, Any]:
    with get_conn() as conn:
        rows = conn.execute("SELECT key, value FROM settings").fetchall()
    stored = {r["key"]: r["value"] for r in rows}

    def parse_json(raw: str | None, fallback: Any) -> Any:
        if not raw:
            return fallback
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return fallback

    return {
        "partnerA": stored.get("partnerA") or DEFAULT_SETTINGS["partnerA"],
        "partnerB": stored.get("partnerB") or DEFAULT_SETTINGS["partnerB"],
        "sprintAnchorDate": stored.get("sprintAnchorDate") or DEFAULT_SETTINGS["sprintAnchorDate"],
        "sprintLengthDays": int(
            stored.get("sprintLengthDays") or DEFAULT_SETTINGS["sprintLengthDays"]
        ),
        "sprintsPerBlock": int(
            stored.get("sprintsPerBlock") or DEFAULT_SETTINGS["sprintsPerBlock"]
        ),
        "defaultQuota": int(stored.get("defaultQuota") or DEFAULT_SETTINGS["defaultQuota"]),
        "palletCleanserQuota": int(
            stored.get("palletCleanserQuota") or DEFAULT_SETTINGS["palletCleanserQuota"]
        ),
        "monthlyVetoes": int(stored.get("monthlyVetoes") or DEFAULT_SETTINGS["monthlyVetoes"]),
        "calendarId": stored.get("calendarId", DEFAULT_SETTINGS["calendarId"]),
        "sheetId": stored.get("sheetId", DEFAULT_SETTINGS["sheetId"]),
        "noiseKeywords": parse_json(
            stored.get("noiseKeywords"), DEFAULT_SETTINGS["noiseKeywords"]
        ),
        "autoSyncEnabled": _parse_bool(
            stored.get("autoSyncEnabled"), DEFAULT_SETTINGS["autoSyncEnabled"]
        ),
        "autoSyncIntervalMinutes": int(
            stored.get("autoSyncIntervalMinutes") or DEFAULT_SETTINGS["autoSyncIntervalMinutes"]
        ),
        "autoStampMarkers": _parse_bool(
            stored.get("autoStampMarkers"), DEFAULT_SETTINGS["autoStampMarkers"]
        ),
        "autoStampSprintsAhead": int(
            stored.get("autoStampSprintsAhead") or DEFAULT_SETTINGS["autoStampSprintsAhead"]
        ),
        "autoWritebackSheet": _parse_bool(
            stored.get("autoWritebackSheet"), DEFAULT_SETTINGS["autoWritebackSheet"]
        ),
        "lastCalendarSync": stored.get("lastCalendarSync", ""),
        "lastSheetSync": stored.get("lastSheetSync", ""),
        "lastSheetPush": stored.get("lastSheetPush", ""),
        "lastAutoRun": stored.get("lastAutoRun", ""),
        "lastAutoSummary": stored.get("lastAutoSummary", ""),
        "lastAutoError": stored.get("lastAutoError", ""),
    }


def update_settings(patch: dict[str, Any]) -> dict[str, Any]:
    with get_conn() as conn:
        for k, v in patch.items():
            if v is None:
                continue
            if isinstance(v, bool):
                serialized = "true" if v else "false"
            elif isinstance(v, (list, dict)):
                serialized = json.dumps(v)
            else:
                serialized = str(v)
            conn.execute(
                """
                INSERT INTO settings (key, value) VALUES (?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value
                """,
                (k, serialized),
            )
    return get_settings()
