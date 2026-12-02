import Link from "next/link";
import FreshData from "@/components/fresh-data";
import { requireClient } from "@/lib/auth";
import { dayOfWeek, getCurrentWeek, getWeekProgress, sessionDone, sessionPartial, todayIn } from "@/lib/program";
import { Callout, Card, PageHeader, Pill, SectionTitle } from "@/components/ui";
import type { ReactNode } from "react";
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

  const progress = await getWeekProgress(client.id, week);
  const today = dayOfWeek(week.start_date, todayIn(client.timezone));
  // Columns only for what this week has
  const hasCardio = week.cardio.some((c) => c.day_number);
  const hasMobility = week.schedule.some((d) => d.mobility_set);
  const cols = hasCardio && hasMobility ? "grid-cols-[2.6rem_1fr_1fr_4.2rem]" : hasCardio || hasMobility ? "grid-cols-[2.6rem_1fr_1fr]" : "grid-cols-[2.6rem_1fr]";
  const todaysSession = week.schedule.find((d) => d.day_number === today)?.session_id ?? null;
  const sessionLabel = (id: string | null) => week.sessions.find((s) => s.id === id)?.label;
  // Mobility done on that day (or, if the week has no start date, done at all this week)
  const mobilityDoneOn = (day: number, set: string) =>
    progress.mobilityDone.has(`${day}:${set}`) || (!week.start_date && progress.mobilityDone.has(`any:${set}`));
  const mobilityDays = (set: string) =>
    week.schedule.filter((d) => d.mobility_set === set && mobilityDoneOn(d.day_number, set)).map((d) => d.day_number);
  const hasProgressions =
    week.sessions.some((s) => s.exercise_prescriptions.some((e) => e.progressed_fields.length)) ||
    week.cardio.some((c) => c.progressed_fields.length) ||
    week.mobility.some((m) => m.progressed_fields.length);

  return (
    <>
      <FreshData renderedAt={Date.now()} />
      <PageHeader eyebrow={week.phase_label ?? undefined} title={`Week ${week.week_number}`} />

      <div className="flex flex-col gap-4">
        {week.client_note && <Callout title="New this week">{week.client_note}</Callout>}

        {week.schedule.length > 0 && (
          <Card>
            <Fold title="Schedule" hint={`${week.schedule.length} days`}>
            <p className="mb-2 text-right text-xs text-muted">✓ done</p>
            <div className="-mx-1 text-sm">
              <div className={`grid ${cols} gap-x-2 px-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted`}>
                <span>Day</span>
                <span>Resistance</span>
                {hasCardio && <span>Cardio</span>}
                {hasMobility && <span>Mobility</span>}
              </div>
              {week.schedule.map((d) => {
                const cardio = week.cardio.filter((c) => c.day_number === d.day_number);
                const label = sessionLabel(d.session_id);
                const sp = d.session_id ? progress.sessions[d.session_id] : undefined;
                const isToday = today === d.day_number;
                return (
                  <div
                    key={d.day_number}
                    className={`grid ${cols} items-start gap-x-2 rounded-lg border-t border-line px-1 py-2 first-of-type:border-0 ${isToday ? "bg-navy-tint" : ""}`}
                  >
                    <span className="font-semibold text-ink">
                      D{d.day_number}
                      {isToday && <span className="block text-[10px] font-medium uppercase text-navy">Today</span>}
                    </span>
                    <span>
                      {label ? (
                        <Item done={sessionDone(sp)} note={sp && sp.logged > 0 && !sessionDone(sp) ? `${sp.logged}/${sp.total} sets` : undefined}>
                          {label}
                        </Item>
                      ) : (
                        <Dash />
                      )}
                    </span>
                    {hasCardio && (
                      <span className="flex flex-col gap-0.5">
                        {cardio.length ? cardio.map((c) => <Item key={c.id} done={progress.cardioDone.has(c.id)}>{c.mode}</Item>) : <Dash />}
                      </span>
                    )}
                    {hasMobility && (
                      <span>
                        {d.mobility_set ? <Item done={mobilityDoneOn(d.day_number, d.mobility_set)}>Set {d.mobility_set}</Item> : <Dash />}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            </Fold>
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

        {week.sessions.map((s) => {
          const sp = progress.sessions[s.id];
          const done = sessionDone(sp);
          const partial = sessionPartial(sp);
          return (
            <Card key={s.id} className={done ? "bg-paper opacity-60" : partial ? "border-amber/60" : ""}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-lg font-bold text-ink">{s.label}</h3>
                  <p className="text-sm text-muted">
                    {s.exercise_prescriptions.length} exercises · {sp.total} sets{sp.logged > 0 && !done ? ` · ${sp.logged} logged` : ""}
                    {done && sp.logged < sp.total ? ` · ${sp.logged} logged` : ""}
                  </p>
                </div>
                {done ? <Pill tone="done">Completed ✓</Pill> : partial ? <Pill tone="amber">Partly logged</Pill> : <Pill tone="muted">Not started</Pill>}
              </div>
              {partial && (
                <p className="mt-3 rounded-xl bg-amber-tint px-3 py-2 text-sm text-ink">
                  What you logged is saved. Log the rest, or mark the session complete if you skipped some on purpose.
                </p>
              )}
              <details className="group mt-2" open={!done && !partial && s.id === todaysSession}>
                <summary className="flex cursor-pointer list-none items-center gap-1 py-1 text-sm font-medium text-navy">
                  <span className="group-open:hidden">Show exercises</span>
                  <span className="hidden group-open:inline">Hide exercises</span>
                  <span className="transition group-open:rotate-90">›</span>
                </summary>
                <div className="mt-2">
                  <SessionBlock session={s} logged={done ? undefined : progress.exercises} hideTitle />
                </div>
              </details>
              <Link
                href={`/session/${s.id}`}
                className={`mt-3 block rounded-xl py-2.5 text-center text-sm font-medium ${done ? "border border-muted/50 text-muted" : partial ? "bg-amber text-white" : "bg-navy text-white"}`}
              >
                {done ? `Review ${s.label}` : partial ? `Complete logging ${s.label}` : `Log ${s.label}`}
              </Link>
            </Card>
          );
        })}

        {week.cardio.length > 0 && (
          <Card>
            <SectionTitle>Cardio</SectionTitle>
            <div className="flex flex-col gap-3 divide-y divide-line">
              {week.cardio.map((c) => (
                <div key={c.id} className="pt-3 first:pt-0">
                  <div className="flex items-center justify-between">
                    {c.day_number ? <p className="text-xs font-semibold text-muted">Day {c.day_number}</p> : <span />}
                    {progress.cardioDone.has(c.id) ? <Pill tone="done">Done ✓</Pill> : <Pill tone="muted">Not done</Pill>}
                  </div>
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
              <Fold
                title={`Mobility · Set ${set}`}
                hint={`${items.length} exercise${items.length === 1 ? "" : "s"}`}
                aside={
                  mobilityDays(set).length ? (
                    <Pill tone="done">Done Day {mobilityDays(set).join(", ")} ✓</Pill>
                  ) : week.start_date ? undefined : progress.mobilityDone.has(`any:${set}`) ? <Pill tone="done">Done ✓</Pill> : undefined
                }
              >
                <MobilityList items={items} />
              </Fold>
            </Card>
          );
        })}
      </div>
    </>
  );
}

/** A card section that starts folded: title (and anything beside it) with Show / Hide. */
function Fold({ title, hint, aside, children }: { title: string; hint: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
        <span className="flex flex-wrap items-center gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">{title}</h2>
          {aside}
        </span>
        <span className="shrink-0 text-sm font-medium text-navy">
          <span className="group-open:hidden">{hint} · Show</span>
          <span className="hidden group-open:inline">Hide</span>
        </span>
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

function Item({ done, note, children }: { done: boolean; note?: string; children: ReactNode }) {
  return (
    <span className={`block leading-snug ${done ? "text-muted" : "font-medium text-ink"}`}>
      {done && <span className="mr-1 font-bold text-done">✓</span>}
      {children}
      {note && <span className="block text-[11px] font-normal text-[#9A5419]">{note}</span>}
    </span>
  );
}

function Dash() {
  return <span className="text-line">–</span>;
}
