"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { endClientCoaching } from "@/app/actions/pause";

/** End a client's coaching: cancels their subscription and calls, moves them to Past clients. */
export default function EndCoachingControl({ clientId, name, status, sub }: { clientId: string; name: string; status: string; sub: { status: string } | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (status !== "active" && status !== "paused") return null;
  const first = name.trim().split(/\s+/)[0];

  async function go() {
    setBusy(true);
    setErr(null);
    try {
      const r = await endClientCoaching(clientId);
      setMsg(`${first} is in Past clients.${r.cancelled ? ` Razorpay subscription cancelled.` : ""}${r.calls.length ? ` Cancelled: ${r.calls.join("; ")}.` : ""}${r.failed.length ? ` Razorpay wouldn't cancel ${r.failed.join("; ")}: cancel it in the Razorpay Dashboard.` : ""}`);
      setOpen(false);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="contents">
      <button onClick={() => { setOpen(!open); setErr(null); setMsg(null); }} className="text-xs font-medium text-[#9A5419]">End coaching</button>
      {msg && !open && <p className="basis-full text-sm text-ink">{msg}</p>}
      {open && (
        <div className="basis-full rounded-xl border border-line bg-paper p-3 text-sm text-ink">
          <p className="font-semibold">End {first}&apos;s coaching?</p>
          <ul className="mt-1 list-disc pl-5 text-ink/80">
            <li>{sub && sub.status !== "cancelled" && sub.status !== "completed" && sub.status !== "expired" ? "Their Razorpay subscription is cancelled now: no more charges." : "No live Razorpay subscription to cancel."}</li>
            <li>Their upcoming booked calls are cancelled, and any open break is closed.</li>
            <li>{first} moves to Past clients (Completed) and no longer counts towards the 40. History and chat stay.</li>
            <li>They can only be reactivated within 4 weeks if they were on a break; otherwise they go through onboarding again.</li>
          </ul>
          {err && <p className="mt-2 text-[#9A5419]">{err}</p>}
          <div className="mt-3 flex gap-2">
            <button onClick={go} disabled={busy} className="rounded-lg bg-[#9A5419] px-3 py-1.5 font-medium text-white disabled:opacity-50">{busy ? "Ending…" : "End coaching"}</button>
            <button onClick={() => setOpen(false)} className="px-3 py-1.5 text-muted">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
