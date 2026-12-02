"use client";

import { useState } from "react";
import { acceptTerms } from "@/app/actions/terms";

export default function AcceptTerms({ next }: { next: string }) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-5 flex flex-col gap-3">
      <label className="flex items-start gap-3 rounded-2xl bg-navy-tint p-4 text-[15px] text-ink">
        <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>I have read and agree to the Terms of Use, the Privacy Policy and the Refund and Returns Policy.</span>
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button
        disabled={!agreed || busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await acceptTerms();
            // A full load, so every screen sees the new state
            window.location.replace(next);
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
        className="rounded-xl bg-navy py-3 text-base font-semibold text-white disabled:opacity-40"
      >
        {busy ? "Saving…" : "Agree and continue"}
      </button>
    </div>
  );
}
