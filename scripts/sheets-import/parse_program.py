"""Parse one client's "Program - <name>" Google Sheet into normalized JSON.

Input: a grid JSON ({tab title: [[cell, ...], ...]}) where a cell is either a
string (formatted value) or [text, hyperlink]. Produced by to_grid.py from the
Sheets API (spreadsheets.get with includeGridData).

Output: {"weeks": [...], "weights": [...], "nutrition": [...], "goals": [...],
"old_feedback": {...}, "issues": [...]}

Nothing is guessed silently: anything ambiguous is kept as text and listed in
"issues" for the coach to check.
"""
import json
import re
import sys

ISSUES = []


def issue(week, kind, detail):
    ISSUES.append({"week": week, "kind": kind, "detail": detail})


def txt(c):
    if isinstance(c, list):
        return (c[0] or "").strip()
    return (c or "").strip()


def link(c):
    return c[1] if isinstance(c, list) and len(c) > 1 else None


def cell(g, r, c):
    if r < 0 or r >= len(g) or c < 0 or c >= len(g[r]):
        return ""
    return g[r][c]


def row_text(g, r):
    return [txt(x) for x in g[r]] if r < len(g) else []


def norm(s):
    return re.sub(r"\s+", " ", s.lower()).strip()


NUM = re.compile(r"^-?\d+(\.\d+)?$")


def num(s):
    s = (s or "").replace(",", "").strip()
    return float(s) if NUM.match(s) else None


# ---------------------------------------------------------------- week tabs
PATTERN_FIX = {
    "hpull": "Horizontal Pull", "vpull": "Vertical Pull", "horizontal pull": "Horizontal Pull",
    "vertical pull": "Vertical Pull", "lateral core": "Lateral Core", "anterior core": "Anterior Core",
    "posterior core": "Posterior Core", "squat": "Squat", "hinge": "Hinge", "lunge": "Lunge",
    "push": "Push", "press": "Press", "accessory": "Accessory", "rotation": "Rotation",
    "plyometric": "Plyometric", "plyometrics": "Plyometric", "core": "Anterior Core",
}


def fix_pattern(p):
    return PATTERN_FIX.get(norm(p), p.strip() or None)


def header_map(cells):
    """Map column roles from a session header row."""
    m = {}
    seen_set = False
    for i, c in enumerate(cells):
        h = norm(txt(c))
        if not h:
            continue
        if h == "pattern":
            m["pattern"] = i
        elif h == "exercise":
            m["exercise"] = i
        elif h == "sets":
            m["sets"] = i
        elif h == "set":
            m["set"] = i
            seen_set = True
        elif h.startswith("rep") and not seen_set:
            m["reps"] = i
        elif h.startswith("reps") and seen_set:
            m["reps_log"] = i
        elif h == "weight" and not seen_set:
            m["weight"] = i
        elif h == "weight" and seen_set:
            m["weight_log"] = i
        elif h.startswith("rest"):
            m["rest"] = i
        elif h == "link":
            m["link"] = i
        elif h.startswith("instruction"):
            m["instructions"] = i
        elif h.startswith("rir"):
            m["rir"] = i
        elif h.startswith("notes"):
            m["notes"] = i
    return m


def parse_reps(s):
    """Logged reps: '10' -> (10, None); '35s' -> (None, 35)."""
    s = s.strip().lower()
    if not s:
        return None, None
    if NUM.match(s):
        v = float(s)
        return (int(v) if v == int(v) else None), None
    m = re.match(r"^(\d+(\.\d+)?)\s*(s|sec|secs|seconds)$", s)
    if m:
        return None, int(float(m.group(1)))
    m = re.match(r"^(\d+)\s*(min|mins|minutes?)$", s)
    if m:
        return None, int(m.group(1)) * 60
    return None, None


def unit_of(text):
    t = (text or "").lower()
    if re.search(r"\blbs?\b|\d\s*lbs?\b|pounds?", t):
        return "lb"
    if re.search(r"\bkgs?\b|\d\s*kg", t):
        return "kg"
    return None


def week_unit(g, fallback):
    """The unit most of this week's prescribed weights use (clients switched kg/lb over time)."""
    kg = lb = 0
    for r in g:
        for c in r[:8]:
            u = unit_of(txt(c))
            kg += u == "kg"
            lb += u == "lb"
    return "lb" if lb > kg else "kg" if kg else fallback


def parse_week_tab(title, g, client_unit):
    wk_from_title = int(re.search(r"\d+", title).group())
    client_unit = week_unit(g, client_unit)
    w = {
        "tab": title, "week_number": wk_from_title, "phase_label": None, "training_goal": None,
        "concerns": None, "important_instructions": [], "sessions": [], "mobility": [],
        "schedule": [], "cardio": [], "cardio_logs": [], "feedback": None,
    }
    # --- header block (Name / Training Goal / Training Phase / Week / Concerns)
    for r in range(min(len(g), 14)):
        cells = row_text(g, r)
        for c, v in enumerate(cells):
            k = norm(v)
            nxt = next((x for x in cells[c + 1:c + 3] if x), "")
            if k in ("training week", "week") and nxt:
                n = num(nxt)
                if n is not None and int(n) != wk_from_title:
                    issue(wk_from_title, "week_label", f"Tab '{title}' says week {int(n)} inside the sheet; used {wk_from_title} from the tab name.")
            elif k in ("training goal", "training goals"):
                w["training_goal"] = nxt or None
            elif k == "training phase":
                w["phase_label"] = nxt or None
            elif k == "concerns":
                w["concerns"] = nxt or None
            elif k == "important instructions":
                rr = r + 1
                while rr < len(g) and rr < r + 12:
                    t = next((x for x in row_text(g, rr) if x), "")
                    if not t or norm(t).startswith("mobility"):
                        break
                    w["important_instructions"].append(re.sub(r"^\d+[.)]\s*", "", t))
                    rr += 1
    if not w["phase_label"] and w["training_goal"]:
        # Older tabs only have "Training Goal" (e.g. "Hypertrophy", "Muscular endurance/...")
        w["phase_label"] = w["training_goal"]

    # --- mobility block
    for r in range(len(g)):
        if any(norm(x) == "mobility training" for x in row_text(g, r)) and not any(norm(x) == "resistance training" for x in row_text(g, r)):
            # find the Exercise/Sets/Reps/Link header row within the next 5 rows
            for hr in range(r + 1, min(r + 6, len(g))):
                cells = row_text(g, hr)
                starts = [i for i, x in enumerate(cells) if norm(x) == "exercise"]
                if starts:
                    # group labels/notes sit above each "Exercise" column
                    labels = []
                    for si, s in enumerate(starts):
                        lab, note = None, None
                        for lr in range(r + 1, hr):
                            v = txt(cell(g, lr, s))
                            if v and lab is None:
                                lab = v
                            elif v:
                                note = v
                        labels.append((lab, note))
                    for si, s in enumerate(starts[:2]):
                        set_label = "AB"[si]
                        lab, note = labels[si]
                        set_note = note if note else lab
                        if lab and note and not norm(lab).startswith("set"):
                            set_note = f"{lab}. {note}"
                        rr = hr + 1
                        order = 0
                        while rr < len(g):
                            name = txt(cell(g, rr, s))
                            if not name or norm(name).startswith("session"):
                                break
                            lk = txt(cell(g, rr, s + 3))
                            w["mobility"].append({
                                "set_label": set_label, "set_note": set_note, "exercise_name": name,
                                "sets": int(num(txt(cell(g, rr, s + 1)))) if num(txt(cell(g, rr, s + 1))) else None,
                                "reps": txt(cell(g, rr, s + 2)) or None,
                                "video_link": link(cell(g, rr, s + 3)) or (lk if lk.startswith("http") else None),
                                "order_index": order,
                            })
                            order += 1
                            rr += 1
                    if len(starts) > 2:
                        issue(wk_from_title, "mobility", f"{len(starts)} mobility groups found; only the first two imported as sets A and B.")
                    break
            break

    # --- sessions
    sess_rows = [r for r in range(len(g)) if g[r] and re.match(r"^session\s*\d+", norm(txt(g[r][0])))]
    bounds = sess_rows + [len(g)]
    for si, sr in enumerate(sess_rows):
        end = bounds[si + 1]
        label = "Session " + re.search(r"\d+", txt(g[sr][0])).group()
        warmup, cooldown, hdr_row = None, None, None
        for r in range(sr + 1, end):
            cells = row_text(g, r)
            if any(norm(x) == "pattern" for x in cells):
                hdr_row = r
                break
            if cells and cells[0] and norm(cells[0]) not in ("general warm up",):
                warmup = cells[0]
        if hdr_row is None:
            issue(wk_from_title, "session", f"{label}: no header row found; session skipped.")
            continue
        hm = header_map(g[hdr_row])
        if "exercise" not in hm:
            issue(wk_from_title, "session", f"{label}: no Exercise column; session skipped.")
            continue
        exercises = []
        cur = None
        for r in range(hdr_row + 1, end):
            cells = row_text(g, r)
            if not any(cells):
                continue
            first = cells[0] if cells else ""
            # The feedback table can start in any column (not only the first)
            if any(norm(x) == "weekly feedback" for x in cells):
                break
            if norm(first).startswith("perform static stretching") or norm(first).startswith("exercise schedule") or norm(first) == "weekly feedback":
                cooldown = first if norm(first).startswith("perform static") else cooldown
                if not norm(first).startswith("perform static"):
                    break
                continue

            def g_(k):
                return cells[hm[k]] if k in hm and hm[k] < len(cells) else ""

            name = g_("exercise")
            if name and norm(name) not in ("exercise",):
                lk_cell = g[r][hm["link"]] if "link" in hm and hm["link"] < len(g[r]) else ""
                lk = link(lk_cell) or (txt(lk_cell) if txt(lk_cell).startswith("http") else None)
                sets_txt = g_("sets")
                presc_w = g_("weight") or None
                if presc_w and norm(presc_w) in ("none", "-", "bodyweight"):
                    presc_w = None if norm(presc_w) in ("none", "-") else presc_w
                cur = {
                    "pattern": fix_pattern(g_("pattern")) if g_("pattern") else None,
                    "exercise_name": name,
                    "prescribed_sets": int(num(sets_txt)) if num(sets_txt) is not None else None,
                    "prescribed_reps": (g_("reps") or None),
                    "prescribed_weight": presc_w,
                    "prescribed_rest": g_("rest") or None,
                    "video_link": lk,
                    "instructions": g_("instructions") or None,
                    "order_index": len(exercises),
                    "sets": [],
                    "free_text_log": None,
                }
                if sets_txt and num(sets_txt) is None:
                    issue(wk_from_title, "sets", f"{label} · {name}: sets '{sets_txt}' isn't a number; left blank.")
                if cur["prescribed_reps"]:
                    cur["prescribed_reps"] = re.sub(r"^(\d+)\s*-\s*(\d+)$", r"\1 to \2", cur["prescribed_reps"])
                exercises.append(cur)
                if "set" not in hm:
                    # Old layout: the client wrote their log as free text in NOTES (+ the next column)
                    extra = []
                    if "notes" in hm:
                        extra = [x for x in cells[hm["notes"]:] if x]
                    if extra:
                        cur["free_text_log"] = " · ".join(extra)
            if cur is None:
                continue
            if "set" in hm:
                sn = num(g_("set"))
                reps_t, w_t, rir_t, note_t = g_("reps_log"), g_("weight_log"), g_("rir"), g_("notes")
                if sn is not None and (reps_t or w_t or rir_t or note_t):
                    reps, dur = parse_reps(reps_t)
                    wl = num(w_t)
                    w_unit = None
                    mw = re.match(r"^(\d+(?:\.\d+)?)\s*(kg|kgs|lb|lbs)$", w_t.strip().lower())
                    if wl is None and mw:  # "40 kg" / "25 lb": number with its own unit
                        wl, w_unit = float(mw.group(1)), "lb" if mw.group(2).startswith("lb") else "kg"
                    rir = num(rir_t)
                    notes = []
                    if reps_t and reps is None and dur is None:
                        notes.append(f"reps: {reps_t}")
                        issue(wk_from_title, "reps", f"{label} · {cur['exercise_name']} set {int(sn)}: reps '{reps_t}' kept as a note.")
                    if w_t and wl is None:
                        notes.append(f"weight: {w_t}")
                        issue(wk_from_title, "weight", f"{label} · {cur['exercise_name']} set {int(sn)}: weight '{w_t}' kept as a note.")
                    if rir_t and rir is None:
                        m = re.match(r"^(\d+(\.\d+)?)\s*-\s*(\d+(\.\d+)?)$", rir_t)
                        notes.append(f"RIR {rir_t}")
                        rir = float(m.group(1)) if m else None
                    if note_t:
                        notes.append(note_t)
                    unit = w_unit or unit_of(cur["prescribed_weight"]) or client_unit
                    cur["sets"].append({
                        "set_number": int(sn), "reps": reps, "duration_seconds": dur, "weight": wl,
                        "weight_unit": unit, "rir": rir, "notes": " · ".join(notes) or None,
                    })
        # mixed units warning per exercise
        for e in exercises:
            u = unit_of(e["prescribed_weight"])
            if e["sets"] and u is None and any(s["weight"] for s in e["sets"]) and e["prescribed_weight"]:
                issue(wk_from_title, "unit", f"{label} · {e['exercise_name']}: no kg/lb in '{e['prescribed_weight']}'; logged weights saved as {client_unit} (this week's usual unit).")
        w["sessions"].append({"label": label, "order_index": len(w["sessions"]), "warmup": warmup, "cooldown": cooldown, "exercises": exercises})

    # --- schedule + cardio (two layouts)
    parse_schedule(g, w, wk_from_title)
    # --- weekly feedback block
    parse_feedback(g, w)
    return w


def parse_schedule(g, w, wk):
    days = {}
    # Layout A (older): a row with Day 1..Day 7 across columns, labelled rows below
    for r in range(len(g)):
        cells = row_text(g, r)
        cols = {i: int(re.search(r"\d", x).group()) for i, x in enumerate(cells) if re.match(r"^day\s*[1-7]$", norm(x))}
        if len(cols) >= 5:
            for rr in range(r + 1, min(r + 8, len(g))):
                lab = norm(txt(cell(g, rr, 0)))
                for c, d in cols.items():
                    v = txt(cell(g, rr, c))
                    days.setdefault(d, {})
                    if lab.startswith("resistance"):
                        days[d]["session"] = v
                    elif lab.startswith("mobility"):
                        days[d]["mobility"] = v
                    elif lab == "cardio":
                        days[d]["cardio"] = v
                    elif lab.startswith("cardio duration"):
                        days[d]["duration"] = v
                    elif lab.startswith("intensity"):
                        days[d]["intensity"] = v
                    elif lab.startswith("notes"):
                        days[d]["notes"] = v
            break
    if not days:
        # Layout B (newer): header row with "Resistance Training", "Cardio", ... and Day N down a column
        for r in range(min(len(g), 15)):
            cells = row_text(g, r)
            if any(norm(x) == "resistance training" for x in cells):
                roles = {}
                for i, x in enumerate(cells):
                    k = norm(x)
                    if k.startswith("mobility"):
                        roles["mobility"] = i
                    elif k.startswith("resistance"):
                        roles["session"] = i
                    elif k == "cardio":
                        roles["cardio"] = i
                    elif k.startswith("cardio duration"):
                        roles["duration"] = i
                    elif k.startswith("intensity"):
                        roles["intensity"] = i
                    elif k.startswith("notes"):
                        roles["notes"] = i
                for rr in range(r + 1, min(r + 9, len(g))):
                    rc = row_text(g, rr)
                    dcol = next((i for i, x in enumerate(rc) if re.match(r"^day\s*[1-7]$", norm(x))), None)
                    if dcol is None:
                        continue
                    d = int(re.search(r"\d", rc[dcol]).group())
                    days[d] = {k: (rc[i] if i < len(rc) else "") for k, i in roles.items()}
                break
    if not days:
        issue(wk, "schedule", "No schedule block found.")
        return
    order = 0
    for d in sorted(days):
        x = days[d]
        sess = x.get("session", "")
        m = re.search(r"\d+", sess or "")
        mob = norm(x.get("mobility", "") or "")
        mob_set = "A" if mob.endswith("a") and "set" in mob else "B" if mob.endswith("b") and "set" in mob else None
        w["schedule"].append({"day_number": d, "session_label": f"Session {m.group()}" if m and "session" in norm(sess) else None, "mobility_set": mob_set})
        if sess and not (m and "session" in norm(sess)):
            issue(wk, "schedule", f"Day {d}: '{sess}' in the resistance row isn't a session; ignored.")
        if x.get("cardio"):
            w["cardio"].append({"day_number": d, "mode": x["cardio"], "duration": x.get("duration") or None,
                                "intensity": x.get("intensity") or None, "order_index": order})
            order += 1
        note = (x.get("notes") or "").strip()
        if note and note.upper() not in ("FALSE", "TRUE"):
            w["cardio_logs"].append({"day_number": d, "mode": x.get("cardio") or None, "notes": note})


FB_FIELDS = [
    ("did you complete all resistance", "resistance"),
    ("did you complete all cardio", "cardio"),
    ("did you do mobility", "mobility"),
    ("did you face any problems", "problems"),
    ("did you make any progress towards your weight", "weight_goal"),
    ("how would you rate your performance", "performance"),
    ("how would you rate your sleep", "sleep"),
    ("how would you rate your energy", "energy"),
    ("any thing else", "anything_else"),
    ("anything else", "anything_else"),
]


def parse_feedback(g, w):
    for r in range(len(g)):
        cells = row_text(g, r)
        qcol = next((i for i, x in enumerate(cells) if norm(x) == "weekly feedback"), None)
        if qcol is None:
            continue
        acol = next((i for i, x in enumerate(cells) if norm(x) == "answer"), qcol + 3)
        ccol = next((i for i, x in enumerate(cells) if norm(x) == "comments"), acol + 1)
        fb = {}
        for rr in range(r + 1, min(r + 14, len(g))):
            q = norm(txt(cell(g, rr, qcol)))
            if not q:
                continue
            key = next((k for p, k in FB_FIELDS if q.startswith(p)), None)
            if not key:
                continue
            a, cmt = txt(cell(g, rr, acol)), txt(cell(g, rr, ccol))
            if a or cmt:
                fb[key] = (a, cmt)
        if fb:
            w["feedback"] = fb
        return


# ---------------------------------------------------------------- other tabs
DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]


def parse_weight_tracking(g):
    weights, nutrition = [], []
    day_cols = None
    for r in range(min(len(g), 6)):
        cells = row_text(g, r)
        # "Monday", or "Tuesday 31-03" when the client typed dates into the header
        cols = [i for i, x in enumerate(cells) if norm(x) in DAYS or (norm(x).split(" ")[0] in DAYS and len(norm(x).split(" ")) > 1)]
        if len(cols) == 7:
            day_cols = cols
            break
    if not day_cols:
        ISSUES.append({"week": None, "kind": "weight_tracking", "detail": "Weekday header not found; weight tracking not imported."})
        return weights, nutrition
    cur = None
    skip = False
    blocks = {}  # week -> data signature of the first block with that label

    def block_sig(r0):
        rows = []
        for rr in range(r0, min(r0 + 6, len(g))):
            rc = row_text(g, rr)
            rows.append(tuple(rc[c] if c < len(rc) else "" for c in day_cols))
        return tuple(rows)

    for r in range(len(g)):
        cells = row_text(g, r)
        if not cells:
            continue
        lab = norm(cells[0]) if cells else ""
        if lab == "preprogram" or re.match(r"^week\s*\d+$", lab):
            cur = 0 if lab == "preprogram" else int(re.search(r"\d+", lab).group())
            sig = block_sig(r)
            skip = False
            if cur in blocks:
                skip = True
                has_data = any(any(x for x in row) for row in sig)
                if sig == blocks[cur] or not has_data:
                    if has_data:
                        ISSUES.append({"week": cur, "kind": "weight_tracking", "detail": f"Week {cur} is in Weight tracking twice with the same numbers (sheet row {r + 1}); imported once."})
                else:
                    ISSUES.append({"week": cur, "kind": "weight_tracking", "detail": f"Week {cur} is in Weight tracking twice with different numbers; imported the first, skipped the second (sheet row {r + 1}). Please check which is right."})
            else:
                blocks[cur] = sig
        if cur is None or skip:
            continue
        kind = norm(cells[2]) if len(cells) > 2 else ""
        if kind not in ("weight", "calories", "protein", "carbs", "fat", "fiber", "fibre"):
            continue
        for di, c in enumerate(day_cols):
            v = cells[c] if c < len(cells) else ""
            if not v:
                continue
            n = num(v)
            if n is None:
                ISSUES.append({"week": cur, "kind": "weight_tracking", "detail": f"Week {cur} {DAYS[di].title()} {kind}: '{v}' isn't a number; skipped."})
                continue
            if kind == "weight":
                weights.append({"week": cur, "day": di, "weight": n})
            else:
                nutrition.append({"week": cur, "day": di, "field": "fiber" if kind == "fibre" else kind, "value": n})
    return weights, nutrition


def parse_goals(g):
    goals = []
    for r in range(len(g)):
        cells = row_text(g, r)
        if "fat loss" in [norm(x) for x in cells] or any(norm(x).startswith("increase") for x in cells):
            cats = {i: x for i, x in enumerate(cells) if x}
            for rr in range(r + 1, min(r + 6, len(g))):
                rc = row_text(g, rr)
                lab = norm(next((x for x in rc if x), ""))
                horizon = "short" if lab.startswith("short") else "intermediate" if lab.startswith("intermediate") else "long" if lab.startswith("long") else None
                if not horizon:
                    continue
                for i, cat in cats.items():
                    v = rc[i] if i < len(rc) else ""
                    if v and norm(v) not in ("tbd", "-", "na", "n/a"):
                        goals.append({"horizon": horizon, "category": cat, "description": v})
            break
    return goals


def parse_old_feedback(g):
    """Older 'Feedback' tab: weeks across columns, numbered questions down the rows."""
    out = {}
    week_cols = {}
    for r in range(min(len(g), 6)):
        for i, x in enumerate(row_text(g, r)):
            m = re.match(r"^week\s*(\d+)$", norm(x))
            if m:
                week_cols[int(m.group(1))] = i
        if week_cols:
            break
    for r in range(len(g)):
        q = txt(cell(g, r, 0))
        if not re.match(r"^\d+\.", q):
            continue
        for wk, c in week_cols.items():
            a, n = txt(cell(g, r, c)), txt(cell(g, r, c + 1))
            if a or n:
                out.setdefault(wk, []).append({"q": q, "a": a, "note": n})
    return out


def main(src, dst, client_unit):
    d = json.load(open(src))
    out = {"weeks": [], "weights": [], "nutrition": [], "goals": [], "old_feedback": {}, "issues": ISSUES}
    week_tabs = []
    for t, g in d.items():
        tt = t.strip()
        if re.match(r"^week\s*\d+$", tt.lower()):
            week_tabs.append((int(re.search(r"\d+", tt).group()), t, g))
        elif tt.lower() == "weight tracking":
            out["weights"], out["nutrition"] = parse_weight_tracking(g)
        elif tt.lower() == "goals":
            out["goals"] = parse_goals(g)
        elif tt.lower() == "feedback":
            out["old_feedback"] = parse_old_feedback(g)
        elif tt.lower() not in ("guide", "static stretching"):
            ISSUES.append({"week": None, "kind": "tab", "detail": f"Tab '{t}' isn't imported (not a known tab)."})
        if t != tt:
            ISSUES.append({"week": None, "kind": "tab", "detail": f"Tab '{t}' has extra spaces in its name; read as '{tt}'."})
    week_tabs.sort()
    nums = [n for n, _, _ in week_tabs]
    for a, b in zip(nums, nums[1:]):
        if b - a > 1:
            ISSUES.append({"week": a + 1, "kind": "missing_week", "detail": f"No tab for week(s) {', '.join(str(x) for x in range(a + 1, b))}."})
        if b == a:
            ISSUES.append({"week": a, "kind": "duplicate_week", "detail": f"Two tabs for week {a}; the later one wins."})
    for n, t, g in week_tabs:
        out["weeks"].append(parse_week_tab(t, g, client_unit))
    json.dump(out, open(dst, "w"), indent=1)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else "kg")
