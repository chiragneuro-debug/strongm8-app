// How a phase did, exercise by exercise (Chirag, 2026-12-14). Pure: no database.
//
// The templates change the work on purpose from Week 1 to Week 4: the reps
// come down and the load goes up (Hypertrophy 3 × 10-12 to 5 × 6-8, Strength
// 3 × 4-6 to 4 × 1-3). Week 1 against Week 4 therefore shows the template's
// wave, not the client. Each exercise is judged by three questions instead:
//
//  1. Was it done as written? Each week's logs against that week's own
//     prescription, one mark a week:
//       on plan     every planned set logged, at the written load or more,
//                   with the reps inside the range or above it
//       ahead       on plan, and heavier than written or every set at the top
//                   of its range
//       just short  every set logged at the written load, but a set or more
//                   dipped under the range (the usual last-set drop: 11, 10, 9
//                   against 10 to 12)
//       behind      fewer sets, a lighter load, or no set reached the range
//                   (the weekly draft's "missed reps" rule, lib/plan-week.ts)
//       not done    nothing logged in a week that has finished
//     Only the planned sets are marked: a set added on top doesn't change it.
//     Where the load isn't a figure (Bodyweight, RPE 8) only sets and reps count.
//  2. Is the client better than before the phase? The best est. 1RM of this
//     phase against the best of the last phase of the same kind it was logged
//     in, on the same machine: Hypertrophy against Hypertrophy, Strength
//     against Strength. Across kinds the figures don't compare: Epley from
//     sets of 10 reads differently from sets of 3, so a Hypertrophy phase
//     after a Strength phase would always look like a drop. With no earlier
//     phase of the kind, the first logged week of this one stands in, and is
//     marked: that week is an easy one, so the change reads high.
//  3. Did the phase do its own job?
//       Strength            the est. 1RM, taken from sets of 6 reps or fewer
//                           when there are any (Epley reads high from longer sets)
//       Hypertrophy         the work: sets done of sets planned, by movement.
//                           Growth itself isn't visible in four weeks of
//                           lifting, so est. 1RM held or up is the check here
//       Muscular endurance  the reps done at the written load. No est. 1RM:
//                           its sets run past 12 reps
//
// Volume is the volume done against the plan done in full (every planned set
// at the top of its rep range, at the written load: the plan grid's own rule,
// lib/phase-plan.ts), over the weeks that have finished: never Week 1 against
// Week 4. Around 85 to 100% is a phase done; the bottom of the range can't be
// the measure, since "1 to 3" would make three reps read as 300%.
//
// The est. 1RM here is the plan grid's "last phase" figure (lib/phase-plan.ts):
// both come from bestE1rm, so the review and the next phase's loads agree.
//
// Volume against the phase before (Chirag, 2026-12-19): beside the est. 1RM,
// each exercise shows what was lifted over the whole phase, load × reps on
// every set logged in its finished weeks, against the same sum over the whole
// of the phase just before it, whatever its kind, on the same machine. Never
// one week against one week. Where the load isn't a plain figure (body weight,
// a pull-up's counted body weight, support, timed work) the reps or the
// seconds are summed instead. It is shown as it is, with no verdict: a phase
// on 6 to 10 lifts about 15% less volume than one on 8 to 12 at the same
// effort (8 reps at 75% against 10 at 71%), so the sets and the weeks are
// given with it. A % change is only worked out where the exercise was logged
// in the same number of weeks in both phases: four weeks against a two-week
// phase, or against an exercise brought in for the last week, is not a change
// in the work, and reads as +300%. There the two sums stand with their weeks.

import { prescribedLoad } from "@/lib/blank-weight";
import { addedWeight, bodyLabel, helped, helpOnly, loadText, machineLabel, machines, unitIn } from "@/lib/logged-weight";
import { MARK_TEXT, VERDICT_TEXT, type Mark, type Verdict } from "@/lib/phase-marks";
import { phaseName, phaseWeeks } from "@/lib/phase-week";
import { bestE1rm, exerciseKey, outlierSets, toUnit, weekOpen, STRENGTH_MAX_REPS, type PEx, type ProgressData, type PSet, type PWeek, type Unit } from "@/lib/progress-calc";
import { repRange, weightNumber } from "@/lib/set-checks";

export type PhaseKind = "strength" | "hypertrophy" | "endurance" | "other";
/** "Hypertrophy VI", "Muscular endurance/Neurological Adaptation" → what the phase is for */
export const phaseKind = (title: string | null | undefined): PhaseKind => {
  const t = (title ?? "").toLowerCase();
  return /endurance/.test(t) ? "endurance" : /hypertrophy|hypetrophy/.test(t) ? "hypertrophy" : /strength/.test(t) ? "strength" : "other";
};

export type WeekCell = {
  week: number;
  mark: Mark;
  /** the week is still running */
  open: boolean;
  /** "4 × 8 to 10 · 60 kg" */
  planned: string | null;
  /** "10, 10, 9, 8 · 60 kg" */
  logged: string | null;
  /** behind: what fell short */
  why: string | null;
  repTest: boolean;
};
export type ExerciseResult = {
  name: string;
  pattern: string | null;
  /** logged on more than one machine in the phase, or with body weight counted */
  machine?: string;
  cells: WeekCell[];
  /** weeks done as written (on plan or ahead), of the finished weeks it was planned in; `near` more were just short */
  written: { done: number; near: number; of: number };
  sets: { done: number; of: number };
  /** reps (or seconds) on the planned sets against the bottom of the range */
  reps: { done: number; of: number };
  /** volume done against the plan done in full (every set at the top of its range), as a %: null when nothing planned could be counted */
  volumePct: number | null;
  /** best est. 1RM this phase, in the client's unit, and the set it came from */
  e1rm: number | null;
  e1rmSet: string | null;
  /** the set was longer than 6 reps in a Strength phase: a looser estimate */
  e1rmLoose: boolean;
  /** the last phase of the same kind; `weak` when this phase's own first week stands in */
  before: { e1rm: number; from: string; weak: boolean } | null;
  /** % change of the est. 1RM on `before` */
  change: number | null;
  /** what was lifted over the whole phase, against the phase before it: null when nothing was logged */
  volume: PhaseVolume | null;
  verdict: Verdict;
};
/** load × reps over every logged set ("load", in the client's unit), or the reps or seconds where the load isn't a plain figure */
export type VolumeUnit = "load" | "reps" | "time";
export type PhaseVolume = {
  amount: number;
  unit: VolumeUnit;
  sets: number;
  /** weeks of the phase it was logged in */
  weeks: number;
  before: { amount: number; sets: number; weeks: number; from: string } | null;
  /** % change on `before`: only where both phases have the same number of weeks of it */
  change: number | null;
};
export type PhaseAnalysis = {
  kind: PhaseKind;
  weeks: { week: number; open: boolean }[];
  rows: ExerciseResult[];
  /** sets done of sets planned, by movement, over the finished weeks */
  movements: { pattern: string; done: number; of: number }[];
  total: {
    written: { done: number; near: number; of: number };
    sets: { done: number; of: number };
    reps: { done: number; of: number };
    up: number; held: number; down: number; fresh: number;
    /** load × reps over the whole phase on the weighted exercises lifted in the same number of weeks of the phase before: `of` of them, `uneven` more left out for their weeks. Null with no phase before, or nothing lifted in both. */
    volume: { amount: number; before: number; change: number | null; of: number; more: number; less: number; uneven: number; from: string; weeks: number; weeksBefore: number } | null;
  };
};

/** Est. 1RM within this many % of the earlier figure counts as held: one rep more or less on the best set moves the estimate by 2.4 to 3%. */
export const HELD_WITHIN = 3;
const round1 = (n: number) => Math.round(n * 10) / 10;
const TIMED = /\d\s*(s|sec|secs|seconds|min|mins|minutes)\b/i;
const roman = (n: number) => ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"][n] ?? String(n);

type Target = { lo: number; hi: number; label: string; timed: boolean };
/** What a set was asked for: "8 to 10" reps, "45s", or "12/45s" (reps, or seconds when the set was timed). Null: nothing to hold it to. */
function targetOf(text: string | null | undefined, timedSet: boolean): Target | null {
  if (!text) return null;
  const parts = text.split("/").map((p) => p.trim()).filter(Boolean);
  const timedPart = parts.find((p) => TIMED.test(p));
  const repsPart = parts.find((p) => !TIMED.test(p));
  const timed = (p: string): Target | null => {
    const nums = (p.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (!nums.length) return null;
    const mult = /min/i.test(p) ? 60 : 1;
    const range = /\bto\b|-|–/.test(p) && nums.length >= 2;
    const lo = Math.min(nums[0], range ? nums[1] : nums[0]) * mult, hi = Math.max(nums[0], range ? nums[1] : nums[0]) * mult;
    return { lo, hi, label: p, timed: true };
  };
  if (timedPart && (timedSet || !repsPart)) return timed(timedPart);
  const r = repsPart ? repRange(repsPart) : null;
  return r ? { lo: r.lo, hi: r.hi, label: r.label, timed: false } : null;
}

/** A logged load against the written one: null when there is no figure to hold it to. */
function loadCheck(s: PSet, name: string, text: string | null | undefined, unit: Unit): { at: "ok" | "light" | "heavy"; written: string } | null {
  if (!s.weight_logged) return null;
  // body weight counted (pull-ups): the figure written is the weight added, or the support taken off
  const plain = prescribedLoad(text, s.weight_unit);
  const w = s.bodyweight != null ? weightNumber(text ?? null) : plain?.weight ?? null;
  if (w == null) return null;
  const written = toUnit(w, unitIn(text) ?? plain?.unit ?? s.weight_unit, unit);
  const slack = written * 0.02 + 0.01;
  const said = `${round1(written)} ${unit}`;
  if (s.bodyweight != null) {
    const on = addedWeight(s, unit) ?? 0;
    if (helped(name, text) || on < -0.01) {
      const support = Math.max(0, -on);
      return { at: support > written + slack ? "light" : support < written - slack ? "heavy" : "ok", written: `${said} support` };
    }
    return { at: on < written - slack ? "light" : on > written + slack ? "heavy" : "ok", written: `${said} added` };
  }
  const wt = toUnit(Number(s.weight_logged), s.weight_unit, unit);
  // an assisted exercise with no body weight on file: the figure logged is the help, and less help is harder
  if (helpOnly(name, text, s)) return { at: wt > written + slack ? "light" : wt < written - slack ? "heavy" : "ok", written: `${said} support` };
  return { at: wt < written - slack ? "light" : wt > written + slack ? "heavy" : "ok", written: said };
}

type SetTarget = { reps: string | null; weight: string | null };
/** The sets a prescription asks for, one entry each: set by set when it has such targets. */
function plannedSets(e: PEx): SetTarget[] {
  const plan = Array.isArray(e.set_plan) ? (e.set_plan as { reps?: string | null; weight?: string | null }[]) : [];
  if (plan.length) return plan.map((p) => ({ reps: p?.reps ?? e.prescribed_reps ?? null, weight: p?.weight ?? e.prescribed_weight ?? null }));
  return Array.from({ length: e.prescribed_sets ?? 0 }, () => ({ reps: e.prescribed_reps ?? null, weight: e.prescribed_weight ?? null }));
}
const plannedText = (e: PEx) => {
  const n = plannedSets(e).length;
  if (Array.isArray(e.set_plan) && e.set_plan.length) return `${n} sets, set by set`;
  return [n ? `${n} × ${e.prescribed_reps ?? "?"}` : e.prescribed_reps, e.prescribed_weight].filter(Boolean).join(" · ") || null;
};

type Judged = { mark: Mark; /** a set below the written load */ light: boolean; logged: string | null; why: string | null; sets: { done: number; of: number }; reps: { done: number; of: number }; vol: { done: number; of: number } };
/** One prescription of one week against its own logs. */
function judge(e: PEx, logs: PSet[], open: boolean, unit: Unit): Judged {
  const targets = plannedSets(e);
  const N = targets.length;
  const amount = (s: PSet) => s.duration_seconds ?? s.reps_logged ?? 0;
  const none = { done: 0, of: 0 };
  if (!logs.length) {
    let repsOf = 0, volOf = 0;
    targets.forEach((t) => {
      const tg = targetOf(t.reps, false);
      const w = weightNumber(t.weight);
      if (tg) { repsOf += tg.lo; volOf += tg.hi * (w ?? 1); }
    });
    return { mark: open ? "open" : "missed", light: false, logged: null, why: null, sets: { done: 0, of: N }, reps: { done: 0, of: repsOf }, vol: { done: 0, of: volOf } };
  }
  let short = 0, light = 0, heavy = 0, top = 0, checked = 0, lowest: number | null = null, label = "", writtenLoad = "", timed = false, ranged = false;
  let repsDone = 0, repsOf = 0, volDone = 0, volOf = 0;
  targets.forEach((t, i) => {
    const s = logs[i];
    const tg = targetOf(t.reps, !!s?.duration_seconds && !s?.reps_logged);
    const w = weightNumber(t.weight);
    // volume is counted in the load only where both sides have a plain figure: body weight in a pull-up's load would swamp it
    const plain = w != null && !!s?.weight_logged && s.bodyweight == null && !helpOnly(e.exercise_name, t.weight, s);
    const writtenW = w != null ? toUnit(w, unitIn(t.weight) ?? s?.weight_unit ?? unit, unit) : null;
    if (tg) {
      repsOf += tg.lo;
      volOf += tg.hi * (plain || (!s && writtenW != null) ? writtenW! : 1);
    }
    if (!s) return;
    const a = amount(s);
    if (tg) {
      checked++;
      repsDone += a;
      volDone += a * (plain ? toUnit(Number(s.weight_logged), s.weight_unit, unit) : 1);
      if (a < tg.lo) { short++; if (lowest == null || a < lowest) { lowest = a; label = tg.label; timed = tg.timed; ranged = tg.hi > tg.lo; } }
      if (a >= tg.hi && (tg.hi > tg.lo || a >= tg.hi + 2)) top++;
    }
    const c = loadCheck(s, e.exercise_name, t.weight, unit);
    if (c?.at === "light") { light++; writtenLoad = c.written; }
    if (c?.at === "heavy") heavy++;
  });
  // sets on top of the plan are extra work: counted in the volume, not in the mark
  for (const s of logs.slice(N)) volDone += amount(s) * (s.weight_logged && s.bodyweight == null && weightNumber(e.prescribed_weight ?? null) != null ? toUnit(Number(s.weight_logged), s.weight_unit, unit) : 1);
  const done = Math.min(logs.length, N);
  const why: string[] = [];
  const on = (n: number) => `on ${n} set${n === 1 ? "" : "s"}`;
  if (N && logs.length < N) why.push(`${logs.length} of ${N} sets`);
  if (short) why.push(timed ? `under the time ${on(short)} (shortest ${lowest}s against ${label})` : `under the ${ranged ? "range" : "target"} ${on(short)} (lowest ${lowest} against ${label})`);
  if (light) why.push(`below the written load ${on(light)} (written ${writtenLoad})`);
  // just short: every set there at the load, and a set or more reached its range
  const mark: Mark = (N && logs.length < N) || light || (short && short === checked) ? "behind" : short ? "near" : heavy > 0 || (checked > 0 && top === checked) ? "ahead" : "hit";
  const loads = Array.from(new Set(logs.filter((s) => s.weight_logged).map((s) => loadText(s, unit))));
  const logged = `${logs.map((s) => (s.duration_seconds && !s.reps_logged ? `${s.duration_seconds}s` : String(s.reps_logged ?? 0))).join(", ")}${loads.length ? ` · ${loads.slice(0, 3).join(" / ")}${loads.length > 3 ? " …" : ""}` : ""}`;
  return { mark, light: light > 0, logged, why: why.join("; ") || null, sets: { done, of: N }, reps: { done: repsDone, of: repsOf }, vol: { done: volDone, of: volOf } };
}

/** The worse of two marks in one week (an exercise twice in a week). */
const worse = (a: Mark, b: Mark): Mark => {
  if (a === "none") return b;
  if (b === "none") return a;
  if (a === b) return a;
  if (a === "open" || b === "open") return a === "open" ? b : a;
  if ((a === "missed") !== (b === "missed")) return "behind";
  if (a === "behind" || b === "behind") return "behind";
  if (a === "near" || b === "near") return "near";
  return "hit";
};

export type Span = { title: string; fromWeek: number; toWeek: number };
/** what kind of phase a label is: Hypertrophy, Strength and Muscular endurance by purpose, any other by its name */
const kindKey = (label: string | null | undefined) => {
  const k = phaseKind(label);
  return k === "other" ? `other:${phaseName(label).split("/")[0].replace(/\s+[IVX]+$/, "").trim().toLowerCase()}` : k;
};

/** The phases of the program, oldest first, as the week titles split them (lib/phase-week.ts). */
function phaseSpans(weeks: PWeek[]): Span[] {
  const sorted = [...weeks].filter((w) => w.start_date).sort((a, b) => a.week_number - b.week_number);
  const titled = phaseWeeks(sorted);
  const out: Span[] = [];
  for (const w of sorted) {
    const t = titled.get(w.id);
    const title = t ? `${t.name}${t.block ? ` ${roman(t.block)}` : ""}` : "";
    const last = out[out.length - 1];
    if (last && last.title === title && last.toWeek === w.week_number - 1) last.toWeek = w.week_number;
    else out.push({ title, fromWeek: w.week_number, toWeek: w.week_number });
  }
  return out;
}

/** The phase a week is in, as the week titles split the program. */
export const spanAt = (weeks: PWeek[], week: number): Span | null => phaseSpans(weeks).find((p) => p.fromWeek <= week && week <= p.toWeek) ?? null;

export function phaseAnalysis(d: ProgressData, span: Span, today: string): PhaseAnalysis | null {
  const ws = d.weeks.filter((w) => w.start_date && w.week_number >= span.fromWeek && w.week_number <= span.toWeek).sort((a, b) => a.week_number - b.week_number);
  if (!ws.length) return null;
  const kind = phaseKind(span.title);
  const unit = d.unit;
  const open = new Map(ws.map((w) => [w.week_number, weekOpen(w, today)]));
  // totals are over the weeks that have finished; in a phase's first week, over what there is
  const anyDone = ws.some((w) => !open.get(w.week_number));
  const counted = (week: number) => !anyDone || !open.get(week);

  const rx = new Map<string, { name: string; week: number; text: string | null }>();
  for (const w of d.weeks) for (const s of w.sessions) for (const e of s.exercise_prescriptions) rx.set(e.id, { name: e.exercise_name, week: w.week_number, text: e.prescribed_weight ?? null });
  const mach = machines(d);
  const bad = new Set<PSet>(outlierSets(d, (id) => rx.get(id)?.name));
  const setsBy = new Map<string, PSet[]>();
  for (const s of d.sets) if (s.reps_logged != null || s.duration_seconds != null) setsBy.set(s.exercise_prescription_id, [...(setsBy.get(s.exercise_prescription_id) ?? []), s]);
  setsBy.forEach((list) => list.sort((a, b) => (a.session_date < b.session_date ? -1 : a.session_date > b.session_date ? 1 : (a.set_number ?? 0) - (b.set_number ?? 0))));

  // which machines each exercise was logged on in this phase: more than one, and each gets its own row
  const onMachines = new Map<string, Set<number>>();
  const lastMachine = new Map<string, number>();
  for (const w of ws)
    for (const s of w.sessions)
      for (const e of s.exercise_prescriptions)
        if (setsBy.get(e.id)?.some((x) => x.weight_logged)) {
          const k = exerciseKey(e.exercise_name), m = mach.at.get(e.id) ?? 0;
          onMachines.set(k, (onMachines.get(k) ?? new Set<number>()).add(m));
          lastMachine.set(k, m);
        }

  type Acc = {
    name: string; pattern: string | null; ex: string; m: number; order: number;
    cells: Map<number, WeekCell>;
    sets: { done: number; of: number }; reps: { done: number; of: number }; vol: { done: number; of: number };
    logs: PSet[]; level: number | null; text: string | null; light: number;
  };
  const acc = new Map<string, Acc>();
  ws.forEach((w, wi) => {
    for (const s of [...w.sessions].sort((a, b) => a.order_index - b.order_index))
      for (const e of [...s.exercise_prescriptions].sort((a, b) => a.order_index - b.order_index)) {
        const logs = setsBy.get(e.id) ?? [];
        // something the client added and never logged says nothing
        if (e.added_by_client && !logs.length) continue;
        const ex = exerciseKey(e.exercise_name);
        const split = (onMachines.get(ex)?.size ?? 0) > 1;
        const m = logs.some((x) => x.weight_logged) ? mach.at.get(e.id) ?? 0 : lastMachine.get(ex) ?? 0;
        const key = split ? `${ex} #${m}` : ex;
        const a: Acc = acc.get(key) ?? { name: e.exercise_name.trim(), pattern: (e.pattern ?? "").trim() || null, ex, m, order: 0, cells: new Map(), sets: { done: 0, of: 0 }, reps: { done: 0, of: 0 }, vol: { done: 0, of: 0 }, logs: [], level: null, text: null, light: 0 };
        acc.set(key, a);
        a.order = wi * 10000 + s.order_index * 100 + e.order_index;
        a.logs.push(...logs);
        a.text = e.prescribed_weight ?? a.text;
        if (split) a.level = mach.level.get(e.id) ?? mach.levels.get(ex)?.[m] ?? a.level;
        const isOpen = !!open.get(w.week_number);
        // an exercise the client added has no plan to be held to: its sets count for the est. 1RM only
        const j: Judged = e.added_by_client
          ? { mark: "none", light: false, logged: null, why: null, sets: { done: 0, of: 0 }, reps: { done: 0, of: 0 }, vol: { done: 0, of: 0 } }
          : judge(e, logs, isOpen, unit);
        const prev = a.cells.get(w.week_number);
        a.cells.set(w.week_number, {
          week: w.week_number,
          open: isOpen,
          mark: prev ? worse(prev.mark, j.mark) : j.mark,
          planned: [prev?.planned, e.added_by_client ? null : plannedText(e)].filter(Boolean).join(" + ") || null,
          logged: [prev?.logged, j.logged].filter(Boolean).join(" + ") || null,
          why: [prev?.why, j.why].filter(Boolean).join("; ") || null,
          repTest: !!prev?.repTest || !!e.rep_test,
        });
        if (counted(w.week_number)) {
          if (j.light) a.light++;
          a.sets.done += j.sets.done; a.sets.of += j.sets.of;
          a.reps.done += j.reps.done; a.reps.of += j.reps.of;
          a.vol.done += j.vol.done; a.vol.of += j.vol.of;
        }
      }
  });

  // est. 1RM: the sets of one exercise on one machine, over a stretch of weeks
  const mine = kindKey(span.title);
  const earlier = phaseSpans(d.weeks).filter((p) => p.toWeek < span.fromWeek && kindKey(p.title) === mine).reverse();
  const all = new Map<string, { s: PSet; week: number; text: string | null; id: string }[]>();
  for (const s of d.sets) {
    const r = rx.get(s.exercise_prescription_id);
    if (!r || bad.has(s) || !s.weight_logged || !s.reps_logged || helpOnly(r.name, r.text, s)) continue;
    const k = `${exerciseKey(r.name)} #${mach.at.get(s.exercise_prescription_id) ?? 0}`;
    all.set(k, [...(all.get(k) ?? []), { s, week: r.week, text: r.text, id: s.exercise_prescription_id }]);
  }
  const best = (ex: string, m: number, from: number, to: number, strength: boolean) =>
    bestE1rm((all.get(`${ex} #${m}`) ?? []).filter((x) => x.week >= from && x.week <= to).map((x) => ({ weight: toUnit(Number(x.s.weight_logged), x.s.weight_unit, unit), reps: x.s.reps_logged!, s: x.s, week: x.week })), strength);

  // volume: every logged set of the phase and of the phase before it, by exercise
  const prior = phaseSpans(d.weeks).filter((p) => p.toWeek < span.fromWeek).pop() ?? null;
  const spanName = (p: Span) => `${p.title || "Weeks"} (W${p.fromWeek}${p.toWeek > p.fromWeek ? `–${p.toWeek}` : ""})`;
  type Lift = { m: number | null; week: number; amount: number; load: number | null; timed: boolean };
  const lifts = new Map<string, Lift[]>();
  for (const w of d.weeks) {
    const mineNow = w.week_number >= span.fromWeek && w.week_number <= span.toWeek && !!w.start_date && counted(w.week_number);
    const before = !!prior && w.week_number >= prior.fromWeek && w.week_number <= prior.toWeek;
    if (!mineNow && !before) continue;
    for (const s of w.sessions)
      for (const e of s.exercise_prescriptions) {
        const logs = setsBy.get(e.id) ?? [];
        if (!logs.length) continue;
        const ex = exerciseKey(e.exercise_name);
        // sets with no weight logged belong to no machine: they count with whichever the row is on
        const m = logs.some((x) => x.weight_logged) ? mach.at.get(e.id) ?? 0 : null;
        const list = lifts.get(ex) ?? [];
        for (const x of logs) {
          if (bad.has(x)) continue;
          const timed = !!x.duration_seconds && !x.reps_logged;
          const plain = !timed && !!x.weight_logged && x.bodyweight == null && !helpOnly(e.exercise_name, e.prescribed_weight ?? null, x);
          list.push({ m, week: w.week_number, amount: x.duration_seconds && timed ? x.duration_seconds : x.reps_logged ?? 0, load: plain ? toUnit(Number(x.weight_logged), x.weight_unit, unit) : null, timed });
        }
        lifts.set(ex, list);
      }
  }
  const volumeOf = (ex: string, m: number): PhaseVolume | null => {
    const on = (lifts.get(ex) ?? []).filter((x) => x.m == null || x.m === m);
    const now = on.filter((x) => x.week >= span.fromWeek);
    const was = on.filter((x) => x.week < span.fromWeek);
    if (!now.length) return null;
    const share = (list: Lift[], pick: (x: Lift) => boolean) => (list.length ? list.filter(pick).length / list.length : 0);
    const loaded = (x: Lift) => x.load != null;
    // one measure for both phases, or the two sums would not compare
    const mode: VolumeUnit = share(now, loaded) >= 0.5 && (!was.length || share(was, loaded) >= 0.5) ? "load" : share([...now, ...was], (x) => x.timed) >= 0.5 ? "time" : "reps";
    const sum = (list: Lift[]) => Math.round(list.reduce((t, x) => t + (mode === "load" ? (x.load != null ? x.amount * x.load : 0) : mode === "time" ? (x.timed ? x.amount : 0) : x.timed ? 0 : x.amount), 0));
    const weeksIn = (list: Lift[]) => new Set(list.map((x) => x.week)).size;
    const amount = sum(now);
    const b = was.length && prior ? { amount: sum(was), sets: was.length, weeks: weeksIn(was), from: spanName(prior) } : null;
    const weeks = weeksIn(now);
    return { amount, unit: mode, sets: now.length, weeks, before: b, change: b && b.amount > 0 && b.weeks === weeks ? Math.round(((amount - b.amount) / b.amount) * 100) : null };
  };

  const rows: ExerciseResult[] = Array.from(acc.values())
    .sort((a, b) => {
      // the exercises of the latest week first, in program order; dropped ones after
      const lastNo = ws[ws.length - 1].week_number;
      const al = a.cells.has(lastNo) ? 0 : 1, bl = b.cells.has(lastNo) ? 0 : 1;
      return al - bl || (al ? b.order - a.order : (a.order % 10000) - (b.order % 10000));
    })
    .map((a) => {
      const cells: WeekCell[] = ws.map((w) => a.cells.get(w.week_number) ?? { week: w.week_number, open: !!open.get(w.week_number), mark: "none", planned: null, logged: null, why: null, repTest: false });
      const judged = cells.filter((c) => counted(c.week) && c.mark !== "none" && c.mark !== "open");
      const written = { done: judged.filter((c) => c.mark === "hit" || c.mark === "ahead").length, near: judged.filter((c) => c.mark === "near").length, of: judged.length };
      const now = kind === "endurance" ? null : best(a.ex, a.m, span.fromWeek, span.toWeek, kind === "strength");
      let before: ExerciseResult["before"] = null;
      if (now) {
        for (const p of earlier) {
          const b = best(a.ex, a.m, p.fromWeek, p.toWeek, phaseKind(p.title) === "strength");
          if (b) { before = { e1rm: round1(b.e1rm), from: spanName(p), weak: false }; break; }
        }
        if (!before) {
          // no earlier phase of the kind: this phase's first logged week stands in, when a later week was logged too
          const weeksLogged = Array.from(new Set((all.get(`${a.ex} #${a.m}`) ?? []).filter((x) => x.week >= span.fromWeek && x.week <= span.toWeek && x.s.reps_logged! <= 12).map((x) => x.week))).sort((x, y) => x - y);
          if (weeksLogged.length > 1) {
            const b = best(a.ex, a.m, weeksLogged[0], weeksLogged[0], kind === "strength");
            if (b) before = { e1rm: round1(b.e1rm), from: `Week ${weeksLogged[0]}`, weak: true };
          }
        }
      }
      const e1rm = now ? round1(now.e1rm) : null;
      const change = e1rm != null && before && before.e1rm > 0 ? Math.round(((e1rm - before.e1rm) / before.e1rm) * 1000) / 10 : null;
      const share = a.sets.of ? a.sets.done / a.sets.of : null;
      const repShare = a.reps.of ? a.reps.done / a.reps.of : null;
      let verdict: Verdict;
      if (share != null && share < 0.5) verdict = "little";
      else if (e1rm != null && change != null) verdict = change >= HELD_WITHIN ? "up" : change <= -HELD_WITHIN ? "down" : "held";
      else if (e1rm != null) verdict = "new";
      // no est. 1RM (endurance, body weight, timed work): the work itself is the result
      else if (repShare != null) verdict = repShare >= 1 && (share ?? 1) >= 1 && !a.light ? "done" : repShare >= 0.85 ? "partly" : "short";
      else verdict = written.of && written.done === written.of ? "done" : written.done + written.near ? "partly" : "short";
      const body = bodyLabel(a.logs);
      const machine = body ?? ((onMachines.get(a.ex)?.size ?? 0) > 1 && a.level != null ? machineLabel({ name: a.name, text: a.text, level: toUnit(a.level, "kg", unit), unit }) : undefined);
      return {
        name: a.name, pattern: a.pattern, machine: machine ?? undefined, cells, written,
        sets: a.sets, reps: { done: Math.round(a.reps.done), of: Math.round(a.reps.of) },
        volumePct: a.vol.of > 0 ? Math.round((a.vol.done / a.vol.of) * 100) : null,
        e1rm, e1rmSet: now ? `${loadText(now.set.s, unit)} × ${now.set.reps}` : null,
        e1rmLoose: kind === "strength" && !!now && now.set.reps > STRENGTH_MAX_REPS,
        before, change, volume: volumeOf(a.ex, a.m), verdict,
      };
    });

  // sets by movement, in program order
  const byMove = new Map<string, { done: number; of: number; order: number }>();
  ws.forEach((w) => {
    if (!counted(w.week_number)) return;
    for (const s of w.sessions)
      for (const e of s.exercise_prescriptions) {
        if (e.added_by_client) continue;
        const n = plannedSets(e).length;
        if (!n) continue;
        const p = (e.pattern ?? "").trim() || "Other";
        const k = p.toLowerCase();
        const m = byMove.get(k) ?? { done: 0, of: 0, order: s.order_index * 100 + e.order_index };
        m.done += Math.min(setsBy.get(e.id)?.length ?? 0, n);
        m.of += n;
        byMove.set(k, m);
      }
  });
  const label = new Map<string, string>();
  for (const w of ws) for (const s of w.sessions) for (const e of s.exercise_prescriptions) label.set(((e.pattern ?? "").trim() || "Other").toLowerCase(), (e.pattern ?? "").trim() || "Other");
  const movements = Array.from(byMove.entries()).sort((a, b) => a[1].order - b[1].order).map(([k, m]) => ({ pattern: label.get(k) ?? k, done: m.done, of: m.of }));

  const sum = (pick: (r: ExerciseResult) => { done: number; of: number }) => rows.reduce((t, r) => ({ done: t.done + pick(r).done, of: t.of + pick(r).of }), { done: 0, of: 0 });
  const near = rows.reduce((t, r) => t + r.written.near, 0);
  const n = (v: Verdict) => rows.filter((r) => r.verdict === v).length;
  // like for like: the weighted exercises lifted in both phases
  const inBoth = rows.filter((r) => r.volume?.unit === "load" && r.volume.before && r.volume.before.amount > 0);
  const both = inBoth.filter((r) => r.volume!.weeks === r.volume!.before!.weeks);
  const volNow = both.reduce((t, r) => t + r.volume!.amount, 0), volWas = both.reduce((t, r) => t + r.volume!.before!.amount, 0);
  const volume = prior && inBoth.length
    ? {
        amount: volNow, before: volWas, change: volWas > 0 ? Math.round(((volNow - volWas) / volWas) * 100) : null, of: both.length,
        more: both.filter((r) => r.volume!.amount > r.volume!.before!.amount).length, less: both.filter((r) => r.volume!.amount < r.volume!.before!.amount).length,
        uneven: inBoth.length - both.length,
        from: prior.title || "the phase before",
        weeks: ws.filter((w) => counted(w.week_number)).length,
        weeksBefore: d.weeks.filter((w) => w.start_date && w.week_number >= prior.fromWeek && w.week_number <= prior.toWeek).length,
      }
    : null;
  return {
    kind,
    weeks: ws.map((w) => ({ week: w.week_number, open: !!open.get(w.week_number) })),
    rows,
    movements,
    total: { written: { done: sum((r) => r.written).done, near, of: sum((r) => r.written).of }, sets: sum((r) => r.sets), reps: sum((r) => r.reps), up: n("up"), held: n("held"), down: n("down"), fresh: n("new"), volume },
  };
}

const thousands = (n: number) => Math.round(n).toLocaleString("en-GB");
const signedPct = (n: number) => `${n > 0 ? "+" : ""}${n}%`;
/** "kg", "reps" or "s": what a phase's volume is counted in */
export const volumeUnit = (v: { unit: VolumeUnit }, unit: string) => (v.unit === "load" ? unit : v.unit === "time" ? "s" : "reps");
/** "4,480 → 5,120 kg", or the one figure when the phase before has none */
export const volumeText = (v: PhaseVolume, unit: string) => `${v.before ? `${thousands(v.before.amount)} → ` : ""}${thousands(v.amount)} ${volumeUnit(v, unit)}`;
/** The phase's volume against the phase before, in a sentence: null when no weighted exercise was lifted in both. */
export function volumeSummary(a: PhaseAnalysis, unit: string): string | null {
  const v = a.total.volume;
  if (!v) return null;
  const wk = (n: number) => `${n} week${n === 1 ? "" : "s"}`;
  const lengths = v.weeks !== v.weeksBefore ? ` This phase counts ${wk(v.weeks)} against ${v.weeksBefore}.` : "";
  const uneven = v.uneven ? ` ${v.uneven} more ${v.uneven === 1 ? "was" : "were"} lifted in a different number of weeks, so ${v.uneven === 1 ? "its" : "their"} sums stand without a % change.` : "";
  if (!v.of) return `Volume over the whole phase isn't compared with ${v.from}: no weighted exercise was lifted in the same number of weeks in both.${lengths}`;
  return `Volume over the whole phase (load × reps on every logged set), on the ${v.of} weighted exercise${v.of === 1 ? "" : "s"} lifted in the same number of weeks in ${v.from}: ${thousands(v.before)} → ${thousands(v.amount)} ${unit}${v.change != null ? ` (${signedPct(v.change)})` : ""}; more on ${v.more}, less on ${v.less}.${uneven}${lengths}`;
}

const KIND_NAME: Record<PhaseKind, string> = { strength: "Strength", hypertrophy: "Hypertrophy", endurance: "Muscular endurance", other: "This phase" };
const pctOf = (x: { done: number; of: number }) => (x.of ? Math.round((x.done / x.of) * 100) : null);

/** The phase in a few sentences: what was done, and what it did. Said on the review and given to the AI. */
export function phaseSummary(a: PhaseAnalysis): string[] {
  const out: string[] = [];
  const t = a.total;
  if (!t.written.of && !t.sets.of) return ["Nothing has finished in this phase yet, so there is nothing to judge."];
  if (t.written.of) out.push(`Done as written in ${t.written.done} of ${t.written.of} exercise-weeks${t.written.near ? `, and just short in ${t.written.near} more (every set done at the load, a set or more under the range)` : ""}.${t.sets.of ? ` ${t.sets.done} of ${t.sets.of} planned sets were logged (${pctOf(t.sets)}%).` : ""}`);
  const judged = t.up + t.held + t.down;
  const weak = a.rows.filter((r) => r.before?.weak && (r.verdict === "up" || r.verdict === "held" || r.verdict === "down")).length;
  const strength = judged ? `Est. 1RM is up on ${t.up}, held on ${t.held} and down on ${t.down} of the ${judged} exercise${judged === 1 ? "" : "s"} with an earlier figure${weak ? ` (${weak === judged ? "all" : weak} against this phase's own first week, which reads high)` : ""}${t.fresh ? `; ${t.fresh} ${t.fresh === 1 ? "has" : "have"} nothing to compare` : ""}.` : null;
  if (a.kind === "endurance") {
    if (t.reps.of) out.push(`${KIND_NAME.endurance}: ${t.reps.done} reps (or seconds) on the planned sets, against a planned minimum of ${t.reps.of}. Est. 1RM isn't read in this phase: its sets run past 12 reps.`);
  } else if (a.kind === "hypertrophy") {
    if (strength) out.push(strength);
    out.push("Hypertrophy: four weeks of lifting can't show muscle growth. The phase did its job if the sets were done and strength held or rose; read it with body weight and measurements over several phases.");
  } else if (a.kind === "strength") {
    if (strength) out.push(`${strength} In a Strength phase the estimate is taken from sets of ${STRENGTH_MAX_REPS} reps or fewer where there are any.`);
  } else if (strength) out.push(strength);
  const little = a.rows.filter((r) => r.verdict === "little").map((r) => r.name);
  if (little.length) out.push(`Too little done to judge: ${little.join(", ")} (under half the planned sets).`);
  return out;
}

export { MARK_TEXT, VERDICT_TEXT, type Mark, type Verdict };

/** The same analysis as lines of text, for the AI's phase review. */
export function analysisLines(a: PhaseAnalysis, unit: string): string[] {
  const mark = (c: WeekCell) => `W${c.week} ${c.mark === "hit" ? "on plan" : c.mark === "ahead" ? "ahead" : c.mark === "near" ? `just short (${c.why ?? "reps"})` : c.mark === "behind" ? `behind (${c.why ?? "short"})` : c.mark === "missed" ? "not done" : c.mark === "open" ? "running" : "not planned"}`;
  return [
    ...phaseSummary(a),
    ...a.rows.map((r) => {
      const strength = r.e1rm != null ? `; est. 1RM ${r.before ? `${r.before.e1rm} (${r.before.from}${r.before.weak ? ", its own first week: reads high" : ""}) → ` : ""}${r.e1rm} ${unit}${r.change != null ? ` (${r.change > 0 ? "+" : ""}${r.change}%)` : ""} from ${r.e1rmSet}` : "";
      const v = r.volume;
      const volume = v ? `; whole-phase volume ${volumeText(v, unit)}${v.change != null ? ` (${signedPct(v.change)})` : ""}, ${v.sets} sets in ${v.weeks} wk${v.before ? ` against ${v.before.sets} sets in ${v.before.weeks} wk in ${v.before.from}` : ", not lifted in the phase before"}` : "";
      return `- ${r.name}${r.machine ? ` [${r.machine}]` : ""}: ${VERDICT_TEXT[r.verdict]}; ${r.cells.map(mark).join(", ")}${r.volumePct != null ? `; volume ${r.volumePct}% of the plan in full` : ""}${volume}${strength}`;
    }),
    ...(volumeSummary(a, unit) ? [`${volumeSummary(a, unit)} This is information, not a target: a change of rep range or of the number of sets or weeks moves it without the client doing better or worse.`] : []),
    ...(a.kind === "hypertrophy" && a.movements.length ? [`Sets done of planned, by movement: ${a.movements.map((m) => `${m.pattern} ${m.done}/${m.of}`).join(", ")}`] : []),
  ];
}
