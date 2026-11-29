"""Assessments sheet ("Fitness Assessment" tab) -> assessments + assessment_results SQL.

Usage: python gen_assessments_sql.py clients.json RAW_DIR OUT_DIR
Reads RAW_DIR/assess_<key>.json (grid JSON from to_grid.py) and appends to
OUT_DIR/data-quality-report.md. Writes OUT_DIR/import_<key>_assessments.sql.

Layout: numbered blocks side by side. Each block is a Value column and a
Date of Testing column, followed by a notes column. Section headers (Blood
tests, Vital Signs, Body Composition Measures, ...) sit in column B, and the
Value / Date of Testing header row repeats above each section.
"""
import datetime as dt
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(__file__))
from gen_import_sql import q, uid  # noqa: E402

SECTIONS = {
    "blood tests": "Bloods", "vital signs": "Vitals", "body composition measures": "Body composition",
    "muscular strength": "Muscular strength", "muscular power": "Power", "muscular endurance": "Muscular endurance",
    "balance and stability": "Balance", "flexibility": "Flexibility", "aerobic/anaerobic capacity": "Aerobic",
}
NOT_FITNESS = {"Bloods", "Body composition"}  # bloods/DEXA alone don't count as a retest


def txt(c):
    return ((c[0] if isinstance(c, list) else c) or "").strip()


def parse_date(s, issues, where):
    s = s.strip()
    if re.match(r"^4\d{4}$", s):  # spreadsheet serial date (days since 1899-12-30)
        return dt.date(1899, 12, 30) + dt.timedelta(days=int(s))
    m = re.match(r"^(\d{1,2})[-/. ]([A-Za-z]{3})[a-z]*[-/. ](\d{2,4})$", s)
    if m:
        mon = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].index(m.group(2).lower()) + 1 \
            if m.group(2).lower() in ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"] else None
        if mon:
            y = int(m.group(3))
            return dt.date(y + 2000 if y < 100 else y, mon, int(m.group(1)))
    m = re.match(r"^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$", s)
    if not m:
        if s:
            issues.append(f"{where}: date '{s}' couldn't be read; kept in the notes.")
        return None
    d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
    y += 2000 if y < 100 else 0
    try:
        return dt.date(y, mo, d)
    except ValueError:
        issues.append(f"{where}: date '{s}' isn't a real date; kept in the notes.")
        return None


def split_value(v):
    m = re.match(r"^\s*(-?\d+(?:\.\d+)?)\s*(.*)$", v)
    if not m:
        return None, None
    rest = m.group(2).strip()
    unit = rest if rest and len(rest) <= 20 and not re.search(r"\d", rest) else None
    return float(m.group(1)), unit


def parse(g, issues):
    hdr = next((r for r in range(min(len(g), 12)) if any(re.match(r"^assessment\s*#\d+", txt(x).lower()) for x in g[r])), None)
    if hdr is None:
        issues.append("No 'Assessment #N' header found; assessments not imported.")
        return []
    vrow = next(r for r in range(hdr, hdr + 4) if any(txt(x).lower() == "value" for x in g[r]))
    vcols = [i for i, x in enumerate(g[vrow]) if txt(x).lower() == "value"]
    blocks = []
    for n, vc in enumerate(vcols, start=1):
        entry = None
        for r in range(hdr, vrow):
            for c in range(max(0, vc - 2), vc + 1):
                if txt(g[r][c] if c < len(g[r]) else "").lower() == "date of data entry":
                    v = txt(g[r][c + 1]) if c + 1 < len(g[r]) else ""
                    entry = parse_date(v, issues, f"Assessment #{n} date of data entry") if v else None
        blocks.append({"number": n, "vcol": vc, "entry": entry, "results": []})
    section = None
    order = 0
    for r in range(vrow + 1, len(g)):
        row = g[r]
        name = txt(row[1]) if len(row) > 1 else ""
        if not name:
            continue
        key = name.lower().strip()
        if key in SECTIONS:
            section = SECTIONS[key]
            continue
        if key in ("value", "date of testing"):
            continue
        for b in blocks:
            vc = b["vcol"]
            val = txt(row[vc]) if vc < len(row) else ""
            dte = txt(row[vc + 1]) if vc + 1 < len(row) else ""
            note = txt(row[vc + 2]) if vc + 2 < len(row) and (vc + 2) not in [x["vcol"] for x in blocks] else ""
            if not (val or note):
                continue
            where = f"Assessment #{b['number']} · {name}"
            tested = parse_date(dte, issues, where) if dte else None
            notes = " · ".join(x for x in [note, f"Date written as '{dte}'" if dte and not tested else None] if x) or None
            num, unit = split_value(val)
            b["results"].append({"section": section or "Other", "test_name": name, "value": val or None, "value_numeric": num,
                                 "unit": unit, "tested_on": tested, "notes": notes, "order_index": order})
            order += 1
    return [b for b in blocks if b["results"]]


def build(client, g):
    issues = []
    blocks = parse(g, issues)
    email = client["email"].lower()
    out = [f"-- StrongM8 assessments import: {client['name']} <{email}>", "begin;",
           "drop table if exists _imp;",
           f"create temp table _imp on commit drop as select id as client_id from public.clients where lower(email) = {q(email)} order by created_at limit 1;",
           "do $$ begin if not exists (select 1 from _imp) then raise exception 'Client not found: run the history import for this client first'; end if; end $$;",
           "delete from public.assessments where client_id = (select client_id from _imp) and notes = 'Imported from the Assessments sheet';"]
    for b in blocks:
        aid = uid(email, "assessment", b["number"])
        dates = [x["tested_on"] for x in b["results"] if x["tested_on"]]
        entry = b["entry"] or (min(dates) if dates else None)
        full = any(x["section"] not in NOT_FITNESS for x in b["results"])
        if b["entry"] and dates and b["entry"] < min(dates) - dt.timedelta(days=200):
            issues.append(f"Assessment #{b['number']}: date of data entry {b['entry']} is long before the test dates ({min(dates)}); check the year.")
        out.append(f"""insert into public.assessments (id, client_id, number, data_entry_date, is_full_fitness, notes)
select {q(aid)}, client_id, {b['number']}, {q(entry.isoformat() if entry else None)}, {q(full)}, 'Imported from the Assessments sheet' from _imp
on conflict (client_id, number) do update set data_entry_date = excluded.data_entry_date, is_full_fitness = excluded.is_full_fitness, notes = excluded.notes;""")
        out.append(f"delete from public.assessment_results where assessment_id = (select id from public.assessments where client_id = (select client_id from _imp) and number = {b['number']});")
        rows = ",\n".join("(" + ",".join([q(x["section"]), q(x["test_name"]), q(x["value"]), q(x["value_numeric"]), q(x["unit"]),
                                          q(x["tested_on"].isoformat() if x["tested_on"] else None), q(x["notes"]), str(x["order_index"])]) + ")"
                          for x in b["results"])
        out.append(f"""insert into public.assessment_results (assessment_id, section, test_name, value, value_numeric, unit, tested_on, notes, order_index)
select (select id from public.assessments where client_id = (select client_id from _imp) and number = {b['number']}),
  v.s::text, v.t::text, v.v::text, v.n::numeric, v.u::text, v.d::date, v.notes::text, v.o::int
from (values\n{rows}) v(s, t, v, n, u, d, notes, o);""")
    for b in blocks:
        old_dates = sorted({x["tested_on"] for x in b["results"] if x["tested_on"] and x["tested_on"].year < 2026})
        if b["entry"] and b["entry"].year < 2026:
            old_dates = sorted(set(old_dates) | {b["entry"]})
        if old_dates:
            issues.append(f"Assessment #{b['number']}: dates in 2025 ({', '.join(d.strftime('%d %b %Y') for d in old_dates)}). Imported as written; check the year isn't a typo for 2026.")
    out.append("commit;")
    summary = ", ".join(f"#{b['number']}: {len(b['results'])} results{' (bloods/DEXA only)' if not any(x['section'] not in NOT_FITNESS for x in b['results']) else ''}" for b in blocks)
    return "\n".join(out) + "\n", issues, summary


def main(clients_path, raw_dir, out_dir):
    clients = json.load(open(clients_path))
    rep = ["", "# Assessments", ""]
    for c in clients:
        p = os.path.join(raw_dir, f"assess_{c['key']}.json")
        if not os.path.exists(p):
            rep.append(f"## {c['name']}\n\nNo Assessments sheet downloaded.\n")
            continue
        g = json.load(open(p))["Fitness Assessment"]
        sql, issues, summary = build(c, g)
        open(os.path.join(out_dir, f"import_{c['key']}_assessments.sql"), "w").write(sql)
        rep.append(f"## {c['name']}\n\nImported assessments {summary or 'none'}.\n")
        rep += [f"- {i}" for i in issues]
        rep.append("")
        print(c["key"], summary, len(issues), "issues")
    with open(os.path.join(out_dir, "data-quality-report.md"), "a") as f:
        f.write("\n".join(rep) + "\n")


if __name__ == "__main__":
    main(*sys.argv[1:4])
