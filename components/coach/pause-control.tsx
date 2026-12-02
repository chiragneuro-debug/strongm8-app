"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { pauseCoaching, resumeCoaching } from "@/app/actions/billing";

type Sub = { status: string; method: string | null } | null;

const METHOD: Record<string, string> = { upi: "UPI Autopay", card: "card", emandate: "bank mandate", nach: "bank mandate" };

function todayIST() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

/**
 * Pause / resume coaching for one client, with their Razorpay subscription.
 * Asks before doing anything; `compact` is the small version for lists.
 */
export default function PauseControl({ clientId, name, status, sub, compact }: { clientId: string; name: string; status: string; sub: Sub; compact?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [restartOn, setRestartOn] = useState(todayIST());
  if (status !== "active" && status !== "paused") return null;
  const pausing = status === "active";
  const first = name.trim().split(/\s+/)[0];
  const method = sub?.method ? METHOD[sub.method] ?? sub.method : null;

  async function go() {
    setBusy(true);
    setErr(null);
    try {
      if (pausing) {
        const r = await pauseCoaching(clientId);
        const parts = [
          r.razorpay === "paused" ? "Paused in Razorpay: no more weekly charges until you resume." : r.razorpay === "left" ? `Their Razorpay subscription is ${r.subscriptionStatus}, so it was left as it is.` : "No Razorpay subscription is linked.",
          ...r.waiting.map((w) => `A new-price subscription (${w.id}) is still set to start${w.startsOn ? ` on ${w.startsOn}` : ""}: cancel it in Razorpay if they shouldn't be charged then.`),
        ];
        setMsg(`${first} is paused. ${parts.join(" ")}`);
      } else {
        const r = await resumeCoaching(clientId, restartOn);
        setMsg(
          `${first} is active again.${r.razorpay === "resumed" ? " Razorpay is charging weekly again." : ""}${r.draftId ? " Their next week is drafted, starting " + restartOn + ": review and publish it." : r.moved ? ` Their next week${r.moved > 1 ? "s" : ""} now start${r.moved > 1 ? "" : "s"} ${restartOn}.` : ""}`
        );
      }
      setOpen(false);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const trigger = (
    <button
      onClick={() => { setOpen(!open); setErr(null); setMsg(null); }}
      className={compact ? "text-xs font-medium text-navy" : "rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-navy"}
    >
      {pausing ? "Pause" : "Resume"}{compact ? "" : " coaching"}
    </button>
  );

  return (
    <div className={compact ? "contents" : "flex flex-col items-start gap-2"}>
      {trigger}
      {msg && !open && <p className={`text-sm text-ink ${compact ? "basis-full" : ""}`}>{msg}</p>}
      {open && (
        <div className={`rounded-xl border border-line bg-paper p-3 text-sm text-ink ${compact ? "basis-full" : "w-full max-w-lg"}`}>
          {pausing ? (
            <>
              <p className="font-semibold">Pause {first}&apos;s coaching now?</p>
              <ul className="mt-1 list-disc pl-5 text-ink/80">
                {sub?.status === "active" ? (
                  <li>Their Razorpay subscription{method ? ` (${method})` : ""} is paused straight away, so the weekly charge stops.</li>
                ) : sub ? (
                  <li>Their Razorpay subscription is {sub.status}, so only {first} is paused; Razorpay is left as it is.</li>
                ) : (
                  <li>No Razorpay subscription is linked, so only {first} is paused.</li>
                )}
                <li>No weekly plan cycle, reminders or flags while paused. Their spot no longer counts towards the 40.</li>
                <li>They can still open the app, see their history and chat with you.</li>
              </ul>
            </>
          ) : (
            <>
              <p className="font-semibold">Resume {first}&apos;s coaching?</p>
              <ul className="mt-1 list-disc pl-5 text-ink/80">
                {sub?.status === "paused" ? (
                  <li>Their Razorpay subscription{method ? ` (${method})` : ""} starts charging weekly again.</li>
                ) : (
                  <li>No paused Razorpay subscription, so only {first} is made active.</li>
                )}
                <li>If their next week would start before the day below, it moves to that day (drafted now if there isn&apos;t one).</li>
              </ul>
              <label className="mt-2 flex items-center gap-2">
                <span className="text-ink/80">Next week starts</span>
                <input type="date" value={restartOn} onChange={(e) => setRestartOn(e.target.value)} className="rounded-lg border border-line bg-white px-2 py-1" />
              </label>
            </>
          )}
          {err && <p className="mt-2 text-[#9A5419]">{err}</p>}
          <div className="mt-3 flex gap-2">
            <button onClick={go} disabled={busy} className="rounded-lg bg-navy px-3 py-1.5 font-medium text-white disabled:opacity-50">
              {busy ? (pausing ? "Pausing…" : "Resuming…") : pausing ? "Pause now" : "Resume"}
            </button>
            <button onClick={() => setOpen(false)} className="px-3 py-1.5 text-muted">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
