# Cleanup: removes only the TEST_ students created during iteration 38 UI testing (by id) and their records
import os
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv("/app/backend/.env")
db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
uids = ["add-85e3e225b0", "add-f46d7a5a89", "add-a271a8e408"]
assert all(db.users.find_one({"id": u}, {"name": 1}) is None or db.users.find_one({"id": u})["name"].startswith("TEST_") for u in uids)
for b in db.bookings.find({"student_id": {"$in": uids}}, {"id": 1, "slot_id": 1}):
    if b.get("slot_id"):
        db.slots.update_one({"id": b["slot_id"], "adhoc": {"$ne": True}}, {"$set": {"booked_by": None, "booking_id": None}})
        db.slots.delete_one({"id": b["slot_id"], "adhoc": True})
    db.bookings.delete_one({"id": b["id"]})
for coll in ("reports", "assessments", "sessions", "notifications"):
    print(coll, db[coll].delete_many({"user_id": {"$in": uids}}).deleted_count)
print("users", db.users.delete_many({"id": {"$in": uids}, "added_by": {"$exists": True}}).deleted_count)
print("leftover TEST_ added users:", [u["id"] for u in db.users.find({"name": {"$regex": "^TEST_"}, "added_by": {"$exists": True}}, {"id": 1})])
