"use client";

import { useState } from "react";
import { announceWhatsNew } from "@/app/actions/whats-new";

export default function AnnounceWhatsNew({ count }: { count: number }) {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<string | null>(null);
  return (
    <div className="mt-3">
      <button
        disabled={busy}
        onClick={async () => {
          if (!confirm(`Send "New in the StrongM8 app" to ${count} client${count === 1 ? "" : "s"} on the app?`)) return;
          setBusy(true);
          try {
            const r = await announceWhatsNew();
            setRes(
              `Notified ${r.notified} of ${r.clients}.` +
                (r.notReached.length ? ` Not reached (notifications off, no phone set up, or already told): ${r.notReached.join(", ")}. They'll still see the card on Today.` : "")
            );
          } catch (e) {
            setRes((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
        className="rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Sending…" : `Tell ${count} client${count === 1 ? "" : "s"}`}
      </button>
      {res && <p className="mt-2 text-sm text-ink">{res}</p>}
    </div>
  );
}
