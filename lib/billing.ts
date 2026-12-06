import "server-only";

// Billing rules, shared by the Razorpay webhook, the coach's sync, the cron
// job and the client's Pay / Approve buttons. Everything here runs with the
// service-role client; Razorpay is the source of truth.
//
// - Paid Till = the end of the last week Razorpay has charged for.
// - Prices are dated (price_book). A client moves to a new price at their first
//   renewal on or after its date:
//     card subscriptions  -> plan changed at cycle end, automatically;
//     UPI / eMandate      -> Razorpay can't change them, so the client approves
//                            a new subscription that starts at that renewal and
//                            the old one is cancelled once it's no longer needed.
// - Overdue = the latest renewal failed (pending / halted). "Pay now" starts a
//   fresh subscription at today's price; the failed one is cancelled once it pays.

import type { Admin } from "@/lib/supabase/admin";
import {
  cancelSubscription, changePlanAtCycleEnd, createPlan, createSubscription, getCustomer, getPlan, getSubscription,
  toDate, toIso, type RzSubscription,
} from "@/lib/razorpay";

export type SubRow = {
  id: string;
  client_id: string;
  razorpay_subscription_id: string | null;
  status: string;
  currency: string;
  amount_minor: number | null;
  payment_method: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  charge_at: string | null;
  start_at: string | null;
  replaces_subscription_id: string | null;
  purpose: string;
  price_update_scheduled_for: string | null;
  created_at: string;
};
export const SUB_COLS =
  "id, client_id, razorpay_subscription_id, status, currency, amount_minor, payment_method, current_period_start, current_period_end, charge_at, start_at, replaces_subscription_id, purpose, price_update_scheduled_for, created_at";

const LIVE = ["authenticated", "active", "pending", "halted"];
const DAY = 86400000;

export const isCard = (method: string | null) => method === "card";
export const isOverdue = (s: Pick<SubRow, "status">) => s.status === "pending" || s.status === "halted";

// ---------------------------------------------------------------------------
// Prices
// ---------------------------------------------------------------------------
export type Price = { id: string; currency: string; amount_minor: number; effective_from: string; razorpay_plan_id: string | null };

export async function prices(admin: Admin, currency: string) {
  const { data } = await admin.from("price_book").select("id, currency, amount_minor, effective_from, razorpay_plan_id").eq("currency", currency).order("effective_from");
  return (data ?? []) as Price[];
}

/**
 * New clients (the new way in, pathway v2) pay the 1 January 2027 prices
 * straight away; everyone already coaching keeps today's price until their
 * first renewal on or after 1 January (Chirag, 6 Dec 2026).
 */
export const NEW_PRICES_FROM = "2027-01-01";
export const priceDateFor = (today: string, newClient: boolean) => (newClient && today < NEW_PRICES_FROM ? NEW_PRICES_FROM : today);

/** The price in effect on a date (YYYY-MM-DD). */
export function priceOn(list: Price[], date: string) {
  return [...list].reverse().find((p) => p.effective_from <= date) ?? null;
}

/** A Razorpay plan for this price, created the first time it's needed. */
export async function planFor(admin: Admin, price: Price) {
  if (price.razorpay_plan_id) return price.razorpay_plan_id;
  const plan = await createPlan(price.currency, price.amount_minor, `from ${price.effective_from}`);
  await admin.from("price_book").update({ razorpay_plan_id: plan.id }).eq("id", price.id);
  return plan.id;
}

// ---------------------------------------------------------------------------
// Keeping our copy of a Razorpay subscription
// ---------------------------------------------------------------------------
const planAmounts = new Map<string, { amount: number; currency: string }>();
async function planAmount(planId: string) {
  if (!planAmounts.has(planId)) {
    const p = await getPlan(planId);
    planAmounts.set(planId, { amount: p.item.amount, currency: p.item.currency });
  }
  return planAmounts.get(planId)!;
}

/** Which client a Razorpay subscription belongs to: ours already, its notes, or the customer's email. */
export async function matchClient(admin: Admin, sub: RzSubscription, emailHint?: string | null) {
  const { data: known } = await admin.from("subscriptions").select("client_id").eq("razorpay_subscription_id", sub.id).maybeSingle();
  if (known) return known.client_id as string;
  const notes = Array.isArray(sub.notes) ? {} : sub.notes;
  if (notes.client_id) {
    const { data } = await admin.from("clients").select("id").eq("id", notes.client_id).maybeSingle();
    if (data) return data.id as string;
  }
  let email: string | null = emailHint ?? notes.email ?? null;
  if (!email && sub.customer_id) email = (await getCustomer(sub.customer_id)).email;
  if (!email) return null;
  const { data } = await admin.from("clients").select("id").ilike("email", email.trim()).maybeSingle();
  return (data?.id as string) ?? null;
}

/** Saves Razorpay's view of a subscription and updates the client's Paid Till. */
export async function saveSubscription(admin: Admin, sub: RzSubscription, clientId: string) {
  const plan = await planAmount(sub.plan_id);
  const notes = Array.isArray(sub.notes) ? {} : sub.notes;
  const row = {
    client_id: clientId,
    razorpay_subscription_id: sub.id,
    razorpay_customer_id: sub.customer_id,
    razorpay_plan_id: sub.plan_id,
    amount_minor: plan.amount,
    currency: plan.currency,
    status: sub.status,
    payment_method: sub.payment_method ?? null,
    current_period_start: toDate(sub.current_start),
    current_period_end: toDate(sub.current_end),
    charge_at: toIso(sub.charge_at),
    start_at: toIso(sub.start_at),
    ended_at: toIso(sub.ended_at),
    updated_at: new Date().toISOString(),
    ...(notes.purpose ? { purpose: notes.purpose } : {}),
  };
  const { data: existing } = await admin.from("subscriptions").select("id").eq("razorpay_subscription_id", sub.id).maybeSingle();
  if (existing) await admin.from("subscriptions").update(row).eq("id", existing.id);
  else await admin.from("subscriptions").insert(row);
  await refreshClient(admin, clientId);
  const { data } = await admin.from("subscriptions").select(SUB_COLS).eq("razorpay_subscription_id", sub.id).single();
  return data as SubRow;
}

/** The last day a subscription has been paid up to. */
function paidThrough(s: SubRow) {
  if (s.status === "active" || s.status === "cancelled" || s.status === "completed") return s.current_period_end;
  if (s.status === "pending" || s.status === "halted") return s.current_period_start; // the failed charge was for the week starting here
  return null;
}

/** Recomputes Paid Till and the subscription status shown on the client record. */
export async function refreshClient(admin: Admin, clientId: string) {
  const [{ data: subs }, { data: client }] = await Promise.all([
    admin.from("subscriptions").select(SUB_COLS).eq("client_id", clientId),
    admin.from("clients").select("paid_till, status, billing_mode").eq("id", clientId).single(),
  ]);
  const rows = (subs ?? []) as SubRow[];
  const through = rows.map(paidThrough).filter(Boolean).sort().pop() ?? null;
  const paidTill = [client?.paid_till as string | null, through].filter(Boolean).sort().pop() ?? null;
  const manual = client?.billing_mode === "manual";
  const main = manual ? null : mainSubscription(rows);
  const status = manual ? "Manual UPI" : !main ? null
    : main.status === "active" || main.status === "authenticated" ? "Active"
    : isOverdue(main) ? "Halted"
    : main.status === "paused" ? "Paused"
    : "Cancelled";
  // The client's currency follows the subscription they actually pay with
  // (e.g. a UK client paying £9 by card), so price changes use the right one.
  const currency = main && (main.status === "active" || main.status === "authenticated") && main.currency ? main.currency : null;
  // Subscribing at the end of onboarding makes them an active client
  const becomesActive = client?.status === "post_assessment" && !!main && (main.status === "active" || main.status === "authenticated");
  await admin
    .from("clients")
    .update({ paid_till: paidTill, ...(status ? { subscription_status: status } : {}), ...(currency ? { currency } : {}), ...(becomesActive ? { status: "active" } : {}) })
    .eq("id", clientId);
}

/**
 * The subscription that currently pays for coaching. An active one always
 * wins (an old failed mandate next to a working one isn't "overdue"); then a
 * failed one; then any other live one; else the newest.
 * "Newest" is when Razorpay started it, not when the app saved the row: a
 * sync saves every row within seconds, which made that order arbitrary
 * (2026-12-01: Somashekar and Yuktika showed Halted while paying weekly).
 */
export function mainSubscription(rows: SubRow[]) {
  const started = (s: SubRow) => s.start_at ?? s.current_period_start ?? s.created_at;
  const byNewest = [...rows].sort((a, b) => started(b).localeCompare(started(a)) || b.created_at.localeCompare(a.created_at));
  return (
    byNewest.find((s) => s.status === "active") ??
    byNewest.find(isOverdue) ??
    byNewest.find((s) => LIVE.includes(s.status)) ??
    byNewest.find((s) => s.status === "paused") ??
    byNewest[0] ??
    null
  );
}

// ---------------------------------------------------------------------------
// What each client needs to do / what the app should do next
// ---------------------------------------------------------------------------
export type BillingState = {
  main: SubRow | null;
  overdue: boolean;
  /** Their subscription ended (cancelled/completed) and nothing replaced it: ask them to subscribe again */
  lapsed: boolean;
  /** UPI client on an old price: needs to approve the new one */
  approval: null | { price: Price; startDate: string; done: boolean; replacement: SubRow | null };
  /** card client: price change booked for a renewal */
  scheduled: null | { price: Price; on: string };
  currentPrice: Price | null;
  /** Pays Chirag by UPI each week; he records the payments (no Razorpay prompts) */
  manual: boolean;
};

/** First renewal of a subscription on or after a date (renewals are weekly from charge_at). */
export function renewalOnOrAfter(chargeAt: string | null, date: string) {
  if (!chargeAt) return null;
  let t = new Date(chargeAt).getTime();
  const target = new Date(date + "T00:00:00+05:30").getTime();
  while (t < target) t += 7 * DAY;
  return t;
}

export async function billingState(admin: Admin, clientId: string, currency: string, today: string): Promise<BillingState> {
  const [{ data }, list, { data: onb }, { data: cl }] = await Promise.all([
    admin.from("subscriptions").select(SUB_COLS).eq("client_id", clientId),
    prices(admin, currency),
    admin.from("onboarding").select("pathway").eq("client_id", clientId).maybeSingle(),
    admin.from("clients").select("billing_mode").eq("id", clientId).maybeSingle(),
  ]);
  const rows = (data ?? []) as SubRow[];
  const currentPrice = priceOn(list, priceDateFor(today, onb?.pathway === "v2"));
  // Manual UPI: Razorpay's view (e.g. an old halted subscription) doesn't count
  if (cl?.billing_mode === "manual") return { main: null, overdue: false, lapsed: false, approval: null, scheduled: null, currentPrice, manual: true };
  const main = mainSubscription(rows);
  const ENDED = ["cancelled", "completed", "expired"];
  const lapsed = !rows.some((s) => LIVE.includes(s.status)) && !!main && ENDED.includes(main.status);
  const state: BillingState = { main, overdue: !!main && isOverdue(main), lapsed, approval: null, scheduled: null, currentPrice, manual: false };
  if (!main || main.status !== "active" || main.amount_minor == null) return state;

  // The next price above what they pay, that starts within 3 weeks or already has
  const next = list.find((p) => p.amount_minor > main.amount_minor! && p.effective_from <= addDays(today, 21) && p.currency === main.currency);
  if (!next) return state;
  if (isCard(main.payment_method)) {
    if (main.price_update_scheduled_for) state.scheduled = { price: next, on: main.price_update_scheduled_for };
    return state;
  }
  const replacement =
    rows
      .filter((s) => s.replaces_subscription_id === main.id && s.purpose === "new_price")
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  const startMs = renewalOnOrAfter(main.charge_at, next.effective_from);
  state.approval = {
    price: next,
    startDate: startMs ? toDate(startMs / 1000)! : next.effective_from,
    done: !!replacement && ["authenticated", "active"].includes(replacement.status),
    replacement,
  };
  return state;
}

function addDays(date: string, n: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Starting a subscription from the app (Razorpay Checkout opens with it)
// ---------------------------------------------------------------------------
export async function startSubscription(
  admin: Admin,
  client: { id: string; currency: string; email: string | null },
  purpose: "subscribe" | "pay_now" | "new_price",
  today: string
) {
  const state = await billingState(admin, client.id, client.currency, today);
  let price: Price | null;
  let startAt: number | undefined;
  let replaces: string | null = null;

  if (purpose === "new_price") {
    if (!state.approval || !state.main) throw new Error("There's no new price to approve.");
    if (state.approval.done) throw new Error("You've already approved the new price.");
    price = state.approval.price;
    const ms = renewalOnOrAfter(state.main.charge_at, price.effective_from);
    // Razorpay needs a start time in the future
    if (ms && ms > Date.now() + 60 * 60000) startAt = Math.floor(ms / 1000);
    replaces = state.main.id;
  } else {
    price = state.currentPrice;
    if (purpose === "pay_now" && state.main && isOverdue(state.main)) replaces = state.main.id;
  }
  if (!price) throw new Error(`No weekly price is set for ${client.currency}.`);

  // Reuse one the client opened but didn't finish, rather than piling up new ones
  const { data: open } = await admin
    .from("subscriptions")
    .select("razorpay_subscription_id, razorpay_plan_id, created_at")
    .eq("client_id", client.id)
    .eq("status", "created")
    .eq("purpose", purpose)
    .gt("created_at", new Date(Date.now() - DAY).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const planId = await planFor(admin, price);
  if (open?.razorpay_subscription_id && open.razorpay_plan_id === planId) {
    const sub = await getSubscription(open.razorpay_subscription_id);
    if (sub.status === "created") return { subscriptionId: sub.id, price };
  }

  const sub = await createSubscription({ planId, startAt, clientId: client.id, purpose, email: client.email });
  const row = await saveSubscription(admin, sub, client.id);
  await admin.from("subscriptions").update({ purpose, replaces_subscription_id: replaces }).eq("id", row.id);
  return { subscriptionId: sub.id, price };
}

// ---------------------------------------------------------------------------
// Housekeeping after Razorpay changes something (webhook) and every cron run
// ---------------------------------------------------------------------------
/**
 * - "pay now" replacement is paying: cancel the failed subscription now;
 * - "new price" replacement approved and the old one is on its last week:
 *   cancel the old one at the end of that week, so only the new one charges;
 * - card subscription whose next renewal falls on/after a higher price: book
 *   the plan change for that renewal.
 * Returns a short log of what it did.
 */
export async function tidyClient(admin: Admin, clientId: string, currency: string): Promise<string[]> {
  const done: string[] = [];
  const { data } = await admin.from("subscriptions").select(SUB_COLS).eq("client_id", clientId);
  const rows = (data ?? []) as SubRow[];

  for (const r of rows) {
    if (!r.replaces_subscription_id) continue;
    const old = rows.find((x) => x.id === r.replaces_subscription_id);
    if (!old?.razorpay_subscription_id || !LIVE.includes(old.status)) continue;
    if (r.purpose === "pay_now" && r.status === "active") {
      const sub = await cancelSubscription(old.razorpay_subscription_id, false);
      await saveSubscription(admin, sub, clientId);
      done.push(`cancelled failed subscription ${old.razorpay_subscription_id}`);
    }
    if (r.purpose === "new_price" && ["authenticated", "active"].includes(r.status) && r.start_at && old.status === "active" && old.current_period_end) {
      // old's current week ends when (or after) the new one starts: stop it renewing
      const oldEnds = new Date(old.charge_at ?? old.current_period_end + "T00:00:00+05:30").getTime();
      if (oldEnds >= new Date(r.start_at).getTime() - 60 * 60000) {
        const sub = await cancelSubscription(old.razorpay_subscription_id, true);
        await saveSubscription(admin, sub, clientId);
        done.push(`old subscription ${old.razorpay_subscription_id} ends at its cycle end`);
      }
    }
  }

  // Card price changes
  const list = await prices(admin, currency);
  for (const r of rows) {
    if (r.status !== "active" || !isCard(r.payment_method) || !r.razorpay_subscription_id || !r.charge_at || r.amount_minor == null) continue;
    const renewalDate = toDate(new Date(r.charge_at).getTime() / 1000)!;
    const price = priceOn(list, renewalDate);
    if (!price || price.amount_minor <= r.amount_minor || r.price_update_scheduled_for === renewalDate) continue;
    // Only within the week before that renewal, so it's the first renewal on/after the date
    if (new Date(r.charge_at).getTime() - Date.now() > 8 * DAY) continue;
    await changePlanAtCycleEnd(r.razorpay_subscription_id, await planFor(admin, price));
    await admin.from("subscriptions").update({ price_update_scheduled_for: renewalDate }).eq("id", r.id);
    done.push(`card price change booked for ${renewalDate}`);
  }
  return done;
}
