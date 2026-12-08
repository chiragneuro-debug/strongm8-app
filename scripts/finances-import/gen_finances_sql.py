"""One-off: the "2026 Neuroxis Invoices" Google Sheet -> SQL for the Finances page.

Usage: python3 gen_finances_sql.py invoices.json expenses.json clientmap.json out.sql
Each JSON is a Sheets values.get result ({"values": [[...], ...]}), header row first.
Run the output in Supabase right after migration 0037 (same go), before any
new payment arrives, so the app's December numbering carries on after the sheet's.
"""
import json, sys, datetime, collections

def rows(path):
    v = json.load(open(path))["values"]
    w = len(v[0])
    return [r + [""] * (w - len(r)) for r in v[1:] if any(c.strip() for c in r)]

def q(s):
    s = (s or "").strip()
    return "null" if not s else "'" + s.replace("'", "''") + "'"

def num(s):
    s = (s or "").replace(",", "").strip()
    if not s: return "null"
    if "*" in s:  # one cell was typed as "152.54*7"
        a, b = s.split("*"); return str(round(float(a) * float(b), 2))
    return str(round(float(s), 2))

def day(s):
    return datetime.datetime.strptime(s.strip(), "%d-%b-%Y").date()

STATE = {  # tidy spellings for clients.billing_state (invoices keep what was written)
    "maharasthra": "Maharashtra", "united kingdom (uk)": "UK", "united states (us)": "US",
    "united states": "US", "cincinnati 440027": "US",
}
def tidy(s):
    s = s.strip()
    return STATE.get(s.lower(), s)

inv, exp, cmap = rows(sys.argv[1]), rows(sys.argv[2]), rows(sys.argv[3])
out = open(sys.argv[4], "w")
w = out.write
w("-- Finances history from the \"2026 Neuroxis Invoices\" sheet. Run right after 0037_finances.sql.\nbegin;\n\n")
w("do $$ begin if exists (select 1 from public.invoices where source = 'sheet') then raise exception 'Sheet history is already loaded.'; end if; end $$;\n\n")

# Sheet invoice name -> app client (by the invoice name or the ClickUp name in Client Map)
w("create temp table name_map (invoice_name text, other_name text) on commit drop;\n")
w("insert into name_map values\n" + ",\n".join(f"  ({q(r[2])}, {q(r[1])})" for r in cmap if r[2].strip()) + ";\n\n")

seen, dupes = set(), []
vals = []
for r in inv:
    d = day(r[1]); mon = d.replace(day=1); no = int(r[0])
    if (mon, no) in seen: dupes.append((str(mon), no, r[2]))
    seen.add((mon, no))
    wf = r[4].strip() or None; wt = r[5].strip() or None
    vals.append(f"  ('{mon}', {no}, '{d}', {q(r[2])}, {q(r[3])}, {wf or 'null'}, {wt or 'null'}, {q(r[6])}, {q(r[7]) if r[7].strip() else q('INR')}, "
                f"{num(r[8])}, {num(r[9])}, {num(r[10])}, {num(r[11])}, {num(r[12])}, {q(r[13])})")
if dupes:
    print(f"Note: numbers used twice in a month (kept as they are): {dupes}")
w("create temp table sheet_inv (invoice_month date, invoice_no int, issued_on date, client_name text, service text, week_from int, week_to int,\n"
  "  client_state text, currency text, taxable numeric, cgst numeric, sgst numeric, igst numeric, total numeric, razorpay_payment_id text) on commit drop;\n")
for i in range(0, len(vals), 200):
    w("insert into sheet_inv values\n" + ",\n".join(vals[i:i + 200]) + ";\n")
w("""
insert into public.invoices (invoice_month, invoice_no, issued_on, client_id, client_name, service, week_from, week_to, client_state, currency,
                             taxable, cgst, sgst, igst, total, razorpay_payment_id, payment_id, source)
select s.invoice_month, s.invoice_no, s.issued_on,
       (select c.id from public.clients c
         where lower(trim(c.name)) = lower(trim(s.client_name))
            or lower(trim(c.name)) in (select lower(trim(m.other_name)) from name_map m where lower(m.invoice_name) = lower(s.client_name))
         order by (lower(trim(c.name)) = lower(trim(s.client_name))) desc limit 1),
       s.client_name, s.service, s.week_from, s.week_to, s.client_state, s.currency,
       s.taxable, s.cgst, s.sgst, s.igst, s.total, s.razorpay_payment_id,
       (select p.id from public.payments p where p.razorpay_payment_id = s.razorpay_payment_id),
       'sheet'
from sheet_inv s;

""")

# Each client's latest state from the sheet, where the app has none
latest = {}
for r in sorted(inv, key=lambda r: day(r[1])):
    if r[6].strip(): latest[r[2].strip()] = tidy(r[6])
w("create temp table sheet_state (client_name text, state text) on commit drop;\n")
w("insert into sheet_state values\n" + ",\n".join(f"  ({q(k)}, {q(v)})" for k, v in sorted(latest.items())) + ";\n")
w("""update public.clients c set billing_state = x.state
from (select distinct on (i.client_id) i.client_id, st.state from public.invoices i join sheet_state st on st.client_name = i.client_name
      where i.client_id is not null order by i.client_id, i.issued_on desc) x
where c.id = x.client_id and c.billing_state is null;

""")

# Expenses
ev = [f"  ('{day(r[0])}', {q(r[1])}, {q(r[2])}, {num(r[3])}, {num(r[4]) if r[4].strip() else '0'}, {q(r[5]) if r[5].strip() else q('Uncategorised')})" for r in exp]
w("insert into public.expenses (spent_on, company, product, cost, card_fee, category) values\n" + ",\n".join(ev) + ";\n\n")

last = max(day(r[1]) for r in inv)
w(f"""-- Payments the app recorded after the sheet's last invoice ({last}) get their invoices now
select public.issue_invoice(p.id) from public.payments p
where p.status = 'captured' and (p.paid_at at time zone 'Asia/Kolkata')::date > '{last}'
  and not exists (select 1 from public.invoices i where i.payment_id = p.id)
order by p.paid_at;

-- Check: sheet names that didn't match an app client (fine for past clients)
select client_name, count(*) as invoices from public.invoices where source = 'sheet' and client_id is null group by 1 order by 2 desc;

commit;
""")
out.close()
print(f"{len(inv)} invoices, {len(exp)} expenses, {len(latest)} client states, last invoice {last}")
print("by currency", collections.Counter(r[7] or "INR" for r in inv))
