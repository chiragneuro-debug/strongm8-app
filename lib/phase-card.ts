// The client's "This phase" card (PHASE-REVIEW-PLAN.md, stage 5): the goals of
// the phase plan as the client sees them, and where each stands. Pure rules,
// shared by the coach's actions (which copy the goals out of the plan) and the
// client's profile (which reads them with the client's own logs).
//
//   - A goal is shown for a progressed exercise that has one: volume up by a %
//     (Hypertrophy), est. 1RM up by a % (Strength), or a goal in words (Rehab).
//   - Volume stands at the latest logged week of this phase against the last
//     logged week of the phase before (the figure the plan grid checks against).
//   - Est. 1RM stands at the best of this phase so far against the base the
//     plan's loads were worked from.

import { epley, exerciseKey, toUnit, type ProgressData, type Unit } from "@/lib/progress-calc";
import { baseOf, goalKind, type LoadBase, type PlanSession } from "@/lib/phase-plan";

export type PhaseGoal = {
  exercise: string;
  /** which session of the week the row is in (0 = the first) */
  session: number;
  kind: "volume" | "e1rm" | "note";
  /** % up by Week 4 */
  goal: number | null;
  /** the goal in words (Rehab) */
  note?: string;
  /** what it is measured against: last phase's volume, or the est. 1RM base */
  ref: number | null;
  refWeek?: number | null;
  unit: Unit;
};
export type PhaseNote = { from_week: number; note: string | null; goals: PhaseGoal[] };

/** The goals of one 4-week block of a plan, as the client's card keeps them. */
export function goalsOf(phaseType: string, sessions: PlanSession[], loadBase: LoadBase): PhaseGoal[] {
  const kind = goalKind(phaseType);
  if (!kind) return [];
  return sessions.flatMap((s, si) =>
    s.rows.flatMap((r): PhaseGoal[] => {
      if (r.aim !== "progress" || !r.exercise.trim()) return [];
      if (kind === "note") return r.goalNote.trim() ? [{ exercise: r.exercise.trim(), session: si, kind, goal: null, note: r.goalNote.trim(), ref: null, unit: r.unit }] : [];
      if (r.goal == null) return [];
      return [{ exercise: r.exercise.trim(), session: si, kind, goal: r.goal, ref: kind === "volume" ? r.refVolume : baseOf(r, loadBase), refWeek: kind === "volume" ? r.refWeek : null, unit: r.unit }];
    })
  );
}

export type Standing = { goal: PhaseGoal; /** % against the reference so far; null when nothing is logged yet or there is nothing to compare with */ at: number | null; week: number | null };

/** Where each goal stands, from the client's logs in the phase's weeks (fromWeek to fromWeek + 3). */
export function standings(goals: PhaseGoal[], d: Pick<ProgressData, "weeks" | "sets">, fromWeek: number): Standing[] {
  const weeks = d.weeks.filter((w) => w.week_number >= fromWeek && w.week_number <= fromWeek + 3).sort((a, b) => b.week_number - a.week_number);
  const setsBy = new Map<string, ProgressData["sets"]>();
  for (const s of d.sets) setsBy.set(s.exercise_prescription_id, [...(setsBy.get(s.exercise_prescription_id) ?? []), s]);
  return goals.map((g): Standing => {
    if (g.kind === "note" || !g.ref) return { goal: g, at: null, week: null };
    const k = exerciseKey(g.exercise);
    if (g.kind === "volume") {
      // the latest week with this exercise logged, in its own session
      for (const w of weeks) {
        const sess = [...w.sessions].sort((a, b) => a.order_index - b.order_index)[g.session];
        const sets = (sess?.exercise_prescriptions ?? []).filter((x) => exerciseKey(x.exercise_name) === k).flatMap((x) => setsBy.get(x.id) ?? []);
        if (!sets.length) continue;
        const vol = sets.reduce((t, s) => t + (s.duration_seconds ?? s.reps_logged ?? 0) * (s.weight_logged ? toUnit(Number(s.weight_logged), s.weight_unit, g.unit) : 1), 0);
        return { goal: g, at: Math.round((vol / g.ref - 1) * 100), week: w.week_number };
      }
      return { goal: g, at: null, week: null };
    }
    let best: number | null = null, week: number | null = null;
    for (const w of weeks)
      for (const s of w.sessions)
        for (const x of s.exercise_prescriptions) {
          if (exerciseKey(x.exercise_name) !== k) continue;
          for (const set of setsBy.get(x.id) ?? []) {
            if (!set.weight_logged || !set.reps_logged || set.reps_logged < 1 || set.reps_logged > 12) continue;
            const est = epley(toUnit(Number(set.weight_logged), set.weight_unit, g.unit), set.reps_logged);
            if (best == null || est > best) { best = est; week = w.week_number; }
          }
        }
    return { goal: g, at: best == null ? null : Math.round((best / g.ref - 1) * 100), week };
  });
}

const signed = (n: number) => `${n > 0 ? "+" : ""}${n}%`;
/** "volume +10%, at +6%" */
export function standingText(s: Standing): string {
  const g = s.goal;
  if (g.kind === "note") return g.note ?? "";
  const what = g.kind === "volume" ? "volume" : "est. 1RM";
  const goal = `${what} ${signed(g.goal ?? 0)}`;
  if (s.at == null) return `${goal}, nothing logged yet`;
  return `${goal}, at ${signed(s.at)}${g.goal != null && s.at >= g.goal ? " (reached)" : ""}`;
}

/** The phase a client is in: the newest note or goals whose first week is live. */
export function currentPhaseNote(notes: PhaseNote[], liveWeeks: number[]): PhaseNote | null {
  const live = new Set(liveWeeks);
  return [...notes].sort((a, b) => b.from_week - a.from_week).find((n) => live.has(n.from_week)) ?? null;
}
