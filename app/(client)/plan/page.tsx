import Link from "next/link";
import { requireClient } from "@/lib/auth";
import { getCurrentWeek } from "@/lib/program";
import { Callout, Card, PageHeader, SectionTitle } from "@/components/ui";
import { CardioItem, MobilityList, ProgressedLegend, SessionBlock } from "@/components/program-blocks";

export default async function PlanPage() {
  const { client } = await requireClient();
  const week = await getCurrentWeek(client.id);

  if (!week) {
    return (
      <>
        <PageHeader title="Your plan" />
        <Card className="text-center">
          <p className="font-medium text-ink">Your plan isn&apos;t live yet</p>
          <p className="mt-1 text-sm text-muted">Chirag will publish it soon — you&apos;ll see it here.</p>
        </Card>
      </>
    );
  }

  const sessionLabel = (id: string | null) => week.sessions.find((s) => s.id === id)?.label;
  const hasProgressions =
    week.sessions.some((s) => s.exercise_prescriptions.some((e) => e.progressed_fields.length)) ||
    week.cardio.some((c) => c.progressed_fields.length) ||
    week.mobility.some((m) => m.progressed_fields.length);

  return (
    <>
      <PageHeader eyebrow={week.phase_label ?? undefined} title={`Week ${week.week_number}`} />

      <div className="flex flex-col gap-4">
        {week.client_note && <Callout title="New this week">{week.client_note}</Callout>}

        {week.schedule.length > 0 && (
          <Card>
            <SectionTitle>Schedule</SectionTitle>
            <ul className="divide-y divide-line">
              {week.schedule.map((d) => {
                const cardio = week.cardio.filter((c) => c.day_number === d.day_number);
                const label = sessionLabel(d.session_id);
                return (
                  <li key={d.day_number} className="flex items-baseline gap-3 py-2 text-sm">
                    <span className="w-12 shrink-0 font-semibold text-ink">Day {d.day_number}</span>
                    <span className="flex flex-1 flex-wrap gap-x-3 gap-y-1">
                      {label && <span className="font-medium text-navy">{label}</span>}
                      {cardio.map((c) => (
                        <span key={c.id} className="text-[#9A5419]">{c.mode}</span>
                      ))}
                      {d.mobility_set && <span className="text-muted">Mobility {d.mobility_set}</span>}
                      {!label && cardio.length === 0 && !d.mobility_set && <span className="text-muted">Rest</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}

        {week.important_instructions.length > 0 && (
          <Card>
            <SectionTitle>Important</SectionTitle>
            <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm text-ink/90">
              {week.important_instructions.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ol>
          </Card>
        )}

        {hasProgressions && <ProgressedLegend />}

        {week.sessions.map((s) => (
          <Card key={s.id}>
            <SessionBlock session={s} />
            <Link
              href={`/session/${s.id}`}
              className="mt-4 block rounded-xl bg-navy py-2.5 text-center text-sm font-medium text-white"
            >
              Log {s.label}
            </Link>
          </Card>
        ))}

        {week.cardio.length > 0 && (
          <Card>
            <SectionTitle>Cardio</SectionTitle>
            <div className="flex flex-col gap-3 divide-y divide-line">
              {week.cardio.map((c) => (
                <div key={c.id} className="pt-3 first:pt-0">
                  {c.day_number && <p className="text-xs font-semibold text-muted">Day {c.day_number}</p>}
                  <CardioItem c={c} />
                </div>
              ))}
            </div>
          </Card>
        )}

        {(["A", "B"] as const).map((set) => {
          const items = week.mobility.filter((m) => m.set_label === set);
          if (!items.length) return null;
          return (
            <Card key={set}>
              <SectionTitle>Mobility · Set {set}</SectionTitle>
              <MobilityList items={items} />
            </Card>
          );
        })}
      </div>
    </>
  );
}
