"""Sample student group for the counsellor dashboards (50 total: EquiMind 14, MindMellow/MindEdge/FocusEdge 12 each).

Each sample student gets 1-3 real check-ins (app scoring, template narrative, no AI calls) spread over the last ~100 days,
so the score-band grid, timeline filters and trend arrows have realistic data. Sample students are flagged `sample: True`,
labelled "Sample" in the counsellor views and do NOT appear on the demo login list.

Run: cd /app/backend && python scripts/seed_sample_cohort.py   (safe to re-run: same students/check-ins are updated in place;
older sample check-ins from earlier runs are archived, never deleted)"""
import asyncio
import os
import random
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from dotenv import load_dotenv  # noqa: E402

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
from motor.motor_asyncio import AsyncIOMotorClient  # noqa: E402

import programmes  # noqa: E402
from scoring import pick_items, score_responses, priority_pages, build_plan, body_pattern  # noqa: E402
from narrative import fallback  # noqa: E402

FIRST = ["Aanya", "Aditi", "Aditya", "Akshay", "Alisha", "Amaan", "Ananya", "Anika", "Arnav", "Aryan", "Avni", "Ayaan", "Bhavya", "Chirag",
         "Dev", "Devika", "Dhruv", "Disha", "Esha", "Farhan", "Gauri", "Harsh", "Ira", "Ishaan", "Ishita", "Jai", "Jiya", "Kabir", "Kavya",
         "Krish", "Lavanya", "Madhav", "Mahi", "Manav", "Mira", "Naina", "Neel", "Nikhil", "Nisha", "Om", "Pari", "Pranav", "Prisha", "Rahul",
         "Rehan", "Reva", "Rishi", "Riya", "Rohan", "Saanvi", "Sahil", "Samar", "Sara", "Shaurya", "Shreya", "Siddharth", "Simran", "Tanvi",
         "Tara", "Tejas", "Uday", "Vaani", "Varun", "Ved", "Vivaan", "Yash", "Zara", "Zoya", "Aarohi", "Kiaan", "Myra", "Advait", "Navya"]
LAST = ["Sharma", "Verma", "Iyer", "Nair", "Reddy", "Patel", "Gupta", "Menon", "Rao", "Khan", "Singh", "Das", "Joshi", "Kulkarni", "Bose",
        "Pillai", "Mehta", "Chopra", "Banerjee", "Shetty", "Malhotra", "Fernandes", "Kapoor", "Agarwal", "Mishra", "Desai", "Saxena", "Thomas"]
COHORT = {
    "equimind": (14, None),
    "mindmellow": (12, [f"Class {c} · {s}" for c in (11, 12) for s in ("Science", "Commerce", "Humanities")]),
    "mindedge": (12, [f"Grade {g} · Section {s}" for g in (9, 10) for s in "ABC"]),
    "focusedge": (12, [f"Grade {g} · Section {s}" for g in (6, 7, 8) for s in "ABC"]),
}
EQ_COURSES = [("B.Tech, Computer Science", "UG"), ("B.Tech, Mechanical", "UG"), ("B.Com", "UG"), ("B.A. Psychology", "UG"), ("B.Sc Physics", "UG"),
              ("BBA", "UG"), ("B.Des", "UG"), ("MBA", "PG"), ("M.Sc Data Science", "PG"), ("M.A. Economics", "PG")]
PFX = {"equimind": "eq", "mindmellow": "mm", "mindedge": "me", "focusedge": "fe"}
LIVING = [("hostel", 45), ("family", 30), ("relatives", 15), ("alone", 10)]


def wchoice(rng, pairs):
    return rng.choices([p for p, _ in pairs], [w for _, w in pairs])[0]


def build_cohort(prog: str, now: datetime) -> tuple[list, list, list]:
    """Generate deterministic sample users, assessments, and reports for a programme."""
    n, classes = COHORT[prog]
    C = programmes.get(prog)
    inst = next(u for u in C.DEMO_USERS if u["role"] == "student")["institution"]
    rng = random.Random(f"cohort-{prog}")
    users, reports, assessments = [], [], []
    for i in range(n):
        first, last = rng.choice(FIRST), rng.choice(LAST)
        sid = f"smp-{PFX[prog]}-{i + 1:03d}"
        if classes:
            program, level, year = rng.choice(classes), "", ""
        else:
            program, level = rng.choice(EQ_COURSES)
            year = rng.choice(["1st year", "2nd year", "3rd year"] if level == "UG" else ["1st year", "2nd year"])
        users.append({"id": sid, "role": "student", "programme": prog, "name": f"{first} {last}", "program": program, "year": year,
                      "level": level, "institution": inst, "student_code": f"SMP-{PFX[prog].upper()}-{i + 1:03d}", "sample": True,
                      "added_at": now.isoformat()})
        # latent strain per area: most students steady, some struggling in 1-3 areas
        base = rng.choice([0.5, 0.7, 0.9, 1.1, 1.4, 1.8])
        strain = {a["key"]: min(3.8, max(0.1, base + rng.gauss(0, 0.4) + (1.3 if rng.random() < 0.15 else 0))) for a in C.AREAS}
        living = wchoice(rng, LIVING) if prog == "equimind" else None
        n_checks = rng.choices([1, 2, 3], [35, 40, 25])[0]
        day = rng.randint(1, 20)  # days ago of the latest check-in
        dates = sorted([day + k * rng.randint(16, 40) for k in range(n_checks)], reverse=True)  # oldest first
        prev_items, prev_summary = set(), None
        drift = rng.choice([-0.35, -0.2, 0, 0.2, 0.35])  # negative = improving over time
        for k, ago in enumerate(dates):
            created = (now - timedelta(days=ago, hours=rng.randint(0, 10))).replace(microsecond=0)
            items = pick_items(rng.randint(0, 10**9), prev_items, C)
            prev_items = set(items)
            factor = drift * (k - (n_checks - 1) / 2)
            resp = {it: int(min(4, max(0, round(rng.gauss(strain[C.ITEMS[it]["area"]] + factor, 0.6))))) for it in items}
            result = score_responses(items, resp, C)
            pages = priority_pages(result, items, resp, C)
            ctx = None
            if living:
                ctx = C.context_summary({"living": living, "contact": rng.choice(["daily", "weekly_few", "weekly", "rarely"]),
                                         "lonely": rng.choice(["never", "rarely", "sometimes", "often"])}, result["areas"])
            aid, rid = f"smp-a-{sid}-{k}", f"smp-r-{sid}-{k}"  # stable ids so re-runs update in place
            latest = k == n_checks - 1
            e = ago
            logged = sorted(rng.sample(range(min(e + 1, 14)), k=rng.randint(0, min(e + 1, 14)))) if latest else list(range(14))
            moods = {str(d): rng.choice([0, 1, 1, 2, 2, 3, 3, 4]) for d in logged}
            plan = build_plan(pages, C)
            ticks = [f"{a}-{d}" for d in logged for a in range(len(plan)) if rng.random() < 0.55]
            assessments.append({"id": aid, "user_id": sid, "programme": prog, "kind": "first" if k == 0 else "retake", "items": items,
                                "status": "completed", "created_at": created.isoformat(), "completed_at": created.isoformat(), "responses": resp})
            reports.append({
                "id": rid, "assessment_id": aid, "user_id": sid, "created_at": created.isoformat(), "kind": "first" if k == 0 else "retake",
                "version": f"{C.NAME} v4.0", "programme": prog, "sample": True,
                "student": {kk: users[-1].get(kk, "") for kk in ("name", "program", "level", "year", "institution", "student_code")},
                **result, "narrative": fallback(first, result, C), "priority_pages": pages, "plan": plan,
                "body_pattern": body_pattern(result, C), "previous": prev_summary,
                "ticks": ticks, "moods": moods, "logged_days": logged, "tracker": {}, "reflections": {}, "context": ctx,
            })
            prev_summary = {"areas": result["areas"], "overall": result["overall"], "created_at": created.isoformat()}
    return users, assessments, reports


async def main():
    db = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    now = datetime.now(timezone.utc)
    for prog in COHORT:
        users, assessments, reports = build_cohort(prog, now)
        for coll, docs in ((db.users, users), (db.assessments, assessments), (db.reports, reports)):
            for d in docs:
                await coll.replace_one({"id": d["id"]}, d, upsert=True)
        keep = [r["id"] for r in reports]
        stale = await db.reports.update_many({"sample": True, "programme": prog, "id": {"$nin": keep}, "demo_archived": {"$ne": True}},
                                             {"$set": {"demo_archived": True}})
        print(f"{prog}: {len(users)} sample students, {len(reports)} check-ins ({stale.modified_count} older sample check-ins archived)")


if __name__ == "__main__":
    asyncio.run(main())
