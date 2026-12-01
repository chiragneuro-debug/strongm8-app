"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { confirmCheckout, startCheckout } from "@/app/actions/billing";

type RazorpayResponse = { razorpay_payment_id: string; razorpay_subscription_id: string; razorpay_signature: string };
type RazorpayInstance = { open: () => void; on: (event: string, cb: (r: { error?: { description?: string } }) => void) => void };
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

export function loadCheckout() {
  return new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Couldn't open the payment screen. Check your connection and try again."));
    document.body.appendChild(s);
  });
}

// Opens Razorpay Checkout for a subscription the server prepares.
export default function CheckoutButton({
  purpose,
  label,
  className = "rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white",
}: {
  purpose: "subscribe" | "pay_now" | "new_price";
  label: string;
  className?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setMsg(null);
    try {
      const [opts] = await Promise.all([startCheckout(purpose), loadCheckout()]);
      const rzp = new window.Razorpay!({
        key: opts.key,
        subscription_id: opts.subscriptionId,
        name: opts.name,
        description: opts.description,
        prefill: opts.prefill,
        theme: { color: "#2B4C7E" },
        handler: async (r: RazorpayResponse) => {
          try {
            await confirmCheckout(r);
            setMsg("Done ✓ Thank you!");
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
      <button onClick={go} disabled={busy} className={`${className} disabled:opacity-60`}>
        {busy ? "Opening…" : label}
      </button>
      {msg && <p className="mt-2 text-sm text-ink">{msg}</p>}
    </div>
  );
}
