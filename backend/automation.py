from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from typing import Any

from .db import get_settings, update_settings
from .google_client import (
    MANAGED_LOG_TABS,
    ensure_upcoming_sprint_markers,
    get_oauth_status,
    push_tabs_to_google_sheet,
    sync_calendar_from_google,
    sync_sheet_from_google,
)

_lock = asyncio.Lock()


async def run_automation_cycle(force: bool = False) -> dict[str, Any]:
    """Run one complete Jarla Ops sync & calendar-stamping cycle."""
    async with _lock:
        settings = get_settings()
        auth = get_oauth_status()
        now_iso = datetime.now(timezone.utc).isoformat()
        parts: list[str] = []

        if not force and not settings.get("autoSyncEnabled", True):
            return {"skipped": True, "summary": "Auto-sync disabled", "settings": settings}

        if not auth["connected"]:
            # Still ensure local sprint markers exist if autoStampMarkers is on
            if force and settings.get("autoStampMarkers", True):
                res = await ensure_upcoming_sprint_markers(
                    int(settings.get("autoStampSprintsAhead", 4))
                )
                summary = (
                    f"Local mode: +{len(res['created'])} markers stamped"
                    if res["created"]
                    else "Local mode: sprint markers already up to date"
                )
                updated = update_settings(
                    {"lastAutoRun": now_iso, "lastAutoSummary": summary, "lastAutoError": ""}
                )
                return {"skipped": False, "summary": summary, "settings": updated}
            return {
                "skipped": True,
                "summary": "Waiting for Google Service Account or OAuth connection",
                "settings": settings,
            }

        try:
            if settings.get("calendarId"):
                cal_res = await sync_calendar_from_google()
                parts.append(f"Pulled {cal_res['synced']} calendar events")

                if settings.get("autoStampMarkers", True):
                    mark_res = await ensure_upcoming_sprint_markers(
                        int(settings.get("autoStampSprintsAhead", 4))
                    )
                    if mark_res["created"] or mark_res["updated"]:
                        parts.append(
                            f"Markers +{len(mark_res['created'])} / ~{len(mark_res['updated'])}"
                        )

            if settings.get("sheetId"):
                sh_res = await sync_sheet_from_google()
                added = (
                    sh_res["activities"]
                    + sh_res["viewing"]
                    + sh_res["freezer"]
                    + sh_res["purchases"]
                    + sh_res["teas"]
                )
                parts.append(f"Sheet pulled (+{added} new)")

                if settings.get("autoWritebackSheet", True):
                    await push_tabs_to_google_sheet(MANAGED_LOG_TABS)
                    parts.append("Updated log tabs")

            summary = " · ".join(parts) if parts else "Everything up to date"
            updated = update_settings(
                {"lastAutoRun": now_iso, "lastAutoSummary": summary, "lastAutoError": ""}
            )
            return {"skipped": False, "summary": summary, "settings": updated}
        except Exception as exc:
            err_msg = str(exc)
            updated = update_settings({"lastAutoRun": now_iso, "lastAutoError": err_msg})
            return {"skipped": False, "error": err_msg, "settings": updated}


async def automation_loop() -> None:
    """Background asyncio task started in FastAPI lifespan."""
    # Gentle startup delay so boot stays instant
    await asyncio.sleep(5)
    while True:
        settings = get_settings()
        interval_mins = max(5, int(settings.get("autoSyncIntervalMinutes", 20)))
        if settings.get("autoSyncEnabled", True):
            await run_automation_cycle(force=False)
        await asyncio.sleep(interval_mins * 60)
