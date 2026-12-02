"use client";

import { useState } from "react";
import { acceptTerms } from "@/app/actions/terms";

export default function AcceptTerms({ next, askDob }: { next: string; askDob: boolean }) {
  const [agreed, setAgreed] = useState(false);
  const [dob, setDob] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-5 flex flex-col gap-3">
      {askDob && (
        <label className="flex flex-col gap-1 rounded-2xl border border-line bg-white p-4 text-sm text-ink">
          <span className="font-medium">Your date of birth</span>
          <span className="text-xs text-muted">If you&apos;re under 18, a parent or guardian agrees too (that&apos;s the next step).</span>
          <input type="date" required value={dob} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDob(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-base" />
        </label>
      )}
      <label className="flex items-start gap-3 rounded-2xl bg-navy-tint p-4 text-[15px] text-ink">
        <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>I have read and agree to the Terms of Use, the Privacy Policy and the Refund and Returns Policy.</span>
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button
        disabled={!agreed || busy || (askDob && !dob)}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const r = await acceptTerms(askDob ? dob : undefined);
            // A full load, so every screen sees the new state
            window.location.replace(r.guardian ? `/terms/guardian?next=${encodeURIComponent(next)}` : next);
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
