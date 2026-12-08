"""Turn parsed Program-sheet JSON (from parse_program.py) into one SQL file per
client, plus a data-quality report.

Usage: python gen_import_sql.py clients.json PARSED_DIR OUT_DIR

clients.json: [{"key": "client1", "name": "Client Name", "email": "...",
                "latest_week_start": "2026-11-23", "weight_unit": "kg"}, ...]

The sheets have no dates, so each week's start date is counted back from
latest_week_start (the Monday the client's newest Week tab began), 7 days per
week number. The report says so. Weight/food entries dated after the import
day (optional "imported_on" per client, default today) are skipped: clients
sometimes type them in ahead of time.

Each SQL file is safe to re-run: it removes that client's previous import
(the program marked template_base = 'sheets_import', and imported logs) first.
"""
import datetime as dt
import json
import os
import re
import sys
import uuid

NS = uuid.UUID("6f1c2a4e-8d0b-4c7e-9a51-3b2d9e7f0c11")


def num(x):
    return "null" if x is None else repr(x)


def uid(*parts):
    return str(uuid.uuid5(NS, "|".join(str(p) for p in parts)))


def q(v):
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, int):
        return str(v)
    if isinstance(v, float):
        return str(int(v)) if v.is_integer() else repr(v)
    return "'" + str(v).replace("'", "''") + "'"


def arr(xs):
    return "array[" + ",".join(q(x) for x in xs) + "]::text[]" if xs else "'{}'::text[]"


def values(rows):
    return ",\n".join("(" + ",".join(r) + ")" for r in rows)


def chunks(xs, n=500):
    for i in range(0, len(xs), n):
        yield xs[i:i + n]


YES = {"yes", "y", "yeah", "yep", "done", "all", "completed", "yes."}
NO = {"no", "n", "nope", "none", "0", "no."}


def tri(a):
    """Map a yes/partly/no answer. Returns (value, kept_as_comment)."""
    s = (a or "").strip().lower()
    if not s:
        return None, None
    if s in YES or s.startswith("yes"):
        return "yes", None
    if s in NO or s.startswith("no ") or s == "no":
        return "no", None
    if "partial" in s or "partly" in s or "some" in s or "most" in s:
        return "partly", None
    m = re.match(r"^(\d+)\s*/\s*(\d+)", s)
    if m:
        x, y = int(m.group(1)), int(m.group(2))
        return ("yes" if x >= y else "no" if x == 0 else "partly"), None
    return None, a


def yn(a):
    s = (a or "").strip().lower()
    if not s:
        return None, None
    if s in YES or s.startswith("yes"):
        return True, None
    if s in NO or s.startswith("no"):
        return False, None
    return None, a


def rating(a):
    s = (a or "").strip()
    m = re.match(r"^(\d(\.\d)?)(\s*/\s*5)?$", s)
    if m and 1 <= float(m.group(1)) <= 5:
        return float(m.group(1)), None
    return None, (a or None)


def build_fresh_program(w, q, prog_id, weeks, start_of, first_day, last_day):
    """Full import: remove the previous import, then create the program."""
    w("delete from public.programs where client_id = (select client_id from _imp) and template_base = 'sheets_import';")
    w(f"delete from public.cardio_logs where client_id = (select client_id from _imp) and log_date between {q(first_day.isoformat())} and {q(last_day.isoformat())} and notes like '[imported] %';")
    w("delete from public.goal_entries where client_id = (select client_id from _imp) and evidence = 'Imported from the Goals tab';")
    w("delete from public.weight_logs where client_id = (select client_id from _imp) and notes = 'Imported from the Weight tracking tab';")
    w("delete from public.nutrition_logs where client_id = (select client_id from _imp) and notes = 'Imported from the Weight tracking tab';")
    # the imported program becomes the active one
    w("update public.programs set is_active = false where client_id = (select client_id from _imp) and is_active;")
    last_phase = next((x["phase_label"] for x in reversed(weeks) if x["phase_label"]), None)
    w(f"""insert into public.programs (id, client_id, template_base, current_phase, is_active, start_date)
select {q(prog_id)}, client_id, 'sheets_import', {q(last_phase)}, true, {q(start_of(min(x['week_number'] for x in weeks)).isoformat())} from _imp;""")


def build(client, parsed, update=False):
    """update=True: only the weeks in `parsed` are replaced (deleted and
    re-inserted with the same ids); the rest of the program, history, goals and
    every weigh-in are left alone (weigh-ins in `parsed` are upserted by date)."""
    issues = list(parsed["issues"])
    email = client["email"].lower()
    weeks = parsed["weeks"]
    latest = max(w["week_number"] for w in weeks)
    anchor = dt.date.fromisoformat(client["latest_week_start"])

    def start_of(n):
        return anchor - dt.timedelta(days=7 * (latest - n))

    last_day = start_of(latest) + dt.timedelta(days=6)
    first_day = start_of(0)
    prog_id = uid(email, "program")
    out = []
    w = out.append
    w(f"-- StrongM8 history import: {client['name']} <{email}>")
    w("-- Generated by scripts/sheets-import/gen_import_sql.py. Safe to re-run.")
    w("begin;")
    w("set local statement_timeout = '5min';")
    # client (create if missing), then a temp handle on its id
    w(f"""insert into public.clients (id, name, email, status, weight_unit)
select {q(uid(email, 'client'))}, {q(client['name'])}, {q(email)}, 'active', {q(client.get('weight_unit', 'kg'))}
where not exists (select 1 from public.clients where lower(email) = {q(email)});""")
    w("drop table if exists _imp;")
    w(f"create temp table _imp on commit drop as select id as client_id from public.clients where lower(email) = {q(email)} order by created_at limit 1;")
    if update:
        nums = ", ".join(str(x["week_number"]) for x in weeks)
        w(f"do $$ begin if not exists (select 1 from public.programs where id = {q(prog_id)}) then raise exception 'No imported program for this client: run the full import instead.'; end if; end $$;")
        first_upd = start_of(min(x["week_number"] for x in weeks))
        # replace just these weeks (cascades to their sessions, exercises and the sets logged against them)
        w(f"delete from public.weeks where program_id = {q(prog_id)} and week_number in ({nums});")
        w(f"delete from public.cardio_logs where client_id = (select client_id from _imp) and log_date between {q(first_upd.isoformat())} and {q(last_day.isoformat())} and notes like '[imported] %';")
    if not update:
        build_fresh_program(w, q, prog_id, weeks, start_of, first_day, last_day)
    last_phase = next((x["phase_label"] for x in reversed(weeks) if x["phase_label"]), None)

    week_rows, sess_rows, ex_rows, set_rows, sched_rows, cardio_rows, clog_rows, mob_rows, fb_rows = ([] for _ in range(9))
    fb_weeks = set()
    for wk in weeks:
        n = wk["week_number"]
        wid = uid(email, "week", n)
        sd = start_of(n)
        week_rows.append([q(wid), q(prog_id), str(n), q(wk["phase_label"]), "'live'", q(sd.isoformat()), q(wk["concerns"]),
                          arr(wk["important_instructions"]), q(dt.datetime.combine(sd, dt.time(6)).isoformat() + "+05:30")])
        sess_ids = {}
        sess_day = {}
        for d in wk["schedule"]:
            if d["session_label"] and d["session_label"] not in sess_day:
                sess_day[d["session_label"]] = d["day_number"]
        for s in wk["sessions"]:
            sid = uid(email, "session", n, s["label"])
            sess_ids[s["label"]] = sid
            sess_rows.append([q(sid), q(wid), q(s["label"]), str(s["order_index"]), q(s["warmup"]), q(s["cooldown"])])
            sdate = sd + dt.timedelta(days=sess_day.get(s["label"], 1) - 1)
            for e in s["exercises"]:
                eid = uid(email, "ex", n, s["label"], e["order_index"])
                ex_rows.append([q(eid), q(sid), q(e["pattern"]), q(e["exercise_name"]), q(e["prescribed_sets"]), q(e["prescribed_reps"]),
                                q(e["prescribed_weight"]), q(e["prescribed_rest"]), q(e["video_link"]), q(e["instructions"]), str(e["order_index"])])
                seen = set()
                for st in e["sets"]:
                    if st["set_number"] in seen:
                        issues.append({"week": n, "kind": "duplicate_set", "detail": f"{s['label']} · {e['exercise_name']}: set {st['set_number']} appears twice; kept the first."})
                        continue
                    seen.add(st["set_number"])
                    set_rows.append([q(eid), str(st["set_number"]), q(st["reps"]), q(st["weight"]), q(st["weight_unit"]), q(st["rir"]),
                                     q(st["duration_seconds"]), q(st["notes"]), q(sdate.isoformat())])
                if e["free_text_log"] and not e["sets"]:
                    set_rows.append([q(eid), "1", "null", "null", q(client.get("weight_unit", "kg")), "null", "null",
                                     q("Logged in the sheet as: " + e["free_text_log"]), q(sdate.isoformat())])
        for d in wk["schedule"]:
            sid = sess_ids.get(d["session_label"]) if d["session_label"] else None
            if d["session_label"] and not sid:
                issues.append({"week": n, "kind": "schedule", "detail": f"Day {d['day_number']} names {d['session_label']}, which this week doesn't have."})
            sched_rows.append([q(uid(email, "day", n, d["day_number"])), q(wid), str(d["day_number"]), q(d["mobility_set"]), q(sid)])
        cmap = {}
        for c in wk["cardio"]:
            cid = uid(email, "cardio", n, c["day_number"], c["order_index"])
            cmap.setdefault(c["day_number"], cid)
            cardio_rows.append([q(cid), q(wid), str(c["day_number"]), q(c["mode"]), q(c["duration"]), q(c["intensity"]), str(c["order_index"])])
        for cl in wk["cardio_logs"]:
            clog_rows.append([q(uid(email, "clog", n, cl["day_number"])), q(cmap.get(cl["day_number"])),
                              q((sd + dt.timedelta(days=cl["day_number"] - 1)).isoformat()), q(cl["mode"]), q("[imported] " + cl["notes"]),
                              num(cl.get("avg_heart_rate")), num(cl.get("distance_km")), num(cl.get("duration_minutes"))])
        for m in wk["mobility"]:
            mob_rows.append([q(uid(email, "mob", n, m["set_label"], m["order_index"])), q(wid), q(m["set_label"]), q(m["set_note"]),
                             q(m["exercise_name"]), q(m["sets"]), q(m["reps"]), q(m["video_link"]), str(m["order_index"])])
        fb = wk["feedback"]
        if fb:
            fb_weeks.add(n)
            row = {}
            extra = []
            for key, col in (("resistance", "resistance"), ("cardio", "cardio"), ("mobility", "mobility")):
                if key in fb:
                    a, c = fb[key]
                    v, kept = tri(a)
                    row[f"{col}_done"] = v
                    row[f"{col}_comment"] = " · ".join(x for x in [f"Answered: {kept}" if kept else None, c or None] if x) or None
                    if kept:
                        issues.append({"week": n, "kind": "feedback", "detail": f"Weekly feedback '{key}' answer '{kept}' isn't yes/partly/no; kept in the comment."})
            for key, col in (("problems", "exercise_problems"), ("weight_goal", "weight_goal_progress")):
                if key in fb:
                    a, c = fb[key]
                    v, kept = yn(a)
                    row[col] = v
                    ccol = "exercise_problems_comment" if key == "problems" else "weight_goal_comment"
                    row[ccol] = " · ".join(x for x in [f"Answered: {kept}" if kept else None, c or None] if x) or None
            for key in ("performance", "sleep", "energy"):
                if key in fb:
                    a, c = fb[key]
                    v, kept = rating(a)
                    row[key] = v
                    row[f"{key}_comment"] = " · ".join(x for x in [f"Answered: {kept}" if kept and kept != a or (kept and v is None) else None, c or None] if x) or None
                    if v is None and a:
                        issues.append({"week": n, "kind": "feedback", "detail": f"Weekly feedback {key} rating '{a}' isn't 1-5; kept in the comment."})
            if "anything_else" in fb:
                a, c = fb["anything_else"]
                row["anything_else"] = " · ".join(x for x in [a, c] if x) or None
            fb_rows.append((wid, sd, row))

    # older Feedback tab (weeks across columns): sleep/energy ratings + everything else as text
    for wk_s, answers in (parsed.get("old_feedback") or {}).items():
        n = int(wk_s)
        if n in fb_weeks or not any(x["week_number"] == n for x in weeks):
            if not any(x["week_number"] == n for x in weeks):
                issues.append({"week": n, "kind": "feedback", "detail": f"Feedback tab has answers for week {n}, which has no week tab; skipped."})
            continue
        row, lines = {}, []
        for a in answers:
            ql = a["q"].lower()
            v, _ = rating(a["a"])
            if "sleep" in ql and v is not None and "sleep" not in row:
                row["sleep"] = v
                row["sleep_comment"] = a["note"] or None
            elif "energy" in ql and v is not None and "energy" not in row:
                row["energy"] = v
                row["energy_comment"] = a["note"] or None
            else:
                lines.append(f"{a['q']} {a['a']}" + (f" ({a['note']})" if a["note"] else ""))
        row["anything_else"] = "From the older Feedback tab:\n" + "\n".join(lines) if lines else None
        fb_rows.append((uid(email, "week", n), start_of(n), row))

    w("\n-- weeks")
    for ch in chunks(week_rows):
        w("insert into public.weeks (id, program_id, week_number, phase_label, status, start_date, concerns, important_instructions, published_at) values\n" + values(ch) + ";")
    for ch in chunks(sess_rows):
        w("insert into public.sessions (id, week_id, label, order_index, warmup, cooldown) values\n" + values(ch) + ";")
    for ch in chunks(ex_rows):
        w("""insert into public.exercise_prescriptions (id, session_id, pattern, exercise_name, prescribed_sets, prescribed_reps, prescribed_weight,
  prescribed_rest, video_link, instructions, order_index, record_video, exercise_library_id)
select v.id::uuid, v.session_id::uuid, v.pattern::text, v.exercise_name::text, v.prescribed_sets::int, v.prescribed_reps::text, v.prescribed_weight::text,
  v.prescribed_rest::text, v.video_link::text, v.instructions::text, v.order_index::int, false,
  (select l.id from public.exercise_library l where lower(l.name) = lower(v.exercise_name::text) limit 1)
from (values\n""" + values(ch) + """) v(id, session_id, pattern, exercise_name, prescribed_sets, prescribed_reps, prescribed_weight, prescribed_rest, video_link, instructions, order_index);""")
    for ch in chunks(set_rows, 1000):
        w("""insert into public.logged_sets (exercise_prescription_id, client_id, set_number, reps_logged, weight_logged, weight_unit, rir_logged, duration_seconds, notes, session_date, logged_at)
select v.ep::uuid, (select client_id from _imp), v.sn::int, v.reps::int, v.wt::numeric, v.unit::text, v.rir::numeric, v.dur::int, v.notes::text, v.d::date, (v.d || ' 18:00+05:30')::timestamptz
from (values\n""" + values(ch) + """) v(ep, sn, reps, wt, unit, rir, dur, notes, d);""")
    for ch in chunks(sched_rows):
        w("insert into public.schedule_days (id, week_id, day_number, mobility_set, session_id) values\n" + values(ch) + ";")
    for ch in chunks(cardio_rows):
        w("insert into public.cardio_prescriptions (id, week_id, day_number, mode, duration, intensity, order_index) values\n" + values(ch) + ";")
    for ch in chunks(clog_rows):
        w("""insert into public.cardio_logs (id, client_id, cardio_prescription_id, log_date, mode, notes, avg_heart_rate, distance_km, duration_minutes)
select v.id::uuid, (select client_id from _imp), v.cp::uuid, v.d::date, v.mode::text, v.notes::text, v.hr::int, v.km::numeric, v.mins::numeric from (values\n""" + values(ch) + ") v(id, cp, d, mode, notes, hr, km, mins);")
    for ch in chunks(mob_rows):
        w("insert into public.mobility_prescriptions (id, week_id, set_label, set_note, exercise_name, sets, reps, video_link, order_index) values\n" + values(ch) + ";")
    cols = ["resistance_done", "resistance_comment", "cardio_done", "cardio_comment", "mobility_done", "mobility_comment", "exercise_problems",
            "exercise_problems_comment", "weight_goal_progress", "weight_goal_comment", "performance", "performance_comment", "sleep",
            "sleep_comment", "energy", "energy_comment", "anything_else"]
    if fb_rows:
        rows = [[q(wid)] + [q(r.get(c)) for c in cols] + [q((sd + dt.timedelta(days=6)).isoformat())] for wid, sd, r in fb_rows]
        casts = {"resistance_done": "text", "cardio_done": "text", "mobility_done": "text", "exercise_problems": "boolean",
                 "weight_goal_progress": "boolean", "performance": "numeric", "sleep": "numeric", "energy": "numeric"}
        sel = ", ".join(f"v.{c}::{casts.get(c, 'text')}" for c in cols)
        w(f"""insert into public.weekly_feedback (client_id, week_id, {', '.join(cols)}, submitted_at)
select (select client_id from _imp), v.week_id::uuid, {sel}, (v.d || ' 20:00+05:30')::timestamptz
from (values\n""" + values(rows) + f") v(week_id, {', '.join(cols)}, d);")

    # weight + nutrition (upsert by date)
    wrows = []
    unit = client.get("weight_unit", "kg")
    ahead = sorted({x["week"] for x in parsed["weights"] + parsed["nutrition"] if x["week"] > latest})
    if ahead:
        issues.append({"week": None, "kind": "weight_tracking", "detail": f"Weight tracking has entries for week(s) {', '.join(map(str, ahead))}, but the newest program week is {latest}. Those weeks weren't imported (their dates would be in the future). Please check how the two numberings line up."})
    # Clients sometimes type weights/food into the sheet ahead of time (Aditya,
    # Dec 2026: weeks 18-19 pre-filled). Anything dated after the import day is
    # skipped, or it turns up as already logged on today's and future days.
    cutoff = dt.date.fromisoformat(client.get("imported_on") or dt.date.today().isoformat())
    future = set()
    for x in parsed["weights"]:
        if x["week"] > latest:
            continue
        d = start_of(x["week"]) if x["week"] else start_of(min(z["week_number"] for z in weeks)) - dt.timedelta(days=7)
        d = d + dt.timedelta(days=x["day"])
        if d > cutoff:
            future.add(d)
            continue
        if x["weight"] < 25 or x["weight"] > 250:
            issues.append({"week": x["week"], "kind": "weight_tracking", "detail": f"Body weight {x['weight']} on {d} looks wrong; skipped."})
            continue
        if any(r[0] == q(d.isoformat()) for r in wrows):
            issues.append({"week": x["week"], "kind": "weight_tracking", "detail": f"Week {x['week']} appears twice in Weight tracking; kept the first weight for {d}."})
            continue
        wrows.append([q(d.isoformat()), q(x["weight"]), q(unit)])
    for ch in chunks(wrows):
        w("""insert into public.weight_logs (client_id, log_date, weight, unit, notes)
select (select client_id from _imp), v.d::date, v.w::numeric, v.u::text, 'Imported from the Weight tracking tab' from (values\n""" + values(ch) + """) v(d, w, u)
on conflict (client_id, log_date) do update set weight = excluded.weight, unit = excluded.unit;""")
    by_day = {}
    for x in parsed["nutrition"]:
        if x["week"] > latest:
            continue
        d = (start_of(x["week"]) if x["week"] else start_of(min(z["week_number"] for z in weeks)) - dt.timedelta(days=7)) + dt.timedelta(days=x["day"])
        if d > cutoff:
            future.add(d)
            continue
        if x["field"] in by_day.get(d, {}):
            issues.append({"week": x["week"], "kind": "weight_tracking", "detail": f"Week {x['week']} appears twice in Weight tracking; kept the first {x['field']} for {d}."})
            continue
        by_day.setdefault(d, {})[x["field"]] = x["value"]
    if future:
        issues.append({"week": None, "kind": "weight_tracking", "detail": f"Weight tracking has entries dated after {cutoff} ({min(future)} to {max(future)}): typed in ahead of time, so not imported."})
    nrows = [[q(d.isoformat()), q(int(v["calories"]) if "calories" in v else None), q(v.get("protein")), q(v.get("carbs")), q(v.get("fat")), q(v.get("fiber"))]
             for d, v in sorted(by_day.items())]
    for ch in chunks(nrows):
        w("""insert into public.nutrition_logs (client_id, log_date, calories, protein, carbs, fat, fiber, notes)
select (select client_id from _imp), v.d::date, v.cal::int, v.p::numeric, v.c::numeric, v.f::numeric, v.fi::numeric, 'Imported from the Weight tracking tab' from (values\n""" + values(ch) + """) v(d, cal, p, c, f, fi)
on conflict (client_id, log_date) do update set calories = excluded.calories, protein = excluded.protein, carbs = excluded.carbs, fat = excluded.fat, fiber = excluded.fiber;""")
    grows = [] if update else [[q(g["description"]), q(g["horizon"]), q(g["category"]), str(i)] for i, g in enumerate(parsed["goals"])]
    if grows:
        w("""insert into public.goal_entries (client_id, description, horizon, category, order_index, status, evidence)
select (select client_id from _imp), v.d::text, v.h::text, v.c::text, v.o::int, 'In progress', 'Imported from the Goals tab' from (values\n""" + values(grows) + ") v(d, h, c, o);")
    w(f"update public.clients set current_week = {latest}, phase = coalesce({q(last_phase)}, phase), updated_at = now() where id = (select client_id from _imp);")
    # Every imported exercise takes the library's name, link and video where the
    # name matches (migration 0024); the rest show under "Needs a decision" on
    # the Library page for Chirag to link or add.
    w("select public.link_to_library();")
    w("commit;")

    counts = {
        "weeks": len(week_rows), "sessions": len(sess_rows), "exercises": len(ex_rows), "logged sets": len(set_rows),
        "cardio prescriptions": len(cardio_rows), "cardio logs": len(clog_rows), "mobility drills": len(mob_rows),
        "weekly feedback": len(fb_rows), "weigh-ins": len(wrows), "nutrition days": len(nrows), "goals": len(grows),
    }
    return "\n".join(out) + "\n", issues, counts, (start_of(min(x["week_number"] for x in weeks)), start_of(latest))


KIND_TITLES = {
    "missing_week": "Missing weeks", "duplicate_week": "Duplicate week tabs", "week_label": "Week number mismatch",
    "weight": "Logged weights that aren't numbers (kept as set notes)", "reps": "Logged reps that aren't numbers (kept as set notes)",
    "unit": "Exercises with no kg/lb in the prescription", "schedule": "Schedule entries not imported",
    "feedback": "Weekly feedback answers kept as text", "weight_tracking": "Weight tracking cells skipped",
    "tab": "Tabs not imported", "mobility": "Mobility", "session": "Sessions skipped", "sets": "Prescribed sets that aren't numbers",
    "duplicate_set": "Duplicate set numbers",
}


def report(client, issues, counts, span):
    lines = [f"## {client['name']}", ""]
    lines.append(f"Weeks dated {span[0].strftime('%d %b %Y')} to {span[1].strftime('%d %b %Y')} (counted back from the newest week, 7 days per week: the sheets have no dates).")
    lines.append("")
    lines.append("Imported: " + ", ".join(f"{v} {k}" for k, v in counts.items()) + ".")
    lines.append("")
    by = {}
    for i in issues:
        by.setdefault(i["kind"], []).append(i)
    if not by:
        lines.append("No problems found.")
    for k, items in by.items():
        lines.append(f"### {KIND_TITLES.get(k, k)} ({len(items)})")
        for i in sorted(items, key=lambda x: (x["week"] is None, x["week"] or 0)):
            lines.append(f"- {'Week ' + str(i['week']) + ': ' if i['week'] is not None else ''}{i['detail']}")
        lines.append("")
    return "\n".join(lines) + "\n"


def main(clients_path, parsed_dir, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    clients = json.load(open(clients_path))
    rep = ["# History import: data-quality report", "",
           "Everything below was imported except where it says skipped. Values that couldn't be read as numbers were kept as notes, never guessed.", ""]
    for c in clients:
        parsed = json.load(open(os.path.join(parsed_dir, c["key"] + ".json")))
        sql, issues, counts, span = build(c, parsed)
        open(os.path.join(out_dir, f"import_{c['key']}.sql"), "w").write(sql)
        rep.append(report(c, issues, counts, span))
        print(c["key"], counts, f"{len(sql) / 1e6:.2f} MB", len(issues), "issues")
    open(os.path.join(out_dir, "data-quality-report.md"), "w").write("\n".join(rep))


if __name__ == "__main__":
    main(*sys.argv[1:4])
