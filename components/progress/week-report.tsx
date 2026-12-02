import { Callout, Card, SectionTitle } from "@/components/ui";
import { CompareBars, LineChart, TargetBars, COLORS } from "@/components/charts";
import type { WeekReport } from "@/lib/progress-calc";
import ExerciseTrendsCard from "@/components/progress/exercise-trends";

const Caption = ({ children }: { children: React.ReactNode }) => <p className="mt-2 text-sm italic text-muted">{children}</p>;

// The weekly check-in, in the order of the approved summary PDF.
export default function WeekReportView({ r, unit, coach = false }: { r: WeekReport; unit: string; coach?: boolean }) {
  const { weight } = r;
  const last = weight.points[weight.points.length - 1];
  const weightCaption =
    weight.change == null
      ? "Not enough weigh-ins this week to compare."
      : weight.change === 0
        ? "Same as last week."
        : `${weight.change < 0 ? "Down" : "Up"} ${Math.abs(weight.change)} ${unit} on last week (weekly average).`;
  const targetNote = weight.target == null ? (coach ? " No target weight set yet: add one under Notes & details." : "") : "";
  const short = r.consistency.filter((c) => c.of && c.done / c.of < 1).map((c) => c.label.toLowerCase());

  return (
    <div className="flex flex-col gap-4">
      {r.newThisWeek && <Callout title="New this week">{r.newThisWeek}</Callout>}

      <Card>
        <SectionTitle>Weight</SectionTitle>
        {weight.points.length ? (
          <LineChart
            series={[{ name: "Weekly average", points: weight.points.map((p) => ({ x: p.week, y: p.avg })) }]}
            refLines={[
              ...(weight.start != null ? [{ y: weight.start, label: `Start ${weight.start}`, color: COLORS.AMBER }] : []),
              ...(weight.target != null ? [{ y: weight.target, label: `Target ${weight.target}`, color: COLORS.NAVY }] : []),
            ]}
            showValues
            fitRefLines={false}
          />
        ) : (
          <p className="text-sm text-muted">No weigh-ins logged yet.</p>
        )}
        <Caption>
          {last ? weightCaption : ""}
          {targetNote}
        </Caption>
      </Card>

      <Card>
        <SectionTitle>Consistency this week</SectionTitle>
        <TargetBars rows={r.consistency} />
        <Caption>{short.length ? `Room to tighten up: ${short.join(", ")}.` : "Everything ticked off. That's the week done properly."}</Caption>
      </Card>

      {r.felt && (
        <Card>
          <SectionTitle>How you felt vs last time</SectionTitle>
          <CompareBars rows={r.felt} max={5} beforeLabel={r.prev ? `Week ${r.prev.week_number}` : "Last time"} nowLabel={`Week ${r.week.week_number}`} />
          <Caption>Out of 5, from the weekly feedback.</Caption>
        </Card>
      )}

      {r.exercises.sessions.length > 0 && (
        <Card>
          <SectionTitle>Your lifts</SectionTitle>
          <ExerciseTrendsCard data={r.exercises} unit={unit} />
        </Card>
      )}

      {r.cardio.some((c) => c.now != null || c.before != null) && (
        <Card>
          <SectionTitle>Cardio vs last time</SectionTitle>
          <CompareBars
            rows={r.cardio.map((c) => ({ label: `${c.label} (${c.unit})`, now: c.now, before: c.before }))}
            nowLabel={`Week ${r.week.week_number}`}
            beforeLabel={r.prev ? `Week ${r.prev.week_number}` : "Last time"}
          />
          <Caption>
            {r.cardio.every((c) => c.now == null)
              ? "No cardio logged this week."
              : `${r.cardio.filter((c) => c.now != null && c.before != null && c.now >= c.before).length} of ${r.cardio.length} matched or beat last time.`}
          </Caption>
        </Card>
      )}
      {coach && (
        <p className="px-1 text-xs text-muted">
          &ldquo;New this week&rdquo; shows Week {r.week.week_number + 1}&apos;s note to the client, once that week is live.
        </p>
      )}
    </div>
  );
}
