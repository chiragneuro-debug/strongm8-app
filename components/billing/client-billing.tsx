import { createAdminClient } from "@/lib/supabase/admin";
import { razorpayConfigured } from "@/lib/razorpay";
import { billingState, type BillingState } from "@/lib/billing";
import { fmtDay, fmtMoney, METHOD } from "@/lib/money";
import { Card, SectionTitle } from "@/components/ui";
import CheckoutButton from "./checkout-button";

async function load(clientId: string, currency: string | null, today: string): Promise<BillingState | null> {
  const admin = createAdminClient();
  if (!admin || !razorpayConfigured()) return null;
  try {
    if (!currency) currency = ((await admin.from("clients").select("currency").eq("id", clientId).single()).data?.currency as string) ?? "INR";
    return await billingState(admin, clientId, currency, today);
  } catch {
    return null;
  }
}

/** Only clients being coached right now are asked to resubscribe (not on hold / completed). */
async function isCoached(clientId: string) {
  const admin = createAdminClient();
  const { data } = admin ? await admin.from("clients").select("status").eq("id", clientId).maybeSingle() : { data: null };
  return data?.status === "active";
}

/** Today: only when the client needs to act (payment failed, or approve a new price). */
export async function BillingBanner({ clientId, today }: { clientId: string; today: string }) {
  const s = await load(clientId, null, today);
  if (!s?.main) return null;
  if (s.lapsed && (await isCoached(clientId))) {
    return (
      <div className="rounded-2xl border border-amber/60 bg-amber-tint p-4">
        <p className="font-semibold text-ink">Your membership has ended</p>
        <p className="mt-0.5 text-sm text-ink/80">
          Subscribe again to keep your coaching going{s.currentPrice ? `: ${fmtMoney(s.currentPrice.amount_minor, s.currentPrice.currency)} a week` : ""}, paid automatically by UPI Autopay or card.
        </p>
        <div className="mt-3">
          <CheckoutButton purpose="subscribe" label="Subscribe again" className="rounded-xl bg-amber px-4 py-2.5 text-sm font-semibold text-white" />
        </div>
      </div>
    );
  }
  if (s.overdue) {
    return (
      <div className="rounded-2xl border border-amber/60 bg-amber-tint p-4">
        <p className="font-semibold text-ink">Your weekly payment didn&apos;t go through</p>
        <p className="mt-0.5 text-sm text-ink/80">
          Your coaching carries on. Pay now to stay up to date{s.currentPrice ? ` (${fmtMoney(s.currentPrice.amount_minor, s.currentPrice.currency)} a week)` : ""}, or switch to a different card or UPI app.
        </p>
        <div className="mt-3">
          <CheckoutButton purpose="pay_now" label="Pay now" className="rounded-xl bg-amber px-4 py-2.5 text-sm font-semibold text-white" />
        </div>
      </div>
    );
  }
  if (s.approval && !s.approval.done) {
    return <ApprovePrice s={s} />;
  }
  return null;
}

function ApprovePrice({ s }: { s: BillingState }) {
  const a = s.approval!;
  return (
    <div className="rounded-2xl border border-navy/30 bg-navy-tint p-4">
      <p className="font-semibold text-ink">Your weekly price is changing</p>
      <p className="mt-0.5 text-sm text-ink/80">
        From your renewal on <b>{fmtDay(a.startDate)}</b>, coaching is <b>{fmtMoney(a.price.amount_minor, a.price.currency)} a week</b>. UPI Autopay
        can&apos;t change an amount by itself, so please approve the new amount in your UPI app. Nothing extra is charged before {fmtDay(a.startDate)}, and
        your current autopay stops automatically.
      </p>
      <div className="mt-3">
        <CheckoutButton purpose="new_price" label="Approve new amount" />
      </div>
    </div>
  );
}

/** Me: the client's membership at a glance. */
export async function MembershipCard({
  clientId, currency, today, paidTill, status,
}: { clientId: string; currency: string; today: string; paidTill: string | null; status: string }) {
  const s = await load(clientId, currency, today);
  const m = s?.main;
  if (s?.manual) {
    const next = paidTill ? new Date(Date.parse(paidTill + "T12:00:00Z") + 86400000).toISOString().slice(0, 10) : null;
    return (
      <Card>
        <SectionTitle>Membership</SectionTitle>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-muted">Paid by</dt>
            <dd className="font-semibold text-ink">UPI to Chirag</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Paid till</dt>
            <dd className={`font-semibold ${paidTill && paidTill < today ? "text-[#9A5419]" : "text-ink"}`}>{fmtDay(paidTill)}</dd>
          </div>
          {s.currentPrice && (
            <div>
              <dt className="text-xs text-muted">Weekly</dt>
              <dd className="font-semibold text-ink">{fmtMoney(s.currentPrice.amount_minor, s.currentPrice.currency)}</dd>
            </div>
          )}
          {next && (
            <div>
              <dt className="text-xs text-muted">Next payment</dt>
              <dd className="font-semibold text-ink">{fmtDay(next)}</dd>
            </div>
          )}
        </dl>
        <p className="mt-3 text-xs text-muted">You pay Chirag by UPI each week, and he marks it paid here. To cancel or pause, message Chirag in Chat.</p>
      </Card>
    );
  }
  // New clients (accepted, not yet paying) can subscribe here. Existing
  // clients are linked to the subscription they already have instead.
  if (s && s.currentPrice && ((!m && status === "post_assessment") || (s.lapsed && status === "active"))) {
    return (
      <Card>
        <SectionTitle>Membership</SectionTitle>
        {s.lapsed && <p className="mb-2 text-sm font-semibold text-[#9A5419]">Your membership has ended.</p>}
        <p className="text-sm text-ink">
          Weekly coaching: <b>{fmtMoney(s.currentPrice.amount_minor, s.currentPrice.currency)} a week</b>, paid automatically by UPI Autopay or card. Cancel any time by messaging Chirag.
        </p>
        <div className="mt-3">
          <CheckoutButton purpose="subscribe" label={s.lapsed ? "Subscribe again" : "Subscribe"} />
        </div>
      </Card>
    );
  }
  return (
    <Card>
      <SectionTitle>Membership</SectionTitle>
      {!m ? (
        <p className="text-sm text-muted">
          {paidTill ? <>Paid till <b className="text-ink">{fmtDay(paidTill)}</b>. </> : null}
          Your payment details will show here once they&apos;re linked to the app.
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-muted">Weekly</dt>
              <dd className="font-semibold text-ink">{m.amount_minor != null ? fmtMoney(m.amount_minor, m.currency) : "–"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Paid by</dt>
              <dd className="font-semibold text-ink">{m.payment_method ? METHOD[m.payment_method] ?? m.payment_method : "–"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Paid till</dt>
              <dd className="font-semibold text-ink">{fmtDay(paidTill)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Next payment</dt>
              <dd className="font-semibold text-ink">
                {s!.overdue ? <span className="text-[#9A5419]">Overdue</span> : m.status === "paused" ? "Paused" : m.charge_at ? fmtDay(m.charge_at.slice(0, 10)) : "–"}
              </dd>
            </div>
          </dl>
          {s!.scheduled && (
            <p className="mt-3 text-sm text-ink/80">
              From your renewal on {fmtDay(s!.scheduled.on)} your weekly price is {fmtMoney(s!.scheduled.price.amount_minor, s!.scheduled.price.currency)}. Nothing to do: your card is updated automatically.
            </p>
          )}
          {s!.approval?.done && (
            <p className="mt-3 text-sm text-ink/80">
              New amount approved ✓ {fmtMoney(s!.approval.price.amount_minor, s!.approval.price.currency)} a week from {fmtDay(s!.approval.startDate)}.
            </p>
          )}
          {s!.overdue && (
            <div className="mt-3">
              <CheckoutButton purpose="pay_now" label="Pay now" className="rounded-xl bg-amber px-4 py-2.5 text-sm font-semibold text-white" />
            </div>
          )}
          {s!.approval && !s!.approval.done && !s!.overdue && (
            <div className="mt-3">
              <CheckoutButton purpose="new_price" label={`Approve ${fmtMoney(s!.approval.price.amount_minor, s!.approval.price.currency)} a week`} />
            </div>
          )}
          <p className="mt-3 text-xs text-muted">To cancel or pause, message Chirag in Chat.</p>
        </>
      )}
    </Card>
  );
}
