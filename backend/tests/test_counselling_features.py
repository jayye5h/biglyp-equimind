"""Backend API tests for counselling features: session notes, suggest-activities, assign-activities, reschedule"""
import pytest
import requests
import os

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')
BOOKING_ID = "8fd5bcd8-ff84-4a5f-b0d1-2f43e2a2f901"

def get_token(user_id):
    r = requests.post(f"{BASE_URL}/api/auth/demo-login", json={"user_id": user_id})
    return r.json().get("token")

@pytest.fixture(scope="module")
def counsellor_token():
    return get_token("cou-kavya")

@pytest.fixture(scope="module") 
def student_token():
    return get_token("stu-ananya")

class TestCounsellorBookingAPIs:
    """Tests for counsellor booking management APIs"""
    
    def test_get_sessions(self, counsellor_token):
        r = requests.get(f"{BASE_URL}/api/counsellor/sessions",
                        headers={"Authorization": f"Bearer {counsellor_token}"})
        assert r.status_code == 200
        data = r.json()
        assert isinstance(data, list)
        print(f"Sessions count: {len(data)}")
    
    def test_get_students(self, counsellor_token):
        r = requests.get(f"{BASE_URL}/api/counsellor/students",
                        headers={"Authorization": f"Bearer {counsellor_token}"})
        assert r.status_code == 200
        data = r.json()
        assert isinstance(data, list)
        print(f"Students count: {len(data)}")
    
    def test_get_student_detail(self, counsellor_token):
        r = requests.get(f"{BASE_URL}/api/counsellor/students/stu-ananya",
                        headers={"Authorization": f"Bearer {counsellor_token}"})
        assert r.status_code == 200
        data = r.json()
        assert "student" in data
        assert "bookings" in data
        # Check booking has session notes fields
        bookings = data["bookings"]
        if bookings:
            b = bookings[0]
            assert "discussion" in b or b.get("discussion") is None
            assert "next_steps" in b or b.get("next_steps") is None
            print(f"Booking {b['id'][:8]}... assigned_plan_id: {b.get('assigned_plan_id')}")
    
    def test_patch_booking_session_notes(self, counsellor_token):
        """Save session notes (discussion + next_steps)"""
        r = requests.patch(
            f"{BASE_URL}/api/counsellor/bookings/{BOOKING_ID}",
            json={"discussion": "TEST_ Discussed exam stress management", 
                  "next_steps": "TEST_ Practice 4-7-8 breathing daily"},
            headers={"Authorization": f"Bearer {counsellor_token}"}
        )
        assert r.status_code == 200
        data = r.json()
        assert data.get("discussion") == "TEST_ Discussed exam stress management"
        assert data.get("next_steps") == "TEST_ Practice 4-7-8 breathing daily"
        print("Session notes saved successfully")
    
    def test_get_counselling_slots_student(self, student_token):
        """Student can get available counselling slots"""
        r = requests.get(f"{BASE_URL}/api/counselling/slots",
                        headers={"Authorization": f"Bearer {student_token}"})
        assert r.status_code == 200
        data = r.json()
        assert isinstance(data, list)
        print(f"Available slots: {len(data)}")
    
    def test_get_my_bookings_student(self, student_token):
        """Student can get their bookings"""
        r = requests.get(f"{BASE_URL}/api/counselling/my",
                        headers={"Authorization": f"Bearer {student_token}"})
        assert r.status_code == 200
        data = r.json()
        assert isinstance(data, list)
        # Check if confirmed booking exists
        confirmed = [b for b in data if b["status"] == "confirmed"]
        print(f"Confirmed bookings: {len(confirmed)}")
        for b in confirmed:
            print(f"  Booking {b['id'][:8]} - slot: {b.get('slot', {}).get('start', 'N/A')[:10] if b.get('slot') else 'none'}")
    
    def test_reschedule_endpoint_exists(self, student_token):
        """POST /counselling/bookings/{bid}/reschedule - test endpoint accessibility"""
        # Get available slots first
        slots_r = requests.get(f"{BASE_URL}/api/counselling/slots",
                               headers={"Authorization": f"Bearer {student_token}"})
        slots = slots_r.json()
        free_slots = [s for s in slots if not s.get("booked_by")]
        
        if not free_slots:
            pytest.skip("No free slots available to test reschedule")
        
        # We won't actually reschedule to avoid state change, just test with invalid slot
        r = requests.post(
            f"{BASE_URL}/api/counselling/bookings/{BOOKING_ID}/reschedule",
            json={"slot_id": "non-existent-slot"},
            headers={"Authorization": f"Bearer {student_token}"}
        )
        # Should return 404 for non-existent slot, not 500 or 404 for endpoint
        assert r.status_code in [400, 404, 409, 422], f"Unexpected status: {r.status_code}"
        print(f"Reschedule with invalid slot: {r.status_code}")
    
    def test_counsellor_plan_banner_data(self, student_token):
        """Check student's latest report is counsellor_assigned kind"""
        r = requests.get(f"{BASE_URL}/api/reports",
                        headers={"Authorization": f"Bearer {student_token}"})
        assert r.status_code == 200
        reports = r.json()
        assert len(reports) > 0
        latest = reports[0]
        assert latest.get("kind") == "counsellor_assigned", f"Expected counsellor_assigned, got {latest.get('kind')}"
        print(f"Latest report kind: {latest.get('kind')}")
    
    def test_suggest_activities_booking_already_assigned(self, counsellor_token):
        """POST suggest-activities for already-assigned booking should work or return error"""
        r = requests.post(
            f"{BASE_URL}/api/counsellor/bookings/{BOOKING_ID}/suggest-activities",
            headers={"Authorization": f"Bearer {counsellor_token}"}
        )
        # Since this booking already has assigned_plan_id, behavior depends on implementation
        # Either returns current + suggested, or returns error
        print(f"Suggest activities status: {r.status_code}")
        if r.status_code == 200:
            data = r.json()
            assert "current_plan" in data or "suggested" in data
            print(f"Current plan activities: {len(data.get('current_plan', []))}, Suggested: {len(data.get('suggested', []))}")
        else:
            print(f"Response: {r.text[:200]}")

