"use server";

// Clients who pay Chirag by UPI themselves each week (no Razorpay
// subscription). Chirag records each payment; it moves their Paid Till on.

import { revalidatePath } from "next/cache";
import { waitUntil } from "@vercel/functions";
import { getViewer } from "@/lib/auth";
import { createAdminClient, type Admin } from "@/lib/supabase/admin";
import { cycleState, makeDraft } from "@/lib/cycle";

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
  const coversTo = addDays(input.coversFrom, weeks * 7 - 1);
  const { error } = await admin.from("payments").insert({
    client_id: c.id, amount_minor: Math.round(amount * 100), currency: c.currency || "INR", status: "captured", method: "upi_manual",
    purpose: "subscription", paid_at: `${input.paidOn}T12:00:00+05:30`, covers_from: input.coversFrom, covers_to: coversTo, note: input.note.trim().slice(0, 300) || null,
  });
  if (error) throw new Error(error.message);
  const paidTill = [c.paid_till as string | null, coversTo].filter(Boolean).sort().pop()!;
  await admin.from("clients").update({ paid_till: paidTill, subscription_status: "Manual UPI" }).eq("id", c.id);
  // A plan on hold for payment carries on straight away
  waitUntil(
    (async () => {
      const st = await cycleState(admin, c.id, (c.timezone as string) || "Asia/Kolkata");
      if (st?.due) await makeDraft(admin, c.id, c.name as string, st.weekId, st.weekNumber);
    })().catch(() => {})
  );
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
