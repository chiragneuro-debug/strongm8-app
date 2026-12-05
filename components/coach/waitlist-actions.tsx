"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { approveLead, declineLead, resendInvite } from "@/app/actions/waitlist";

export function LeadActions({ id, mode }: { id: string; mode: "new" | "approved" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => Promise<{ whatsapp?: string } | void>) {
    setBusy(true);
    setError(null);
    try {
      const r = await fn();
      if (r && r.whatsapp) window.open(r.whatsapp, "_blank");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex shrink-0 flex-col items-start gap-1 md:items-end">
      <div className="flex gap-2">
        {mode === "new" ? (
          <>
            <button disabled={busy} onClick={() => confirm("Approve? They're emailed the invite (once email is set up) and WhatsApp opens with it for you to send.") && run(() => approveLead(id))} className="rounded-lg bg-navy px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
              Approve &amp; invite
            </button>
            <button disabled={busy} onClick={() => confirm("Decline this person? They stay on record.") && run(() => declineLead(id))} className="rounded-lg border border-line px-3 py-1.5 text-sm text-muted">
              Decline
            </button>
          </>
        ) : (
          <button disabled={busy} onClick={() => run(() => resendInvite(id))} className="text-sm font-medium text-navy">
            Send the WhatsApp invite again
          </button>
        )}
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
