# Helper (iteration 41): compare downloaded dashboard xlsx files with on-screen grid/table captured by Playwright
import json
from openpyxl import load_workbook

R = "/app/test_reports/"
for tag in ("all", "filt"):
    wb = load_workbook(R + f"tmp_export_{tag}.xlsx")
    print("==", tag, wb.sheetnames)
    ws = wb["Score bands"]
    for r in range(1, 4):
        print(" ", ws.cell(row=r, column=1).value)
    heads = [c.value for c in ws[5]]
    print("  grid heads:", heads)
    grid = {}
    for r in range(6, 11):
        band = ws.cell(row=r, column=1).value
        grid[band] = [ws.cell(row=r, column=c).value for c in range(2, len(heads) + 1)]
        print("  ", band, grid[band], ws.cell(row=r, column=2).fill.fgColor.rgb)
    if tag == "all":
        screen = json.load(open(R + "tmp_grid_all.json"))
        keys = sorted({k.rsplit("-", 1)[1] for k in screen})
        # rebuild per band in area order of first band's keys (data-testid order = area order)
        order = [k.split("-")[-1] for k in screen if k.startswith("band-cell-0-20-")]
        ok = all(grid[b] == [screen[f"band-cell-{b}-{a}"] for a in order] for b in grid)
        print("  grid matches screen:", ok)
    ws2 = wb["Student scores"]
    print("  ", ws2["A2"].value, "|", ws2["A3"].value)
    print("  heads:", [c.value for c in ws2[5]])
    names = []
    r = 6
    while ws2.cell(row=r, column=1).value and not str(ws2.cell(row=r, column=1).value).startswith("Red ="):
        names.append(ws2.cell(row=r, column=1).value)
        r += 1
    screen_names = json.load(open(R + f"tmp_names_{tag}.json"))
    print("  rows:", len(names), "screen:", len(screen_names))
    norm = [n.replace(" (sample)", "") for n in names]
    print("  order matches:", norm == screen_names, "| sample suffix count:", sum(n.endswith("(sample)") for n in names))
    for rr in (6, 7):
        print("  row", rr, [c.value for c in ws2[rr]])
