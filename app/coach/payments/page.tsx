import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { razorpayConfigured } from "@/lib/razorpay";
import { billingState, isOverdue, mainSubscription, SUB_COLS, type BillingState, type SubRow } from "@/lib/billing";
import type { Admin } from "@/lib/supabase/admin";
import { fmtDay, fmtMoney, METHOD } from "@/lib/money";
import { todayIn } from "@/lib/program";
import Fold from "@/components/fold";
import { Card, PageHeader, Pill, SectionTitle } from "@/components/ui";
import { PriceForm, SyncPanel } from "@/components/coach/payments-forms";
import PauseControl from "@/components/coach/pause-control";
import { ManualUpiPanel, UndoManualPayment, type ManualClient } from "@/components/coach/manual-upi";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type ClientRow = { id: string; name: string; status: string; currency: string; paid_till: string | null; billing_mode: string };
const addDays = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);

export default async function PaymentsPage() {
  await requireCoach();
  const sb = createClient();
  const today = todayIn("Asia/Kolkata");
  const [{ data: clients }, { data: subs }, { data: payments }, { data: prices }] = await Promise.all([
    sb.from("clients").select("id, name, status, currency, paid_till, billing_mode").in("status", ["post_assessment", "active", "paused"]).order("name"),
    sb.from("subscriptions").select(SUB_COLS),
    sb.from("payments").select("id, client_id, amount_minor, currency, status, method, paid_at, covers_from, covers_to, note").order("paid_at", { ascending: false }).limit(25),
    sb.from("price_book").select("currency, amount_minor, effective_from").order("effective_from"),
  ]);
  const cs = (clients ?? []) as ClientRow[];
  // Separate so the page still loads before migration 0060 is run
  const { data: payerRows } = await sb.from("clients").select("id, payer_contacts").eq("billing_mode", "manual");
  const payers = new Map((payerRows ?? []).map((r) => [r.id as string, (r.payer_contacts as string[] | null) ?? []]));
  const rows = (subs ?? []) as SubRow[];
  const name = new Map(cs.map((c) => [c.id, c.name]));

  // Same rules the client sees (the coach can read everything these read)
  const states = new Map<string, BillingState>();
  // All at once, not one client after another
  await Promise.all(
    cs.filter((c) => c.billing_mode === "manual" || rows.some((s) => s.client_id === c.id)).map(async (c) => states.set(c.id, await billingState(sb as unknown as Admin, c.id, c.currency, today)))
  );
  const active = cs.filter((c) => c.status === "active");
  const overdue = active.filter((c) => states.get(c.id)?.overdue || states.get(c.id)?.lapsed || (!!c.paid_till && c.paid_till < today && !states.get(c.id)?.main));
  const approvals = cs.filter((c) => states.get(c.id)?.approval);
  const scheduled = cs.filter((c) => states.get(c.id)?.scheduled);
  const unlinked = active.filter((c) => c.billing_mode !== "manual" && !rows.some((s) => s.client_id === c.id));
  const manual: ManualClient[] = cs
    .filter((c) => c.billing_mode === "manual")
    .map((c) => {
      const late = !!c.paid_till && c.paid_till < today;
      return {
        id: c.id, name: c.name, currency: c.currency, paidTill: c.paid_till, payers: payers.get(c.id) ?? [], price: states.get(c.id)?.currentPrice?.amount_minor ?? null,
        nextFrom: c.paid_till ? addDays(c.paid_till, 1) : today, overdue: late || !c.paid_till,
        label: c.paid_till ? `${late ? "Due since" : "Paid till"} ${fmtDay(late ? addDays(c.paid_till, 1) : c.paid_till)}` : "No payment recorded",
      };
    });

  const dates = Array.from(new Set((prices ?? []).map((p) => p.effective_from))).sort();
  const currencies = ["INR", "CAD", "USD", "GBP", "EUR", "HKD"];

  return (
    <>
      <PageHeader title="Payments" />
      <div className="flex flex-col gap-4">
        {!razorpayConfigured() && (
          <Card className="border-amber/60 bg-amber-tint text-sm text-ink">
            Razorpay isn&apos;t connected yet: add RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET in Vercel (see SETUP.md, Phase 7).
          </Card>
        )}


        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <SectionTitle aside={<span className="text-xs text-muted">{overdue.length}</span>}>Overdue</SectionTitle>
            {overdue.length === 0 ? (
              <p className="text-sm text-muted">Everyone is paid up.</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {overdue.map((c) => {
                  const m = states.get(c.id)?.main;
                  return (
                    <li key={c.id} className="flex items-center justify-between gap-2">
                      <Link href={`/coach/clients/${c.id}`} className="font-medium text-ink underline decoration-line underline-offset-2">{c.name}</Link>
                      <span className="text-right text-xs text-[#9A5419]">
                        {states.get(c.id)?.manual ? "Pays by UPI by hand: record it below" : m ? (states.get(c.id)?.lapsed ? "Subscription ended · asked to subscribe again" : m.status === "halted" ? "Razorpay stopped retrying" : "Renewal failed, retrying") : "No subscription linked"} · paid till {fmtDay(c.paid_till)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {(approvals.length > 0 || scheduled.length > 0) && (
          <Card>
            <SectionTitle>New price</SectionTitle>
            {(
              <ul className="flex flex-col gap-2 text-sm">
                {approvals.map((c) => {
                  const a = states.get(c.id)!.approval!;
                  return (
                    <li key={c.id} className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink">{c.name}</span>
                      {a.done ? <Pill tone="done">UPI approved ✓</Pill> : <Pill tone="amber">UPI: waiting for approval · {fmtDay(a.startDate)}</Pill>}
                    </li>
                  );
                })}
                {scheduled.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2">
                    <span className="font-medium text-ink">{c.name}</span>
                    <Pill>Card: changes {fmtDay(states.get(c.id)!.scheduled!.on)}</Pill>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          )}
        </div>



        <Card>
          <SectionTitle aside={<span className="text-xs text-muted">{manual.length}</span>}>Pays by UPI by hand</SectionTitle>
          <ManualUpiPanel clients={manual} others={cs.filter((c) => c.billing_mode !== "manual" && c.status !== "paused").map((c) => ({ id: c.id, name: c.name }))} today={today} />
        </Card>

        <Card>
          <SectionTitle>Recent payments</SectionTitle>
          {(payments ?? []).length === 0 ? (
            <p className="text-sm text-muted">Payments appear here as Razorpay reports them.</p>
          ) : (
            <ul className="flex flex-col gap-2.5 text-sm">
              {(payments ?? []).map((p) => (
                <li key={p.id} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block font-medium text-ink">{name.get(p.client_id) ?? "Client"}</span>
                    <span className="block text-xs text-muted">
                      {[p.method ? METHOD[p.method] ?? p.method : null, p.paid_at ? fmtDay(p.paid_at.slice(0, 10)) : null, p.method === "upi_manual" && p.covers_to ? `covers to ${fmtDay(p.covers_to)}` : null, p.note].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end">
                    <span className="font-semibold text-ink">{fmtMoney(p.amount_minor, p.currency)}</span>
                    {p.method === "upi_manual" && <UndoManualPayment id={p.id} />}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Fold flush desktopOpen title="Every client's subscription" summary={`${cs.length} clients${unlinked.length ? ` · ${unlinked.length} not linked` : ""}`}>
          <ul className="divide-y divide-line">
            {cs.map((c) => {
              const manualRow = c.billing_mode === "manual";
              const m = manualRow ? null : mainSubscription(rows.filter((s) => s.client_id === c.id));
              return (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                  <Link href={`/coach/clients/${c.id}`} className="min-w-[8rem] font-medium text-ink">{c.name}</Link>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
                    {m ? (
                      <>
                        <span>{m.amount_minor != null ? fmtMoney(m.amount_minor, m.currency) : "–"}/wk</span>
                        <span>{m.payment_method ? METHOD[m.payment_method] ?? m.payment_method : "–"}</span>
                      </>
                    ) : manualRow ? (
                      <span>UPI (manual)</span>
                    ) : (
                      <span className="text-[#9A5419]">Not linked</span>
                    )}
                    <span>Paid till <b className="text-ink">{fmtDay(c.paid_till)}</b></span>
                    {m && <StatusPill s={m} />}
                    <PauseControl compact clientId={c.id} name={c.name} status={c.status} sub={m ? { status: m.status, method: m.payment_method } : null} />
                  </span>
                </li>
              );
            })}
          </ul>
        </Fold>
        <Fold title="Prices and Razorpay sync" summary="Set a new weekly price, or pull in subscriptions from Razorpay">
          <div className="flex flex-col gap-5">
        <SyncPanel clients={cs.map((c) => ({ id: c.id, name: c.name }))} />
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Weekly prices</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="pb-1 text-left font-semibold">From</th>
                  {currencies.map((c) => <th key={c} className="pb-1 text-right font-semibold">{c}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {dates.map((d) => (
                  <tr key={d}>
                    <td className="py-1.5 text-ink">{fmtDay(d)} {d.slice(0, 4)}</td>
                    {currencies.map((cur) => {
                      const p = (prices ?? []).find((x) => x.effective_from === d && x.currency === cur);
                      return <td key={cur} className="py-1.5 text-right text-ink">{p ? fmtMoney(p.amount_minor, cur) : "–"}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted">Each client moves to a new price at their first renewal on or after its date.</p>
          <PriceForm currencies={currencies} />
        
          </div>
        </Fold>
      </div>
    </>
  );
}

function StatusPill({ s }: { s: SubRow }) {
  if (isOverdue(s)) return <Pill tone="amber">{s.status === "halted" ? "Halted" : "Retrying"}</Pill>;
  if (s.status === "active") return <Pill tone="done">Active</Pill>;
  if (s.status === "paused") return <Pill tone="muted">Paused</Pill>;
  if (s.status === "authenticated") return <Pill>Starts {s.start_at ? fmtDay(s.start_at.slice(0, 10)) : "soon"}</Pill>;
  return <Pill tone="muted">{s.status[0].toUpperCase() + s.status.slice(1)}</Pill>;
}
