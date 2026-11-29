import json, re, sys, openpyxl
S = sys.argv[1]; OUT = sys.argv[2]
PAT = {"VPull": "Vertical Pull", "HPull": "Horizontal Pull", "Anterior": "Anterior Core", "Lateral": "Lateral Core",
       "Posterior": "Posterior Core"}
def npat(p): p = p.strip(); return PAT.get(p, p)

RULES = [  # first match wins
  (r"tricep|curl|lateral raise|calf|leg extension|leg curl|abductor|adductor|pec deck|fly|face pull|front raise|side raise", "Accessory"),
  (r"side plank|side bend|farmer|farner|carry|pallof|lateral flexion", "Lateral Core"),
  (r"back extension|bird dog|glute bridge|reverse hip", "Posterior Core"),
  (r"twist|chop|lift\b|toss", "Rotation"),
  (r"plank|jackknife|crunch|dead bug|rollout|ab wheel|body saw|pike|brace|90/90 breathing", "Anterior Core"),
  (r"lunge|split squat|step up|step down", "Lunge"),
  (r"leg press|squat|wall sit", "Squat"),
  (r"deadlift|rdl|hip thrust|hip bridge|good morning|pull through|kb swing", "Hinge"),
  (r"pulldown|\bchin|pull.?up|pullover", "Vertical Pull"),
  (r"\brow", "Horizontal Pull"),
  (r"bench|chest press|push.?up|floor press|chest pass", "Push"),
  (r"press|ohp", "Press"),
]
def infer(name, tab):
    if tab == "Mobility Training": return "Mobility"
    if tab == "Plyometrics": return "Plyometric"
    if tab == "Shoulder rehab": return "Shoulder rehab"
    n = name.lower()
    for rx, p in RULES:
        if re.search(rx, n): return p
    return None

rows, seen = [], set()
lib = json.load(open(f"{S}/library_sheet.json"))
for tab, items in lib.items():
    for name, url in items:
        name = name.strip()
        if not name or name.lower() in seen: continue
        seen.add(name.lower())
        if url and not url.startswith("http"): url = "https://" + url
        rows.append((name, tab, infer(name, tab), url))

# Template "Ex. List": names by pattern (no videos)
wb = openpyxl.load_workbook(f"{S}/templates/intermediate.xlsx", data_only=True, read_only=True)
ws = wb["Ex. List"]
grid = [list(r) for r in ws.iter_rows(values_only=True)]
hdr = grid[1]
for ci in range(2, 14):  # C..N
    pat = npat(str(hdr[ci]).strip())
    for r in grid[2:]:
        v = r[ci] if ci < len(r) else None
        if v and str(v).strip() and str(v).strip().lower() not in seen:
            seen.add(str(v).strip().lower()); rows.append((str(v).strip(), "Template list", pat, None))

def q(v): return "null" if v is None else "'" + str(v).replace("'", "''") + "'"
T = json.load(open(f"{S}/templates.json"))
for t in T:
    for w in t["structure"]["weeks"]:
        for s in w["sessions"]:
            for x in s["slots"]:
                x["pattern"] = npat(x["pattern"])

with open(OUT, "w") as f:
    f.write("-- Exercise library + program templates (Phase 2 data). Safe to re-run.\n")
    f.write("-- Library: from the Exercise Library Google Sheet (video links) plus the template\n")
    f.write("-- files' Ex. List (names only). Templates: every phase tab of the beginner,\n")
    f.write("-- intermediate and advanced linear-periodisation files, as 4-week blocks.\n\n")
    f.write("insert into public.exercise_library (name, library_tab, pattern, video_url) values\n")
    f.write(",\n".join(f"  ({q(n)}, {q(t)}, {q(p)}, {q(u)})" for n, t, p, u in rows))
    f.write("\non conflict ((lower(name))) do update set library_tab = excluded.library_tab, pattern = excluded.pattern,\n  video_url = coalesce(excluded.video_url, public.exercise_library.video_url);\n\n")
    f.write("delete from public.templates where source_file like 'linearperiodization_%';\n")
    f.write("insert into public.templates (level, phase, days_per_week, name, structure, source_file) values\n")
    f.write(",\n".join(f"  ({q(t['level'])}, {q(t['phase'])}, {t['days_per_week']}, {q(t['name'])}, {q(json.dumps(t['structure']))}::jsonb, {q(t['source_file'])})" for t in T))
    f.write(";\n")
print("library rows:", len(rows), "| with video:", sum(1 for r in rows if r[3]), "| no pattern:", [r[0] for r in rows if not r[2]])
print("templates:", len(T))
