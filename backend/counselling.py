"""Counsellor slots, student bookings/requests, counsellor portal and attention flags."""
import asyncio
import json
import logging
import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional
from zoneinfo import ZoneInfo

try:
    from emergentintegrations.llm.chat import LlmChat, UserMessage, TextDelta, StreamDone
except ImportError:
    LlmChat = None
    UserMessage = None
    TextDelta = None
    StreamDone = None
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

from plan_theory import enrich_plan, next_activities
import notify
import programmes
import showcase
from dashboard_export import DashboardExportIn, build_dashboard_xlsx

logger = logging.getLogger(__name__)

IST = ZoneInfo("Asia/Kolkata")
MOOD = ["Struggling", "Rough", "Mixed", "Steady", "Strong"]
STATUSES = ("pending", "confirmed", "completed", "cancelled")


def _now():
    return datetime.now(timezone.utc)


def elapsed_days(r):
    return int((_now() - datetime.fromisoformat(r["created_at"])).total_seconds() // 86400)


def attention_flags(r):
    """Return (severity 0-2, reasons) for a student's latest report."""
    if not r:
        return 0, []
    flags, sev = [], 0
    if r.get("path") == 2:
        flags.append("Assessment recommends counsellor support")
        sev = 2
    low = [a for a in r.get("areas", []) if a["score"] < 35]
    for a in low:
        flags.append(f"Needs care first: {a['name']} ({a['score']})")
        sev = 2
    if r.get("overall", 100) < 50:
        flags.append(f"Low overall score ({r['overall']})")
        sev = max(sev, 1)
    ctx = r.get("context") or {}
    if ctx.get("detachment"):
        sh = ctx.get("short") or {}
        bits = [sh.get("living") or ctx["labels"].get("living", "")] + ([sh.get("contact", "")] if ctx.get("low_contact") else []) + (["often lonely"] if ctx.get("feels_lonely") else [])
        flags.append("Away from family — possible loneliness / detachment (" + ", ".join(b for b in bits if b) + ")")
        sev = max(sev, 1)
    watch = [a for a in r.get("areas", []) if 35 <= a["score"] < 50]
    if len(watch) >= 2:
        flags.append(f"{len(watch)} areas on watch")
        sev = max(sev, 1)
    e = elapsed_days(r)
    last = int(r.get("plan_days") or 14) - 1
    moods = r.get("moods") or {}
    recent = [moods[str(d)] for d in range(max(0, min(e, last) - 2), min(e, last) + 1) if moods.get(str(d)) is not None]
    if recent and sum(recent) / len(recent) <= 1:
        flags.append(f"Low mood in recent check-ins ({', '.join(MOOD[m] for m in recent)})")
        sev = 2
    notes = r.get("daily_notes") or {}
    for d in range(max(0, min(e, last) - 2), min(e, last) + 1):
        n = notes.get(str(d))
        if isinstance(n, dict) and isinstance(n.get("stress"), (int, float)) and n["stress"] >= 8:
            flags.append(f"High stress {n['stress']}/10 on Day {d + 1}")
            sev = max(sev, 1)
            break
    fb = r.get("feedback") or {}
    lo = max(0, min(e, last) - 2)
    worse = [int(k) + 1 for k, v in fb.items() if k.isdigit() and int(k) >= lo and isinstance(v, dict) and v.get("feel") == "worse"]
    if worse:
        flags.append(f"Felt worse after activities (Day {', '.join(map(str, sorted(worse)))})")
        sev = max(sev, 1)
    logged = set(r.get("logged_days") or [])
    if 3 <= e <= last + 2 and not any(d in logged for d in range(min(e, last) - 2, min(e, last) + 1)):
        flags.append("No daily check-ins in the last 3 days")
        sev = max(sev, 1)
    return sev, flags


def summary(r):
    if not r:
        return None
    e = elapsed_days(r)
    last = int(r.get("plan_days") or 14) - 1
    return {"id": r["id"], "created_at": r["created_at"], "overall": r.get("overall"), "path": r.get("path"),
            "areas": [{k: a[k] for k in ("key", "name", "short", "score", "level")} for a in r.get("areas", [])],
            "day": min(max(e, 0), last) + 1, "journey_over": e > last, "plan_days": last + 1, "logged": len(r.get("logged_days") or []),
            "ticks": len(r.get("ticks") or []), "kind": r.get("kind"), "assessed": bool(r.get("areas"))}


class SlotsIn(BaseModel):
    starts: list[str] = Field(..., min_length=1, max_length=40)
    minutes: int = Field(30, ge=15, le=120)
    mode: str = Field("In person · Wellness Centre", max_length=80)


class BookIn(BaseModel):
    slot_id: Optional[str] = None
    note: str = Field("", max_length=600)
    preferred: str = Field("", max_length=120)
    counsellor_id: Optional[str] = None  # request mode: send to this counsellor (must be in the student's group)


class BookingUpdate(BaseModel):
    status: Optional[str] = None
    counsellor_note: Optional[str] = Field(None, max_length=1000)
    slot_id: Optional[str] = None
    discussion: Optional[str] = Field(None, max_length=5000)
    next_steps: Optional[str] = Field(None, max_length=3000)


class RescheduleIn(BaseModel):
    slot_id: str


class AssignActivitiesIn(BaseModel):
    activities: list[dict] = Field(..., min_length=1, max_length=7)  # daily ticks support up to 7 activities
    plan_days: int = Field(14, ge=3, le=30)  # how many days the student should do these activities


class SuggestActivitiesIn(BaseModel):
    text: Optional[str] = None  # inline text; falls back to booking discussion/next_steps


class NewStudentIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    programme: Optional[str] = None  # defaults to the counsellor's programme; school counsellors pick mindmellow/mindedge/focusedge
    program: str = Field("", max_length=80)   # course / class & section
    year: str = Field("", max_length=40)
    level: str = Field("", max_length=40)
    student_code: str = Field("", max_length=40)
    contact_email: str = Field("", max_length=120)
    phone: str = Field("", max_length=30)


DEFAULT_LEVEL = {"mindmellow": "Senior secondary", "mindedge": "Secondary", "focusedge": "Middle school"}
CODE_PREFIX = {"equimind": "EQ", "mindmellow": "MM", "mindedge": "ME", "focusedge": "FE"}


async def counsellor_context(db, uid):
    """If the student's current plan was set by a counsellor, summarise the shared session notes,
    the activities set and how many days the student did each (private counsellor notes are never included)."""
    rep = await db.reports.find_one({"user_id": uid, "demo_archived": {"$ne": True}}, {"_id": 0}, sort=[("created_at", -1)])
    if not rep or rep.get("kind") != "counsellor_assigned":
        return None
    b = await db.bookings.find_one({"id": rep.get("booking_id")}, {"_id": 0}) if rep.get("booking_id") else None
    cou = await db.users.find_one({"id": rep.get("counsellor_id") or (b or {}).get("counsellor_id")}, {"_id": 0, "name": 1})
    ticks = rep.get("ticks") or []
    acts = []
    for i, a in enumerate(rep.get("plan") or []):
        days = len({t.split("-")[1] for t in ticks if t.split("-")[0] == str(i)})
        acts.append({"name": a.get("name"), "days_done": days, "activity": {k: v for k, v in a.items() if k != "why"} | {"why": a.get("why", "")}})
    moods = [v for v in (rep.get("moods") or {}).values() if isinstance(v, int)]
    return {"plan_report_id": rep["id"], "counsellor_name": (cou or {}).get("name"), "plan_started": rep.get("created_at"),
            "plan_days": int(rep.get("plan_days") or 14),
            "discussion": (b or {}).get("discussion", ""), "next_steps": (b or {}).get("next_steps", ""),
            "activities": acts, "days_logged": len(rep.get("logged_days") or []),
            "avg_mood": round(sum(moods) / len(moods), 1) if moods else None}


def context_note(c):
    pd = c.get("plan_days", 14)
    acts = "; ".join(f"{a['name']} ({a['days_done']} of {pd} days)" for a in c["activities"]) or "none"
    return ("Counsellor context (already shared with the student): before this check-in the student worked with their counsellor"
            + (f", {c['counsellor_name']}" if c.get("counsellor_name") else "") + ". "
            + (f"Session notes: {c['discussion'][:900]} " if c.get("discussion") else "")
            + (f"Agreed next steps: {c['next_steps'][:600]} " if c.get("next_steps") else "")
            + f"Counsellor's {pd}-day activities and days the student did each: {acts}. Daily check-ins logged: {c['days_logged']} of {pd}. "
            + "Never use the words 'you have' or 'you are' (write 'you kept up', 'you managed' instead). In the narrative, warmly acknowledge the work with the counsellor and what the student kept up, in one or two sentences, "
              "and connect it to the scores. Do not quote the notes word for word.")


# ---- Help a Friend: students flag a friend they're worried about; counsellors move it along
FRIEND_STATUSES = ("received", "raised", "connected")
FRIEND_STATUS_LABEL = {"received": "Received", "raised": "Raised to concerned authority", "connected": "Connected"}


class FriendConcernIn(BaseModel):
    friend_name: str = Field(..., min_length=1, max_length=120)
    friend_contact: str = Field("", max_length=160)
    relationship: str = Field("", max_length=80)
    concern: str = Field(..., min_length=3, max_length=2000)
    friend_department: str = Field("", max_length=120)   # EquiMind
    friend_class: str = Field("", max_length=80)         # MindMellow / MindEdge


class FriendConcernUpdate(BaseModel):
    status: Optional[str] = None
    counsellor_note: Optional[str] = Field(None, max_length=1000)


def _friend_out(c: dict) -> dict:
    return {**c, "status_label": FRIEND_STATUS_LABEL.get(c.get("status", "received"), "Received")}


async def _suggest_activities_ai(next_steps: str, current_plan: list) -> list:
    """Call LLM to convert counsellor's next-steps text into free-form daily activity suggestions."""
    if LlmChat is None or not os.environ.get("EMERGENT_LLM_KEY") or os.environ.get("EMERGENT_LLM_KEY") == "dummy_key":
        # Curated fallback when Emergent LLM is unavailable
        import content as EQ
        pool = [a for acts in EQ.ACTIVITIES.values() for a in acts]
        cur_ids = {a.get("id") for a in current_plan}
        picks = [a for a in pool if a.get("id") not in cur_ids][:4]
        return [{
            "id": f"cou-{uuid.uuid4().hex[:8]}",
            "name": a.get("name", "Activity"),
            "short": a.get("short", a.get("name", "Activity")[:20]),
            "area": a.get("area", "C"),
            "time": a.get("time", "10 minutes"),
            "when": a.get("when", "Anytime"),
            "why": a.get("why", "Supports daily balance and steady recovery."),
            "steps": list(a.get("steps") or [])[:4],
            "source": "counsellor",
        } for a in picks]
    current_names = "; ".join(a.get("name", "") for a in current_plan) if current_plan else "none set yet"
    prompt = (
        f"The counsellor wrote these session next steps for a student's wellbeing:\n---\n{next_steps}\n---\n\n"
        f"Student's current activities: {current_names}\n\n"
        f"Create 3 to 5 specific, concrete daily wellness activities based directly on these next steps. "
        f"Activities must fit in a student's daily routine. Names: short, max 8 words.\n\n"
        f"Return ONLY a valid JSON array — no explanation, no markdown fences:\n"
        f'[{{"name":"...", "time":"X minutes", "when":"Morning / Evening / Anytime", '
        f'"why":"One sentence why this helps the student", "steps":["brief step 1","brief step 2"]}}]'
    )
    chat = LlmChat(
        api_key=os.environ["EMERGENT_LLM_KEY"],
        session_id=f"act-sugg-{uuid.uuid4()}",
        system_message="You are a student wellbeing counsellor assistant. Return only valid JSON arrays. No commentary, no markdown.",
    ).with_model("anthropic", "claude-sonnet-5-5")
    out = []
    async for ev in chat.stream_message(UserMessage(text=prompt)):
        if isinstance(ev, TextDelta):
            out.append(ev.content)
        elif isinstance(ev, StreamDone):
            break
    text = "".join(out).strip()
    m = re.search(r"\[.*\]", text, re.S)
    if not m:
        raise ValueError("AI did not return a valid JSON array")
    activities = json.loads(m.group(0))
    result = []
    for a in activities:
        result.append({
            "id": f"cou-{uuid.uuid4().hex[:8]}",
            "name": str(a.get("name", "Activity"))[:80],
            "short": str(a.get("name", "Activity"))[:20],
            "area": "C",
            "time": str(a.get("time", "10 minutes")),
            "when": str(a.get("when", "Anytime")),
            "why": str(a.get("why", "")),
            "steps": [str(s) for s in (a.get("steps") or [])[:4]],
            "source": "counsellor",
        })
    return result[:5]


def build_router(db, current_user, student_user):
    r = APIRouter()

    async def counsellor_user(user: dict = Depends(current_user)) -> dict:
        if user["role"] != "counsellor":
            raise HTTPException(403, "Counsellors only")
        return user

    async def latest(uid):
        return showcase.anchor_report(
            await db.reports.find_one({"user_id": uid, "demo_archived": {"$ne": True}}, {"_id": 0}, sort=[("created_at", -1)]),
            user_id=uid,
        )

    async def latest_by_users(ids):
        if not ids:
            return {}
        reps = await db.reports.find(
            {"user_id": {"$in": ids}, "demo_archived": {"$ne": True}},
            {"_id": 0},
        ).sort("created_at", -1).to_list(20000)
        out = {}
        for rp in reps:
            uid = rp.get("user_id")
            if uid and uid not in out:
                out[uid] = showcase.anchor_report(rp, user_id=uid)
        return out

    async def booking_out(b):
        slot = await db.slots.find_one({"id": b.get("slot_id")}, {"_id": 0}) if b.get("slot_id") else None
        c = await db.users.find_one({"id": b.get("counsellor_id")}, {"_id": 0, "name": 1})
        return {**b, "slot": slot, "counsellor_name": (c or {}).get("name")}

    async def student_booking_out(b):
        """Like booking_out but strips counsellor_note (private field)."""
        out = await booking_out(b)
        out.pop("counsellor_note", None)
        return out

    # ------------------------------------------------ student side
    @r.get("/counselling/slots")
    async def open_slots(user: dict = Depends(student_user)):
        rows = await db.slots.find({"booked_by": None, "removed": {"$ne": True}, "start": {"$gt": _now().isoformat()}}, {"_id": 0}).sort("start", 1).to_list(200)
        names = {u["id"]: u["name"] for u in await db.users.find({"role": "counsellor", "programme": programmes.peer_q(user)}, {"_id": 0, "id": 1, "name": 1}).to_list(50)}
        return [{**s, "counsellor_name": names[s["counsellor_id"]]} for s in rows if s["counsellor_id"] in names]

    @r.get("/counselling/my")
    async def my_bookings(user: dict = Depends(student_user)):
        rows = await db.bookings.find({"student_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(50)
        return [await student_booking_out(b) for b in rows]

    @r.post("/counselling/bookings")
    async def book(body: BookIn, user: dict = Depends(student_user)):
        active = await db.bookings.count_documents({"student_id": user["id"], "status": {"$in": ["pending", "confirmed"]}})
        if active >= 2:
            raise HTTPException(409, "You already have an upcoming session or request")
        bid = str(uuid.uuid4())
        counsellor_id = None
        if body.slot_id:
            allowed = [c["id"] for c in await db.users.find({"role": "counsellor", "programme": programmes.peer_q(user)}, {"_id": 0, "id": 1}).to_list(50)]
            slot = await db.slots.find_one_and_update({"id": body.slot_id, "counsellor_id": {"$in": allowed}, "booked_by": None, "removed": {"$ne": True}, "start": {"$gt": _now().isoformat()}},
                                                      {"$set": {"booked_by": user["id"], "booking_id": bid}}, projection={"_id": 0})
            if not slot:
                raise HTTPException(409, "Sorry, that slot was just taken. Please pick another time.")
            counsellor_id = slot["counsellor_id"]
        else:
            q = {"role": "counsellor", "programme": programmes.peer_q(user)}
            c = (await db.users.find_one({**q, "id": body.counsellor_id}, {"_id": 0, "id": 1}) if body.counsellor_id else None) \
                or await db.users.find_one(q, {"_id": 0, "id": 1})
            counsellor_id = (c or {}).get("id")
        rep = await latest(user["id"])
        doc = {"id": bid, "student_id": user["id"], "counsellor_id": counsellor_id, "slot_id": body.slot_id,
               "kind": "slot" if body.slot_id else "request", "status": "confirmed" if body.slot_id else "pending",
               "note": body.note.strip(), "preferred": body.preferred.strip(), "report_id": (rep or {}).get("id"),
               "counsellor_note": "", "created_at": _now().isoformat()}
        await db.bookings.insert_one(dict(doc))
        notify.fire(notify.booking_event("session_booked", doc))
        return await booking_out(doc)

    @r.post("/counselling/bookings/{bid}/cancel")
    async def cancel(bid: str, user: dict = Depends(student_user)):
        b = await db.bookings.find_one_and_update({"id": bid, "student_id": user["id"], "status": {"$in": ["pending", "confirmed"]}},
                                                 {"$set": {"status": "cancelled"}}, projection={"_id": 0})
        if not b:
            raise HTTPException(404, "Booking not found")
        notify.fire(notify.booking_event("session_cancelled", {**b, "status": "cancelled"}, by="student"))
        if b.get("slot_id"):
            await db.slots.update_one({"id": b["slot_id"]}, {"$set": {"booked_by": None, "booking_id": None}})
        return {"ok": True}

    @r.post("/counselling/bookings/{bid}/reschedule")
    async def reschedule_booking(bid: str, body: RescheduleIn, user: dict = Depends(student_user)):
        """Student reschedules their confirmed booking to a different available slot."""
        b = await db.bookings.find_one({"id": bid, "student_id": user["id"], "status": "confirmed"}, {"_id": 0})
        if not b:
            raise HTTPException(404, "Booking not found or cannot be rescheduled")
        slot = await db.slots.find_one_and_update(
            {"id": body.slot_id, "counsellor_id": b["counsellor_id"], "booked_by": None,
             "removed": {"$ne": True}, "start": {"$gt": _now().isoformat()}},
            {"$set": {"booked_by": user["id"], "booking_id": bid}},
            projection={"_id": 0},
        )
        if not slot:
            raise HTTPException(409, "That slot is not available. Please choose another time.")
        if b.get("slot_id"):
            await db.slots.update_one({"id": b["slot_id"]}, {"$set": {"booked_by": None, "booking_id": None}})
        await db.bookings.update_one({"id": bid}, {"$set": {"slot_id": body.slot_id}})
        upd = {**b, "slot_id": body.slot_id}
        notify.fire(notify.booking_event("session_booked", upd))
        return await booking_out(upd)

    # ------------------------------------------------ counsellor side
    @r.get("/counsellor/slots")
    async def my_slots(user: dict = Depends(counsellor_user)):
        since = (_now() - timedelta(days=1)).isoformat()
        rows = await db.slots.find({"counsellor_id": user["id"], "removed": {"$ne": True}, "start": {"$gt": since}}, {"_id": 0}).sort("start", 1).to_list(300)
        names = {u["id"]: u["name"] for u in await db.users.find({"role": "student"}, {"_id": 0, "id": 1, "name": 1}).to_list(500)}
        return [{**s, "student_name": names.get(s.get("booked_by"))} for s in rows]

    @r.post("/counsellor/slots")
    async def add_slots(body: SlotsIn, user: dict = Depends(counsellor_user)):
        out = []
        for st in body.starts:
            try:
                dt = datetime.fromisoformat(st)
            except ValueError:
                raise HTTPException(422, f"Invalid time: {st}")
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=IST)
            if dt <= _now():
                raise HTTPException(422, "Slots must be in the future")
            iso = dt.astimezone(timezone.utc).isoformat()
            if await db.slots.find_one({"counsellor_id": user["id"], "start": iso, "removed": {"$ne": True}}):
                continue
            s = {"id": str(uuid.uuid4()), "counsellor_id": user["id"], "start": iso, "minutes": body.minutes,
                 "mode": body.mode, "booked_by": None, "booking_id": None}
            await db.slots.insert_one(dict(s))
            out.append(s)
        return out

    @r.delete("/counsellor/slots/{sid}")
    async def del_slot(sid: str, user: dict = Depends(counsellor_user)):
        res = await db.slots.update_one({"id": sid, "counsellor_id": user["id"], "booked_by": None, "removed": {"$ne": True}}, {"$set": {"removed": True}})
        if not res.modified_count:
            raise HTTPException(409, "Only free slots can be removed")
        return {"ok": True}

    @r.get("/counsellor/students")
    async def students(user: dict = Depends(counsellor_user)):
        us = await db.users.find({"role": "student", "programme": programmes.peer_q(user)}, {"_id": 0}).to_list(1000)
        latest_by = await latest_by_users([u["id"] for u in us])
        bookings_by = {}
        for b in await db.bookings.find({}, {"_id": 0, "student_id": 1, "status": 1}).to_list(5000):
            bookings_by.setdefault(b["student_id"], []).append(b)
        rows = []
        for u in us:
            rep = latest_by.get(u["id"])
            sev, flags = attention_flags(rep)
            bs = bookings_by.get(u["id"], [])
            rows.append({
                "student": {k: u.get(k) for k in ("id", "name", "program", "year", "level", "student_code", "programme", "added_by", "sample")},
                "report": summary(rep), "severity": sev, "flags": flags,
                "active_booking": next((b["status"] for b in bs if b["status"] in ("pending", "confirmed")), None),
            })
        rows.sort(key=lambda x: (-x["severity"], (x["report"] or {}).get("overall") if (x["report"] or {}).get("overall") is not None else 101))
        return rows

    @r.get("/counsellor/dashboard")
    async def dashboard(user: dict = Depends(counsellor_user)):
        """Early-signs dashboard data: every digital check-in (area scores) of the counsellor's students.
        Filtering by band / living / class / timeline happens in the browser."""
        group = programmes.peers(user.get("programme"))
        progs = []
        for p in group:
            C = programmes.get(p)
            living = next((q for q in getattr(C, "CONTEXT_QUESTIONS", []) if q["key"] == "living"), None)
            progs.append({"key": p, "name": C.NAME, "areas": [{"key": a["key"], "name": a["name"], "short": a["short"]} for a in C.AREAS],
                          "living_options": [[k, v] for k, v in living["options"] if k != "na"] if living else []})
        us = await db.users.find({"role": "student", "programme": programmes.peer_q(user)}, {"_id": 0}).to_list(5000)
        ids = [u["id"] for u in us]
        reps = await db.reports.find(
            {"user_id": {"$in": ids}, "areas.0": {"$exists": True}, "kind": {"$nin": ["counsellor_assigned", "continuation"]}, "demo_archived": {"$ne": True}},
            {"_id": 0, "id": 1, "user_id": 1, "created_at": 1, "overall": 1, "areas.key": 1, "areas.score": 1, "context.living": 1},
        ).sort("created_at", -1).to_list(20000)
        by = {}
        for rp in reps:
            by.setdefault(rp["user_id"], []).append({"report_id": rp["id"], "date": rp["created_at"], "overall": rp.get("overall"),
                                                    "scores": {a["key"]: a["score"] for a in rp["areas"]},
                                                    "living": (rp.get("context") or {}).get("living")})
        latest_by = await latest_by_users(ids)
        out = []
        for u in us:
            sev, flags = attention_flags(latest_by.get(u["id"]))
            out.append({"id": u["id"], "name": u["name"], "programme": u.get("programme") or "equimind", "program": u.get("program", ""),
                        "year": u.get("year", ""), "student_code": u.get("student_code", ""), "severity": sev, "flags": flags,
                        "sample": bool(u.get("sample")),
                        "checkins": by.get(u["id"], [])})
        return {"programmes": progs, "students": out}

    @r.post("/counsellor/dashboard/export")
    async def dashboard_export(body: DashboardExportIn, user: dict = Depends(counsellor_user)):
        """Turn the dashboard view the counsellor is looking at (already filtered in the browser) into a styled .xlsx file."""
        data = build_dashboard_xlsx(body, user)
        safe = re.sub(r"[^a-z0-9-]+", "-", body.programme_name.lower()).strip("-")[:40] or "dashboard"
        fname = f"early-signs-{safe}-{_now().strftime('%Y-%m-%d')}.xlsx"
        return Response(content=data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        headers={"Content-Disposition": f'attachment; filename="{fname}"'})

    @r.get("/counsellor/sessions")
    async def sessions(user: dict = Depends(counsellor_user)):
        mine = [u["id"] for u in await db.users.find({"role": "student", "programme": programmes.peer_q(user)}, {"_id": 0, "id": 1}).to_list(5000)]
        rows = await db.bookings.find({"student_id": {"$in": mine}}, {"_id": 0}).sort("created_at", -1).to_list(500)
        out = []
        for b in rows:
            u = await db.users.find_one({"id": b["student_id"]}, {"_id": 0, "id": 1, "name": 1, "program": 1, "year": 1, "student_code": 1})
            rep = await latest(b["student_id"])
            sev, flags = attention_flags(rep)
            out.append({**(await booking_out(b)), "student": u, "report": summary(rep), "severity": sev, "flags": flags})
        return out

    @r.patch("/counsellor/bookings/{bid}")
    async def update_booking(bid: str, body: BookingUpdate, user: dict = Depends(counsellor_user)):
        b = await db.bookings.find_one({"id": bid}, {"_id": 0})
        stu = await db.users.find_one({"id": (b or {}).get("student_id")}, {"_id": 0, "programme": 1}) if b else None
        if not b or (stu or {}).get("programme", "equimind") not in programmes.peers(user.get("programme")):
            raise HTTPException(404, "Booking not found")
        upd = {}
        if body.counsellor_note is not None:
            upd["counsellor_note"] = body.counsellor_note.strip()
        if body.discussion is not None:
            upd["discussion"] = body.discussion.strip()
        if body.next_steps is not None:
            upd["next_steps"] = body.next_steps.strip()
        if body.slot_id and body.slot_id != b.get("slot_id"):
            slot = await db.slots.find_one_and_update({"id": body.slot_id, "counsellor_id": user["id"], "booked_by": None, "removed": {"$ne": True}},
                                                      {"$set": {"booked_by": b["student_id"], "booking_id": bid}}, projection={"_id": 0})
            if not slot:
                raise HTTPException(409, "That slot is not available")
            if b.get("slot_id"):
                await db.slots.update_one({"id": b["slot_id"]}, {"$set": {"booked_by": None, "booking_id": None}})
            upd.update({"slot_id": body.slot_id, "status": "confirmed", "counsellor_id": user["id"]})
        if body.status:
            if body.status not in STATUSES:
                raise HTTPException(422, "Invalid status")
            if body.status in ("confirmed", "completed") and not (upd.get("slot_id") or b.get("slot_id")):
                raise HTTPException(422, "Pick a slot for this request first")
            upd["status"] = body.status
            if body.status == "cancelled" and b.get("slot_id"):
                await db.slots.update_one({"id": b["slot_id"]}, {"$set": {"booked_by": None, "booking_id": None}})
        if not upd:
            raise HTTPException(400, "Nothing to update")
        await db.bookings.update_one({"id": bid}, {"$set": upd})
        nb = {**b, **upd}
        if upd.get("status") == "cancelled" and b.get("status") != "cancelled":
            notify.fire(notify.booking_event("session_cancelled", nb, by="counsellor"))
        elif nb.get("status") == "confirmed" and (upd.get("slot_id") or b.get("status") != "confirmed"):
            notify.fire(notify.booking_event("session_booked", nb))
        return await booking_out(nb)

    @r.post("/counsellor/bookings/{bid}/suggest-activities")
    async def suggest_activities(bid: str, body: SuggestActivitiesIn, user: dict = Depends(counsellor_user)):
        """AI converts discussion/next_steps text into free-form activity suggestions."""
        b = await db.bookings.find_one({"id": bid}, {"_id": 0})
        stu = await db.users.find_one({"id": (b or {}).get("student_id")}, {"_id": 0, "programme": 1}) if b else None
        if not b or (stu or {}).get("programme", "equimind") not in programmes.peers(user.get("programme")):
            raise HTTPException(404, "Booking not found")
        # use inline text first, then fall back to saved next_steps / discussion
        text_input = (body.text or b.get("next_steps") or b.get("discussion") or "").strip()
        if not text_input:
            raise HTTPException(422, "Add session notes before requesting AI suggestions")
        rep = await latest(b["student_id"])
        C = programmes.get(rep.get("programme")) if rep else None
        current_plan = enrich_plan(rep.get("plan", []), C) if rep else []
        try:
            suggested = await asyncio.wait_for(_suggest_activities_ai(text_input, current_plan), timeout=90)
        except Exception as exc:
            logger.error("Activity suggestion error: %s", exc)
            raise HTTPException(500, "AI activity suggestion failed — please try again")
        return {"current_plan": current_plan, "suggested": suggested}

    @r.post("/counsellor/bookings/{bid}/assign-activities")
    async def assign_activities(bid: str, body: AssignActivitiesIn, user: dict = Depends(counsellor_user)):
        """Assign counsellor-selected activities to the student as a fresh 14-day plan."""
        b = await db.bookings.find_one({"id": bid}, {"_id": 0})
        stu = await db.users.find_one({"id": (b or {}).get("student_id")}, {"_id": 0, "programme": 1}) if b else None
        if not b or (stu or {}).get("programme", "equimind") not in programmes.peers(user.get("programme")):
            raise HTTPException(404, "Booking not found")
        if b.get("assigned_plan_id"):
            raise HTTPException(409, "A plan was already assigned for this session")
        plan = []
        for a in body.activities:
            plan.append({
                "id": str(a.get("id") or f"cou-{uuid.uuid4().hex[:8]}"),
                "name": str(a.get("name", "Activity"))[:80],
                "short": str(a.get("name", "Activity"))[:20],
                "area": str(a.get("area", "C")),
                "time": str(a.get("time", "10 minutes")),
                "when": str(a.get("when", "Anytime")),
                "why": str(a.get("why", "")),
                "steps": [str(s) for s in (a.get("steps") or [])[:4]],
                "source": a.get("source", "counsellor"),
            })
        rep = await latest(b["student_id"])
        stu_doc = await db.users.find_one({"id": b["student_id"]}, {"_id": 0})
        if not rep:
            # student hasn't taken the digital check-in: the counsellor's plan becomes their first plan
            rep = {"id": None, "user_id": b["student_id"], "programme": (stu_doc or {}).get("programme") or "equimind"}
        new_id = str(uuid.uuid4())
        now_ts = _now().isoformat()
        copy_keys = ("user_id", "programme", "overall", "path", "areas", "priorities",
                     "context", "honest_line", "narrative", "loop", "loop_note", "scores", "high_items")
        new_report = {
            **{k: v for k, v in rep.items() if k in copy_keys},
            "student": {k: (stu_doc or {}).get(k, "") for k in ("name", "program", "level", "year", "institution", "student_code")},
            "id": new_id,
            "created_at": now_ts,
            "kind": "counsellor_assigned",
            "plan_days": body.plan_days,
            "parent_id": rep["id"],
            "booking_id": bid,
            "counsellor_id": user["id"],
            "plan": plan,
            "ticks": [],
            "moods": {},
            "daily_notes": {},
            "feedback": {},
            "logged_days": [],
            "tracker": {},
            "reflections": {},
        }
        await db.reports.insert_one(dict(new_report))
        done = {"assigned_plan_id": new_id}
        if b.get("kind") == "in_person" and b.get("status") == "confirmed":
            done["status"] = "completed"  # in-person session is wrapped up when the plan is submitted
        await db.bookings.update_one({"id": bid}, {"$set": done})
        notify.fire(notify.send(
            "counsellor_plan", b["student_id"],
            "Your counsellor has set a new activity plan",
            f"A new {body.plan_days}-day plan based on your session is ready on your dashboard.",
            url="/dashboard", key=f"counsellor_plan:{new_id}",
        ))
        return {k: v for k, v in new_report.items() if k != "_id"}

    @r.post("/counsellor/students")
    async def add_student(body: NewStudentIn, user: dict = Depends(counsellor_user)):
        """Counsellor registers a student who isn't on the platform yet (they then appear on the demo login list)."""
        group = programmes.peers(user.get("programme"))
        prog = body.programme or user.get("programme") or "equimind"
        if prog not in group:
            raise HTTPException(422, f"Programme must be one of: {', '.join(group)}")
        C = programmes.get(prog)
        sample = next((u for u in C.DEMO_USERS if u["role"] == "student"), {})
        sid = f"add-{uuid.uuid4().hex[:10]}"
        code = body.student_code.strip() or f"{CODE_PREFIX.get(prog, 'ST')}-{uuid.uuid4().hex[:4].upper()}"
        doc = {"id": sid, "role": "student", "programme": prog, "name": body.name.strip(), "program": body.program.strip(),
               "year": body.year.strip(), "level": body.level.strip() or DEFAULT_LEVEL.get(prog, ""),
               "institution": sample.get("institution", user.get("institution", "")), "student_code": code,
               "contact_email": body.contact_email.strip(), "phone": body.phone.strip(),
               "added_by": user["id"], "added_at": _now().isoformat()}
        await db.users.insert_one(dict(doc))
        return doc

    @r.post("/counsellor/students/{uid}/session")
    async def start_in_person(uid: str, user: dict = Depends(counsellor_user)):
        """Open an in-person session record right now, so the counsellor can write notes and set activities."""
        u = await db.users.find_one({"id": uid, "role": "student", "programme": programmes.peer_q(user)}, {"_id": 0})
        if not u:
            raise HTTPException(404, "Student not found")
        existing = await db.bookings.find_one({"student_id": uid, "counsellor_id": user["id"], "kind": "in_person", "status": "confirmed"}, {"_id": 0})
        if existing:
            return await booking_out(existing)
        sid, bid = str(uuid.uuid4()), str(uuid.uuid4())
        start = _now().replace(second=0, microsecond=0).isoformat()
        await db.slots.insert_one({"id": sid, "counsellor_id": user["id"], "start": start, "minutes": 30,
                                   "mode": "In person · with counsellor", "booked_by": uid, "booking_id": bid, "adhoc": True})
        rep = await latest(uid)
        doc = {"id": bid, "student_id": uid, "counsellor_id": user["id"], "slot_id": sid, "kind": "in_person", "status": "confirmed",
               "note": "", "preferred": "", "report_id": (rep or {}).get("id"), "counsellor_note": "", "created_at": _now().isoformat()}
        await db.bookings.insert_one(dict(doc))
        return await booking_out(doc)

    @r.get("/counsellor/students/{uid}")
    async def student_detail(uid: str, user: dict = Depends(counsellor_user)):
        u = await db.users.find_one({"id": uid, "role": "student", "programme": programmes.peer_q(user)}, {"_id": 0})
        if not u:
            raise HTTPException(404, "Student not found")
        rep = await latest(uid)
        sev, flags = attention_flags(rep)
        if rep:
            C = programmes.get(rep.get("programme"))
            rep["plan"] = enrich_plan(rep.get("plan", []), C)
            rep["next_activities"] = next_activities(rep, C=C)
        reports = [
            showcase.anchor_report(x, user_id=uid)
            for x in await db.reports.find({"user_id": uid, "demo_archived": {"$ne": True}}, {"_id": 0, "id": 1, "created_at": 1, "overall": 1}).sort("created_at", -1).to_list(50)
        ]
        bs = await db.bookings.find({"student_id": uid}, {"_id": 0}).sort("created_at", -1).to_list(50)
        return {"student": u, "report": rep, "reports": reports, "severity": sev, "flags": flags,
                "bookings": [await booking_out(b) for b in bs]}

    # ------------------------------------------------ Help a Friend (student + counsellor)
    @r.post("/friend-concerns")
    async def raise_concern(body: FriendConcernIn, user: dict = Depends(student_user)):
        if (user.get("programme") or "equimind") == "focusedge":
            raise HTTPException(403, "Not available for this programme")
        # route to a counsellor in the student's counselling group
        cou = await db.users.find_one({"role": "counsellor", "programme": programmes.peer_q(user)}, {"_id": 0, "id": 1})
        doc = {"id": str(uuid.uuid4()), "raised_by": user["id"], "raised_by_name": user["name"],
               "programme": user.get("programme") or "equimind", "counsellor_id": (cou or {}).get("id"),
               "friend_name": body.friend_name.strip(), "friend_contact": body.friend_contact.strip(),
               "relationship": body.relationship.strip(), "concern": body.concern.strip(),
               "friend_department": body.friend_department.strip(), "friend_class": body.friend_class.strip(),
               "status": "received", "counsellor_note": "",
               "created_at": _now().isoformat(), "updated_at": _now().isoformat()}
        await db.friend_concerns.insert_one(dict(doc))
        if doc["counsellor_id"]:
            notify.fire(notify.send("friend_concern", doc["counsellor_id"], "A student flagged a friend who may need help",
                                    f"{user['name']} has shared a concern about a friend ({doc['friend_name']}). Please review and reach out.",
                                    url="/counsellor", key=f"friend_concern_new:{doc['id']}"))
        return _friend_out(doc)

    @r.get("/friend-concerns")
    async def my_concerns(user: dict = Depends(student_user)):
        rows = await db.friend_concerns.find({"raised_by": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)
        return [_friend_out(c) for c in rows]

    @r.get("/counsellor/friend-concerns")
    async def group_concerns(user: dict = Depends(counsellor_user)):
        rows = await db.friend_concerns.find({"programme": programmes.peer_q(user)}, {"_id": 0}).sort("created_at", -1).to_list(300)
        return [_friend_out(c) for c in rows]

    @r.patch("/counsellor/friend-concerns/{cid}")
    async def update_concern(cid: str, body: FriendConcernUpdate, user: dict = Depends(counsellor_user)):
        c = await db.friend_concerns.find_one({"id": cid, "programme": programmes.peer_q(user)}, {"_id": 0})
        if not c:
            raise HTTPException(404, "Concern not found")
        upd = {"updated_at": _now().isoformat()}
        if body.status is not None:
            if body.status not in FRIEND_STATUSES:
                raise HTTPException(422, "Invalid status")
            upd["status"] = body.status
        if body.counsellor_note is not None:
            upd["counsellor_note"] = body.counsellor_note.strip()
        upd.setdefault("counsellor_id", c.get("counsellor_id") or user["id"])
        await db.friend_concerns.update_one({"id": cid}, {"$set": upd})
        nb = {**c, **upd}
        if body.status is not None and body.status != c.get("status"):
            notify.fire(notify.send("friend_concern", c["raised_by"], "Update on the friend you flagged",
                                    f"Your concern about {c['friend_name']} is now: {FRIEND_STATUS_LABEL[body.status]}.",
                                    url="/dashboard?tab=friends", key=f"friend_concern_upd:{cid}:{body.status}"))
        return _friend_out(nb)

    return r, counsellor_user


async def seed_slots(db, counsellor_id):
    """Keep ~5 days of demo availability (11:00, 14:30, 16:00 IST on weekdays)."""
    if await db.slots.count_documents({"counsellor_id": counsellor_id, "start": {"$gt": _now().isoformat()}}) >= 4:
        return
    day = datetime.now(IST).date()
    added = 0
    while added < 5:
        day += timedelta(days=1)
        if day.weekday() == 6:
            continue
        for h, m in ((11, 0), (14, 30), (16, 0)):
            iso = datetime(day.year, day.month, day.day, h, m, tzinfo=IST).astimezone(timezone.utc).isoformat()
            if not await db.slots.find_one({"counsellor_id": counsellor_id, "start": iso}):
                await db.slots.insert_one({"id": str(uuid.uuid4()), "counsellor_id": counsellor_id, "start": iso, "minutes": 30,
                                           "mode": "In person · Wellness Centre" if h != 16 else "Online video call",
                                           "booked_by": None, "booking_id": None})
        added += 1
