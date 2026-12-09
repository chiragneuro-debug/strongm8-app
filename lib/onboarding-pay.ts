import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import type { RzPayment } from "@/lib/razorpay";
import { advance } from "@/lib/onboarding";

/** Records a captured onboarding-fee payment (from Checkout or the webhook; safe to call twice). */
export async function recordOnboardingFee(admin: Admin, clientId: string, p: Pick<RzPayment, "id" | "amount" | "currency" | "method" | "created_at"> & { order_id?: string | null }) {
  const now = new Date().toISOString();
  await admin.from("payments").upsert(
    {
      client_id: clientId, razorpay_payment_id: p.id, razorpay_order_id: p.order_id ?? null, amount_minor: p.amount, currency: p.currency,
      status: "captured", method: p.method, purpose: "onboarding", paid_at: new Date(p.created_at * 1000).toISOString(),
    },
    { onConflict: "razorpay_payment_id" }
  );
  await admin.from("onboarding").upsert(
    { client_id: clientId, fee_paid_at: now, fee_amount_minor: p.amount, fee_currency: p.currency, fee_payment_id: p.id, updated_at: now },
    { onConflict: "client_id" }
  );
  // A waitlist invite is taken up once the fee is paid: this closes the 48-hour window
  await admin.from("waitlist_leads").update({ signed_up_at: now }).eq("client_id", clientId).eq("status", "approved").is("signed_up_at", null);
  await advance(admin, clientId);
}
