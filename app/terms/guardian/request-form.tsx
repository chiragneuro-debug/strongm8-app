"use client";

import { useState } from "react";
import { requestGuardianConsent } from "@/app/actions/guardian";
import { RELATIONSHIPS } from "@/lib/guardian";

type Who = { name: string; relationship: string; email: string };

export default function GuardianRequestForm({ again, initial, next }: { again: boolean; initial?: Who; next: string }) {
  const [open, setOpen] = useState(!again);
  const [who, setWho] = useState<Who>(initial ?? { name: "", relationship: "", email: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ url: string; emailed: boolean } | null>(null);
  const [copied, setCopied] = useState(false);

  const message = (url: string) => `Hi, I've joined StrongM8 for my training. As I'm under 18, you need to agree to the terms for me. It takes 2 minutes: ${url}`;

  if (made) {
    return (
      <section className="mt-5 flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 text-sm text-ink">
        <p className="font-semibold">{made.emailed ? `Emailed to ${who.email}.` : "Your link is ready."} Send it to them on WhatsApp too:</p>
        <a href={`https://wa.me/?text=${encodeURIComponent(message(made.url))}`} target="_blank" rel="noreferrer" className="rounded-xl bg-navy py-3 text-center text-base font-semibold text-white">
          Send on WhatsApp
        </a>
        <button
          onClick={async () => {
            await navigator.clipboard.writeText(made.url).catch(() => {});
            setCopied(true);
          }}
          className="rounded-xl border-2 border-navy py-2.5 font-semibold text-navy"
        >
          {copied ? "Copied" : "Copy the link"}
        </button>
        <p className="text-xs text-muted">Only send it to your parent or guardian: it&apos;s for them to agree as themselves.</p>
        <button onClick={() => window.location.replace(`/terms/guardian?next=${encodeURIComponent(next)}`)} className="text-sm font-medium text-navy">
          Done
        </button>
      </section>
    );
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="mt-4 rounded-xl border-2 border-navy py-2.5 font-semibold text-navy">
        Send a new link
      </button>
    );
  }

  const field = "mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-base";
  return (
    <form
      className="mt-5 flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 text-sm text-ink"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const r = await requestGuardianConsent(who);
          setMade({ url: r.url, emailed: r.emailed });
        } catch (err) {
          setError((err as Error).message);
        }
        setBusy(false);
      }}
    >
      <p className="font-semibold">Your parent or guardian</p>
      <label>
        Full name
        <input required value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} className={field} autoComplete="off" />
      </label>
      <label>
        They are your
        <select required value={who.relationship} onChange={(e) => setWho({ ...who, relationship: e.target.value })} className={field}>
          <option value="" disabled>Choose…</option>
          {RELATIONSHIPS.map((r) => <option key={r} value={r}>{r.toLowerCase()}</option>)}
        </select>
      </label>
      <label>
        Their email <span className="text-muted">(optional, we&apos;ll email them the link)</span>
        <input type="email" value={who.email} onChange={(e) => setWho({ ...who, email: e.target.value })} className={field} autoComplete="off" />
      </label>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button disabled={busy} className="rounded-xl bg-navy py-3 text-base font-semibold text-white disabled:opacity-40">
        {busy ? "Making the link…" : again ? "Make a new link" : "Get the link"}
      </button>
      {again && <p className="text-xs text-muted">The old link stops working.</p>}
    </form>
  );
}
