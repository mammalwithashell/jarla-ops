from __future__ import annotations

import asyncio
import base64
import json
import os
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlencode

import httpx
from google.auth.transport.requests import Request as GoogleAuthRequest
from google.oauth2 import service_account

from .db import get_conn, get_settings, rows_to_dicts, update_settings
from .sprints import (
    classify_calendar_event,
    ensure_sprints_exist,
    infer_owner_lean,
    today_str,
)

GOOGLE_AUTH_BASE = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_CALENDAR_API = "https://www.googleapis.com/calendar/v3"
GOOGLE_SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets"

SCOPES = [
    "https://www.googleapis.com/auth/calendar",
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/userinfo.email",
]

ALL_SHEET_TABS = [
    "Activity Bank",
    "Viewing Backlog",
    "Freezer Contents",
    "Purchases",
    "Carlas Tea Catalog",
    "Outing Log",
    "Doing The Work",
    "Sprints",
]

MANAGED_LOG_TABS = ["Outing Log", "Doing The Work", "Sprints"]

_sa_creds_cache: service_account.Credentials | None = None
_sa_email_cache: str = ""


# ==================== AUTH (SERVICE ACCOUNT + OAUTH) ====================


def _load_service_account_info() -> dict[str, Any] | None:
    raw_json = (os.getenv("GOOGLE_SERVICE_ACCOUNT_JSON") or "").strip()
    if raw_json:
        try:
            if raw_json.startswith("{"):
                return json.loads(raw_json)
            decoded = base64.b64decode(raw_json).decode("utf-8")
            return json.loads(decoded)
        except Exception:
            return None

    file_path = (os.getenv("GOOGLE_SERVICE_ACCOUNT_FILE") or "").strip()
    if file_path:
        p = Path(file_path).expanduser()
        if p.is_file():
            try:
                return json.loads(p.read_text(encoding="utf-8"))
            except Exception:
                return None
    return None


def _get_service_account_credentials() -> tuple[service_account.Credentials | None, str]:
    global _sa_creds_cache, _sa_email_cache
    if _sa_creds_cache is not None:
        return _sa_creds_cache, _sa_email_cache
    info = _load_service_account_info()
    if not info:
        return None, ""
    creds = service_account.Credentials.from_service_account_info(info, scopes=SCOPES)
    _sa_creds_cache = creds
    _sa_email_cache = str(info.get("client_email", ""))
    return creds, _sa_email_cache


def get_google_config() -> dict[str, str]:
    port = os.getenv("PORT", "8000")
    return {
        "client_id": os.getenv("GOOGLE_CLIENT_ID", ""),
        "client_secret": os.getenv("GOOGLE_CLIENT_SECRET", ""),
        "redirect_uri": os.getenv(
            "GOOGLE_REDIRECT_URI", f"http://localhost:{port}/auth/google/callback"
        ),
    }


def get_oauth_status() -> dict[str, Any]:
    sa_creds, sa_email = _get_service_account_credentials()
    cfg = get_google_config()
    if sa_creds is not None:
        return {
            "mode": "service_account",
            "configured": True,
            "connected": True,
            "email": sa_email,
            "redirectUri": cfg["redirect_uri"],
        }

    with get_conn() as conn:
        row = conn.execute(
            "SELECT email, access_token FROM oauth_tokens WHERE provider = 'google'"
        ).fetchone()
    connected = bool(row and row["access_token"])
    return {
        "mode": "oauth" if connected else "none",
        "configured": bool(cfg["client_id"] and cfg["client_secret"]),
        "connected": connected,
        "email": row["email"] if row else "",
        "redirectUri": cfg["redirect_uri"],
    }


def build_google_auth_url() -> str:
    cfg = get_google_config()
    params = urlencode(
        {
            "client_id": cfg["client_id"],
            "redirect_uri": cfg["redirect_uri"],
            "response_type": "code",
            "scope": " ".join(SCOPES),
            "access_type": "offline",
            "prompt": "consent",
        }
    )
    return f"{GOOGLE_AUTH_BASE}?{params}"


async def exchange_code_for_tokens(code: str) -> dict[str, str]:
    cfg = get_google_config()
    async with httpx.AsyncClient(timeout=20) as client:
        res = await client.post(
            GOOGLE_TOKEN_URL,
            data={
                "code": code,
                "client_id": cfg["client_id"],
                "client_secret": cfg["client_secret"],
                "redirect_uri": cfg["redirect_uri"],
                "grant_type": "authorization_code",
            },
        )
        if res.status_code >= 400:
            raise RuntimeError(f"Google token exchange failed: {res.text}")
        data = res.json()

        email = ""
        try:
            ures = await client.get(
                "https://www.googleapis.com/oauth2/v2/userinfo",
                headers={"Authorization": f"Bearer {data['access_token']}"},
            )
            if ures.status_code == 200:
                email = ures.json().get("email", "")
        except Exception:
            pass

    expires_at = int(time.time() * 1000) + (int(data.get("expires_in", 3600)) - 60) * 1000
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO oauth_tokens
              (provider, access_token, refresh_token, expires_at, scope, email, updated_at)
            VALUES ('google', ?, ?, ?, ?, ?, ?)
            ON CONFLICT(provider) DO UPDATE SET
              access_token = excluded.access_token,
              refresh_token = COALESCE(excluded.refresh_token, oauth_tokens.refresh_token),
              expires_at = excluded.expires_at,
              scope = excluded.scope,
              email = excluded.email,
              updated_at = excluded.updated_at
            """,
            (
                data["access_token"],
                data.get("refresh_token"),
                expires_at,
                data.get("scope", " ".join(SCOPES)),
                email,
                now_iso,
            ),
        )
    return {"email": email}


async def get_valid_access_token() -> str | None:
    # 1. Prefer Google Service Account (never expires, ideal for background automation)
    sa_creds, _ = _get_service_account_credentials()
    if sa_creds is not None:
        if not sa_creds.valid or sa_creds.expired:
            await asyncio.to_thread(sa_creds.refresh, GoogleAuthRequest())
        return sa_creds.token

    # 2. Fallback to stored OAuth 2.0 user token
    with get_conn() as conn:
        row = conn.execute(
            "SELECT access_token, refresh_token, expires_at FROM oauth_tokens WHERE provider = 'google'"
        ).fetchone()
    if not row:
        return None
    if row["expires_at"] and int(time.time() * 1000) < int(row["expires_at"]):
        return str(row["access_token"])
    if not row["refresh_token"]:
        return str(row["access_token"])

    cfg = get_google_config()
    async with httpx.AsyncClient(timeout=20) as client:
        res = await client.post(
            GOOGLE_TOKEN_URL,
            data={
                "refresh_token": row["refresh_token"],
                "client_id": cfg["client_id"],
                "client_secret": cfg["client_secret"],
                "grant_type": "refresh_token",
            },
        )
        if res.status_code >= 400:
            return None
        refreshed = res.json()

    expires_at = int(time.time() * 1000) + (int(refreshed.get("expires_in", 3600)) - 60) * 1000
    with get_conn() as conn:
        conn.execute(
            "UPDATE oauth_tokens SET access_token = ?, expires_at = ?, updated_at = ? WHERE provider = 'google'",
            (refreshed["access_token"], expires_at, datetime.now(timezone.utc).isoformat()),
        )
    return str(refreshed["access_token"])


def disconnect_google() -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM oauth_tokens WHERE provider = 'google'")


# ==================== GOOGLE CALENDAR SYNC & AUTOMATION ====================


async def list_google_calendars() -> list[dict[str, Any]]:
    token = await get_valid_access_token()
    if not token:
        raise RuntimeError("Google account or Service Account not connected")
    async with httpx.AsyncClient(timeout=20) as client:
        res = await client.get(
            f"{GOOGLE_CALENDAR_API}/users/me/calendarList",
            headers={"Authorization": f"Bearer {token}"},
        )
        if res.status_code >= 400:
            raise RuntimeError(f"Failed to list calendars: {res.text}")
        return res.json().get("items", [])


async def sync_calendar_from_google() -> dict[str, Any]:
    token = await get_valid_access_token()
    if not token:
        raise RuntimeError("Google account or Service Account not connected")
    settings = get_settings()
    cal_id = settings["calendarId"] or "primary"
    now = datetime.now(timezone.utc)
    time_min = (now - timedelta(days=210)).isoformat()
    time_max = (now + timedelta(days=120)).isoformat()

    async with httpx.AsyncClient(timeout=30) as client:
        res = await client.get(
            f"{GOOGLE_CALENDAR_API}/calendars/{quote(cal_id, safe='')}/events",
            params={
                "singleEvents": "true",
                "orderBy": "startTime",
                "timeMin": time_min,
                "timeMax": time_max,
                "maxResults": "500",
            },
            headers={"Authorization": f"Bearer {token}"},
        )
        if res.status_code >= 400:
            raise RuntimeError(f"Google Calendar sync failed: {res.text}")
        items = res.json().get("items", [])

    now_iso = now.isoformat()
    with get_conn() as conn:
        for ev in items:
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
                INSERT INTO calendar_events
                  (id, summary, description, location, start_time, end_time, all_day, color_id,
                   recurring_event_id, event_category, is_routine_noise, html_link, source, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'google', ?)
                ON CONFLICT(id) DO UPDATE SET
                  summary = excluded.summary,
                  description = excluded.description,
                  location = excluded.location,
                  start_time = excluded.start_time,
                  end_time = excluded.end_time,
                  all_day = excluded.all_day,
                  color_id = excluded.color_id,
                  recurring_event_id = excluded.recurring_event_id,
                  event_category = excluded.event_category,
                  is_routine_noise = excluded.is_routine_noise,
                  html_link = excluded.html_link,
                  updated_at = excluded.updated_at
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
                    now_iso,
                ),
            )
    updated = update_settings({"lastCalendarSync": now_iso})
    return {"synced": len(items), "settings": updated}


async def create_google_calendar_event(
    summary: str,
    start_time: str,
    end_time: str,
    description: str = "",
    location: str = "",
    color_id: str = "5",
    extended_key: str | None = None,
) -> dict[str, Any]:
    token = await get_valid_access_token()
    settings = get_settings()
    now_iso = datetime.now(timezone.utc).isoformat()
    cat, noise = classify_calendar_event(summary, color_id, settings["noiseKeywords"])

    if token and settings["calendarId"]:
        body: dict[str, Any] = {
            "summary": summary,
            "description": description,
            "location": location,
            "colorId": color_id or "5",
            "start": {"dateTime": start_time, "timeZone": "America/Chicago"},
            "end": {"dateTime": end_time, "timeZone": "America/Chicago"},
        }
        if extended_key:
            body["extendedProperties"] = {"private": {"jarlaOpsKey": extended_key}}

        async with httpx.AsyncClient(timeout=20) as client:
            res = await client.post(
                f"{GOOGLE_CALENDAR_API}/calendars/{quote(settings['calendarId'], safe='')}/events",
                headers={"Authorization": f"Bearer {token}"},
                json=body,
            )
            if res.status_code < 400:
                created = res.json()
                with get_conn() as conn:
                    conn.execute(
                        """
                        INSERT OR REPLACE INTO calendar_events
                          (id, summary, description, location, start_time, end_time, all_day, color_id,
                           recurring_event_id, event_category, is_routine_noise, html_link, source, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, 0, ?, '', ?, ?, ?, 'google', ?)
                        """,
                        (
                            created["id"],
                            summary,
                            description,
                            location,
                            start_time,
                            end_time,
                            color_id or "5",
                            cat,
                            noise,
                            created.get("htmlLink", ""),
                            now_iso,
                        ),
                    )
                return {
                    "id": created["id"],
                    "htmlLink": created.get("htmlLink", ""),
                    "syncedToGoogle": True,
                }

    local_id = f"local_{uuid.uuid4()}"
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO calendar_events
              (id, summary, description, location, start_time, end_time, all_day, color_id,
               recurring_event_id, event_category, is_routine_noise, html_link, source, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 0, ?, '', ?, ?, '', 'local', ?)
            """,
            (
                local_id,
                summary,
                description,
                location,
                start_time,
                end_time,
                color_id or "5",
                cat,
                noise,
                now_iso,
            ),
        )
    return {"id": local_id, "htmlLink": "", "syncedToGoogle": False}


async def update_calendar_event_description(event_id: str, description: str) -> bool:
    """Update description both in local SQLite cache and live Google Calendar (when connected)."""
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        conn.execute(
            "UPDATE calendar_events SET description = ?, updated_at = ? WHERE id = ?",
            (description, now_iso, event_id),
        )

    token = await get_valid_access_token()
    settings = get_settings()
    if not token or not settings["calendarId"] or event_id.startswith("local_"):
        return False

    try:
        async with httpx.AsyncClient(timeout=20) as client:
            res = await client.patch(
                f"{GOOGLE_CALENDAR_API}/calendars/{quote(settings['calendarId'], safe='')}/events/{quote(event_id, safe='')}",
                headers={"Authorization": f"Bearer {token}"},
                json={"description": description},
            )
            return res.status_code < 400
    except Exception:
        return False


async def ensure_upcoming_sprint_markers(count: int = 4) -> dict[str, Any]:
    """Idempotently create or refresh B#S#WA / B#S#WB Sunday markers for upcoming sprints."""
    settings = get_settings()
    sprints = ensure_sprints_exist(24, settings)
    today = today_str()

    with get_conn() as conn:
        existing_rows = rows_to_dicts(
            conn.execute(
                "SELECT id, summary, description FROM calendar_events WHERE event_category = 'sprint_marker'"
            ).fetchall()
        )
    existing_by_code = {r["summary"].strip().upper(): r for r in existing_rows}

    upcoming = [s for s in sprints if s["end_date"] >= today][: max(1, min(12, count))]
    created: list[str] = []
    updated: list[str] = []

    for s in upcoming:
        kind = "Pallet Cleanser" if s["sprint_type"] == "pallet_cleanser" else "Regular"
        for suffix, day_str in (("WA", s["week_a_start"]), ("WB", s["week_b_start"])):
            label = f"{s['code']}{suffix}"
            desc = f"{kind} Sprint — Target quota: {s['quota_target']} outings"
            if suffix == "WB":
                desc += " (Week B · Doing The Work on Friday)"
            else:
                desc += " (Week A · Jarla Time on Tuesday)"

            if label in existing_by_code:
                existing = existing_by_code[label]
                if (existing.get("description") or "").strip() != desc:
                    await update_calendar_event_description(existing["id"], desc)
                    updated.append(label)
            else:
                await create_google_calendar_event(
                    summary=label,
                    description=desc,
                    start_time=f"{day_str}T08:00:00-06:00",
                    end_time=f"{day_str}T09:00:00-06:00",
                    color_id="6",
                    extended_key=f"marker:{label}",
                )
                created.append(label)

    return {"created": created, "updated": updated}


# ==================== TWO-WAY GOOGLE SHEETS ENGINE ====================


async def ensure_managed_sheet_tabs(token: str, sheet_id: str) -> None:
    """Create Outing Log, Doing The Work, and Sprints tabs in Jarla Sheet if missing."""
    async with httpx.AsyncClient(timeout=20) as client:
        meta_res = await client.get(
            f"{GOOGLE_SHEETS_API}/{quote(sheet_id, safe='')}",
            params={"fields": "sheets.properties.title"},
            headers={"Authorization": f"Bearer {token}"},
        )
        if meta_res.status_code >= 400:
            raise RuntimeError(f"Failed to read spreadsheet metadata: {meta_res.text}")
        existing_titles = {
            s["properties"]["title"] for s in meta_res.json().get("sheets", [])
        }
        requests = [
            {"addSheet": {"properties": {"title": tab}}}
            for tab in MANAGED_LOG_TABS
            if tab not in existing_titles
        ]
        if requests:
            add_res = await client.post(
                f"{GOOGLE_SHEETS_API}/{quote(sheet_id, safe='')}:batchUpdate",
                headers={"Authorization": f"Bearer {token}"},
                json={"requests": requests},
            )
            if add_res.status_code >= 400:
                raise RuntimeError(f"Failed to create managed sheet tabs: {add_res.text}")


def _build_sheet_tab_values(tab_name: str) -> tuple[str, list[list[str]]]:
    """Serialize a local SQLite table into clean human-readable spreadsheet rows."""
    with get_conn() as conn:
        if tab_name == "Activity Bank":
            acts = rows_to_dicts(
                conn.execute(
                    "SELECT title, category FROM sheet_activities ORDER BY created_at ASC, title ASC"
                ).fetchall()
            )
            cols: dict[str, list[str]] = {
                "Outdoorsy": [],
                "At Homey": [],
                "Datesy": [],
                "Foody": [],
            }
            for a in acts:
                cat = a["category"] if a["category"] in cols else "Datesy"
                cols[cat].append(a["title"])
            max_len = max((len(v) for v in cols.values()), default=0)
            rows = [["Outdoorsy", "At Homey", "Datesy", "Foody"]]
            for i in range(max_len):
                rows.append(
                    [
                        cols["Outdoorsy"][i] if i < len(cols["Outdoorsy"]) else "",
                        cols["At Homey"][i] if i < len(cols["At Homey"]) else "",
                        cols["Datesy"][i] if i < len(cols["Datesy"]) else "",
                        cols["Foody"][i] if i < len(cols["Foody"]) else "",
                    ]
                )
            return ("Activity Bank!A:D", rows)

        if tab_name == "Viewing Backlog":
            items = rows_to_dicts(
                conn.execute("SELECT title, status, notes FROM sheet_viewing ORDER BY created_at ASC").fetchall()
            )
            rows = [[i["title"], i["status"], i["notes"] or ""] for i in items]
            return ("Viewing Backlog!A:C", rows or [[""]])

        if tab_name == "Freezer Contents":
            items = rows_to_dicts(
                conn.execute("SELECT item, in_stock FROM sheet_freezer ORDER BY in_stock DESC, item ASC").fetchall()
            )
            rows = [[i["item"], "In Stock" if i["in_stock"] else "Used"] for i in items]
            return ("Freezer Contents!A:B", rows or [[""]])

        if tab_name == "Purchases":
            items = rows_to_dicts(
                conn.execute("SELECT item, status, priority FROM sheet_purchases ORDER BY status ASC, item ASC").fetchall()
            )
            rows = [[i["item"], i["status"], i["priority"]] for i in items]
            return ("Purchases!A:C", rows or [[""]])

        if tab_name == "Carlas Tea Catalog":
            items = rows_to_dicts(
                conn.execute("SELECT * FROM sheet_teas ORDER BY name ASC").fetchall()
            )
            rows = [["Name", "Type", "Delivery Method", "Caffeine", "Flavor Profile"]]
            for t in items:
                rows.append(
                    [
                        t["name"],
                        t["tea_type"] or "",
                        t["delivery_method"] or "",
                        t["caffeine"] or "",
                        t["flavor_profile"] or "",
                    ]
                )
            return ("Carlas Tea Catalog!A:E", rows)

        if tab_name == "Outing Log":
            items = rows_to_dicts(
                conn.execute(
                    "SELECT * FROM outing_logs WHERE status = 'confirmed' ORDER BY date DESC, created_at DESC"
                ).fetchall()
            )
            rows = [
                [
                    "Date",
                    "Sprint",
                    "Title",
                    "Type",
                    "Counts For Quota",
                    "Highlight",
                    "Memory Note",
                    "Location",
                    "Source",
                ]
            ]
            for o in items:
                rows.append(
                    [
                        o["date"],
                        o["sprint_code"],
                        o["title"],
                        o["outing_type"],
                        "Yes" if o["counts_toward_quota"] else "No",
                        "★" if o["is_highlight"] else "",
                        o["highlight_note"] or "",
                        o["location"] or "",
                        "Calendar" if o["calendar_event_id"] else "Added",
                    ]
                )
            return ("Outing Log!A:I", rows)

        if tab_name == "Doing The Work":
            items = rows_to_dicts(
                conn.execute("SELECT * FROM work_sessions ORDER BY date DESC").fetchall()
            )
            rows = [
                [
                    "Date",
                    "Sprint",
                    "Status",
                    "James Mood",
                    "Carla Mood",
                    "Topics",
                    "Went Well",
                    "Could Improve",
                    "Next Sprint Plan",
                ]
            ]
            for s in items:
                topics = json.loads(s.get("agenda_topics") or "[]")
                topics_str = "; ".join(
                    f"{'✓ ' if t.get('discussed') else ''}{t.get('text', '')}" for t in topics
                )
                rows.append(
                    [
                        s["date"],
                        s["sprint_code"],
                        s["status"],
                        str(s["james_mood"]),
                        str(s["carla_mood"]),
                        topics_str,
                        s["went_well"] or "",
                        s["could_improve"] or "",
                        s["next_sprint_plan"] or "",
                    ]
                )
            return ("Doing The Work!A:I", rows)

        if tab_name == "Sprints":
            sprints = ensure_sprints_exist(20)
            logs = rows_to_dicts(
                conn.execute(
                    "SELECT sprint_code, counts_toward_quota, is_highlight FROM outing_logs WHERE status = 'confirmed'"
                ).fetchall()
            )
            q_map: dict[str, int] = {}
            h_map: dict[str, int] = {}
            for l in logs:
                if l["counts_toward_quota"]:
                    q_map[l["sprint_code"]] = q_map.get(l["sprint_code"], 0) + 1
                if l["is_highlight"]:
                    h_map[l["sprint_code"]] = h_map.get(l["sprint_code"], 0) + 1
            rows = [
                ["Code", "Start", "End", "Type", "Quota Target", "Quota Completed", "Highlights"]
            ]
            for sp in sprints:
                rows.append(
                    [
                        sp["code"],
                        sp["start_date"],
                        sp["end_date"],
                        sp["sprint_type"],
                        str(sp["quota_target"]),
                        str(q_map.get(sp["code"], 0)),
                        str(h_map.get(sp["code"], 0)),
                    ]
                )
            return ("Sprints!A:G", rows)

    raise ValueError(f"Unknown tab: {tab_name}")


async def push_tabs_to_google_sheet(tabs: list[str] | None = None) -> dict[str, Any]:
    """Write selected (or all) tabs cleanly back into the Jarla Google Sheet."""
    token = await get_valid_access_token()
    settings = get_settings()
    sheet_id = settings["sheetId"]
    if not token or not sheet_id:
        return {"pushed": [], "skipped": True}

    target_tabs = tabs or ALL_SHEET_TABS
    if any(t in MANAGED_LOG_TABS for t in target_tabs):
        await ensure_managed_sheet_tabs(token, sheet_id)

    clear_ranges: list[str] = []
    data_payload: list[dict[str, Any]] = []
    for tab in target_tabs:
        rng, rows = _build_sheet_tab_values(tab)
        clear_ranges.append(rng)
        data_payload.append({"range": rng.split(":")[0] + "1", "values": rows})

    async with httpx.AsyncClient(timeout=30) as client:
        # Clear target columns first so deletions never leave trailing stale rows
        await client.post(
            f"{GOOGLE_SHEETS_API}/{quote(sheet_id, safe='')}/values:batchClear",
            headers={"Authorization": f"Bearer {token}"},
            json={"ranges": clear_ranges},
        )
        res = await client.post(
            f"{GOOGLE_SHEETS_API}/{quote(sheet_id, safe='')}/values:batchUpdate",
            headers={"Authorization": f"Bearer {token}"},
            json={"valueInputOption": "USER_ENTERED", "data": data_payload},
        )
        if res.status_code >= 400:
            raise RuntimeError(f"Google Sheets write-back failed: {res.text}")

    now_iso = datetime.now(timezone.utc).isoformat()
    updated = update_settings({"lastSheetPush": now_iso})
    return {"pushed": target_tabs, "skipped": False, "settings": updated}


async def safe_writeback_tabs(tabs: list[str]) -> None:
    """Non-blocking helper used by FastAPI BackgroundTasks on mutations."""
    settings = get_settings()
    if not settings.get("autoWritebackSheet", True):
        return
    try:
        await push_tabs_to_google_sheet(tabs)
    except Exception:
        # Keep local UX resilient even if offline or rate-limited
        pass


async def sync_sheet_from_google() -> dict[str, Any]:
    token = await get_valid_access_token()
    if not token:
        raise RuntimeError("Google account or Service Account not connected")
    settings = get_settings()
    sheet_id = settings["sheetId"]
    if not sheet_id:
        raise RuntimeError("No Jarla Sheet ID configured in Settings")

    ranges = [
        "Activity Bank!A1:D200",
        "Viewing Backlog!A1:C200",
        "Freezer Contents!A1:B200",
        "Purchases!A1:C200",
        "Carlas Tea Catalog!A1:E200",
    ]
    async with httpx.AsyncClient(timeout=30) as client:
        res = await client.get(
            f"{GOOGLE_SHEETS_API}/{quote(sheet_id, safe='')}/values:batchGet",
            params=[("ranges", r) for r in ranges],
            headers={"Authorization": f"Bearer {token}"},
        )
        if res.status_code >= 400:
            raise RuntimeError(f"Google Sheets sync failed: {res.text}")
        value_ranges = res.json().get("valueRanges", [])

    by_tab: dict[str, list[list[str]]] = {}
    for vr in value_ranges:
        tab = vr.get("range", "").split("!")[0].strip("'")
        by_tab[tab] = vr.get("values", [])

    now_iso = datetime.now(timezone.utc).isoformat()
    counts = {"activities": 0, "viewing": 0, "freezer": 0, "purchases": 0, "teas": 0}
    categories = ["Outdoorsy", "At Homey", "Datesy", "Foody"]

    with get_conn() as conn:
        existing_acts = {
            f"{r['category']}::{r['t']}"
            for r in conn.execute(
                "SELECT lower(title) as t, category FROM sheet_activities"
            ).fetchall()
        }
        for row in by_tab.get("Activity Bank", [])[1:]:
            for idx, cat in enumerate(categories):
                title = (row[idx] if idx < len(row) else "").strip()
                if not title:
                    continue
                key = f"{cat}::{title.lower()}"
                if key not in existing_acts:
                    conn.execute(
                        "INSERT INTO sheet_activities (id, title, category, owner_lean, created_at) VALUES (?, ?, ?, ?, ?)",
                        (str(uuid.uuid4()), title, cat, infer_owner_lean(title, cat), now_iso),
                    )
                    existing_acts.add(key)
                    counts["activities"] += 1

        existing_view = {
            r["t"] for r in conn.execute("SELECT lower(title) as t FROM sheet_viewing").fetchall()
        }
        for row in by_tab.get("Viewing Backlog", []):
            title = (row[0] if row else "").strip()
            if title and title.lower() not in existing_view:
                status = (row[1] if len(row) > 1 and row[1] in ("backlog", "watching", "finished") else "backlog")
                conn.execute(
                    "INSERT INTO sheet_viewing (id, title, status, picked_by, created_at) VALUES (?, ?, ?, 'both', ?)",
                    (str(uuid.uuid4()), title, status, now_iso),
                )
                existing_view.add(title.lower())
                counts["viewing"] += 1

        existing_freezer = {
            r["t"] for r in conn.execute("SELECT lower(item) as t FROM sheet_freezer").fetchall()
        }
        for row in by_tab.get("Freezer Contents", []):
            item = (row[0] if row else "").strip()
            if item and item.lower() not in existing_freezer:
                in_stock = 0 if (len(row) > 1 and row[1].strip().lower() == "used") else 1
                conn.execute(
                    "INSERT INTO sheet_freezer (id, item, quantity_note, in_stock, created_at) VALUES (?, ?, '', ?, ?)",
                    (str(uuid.uuid4()), item, in_stock, now_iso),
                )
                existing_freezer.add(item.lower())
                counts["freezer"] += 1

        existing_purch = {
            r["t"] for r in conn.execute("SELECT lower(item) as t FROM sheet_purchases").fetchall()
        }
        for row in by_tab.get("Purchases", []):
            item = (row[0] if row else "").strip()
            if item and item.lower() not in existing_purch:
                status = (row[1] if len(row) > 1 and row[1] in ("wishlist", "planned", "bought") else "wishlist")
                prio = (row[2] if len(row) > 2 and row[2] in ("low", "medium", "high") else "medium")
                conn.execute(
                    "INSERT INTO sheet_purchases (id, item, priority, status, created_at) VALUES (?, ?, ?, ?, ?)",
                    (str(uuid.uuid4()), item, prio, status, now_iso),
                )
                existing_purch.add(item.lower())
                counts["purchases"] += 1

        existing_teas = {
            r["t"] for r in conn.execute("SELECT lower(name) as t FROM sheet_teas").fetchall()
        }
        for row in by_tab.get("Carlas Tea Catalog", [])[1:]:
            name = (row[0] if row else "").strip()
            if name and name.lower() not in existing_teas:
                conn.execute(
                    """
                    INSERT INTO sheet_teas
                      (id, name, tea_type, delivery_method, caffeine, flavor_profile, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(uuid.uuid4()),
                        name,
                        (row[1] if len(row) > 1 else "").strip(),
                        (row[2] if len(row) > 2 else "").strip(),
                        (row[3] if len(row) > 3 else "").strip(),
                        (row[4] if len(row) > 4 else "").strip(),
                        now_iso,
                    ),
                )
                existing_teas.add(name.lower())
                counts["teas"] += 1

    updated = update_settings({"lastSheetSync": now_iso})
    return {**counts, "settings": updated}
