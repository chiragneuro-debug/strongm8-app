"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { markFlagHandled } from "@/app/actions/flag-handled";

// One "Needs a push" row: tap through to the client, or mark it handled.
export default function PushRow({ clientId, name, signals }: { clientId: string; name: string; signals: string[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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

  return (
    <li className="flex items-center gap-2 pr-3">
      <Link href={`/coach/clients/${clientId}`} className="min-w-0 flex-1 px-4 py-3 active:bg-paper">
        <p className="font-semibold text-ink">{name}</p>
        <p className="text-sm text-muted">{signals.join(" · ")}</p>
        {error && <p className="text-sm text-red-700">{error}</p>}
      </Link>
      <button type="button" disabled={busy} onClick={handled} className="shrink-0 rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-ink disabled:opacity-40">
        {busy ? "Saving…" : "Handled"}
      </button>
    </li>
  );
}
