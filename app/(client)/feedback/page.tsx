import Link from "next/link";
import { requireClient } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getCurrentWeek, getWeekProgress, sessionDone } from "@/lib/program";
import { Card, PageHeader } from "@/components/ui";
import FeedbackForm, { type FeedbackValues } from "./feedback-form";

export default async function FeedbackPage() {
  const { client } = await requireClient();
  const week = await getCurrentWeek(client.id);

  if (!week) {
    return (
      <>
        <PageHeader title="Weekly check-in" />
        <Card className="text-center text-sm text-muted">Your check-in opens once your plan is live.</Card>
      </>
    );
  }

  const supabase = createClient();
  const { data } = await supabase
    .from("weekly_feedback")
    .select(
      "resistance_done, resistance_comment, cardio_done, cardio_comment, mobility_done, mobility_comment, exercise_problems, exercise_problems_comment, weight_goal_progress, weight_goal_comment, performance, performance_comment, sleep, sleep_comment, energy, energy_comment, anything_else"
    )
    .eq("client_id", client.id)
    .eq("week_id", week.id)
    .maybeSingle();

  // Questions 1–3 pre-filled from what was logged; the client can change them
  const progress = await getWeekProgress(client.id, week);
  const tri = (done: number, of: number) => (of === 0 ? null : done >= of ? "yes" : done > 0 ? "partly" : "no");
  const sessionsDone = week.sessions.filter((s) => sessionDone(progress.sessions[s.id])).length;
  const sessionsTouched = week.sessions.filter((s) => (progress.sessions[s.id]?.logged ?? 0) > 0).length;
  const mobilityDays = week.schedule.filter((d) => d.mobility_set);
  const mobilityDone = mobilityDays.filter((d) => progress.mobilityDone.has(`${d.day_number}:${d.mobility_set}`) || (!week.start_date && progress.mobilityDone.has(`any:${d.mobility_set}`))).length;
  const suggested = {
    resistance_done: tri(sessionsDone === week.sessions.length ? sessionsDone : Math.min(sessionsTouched, week.sessions.length - 1), week.sessions.length),
    cardio_done: tri(week.cardio.filter((c) => progress.cardioDone.has(c.id)).length, week.cardio.length),
    mobility_done: tri(mobilityDone, mobilityDays.length),
  } as Partial<FeedbackValues>;

  return (
    <>
      <Link href="/today" className="text-sm font-medium text-navy">
        ← Today
      </Link>
      <PageHeader eyebrow={`Week ${week.week_number}`} title="Weekly check-in" />
      <FeedbackForm clientId={client.id} weekId={week.id} initial={(data as FeedbackValues) ?? null} suggested={suggested} />
    </>
  );
}
