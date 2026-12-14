# Iteration 41: sample cohort, trend data, dashboard xlsx export, archived check-ins ignored
import io
import os
import pytest
import requests
from openpyxl import load_workbook

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")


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
def kdash(kavya):
    r = kavya.get(f"{BASE_URL}/api/counsellor/dashboard", timeout=60)
    assert r.status_code == 200
    return r.json()


@pytest.fixture(scope="module")
def rdash(rahul):
    r = rahul.get(f"{BASE_URL}/api/counsellor/dashboard", timeout=60)
    assert r.status_code == 200
    return r.json()


# Sample data
def test_demo_users_exclude_samples():
    users = requests.get(f"{BASE_URL}/api/auth/demo-users").json()
    assert users and not any(u["id"].startswith("smp-") for u in users)


def test_kavya_counts(kdash):
    checked = [s for s in kdash["students"] if s["checkins"]]
    smp = [s for s in checked if s["sample"]]
    print("kavya checked", len(checked), "sample", len(smp))
    assert len(smp) == 80
    assert 80 <= len(checked) <= 95
    assert all(s["id"].startswith("smp-eq-") for s in smp)
    assert all(1 <= len(s["checkins"]) <= 3 for s in smp)


def test_rahul_counts(rdash):
    for prog in ("mindedge", "mindmellow", "focusedge"):
        checked = [s for s in rdash["students"] if s["programme"] == prog and s["checkins"]]
        smp = [s for s in checked if s["sample"]]
        print(prog, len(checked), len(smp))
        assert len(smp) == 60
        assert 60 <= len(checked) <= 70


def test_archived_not_in_dashboard(kdash, rdash):
    # live sample report ids follow smp-r-<sid>-<k>; archived ones from the first run must not appear
    for d in (kdash, rdash):
        for s in d["students"]:
            if s["sample"]:
                for c in s["checkins"]:
                    assert c["report_id"].startswith(f"smp-r-{s['id']}-"), c["report_id"]
                ks = sorted(int(c["report_id"].rsplit("-", 1)[1]) for c in s["checkins"])
                assert ks == list(range(len(ks)))


def test_sample_checkin_span(kdash):
    from datetime import datetime, timezone
    now = datetime.now(timezone.utc)
    ages = [(now - datetime.fromisoformat(c["date"])).days for s in kdash["students"] if s["sample"] for c in s["checkins"]]
    print("age min/max", min(ages), max(ages))
    assert min(ages) >= 0 and max(ages) <= 125


def test_sample_student_page(kavya):
    r = kavya.get(f"{BASE_URL}/api/counsellor/students/smp-eq-001", timeout=30)
    print(r.status_code, r.text[:300])
    assert r.status_code == 200
    j = r.json()
    assert j["student"]["sample"] is True


def test_sample_living_present(kdash):
    livings = {c["living"] for s in kdash["students"] if s["sample"] for c in s["checkins"]}
    print(livings)
    assert {"hostel", "family"} <= livings


# Export
def _body(n=2):
    return {"programme_name": "EquiMind", "filters": ["All students", "Grid: All time", "Student list: All time"],
            "areas": ["A", "B"], "bands": [{"band": b, "counts": [1, 2]} for b in ("0-20", "21-40", "41-60", "61-80", "81-100")],
            "students": [{"name": f"TEST_s{i}", "klass": "BBA", "sample": i == 0, "date": "2026-12-01T10:00:00+00:00",
                          "scores": [30, 70], "changes": [5, -4], "flags": "x"} for i in range(n)],
            "checked_in": 10, "early": 3}


def test_export_requires_auth():
    assert requests.post(f"{BASE_URL}/api/counsellor/dashboard/export", json=_body()).status_code in (401, 403)


def test_export_forbidden_student():
    s = login("stu-ananya")
    assert s.post(f"{BASE_URL}/api/counsellor/dashboard/export", json=_body()).status_code == 403


def test_export_validation(kavya):
    b = _body()
    b["areas"] = []
    assert kavya.post(f"{BASE_URL}/api/counsellor/dashboard/export", json=b).status_code == 422


def test_export_xlsx(kavya):
    r = kavya.post(f"{BASE_URL}/api/counsellor/dashboard/export", json=_body())
    assert r.status_code == 200
    assert "spreadsheetml" in r.headers["content-type"]
    assert "early-signs-equimind-" in r.headers.get("content-disposition", "")
    wb = load_workbook(io.BytesIO(r.content))
    assert wb.sheetnames == ["Score bands", "Student scores"]
    ws = wb["Score bands"]
    assert "EquiMind" in ws["A1"].value
    assert ws["A3"].value.startswith("Filters: All students")
    assert [ws.cell(row=r_, column=1).value for r_ in range(6, 11)] == ["0-20", "21-40", "41-60", "61-80", "81-100"]
    assert ws.cell(row=6, column=3).value == 2
    assert ws.cell(row=6, column=2).fill.fgColor.rgb.endswith("F4A6AE")
    ws2 = wb["Student scores"]
    assert [c.value for c in ws2[5]] == ["Name", "Class / course", "Checked in", "A", "Change", "B", "Change", "Other early signs"]
    assert ws2["A6"].value == "TEST_s0 (sample)"
    assert ws2["A7"].value == "TEST_s1"
    assert ws2["C6"].value == "2026-12-01"
    assert ws2["E6"].value == "+5" and ws2["G6"].value == "-4"


def test_export_with_null_change(kavya):
    b = _body(1)
    b["students"][0]["changes"] = [None, 0]
    b["students"][0]["scores"] = [None, 50]
    b["students"][0]["date"] = None
    r = kavya.post(f"{BASE_URL}/api/counsellor/dashboard/export", json=b)
    assert r.status_code == 200
    ws2 = load_workbook(io.BytesIO(r.content))["Student scores"]
    assert ws2["D6"].value == "—" and ws2["E6"].value in (None, "") and ws2["G6"].value == "0" and ws2["C6"].value == "—"


# Regression
def test_admin_stats():
    s = login("adm-platform")
    for p in ("equimind", "mindedge", "mindmellow", "focusedge"):
        r = s.get(f"{BASE_URL}/api/admin/stats", params={"programme": p}, timeout=60)
        assert r.status_code == 200, p
        j = r.json()
        print(p, j.get("students"), j.get("total_checkins"))
        assert j["students"] >= 60


def test_admin_stats_excludes_archived(kdash):
    s = login("adm-platform")
    j = s.get(f"{BASE_URL}/api/admin/stats", params={"programme": "equimind"}).json()
    total = sum(len(st["checkins"]) for st in kdash["students"])
    print("admin total", j["total_checkins"], "dashboard total", total)
    # admin counts all equimind reports (any counsellor) - must not include ~archived ones (which would roughly double)
    assert j["total_checkins"] < total * 1.5
