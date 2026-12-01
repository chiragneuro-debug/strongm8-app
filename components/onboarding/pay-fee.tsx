"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { confirmOnboardingPayment, setCurrency, startOnboardingPayment } from "@/app/actions/onboarding";
import { loadCheckout } from "@/components/billing/checkout-button";

type OrderResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
const CURRENCIES = ["INR", "USD", "CAD", "GBP", "EUR", "HKD"];

/** Onboarding fee: pick a currency, pay through Razorpay Checkout. */
export default function PayFee({ amountLabel, currency }: { amountLabel: string; currency: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function pay() {
    setBusy(true);
    setMsg(null);
    try {
      const [o] = await Promise.all([startOnboardingPayment(), loadCheckout()]);
      const rzp = new window.Razorpay!({
        key: o.key, order_id: o.orderId, amount: o.amount, currency: o.currency, name: o.name, description: o.description, prefill: o.prefill,
        theme: { color: "#2B4C7E" },
        handler: async (r: unknown) => {
          try {
            await confirmOnboardingPayment(r as OrderResponse);
            setMsg("Paid ✓ Thank you!");
            router.refresh();
          } catch (e) {
            setMsg((e as Error).message);
          } finally {
            setBusy(false);
          }
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      rzp.on("payment.failed", (r) => setMsg(r.error?.description ?? "The payment didn't go through. Please try again."));
      rzp.open();
    } catch (e) {
      setMsg((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={pay} disabled={busy} className="rounded-xl bg-navy px-5 py-3 text-base font-semibold text-white disabled:opacity-60">
          {busy ? "Opening…" : `Pay ${amountLabel}`}
        </button>
        <label className="flex items-center gap-1.5 text-sm text-muted">
          Currency
          <select
            className="rounded-lg border border-line bg-white px-2 py-1.5 text-sm text-ink"
            value={currency}
            disabled={busy}
            onChange={async (e) => {
              setBusy(true);
              try {
                await setCurrency(e.target.value);
                router.refresh();
              } catch (err) {
                setMsg((err as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
      </div>
      <p className="mt-2 text-xs text-muted">Secure payment by Razorpay: UPI, card or netbanking. Weekly coaching is set up separately, once your plan is ready.</p>
      {msg && <p className="mt-2 text-sm text-ink">{msg}</p>}
    </div>
  );
}
