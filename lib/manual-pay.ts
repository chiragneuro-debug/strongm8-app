import "server-only";
import { waitUntil } from "@vercel/functions";
import type { Admin } from "@/lib/supabase/admin";
import type { RzPayment } from "@/lib/razorpay";
import { cycleState, makeDraft } from "@/lib/cycle";
import { prices, priceOn } from "@/lib/billing";
import { coachUserIds, notifyUser } from "@/lib/notify";

// Payments for clients who pay by hand (billing_mode 'manual'): recorded by
// Chirag on the Payments page, or picked up from a Razorpay payment link paid
// by the client or by someone listed in their payer_contacts.

const DAY = 86400000;
export const addDays = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);
const istDay = (ms: number) => new Date(ms + 5.5 * 3600000).toISOString().slice(0, 10);

type ManualClientRow = { id: string; name: string; currency: string | null; paid_till: string | null; timezone: string | null };

/** Adds a payment covering `weeks` weeks from `coversFrom`, moves Paid Till on, and lets a plan on hold carry on. */
export async function applyManualPayment(
  admin: Admin,
  c: ManualClientRow,
  p: { amountMinor: number; currency: string; weeks: number; paidAt: string; coversFrom: string; note: string | null; razorpayPaymentId?: string | null }
) {
  const coversTo = addDays(p.coversFrom, p.weeks * 7 - 1);
  const { error } = await admin.from("payments").insert({
    client_id: c.id, amount_minor: p.amountMinor, currency: p.currency, status: "captured", method: "upi_manual",
    purpose: "subscription", paid_at: p.paidAt, covers_from: p.coversFrom, covers_to: coversTo, note: p.note,
    razorpay_payment_id: p.razorpayPaymentId ?? null,
  });
  if (error) throw new Error(error.message);
  const paidTill = [c.paid_till, coversTo].filter(Boolean).sort().pop()!;
  await admin.from("clients").update({ paid_till: paidTill, subscription_status: "Manual UPI" }).eq("id", c.id);
  waitUntil(
    (async () => {
      const st = await cycleState(admin, c.id, c.timezone || "Asia/Kolkata");
      if (st?.due) await makeDraft(admin, c.id, c.name, st.weekId, st.weekNumber);
    })().catch(() => {})
  );
  return { coversTo, paidTill };
}

/** Phone numbers compare on their last 10 digits; emails in lower case. Razorpay's placeholder email never matches. */
export function contactKey(s: string | null | undefined): string | null {
  const v = (s ?? "").trim().toLowerCase();
  if (!v) return null;
  if (v.includes("@")) return v === "void@razorpay.com" ? null : v;
  const digits = v.replace(/\D/g, "");
  return digits.length >= 8 ? digits.slice(-10) : null;
}

/** A payment that is neither a subscription charge nor an onboarding fee: a payment link, a QR code, a one-off order. */
export function isLoosePayment(p: RzPayment & { customer_id?: string | null; contact?: string | null }) {
  const notes = !Array.isArray(p.notes) ? p.notes ?? {} : {};
  return !p.invoice_id && !p.customer_id && !notes.purpose;
}

type Loose = RzPayment & { customer_id?: string | null; contact?: string | null };

/** The one manual-pay client this payment's phone or email belongs to (theirs or a payer's), or null. */
async function matchManualClient(admin: Admin, p: Loose) {
  const keys = [contactKey(p.contact), contactKey(p.email)].filter(Boolean) as string[];
  if (!keys.length) return null;
  const { data } = await admin
    .from("clients")
    .select("id, name, currency, paid_till, timezone, phone, email, payer_contacts")
    .eq("billing_mode", "manual")
    .is("deleted_at", null);
  const hits = (data ?? []).filter((c) =>
    [c.phone, c.email, ...((c.payer_contacts as string[] | null) ?? [])].some((x) => {
      const k = contactKey(x as string | null);
      return !!k && keys.includes(k);
    })
  );
  return hits.length === 1 ? (hits[0] as ManualClientRow & { payer_contacts: string[] }) : null;
}

/** How many weeks an amount pays for: whole multiples of their last weekly amount (or today's price), else one week. */
async function weeksFor(admin: Admin, c: ManualClientRow, amountMinor: number, currency: string) {
  const { data: last } = await admin
    .from("payments")
    .select("amount_minor, currency, covers_from, covers_to")
    .eq("client_id", c.id)
    .eq("purpose", "subscription")
    .not("covers_from", "is", null)
    .order("paid_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  let perWeek: number | null = null;
  if (last && last.currency === currency && last.covers_to) {
    const w = Math.round((Date.parse(last.covers_to) - Date.parse(last.covers_from!)) / DAY + 1) / 7;
    if (w >= 1) perWeek = Math.round(last.amount_minor / w);
  }
  if (!perWeek) perWeek = priceOn(await prices(admin, currency), istDay(Date.now()))?.amount_minor ?? null;
  if (perWeek && amountMinor % perWeek === 0) {
    const n = amountMinor / perWeek;
    if (n >= 1 && n <= 12) return { weeks: n, exact: true };
  }
  return { weeks: 1, exact: false };
}

const money = (minor: number, cur: string) => `${cur === "INR" ? "₹" : cur + " "}${(minor / 100).toLocaleString("en-IN")}`;
const nice = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/**
 * A loose captured payment (payment link etc.): records it for the matching
 * manual-pay client and tells the coach; if nobody matches, tells the coach
 * so it can be linked. Returns the client's id when recorded.
 */
export async function recordLoosePayment(admin: Admin, p: Loose, opts: { notify: boolean } = { notify: true }) {
  const { data: seen } = await admin.from("payments").select("id").eq("razorpay_payment_id", p.id).maybeSingle();
  if (seen) return null;
  const who = p.contact || (contactKey(p.email) ? p.email : null) || "an unknown payer";
  const c = await matchManualClient(admin, p);
  if (!c) {
    if (opts.notify) {
      for (const uid of await coachUserIds(admin)) {
        await notifyUser(admin, uid, "messages", { title: `${money(p.amount, p.currency)} not linked to a client`, body: `A Razorpay payment from ${who}. Add them under "Also paid by" on Payments.`, url: "/coach/payments", tag: "payment" }, { once: `loose:${p.id}` });
      }
    }
    return null;
  }
  const paidOn = istDay(p.created_at * 1000);
  // Already recorded by hand (same amount, paid within 3 days either side)
  const { data: twin } = await admin
    .from("payments")
    .select("id")
    .eq("client_id", c.id)
    .eq("amount_minor", p.amount)
    .is("razorpay_payment_id", null)
    .gte("paid_at", addDays(paidOn, -3))
    .lte("paid_at", addDays(paidOn, 4))
    .limit(1);
  if (twin?.length) return null;
  const next = c.paid_till ? addDays(c.paid_till, 1) : paidOn;
  // Long lapsed: start from the day they paid, not weeks back
  const coversFrom = next < addDays(paidOn, -28) ? paidOn : next;
  const { weeks, exact } = await weeksFor(admin, c, p.amount, p.currency);
  const { paidTill } = await applyManualPayment(admin, c, {
    amountMinor: p.amount, currency: p.currency, weeks, paidAt: new Date(p.created_at * 1000).toISOString(), coversFrom,
    note: `Razorpay ${p.method === "card" ? "card" : p.method?.toUpperCase() ?? ""} from ${who}`.slice(0, 300), razorpayPaymentId: p.id,
  });
  if (opts.notify) {
    for (const uid of await coachUserIds(admin)) {
      await notifyUser(admin, uid, "messages", {
        title: `${c.name}: ${money(p.amount, p.currency)} recorded`,
        body: `From ${who}. Paid till ${nice(paidTill)}${exact ? "" : ". Amount isn't a whole number of weeks: counted as 1 week, check it"}.`,
        url: "/coach/payments", tag: "payment",
      }, { once: `loose:${p.id}` });
    }
  }
  return c.id;
}

/** After payer contacts change: records earlier loose payments (last 60 days) that now match. */
export async function backfillLoosePayments(admin: Admin) {
  const since = new Date(Date.now() - 60 * DAY).toISOString();
  const { data } = await admin.from("billing_events").select("payload").eq("event", "payment.captured").gte("received_at", since);
  const found: string[] = [];
  for (const row of data ?? []) {
    const p = (row.payload as { payload?: { payment?: { entity?: Loose } } })?.payload?.payment?.entity;
    if (!p || p.status !== "captured" || !isLoosePayment(p)) continue;
    const id = await recordLoosePayment(admin, p, { notify: false });
    if (id) found.push(id);
  }
  return found.length;
}
