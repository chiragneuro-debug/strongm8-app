import Link from "next/link";
import { PageHeader, Pill } from "@/components/ui";
import { planStatus } from "@/lib/plan-status";
import { dayLabel, relDay } from "@/lib/dates";

export const dynamic = "force-dynamic";

// One list: every active client's plan, the ones that need you first.
export default async function PlansPage() {
  const today = new Date().toISOString().slice(0, 10);
  const rows = await planStatus(today);
  const rank = { build: 0, draft: 1, ok: 2 } as const;
  rows.sort((a, b) => rank[a.state] - rank[b.state] || (a.due ?? "9").localeCompare(b.due ?? "9") || a.client.name.localeCompare(b.client.name));

  return (
    <>
      <PageHeader title="Plans" eyebrow="Every active client's weekly plan" />
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
        {rows.map((r) => {
          const href = r.draft ? `/coach/clients/${r.client.id}/weeks/${r.draft.id}` : `/coach/clients/${r.client.id}?tab=program`;
          return (
            <li key={r.client.id}>
              <Link href={href} className="flex items-center justify-between gap-3 px-4 py-3 active:bg-paper">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{r.client.name}</p>
                  <p className="text-sm text-muted">
                    {r.live ? `Week ${r.live.week_number}${r.liveEnds ? ` ${r.liveEnds < today ? "ended" : "ends"} ${dayLabel(r.liveEnds, today)}` : " live"}` : "No live week"}
                  </p>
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
