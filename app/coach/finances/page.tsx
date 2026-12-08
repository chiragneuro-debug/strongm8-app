import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIn } from "@/lib/program";
import Fold from "@/components/fold";
import { Callout, Card, PageHeader, Pill, SectionTitle } from "@/components/ui";
import { ExpensesPanel, StateFix } from "@/components/coach/finances";
import { aiDaily, aiSpend } from "@/lib/ai/spend";
import { AI_SPEND_NOTE, AiDailyChart, AiSpendRows } from "@/components/coach/ai-spend";
import {
  EXPENSE_COLS, INVOICE_COLS, MONTHS, inr, inrRates, invoiceLabel, money, summarise, type Expense, type Invoice,
} from "@/lib/finances";

export const dynamic = "force-dynamic";

type SB = ReturnType<typeof createClient>;

// PostgREST hands back at most 1,000 rows at a time
async function all<T>(q: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from, from + 999);
    if (error) return { rows: out, error: error.message };
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) return { rows: out, error: null };
  }
}

const loadInvoices = (sb: SB, y: number) =>
  all<Invoice>((a, b) => sb.from("invoices").select(INVOICE_COLS).gte("issued_on", `${y}-01-01`).lt("issued_on", `${y + 1}-01-01`).order("issued_on", { ascending: false }).order("invoice_no", { ascending: false }).range(a, b));
const loadExpenses = (sb: SB, y: number) =>
  all<Expense>((a, b) => sb.from("expenses").select(EXPENSE_COLS).gte("spent_on", `${y}-01-01`).lt("spent_on", `${y + 1}-01-01`).order("spent_on", { ascending: false }).range(a, b));

export default async function FinancesPage({ searchParams }: { searchParams: { year?: string; m?: string } }) {
  await requireCoach();
  const sb = createClient();
  const today = todayIn("Asia/Kolkata");
  const thisYear = Number(today.slice(0, 4));
  const year = Number(searchParams.year) >= 2020 && Number(searchParams.year) <= thisYear + 1 ? Number(searchParams.year) : thisYear;

  const [inv, exp, { data: clients }, spend, daily] = await Promise.all([
    loadInvoices(sb, year),
    loadExpenses(sb, year),
    sb.from("clients").select("id, name, currency, status, billing_state").in("status", ["post_assessment", "active", "paused"]).order("name"),
    aiSpend(sb).catch(() => null),
    aiDaily(sb, 30).catch(() => null),
  ]);
  if (inv.error || exp.error) {
    return (
      <>
        <PageHeader title="Finances" />
        <Callout title="Not set up yet">Run migration 0037 in Supabase, then the import file for the sheet&apos;s history. ({inv.error || exp.error})</Callout>
      </>
    );
  }
  const invoices = inv.rows;
  const expenses = exp.rows;
  const rates = await inrRates([...invoices.map((i) => i.currency), "USD"]);
  const s = summarise(invoices, expenses, rates);

  // Invoices shown: one month at a time (latest with any, unless picked)
  const withInvoices = Array.from(new Set(invoices.map((i) => Number(i.issued_on.slice(5, 7))))).sort((a, b) => b - a);
  const month = Number(searchParams.m) >= 1 && Number(searchParams.m) <= 12 ? Number(searchParams.m) : withInvoices[0] ?? Number(today.slice(5, 7));
  const shown = invoices.filter((i) => Number(i.issued_on.slice(5, 7)) === month);
  const shownTotals = new Map<string, number>();
  for (const i of shown) shownTotals.set(i.currency, (shownTotals.get(i.currency) ?? 0) + Number(i.total));

  // Indian clients with no state: their invoices can't split GST properly
  type C = { id: string; name: string; currency: string; status: string; billing_state: string | null };
  const cs = (clients ?? []) as C[];
  const noStateIds = new Set(invoices.filter((i) => !i.client_state && i.currency === "INR" && i.client_id).map((i) => i.client_id!));
  const needState = cs.filter((c) => !c.billing_state && (c.currency === "INR" || noStateIds.has(c.id)));

  const years = [thisYear - 1, thisYear];
  const q = (p: { year?: number; m?: number }) => `/coach/finances?year=${p.year ?? year}${p.m ? `&m=${p.m}` : ""}`;

  return (
    <>
      <PageHeader
        title="Finances"
        eyebrow="Invoices are made from payments automatically"
        aside={
          <div className="flex gap-1">
            {years.map((y) => (
              <Link key={y} href={q({ year: y })} className={`rounded-full px-3 py-1 text-sm font-medium ${y === year ? "bg-navy text-white" : "bg-paper text-muted"}`}>
                {y}
              </Link>
            ))}
          </div>
        }
      />
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            { label: "Income", v: s.income, note: "incl. GST, in rupees" },
            { label: "Expenses", v: s.expenses, note: "incl. card fees" },
            { label: "Net", v: s.net, note: s.net < 0 ? "spent more than earned" : "income less expenses" },
            { label: "GST collected", v: s.gst, note: "on rupee invoices" },
          ].map((t) => (
            <Card key={t.label} className="p-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">{t.label}</p>
              <p className={`mt-1 text-xl font-bold tabular-nums ${t.label === "Net" && t.v < 0 ? "text-red-700" : "text-ink"}`}>{inr(t.v)}</p>
              <p className="text-xs text-muted">{t.note}</p>
            </Card>
          ))}
        </div>
        {!!s.missingRates.length && (
          <p className="text-xs text-muted">No exchange rate today for {s.missingRates.join(", ")}: those invoices aren&apos;t in the rupee totals.</p>
        )}

        {spend && daily && (
          <Card>
            <SectionTitle aside={<Link href="/coach/ai" className="text-xs font-medium text-navy">Ask AI</Link>}>AI spending</SectionTitle>
            <div className="mb-3 grid grid-cols-3 gap-2">
              {[
                { label: "This month", v: spend.total },
                { label: "Last 30 days", v: daily.reduce((a, d) => a + d.askAi + d.drafts + d.other, 0) },
                { label: "Last month", v: spend.lastMonth },
              ].map((t) => (
                <div key={t.label} className="rounded-xl bg-paper p-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t.label}</p>
                  <p className="mt-0.5 text-lg font-bold tabular-nums text-ink">${t.v.toFixed(2)}</p>
                  {rates.USD ? <p className="text-xs tabular-nums text-muted">≈ {inr(t.v * rates.USD)}</p> : null}
                </div>
              ))}
            </div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">Per day, last 30 days</p>
            <AiDailyChart days={daily} />
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-xs font-medium text-navy">This month by feature</summary>
              <div className="mt-2">
                <AiSpendRows spend={spend} />
              </div>
            </details>
            <p className="mt-3 text-xs text-muted">
              {AI_SPEND_NOTE} Not added to Expenses above: the Anthropic card charge goes there when you add it.
            </p>
          </Card>
        )}

        {!!needState.length && (
          <Card className="border-amber">
            <SectionTitle>State missing ({needState.length})</SectionTitle>
            <p className="mb-3 text-sm text-muted">
              Invoices print the client&apos;s state and split GST by it (Karnataka: CGST + SGST, other states: IGST). Without one, GST goes down as IGST.
            </p>
            <StateFix clients={needState.map((c) => ({ id: c.id, name: c.name, currency: c.currency }))} />
          </Card>
        )}

        <Fold title="By month" summary={`${year}: ${inr(s.income)} in, ${inr(s.expenses)} out`} desktopOpen>
          <div className="text-sm">
            <div className="grid grid-cols-[2.5rem_1fr_1fr_1fr] gap-x-2 border-b border-line pb-1 text-xs text-muted">
              <span>Month</span>
              <span className="text-right">Income</span>
              <span className="text-right">Expenses</span>
              <span className="text-right">Net</span>
            </div>
            {s.months.map((r) => (
              <Link key={r.month} href={q({ m: r.month + 1 }) + "#invoices"} className="grid grid-cols-[2.5rem_1fr_1fr_1fr] gap-x-2 border-b border-line/60 py-1.5 tabular-nums">
                <span className="text-ink">{MONTHS[r.month]}</span>
                <span className="text-right">{r.income ? inr(r.income) : "–"}</span>
                <span className="text-right">{r.expenses ? inr(r.expenses) : "–"}</span>
                <span className={`text-right ${r.net < 0 ? "text-red-700" : ""}`}>{r.income || r.expenses ? inr(r.net) : "–"}</span>
              </Link>
            ))}
            <div className="grid grid-cols-[2.5rem_1fr_1fr_1fr] gap-x-2 pt-1.5 font-semibold tabular-nums">
              <span>Total</span>
              <span className="text-right">{inr(s.income)}</span>
              <span className="text-right">{inr(s.expenses)}</span>
              <span className={`text-right ${s.net < 0 ? "text-red-700" : ""}`}>{inr(s.net)}</span>
            </div>
          </div>
          {!!s.byCurrency.length && (
            <p className="mt-3 text-xs text-muted">
              Invoices by currency: {s.byCurrency.map((c) => `${c.currency} ${c.count} (${money(c.total, c.currency)})`).join(" · ")}. Other currencies are counted at today&apos;s rate.
            </p>
          )}
        </Fold>

        <div id="invoices" className="scroll-mt-4">
          <Card>
            <SectionTitle aside={<a href={`/api/coach/finances/export?kind=invoices&year=${year}`} className="text-xs font-medium text-navy">Download {year} (CSV)</a>}>
              Invoices
            </SectionTitle>
            <div className="-mx-1 mb-3 flex gap-1 overflow-x-auto px-1 pb-1">
              {MONTHS.map((mn, i) => {
                const has = withInvoices.includes(i + 1);
                return (
                  <Link
                    key={mn}
                    href={q({ m: i + 1 }) + "#invoices"}
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${month === i + 1 ? "bg-navy text-white" : has ? "bg-paper text-ink" : "bg-paper text-muted/50"}`}
                  >
                    {mn}
                  </Link>
                );
              })}
            </div>
            {shown.length ? (
              <>
                <p className="mb-2 text-xs text-muted">
                  {MONTHS[month - 1]} {year}: {shown.length} invoice{shown.length === 1 ? "" : "s"} · {Array.from(shownTotals, ([c, t]) => money(t, c)).join(" + ")}
                </p>
                <ul className="divide-y divide-line">
                  {shown.map((i) => (
                    <li key={i.id}>
                      <details className="group py-2">
                        <summary className="flex cursor-pointer list-none items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate font-medium text-ink">{i.client_name}</p>
                            <p className="text-xs text-muted">
                              #{i.invoice_no} · {new Date(i.issued_on + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" })} · {i.service}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="font-semibold tabular-nums text-ink">{money(i.total, i.currency)}</p>
                            {!i.client_state && i.currency === "INR" && <Pill tone="amber">No state</Pill>}
                          </div>
                        </summary>
                        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 rounded-xl bg-paper p-3 text-xs">
                          <dt className="text-muted">Invoice</dt>
                          <dd className="text-right">{invoiceLabel(i)}</dd>
                          <dt className="text-muted">State</dt>
                          <dd className="text-right">{i.client_state || "–"}</dd>
                          {i.taxable != null && (
                            <>
                              <dt className="text-muted">Taxable</dt>
                              <dd className="text-right tabular-nums">{money(i.taxable, i.currency)}</dd>
                            </>
                          )}
                          {i.cgst != null && (
                            <>
                              <dt className="text-muted">CGST 9%</dt>
                              <dd className="text-right tabular-nums">{money(i.cgst, i.currency)}</dd>
                              <dt className="text-muted">SGST 9%</dt>
                              <dd className="text-right tabular-nums">{money(i.sgst, i.currency)}</dd>
                            </>
                          )}
                          {i.igst != null && (
                            <>
                              <dt className="text-muted">IGST 18%</dt>
                              <dd className="text-right tabular-nums">{money(i.igst, i.currency)}</dd>
                            </>
                          )}
                          {i.currency !== "INR" && (
                            <>
                              <dt className="text-muted">GST</dt>
                              <dd className="text-right">None (export)</dd>
                            </>
                          )}
                          <dt className="text-muted">Total</dt>
                          <dd className="text-right font-semibold tabular-nums">{money(i.total, i.currency)}</dd>
                          {i.razorpay_payment_id && (
                            <>
                              <dt className="text-muted">Razorpay</dt>
                              <dd className="break-all text-right">{i.razorpay_payment_id}</dd>
                            </>
                          )}
                          <dt className="text-muted">From</dt>
                          <dd className="text-right">{i.source === "sheet" ? "Old Google Sheet" : "App"}</dd>
                        </dl>
                      </details>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-sm text-muted">No invoices in {MONTHS[month - 1]} {year}.</p>
            )}
          </Card>
        </div>

        <Card>
          <SectionTitle aside={<a href={`/api/coach/finances/export?kind=expenses&year=${year}`} className="text-xs font-medium text-navy">Download {year} (CSV)</a>}>
            Expenses
          </SectionTitle>
          <ExpensesPanel expenses={expenses} today={today} />
        </Card>

        {!!s.byCategory.length && (
          <Fold title="Expenses by category" summary={`${s.byCategory.length} categories`}>
            <ul className="text-sm">
              {s.byCategory.map((c) => (
                <li key={c.category} className="flex items-center justify-between gap-3 border-b border-line/60 py-1.5">
                  <span className="min-w-0 truncate text-ink">{c.category}</span>
                  <span className="shrink-0 tabular-nums">
                    {inr(c.amount)} <span className="text-xs text-muted">{Math.round(c.share * 100)}%</span>
                  </span>
                </li>
              ))}
            </ul>
          </Fold>
        )}
      </div>
    </>
  );
}
