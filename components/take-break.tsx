"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { askForBreak, restartTraining, startBreak } from "@/app/actions/pause";
import { MAX_DAYS_YEAR, MAX_PAUSES, type Blocker } from "@/lib/pause";
import { niceDate } from "@/lib/dates";

// Me → Take a break. Explains every rule before the client pauses; while on a
// break it shows the last day to restart and the Restart training button.

type Props = {
  today: string;
  open: null | { byClient: boolean; startedOn: string; lastDay: string | null };
  allowance: { pausesLeft: number; daysLeft: number; maxDays: number };
  blocker: Blocker | null;
  blockerText: string | null;
  lastDay: string;
  nextFree: string | null;
  manual: boolean;
};

function addDays(date: string, n: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const daysTo = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000);
const day = (d: string) => niceDate(d, { weekday: true });

const btn = "rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50";
const input = "w-full rounded-lg border border-line bg-white px-3 py-2 text-ink";

export default function TakeBreak(p: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<"closed" | "pause" | "ask">("closed");
  const [agreed, setAgreed] = useState(false);
  const [reason, setReason] = useState("");
  const [restartOn, setRestartOn] = useState(addDays(p.today, 1));
  const [from, setFrom] = useState(p.today);
  const [to, setTo] = useState(addDays(p.today, 7));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function run(f: () => Promise<string>) {
    setBusy(true);
    setErr(null);
    try {
      setDone(await f());
      setMode("closed");
      router.refresh();
    } catch (e) {
      setErr((e as Error).message || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const shell = (children: React.ReactNode) => (
    <section id="break" className="scroll-mt-4 rounded-2xl border border-line bg-white p-4">
      {children}
      {done && <p className="mt-3 rounded-lg bg-navy-tint px-3 py-2 text-sm text-navy">{done}</p>}
      {err && <p className="mt-3 text-sm text-[#9A5419]">{err}</p>}
    </section>
  );

  // ---- On a break ---------------------------------------------------------
  if (p.open) {
    if (!p.open.byClient)
      return shell(
        <>
          <p className="font-semibold text-ink">Your coaching is paused</p>
          <p className="mt-1 text-sm text-ink/80">Chirag paused it on {day(p.open.startedOn)}. Message him in Chat when you&apos;re ready to start again.</p>
        </>
      );
    const last = p.open.lastDay!;
    const left = daysTo(p.today, last);
    const latest = last > p.today ? last : addDays(p.today, 1);
    return shell(
      <>
        <p className="font-semibold text-ink">You&apos;re on a break</p>
        <p className="mt-1 text-sm text-ink/80">
          Since {day(p.open.startedOn)}. Restart by <strong>{day(last)}</strong>
          {left > 0 ? ` (${left} day${left === 1 ? "" : "s"} left)` : " (today)"}, or your coaching ends and your subscription is cancelled.
        </p>
        <label className="mt-3 block text-sm text-ink">
          <span className="text-ink/80">My next week starts</span>
          <input type="date" value={restartOn} min={p.today} max={latest} onChange={(e) => setRestartOn(e.target.value)} className={`mt-1 ${input}`} />
        </label>
        <p className="mt-2 text-xs text-muted">Your weekly payment starts again when you restart. Chirag gets your next week ready for that day.</p>
        <button
          disabled={busy}
          onClick={() => run(async () => { const r = await restartTraining(restartOn); return `Welcome back! Your next week starts ${day(r.restartOn)}.`; })}
          className={`mt-3 ${btn}`}
        >
          {busy ? "Restarting…" : "Restart training"}
        </button>
      </>
    );
  }

  // ---- Asking Chirag (breaks used up, or not open yet) --------------------
  const askForm = (
    <div className="mt-3 flex flex-col gap-2 text-sm">
      <div className="grid grid-cols-2 gap-2">
        <label className="block"><span className="text-ink/80">From</span><input type="date" value={from} min={p.today} onChange={(e) => setFrom(e.target.value)} className={`mt-1 ${input}`} /></label>
        <label className="block"><span className="text-ink/80">To</span><input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={`mt-1 ${input}`} /></label>
      </div>
      <label className="block">
        <span className="text-ink/80">Why do you need the break?</span>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={`mt-1 ${input}`} />
      </label>
      <div className="flex gap-2">
        <button disabled={busy} onClick={() => run(async () => { await askForBreak({ from, to, reason }); setReason(""); return "Sent to Chirag in Chat. He'll get back to you there."; })} className={btn}>
          {busy ? "Sending…" : "Send to Chirag"}
        </button>
        <button onClick={() => setMode("closed")} className="px-3 text-muted">Cancel</button>
      </div>
    </div>
  );

  if (p.blocker) {
    const canAsk = p.blocker === "used" || p.blocker === "new";
    return shell(
      <>
        <p className="font-semibold text-ink">Take a break</p>
        <p className="mt-1 text-sm text-ink/80">
          {p.blockerText}
          {p.blocker === "used" && p.nextFree ? ` Your next one opens on ${day(p.nextFree)}.` : ""}
        </p>
        {canAsk && (mode === "ask" ? askForm : (
          <button onClick={() => { setMode("ask"); setDone(null); }} className="mt-2 text-sm font-semibold text-navy">Ask Chirag for a break →</button>
        ))}
      </>
    );
  }

  // ---- Can pause ----------------------------------------------------------
  const a = p.allowance;
  return shell(
    <>
      <div className="flex items-start justify-between gap-3">
        <span>
          <span className="block font-semibold text-ink">Take a break</span>
          <span className="block text-sm text-muted">
            {a.pausesLeft} of {MAX_PAUSES} breaks left · up to {a.maxDays} days
          </span>
        </span>
        {mode === "closed" && (
          <button onClick={() => { setMode("pause"); setDone(null); }} className="shrink-0 rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-navy">
            Pause
          </button>
        )}
      </div>
      {mode === "pause" && (
        <div className="mt-3 text-sm text-ink">
          <p className="font-semibold">Before you pause, here&apos;s how it works</p>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-ink/90">
            <li>Your break starts <strong>now</strong>. {p.manual ? "You don't need to send your weekly UPI payment while you're away." : "Your weekly payment pauses straight away. What's left of the week you've already paid for isn't refunded or carried over."}</li>
            <li>Restart training by <strong>{day(p.lastDay)}</strong> ({a.maxDays} days). You can come back sooner. Just tap Restart training here.</li>
            <li>
              <strong>If you haven&apos;t restarted by {day(p.lastDay)}, your coaching ends.</strong> It&apos;s marked complete and your subscription is cancelled. We&apos;ll remind you 7 days, 3 days and 1 day before.
            </li>
            <li>Calls booked up to {day(p.lastDay)} are cancelled.</li>
            <li>No new weekly plans or reminders while you&apos;re away. You can still open the app, look back at your weeks and chat with Chirag.</li>
            <li>You get {MAX_PAUSES} breaks in any 12 months, {MAX_DAYS_YEAR} days in total. Each break counts as one, even if you come back early. For anything more, ask Chirag.</li>
          </ul>
          <label className="mt-3 block">
            <span className="text-ink/80">What&apos;s the break for? (optional, goes to Chirag)</span>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className={`mt-1 ${input}`} />
          </label>
          <label className="mt-3 flex items-start gap-2">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1 h-4 w-4" />
            <span>I understand. If I haven&apos;t restarted by {day(p.lastDay)}, my coaching ends and my subscription is cancelled.</span>
          </label>
          <div className="mt-3 flex gap-2">
            <button
              disabled={busy || !agreed}
              onClick={() => run(async () => { const r = await startBreak({ agreed, reason }); return `You're on a break. Restart by ${day(r.lastDay)}.`; })}
              className={btn}
            >
              {busy ? "Pausing…" : "Start my break now"}
            </button>
            <button onClick={() => setMode("closed")} className="px-3 text-muted">Cancel</button>
          </div>
        </div>
      )}
    </>
  );
}
