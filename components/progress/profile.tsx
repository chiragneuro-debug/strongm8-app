import { currentPhaseNote, standings, standingSummary, standingText, type PhaseNote } from "@/lib/phase-card";
import { Card, Pill, SectionTitle } from "@/components/ui";
import { LineChart, ScoreStrips, COLORS } from "@/components/charts";
import { adherence, firstWeighIn, startWeight, strengthPanels, weeklyWeights, wellbeing } from "@/lib/progress-calc";
import { ageOn, rateResult, type Rating, type Sex } from "@/lib/norms";
import type { AssessmentRow, ClientMeta } from "@/lib/progress-data";
import type { ProgressData } from "@/lib/progress-calc";
import { eventMarkers, KIND_NAME, type LifeEvent } from "@/lib/life-events";
import { goalSummary, goalViews, VERDICT_LABEL, type Goal, type GoalView } from "@/lib/goals";
import { GoalList } from "@/components/progress/goal-bars";
import Timeline from "@/components/progress/timeline";
import { timeline, type Pin } from "@/lib/timeline";

type Result = AssessmentRow["assessment_results"][number];
type Target = { id: string; from_week: number; description: string; status: string };

const toneClass: Record<Rating["tone"], string> = { good: "bg-navy-tint text-navy", ok: "bg-paper text-ink", low: "bg-amber-tint text-[#9A5419]" };
const fmtDate = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const firstLast = (assessments: AssessmentRow[], match: (t: string) => boolean) => {
  const vals = assessments
    .flatMap((a) => a.assessment_results.filter((r) => match(r.test_name.toLowerCase()) && r.value_numeric != null).map((r) => ({ n: a.number, v: Number(r.value_numeric), unit: r.unit, on: r.tested_on ?? a.data_entry_date })))
    .sort((a, b) => a.n - b.n);
  return vals.length ? { first: vals[0], last: vals[vals.length - 1] } : null;
};

const shortDate = (d: string) => {
  const x = new Date(d + "T12:00:00Z");
  return x.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(x.getUTCFullYear() !== new Date().getUTCFullYear() ? { year: "numeric" } : {}) });
};

/** `on`: when the current value was measured; `since`: when the starting value was */
function Tile({ label, from, to, unit, goodWhenDown, on, since }: { label: string; from: number; to: number; unit: string; goodWhenDown?: boolean; on?: string | null; since?: string | null }) {
  const r1 = (x: number) => Math.round(x * 10) / 10;
  const d = r1(to - from);
  const good = goodWhenDown === undefined ? null : goodWhenDown ? d < 0 : d > 0;
  return (
    <div className="rounded-xl bg-paper p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 text-lg font-bold text-ink">
        {r1(to)}
        <span className="text-sm font-medium text-muted"> {unit}</span>
      </p>
      <p className="text-xs" style={{ color: d === 0 || good === null ? COLORS.MUTED : good ? COLORS.NAVY : COLORS.AMBER }}>
        {d === 0 ? "No change" : `${d > 0 ? "+" : ""}${d} since ${since ? shortDate(since) : "start"} (${r1(from)})`}
      </p>
      {on && <p className="text-xs text-muted">{on}</p>}
    </div>
  );
}

const GOAL_NAME: Record<string, string> = { weight: "Weight", body_fat: "Body fat", lean_mass: "Lean mass", workouts: "Workouts done" };
const GOOD = new Set(["met", "reached", "on_track"]);

/** One live goal in the strip at the top: what it measures, the verdict, and the numbers. */
function VerdictChip({ v, coach }: { v: GoalView; coach: boolean }) {
  const g = v.goal;
  const name = GOAL_NAME[g.metric ?? ""] ?? ((g.metric === "lift" || g.metric === "test") && g.metric_ref ? g.metric_ref : g.description);
  const good = GOOD.has(v.verdict), behind = v.verdict === "behind";
  const label = !coach && v.verdict === "cant_tell" && g.metric !== "weight" && g.metric !== "workouts" && g.metric !== "lift" ? "Needs a retest" : VERDICT_LABEL[v.verdict];
  const unit = g.unit ? (g.unit === "%" ? "%" : ` ${g.unit}`) : "";
  return (
    <li className={`min-w-0 rounded-xl border-l-4 bg-paper px-3 py-2 ${good ? "border-done" : behind ? "border-amber" : "border-line"}`}>
      <p className="line-clamp-2 text-xs text-muted">{name}</p>
      <p className={`text-sm font-semibold ${good ? "text-done" : behind ? "text-[#9A5419]" : "text-ink"}`}>{label}</p>
      <p className="truncate text-xs text-muted">
        {v.current != null && g.target_num != null ? `${Math.round(v.current * 10) / 10} of ${g.target_num}${unit}` : g.target_num != null ? `Target ${g.target_num}${unit}` : v.note}
      </p>
    </li>
  );
}

export default function ProfileView({
  client,
  data,
  assessments,
  goals,
  blockTargets,
  phaseNotes = [],
  coach = false,
  coachExtras,
  goalsSlot,
  events = [],
  pins = [],
}: {
  client: ClientMeta;
  data: ProgressData;
  assessments: AssessmentRow[];
  goals: Goal[];
  blockTargets: Target[];
  /** the phase notes and plan goals saved at phase reviews (migration 0055) */
  phaseNotes?: PhaseNote[];
  coach?: boolean;
  coachExtras?: React.ReactNode;
  /** Coach only: the goals editor and "Working through", in place of the read-only goals card */
  goalsSlot?: React.ReactNode;
  /** Coach only: life events marked on the charts */
  events?: LifeEvent[];
  /** Milestones the coach pinned by hand */
  pins?: Pin[];
}) {
  const marks = coach ? eventMarkers(events, data.weeks) : [];
  const markers = marks.map(({ from, to, tag }) => ({ from, to, tag }));
  const unit = data.unit;
  const weekly = weeklyWeights(data);
  const start = startWeight(data);
  const latestWeek = weekly[weekly.length - 1] ?? null;
  const now = latestWeek?.avg ?? null;
  const startOn = firstWeighIn(data)?.log_date ?? null;
  const measured = (d: string | null) => (d ? `Measured ${shortDate(d)}` : null);
  const panels = strengthPanels(data);
  const adh = adherence(data);
  const wb = wellbeing(data);
  const today = new Date().toISOString().slice(0, 10);
  const views = goalViews(goals, data, assessments, today);
  // The strip at the top: the live measured goals (three at most) and where each stands
  const strip = views.filter((v) => !v.goal.closed_on && !v.goal.outcome && v.goal.metric).slice(0, 3);
  const summary = goalSummary(strip);
  const cantTell = summary?.cantTell ?? 0;
  const trainingDays = new Set(data.sets.map((s) => s.session_date)).size;

  const bf = firstLast(assessments, (t) => t.includes("body fat"));
  const lean = firstLast(assessments, (t) => t.includes("lean body mass") || t.includes("lean mass"));
  const visceral = firstLast(assessments, (t) => t.includes("visceral"));
  const weeksDone = data.weeks.length;
  // This phase: the newest targets, note and goals whose first week is live. What Chirag has
  // saved for a phase that has not started stays out of sight until its Week 1 is published.
  const liveNos = data.weeks.map((w) => w.week_number);
  const latestLive = liveNos.length ? Math.max(...liveNos) : 0;
  const started = blockTargets.filter((t) => t.from_week <= latestLive);
  const activeBlock = started.length ? Math.max(...started.map((t) => t.from_week)) : null;
  const nextTargets = blockTargets.filter((t) => t.from_week === activeBlock);
  const phaseNote = currentPhaseNote(phaseNotes, liveNos);
  // the note and goals belong to the phase running now: not shown once a later block of targets has started
  const thisPhase = phaseNote && latestLive <= phaseNote.from_week + 3 && (activeBlock == null || activeBlock <= phaseNote.from_week) ? phaseNote : null;
  // the lifts the phase plan is progressing; entries saved before 19 December 2026 (typed % goals) are not read
  const stand = thisPhase ? standings((thisPhase.goals ?? []).filter((g) => g.kind === "lift" || g.kind === "note"), data, thisPhase.from_week, today) : [];
  const liftsLine = standingSummary(stand);
  const phaseTitle = data.weeks.find((w) => w.week_number === latestLive)?.phase_label?.trim() || null;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <p className="text-sm text-muted">
          {[client.phase, client.nutrition_phase ? `Nutrition: ${client.nutrition_phase}` : null, client.main_goal ? `Goal: ${client.main_goal}` : null].filter(Boolean).join(" · ")}
        </p>
        <p className="mt-1 text-sm text-ink">
          {weeksDone} week{weeksDone === 1 ? "" : "s"} of training{client.current_week ? `, now on Week ${client.current_week}` : ""}.
        </p>
        {strip.length > 0 && (
          <div className="mt-3">
            {summary && (
              <p className="text-sm font-semibold text-ink">
                {summary.text}
                {cantTell > 0 && <span className="font-normal text-muted">, {cantTell} can&apos;t tell yet</span>}
              </p>
            )}
            <ul className="mt-2 grid gap-2 sm:grid-cols-3">
              {strip.map((v) => (
                <VerdictChip key={v.goal.id} v={v} coach={coach} />
              ))}
            </ul>
          </div>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2">
          {start != null && now != null && <Tile label="Weight (weekly avg)" from={start} to={now} unit={unit} goodWhenDown={data.targetWeight != null ? data.targetWeight < start : undefined} since={startOn} on={latestWeek ? `Week ${latestWeek.week}, last weigh-in ${shortDate(latestWeek.last)}` : null} />}
          {bf && bf.first.n !== bf.last.n && <Tile label="Body fat" from={bf.first.v} to={bf.last.v} unit="%" goodWhenDown since={bf.first.on} on={measured(bf.last.on)} />}
          {lean && lean.first.n !== lean.last.n && <Tile label="Lean mass" from={lean.first.v} to={lean.last.v} unit={lean.last.unit ?? "kg"} goodWhenDown={false} since={lean.first.on} on={measured(lean.last.on)} />}
          {visceral && visceral.first.n !== visceral.last.n && <Tile label="Visceral fat" from={visceral.first.v} to={visceral.last.v} unit={visceral.last.unit ?? ""} goodWhenDown since={visceral.first.on} on={measured(visceral.last.on)} />}
          {adh.sessions.pct != null && (
            <div className="rounded-xl bg-paper p-3">
              <p className="text-xs text-muted">Workouts done</p>
              <p className="mt-0.5 text-lg font-bold text-ink">{adh.sessions.pct}%</p>
              <p className="text-xs text-muted">Last {adh.weeks} weeks</p>
            </div>
          )}
        </div>
      </Card>

      {(nextTargets.length > 0 || thisPhase?.note || stand.length > 0) && (
        <Card>
          <SectionTitle aside={phaseTitle ? <span className="text-xs text-muted">{phaseTitle}</span> : undefined}>This phase</SectionTitle>
          {thisPhase?.note && <p className="mb-3 whitespace-pre-line text-sm text-ink">{thisPhase.note}</p>}
          {nextTargets.length > 0 && (
            <>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Targets</p>
              <ul className="flex flex-col gap-1.5 text-sm text-ink">
                {nextTargets.map((t) => (
                  <li key={t.id} className="flex items-start justify-between gap-2">
                    <span>{t.description}</span>
                    {t.status !== "active" && <Pill tone={t.status === "met" ? "navy" : "muted"}>{t.status === "met" ? "Met" : t.status === "partly" ? "Partly" : "Not yet"}</Pill>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {stand.length > 0 && (
            <>
              <p className={`mb-1 text-xs font-semibold uppercase tracking-wide text-muted ${nextTargets.length ? "mt-3" : ""}`}>{liftsLine ? "Main lifts" : "Goals"}</p>
              {liftsLine ? (
                <>
                  <p className="text-sm text-ink">{liftsLine}</p>
                  {/* a line a lift is long on a phone: the count first, each lift on a tap */}
                  <details className="mt-1">
                    <summary className="cursor-pointer text-sm font-medium text-navy">Each lift</summary>
                    <ul className="mt-1 flex flex-col gap-1 text-sm text-ink">
                      {stand.map((x, i) => (
                        <li key={i} className="break-words">
                          <span className="font-medium">{x.goal.exercise}:</span> {standingText(x)}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1 text-xs text-muted">Est. 1RM is worked out from your best set. A phase starts light on purpose, so a lift is only called level or down once Week 4, which ends on a rep test, is logged.</p>
                  </details>
                </>
              ) : (
                <ul className="flex flex-col gap-1 text-sm text-ink">
                  {stand.map((x, i) => (
                    <li key={i} className="break-words">
                      <span className="font-medium">{x.goal.exercise}:</span> {standingText(x)}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {(activeBlock != null || thisPhase) && <p className="mt-2 text-xs text-muted">From Week {thisPhase?.from_week ?? activeBlock}.</p>}
        </Card>
      )}

      {goalsSlot ??
        (goals.length > 0 && (
          <Card>
            <SectionTitle>Goals</SectionTitle>
            <GoalList views={views} />
          </Card>
        ))}

      <Timeline months={timeline({ data, assessments, goals, panels, events: coach ? events : [], pins, today })} unit={unit} coach={coach} note={trainingDays >= 10 ? `${trainingDays} training days logged across ${weeksDone} week${weeksDone === 1 ? "" : "s"}.` : undefined} />

      {weekly.length > 1 && (
        <Card>
          <SectionTitle>Weight over time</SectionTitle>
          <LineChart
            series={[{ name: "Weekly average", points: weekly.map((w) => ({ x: w.week, y: w.avg })) }]}
            refLines={[...(start != null ? [{ y: start, label: `Start ${start}` }] : []), ...(data.targetWeight != null ? [{ y: data.targetWeight, label: `Target ${data.targetWeight}`, color: COLORS.NAVY }] : [])]}
            markers={markers}
          />
          <p className="mt-1 text-xs text-muted">Weekly average, {unit}.</p>
          {marks.length > 0 && (
            <ol className="mt-2 flex flex-col gap-0.5 text-xs text-muted">
              {marks.map((m) => (
                <li key={m.tag}>
                  <span className="font-semibold text-[#9A5419]">{m.tag}</span> {m.event.label} ({KIND_NAME[m.event.kind] ?? m.event.kind}, {fmtDate(m.event.starts_on)}{m.event.ends_on ? ` to ${fmtDate(m.event.ends_on)}` : ""})
                </li>
              ))}
            </ol>
          )}
        </Card>
      )}

      <Card>
        <SectionTitle>Strength</SectionTitle>
        <p className="-mt-1 mb-3 text-xs text-muted">Estimated 1-rep max from your logged sets (12 reps or fewer), {unit}. A new exercise starts a new line.</p>
        <div className="flex flex-col gap-5">
          {panels.map((p) => {
            if (!p.points.length) return null;
            const series = p.exercises.map((ex, i) => ({
              name: ex,
              color: i % 2 ? COLORS.LIGHT : COLORS.NAVY,
              points: p.points.map((pt) => ({ x: pt.week, y: pt.exercise === ex ? pt.e1rm : null })),
            }));
            const first = p.points[0], last = p.points[p.points.length - 1];
            return (
              <div key={p.label}>
                <p className="text-sm font-semibold text-ink">{p.label}</p>
                <LineChart series={series} height={130} markers={markers} />
                <p className="text-xs text-muted">
                  {p.exercises.length > 1 ? `${p.exercises.join(" → ")}. ` : `${p.exercises[0]}. `}
                  {first.exercise === last.exercise && last.week !== first.week ? `${first.e1rm} → ${last.e1rm} ${unit}.` : `Latest: ${last.e1rm} ${unit} (${last.best}).`}
                </p>
              </div>
            );
          })}
          {panels.every((p) => !p.points.length) && <p className="text-sm text-muted">Log a few weighted sets and this fills in.</p>}
        </div>
      </Card>

      <Card>
        <SectionTitle>Consistency (last {adh.weeks} weeks)</SectionTitle>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          {[
            ["Workouts", adh.sessions],
            ["Cardio", adh.cardio],
            ["Days with calories logged", adh.calories],
            ["Logged days on calorie target", adh.onTarget],
          ].map(([l, v]) => {
            const x = v as { done: number; of: number; pct: number | null };
            if (!x.of) return null;
            return (
              <div key={l as string}>
                <dt className="text-xs text-muted">{l as string}</dt>
                <dd className="font-semibold text-ink">
                  {x.pct}% <span className="font-normal text-muted">({x.done}/{x.of})</span>
                </dd>
              </div>
            );
          })}
        </dl>
      </Card>

      {wb.length > 1 && (() => {
        const last = wb.slice(-12);
        return (
          <Card>
            <SectionTitle aside={<span className="text-xs text-muted">last {last.length} check-ins, out of 5</span>}>How you&apos;ve been feeling</SectionTitle>
            <ScoreStrips
              weeks={last.map((w) => w.week)}
              scores={[
                { label: "Workouts", values: last.map((w) => w.performance) },
                { label: "Sleep", values: last.map((w) => w.sleep) },
                { label: "Energy", values: last.map((w) => w.energy) },
              ]}
              done={[
                { label: "Resistance", values: last.map((w) => w.resistance) },
                { label: "Cardio", values: last.map((w) => w.cardio) },
                { label: "Mobility", values: last.map((w) => w.mobility) },
              ].filter((r) => r.values.some(Boolean))}
            />
          </Card>
        );
      })()}

      <TestsCard client={client} assessments={assessments} coach={coach} />

      {coachExtras}
    </div>
  );
}

/**
 * Tests: the first result of each against the latest. `skip` leaves sections
 * out (the phase review leaves bloods to the profile).
 */
export function TestsCard({ client, assessments, coach = false, skip = [], bare = false }: { client: ClientMeta; assessments: AssessmentRow[]; coach?: boolean; skip?: string[]; /** no card or title around it */ bare?: boolean }) {
  const baseline = assessments[0];
  if (!baseline) return null;
  const today = new Date().toISOString().slice(0, 10);
  const sex: Sex = client.sex === "male" || client.sex === "female" ? client.sex : (client.sex ?? "").toLowerCase().startsWith("m") ? "male" : (client.sex ?? "").toLowerCase().startsWith("f") ? "female" : null;
  const age = ageOn(client.date_of_birth, today);
  const latestFor = (test: string, from: AssessmentRow) => {
    for (const a of [...assessments].reverse()) {
      if (a === from) break;
      const r = a.assessment_results.find((x) => x.test_name === test && (x.value ?? "").trim());
      if (r) return { a, r };
    }
    return null;
  };
  const rated = (x: Result, on: string | null) => rateResult(x.test_name, x.value, x.value_numeric, x.unit, ageOn(client.date_of_birth, on ?? today), sex);
  // Each test's first result, wherever it is: a blood test or scan first sent after Assessment #1 still shows
  const firsts = new Map<string, { a: AssessmentRow; r: Result }>();
  for (const a of assessments)
    for (const r of [...a.assessment_results].sort((x, y) => x.order_index - y.order_index))
      if ((r.value ?? "").trim() && !skip.includes(r.section) && !firsts.has(r.test_name)) firsts.set(r.test_name, { a, r });
  const rows = Array.from(firsts.values())
    .map(({ a: base, r }) => {
      const l = latestFor(r.test_name, base);
      const rBase = rated(r, r.tested_on ?? base.data_entry_date);
      const rNow = l ? rated(l.r, l.r.tested_on ?? l.a.data_entry_date) : null;
      // Blood results are rated for the coach only: a label like "diabetes range" needs a conversation, not a badge.
      const shown = !coach && r.section === "Bloods" ? null : rNow ?? rBase;
      return { r, l, shown };
    });
  const sections = (xs: typeof rows) => Array.from(new Set(xs.map((x) => x.r.section)));
  const retested = rows.filter((x) => x.l);
  const once = rows.filter((x) => !x.l);
  const pill = (x: (typeof rows)[number]) => x.shown && <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${toneClass[x.shown.tone]}`}>{x.shown.label}</span>;
  const single = (xs: typeof rows) =>
    sections(xs).map((section) => (
      <div key={section} className="mb-3">
        <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">{section}</p>
        <ul className="flex flex-col gap-1.5 text-sm">
          {xs
            .filter((x) => x.r.section === section)
            .map((x) => (
              <li key={x.r.test_name} className="flex items-start justify-between gap-2">
                <span className="min-w-0 text-ink">
                  {x.r.test_name}
                  <span className="block text-xs text-muted">
                    {x.r.value}
                    {coach && x.shown ? ` · ${x.shown.source}` : ""}
                  </span>
                </span>
                {pill(x)}
              </li>
            ))}
        </ul>
      </div>
    ));
  const Frame = bare ? "div" : Card;
  return (
    <Frame>
      {!bare && <SectionTitle>{retested.length ? "Tests: before and after" : "Where you started"}</SectionTitle>}
      {(age === null || sex === null) && (
        <p className="mb-2 text-xs text-muted">{coach ? "Add date of birth and sex under Notes & details to compare fitness tests with norms." : "Comparisons with norms appear once Chirag adds your age and sex."}</p>
      )}
      {retested.length > 0 &&
        sections(retested).map((section) => (
          <div key={section} className="mb-4">
            <div className="mb-1 grid grid-cols-[minmax(0,1fr)_6rem_6rem] gap-x-3 text-xs font-semibold uppercase tracking-wider text-muted">
              <span>{section}</span>
              <span className="text-right">Before</span>
              <span className="text-right">After</span>
            </div>
            <ul className="flex flex-col divide-y divide-line text-sm">
              {retested
                .filter((x) => x.r.section === section)
                .map((x) => (
                  <li key={x.r.test_name} className="py-1.5">
                    <div className="grid grid-cols-[minmax(0,1fr)_6rem_6rem] items-baseline gap-x-3">
                      <span className="min-w-0 text-ink">{x.r.test_name}</span>
                      <span className="break-words text-right text-muted">{x.r.value}</span>
                      <span className={`break-words text-right ${changeClass(x.r.test_name, x.r.value, x.l!.r.value) || "text-ink"}`}>{x.l!.r.value}</span>
                    </div>
                    {(x.shown || x.l!.r.tested_on || x.l!.a.data_entry_date) && (
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <span className="text-xs text-muted">
                          {(() => {
                            const on = x.l!.r.tested_on ?? x.l!.a.data_entry_date;
                            return `${on ? `Retested ${fmtDate(on)}` : ""}${coach && x.shown ? `${on ? " · " : ""}${x.shown.source}` : ""}`;
                          })()}
                        </span>
                        {pill(x)}
                      </div>
                    )}
                  </li>
                ))}
            </ul>
          </div>
        ))}
      {retested.length > 0 && once.length > 0 ? (
        <details className="mb-3">
          <summary className="cursor-pointer text-sm font-medium text-navy">
            Not retested yet ({once.length} test{once.length === 1 ? "" : "s"})
          </summary>
          <div className="mt-3">{single(once)}</div>
        </details>
      ) : (
        single(once)
      )}
      <p className="text-xs text-muted">
        Baseline {baseline.data_entry_date ? fmtDate(baseline.data_entry_date) : `#${baseline.number}`}
        {(() => {
          // Bloods/DEXA-only rounds aren't fitness retests: name them separately
          const later = assessments.slice(1);
          const when = (a: AssessmentRow) => (a.data_entry_date ? fmtDate(a.data_entry_date) : `#${a.number}`);
          const fitness = later.filter((a) => a.is_full_fitness).at(-1);
          const labs = later.filter((a) => !a.is_full_fitness).at(-1);
          return `${fitness ? `; latest retest ${when(fitness)}` : ""}${labs ? `; latest blood tests or scan ${when(labs)}` : ""}`;
        })()}
        .
      </p>
    </Frame>
  );
}

// Green when a retest moved the right way, amber when the wrong way; plain when
// "better" depends on the person (e.g. weight) or the value isn't a number.
const HIGHER_BETTER = /push|curl|pull|jump|reach|lean|bone|vo2|balke|plank|12.?minute|cooper|bench press|squat|chin/i;
const LOWER_BETTER = /body fat|visceral|waist|resting heart/i;
function changeClass(test: string, before: string | null, after: string | null) {
  const n = (v: string | null) => {
    const m = (v ?? "").replace(/,/g, "").match(/-?\d+(\.\d+)?/);
    return m ? Number(m[0]) : null;
  };
  const a = n(before), b = n(after);
  if (a === null || b === null || a === b) return "";
  const dir = LOWER_BETTER.test(test) ? -1 : HIGHER_BETTER.test(test) ? 1 : 0;
  if (!dir) return "font-medium text-ink";
  return (b - a) * dir > 0 ? "font-semibold text-done" : "font-semibold text-[#9A5419]";
}
