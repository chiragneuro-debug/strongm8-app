"use server";

// Payments: the client's Pay now / Approve new price / Subscribe buttons, and
// the coach's Razorpay tools. Everything runs on the server with the secret
// keys, after checking who's asking.

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createAdminClient, type Admin } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/program";
import { getSubscription, listSubscriptions, pauseSubscription, resumeSubscription, getCustomer, publicKeyId, razorpayConfigured, validCheckout, type RzSubscription } from "@/lib/razorpay";
import { mainSubscription, matchClient, saveSubscription, startSubscription, tidyClient, SUB_COLS, type SubRow } from "@/lib/billing";
import { fmtMoney } from "@/lib/money";
import { waitUntil } from "@vercel/functions";
import { cycleState, makeDraft, restartWeeks, reviewAndNotify } from "@/lib/cycle";

function adminOrThrow(): Admin {
  const admin = createAdminClient();
  if (!admin || !razorpayConfigured()) throw new Error("Payments aren't set up on the server yet. Please message Chirag in Chat.");
  return admin;
}

async function clientViewer() {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "client") throw new Error("Please sign in again.");
  return viewer;
}

async function coachViewer() {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "coach") throw new Error("Coach only.");
  return viewer;
}

const LABEL = { subscribe: "Weekly coaching", pay_now: "Pay for this week", new_price: "Approve your new weekly price" } as const;

/** Opens Razorpay Checkout for the signed-in client. */
export async function startCheckout(purpose: "subscribe" | "pay_now" | "new_price") {
  const viewer = await clientViewer();
  const admin = adminOrThrow();
  const { data: c } = await admin.from("clients").select("id, name, email, phone, currency, timezone").eq("id", viewer.client.id).single();
  const { subscriptionId, price } = await startSubscription(admin, { id: c!.id, currency: c!.currency, email: c!.email ?? viewer.email ?? null }, purpose, todayIn(c!.timezone));
  return {
    key: publicKeyId()!,
    subscriptionId,
    name: "StrongM8",
    description: `${LABEL[purpose]} · ${fmtMoney(price.amount_minor, price.currency)} a week`,
    prefill: { name: c!.name, email: c!.email ?? viewer.email ?? "", contact: c!.phone ?? "" },
  };
}

/** Called by Checkout on success: verify, then record straight away (the webhook follows). */
export async function confirmCheckout(r: { razorpay_payment_id: string; razorpay_subscription_id: string; razorpay_signature: string }) {
  const viewer = await clientViewer();
  const admin = adminOrThrow();
  if (!validCheckout(r.razorpay_payment_id, r.razorpay_subscription_id, r.razorpay_signature)) throw new Error("We couldn't confirm that payment. If money left your account, message Chirag.");
  const { data: mine } = await admin.from("subscriptions").select("id").eq("razorpay_subscription_id", r.razorpay_subscription_id).eq("client_id", viewer.client.id).maybeSingle();
  if (!mine) throw new Error("That payment isn't linked to your account. Please message Chirag.");
  const sub = await getSubscription(r.razorpay_subscription_id);
  await saveSubscription(admin, sub, viewer.client.id);
  const { data: c } = await admin.from("clients").select("currency").eq("id", viewer.client.id).single();
  await tidyClient(admin, viewer.client.id, c!.currency);
  // A plan on hold for payment carries on straight away once they've paid
  waitUntil(
    (async () => {
      const { data: me } = await admin.from("clients").select("id, name, timezone").eq("id", viewer.client.id).single();
      const st = me ? await cycleState(admin, me.id, me.timezone || "Asia/Kolkata") : null;
      if (st?.due) await makeDraft(admin, me!.id, me!.name, st.weekId, st.weekNumber);
    })().catch(() => {})
  );
  revalidatePath("/", "layout");
  return { status: sub.status };
}

// ---------------------------------------------------------------------------
// Coach
// ---------------------------------------------------------------------------
export type Unmatched = { id: string; email: string | null; status: string; method: string | null };

/** Pulls every subscription from Razorpay and links it to a client by email. */
export async function syncRazorpay() {
  await coachViewer();
  const admin = adminOrThrow();
  const subs = await listSubscriptions();
  const emails = new Map<string, string | null>();
  const unmatched: Unmatched[] = [];
  const touched = new Set<string>();
  let linked = 0;
  for (const s of subs) {
    if (s.status === "created" || s.status === "expired") continue;
    if (s.customer_id && !emails.has(s.customer_id)) emails.set(s.customer_id, (await getCustomer(s.customer_id)).email);
    const email = s.customer_id ? emails.get(s.customer_id) ?? null : null;
    const clientId = await matchClient(admin, s, email);
    if (!clientId) {
      if (["active", "authenticated", "pending", "halted"].includes(s.status)) unmatched.push({ id: s.id, email, status: s.status, method: s.payment_method });
      continue;
    }
    await saveSubscription(admin, s, clientId);
    touched.add(clientId);
    linked++;
  }
  revalidatePath("/coach/payments");
  return { linked, clients: touched.size, unmatched };
}

/** Links a Razorpay subscription the email match missed. */
export async function linkSubscription(razorpaySubscriptionId: string, clientId: string) {
  await coachViewer();
  const admin = adminOrThrow();
  const sub: RzSubscription = await getSubscription(razorpaySubscriptionId.trim());
  await saveSubscription(admin, sub, clientId);
  revalidatePath("/coach/payments");
}

/** A dated price change, one amount per currency (amounts in whole units, e.g. 1500). */
export async function addPrices(effectiveFrom: string, amounts: Record<string, string>) {
  await coachViewer();
  const admin = adminOrThrow();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom)) throw new Error("Pick a start date.");
  const rows = Object.entries(amounts)
    .filter(([, v]) => v.trim() !== "")
    .map(([currency, v]) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n <= 0) throw new Error(`${currency}: enter a weekly amount.`);
      // a changed amount needs a new Razorpay plan, made when first used
      return { currency, amount_minor: Math.round(n * 100), effective_from: effectiveFrom, razorpay_plan_id: null };
    });
  if (!rows.length) throw new Error("Enter at least one amount.");
  const { error } = await admin.from("price_book").upsert(rows, { onConflict: "currency,effective_from" });
  if (error) throw new Error(error.message);
  revalidatePath("/coach/payments");
}


// ---------------------------------------------------------------------------
// Coach: pause and resume a client's coaching (and their Razorpay subscription)
// ---------------------------------------------------------------------------
async function logCoachEvent(admin: Admin, event: string, payload: Record<string, unknown>) {
  await admin.from("billing_events").insert({ id: `${event}:${payload.client_id}:${Date.now()}`, event, payload }).then(() => {}, () => {});
}

function razorpayError(e: unknown, action: "pause" | "resume") {
  const m = (e as Error).message ?? String(e);
  if (/not enabled|feature/i.test(m)) {
    return new Error(`Razorpay hasn't switched on ${action === "pause" ? "pausing" : "resuming"} subscriptions for your account. Ask Razorpay support to enable subscription pause and resume, or do it in the Razorpay Dashboard. (${m})`);
  }
  return new Error(`Razorpay wouldn't ${action} it: ${m}`);
}

/**
 * Pauses coaching now: the Razorpay subscription stops charging (when it's
 * active) and the client moves to Paused, so the weekly cycle, reminders and
 * flags stop for them.
 */
export async function pauseCoaching(clientId: string) {
  const viewer = await coachViewer();
  const admin = adminOrThrow();
  const [{ data: c }, { data: subs }] = await Promise.all([
    admin.from("clients").select("id, status").eq("id", clientId).single(),
    admin.from("subscriptions").select(SUB_COLS).eq("client_id", clientId),
  ]);
  if (!c) throw new Error("Client not found.");
  if (c.status !== "active") throw new Error("Only active clients can be paused.");
  const rows = (subs ?? []) as SubRow[];
  const main = mainSubscription(rows);
  let razorpay: "paused" | "none" | "left" = "none";
  if (main?.razorpay_subscription_id && main.status === "active") {
    try {
      const sub = await pauseSubscription(main.razorpay_subscription_id);
      await saveSubscription(admin, sub, clientId);
    } catch (e) {
      throw razorpayError(e, "pause");
    }
    razorpay = "paused";
  } else if (main) {
    razorpay = "left";
  }
  const { error } = await admin.from("clients").update({ status: "paused" }).eq("id", clientId);
  if (error) throw new Error(error.message);
  // Recorded for history; coach pauses don't count towards the client's own breaks
  await admin.from("pauses").insert({ client_id: clientId, by_client: false, started_on: todayIn("Asia/Kolkata"), razorpay }).then(() => {}, () => {});
  // A new-price subscription waiting to start would still charge when it starts
  const waiting = rows.filter((s) => s.status === "authenticated" && s.id !== main?.id);
  await logCoachEvent(admin, "coach.paused", { client_id: clientId, by: viewer.userId, subscription: main?.razorpay_subscription_id ?? null, razorpay });
  revalidatePath("/coach", "layout");
  return {
    razorpay,
    subscriptionStatus: main?.status ?? null,
    waiting: waiting.map((s) => ({ id: s.razorpay_subscription_id, startsOn: s.start_at?.slice(0, 10) ?? null })),
  };
}

/**
 * Resumes coaching: the paused Razorpay subscription charges again and the
 * client is active. If the next week would start before `restartOn`, it moves
 * to start that day (drafted now when there isn't one yet).
 */
export async function resumeCoaching(clientId: string, restartOn: string) {
  const viewer = await coachViewer();
  const admin = adminOrThrow();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(restartOn)) throw new Error("Pick the day their next week starts.");
  const [{ data: c }, { data: subs }] = await Promise.all([
    admin.from("clients").select("id, name, status").eq("id", clientId).single(),
    admin.from("subscriptions").select(SUB_COLS).eq("client_id", clientId),
  ]);
  if (!c) throw new Error("Client not found.");
  if (c.status !== "paused") throw new Error("This client isn't paused.");
  const rows = (subs ?? []) as SubRow[];
  const paused = rows
    .filter((s) => s.status === "paused" && s.razorpay_subscription_id)
    .sort((a, b) => (b.start_at ?? b.created_at).localeCompare(a.start_at ?? a.created_at))[0];
  let razorpay: "resumed" | "none" = "none";
  if (paused) {
    try {
      const sub = await resumeSubscription(paused.razorpay_subscription_id!);
      await saveSubscription(admin, sub, clientId);
    } catch (e) {
      const err = razorpayError(e, "resume");
      if (paused.payment_method === "upi") err.message += " If they paused it themselves from their UPI app, only they can resume it there.";
      throw err;
    }
    razorpay = "resumed";
  }
  const weeks = await restartWeeks(admin, clientId, restartOn);
  const { error } = await admin.from("clients").update({ status: "active" }).eq("id", clientId);
  if (error) throw new Error(error.message);
  await admin.from("pauses").update({ ended_on: todayIn("Asia/Kolkata"), outcome: "coach_resumed", restart_on: restartOn }).eq("client_id", clientId).is("ended_on", null).then(() => {}, () => {});
  if (weeks.draft) {
    const d = weeks.draft;
    waitUntil(reviewAndNotify(admin, clientId, c.name, d.id, d.number).catch(() => {}));
  }
  await logCoachEvent(admin, "coach.resumed", { client_id: clientId, by: viewer.userId, subscription: paused?.razorpay_subscription_id ?? null, razorpay, restart_on: restartOn });
  revalidatePath("/coach", "layout");
  return { razorpay, moved: weeks.moved, draftId: weeks.draft?.id ?? null };
}
