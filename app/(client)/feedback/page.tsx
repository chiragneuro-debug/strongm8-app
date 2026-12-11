import Link from "next/link";
import { requireClient } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getCurrentWeek, getWeekProgress, sessionDone } from "@/lib/program";
import { Card, PageHeader } from "@/components/ui";
import FeedbackForm, { type FeedbackValues, type SupplementValues } from "./feedback-form";
import { asAnswers, asQuestions } from "@/lib/checkin";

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
  const [{ data }, { data: personal }, { data: personalAnswers }, supps, days] = await Promise.all([
    supabase
      .from("weekly_feedback")
      .select(
        "resistance_done, resistance_comment, cardio_done, cardio_comment, mobility_done, mobility_comment, exercise_problems, exercise_problems_comment, weight_goal_progress, weight_goal_comment, performance, performance_comment, sleep, sleep_comment, energy, energy_comment, anything_else"
      )
      .eq("client_id", client.id)
      .eq("week_id", week.id)
      .maybeSingle(),
    // Personal questions and answers, read on their own so the standard check-in still works without them
    supabase.from("weeks").select("checkin_questions").eq("id", week.id).maybeSingle(),
    supabase.from("weekly_feedback").select("checkin_answers").eq("client_id", client.id).eq("week_id", week.id).maybeSingle(),
    // On its own too: the question only shows once the columns exist (migration 0039)
    supabase.from("weekly_feedback").select("supplements_taken, supplements_comment").eq("client_id", client.id).eq("week_id", week.id).maybeSingle(),
    // And the days question: asked in place of "did you do mobility" once its column exists (migration 0054)
    supabase.from("weekly_feedback").select("mobility_days").eq("client_id", client.id).eq("week_id", week.id).maybeSingle(),
  ]);
  const supplements: SupplementValues | null | undefined = supps.error ? undefined : ((supps.data as SupplementValues | null) ?? null);
  const questions = asQuestions(personal?.checkin_questions);
  const exercises = Array.from(new Set(week.sessions.flatMap((s) => s.exercise_prescriptions.map((e) => e.exercise_name)))).sort();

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
    mobility_days: mobilityDays.length ? mobilityDone : null,
  } as Partial<FeedbackValues>;
  const savedDays = (days.data as { mobility_days: number | null } | null)?.mobility_days ?? null;

  return (
    <>
      <Link href="/today" className="text-sm font-medium text-navy">
        ← Today
      </Link>
      <PageHeader eyebrow={`Week ${week.week_number}`} title="Weekly check-in" />
      <FeedbackForm
        clientId={client.id}
        weekId={week.id}
        initial={data ? ({ ...data, mobility_days: savedDays } as FeedbackValues) : null}
        suggested={suggested}
        personal={questions}
        personalInitial={asAnswers(personalAnswers?.checkin_answers)}
        exercises={exercises}
        supplements={supplements}
        mobilityDays={days.error ? undefined : { planned: mobilityDays.length }}
      />
    </>
  );
}
