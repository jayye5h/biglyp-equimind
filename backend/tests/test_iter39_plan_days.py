"""Iteration 39: counsellor-set plan length (plan_days 3-30), New-assessment lock while a plan runs,
progress validation against plan length, Day N+1 counsellor plan end, counsellor check-in bypass."""
import os
from datetime import datetime, timedelta, timezone

import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv("/app/frontend/.env")
load_dotenv("/app/backend/.env")
BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
CREATED = {"users": [], "assessments": []}
S = {}
ACTS = [{"name": "TEST_Breathing", "time": "5 minutes", "when": "Morning", "why": "Calm", "steps": ["Breathe"]},
        {"name": "TEST_Walk", "time": "10 minutes", "when": "Evening", "why": "Move", "steps": ["Walk"]}]


def login(uid):
    r = requests.post(f"{API}/auth/demo-login", json={"user_id": uid})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    uids = CREATED["users"]
    for b in db.bookings.find({"student_id": {"$in": uids}}, {"id": 1, "slot_id": 1}):
        if b.get("slot_id"):
            db.slots.delete_one({"id": b["slot_id"], "adhoc": True})
        db.bookings.delete_one({"id": b["id"]})
    db.reports.delete_many({"user_id": {"$in": uids}})
    db.assessments.delete_many({"user_id": {"$in": uids}})
    db.sessions.delete_many({"user_id": {"$in": uids}})
    db.users.delete_many({"id": {"$in": uids}, "added_by": {"$exists": True}})


class TestAssessmentLock:
    # student cannot start a new assessment while the 14-day plan runs
    @pytest.mark.parametrize("uid", ["stu-ananya", "stu-meera"])
    def test_active_plan_409(self, uid):
        r = requests.post(f"{API}/assessments/start", headers=login(uid))
        assert r.status_code == 409, r.text
        assert "14-day plan" in r.json()["detail"]

    def test_rohan_plan_ended_can_start(self):
        h = login("stu-rohan")
        had = db.assessments.find_one({"user_id": "stu-rohan", "status": "in_progress"}, {"id": 1})
        r = requests.post(f"{API}/assessments/start", headers=h)
        assert r.status_code == 200, r.text
        assert r.json()["items"]
        if not had:  # remove only the in-progress assessment this test created
            db.assessments.delete_one({"id": r.json()["id"], "status": "in_progress"})


class TestPlanDays:
    def _session(self, name):
        cou = login("cou-kavya")
        r = requests.post(f"{API}/counsellor/students", headers=cou, json={"name": name, "program": "B.A."})
        assert r.status_code == 200, r.text
        uid = r.json()["id"]
        CREATED["users"].append(uid)
        b = requests.post(f"{API}/counsellor/students/{uid}/session", headers=cou).json()
        return cou, uid, b["id"]

    def test_01_validation_422(self):
        cou, uid, bid = self._session("TEST_Days Val")
        for bad in (2, 31, 0, -1):
            r = requests.post(f"{API}/counsellor/bookings/{bid}/assign-activities", headers=cou, json={"activities": ACTS, "plan_days": bad})
            assert r.status_code == 422, (bad, r.text)
        assert db.reports.count_documents({"user_id": uid}) == 0
        # default 14 when omitted
        r = requests.post(f"{API}/counsellor/bookings/{bid}/assign-activities", headers=cou, json={"activities": ACTS})
        assert r.status_code == 200 and r.json()["plan_days"] == 14

    def test_02_assign_5_days(self):
        cou, uid, bid = self._session("TEST_Days Five")
        S.update(cou=cou, uid=uid)
        r = requests.post(f"{API}/counsellor/bookings/{bid}/assign-activities", headers=cou, json={"activities": ACTS, "plan_days": 5})
        assert r.status_code == 200, r.text
        rep = r.json()
        assert rep["plan_days"] == 5 and rep["kind"] == "counsellor_assigned"
        S["rid"] = rep["id"]
        S["stu"] = login(uid)
        lst = requests.get(f"{API}/reports", headers=S["stu"]).json()
        assert lst[0]["id"] == rep["id"] and lst[0]["plan_days"] == 5 and lst[0].get("plan")
        assert requests.get(f"{API}/reports/{rep['id']}", headers=S["stu"]).json()["plan_days"] == 5

    def test_03_student_locked(self):
        r = requests.post(f"{API}/assessments/start", headers=S["stu"])
        assert r.status_code == 409 and "5-day" in r.json()["detail"]

    def test_04_counsellor_bypass(self):
        r = requests.post(f"{API}/counsellor/students/{S['uid']}/assessments/start", headers=S["cou"])
        assert r.status_code == 200, r.text
        CREATED["assessments"].append(r.json()["id"])

    def test_05_progress_bounds(self):
        url = f"{API}/reports/{S['rid']}/progress"
        ok = requests.patch(url, headers=S["stu"], json={"ticks": ["0-0", "1-4"], "logged_days": [0, 4], "moods": {"4": 3}})
        assert ok.status_code == 200, ok.text
        for bad in ({"ticks": ["0-5"]}, {"logged_days": [5]}, {"moods": {"5": 2}}, {"ticks": ["0-13"]}):
            r = requests.patch(url, headers=S["stu"], json=bad)
            assert r.status_code == 422, (bad, r.text)
        d = db.reports.find_one({"id": S["rid"]})
        assert d["ticks"] == ["0-0", "1-4"] and d["logged_days"] == [0, 4]

    def test_06_counsellor_views(self):
        rows = requests.get(f"{API}/counsellor/students", headers=S["cou"]).json()
        row = next(x for x in rows if x["student"]["id"] == S["uid"])
        assert row["report"]["plan_days"] == 5 and row["report"]["day"] == 1 and row["report"]["journey_over"] is False
        det = requests.get(f"{API}/counsellor/students/{S['uid']}", headers=S["cou"])
        assert det.status_code == 200, det.text

    def test_07_plan_end_day6(self):
        created = (datetime.now(timezone.utc) - timedelta(days=6)).isoformat()
        db.reports.update_one({"id": S["rid"]}, {"$set": {"created_at": created, "logged_days": [0, 1, 2, 3, 4],
                                                          "ticks": [f"0-{d}" for d in range(5)] + ["1-0", "1-1"]}})
        rows = requests.get(f"{API}/counsellor/students", headers=S["cou"]).json()
        row = next(x for x in rows if x["student"]["id"] == S["uid"])
        assert row["report"]["journey_over"] is True and row["report"]["day"] == 5

    def test_08_student_can_start_after_end_and_new_is_14(self):
        db.assessments.delete_many({"id": {"$in": CREATED["assessments"]}, "status": "in_progress"})
        r = requests.post(f"{API}/assessments/start", headers=S["stu"])
        assert r.status_code == 200, r.text
        a = r.json()
        resp = {i["id"]: (n % 5) for n, i in enumerate(a["items"])}
        ctxq = {q["key"]: q["options"][0]["value"] for q in a.get("context_questions", [])}
        r = requests.post(f"{API}/assessments/{a['id']}/submit", headers=S["stu"], json={"responses": resp, "context": ctxq}, timeout=180)
        assert r.status_code == 200, r.text
        rep = r.json()
        assert int(rep.get("plan_days") or 14) == 14
        cc = rep["counsellor_context"]
        assert cc["plan_days"] == 5 and cc["days_logged"] == 5
        assert {x["name"]: x["days_done"] for x in cc["activities"]} == {"TEST_Breathing": 5, "TEST_Walk": 2}
        # new 14-day plan locks again
        r = requests.post(f"{API}/assessments/start", headers=S["stu"])
        assert r.status_code == 409 and "14-day" in r.json()["detail"]


class TestRegression:
    def test_sessions_and_students(self):
        cou = login("cou-kavya")
        assert requests.get(f"{API}/counsellor/sessions", headers=cou).status_code == 200
        rows = requests.get(f"{API}/counsellor/students", headers=cou).json()
        an = next(x for x in rows if x["student"]["id"] == "stu-ananya")
        assert 8 <= an["report"]["day"] <= 14 and an["report"]["plan_days"] == 14
