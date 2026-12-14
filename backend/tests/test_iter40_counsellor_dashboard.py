# Iteration 40: counsellor early-signs dashboard API (GET /api/counsellor/dashboard)
import os
from datetime import datetime, timezone, timedelta
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
BANDS = [(0, 20), (21, 40), (41, 60), (61, 80), (81, 100)]


def login(uid):
    r = requests.post(f"{BASE_URL}/api/auth/demo-login", json={"user_id": uid})
    if r.status_code != 200:
        pytest.skip(f"demo login failed for {uid}")
    s = requests.Session()
    s.headers["Authorization"] = f"Bearer {r.json()['token']}"
    return s


@pytest.fixture(scope="module")
def kavya():
    return login("cou-kavya")


@pytest.fixture(scope="module")
def rahul():
    return login("me-rahul")


@pytest.fixture(scope="module")
def neha():
    return login("mm-neha")


# Auth
def test_dashboard_requires_auth():
    r = requests.get(f"{BASE_URL}/api/counsellor/dashboard")
    assert r.status_code in (401, 403)


def test_dashboard_forbidden_for_student():
    users = requests.get(f"{BASE_URL}/api/auth/demo-users").json()
    stu = next(u for u in users if u["role"] == "student")
    s = login(stu["id"])
    assert s.get(f"{BASE_URL}/api/counsellor/dashboard").status_code in (401, 403)


# EquiMind counsellor
def test_kavya_structure(kavya):
    d = kavya.get(f"{BASE_URL}/api/counsellor/dashboard").json()
    assert [p["key"] for p in d["programmes"]] == ["equimind"]
    p = d["programmes"][0]
    assert len(p["areas"]) >= 1
    lk = [k for k, _ in p["living_options"]]
    assert "hostel" in lk and "na" not in lk
    assert all(s["programme"] == "equimind" for s in d["students"])
    for s in d["students"]:
        assert "_id" not in s
        dates = [c["date"] for c in s["checkins"]]
        assert dates == sorted(dates, reverse=True), "checkins must be newest-first"
        for c in s["checkins"]:
            assert set(c["scores"]) >= {a["key"] for a in p["areas"]}


def test_kavya_grid_sums(kavya):
    d = kavya.get(f"{BASE_URL}/api/counsellor/dashboard").json()
    p = d["programmes"][0]
    checked = [s for s in d["students"] if s["checkins"]]
    print("kavya checked-in:", len(checked), "early:",
          sum(1 for s in checked if any(v <= 40 for v in s["checkins"][0]["scores"].values())))
    for a in p["areas"]:
        n = sum(1 for s in checked for lo, hi in BANDS if lo <= s["checkins"][0]["scores"][a["key"]] <= hi)
        assert n == len(checked)


def test_kavya_checkin_dates(kavya):
    d = kavya.get(f"{BASE_URL}/api/counsellor/dashboard").json()
    now = datetime.now(timezone.utc)
    allc = [datetime.fromisoformat(c["date"]) for s in d["students"] for c in s["checkins"]]
    print("min", min(allc), "max", max(allc), "count", len(allc))
    assert allc


# School counsellors
def test_rahul_group(rahul):
    d = rahul.get(f"{BASE_URL}/api/counsellor/dashboard").json()
    keys = [p["key"] for p in d["programmes"]]
    assert {"mindmellow", "mindedge", "focusedge"} <= set(keys)
    areas = {p["key"]: len(p["areas"]) for p in d["programmes"]}
    print(areas)
    assert areas["mindedge"] == 6
    assert areas["focusedge"] == 10
    fe = next(p for p in d["programmes"] if p["key"] == "focusedge")
    assert all(a["short"] for a in fe["areas"])
    print({s["programme"]: s["program"] for s in d["students"]})


def test_neha_same_group(neha):
    d = neha.get(f"{BASE_URL}/api/counsellor/dashboard").json()
    assert "mindmellow" in [p["key"] for p in d["programmes"]]


# No cross-tenant leakage
def test_no_equimind_students_for_school(rahul):
    d = rahul.get(f"{BASE_URL}/api/counsellor/dashboard").json()
    assert all(s["programme"] != "equimind" for s in d["students"])
