// The phase plan writes the weeks (Chirag, 2026-12-11; stage 4 of
// PHASE-REVIEW-PLAN.md).
//
// A plan saved at a phase review (phase_plans + plan_phases, migration 0053)
// holds, for each 4-week block, every exercise's sets, reps, rest and load for
// Weeks 1 to 4. A new week's draft takes its column from the plan:
//  - Week 1 of a block is built from the plan's own sessions and exercises.
//    That is where a swap made in the grid, or a new template, takes effect.
//  - Weeks 2 to 4 keep last week's sessions and exercises, so what Chirag
//    changed in a week stays, and take the plan's sets, reps, rest and load
//    for every exercise the plan names.
//  - Where a week has another exercise in a plan row's place (swapped in the
//    week, not in the plan), the exercise stays with the plan's sets, reps and
//    rest and last week's load, and the draft says so.
//  - An exercise the plan doesn't have is copied from last week and says so.
//  - The last week of a block ticks "Rep test (last set)" on the main lifts
//    being progressed (Chirag, 2026-12-14): the phase review reads the phase
//    by its best est. 1RM, and the next phase's loads start from it, so the
//    last heavy week ends on a tested set. Not on maintained rows, timed
//    work, or outside Muscular Endurance, Hypertrophy and Strength.
//  - 2-for-2 is an "ahead of plan" note, never a change. Missed reps, a week
//    not logged, and a week that left the plan are notes too. A maintained
//    row is frozen and gets no "ahead" note.
// The plan itself is never changed from here.
//
// Changed 19 December 2026: loads follow the logs. A progressed row of a plan
// saved from then on (`follow`) has a load for Week 1 only, where the phase
// starts. In Weeks 2 to 4 its sets, reps and rest are still the plan's, and
// its load is last week's moved by what the client did (loadFromLogs):
//  - every planned set at the top of the rep range: up a step of their ladder;
//  - the plan brings the reps down this week (4 to 6, then 3 to 5): up a step;
//  - a set under the range: the load stays, and comes down a step when that
//    happens two weeks running;
//  - anything else, or nothing logged: the load stays.
// It carries on from the load the client used when that is not the one
// written (most sets at one weight, within 25% of it). The draft says what
// moved and why. Rows of plans saved before then have a load for every week
// and take it as before.
//
// Pure, apart from loadPlanPhase. With no plan, or before 0053 is run, drafts
// are made as before (lib/week-draft.ts).

import type { SupabaseClient } from "@supabase/supabase-js";
import { exerciseKey } from "@/lib/units";
import { followsLogs, isMain, phaseTypeOf, stepFrom, unitIn, weightText, wholeLoad, wordingOf, type Aim, type PlanCardio, type PlanMobility, type PlanRow, type PlanSession } from "@/lib/phase-plan";
import { parseReps } from "@/lib/programming-tools";
import { firstNum, topOfRange, twoForTwo } from "@/lib/progression";

/** One 4-week block of a saved plan. */
export type SavedPhase = {
  planId: string;
  /** which block of the plan this is (1 to 3), and how many it has */
  position: number;
  blocks: number;
  phaseType: string;
  fromWeek: number;
  toWeek: number;
  sessions: PlanSession[];
  cardio: PlanCardio[];
  mobility: PlanMobility;
  retest: "ask" | "move" | null;
  /** when the plan was last saved */
  savedAt: string | null;
};

type PhaseDb = { position: number; phase_type: string; from_week: number; to_week: number; sessions: unknown; cardio: unknown; mobility: unknown; retest: string | null };
/** A plan as read from phase_plans with its plan_phases. */
export type PlanRecord = { id: string; length_weeks: number; updated_at: string | null; plan_phases: PhaseDb[] | null };
type PlanDb = PlanRecord;

const PLAN_COLS = "id, length_weeks, updated_at, plan_phases ( position, phase_type, from_week, to_week, sessions, cardio, mobility, retest )";

function asSessions(v: unknown): PlanSession[] {
  return (Array.isArray(v) ? (v as Partial<PlanSession>[]) : [])
    .filter((s) => s && Array.isArray(s.rows))
    .map((s, si) => ({
      id: s.id ?? `s${si}`,
      label: s.label ?? `Session ${si + 1}`,
      rows: (s.rows as PlanRow[]).filter((r) => r && typeof r.exercise === "string" && r.exercise.trim() && Array.isArray(r.weeks) && r.weeks.length > 0),
    }));
}

function asPhase(plan: PlanDb, ph: PhaseDb): SavedPhase {
  const m = (ph.mobility ?? {}) as { aim?: string; note?: string };
  return {
    planId: plan.id,
    position: ph.position,
    blocks: Math.max(1, Math.round(plan.length_weeks / 4)),
    phaseType: ph.phase_type,
    fromWeek: ph.from_week,
    toWeek: ph.to_week,
    sessions: asSessions(ph.sessions),
    cardio: (Array.isArray(ph.cardio) ? (ph.cardio as PlanCardio[]) : []).filter((c) => c && typeof c.mode === "string" && Array.isArray(c.weeks)),
    mobility: { aim: m.aim === "progress" ? "progress" : "keep", note: m.note ?? "" },
    retest: ph.retest === "ask" || ph.retest === "move" ? ph.retest : null,
    savedAt: plan.updated_at,
  };
}

/** The block of a plan that covers a week, if one does. */
export function phaseAt(plan: PlanRecord, week: number): SavedPhase | null {
  const ph = (plan.plan_phases ?? []).find((p) => p.from_week <= week && week <= p.to_week);
  return ph ? asPhase(plan, ph) : null;
}

/** A week's sessions as the plan is set against them: in order, without what the client added while logging. */
export function inOrder<E extends WeekEx & { order_index: number; added_by_client?: boolean | null }>(sessions: { id: string; order_index: number; exercise_prescriptions: E[] }[]): WeekSess<E>[] {
  return [...sessions]
    .sort((a, b) => a.order_index - b.order_index)
    .map((s) => ({ id: s.id, exercise_prescriptions: s.exercise_prescriptions.filter((e) => !e.added_by_client).sort((a, b) => a.order_index - b.order_index) }));
}

/**
 * The block of the client's saved plan that covers this week. Null when no
 * plan covers it, and before migration 0053 is run (the tables aren't there).
 */
export async function loadPlanPhase(sb: SupabaseClient, clientId: string, week: number): Promise<SavedPhase | null> {
  const { data, error } = await sb.from("phase_plans").select(PLAN_COLS).eq("client_id", clientId).eq("status", "active").order("updated_at", { ascending: false });
  if (error || !data) return null;
  for (const pl of data as unknown as PlanDb[]) {
    const ph = phaseAt(pl, week);
    if (ph) return ph;
  }
  return null;
}

/** Which week of its block a week is: 1 to 4. */
export const weekOfPhase = (phase: Pick<SavedPhase, "fromWeek">, week: number) => week - phase.fromWeek + 1;

/**
 * The phase label a planned week carries. Inside a block it is last week's.
 * On Week 1, the same type keeps the label as typed (so "Hypertrophy" runs on
 * into the next numbered block); a new type starts a new phase.
 */
export function planLabel(phase: SavedPhase, week: number, lastLabel: string | null): string | null {
  if (week !== phase.fromWeek) return lastLabel;
  return lastLabel && phaseTypeOf(lastLabel).toLowerCase() === phase.phaseType.trim().toLowerCase() ? lastLabel : phase.phaseType;
}

// ---------------------------------------------------------------------------
// One plan row, one week
// ---------------------------------------------------------------------------

export type Planned = {
  sets: number | null; reps: string | null; weight: string | null; rest: string | null;
  /** % of est. 1RM, when the row has a load figure */
  pct: number | null;
  /** the plan has no load for this week: it follows last week's logs */
  byLogs?: boolean;
};
type Prescribed = { prescribed_sets: number | null; prescribed_reps: string | null; prescribed_weight: string | null; prescribed_rest: string | null };

/** What the plan has for a row in a week of the block (index 0 to 3). Blanks fall back to what was prescribed. */
export function planned(row: PlanRow, index: number, fallback?: Prescribed | null): Planned {
  const w = row.weeks[Math.min(Math.max(index, 0), row.weeks.length - 1)];
  // After Week 1 a row that follows the logs has no load of its own: the load is last week's, moved by loadFromLogs
  const byLogs = index > 0 && followsLogs(row);
  const text = byLogs ? "" : weightText(row, w.weight ?? null).trim();
  return {
    sets: w.sets ?? fallback?.prescribed_sets ?? null,
    reps: (w.reps ?? "").trim() || fallback?.prescribed_reps || null,
    weight: text || fallback?.prescribed_weight || null,
    rest: (w.rest ?? "").trim() || fallback?.prescribed_rest || null,
    pct: !byLogs && w.weight != null ? w.pct ?? null : null,
    ...(byLogs ? { byLogs } : {}),
  };
}

const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase().replace(/\s+/g, " ");
/** A draft row's sets, reps, load and rest are the plan's. A value the plan leaves blank is not compared. */
export const followsPlan = (e: Prescribed, p: Planned) =>
  (p.sets == null || e.prescribed_sets === p.sets) && (p.reps == null || norm(e.prescribed_reps) === norm(p.reps)) && (p.weight == null || norm(e.prescribed_weight) === norm(p.weight)) && (p.rest == null || norm(e.prescribed_rest) === norm(p.rest));
const sameLoad = (e: Prescribed, p: Planned) => (e.prescribed_sets ?? null) === (p.sets ?? null) && norm(e.prescribed_reps) === norm(p.reps) && norm(e.prescribed_weight) === norm(p.weight);

/** "3 × 10 to 12 · 47.5 kg dumbbell in each hand (75%) · 60s" */
export function plannedText(p: Planned) {
  const dose = [p.sets != null ? String(p.sets) : null, p.reps].filter(Boolean).join(" × ");
  return [dose, p.weight ? `${p.weight}${p.pct != null ? ` (${p.pct}%)` : ""}` : p.byLogs ? "load from the logs" : null, p.rest].filter(Boolean).join(" · ");
}

// ---------------------------------------------------------------------------
// Which exercise follows which plan row
// ---------------------------------------------------------------------------

export type WeekEx = { id: string; exercise_name: string };
export type WeekSess<E extends WeekEx = WeekEx> = { id: string; exercise_prescriptions: E[] };
export type Followed = {
  row: PlanRow;
  /** the plan session the row is in */
  session: number;
  /** found by its name, or by its place in the session (the plan has another exercise there) */
  by: "name" | "place";
};
export type Pairing = {
  /** for each session of the week, the plan session it is (or -1) */
  sessions: number[];
  /** by exercise id */
  rows: Map<string, Followed>;
  /** plan rows no exercise of the week follows */
  unused: { session: number; row: PlanRow }[];
};

/**
 * Matches a week's exercises to the plan's rows. Sessions are matched by the
 * exercises they share (a skipped session moves to the front of the week, so
 * its number says nothing). Within a session an exercise follows the row with
 * its name; one that is left takes the row left in its place, if there is one
 * within a position of it.
 */
export function pairWithPlan(week: WeekSess[], plan: PlanSession[]): Pairing {
  const wk = week.map((s) => s.exercise_prescriptions.map((e) => exerciseKey(e.exercise_name)));
  const pk = plan.map((s) => s.rows.map((r) => exerciseKey(r.exercise)));

  const cand: { w: number; p: number; n: number }[] = [];
  wk.forEach((a, w) => pk.forEach((b, p) => {
    const n = a.filter((k) => b.includes(k)).length;
    if (n) cand.push({ w, p, n });
  }));
  cand.sort((a, b) => b.n - a.n || Math.abs(a.w - a.p) - Math.abs(b.w - b.p) || a.w - b.w);
  const sessions = week.map(() => -1);
  const taken = new Set<number>();
  for (const c of cand) {
    if (sessions[c.w] >= 0 || taken.has(c.p)) continue;
    sessions[c.w] = c.p;
    taken.add(c.p);
  }

  const rows = new Map<string, Followed>();
  const used = plan.map((s) => s.rows.map(() => false));
  const take = (p: number, k: string) => {
    const i = pk[p].findIndex((x, j) => x === k && !used[p][j]);
    if (i >= 0) used[p][i] = true;
    return i;
  };
  // The same name in its own session
  week.forEach((s, w) => {
    const p = sessions[w];
    if (p < 0) return;
    s.exercise_prescriptions.forEach((e, x) => {
      const i = take(p, wk[w][x]);
      if (i >= 0) rows.set(e.id, { row: plan[p].rows[i], session: p, by: "name" });
    });
  });
  // The same name in another session of the plan (the exercise was moved)
  week.forEach((s, w) => s.exercise_prescriptions.forEach((e, x) => {
    if (rows.has(e.id)) return;
    for (let p = 0; p < plan.length; p++) {
      const i = take(p, wk[w][x]);
      if (i >= 0) {
        rows.set(e.id, { row: plan[p].rows[i], session: p, by: "name" });
        return;
      }
    }
  }));
  // What is left: the row left in the same place of the session
  week.forEach((s, w) => {
    const p = sessions[w];
    if (p < 0) return;
    s.exercise_prescriptions.forEach((e, x) => {
      if (rows.has(e.id)) return;
      const i = plan[p].rows.findIndex((_, j) => !used[p][j] && Math.abs(j - x) <= 1);
      if (i < 0) return;
      used[p][i] = true;
      rows.set(e.id, { row: plan[p].rows[i], session: p, by: "place" });
    });
  });
  const unused = plan.flatMap((s, p) => s.rows.filter((_, i) => !used[p][i]).map((row) => ({ session: p, row })));
  return { sessions, rows, unused };
}

// ---------------------------------------------------------------------------
// The week's draft
// ---------------------------------------------------------------------------

export type SrcEx = WeekEx & Prescribed & { pattern: string | null; set_plan?: unknown[] | null };
export type SrcSess = WeekSess<SrcEx> & { label: string };

/** What the client did last week, for the notes on the draft. */
export type LastWeekFacts = {
  /** anything at all was logged */
  anyLogged: boolean;
  /** reps of each logged set of an exercise, in set order, by exercise id */
  logged: Map<string, (number | null)[]>;
  /** the last set's reps the week before, by exercise name (lower case) */
  before: Record<string, number | null | undefined>;
  /** exercises of a session skipped whole: the week's note says so once, so they get no note of their own */
  skipped?: Set<string>;
  /** the weight of each logged set, in set order, by exercise id: as its prescription is written (one dumbbell of a pair) and in that text's unit */
  loads?: Map<string, (number | null)[]>;
  /** the week before, a set of the exercise fell under the bottom of its rep range: by exercise name (lower case) */
  under?: Record<string, boolean | undefined>;
};

export type DraftRow = Prescribed & {
  /** last week's exercise this row carries on (its instructions, video and warm-ups come along), if any */
  from: string | null;
  exercise_name: string;
  pattern: string | null;
  /** follows a plan row; false is a copy of last week */
  planned: boolean;
  aim: Aim | null;
  /** nothing about the row changed, so last week's set-by-set targets still fit */
  keepSetPlan: boolean;
  /** the last set is a rep test: the block's last week, on a main lift being progressed */
  rep_test?: boolean;
  suggestion: string | null;
};
export type DraftSess = { /** last week's session it carries on */ from: string | null; rows: DraftRow[] };
export type PlanDraft = {
  /** 1 to 4 */
  week: number;
  /** built from the plan's own sessions (Week 1 of a block) */
  fromPlan: boolean;
  sessions: DraftSess[];
  /** for Chirag, on the draft */
  notes: string[];
};

const TIMED = /\d\s*(s|sec|secs|seconds|min|mins|minutes)\b/i;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** What differs between last week as it was approved and what the plan had for it. */
function leftPlan(src: Prescribed, was: Planned): string | null {
  if (norm(src.prescribed_weight) !== norm(was.weight) && src.prescribed_weight && was.weight) return `${src.prescribed_weight} where the plan had ${was.weight}`;
  if ((src.prescribed_sets ?? null) !== (was.sets ?? null) || norm(src.prescribed_reps) !== norm(was.reps))
    return `${[src.prescribed_sets, src.prescribed_reps].filter((x) => x != null && x !== "").join(" × ")} where the plan had ${[was.sets, was.reps].filter((x) => x != null && x !== "").join(" × ")}`;
  return null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The load most of last week's sets were done at, when it is not the one written but near it. Further off is a slip in logging, or another way of counting the load. */
function usedLoad(loads: (number | null)[] | undefined, written: number): number | null {
  const ws = (loads ?? []).filter((w): w is number => w != null && w > 0);
  if (!ws.length || written <= 0) return null;
  const n = new Map<number, number>();
  for (const w of ws) n.set(r2(w), (n.get(r2(w)) ?? 0) + 1);
  const [top, count] = Array.from(n).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  if (count * 2 <= ws.length || Math.abs(top - written) < 0.01) return null;
  return Math.abs(top / written - 1) <= 0.25 ? top : null;
}

/** What last week's logs make of a row's load. `steps` is rungs of the client's ladder: up, down, or 0 for the load staying. */
export type LoadCall = { weight: string | null; steps: number; note: string | null };

/**
 * The new week's load for a row that follows the logs: last week's, moved by
 * what the client did (the rule is at the top of this file). `nowReps` is the
 * plan's rep range for the new week. Bodyweight, band and timed work have no
 * figure to move, and work set out set by set is left for Chirag.
 */
export function loadFromLogs(row: PlanRow, src: SrcEx, nowReps: string | null, facts: LastWeekFacts): LoadCall {
  const text = src.prescribed_weight;
  const keep: LoadCall = { weight: text, steps: 0, note: null };
  const range = parseReps(src.prescribed_reps);
  const unit = unitIn(text) ?? row.unit;
  const { wording, written } = wordingOf(text, unit);
  if (written == null || !range || !wording.includes("{n}")) return keep;
  if (src.set_plan?.length) return { ...keep, note: "Set by set last week, so the load is left as it was: move it by hand." };
  const done = (facts.logged.get(src.id) ?? []).filter((r): r is number => r != null);
  if (!done.length) return { ...keep, note: facts.anyLogged && !facts.skipped?.has(src.id) ? "Not logged last week, so the load stays." : null };

  const used = usedLoad(facts.loads?.get(src.id), written);
  const from = used ?? written;
  // The ladder is in the unit the plan row is in; a weight written in another unit moves by that unit's usual step
  const rungs = unit === row.unit ? row : { ...row, ladder: [], step: unit === "kg" ? 2.5 : 5 };
  const write = (w: number) => wording.replace("{n}", String(r2(w)));
  const said = done.join(", ");
  const asked = src.prescribed_reps ?? "";
  const next = parseReps(nowReps);
  const lower = !!next && next.hi < range.hi;
  const allTop = done.length >= (src.prescribed_sets ?? 1) && done.every((r) => r >= range.hi);
  const under = done.some((r) => r < range.lo);
  const again = under && !!facts.under?.[src.exercise_name.trim().toLowerCase()];

  const steps = under ? (again && !lower ? -1 : 0) : (allTop ? 1 : 0) + (lower ? 1 : 0);
  let to = from;
  for (let i = 0; i < Math.abs(steps); i++) to = stepFrom(to, rungs, steps > 0 ? 1 : -1);
  const out: string[] = [];
  if (used != null) out.push(`Logged at ${write(used)} where ${text} was written: this week carries on from there.`);
  if (steps < 0) out.push(`Load down: a set fell under ${asked} two weeks running (${said} last week).`);
  else if (under) out.push(lower ? `A set fell under ${asked} last week (${said}), so the load stays while the reps come down to ${nowReps}.` : `A set fell under ${asked} last week (${said}), so the load stays. It comes down a step if that happens again.`);
  else if (allTop && lower) out.push(`Load up two steps: every set reached the top of ${asked} last week (${said}), and the reps come down to ${nowReps}.`);
  else if (allTop) out.push(`Load up: every set reached the top of ${asked} last week (${said}).`);
  else if (lower) out.push(`Load up a step: the reps come down to ${nowReps} this week.`);
  if (to !== from) {
    out.push(`${write(from)} to ${write(to)}.`);
    const whole = wholeLoad(from, row);
    const change = whole > 0 ? Math.round((wholeLoad(to, row) / whole - 1) * 100) : 0;
    if (change >= 10) out.push(`A big step (+${change}%): expect the reps to start at the bottom of the range.`);
  }
  return { weight: to === written ? text : write(to), steps, note: out.join(" ") || null };
}

/** The note on a row whose load follows the logs: what moved the load, and what else changed. */
function followNote(row: PlanRow, index: number, src: SrcEx, now: Planned, call: LoadCall): string | null {
  const out: string[] = [];
  const reshaped = (src.prescribed_sets ?? null) !== (now.sets ?? null) || norm(src.prescribed_reps) !== norm(now.reps);
  if (src.set_plan?.length && reshaped) out.push("Set by set last week: the plan's sets and reps replace those targets.");
  if (call.note) out.push(call.note);
  // last week's sets or reps were not the plan's (the load is not the plan's to compare)
  const was = planned(row, index - 1, src);
  const left = leftPlan({ ...src, prescribed_weight: was.weight }, was);
  if (left) out.push(`Last week left the plan (${left}). This week takes the plan's sets and reps again; the load carries on from last week's.`);
  return out.join(" ") || null;
}

function noteFor(row: PlanRow, index: number, src: SrcEx | null, now: Planned, facts: LastWeekFacts): string | null {
  if (!src) return null;
  const reps = facts.logged.get(src.id) ?? [];
  const done = reps.filter((r): r is number => r != null);
  const moves = !sameLoad(src, now);
  const setBySet = !!src.set_plan?.length;
  const out: string[] = [];
  if (setBySet && moves) out.push("Set by set last week: the plan's sets, reps and load replace those targets.");
  if (facts.anyLogged && !reps.length) {
    if (!facts.skipped?.has(src.id)) out.push(moves ? "Not logged last week. The plan moves on anyway: hold it if you'd rather." : "Not logged last week.");
  } else if (!setBySet && !TIMED.test(src.prescribed_reps ?? "")) {
    const low = firstNum(src.prescribed_reps), top = topOfRange(src.prescribed_reps);
    const last = reps.length ? reps[reps.length - 1] : null;
    const before = facts.before[src.exercise_name.trim().toLowerCase()];
    if (low != null && done.length && Math.max(...done) < low)
      out.push(`Missed reps last week (best set ${Math.max(...done)} against ${src.prescribed_reps}).${moves ? " The plan moves on anyway: hold or deload if you agree." : ""}`);
    else if (row.aim !== "maintain" && twoForTwo(src.prescribed_reps, [{ reps: last }, { reps: before ?? null }]))
      out.push(`Ahead of plan: last set ${last} and ${before} reps against a top of ${top} (2-for-2). The plan's step stays; raise the load if you agree.`);
  }
  const left = index > 0 ? leftPlan(src, planned(row, index - 1, src)) : null;
  if (left) out.push(`Last week left the plan (${left}). This week follows the plan again.`);
  return out.join(" ") || null;
}

/**
 * A week's sessions and exercises from the plan. `source` is last week, its
 * sessions in the order the new week will have them.
 */
/** The phases whose last week ends on a rep test: the ones built on a load that steps up. */
const TESTED = new Set(["muscular endurance", "hypertrophy", "strength"]);
export const REP_TEST_NOTE = "Rep test on the last set: this is the phase's last week, and the phase review and the next phase's loads read from its best set. Untick it to leave it out.";
/** A block's last week tests the main lifts it is progressing. */
export function repTestDue(phase: Pick<SavedPhase, "phaseType" | "toWeek">, weekNumber: number, row: Pick<PlanRow, "aim" | "pattern">, pattern: string | null | undefined, reps: string | null) {
  return weekNumber === phase.toWeek && TESTED.has(phaseTypeOf(phase.phaseType).toLowerCase()) && row.aim === "progress" && isMain(pattern ?? row.pattern) && !TIMED.test(reps ?? "") && topOfRange(reps) != null;
}

export function draftFromPlan(phase: SavedPhase, weekNumber: number, source: SrcSess[], facts: LastWeekFacts): PlanDraft {
  const index = Math.min(Math.max(weekNumber - phase.fromWeek, 0), 3);
  const fromPlan = index === 0;
  const pair = pairWithPlan(source, phase.sessions);
  const notes: string[] = [];
  const withTest = (note: string | null, test: boolean) => [note, test ? REP_TEST_NOTE : null].filter(Boolean).join(" ") || null;

  const followed = (row: PlanRow, src: SrcEx | null): DraftRow => {
    const column = planned(row, index, src);
    // After Week 1 a row that follows the logs takes last week's load, moved by what the client did
    const call = src && column.byLogs ? loadFromLogs(row, src, column.reps, facts) : null;
    const now = call ? { ...column, weight: call.weight } : column;
    const test = repTestDue(phase, weekNumber, row, src?.pattern, now.reps);
    return {
      from: src?.id ?? null,
      exercise_name: src?.exercise_name ?? row.exercise.trim(),
      pattern: src?.pattern ?? row.pattern ?? null,
      prescribed_sets: now.sets, prescribed_reps: now.reps, prescribed_weight: now.weight, prescribed_rest: now.rest,
      planned: true,
      aim: row.aim,
      keepSetPlan: !!src && sameLoad(src, now),
      rep_test: test,
      suggestion: withTest(call && src ? followNote(row, index, src, now, call) : noteFor(row, index, src, now, facts), test),
    };
  };

  let sessions: DraftSess[];
  if (fromPlan) {
    // Week 1: the plan's own sessions. An exercise also in last week carries its details over.
    const srcOf = new Map<PlanRow, SrcEx>();
    const sessOf = new Map<number, SrcSess>();
    source.forEach((s, w) => {
      if (pair.sessions[w] >= 0) sessOf.set(pair.sessions[w], s);
      for (const e of s.exercise_prescriptions) {
        const f = pair.rows.get(e.id);
        if (f?.by === "name") srcOf.set(f.row, e);
      }
    });
    sessions = phase.sessions
      .map((ps, p) => ({ from: sessOf.get(p)?.id ?? null, rows: ps.rows.map((row) => followed(row, srcOf.get(row) ?? null)) }))
      .filter((s) => s.rows.length > 0);
  } else {
    sessions = source.map((s) => ({
      from: s.id,
      rows: s.exercise_prescriptions.map((e): DraftRow => {
        const f = pair.rows.get(e.id);
        if (f?.by === "name") return followed(f.row, e);
        if (f) {
          // Another exercise in the plan row's place: its sets, reps and rest, last week's load
          const now = planned(f.row, index, e);
          const test = repTestDue(phase, weekNumber, f.row, e.pattern, now.reps);
          return {
            from: e.id, exercise_name: e.exercise_name, pattern: e.pattern,
            prescribed_sets: now.sets, prescribed_reps: now.reps, prescribed_weight: e.prescribed_weight, prescribed_rest: now.rest,
            planned: true, aim: f.row.aim,
            keepSetPlan: (e.prescribed_sets ?? null) === (now.sets ?? null) && norm(e.prescribed_reps) === norm(now.reps),
            rep_test: test,
            suggestion: withTest(`The plan has ${f.row.exercise.trim()} here. Kept ${e.exercise_name.trim()} with the plan's sets, reps and rest, and last week's load. Change the plan if the swap stays.`, test),
          };
        }
        return {
          from: e.id, exercise_name: e.exercise_name, pattern: e.pattern,
          prescribed_sets: e.prescribed_sets, prescribed_reps: e.prescribed_reps, prescribed_weight: e.prescribed_weight, prescribed_rest: e.prescribed_rest,
          planned: false, aim: null, keepSetPlan: true,
          suggestion: "Not in the phase plan: copied from last week.",
        };
      }),
    }));
    if (pair.unused.length) {
      const names = pair.unused.map((u) => u.row.exercise.trim());
      notes.push(`The phase plan also has ${list(names)}, not in last week's sessions, so not in this draft. Add ${names.length === 1 ? "it" : "them"} here, or take ${names.length === 1 ? "it" : "them"} out of the plan.`);
    }
  }
  return { week: index + 1, fromPlan, sessions, notes };
}

/** How many of a draft's exercises follow the plan, are maintained, or were copied. */
export function draftCounts(d: PlanDraft) {
  const rows = d.sessions.flatMap((s) => s.rows);
  return { planned: rows.filter((r) => r.planned).length, maintain: rows.filter((r) => r.aim === "maintain").length, copied: rows.filter((r) => !r.planned).length };
}

// ---------------------------------------------------------------------------
// Cardio
// ---------------------------------------------------------------------------

export type CardioRow = { mode: string | null; duration: string | null; intensity: string | null; order_index?: number | null };

/**
 * The plan's line for each cardio session of a week, by its place in `cardio`.
 * Plan lines were made from the week's cardio in order, so they are matched
 * by mode, in order.
 */
export function cardioFromPlan(phase: SavedPhase, weekNumber: number, cardio: CardioRow[]): Map<number, { duration: string | null; intensity: string | null; aim: Aim }> {
  const index = Math.min(Math.max(weekNumber - phase.fromWeek, 0), 3);
  const out = new Map<number, { duration: string | null; intensity: string | null; aim: Aim }>();
  const order = cardio.map((c, i) => ({ c, i })).sort((a, b) => (a.c.order_index ?? 0) - (b.c.order_index ?? 0));
  for (const line of phase.cardio) {
    const hit = order.find((x) => !out.has(x.i) && norm(x.c.mode) === norm(line.mode));
    const w = line.weeks[Math.min(index, line.weeks.length - 1)];
    if (!hit || !w) continue;
    out.set(hit.i, { duration: (w.duration ?? "").trim() || hit.c.duration, intensity: (w.intensity ?? "").trim() || hit.c.intensity, aim: line.aim });
  }
  return out;
}

// ---------------------------------------------------------------------------
// A draft set beside the plan (the week editor, the AI week review)
// ---------------------------------------------------------------------------

export type PlanLine = { planned: Planned; aim: Aim; /** the plan has another exercise in this place */ planExercise: string | null };
export type PlanView = {
  phaseType: string;
  /** 1 to 4 */
  week: number;
  fromWeek: number;
  toWeek: number;
  position: number;
  blocks: number;
  savedAt: string | null;
  /** by exercise id; an exercise not here is not in the plan */
  lines: Record<string, PlanLine>;
  /** plan rows no exercise of the week follows */
  missing: string[];
  mobility: PlanMobility;
};

/** A week's exercises beside the plan's column for that week. */
export function planView(phase: SavedPhase, weekNumber: number, sessions: WeekSess[]): PlanView {
  const index = Math.min(Math.max(weekNumber - phase.fromWeek, 0), 3);
  const pair = pairWithPlan(sessions, phase.sessions);
  const lines: Record<string, PlanLine> = {};
  pair.rows.forEach((f, id) => {
    lines[id] = { planned: planned(f.row, index), aim: f.row.aim, planExercise: f.by === "place" ? f.row.exercise.trim() : null };
  });
  return {
    phaseType: phase.phaseType, week: index + 1, fromWeek: phase.fromWeek, toWeek: phase.toWeek, position: phase.position, blocks: phase.blocks, savedAt: phase.savedAt,
    lines, missing: pair.unused.map((u) => u.row.exercise.trim()), mobility: phase.mobility,
  };
}

/** How far a week is from the plan: exercises whose sets, reps, load or rest differ, and those not in it. */
export function planGap(view: PlanView, sessions: WeekSess<WeekEx & Prescribed>[]) {
  const all = sessions.flatMap((s) => s.exercise_prescriptions);
  const changed = all.filter((e) => {
    const l = view.lines[e.id];
    if (!l) return false;
    // an exercise in another's place keeps its own load
    return l.planExercise ? !followsPlan({ ...e, prescribed_weight: l.planned.weight }, l.planned) : !followsPlan(e, l.planned);
  }).length;
  const outside = all.filter((e) => !view.lines[e.id]).length;
  const swapped = all.filter((e) => view.lines[e.id]?.planExercise).length;
  return { changed, outside, swapped, missing: view.missing.length, total: all.length };
}
