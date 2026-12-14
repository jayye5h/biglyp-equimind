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


async def ensure_counsellor_demo_data(db) -> None:
    """Populate sample student cohort & showcase counselling sessions if missing.

    Gives counsellors (Dr. Kavya Menon, Ms. Neha Kapoor, Mr. Rahul Iyer) a populated
    Early Signs Dashboard, trend arrows, and active/completed sessions out of the box.
    """
    now_dt = datetime.now(timezone.utc)
    from scripts.seed_sample_cohort import COHORT, build_cohort

    target_total = sum(n for n, _ in COHORT.values())
    if await db.users.count_documents({"sample": True}) != target_total:
        all_u, all_a, all_r = [], [], []
        for prog in COHORT:
            u, a, r = build_cohort(prog, now_dt)
            all_u.extend(u)
            all_a.extend(a)
            all_r.extend(r)
        keep_ids = {u["id"] for u in all_u}
        existing_sample_ids = {
            u["id"]
            for u in await db.users.find({"sample": True}, {"_id": 0, "id": 1}).to_list(5000)
        }
        stale_ids = list(existing_sample_ids - keep_ids)
        if stale_ids:
            await db.users.delete_many({"id": {"$in": stale_ids}})
            await db.assessments.delete_many({"user_id": {"$in": stale_ids}})
            await db.reports.delete_many({"user_id": {"$in": stale_ids}})
        missing_ids = keep_ids - existing_sample_ids
        if missing_ids:
            new_u = [u for u in all_u if u["id"] in missing_ids]
            new_a = [a for a in all_a if a["user_id"] in missing_ids]
            new_r = [r for r in all_r if r["user_id"] in missing_ids]
            if new_u:
                await db.users.insert_many(new_u)
            if new_a:
                await db.assessments.insert_many(new_a)
            if new_r:
                await db.reports.insert_many(new_r)
        logger.info("Synced %d sample cohort students (%d check-ins) for counsellor dashboards.", len(all_u), len(all_r))

    # Seed 2 upcoming + 1 completed demo session per counselling group if none exist
    import uuid
    session_plan = {
        "equimind": ("stu-ananya", "stu-rohan", "cou-kavya"),
        "mindmellow": ("mm-diya", "mm-aarav", "mm-neha"),
        "mindedge": ("me-arjun", "me-riya", "me-rahul"),
        "focusedge": ("fe-aarav", "fe-meher", "me-rahul"),
    }
    discussion = (
        "We went over the plan together. Sleep and morning routine improved the most; evenings before tests are "
        "still hard. We talked about breaking revision into 25-minute blocks and using the breathing exercise before starting. "
        "Student felt more in control and was open about what still feels heavy."
    )
    next_steps = (
        "1) Keep the fixed wake-up time on weekdays. 2) Two 25-minute study blocks each evening with a 5-minute break. "
        "3) 4-7-8 breathing before tests. 4) Message a friend or family member twice this week. Check in again in two weeks."
    )
    for prog, (s14, s7, cou) in session_plan.items():
        if await db.bookings.find_one({"demo_seed": prog}):
            continue
        # Upcoming confirmed sessions for the 7-day student and 14-day student
        for uid, note in (
            (s7, "Exams are piling up and I can't switch off at night. I'd like help making a study routine I can stick to."),
            (s14, "I finished my 14-day plan and want to talk about keeping up this momentum."),
        ):
            slot = await db.slots.find_one(
                {"counsellor_id": cou, "booked_by": None, "removed": {"$ne": True}, "start": {"$gt": now_dt.isoformat()}},
                sort=[("start", 1)],
            )
            rep = await db.reports.find_one({"user_id": uid, "demo_archived": {"$ne": True}}, {"_id": 0, "id": 1}, sort=[("created_at", -1)])
            if slot and rep:
                bid = str(uuid.uuid4())
                await db.slots.update_one({"id": slot["id"]}, {"$set": {"booked_by": uid, "booking_id": bid}})
                await db.bookings.insert_one({
                    "id": bid, "student_id": uid, "counsellor_id": cou, "slot_id": slot["id"], "kind": "slot",
                    "status": "confirmed", "note": note, "preferred": "", "report_id": rep["id"],
                    "counsellor_note": "", "created_at": now_dt.isoformat(), "demo_seed": prog,
                })
        # One completed past session with discussion + next steps
        start = (now_dt - timedelta(days=4)).replace(hour=8, minute=30, second=0, microsecond=0)
        rep = await db.reports.find_one({"user_id": s14, "demo_archived": {"$ne": True}}, {"_id": 0, "id": 1}, sort=[("created_at", -1)])
        if rep:
            sid, bid = str(uuid.uuid4()), str(uuid.uuid4())
            await db.slots.insert_one({
                "id": sid, "counsellor_id": cou, "start": start.isoformat(), "minutes": 30,
                "mode": "In person · Wellness Centre", "booked_by": s14, "booking_id": bid, "demo_past": True,
            })
            await db.bookings.insert_one({
                "id": bid, "student_id": s14, "counsellor_id": cou, "slot_id": sid, "kind": "slot", "status": "completed",
                "note": "Evenings before tests feel overwhelming. I'd like some help with that.", "preferred": "",
                "report_id": rep["id"], "counsellor_note": "Engaged well. Follow up after the next test week.",
                "discussion": discussion, "next_steps": next_steps,
                "created_at": (start - timedelta(days=2)).isoformat(), "demo_seed": prog,
            })
