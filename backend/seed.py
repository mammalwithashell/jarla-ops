from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .db import DATA_DIR, get_conn, get_settings, update_settings
from .sprints import (
    classify_calendar_event,
    compute_sprint_for_date,
    ensure_sprints_exist,
    infer_owner_lean,
)

FALLBACK_SAMPLE_SEED: dict[str, Any] = {
    "activities": [
        {"title": "Comedy Club Night", "category": "Datesy"},
        {"title": "Art Museum Afternoon", "category": "Datesy"},
        {"title": "Escape Room", "category": "Datesy"},
        {"title": "Botanical Gardens", "category": "Datesy"},
        {"title": "Pottery Class", "category": "Datesy"},
        {"title": "Lake Paddle Boarding", "category": "Outdoorsy"},
        {"title": "Pickleball Match", "category": "Outdoorsy"},
        {"title": "Park Sunset Walk", "category": "Outdoorsy"},
        {"title": "Co-op Video Games", "category": "At Homey"},
        {"title": "Movie Night + Snacks", "category": "At Homey"},
        {"title": "Puzzle Hour", "category": "At Homey"},
        {"title": "Trashy Reality TV Marathon", "category": "At Homey"},
        {"title": "Local Tacos & Margaritas", "category": "Foody"},
        {"title": "Sunday Brunch Diner", "category": "Foody"},
    ],
    "viewing": [
        {"title": "Ghost in the Shell"},
        {"title": "Curb Your Enthusiasm"},
        {"title": "The Sopranos"},
        {"title": "The Wire"},
    ],
    "freezer": [{"item": "Chicken wings"}, {"item": "Stew blocks"}],
    "purchases": [{"item": "Inflatable Kayak"}, {"item": "Roof Box"}],
    "events": [
        {
            "id": "sample-jt-1",
            "summary": "Jarla Time",
            "description": "Co-op games + neighborhood walk",
            "start": {"dateTime": "2026-11-10T19:00:00-06:00"},
            "end": {"dateTime": "2026-11-10T22:30:00-06:00"},
        },
        {
            "id": "sample-date-1",
            "summary": "Orchestra Movie Night!",
            "location": "Downtown Theater",
            "colorId": "5",
            "start": {"dateTime": "2026-11-14T20:00:00-06:00"},
            "end": {"dateTime": "2026-11-14T22:30:00-06:00"},
        },
        {
            "id": "sample-dtw-1",
            "summary": "Doing The Work",
            "description": "Holiday plans & next sprint dates",
            "start": {"dateTime": "2026-11-20T18:30:00-06:00"},
            "end": {"dateTime": "2026-11-20T19:30:00-06:00"},
        },
        {
            "id": "sample-jt-2",
            "summary": "Jarla Time",
            "description": "",
            "start": {"dateTime": "2026-11-24T19:00:00-06:00"},
            "end": {"dateTime": "2026-11-24T22:30:00-06:00"},
        },
        {
            "id": "sample-dtw-2",
            "summary": "Doing The Work",
            "description": "Retro on Block 3 & winter outings",
            "start": {"dateTime": "2026-12-04T18:30:00-06:00"},
            "end": {"dateTime": "2026-12-04T19:30:00-06:00"},
        },
    ],
}


def seed_database_if_empty() -> None:
    ensure_sprints_exist(20)
    with get_conn() as conn:
        act_count = conn.execute("SELECT COUNT(*) FROM sheet_activities").fetchone()[0]
        ev_count = conn.execute("SELECT COUNT(*) FROM calendar_events").fetchone()[0]
        if act_count > 0 or ev_count > 0:
            return

    local_seed_path: Path = DATA_DIR / "local-seed.json"
    seed = FALLBACK_SAMPLE_SEED
    is_local_real = False
    if local_seed_path.exists():
        try:
            seed = json.loads(local_seed_path.read_text(encoding="utf-8"))
            is_local_real = True
        except Exception:
            seed = FALLBACK_SAMPLE_SEED

    now_iso = datetime.now(timezone.utc).isoformat()
    settings = get_settings()
    if is_local_real:
        update_settings(
            {
                "calendarId": seed.get("calendar_id") or settings["calendarId"],
                "sheetId": seed.get("sheet_id") or settings["sheetId"],
                "lastCalendarSync": now_iso,
                "lastSheetSync": now_iso,
            }
        )

    with get_conn() as conn:
        for a in seed.get("activities", []):
            conn.execute(
                "INSERT INTO sheet_activities (id, title, category, owner_lean, created_at) VALUES (?, ?, ?, ?, ?)",
                (
                    str(uuid.uuid4()),
                    a["title"],
                    a["category"],
                    infer_owner_lean(a["title"], a["category"]),
                    now_iso,
                ),
            )
        for v in seed.get("viewing", []):
            conn.execute(
                "INSERT INTO sheet_viewing (id, title, status, picked_by, created_at) VALUES (?, ?, 'backlog', 'both', ?)",
                (str(uuid.uuid4()), v["title"], now_iso),
            )
        for f in seed.get("freezer", []):
            conn.execute(
                "INSERT INTO sheet_freezer (id, item, quantity_note, in_stock, created_at) VALUES (?, ?, '', 1, ?)",
                (str(uuid.uuid4()), f["item"], now_iso),
            )
        for p in seed.get("purchases", []):
            conn.execute(
                "INSERT INTO sheet_purchases (id, item, priority, status, created_at) VALUES (?, ?, 'medium', 'wishlist', ?)",
                (str(uuid.uuid4()), p["item"], now_iso),
            )
        for ev in seed.get("events", []):
            start_obj = ev.get("start") or {}
            end_obj = ev.get("end") or {}
            start_time = start_obj.get("dateTime") or start_obj.get("date") or ""
            end_time = end_obj.get("dateTime") or end_obj.get("date") or start_time
            if not start_time:
                continue
            all_day = 1 if (start_obj.get("date") and not start_obj.get("dateTime")) else 0
            summary = ev.get("summary") or "(Untitled)"
            cat, noise = classify_calendar_event(
                summary, ev.get("colorId", ""), settings["noiseKeywords"]
            )
            conn.execute(
                """
                INSERT OR IGNORE INTO calendar_events
                  (id, summary, description, location, start_time, end_time, all_day, color_id,
                   recurring_event_id, event_category, is_routine_noise, html_link, source, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ev["id"],
                    summary,
                    ev.get("description", ""),
                    ev.get("location", ""),
                    start_time,
                    end_time,
                    all_day,
                    ev.get("colorId", ""),
                    ev.get("recurringEventId", ""),
                    cat,
                    noise,
                    ev.get("htmlLink", ""),
                    "snapshot" if is_local_real else "sample",
                    now_iso,
                ),
            )
        if not is_local_real:
            sp = compute_sprint_for_date("2026-11-14", settings)
            conn.execute(
                """
                INSERT OR IGNORE INTO outing_logs
                  (id, calendar_event_id, title, date, sprint_code, status, outing_type,
                   counts_toward_quota, is_highlight, highlight_note, vibe, location, created_at, updated_at)
                VALUES (?, 'sample-date-1', 'Orchestra Movie Night!', '2026-11-14', ?, 'confirmed',
                        'date', 1, 1, 'Live orchestra + cozy theater night — great balance for both of us.',
                        'magical', 'Downtown Theater', ?, ?)
                """,
                (str(uuid.uuid4()), sp["code"], now_iso, now_iso),
            )
