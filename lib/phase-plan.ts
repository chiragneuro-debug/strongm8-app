// The next-phase plan, set at each phase review (PHASE-REVIEW-PLAN.md, stage 3).
// Pure rules, shared by the review page (server) and the plan grid (browser).
//
// A plan is one, two or three blocks of 4 weeks. Each block has a training
// phase and, for every exercise, maintain or progress, the sets, reps and rest
// of Weeks 1 to 4, and the load Week 1 starts at.
//
// Changed 19 December 2026 (PHASE-REVIEW-PLAN.md): a progressed row holds one
// rep range and its load follows the client's logs (`follow`). The plan sets
// where Week 1 starts; Weeks 2 to 4 are worked out week by week in
// lib/plan-week.ts. Plans saved before that have a load for every week and
// run on as they were. The typed % goals and the goal check are gone: the
// phase review's Up, Held or Down says how a lift did.
//
// The rules, in one place:
//   - Est. 1RM is the phase table's figure: Epley from weighted sets of 12
//     reps or fewer, odd sets left out. "Last" is the best of the phase just
//     finished, the figure the phase review shows for it (bestE1rm, shared
//     with lib/phase-analysis.ts): after a Strength phase it comes from sets
//     of 6 reps or fewer when there are any. "Best" is the best ever. Assisted exercises have none: their
//     weight is help, not load. A row with no est. 1RM takes only sets and
//     rest from the template; its reps and load are set by hand.
//   - Pre-fill: sets, reps and rest from the template for the level, phase
//     and days, matched by movement. Week 1 starts at the load the est. 1RM
//     gives for the middle of the rep range with two reps in hand (Epley):
//     75% for 6 to 10, 71% for 8 to 12, 81% for 4 to 6. A row whose rep range
//     stays as it is keeps the load it is on: the logs have already set it.
//   - Every figure a row shows is in the terms its weight is written in: one
//     dumbbell for "in each hand", one side for "each side". Clients sometimes
//     log the pair instead (60 for "Barbell + 30 kg each side"), which would
//     double the est. 1RM, so on such a week a log 1.4 times the written figure
//     or more is halved (lib/logged-weight.ts, applied where the logs are
//     loaded, so every screen has the same figures). An
//     exercise logged on different machines (usual weight 2.5 times apart or
//     more) takes its figures from the machine used last. A pull-up
//     counts the client's body weight: its est. 1RM is of the whole load, a %
//     of it is the whole load too, and the weight written is what gets there
//     from the body weight now: the weight to add ("Add 12.5 kg weight") or
//     the support to set ("35 kg support"). A plain figure ("40 kg") can mean the pair or one
//     dumbbell and nothing says which, so a row's figures come only from the
//     weeks written the way it is written now: per side or hand, or plain.
//   - Loads stay on the client's own ladder: the weights they have logged
//     (each on two of the last 60 sets or more, on the machine used last,
//     written the way the row is). A load lands on the nearest of them; past
//     either end the ladder carries on by the gap at that end (24 and 28 kg
//     logged: 32 next). A weight the plan asked for and the client did not
//     use (110 written, 105 logged) is left off until they log it. With
//     fewer than two logged weights the real steps are not known: the usual
//     step is counted from the weight prescribed now, and the row says so.
//     Loads are written in the words the plan already uses ("17.5 kg dumbbell
//     in each hand").
//   - The range check applies to the main movements. Accessory and core rows
//     are left alone: the templates themselves program those outside the
//     phase's range (8 to 12 reps in Strength). The % is only checked on a
//     row with a load for every week: where Week 1 starts is not a target.

import { bestE1rm, epley, exerciseKey, outlierSets, toUnit, type ProgressData, type PSet, type Unit } from "@/lib/progress-calc";
import { bodyWeightNow, freeWeight, helped, helpOnly, machines, perOne, saysSupport, unitIn } from "@/lib/logged-weight";
import { outside, parseReps, type Tools } from "@/lib/programming-tools";
import { clientReps, type TemplateSlot, type TemplateStructure } from "@/lib/progression";

export type Aim = "maintain" | "progress";
export type PlanWeek = { sets: number | null; reps: string; pct: number | null; weight: number | null; rest: string };
export type PlanRow = {
  id: string;
  exercise: string;
  pattern: string | null;
  aim: Aim;
  /**
   * Loads follow the logs: the plan sets where Week 1 starts, and each later
   * week's load comes from what the client did the week before
   * (lib/plan-week.ts). Not set on plans saved before 19 December 2026, whose
   * rows have a load for every week.
   */
  follow?: boolean;
  /** no longer used: the typed % goal of plans before 19 December 2026 */
  goal?: number | null;
  /** the goal in words (Rehab) */
  goalNote: string;
  /** the unit this exercise is written and logged in: a client on kg can still train on lb plates */
  unit: Unit;
  /** est. 1RM: best of the phase just finished, and best ever (in that unit, as they log it) */
  last: number | null;
  best: number | null;
  /** this row's own choice; null follows the plan's switch */
  pick: "last" | "best" | null;
  /** no longer used: what the volume goal was checked against */
  refVolume?: number | null;
  refWeek?: number | null;
  /** how the weight is written, with {n} for the figure: "{n} kg dumbbell in each hand", "Bodyweight" */
  wording: string;
  /** the client's usual step, counted from this weight: used only when the ladder is not known */
  step: number;
  anchor: number | null;
  /** the weights the client has logged for this exercise, lightest first: loads land on these */
  ladder?: number[];
  /**
   * Pull-ups: the client's body weight, which the est. 1RM counts in. A % of
   * the est. 1RM is the whole load; the weight written is what is added to
   * this to get there, or with `support` what is taken off it.
   */
  body?: number | null;
  /** the weight written is support taken off the body weight ("35 kg support"), not weight added to it */
  support?: boolean;
  /** what the last week of the phase just finished prescribed: Maintain keeps it */
  current: PlanWeek;
  weeks: PlanWeek[];
};
export type PlanSession = { id: string; label: string; rows: PlanRow[] };
export type CardioWeek = { duration: string; intensity: string };
export type PlanCardio = { id: string; mode: string; aim: Aim; current: CardioWeek; weeks: CardioWeek[] };
export type PlanMobility = { aim: "keep" | "progress"; note: string };
export type PlanBlock = { phaseType: string; sessions: PlanSession[]; cardio: PlanCardio[]; mobility: PlanMobility; retest: "ask" | "move" | null };
export type LoadBase = "last" | "best";
export type Tpl = { id: string; name: string; level: string; phase: string; days: number | null; saved: boolean; structure: TemplateStructure };
/** A slot saved from the grid also keeps its load and aim; the workbook's slots don't have them */
export type SavedSlot = TemplateSlot & { pct?: number | null; aim?: Aim };
/** Set when the exercise was logged on more than one machine: the figures are from machine `n`, the one used last. */
export type FigMachine = { n: number; /** its usual weight */ level: number; /** the other machines used in the phase under review */ others: number[]; /** free weights: logged in different ways, no machine */ free: boolean };
export type Fig = { last: number | null; best: number | null; step: number; anchor: number | null; ladder?: number[]; machine?: FigMachine | null; /** body weight counted into the est. 1RM (pull-ups) */ body?: number | null; /** the weight written is support taken off it */ support?: boolean };
/** An exercise's figures, apart for the weeks written per side or hand and the weeks written as a plain figure. */
export type Figures = { name: string; unit: Unit; /** how its weight was last written */ wording: string | null; per: Fig | null; plain: Fig | null };

export const PHASE_TYPES = ["Muscular Endurance", "Hypertrophy", "Strength", "Power", "Rehab", "Maintenance"];
export const WEEKS = [0, 1, 2, 3];
export const phaseKey = (p: string | null | undefined) => (p ?? "").split("/")[0].replace(/\(.*?\)/g, "").replace(/\bhypetrophy\b/i, "hypertrophy").trim().toLowerCase().replace(/\s+/g, " ");
/** "Hypetrophy (Week 1)", "Muscular endurance/Neurological Adaptation" → the name in PHASE_TYPES, or the label tidied */
export const phaseTypeOf = (label: string | null | undefined) => PHASE_TYPES.find((p) => p.toLowerCase() === phaseKey(label)) ?? ((label ?? "").trim() || "Hypertrophy");

const SUPPORT = new Set(["accessory", "anterior core", "lateral core", "posterior core", "rotation", "core"]);
/** A main movement (squat, hinge, lunge, push, press, the pulls): range-checked, and given a goal by default. */
export const isMain = (pattern: string | null | undefined) => !!(pattern ?? "").trim() && !SUPPORT.has(pattern!.trim().toLowerCase());

/** Rehab rows carry a goal in words ("Pain-free to 90 degrees"). No other phase has a typed goal. */
export const goalInWords = (phaseType: string) => phaseKey(phaseType) === "rehab";

/** The row's loads follow the logs after Week 1. A maintained row is frozen, so it never does. */
export const followsLogs = (row: Pick<PlanRow, "follow" | "aim">) => !!row.follow && row.aim === "progress";

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const round1 = (n: number) => Math.round(n * 10) / 10;

// ---------------------------------------------------------------------------
// Loads
// ---------------------------------------------------------------------------

/** The est. 1RM a row's loads are worked from. */
export function baseOf(row: Pick<PlanRow, "last" | "best" | "pick">, loadBase: LoadBase): number | null {
  const want = row.pick ?? loadBase;
  return want === "best" ? row.best ?? row.last : row.last ?? row.best;
}

/** The real steps are known: the client has logged two weights or more. */
export const ladderKnown = (row: Pick<PlanRow, "ladder">) => (row.ladder?.length ?? 0) >= 2;

/**
 * A load on the client's ladder: the nearest weight they have logged, and past
 * either end the gap at that end carried on. With no ladder, their usual step
 * counted from the weight prescribed now.
 */
export function onLadder(load: number, row: Pick<PlanRow, "step" | "anchor" | "ladder">) {
  const L = row.ladder;
  // between two weights of the ladder: the nearer one, the lighter on a tie. Past its ends, the gap at that end.
  if (L && L.length >= 2) {
    const r2 = (n: number) => Math.max(0, Math.round(n * 100) / 100);
    const lo = L[0], hi = L[L.length - 1];
    if (load > hi) { const gap = hi - L[L.length - 2]; return r2(hi + Math.round((load - hi) / gap) * gap); }
    if (load < lo) { const gap = L[1] - lo; return r2(lo - Math.round((lo - load) / gap) * gap); }
    return L.reduce((near, w) => (Math.abs(w - load) < Math.abs(near - load) - 0.001 ? w : near), lo);
  }
  const step = row.step > 0 ? row.step : 2.5;
  const from = row.anchor ?? 0;
  return Math.max(0, Math.round((from + Math.round((load - from) / step) * step) * 100) / 100);
}

type Body = Pick<PlanRow, "body" | "support">;
type Loaded = Pick<PlanRow, "step" | "anchor" | "ladder"> & Body;
/** The whole load a written weight stands for: on a pull-up, the client's body weight plus the weight added, or less the support. */
export const wholeLoad = (weight: number, row: Body) => (row.body == null ? weight : row.support ? Math.max(0, row.body - weight) : row.body + weight);
/** The weight to write for a whole load: itself, the weight to add to the body weight, or the support to take off it. */
const written = (load: number, row: Body) => (row.body == null ? load : row.support ? row.body - load : load - row.body);
export const weightFromPct = (pct: number, base: number, row: Loaded) => onLadder(written((pct / 100) * base, row), row);
export const pctFromWeight = (weight: number, base: number, row: Body) => (base > 0 ? Math.round((wholeLoad(weight, row) / base) * 100) : null);

/** Reps left in hand on the first set of a phase: where Week 1 starts leaves room to climb the range. */
export const START_IN_HAND = 2;
/** The % of est. 1RM a rep range starts at: the middle of the range with two reps in hand (Epley). */
export function startPct(reps: string): number | null {
  const r = parseReps(reps);
  if (!r) return null;
  return Math.round(100 / (1 + ((r.lo + r.hi) / 2 + START_IN_HAND) / 30));
}

/**
 * The next weight up (1) or down (-1) from a written weight: the next rung of
 * the client's ladder, and past its ends the gap at that end; with no ladder,
 * their usual step. On a pull-up written as support, up is less support.
 */
export function stepFrom(weight: number, row: Pick<PlanRow, "step" | "ladder"> & Body, dir: 1 | -1): number {
  const d = row.body != null && row.support ? -dir : dir;
  const r2 = (n: number) => Math.max(0, Math.round(n * 100) / 100);
  const L = row.ladder;
  if (L && L.length >= 2) {
    if (d > 0) return L.find((w) => w > weight + 0.01) ?? r2(weight + (L[L.length - 1] - L[L.length - 2]));
    return [...L].reverse().find((w) => w < weight - 0.01) ?? r2(weight - (L[1] - L[0]));
  }
  return r2(weight + d * (row.step > 0 ? row.step : 2.5));
}

/** How a planned weight reads to the client: "17.5 kg dumbbell in each hand". */
export function weightText(row: Pick<PlanRow, "wording" | "unit">, weight: number | null) {
  const w = row.wording.trim();
  if (weight == null) return w.includes("{n}") ? "" : w;
  const written = fmt(Math.max(0, weight));
  return w.includes("{n}") ? w.replace("{n}", written) : w ? `${written} ${row.unit} (${w})` : `${written} ${row.unit}`;
}

export { perOne, unitIn };
const usualStep = (unit: Unit) => (unit === "kg" ? KG_STEP.usual : LB_STEP.usual);

/** "17.5 kg dumbbell in each hand" → "{n} kg dumbbell in each hand", and the figure. */
export function wordingOf(text: string | null | undefined, unit: Unit): { wording: string; written: number | null } {
  const t = (text ?? "").trim();
  if (!t) return { wording: `{n} ${unit}`, written: null };
  const m = /\d+(?:\.\d+)?/.exec(t);
  if (!m) return { wording: t, written: null };
  // "Next weight above 25 kg", "Next stack weight above 65 kg": an instruction for one week, not a way of writing a load
  if (/^next\b/i.test(t)) return { wording: `{n} ${unit}`, written: Number(m[0]) };
  return { wording: t.slice(0, m.index) + "{n}" + t.slice(m.index + m[0].length), written: Number(m[0]) };
}

/** An exercise's figures for a row: the weeks written the way the row is, in the row's unit. */
export function figuresFor(f: Figures | undefined, wording: string, unit: Unit): Fig {
  const g = f ? (perOne(wording) ? f.per : f.plain) : null;
  if (!f || !g) return { last: null, best: null, step: usualStep(unit), anchor: null, ladder: [], body: null, support: false };
  if (f.unit === unit) return g;
  const to = (n: number | null) => (n == null ? null : round1(toUnit(n, f.unit, unit)));
  return { last: to(g.last), best: to(g.best), step: usualStep(unit), anchor: to(g.anchor), ladder: (g.ladder ?? []).map((x) => Math.round(toUnit(x, f.unit, unit) * 100) / 100), machine: g.machine ? { ...g.machine, level: to(g.machine.level)!, others: g.machine.others.map((x) => to(x)!) } : null, body: to(g.body ?? null), support: g.support };
}

// ---------------------------------------------------------------------------
// Reps and the template
// ---------------------------------------------------------------------------

const TIMED = /\d\s*(s|sec|secs|seconds)\b/i;
const SIDE = /\s*(\(?(?:each|per|alternating)\s+(?:side|leg|arm|hand)s?\)?|\(alternating sides\))\s*$/i;

/** The template's reps for this row: "12/45s" gives 12, or 45s for timed work; "each side" is kept. */
export function slotReps(templateReps: string, currentReps: string) {
  const both = /^\s*([\d\s\-–to]+?)\s*\/\s*(\d+\s*s)\s*$/i.exec(templateReps);
  const base = both ? (TIMED.test(currentReps) ? both[2].replace(/\s+/g, "") : clientReps(both[1].trim())) : clientReps(templateReps.trim());
  const side = SIDE.exec(currentReps);
  return side && !SIDE.test(base) ? `${base} ${side[1].trim()}` : base;
}

const samePattern = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

/** The template for a level, phase and days: the same days when there is one, else the nearest (fewer days first). */
export function templateFor(tpls: Tpl[], level: string | null, phaseType: string, days: number): Tpl | null {
  const fits = tpls.filter((t) => !t.saved && t.level === (level ?? "").toLowerCase() && phaseKey(t.phase) === phaseKey(phaseType) && t.structure?.weeks?.length);
  if (!fits.length) return null;
  return [...fits].sort((a, b) => Math.abs((a.days ?? 0) - days) - Math.abs((b.days ?? 0) - days) || (a.days ?? 0) - (b.days ?? 0))[0];
}

/** A row's slot in each of the block's four weeks: same session, same movement, same turn; else that movement anywhere. */
export function slotsFor(t: TemplateStructure | null | undefined, firstWeek: number, si: number, pattern: string | null, nth: number): (SavedSlot | null)[] {
  return WEEKS.map((wi) => {
    const week = t?.weeks?.find((w) => w.week === firstWeek + wi);
    if (!week || !(pattern ?? "").trim()) return null;
    const here = (week.sessions[si]?.slots ?? []).filter((s) => samePattern(s.pattern, pattern));
    const slot = here[nth] ?? here[here.length - 1] ?? week.sessions.flatMap((s) => s.slots).find((s) => samePattern(s.pattern, pattern));
    return (slot as SavedSlot | undefined) ?? null;
  });
}

// ---------------------------------------------------------------------------
// Filling a row's four weeks
// ---------------------------------------------------------------------------

const copy = (w: PlanWeek): PlanWeek => ({ ...w });

/** Maintain: the current sets, reps, load and rest, all four weeks. */
export function maintainWeeks(row: PlanRow, loadBase: LoadBase): PlanWeek[] {
  const base = baseOf(row, loadBase);
  return WEEKS.map(() => ({ ...row.current, pct: base && row.current.weight != null ? pctFromWeight(row.current.weight, base, row) : null }));
}

const sameRange = (a: string, b: string) => {
  const x = parseReps(a), y = parseReps(b);
  return !!x && !!y && x.lo === y.lo && x.hi === y.hi;
};

/** Hypertrophy past beginner: the main lifts take one of two rep ranges, turn about from phase to phase. */
export const MAIN_REPS = ["6-10", "8-12"];
const repsKey = (reps: string | null | undefined) => { const r = parseReps(reps); return r ? `${r.lo}-${r.hi}` : ""; };
export const repChoices = (phaseType: string, level: string | null): string[] => (phaseKey(phaseType) === "hypertrophy" && (level ?? "").toLowerCase() !== "beginner" ? MAIN_REPS : []);
/** The other range of the two. */
export const otherReps = (reps: string | null) => (reps === MAIN_REPS[1] ? MAIN_REPS[0] : MAIN_REPS[1]);
/** The range a block's progressed main lifts are on in Week 1, when it is one of the two. */
export function mainRepsOf(sessions: PlanSession[]): string | null {
  const n = new Map<string, number>();
  for (const r of sessions.flatMap((s) => s.rows)) {
    const k = repsKey(r.weeks[0]?.reps);
    if (r.aim === "progress" && isMain(r.pattern) && MAIN_REPS.includes(k)) n.set(k, (n.get(k) ?? 0) + 1);
  }
  return Array.from(n).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
/**
 * The range to plan next: the other one than the main lifts are on now. Off an
 * older template, whose main lifts end a phase on 6 to 8, that is 8 to 12.
 */
export function nextMainReps(current: PlanSession[]): string {
  const tops = current.flatMap((s) => s.rows).filter((r) => isMain(r.pattern)).map((r) => parseReps(r.current.reps)?.hi).filter((n): n is number => n != null).sort((a, b) => a - b);
  if (!tops.length) return MAIN_REPS[0];
  return tops[Math.floor(tops.length / 2)] <= 10 ? MAIN_REPS[1] : MAIN_REPS[0];
}

/**
 * Progress: the template's sets, reps and rest for each week, and one load,
 * where Week 1 starts. Weeks 2 to 4 carry that load only as a marker: the
 * weekly draft works theirs out from the logs. `mainReps` is the rep range
 * picked for the block's main lifts, where the phase has a choice.
 */
export function progressWeeks(row: PlanRow, slots: (SavedSlot | null)[], loadBase: LoadBase, mainReps?: string | null): PlanWeek[] {
  const base = baseOf(row, loadBase);
  const now = row.current;
  const pick = mainReps && isMain(row.pattern) ? mainReps : null;
  const scheme = WEEKS.map((wi) => {
    const slot = slots[wi];
    const sets = slot ? parseInt(slot.sets, 10) || now.sets : now.sets;
    const rest = slot?.rest ?? now.rest;
    // With no est. 1RM a new rep range has no load to go with it, so the reps (or the time) stay as they are
    const asked = slot?.reps ? (pick && MAIN_REPS.includes(repsKey(slot.reps)) ? pick : slot.reps) : null;
    return { sets, rest, reps: base && asked ? slotReps(asked, now.reps) : now.reps };
  });
  let pct: number | null = null, weight = now.weight;
  if (base) {
    // The same range as now: the logs have already set the load, so it carries on
    if (now.weight != null && sameRange(scheme[0].reps, now.reps)) pct = pctFromWeight(now.weight, base, row);
    else {
      pct = slots[0]?.pct ?? startPct(scheme[0].reps) ?? (now.weight != null ? pctFromWeight(now.weight, base, row) : null);
      if (pct != null) weight = weightFromPct(pct, base, row);
    }
  }
  return scheme.map((w) => ({ ...w, pct, weight }));
}

/** Loads again from the same %, after the base changed. Rows with no % keep their weights. */
export function reload(row: PlanRow, loadBase: LoadBase): PlanRow {
  const base = baseOf(row, loadBase);
  if (!base) return row;
  // Maintain keeps its load, so only its % moves; a progressed row keeps its % and the load follows
  if (row.aim === "maintain") return { ...row, weeks: row.weeks.map((w) => ({ ...w, pct: w.weight != null ? pctFromWeight(w.weight, base, row) : null })) };
  return { ...row, weeks: row.weeks.map((w) => (w.pct != null ? { ...w, weight: weightFromPct(w.pct, base, row) } : w.weight != null ? { ...w, pct: pctFromWeight(w.weight, base, row) } : w)) };
}

/** A row set to an aim, its weeks filled for it. A progressed row's loads follow the logs from here on. */
export function withAim(row: PlanRow, aim: Aim, slots: (SavedSlot | null)[], loadBase: LoadBase, mainReps?: string | null): PlanRow {
  const next = { ...row, aim, follow: aim === "progress", goal: null };
  return { ...next, weeks: aim === "maintain" ? maintainWeeks(next, loadBase) : progressWeeks(next, slots, loadBase, mainReps) };
}

// ---------------------------------------------------------------------------
// The AI's suggestions for the plan (Chirag, 2026-12-19): the phase review's
// draft names, exercise by exercise, what to maintain and what to hold; every
// other exercise is progressed. Nothing is set until Chirag applies it.
//   maintain  frozen for the phase: same sets, reps, load and rest every week
//   hold      still progressed, but Week 1 starts at the load it is on now (or
//             the load named) in place of the est. 1RM figure; from Week 2 the
//             load follows the logs as on any progressed row
//   progress  the plan's own default
// ---------------------------------------------------------------------------
export type Call = "maintain" | "hold" | "progress";
/** One exercise of the AI draft: `load` is in the terms the weight is written in (one dumbbell, one side); null is the load it is on now */
export type AiCall = { exercise: string; call: "maintain" | "hold"; load: number | null; reason: string };

/** The load a suggestion leaves the row on: null when the row has no figure to set. */
const callLoad = (row: PlanRow, load: number | null) => (row.wording.includes("{n}") || !row.wording.trim() ? load ?? row.current.weight : null);

/** A suggestion applied to a row. */
export function applyCall(row: PlanRow, call: Call, load: number | null, slots: (SavedSlot | null)[], loadBase: LoadBase, mainReps?: string | null): PlanRow {
  if (call === "progress") return row.aim === "progress" ? row : withAim(row, "progress", slots, loadBase, mainReps);
  const next = withAim(row, call === "maintain" ? "maintain" : "progress", slots, loadBase, mainReps);
  const weight = callLoad(row, load);
  if (weight == null) return next;
  const base = baseOf(next, loadBase);
  const patch = { weight, pct: base ? pctFromWeight(weight, base, next) : null };
  return { ...next, weeks: next.weeks.map((w) => ({ ...w, ...patch })) };
}

/** The row already stands as the suggestion has it. */
export function callApplied(row: PlanRow, call: Call, load: number | null): boolean {
  if (call === "progress") return row.aim === "progress";
  const weight = callLoad(row, load);
  if (call === "maintain") return row.aim === "maintain" && (load == null || weight == null || row.weeks.every((w) => w.weight === weight));
  return row.aim === "progress" && (weight == null || row.weeks[0]?.weight === weight);
}

/** What the AI's review says about the next phase's plan, as the plan step shows it. */
export type PlanAdvice = { choice: "continue" | "switch"; phase: string; reason: string; calls: AiCall[] };
/** One line of the suggestions table. */
export type AdviceLine = {
  key: string;
  call: Call;
  /** the exercise as the plan writes it (as the AI wrote it when the plan has no such row); for Progress, every exercise it covers */
  exercises: string[];
  load: number | null;
  /** the load the line leaves the exercise on, as the plan writes it */
  loadText: string;
  reason: string;
  /** the plan has a row for it */
  found: boolean;
  applied: boolean;
};

/** The call for each row of a block: by name, and for a name the plan writes a little differently, the one row it can only mean. */
export function callsByRow(sessions: PlanSession[], calls: AiCall[]): Map<string, AiCall> {
  const rows = sessions.flatMap((s) => s.rows);
  const names = [...new Set(rows.map((r) => exerciseKey(r.exercise)))];
  const byName = new Map<string, AiCall>();
  for (const c of calls) {
    const k = exerciseKey(c.exercise);
    if (k && names.includes(k) && !byName.has(k)) byName.set(k, c);
  }
  for (const c of calls) {
    const k = exerciseKey(c.exercise);
    if (!k || names.includes(k)) continue;
    const near = names.filter((n) => !byName.has(n) && (n.includes(k) || k.includes(n)));
    if (near.length === 1) byName.set(near[0], c);
  }
  const out = new Map<string, AiCall>();
  for (const r of rows) {
    const c = byName.get(exerciseKey(r.exercise));
    if (c) out.set(r.id, c);
  }
  return out;
}

/** The suggestions table: what to maintain, what to hold, then everything else on Progress. */
export function adviceLines(sessions: PlanSession[], calls: AiCall[]): AdviceLine[] {
  const rows = sessions.flatMap((s) => s.rows);
  const byRow = callsByRow(sessions, calls);
  const lines: AdviceLine[] = [];
  for (const call of ["maintain", "hold"] as const) {
    calls.forEach((c, i) => {
      if (c.call !== call) return;
      const mine = rows.filter((r) => byRow.get(r.id) === c);
      const row = mine[0];
      const weight = row ? callLoad(row, c.load) : c.load;
      lines.push({
        key: `${call}-${i}`,
        call,
        exercises: [row?.exercise ?? c.exercise],
        load: c.load,
        loadText: row ? weightText(row, weight) : "",
        reason: c.reason.trim(),
        found: !!row,
        applied: mine.length > 0 && mine.every((r) => callApplied(r, call, c.load)),
      });
    });
  }
  const rest = rows.filter((r) => !byRow.has(r.id));
  if (rest.length) lines.push({ key: "progress", call: "progress", exercises: [...new Set(rest.map((r) => r.exercise))], load: null, loadText: "", reason: "", found: true, applied: rest.every((r) => r.aim === "progress") });
  return lines;
}

/** A row's load set for every week by hand again, or handed back to the logs (the weeks then carry Week 1's load). */
export function withFollow(row: PlanRow, follow: boolean): PlanRow {
  return { ...row, follow, weeks: follow ? row.weeks.map((w) => ({ ...w, pct: row.weeks[0].pct, weight: row.weeks[0].weight })) : row.weeks };
}

/** Where Week 1 starts, set by hand: on a row that follows the logs the other weeks carry the same marker. */
export function withStart(row: PlanRow, patch: Pick<PlanWeek, "pct" | "weight">): PlanRow {
  return { ...row, weeks: row.weeks.map((w, i) => (i === 0 || followsLogs(row) ? { ...w, ...patch } : w)) };
}

/** Every row of a block filled again: after the phase, the level, the template or the main lifts' rep range changed. */
export function refill(sessions: PlanSession[], phaseType: string, tpl: TemplateStructure | null, firstWeek: number, loadBase: LoadBase, mainReps?: string | null): PlanSession[] {
  return sessions.map((s, si) => {
    const seen = new Map<string, number>();
    return {
      ...s,
      rows: s.rows.map((r) => {
        const k = (r.pattern ?? "").trim().toLowerCase();
        const nth = seen.get(k) ?? 0;
        seen.set(k, nth + 1);
        const slots = slotsFor(tpl, firstWeek, si, r.pattern, nth);
        const aim: Aim = slots[0]?.aim ?? r.aim;
        return withAim(r, phaseKey(phaseType) === "maintenance" ? "maintain" : aim, slots, loadBase, mainReps);
      }),
    };
  });
}

let seq = 0;
export const newId = () => `n${Date.now().toString(36)}${(seq++).toString(36)}`;

export function blankRow(unit: Unit, pattern: string | null = null): PlanRow {
  const current: PlanWeek = { sets: 3, reps: "10 to 12", pct: null, weight: null, rest: "90s" };
  return {
    id: newId(), exercise: "", pattern, aim: "progress", follow: true, goalNote: "", unit, last: null, best: null, pick: null,
    wording: `{n} ${unit}`, step: usualStep(unit), anchor: null, current, weeks: WEEKS.map(() => copy(current)),
  };
}

/** A row given another exercise: that exercise's own wording, unit, est. 1RM and ladder when the client has logged it. */
export function swapped(row: PlanRow, f: Figures | undefined, loadBase: LoadBase): PlanRow {
  const unit = unitIn(f?.wording) ?? f?.unit ?? row.unit;
  const wording = f?.wording ?? (unit !== row.unit ? `{n} ${unit}` : row.wording);
  return reload({ ...row, unit, wording, ...figuresFor(f, wording, unit), pick: null }, loadBase);
}

/** A row whose weight is now written another way (per hand, or plain): the figures of the weeks written that way. */
export function reworded(row: PlanRow, wording: string, f: Figures | undefined, loadBase: LoadBase): PlanRow {
  // A pull-up now written the other way ("35 kg support" to "Add 5 kg weight"): its figure is the other thing, and the loads follow
  const says = row.body != null ? saysSupport(row.exercise, wording) : null;
  const turned = says != null && says !== !!row.support ? { support: says } : null;
  if (perOne(wording) === perOne(row.wording) || (row.last == null && row.best == null && !f)) return turned ? reload({ ...row, wording, ...turned }, loadBase) : { ...row, wording };
  return reload({ ...row, wording, ...figuresFor(f, wording, row.unit), ...(says != null ? { support: says } : {}), pick: null }, loadBase);
}

/**
 * Sessions rebuilt from a template: its sessions and movements, with the
 * client's exercises carried over by movement (same session and turn first,
 * then any not yet used). A movement with no match is left to fill in.
 */
export function fromTemplate(tpl: TemplateStructure, current: PlanSession[], unit: Unit): PlanSession[] {
  const week1 = tpl.weeks.find((w) => w.week === 1) ?? tpl.weeks[0];
  if (!week1) return current;
  const used = new Set<string>();
  const take = (rows: PlanRow[], pattern: string, nth: number) => {
    const fits = rows.filter((r) => samePattern(r.pattern, pattern));
    const pickRow = fits[nth] && !used.has(fits[nth].id) ? fits[nth] : fits.find((r) => !used.has(r.id));
    if (pickRow) used.add(pickRow.id);
    return pickRow ?? null;
  };
  // Same session first, so a movement trained twice a week keeps each day's exercise
  const first = week1.sessions.map((ts, si) => {
    const seen = new Map<string, number>();
    return ts.slots.map((slot) => {
      const k = slot.pattern.trim().toLowerCase();
      const nth = seen.get(k) ?? 0;
      seen.set(k, nth + 1);
      return take(current[si]?.rows ?? [], slot.pattern, nth);
    });
  });
  const everyRow = current.flatMap((s) => s.rows);
  return week1.sessions.map((ts, si) => ({
    id: newId(),
    label: current[si]?.label ?? `Session ${si + 1}`,
    rows: ts.slots.map((slot, xi) => {
      const carried = first[si][xi] ?? take(everyRow, slot.pattern, 0);
      return carried ? { ...carried, id: newId() } : blankRow(unit, slot.pattern);
    }),
  }));
}

// ---------------------------------------------------------------------------
// What a cell says, and the checks
// ---------------------------------------------------------------------------

export function weekParts(row: PlanRow, w: PlanWeek) {
  const text = weightText(row, w.weight);
  return {
    volume: `${w.sets ?? "?"} × ${w.reps || "?"}`,
    // Maintain is the load itself; a % only means something on a row that is being progressed
    load: w.pct != null && text && row.aim === "progress" ? `@ ${w.pct}% (${text})` : text ? `@ ${text}` : w.pct != null ? `@ ${w.pct}%` : "",
    rest: w.rest ? `${w.rest} rest` : "",
  };
}
export const sameWeek = (a: PlanWeek, b: PlanWeek) => a.sets === b.sets && a.reps === b.reps && a.weight === b.weight && a.rest === b.rest && a.pct === b.pct;

/**
 * A row's weeks in runs that read the same: "Week 1", "Weeks 2 to 4". On a row
 * whose loads follow the logs the load is left out of the comparison: it is
 * said once, as where Week 1 starts.
 */
export function weekRuns(row: PlanRow): { label: string; week: PlanWeek }[] {
  const follow = followsLogs(row);
  const same = (a: PlanWeek, b: PlanWeek) => (follow ? a.sets === b.sets && a.reps === b.reps && a.rest === b.rest : sameWeek(a, b));
  const runs: { from: number; to: number; week: PlanWeek }[] = [];
  row.weeks.forEach((w, i) => {
    const last = runs[runs.length - 1];
    if (last && same(last.week, w)) last.to = i;
    else runs.push({ from: i, to: i, week: w });
  });
  return runs.map((r) => ({
    week: r.week,
    label: r.from === 0 && r.to === row.weeks.length - 1 ? "All four weeks" : r.from === r.to ? `Week ${r.from + 1}` : r.to === r.from + 1 ? `Weeks ${r.from + 1} and ${r.to + 1}` : `Weeks ${r.from + 1} to ${r.to + 1}`,
  }));
}

/**
 * Week 1 far from the load prescribed now (30% or more either way): usually the
 * est. 1RM is off, from logs that mix one dumbbell with the pair, or from a
 * load that was cut on purpose. Said, not blocked.
 */
export function jump(row: PlanRow, machine?: FigMachine | null): string | null {
  const now = row.current.weight, w1 = row.weeks[0]?.weight;
  if (row.aim !== "progress" || !now || w1 == null || row.weeks[0].pct == null) return null;
  // on a pull-up the whole load is compared: 10 kg added against 15 is not a third less
  const ratio = wholeLoad(w1, row) / wholeLoad(now, row);
  if (ratio < 1.3 && ratio > 0.7) return null;
  const lead = `Week 1 is ${weightText(row, w1)} against ${weightText(row, now)} now.`;
  // The weight written now is another machine's figure
  if (machine?.others.length && !machine.free) return `${lead} The weight written now may be for another machine: these loads are for the one logged last, around ${machine.level} ${row.unit}.`;
  return `${lead} Check the est. 1RM before trusting these loads: the logs may not match how the weight is written, or the load was cut on purpose.`;
}

/**
 * The parts of a week's cell outside the Programming Tools range. Only
 * progressed main movements are checked, and the % only where the plan sets a
 * load for every week: on a row that follows the logs it is where Week 1 starts.
 */
export function outsideRange(row: PlanRow, w: PlanWeek, tools: Tools | null) {
  if (!tools || row.aim !== "progress" || !isMain(row.pattern)) return { sets: false, reps: false, pct: false, rest: false };
  return outside(tools, followsLogs(row) ? { ...w, pct: null } : w);
}

// ---------------------------------------------------------------------------
// From the client's data (server)
// ---------------------------------------------------------------------------

/** The equipment a weight is written for, when it says: a ladder is of one kind of equipment. */
const kitOf = (text: string | null | undefined) => /kettlebell|\bkb\b|dumbbell|\bdb\b|barbell|\bplates?\b|\bband|\bvest\b|\bbelt\b/i.exec(text ?? "")?.[0].toLowerCase().replace(/^kb$/, "kettlebell").replace(/^db$/, "dumbbell").replace(/s$/, "") ?? "";

const KG_STEP = { min: 0.5, max: 5, usual: 2.5 };
const LB_STEP = { min: 1, max: 10, usual: 5 };

/** Est. 1RM and the load ladder for every exercise the client has logged, by exercise name, in the unit they log it in. */
export function exerciseFigures(d: ProgressData, ref: { fromWeek: number; toWeek: number; title?: string | null } | null): Record<string, Figures> {
  const strength = /strength/i.test(ref?.title ?? "");
  const rx = new Map<string, { name: string; week: number; text: string | null }>();
  for (const w of d.weeks) for (const s of w.sessions) for (const e of s.exercise_prescriptions) rx.set(e.id, { name: e.exercise_name, week: w.week_number, text: e.prescribed_weight ?? null });
  const mach = machines(d);
  // an odd set is one far above the usual weight on its own machine
  const bad = new Set(outlierSets(d, (id) => rx.get(id)?.name));
  const bodyNow = (unit: Unit) => bodyWeightNow(d.weights, unit);
  type Acc = { name: string; sets: { s: PSet; week: number; text: string | null; m: number }[] };
  const acc = new Map<string, Acc>();
  for (const s of d.sets) {
    const ex = rx.get(s.exercise_prescription_id);
    if (!ex || bad.has(s) || !s.weight_logged) continue;
    const k = exerciseKey(ex.name);
    const a = acc.get(k) ?? { name: ex.name.trim(), sets: [] };
    acc.set(k, a);
    a.sets.push({ s, week: ex.week, text: ex.text, m: mach.at.get(s.exercise_prescription_id) ?? 0 });
  }
  const out: Record<string, Figures> = {};
  acc.forEach((a, k) => {
    const unit: Unit = a.sets.filter((x) => x.s.weight_unit === "lb").length * 2 > a.sets.length ? "lb" : "kg";
    const lim = unit === "kg" ? KG_STEP : LB_STEP;
    const figOf = (every: Acc["sets"]): Fig | null => {
      if (!every.length) return null;
      // Logged on more than one machine: only the one used last counts (as of the phase under review)
      const upTo = ref ? every.filter((x) => x.week <= ref.toWeek) : every;
      const pool = upTo.length ? upTo : every;
      const latest = pool.reduce((m, x) => (x.week > m.week || (x.week === m.week && x.s.session_date > m.s.session_date) ? x : m), pool[0]);
      const used = latest.m;
      const sets = every.filter((x) => x.m === used);
      // The other machines worth a mention: the ones used in the phase under review (else the last four weeks)
      const from = ref ? ref.fromWeek : latest.week - 3;
      const others = Array.from(new Set(pool.filter((x) => x.week >= from).map((x) => x.m))).filter((m) => m !== used);
      const usual = (m: number) => round1(toUnit(mach.levels.get(k)?.[m] ?? 0, "kg", unit));
      const machine: FigMachine | null = every.some((x) => x.m !== used) ? { n: used, level: usual(used), others: others.map(usual), free: freeWeight(a.name, latest.text) } : null;
      let best: number | null = null;
      const inRef: { weight: number; reps: number }[] = [];
      const weights: { w: number; date: string; kit: string }[] = [];
      // on a pull-up: what the set had on top of the body weight, below zero for support taken off it
      const onTop = (s: PSet) => (s.bodyweight == null ? null : Math.round(toUnit(Number(s.weight_logged) - s.bodyweight, s.weight_unit, unit) * 100) / 100);
      const latestOn = onTop(latest.s);
      // written as support now: the last set had support, or had neither and the plan says support
      const support = latestOn != null && (latestOn < -0.01 || (latestOn <= 0.01 && helped(a.name, latest.text)));
      for (const { s, week, text } of sets) {
        // the sets come as they count (a pair halved, body weight on pull-ups): lib/logged-weight.ts
        const wt = Math.round(toUnit(Number(s.weight_logged), s.weight_unit, unit) * 100) / 100;
        // the ladder is of the weight as it is written: on a pull-up the weight added, or the support
        const on = onTop(s);
        if (on == null) weights.push({ w: wt, date: s.session_date, kit: kitOf(text) || kitOf(a.name) });
        else if (latestOn != null && (support ? on <= 0.01 : on >= -0.01)) weights.push({ w: Math.abs(on), date: s.session_date, kit: kitOf(text) || kitOf(a.name) });
        if (helpOnly(a.name, text, s) || !s.reps_logged || s.reps_logged < 1 || s.reps_logged > 12) continue;
        const est = epley(wt, s.reps_logged);
        if (best == null || est > best) best = est;
        if (ref && week >= ref.fromWeek && week <= ref.toWeek) inRef.push({ weight: wt, reps: s.reps_logged });
      }
      const recent = weights.sort((x, y) => (x.date < y.date ? 1 : -1));
      // The usual step: the smallest gap between the weights of the last 60 sets
      const distinct = Array.from(new Set(recent.slice(0, 60).map((x) => x.w))).sort((x, y) => x - y);
      let gap: number | null = null;
      for (let i = 1; i < distinct.length; i++) if (distinct[i] - distinct[i - 1] > 0.01 && (gap == null || distinct[i] - distinct[i - 1] < gap)) gap = distinct[i] - distinct[i - 1];
      const step = gap == null ? lim.usual : Math.min(lim.max, Math.max(lim.min, Math.round(gap * 4) / 4));
      // The ladder: every weight logged on two of the last 60 sets or more (one set alone may be a slip in typing)
      const count = new Map<number, { n: number; date: string }>();
      // only of the equipment written now: dumbbells to 22.5 kg and then a 24 kg kettlebell are two ladders, not a 1.5 kg step
      // (the exercise's name says the kind when the weight doesn't; with neither, every set counts)
      const kit = kitOf(latest.text) || kitOf(a.name);
      for (const x of recent.filter((y) => !kit || y.kit === kit).slice(0, 60)) if (x.w > 0) count.set(x.w, { n: (count.get(x.w)?.n ?? 0) + 1, date: count.get(x.w)?.date ?? x.date });
      // A weight the plan asked for and the client did not use (110 kg written, 105 logged on every set) is
      // taken as not on the equipment, until they log it again
      const refused = new Map<number, string>();
      if (latestOn == null) {
        const byRx = new Map<string, { text: string | null; date: string; ws: number[] }>();
        for (const { s, text } of sets) {
          if (kit && (kitOf(text) || kitOf(a.name)) !== kit) continue;
          const g = byRx.get(s.exercise_prescription_id) ?? { text, date: s.session_date, ws: [] };
          byRx.set(s.exercise_prescription_id, g);
          g.ws.push(Math.round(toUnit(Number(s.weight_logged), s.weight_unit, unit) * 100) / 100);
          if (s.session_date > g.date) g.date = s.session_date;
        }
        byRx.forEach((g) => {
          if (g.ws.length < 2 || !g.text || /^\s*next\b/i.test(g.text)) return;
          const wu = unitIn(g.text) ?? unit;
          const asked = wordingOf(g.text, wu).written;
          if (asked == null) return;
          const w = Math.round(toUnit(asked, wu, unit) * 100) / 100;
          if (g.ws.some((x) => Math.abs(x - w) < 0.02)) return;
          if (!refused.has(w) || refused.get(w)! < g.date) refused.set(w, g.date);
        });
      }
      const off = (w: number) => { const r = refused.get(w); return r != null && r > (count.get(w)?.date ?? ""); };
      const logged = Array.from(count).filter(([w, c]) => c.n >= 2 && !off(w)).map(([w]) => w).sort((x, y) => x - y);
      // Past either end the ladder carries on by the gap at that end, six steps, without the weights that were not used
      const ladder = [...logged];
      if (logged.length >= 2) {
        const r2 = (n: number) => Math.round(n * 100) / 100;
        const top = logged[logged.length - 1], up = top - logged[logged.length - 2];
        for (let i = 1; i <= 6; i++) if (!off(r2(top + i * up))) ladder.push(r2(top + i * up));
        const low = logged[0], down = logged[1] - low;
        for (let i = 1; i <= 6 && low - i * down > 0; i++) if (!off(r2(low - i * down))) ladder.unshift(r2(low - i * down));
      } else ladder.length = 0;
      // With no ladder the smallest gap can't be trusted either (it may be between two kinds of equipment): the usual step
      const last = bestE1rm(inRef, strength)?.e1rm ?? null;
      return { last: last != null ? round1(last) : null, best: best != null ? round1(best) : null, step: ladder.length ? step : lim.usual, anchor: recent[0]?.w ?? null, ladder, machine, body: latestOn != null ? bodyNow(unit) : null, support };
    };
    const latest = a.sets.reduce((m, x) => (x.week > m.week ? x : m), a.sets[0]);
    out[k] = {
      name: a.name, unit,
      wording: latest.text?.trim() ? wordingOf(latest.text, unitIn(latest.text) ?? unit).wording : null,
      per: figOf(a.sets.filter((x) => perOne(x.text))),
      plain: figOf(a.sets.filter((x) => !perOne(x.text))),
    };
  });
  return out;
}

export type SourceEx = { id: string; pattern: string | null; exercise_name: string; prescribed_sets: number | null; prescribed_reps: string | null; prescribed_weight: string | null; prescribed_rest: string | null; order_index: number; added_by_client?: boolean | null };
export type SourceSession = { id: string; label: string; order_index: number; exercise_prescriptions: SourceEx[] };

/**
 * The structure of the phase just finished: its last week's sessions and
 * exercises as plan rows, each with its figures. `source` is that week's plan;
 * `ref` is the phase the "last phase" figures come from.
 */
export function currentStructure(d: ProgressData, source: SourceSession[], ref: { fromWeek: number; toWeek: number } | null, figures: Record<string, Figures>): PlanSession[] {
  return [...source].sort((a, b) => a.order_index - b.order_index).map((s, si) => ({
    id: `s${si}`,
    label: s.label || `Session ${si + 1}`,
    rows: [...s.exercise_prescriptions].filter((e) => !e.added_by_client && e.exercise_name.trim()).sort((a, b) => a.order_index - b.order_index).map((e, xi) => {
      const k = exerciseKey(e.exercise_name);
      const f = figures[k];
      // Everything about a row is in the unit its weight is written in, else the unit it is logged in
      const unit: Unit = unitIn(e.prescribed_weight) ?? f?.unit ?? d.unit;
      const { wording, written } = wordingOf(e.prescribed_weight, unit);
      const fig = figuresFor(f, wording, unit);
      // support that is taken off a body weight is a load like any other; a band, or no weigh-in, is not
      const assisted = fig.body == null && helped(e.exercise_name, e.prescribed_weight);
      const current: PlanWeek = { sets: e.prescribed_sets, reps: (e.prescribed_reps ?? "").trim(), pct: null, weight: written, rest: (e.prescribed_rest ?? "").trim() };
      const row: PlanRow = {
        id: `s${si}r${xi}`, exercise: e.exercise_name.trim(), pattern: (e.pattern ?? "").trim() || null, aim: "progress", follow: true, goalNote: "", unit,
        last: assisted ? null : fig.last, best: assisted ? null : fig.best, pick: null,
        wording, step: fig.step, anchor: current.weight ?? fig.anchor, ladder: fig.ladder ?? [], body: fig.body ?? null, support: !!fig.support, current, weeks: WEEKS.map(() => copy(current)),
      };
      return row;
    }),
  }));
}

/** A grid saved as a template: every block's four weeks, in the shape the workbook templates have. */
export function toTemplate(blocks: PlanBlock[]): TemplateStructure {
  return {
    weeks: blocks.flatMap((b, bi) =>
      WEEKS.map((wi) => ({
        week: bi * 4 + wi + 1,
        sessions: b.sessions.map((s) => ({
          name: s.label,
          slots: s.rows.map((r): SavedSlot => ({ pattern: (r.pattern ?? "").trim() || r.exercise.trim() || "Accessory", sets: String(r.weeks[wi].sets ?? ""), reps: r.weeks[wi].reps, rest: r.weeks[wi].rest || null, pct: r.weeks[wi].pct, aim: r.aim })),
        })),
      }))
    ),
  };
}
