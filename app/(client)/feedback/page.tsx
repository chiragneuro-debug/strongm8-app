import Link from "next/link";
import { requireClient } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getCurrentWeek } from "@/lib/program";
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

  return (
    <>
      <Link href="/today" className="text-sm font-medium text-navy">
        ← Today
      </Link>
      <PageHeader eyebrow={`Week ${week.week_number}`} title="Weekly check-in" />
      <FeedbackForm clientId={client.id} weekId={week.id} initial={(data as FeedbackValues) ?? null} />
    </>
  );
}
