// Weekly progress and profile numbers. Pure functions over plain data, so
// they can be tested without a database. Same rules as the approved weekly
// summary PDF:
//   - volume load = reps × weight; bodyweight/band = reps; holds = seconds;
//     compared as % change, same session vs same session
//   - "last time" = the previous week that has logged data
//   - estimated 1RM = Epley, from sets of 12 reps or fewer

import { bodyLabel, freeWeight, helped, helpOnly, loadText, machineLabel, machines, withinBody } from "@/lib/logged-weight";
import { exerciseKey, toUnit, type Unit } from "@/lib/units";

export { exerciseKey, toUnit };
export type { Unit };
export type PEx = { id: string; pattern: string | null; exercise_name: string; order_index: number; prescribed_weight?: string | null; added_by_client?: boolean; prescribed_sets?: number | null; prescribed_reps?: string | null; rep_test?: boolean | null; set_plan?: unknown[] | null };
export type PSession = { id: string; label: string; order_index: number; exercise_prescriptions: PEx[] };
export type PCardio = { id: string; mode: string; duration: string | null; order_index: number; intensity?: string | null };
export type PWeek = {
  id: string;
  week_number: number;
  phase_label: string | null;
  nutrition_phase?: string | null;
  start_date: string | null;
  /** when the client marked the week finished (they can do so before its 7 days are up) */
  client_completed_at?: string | null;
  client_note: string | null;
  sessions: PSession[];
  cardio_prescriptions: PCardio[];
  schedule_days: { day_number: number; mobility_set: string | null; session_id: string | null }[];
};
export type PSet = {
  exercise_prescription_id: string;
  reps_logged: number | null;
  weight_logged: number | null;
  weight_unit: Unit;
  duration_seconds: number | null;
  session_date: string;
  set_number?: number | null;
  /** weighted pull-ups: the body weight counted into weight_logged, in weight_unit */
  bodyweight?: number;
};
export type PWeight = { log_date: string; weight: number; unit: Unit };
export type PNutrition = { log_date: string; calories: number | null; protein: number | null };
export type PTarget = { effective_from: string; calories_min: number | null; calories_max: number | null; protein_g: number | null };
export type PFeedback = { week_id: string; resistance_done: string | null; cardio_done: string | null; mobility_done: string | null; /** days mobility was done (check-ins since 0054) */ mobility_days?: number | null; performance: number | null; sleep: number | null; energy: number | null };
export type PCardioLog = { cardio_prescription_id: string | null; log_date: string; duration_minutes: number | null; distance_km: number | null; avg_heart_rate?: number | null };
export type PMobilityLog = { week_id: string | null; log_date: string; completed: boolean };

export type ProgressData = {
  unit: Unit;
  targetWeight: number | null;
  weeks: PWeek[]; // live weeks only
  /** as they count: a logged pair halved, body weight added on weighted pull-ups (lib/logged-weight.ts) */
  sets: PSet[];
  weights: PWeight[];
  nutrition: PNutrition[];
  targets: PTarget[];
  feedback: PFeedback[];
  cardioLogs: PCardioLog[];
  mobilityLogs: PMobilityLog[];
};

export const addDays = (d: string, n: number) => {
  const x = new Date(d + "T12:00:00Z");
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const round1 = (n: number) => Math.round(n * 10) / 10;

export function setVolume(s: PSet) {
  const amount = s.duration_seconds ?? s.reps_logged ?? 0;
  if (!s.weight_logged) return amount;
  return amount * toUnit(s.weight_logged, s.weight_unit, "kg");
}
export function epley(weight: number, reps: number) {
  return reps === 1 ? weight : weight * (1 + reps / 30);
}
/** An est. 1RM is read from sets of this many reps or fewer. */
export const E1RM_MAX_REPS = 12;
/** In a Strength phase, from sets of this many or fewer when there are any: Epley reads high from longer sets. */
export const STRENGTH_MAX_REPS = 6;
/**
 * The best est. 1RM of a group of sets, and the set it came from. One rule
 * for the phase review and for the base of the next phase's loads
 * (lib/phase-analysis.ts, lib/phase-plan.ts), so both show the same figure.
 */
export function bestE1rm<T extends { weight: number; reps: number }>(sets: T[], strength: boolean): { e1rm: number; set: T } | null {
  const ok = sets.filter((s) => s.weight > 0 && s.reps >= 1 && s.reps <= E1RM_MAX_REPS);
  const heavy = strength ? ok.filter((s) => s.reps <= STRENGTH_MAX_REPS) : [];
  let best: { e1rm: number; set: T } | null = null;
  for (const s of heavy.length ? heavy : ok) {
    const e = epley(s.weight, s.reps);
    if (!best || e > best.e1rm) best = { e1rm: e, set: s };
  }
  return best;
}

function sorted(weeks: PWeek[]) {
  return [...weeks].filter((w) => w.start_date).sort((a, b) => a.week_number - b.week_number);
}

/** Index: prescription id → { week, session, exercise } */
function index(weeks: PWeek[]) {
  const ex = new Map<string, { week: PWeek; session: PSession; ex: PEx }>();
  for (const w of weeks) for (const s of w.sessions) for (const e of s.exercise_prescriptions) ex.set(e.id, { week: w, session: s, ex: e });
  return ex;
}

/**
 * A week still running: its 7 days aren't up and the client hasn't marked it
 * finished. The phase clock (lib/phase-clock.ts) closes a week the same way,
 * so a review that falls due early still counts its last week.
 */
export const weekOpen = (w: Pick<PWeek, "start_date" | "client_completed_at">, today: string) => !w.client_completed_at && addDays(w.start_date!, 6) >= today;

/** The latest week that has finished (or the current one if none has). */
export function defaultReportWeek(weeks: PWeek[], today: string) {
  const ws = sorted(weeks);
  const done = ws.filter((w) => !weekOpen(w, today));
  return (done[done.length - 1] ?? ws[ws.length - 1]) || null;
}

function inWeek(date: string, w: PWeek) {
  return w.start_date! <= date && date <= addDays(w.start_date!, 6);
}

export function weeklyWeights(d: ProgressData) {
  return sorted(d.weeks)
    .map((w) => {
      const logs = d.weights.filter((x) => inWeek(x.log_date, w));
      const ws = logs.map((x) => toUnit(Number(x.weight), x.unit, d.unit));
      const last = logs.reduce<string | null>((m, x) => (m === null || x.log_date > m ? x.log_date : m), null);
      return { week: w.week_number, avg: ws.length ? round1(ws.reduce((a, b) => a + b, 0) / ws.length) : null, n: ws.length, last };
    })
    .filter((x) => x.avg !== null) as { week: number; avg: number; n: number; last: string }[];
}

export function startWeight(d: ProgressData) {
  const first = firstWeighIn(d);
  return first ? round1(toUnit(Number(first.weight), first.unit, d.unit)) : null;
}

export function firstWeighIn(d: ProgressData) {
  return [...d.weights].sort((a, b) => (a.log_date < b.log_date ? -1 : 1))[0] ?? null;
}

function weekHasData(d: ProgressData, w: PWeek, ix: ReturnType<typeof index>) {
  return d.sets.some((s) => ix.get(s.exercise_prescription_id)?.week.id === w.id) || d.feedback.some((f) => f.week_id === w.id);
}

const yesScore = (v: string | null) => (v === "yes" ? 1 : v === "partly" ? 0.5 : v === "no" ? 0 : null);

export type ConsistencyRow = { label: string; done: number; of: number; text: string };
export type WeekReport = {
  week: PWeek;
  prev: PWeek | null;
  weight: { points: { week: number; avg: number }[]; start: number | null; target: number | null; change: number | null };
  consistency: ConsistencyRow[];
  felt: { label: string; now: number | null; before: number | null }[] | null;
  volume: { session: string; pct: number; now: number; before: number }[];
  /** Per exercise, over the last 4 weeks with logs (this week last), grouped by this week's sessions */
  exercises: ExerciseTrends;
  cardio: { label: string; now: number | null; before: number | null; unit: "km" | "min" }[];
  newThisWeek: string | null;
};

export function weekReport(d: ProgressData, weekId: string): WeekReport | null {
  const ws = sorted(d.weeks);
  const w = ws.find((x) => x.id === weekId);
  if (!w) return null;
  const ix = index(ws);
  const earlier = ws.filter((x) => x.week_number < w.week_number);
  const prev = [...earlier].reverse().find((x) => weekHasData(d, x, ix)) ?? null;

  // 1. Weight, last 4 weeks up to this one
  const weekly = weeklyWeights(d).filter((x) => x.week <= w.week_number).slice(-4);
  const start = startWeight(d);
  const last = weekly[weekly.length - 1];
  const before = weekly[weekly.length - 2];
  const weight = { points: weekly, start, target: d.targetWeight, change: last && before && last.week === w.week_number ? round1(last.avg - before.avg) : null };

  // 2. Consistency
  const setsThisWeek = d.sets.filter((s) => ix.get(s.exercise_prescription_id)?.week.id === w.id);
  const sessionsDone = new Set(setsThisWeek.map((s) => ix.get(s.exercise_prescription_id)!.session.id)).size;
  const fb = d.feedback.find((f) => f.week_id === w.id) ?? null;
  const cardioIds = new Set(w.cardio_prescriptions.map((c) => c.id));
  const cardioDone = new Set(d.cardioLogs.filter((c) => c.cardio_prescription_id && cardioIds.has(c.cardio_prescription_id)).map((c) => c.cardio_prescription_id)).size;
  const mobilityDays = w.schedule_days.filter((s) => s.mobility_set).length;
  const mobilityLogged = d.mobilityLogs.filter((m) => m.completed && (m.week_id === w.id || inWeek(m.log_date, w))).length;
  const mobScore = yesScore(fb?.mobility_done ?? null);
  const mobSaid = fb?.mobility_days ?? null;
  const weighIns = new Set(d.weights.filter((x) => inWeek(x.log_date, w)).map((x) => x.log_date)).size;
  const calDays = new Set(d.nutrition.filter((x) => x.calories != null && inWeek(x.log_date, w)).map((x) => x.log_date)).size;
  const consistency: ConsistencyRow[] = [
    { label: "Workouts", done: sessionsDone, of: w.sessions.length, text: `${sessionsDone} of ${w.sessions.length}` },
    ...(w.cardio_prescriptions.length ? [{ label: "Cardio", done: cardioDone, of: w.cardio_prescriptions.length, text: `${cardioDone} of ${w.cardio_prescriptions.length}` }] : []),
    // The days given in the check-in come first: it is the client's own count, started from what they ticked
    ...(mobSaid != null && mobilityDays
      ? [{ label: "Mobility", done: Math.min(mobSaid, mobilityDays), of: mobilityDays, text: `${Math.min(mobSaid, mobilityDays)} of ${mobilityDays} days` }]
      : mobSaid != null
        ? [{ label: "Mobility", done: mobSaid > 0 ? 1 : 0, of: 1, text: `${mobSaid} day${mobSaid === 1 ? "" : "s"}` }]
      : mobilityLogged > 0 && mobilityDays
      ? [{ label: "Mobility", done: Math.min(mobilityLogged, mobilityDays), of: mobilityDays, text: `${Math.min(mobilityLogged, mobilityDays)} of ${mobilityDays} days` }]
      : mobScore !== null
        ? [{ label: "Mobility", done: mobScore, of: 1, text: fb!.mobility_done === "yes" ? "Done" : fb!.mobility_done === "partly" ? "Partly" : "Not done" }]
        : []),
    { label: "Weigh-ins", done: Math.min(weighIns, 3), of: 3, text: `${weighIns} (aim 3+)` },
    { label: "Calories logged", done: calDays, of: 7, text: `${calDays} of 7 days` },
  ];

  // 3. How you felt
  const pfb = prev ? d.feedback.find((f) => f.week_id === prev.id) ?? null : null;
  const felt = fb
    ? (["performance", "sleep", "energy"] as const).map((k) => ({
        label: k === "performance" ? "Workouts" : k[0].toUpperCase() + k.slice(1),
        now: fb[k] != null ? Number(fb[k]) : null,
        before: pfb?.[k] != null ? Number(pfb[k]) : null,
      }))
    : null;

  // 4. Volume, same session vs the previous week's session in the same position
  const volOf = (week: PWeek) => {
    const m = new Map<number, { label: string; v: number }>();
    for (const s of d.sets) {
      const meta = ix.get(s.exercise_prescription_id);
      // client-added exercises would make sessions incomparable week to week
      if (!meta || meta.week.id !== week.id || meta.ex.added_by_client) continue;
      const cur = m.get(meta.session.order_index) ?? { label: meta.session.label, v: 0 };
      cur.v += setVolume(s);
      m.set(meta.session.order_index, cur);
    }
    return m;
  };
  const volume: WeekReport["volume"] = [];
  if (prev) {
    const now = volOf(w);
    const then = volOf(prev);
    for (const [k, v] of Array.from(now.entries()).sort((a, b) => a[0] - b[0])) {
      const b = then.get(k);
      if (b && b.v > 0) volume.push({ session: v.label, pct: Math.round(((v.v - b.v) / b.v) * 100), now: Math.round(v.v), before: Math.round(b.v) });
    }
  }

  // 5. Cardio per session: distance if logged, else minutes
  const cardioOf = (week: PWeek, c: PCardio) => d.cardioLogs.filter((l) => l.cardio_prescription_id === c.id);
  const cardio: WeekReport["cardio"] = [...w.cardio_prescriptions]
    .sort((a, b) => a.order_index - b.order_index)
    .map((c) => {
      const pc = prev ? [...prev.cardio_prescriptions].sort((a, b) => a.order_index - b.order_index).find((x) => x.order_index === c.order_index) ?? null : null;
      const now = cardioOf(w, c);
      const before = pc ? cardioOf(prev!, pc) : [];
      const useKm = now.some((l) => l.distance_km) || before.some((l) => l.distance_km);
      const sum = (ls: PCardioLog[]) => {
        const vals = ls.map((l) => (useKm ? l.distance_km : l.duration_minutes)).filter((v) => v != null).map(Number);
        return vals.length ? round1(vals.reduce((a, b) => a + b, 0)) : null;
      };
      return { label: c.mode, now: sum(now), before: sum(before), unit: useKm ? "km" : "min" };
    });

  const next = ws.find((x) => x.week_number === w.week_number + 1);
  return { week: w, prev, weight, consistency, felt, volume, exercises: exerciseTrends(d, w, ws, ix), cardio, newThisWeek: next?.client_note ?? null };
}

// ---------------------------------------------------------------------------
// Exercise by exercise: the last 4 weeks with logs (this week last)
// ---------------------------------------------------------------------------
/** One week of one exercise; null fields when not done that week */
export type ExercisePoint = {
  /** reps × weight (in the client's unit), or total reps / seconds when there's no weight */
  volume: number;
  /** best Epley estimate from weighted sets of 12 reps or fewer */
  e1rm: number | null;
  /** heaviest set (most reps at that weight); for bodyweight the most reps, for holds the longest */
  best: { weight: number | null; reps: number | null; seconds: number | null; score: number; /** pull-ups that count body weight: the weight added on top of it; below zero, the support taken off */ added?: number };
} | null;
export type ExerciseRow = {
  name: string;
  kind: "load" | "reps" | "seconds";
  points: ExercisePoint[];
  /** weeks of the window left out because they were on another machine: "Another machine in Week 36" */
  note?: string;
};
export type ExerciseTrends = { weeks: number[]; sessions: { label: string; rows: ExerciseRow[] }[] };

function exerciseTrends(d: ProgressData, w: PWeek, ws: PWeek[], ix: ReturnType<typeof index>): ExerciseTrends {
  const bad = new Set(outlierSets(d, (id) => ix.get(id)?.ex.exercise_name));
  const setsByEx = new Map<string, PSet[]>();
  for (const s of d.sets) if (!bad.has(s)) setsByEx.set(s.exercise_prescription_id, [...(setsByEx.get(s.exercise_prescription_id) ?? []), s]);
  const logged = (week: PWeek) => week.sessions.some((x) => x.exercise_prescriptions.some((e) => setsByEx.has(e.id)));
  const win = ws.filter((x) => x.week_number <= w.week_number && logged(x)).slice(-4);
  if (!win.length || win[win.length - 1].id !== w.id) return { weeks: [], sessions: [] };

  const pointOf = (sets: PSet[]): ExercisePoint => {
    if (!sets.length) return null;
    let volume = 0;
    let e1rm: number | null = null;
    let best: NonNullable<ExercisePoint>["best"] | null = null;
    for (const s of sets) {
      const wt = s.weight_logged ? toUnit(Number(s.weight_logged), s.weight_unit, d.unit) : null;
      const amount = s.duration_seconds ?? s.reps_logged ?? 0;
      volume += wt ? amount * wt : amount;
      if (wt && s.reps_logged && s.reps_logged > 0 && s.reps_logged <= 12) {
        const est = epley(wt, s.reps_logged);
        if (e1rm == null || est > e1rm) e1rm = est;
      }
      // heaviest weight first, then most reps / longest hold
      const score = (wt ?? 0) * 1000 + amount;
      if (!best || score > best.score)
        best = { weight: wt != null ? round1(wt) : null, reps: s.reps_logged, seconds: s.duration_seconds, score, ...(wt != null && s.bodyweight != null ? { added: round1(wt - toUnit(s.bodyweight, s.weight_unit, d.unit)) } : {}) };
    }
    return { volume: Math.round(volume), e1rm: e1rm != null ? round1(e1rm) : null, best: best! };
  };
  // Sets for an exercise (by name) in a week: from the session in the same position if it's there, else anywhere that week.
  // Only on the machine it is on this week: another machine's weights can't be compared.
  const mach = machines(d);
  const done = (week: PWeek, key: string) => week.sessions.flatMap((x) => x.exercise_prescriptions.filter((e) => exerciseKey(e.exercise_name) === key && setsByEx.has(e.id)));
  const setsFor = (week: PWeek, sessionOrder: number, key: string, machine: number) => {
    const pick = (ss: PSession[]) => ss.flatMap((x) => x.exercise_prescriptions.filter((e) => exerciseKey(e.exercise_name) === key && (mach.at.get(e.id) ?? 0) === machine)).flatMap((e) => setsByEx.get(e.id) ?? []);
    const same = pick(week.sessions.filter((x) => x.order_index === sessionOrder));
    return same.length ? same : pick(week.sessions);
  };

  const sessions = [...w.sessions]
    .sort((a, b) => a.order_index - b.order_index)
    .map((sess) => {
      const seen = new Set<string>();
      const rows: ExerciseRow[] = [];
      for (const e of [...sess.exercise_prescriptions].sort((a, b) => a.order_index - b.order_index)) {
        const key = exerciseKey(e.exercise_name);
        if (seen.has(key) || !(setsByEx.get(e.id)?.length)) continue;
        seen.add(key);
        const machine = mach.at.get(e.id) ?? 0;
        const points = win.map((week) => pointOf(setsFor(week, sess.order_index, key, machine)));
        const now = (setsByEx.get(e.id) ?? []);
        const kind = now.some((x) => x.weight_logged) ? "load" : now.some((x) => x.duration_seconds) ? "seconds" : "reps";
        // weeks it was done, but on another machine
        const other = win.filter((week, i) => !points[i] && done(week, key).length).map((week) => week.week_number);
        const differently = freeWeight(e.exercise_name, e.prescribed_weight) || now.some((x) => x.bodyweight != null) || helped(e.exercise_name, e.prescribed_weight);
        const note = other.length ? `${differently ? "Logged differently" : "Another machine"} in Week${other.length > 1 ? "s" : ""} ${other.join(", ")}` : undefined;
        rows.push({ name: e.exercise_name.trim(), kind, points, ...(note ? { note } : {}) });
      }
      return { label: sess.label, rows };
    })
    .filter((x) => x.rows.length);
  return { weeks: win.map((x) => x.week_number), sessions };
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------
export const PANELS = [
  { pattern: "Squat", label: "Squat" },
  { pattern: "Hinge", label: "Hinge" },
  { pattern: "Push", label: "Push (chest press)" },
  { pattern: "Vertical Pull", label: "Vertical pull" },
  { pattern: "Horizontal Pull", label: "Horizontal pull" },
] as const;

export type StrengthPoint = { week: number; e1rm: number; exercise: string; best: string };
export type Panel = { label: string; points: StrengthPoint[]; exercises: string[] };


/**
 * Sets whose weight is far above the usual weight for that exercise: likely
 * typos. "Usual" is on the same machine, so a second machine with a much
 * heavier stack is not thrown out as a typo.
 */
export function outlierSets(d: Pick<ProgressData, "weeks" | "sets">, exName: (id: string) => string | undefined) {
  const mach = machines(d);
  const keyOf = (id: string) => {
    const n = exName(id);
    return n ? `${exerciseKey(n)} #${mach.at.get(id) ?? 0}` : null;
  };
  const byName = new Map<string, number[]>();
  for (const s of d.sets) {
    const k = keyOf(s.exercise_prescription_id);
    if (!k || !s.weight_logged) continue;
    byName.set(k, [...(byName.get(k) ?? []), toUnit(Number(s.weight_logged), s.weight_unit, "kg")]);
  }
  const median = new Map<string, number>();
  for (const [k, v] of Array.from(byName.entries())) {
    const x = [...v].sort((a, b) => a - b);
    median.set(k, x[Math.floor(x.length / 2)]);
  }
  return d.sets.filter((s) => {
    const k = keyOf(s.exercise_prescription_id);
    // a pull-up that counts body weight goes from heavy support to none: far above its usual weight, and no typo
    if (!k || !s.weight_logged || withinBody(s)) return false;
    const m = median.get(k);
    return m != null && m > 0 && toUnit(Number(s.weight_logged), s.weight_unit, "kg") > m * 3;
  });
}

/** One panel per pattern: each week's main lift for that pattern and its best estimated 1RM. */
export function strengthPanels(d: ProgressData): Panel[] {
  const ws = sorted(d.weeks);
  const ix = index(ws);
  const bad = new Set(outlierSets(d, (id) => ix.get(id)?.ex.exercise_name));
  const byEx = new Map<string, PSet[]>();
  for (const s of d.sets) if (!bad.has(s)) byEx.set(s.exercise_prescription_id, [...(byEx.get(s.exercise_prescription_id) ?? []), s]);
  const mach = machines(d);
  return PANELS.map((p) => {
    // each point with the machine it was on; an exercise seen on more than one gets a line for each
    const found: (StrengthPoint & { key: string; machine: number; label: string })[] = [];
    const display = new Map<string, string>();
    for (const w of ws) {
      // Main lift = the first exercise of this pattern in the week (by session, then order) that has weighted sets
      const candidates = [...w.sessions]
        .sort((a, b) => a.order_index - b.order_index)
        .flatMap((s) => [...s.exercise_prescriptions].sort((a, b) => a.order_index - b.order_index))
        .filter((e) => (e.pattern ?? "").toLowerCase() === p.pattern.toLowerCase());
      for (const e of candidates) {
        // help that could not be taken off body weight (a band, no weigh-in) is not a load to chart
        const sets = (byEx.get(e.id) ?? []).filter((s) => s.weight_logged && s.reps_logged && s.reps_logged > 0 && s.reps_logged <= 12 && !helpOnly(e.exercise_name, e.prescribed_weight, s));
        if (!sets.length) continue;
        let best = 0;
        let bestSet = "";
        for (const s of sets) {
          const wt = toUnit(Number(s.weight_logged), s.weight_unit, d.unit);
          const v = epley(wt, s.reps_logged!);
          if (v > best) {
            best = v;
            bestSet = `${loadText(s, d.unit)} × ${s.reps_logged}`;
          }
        }
        const key = exerciseKey(e.exercise_name);
        if (!display.has(key)) display.set(key, e.exercise_name.trim());
        const level = mach.level.get(e.id);
        found.push({
          week: w.week_number, e1rm: round1(best), exercise: display.get(key)!, best: bestSet, key, machine: mach.at.get(e.id) ?? 0,
          label: bodyLabel(sets) ?? (level == null ? "" : machineLabel({ name: e.exercise_name, text: e.prescribed_weight, level: toUnit(level, "kg", d.unit), unit: d.unit })),
        });
        break;
      }
    }
    // A single week at a very different weight, with the exercise back on its usual one afterwards, is an odd week
    // (a slip in logging), not a machine: it is left out, as it would be a spike on the line
    const weeksOn = (x: { key: string; machine: number }) => found.filter((y) => y.key === x.key && y.machine === x.machine).length;
    const kept = found.filter((x) => weeksOn(x) > 1 || !found.some((y) => y.key === x.key && y.machine !== x.machine && y.week > x.week));
    // Different machines are different lines: "Lat Pulldown (machine around 82 kg)", named by its latest weight
    const split = new Set(kept.filter((x) => kept.some((y) => y.key === x.key && y.machine !== x.machine)).map((x) => x.key));
    const latest = new Map<string, string>();
    for (const x of kept) if (split.has(x.key) && x.label) latest.set(`${x.key} #${x.machine}`, x.label);
    const points: StrengthPoint[] = kept.map(({ key, machine, label: _label, ...pt }) => {
      const tag = latest.get(`${key} #${machine}`);
      return tag ? { ...pt, exercise: `${pt.exercise} (${tag[0].toLowerCase()}${tag.slice(1)})` } : pt;
    });
    return { label: p.label, points, exercises: Array.from(new Set(points.map((x) => x.exercise))) };
  });
}

export function phaseJourney(weeks: PWeek[]) {
  const out: { phase: string; from: number; to: number }[] = [];
  for (const w of sorted(weeks)) {
    const ph = (w.phase_label ?? "").trim() || "—";
    const last = out[out.length - 1];
    if (last && last.phase.toLowerCase() === ph.toLowerCase()) last.to = w.week_number;
    else out.push({ phase: ph, from: w.week_number, to: w.week_number });
  }
  return out;
}

export function adherence(d: ProgressData, lastNWeeks = 12) {
  const ws = sorted(d.weeks);
  const ix = index(ws);
  const span = ws.slice(-lastNWeeks);
  let prescribed = 0, done = 0, cardioP = 0, cardioD = 0, days = 0, calDays = 0, inRange = 0, rangeDays = 0;
  for (const w of span) {
    prescribed += w.sessions.length;
    done += new Set(d.sets.filter((s) => ix.get(s.exercise_prescription_id)?.week.id === w.id).map((s) => ix.get(s.exercise_prescription_id)!.session.id)).size;
    const ids = new Set(w.cardio_prescriptions.map((c) => c.id));
    cardioP += ids.size;
    cardioD += new Set(d.cardioLogs.filter((c) => c.cardio_prescription_id && ids.has(c.cardio_prescription_id)).map((c) => c.cardio_prescription_id)).size;
    for (let i = 0; i < 7; i++) {
      const day = addDays(w.start_date!, i);
      days++;
      const n = d.nutrition.find((x) => x.log_date === day && x.calories != null);
      if (!n) continue;
      calDays++;
      const t = [...d.targets].filter((x) => x.effective_from <= day).sort((a, b) => (a.effective_from < b.effective_from ? 1 : -1))[0];
      if (t && (t.calories_min || t.calories_max)) {
        rangeDays++;
        const lo = (t.calories_min ?? t.calories_max!) * 0.9;
        const hi = (t.calories_max ?? t.calories_min!) * 1.1;
        if (n.calories! >= lo && n.calories! <= hi) inRange++;
      }
    }
  }
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
  return {
    weeks: span.length,
    sessions: { done, of: prescribed, pct: pct(done, prescribed) },
    cardio: { done: cardioD, of: cardioP, pct: pct(cardioD, cardioP) },
    calories: { done: calDays, of: days, pct: pct(calDays, days) },
    onTarget: { done: inRange, of: rangeDays, pct: pct(inRange, rangeDays) },
  };
}

export type Wellbeing = {
  week: number;
  performance: number | null; sleep: number | null; energy: number | null;
  resistance: string | null; cardio: string | null; mobility: string | null;
};
export function wellbeing(d: ProgressData): Wellbeing[] {
  const ws = sorted(d.weeks);
  const n = (v: unknown) => (v != null ? Number(v) : null);
  return ws
    .map((w) => {
      const f = d.feedback.find((x) => x.week_id === w.id);
      return f
        ? { week: w.week_number, performance: n(f.performance), sleep: n(f.sleep), energy: n(f.energy), resistance: f.resistance_done ?? null, cardio: f.cardio_done ?? null, mobility: f.mobility_done ?? null }
        : null;
    })
    .filter(Boolean) as Wellbeing[];
}

export function milestones(
  d: ProgressData,
  panels: Panel[],
  weightGoal?: { start_value: number | null; target_num: number | null; start_date: string | null } | null,
) {
  const out: { title: string; detail: string }[] = [];
  const weekly = weeklyWeights(d);
  const start = startWeight(d);
  if (weekly.length && start !== null) {
    const low = weekly.reduce((a, b) => (b.avg < a.avg ? b : a));
    const high = weekly.reduce((a, b) => (b.avg > a.avg ? b : a));
    if (start - low.avg >= 1) out.push({ title: `Lowest weekly weight: ${low.avg} ${d.unit}`, detail: `Week ${low.week}, ${round1(start - low.avg)} ${d.unit} below where you started` });
    else if (high.avg - start >= 1) out.push({ title: `Highest weekly weight: ${high.avg} ${d.unit}`, detail: `Week ${high.week}, ${round1(high.avg - start)} ${d.unit} above where you started` });
    if (weightGoal && weightGoal.start_value != null && weightGoal.target_num != null) {
      // A live weight goal: only weeks since it was set count, in the direction it was set
      const { start_value: from, target_num: to, start_date: since } = weightGoal;
      const startOf = new Map(d.weeks.map((w) => [w.week_number, w.start_date]));
      const hit = weekly.find((x) => (!since || (startOf.get(x.week) ?? "") >= since) && (from > to ? x.avg <= to : x.avg >= to));
      if (hit) out.push({ title: "Goal weight reached", detail: `Week ${hit.week}: ${hit.avg} ${d.unit}` });
    } else if (d.targetWeight != null) {
      const hit = weekly.find((x) => (start > d.targetWeight! ? x.avg <= d.targetWeight! : x.avg >= d.targetWeight!));
      if (hit) out.push({ title: "Goal weight reached", detail: `Week ${hit.week}: ${hit.avg} ${d.unit}` });
    }
  }
  for (const p of panels) {
    if (!p.points.length) continue;
    const best = p.points.reduce((a, b) => (b.e1rm > a.e1rm ? b : a));
    const first = p.points[0];
    if (best.week !== first.week) out.push({ title: `${p.label}: best ${best.best}`, detail: `${best.exercise}, Week ${best.week}` });
  }
  const runs = d.cardioLogs.filter((c) => c.distance_km);
  if (runs.length) {
    const longest = runs.reduce((a, b) => (Number(b.distance_km) > Number(a.distance_km) ? b : a));
    out.push({ title: `Longest cardio: ${round1(Number(longest.distance_km))} km`, detail: longest.log_date });
  }
  const totalSessions = new Set(d.sets.map((s) => `${s.session_date}`)).size;
  if (totalSessions >= 10) out.push({ title: `${totalSessions} training days logged`, detail: `Across ${sorted(d.weeks).length} weeks` });
  return out;
}
