// Today's work at a glance: what's been done today against what's still
// waiting on the Today screen (plans, calls, notes, videos, chats, onboarding).

export type WorkPart = { label: string; done: number; left: number };

export default function WorkProgress({ parts }: { parts: WorkPart[] }) {
  const shown = parts.filter((p) => p.done + p.left > 0);
  const done = shown.reduce((n, p) => n + p.done, 0);
  const total = shown.reduce((n, p) => n + p.done + p.left, 0);
  if (!total) return null;
  const pct = Math.round((done / total) * 100);
  const all = done === total;
  return (
    <section aria-label="Today's work" className="mb-5 rounded-2xl border border-line bg-white px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold text-ink">{all ? "All done for today" : "Today's work"}</p>
        <p className="text-sm text-muted">
          <b className="text-ink">{done}</b> of {total} done
        </p>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-label={`${done} of ${total} done`}
        className="mt-2 h-2.5 overflow-hidden rounded-full bg-line"
      >
        <div className={`h-full rounded-full transition-[width] ${all ? "bg-done" : "bg-navy"}`} style={{ width: `${Math.max(pct, done ? 3 : 0)}%` }} />
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
        {shown.map((p) => (
          <li key={p.label} className={p.left === 0 ? "text-done" : undefined}>
            {p.left === 0 && "✓ "}
            {p.label} <span className="tabular-nums">{p.done}/{p.done + p.left}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
