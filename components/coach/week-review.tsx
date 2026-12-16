import type { FullWeek, WeekLogs } from "@/lib/coach";
import { exerciseLabels, fmtSet, fmtTarget, setTargets, variesBySet } from "@/lib/logging";
import { prescriptionLine } from "@/lib/program";
import { Card, SectionTitle } from "@/components/ui";
import Fold from "@/components/fold";
import { answerText, asAnswers, asQuestions } from "@/lib/checkin";
import { cardioText } from "@/lib/cardio-text";
import EditLogs from "@/components/coach/edit-logs";
import EditCardio from "@/components/coach/edit-cardio";

const TRI: Record<string, string> = { yes: "Yes", partly: "Partly", no: "No" };

function day(d: string) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }).format(new Date(d + "T12:00:00"));
}

export default function WeekReview({
  clientId,
  week,
  logs,
  targets,
}: {
  clientId: string;
  week: FullWeek;
  logs: WeekLogs;
  targets: { calories_min: number | null; calories_max: number | null; protein_g: number | null } | null;
}) {
  const setsFor = (exId: string) => logs.sets.filter((s) => s.exercise_prescription_id === exId).sort((a, b) => a.set_number - b.set_number);
  const warmupsFor = (exId: string) => (logs.warmups ?? []).filter((s) => s.exercise_prescription_id === exId).sort((a, b) => a.set_number - b.set_number);
  const sessionDone = (s: FullWeek["sessions"][number]) => {
    const planned = s.exercise_prescriptions.filter((e) => !e.added_by_client);
    const total = planned.reduce((n, e) => n + (e.prescribed_sets ?? 1), 0);
    const logged = planned.reduce((n, e) => n + setsFor(e.id).length, 0);
    return { logged, total };
  };
  const fb = logs.feedback;

  return (
    <div className="flex flex-col gap-4">
      {/* Summary strip */}
      <div className="grid grid-cols-3 gap-2 md:grid-cols-4 md:gap-3">
        {week.sessions.map((s) => {
          const d = sessionDone(s);
          return (
            <Card key={s.id} className="hidden p-2.5 md:block md:p-3">
              <p className="text-xs text-muted">{s.label}</p>
              <p className={`text-base font-bold md:text-lg ${d.logged === 0 && !logs.markedComplete.includes(s.id) ? "text-[#9A5419]" : "text-ink"}`}>
                {d.logged}/{d.total} sets
              </p>
              {logs.markedComplete.includes(s.id) && d.logged < d.total && (
                <p className="text-xs font-medium text-[#9A5419]">Marked complete, {d.total - d.logged} skipped</p>
              )}
            </Card>
          );
        })}
        {(() => {
          const all = week.sessions.map(sessionDone);
          const logged = all.reduce((n, d) => n + d.logged, 0);
          const total = all.reduce((n, d) => n + d.total, 0);
          const started = week.sessions.filter((s, i) => all[i].logged > 0 || logs.markedComplete.includes(s.id)).length;
          return (
            <Card className="p-2.5 md:hidden">
              <p className="text-xs text-muted">Sessions</p>
              <p className={`text-base font-bold ${started < week.sessions.length ? "text-[#9A5419]" : "text-ink"}`}>{started}/{week.sessions.length}</p>
              <p className="text-xs text-muted">{logged}/{total} sets</p>
            </Card>
          );
        })()}
        <Card className="p-2.5 md:p-3">
          <p className="text-xs text-muted">Cardio</p>
          <p className="text-base font-bold md:text-lg text-ink">
            {new Set(logs.cardio.map((c) => c.cardio_prescription_id)).size}/{week.cardio.length} done
            {logs.unplannedCardio.length > 0 && <span className="block text-xs font-normal text-muted">+{logs.unplannedCardio.length} not in plan</span>}
          </p>
        </Card>
        <Card className="p-2.5 md:p-3">
          <p className="text-xs text-muted">Mobility</p>
          <p className="text-base font-bold md:text-lg text-ink">{logs.mobility.length} days</p>
        </Card>
        <Card className="p-2.5 md:p-3">
          <p className="text-xs text-muted">Weigh-ins</p>
          <p className={`text-base font-bold md:text-lg ${logs.weights.length < 3 ? "text-[#9A5419]" : "text-ink"}`}>{logs.weights.length}/7</p>
        </Card>
        <Card className="p-2.5 md:p-3">
          <p className="text-xs text-muted">Calories</p>
          <p className="text-base font-bold md:text-lg text-ink">{logs.nutrition.filter((n) => n.calories != null).length}/7 days</p>
        </Card>
      </div>

      {week.sessions.map((s) => (
        <Fold
          key={s.id}
          flush
          desktopOpen
          title={s.label}
          summary={(() => {
            const d = sessionDone(s);
            return `${d.logged}/${d.total} sets logged${logs.markedComplete.includes(s.id) ? " · marked complete by client" : ""}`;
          })()}
        >
          <ul className="divide-y divide-line">
            {s.exercise_prescriptions.map((e, xi, all) => {
              const sets = setsFor(e.id);
              const warm = warmupsFor(e.id);
              const label = exerciseLabels(all)[xi];
              const notes = sets.filter((x) => x.notes).map((x) => `S${x.set_number}: ${x.notes}`);
              return (
                <li key={e.id} className="grid gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm md:grid-cols-[1.2fr_1fr_1.4fr]">
                  <div>
                    <p className="font-medium text-ink">
                      {e.superset && <span className="mr-1.5 text-xs font-bold text-[#2F8F83]">{label}</span>}
                      {e.exercise_name || <span className="text-muted">(no exercise)</span>}
                      <span className="ml-1.5 text-xs font-normal text-muted">{e.pattern}</span>
                    </p>
                    {e.added_by_client && <p className="text-xs font-semibold text-[#9A5419]">Added by client</p>}
                  </div>
                  <div className="text-ink/70">
                    {variesBySet(e) ? (
                      <p>
                        {[`${e.prescribed_sets} sets`, e.prescribed_rest && `${e.prescribed_rest} rest`].filter(Boolean).join(" · ")}
                        <span className="block text-xs">Set by set: {setTargets(e).map(fmtTarget).join(" · ")}</span>
                      </p>
                    ) : (
                      <p>{prescriptionLine(e)}</p>
                    )}
                    {(e.warmup_sets?.length ?? 0) > 0 && (
                      <p className="text-xs text-[#9A5419]">Warm-up: {e.warmup_sets!.map((w) => fmtTarget(w)).join(" · ")}</p>
                    )}
                  </div>
                  <div>
                    {warm.length > 0 && (
                      <p className="text-xs text-[#9A5419]">
                        <span className="font-semibold">Warm-up</span> {warm.map((x) => fmtSet(x)).join("  ·  ")}
                      </p>
                    )}
                    {sets.length === 0 ? (
                      <span className="text-muted">Not logged</span>
                    ) : (
                      <>
                        <p className="font-medium text-ink">
                          {sets.map((x) => `${fmtSet(x)}${x.rir_logged != null ? ` @${x.rir_logged}` : ""}`).join("  ·  ")}
                        </p>
                        <p className="text-xs text-muted">{day(sets[0].session_date)}</p>
                        {notes.length > 0 && <p className="mt-1 text-xs text-[#9A5419]">{notes.join(" · ")}</p>}
                      </>
                    )}
                    <EditLogs clientId={clientId} exerciseId={e.id} sets={sets} warmups={warm} />
                  </div>
                </li>
              );
            })}
          </ul>
        </Fold>
      ))}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <SectionTitle>Cardio</SectionTitle>
          {week.cardio.length === 0 && logs.unplannedCardio.length === 0 && <p className="text-sm text-muted">None prescribed.</p>}
          <ul className="flex flex-col gap-2 text-sm">
            {week.cardio.map((c) => {
              const log = logs.cardio.find((l) => l.cardio_prescription_id === c.id);
              return (
                <li key={c.id}>
                  <p className="font-medium text-ink">
                    Day {c.day_number} · {c.mode} <span className="font-normal text-muted">({[c.duration, c.intensity].filter(Boolean).join(", ")})</span>
                  </p>
                  <p className={log ? "text-ink/80" : "text-muted"}>
                    {log
                      ? cardioText(log) || "Done"
                      : "Not logged"}
                    {log && <EditCardio clientId={clientId} log={log} />}
                  </p>
                </li>
              );
            })}
          </ul>
          {logs.unplannedCardio.length > 0 && (
            <>
              <p className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wider text-[#9A5419]">Not in the plan</p>
              <ul className="flex flex-col gap-1 text-sm">
                {logs.unplannedCardio.map((l, i) => (
                  <li key={i} className="text-ink/80">
                    <span className="font-medium text-ink">{l.mode ?? "Cardio"}</span> · {day(l.log_date)} ·{" "}
                    {cardioText(l)}
                    <EditCardio clientId={clientId} log={l} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>

        <Card>
          <SectionTitle>Weight & nutrition</SectionTitle>
          {logs.dates.length === 0 ? (
            <p className="text-sm text-muted">Set a start date on this week to see daily logs.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="pb-1 text-left font-semibold">Day</th>
                  <th className="pb-1 text-right font-semibold">Weight</th>
                  <th className="pb-1 text-right font-semibold">kcal</th>
                  <th className="pb-1 text-right font-semibold">P</th>
                  <th className="pb-1 text-right font-semibold">C</th>
                  <th className="pb-1 text-right font-semibold">F</th>
                  <th className="pb-1 text-right font-semibold">Fib</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {logs.dates.map((d) => {
                  const w = logs.weights.find((x) => x.log_date === d);
                  const n = logs.nutrition.find((x) => x.log_date === d);
                  const kcalOff =
                    n?.calories != null && targets?.calories_min != null && targets?.calories_max != null &&
                    (n.calories < targets.calories_min * 0.9 || n.calories > targets.calories_max * 1.1);
                  return (
                    <tr key={d}>
                      <td className="py-1 text-muted">{day(d)}</td>
                      <td className="py-1 text-right text-ink">{w ? `${w.weight}` : "–"}</td>
                      <td className={`py-1 text-right ${kcalOff ? "font-semibold text-[#9A5419]" : "text-ink"}`}>{n?.calories ?? "–"}</td>
                      <td className="py-1 text-right text-ink">{n?.protein ?? "–"}</td>
                      <td className="py-1 text-right text-ink">{n?.carbs ?? "–"}</td>
                      <td className="py-1 text-right text-ink">{n?.fat ?? "–"}</td>
                      <td className="py-1 text-right text-ink">{n?.fiber ?? "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {targets && (
            <p className="mt-2 text-xs text-muted">
              Target {targets.calories_min}-{targets.calories_max} kcal · {targets.protein_g}g protein. Amber = more than 10% outside the calorie target.
            </p>
          )}
        </Card>
      </div>

      <Card>
        <SectionTitle>Weekly check-in</SectionTitle>
        {!fb ? (
          <p className="text-sm text-muted">Not submitted yet.</p>
        ) : (
          <dl className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-2">
            {[
              ["All resistance sessions?", TRI[fb.resistance_done as string] ?? "–", fb.resistance_comment],
              ["All cardio sessions?", TRI[fb.cardio_done as string] ?? "–", fb.cardio_comment],
              // Since 0054 the check-in gives the days; older ones said yes, partly or no
              fb.mobility_days != null
                ? ["Mobility: days done", `${fb.mobility_days} day${fb.mobility_days === 1 ? "" : "s"}`, fb.mobility_comment]
                : ["Mobility this week?", TRI[fb.mobility_done as string] ?? "–", fb.mobility_comment],
              ["Problems with exercises?", fb.exercise_problems == null ? "–" : fb.exercise_problems ? "Yes" : "No", fb.exercise_problems_comment],
              ["Progress toward weight goal?", fb.weight_goal_progress == null ? "–" : fb.weight_goal_progress ? "Yes" : "No", fb.weight_goal_comment],
              ["Performance", fb.performance != null ? `${fb.performance}/5` : "–", fb.performance_comment],
              ["Sleep", fb.sleep != null ? `${fb.sleep}/5` : "–", fb.sleep_comment],
              ["Energy", fb.energy != null ? `${fb.energy}/5` : "–", fb.energy_comment],
              ...("supplements_taken" in fb
                ? [["Took prescribed supplements?", fb.supplements_taken === "none" ? "None prescribed" : (TRI[fb.supplements_taken as string] ?? "–"), fb.supplements_comment]]
                : []),
            ].map(([q, a, c]) => (
              <div key={q as string}>
                <dt className="text-muted">{q as string}</dt>
                <dd className="font-semibold text-ink">
                  {a as string}
                  {c ? <span className="font-normal text-ink/80"> — {c as string}</span> : null}
                </dd>
              </div>
            ))}
            {fb.anything_else ? (
              <div className="md:col-span-2">
                <dt className="text-muted">Anything else</dt>
                <dd className="text-ink">{fb.anything_else as string}</dd>
              </div>
            ) : null}
            {asQuestions(week.checkin_questions).map((q) => {
              const a = asAnswers(fb.checkin_answers)[q.id];
              const high = q.kind === "pain" && Number(a?.value) >= 5;
              return (
                <div key={q.id} className="md:col-span-2">
                  <dt className="text-muted">Personal: {q.text}</dt>
                  <dd className={`font-semibold ${high ? "text-[#9A5419]" : "text-ink"}`}>{answerText(q, a)}</dd>
                </div>
              );
            })}
          </dl>
        )}
      </Card>
    </div>
  );
}
