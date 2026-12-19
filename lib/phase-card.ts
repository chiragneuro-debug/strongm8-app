// The client's "This phase" card (PHASE-REVIEW-PLAN.md, stage 5; changed 19
// December 2026): the main lifts the phase plan is progressing, and how each
// is doing. Pure rules, shared by the coach's actions (which copy the lifts
// out of the plan) and the client's profile (which reads them with the
// client's own logs).
//
//   - There are no typed % goals any more. A lift is read the way the phase
//     review reads it (lib/phase-analysis.ts): the best est. 1RM of this phase
//     against the last phase of the same kind, up or down by 3% or more, else
//     level.
//   - A phase starts light on purpose (sets stop two reps short, a set fewer
//     in Week 1), so early in it the est. 1RM reads low. A lift is called "up"
//     as soon as it is; it is only called level or down once the phase's last
//     week, the one that ends on a rep test, has been logged. Until then it is
//     "so far".
//   - Rehab rows keep a goal in words.

import { exerciseKey, type ProgressData, type Unit } from "@/lib/progress-calc";
import { goalInWords, isMain, type PlanSession } from "@/lib/phase-plan";
import { HELD_WITHIN, phaseAnalysis, spanAt } from "@/lib/phase-analysis";

export type PhaseGoal = {
  exercise: string;
  /** which session of the week the row is in (0 = the first) */
  session: number;
  kind: "lift" | "note";
  /** the goal in words (Rehab) */
  note?: string;
  unit: Unit;
};
export type PhaseNote = { from_week: number; note: string | null; goals: PhaseGoal[] };

/** What the client's card follows for one 4-week block of a plan: its progressed main lifts, or in Rehab the goals in words. */
export function goalsOf(phaseType: string, sessions: PlanSession[]): PhaseGoal[] {
  const words = goalInWords(phaseType);
  const seen = new Set<string>();
  return sessions.flatMap((s, si) =>
    s.rows.flatMap((r): PhaseGoal[] => {
      const name = r.exercise.trim();
      if (r.aim !== "progress" || !name) return [];
      if (words) return r.goalNote.trim() ? [{ exercise: name, session: si, kind: "note", note: r.goalNote.trim(), unit: r.unit }] : [];
      // a lift trained on two days is one line
      if (!isMain(r.pattern) || seen.has(exerciseKey(name))) return [];
      seen.add(exerciseKey(name));
      return [{ exercise: name, session: si, kind: "lift", unit: r.unit }];
    })
  );
}

export type Call = "up" | "level" | "down" | "so far" | "first" | "none";
export type Standing = {
  goal: PhaseGoal;
  call: Call;
  /** best est. 1RM of the phase so far, in the client's unit */
  e1rm: number | null;
  /** % on the earlier figure */
  change: number | null;
  /** what the earlier figure is from: "Hypertrophy VI", or "Week 29" when this phase's own first week stands in */
  against: string | null;
  unit: Unit;
};

/** How each lift stands, from the client's logs in the phase's weeks (fromWeek to fromWeek + 3). */
export function standings(goals: PhaseGoal[], d: ProgressData, fromWeek: number, today: string): Standing[] {
  const toWeek = fromWeek + 3;
  const lifts = goals.some((g) => g.kind === "lift");
  const a = lifts ? phaseAnalysis(d, { title: spanAt(d.weeks, fromWeek)?.title ?? "", fromWeek, toWeek }, today) : null;
  return goals.map((g): Standing => {
    const none: Standing = { goal: g, call: "none", e1rm: null, change: null, against: null, unit: d.unit };
    if (g.kind !== "lift") return none;
    // logged on two machines: the row with a figure
    const r = (a?.rows ?? []).filter((x) => exerciseKey(x.name) === exerciseKey(g.exercise)).sort((x, y) => Number(y.e1rm != null) - Number(x.e1rm != null))[0];
    if (!r || r.e1rm == null) return none;
    const base = { ...none, e1rm: r.e1rm };
    if (!r.before || r.change == null) return { ...base, call: "first" };
    const against = r.before.from.replace(/\s*\(W[^)]*\)\s*$/, "") || "your earlier weeks";
    const tested = r.cells.some((c) => c.week === toWeek && c.logged != null);
    const call: Call = r.change >= HELD_WITHIN ? "up" : !tested ? "so far" : r.change <= -HELD_WITHIN ? "down" : "level";
    return { ...base, call, change: r.change, against };
  });
}

/** "est. 1RM 82.5 kg, up 4% on Hypertrophy VI" */
export function standingText(s: Standing): string {
  if (s.goal.kind === "note") return s.goal.note ?? "";
  if (s.e1rm == null) return "nothing logged yet";
  const fig = `est. 1RM ${s.e1rm} ${s.unit}`;
  const pct = s.change != null ? Math.abs(Math.round(s.change)) : 0;
  if (s.call === "up") return `${fig}, up ${pct}% on ${s.against}`;
  if (s.call === "down") return `${fig}, down ${pct}% on ${s.against}`;
  if (s.call === "level") return `${fig}, level with ${s.against}`;
  if (s.call === "so far") return `${fig} so far`;
  return `${fig}, your first figure for this lift`;
}

/** "4 up, 3 level, 1 down, 2 still building" */
export function standingSummary(all: Standing[]): string | null {
  const lifts = all.filter((s) => s.goal.kind === "lift");
  if (!lifts.length) return null;
  const n = (c: Call) => lifts.filter((s) => s.call === c).length;
  const parts = [n("up") ? `${n("up")} up` : null, n("level") ? `${n("level")} level` : null, n("down") ? `${n("down")} down` : null, n("so far") ? `${n("so far")} still building` : null, n("first") ? `${n("first")} new` : null, n("none") ? `${n("none")} not logged yet` : null].filter(Boolean);
  return parts.join(", ");
}

/** The phase a client is in: the newest note or goals whose first week is live. */
export function currentPhaseNote(notes: PhaseNote[], liveWeeks: number[]): PhaseNote | null {
  const live = new Set(liveWeeks);
  return [...notes].sort((a, b) => b.from_week - a.from_week).find((n) => live.has(n.from_week)) ?? null;
}
