from __future__ import annotations

import re
from datetime import date, timedelta
from typing import Any

from .db import get_conn, get_settings, rows_to_dicts


def parse_date(date_str: str) -> date:
    y, m, d = (int(p) for p in date_str[:10].split("-"))
    return date(y, m, d)


def add_days(date_str: str, days: int) -> str:
    return (parse_date(date_str) + timedelta(days=days)).isoformat()


def today_str() -> str:
    return date.today().isoformat()


def compute_sprint_for_date(
    date_str: str, settings: dict[str, Any] | None = None
) -> dict[str, Any]:
    cfg = settings or get_settings()
    anchor = parse_date(cfg["sprintAnchorDate"])
    target = parse_date(date_str)
    length = int(cfg["sprintLengthDays"])
    per_block = int(cfg["sprintsPerBlock"])

    diff_days = (target - anchor).days
    sprint_num = max(1, (diff_days // length) + 1)
    block_num = ((sprint_num - 1) // per_block) + 1
    start = add_days(cfg["sprintAnchorDate"], (sprint_num - 1) * length)
    end = add_days(start, length - 1)
    day_in_sprint = max(0, (target - parse_date(start)).days)
    week = "A" if day_in_sprint < (length // 2) else "B"

    return {
        "code": f"B{block_num}S{sprint_num}",
        "block_num": block_num,
        "sprint_num": sprint_num,
        "start_date": start,
        "end_date": end,
        "week": week,
    }


def ensure_sprints_exist(
    total_sprints: int = 20, settings: dict[str, Any] | None = None
) -> list[dict[str, Any]]:
    cfg = settings or get_settings()
    today = today_str()
    cur_meta = compute_sprint_for_date(today, cfg)
    needed = max(total_sprints, cur_meta["sprint_num"] + 6)
    length = int(cfg["sprintLengthDays"])
    per_block = int(cfg["sprintsPerBlock"])

    with get_conn() as conn:
        existing_codes = {
            r["code"] for r in conn.execute("SELECT code FROM sprints").fetchall()
        }
        for s in range(1, needed + 1):
            block_num = ((s - 1) // per_block) + 1
            code = f"B{block_num}S{s}"
            if code in existing_codes:
                continue
            start = add_days(cfg["sprintAnchorDate"], (s - 1) * length)
            end = add_days(start, length - 1)
            is_cleanser = (s % per_block) == 0
            conn.execute(
                """
                INSERT OR IGNORE INTO sprints
                  (code, block_num, sprint_num, start_date, end_date, sprint_type, quota_target, theme, notes)
                VALUES (?, ?, ?, ?, ?, ?, ?, '', '')
                """,
                (
                    code,
                    block_num,
                    s,
                    start,
                    end,
                    "pallet_cleanser" if is_cleanser else "regular",
                    cfg["palletCleanserQuota"] if is_cleanser else cfg["defaultQuota"],
                ),
            )
        all_rows = rows_to_dicts(
            conn.execute("SELECT * FROM sprints ORDER BY sprint_num ASC").fetchall()
        )

    out: list[dict[str, Any]] = []
    for s in all_rows:
        is_current = s["start_date"] <= today <= s["end_date"]
        week_b_start = add_days(s["start_date"], length // 2)
        s["week_a_start"] = s["start_date"]
        s["week_b_start"] = week_b_start
        s["is_current"] = is_current
        s["current_week"] = ("A" if today < week_b_start else "B") if is_current else None
        out.append(s)
    return out


def classify_calendar_event(
    summary: str, color_id: str = "", noise_keywords: list[str] | None = None
) -> tuple[str, int]:
    lower = (summary or "").lower().strip()
    kws = noise_keywords or []

    if re.match(r"^b\d+s\d+w[ab]$", lower):
        return ("sprint_marker", 1)
    if "jarla time" in lower:
        return ("jarla_time", 0)
    if "doing the work" in lower:
        return ("doing_the_work", 0)
    if "morning walk" in lower:
        return ("walk", 0)
    if "in office" in lower:
        return ("office", 1)
    if "stairmaster" in lower or "morning climb" in lower:
        return ("fitness", 1)
    if any(kw and kw.lower() in lower for kw in kws):
        return ("errand", 1)
    if color_id == "4":
        return ("errand", 1)
    if color_id in ("1", "7"):
        return ("office", 1)
    if any(
        hint in lower
        for hint in (
            "digimon",
            "carlafer",
            "carla @",
            "gyals",
            "climbing trip",
            "austin trip james",
            "spirit island",
        )
    ):
        return ("solo_hint", 0)
    if color_id in ("5", "9"):
        return ("outing_candidate", 0)
    if color_id in ("3", "11"):
        return ("solo_hint", 0)
    return ("outing_candidate", 0)


def infer_owner_lean(title: str, category: str) -> str:
    lower = title.lower()
    if any(
        k in lower
        for k in ("climb", "walk", "gaming", "arcade", "round1", "video game", "disc golf")
    ):
        return "james"
    if any(
        k in lower
        for k in (
            "movie theater",
            "museum",
            "dma",
            "nasher",
            "opera",
            "tulip",
            "perfume",
            "painting",
            "pottery",
            "figure drawing",
            "mall",
        )
    ):
        return "carla"
    if category == "Foody":
        return "both"
    return "both"
