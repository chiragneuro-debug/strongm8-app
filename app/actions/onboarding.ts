"use server";

// The client's side of onboarding: pay the fee, the registration form.

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createAdminClient, type Admin } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/program";
import { createOrder, getPayment, publicKeyId, razorpayConfigured, validOrderCheckout } from "@/lib/razorpay";
import { advance, feeQuote, getOnboarding } from "@/lib/onboarding";
import { recordOnboardingFee } from "@/lib/onboarding-pay";
import { fmtMoney } from "@/lib/money";
import { coachUserIds, notifyUser } from "@/lib/notify";
import type { ParqAnswers } from "@/app/actions/assessments";

const CURRENCIES = ["INR", "USD", "CAD", "GBP", "EUR", "HKD"];

async function me() {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "client") throw new Error("Please sign in again.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Something isn't set up on the server. Please message Chirag.");
  return { viewer, admin: admin as Admin };
}

export async function setCurrency(currency: string) {
  const { viewer, admin } = await me();
  if (!CURRENCIES.includes(currency)) throw new Error("Pick a currency.");
  const o = await getOnboarding(admin, viewer.client.id);
  if (o.fee_paid_at) throw new Error("Your currency is already set.");
  await admin.from("clients").update({ currency }).eq("id", viewer.client.id);
  revalidatePath("/start");
}

/** Opens Razorpay Checkout for the onboarding fee. */
export async function startOnboardingPayment() {
  const { viewer, admin } = await me();
  if (!razorpayConfigured()) throw new Error("Payments aren't set up yet. Please message Chirag.");
  const o = await getOnboarding(admin, viewer.client.id);
  if (o.fee_paid_at) throw new Error("You've already paid the onboarding fee.");
  const { data: c } = await admin.from("clients").select("id, name, email, phone, currency, timezone").eq("id", viewer.client.id).single();
  const q = await feeQuote(admin, (c!.currency as string) || "INR", todayIn(c!.timezone as string));
  const order = await createOrder({ amountMinor: q.amountMinor, currency: q.currency, receipt: `onb-${c!.id}`, notes: { client_id: c!.id as string, purpose: "onboarding", email: (c!.email as string) ?? "" } });
  return {
    key: publicKeyId()!,
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    name: "StrongM8",
    description: `Onboarding fee · ${fmtMoney(q.amountMinor, q.currency)}`,
    prefill: { name: c!.name as string, email: (c!.email as string) ?? viewer.email ?? "", contact: (c!.phone as string) ?? "" },
  };
}

export async function confirmOnboardingPayment(r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) {
  const { viewer, admin } = await me();
  if (!validOrderCheckout(r.razorpay_order_id, r.razorpay_payment_id, r.razorpay_signature)) throw new Error("We couldn't confirm that payment. If money left your account, message Chirag.");
  const p = await getPayment(r.razorpay_payment_id);
  if (p.order_id !== r.razorpay_order_id) throw new Error("That payment doesn't match. Please message Chirag.");
  const notes = Array.isArray(p.notes) ? {} : (p.notes ?? {});
  if (notes.client_id && notes.client_id !== viewer.client.id) throw new Error("That payment isn't linked to your account. Please message Chirag.");
  await recordOnboardingFee(admin, viewer.client.id, p);
  revalidatePath("/start");
  return { ok: true };
}

export type Registration = Record<string, string>;
const REQUIRED: [string, string][] = [
  ["name", "your full name"], ["age", "your age"], ["work", "your work or study"], ["sleep", "your sleep"],
  ["goals", "what you'd like to achieve"], ["training_years", "how long you've been training"], ["days", "when you can train"], ["train_where", "where you'll train"],
  ["email", "your email"], ["phone", "your phone number"],
];

/**
 * "About you": registration and the health questionnaire in one. Medical
 * conditions and injuries are kept under the registration's old keys too, so
 * the coach's Onboarding tab and intake notes read them the same way.
 */
export async function submitAboutYou(input: { answers: Registration; parq: ParqAnswers }) {
  const { viewer, admin } = await me();
  const a: Registration = {};
  for (const [k, v] of Object.entries(input.answers)) a[k] = String(v ?? "").trim().slice(0, 2000);
  for (const [k, label] of REQUIRED) if (!a[k]) throw new Error(`Please add ${label}.`);
  const p = input.parq;
  if (!p?.declaration) throw new Error("Please tick the declaration at the end.");
  if (Object.keys(p.main ?? {}).length < 6) throw new Error("Please answer every health question (yes or no).");
  const o = await getOnboarding(admin, viewer.client.id);
  if (!o.fee_paid_at) throw new Error("Please pay the onboarding fee first.");

  const note = (k: string) => (p.main[k]?.yes ? p.main[k].note?.trim() || "Yes" : "");
  a.medical = [note("heart_bp") && "Heart condition or high blood pressure", note("chronic"), note("medication") && `Medication: ${note("medication")}`].filter(Boolean).join("; ");
  a.injuries = [note("bone_joint"), a.health_other].filter(Boolean).join("; ");

  const now = new Date().toISOString();
  const flagged = Object.values(p.main).some((x) => x.yes);
  await admin
    .from("onboarding")
    .update({ registration: a, registration_at: o.registration_at ?? now, parq: p, parq_at: now, parq_flagged: flagged, parq_cleared_at: null, updated_at: now })
    .eq("client_id", viewer.client.id);
  await admin.from("clients").update({ name: a.name || undefined, phone: a.phone, profession: a.work.slice(0, 200) }).eq("id", viewer.client.id);
  if (flagged) {
    for (const uid of await coachUserIds(admin)) {
      await notifyUser(admin, uid, "messages", {
        title: `${viewer.client.name}: health answers need a look`,
        body: "They answered yes to a health question. Their fitness tests open once you've cleared it.",
        url: `/coach/clients/${viewer.client.id}?tab=onboarding`,
        tag: `onb-${viewer.client.id}`,
      }).catch(() => {});
    }
  }
  await advance(admin, viewer.client.id);
  revalidatePath("/start");
  return { ok: true };
}
