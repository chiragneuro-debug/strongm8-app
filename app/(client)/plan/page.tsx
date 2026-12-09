import Link from "next/link";
import FreshData from "@/components/fresh-data";
import { requireClient } from "@/lib/auth";
import { dayOfWeek, getCurrentWeek, getWeekProgress, sessionDone, sessionPartial, todayIn } from "@/lib/program";
import { Card, PageHeader, Pill, SectionTitle } from "@/components/ui";
import { NewThisWeek, TabbedCard } from "@/components/plan-parts";
import { CardioLogger, MobilityDays, type CardioLog } from "@/components/loggers";
import { createClient } from "@/lib/supabase/server";
import type { ReactNode } from "react";
import { phaseWeeks } from "@/lib/phase-week";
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

  const todayDate = todayIn(client.timezone);
  const [progress, cardioLogsRes, phaseRes] = await Promise.all([
    getWeekProgress(client.id, week),
    week.cardio.length
      ? createClient()
          .from("cardio_logs")
          .select("id, cardio_prescription_id, duration_minutes, distance_km, avg_heart_rate, notes, created_at")
          .in("cardio_prescription_id", week.cardio.map((c) => c.id))
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as never[] }),
    // Which week of the phase this is ("Hypertrophy II · Week 3")
    createClient().from("weeks").select("id, week_number, phase_label, programs!inner ( client_id, is_active )").eq("programs.client_id", client.id).eq("programs.is_active", true).eq("status", "live"),
  ]);
  const today = dayOfWeek(week.start_date, todayDate);
  const cardioLog = (id: string) => ((cardioLogsRes.data ?? []) as (CardioLog & { cardio_prescription_id: string })[]).find((l) => l.cardio_prescription_id === id) ?? null;
  // Planned cardio is logged for its own day once that day has come, otherwise for today
  const cardioDate = (day: number | null) => {
    if (!day || !week.start_date) return todayDate;
    const d = new Date(week.start_date + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + day - 1);
    const iso = d.toISOString().slice(0, 10);
    return iso <= todayDate ? iso : todayDate;
  };
  const dayLabel = (iso: string) =>
    iso === todayDate ? "today" : new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z"));
  // Columns only for what this week has
  const hasCardio = week.cardio.some((c) => c.day_number);
  const hasMobility = week.schedule.some((d) => d.mobility_set);
  // Mobility done on that day (or, if the week has no start date, done at all this week)
  const mobilityDoneOn = (day: number, set: string) =>
    progress.mobilityDone.has(`${day}:${set}`) || (!week.start_date && progress.mobilityDone.has(`any:${set}`));
  const mobilityDays = (set: string) =>
    week.schedule.filter((d) => d.mobility_set === set && mobilityDoneOn(d.day_number, set)).map((d) => d.day_number);
  // The days a set is planned, from the start of the week up to today, to tick off
  const dateOfDay = (day: number) => {
    const d = new Date(week.start_date + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + day - 1);
    return d.toISOString().slice(0, 10);
  };
  const shortDay = (iso: string) =>
    iso === todayDate ? "Today" : new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z"));
  const mobilityTicks = (set: string) =>
    !week.start_date
      ? []
      : week.schedule
          .filter((d) => d.mobility_set === set && dateOfDay(d.day_number) <= todayDate)
          .map((d) => ({ day: d.day_number, date: dateOfDay(d.day_number), label: shortDay(dateOfDay(d.day_number)), done: mobilityDoneOn(d.day_number, set) }));
  const hasProgressions =
    week.sessions.some((s) => s.exercise_prescriptions.some((e) => e.progressed_fields.length)) ||
    week.cardio.some((c) => c.progressed_fields.length) ||
    week.mobility.some((m) => m.progressed_fields.length);

  return (
    <>
      <FreshData renderedAt={Date.now()} />
      <PageHeader eyebrow={phaseWeeks((phaseRes.data ?? []) as { id: string; week_number: number; phase_label: string | null }[]).get(week.id)?.title ?? week.phase_label ?? undefined} title={`Week ${week.week_number}`} />

      <div className="flex flex-col gap-4">
        {week.client_note && <NewThisWeek weekId={week.id}>{week.client_note}</NewThisWeek>}

        {week.schedule.length > 0 && (
          <Card>
            <SectionTitle>Schedule</SectionTitle>
              <ScheduleGrid
                today={today}
                rows={[
                  ...(hasMobility
                    ? [{
                        label: "Mobility",
                        cells: days.map((n) => {
                          const set = week.schedule.find((d) => d.day_number === n)?.mobility_set;
                          return set ? { text: set, tone: set === "A" ? "mobA" : "mobB", done: mobilityDoneOn(n, set) } : null;
                        }),
                      } satisfies GridRow]
                    : []),
                  {
                    label: "Resistance",
                    cells: days.map((n) => {
                      const id = week.schedule.find((d) => d.day_number === n)?.session_id;
                      const i = week.sessions.findIndex((x) => x.id === id);
                      return i >= 0 ? { text: String(i + 1), tone: "res", done: sessionDone(progress.sessions[id!]) } : null;
                    }),
                  } satisfies GridRow,
                  ...(hasCardio
                    ? [{
                        label: "Cardio",
                        cells: days.map((n) => {
                          const cs = week.cardio.map((c, i) => ({ c, i })).filter(({ c }) => c.day_number === n);
                          return cs.length ? { text: cs.map(({ i }) => i + 1).join(","), tone: "cardio", done: cs.every(({ c }) => progress.cardioDone.has(c.id)) } : null;
                        }),
                      } satisfies GridRow]
                    : []),
                ]}
              />
          </Card>
        )}


        {hasProgressions && <ProgressedLegend />}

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
              <MobilityDays clientId={client.id} weekId={week.id} setLabel={set} days={mobilityTicks(set)} />
            </Card>
          );
        })}

        {week.sessions.length > 0 && (
          <TabbedCard
            title="Resistance"
            tone="res"
            tabs={week.sessions.map((s, i) => {
              const sp = progress.sessions[s.id];
              return { label: String(i + 1), state: sessionDone(sp) ? "done" : sessionPartial(sp) ? "partial" : null };
            })}
            panels={week.sessions.map((s) => {
              const sp = progress.sessions[s.id];
              const done = sessionDone(sp);
              const partial = sessionPartial(sp);
              return (
                <div key={s.id}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-bold text-ink">{s.label}</h3>
                      {week.schedule.some((d) => d.session_id === s.id) && (
                        <p className="text-xs font-semibold text-muted">{week.schedule.filter((d) => d.session_id === s.id).map((d) => `Day ${d.day_number}`).join(", ")}</p>
                      )}
                      <p className="text-sm text-muted">
                        {s.exercise_prescriptions.length} exercises · {sp.total} sets{sp.logged > 0 && !done ? ` · ${sp.logged} logged` : ""}
                        {done && sp.logged < sp.total ? ` · ${sp.logged} logged` : ""}
                      </p>
                    </div>
                    {done ? <Pill tone="done">Completed ✓</Pill> : partial ? <Pill tone="amber">Partly logged</Pill> : <Pill tone="muted">Not started</Pill>}
                  </div>
                  <Link
                    href={`/session/${s.id}`}
                    className={`mt-3 block rounded-xl py-2.5 text-center text-sm font-medium ${done ? "border border-muted/50 text-muted" : partial ? "bg-amber text-white" : "bg-navy text-white"}`}
                  >
                    {done ? `Review ${s.label}` : partial ? `Complete logging ${s.label}` : `Log ${s.label}`}
                  </Link>
                  <Link href={`/progress/history#session-${s.order_index}`} className="mt-2 block text-center text-sm font-medium text-navy">
                    Past weeks of this session →
                  </Link>
                  {partial && (
                    <p className="mt-3 rounded-xl bg-amber-tint px-3 py-2 text-sm text-ink">
                      What you logged is saved. Log the rest, or mark the session complete if you skipped some on purpose.
                    </p>
                  )}
                  <div className="mt-4">
                    <SessionBlock session={s} logged={done ? undefined : progress.exercises} hideTitle />
                  </div>
                </div>
              );
            })}
          />
        )}

        {week.cardio.length > 0 && (
          <TabbedCard
            title="Cardio"
            tone="cardio"
            tabs={week.cardio.map((c, i) => ({ label: String(i + 1), state: progress.cardioDone.has(c.id) ? "done" : null }))}
            panels={week.cardio.map((c, i) => {
              const when = cardioDate(c.day_number);
              return (
                <div key={c.id}>
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-muted">Cardio {i + 1}{c.day_number ? ` · Day ${c.day_number}` : ""}</p>
                    {progress.cardioDone.has(c.id) ? <Pill tone="done">Done ✓</Pill> : <Pill tone="muted">Not done</Pill>}
                  </div>
                  <CardioItem c={c} />
                  <div className="mt-3 border-t border-line pt-1">
                    {!cardioLog(c.id) && <p className="mt-2 text-xs text-muted">Logs for {dayLabel(when)}. For a different day, use Cardio on Today.</p>}
                    <CardioLogger clientId={client.id} timezone={client.timezone} prescriptionId={c.id} mode={c.mode} existing={cardioLog(c.id)} date={when} />
                  </div>
                </div>
              );
            })}
          />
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
      </div>
    </>
  );
}

type GridCell = { text: string; tone: "mobA" | "mobB" | "res" | "cardio"; done: boolean } | null;
type GridRow = { label: string; cells: GridCell[] };
const TONES: Record<NonNullable<GridCell>["tone"], string> = {
  mobA: "bg-[#DCEBF5] text-[#1F5F8B]",
  mobB: "bg-[#ECE6F6] text-[#5B3F8C]",
  res: "bg-navy text-white",
  cardio: "bg-[#2F8F83] text-white",
};

/** Days across the top, one row each for mobility, resistance and cardio. */
function ScheduleGrid({ rows, today }: { rows: GridRow[]; today: number | null }) {
  return (
    <div>
      <div className="grid grid-cols-[4.6rem_repeat(7,minmax(0,1fr))] items-center gap-1">
        <span />
        {days.map((n) => (
          <span key={n} className={`rounded-md py-1 text-center text-xs font-semibold ${today === n ? "bg-navy-tint text-navy" : "text-muted"}`}>
            D{n}
          </span>
        ))}
        {rows.map((r) => (
          <Row key={r.label} row={r} />
        ))}
      </div>
      <p className="mt-2 text-[11px] text-muted">
        Numbers match the session and cardio tabs below. <span className="font-semibold text-done">✓</span> done.
      </p>
    </div>
  );
}

function Row({ row }: { row: GridRow }) {
  return (
    <>
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">{row.label}</span>
      {row.cells.map((c, i) =>
        c ? (
          <span key={i} className={`relative flex h-8 items-center justify-center rounded-md text-sm font-bold ${TONES[c.tone]}`}>
            {c.text}
            {c.done && <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-done text-[9px] text-white">✓</span>}
          </span>
        ) : (
          <span key={i} className="flex h-8 items-center justify-center rounded-md bg-paper text-sm text-line">–</span>
        )
      )}
    </>
  );
}

const days = [1, 2, 3, 4, 5, 6, 7];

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
