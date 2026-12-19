"use server";

// Clients who pay Chirag by UPI themselves each week (no Razorpay
// subscription). Chirag records each payment; it moves their Paid Till on.

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createAdminClient, type Admin } from "@/lib/supabase/admin";
import { applyManualPayment, backfillLoosePayments, contactKey } from "@/lib/manual-pay";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);

async function coach(): Promise<Admin> {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "coach") throw new Error("Coach only.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Something isn't set up on the server.");
  return admin as Admin;
}

/** Switches a client between Razorpay and paying by UPI themselves. */
export async function setBillingMode(clientId: string, mode: "razorpay" | "manual") {
  const admin = await coach();
  const { error } = await admin
    .from("clients")
    .update({ billing_mode: mode, ...(mode === "manual" ? { subscription_status: "Manual UPI" } : {}) })
    .eq("id", clientId);
  if (error) throw new Error(error.message.includes("billing_mode") ? "Run migration 0034 first." : error.message);
  if (mode === "razorpay") {
    const { refreshClient } = await import("@/lib/billing");
    await refreshClient(admin, clientId);
  }
  revalidatePath("/", "layout");
}

/** Records a UPI payment: covers `weeks` weeks from `coversFrom` and moves Paid Till to the end. */
export async function recordManualPayment(input: { clientId: string; amount: string; weeks: number; paidOn: string; coversFrom: string; note: string }) {
  const admin = await coach();
  const weeks = Math.round(Number(input.weeks));
  const amount = Number(String(input.amount).replace(/[^\d.]/g, ""));
  if (!(weeks >= 1 && weeks <= 12)) throw new Error("Weeks should be between 1 and 12.");
  if (!(amount > 0)) throw new Error("Enter the amount they paid.");
  if (!DAY.test(input.paidOn) || !DAY.test(input.coversFrom)) throw new Error("Pick the dates.");
  const { data: c } = await admin.from("clients").select("id, name, currency, paid_till, timezone, billing_mode").eq("id", input.clientId).single();
  if (!c) throw new Error("Client not found.");
  if (c.billing_mode !== "manual") throw new Error("Mark them as paying by UPI first.");
  const { paidTill } = await applyManualPayment(admin, { id: c.id, name: c.name as string, currency: c.currency as string | null, paid_till: c.paid_till as string | null, timezone: c.timezone as string | null }, {
    amountMinor: Math.round(amount * 100), currency: (c.currency as string) || "INR", weeks, paidAt: `${input.paidOn}T12:00:00+05:30`,
    coversFrom: input.coversFrom, note: input.note.trim().slice(0, 300) || null,
  });
  revalidatePath("/", "layout");
  return { paidTill };
}

/** Removes a manual payment recorded by mistake; Paid Till steps back if it was the latest. */
export async function undoManualPayment(paymentId: string) {
  const admin = await coach();
  const { data: p } = await admin.from("payments").select("id, client_id, method, covers_from, covers_to").eq("id", paymentId).single();
  if (!p || p.method !== "upi_manual") throw new Error("Only payments you recorded by hand can be removed.");
  const { error } = await admin.from("payments").delete().eq("id", p.id);
  if (error) throw new Error(error.message);
  const { data: c } = await admin.from("clients").select("paid_till").eq("id", p.client_id).single();
  if (c?.paid_till && p.covers_to && c.paid_till === p.covers_to && p.covers_from) {
    await admin.from("clients").update({ paid_till: addDays(p.covers_from as string, -1) }).eq("id", p.client_id);
  }
  revalidatePath("/", "layout");
}

/** Other people who pay for this client (phones or emails); their Razorpay payments are recorded for the client. */
export async function setPayerContacts(clientId: string, raw: string) {
  const admin = await coach();
  const list = Array.from(new Set(raw.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean)));
  const bad = list.filter((x) => !contactKey(x));
  if (bad.length) throw new Error(`Not a phone number or email: ${bad.join(", ")}`);
  if (list.length > 5) throw new Error("Up to 5 payers.");
  const { error } = await admin.from("clients").update({ payer_contacts: list }).eq("id", clientId);
  if (error) throw new Error(error.message.includes("payer_contacts") ? "Run migration 0060 first." : error.message);
  // Payments that came in before the payer was added
  const found = await backfillLoosePayments(admin);
  revalidatePath("/", "layout");
  return { found };
}
