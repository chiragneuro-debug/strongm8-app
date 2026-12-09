"use client";

import { useState } from "react";
import { joinWaitlist } from "@/app/actions/waitlist";
import AutoTextarea from "@/components/auto-textarea";

const input = "mt-1 w-full rounded-xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-navy";
const label = "block text-sm font-medium text-ink";

export default function JoinForm() {
  const [f, setF] = useState<Record<string, string>>({ name: "", email: "", phone: "", age: "", profession: "", city: "", goals: "", website: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<null | { ok?: boolean; again?: boolean; id?: string; position?: number; estimate?: string | null }>(null);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  if (done)
    return (
      <div className="rounded-2xl border border-done/40 bg-done-tint p-5">
        <p className="font-semibold text-ink">You&apos;re on the waitlist ✓</p>
        {done.position && (
          <>
            <p className="mt-3 text-3xl font-bold text-ink">#{done.position}</p>
            <p className="text-sm text-ink/80">your place in the queue</p>
            {done.estimate && (
              <p className="mt-2 text-sm text-ink/80">
                Rough wait: <b>{done.estimate}</b>. It&apos;s an estimate, not a promise: places open as clients finish or move on.
              </p>
            )}
          </>
        )}
        <p className="mt-3 text-sm text-ink/80">
          {done.again ? "I've updated your details; your place in the queue hasn't changed." : "Thanks! I'll message you on WhatsApp when it's your turn."} You&apos;ll then have 48 hours to
          sign in to the app and pay the onboarding fee. After that the place goes to the next person, and you&apos;d need to join the waitlist again.
        </p>
        {done.id && (
          <p className="mt-3 text-sm">
            <a className="font-medium text-navy underline underline-offset-2" href={`/join/place/${done.id}`}>Check my place any time</a>
            <span className="text-muted"> (we&apos;ve also emailed you this link)</span>
          </p>
        )}
      </div>
    );

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          setDone(await joinWaitlist(f));
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className={label}>Full name<input className={input} required value={f.name} onChange={set("name")} autoComplete="name" /></label>
      <label className={label}>Email<input className={input} required type="email" inputMode="email" value={f.email} onChange={set("email")} autoComplete="email" />
        <span className="mt-1 block text-xs font-normal text-muted">You&apos;ll sign in to the app with this email, so use the one you check.</span>
      </label>
      <label className={label}>WhatsApp number, with country code<input className={input} required type="tel" inputMode="tel" placeholder="+91 98765 43210" value={f.phone} onChange={set("phone")} autoComplete="tel" /></label>
      <div className="grid grid-cols-[6rem_1fr] gap-3">
        <label className={label}>Age<input className={input} required inputMode="numeric" value={f.age} onChange={set("age")} /></label>
        <label className={label}>City<input className={input} value={f.city} onChange={set("city")} autoComplete="address-level2" /></label>
      </div>
      <label className={label}>Profession<input className={input} value={f.profession} onChange={set("profession")} /></label>
      <label className={label}>What would you like to achieve? <span className="font-normal text-muted">(optional)</span>
        <AutoTextarea className={input} rows={3} value={f.goals} onChange={set("goals")} />
      </label>
      {/* hidden from people; bots fill it in */}
      <input tabIndex={-1} autoComplete="off" aria-hidden className="hidden" value={f.website} onChange={set("website")} name="website" />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button disabled={busy} className="rounded-xl bg-navy px-4 py-3 text-base font-semibold text-white disabled:opacity-60">{busy ? "Sending…" : "Join the waitlist"}</button>
    </form>
  );
}
