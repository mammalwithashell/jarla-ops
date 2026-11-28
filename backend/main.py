from __future__ import annotations

import asyncio
import json
import os
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote

from dotenv import load_dotenv
from fastapi import BackgroundTasks, FastAPI, HTTPException, Query
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

load_dotenv()

from .automation import automation_loop, run_automation_cycle
from .db import get_conn, get_settings, init_db, rows_to_dicts, update_settings
from .google_client import (
    ALL_SHEET_TABS,
    build_google_auth_url,
    create_google_calendar_event,
    disconnect_google,
    ensure_upcoming_sprint_markers,
    exchange_code_for_tokens,
    get_oauth_status,
    list_google_calendars,
    push_tabs_to_google_sheet,
    safe_writeback_tabs,
    sync_calendar_from_google,
    sync_sheet_from_google,
    update_calendar_event_description,
)
from .seed import seed_database_if_empty
from .sprints import (
    add_days,
    classify_calendar_event,
    compute_sprint_for_date,
    ensure_sprints_exist,
    infer_owner_lean,
    today_str,
)

APP_URL = os.getenv("APP_URL", "http://localhost:5173")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    seed_database_if_empty()
    worker = asyncio.create_task(automation_loop())
    try:
        yield
    finally:
        worker.cancel()
        try:
            await worker
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title="Jarla Ops API",
    version="1.1.0",
    description="Relationship sprints, Doing The Work sessions, outing retrospectives, and two-way Google Calendar + Sheets automation.",
    lifespan=lifespan,
)


# ==================== PYDANTIC SCHEMAS ====================


class CalendarEventCreate(BaseModel):
    summary: str
    startTime: str
    endTime: str
    description: str = ""
    location: str = ""
    colorId: str = "5"


class SprintMarkersRequest(BaseModel):
    count: int = Field(default=4, ge=1, le=12)


class AttachJarlaTimeRequest(BaseModel):
    activityTitle: str
    note: str = ""


class SyncDtwAgendaRequest(BaseModel):
    sessionId: str


class TriageOutingRequest(BaseModel):
    calendarEventId: str
    title: str
    date: str
    status: str
    outingType: str = "date"
    countsTowardQuota: bool = True
    isHighlight: bool = False
    highlightNote: str = ""
    vibe: str = ""
    location: str = ""
    activityBankItemId: str | None = None


class MissingOutingRequest(BaseModel):
    title: str
    date: str
    outingType: str = "date"
    countsTowardQuota: bool = True
    isHighlight: bool = False
    highlightNote: str = ""
    vibe: str = ""
    location: str = ""
    activityBankItemId: str | None = None


class OutingPatch(BaseModel):
    title: str | None = None
    outingType: str | None = None
    countsTowardQuota: bool | None = None
    isHighlight: bool | None = None
    highlightNote: str | None = None
    vibe: str | None = None
    location: str | None = None


class SprintPatch(BaseModel):
    sprint_type: str | None = None
    quota_target: int | None = None
    theme: str | None = None
    notes: str | None = None
    vetoes_james_used: int | None = None
    vetoes_carla_used: int | None = None


class SessionCreate(BaseModel):
    date: str | None = None
    sprint_code: str | None = None
    agenda_topics: list[dict[str, Any]] | None = None


class SessionPatch(BaseModel):
    status: str | None = None
    james_mood: int | None = None
    james_note: str | None = None
    carla_mood: int | None = None
    carla_note: str | None = None
    agenda_topics: list[dict[str, Any]] | None = None
    went_well: str | None = None
    could_improve: str | None = None
    action_items: list[dict[str, Any]] | None = None
    next_sprint_plan: str | None = None


class ActivityCreate(BaseModel):
    title: str
    category: str = "Datesy"
    owner_lean: str | None = None
    notes: str = ""


class ActivityPatch(BaseModel):
    title: str | None = None
    category: str | None = None
    owner_lean: str | None = None
    times_done: int | None = None
    last_done_date: str | None = None
    notes: str | None = None
    is_vetoed: int | bool | None = None
    vetoed_by: str | None = None


class ViewingCreate(BaseModel):
    title: str
    picked_by: str = "both"
    notes: str = ""


class ViewingPatch(BaseModel):
    title: str | None = None
    status: str | None = None
    picked_by: str | None = None
    notes: str | None = None


class FreezerCreate(BaseModel):
    item: str
    quantity_note: str = ""


class FreezerPatch(BaseModel):
    item: str | None = None
    quantity_note: str | None = None
    in_stock: int | bool | None = None


class PurchaseCreate(BaseModel):
    item: str
    priority: str = "medium"
    notes: str = ""


class PurchasePatch(BaseModel):
    item: str | None = None
    priority: str | None = None
    status: str | None = None
    notes: str | None = None


class TeaCreate(BaseModel):
    name: str
    tea_type: str = ""
    delivery_method: str = ""
    caffeine: str = ""
    flavor_profile: str = ""
    rating: int = 0
    notes: str = ""


# ==================== HELPERS ====================


def get_enriched_sprints() -> list[dict[str, Any]]:
    settings = get_settings()
    sprints = ensure_sprints_exist(20, settings)
    with get_conn() as conn:
        logs = rows_to_dicts(
            conn.execute(
                "SELECT sprint_code, status, counts_toward_quota, is_highlight FROM outing_logs"
            ).fetchall()
        )
        events = rows_to_dicts(
            conn.execute(
                """
                SELECT start_time FROM calendar_events
                WHERE is_routine_noise = 0 AND event_category != 'doing_the_work'
                """
            ).fetchall()
        )

    by_sprint: dict[str, dict[str, int]] = {}
    for l in logs:
        cur = by_sprint.setdefault(
            l["sprint_code"], {"confirmed": 0, "quota_count": 0, "highlights": 0}
        )
        if l["status"] == "confirmed":
            cur["confirmed"] += 1
            if l["counts_toward_quota"]:
                cur["quota_count"] += 1
            if l["is_highlight"]:
                cur["highlights"] += 1

    for s in sprints:
        stats = by_sprint.get(s["code"], {"confirmed": 0, "quota_count": 0, "highlights": 0})
        scheduled = sum(
            1 for e in events if s["start_date"] <= e["start_time"][:10] <= s["end_date"]
        )
        s["confirmed_outings"] = stats["confirmed"]
        s["quota_completed"] = stats["quota_count"]
        s["highlights_count"] = stats["highlights"]
        s["scheduled_candidates"] = scheduled
    return sprints


def parse_session_row(row: dict[str, Any]) -> dict[str, Any]:
    row["agenda_topics"] = json.loads(row.get("agenda_topics") or "[]")
    row["action_items"] = json.loads(row.get("action_items") or "[]")
    return row


# ==================== API ENDPOINTS ====================


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/bootstrap")
def bootstrap() -> dict[str, Any]:
    settings = get_settings()
    sprints = get_enriched_sprints()
    today = today_str()
    current_sprint = next((s for s in sprints if s.get("is_current")), sprints[-1])

    with get_conn() as conn:
        activities = rows_to_dicts(
            conn.execute("SELECT * FROM sheet_activities ORDER BY category ASC, title ASC").fetchall()
        )
        viewing = rows_to_dicts(
            conn.execute("SELECT * FROM sheet_viewing ORDER BY created_at ASC").fetchall()
        )
        freezer = rows_to_dicts(
            conn.execute("SELECT * FROM sheet_freezer ORDER BY in_stock DESC, item ASC").fetchall()
        )
        purchases = rows_to_dicts(
            conn.execute("SELECT * FROM sheet_purchases ORDER BY status ASC, item ASC").fetchall()
        )
        teas = rows_to_dicts(conn.execute("SELECT * FROM sheet_teas ORDER BY name ASC").fetchall())
        sessions = [
            parse_session_row(r)
            for r in rows_to_dicts(
                conn.execute(
                    "SELECT * FROM work_sessions ORDER BY date DESC, updated_at DESC"
                ).fetchall()
            )
        ]
        upcoming_anchors = rows_to_dicts(
            conn.execute(
                """
                SELECT * FROM calendar_events
                WHERE substr(start_time, 1, 10) >= ?
                  AND event_category IN ('jarla_time', 'doing_the_work', 'walk')
                ORDER BY start_time ASC
                LIMIT 10
                """,
                (today,),
            ).fetchall()
        )
        recent_highlights = rows_to_dicts(
            conn.execute(
                """
                SELECT * FROM outing_logs
                WHERE status = 'confirmed' AND is_highlight = 1
                ORDER BY date DESC LIMIT 12
                """
            ).fetchall()
        )
        total_confirmed = conn.execute(
            "SELECT COUNT(*) FROM outing_logs WHERE status = 'confirmed'"
        ).fetchone()[0]

    return {
        "today": today,
        "settings": settings,
        "oauth": get_oauth_status(),
        "sprints": sprints,
        "currentSprint": current_sprint,
        "activities": activities,
        "viewing": viewing,
        "freezer": freezer,
        "purchases": purchases,
        "teas": teas,
        "sessions": sessions,
        "upcomingAnchors": upcoming_anchors,
        "recentHighlights": recent_highlights,
        "totalConfirmedOutings": total_confirmed,
    }


# --- Calendar & Smart Ritual Automation ---


@app.get("/api/calendar")
def get_calendar(
    start: str = Query(default="2026-01-01"),
    end: str = Query(default="2027-12-31"),
    includeNoise: bool = Query(default=False),
) -> dict[str, Any]:
    noise_clause = "" if includeNoise else "AND e.is_routine_noise = 0"
    with get_conn() as conn:
        events = rows_to_dicts(
            conn.execute(
                f"""
                SELECT e.*,
                       o.id as outing_id,
                       o.status as triage_status,
                       o.outing_type as triage_outing_type,
                       o.counts_toward_quota as triage_counts_quota,
                       o.is_highlight as triage_is_highlight,
                       o.highlight_note as triage_highlight_note,
                       o.vibe as triage_vibe
                FROM calendar_events e
                LEFT JOIN outing_logs o ON o.calendar_event_id = e.id
                WHERE substr(e.start_time, 1, 10) >= ?
                  AND substr(e.start_time, 1, 10) <= ?
                  {noise_clause}
                ORDER BY e.start_time ASC
                """,
                (start, end),
            ).fetchall()
        )
    return {"events": events}


@app.post("/api/calendar/events")
async def create_calendar_event(payload: CalendarEventCreate) -> dict[str, Any]:
    return await create_google_calendar_event(
        summary=payload.summary.strip(),
        start_time=payload.startTime,
        end_time=payload.endTime,
        description=payload.description.strip(),
        location=payload.location.strip(),
        color_id=payload.colorId,
    )


@app.post("/api/calendar/sprint-markers")
async def create_sprint_markers(payload: SprintMarkersRequest) -> dict[str, Any]:
    return await ensure_upcoming_sprint_markers(payload.count)


@app.post("/api/calendar/attach-jarla-time")
async def attach_to_next_jarla_time(payload: AttachJarlaTimeRequest) -> dict[str, Any]:
    """Attach a picked activity directly to the upcoming Jarla Time calendar event description."""
    today = today_str()
    with get_conn() as conn:
        nxt = conn.execute(
            """
            SELECT id, summary, start_time, description FROM calendar_events
            WHERE event_category = 'jarla_time' AND substr(start_time, 1, 10) >= ?
            ORDER BY start_time ASC LIMIT 1
            """,
            (today,),
        ).fetchone()
    if not nxt:
        raise HTTPException(status_code=404, detail="No upcoming Jarla Time event found")

    existing_desc = (nxt["description"] or "").strip()
    addition = f"- {payload.activityTitle.strip()}"
    if payload.note.strip():
        addition += f" ({payload.note.strip()})"
    new_desc = f"{existing_desc}\n{addition}".strip() if existing_desc else addition

    synced = await update_calendar_event_description(nxt["id"], new_desc)
    return {
        "eventId": nxt["id"],
        "date": nxt["start_time"][:10],
        "description": new_desc,
        "syncedToGoogle": synced,
    }


@app.post("/api/calendar/sync-dtw-agenda")
async def sync_dtw_agenda(payload: SyncDtwAgendaRequest) -> dict[str, Any]:
    """Write a Doing The Work session's agenda topics into the upcoming Doing The Work invite."""
    today = today_str()
    with get_conn() as conn:
        sess = conn.execute(
            "SELECT * FROM work_sessions WHERE id = ?", (payload.sessionId,)
        ).fetchone()
        if not sess:
            raise HTTPException(status_code=404, detail="Session not found")
        nxt = conn.execute(
            """
            SELECT id, start_time FROM calendar_events
            WHERE event_category = 'doing_the_work' AND substr(start_time, 1, 10) >= ?
            ORDER BY start_time ASC LIMIT 1
            """,
            (today,),
        ).fetchone()
    if not nxt:
        raise HTTPException(status_code=404, detail="No upcoming Doing The Work event found")

    topics = json.loads(sess["agenda_topics"] or "[]")
    lines = [f"Jarla Ops Agenda ({sess['sprint_code']}):"]
    for t in topics:
        mark = "[x]" if t.get("discussed") else "[ ]"
        lines.append(f"{mark} {t.get('text', '')}")
    new_desc = "\n".join(lines)
    synced = await update_calendar_event_description(nxt["id"], new_desc)
    return {
        "eventId": nxt["id"],
        "date": nxt["start_time"][:10],
        "description": new_desc,
        "syncedToGoogle": synced,
    }


# --- Retrospective & Outing Log (with automatic Sheet write-back) ---


@app.get("/api/retro")
def get_retro(
    start: str | None = Query(default=None),
    end: str | None = Query(default=None),
) -> dict[str, Any]:
    settings = get_settings()
    today = today_str()
    range_start = start or add_days(today, -28)
    range_end = end or today

    with get_conn() as conn:
        all_events = rows_to_dicts(
            conn.execute(
                """
                SELECT e.*,
                       o.id as outing_id,
                       o.status as triage_status,
                       o.outing_type as triage_outing_type,
                       o.counts_toward_quota as triage_counts_quota,
                       o.is_highlight as triage_is_highlight,
                       o.highlight_note as triage_highlight_note,
                       o.vibe as triage_vibe,
                       o.activity_bank_item_id as triage_activity_id
                FROM calendar_events e
                LEFT JOIN outing_logs o ON o.calendar_event_id = e.id
                WHERE substr(e.start_time, 1, 10) >= ?
                  AND substr(e.start_time, 1, 10) <= ?
                  AND e.event_category NOT IN ('sprint_marker', 'doing_the_work')
                ORDER BY e.start_time DESC
                """,
                (range_start, range_end),
            ).fetchall()
        )
        manual_outings = rows_to_dicts(
            conn.execute(
                """
                SELECT * FROM outing_logs
                WHERE calendar_event_id IS NULL
                  AND date >= ? AND date <= ?
                ORDER BY date DESC, created_at DESC
                """,
                (range_start, range_end),
            ).fetchall()
        )

    candidates = [e for e in all_events if not e["is_routine_noise"]]
    routine_hidden = [e for e in all_events if e["is_routine_noise"]]
    confirmed_cal = [e for e in all_events if e.get("triage_status") == "confirmed"]

    quota_count = sum(1 for e in confirmed_cal if e.get("triage_counts_quota")) + sum(
        1 for m in manual_outings if m["status"] == "confirmed" and m["counts_toward_quota"]
    )
    highlights_count = sum(1 for e in confirmed_cal if e.get("triage_is_highlight")) + sum(
        1 for m in manual_outings if m["status"] == "confirmed" and m["is_highlight"]
    )
    pending_count = sum(1 for e in candidates if not e.get("triage_status"))
    sprints_covered = list(
        dict.fromkeys(
            compute_sprint_for_date(e["start_time"][:10], settings)["code"] for e in candidates
        )
    )

    return {
        "range": {"start": range_start, "end": range_end},
        "candidates": candidates,
        "routineHidden": routine_hidden,
        "manualOutings": manual_outings,
        "stats": {
            "totalCandidates": len(candidates),
            "pendingCount": pending_count,
            "confirmedCount": len(confirmed_cal) + len(manual_outings),
            "quotaCount": quota_count,
            "highlightsCount": highlights_count,
            "routineHiddenCount": len(routine_hidden),
            "sprintsCovered": sprints_covered,
        },
    }


@app.post("/api/outings/triage")
def triage_outing(
    payload: TriageOutingRequest, background_tasks: BackgroundTasks
) -> dict[str, Any]:
    settings = get_settings()
    date_only = payload.date[:10]
    sprint = compute_sprint_for_date(date_only, settings)
    now_iso = datetime.now(timezone.utc).isoformat()

    with get_conn() as conn:
        existing = conn.execute(
            "SELECT id, activity_bank_item_id FROM outing_logs WHERE calendar_event_id = ?",
            (payload.calendarEventId,),
        ).fetchone()
        outing_id = existing["id"] if existing else str(uuid.uuid4())
        effective_quota = (
            (1 if payload.countsTowardQuota else 0) if payload.status == "confirmed" else 0
        )
        effective_highlight = (
            (1 if payload.isHighlight else 0) if payload.status == "confirmed" else 0
        )

        conn.execute(
            """
            INSERT INTO outing_logs
              (id, calendar_event_id, title, date, sprint_code, status, outing_type,
               counts_toward_quota, is_highlight, highlight_note, vibe, location,
               activity_bank_item_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(calendar_event_id) DO UPDATE SET
              title = excluded.title,
              date = excluded.date,
              sprint_code = excluded.sprint_code,
              status = excluded.status,
              outing_type = excluded.outing_type,
              counts_toward_quota = excluded.counts_toward_quota,
              is_highlight = excluded.is_highlight,
              highlight_note = excluded.highlight_note,
              vibe = excluded.vibe,
              location = excluded.location,
              activity_bank_item_id = excluded.activity_bank_item_id,
              updated_at = excluded.updated_at
            """,
            (
                outing_id,
                payload.calendarEventId,
                payload.title,
                date_only,
                sprint["code"],
                payload.status,
                payload.outingType,
                effective_quota,
                effective_highlight,
                payload.highlightNote,
                payload.vibe,
                payload.location,
                payload.activityBankItemId,
                now_iso,
                now_iso,
            ),
        )
        prev_act_id = existing["activity_bank_item_id"] if existing else None
        if (
            payload.status == "confirmed"
            and payload.activityBankItemId
            and payload.activityBankItemId != prev_act_id
        ):
            conn.execute(
                "UPDATE sheet_activities SET times_done = times_done + 1, last_done_date = ? WHERE id = ?",
                (date_only, payload.activityBankItemId),
            )
        saved = dict(conn.execute("SELECT * FROM outing_logs WHERE id = ?", (outing_id,)).fetchone())

    background_tasks.add_task(safe_writeback_tabs, ["Outing Log", "Sprints"])
    return {"outing": saved}


@app.post("/api/outings")
def add_missing_outing(
    payload: MissingOutingRequest, background_tasks: BackgroundTasks
) -> dict[str, Any]:
    settings = get_settings()
    date_only = payload.date[:10]
    sprint = compute_sprint_for_date(date_only, settings)
    outing_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()

    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO outing_logs
              (id, calendar_event_id, title, date, sprint_code, status, outing_type,
               counts_toward_quota, is_highlight, highlight_note, vibe, location,
               activity_bank_item_id, created_at, updated_at)
            VALUES (?, NULL, ?, ?, ?, 'confirmed', ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                outing_id,
                payload.title.strip(),
                date_only,
                sprint["code"],
                payload.outingType,
                1 if payload.countsTowardQuota else 0,
                1 if payload.isHighlight else 0,
                payload.highlightNote,
                payload.vibe,
                payload.location,
                payload.activityBankItemId,
                now_iso,
                now_iso,
            ),
        )
        if payload.activityBankItemId:
            conn.execute(
                "UPDATE sheet_activities SET times_done = times_done + 1, last_done_date = ? WHERE id = ?",
                (date_only, payload.activityBankItemId),
            )
        saved = dict(conn.execute("SELECT * FROM outing_logs WHERE id = ?", (outing_id,)).fetchone())

    background_tasks.add_task(safe_writeback_tabs, ["Outing Log", "Sprints"])
    return {"outing": saved}


@app.get("/api/outings")
def list_outings(
    highlightsOnly: bool = Query(default=False),
    sprint: str = Query(default=""),
) -> dict[str, Any]:
    where = ["status = 'confirmed'"]
    params: list[Any] = []
    if highlightsOnly:
        where.append("is_highlight = 1")
    if sprint:
        where.append("sprint_code = ?")
        params.append(sprint)
    with get_conn() as conn:
        outings = rows_to_dicts(
            conn.execute(
                f"SELECT * FROM outing_logs WHERE {' AND '.join(where)} ORDER BY date DESC, created_at DESC",
                params,
            ).fetchall()
        )
    return {"outings": outings}


@app.patch("/api/outings/{outing_id}")
def patch_outing(
    outing_id: str, payload: OutingPatch, background_tasks: BackgroundTasks
) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM outing_logs WHERE id = ?", (outing_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Outing not found")
        cur = dict(existing)
        conn.execute(
            """
            UPDATE outing_logs SET
              title = ?, outing_type = ?, counts_toward_quota = ?, is_highlight = ?,
              highlight_note = ?, vibe = ?, location = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                payload.title if payload.title is not None else cur["title"],
                payload.outingType if payload.outingType is not None else cur["outing_type"],
                (1 if payload.countsTowardQuota else 0)
                if payload.countsTowardQuota is not None
                else cur["counts_toward_quota"],
                (1 if payload.isHighlight else 0)
                if payload.isHighlight is not None
                else cur["is_highlight"],
                payload.highlightNote
                if payload.highlightNote is not None
                else cur["highlight_note"],
                payload.vibe if payload.vibe is not None else cur["vibe"],
                payload.location if payload.location is not None else cur["location"],
                datetime.now(timezone.utc).isoformat(),
                outing_id,
            ),
        )
        updated = dict(
            conn.execute("SELECT * FROM outing_logs WHERE id = ?", (outing_id,)).fetchone()
        )
    background_tasks.add_task(safe_writeback_tabs, ["Outing Log", "Sprints"])
    return {"outing": updated}


@app.delete("/api/outings/{outing_id}")
def delete_outing(outing_id: str, background_tasks: BackgroundTasks) -> dict[str, bool]:
    with get_conn() as conn:
        conn.execute("DELETE FROM outing_logs WHERE id = ?", (outing_id,))
    background_tasks.add_task(safe_writeback_tabs, ["Outing Log", "Sprints"])
    return {"ok": True}


# --- Sprints ---


@app.patch("/api/sprints/{code}")
def patch_sprint(
    code: str, payload: SprintPatch, background_tasks: BackgroundTasks
) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM sprints WHERE code = ?", (code,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Sprint not found")
        cur = dict(existing)
        conn.execute(
            """
            UPDATE sprints SET
              sprint_type = ?, quota_target = ?, theme = ?, notes = ?,
              vetoes_james_used = ?, vetoes_carla_used = ?
            WHERE code = ?
            """,
            (
                payload.sprint_type if payload.sprint_type is not None else cur["sprint_type"],
                payload.quota_target if payload.quota_target is not None else cur["quota_target"],
                payload.theme if payload.theme is not None else cur["theme"],
                payload.notes if payload.notes is not None else cur["notes"],
                payload.vetoes_james_used
                if payload.vetoes_james_used is not None
                else cur["vetoes_james_used"],
                payload.vetoes_carla_used
                if payload.vetoes_carla_used is not None
                else cur["vetoes_carla_used"],
                code,
            ),
        )
    background_tasks.add_task(safe_writeback_tabs, ["Sprints"])
    return {"sprints": get_enriched_sprints()}


# --- Doing The Work Sessions ---


@app.post("/api/sessions")
def create_session(
    background_tasks: BackgroundTasks, payload: SessionCreate | None = None
) -> dict[str, Any]:
    body = payload or SessionCreate()
    settings = get_settings()
    sess_date = body.date or today_str()
    sprint_code = body.sprint_code or compute_sprint_for_date(sess_date, settings)["code"]

    with get_conn() as conn:
        nearby = conn.execute(
            """
            SELECT id, description FROM calendar_events
            WHERE event_category = 'doing_the_work'
              AND substr(start_time, 1, 10) >= ?
              AND substr(start_time, 1, 10) <= ?
            ORDER BY start_time ASC LIMIT 1
            """,
            (add_days(sess_date, -7), add_days(sess_date, 10)),
        ).fetchone()

        if body.agenda_topics is not None:
            topics = body.agenda_topics
        elif nearby and (nearby["description"] or "").strip():
            topics = [
                {
                    "id": str(uuid.uuid4()),
                    "text": line.lstrip("-*•[]xX ").strip(),
                    "owner": "both",
                    "discussed": False,
                }
                for line in nearby["description"].splitlines()
                if line.strip() and not line.lower().startswith("jarla ops agenda")
            ]
        else:
            topics = [
                {
                    "id": str(uuid.uuid4()),
                    "text": "How has our energy & balance felt this sprint?",
                    "owner": "both",
                    "discussed": False,
                },
                {
                    "id": str(uuid.uuid4()),
                    "text": "Review last sprint outings & star our highlights",
                    "owner": "both",
                    "discussed": False,
                },
                {
                    "id": str(uuid.uuid4()),
                    "text": "Lock in dates & Jarla Time plans for the next sprint",
                    "owner": "both",
                    "discussed": False,
                },
            ]

        sid = str(uuid.uuid4())
        now_iso = datetime.now(timezone.utc).isoformat()
        conn.execute(
            """
            INSERT INTO work_sessions
              (id, date, sprint_code, status, james_mood, james_note, carla_mood, carla_note,
               agenda_topics, went_well, could_improve, action_items, next_sprint_plan,
               calendar_event_id, created_at, updated_at)
            VALUES (?, ?, ?, 'in_progress', 4, '', 4, '', ?, '', '', '[]', '', ?, ?, ?)
            """,
            (
                sid,
                sess_date,
                sprint_code,
                json.dumps(topics),
                nearby["id"] if nearby else "",
                now_iso,
                now_iso,
            ),
        )
        created = parse_session_row(
            dict(conn.execute("SELECT * FROM work_sessions WHERE id = ?", (sid,)).fetchone())
        )
    background_tasks.add_task(safe_writeback_tabs, ["Doing The Work"])
    return {"session": created}


@app.patch("/api/sessions/{session_id}")
def patch_session(
    session_id: str, payload: SessionPatch, background_tasks: BackgroundTasks
) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM work_sessions WHERE id = ?", (session_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Session not found")
        cur = dict(existing)
        conn.execute(
            """
            UPDATE work_sessions SET
              status = ?, james_mood = ?, james_note = ?, carla_mood = ?, carla_note = ?,
              agenda_topics = ?, went_well = ?, could_improve = ?, action_items = ?,
              next_sprint_plan = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                payload.status if payload.status is not None else cur["status"],
                payload.james_mood if payload.james_mood is not None else cur["james_mood"],
                payload.james_note if payload.james_note is not None else cur["james_note"],
                payload.carla_mood if payload.carla_mood is not None else cur["carla_mood"],
                payload.carla_note if payload.carla_note is not None else cur["carla_note"],
                json.dumps(payload.agenda_topics)
                if payload.agenda_topics is not None
                else cur["agenda_topics"],
                payload.went_well if payload.went_well is not None else cur["went_well"],
                payload.could_improve
                if payload.could_improve is not None
                else cur["could_improve"],
                json.dumps(payload.action_items)
                if payload.action_items is not None
                else cur["action_items"],
                payload.next_sprint_plan
                if payload.next_sprint_plan is not None
                else cur["next_sprint_plan"],
                datetime.now(timezone.utc).isoformat(),
                session_id,
            ),
        )
        updated = parse_session_row(
            dict(conn.execute("SELECT * FROM work_sessions WHERE id = ?", (session_id,)).fetchone())
        )
    background_tasks.add_task(safe_writeback_tabs, ["Doing The Work"])
    return {"session": updated}


@app.delete("/api/sessions/{session_id}")
def delete_session(session_id: str, background_tasks: BackgroundTasks) -> dict[str, bool]:
    with get_conn() as conn:
        conn.execute("DELETE FROM work_sessions WHERE id = ?", (session_id,))
    background_tasks.add_task(safe_writeback_tabs, ["Doing The Work"])
    return {"ok": True}


# --- Jarla Sheet Tabs (with automatic two-way write-back) ---


@app.post("/api/activities")
def add_activity(
    payload: ActivityCreate, background_tasks: BackgroundTasks
) -> dict[str, Any]:
    title = payload.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="title is required")
    aid = str(uuid.uuid4())
    lean = payload.owner_lean or infer_owner_lean(title, payload.category)
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO sheet_activities (id, title, category, owner_lean, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (aid, title, payload.category, lean, payload.notes, now_iso),
        )
        activity = dict(conn.execute("SELECT * FROM sheet_activities WHERE id = ?", (aid,)).fetchone())

    background_tasks.add_task(safe_writeback_tabs, ["Activity Bank"])
    return {"activity": activity}


@app.patch("/api/activities/{act_id}")
def patch_activity(
    act_id: str, payload: ActivityPatch, background_tasks: BackgroundTasks
) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM sheet_activities WHERE id = ?", (act_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Activity not found")
        cur = dict(existing)
        conn.execute(
            """
            UPDATE sheet_activities SET
              title = ?, category = ?, owner_lean = ?, times_done = ?,
              last_done_date = ?, notes = ?, is_vetoed = ?, vetoed_by = ?
            WHERE id = ?
            """,
            (
                payload.title if payload.title is not None else cur["title"],
                payload.category if payload.category is not None else cur["category"],
                payload.owner_lean if payload.owner_lean is not None else cur["owner_lean"],
                payload.times_done if payload.times_done is not None else cur["times_done"],
                payload.last_done_date
                if payload.last_done_date is not None
                else cur["last_done_date"],
                payload.notes if payload.notes is not None else cur["notes"],
                (1 if payload.is_vetoed else 0)
                if payload.is_vetoed is not None
                else cur["is_vetoed"],
                payload.vetoed_by if payload.vetoed_by is not None else cur["vetoed_by"],
                act_id,
            ),
        )
        updated = dict(conn.execute("SELECT * FROM sheet_activities WHERE id = ?", (act_id,)).fetchone())
    background_tasks.add_task(safe_writeback_tabs, ["Activity Bank"])
    return {"activity": updated}


@app.delete("/api/activities/{act_id}")
def delete_activity(act_id: str, background_tasks: BackgroundTasks) -> dict[str, bool]:
    with get_conn() as conn:
        conn.execute("DELETE FROM sheet_activities WHERE id = ?", (act_id,))
    background_tasks.add_task(safe_writeback_tabs, ["Activity Bank"])
    return {"ok": True}


@app.post("/api/viewing")
def add_viewing(
    payload: ViewingCreate, background_tasks: BackgroundTasks
) -> dict[str, Any]:
    title = payload.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="title is required")
    vid = str(uuid.uuid4())
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO sheet_viewing (id, title, status, picked_by, notes, created_at) VALUES (?, ?, 'backlog', ?, ?, ?)",
            (vid, title, payload.picked_by, payload.notes, datetime.now(timezone.utc).isoformat()),
        )
        item = dict(conn.execute("SELECT * FROM sheet_viewing WHERE id = ?", (vid,)).fetchone())
    background_tasks.add_task(safe_writeback_tabs, ["Viewing Backlog"])
    return {"item": item}


@app.patch("/api/viewing/{vid}")
def patch_viewing(
    vid: str, payload: ViewingPatch, background_tasks: BackgroundTasks
) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM sheet_viewing WHERE id = ?", (vid,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Viewing item not found")
        cur = dict(existing)
        conn.execute(
            "UPDATE sheet_viewing SET title = ?, status = ?, picked_by = ?, notes = ? WHERE id = ?",
            (
                payload.title if payload.title is not None else cur["title"],
                payload.status if payload.status is not None else cur["status"],
                payload.picked_by if payload.picked_by is not None else cur["picked_by"],
                payload.notes if payload.notes is not None else cur["notes"],
                vid,
            ),
        )
        item = dict(conn.execute("SELECT * FROM sheet_viewing WHERE id = ?", (vid,)).fetchone())
    background_tasks.add_task(safe_writeback_tabs, ["Viewing Backlog"])
    return {"item": item}


@app.delete("/api/viewing/{vid}")
def delete_viewing(vid: str, background_tasks: BackgroundTasks) -> dict[str, bool]:
    with get_conn() as conn:
        conn.execute("DELETE FROM sheet_viewing WHERE id = ?", (vid,))
    background_tasks.add_task(safe_writeback_tabs, ["Viewing Backlog"])
    return {"ok": True}


@app.post("/api/household/freezer")
def add_freezer(
    payload: FreezerCreate, background_tasks: BackgroundTasks
) -> dict[str, Any]:
    item_text = payload.item.strip()
    if not item_text:
        raise HTTPException(status_code=400, detail="item is required")
    fid = str(uuid.uuid4())
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO sheet_freezer (id, item, quantity_note, in_stock, created_at) VALUES (?, ?, ?, 1, ?)",
            (fid, item_text, payload.quantity_note, datetime.now(timezone.utc).isoformat()),
        )
        item = dict(conn.execute("SELECT * FROM sheet_freezer WHERE id = ?", (fid,)).fetchone())
    background_tasks.add_task(safe_writeback_tabs, ["Freezer Contents"])
    return {"item": item}


@app.patch("/api/household/freezer/{fid}")
def patch_freezer(
    fid: str, payload: FreezerPatch, background_tasks: BackgroundTasks
) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM sheet_freezer WHERE id = ?", (fid,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Item not found")
        cur = dict(existing)
        conn.execute(
            "UPDATE sheet_freezer SET item = ?, quantity_note = ?, in_stock = ? WHERE id = ?",
            (
                payload.item if payload.item is not None else cur["item"],
                payload.quantity_note
                if payload.quantity_note is not None
                else cur["quantity_note"],
                (1 if payload.in_stock else 0)
                if payload.in_stock is not None
                else cur["in_stock"],
                fid,
            ),
        )
        item = dict(conn.execute("SELECT * FROM sheet_freezer WHERE id = ?", (fid,)).fetchone())
    background_tasks.add_task(safe_writeback_tabs, ["Freezer Contents"])
    return {"item": item}


@app.delete("/api/household/freezer/{fid}")
def delete_freezer(fid: str, background_tasks: BackgroundTasks) -> dict[str, bool]:
    with get_conn() as conn:
        conn.execute("DELETE FROM sheet_freezer WHERE id = ?", (fid,))
    background_tasks.add_task(safe_writeback_tabs, ["Freezer Contents"])
    return {"ok": True}


@app.post("/api/household/purchases")
def add_purchase(
    payload: PurchaseCreate, background_tasks: BackgroundTasks
) -> dict[str, Any]:
    item_text = payload.item.strip()
    if not item_text:
        raise HTTPException(status_code=400, detail="item is required")
    pid = str(uuid.uuid4())
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO sheet_purchases (id, item, priority, status, notes, created_at) VALUES (?, ?, ?, 'wishlist', ?, ?)",
            (pid, item_text, payload.priority, payload.notes, datetime.now(timezone.utc).isoformat()),
        )
        item = dict(conn.execute("SELECT * FROM sheet_purchases WHERE id = ?", (pid,)).fetchone())
    background_tasks.add_task(safe_writeback_tabs, ["Purchases"])
    return {"item": item}


@app.patch("/api/household/purchases/{pid}")
def patch_purchase(
    pid: str, payload: PurchasePatch, background_tasks: BackgroundTasks
) -> dict[str, Any]:
    with get_conn() as conn:
        existing = conn.execute("SELECT * FROM sheet_purchases WHERE id = ?", (pid,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Item not found")
        cur = dict(existing)
        conn.execute(
            "UPDATE sheet_purchases SET item = ?, priority = ?, status = ?, notes = ? WHERE id = ?",
            (
                payload.item if payload.item is not None else cur["item"],
                payload.priority if payload.priority is not None else cur["priority"],
                payload.status if payload.status is not None else cur["status"],
                payload.notes if payload.notes is not None else cur["notes"],
                pid,
            ),
        )
        item = dict(conn.execute("SELECT * FROM sheet_purchases WHERE id = ?", (pid,)).fetchone())
    background_tasks.add_task(safe_writeback_tabs, ["Purchases"])
    return {"item": item}


@app.delete("/api/household/purchases/{pid}")
def delete_purchase(pid: str, background_tasks: BackgroundTasks) -> dict[str, bool]:
    with get_conn() as conn:
        conn.execute("DELETE FROM sheet_purchases WHERE id = ?", (pid,))
    background_tasks.add_task(safe_writeback_tabs, ["Purchases"])
    return {"ok": True}


@app.post("/api/household/teas")
def add_tea(payload: TeaCreate, background_tasks: BackgroundTasks) -> dict[str, Any]:
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="name is required")
    tid = str(uuid.uuid4())
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO sheet_teas
              (id, name, tea_type, delivery_method, caffeine, flavor_profile, rating, notes, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                tid,
                name,
                payload.tea_type,
                payload.delivery_method,
                payload.caffeine,
                payload.flavor_profile,
                payload.rating,
                payload.notes,
                datetime.now(timezone.utc).isoformat(),
            ),
        )
        item = dict(conn.execute("SELECT * FROM sheet_teas WHERE id = ?", (tid,)).fetchone())
    background_tasks.add_task(safe_writeback_tabs, ["Carlas Tea Catalog"])
    return {"item": item}


@app.delete("/api/household/teas/{tid}")
def delete_tea(tid: str, background_tasks: BackgroundTasks) -> dict[str, bool]:
    with get_conn() as conn:
        conn.execute("DELETE FROM sheet_teas WHERE id = ?", (tid,))
    background_tasks.add_task(safe_writeback_tabs, ["Carlas Tea Catalog"])
    return {"ok": True}


@app.patch("/api/settings")
def patch_settings(patch: dict[str, Any]) -> dict[str, Any]:
    updated = update_settings(patch)
    if isinstance(patch.get("noiseKeywords"), list):
        with get_conn() as conn:
            events = conn.execute("SELECT id, summary, color_id FROM calendar_events").fetchall()
            for ev in events:
                cat, noise = classify_calendar_event(
                    ev["summary"], ev["color_id"] or "", updated["noiseKeywords"]
                )
                conn.execute(
                    "UPDATE calendar_events SET event_category = ?, is_routine_noise = ? WHERE id = ?",
                    (cat, noise, ev["id"]),
                )
    return {"settings": updated}


# ==================== GOOGLE OAUTH, SYNC & AUTOMATION ====================


@app.get("/auth/google")
def auth_google() -> RedirectResponse:
    status = get_oauth_status()
    if not status["configured"]:
        raise HTTPException(
            status_code=400,
            detail="Set GOOGLE_SERVICE_ACCOUNT_FILE/JSON or GOOGLE_CLIENT_ID/SECRET in .env.",
        )
    return RedirectResponse(url=build_google_auth_url())


@app.get("/auth/google/callback")
async def auth_google_callback(code: str | None = Query(default=None)) -> RedirectResponse:
    if not code:
        return RedirectResponse(url=f"{APP_URL}/?tab=settings&oauth=missing_code")
    try:
        await exchange_code_for_tokens(code)
        return RedirectResponse(url=f"{APP_URL}/?tab=settings&oauth=connected")
    except Exception as exc:
        return RedirectResponse(url=f"{APP_URL}/?tab=settings&oauth=error&msg={quote(str(exc))}")


@app.post("/auth/google/disconnect")
def auth_google_disconnect() -> dict[str, Any]:
    disconnect_google()
    return {"oauth": get_oauth_status()}


@app.get("/api/google/calendars")
async def api_google_calendars() -> dict[str, Any]:
    try:
        return {"calendars": await list_google_calendars()}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/sync/calendar")
async def api_sync_calendar() -> dict[str, Any]:
    try:
        return await sync_calendar_from_google()
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/sync/sheet")
async def api_sync_sheet() -> dict[str, Any]:
    try:
        return await sync_sheet_from_google()
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/sync/sheet/push")
async def api_push_sheet(tabs: list[str] | None = None) -> dict[str, Any]:
    try:
        return await push_tabs_to_google_sheet(tabs or ALL_SHEET_TABS)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/automation/run")
async def api_run_automation() -> dict[str, Any]:
    return await run_automation_cycle(force=True)


# ==================== PRODUCTION STATIC & PWA SERVING ====================

DIST_DIR = Path.cwd() / "dist"
if DIST_DIR.exists():
    assets_dir = DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        candidate = DIST_DIR / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(DIST_DIR / "index.html")
