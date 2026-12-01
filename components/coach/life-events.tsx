"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Card, SectionTitle } from "@/components/ui";
import { niceDate } from "@/lib/dates";
import { EVENT_KINDS, KIND_NAME, type LifeEvent } from "@/lib/life-events";

const inp = "rounded-lg border border-line px-2 py-1.5 text-sm text-ink";

/** Coach-only: travel, illness, festivals... marked on the charts and given to the AI. */
export default function LifeEventsCard({ clientId, events }: { clientId: string; events: LifeEvent[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ kind: "travel", label: "", starts_on: "", ends_on: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const suggested = events.filter((e) => e.status === "suggested");
  const confirmed = events.filter((e) => e.status === "confirmed").sort((a, b) => (a.starts_on < b.starts_on ? 1 : -1));

  async function run(p: PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true);
    setError(null);
    const { error } = await p;
    setBusy(false);
    if (error) setError(error.message);
    else router.refresh();
    return !error;
  }
  const sb = () => createClient().from("life_events");
  const when = (e: LifeEvent) => `${niceDate(e.starts_on)}${e.ends_on ? ` to ${niceDate(e.ends_on)}` : ""}`;

  return (
    <Card>
      <SectionTitle aside={!open ? <button onClick={() => setOpen(true)} className="text-xs font-semibold text-navy">Add</button> : undefined}>Life events</SectionTitle>
      <p className="-mt-1 mb-2 text-xs text-muted">Travel, illness, festivals, procedures. Numbered on the weight and strength charts, and the AI takes them into account. Only you see these.</p>

      {suggested.length > 0 && (
        <ul className="mb-3 flex flex-col gap-2">
          {suggested.map((e) => (
            <li key={e.id} className="rounded-lg bg-navy-tint px-3 py-2 text-sm">
              <p className="text-xs font-semibold text-navy">AI found{e.source ? ` (${e.source.replace(/^AI: /, "")})` : ""}</p>
              <p className="text-ink">{e.label} · {KIND_NAME[e.kind] ?? e.kind} · {when(e)}</p>
              <div className="mt-1 flex gap-3 text-xs font-semibold">
                <button disabled={busy} className="text-navy" onClick={() => run(sb().update({ status: "confirmed" }).eq("id", e.id))}>Confirm</button>
                <button disabled={busy} className="text-muted" onClick={() => run(sb().update({ status: "dismissed" }).eq("id", e.id))}>Dismiss</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {open && (
        <form
          className="mb-3 flex flex-col gap-2"
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (!f.label.trim() || !f.starts_on) return setError("Add a short label and a start date.");
            if (f.ends_on && f.ends_on < f.starts_on) return setError("The end date is before the start.");
            const ok = await run(sb().insert({ client_id: clientId, kind: f.kind, label: f.label.trim(), starts_on: f.starts_on, ends_on: f.ends_on || null, status: "confirmed", source: "coach" }));
            if (ok) {
              setF({ kind: "travel", label: "", starts_on: "", ends_on: "" });
              setOpen(false);
            }
          }}
        >
          <div className="flex gap-2">
            <select className={inp} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
              {EVENT_KINDS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select>
            <input className={`${inp} min-w-0 flex-1`} placeholder="e.g. Trip to Goa" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-muted">From<input type="date" className={`${inp} mt-0.5 w-full`} value={f.starts_on} onChange={(e) => setF({ ...f, starts_on: e.target.value })} /></label>
            <label className="text-xs text-muted">To (optional)<input type="date" className={`${inp} mt-0.5 w-full`} value={f.ends_on} onChange={(e) => setF({ ...f, ends_on: e.target.value })} /></label>
          </div>
          <div className="flex gap-3">
            <button disabled={busy} className="rounded-lg bg-navy px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">Save</button>
            <button type="button" onClick={() => setOpen(false)} className="text-sm text-muted">Cancel</button>
          </div>
        </form>
      )}

      {confirmed.length ? (
        <ul className="flex flex-col gap-1.5 text-sm">
          {confirmed.map((e) => (
            <li key={e.id} className="flex items-start justify-between gap-2">
              <span className="text-ink">
                {e.label} <span className="text-xs text-muted">· {KIND_NAME[e.kind] ?? e.kind} · {when(e)}</span>
              </span>
              <button
                disabled={busy}
                aria-label={`Remove ${e.label}`}
                className="text-xs text-muted"
                onClick={() => confirm(`Remove "${e.label}"?`) && run(sb().update({ status: "dismissed" }).eq("id", e.id))}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      ) : (
        !open && !suggested.length && <p className="text-sm text-muted">None yet.</p>
      )}
      {error && <p className="mt-2 text-xs text-red-700">{error}</p>}
    </Card>
  );
}
