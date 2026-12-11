import Link from "next/link";
import { PageHeader, Pill } from "@/components/ui";
import { planStatus } from "@/lib/plan-status";
import { dayLabel, relDay } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { allPhases, phaseSpan, type PhaseStatus } from "@/lib/phase-reviews";
import { PHASE_LENGTH } from "@/lib/phase-clock";

export const dynamic = "force-dynamic";

// One list: every active client's plan, the ones that need you first.
export default async function PlansPage() {
  const today = new Date().toISOString().slice(0, 10);
  const [rows, phases] = await Promise.all([planStatus(today), allPhases(createClient()).catch(() => [] as PhaseStatus[])]);
  const phaseOf = new Map(phases.map((p) => [p.clientId, p]));
  // Phases whose last week has closed with the review still to do, oldest first
  const reviews = phases.filter((p) => p.due).sort((a, b) => a.due!.closedOn.localeCompare(b.due!.closedOn));
  const rank = { build: 0, draft: 1, ok: 2 } as const;
  rows.sort((a, b) => rank[a.state] - rank[b.state] || (a.due ?? "9").localeCompare(b.due ?? "9") || a.client.name.localeCompare(b.client.name));

  return (
    <>
      <PageHeader title="Plans" eyebrow="Every active client's weekly plan" />
      {reviews.length > 0 && (
        <section className="mb-4 overflow-hidden rounded-2xl border border-line bg-white">
          <h2 className="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-muted">
            Phase reviews due
            <span className="ml-1.5 rounded-full bg-amber px-1.5 text-[11px] font-bold text-white">{reviews.length}</span>
          </h2>
          <ul className="divide-y divide-line">
            {reviews.map((p) => (
              <li key={p.clientId}>
                <Link href={`/coach/clients/${p.clientId}?tab=profile&view=review`} className="flex items-center justify-between gap-3 px-4 py-3 active:bg-paper">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{p.name}</p>
                    <p className="text-sm text-[#9A5419]">
                      {p.due!.title} · {phaseSpan(p.due!)} · finished {relDay(p.due!.closedOn, today)}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm text-muted" aria-hidden>›</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
        {rows.map((r) => {
          const href = r.draft ? `/coach/clients/${r.client.id}/weeks/${r.draft.id}` : `/coach/clients/${r.client.id}?tab=program`;
          const ph = phaseOf.get(r.client.id)?.clock.now ?? null;
          return (
            <li key={r.client.id}>
              <Link href={href} className="flex items-center justify-between gap-3 px-4 py-3 active:bg-paper">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{r.client.name}</p>
                  <p className="text-sm text-muted">
                    {r.live ? `Week ${r.live.week_number}${r.liveEnds ? ` ${r.liveEnds < today ? "ended" : "ends"} ${dayLabel(r.liveEnds, today)}` : " live"}` : "No live week"}
                  </p>
                  {ph && (
                    <p className="text-xs text-muted">
                      {ph.title} · week {ph.week}
                      {ph.isLastWeek && ph.week < PHASE_LENGTH ? " (last)" : ` of ${PHASE_LENGTH}`}
                      {ph.reviewOn && ph.reviewOn > today ? ` · review ${relDay(ph.reviewOn, today)}` : ph.isLastWeek && ph.reviewOn ? " · review due" : ""}
                    </p>
                  )}
                </div>
                <div className="shrink-0 text-right text-sm">
                  {r.state === "draft" && (
                    <>
                      <Pill tone="amber">Week {r.draft!.week_number} to approve</Pill>
                      {r.due && <p className="mt-0.5 text-xs text-muted">starts {relDay(r.due, today)}</p>}
                    </>
                  )}
                  {r.state === "build" && (
                    <>
                      <Pill tone="amber">Build next week</Pill>
                      {!r.client.signedIn && <p className="mt-0.5 text-xs text-muted">not signed in: no auto draft</p>}
                    </>
                  )}
                  {r.state === "ok" && <span className="text-xs text-muted">Up to date</span>}
                </div>
              </Link>
            </li>
          );
        })}
        {rows.length === 0 && <li className="px-4 py-4 text-sm text-muted">No active clients.</li>}
      </ul>
    </>
  );
}
