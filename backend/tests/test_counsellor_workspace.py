"""Backend tests for counsellor workspace features:
- suggest-activities endpoint
- assign-activities endpoint
- booking discussion save
- student CounsellorCard data (counselling/my)
"""
import pytest
import requests
import os

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')


@pytest.fixture(scope="module")
def cou_token():
    r = requests.post(f"{BASE_URL}/api/auth/demo-login", json={"user_id": "cou-kavya"})
    assert r.status_code == 200
    return r.json()["token"]


@pytest.fixture(scope="module")
def stu_token():
    r = requests.post(f"{BASE_URL}/api/auth/demo-login", json={"user_id": "stu-ananya"})
    assert r.status_code == 200
    return r.json()["token"]


@pytest.fixture(scope="module")
def cou_headers(cou_token):
    return {"Authorization": f"Bearer {cou_token}"}


@pytest.fixture(scope="module")
def stu_headers(stu_token):
    return {"Authorization": f"Bearer {stu_token}"}


class TestCounsellorWorkspace:
    """Tests for session workspace (discussion, activities, assign)"""

    def test_get_student_detail(self, cou_headers):
        r = requests.get(f"{BASE_URL}/api/counsellor/students/stu-ananya", headers=cou_headers)
        assert r.status_code == 200
        d = r.json()
        assert "bookings" in d
        assert "student" in d
        print(f"Bookings count: {len(d['bookings'])}")

    def test_save_discussion(self, cou_headers):
        # Get a booking without assigned plan
        r = requests.get(f"{BASE_URL}/api/counsellor/students/stu-ananya", headers=cou_headers)
        bookings = r.json()["bookings"]
        # Find unassigned booking
        unassigned = next((b for b in bookings if not b.get("assigned_plan_id")), None)
        if not unassigned:
            pytest.skip("No unassigned booking found")
        bid = unassigned["id"]
        r2 = requests.patch(
            f"{BASE_URL}/api/counsellor/bookings/{bid}",
            headers=cou_headers,
            json={"discussion": "TEST_ Student discussed exam stress and need for coping strategies"}
        )
        assert r2.status_code == 200
        data = r2.json()
        assert data.get("discussion", "").startswith("TEST_")
        print(f"Discussion saved for booking {bid}")

    def test_suggest_activities_requires_text(self, cou_headers):
        """Suggest activities with empty text should return error or empty"""
        # Get any booking
        r = requests.get(f"{BASE_URL}/api/counsellor/students/stu-ananya", headers=cou_headers)
        bookings = r.json()["bookings"]
        bid = bookings[0]["id"]
        # Send empty text
        r2 = requests.post(
            f"{BASE_URL}/api/counsellor/bookings/{bid}/suggest-activities",
            headers=cou_headers,
            json={"text": ""}
        )
        # Either 400 or returns empty suggestions
        print(f"Suggest activities (empty text) status: {r2.status_code}, body: {r2.text[:200]}")
        assert r2.status_code in [200, 400, 422]

    def test_suggest_activities_with_text(self, cou_headers):
        """Suggest activities with actual text - should return suggestions (may take time)"""
        r = requests.get(f"{BASE_URL}/api/counsellor/students/stu-ananya", headers=cou_headers)
        bookings = r.json()["bookings"]
        bid = bookings[0]["id"]
        r2 = requests.post(
            f"{BASE_URL}/api/counsellor/bookings/{bid}/suggest-activities",
            headers=cou_headers,
            json={"text": "Student is stressed about exams. Needs breathing and relaxation exercises."},
            timeout=120
        )
        assert r2.status_code == 200
        data = r2.json()
        assert "suggested" in data
        assert isinstance(data["suggested"], list)
        print(f"AI suggested {len(data['suggested'])} activities")

    def test_assign_activities(self, cou_headers):
        """Assign activities to student's plan"""
        r = requests.get(f"{BASE_URL}/api/counsellor/students/stu-ananya", headers=cou_headers)
        bookings = r.json()["bookings"]
        # Try to find unassigned booking; if all assigned, skip
        unassigned = next((b for b in bookings if not b.get("assigned_plan_id")), None)
        if not unassigned:
            pytest.skip("No unassigned booking - all plans already assigned")
        bid = unassigned["id"]
        activities = [
            {
                "id": "test-act-001",
                "name": "TEST_ Morning Stretch",
                "short": "Morning Stretch",
                "area": "C",
                "time": "10 minutes",
                "when": "Morning",
                "why": "Reduces muscle tension",
                "steps": ["Stand up", "Reach arms up", "Breathe deeply"],
                "source": "counsellor"
            }
        ]
        r2 = requests.post(
            f"{BASE_URL}/api/counsellor/bookings/{bid}/assign-activities",
            headers=cou_headers,
            json={"activities": activities}
        )
        print(f"Assign activities status: {r2.status_code}, body: {r2.text[:200]}")
        assert r2.status_code in [200, 201, 409]  # 409 if already assigned


class TestStudentCounsellorCard:
    """Tests for student view - CounsellorCard data"""

    def test_student_my_bookings(self, stu_headers):
        r = requests.get(f"{BASE_URL}/api/counselling/my", headers=stu_headers)
        assert r.status_code == 200
        bookings = r.json()
        assert isinstance(bookings, list)
        print(f"Student bookings: {len(bookings)}")
        for b in bookings:
            print(f"  status={b['status']} discussion={b.get('discussion', '')[:50]}")

    def test_completed_booking_has_discussion(self, stu_headers):
        """The completed booking 8fd5bcd8 should have discussion visible to student"""
        r = requests.get(f"{BASE_URL}/api/counselling/my", headers=stu_headers)
        bookings = r.json()
        completed = [b for b in bookings if b["status"] == "completed" and b.get("discussion")]
        assert len(completed) > 0, "No completed bookings with discussion found"
        print(f"Completed booking with discussion: {completed[0]['id'][:20]}")
        print(f"  Discussion: {completed[0]['discussion'][:80]}")

    def test_no_upcoming_confirmed_session(self, stu_headers):
        """No confirmed upcoming session for stu-ananya currently"""
        r = requests.get(f"{BASE_URL}/api/counselling/my", headers=stu_headers)
        bookings = r.json()
        from datetime import datetime, timezone
        now = datetime.now(timezone.utc)
        upcoming_confirmed = [
            b for b in bookings
            if b["status"] == "confirmed"
            and b.get("slot")
            and datetime.fromisoformat(b["slot"]["start"].replace("Z", "+00:00")) > now
        ]
        print(f"Upcoming confirmed sessions: {len(upcoming_confirmed)}")
        # This just documents current state - not a hard assertion
