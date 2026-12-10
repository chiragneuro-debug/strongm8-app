import { VERDICT_LABEL, type GoalView, type Verdict } from "@/lib/goals";

// One goal: what it is, a bar from start to target, and where it stands.
// No hooks, so both the client's profile and the coach's editor can use it.

const TONE: Record<Verdict, { text: string; bar: string }> = {
  met: { text: "text-done", bar: "bg-done" },
  reached: { text: "text-done", bar: "bg-done" },
  on_track: { text: "text-done", bar: "bg-done" },
  behind: { text: "text-[#9A5419]", bar: "bg-amber" },
  cant_tell: { text: "text-muted", bar: "bg-line" },
  open: { text: "text-muted", bar: "bg-navy-light" },
  dropped: { text: "text-muted", bar: "bg-line" },
  replaced: { text: "text-muted", bar: "bg-line" },
};

export function GoalBar({ v, coach = false }: { v: GoalView; coach?: boolean }) {
  const tone = TONE[v.verdict];
  const measured = !!v.goal.metric && v.goal.metric !== "manual" && !v.goal.outcome;
  const label = !coach && v.verdict === "cant_tell" ? "Needs a retest" : VERDICT_LABEL[v.verdict];
  return (
    <div className="min-w-0">
      <div className="flex items-start justify-between gap-2 text-sm">
        <span className="min-w-0 text-ink">{v.goal.description}</span>
        <span className={`shrink-0 whitespace-nowrap text-xs font-semibold ${tone.text}`}>{label}</span>
      </div>
      {measured && (
        <div className={`mt-1.5 h-2 overflow-hidden rounded-full ${v.verdict === "cant_tell" ? "border border-dashed border-line bg-white" : "bg-paper"}`}>
          {v.progress != null && v.verdict !== "cant_tell" && <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${Math.max(3, Math.round(v.progress * 100))}%` }} />}
        </div>
      )}
      <p className="mt-1 text-xs text-muted">
        {v.note}
        {coach && v.reviewDue ? <span className="font-semibold text-[#9A5419]"> · {v.goal.reviewed_on ? "review due" : "never reviewed"}</span> : null}
      </p>
    </div>
  );
}

/** The client's goals card body: live goals, then past ones folded away. */
export function GoalList({ views }: { views: GoalView[] }) {
  const live = views.filter((v) => !v.goal.closed_on && !v.goal.outcome);
  // Once a client has measured goals, the old unmeasured ones stay out of their way
  const measured = live.filter((v) => v.goal.metric);
  const older = live.filter((v) => v.verdict !== "met").sort((a, b) => (b.goal.order_index ?? 0) - (a.goal.order_index ?? 0));
  const shown = measured.length ? measured : older.slice(0, 4);
  const past = views.filter((v) => v.verdict === "met");
  return (
    <>
      <ul className="flex flex-col gap-3.5">
        {shown.map((v) => (
          <li key={v.goal.id}>
            <GoalBar v={v} />
          </li>
        ))}
      </ul>
      {past.length > 0 && (
        <details className="group mt-3">
          <summary className="cursor-pointer list-none text-sm font-medium text-navy">
            <span className="group-open:hidden">Show {past.length} goal{past.length === 1 ? "" : "s"} you&apos;ve met</span>
            <span className="hidden group-open:inline">Show fewer</span>
          </summary>
          <ul className="mt-3 flex flex-col gap-3">
            {past.map((v) => (
              <li key={v.goal.id}>
                <GoalBar v={v} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
