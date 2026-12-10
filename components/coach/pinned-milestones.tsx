"use client";

import { useState } from "react";
import { Card, SectionTitle } from "@/components/ui";
import { input, label, SaveRow, useSave } from "@/components/coach/client-forms";
import { niceDate } from "@/lib/dates";
import type { Pin } from "@/lib/timeline";

const today = () => new Date().toISOString().slice(0, 10);

/** Moments the coach pins to the timeline by hand. The client sees them. */
export default function PinnedMilestonesCard({ clientId, pins }: { clientId: string; pins: Pin[] }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ title: "", detail: "", happened_on: today() });
  const { busy, error, saved, run } = useSave();
  const list = [...pins].sort((a, b) => (a.happened_on < b.happened_on ? 1 : -1));
  return (
    <Card>
      <SectionTitle aside={!open && <button onClick={() => setOpen(true)} className="text-xs font-semibold text-navy">Pin one</button>}>Pinned milestones</SectionTitle>
      <p className="-mt-1 mb-2 text-xs text-muted">A moment worth remembering that the logs won&apos;t catch. It goes on the timeline, and the client sees it.</p>
      {open && (
        <form
          className="mb-3 flex flex-col gap-3 rounded-xl bg-paper p-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await run((sb) => sb.from("pinned_milestones").insert({ client_id: clientId, title: v.title.trim(), detail: v.detail.trim() || null, happened_on: v.happened_on || today() }));
            if (ok) {
              setV({ title: "", detail: "", happened_on: today() });
              setOpen(false);
            }
          }}
        >
          <label className={label}>
            What happened (the client reads this)
            <input className={input} required maxLength={80} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} placeholder="First unassisted pull-up" />
          </label>
          <label className={label}>
            A line more (optional)
            <input className={input} maxLength={140} value={v.detail} onChange={(e) => setV({ ...v, detail: e.target.value })} placeholder="Two clean reps after 14 weeks of assisted work" />
          </label>
          <label className={label}>
            When
            <input className={input} type="date" required value={v.happened_on} onChange={(e) => setV({ ...v, happened_on: e.target.value })} />
          </label>
          <SaveRow busy={busy} error={error} saved={saved} label="Pin it" onCancel={() => setOpen(false)} />
        </form>
      )}
      {!open && error && <p className="mb-2 text-sm text-red-700">{error}</p>}
      {list.length === 0 ? (
        !open && <p className="text-sm text-muted">Nothing pinned yet.</p>
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {list.map((p) => (
            <li key={p.id} className="flex items-start justify-between gap-2">
              <span className="min-w-0 text-ink">
                {p.title}
                <span className="block text-xs text-muted">
                  {niceDate(p.happened_on)}
                  {p.detail ? ` · ${p.detail}` : ""}
                </span>
              </span>
              <button
                disabled={busy}
                onClick={() => confirm(`Remove "${p.title}" from the timeline?`) && run((sb) => sb.from("pinned_milestones").delete().eq("id", p.id))}
                className="shrink-0 text-xs font-medium text-muted"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
