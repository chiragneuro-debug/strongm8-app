import { requireClient } from "@/lib/auth";
import { loadProgress, retestDue } from "@/lib/progress-data";
import { defaultReportWeek, weekReport } from "@/lib/progress-calc";
import { todayIn } from "@/lib/program";
import { clockDay } from "@/lib/phase-clock";
import { Card, PageHeader } from "@/components/ui";
import WeekReportView from "@/components/progress/week-report";
import WeekPicker from "@/components/progress/week-picker";
import ProgressTabs from "@/components/progress/progress-tabs";
import RetestBanner from "@/components/progress/retest-banner";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ProgressPage({ searchParams }: { searchParams: { week?: string } }) {
  const { client } = await requireClient();
  const { data, assessments } = await loadProgress(client.id);
  const today = todayIn(client.timezone);
  const chosen = data.weeks.find((w) => String(w.week_number) === searchParams.week) ?? defaultReportWeek(data.weeks, today);
  const report = chosen ? weekReport(data, chosen.id) : null;
  const { data: note } = report
    ? await createClient().from("weekly_notes").select("body").eq("client_id", client.id).eq("week_id", report.week.id).maybeSingle()
    : { data: null };

  return (
    <>
      <PageHeader title="Progress" eyebrow={report ? `Week ${report.week.week_number} check-in` : undefined} />
      <ProgressTabs active="week" />
      <RetestBanner retest={retestDue(assessments, data.weeks, client.timezone)} today={clockDay(client.timezone)} />
      {report ? (
        <>
          <WeekPicker weeks={data.weeks.map((w) => w.week_number)} selected={report.week.week_number} href={(n) => `/progress?week=${n}`} />
          {note && (
            <Card className="mb-4 border-l-4 border-l-navy">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-navy">Chirag&apos;s note · Week {report.week.week_number}</p>
              <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink">{note.body}</p>
            </Card>
          )}
          <WeekReportView r={report} unit={data.unit} />
          <p className="mt-4 text-center text-sm text-muted">Questions? Just message me. See you next week.</p>
        </>
      ) : (
        <Card className="text-sm text-muted">Your first week&apos;s check-in shows here once it&apos;s under way.</Card>
      )}
    </>
  );
}
