# Probe: how often the counsellor-context narrative fails guardrails (and which pattern trips it)
import asyncio, json, re, sys
sys.path.insert(0, "/app/backend")
from dotenv import load_dotenv
load_dotenv("/app/backend/.env")
import narrative as N
import counselling
from pymongo import MongoClient
import os

db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
r = db.reports.find_one({"id": "09756098-4ab4-4d84-a6f9-9d23b16fa648"}, {"_id": 0})
result = {k: r[k] for k in ("areas", "priorities", "overall", "high_items")}
cctx = r["counsellor_context"]
note = counselling.context_note(cctx)


async def one(i):
    text = await N._generate("TEST_UI", result, N.EQ, note)
    m = re.search(r"\{.*\}", text, re.S)
    d = json.loads(m.group(0)) if m else None
    ok = N._valid(d)
    hits = []
    if d:
        blob = " ".join([d.get("honest_line", ""), d.get("narrative", ""), d.get("loop_note", ""), *(d.get("loop") or [])])
        hits = N.FORBIDDEN.findall(blob) + N.FORBIDDEN_CS.findall(blob)
    print(i, "valid" if ok else "INVALID", hits, "| mentions counsellor:", bool(d and "Kavya" in d.get("narrative", "")))


async def main():
    await asyncio.gather(*[one(i) for i in range(5)])

asyncio.run(main())
