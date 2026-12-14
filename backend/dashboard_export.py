"""Styled Excel export of the counsellor early-signs dashboard (score-band grid + student scores with change since last check-in)."""
import io
from datetime import datetime, timezone
from typing import Optional

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from pydantic import BaseModel, Field

BAND_FILLS = {"0-20": "F4A6AE", "21-40": "FBD5DA", "41-60": "FDE4CC", "61-80": "FEF6C3", "81-100": "D3F2E1"}
HEAD = PatternFill("solid", fgColor="1E293B")
THIN = Side(style="thin", color="E2E8F0")


class BandRow(BaseModel):
    band: str
    counts: list[int]


class StudentRow(BaseModel):
    name: str = Field(..., max_length=120)
    klass: str = Field("", max_length=120)
    sample: bool = False
    date: Optional[str] = None
    scores: list[Optional[int]]
    changes: list[Optional[int]] = []
    flags: str = Field("", max_length=600)


class DashboardExportIn(BaseModel):
    programme_name: str = Field(..., max_length=60)
    filters: list[str] = Field(default_factory=list, max_length=10)
    areas: list[str] = Field(..., min_length=1, max_length=12)
    bands: list[BandRow] = Field(..., max_length=5)
    students: list[StudentRow] = Field(default_factory=list, max_length=5000)
    checked_in: int = 0
    early: int = 0


def _head(ws, row, values):
    for i, v in enumerate(values, 1):
        c = ws.cell(row=row, column=i, value=v)
        c.font, c.fill = Font(bold=True, color="FFFFFF"), HEAD
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[row].height = 34


def _title(ws, body, user, sub):
    ws["A1"] = f"{body.programme_name} · Early signs dashboard"
    ws["A1"].font = Font(bold=True, size=15)
    ws["A2"] = f"{sub} · Exported by {user.get('name', '')} on {datetime.now(timezone.utc).strftime('%d %b %Y')}"
    ws["A2"].font = Font(color="64748B")
    ws["A3"] = "Filters: " + (" · ".join(body.filters) if body.filters else "none")
    ws["A3"].font = Font(color="64748B")


def build_dashboard_xlsx(body: DashboardExportIn, user: dict) -> bytes:
    wb = Workbook()
    # Sheet 1: score-band grid
    ws = wb.active
    ws.title = "Score bands"
    _title(ws, body, user, f"{body.checked_in} students with a check-in, {body.early} showing early signs (an area at 40 or below)")
    _head(ws, 5, ["Score band", *body.areas])
    for r, b in enumerate(body.bands, 6):
        ws.cell(row=r, column=1, value=b.band).font = Font(bold=True)
        for i, n in enumerate(b.counts, 2):
            c = ws.cell(row=r, column=i, value=n)
            c.fill = PatternFill("solid", fgColor=BAND_FILLS.get(b.band, "FFFFFF"))
            c.alignment = Alignment(horizontal="center")
            c.border = Border(top=THIN, bottom=THIN, left=THIN, right=THIN)
    ws.cell(row=7 + len(body.bands), column=1, value="Number of students in each score band per area (higher score = doing better).").font = Font(italic=True, color="94A3B8")
    ws.column_dimensions["A"].width = 14
    for i in range(2, len(body.areas) + 2):
        ws.column_dimensions[get_column_letter(i)].width = 22

    # Sheet 2: student scores (+ change since the previous check-in)
    ws2 = wb.create_sheet("Student scores")
    _title(ws2, body, user, f"{len(body.students)} students, sorted by lowest area score")
    heads = ["Name", "Class / course", "Checked in"]
    for a in body.areas:
        heads += [a, "Change"]
    heads += ["Other early signs"]
    _head(ws2, 5, heads)
    for r, s in enumerate(body.students, 6):
        ws2.cell(row=r, column=1, value=s.name + (" (sample)" if s.sample else ""))
        ws2.cell(row=r, column=2, value=s.klass)
        ws2.cell(row=r, column=3, value=s.date[:10] if s.date else "—")
        for i, v in enumerate(s.scores):
            col = 4 + i * 2
            c = ws2.cell(row=r, column=col, value=v if v is not None else "—")
            c.alignment = Alignment(horizontal="center")
            if v is not None and v <= 40:
                c.font = Font(bold=True, color="E11D48")
            d = s.changes[i] if i < len(s.changes) else None
            dc = ws2.cell(row=r, column=col + 1, value=(f"+{d}" if d > 0 else str(d)) if d is not None else "")
            dc.alignment = Alignment(horizontal="center")
            if d is not None and d != 0:
                dc.font = Font(color="059669" if d > 0 else "E11D48")
        ws2.cell(row=r, column=len(heads), value=s.flags)
    ws2.freeze_panes = "B6"
    ws2.column_dimensions["A"].width = 26
    ws2.column_dimensions["B"].width = 26
    ws2.column_dimensions["C"].width = 12
    for i in range(4, len(heads)):
        ws2.column_dimensions[get_column_letter(i)].width = 18 if (i - 4) % 2 == 0 else 9
    ws2.column_dimensions[get_column_letter(len(heads))].width = 50
    ws2.cell(row=7 + len(body.students), column=1, value="Red = 40 or below. Change = points up (+) or down (−) since the student's previous check-in.").font = Font(italic=True, color="94A3B8")

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
