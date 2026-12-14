"""Showcase demo data for all four programmes.

Per programme: one student at Day 15 (14 days complete, Day-15 popup shows), one at Day 7 (7 days logged),
one fresh (check-in just taken, Day 1, nothing logged).
Per programme: 2 upcoming confirmed sessions + 1 completed session (with discussion + next steps).
  EquiMind -> Dr. Kavya Menon, MindMellow -> Ms. Neha Kapoor, MindEdge + FocusEdge -> Mr. Rahul Iyer.

Run: cd /app/backend && python scripts/seed_showcase.py   (safe to re-run; resets these demo profiles/sessions)"""
import asyncio
import os
import random
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests
from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
API = "http://localhost:8001/api"

# programme: (day15 student, day7 student, fresh student, counsellor)
PLAN = {
    "equimind":   ("stu-rohan", "stu-ananya", "stu-meera", "cou-kavya"),
    "mindmellow": ("mm-aarav", "mm-diya", "mm-kabir", "mm-neha"),
    "mindedge":   ("me-riya", "me-arjun", "me-sana", "me-rahul"),
    "focusedge":  ("fe-vihaan", "fe-aarav", "fe-meher", "me-rahul"),
}
# answer bias per state (0-4, higher = more strain): moderate / mixed / struggling
BIAS = {"day15": (1, 2), "day7": (1, 3), "fresh": (2, 4)}

NOTES = {
    "day7": "Exams are piling up and I can't switch off at night. I'd like help making a study routine I can stick to.",
    "fresh": "I've been feeling low and tired for a couple of weeks and I don't really know why. I'd like to talk to someone.",
    "day15": "I finished my 14-day plan and want to talk about what to do next.",
}
DISCUSSION = ("We went over the 14-day plan together. Sleep and morning routine improved the most; evenings before tests are "
              "still hard. We talked about breaking revision into 25-minute blocks and using the breathing exercise before starting. "
              "Student felt more in control and was open about what still feels heavy.")
NEXT_STEPS = ("1) Keep the fixed wake-up time on weekdays. 2) Two 25-minute study blocks each evening with a 5-minute break. "
              "3) 4-7-8 breathing before tests. 4) Message a friend or family member twice this week. Check in again in two weeks.")


def login(uid):
    r = requests.post(f"{API}/auth/demo-login", json={"user_id": uid}, timeout=30)
    r.raise_for_status()
    return {"Authorization": f"Bearer {r.json()['token']}"}


def take_checkin(uid, state):
    h = login(uid)
    a = requests.post(f"{API}/assessments/start", headers=h, timeout=30).json()
    rnd = random.Random(f"{uid}-{state}")
    lo, hi = BIAS[state]
    responses = {i["id"]: rnd.randint(lo, hi) for i in a["items"]}
    ctx = None
    if a.get("context_questions"):
        ctx = {"living": "hostel", "contact": "weekly", "lonely": "sometimes" if state != "fresh" else "often"}
    r = requests.post(f"{API}/assessments/{a['id']}/submit", headers=h, json={"responses": responses, "context": ctx}, timeout=180)
    r.raise_for_status()
    print(f"  {uid}: check-in done (overall {r.json().get('overall')})")


async def main():
    db = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    now = datetime.now(timezone.utc)
    students = {uid: st for p in PLAN.values() for uid, st in zip(p[:3], ("day15", "day7", "fresh"))}

    # 1) make sure every student has a check-in report (real flow, AI-written narrative)
    for uid, st in students.items():
        if not await db.reports.find_one({"user_id": uid, "kind": {"$nin": ["continuation", "counsellor_assigned"]}}):
            await asyncio.to_thread(take_checkin, uid, st)

    # 2) set each profile's state via the admin seed-profile endpoint
    admin = login("adm-platform")
    for uid, st in students.items():
        r = requests.post(f"{API}/admin/seed-profile", headers=admin, json={"uid": uid, "state": st}, timeout=30).json()
        print(f"  {uid}: {r['message']}")

    # 3) create 2 upcoming + 1 completed per programme (skipped if this script already created them; nothing is deleted)
    for prog, (s15, s7, sf, cou) in PLAN.items():
        if await db.bookings.find_one({"demo_seed": prog}):
            print(f"  {prog}: showcase sessions already exist - skipped")
            continue
        # upcoming: day7 + fresh students book the counsellor's next free slots
        for uid, st in ((s7, "day7"), (sf, "fresh")):
            slot = await db.slots.find_one({"counsellor_id": cou, "booked_by": None, "removed": {"$ne": True}, "start": {"$gt": now.isoformat()}}, sort=[("start", 1)])
            rep = await db.reports.find_one({"user_id": uid, "demo_archived": {"$ne": True}}, {"_id": 0, "id": 1}, sort=[("created_at", -1)])
            bid = str(uuid.uuid4())
            await db.slots.update_one({"id": slot["id"]}, {"$set": {"booked_by": uid, "booking_id": bid}})
            await db.bookings.insert_one({"id": bid, "student_id": uid, "counsellor_id": cou, "slot_id": slot["id"], "kind": "slot",
                                          "status": "confirmed", "note": NOTES[st], "preferred": "", "report_id": rep["id"],
                                          "counsellor_note": "", "created_at": now.isoformat(), "demo_seed": prog})
            print(f"  {prog}: upcoming {uid} with {cou} at {slot['start']}")
        # completed: day15 student had a session 4 days ago
        start = (now - timedelta(days=4)).replace(hour=8, minute=30, second=0, microsecond=0)
        rep = await db.reports.find_one({"user_id": s15, "demo_archived": {"$ne": True}}, {"_id": 0, "id": 1}, sort=[("created_at", -1)])
        sid, bid = str(uuid.uuid4()), str(uuid.uuid4())
        await db.slots.insert_one({"id": sid, "counsellor_id": cou, "start": start.isoformat(), "minutes": 30, "mode": "In person · Wellness Centre",
                                   "booked_by": s15, "booking_id": bid, "demo_past": True})
        await db.bookings.insert_one({"id": bid, "student_id": s15, "counsellor_id": cou, "slot_id": sid, "kind": "slot", "status": "completed",
                                      "note": "Evenings before tests feel overwhelming. I'd like some help with that.", "preferred": "",
                                      "report_id": rep["id"], "counsellor_note": "Engaged well. Follow up after the next test week.",
                                      "discussion": DISCUSSION, "next_steps": NEXT_STEPS,
                                      "created_at": (start - timedelta(days=2)).isoformat(), "demo_seed": prog})
        print(f"  {prog}: completed {s15} with {cou} on {start.isoformat()}")


if __name__ == "__main__":
    asyncio.run(main())
