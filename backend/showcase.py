"""Pinned 14-day and 7-day showcase profile protection and timeline anchoring.

Position #1 in every programme (14-Day Journey, Day 14 of 14):
    stu-ananya, mm-diya, me-arjun, fe-aarav
Position #2 in every programme (7-Day Journey, Day 7 of 14):
    stu-rohan, mm-aarav, me-riya, fe-meher
"""
import json
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

logger = logging.getLogger(__name__)

FOURTEEN_DAY_USERS = frozenset({"stu-ananya", "mm-diya", "me-arjun", "fe-aarav"})
SEVEN_DAY_USERS = frozenset({"stu-rohan", "mm-aarav", "me-riya", "fe-meher"})
SHOWCASE_DAYS_AGO = {
    **{uid: 13 for uid in FOURTEEN_DAY_USERS},
    **{uid: 6 for uid in SEVEN_DAY_USERS},
}

DATA_DIR = Path(__file__).resolve().parent / "data"


def is_showcase(user_id: Optional[str]) -> bool:
    """Return True if the user is one of the 8 pinned 14-day or 7-day showcase profiles."""
    return bool(user_id in SHOWCASE_DAYS_AGO)


def showcase_tier(user_id: Optional[str]) -> Optional[str]:
    """Return '14d', '7d', or None for a user id."""
    if user_id in FOURTEEN_DAY_USERS:
        return "14d"
    if user_id in SEVEN_DAY_USERS:
        return "7d"
    return None


def anchored_created_at(user_id: str, now_dt: Optional[datetime] = None) -> str:
    """Return an ISO timestamp anchored so elapsedDays stays fixed at 13 (Day 14) or 6 (Day 7)."""
    days = SHOWCASE_DAYS_AGO[user_id]
    ref = now_dt or datetime.now(timezone.utc)
    return (ref - timedelta(days=days, hours=2)).isoformat()


def anchor_report(doc: Optional[dict], user_id: Optional[str] = None, now_dt: Optional[datetime] = None) -> Optional[dict]:
    """Return a copy of `doc` with `created_at` anchored for canonical showcase reports."""
    if not doc or doc.get("is_preview"):
        return doc
    uid = doc.get("user_id") or user_id
    if not is_showcase(uid):
        return doc
    return {**doc, "created_at": anchored_created_at(uid, now_dt)}


def _load_json(filename: str) -> list:
    path = DATA_DIR / filename
    if not path.is_file():
        # Fallback to repo root filenames when running locally outside backend/
        alt = DATA_DIR.parent.parent / filename.replace("showcase_", "")
        if alt.is_file():
            path = alt
        else:
            logger.warning("Showcase data file not found: %s", path)
            return []
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


async def ensure_showcase_data(db) -> None:
    """Ensure the 8 showcase users have clean, canonical 14-day and 7-day reports on startup.

    Removes any stray test retakes or stale in-progress drafts for these 8 users so the
    live deployment always starts cleanly in its pinned 14-day / 7-day state.
    """
    assessments = _load_json("showcase_assessments.json")
    reports = _load_json("showcase_reports.json")
    if not assessments or not reports:
        return

    all_ids = list(SHOWCASE_DAYS_AGO.keys())
    now_dt = datetime.now(timezone.utc)

    # Remove any non-canonical reports/assessments (e.g. previous test retakes)
    canonical_report_ids = {r["id"] for r in reports if r.get("user_id") in SHOWCASE_DAYS_AGO}
    canonical_assess_ids = {a["id"] for a in assessments if a.get("user_id") in SHOWCASE_DAYS_AGO}

    await db.reports.delete_many({"user_id": {"$in": all_ids}, "id": {"$nin": list(canonical_report_ids)}})
    await db.assessments.delete_many({"user_id": {"$in": all_ids}, "id": {"$nin": list(canonical_assess_ids)}})

    for a in assessments:
        uid = a.get("user_id")
        if uid not in SHOWCASE_DAYS_AGO:
            continue
        days = SHOWCASE_DAYS_AGO[uid]
        doc = dict(a)
        doc["created_at"] = (now_dt - timedelta(days=days, hours=3)).isoformat()
        doc["completed_at"] = (now_dt - timedelta(days=days, hours=2)).isoformat()
        await db.assessments.update_one({"id": doc["id"]}, {"$set": doc}, upsert=True)

    for r in reports:
        uid = r.get("user_id")
        if uid not in SHOWCASE_DAYS_AGO:
            continue
        doc = dict(r)
        doc["created_at"] = anchored_created_at(uid, now_dt)
        await db.reports.update_one({"id": doc["id"]}, {"$set": doc}, upsert=True)

    logger.info("Showcase data verified for %d pinned profiles (14-day & 7-day).", len(SHOWCASE_DAYS_AGO))
