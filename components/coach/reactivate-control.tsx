"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { reactivateClient } from "@/app/actions/pause";

function tomorrowIST() {
  const d = new Date(Date.now() + 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
}

/** Restart a client whose coaching ended after a break (within 4 weeks of it). */
export default function ReactivateControl({ clientId, first }: { clientId: string; first: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [restartOn, setRestartOn] = useState(tomorrowIST());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setErr(null);
    try {
      const r = await reactivateClient(clientId, restartOn);
      setMsg(`${first} is active again.${r.drafted ? ` Their next week is drafted for ${restartOn}: review and publish it.` : r.moved ? ` Their next week now starts ${restartOn}.` : ""} They've been asked to subscribe again.`);
      setOpen(false);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (msg) return <p className="mt-2 text-sm text-navy">{msg}</p>;
  if (!open) return <button onClick={() => setOpen(true)} className="mt-2 rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-medium text-navy">Reactivate</button>;
  return (
    <div className="mt-2 flex flex-col gap-2">
      <label className="flex items-center gap-2">
        <span className="text-ink/80">Next week starts</span>
        <input type="date" value={restartOn} onChange={(e) => setRestartOn(e.target.value)} className="rounded-lg border border-line bg-white px-2 py-1" />
      </label>
      {err && <p className="text-[#9A5419]">{err}</p>}
      <div className="flex gap-2">
        <button onClick={go} disabled={busy} className="rounded-lg bg-navy px-3 py-1.5 font-medium text-white disabled:opacity-50">{busy ? "Reactivating…" : "Reactivate"}</button>
        <button onClick={() => setOpen(false)} className="px-3 py-1.5 text-muted">Cancel</button>
      </div>
    </div>
  );
}
