"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { markFlagHandled } from "@/app/actions/flag-handled";
import { sendMessage } from "@/app/actions/chat";
import { waLink } from "@/lib/wa";

/** For clients flagged for not logging: a draft check-in message, sent in the app (if their notifications are on) or on WhatsApp. */
export type NudgeInfo = { draft: string; inApp: boolean; wa: string | null };

// One "Needs a push" row: tap through to the client, message them, or mark it handled.
export default function PushRow({ clientId, name, signals, nudge }: { clientId: string; name: string; signals: string[]; nudge?: NudgeInfo }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(nudge?.draft ?? "");
  const [sent, setSent] = useState(false);
  const [, startTransition] = useTransition();

  async function handled() {
    setBusy(true);
    setError(null);
    try {
      await markFlagHandled(clientId, signals.length);
      startTransition(() => router.refresh());
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function sendInApp() {
    setBusy(true);
    setError(null);
    try {
      await sendMessage({ clientId, body: text });
      setSent(true);
      setOpen(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li>
      <div className="flex items-center gap-2 pr-3">
        <Link href={`/coach/clients/${clientId}`} className="min-w-0 flex-1 px-4 py-3 active:bg-paper">
          <p className="font-semibold text-ink">{name}</p>
          <p className="text-sm text-muted">{signals.join(" · ")}</p>
        </Link>
        {nudge && !open && (
          <button type="button" onClick={() => setOpen(true)} className="shrink-0 rounded-lg bg-navy px-3 py-1.5 text-sm font-medium text-white">
            {sent ? "Sent ✓" : "Message"}
          </button>
        )}
        <button type="button" disabled={busy} onClick={handled} className="shrink-0 rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-ink disabled:opacity-40">
          Handled
        </button>
      </div>
      {nudge && open && (
        <div className="flex flex-col gap-2 px-4 pb-3">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className="w-full rounded-lg border border-line p-2 text-sm text-ink" />
          <div className="flex flex-wrap items-center gap-2">
            {nudge.inApp ? (
              <button type="button" disabled={busy || !text.trim()} onClick={sendInApp} className="rounded-lg bg-navy px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40">
                {busy ? "Sending…" : "Send in the app"}
              </button>
            ) : nudge.wa ? (
              <a href={waLink(nudge.wa, text)} target="_blank" rel="noreferrer" onClick={() => { setSent(true); setOpen(false); }} className="rounded-lg bg-[#1E7A4A] px-3 py-1.5 text-sm font-medium text-white">
                💬 Open WhatsApp
              </a>
            ) : (
              <p className="text-sm text-muted">No notifications or phone number on file for them.</p>
            )}
            <button type="button" onClick={() => setOpen(false)} className="text-sm text-muted">Cancel</button>
            <span className="text-xs text-muted">{nudge.inApp ? "Their notifications are on, so this goes in the app chat." : "Their notifications are off, so this goes on WhatsApp."}</span>
          </div>
        </div>
      )}
      {error && <p className="px-4 pb-2 text-sm text-red-700">{error}</p>}
    </li>
  );
}
