import Link from "next/link";
import { requireClient } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIn } from "@/lib/program";
import { fillBlankWeights } from "@/lib/blank-weight";
import { buildHistory, type HSet, type HWeek } from "@/lib/history";
import { Card, PageHeader } from "@/components/ui";
import ProgressTabs from "@/components/progress/progress-tabs";
import HistoryTable, { ScrollToHash } from "@/components/progress/history-table";

export const dynamic = "force-dynamic";

const SHOW = 6;

// Week by week, like the Sheet: what was planned and what was lifted, per
// session (Maallikarjun's feedback, 8 Dec).
export default async function HistoryPage({ searchParams }: { searchParams: { weeks?: string } }) {
  const { client } = await requireClient();
  const sb = createClient();
  const showAll = searchParams.weeks === "all";

  const { data } = await sb
    .from("weeks")
    .select(
      "id, week_number, start_date, programs!inner ( client_id, is_active ), sessions ( id, label, order_index, exercise_prescriptions ( id, exercise_name, order_index, prescribed_sets, prescribed_reps, prescribed_weight, set_plan ) )"
    )
    .eq("programs.client_id", client.id)
    .eq("programs.is_active", true)
    .eq("status", "live")
    .order("week_number");
  const weeks = (data ?? []) as unknown as HWeek[];
  const shown = showAll ? weeks : weeks.slice(-SHOW);
  const exercises = shown.flatMap((w) => w.sessions.flatMap((s) => s.exercise_prescriptions));

  // Logged working sets for the weeks shown, in batches (long id lists)
  const ids = exercises.map((e) => e.id);
  const batches = Array.from({ length: Math.ceil(ids.length / 150) }, (_, i) => ids.slice(i * 150, i * 150 + 150));
  const raw = (
    await Promise.all(
      batches.map((b) =>
        sb.from("logged_sets").select("exercise_prescription_id, set_number, reps_logged, weight_logged, weight_unit, duration_seconds").in("exercise_prescription_id", b)
      )
    )
  ).flatMap((r) => (r.data ?? []) as HSet[]);
  const unit = client.weight_unit === "lb" ? "lb" : "kg";
  // A blank weight with reps logged = the prescribed weight (same rule as the charts)
  const sets = fillBlankWeights(raw, new Map(exercises.map((e) => [e.id, e.prescribed_weight])), unit);

  const history = buildHistory(weeks, sets, unit, todayIn(client.timezone), showAll ? Infinity : SHOW);

  return (
    <>
      <PageHeader title="Progress" eyebrow="Week by week" />
      <ProgressTabs active="history" />
      {history.sessions.length ? (
        <>
          <p className="mb-3 text-sm text-muted">
            Each session&apos;s exercises, week by week: the plan in grey, then each set you logged (reps × {unit}).
            <span className="ml-1 rounded bg-done-tint px-1 font-semibold text-done">▲</span> = heavier than the week before (with less support, on an assisted machine).
          </p>
          <div className="flex flex-col gap-4">
            {history.sessions.map((s) => (
              <Card key={s.order} className="!px-0 !pb-2" >
                <h2 id={`session-${s.order}`} className="scroll-mt-4 px-4 text-lg font-bold text-ink">{s.label}</h2>
                <HistoryTable weeks={history.weeks} rows={s.rows} />
              </Card>
            ))}
          </div>
          <ScrollToHash />
          {!showAll && history.totalWeeks > SHOW && (
            <Link href="/progress/history?weeks=all" className="mt-4 block text-center text-sm font-medium text-navy">
              Show all {history.totalWeeks} weeks
            </Link>
          )}
        </>
      ) : (
        <Card className="text-sm text-muted">Your sessions show here week by week once your plan is live.</Card>
      )}
    </>
  );
}
