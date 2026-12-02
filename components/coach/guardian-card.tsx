"use client";

import { useState } from "react";
import { recordGuardianConsent } from "@/app/actions/guardian";
import { RELATIONSHIPS } from "@/lib/guardian";
import { niceDate } from "@/lib/dates";

export type Consent = { guardian_name: string; guardian_email: string | null; relationship: string; method: "link" | "coach"; note: string | null; version: string; consented_at: string };

/** Under-18 client: whether a parent or guardian has agreed, and a way to record it yourself. */
export default function GuardianCard({ clientId, current, consents }: { clientId: string; current: boolean; consents: Consent[] }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", relationship: "", email: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const last = consents[0];
  const field = "mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm";

  return (
    <div className={`rounded-xl px-4 py-2.5 text-sm ${current ? "bg-paper" : "bg-amber-tint"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-ink">
          <b>Under 18.</b>{" "}
          {current && last
            ? `${last.guardian_name} (${last.relationship.toLowerCase()}) agreed ${niceDate(last.consented_at.slice(0, 10))}${last.method === "coach" ? ", recorded by you" : " from their link"}.`
            : last
              ? "The terms changed since their guardian agreed: the app is waiting for them to agree again."
              : "No parent or guardian has agreed yet, so the app is locked for them until one does."}
        </p>
        {!current && !open && (
          <button onClick={() => setOpen(true)} className="font-semibold text-navy">Record consent</button>
        )}
      </div>
      {current && last?.note && <p className="mt-0.5 text-xs text-muted">{last.note}</p>}
      {open && (
        <form
          className="mt-2 grid gap-2 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await recordGuardianConsent(clientId, f);
              setOpen(false);
            } catch (err) {
              setError((err as Error).message);
            }
            setBusy(false);
          }}
        >
          <label>Guardian&apos;s full name<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={field} /></label>
          <label>
            Relationship
            <select required value={f.relationship} onChange={(e) => setF({ ...f, relationship: e.target.value })} className={field}>
              <option value="" disabled>Choose…</option>
              {RELATIONSHIPS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
          <label>Their email (optional)<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className={field} /></label>
          <label>How you checked<input required placeholder="Video call with his mother, 2 Dec" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} className={field} /></label>
          <p className="text-xs text-muted sm:col-span-2">Only record this once the parent or guardian has told you themselves that they agree to the terms and privacy policy for this client.</p>
          {error && <p role="alert" className="text-red-700 sm:col-span-2">{error}</p>}
          <div className="flex gap-3 sm:col-span-2">
            <button disabled={busy} className="rounded-lg bg-navy px-3 py-1.5 font-medium text-white disabled:opacity-40">{busy ? "Saving…" : "Save consent"}</button>
            <button type="button" onClick={() => setOpen(false)} className="text-muted">Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
