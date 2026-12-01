"use server";

// Payments: the client's Pay now / Approve new price / Subscribe buttons, and
// the coach's Razorpay tools. Everything runs on the server with the secret
// keys, after checking who's asking.

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createAdminClient, type Admin } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/program";
import { getSubscription, listSubscriptions, getCustomer, publicKeyId, razorpayConfigured, validCheckout, type RzSubscription } from "@/lib/razorpay";
import { matchClient, saveSubscription, startSubscription, tidyClient } from "@/lib/billing";
import { fmtMoney } from "@/lib/money";
import { waitUntil } from "@vercel/functions";
import { cycleState, makeDraft } from "@/lib/cycle";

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

