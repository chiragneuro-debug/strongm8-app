import sys, json, re, openpyxl
from openpyxl.utils import get_column_letter as L

def norm_rest(s):
    m = re.search(r"Rest:\s*(.+)", str(s))
    return m.group(1).strip() if m else None

def parse_tab(ws):
    cells = {}
    for row in ws.iter_rows():
        for c in row:
            if c.value not in (None, ""):
                cells[(c.row, c.column)] = c.value
    sessions = []
    for (r, c), v in sorted(cells.items()):
        m = re.fullmatch(r"SESSION\s*(\d+)", str(v).strip())
        if not m: continue
        # header row: Sets / Reps columns to the right of c (within 14 cols)
        hdr = {str(cells.get((r+1, cc), "")).strip().lower(): cc for cc in range(c, c+22)}
        sets_c, reps_c = hdr.get("sets"), hdr.get("reps")
        if not sets_c: continue
        wk = cells.get((r, sets_c), "")
        wkm = re.search(r"(\d+)", str(wk))
        name = str(cells.get((r+1, c), "")).strip()
        slots = []
        rr = r + 2
        while rr < r + 40:
            lab = cells.get((rr, c))
            if lab is not None:
                ls = str(lab).strip()
                if re.match(r"(SESSION|Weekly Cardio|RESTRICTIONS)", ls): break
                if ls.upper() != "CORE" and (rr, sets_c) in cells:
                    rest = None
                    for k in range(1, 6):
                        if (rr+k, c+1) in cells and "Rest" in str(cells[(rr+k, c+1)]):
                            rest = norm_rest(cells[(rr+k, c+1)]); break
                    slots.append({"pattern": ls, "sets": str(cells[(rr, sets_c)]).strip(),
                                  "reps": str(cells.get((rr, reps_c), "")).strip(), "rest": rest})
            rr += 1
        sessions.append({"week": int(wkm.group(1)) if wkm else None, "session": int(m.group(1)),
                         "name": name, "slots": slots, "_pos": (r, c)})
    weeks = {}
    for s in sessions:
        weeks.setdefault(s["week"], []).append(s)
    out = []
    for w in sorted(k for k in weeks if k):
        ss = sorted(weeks[w], key=lambda s: s["session"])
        out.append({"week": w, "sessions": [{"name": s["name"], "slots": s["slots"]} for s in ss]})
    return out

result = []
for level, path in [("beginner", sys.argv[1]), ("intermediate", sys.argv[2]), ("advanced", sys.argv[3])]:
    wb = openpyxl.load_workbook(path, data_only=True)
    for ws in wb.worksheets:
        if ws.title in ("Ex. List", "Programming Tools"): continue
        weeks = parse_tab(ws)
        m = re.search(r"(\d)day", ws.title)
        phase = re.sub(r"\s*\dday", "", ws.title).strip()
        days = int(m.group(1)) if m else (len(weeks[0]["sessions"]) if weeks else None)
        result.append({"level": level, "phase": phase, "days_per_week": days,
                       "name": f"{level.title()} · {phase} · {days}-day", "source_file": {"beginner": "linearperiodization_beginnerclient-1.xlsx", "intermediate": "linearperiodization_intermediateclient.xlsx", "advanced": "linearperiodization_advancedclient.xlsx"}[level],
                       "structure": {"weeks": weeks}})
json.dump(result, open(sys.argv[4], "w"), indent=1)
for t in result:
    ws = t["structure"]["weeks"]
    print(t["name"], "| weeks:", len(ws), "| sessions:", [len(w["sessions"]) for w in ws], "| slots wk1:", [len(s["slots"]) for s in ws[0]["sessions"]] if ws else None)
