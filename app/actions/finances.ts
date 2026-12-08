"use server";

// Finances page: expenses, and the state printed on a client's invoices.
// Invoices themselves are made by the database when a payment comes in.

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createAdminClient, type Admin } from "@/lib/supabase/admin";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

async function coach(): Promise<Admin> {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "coach") throw new Error("Coach only.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Something isn't set up on the server.");
  return admin as Admin;
}

const missingTable = (m: string) => (/invoices|expenses|billing_state|gst_split/.test(m) ? "Run migration 0037 first." : m);
const amount = (v: string) => Number(String(v ?? "").replace(/[^\d.]/g, "") || 0);

export type ExpenseInput = { spentOn: string; company: string; product: string; cost: string; cardFee: string; category: string };

function clean(e: ExpenseInput) {
  if (!DAY.test(e.spentOn)) throw new Error("Pick the date.");
  const product = e.product.trim();
  if (!product) throw new Error("Say what it was for.");
  const cost = amount(e.cost);
  if (!(cost > 0)) throw new Error("Enter the cost in rupees.");
  return {
    spent_on: e.spentOn,
    company: e.company.trim().slice(0, 120) || null,
    product: product.slice(0, 200),
    cost: Math.round(cost * 100) / 100,
    card_fee: Math.round(amount(e.cardFee) * 100) / 100,
    category: e.category.trim().slice(0, 60) || "Uncategorised",
  };
}

export async function saveExpense(id: string | null, input: ExpenseInput) {
  const admin = await coach();
  const row = clean(input);
  const { error } = id ? await admin.from("expenses").update(row).eq("id", id) : await admin.from("expenses").insert(row);
  if (error) throw new Error(missingTable(error.message));
  revalidatePath("/coach/finances");
}

export async function deleteExpense(id: string) {
  const admin = await coach();
  const { error } = await admin.from("expenses").delete().eq("id", id);
  if (error) throw new Error(missingTable(error.message));
  revalidatePath("/coach/finances");
}

/**
 * Sets the state (or country) on a client's invoices. Their invoices that had
 * none get it now, with GST split again (Karnataka: CGST + SGST, else IGST).
 */
export async function setBillingState(clientId: string, state: string) {
  const admin = await coach();
  const s = state.trim().slice(0, 80);
  if (!s) throw new Error("Pick a state.");
  const { error } = await admin.from("clients").update({ billing_state: s }).eq("id", clientId);
  if (error) throw new Error(missingTable(error.message));
  const { data: invs } = await admin.from("invoices").select("id, total, currency").eq("client_id", clientId).is("client_state", null);
  for (const i of invs ?? []) {
    const { data: g } = await admin.rpc("gst_split", { p_total: i.total, p_currency: i.currency, p_state: s }).single();
    const split = (g ?? {}) as { taxable?: number | null; cgst?: number | null; sgst?: number | null; igst?: number | null };
    await admin
      .from("invoices")
      .update({ client_state: s, taxable: split.taxable ?? null, cgst: split.cgst ?? null, sgst: split.sgst ?? null, igst: split.igst ?? null })
      .eq("id", i.id);
  }
  revalidatePath("/coach/finances");
}
