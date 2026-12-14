import asyncio
import json
import os
import logging
import random
import re
import secrets
import uuid
from contextlib import suppress
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, Optional, List, Any

from dotenv import load_dotenv
from fastapi import FastAPI, APIRouter, HTTPException, Depends, Header
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel
from pydantic import BaseModel

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')
load_dotenv(ROOT_DIR / '.env.local', override=True)

from content import SCALE, AREAS, SUBTHEMES, ITEMS, ACTIVITIES, ITEMS as BANK, DEMO_USERS, BODY_TABLE, SCRIPTS, AREA_BY_KEY  # noqa: E402
from scoring import pick_items, score_responses, priority_pages, build_plan, body_pattern  # noqa: E402
from narrative import write_narrative  # noqa: E402
from media_seed import SEED_MEDIA  # noqa: E402
from wellness import today_plan, all_reads  # noqa: E402
import games as games_lib  # noqa: E402
import programmes  # noqa: E402
from plan_theory import enrich_plan, next_activities, next_round_plan  # noqa: E402
import counselling  # noqa: E402
import push_notify  # noqa: E402
import notify  # noqa: E402
import showcase  # noqa: E402

YT_RE = re.compile(r"^(?:https?://)?(?:www\.|m\.)?(?:youtube\.com/(?:watch\?(?:.*&)?v=|shorts/|embed/)|youtu\.be/)([A-Za-z0-9_-]{11})|^([A-Za-z0-9_-]{11})$")

client = AsyncIOMotorClient(os.environ['MONGO_URL'])
db = client[os.environ['DB_NAME']]
notify.init(db)

INDEXES: dict[str, list[IndexModel]] = {
    "users": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "sessions": [IndexModel([("token", ASCENDING)], name="token", unique=True)],
    "assessments": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("user_id", ASCENDING), ("status", ASCENDING), ("completed_at", DESCENDING)], name="user_status"),
    ],
    "reports": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_created"),
    ],
    "notification_log": [
        IndexModel([("key", ASCENDING)], name="key"),
        IndexModel([("created_at", DESCENDING)], name="created"),
    ],
    "notifications": [IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_created")],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logging.getLogger(__name__).error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)


app = FastAPI()
api = APIRouter(prefix="/api")
TICK_RE = re.compile(r"^([0-6])-([0-9]|[12][0-9])$")  # activity 0-6, day 0-29 (checked against plan length)


def plan_days(r: dict) -> int:
    """Plan length in days: 14 by default; a counsellor can set 3-30 days for their plan."""
    return int((r or {}).get("plan_days") or 14)


def now():
    return datetime.now(timezone.utc)


async def current_user(authorization: Optional[str] = Header(None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Not signed in")
    sess = await db.sessions.find_one({"token": authorization[7:]}, {"_id": 0})
    if not sess:
        raise HTTPException(401, "Session expired")
    user = await db.users.find_one({"id": sess["user_id"]}, {"_id": 0})
    if not user:
        raise HTTPException(401, "User not found")
    return user


async def student_user(user: dict = Depends(current_user)) -> dict:
    if user["role"] != "student":
        raise HTTPException(403, "Students only")
    return user


async def admin_user(user: dict = Depends(current_user)) -> dict:
    if user["role"] != "admin":
        raise HTTPException(403, "Admins only")
    return user


class LoginIn(BaseModel):
    user_id: str


class SubmitIn(BaseModel):
    responses: Dict[str, int]
    context: Optional[Dict[str, str]] = None  # EquiMind "About you" answers (living situation, family contact, loneliness)


class ProgressIn(BaseModel):
    ticks: Optional[List[str]] = None
    moods: Optional[Dict[str, int]] = None
    tracker: Optional[Dict[str, Any]] = None
    reflections: Optional[Dict[str, Any]] = None
    logged_days: Optional[List[int]] = None
    daily_notes: Optional[Dict[str, Any]] = None
    feedback: Optional[Dict[str, Any]] = None


class NextRoundIn(BaseModel):
    choice: str  # "three" | "same" | "new"
    seed: int = 0


class SeedProfileIn(BaseModel):
    uid: str
    state: str  # "fresh" | "day7" | "day14" | "day15"


# --------------- demo progress data for admin seed-profile ---------------
_SEED_ROWS_14 = [
    (2, [1, 1, 0, 1, 0], 6, "restless"), (2, [1, 1, 1, 0, 0], 6, "okay"),
    (1, [1, 0, 1, 0, 0], 7, "drained"), (2, [1, 1, 1, 1, 0], 6, "better"),
    (3, [1, 1, 1, 1, 1], 5, "focused"), (2, [1, 1, 0, 1, 1], 5, "mixed"),
    (3, [1, 1, 1, 0, 1], 4, "calm"), (3, [1, 1, 1, 1, 1], 4, "motivated"),
    (3, [1, 1, 1, 1, 0], 4, "steady"), (4, [1, 1, 1, 1, 1], 3, "happy"),
    (3, [1, 1, 1, 1, 1], 3, "confident"), (4, [1, 1, 1, 0, 1], 3, "energetic"),
    (4, [1, 1, 1, 1, 1], 2, "proud"), (4, [1, 1, 1, 1, 1], 2, "ready"),
]
_FB = [("a_lot", "better", ""), ("a_little", "same", ""), ("a_lot", "better", ""), ("a_little", "same", "")]


def _build_seed_progress(rows, plan=None):
    once = {i for i, p in enumerate(plan or []) if "once this" in (p.get("time") or "")}
    used = set()
    ticks, moods, notes, feedback = [], {}, {}, {}
    for d, (mood, done, stress, feeling) in enumerate(rows):
        for i, v in enumerate(done):
            if v and not (i in once and i in used):
                ticks.append(f"{i}-{d}")
                used.add(i)
        moods[str(d)] = mood
        notes[str(d)] = {"stress": stress, "feeling": feeling}
        if any(done):
            h, f, c = _FB[d % 4]
            feedback[str(d)] = {"helpful": h, "feel": f, "comment": c}
    return {"ticks": ticks, "moods": moods, "daily_notes": notes, "feedback": feedback,
            "logged_days": list(range(len(rows))), "tracker": {}, "reflections": {}}


@api.post("/admin/seed-profile")
async def seed_profile(body: SeedProfileIn, _: dict = Depends(admin_user)):
    """Reset a demo student's profile to a specific state (fresh / day7 / day14 / day15).
    Continuation rounds are soft-archived (demo_archived=True) so original report becomes latest."""
    if body.state not in ("fresh", "day7", "day14", "day15"):
        raise HTTPException(422, "state must be fresh, day7, day14 or day15")
    # get the original (oldest, non-continuation, non-counsellor_assigned) report
    r = await db.reports.find_one(
        {
            "user_id": body.uid,
            "kind": {"$nin": ["continuation", "counsellor_assigned"]},
            "demo_archived": {"$ne": True},
        },
        {"_id": 0, "id": 1, "plan": 1},
        sort=[("created_at", 1)],
    )
    if not r:
        return {"ok": True, "needs_assessment": True, "message": "No report found — user must take an assessment first"}
    if body.state == "fresh":
        created = now().isoformat()
        progress = {"ticks": [], "moods": {}, "daily_notes": {}, "feedback": {}, "logged_days": [], "tracker": {}, "reflections": {}}
    elif body.state == "day7":
        rows = _SEED_ROWS_14[:7]
        created = (now() - timedelta(days=7, hours=2)).isoformat()
        progress = _build_seed_progress(rows, r.get("plan") or [])
    elif body.state == "day14":
        rows = _SEED_ROWS_14
        created = (now() - timedelta(days=14, hours=2)).isoformat()
        progress = _build_seed_progress(rows, r.get("plan") or [])
    else:  # day15 — popup shows on next login
        rows = _SEED_ROWS_14
        created = (now() - timedelta(days=15)).isoformat()
        progress = _build_seed_progress(rows, r.get("plan") or [])
    # Archive ALL other reports for this user (continuation, counsellor_assigned, etc.)
    # so the seeded original report is the only one visible to the student.
    archive_ts = (datetime.fromisoformat(created.replace("Z", "+00:00")) - timedelta(days=1)).isoformat()
    await db.reports.update_many(
        {"user_id": body.uid, "id": {"$ne": r["id"]}},
        {"$set": {"demo_archived": True, "created_at": archive_ts}},
    )
    await db.reports.update_one({"id": r["id"]}, {"$set": {"created_at": created, **progress}})
    return {"ok": True, "needs_assessment": False, "message": f"Profile set to {body.state}"}


@api.get("/")
async def root():
    return {"message": "EquiMind API"}


def _user_with_meta(user: dict) -> dict:
    tier = showcase.showcase_tier(user.get("id"))
    return {**user, "showcase": tier} if tier else user


@api.get("/auth/demo-users")
async def demo_users():
    keys = ("id", "role", "name", "program", "year", "level", "programme")
    out = [{**{k: u.get(k, "") for k in keys}, "showcase": showcase.showcase_tier(u.get("id"))} for u in programmes.DEMO_USERS]
    # students added by a counsellor also appear on their programme's demo login list
    added = await db.users.find({"added_by": {"$exists": True}, "role": "student"}, {"_id": 0}).sort("added_at", 1).to_list(500)
    return out + [{**{k: u.get(k, "") for k in keys}, "added_by_counsellor": True} for u in added]


@api.post("/auth/demo-login")
async def demo_login(body: LoginIn):
    user = await db.users.find_one({"id": body.user_id}, {"_id": 0})
    if not user:
        raise HTTPException(404, "Unknown demo user")
    token = secrets.token_urlsafe(32)
    await db.sessions.insert_one({"token": token, "user_id": user["id"], "created_at": now().isoformat()})
    return {"token": token, "user": _user_with_meta(user)}


@api.get("/auth/me")
async def me(user: dict = Depends(current_user)):
    return _user_with_meta(user)


@api.post("/profile/reset")
async def reset_profile(user: dict = Depends(student_user)):
    """Reset a non-showcase student account back to Day 0 (no assessments, reports, or progress)."""
    if showcase.is_showcase(user["id"]):
        raise HTTPException(403, "Showcase 14-day and 7-day profiles cannot be reset")
    await db.assessments.delete_many({"user_id": user["id"]})
    await db.reports.delete_many({"user_id": user["id"]})
    await db.slots.update_many({"booked_by": user["id"]}, {"$set": {"booked_by": None, "booking_id": None}})
    await db.bookings.delete_many({"student_id": user["id"]})
    await db.notifications.delete_many({"user_id": user["id"]})
    return {"ok": True}


@api.post("/auth/logout")
async def logout(authorization: Optional[str] = Header(None)):
    if authorization and authorization.startswith("Bearer "):
        await db.sessions.delete_one({"token": authorization[7:]})
    return {"ok": True}


def _public_assessment(a: dict) -> dict:
    C = programmes.get(a.get("programme"))
    return {"id": a["id"], "kind": a["kind"], "scale": C.SCALE,
            "items": [{"id": i, "text": C.ITEMS[i]["text"], "area": C.ITEMS[i]["area"],
                       "area_name": C.AREA_BY_KEY[C.ITEMS[i]["area"]]["name"]} for i in a["items"]],
            "context_questions": [{"key": q["key"], "text": q["text"], "options": [{"value": v, "label": lab} for v, lab in q["options"]]}
                                  for q in getattr(C, "CONTEXT_QUESTIONS", [])]}


@api.post("/assessments/start")
async def start_assessment(user: dict = Depends(student_user)):
    return await _start_assessment(user)


async def _start_assessment(user: dict, by_counsellor: bool = False):
    if not by_counsellor and not showcase.is_showcase(user["id"]):
        cur = await db.reports.find_one({"user_id": user["id"], "demo_archived": {"$ne": True}}, {"_id": 0, "created_at": 1, "plan_days": 1}, sort=[("created_at", -1)])
        if cur and (now() - datetime.fromisoformat(cur["created_at"])).days < plan_days(cur):
            raise HTTPException(409, f"Your current {plan_days(cur)}-day plan is still running. A new assessment opens when it ends.")
    existing = await db.assessments.find_one({"user_id": user["id"], "status": "in_progress"}, {"_id": 0})
    if existing:
        return _public_assessment(existing)
    prev = await db.assessments.find_one({"user_id": user["id"], "status": "completed", "is_preview": {"$ne": True}}, {"_id": 0}, sort=[("completed_at", -1)])
    seed = random.randint(1, 10**9)
    kind = "first"
    C = programmes.of_user(user)
    if prev and prev.get("programme", "equimind") != C.PROGRAMME:
        prev = None
    if prev:
        days = (now() - datetime.fromisoformat(prev["completed_at"])).days
        lo, hi = getattr(C, "SAME_WINDOW", (28, 35))
        same_kind = getattr(C, "SAME_KIND", "day30")
        if lo <= days <= hi and prev["kind"] != same_kind:
            kind, items = same_kind, prev["items"]
        elif days < 7:
            kind, items = "retake_excluding_previous", pick_items(seed, set(prev["items"]), C)
        else:
            kind, items = "retake", pick_items(seed, set(), C)
    else:
        items = pick_items(seed, set(), C)
    doc = {"id": str(uuid.uuid4()), "user_id": user["id"], "programme": C.PROGRAMME, "seed": seed, "kind": kind, "items": items,
           "status": "in_progress", "created_at": now().isoformat(), "completed_at": None}
    if showcase.is_showcase(user["id"]):
        doc["is_preview"] = True
    await db.assessments.insert_one(doc)
    return _public_assessment(doc)


@api.post("/assessments/{aid}/submit")
async def submit_assessment(aid: str, body: SubmitIn, user: dict = Depends(student_user)):
    return await _submit_assessment(aid, body, user)


async def _submit_assessment(aid: str, body: SubmitIn, user: dict, taken_with: Optional[str] = None):
    a = await db.assessments.find_one({"id": aid, "user_id": user["id"]}, {"_id": 0})
    if not a:
        raise HTTPException(404, "Check-in not found")
    if a["status"] != "in_progress":
        raise HTTPException(400, "Already submitted")
    resp = body.responses
    if set(resp.keys()) != set(a["items"]) or any(v not in (0, 1, 2, 3, 4) for v in resp.values()):
        raise HTTPException(422, f"Please answer all {len(a['items'])} questions with a value from 0 to 4")
    locked = await db.assessments.find_one_and_update({"id": aid, "status": "in_progress"}, {"$set": {"status": "submitting"}})
    if not locked:
        raise HTTPException(400, "Already submitted")
    C = programmes.get(a.get("programme"))
    result = score_responses(a["items"], resp, C)
    pages = priority_pages(result, a["items"], resp, C)
    first = user["name"].split()[0]
    ctx = None
    if getattr(C, "CONTEXT_QUESTIONS", None) and body.context:
        valid = {q["key"]: {o[0] for o in q["options"]} for q in C.CONTEXT_QUESTIONS}
        ctx = C.context_summary({k: v for k, v in body.context.items() if v in valid.get(k, ())}, result["areas"])
    note = ""
    if ctx and ctx["away"]:
        note = (f"Context: the student lives away from their parents ({ctx['labels']['living']}); talks to family/childhood friends: "
                f"{ctx['labels']['contact'] or 'not said'}; felt lonely: {ctx['labels']['lonely'] or 'not said'}. "
                + ("Gently acknowledge that distance from family can add to stress and loneliness." if ctx["detachment"] else ""))
    cctx = await counselling.counsellor_context(db, user["id"])
    if cctx:
        note = (note + "\n" if note else "") + counselling.context_note(cctx)
    narr = await write_narrative(first, result, C, note)
    if cctx and narr.get("source") == "template":
        narr = await write_narrative(first, result, C, note)  # one retry so the counsellor work is acknowledged
    if cctx and narr.get("source") == "template":
        top = max(cctx["activities"], key=lambda x: x["days_done"], default=None)
        narr["narrative"] += (f" Alongside this, you worked with {cctx.get('counsellor_name') or 'your counsellor'} and checked in on "
                              f"{cctx['days_logged']} of {cctx['plan_days']} days" + (f", keeping up {top['name']} on {top['days_done']} days." if top and top["days_done"] else "."))
    prev = await db.reports.find_one({"user_id": user["id"], "areas.0": {"$exists": True}, "demo_archived": {"$ne": True}}, {"_id": 0, "areas": 1, "overall": 1, "created_at": 1}, sort=[("created_at", -1)])
    plan = build_plan(pages, C)
    if cctx:
        # keep up to 2 counsellor activities the student kept up (7+ of 14 days) in the new plan
        kept = [a for a in cctx["activities"] if a["days_done"] >= max(1, cctx["plan_days"] / 2)][:2]
        if kept:
            plan = plan[:5 - len(kept)] + [{**a["activity"], "source": "counsellor"} for a in kept]
    report = {
        "id": str(uuid.uuid4()), "assessment_id": aid, "user_id": user["id"], "created_at": now().isoformat(),
        "kind": a["kind"], "version": f"{C.NAME} v4.0", "programme": C.PROGRAMME,
        "student": {k: user.get(k, "") for k in ("name", "program", "level", "year", "institution", "student_code")},
        **result, "narrative": narr, "priority_pages": pages, "plan": plan,
        "body_pattern": body_pattern(result, C), "previous": showcase.anchor_report(prev, user_id=user["id"]),
        "ticks": [], "moods": {}, "tracker": {}, "reflections": {}, "context": ctx,
        "counsellor_context": cctx, "taken_with_counsellor": taken_with,
    }
    if showcase.is_showcase(user["id"]):
        # Keep the showcase 14-day and 7-day profiles untouched; store preview separately
        report["is_preview"] = True
        await db.demo_previews.insert_one(report)
        await db.assessments.update_one({"id": aid}, {"$set": {"status": "completed", "completed_at": now().isoformat(), "responses": resp, "is_preview": True}})
    else:
        await db.reports.insert_one(report)
        await db.assessments.update_one({"id": aid}, {"$set": {"status": "completed", "completed_at": now().isoformat(), "responses": resp}})
    report.pop("_id", None)
    return report


@api.get("/reports")
async def list_reports(user: dict = Depends(student_user)):
    rows = await db.reports.find({"user_id": user["id"], "demo_archived": {"$ne": True}},
                                  {"_id": 0, "id": 1, "created_at": 1, "overall": 1, "path": 1,
                                   "areas": 1, "priorities": 1, "ticks": 1, "kind": 1, "programme": 1, "plan_days": 1, "plan": 1}).sort("created_at", -1).to_list(100)
    return [showcase.anchor_report(r, user_id=user["id"]) for r in rows]


@api.get("/reports/{rid}")
async def get_report(rid: str, user: dict = Depends(current_user)):
    if user["role"] not in ("student", "counsellor"):
        raise HTTPException(403, "Not allowed")
    q = {"id": rid} if user["role"] == "counsellor" else {"id": rid, "user_id": user["id"]}
    r = await db.reports.find_one(q, {"_id": 0})
    if not r and user["role"] == "student" and showcase.is_showcase(user["id"]):
        r = await db.demo_previews.find_one({"id": rid, "user_id": user["id"]}, {"_id": 0})
    if r and user["role"] == "counsellor" and r.get("programme", "equimind") not in programmes.peers(user.get("programme")):
        r = None  # counsellors only see reports from their own counselling group
    if not r:
        raise HTTPException(404, "Report not found")
    r = showcase.anchor_report(r)
    C = programmes.get(r.get("programme"))
    r["body_table"] = C.BODY_TABLE
    r["scripts"] = C.SCRIPTS
    r["plan"] = enrich_plan(r.get("plan", []), C)
    r["next_activities"] = next_activities(r, C=C)
    if r.get("kind") == "counsellor_assigned" and r.get("booking_id"):
        b = await db.bookings.find_one({"id": r["booking_id"]}, {"_id": 0, "discussion": 1, "next_steps": 1, "counsellor_id": 1, "slot_id": 1})
        if b:
            cou = await db.users.find_one({"id": b.get("counsellor_id")}, {"_id": 0, "name": 1})
            slot = await db.slots.find_one({"id": b.get("slot_id")}, {"_id": 0, "start": 1}) if b.get("slot_id") else None
            r["session_notes"] = {"counsellor_id": b.get("counsellor_id"), "counsellor_name": (cou or {}).get("name"),
                                  "discussion": b.get("discussion", ""), "next_steps": b.get("next_steps", ""),
                                  "date": (slot or {}).get("start")}
    return r


@api.patch("/reports/{rid}/progress")
async def update_progress(rid: str, body: ProgressIn, user: dict = Depends(student_user)):
    upd = body.model_dump(exclude_none=True)
    cur = await db.reports.find_one({"id": rid, "user_id": user["id"]}, {"_id": 0, "plan_days": 1, "plan": 1})
    if not cur and showcase.is_showcase(user["id"]):
        cur = await db.demo_previews.find_one({"id": rid, "user_id": user["id"]}, {"_id": 0, "plan_days": 1, "plan": 1})
    if not cur:
        raise HTTPException(404, "Report not found")
    last = plan_days(cur) - 1
    if body.moods is not None and any(v not in (0, 1, 2, 3, 4) or not k.isdigit() or not 0 <= int(k) <= last for k, v in body.moods.items()):
        raise HTTPException(422, f"Mood must be 0-4 for days 0-{last}")
    if body.logged_days is not None and any(d < 0 or d > last for d in body.logged_days):
        raise HTTPException(422, f"Logged days must be 0-{last}")
    if body.logged_days is not None:
        upd["logged_days"] = sorted(set(body.logged_days))
    if body.ticks is not None and any(not (m := TICK_RE.match(t)) or int(m.group(2)) > last for t in body.ticks):
        raise HTTPException(422, "Invalid tick")
    if body.ticks is not None:
        upd["ticks"] = list(dict.fromkeys(body.ticks))
    if body.ticks is not None and len(body.ticks) > 7 * (last + 1):
        raise HTTPException(422, "Too many ticks")
    if len(str(body.tracker or "")) + len(str(body.reflections or "")) + len(str(body.daily_notes or "")) + len(str(body.feedback or "")) > 30000:
        raise HTTPException(422, "Entries are too long")
    if not upd:
        raise HTTPException(400, "Nothing to update")
    if showcase.is_showcase(user["id"]):
        return {"ok": True}
    res = await db.reports.update_one({"id": rid, "user_id": user["id"]}, {"$set": upd})
    if not res.matched_count:
        raise HTTPException(404, "Report not found")
    if body.moods is not None:
        rep = await db.reports.find_one({"id": rid}, {"_id": 0})
        notify.fire(notify.maybe_low_mood(rep))
    return {"ok": True}


VALID_CHOICES = ("three", "same", "new")


@api.get("/reports/{rid}/round-plan")
async def round_plan_preview(rid: str, choice: str = "same", seed: int = 0, user: dict = Depends(student_user)):
    """Preview the activity list for the next 14-day round (used by the Day-15 pop-up, incl. 'Refresh activities')."""
    if choice not in VALID_CHOICES:
        raise HTTPException(422, "Invalid choice")
    r = await db.reports.find_one({"id": rid, "user_id": user["id"]}, {"_id": 0})
    if not r:
        raise HTTPException(404, "Report not found")
    C = programmes.get(r.get("programme"))
    plan = next_round_plan(r, choice, seed, C)
    return {"choice": choice, "seed": seed, "activities": enrich_plan(plan, C)}


@api.post("/reports/{rid}/start-round")
async def start_next_round(rid: str, body: NextRoundIn, user: dict = Depends(student_user)):
    """Begin a fresh 14-day round (Days 15-28) from the student's chosen next-step option."""
    if body.choice not in VALID_CHOICES:
        raise HTTPException(422, "Invalid choice")
    prev = await db.reports.find_one({"id": rid, "user_id": user["id"]}, {"_id": 0})
    if not prev:
        raise HTTPException(404, "Report not found")
    # guard: don't spawn a round from a report that already has a newer (non-archived) round
    newer = await db.reports.count_documents({"user_id": user["id"], "created_at": {"$gt": prev["created_at"]}, "demo_archived": {"$ne": True}})
    if newer:
        raise HTTPException(409, "A newer check-in already exists")
    C = programmes.get(prev.get("programme"))
    plan = next_round_plan(prev, body.choice, body.seed, C)
    new = dict(prev)
    new.pop("_id", None)
    new.update({
        "id": str(uuid.uuid4()), "created_at": now().isoformat(), "plan": plan,
        "kind": "continuation", "round": int(prev.get("round", 1)) + 1, "parent_id": prev["id"],
        "next_choice": body.choice,
        "ticks": [], "moods": {}, "tracker": {}, "reflections": {}, "daily_notes": {}, "feedback": {}, "logged_days": [],
        "previous": {"areas": prev.get("areas"), "overall": prev.get("overall"), "created_at": prev.get("created_at")},
    })
    await db.reports.insert_one(dict(new)) if not showcase.is_showcase(user["id"]) else await db.demo_previews.insert_one({**new, "is_preview": True})
    if not showcase.is_showcase(user["id"]):
        await db.reports.update_one({"id": prev["id"]}, {"$set": {"next_choice": body.choice, "round_started": True}})
    new["body_table"] = C.BODY_TABLE
    new["scripts"] = C.SCRIPTS
    new["plan"] = enrich_plan(new.get("plan", []), C)
    new["next_activities"] = next_activities(new, C=C)
    return new



async def _latest_report(user_id: str):
    rep = await db.reports.find_one({"user_id": user_id, "demo_archived": {"$ne": True}},
                                    {"_id": 0, "created_at": 1, "moods": 1, "priorities": 1, "programme": 1}, sort=[("created_at", -1)])
    return showcase.anchor_report(rep, user_id=user_id)


def _brand_labels(user, data):
    """School-programme students see their own area names on the shared wellness libraries."""
    C = programmes.of_user(user)
    M = getattr(C, "LABEL_MAP", None)
    if not M:
        return data
    txt = json.dumps(data)
    for k, a in AREA_BY_KEY.items():
        txt = txt.replace(json.dumps(a["name"])[1:-1], C.AREA_BY_KEY[M[k]]["name"])
    out = json.loads(txt)
    if isinstance(out, dict) and isinstance(out.get("focus_areas"), list):
        out["focus_areas"] = [{**f, "key": M.get(f.get("key"), f.get("key"))} for f in out["focus_areas"]]
    return out


@api.get("/wellness/today")
async def wellness_today(user: dict = Depends(student_user)):
    return _brand_labels(user, today_plan(await _latest_report(user["id"]), await games_lib.disabled_ids(db), user.get("programme")))


@api.get("/wellness/reads")
async def wellness_reads(user: dict = Depends(student_user)):
    return _brand_labels(user, all_reads(await _latest_report(user["id"]), user.get("programme")))


class MediaIn(BaseModel):
    kind: str
    title: str
    duration: str = ""
    url: str
    programme: Optional[str] = None  # "all" = EquiMind / MindMellow / MindEdge library; "focusedge" = FocusEdge (Grades 6-8) library


def _media_doc(body: MediaIn) -> dict:
    if body.kind not in ("short", "audiobook", "video"):
        raise HTTPException(422, "Kind must be short, audiobook or video")
    m = YT_RE.search(body.url.strip())
    if not m:
        raise HTTPException(422, "Please paste a valid YouTube link")
    if not body.title.strip():
        raise HTTPException(422, "Title is required")
    if body.programme not in (None, "all", "focusedge"):
        raise HTTPException(422, "Library must be all or focusedge")
    doc = {"kind": body.kind, "title": body.title.strip()[:80], "duration": body.duration.strip()[:20], "youtube_id": m.group(1) or m.group(2)}
    if body.programme:
        doc["programme"] = body.programme
    return doc


@api.get("/media")
async def list_media(user: dict = Depends(current_user)):
    if user["role"] == "admin":
        q = {}
    elif user.get("programme") == "focusedge":  # age-appropriate (11-13) library only
        q = {"programme": "focusedge"}
    else:
        q = {"programme": {"$in": [None, "all"]}}
    return await db.media.find(q, {"_id": 0}).sort("order", 1).to_list(500)


@api.post("/admin/media")
async def add_media(body: MediaIn, _: dict = Depends(admin_user)):
    last = await db.media.find_one({}, {"_id": 0, "order": 1}, sort=[("order", -1)])
    doc = {"id": str(uuid.uuid4()), "programme": "all", **_media_doc(body), "order": (last["order"] + 1) if last else 0}
    await db.media.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.put("/admin/media/{mid}")
async def update_media(mid: str, body: MediaIn, _: dict = Depends(admin_user)):
    res = await db.media.update_one({"id": mid}, {"$set": _media_doc(body)})
    if not res.matched_count:
        raise HTTPException(404, "Not found")
    return await db.media.find_one({"id": mid}, {"_id": 0})


@api.delete("/admin/media/{mid}")
async def delete_media(mid: str, _: dict = Depends(admin_user)):
    res = await db.media.delete_one({"id": mid})
    if not res.deleted_count:
        raise HTTPException(404, "Not found")
    return {"ok": True}


@api.get("/admin/stats")
async def admin_stats(programme: str = "equimind", _: dict = Depends(admin_user)):
    C = programmes.get(programme)
    prog_areas = C.AREAS
    q = {"programme": {"$in": [None, "equimind"]}} if C.PROGRAMME == "equimind" else {"programme": C.PROGRAMME}
    q["areas.0"] = {"$exists": True}  # skip counsellor-only plans (no digital assessment)
    q["demo_archived"] = {"$ne": True}
    rows = await db.reports.find(q, {"_id": 0, "areas": 1, "overall": 1, "path": 1, "user_id": 1, "priorities": 1}).sort("created_at", -1).to_list(5000)
    total = len(rows)
    latest = {}
    for r in rows:
        latest.setdefault(r["user_id"], r)
    reports = list(latest.values())
    n = students = len(reports)
    min_cohort = 3
    if students < min_cohort:
        return {"total_checkins": None, "students": None, "min_cohort": min_cohort, "suppressed": True}
    avg = {a["key"]: round(sum(next(x["score"] for x in r["areas"] if x["key"] == a["key"]) for r in reports) / n) for a in prog_areas}
    pri = {a["key"]: sum(1 for r in reports if a["key"] in r["priorities"]) for a in prog_areas}
    return {"total_checkins": total, "students": students, "min_cohort": min_cohort, "suppressed": False,
            "avg_overall": round(sum(r["overall"] for r in reports) / n),
            "path_split": {"strengthening": sum(1 for r in reports if r["path"] == 1), "counsellor": sum(1 for r in reports if r["path"] == 2)},
            "areas": [{"key": a["key"], "name": a["name"], "short": a["short"], "avg": avg[a["key"]], "priority_count": pri[a["key"]]} for a in prog_areas]}


@api.get("/admin/items")
async def admin_items(programme: str = "equimind", _: dict = Depends(admin_user)):
    C = programmes.get(programme)
    return {"areas": C.AREAS, "subthemes": list(C.SUBTHEMES.values()), "items": list(C.ITEMS.values())}


@api.get("/admin/activities")
async def admin_activities(programme: str = "equimind", _: dict = Depends(admin_user)):
    C = programmes.get(programme)
    return [{**act, "area": k, "area_name": C.AREA_BY_KEY[k]["name"]} for k, acts in C.ACTIVITIES.items() for act in acts]


_cou_router, counsellor_user = counselling.build_router(db, current_user, student_user)
api.include_router(_cou_router)


async def _added_student(uid: str, cou: dict) -> dict:
    """A counsellor may run the check-in only for students added by their counselling group."""
    u = await db.users.find_one({"id": uid, "role": "student", "added_by": {"$exists": True}, "programme": programmes.peer_q(cou)}, {"_id": 0})
    if not u:
        raise HTTPException(404, "Student not found (only students you added can take the check-in on your device)")
    return u


@api.post("/counsellor/students/{uid}/assessments/start")
async def counsellor_start_assessment(uid: str, user: dict = Depends(counsellor_user)):
    return await _start_assessment(await _added_student(uid, user), by_counsellor=True)


@api.post("/counsellor/students/{uid}/assessments/{aid}/submit")
async def counsellor_submit_assessment(uid: str, aid: str, body: SubmitIn, user: dict = Depends(counsellor_user)):
    return await _submit_assessment(aid, body, await _added_student(uid, user), taken_with=user["id"])
api.include_router(push_notify.build_router(db, current_user, student_user))
api.include_router(games_lib.build_router(db, admin_user, current_user))
api.include_router(notify.build_router(db, current_user, admin_user))


@api.get("/admin/product-doc")
async def product_document(programme: str = "equimind", _: dict = Depends(admin_user)):
    import product_doc
    return {"markdown": product_doc.build(programmes.get(programme)), "generated_at": datetime.now(timezone.utc).isoformat()}
app.include_router(api)

cors_origins_env = os.environ.get('CORS_ORIGINS', '*')
cors_origins = [o.strip() for o in cors_origins_env.split(',') if o.strip()] if cors_origins_env != '*' else ['*']

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=cors_origins,
    allow_origin_regex=r"https://(.*\.vercel\.app|(.*\.)?biglyp\.com)|http://(localhost|127\.0\.0\.1)(:[0-9]+)?",
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')


async def seed_users():
    for u in programmes.DEMO_USERS:
        await db.users.update_one({"id": u["id"]}, {"$set": u}, upsert=True)
    for u in programmes.DEMO_USERS:
        if u["role"] == "counsellor":
            await counselling.seed_slots(db, u["id"])
    await notify.seed_contacts(db)
    if not await db.media.count_documents({}):
        await db.media.insert_many([{"id": str(uuid.uuid4()), "kind": k, "title": t, "duration": d, "youtube_id": y, "order": i, "programme": "all"}
                                    for i, (k, t, d, y) in enumerate(SEED_MEDIA)])
    if not await db.media.count_documents({"programme": "focusedge"}):
        import content_fe
        base = await db.media.count_documents({})
        await db.media.insert_many([{"id": str(uuid.uuid4()), "kind": k, "title": t, "duration": d, "youtube_id": y, "order": base + i, "programme": "focusedge"}
                                    for i, (k, t, d, y) in enumerate(content_fe.SEED_MEDIA)])


@app.on_event("startup")
async def startup():
    app.state.index_task = asyncio.create_task(ensure_indexes())
    await seed_users()
    await showcase.ensure_showcase_data(db)
    await showcase.ensure_counsellor_demo_data(db)


@app.on_event("shutdown")
async def shutdown_db_client():
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
