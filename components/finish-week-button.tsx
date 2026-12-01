"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { finishWeek } from "@/app/actions/cycle";

export default function FinishWeekButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        disabled={busy}
        onClick={async () => {
          if (!confirm("Finished with this week? Chirag will start on your next plan.")) return;
          setBusy(true);
          setError(null);
          try {
            await finishWeek();
            router.refresh();
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        }}
        className="rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
      >
        {busy ? "Sending…" : "I'm done with this week"}
      </button>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </>
  );
}
