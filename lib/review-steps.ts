// The phase review, looking back (steps 1 to 8 in PHASE-REVIEW-PLAN.md): one
// phase's figures for one client, from what lib/progress-data.ts loads. The
// same rules as the rest of Progress, so the numbers match across the app.
// Pure: no database access.

import { addDays, weeklyWeights, type PCardioLog, type ProgressData, type PWeek } from "@/lib/progress-calc";
import { phaseTable, type Period } from "@/lib/phase-table";
import { liveWeightGoal, type Goal } from "@/lib/goals";
import type { AssessmentRow } from "@/lib/progress-data";
import { VERDICT_LABEL, type GoalView } from "@/lib/goals";
import { checkinTrend, type Challenge } from "@/lib/challenges";
import type { Wellbeing } from "@/lib/progress-calc";

/** The phase under review: its title and week numbers. */
export type Span = { title: string; fromWeek: number; toWeek: number };

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

const weeksOf = (d: ProgressData, s: Span) =>
  d.weeks.filter((w) => w.start_date && w.week_number >= s.fromWeek && w.week_number <= s.toWeek).sort((a, b) => a.week_number - b.week_number);
/** A week still running: its figures are part-way, so they're shown but not counted as missed. */
const isOpen = (w: PWeek, today: string) => addDays(w.start_date!, 6) >= today;
const inWeek = (date: string, w: PWeek) => w.start_date! <= date && date <= addDays(w.start_date!, 6);

// ---------------------------------------------------------------------------
// Consistency with the plan: read first, because it decides how to read the rest
// ---------------------------------------------------------------------------
export type Rating = "consistent" | "partly" | "not" | "unknown";
/** 85% or more of what was planned = consistent; 60% or more = partly */
export const CONSISTENT = 0.85;
export const PARTLY = 0.6;
export const rate = (done: number, of: number): Rating => (of <= 0 ? "unknown" : done / of >= CONSISTENT ? "consistent" : done / of >= PARTLY ? "partly" : "not");
export const RATING_LABEL: Record<Rating, string> = { consistent: "Consistent", partly: "Partly", not: "Not consistent", unknown: "Can't tell" };
/** weigh-ins on this many days make a full week */
export const WEIGH_INS_A_WEEK = 3;
const MOBILITY_SCORE: Record<string, number> = { yes: 1, partly: 0.5, no: 0 };
const pct = (done: number, of: number) => `${Math.round((done / of) * 100)}%`;

export type ConsistencyRow = {
  key: "sessions" | "sets" | "cardio" | "mobility" | "food" | "weighins" | "checkins";
  label: string;
  cells: { week: number; open: boolean; text: string; low: boolean }[];
  /** over the weeks that have finished */
  total: string;
  rating: Rating;
  note: string | null;
};
export type ConsistencyStep = { weeks: { week: number; open: boolean }[]; rows: ConsistencyRow[]; not: string[]; partly: string[] };

/**
 * One week's mobility as a share of the plan. The check-in decides it: the
 * days the client says they did it against the days planned (check-ins since
 * 0054), or yes / partly / no on older ones. Without either, days ticked in
 * the app can show it was done, but not that it wasn't (most clients tick only
 * now and then), so a week with few ticks and no answer can't be judged: null.
 * Days given for a week whose plan sets no mobility days can't be judged either.
 */
function mobilityScore(planned: number, ticked: number, answer: string | null, days: number | null) {
  if (days != null) return planned > 0 ? Math.min(days, planned) / planned : null;
  if (answer && answer in MOBILITY_SCORE) return MOBILITY_SCORE[answer];
  if (planned > 0 && ticked / planned >= PARTLY) return Math.min(ticked, planned) / planned;
  return null;
}
type MobWeek = { planned: number; score: number | null; answer: string | null; days: number | null };
/**
 * "22 of 28 days (79%)" when every judged week has its days from the check-in;
 * "3 of 4 weeks (75%)" when they all have the older answer; a share of the
 * plan when the weeks are a mix, or some rest on ticks.
 */
function mobilityTotal(weeks: MobWeek[]) {
  const judged = weeks.filter((w) => w.score != null);
  if (judged.length && judged.every((w) => w.days != null)) {
    const done = judged.reduce((a, w) => a + Math.min(w.days!, w.planned), 0);
    const of = judged.reduce((a, w) => a + w.planned, 0);
    return { done, of, rating: rate(done, of), text: `${done} of ${of} days (${pct(done, of)})` };
  }
  // Rated on the exact sum: a week of 6 days out of 7 is not a round figure
  const sum = judged.reduce((a, w) => a + w.score!, 0);
  const done = round1(sum);
  const share = judged.length ? pct(sum, judged.length) : null;
  const byAnswer = judged.every((w) => w.days == null && w.answer);
  return { done, of: judged.length, rating: rate(sum, judged.length), text: !judged.length ? "–" : byAnswer ? `${done} of ${judged.length} week${judged.length === 1 ? "" : "s"} (${share})` : `${share} of the plan over ${judged.length} week${judged.length === 1 ? "" : "s"}` };
}
/** What a week's check-in said about mobility: "5 of 7 days", or the older "Done", "Partly", "Not done". */
export function mobilitySaid(w: { planned: number; answer: string | null; days: number | null }): string | null {
  if (w.days != null) return w.planned > 0 ? `${Math.min(w.days, w.planned)} of ${w.planned} days` : `${w.days} day${w.days === 1 ? "" : "s"}`;
  return w.answer ? (w.answer === "yes" ? "Done" : w.answer === "partly" ? "Partly" : w.answer === "no" ? "Not done" : w.answer) : null;
}
const mobilityTicks = (d: ProgressData, w: PWeek) => new Set(d.mobilityLogs.filter((m) => m.completed && (m.week_id === w.id || (!m.week_id && inWeek(m.log_date, w)))).map((m) => m.log_date)).size;

export function consistencyStep(d: ProgressData, span: Span, today: string): ConsistencyStep {
  const ws = weeksOf(d, span);
  const open = new Map(ws.map((w) => [w.week_number, isOpen(w, today)]));
  // Totals leave out a week still running: in a phase's first week there is nothing to rate yet
  const counted = (week: number) => !open.get(week);
  const setsBy = new Map<string, number>();
  for (const x of d.sets) if (x.reps_logged != null || x.duration_seconds != null) setsBy.set(x.exercise_prescription_id, (setsBy.get(x.exercise_prescription_id) ?? 0) + 1);
  const cardioLogged = new Set(d.cardioLogs.map((l) => l.cardio_prescription_id).filter(Boolean));
  const weighDays = new Map<string, Set<string>>();
  const foodDays = new Set(d.nutrition.filter((n) => n.calories != null).map((n) => n.log_date));

  type Cell = { week: number; done: number; of: number; text?: string };
  const row = (key: ConsistencyRow["key"], label: string, cells: Cell[], opts: { unit?: string; note?: string | null; rated?: boolean; rating?: Rating; total?: (done: number, of: number) => string } = {}): ConsistencyRow => {
    const c = cells.filter((x) => counted(x.week));
    const done = c.reduce((a, x) => a + x.done, 0), of = c.reduce((a, x) => a + x.of, 0);
    return {
      key,
      label,
      cells: cells.map((x) => ({ week: x.week, open: !!open.get(x.week), text: x.text ?? (x.of ? `${round1(x.done)} of ${x.of}` : "–"), low: !open.get(x.week) && x.of > 0 && x.done / x.of < PARTLY })),
      total: of ? (opts.total ? opts.total(done, of) : `${round1(done)} of ${of}${opts.unit ? ` ${opts.unit}` : ""} (${pct(done, of)})`) : "–",
      rating: opts.rated === false ? "unknown" : opts.rating ?? rate(done, of),
      note: opts.note ?? null,
    };
  };

  // Workouts, and how much of each started workout was done
  let skipped = 0;
  const sessions: Cell[] = [], sets: Cell[] = [];
  for (const w of ws) {
    let sDone = 0, setsDone = 0, setsOf = 0;
    for (const se of w.sessions) {
      const planned = se.exercise_prescriptions.filter((e) => !e.added_by_client);
      if (!se.exercise_prescriptions.some((e) => setsBy.get(e.id))) continue;
      sDone++;
      for (const e of planned) {
        const rx = e.prescribed_sets ?? (Array.isArray(e.set_plan) ? e.set_plan.length : 0);
        const got = setsBy.get(e.id) ?? 0;
        if (!rx) continue;
        setsOf += rx;
        setsDone += Math.min(got, rx);
        if (!got && counted(w.week_number)) skipped++;
      }
    }
    sessions.push({ week: w.week_number, done: sDone, of: w.sessions.length });
    sets.push({ week: w.week_number, done: setsDone, of: setsOf });
  }

  const cardio: Cell[] = ws.map((w) => ({ week: w.week_number, done: w.cardio_prescriptions.filter((c) => cardioLogged.has(c.id)).length, of: w.cardio_prescriptions.length }));

  const mobWeeks = ws.map((w) => {
    const planned = w.schedule_days.filter((x) => x.mobility_set).length;
    const ticked = mobilityTicks(d, w);
    const fb = d.feedback.find((f) => f.week_id === w.id);
    const answer = fb?.mobility_done ?? null, days = fb?.mobility_days ?? null;
    return { week: w.week_number, planned, ticked, answer, days, score: mobilityScore(planned, ticked, answer, days) };
  });
  const mobility: Cell[] = mobWeeks.map((w) => ({
    week: w.week,
    done: w.score ?? 0,
    of: w.score != null ? 1 : 0,
    text: mobilitySaid(w) ?? (w.score != null ? `${w.ticked} of ${w.planned} days` : open.get(w.week) ? "–" : "No answer"),
  }));
  const mobTotal = mobilityTotal(mobWeeks.filter((w) => counted(w.week)));

  // Food logging counts as part of the plan only once there is a target to log against
  const lastDay = ws.length ? addDays(ws[ws.length - 1].start_date!, 6) : today;
  const hasTarget = d.targets.some((t) => t.effective_from <= lastDay && (t.calories_min != null || t.calories_max != null || t.protein_g != null));
  const food: Cell[] = ws.map((w) => {
    let done = 0, of = 0;
    for (let i = 0; i < 7; i++) {
      const day = addDays(w.start_date!, i);
      if (day > today) break;
      of++;
      if (foodDays.has(day)) done++;
    }
    return { week: w.week_number, done, of };
  });

  for (const x of d.weights) {
    const w = ws.find((y) => inWeek(x.log_date, y));
    if (w) weighDays.set(w.id, (weighDays.get(w.id) ?? new Set()).add(x.log_date));
  }
  const weigh: Cell[] = ws.map((w) => {
    const n = weighDays.get(w.id)?.size ?? 0;
    return { week: w.week_number, done: n >= WEIGH_INS_A_WEEK ? 1 : 0, of: 1, text: `${n} day${n === 1 ? "" : "s"}` };
  });
  const checkins: Cell[] = ws.map((w) => {
    const sent = d.feedback.some((f) => f.week_id === w.id);
    return { week: w.week_number, done: sent ? 1 : 0, of: 1, text: sent ? "Sent" : open.get(w.week_number) ? "Not yet" : "Not sent" };
  });

  const rows: ConsistencyRow[] = [
    row("sessions", "Workouts", sessions, { unit: "sessions" }),
    row("sets", "Sets in those workouts", sets, { unit: "sets", note: skipped ? `${skipped} planned exercise${skipped === 1 ? " was" : "s were"} left out of workouts that were started.` : null }),
    row("cardio", "Cardio", cardio, { unit: "sessions" }),
    row("mobility", "Mobility", mobility, {
      total: () => mobTotal.text,
      // The same rating the mobility step gives: days done over days planned
      rating: mobTotal.rating,
      note: mobTotal.of
        ? "The days given in the weekly check-in, against the days in the plan. Check-ins from before that question was asked said yes, partly or no (partly counts as half). Days ticked in the app count only where there is no answer."
        : mobWeeks.some((w) => counted(w.week) && w.days != null)
          ? "The check-in gives the days, but the plan sets no mobility days to rate them against."
          : "No check-in answer, and too few days ticked in the app to tell.",
    }),
    row("food", "Food logged", food, { unit: "days", rated: hasTarget, note: hasTarget ? null : "No calorie or protein target is set, so food logging isn't rated." }),
    row("weighins", "Weigh-ins", weigh, { total: (done, of) => `${done} of ${of} weeks`, note: `A week counts with ${WEIGH_INS_A_WEEK} or more weigh-ins.` }),
    row("checkins", "Check-ins", checkins, { total: (done, of) => `${done} of ${of} sent` }),
  ].filter((r) => r.cells.some((c) => c.text !== "–") || r.key === "mobility");
  return {
    weeks: ws.map((w) => ({ week: w.week_number, open: !!open.get(w.week_number) })),
    rows,
    not: rows.filter((r) => r.rating === "not").map((r) => r.label),
    partly: rows.filter((r) => r.rating === "partly").map((r) => r.label),
  };
}

// ---------------------------------------------------------------------------
// 1. Training
// ---------------------------------------------------------------------------
export type TrainingStep = {
  /** this phase's table: each exercise's first logged week against its last */
  period: Period | null;
  weeks: { week: number; done: number; of: number; open: boolean; performance: number | null; sleep: number | null; energy: number | null }[];
  /** sessions done of planned, over the weeks that have finished */
  done: number;
  of: number;
};

export function trainingStep(d: ProgressData, span: Span, today: string): TrainingStep {
  const ws = weeksOf(d, span);
  const at = new Map<string, { week: string; session: string }>();
  for (const w of ws) for (const s of w.sessions) for (const e of s.exercise_prescriptions) at.set(e.id, { week: w.id, session: s.id });
  const logged = new Map<string, Set<string>>();
  for (const s of d.sets) {
    const m = at.get(s.exercise_prescription_id);
    if (m) logged.set(m.week, (logged.get(m.week) ?? new Set()).add(m.session));
  }
  const n = (v: unknown) => (v != null ? Number(v) : null);
  const weeks = ws.map((w) => {
    const f = d.feedback.find((x) => x.week_id === w.id);
    return { week: w.week_number, done: logged.get(w.id)?.size ?? 0, of: w.sessions.length, open: isOpen(w, today), performance: n(f?.performance), sleep: n(f?.sleep), energy: n(f?.energy) };
  });
  const counted = weeks.some((w) => !w.open) ? weeks.filter((w) => !w.open) : weeks;
  return {
    period: phaseTable(d, "phase", today, { title: span.title, from: span.fromWeek, to: span.toWeek })[0] ?? null,
    weeks,
    done: counted.reduce((a, w) => a + w.done, 0),
    of: counted.reduce((a, w) => a + w.of, 0),
  };
}

// ---------------------------------------------------------------------------
// 2. Weight and nutrition
// ---------------------------------------------------------------------------
export type WeightStep = {
  /** the last weekly average before the phase began */
  before: { week: number; avg: number } | null;
  /** where the change is counted from: that week, or the phase's first weighed week */
  start: { week: number; avg: number } | null;
  weeks: { week: number; avg: number | null; n: number; open: boolean }[];
  /** from the week before the phase (or its first weighed week) to its last weighed week */
  change: number | null;
  perWeek: number | null;
  latest: number | null;
  /** the live weight goal, or the target weight when there is no goal */
  goal: { target: number; due: string | null; toGo: number; needPerWeek: number | null } | null;
};

export function weightStep(d: ProgressData, span: Span, goals: Goal[], today: string): WeightStep {
  const ws = weeksOf(d, span);
  const ww = weeklyWeights(d);
  const startOf = new Map(d.weeks.map((w) => [w.week_number, w.start_date]));
  const weeks = ws.map((w) => {
    const x = ww.find((y) => y.week === w.week_number);
    return { week: w.week_number, avg: x?.avg ?? null, n: x?.n ?? 0, open: isOpen(w, today) };
  });
  const before = [...ww].reverse().find((x) => x.week < span.fromWeek) ?? null;
  const have = weeks.filter((x): x is typeof x & { avg: number } => x.avg != null);
  const first = before ?? have[0] ?? null;
  const last = have[have.length - 1] ?? null;
  let change: number | null = null;
  let perWeek: number | null = null;
  if (first && last && last.week > first.week) {
    change = round1(last.avg - first.avg);
    // By the calendar, so a skipped week or a break doesn't flatter the pace
    const a = startOf.get(first.week), b = startOf.get(last.week);
    const span7 = a && b ? daysBetween(a, b) / 7 : last.week - first.week;
    perWeek = span7 > 0 ? round2(change / span7) : null;
  }
  const g = liveWeightGoal(goals);
  const target = g?.target_num ?? d.targetWeight;
  let goal: WeightStep["goal"] = null;
  if (target != null && last) {
    const lastStart = startOf.get(last.week);
    const from = lastStart && addDays(lastStart, 6) < today ? addDays(lastStart, 6) : today;
    const left = g?.due_date ? daysBetween(from, g.due_date) / 7 : null;
    const toGo = round1(target - last.avg);
    goal = { target, due: g?.due_date ?? null, toGo, needPerWeek: left != null && left >= 1 && toGo !== 0 ? round2(toGo / left) : null };
  }
  return { before: before ? { week: before.week, avg: before.avg } : null, start: first ? { week: first.week, avg: first.avg } : null, weeks, change, perWeek, latest: last?.avg ?? null, goal };
}

export type NutritionStep = {
  /** nutrition phase names across the phase, in order */
  phases: string[];
  weeks: {
    week: number;
    open: boolean;
    /** days with calories logged, of the days so far */
    logged: number;
    of: number;
    calories: number | null;
    protein: number | null;
    target: { min: number | null; max: number | null; protein: number | null } | null;
    /** logged days within 10% of the calorie range */
    inRange: number;
    rangeDays: number;
  }[];
  logged: number;
  of: number;
  inRange: number;
  rangeDays: number;
  /** the targets in force today */
  now: { from: string; min: number | null; max: number | null; protein: number | null } | null;
};

export function nutritionStep(d: ProgressData, span: Span, today: string): NutritionStep {
  const ws = weeksOf(d, span);
  const targets = [...d.targets].sort((a, b) => (a.effective_from < b.effective_from ? 1 : -1));
  const targetOn = (day: string) => targets.find((t) => t.effective_from <= day) ?? null;
  const byDay = new Map(d.nutrition.filter((x) => x.calories != null).map((x) => [x.log_date, x]));
  const weeks = ws.map((w) => {
    let logged = 0, of = 0, inRange = 0, rangeDays = 0;
    const cals: number[] = [], prot: number[] = [];
    for (let i = 0; i < 7; i++) {
      const day = addDays(w.start_date!, i);
      if (day > today) break;
      of++;
      const n = byDay.get(day);
      if (!n) continue;
      logged++;
      cals.push(Number(n.calories));
      if (n.protein != null) prot.push(Number(n.protein));
      const t = targetOn(day);
      if (t && (t.calories_min || t.calories_max)) {
        rangeDays++;
        const lo = (t.calories_min ?? t.calories_max!) * 0.9;
        const hi = (t.calories_max ?? t.calories_min!) * 1.1;
        if (Number(n.calories) >= lo && Number(n.calories) <= hi) inRange++;
      }
    }
    const t = targetOn(addDays(w.start_date!, 6)) ?? targetOn(w.start_date!);
    const c = avg(cals), p = avg(prot);
    return {
      week: w.week_number,
      open: isOpen(w, today),
      logged,
      of,
      calories: c != null ? Math.round(c) : null,
      protein: p != null ? Math.round(p) : null,
      target: t ? { min: t.calories_min, max: t.calories_max, protein: t.protein_g } : null,
      inRange,
      rangeDays,
    };
  });
  const phases: string[] = [];
  for (const w of ws) if (w.nutrition_phase && phases[phases.length - 1] !== w.nutrition_phase) phases.push(w.nutrition_phase);
  const now = targetOn(today);
  const sum = (k: "logged" | "of" | "inRange" | "rangeDays") => weeks.reduce((a, w) => a + w[k], 0);
  return {
    phases,
    weeks,
    logged: sum("logged"),
    of: sum("of"),
    inRange: sum("inRange"),
    rangeDays: sum("rangeDays"),
    now: now ? { from: now.effective_from, min: now.calories_min, max: now.calories_max, protein: now.protein_g } : null,
  };
}

// ---------------------------------------------------------------------------
// Cardio: done, the amount, the heart-rate zone, whether it is working
// ---------------------------------------------------------------------------
export type Amount = { kind: "min" | "km"; value: number };
/** What the plan asked for: "30 minutes", "10 KM", "20-25 minutes" (the lower figure). */
export function parseAmount(text: string | null | undefined): Amount | null {
  const m = /^\s*(\d+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*\d+(?:\.\d+)?)?\s*(minutes?|mins?|kms?|k)\b/i.exec(text ?? "");
  return m ? { kind: /^m/i.test(m[2]) ? "min" : "km", value: Number(m[1]) } : null;
}

/** Maximum heart rate by the programme's rule: 220 - age. */
export function maxHeartRate(dob: string | null | undefined, today: string) {
  if (!dob) return null;
  const age = Math.floor(daysBetween(dob, today) / 365.25);
  return age >= 10 && age <= 100 ? 220 - age : null;
}

export type Zone = { label: string; lo: number; hi: number };
/**
 * The heart rate a prescription asks for: beats as typed ("130-140 bpm"), or
 * one zone of the 5-zone model (Zone 1 = 50-60% of maximum, each zone 10%
 * higher). Text naming two separate zones is intervals: an average can't be
 * held against either, so it gets no check.
 */
export function targetZone(intensity: string | null | undefined, maxHr: number | null): Zone | null {
  const t = intensity ?? "";
  const bpm = /(\d{2,3})\s*(?:-|–|to)\s*(\d{2,3})\s*bpm/i.exec(t);
  if (bpm) return { label: `${bpm[1]} to ${bpm[2]} bpm`, lo: Number(bpm[1]), hi: Number(bpm[2]) };
  const re = /zone\s*([1-5])(?:\s*(?:-|–|to)\s*(?:zone\s*)?([1-5]))?/gi;
  const found: RegExpExecArray[] = [];
  for (let m = re.exec(t); m; m = re.exec(t)) found.push(m);
  if (found.length !== 1 || maxHr == null) return null;
  const a = Number(found[0][1]), b = Number(found[0][2] ?? found[0][1]);
  const lo = Math.min(a, b), hi = Math.max(a, b);
  return { label: lo === hi ? `Zone ${lo}` : `Zone ${lo} to ${hi}`, lo: Math.round(maxHr * (0.4 + 0.1 * lo)), hi: Math.round(maxHr * (0.5 + 0.1 * hi)) };
}

export type Call = "progress" | "maintain" | "consistency" | "unknown";
export const CALL_LABEL: Record<Call, string> = { progress: "Progress", maintain: "Maintain", consistency: "Fix consistency first", unknown: "Can't tell" };

export type CardioCell = {
  week: number;
  open: boolean;
  /** what was prescribed that week, as typed ("30 minutes", "4 KM"); null when the session wasn't in that week's plan */
  planned: string | null;
  sessions: number;
  minutes: number | null;
  km: number | null;
  heartRate: number | null;
  /** the logged amount against the planned one: 0.9 or more is the full amount; null when the planned figure wasn't logged */
  ratio: number | null;
  /** average heart rate against the prescribed zone */
  zone: "in" | "above" | "below" | null;
};
export type CardioRow = {
  key: string;
  mode: string;
  intensity: string | null;
  cells: CardioCell[];
  done: number;
  of: number;
  /** the zone the latest prescription asks for, in beats */
  zone: Zone | null;
  /** logged sessions whose amount can be held against the plan, how many reached it, and how many were logged without the planned figure */
  amount: { full: number; of: number; unchecked: number; kind: "min" | "km" | null };
  inZone: { in: number; above: number; below: number; of: number };
  /** the first comparable session of the phase against the last */
  trend: { verdict: "fitter" | "same" | "worse" | "unknown"; text: string };
  call: Call;
  why: string;
};
export type CardioStep = {
  /** one row per planned session, matched across the weeks by its name */
  rows: CardioRow[];
  done: number;
  of: number;
  /** logged in these weeks without a planned session */
  extra: number;
  maxHr: number | null;
};

/** 90% or more of the planned minutes or km is the full amount */
const FULL = 0.9;
/** distance per heartbeat has to move this many % to count as fitter or worse */
const TREND = 5;

function cardioTrend(cells: (CardioCell & { amount: Amount | null })[]): CardioRow["trend"] {
  // Distance for each heartbeat: further for the same heart rate, or the same for a lower one, is fitter
  const pts = cells.flatMap((c) => {
    if (!c.sessions || c.km == null || c.heartRate == null) return [];
    const assumed = c.minutes == null && c.amount?.kind === "min" && c.sessions === 1;
    const min = c.minutes ?? (assumed ? c.amount!.value : null);
    return min ? [{ week: c.week, km: c.km, min, hr: c.heartRate, assumed, perBeat: (c.km * 1000) / (min * c.heartRate) }] : [];
  });
  if (pts.length >= 2) {
    const a = pts[0], b = pts[pts.length - 1];
    // Distances are logged to 0.1 km, so anything under 5% is noise
    const raw = ((b.perBeat - a.perBeat) / a.perBeat) * 100;
    const change = Math.round(raw);
    const say = (p: (typeof pts)[number]) => `${p.km} km in ${round1(p.min)} min at ${p.hr} bpm (W${p.week})`;
    const verdict = raw >= TREND ? "fitter" : raw <= -TREND ? "worse" : "same";
    return {
      verdict,
      text: `${say(a)} → ${say(b)}: ${verdict === "same" ? "about the same" : `${Math.abs(change)}% ${change > 0 ? "more" : "less"}`} distance for each heartbeat.${a.assumed || b.assumed ? " Time wasn't logged every week, so the planned minutes are used." : ""}`,
    };
  }
  const logged = cells.filter((c) => c.sessions);
  if (logged.length < 2) return { verdict: "unknown", text: "Can't tell yet whether it is working: it needs two logged weeks to compare." };
  const has = (k: "km" | "heartRate") => logged.filter((c) => c[k] != null).length >= 2;
  const timed = logged.filter((c) => c.minutes != null || c.amount?.kind === "min").length >= 2;
  const lacking = [has("km") ? null : "distance", timed ? null : "time", has("heartRate") ? null : "heart rate"].filter(Boolean);
  const need = lacking.length ? `${lacking.join(" and ").replace(/^./, (x) => x.toUpperCase())} ${lacking.length > 1 ? "weren't" : "wasn't"} logged in two or more weeks` : "Distance, time and heart rate weren't logged together in two or more weeks";
  const hr = logged.filter((c) => c.heartRate != null);
  return {
    verdict: "unknown",
    text: `${hr.length >= 2 ? `Average heart rate ${hr[0].heartRate} bpm (W${hr[0].week}) → ${hr[hr.length - 1].heartRate} bpm (W${hr[hr.length - 1].week}). ` : ""}${need}, so it can't be said whether it is working.`,
  };
}

export function cardioStep(d: ProgressData, span: Span, today: string, maxHr: number | null = null): CardioStep {
  const ws = weeksOf(d, span);
  const logsBy = new Map<string, PCardioLog[]>();
  for (const l of d.cardioLogs) if (l.cardio_prescription_id) logsBy.set(l.cardio_prescription_id, [...(logsBy.get(l.cardio_prescription_id) ?? []), l]);
  // The same session week to week: same name, and the same place among sessions of that name
  type Cell = CardioCell & { amount: Amount | null };
  type Row = { key: string; mode: string; intensity: string | null; cells: Cell[]; done: number; of: number; order: number };
  const rows = new Map<string, Row>();
  ws.forEach((w, wi) => {
    const seen = new Map<string, number>();
    for (const c of [...w.cardio_prescriptions].sort((a, b) => a.order_index - b.order_index)) {
      const name = c.mode.trim().toLowerCase().replace(/\s+/g, " ");
      const nth = (seen.get(name) ?? 0) + 1;
      seen.set(name, nth);
      const key = `${name}#${nth}`;
      const row = rows.get(key) ?? { key, mode: c.mode.trim(), intensity: null, cells: [], done: 0, of: 0, order: 0 };
      // the latest week's wording and position
      row.mode = c.mode.trim();
      row.intensity = (c.intensity ?? "").trim() || null;
      row.order = wi * 100 + c.order_index;
      const logs = logsBy.get(c.id) ?? [];
      const num = (k: "duration_minutes" | "distance_km" | "avg_heart_rate") => logs.map((l) => l[k]).filter((v) => v != null).map(Number);
      const mins = num("duration_minutes"), km = num("distance_km"), hr = num("avg_heart_rate");
      const open = isOpen(w, today);
      const minutes = mins.length ? round1(mins.reduce((a, b) => a + b, 0)) : null;
      const dist = km.length ? round1(km.reduce((a, b) => a + b, 0)) : null;
      const heartRate = hr.length ? Math.round(avg(hr)!) : null;
      const amount = parseAmount(c.duration);
      const got = amount?.kind === "min" ? minutes : amount?.kind === "km" ? dist : null;
      const zone = targetZone(c.intensity, maxHr);
      row.cells.push({
        week: w.week_number,
        open,
        planned: (c.duration ?? "").trim() || "Planned",
        sessions: logs.length,
        minutes,
        km: dist,
        heartRate,
        amount,
        ratio: logs.length && amount && got != null && amount.value > 0 ? round2(got / amount.value) : null,
        zone: zone && heartRate != null ? (heartRate > zone.hi ? "above" : heartRate < zone.lo ? "below" : "in") : null,
      });
      // A week still running is shown but not counted, the same as in the consistency step
      if (!open) {
        row.of++;
        if (logs.length) row.done++;
      }
      rows.set(key, row);
    }
  });
  // Sessions in the latest week first, in plan order; dropped ones after. Weeks a session
  // wasn't planned in still get a cell, so every row has the same weeks.
  const out: CardioRow[] = Array.from(rows.values())
    .sort((a, b) => Math.floor(b.order / 100) - Math.floor(a.order / 100) || (a.order % 100) - (b.order % 100))
    .map((r) => {
      const logged = r.cells.filter((c) => c.sessions > 0);
      const compared = logged.filter((c) => c.ratio != null);
      const unchecked = logged.filter((c) => c.ratio == null && c.amount);
      const amount = { full: compared.filter((c) => c.ratio! >= FULL).length, of: compared.length, unchecked: unchecked.length, kind: (compared[0] ?? unchecked[0])?.amount?.kind ?? null };
      const short = amount.of > 0 && amount.full < amount.of ? `, and the planned amount in ${amount.full} of ${amount.of}` : "";
      const zoned = logged.filter((c) => c.zone);
      const inZone = { in: zoned.filter((c) => c.zone === "in").length, above: zoned.filter((c) => c.zone === "above").length, below: zoned.filter((c) => c.zone === "below").length, of: zoned.length };
      const trend = cardioTrend(r.cells);
      const zone = targetZone(r.intensity, maxHr);
      // Consistency first, then the amount, then the effort, then the response
      const share = r.of ? r.done / r.of : 0;
      const doneText = `${r.done} of ${r.of} done`;
      let call: Call, why: string;
      if (!r.of) [call, why] = ["unknown", "Nothing to judge yet: the first week is still running."];
      else if (share < PARTLY) [call, why] = ["consistency", `${doneText}${short}. Hold the amount, and make getting it done the target for the next phase.`];
      else if (share < CONSISTENT) [call, why] = ["maintain", `${doneText}${short}. Keep the amount until it is done in full every week.`];
      else if (amount.of >= 1 && amount.full / amount.of < CONSISTENT) [call, why] = ["maintain", `${doneText}, but the planned amount in only ${amount.full} of ${amount.of}. Keep it until the planned amount is done.`];
      else if (r.of < 2) [call, why] = ["unknown", `${doneText}. One week is too early to judge.`];
      else if (inZone.of >= 2 && inZone.above / inZone.of > 0.5) [call, why] = ["maintain", `${doneText}, but heart rate was above ${zone?.label ?? "the zone"} in ${inZone.above} of ${inZone.of}. Bring the effort down before adding more.`];
      else if (trend.verdict === "worse") [call, why] = ["maintain", `${doneText}, but each heartbeat covered less distance than at the start. Check sleep and recovery before adding more.`];
      else [call, why] = ["progress", `${doneText}${amount.of ? `, the full amount in ${amount.full} of ${amount.of}` : ""}${trend.verdict === "fitter" ? ", and fitter by the logs" : ""}. Add minutes or km, another session, or a harder zone.`];
      return {
        key: r.key,
        mode: r.mode,
        intensity: r.intensity,
        done: r.done,
        of: r.of,
        zone,
        amount,
        inZone,
        trend,
        call,
        why,
        cells: ws.map((w) => {
          const c = r.cells.find((x) => x.week === w.week_number);
          if (!c) return { week: w.week_number, open: isOpen(w, today), planned: null, sessions: 0, minutes: null, km: null, heartRate: null, ratio: null, zone: null };
          return { week: c.week, open: c.open, planned: c.planned, sessions: c.sessions, minutes: c.minutes, km: c.km, heartRate: c.heartRate, ratio: c.ratio, zone: c.zone };
        }),
      };
    });
  const extra = d.cardioLogs.filter((l) => !l.cardio_prescription_id && ws.some((w) => inWeek(l.log_date, w))).length;
  return { rows: out, done: out.reduce((a, r) => a + r.done, 0), of: out.reduce((a, r) => a + r.of, 0), extra, maxHr };
}

// ---------------------------------------------------------------------------
// Mobility: done, how long unchanged, whether it is working
// ---------------------------------------------------------------------------
export type MobilityRx = { week_id: string; set_label: string | null; exercise_name: string; sets: number | null; reps: string | null };
export type PainTrend = { question: string; points: { week: number; score: number; exercise: string | null }[] };
export type MobilityStep = {
  /** `done` = days ticked in the app; `days` = days given in the check-in; `answer` = the older yes / partly / no; `score` = that week's share of the plan */
  weeks: { week: number; open: boolean; planned: number; done: number; answer: string | null; days: number | null; score: number | null }[];
  rating: Rating;
  /** how much of it was done over the finished weeks ("3 of 4 weeks (75%)"); "–" when it can't be judged */
  doneText: string;
  /** the routine in the phase's last week, by set */
  routine: { set: string; drills: number }[];
  /** how many weeks in a row it has run without a change, up to the phase's last week */
  unchanged: number | null;
  /** the count ran into weeks that weren't loaded: it is at least this many */
  atLeast: boolean;
  /** the week it last changed */
  since: number | null;
  flexibility: { test: string; first: { value: string; on: string | null }; last: { value: string; on: string | null } | null }[];
  pain: PainTrend[];
  call: Call;
  why: string;
};

/** `loaded`: the weeks whose routine was read (`rx` holds only those). `pain`: the weekly pain scores, where the client has a pain question. */
export function mobilityStep(d: ProgressData, span: Span, rx: MobilityRx[], loaded: string[], assessments: AssessmentRow[], today: string, pain: PainTrend[] = []): MobilityStep {
  const ws = weeksOf(d, span);
  const weeks = ws.map((w) => {
    const planned = w.schedule_days.filter((s) => s.mobility_set).length;
    const done = mobilityTicks(d, w);
    const fb = d.feedback.find((f) => f.week_id === w.id);
    const answer = fb?.mobility_done ?? null, days = fb?.mobility_days ?? null;
    return { week: w.week_number, open: isOpen(w, today), planned, done, answer, days, score: mobilityScore(planned, done, answer, days) };
  });
  // Days were given, but the plan sets none to rate them against
  const noDays = weeks.some((w) => !w.open && w.days != null && !w.planned);
  const total = mobilityTotal(weeks.filter((w) => !w.open));
  const rating = total.rating;

  const byWeek = new Map<string, MobilityRx[]>();
  for (const r of rx) byWeek.set(r.week_id, [...(byWeek.get(r.week_id) ?? []), r]);
  const sig = (rows: MobilityRx[] | undefined) => (rows ?? []).map((m) => `${m.set_label}|${m.exercise_name}|${m.sets}|${m.reps}`).sort().join(";");
  const upTo = d.weeks.filter((w) => w.week_number <= span.toWeek).sort((a, b) => b.week_number - a.week_number);
  const last = upTo[0];
  const target = last ? sig(byWeek.get(last.id)) : "";
  let unchanged: number | null = null;
  let since: number | null = null;
  let atLeast = false;
  if (target) {
    unchanged = 0;
    for (const w of upTo) {
      if (!loaded.includes(w.id)) {
        atLeast = true;
        break;
      }
      if (sig(byWeek.get(w.id)) !== target) break;
      unchanged++;
      since = w.week_number;
    }
  }
  const sets = new Map<string, number>();
  for (const r of last ? byWeek.get(last.id) ?? [] : []) sets.set(r.set_label?.trim() || "Routine", (sets.get(r.set_label?.trim() || "Routine") ?? 0) + 1);

  const tests = new Map<string, { value: string; on: string | null }[]>();
  for (const a of [...assessments].sort((x, y) => x.number - y.number))
    for (const r of a.assessment_results)
      if (r.section === "Flexibility" && (r.value ?? "").trim()) tests.set(r.test_name, [...(tests.get(r.test_name) ?? []), { value: r.value!.trim(), on: r.tested_on ?? a.data_entry_date }]);

  const stale = (unchanged ?? 0) >= 4;
  const doneText = `Done: ${total.text}`;
  let call: Call, why: string;
  if (!target) [call, why] = ["unknown", "No mobility routine in the plan."];
  else if (rating === "unknown")
    [call, why] = ["unknown", weeks.every((w) => w.open) ? "The first week is still running." : noDays ? "The check-in gives the days it was done, but the plan sets no mobility days to rate them against. Put the routine on its days in the weekly plan." : "No check-in answer, and too few days ticked in the app to tell. Ask on the next call before changing the routine."];
  else if (rating === "not") [call, why] = ["consistency", `${doneText}. Keep the routine, and make doing it the target for the next phase.`];
  else if (rating === "partly") [call, why] = ["maintain", `${doneText}. Keep the routine until it is done as planned.`];
  else if (stale) [call, why] = ["progress", `${doneText}, and the routine has not changed for ${atLeast ? "at least " : ""}${unchanged} weeks. New drills, longer holds or more sets.`];
  else [call, why] = ["maintain", `${doneText}. The routine changed ${unchanged === 1 ? "this week" : `${unchanged} weeks ago`}, so it has more to give.`];
  return {
    weeks,
    rating,
    doneText: total.text,
    routine: Array.from(sets.entries()).map(([set, drills]) => ({ set, drills })),
    unchanged,
    atLeast,
    since,
    flexibility: Array.from(tests.entries()).map(([test, r]) => ({ test, first: r[0], last: r.length > 1 ? r[r.length - 1] : null })),
    pain,
    call,
    why,
  };
}

/**
 * The weekly 0-10 pain scores across the phase, one line per pain question.
 * A question keeps its id from week to week (a draft copies it forward).
 */
export function painTrends(weeks: { id: string; week_number: number; questions: { id: string; text: string; kind: string }[] }[], answers: Map<string, Record<string, { value?: unknown; exercise?: string | null } | undefined>>): PainTrend[] {
  const out = new Map<string, PainTrend>();
  for (const w of [...weeks].sort((a, b) => a.week_number - b.week_number))
    for (const q of w.questions) {
      if (q.kind !== "pain") continue;
      const t = out.get(q.id) ?? { question: q.text, points: [] };
      t.question = q.text;
      const a = answers.get(w.id)?.[q.id];
      if (a && a.value != null && a.value !== "" && Number.isFinite(Number(a.value))) t.points.push({ week: w.week_number, score: Number(a.value), exercise: a.exercise ?? null });
      out.set(q.id, t);
    }
  return Array.from(out.values()).filter((t) => t.points.length);
}

// ---------------------------------------------------------------------------
// 3 and 4. Goals and challenges: the forced part of the review
// ---------------------------------------------------------------------------
/**
 * Each live measured goal and open challenge, counted as done once it has been
 * looked at in the last week. Challenges about sleep, energy or how workouts
 * feel carry the trend the check-ins point to.
 */
export function checklistRows(views: GoalView[], challenges: Challenge[], scores: Wellbeing[], today: string) {
  const recent = (on: string | null) => !!on && on >= addDays(today, -7);
  const open = challenges.filter((c) => !c.resolved_on);
  const trends = new Map(open.map((c) => [c.id, checkinTrend(c, scores)]));
  return {
    goals: views
      .filter((v) => v.goal.metric && !v.goal.closed_on && !v.goal.outcome)
      .map((v) => ({ id: v.goal.id, description: v.goal.description, verdict: VERDICT_LABEL[v.verdict], note: v.note, done: recent(v.goal.reviewed_on) })),
    challenges: open.map((c) => ({ id: c.id, title: c.title, trend: c.trend, hint: trends.get(c.id)?.text ?? null, suggested: trends.get(c.id)?.trend ?? null, done: recent(c.reviewed_on) })),
    hints: Object.fromEntries(open.flatMap((c) => (trends.get(c.id) ? [[c.id, trends.get(c.id)!.text]] : []))) as Record<string, string>,
  };
}
