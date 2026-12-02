"use client";

import { useState } from "react";
import { giveGuardianConsent } from "@/app/actions/guardian";
import { RELATIONSHIPS } from "@/lib/guardian";

export default function GuardianConsentForm({ token, child, initial }: { token: string; child: string; initial: { name: string; relationship: string } }) {
  const [name, setName] = useState(initial.name);
  const [relationship, setRelationship] = useState(initial.relationship);
  const [ticks, setTicks] = useState({ adult: false, terms: false, data: false, supervise: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <section className="mt-5 rounded-2xl bg-navy-tint p-4 text-[15px] text-ink">
        <p className="font-semibold">Thank you, {name.split(" ")[0]}.</p>
        <p className="mt-1">{child} can use StrongM8 now. We&apos;ve let them and Chirag know. You can close this page.</p>
      </section>
    );
  }

  const boxes: [keyof typeof ticks, string][] = [
    ["adult", `I am ${child}'s parent or legal guardian, and I'm 18 or over.`],
    ["terms", `On ${child}'s behalf, I agree to the Terms of Use, the Privacy Policy and the Refund and Returns Policy.`],
    ["data", `I consent to StrongM8 collecting and using ${child}'s personal and health information to coach them, as the Privacy Policy describes.`],
    ["supervise", `I will supervise ${child}'s use of StrongM8.`],
  ];
  const all = Object.values(ticks).every(Boolean);
  const field = "mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-base";

  return (
    <form
      className="mt-5 flex flex-col gap-3 text-sm text-ink"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await giveGuardianConsent(token, { name, relationship, ...ticks });
          setDone(true);
        } catch (err) {
          setError((err as Error).message);
        }
        setBusy(false);
      }}
    >
      <label>
        Your full name
        <input required value={name} onChange={(e) => setName(e.target.value)} className={field} autoComplete="name" />
      </label>
      <label>
        You are {child}&apos;s
        <select required value={relationship} onChange={(e) => setRelationship(e.target.value)} className={field}>
          {RELATIONSHIPS.map((r) => <option key={r} value={r}>{r.toLowerCase()}</option>)}
        </select>
      </label>
      {boxes.map(([k, text]) => (
        <label key={k} className="flex items-start gap-3 rounded-2xl bg-navy-tint p-3 text-[15px]">
          <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={ticks[k]} onChange={(e) => setTicks({ ...ticks, [k]: e.target.checked })} />
          <span>{text}</span>
        </label>
      ))}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button disabled={!all || busy} className="rounded-xl bg-navy py-3 text-base font-semibold text-white disabled:opacity-40">
        {busy ? "Saving…" : "I agree"}
      </button>
      <p className="text-xs text-muted">We record your name, the date and time, and the device you used, as the record of your consent.</p>
    </form>
  );
}
