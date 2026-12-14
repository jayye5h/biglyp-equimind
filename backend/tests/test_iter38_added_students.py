"""Iteration 38: counsellor-added students, in-person sessions, counsellor-run check-in,
plan-only reports, day-15 counsellor context carried into the next digital report."""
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
PRIVATE = "TESTPRIVATE_zx91 do not leak"
DISCUSSION = "TEST_discussion: talked about exam stress and sleep routine"
NEXT_STEPS = "TEST_next: 10 min wind-down before bed, short walk after lunch"

db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
CREATED = {"users": [], "bookings": [], "reports": [], "slots": [], "assessments": []}
S = {}


def login(uid):
    r = requests.post(f"{API}/auth/demo-login", json={"user_id": uid})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    uids = CREATED["users"]
    for b in db.bookings.find({"student_id": {"$in": uids}}, {"id": 1, "slot_id": 1}):
        CREATED["bookings"].append(b["id"])
        if b.get("slot_id"):
            # free real slots booked by test students, remove adhoc ones
            db.slots.update_one({"id": b["slot_id"], "adhoc": {"$ne": True}}, {"$set": {"booked_by": None, "booking_id": None}})
            db.slots.delete_one({"id": b["slot_id"], "adhoc": True})
    db.bookings.delete_many({"id": {"$in": CREATED["bookings"]}})
    db.reports.delete_many({"user_id": {"$in": uids}})
    db.assessments.delete_many({"user_id": {"$in": uids}})
    db.sessions.delete_many({"user_id": {"$in": uids}})
    db.users.delete_many({"id": {"$in": uids}, "added_by": {"$exists": True}})


class TestAddedStudentFlow:
    # --- add student
    def test_01_add_student(self):
        h = login("cou-kavya")
        S["cou"] = h
        r = requests.post(f"{API}/counsellor/students", headers=h,
                          json={"name": "TEST_Walkin Iter38", "program": "B.Com", "year": "2nd year", "level": "UG"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["id"].startswith("add-") and d["programme"] == "equimind" and d["added_by"] == "cou-kavya"
        assert d["student_code"].startswith("EQ-")
        S["uid"] = d["id"]
        CREATED["users"].append(d["id"])

    def test_02_add_student_validation(self):
        r = requests.post(f"{API}/counsellor/students", headers=S["cou"], json={"name": "X"})
        assert r.status_code == 422
        r = requests.post(f"{API}/counsellor/students", headers=S["cou"], json={"name": "TEST_bad", "programme": "focusedge"})
        assert r.status_code == 422
        st = login("stu-ananya")
        r = requests.post(f"{API}/counsellor/students", headers=st, json={"name": "TEST_no"})
        assert r.status_code == 403

    def test_03_demo_users_list(self):
        r = requests.get(f"{API}/auth/demo-users")
        assert r.status_code == 200
        row = next((u for u in r.json() if u["id"] == S["uid"]), None)
        assert row and row["added_by_counsellor"] is True and row["programme"] == "equimind"

    def test_04_students_list_and_detail(self):
        r = requests.get(f"{API}/counsellor/students", headers=S["cou"])
        assert r.status_code == 200
        row = next(x for x in r.json() if x["student"]["id"] == S["uid"])
        assert row["student"]["added_by"] == "cou-kavya" and row["report"] is None
        r = requests.get(f"{API}/counsellor/students/{S['uid']}", headers=S["cou"])
        assert r.status_code == 200 and r.json()["report"] is None

    # --- in-person session
    def test_05_start_session(self):
        r = requests.post(f"{API}/counsellor/students/{S['uid']}/session", headers=S["cou"])
        assert r.status_code == 200, r.text
        b = r.json()
        assert b["kind"] == "in_person" and b["status"] == "confirmed" and b["slot"]["adhoc"] is True
        S["bid"] = b["id"]
        r2 = requests.post(f"{API}/counsellor/students/{S['uid']}/session", headers=S["cou"])
        assert r2.json()["id"] == b["id"]  # idempotent while open
        r3 = requests.post(f"{API}/counsellor/students/stu-nonexistent/session", headers=S["cou"])
        assert r3.status_code == 404

    def test_06_save_notes(self):
        r = requests.patch(f"{API}/counsellor/bookings/{S['bid']}", headers=S["cou"],
                           json={"discussion": DISCUSSION, "next_steps": NEXT_STEPS, "counsellor_note": PRIVATE})
        assert r.status_code == 200, r.text
        assert r.json()["discussion"] == DISCUSSION

    def test_07_sessions_list_contains_in_person(self):
        r = requests.get(f"{API}/counsellor/sessions", headers=S["cou"])
        assert r.status_code == 200
        assert any(b["id"] == S["bid"] and b["kind"] == "in_person" for b in r.json())

    def test_08_assign_plan(self):
        acts = [{"name": "TEST_Wind-down routine", "time": "10 minutes", "when": "Evening", "why": "Better sleep", "steps": ["Dim lights"]},
                {"name": "TEST_Lunch walk", "time": "15 minutes", "when": "Afternoon", "why": "Movement", "steps": ["Walk"]}]
        r = requests.post(f"{API}/counsellor/bookings/{S['bid']}/assign-activities", headers=S["cou"], json={"activities": acts})
        assert r.status_code == 200, r.text
        rep = r.json()
        assert rep["kind"] == "counsellor_assigned" and rep["parent_id"] is None and len(rep["plan"]) == 2
        assert "areas" not in rep or not rep.get("areas")
        S["plan_rid"] = rep["id"]
        b = db.bookings.find_one({"id": S["bid"]})
        assert b["status"] == "completed" and b["assigned_plan_id"] == rep["id"]
        r2 = requests.post(f"{API}/counsellor/bookings/{S['bid']}/assign-activities", headers=S["cou"], json={"activities": acts})
        assert r2.status_code == 409

    def test_09_lists_with_plan_only(self):
        r = requests.get(f"{API}/counsellor/students", headers=S["cou"])
        assert r.status_code == 200
        row = next(x for x in r.json() if x["student"]["id"] == S["uid"])
        assert row["report"]["assessed"] is False and row["report"]["kind"] == "counsellor_assigned"
        r = requests.get(f"{API}/counsellor/students/{S['uid']}", headers=S["cou"])
        assert r.status_code == 200, r.text
        r = requests.get(f"{API}/counsellor/sessions", headers=S["cou"])
        assert r.status_code == 200
        adm = login("adm-platform")
        r = requests.get(f"{API}/admin/stats?programme=equimind", headers=adm)
        assert r.status_code == 200, r.text

    def test_10_student_view_no_private(self):
        st = login(S["uid"])
        S["stu"] = st
        r = requests.get(f"{API}/reports", headers=st)
        assert r.status_code == 200 and r.json()[0]["id"] == S["plan_rid"]
        r = requests.get(f"{API}/reports/{S['plan_rid']}", headers=st)
        assert r.status_code == 200, r.text
        rep = r.json()
        assert rep["session_notes"]["discussion"] == DISCUSSION
        assert rep["session_notes"]["next_steps"] == NEXT_STEPS
        assert rep["session_notes"]["counsellor_name"]
        assert PRIVATE not in r.text
        r = requests.get(f"{API}/counselling/my", headers=st)
        assert r.status_code == 200 and PRIVATE not in r.text

    def test_11_counsellor_can_view_plan_report(self):
        r = requests.get(f"{API}/reports/{S['plan_rid']}", headers=S["cou"])
        assert r.status_code == 200 and r.json()["session_notes"]["discussion"] == DISCUSSION

    # --- request booking with specific counsellor
    def test_12_request_with_counsellor_id(self):
        r = requests.post(f"{API}/counselling/bookings", headers=S["stu"], json={"note": "TEST_again", "counsellor_id": "cou-kavya"})
        assert r.status_code == 200, r.text
        b = r.json()
        CREATED["bookings"].append(b["id"])
        assert b["kind"] == "request" and b["counsellor_id"] == "cou-kavya"
        requests.post(f"{API}/counselling/bookings/{b['id']}/cancel", headers=S["stu"])
        # out-of-group counsellor id falls back to an in-group counsellor
        r = requests.post(f"{API}/counselling/bookings", headers=S["stu"], json={"note": "TEST_x", "counsellor_id": "me-rahul"})
        assert r.status_code == 200
        b = r.json()
        CREATED["bookings"].append(b["id"])
        assert b["counsellor_id"] != "me-rahul"
        requests.post(f"{API}/counselling/bookings/{b['id']}/cancel", headers=S["stu"])

    # --- day-15 simulation + counsellor-run check-in carrying context
    def test_13_simulate_day15(self):
        created = (datetime.now(timezone.utc) - timedelta(days=15)).isoformat()
        ticks = [f"0-{d}" for d in range(10)] + [f"1-{d}" for d in range(3)]
        db.reports.update_one({"id": S["plan_rid"]}, {"$set": {"created_at": created, "logged_days": list(range(14)), "ticks": ticks}})
        r = requests.get(f"{API}/counsellor/students", headers=S["cou"])
        row = next(x for x in r.json() if x["student"]["id"] == S["uid"])
        assert row["report"]["journey_over"] is True

    def test_14_assessment_guard_registered_student(self):
        r = requests.post(f"{API}/counsellor/students/stu-rohan/assessments/start", headers=S["cou"])
        assert r.status_code == 404
        rahul = login("me-rahul")
        r = requests.post(f"{API}/counsellor/students/{S['uid']}/assessments/start", headers=rahul)
        assert r.status_code == 404

    def test_15_counsellor_runs_checkin(self):
        r = requests.post(f"{API}/counsellor/students/{S['uid']}/assessments/start", headers=S["cou"])
        assert r.status_code == 200, r.text
        a = r.json()
        CREATED["assessments"].append(a["id"])
        resp = {i["id"]: (i_n % 5) for i_n, i in enumerate(a["items"])}
        ctxq = {q["key"]: q["options"][0]["value"] for q in a.get("context_questions", [])}
        r = requests.post(f"{API}/counsellor/students/{S['uid']}/assessments/{a['id']}/submit", headers=S["cou"],
                          json={"responses": resp, "context": ctxq}, timeout=150)
        assert r.status_code == 200, r.text
        rep = r.json()
        S["new_rid"] = rep["id"]
        cc = rep["counsellor_context"]
        assert cc and cc["discussion"] == DISCUSSION and cc["next_steps"] == NEXT_STEPS and cc["days_logged"] == 14
        days = {x["name"]: x["days_done"] for x in cc["activities"]}
        assert days == {"TEST_Wind-down routine": 10, "TEST_Lunch walk": 3}
        names = [p["name"] for p in rep["plan"]]
        assert "TEST_Wind-down routine" in names and "TEST_Lunch walk" not in names
        assert any(p.get("source") == "counsellor" for p in rep["plan"])
        assert rep["taken_with_counsellor"] == "cou-kavya"
        assert PRIVATE not in r.text
        S["narr"] = rep.get("narrative")

    def test_16_new_report_views(self):
        r = requests.get(f"{API}/reports/{S['new_rid']}", headers=S["stu"])
        assert r.status_code == 200 and PRIVATE not in r.text
        assert r.json()["counsellor_context"]["counsellor_name"]
        print("NARRATIVE:", str(S.get("narr"))[:800])
        r = requests.get(f"{API}/counsellor/students", headers=S["cou"])
        assert r.status_code == 200
        adm = login("adm-platform")
        assert requests.get(f"{API}/admin/stats?programme=equimind", headers=adm).status_code == 200


class TestSchoolCounsellor:
    def test_school_add_focusedge(self):
        h = login("me-rahul")
        r = requests.post(f"{API}/counsellor/students", headers=h, json={"name": "TEST_FE Kid", "programme": "focusedge", "program": "Class 7 B"})
        assert r.status_code == 200, r.text
        d = r.json()
        CREATED["users"].append(d["id"])
        assert d["programme"] == "focusedge" and d["student_code"].startswith("FE-")
        r = requests.post(f"{API}/counsellor/students", headers=h, json={"name": "TEST_bad", "programme": "equimind"})
        assert r.status_code == 422
        demo = requests.get(f"{API}/auth/demo-users").json()
        assert any(u["id"] == d["id"] and u["programme"] == "focusedge" for u in demo)
        # mm-neha (same school group) sees it too
        neha = login("mm-neha")
        rows = requests.get(f"{API}/counsellor/students", headers=neha).json()
        assert any(x["student"]["id"] == d["id"] for x in rows)
        kav = requests.get(f"{API}/counsellor/students", headers=login("cou-kavya")).json()
        assert not any(x["student"]["id"] == d["id"] for x in kav)


class TestRegression:
    def test_kavya_sessions(self):
        rows = requests.get(f"{API}/counsellor/sessions", headers=login("cou-kavya")).json()
        rohan_ananya = [b for b in rows if b["student_id"] in ("stu-rohan", "stu-ananya", "stu-meera")]
        print("demo sessions:", [(b["student_id"], b["status"]) for b in rohan_ananya])
        assert len([b for b in rohan_ananya if b["status"] in ("confirmed", "pending")]) >= 2
        assert len([b for b in rohan_ananya if b["status"] == "completed"]) >= 1

    def test_rohan_detail(self):
        r = requests.get(f"{API}/counsellor/students/stu-rohan", headers=login("cou-kavya"))
        assert r.status_code == 200 and r.json()["report"]
