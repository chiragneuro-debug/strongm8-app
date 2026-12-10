"use client";

import { useState } from "react";
import { Card, SectionTitle } from "@/components/ui";
import { input, label, SaveRow, useSave } from "@/components/coach/client-forms";
import { TRENDS, TREND_LABEL, openFor, type Challenge } from "@/lib/challenges";

const today = () => new Date().toISOString().slice(0, 10);
const TONE: Record<Challenge["trend"], string> = { improving: "text-done", no_change: "text-[#9A5419]", worse: "text-red-700", unknown: "text-muted" };
const MAX_OPEN = 3;

/** What the coach and client are working through right now. Coach only. */
export default function ChallengesCard({ clientId, items, hints = {} }: { clientId: string; items: Challenge[]; hints?: Record<string, string> }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const { busy, error, run } = useSave();
  const open = items.filter((c) => !c.resolved_on);
  const done = items.filter((c) => c.resolved_on);

  return (
    <Card>
      <SectionTitle aside={editing === null && <button onClick={() => setEditing("new")} className="text-sm font-medium text-navy">Add</button>}>Working through</SectionTitle>
      {open.length > MAX_OPEN && <p className="mb-2 rounded-lg bg-amber-tint px-3 py-2 text-xs text-[#9A5419]">{open.length} open. Three or fewer keeps the focus.</p>}
      {error && <p className="mb-2 text-sm text-red-700">{error}</p>}
      <ul className="flex flex-col divide-y divide-line">
        {open.map((c) =>
          editing === c.id ? (
            <li key={c.id} className="py-3">
              <ChallengeForm clientId={clientId} item={c} onDone={() => setEditing(null)} />
            </li>
          ) : (
            <li key={c.id} className="py-2.5 text-sm">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 font-semibold text-ink">{c.title}</p>
                <span className={`shrink-0 whitespace-nowrap text-xs font-semibold ${TONE[c.trend]}`}>
                  {openFor(c.started_on, today())} · {TREND_LABEL[c.trend].toLowerCase()}
                </span>
              </div>
              {c.detail && <p className="text-ink/80">{c.detail}</p>}
              {c.next_step && <p className="text-xs text-muted">Next: {c.next_step}</p>}
              {hints[c.id] && <p className="text-xs text-muted">{hints[c.id]}</p>}
              <div className="mt-1 flex gap-4 text-xs font-medium">
                <button onClick={() => setEditing(c.id)} className="text-navy">Update</button>
                <button
                  disabled={busy}
                  onClick={() => {
                    const how = prompt("How did it end? (optional)") ?? null;
                    if (how === null) return;
                    run((sb) => sb.from("challenges").update({ resolved_on: today(), resolution: how.trim() || null }).eq("id", c.id));
                  }}
                  className="text-done"
                >
                  Resolved
                </button>
              </div>
            </li>
          )
        )}
        {open.length === 0 && editing !== "new" && <li className="py-2 text-sm text-muted">Nothing open.</li>}
      </ul>
      {editing === "new" && <ChallengeForm clientId={clientId} onDone={() => setEditing(null)} />}
      {done.length > 0 && (
        <details className="mt-3 border-t border-line pt-3">
          <summary className="cursor-pointer list-none text-sm font-medium text-navy">{done.length} resolved</summary>
          <ul className="mt-2 flex flex-col gap-2 text-sm">
            {done.map((c) => (
              <li key={c.id}>
                <span className="text-ink">{c.title}</span>
                <span className="block text-xs text-muted">
                  {openFor(c.started_on, c.resolved_on!)}, resolved {c.resolved_on}
                  {c.resolution ? ` · ${c.resolution}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}

function ChallengeForm({ clientId, item, onDone }: { clientId: string; item?: Challenge; onDone: () => void }) {
  const [v, setV] = useState({
    title: item?.title ?? "",
    detail: item?.detail ?? "",
    next_step: item?.next_step ?? "",
    trend: item?.trend ?? "unknown",
    started_on: item?.started_on ?? today(),
  });
  const { busy, error, saved, run } = useSave();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const row = { title: v.title.trim(), detail: v.detail.trim() || null, next_step: v.next_step.trim() || null, trend: v.trend, started_on: v.started_on || today(), reviewed_on: today() };
        const ok = await run((sb) => (item ? sb.from("challenges").update(row).eq("id", item.id) : sb.from("challenges").insert({ ...row, client_id: clientId })));
        if (ok) onDone();
      }}
      className="mt-2 flex flex-col gap-3 rounded-xl bg-paper p-3"
    >
      <label className={label}>
        What it is
        <input className={input} required value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} placeholder="Poor sleep" />
      </label>
      <label className={label}>
        Where it stands
        <input className={input} value={v.detail} onChange={(e) => setV({ ...v, detail: e.target.value })} placeholder="Sleep 3/5 for five check-ins" />
      </label>
      <label className={label}>
        Next step
        <input className={input} value={v.next_step} onChange={(e) => setV({ ...v, next_step: e.target.value })} placeholder="7+ hours on 4 nights a week" />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className={label}>
          Trend
          <select className={input} value={v.trend} onChange={(e) => setV({ ...v, trend: e.target.value as Challenge["trend"] })}>
            {TRENDS.map((t) => (
              <option key={t} value={t}>{TREND_LABEL[t]}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Started
          <input className={input} type="date" value={v.started_on} onChange={(e) => setV({ ...v, started_on: e.target.value })} />
        </label>
      </div>
      <SaveRow busy={busy} error={error} saved={saved} onCancel={onDone} />
    </form>
  );
}
