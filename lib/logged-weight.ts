// How a logged weight counts (Chirag, 2026-12-11). One place, so every screen
// that works out est. 1RM, volume or a best set agrees. The logs themselves
// are never changed: the coach's week review and the client's history still
// show what was typed.
//
// 1. A weight written as one of a pair, logged as the pair.
//    "Barbell + 30 kg each side" and "17.5 kg dumbbell in each hand" give the
//    figure for one side. Some clients log that figure, others add the two
//    sides up (60), and some do both in different weeks, which doubles est.
//    1RM and volume from one week to the next for the same lift.
//    The rule: on a weight written per side, hand or arm, a log 1.4 times the
//    written figure or more is the pair, and is halved. Every figure is then
//    in the terms the weight is written in.
//
// 2. Pull-ups and chin-ups count the client's body weight: plus the weight
//    added, less the support of an assisted machine.
//    "Add 5 kg weight" logged as 5 is 5 kg on top of the client; counted
//    alone, 5 kg to 10 kg reads as twice as strong. "35 kg support" logged as
//    35 is 35 kg taken off the client; counted alone, less support reads as
//    getting weaker. The rule:
//    - written as added (add, dumbbell, vest, belt, plate, "between feet"):
//      body weight plus what was logged;
//    - written as support or assisted (or the exercise is named "Assisted
//      ..."): body weight less what was logged. With nothing logged and no
//      figure written (a band, "appropriate support") the help is not known
//      and the set stays a count of reps. A figure in kg at or above the
//      client's body weight is pounds read off the machine, and is taken as
//      pounds;
//    - a plain "15 kg" is read from the weeks around it: what the last week
//      of that exercise that said so was (added or support), and left as
//      typed when no week of it says;
//    - once the client has a pull-up or chin-up week with added weight or a
//      written support figure, the bodyweight-only weeks of all of them count
//      as body weight too, so assisted to bodyweight to weighted is one line
//      and not a jump;
//    - a client who never did one with added weight or a support figure
//      keeps a count of reps.
//    Body weight is the average of the weigh-ins in the 7 days up to the
//    session, else the nearest weigh-in. Sets that count body weight are one
//    "machine" of their exercise whatever the load: 20 kg to 60 kg there is
//    less support, not another machine, and none of them is an odd set.
//
// 3. Different machines. The same exercise is logged at very different
//    weights when the client uses another machine: a cable curl at 65 kg on
//    one stack and 13.5 kg on another. Those weeks can't be compared.
//    The rule: sessions are read in order. A session's usual weight (the
//    middle one of its sets) within 1.5 times the last session's stays on
//    that machine. Further off, it goes to the nearest machine whose last
//    weight is within 2.5 times (one with more than a single session first,
//    so a single odd week never draws later ones to it), and when every
//    machine is 2.5 times away or more it is a new machine. 2.5 and not 2, so that going from one plate
//    to two, a plain figure logged as the pair, and lb typed as kg (2.2
//    times) are not taken for a machine. A session with reps and weight typed
//    the wrong way round (50 reps at 4 kg) decides nothing. Each machine's
//    sessions are then compared only with each other.
//
// countedSets() applies 1 and 2 where the logs are loaded; machines() is asked
// for by each screen that compares weeks.

import { exerciseKey, toUnit, type Unit } from "@/lib/units";
import type { PWeight } from "@/lib/progress-calc";

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// 1. A logged pair
// ---------------------------------------------------------------------------

/** The unit a weight is written in, when the text says. */
export const unitIn = (text: string | null | undefined): Unit | null => (/\b(lbs?|pounds?)\b/i.test(text ?? "") ? "lb" : /\bkgs?\b/i.test(text ?? "") ? "kg" : null);

const PER_ONE = /\b(each|either|per)\s+(side|hand|arm)\b/i;
/** A weight written as one of a pair: "in each hand", "each side". */
export const perOne = (text: string | null | undefined) => PER_ONE.test(text ?? "");

/** A log this many times the written figure, or more, is both sides added up. */
export const PAIR_FROM = 1.4;

/**
 * A logged weight in the terms its own prescription is written in. `written`
 * is that prescription's figure, in the same unit as `logged`.
 */
export function asWritten(logged: number, text: string | null | undefined, written: number | null) {
  return perOne(text) && !!written && logged >= written * PAIR_FROM ? logged / 2 : logged;
}

type Logged = { weight_logged: number | null; weight_unit: Unit };

/** A logged set's weight, in its own unit, in the terms its prescription (`text`) is written in. For sets as they were typed. */
export function pairAsWritten(s: Logged, text: string | null | undefined) {
  const logged = Number(s.weight_logged);
  const m = /\d+(?:\.\d+)?/.exec(text ?? "");
  const written = m ? toUnit(Number(m[0]), unitIn(text) ?? s.weight_unit, s.weight_unit) : null;
  return round2(asWritten(logged, text, written));
}

// ---------------------------------------------------------------------------
// 2. Pull-ups: body weight, plus added weight, less support
// ---------------------------------------------------------------------------

const PULL_UP = /\b(pull|chin)[ -]?ups?\b/i;
/** Not a pull-up of one's own weight at all: negatives, scapular, Australian. */
const NOT_FULL = /negative|scap|austral|invert|jump/i;
const ASSISTED_NAME = /assist|\bband/i;
const SUPPORT = /assist|\bsuppo\w{0,2}rt\b|\bband/i;
const ADDED = /\badd|dumbbell|\bdb\b|vest|belt|\bplates?\b|weighted|extra|\+|between/i;
/** A figure to lift, as against "Bodyweight", "RPE 8", a band or nothing. */
const FIGURE = /\d/;
const NO_FIGURE = /%|rpe|rir|body ?weight|\bbw\b|\bband/i;
const figure = (text: string) => FIGURE.test(text) && !NO_FIGURE.test(text);

/** Help taken off the client (an assisted machine, a band): the figure is not a load on its own. */
export const helped = (name: string, text: string | null | undefined) => ASSISTED_NAME.test(name) || SUPPORT.test(text ?? "");
/** What the way a pull-up's weight is written says its figure is: support (true), weight added (false), or neither (null). */
export const saysSupport = (name: string, text: string | null | undefined): boolean | null =>
  helped(name, text) ? true : ADDED.test(text ?? "") || /weighted/i.test(name) ? false : null;

type Rx = { id: string; exercise_name: string; order_index?: number; prescribed_weight?: string | null };
type WeekLike = { week_number: number; sessions: { order_index?: number; exercise_prescriptions: Rx[] }[] };

/** How a pull-up's logged weight sits against the client's body weight. */
export type BodyKind = {
  /** a logged figure is support taken off the client; else it is weight added on top */
  support: boolean;
  /** written with no figure and no support ("Bodyweight", nothing): nothing logged is the body weight itself */
  own: boolean;
};
/** Prescription id → how its load counts body weight. A prescription not in it is left as typed. */
export type BodyCounted = Map<string, BodyKind>;

/**
 * The prescriptions whose load counts the client's body weight in, and how:
 * pull-ups and chin-ups with added weight or support, and the bodyweight-only
 * weeks of a client who has had either.
 */
export function bodyWeightCounted(weeks: WeekLike[]): BodyCounted {
  type Said = "added" | "support";
  type Kind = Said | "plain" | "own";
  // every pull-up and chin-up of the client, in the order done
  const list: { id: string; key: string; kind: Kind; figure: boolean }[] = [];
  for (const w of [...weeks].sort((a, b) => a.week_number - b.week_number))
    for (const s of [...w.sessions].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0)))
      for (const e of s.exercise_prescriptions) {
        if (!PULL_UP.test(e.exercise_name) || NOT_FULL.test(e.exercise_name)) continue;
        const text = e.prescribed_weight ?? "";
        const says = saysSupport(e.exercise_name, text);
        const kind: Kind = says === true ? "support" : says === false ? "added" : figure(text) ? "plain" : "own";
        list.push({ id: e.id, key: exerciseKey(e.exercise_name), kind, figure: figure(text) });
      }
  const said = (x: { kind: Kind }): x is { kind: Said } => x.kind === "added" || x.kind === "support";
  /** The nearest week that says what its figure is: the last one before, else the next one after. */
  const near = (i: number, same: boolean): Said | null => {
    const ok = (x: (typeof list)[number]) => said(x) && (!same || x.key === list[i].key);
    return ((list.slice(0, i).reverse().find(ok) ?? list.slice(i + 1).find(ok))?.kind as Said | undefined) ?? null;
  };
  // a plain figure is read from the weeks of its own exercise
  const kinds = list.map((x, i): Kind => (x.kind === "plain" ? near(i, true) ?? "plain" : x.kind));
  // bodyweight-only weeks join in once the client has a week with a weight to count: added, or a support figure
  const loaded = list.some((x, i) => kinds[i] === "added" || (kinds[i] === "support" && x.figure));
  const out: BodyCounted = new Map();
  list.forEach((x, i) => {
    const kind = kinds[i];
    if (kind === "added" || kind === "support") out.set(x.id, { support: kind === "support", own: false });
    // a figure logged on a bodyweight week is what the weeks around it are: support, or weight added
    else if (kind === "own" && loaded) out.set(x.id, { support: near(i, false) === "support", own: true });
  });
  return out;
}

const dayNo = (d: string) => Math.round(Date.parse(`${d.slice(0, 10)}T12:00:00Z`) / 86400000);

/** The client's body weight on a day: the average of the week up to it, else the nearest weigh-in. Null with no weigh-ins. */
export function bodyWeights(weights: PWeight[]) {
  const logs = weights
    .map((w) => ({ day: dayNo(w.log_date), kg: toUnit(Number(w.weight), w.unit ?? "kg", "kg") }))
    .filter((x) => x.kg > 0 && Number.isFinite(x.day))
    .sort((a, b) => a.day - b.day);
  const seen = new Map<number, number>();
  return (date: string, unit: Unit): number | null => {
    const day = dayNo(date);
    if (!logs.length || !Number.isFinite(day)) return null;
    let kg = seen.get(day);
    if (kg === undefined) {
      const week = logs.filter((x) => x.day > day - 7 && x.day <= day);
      kg = week.length ? week.reduce((t, x) => t + x.kg, 0) / week.length : logs.reduce((a, x) => (Math.abs(x.day - day) < Math.abs(a.day - day) ? x : a)).kg;
      seen.set(day, kg);
    }
    return round1(toUnit(kg, "kg", unit));
  };
}

/** The client's body weight now (the week up to the last weigh-in), in `unit`. */
export function bodyWeightNow(weights: PWeight[], unit: Unit): number | null {
  const last = weights.reduce<string | null>((a, w) => (a == null || w.log_date > a ? w.log_date : a), null);
  return last ? bodyWeights(weights)(last, unit) : null;
}

/** A log this much of body weight, or more, is the whole load already (body weight typed in), not weight added to it. */
const WHOLE_FROM = 0.6;

/**
 * The sets as they count: a logged pair halved, and a pull-up as the client's
 * body weight plus the weight added or less the support (the body weight is
 * kept apart in `bodyweight`, so a set can still read "BW + 5 kg"). Each set stays in its own unit. A set that is
 * changed is a copy; the rest are the same objects. Apply it once, where the
 * logs are loaded: a second pass would add body weight again.
 */
export function countedSets<T extends Logged & { exercise_prescription_id: string; reps_logged: number | null; session_date?: string | null }>(
  sets: T[],
  weeks: WeekLike[],
  weights: PWeight[],
  /** bodyWeightCounted() of the whole program, when `weeks` is only part of it: a plain "15 kg" is read from the weeks before */
  counted?: BodyCounted,
): (T & { bodyweight?: number })[] {
  const text = new Map<string, string | null>();
  for (const w of weeks) for (const s of w.sessions) for (const e of s.exercise_prescriptions) text.set(e.id, e.prescribed_weight ?? null);
  const withBody = counted ?? bodyWeightCounted(weeks);
  const body = bodyWeights(weights);
  return sets.map((typed) => {
    // "-35" on "35 kg support": the minus is a note, not a weight
    const s = typed.weight_logged != null && Number(typed.weight_logged) < 0 ? { ...typed, weight_logged: Math.abs(Number(typed.weight_logged)) } : typed;
    const kind = withBody.get(s.exercise_prescription_id);
    if (kind) {
      if (!s.reps_logged || !s.session_date) return s;
      const bw = body(s.session_date, s.weight_unit);
      if (bw == null) return s;
      const logged = Number(s.weight_logged ?? 0);
      // nothing typed: the body weight alone. On a week written as support the help is then not known, and it stays a count of reps
      if (!logged) return kind.support && !kind.own ? s : { ...s, weight_logged: bw, bodyweight: bw };
      // the whole load typed in: the client's own weight, with any added weight in it
      if ((kind.own || !kind.support) && logged >= bw * WHOLE_FROM) return { ...s, bodyweight: Math.min(bw, logged) };
      if (!kind.support) return { ...s, weight_logged: round2(logged + bw), bodyweight: bw };
      // no machine takes off more than the client weighs: such a figure in kg is pounds read off the stack
      const help = logged < bw ? logged : s.weight_unit === "kg" && toUnit(logged, "lb", "kg") < bw ? toUnit(logged, "lb", "kg") : null;
      return help == null ? s : { ...s, weight_logged: round2(bw - help), bodyweight: bw };
    }
    const t = text.get(s.exercise_prescription_id);
    if (!s.weight_logged || !perOne(t)) return s;
    const weight = pairAsWritten(s, t);
    return weight < Number(s.weight_logged) ? { ...s, weight_logged: weight } : s;
  });
}

/** The weight added on top of body weight, in `unit`; below zero, the support taken off it. Null when body weight is not counted in this set. */
export const addedWeight = (s: Logged & { bodyweight?: number }, unit: Unit) => (s.bodyweight == null ? null : round1(toUnit(Number(s.weight_logged) - s.bodyweight, s.weight_unit, unit)));

/** How a weight on or off body weight reads: "BW + 5 kg", "BW − 35 kg", "BW". */
export const bodyText = (added: number, unit: string) => (added > 0 ? `BW + ${added} ${unit}` : added < 0 ? `BW − ${-added} ${unit}` : "BW");

/** How a counted weight reads in `unit`: "30 kg", or "BW + 5 kg" / "BW − 35 kg" when body weight is counted in. */
export function loadText(s: Logged & { bodyweight?: number }, unit: Unit) {
  const added = addedWeight(s, unit);
  return added == null ? `${round1(toUnit(Number(s.weight_logged), s.weight_unit, unit))} ${unit}` : bodyText(added, unit);
}

export const BODY_LABELS = { less: "Body weight less support", more: "Body weight + added weight", both: "Body weight counted" } as const;
/** Under the name of an exercise whose load counts the client's body weight in. Null when none of these sets do. */
export function bodyLabel(sets: (Logged & { bodyweight?: number })[]): string | null {
  const counted = sets.filter((x) => x.bodyweight != null);
  if (!counted.length) return null;
  const less = counted.some((x) => Number(x.weight_logged) < x.bodyweight! - 0.01);
  const more = counted.some((x) => Number(x.weight_logged) > x.bodyweight! + 0.01);
  return less && !more ? BODY_LABELS.less : more && !less ? BODY_LABELS.more : BODY_LABELS.both;
}
export const isBodyLabel = (label: string | null | undefined) => !!label && (Object.values(BODY_LABELS) as string[]).includes(label);

/** A set whose figure is help that could not be taken off body weight (no weigh-in, a band): not a load to chart or to take an est. 1RM from. */
export const helpOnly = (name: string, text: string | null | undefined, s: { bodyweight?: number }) => s.bodyweight == null && helped(name, text);

/** A set that counts body weight is no heavier than the client and a weight they can hang on: never an odd set for being far above the rest. */
export const withinBody = (s: Logged & { bodyweight?: number }) => s.bodyweight != null && Number(s.weight_logged) <= s.bodyweight * (1 + WHOLE_FROM);

// ---------------------------------------------------------------------------
// 3. Different machines
// ---------------------------------------------------------------------------

/** An exercise's usual weight this many times apart, or more, is a different machine. */
export const MACHINE_FROM = 2.5;
/** Within this many times the last session's weight, it is the same machine without looking further. */
const SAME_MACHINE = 1.5;
/** Reps and weight typed the wrong way round: "50 reps at 4 kg" for 4 reps at 50 kg. */
const swapped = (s: MachineSet) => (s.reps_logged ?? 0) >= 30 && Number(s.weight_logged) * 5 < (s.reps_logged ?? 0);

type MachineSet = Logged & { exercise_prescription_id: string; reps_logged: number | null; duration_seconds?: number | null; bodyweight?: number };
type MachineWeek = { week_number: number; sessions: { order_index: number; exercise_prescriptions: { id: string; exercise_name: string; order_index: number }[] }[] };

export type Machines = {
  /** prescription id → the machine it was logged on: 0 is the first one seen for that exercise */
  at: Map<string, number>;
  /** prescription id → its usual logged weight (the middle one of its sets), in kg */
  level: Map<string, number>;
  /** exercise (exerciseKey) → each machine's latest usual weight, in kg */
  levels: Map<string, number[]>;
};

/** Which machine each exercise of each week was logged on. Takes the sets as they count (countedSets). */
export function machines(d: { weeks: MachineWeek[]; sets: MachineSet[] }): Machines {
  const byRx = new Map<string, MachineSet[]>();
  for (const s of d.sets) if (s.weight_logged && (s.reps_logged || s.duration_seconds)) byRx.set(s.exercise_prescription_id, [...(byRx.get(s.exercise_prescription_id) ?? []), s]);
  const at = new Map<string, number>();
  const level = new Map<string, number>();
  const levels = new Map<string, number[]>();
  const sessions = new Map<string, number[]>();
  // a machine whose sets count body weight in (pull-ups) is never one with sets that don't
  const withBody = new Map<string, boolean[]>();
  const lastOf = new Map<string, number>();
  for (const w of [...d.weeks].sort((a, b) => a.week_number - b.week_number))
    for (const s of [...w.sessions].sort((a, b) => a.order_index - b.order_index))
      for (const e of [...s.exercise_prescriptions].sort((a, b) => a.order_index - b.order_index)) {
        const k = exerciseKey(e.exercise_name);
        const logged = byRx.get(e.id)?.filter((x) => !swapped(x));
        if (!logged?.length) {
          // no weight to go by (bodyweight that week): it goes with the machine used before it
          const m = lastOf.get(k);
          if (m != null) at.set(e.id, m);
          continue;
        }
        const weights = logged.map((x) => toUnit(Number(x.weight_logged), x.weight_unit, "kg")).sort((a, b) => a - b);
        const mid = weights[Math.floor(weights.length / 2)];
        const known = levels.get(k) ?? [];
        const count = sessions.get(k) ?? [];
        const kind = withBody.get(k) ?? [];
        const body = logged.some((x) => x.bodyweight != null);
        const apart = (v: number) => Math.max(mid / v, v / mid);
        const cur = lastOf.get(k);
        // sets that count body weight are one machine whatever the load: less support is progress, not another machine
        let m = body ? kind.indexOf(true) : cur != null && kind[cur] === body && apart(known[cur]) < SAME_MACHINE ? cur : -1;
        // else the nearest machine in reach; one seen in a single session only when there is no other
        const settled = (i: number) => (count[i] > 1 ? 1 : 0);
        if (m < 0 && !body)
          known.forEach((v, i) => {
            if (kind[i] !== body || apart(v) >= MACHINE_FROM) return;
            if (m < 0 || settled(i) > settled(m) || (settled(i) === settled(m) && apart(v) < apart(known[m]))) m = i;
          });
        if (m < 0) m = known.push(mid) - 1;
        else known[m] = mid;
        kind[m] = body;
        count[m] = (count[m] ?? 0) + 1;
        levels.set(k, known);
        sessions.set(k, count);
        withBody.set(k, kind);
        at.set(e.id, m);
        level.set(e.id, mid);
        lastOf.set(k, m);
      }
  return { at, level, levels };
}

const FREE = /dumbbell|barbell|kettlebell|\bplates?\b|\b(db|kb|bb)\b/i;
/** Free weights have no machine to differ: there the logs themselves were made in a different way. */
export const freeWeight = (name: string, text?: string | null) => FREE.test(name) || FREE.test(text ?? "");

/**
 * What sets one "machine" of an exercise apart, for a label under its name:
 * "Machine around 65 kg", "Logged around 20 kg" (free weights), "With support"
 * (a support figure that could not be counted). `level` is in `unit`. Sets
 * that count body weight take bodyLabel() instead.
 */
export function machineLabel(x: { name: string; text: string | null | undefined; level: number; unit: Unit }) {
  if (helped(x.name, x.text)) return `With support, around ${round1(x.level)} ${x.unit}`;
  return `${freeWeight(x.name, x.text) ? "Logged" : "Machine"} around ${round1(x.level)} ${x.unit}`;
}
