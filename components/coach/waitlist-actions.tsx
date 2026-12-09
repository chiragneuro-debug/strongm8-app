"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { approveLead, declineLead, extendInvite, markInviteSent, resendInvite, saveWaitlistSettings } from "@/app/actions/waitlist";

export function LeadActions({ id, mode, blocked, skipped = 0, free = 1, sent = false, running = false }: { id: string; mode: "new" | "approved"; blocked?: string | null; skipped?: number; free?: number; sent?: boolean; running?: boolean }) {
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
            <button
              disabled={busy || !!blocked}
              title={blocked ?? undefined}
              onClick={() =>
                confirm(
                  [
                    skipped ? `This skips ${skipped} ${skipped === 1 ? "person" : "people"} who joined earlier.` : null,
                    free <= 0 ? "All spots are taken right now." : null,
                    "Approve? WhatsApp opens with the invite for you to send. Come back and tap “I've sent it”: their 48 hours start then.",
                  ].filter(Boolean).join("\n\n")
                ) && run(() => approveLead(id))
              }
              className="rounded-lg bg-navy px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
            >
              Approve &amp; invite
            </button>
            <button disabled={busy} onClick={() => confirm("Decline this person? They stay on record.") && run(() => declineLead(id))} className="rounded-lg border border-line px-3 py-1.5 text-sm text-muted">
              Decline
            </button>
          </>
        ) : (
          <>
            {!sent && (
              <button disabled={busy} onClick={() => run(() => markInviteSent(id))} className="rounded-lg bg-navy px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
                I&apos;ve sent it: start the 48 hours
              </button>
            )}
            {running && (
              <button disabled={busy} onClick={() => confirm("Give them 24 more hours?") && run(() => extendInvite(id))} className="rounded-lg border border-line px-3 py-1.5 text-sm text-ink disabled:opacity-50">
                +24 hours
              </button>
            )}
            <button disabled={busy} onClick={() => run(() => resendInvite(id))} className="px-1 text-sm font-medium text-navy">
              {sent ? "Open WhatsApp again" : "Open WhatsApp"}
            </button>
          </>
        )}
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}

export function WaitlistSettings({ maxOpen, daysPerSpot }: { maxOpen: number; daysPerSpot: number | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(String(maxOpen));
  const [days, setDays] = useState(daysPerSpot ? String(daysPerSpot) : "");
  const [busy, setBusy] = useState(false);
  const field = "w-16 rounded-lg border border-line bg-white px-2 py-1 text-sm text-ink";
  return (
    <form
      className="flex flex-wrap items-end gap-3 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await saveWaitlistSettings(Number(open), days ? Number(days) : null);
          router.refresh();
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="text-muted">Invites open at once<br /><input className={field} inputMode="numeric" value={open} onChange={(e) => setOpen(e.target.value.replace(/\D/g, ""))} /></label>
      <label className="text-muted">Days per spot, for the wait estimate<br /><input className={field} inputMode="decimal" placeholder="auto" value={days} onChange={(e) => setDays(e.target.value.replace(/[^\d.]/g, ""))} /></label>
      <button disabled={busy} className="rounded-lg border border-line px-3 py-1.5 text-ink disabled:opacity-50">Save</button>
      <p className="basis-full text-xs text-muted">The estimate uses how often people actually paid the onboarding fee over the last 60 days. Until 3 have, it uses your “days per spot” number; with neither, none is shown.</p>
    </form>
  );
}
