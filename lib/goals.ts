// Measured goals: where each goal stands, worked out from the logs and tests.
// Pure: no database access. A goal with no measure (metric null) is an old,
// unmeasured goal and only carries its typed status.

import { addDays, adherence, epley, exerciseKey, outlierSets, toUnit, weeklyWeights, type ProgressData } from "@/lib/progress-calc";
import type { AssessmentRow } from "@/lib/progress-data";

export type GoalMetric = "weight" | "body_fat" | "lean_mass" | "lift" | "test" | "workouts" | "manual";
export const METRICS: [GoalMetric, string][] = [
  ["weight", "Body weight (weekly average)"],
  ["body_fat", "Body fat % (scan or test)"],
  ["lean_mass", "Lean mass (scan or test)"],
  ["lift", "A lift (estimated 1RM)"],
  ["test", "A fitness or blood test"],
  ["workouts", "Workouts done (last 4 weeks)"],
  ["manual", "Judged by hand"],
];

export type Goal = {
  id: string;
  description: string;
  target_value: string | null;
  status: string;
  horizon: string | null;
  category: string | null;
  evidence: string | null;
  order_index?: number;
  metric: GoalMetric | null;
  metric_ref: string | null;
  start_value: number | null;
  target_num: number | null;
  unit: string | null;
  start_date: string | null;
  due_date: string | null;
  reviewed_on: string | null;
  closed_on: string | null;
  outcome: "met" | "dropped" | "replaced" | null;
};

export type Verdict = "met" | "dropped" | "replaced" | "reached" | "on_track" | "behind" | "cant_tell" | "open";
export const VERDICT_LABEL: Record<Verdict, string> = {
  met: "Met", dropped: "Dropped", replaced: "Replaced", reached: "Reached", on_track: "On track", behind: "Behind", cant_tell: "Can't tell", open: "In progress",
};

export type GoalView = {
  goal: Goal;
  /** Latest measured value, in the goal's unit */
  current: number | null;
  /** 0–1 of the way from start to target; null when it can't be worked out */
  progress: number | null;
  verdict: Verdict;
  /** One short line under the bar */
  note: string;
  /** Coach only: not looked at for 5 weeks or more */
  reviewDue: boolean;
};

const round1 = (n: number) => Math.round(n * 10) / 10;
const DAY = 86400000;
const days = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / DAY);
const short = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(d.slice(0, 4) === new Date().toISOString().slice(0, 4) ? {} : { year: "numeric" }) });

type Reading = { value: number; unit: string | null; on: string | null };

/** Every numeric result of each test, oldest first, by test name. */
export function testSeries(assessments: AssessmentRow[]) {
  const out = new Map<string, Reading[]>();
  for (const a of [...assessments].sort((x, y) => x.number - y.number))
    for (const r of a.assessment_results) {
      if (r.value_numeric == null) continue;
      out.set(r.test_name, [...(out.get(r.test_name) ?? []), { value: Number(r.value_numeric), unit: r.unit, on: r.tested_on ?? a.data_entry_date }]);
    }
  return out;
}
const pick = (series: Map<string, Reading[]>, match: (t: string) => boolean) => Array.from(series.entries()).find(([t]) => match(t.toLowerCase()))?.[1] ?? [];
const bodyFat = (s: Map<string, Reading[]>) => pick(s, (t) => t.includes("body fat"));
const leanMass = (s: Map<string, Reading[]>) => pick(s, (t) => t.includes("lean body mass") || t.includes("lean mass"));

/** Best estimated 1RM of each exercise in the latest week it was logged. */
export function liftValues(d: ProgressData) {
  const ex = new Map<string, { name: string; week: number }>();
  for (const w of d.weeks) for (const s of w.sessions) for (const e of s.exercise_prescriptions) ex.set(e.id, { name: e.exercise_name.trim(), week: w.week_number });
  const bad = new Set(outlierSets(d, (id) => ex.get(id)?.name));
  const best = new Map<string, { name: string; week: number; value: number }>();
  for (const s of d.sets) {
    const e = ex.get(s.exercise_prescription_id);
    if (!e || bad.has(s) || !s.weight_logged || !s.reps_logged || s.reps_logged < 1 || s.reps_logged > 12) continue;
    const est = epley(toUnit(Number(s.weight_logged), s.weight_unit, d.unit), s.reps_logged);
    const key = exerciseKey(e.name);
    const have = best.get(key);
    if (!have || e.week > have.week || (e.week === have.week && est > have.value)) best.set(key, { name: e.name, week: e.week, value: round1(est) });
  }
  return Array.from(best.values()).sort((a, b) => b.week - a.week || a.name.localeCompare(b.name));
}

/** What the coach can pick when setting a goal, with today's value of each. */
export function goalOptions(d: ProgressData, assessments: AssessmentRow[]) {
  const series = testSeries(assessments);
  const last = (r: Reading[]) => r[r.length - 1] ?? null;
  const ww = weeklyWeights(d);
  return {
    unit: d.unit,
    weight: ww[ww.length - 1]?.avg ?? null,
    body_fat: last(bodyFat(series))?.value ?? null,
    lean_mass: last(leanMass(series)) ? { value: last(leanMass(series))!.value, unit: last(leanMass(series))!.unit ?? "kg" } : null,
    workouts: adherence(d, 4).sessions.pct,
    lifts: liftValues(d).map((l) => ({ name: l.name, value: l.value })),
    tests: Array.from(series.entries()).map(([name, r]) => ({ name, value: last(r)!.value, unit: last(r)!.unit })),
  };
}
export type GoalOptions = ReturnType<typeof goalOptions>;

export function goalViews(goals: Goal[], d: ProgressData, assessments: AssessmentRow[], today: string): GoalView[] {
  const series = testSeries(assessments);
  const lifts = liftValues(d);
  const ww = weeklyWeights(d);
  return goals.map((g) => {
    const reviewDue = !g.closed_on && (!g.reviewed_on || days(g.reviewed_on, today) >= 35);
    const base = { goal: g, current: null as number | null, progress: null as number | null, reviewDue };
    if (g.outcome) return { ...base, verdict: g.outcome, note: g.closed_on ? `Closed ${short(g.closed_on)}` : "Closed", reviewDue: false };
    if (!g.metric || g.metric === "manual") {
      const verdict: Verdict = g.status === "Met" ? "met" : "open";
      return { ...base, verdict, note: g.metric ? (g.due_date ? `Due ${short(g.due_date)}` : "No due date") : "Not measured yet" };
    }

    // The latest reading, and whether it's newer than the goal itself
    let current: number | null = null;
    let fresh = true;
    let missing = "";
    if (g.metric === "weight") {
      current = ww[ww.length - 1]?.avg ?? null;
      missing = "No weigh-ins yet";
    } else if (g.metric === "workouts") {
      // Finished weeks only: a week in progress would count its sessions still to come as missed
      const finished = d.weeks.filter((w) => w.start_date && addDays(w.start_date, 6) < today);
      current = adherence(finished.length ? { ...d, weeks: finished } : d, 4).sessions.pct;
      missing = "No live weeks yet";
    } else if (g.metric === "lift") {
      const l = lifts.find((x) => exerciseKey(x.name) === exerciseKey(g.metric_ref ?? ""));
      current = l?.value ?? null;
      missing = `${g.metric_ref ?? "This lift"} hasn't been logged`;
    } else {
      const r = g.metric === "body_fat" ? bodyFat(series) : g.metric === "lean_mass" ? leanMass(series) : series.get(g.metric_ref ?? "") ?? [];
      const last = r[r.length - 1];
      current = last?.value ?? null;
      missing = "No test result yet";
      // A test only says something once it's been repeated since the goal was set
      fresh = g.start_date ? !!last?.on && last.on > g.start_date : r.length > 1;
      if (last && !fresh) missing = `Not retested since ${last.on ? short(last.on) : "the first test"}`;
    }
    if (current == null || !fresh) return { ...base, current, verdict: "cant_tell", note: missing };
    if (g.target_num == null) return { ...base, current, verdict: "open", note: "No target set" };

    const unit = g.unit ? (g.unit === "%" ? "%" : ` ${g.unit}`) : "";
    const due = g.due_date ? (days(today, g.due_date) >= 0 ? `due ${short(g.due_date)}` : `was due ${short(g.due_date)}`) : "no due date";
    // Workouts done has no start: it's simply at the target or not
    if (g.start_value == null) {
      const reached = current >= g.target_num;
      return { ...base, current, progress: Math.max(0, Math.min(1, current / g.target_num)), verdict: reached ? "reached" : "behind", note: `${round1(current)} of ${g.target_num}${unit} · ${due}` };
    }
    const span = g.target_num - g.start_value;
    const progress = span === 0 ? 1 : Math.max(0, Math.min(1, (current - g.start_value) / span));
    const note = `${round1(g.start_value)} → ${round1(current)} of ${g.target_num}${unit} · ${due}`;
    if (progress >= 1) return { ...base, current, progress, verdict: "reached", note };
    if (!g.start_date || !g.due_date || g.due_date <= g.start_date) return { ...base, current, progress, verdict: progress > 0 ? "on_track" : "behind", note };
    // Where a steady pace would have them today; on track within 20% of that
    const expected = Math.max(0, Math.min(1, days(g.start_date, today) / days(g.start_date, g.due_date)));
    // Moving away from the target is never on track, however early it is
    const away = (current - g.start_value) / span < 0;
    if (!away && progress >= expected * 0.8) return { ...base, current, progress, verdict: "on_track", note };
    // A goal set in the last two weeks hasn't had time to show anything
    if (days(g.start_date, today) < 14) return { ...base, current, progress, verdict: "cant_tell", note: `${note} · too early to say` };
    return { ...base, current, progress, verdict: "behind", note };
  });
}

/** The live measured weight goal, if there is one: the "Goal weight reached" milestone follows it. */
export const liveWeightGoal = (goals: Goal[]) => goals.find((g) => g.metric === "weight" && !g.closed_on) ?? null;

/** "1 of 3 goals on track" for the strip at the top; null when nothing is measured. */
export function goalSummary(views: GoalView[]) {
  const active = views.filter((v) => !v.goal.closed_on && v.goal.metric);
  if (!active.length) return null;
  // Only goals that can be judged count; the rest are named after
  const cantTell = active.filter((v) => v.verdict === "cant_tell").length;
  const judged = active.length - cantTell;
  const good = active.filter((v) => v.verdict === "on_track" || v.verdict === "reached" || v.verdict === "met").length;
  const s = (n: number) => (n === 1 ? "" : "s");
  const text = judged ? `${good} of ${judged} goal${s(judged)} on track` : `${cantTell} goal${s(cantTell)} can't be judged yet`;
  return { good, of: judged, cantTell: judged ? cantTell : 0, text };
}
