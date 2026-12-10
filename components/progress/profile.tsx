import { Card, Pill, SectionTitle } from "@/components/ui";
import { LineChart, ScoreStrips, COLORS } from "@/components/charts";
import { adherence, milestones, phaseJourney, startWeight, strengthPanels, weeklyWeights, wellbeing } from "@/lib/progress-calc";
import { ageOn, rateResult, type Rating, type Sex } from "@/lib/norms";
import type { AssessmentRow, ClientMeta } from "@/lib/progress-data";
import type { ProgressData } from "@/lib/progress-calc";
import { eventMarkers, KIND_NAME, type LifeEvent } from "@/lib/life-events";

type Goal = { id: string; description: string; target_value: string | null; status: string; horizon: string | null; category: string | null; evidence: string | null; order_index?: number };
type Target = { id: string; from_week: number; description: string; status: string };

const toneClass: Record<Rating["tone"], string> = { good: "bg-navy-tint text-navy", ok: "bg-paper text-ink", low: "bg-amber-tint text-[#9A5419]" };
const fmtDate = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const firstLast = (assessments: AssessmentRow[], match: (t: string) => boolean) => {
  const vals = assessments
    .flatMap((a) => a.assessment_results.filter((r) => match(r.test_name.toLowerCase()) && r.value_numeric != null).map((r) => ({ n: a.number, v: Number(r.value_numeric), unit: r.unit })))
    .sort((a, b) => a.n - b.n);
  return vals.length ? { first: vals[0], last: vals[vals.length - 1] } : null;
};

function Tile({ label, from, to, unit, goodWhenDown }: { label: string; from: number; to: number; unit: string; goodWhenDown?: boolean }) {
  const d = Math.round((to - from) * 10) / 10;
  const good = goodWhenDown === undefined ? null : goodWhenDown ? d < 0 : d > 0;
  return (
    <div className="rounded-xl bg-paper p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 text-lg font-bold text-ink">
        {to}
        <span className="text-sm font-medium text-muted"> {unit}</span>
      </p>
      <p className="text-xs" style={{ color: d === 0 || good === null ? COLORS.MUTED : good ? COLORS.NAVY : COLORS.AMBER }}>
        {d === 0 ? "No change" : `${d > 0 ? "+" : ""}${d} since start (${from})`}
      </p>
    </div>
  );
}

export default function ProfileView({
  client,
  data,
  assessments,
  goals,
  blockTargets,
  coach = false,
  coachExtras,
  events = [],
}: {
  client: ClientMeta;
  data: ProgressData;
  assessments: AssessmentRow[];
  goals: Goal[];
  blockTargets: Target[];
  coach?: boolean;
  coachExtras?: React.ReactNode;
  /** Coach only: life events marked on the charts */
  events?: LifeEvent[];
}) {
  const marks = coach ? eventMarkers(events, data.weeks) : [];
  const markers = marks.map(({ from, to, tag }) => ({ from, to, tag }));
  const unit = data.unit;
  const weekly = weeklyWeights(data);
  const start = startWeight(data);
  const now = weekly[weekly.length - 1]?.avg ?? null;
  const panels = strengthPanels(data);
  const phases = phaseJourney(data.weeks);
  const adh = adherence(data);
  const wb = wellbeing(data);
  const ms = milestones(data, panels);
  const sex: Sex = client.sex === "male" || client.sex === "female" ? client.sex : (client.sex ?? "").toLowerCase().startsWith("m") ? "male" : (client.sex ?? "").toLowerCase().startsWith("f") ? "female" : null;
  const today = new Date().toISOString().slice(0, 10);
  const age = ageOn(client.date_of_birth, today);

  const bf = firstLast(assessments, (t) => t.includes("body fat"));
  const lean = firstLast(assessments, (t) => t.includes("lean body mass") || t.includes("lean mass"));
  const visceral = firstLast(assessments, (t) => t.includes("visceral"));
  const weeksDone = data.weeks.length;
  const activeBlock = blockTargets.length ? Math.max(...blockTargets.map((t) => t.from_week)) : null;
  const nextTargets = blockTargets.filter((t) => t.from_week === activeBlock);

  const baseline = assessments[0];
  const latest = assessments.length > 1 ? assessments[assessments.length - 1] : null;
  const latestFor = (test: string) => {
    for (const a of [...assessments].reverse()) {
      if (a === baseline) break;
      const r = a.assessment_results.find((x) => x.test_name === test && (x.value ?? "").trim());
      if (r) return { a, r };
    }
    return null;
  };

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <p className="text-sm text-muted">
          {[client.phase, client.nutrition_phase ? `Nutrition: ${client.nutrition_phase}` : null, client.main_goal ? `Goal: ${client.main_goal}` : null].filter(Boolean).join(" · ")}
        </p>
        <p className="mt-1 text-sm text-ink">
          {weeksDone} week{weeksDone === 1 ? "" : "s"} of training{client.current_week ? `, now on Week ${client.current_week}` : ""}.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {start != null && now != null && <Tile label="Weight (weekly avg)" from={start} to={now} unit={unit} goodWhenDown={data.targetWeight != null ? data.targetWeight < start : undefined} />}
          {bf && bf.first.n !== bf.last.n && <Tile label="Body fat" from={bf.first.v} to={bf.last.v} unit="%" goodWhenDown />}
          {lean && lean.first.n !== lean.last.n && <Tile label="Lean mass" from={lean.first.v} to={lean.last.v} unit={lean.last.unit ?? "kg"} goodWhenDown={false} />}
          {visceral && visceral.first.n !== visceral.last.n && <Tile label="Visceral fat" from={visceral.first.v} to={visceral.last.v} unit={visceral.last.unit ?? ""} goodWhenDown />}
          {adh.sessions.pct != null && (
            <div className="rounded-xl bg-paper p-3">
              <p className="text-xs text-muted">Workouts done</p>
              <p className="mt-0.5 text-lg font-bold text-ink">{adh.sessions.pct}%</p>
              <p className="text-xs text-muted">Last {adh.weeks} weeks</p>
            </div>
          )}
        </div>
      </Card>

      {nextTargets.length > 0 && (
        <Card>
          <SectionTitle>Next 4 weeks</SectionTitle>
          <ul className="flex flex-col gap-1.5 text-sm text-ink">
            {nextTargets.map((t) => (
              <li key={t.id} className="flex items-start justify-between gap-2">
                <span>{t.description}</span>
                {t.status !== "active" && <Pill tone={t.status === "met" ? "navy" : "muted"}>{t.status === "met" ? "Met" : t.status === "partly" ? "Partly" : "Not yet"}</Pill>}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">From Week {activeBlock}.</p>
        </Card>
      )}

      {goals.length > 0 && (() => {
        // Open goals first, newest first; the rest folded away
        const open = goals.filter((g) => g.status !== "Met" && g.status !== "Dropped").sort((x, y) => (y.order_index ?? 0) - (x.order_index ?? 0));
        const rest = [...goals.filter((g) => !open.includes(g))].sort((x, y) => (y.order_index ?? 0) - (x.order_index ?? 0));
        const first = open.slice(0, 4);
        const more = [...open.slice(4), ...rest];
        const item = (g: Goal) => (
          <li key={g.id}>
            <div className="flex items-start justify-between gap-2">
              <span className="text-ink">
                {g.description}
                {g.target_value ? <span className="text-muted"> · {g.target_value}</span> : null}
              </span>
              <Pill tone={g.status === "Met" ? "done" : g.status === "Partial" || g.status === "In progress" ? "amber" : "muted"}>{g.status}</Pill>
            </div>
            {g.evidence && !g.evidence.startsWith("Imported") && <p className="text-xs text-muted">{g.evidence}</p>}
          </li>
        );
        return (
          <Card>
            <SectionTitle>Goals</SectionTitle>
            <ul className="flex flex-col gap-2.5 text-sm">{(first.length ? first : more.slice(0, 4)).map(item)}</ul>
            {more.length > (first.length ? 0 : 4) && (
              <details className="group mt-2">
                <summary className="cursor-pointer list-none text-sm font-medium text-navy">
                  <span className="group-open:hidden">Show {more.length - (first.length ? 0 : 4)} more goal{more.length - (first.length ? 0 : 4) === 1 ? "" : "s"}</span>
                  <span className="hidden group-open:inline">Show fewer</span>
                </summary>
                <ul className="mt-2.5 flex flex-col gap-2.5 text-sm">{(first.length ? more : more.slice(4)).map(item)}</ul>
              </details>
            )}
          </Card>
        );
      })()}

      {phases.length > 0 && (
        <Card>
          <SectionTitle>Your phases</SectionTitle>
          <ol className="flex flex-col gap-1.5 text-sm">
            {phases.map((p, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span className="text-ink">{p.phase}</span>
                <span className="shrink-0 whitespace-nowrap text-muted">{p.from === p.to ? `Week ${p.from}` : `Weeks ${p.from}–${p.to}`}</span>
              </li>
            ))}
          </ol>
        </Card>
      )}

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

      {ms.length > 0 && (
        <Card>
          <SectionTitle>Milestones</SectionTitle>
          <ul className="grid gap-2 sm:grid-cols-2">
            {ms.map((m) => (
              <li key={m.title} className="rounded-xl border-l-4 border-amber bg-amber-tint px-3 py-2">
                <p className="text-sm font-semibold text-ink">{m.title}</p>
                <p className="text-xs text-muted">{m.detail}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {baseline && (
        <Card>
          <SectionTitle>{latest ? "Tests: where you started vs now" : "Where you started"}</SectionTitle>
          {(age === null || sex === null) && (
            <p className="mb-2 text-xs text-muted">{coach ? "Add date of birth and sex under Notes & details to compare fitness tests with norms." : "Comparisons with norms appear once Chirag adds your age and sex."}</p>
          )}
          {Array.from(new Set(baseline.assessment_results.map((r) => r.section))).map((section) => (
            <div key={section} className="mb-3">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">{section}</p>
              <ul className="flex flex-col gap-1.5 text-sm">
                {baseline.assessment_results
                  .filter((r) => r.section === section && (r.value ?? "").trim())
                  .sort((a, b) => a.order_index - b.order_index)
                  .map((r) => {
                    const l = latestFor(r.test_name);
                    const rated = (x: typeof r, on: string | null) => rateResult(x.test_name, x.value, x.value_numeric, x.unit, ageOn(client.date_of_birth, on ?? today), sex);
                    const rBase = rated(r, r.tested_on ?? baseline.data_entry_date);
                    const rNow = l ? rated(l.r, l.r.tested_on ?? l.a.data_entry_date) : null;
                    // Blood results are rated for the coach only: a label like "diabetes range" needs a conversation, not a badge.
                    const shown = !coach && section === "Bloods" ? null : rNow ?? rBase;
                    return (
                      <li key={r.test_name} className="flex items-start justify-between gap-2">
                        <span className="min-w-0 text-ink">
                          {r.test_name}
                          <span className="block text-xs text-muted">
                            {r.value}
                            {l ? (
                              <>
                                {" → "}
                                <span className={changeClass(r.test_name, r.value, l.r.value)}>{l.r.value}</span>
                              </>
                            ) : null}
                            {coach && shown ? ` · ${shown.source}` : ""}
                          </span>
                        </span>
                        {shown && <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${toneClass[shown.tone]}`}>{shown.label}</span>}
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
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
        </Card>
      )}

      {coachExtras}
    </div>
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
