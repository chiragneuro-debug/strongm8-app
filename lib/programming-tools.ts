// The "Programming Tools" tab of the three template workbooks (the same table
// in each): what a training phase asks for at each level. Shown beside the
// next-phase plan, and used to mark cells that fall outside it. A cell outside
// the range is marked, never blocked.
//
// Changed 19 December 2026, with the templates (PHASE-REVIEW-PLAN.md): the
// sheet's Hypertrophy rest (30 s to 1.5 min) is now 1 to 3 min, and Strength
// reps (6 or fewer) are 8 or fewer, so the new templates' own figures are not
// marked. The rest of the table is the sheet's.
//
// Not in the sheet: Rehab and Maintenance, and a beginner column for Power.
// Those get no table and no check.

export type Level = "beginner" | "intermediate" | "advanced";
export const LEVELS: Level[] = ["beginner", "intermediate", "advanced"];
export const asLevel = (v: string | null | undefined): Level | null => (LEVELS.find((l) => l === (v ?? "").trim().toLowerCase()) ?? null);

/** null = no limit on that side */
export type Range = { min: number | null; max: number | null };
export type Tools = {
  phase: string;
  level: Level;
  /** as written in the sheet */
  duration: string;
  sets: string;
  reps: string;
  rest: string;
  load: string;
  relationship: string;
  check: { sets: Range; reps: Range; restSec: Range; pct: Range };
};

const r = (min: number | null, max: number | null): Range => ({ min, max });
type Col = { sets: [string, Range]; reps: [string, Range]; load: [string, Range] };
type Phase = { duration: string; rest: [string, Range]; relationship: string; levels: Partial<Record<Level, Col>> };

// Muscular Endurance gives one load figure per level, not a range: the check
// allows 5 points either side of it.
const TABLE: Record<string, Phase> = {
  "muscular endurance": {
    duration: "2-4 weeks",
    rest: ["30 seconds or less", r(null, 30)],
    relationship: "Moderate volume, low intensity",
    levels: {
      beginner: { sets: ["1-3", r(1, 3)], reps: ["10-15", r(10, 15)], load: ["65%", r(60, 70)] },
      intermediate: { sets: ["3 or more", r(3, null)], reps: ["10-15", r(10, 15)], load: ["70%", r(65, 75)] },
      advanced: { sets: ["3 or more", r(3, null)], reps: ["10-25", r(10, 25)], load: ["75%", r(70, 80)] },
    },
  },
  hypertrophy: {
    duration: "2-4 weeks",
    rest: ["1-3 min", r(60, 180)],
    relationship: "Moderate volume, moderate intensity",
    levels: {
      beginner: { sets: ["1-3", r(1, 3)], reps: ["8-12", r(8, 12)], load: ["67-80%", r(67, 80)] },
      intermediate: { sets: ["3 or more", r(3, null)], reps: ["6-12", r(6, 12)], load: ["67-85%", r(67, 85)] },
      advanced: { sets: ["3 or more", r(3, null)], reps: ["6-12", r(6, 12)], load: ["67-85%", r(67, 85)] },
    },
  },
  strength: {
    duration: "2-4 weeks",
    rest: ["2-5 min", r(120, 300)],
    relationship: "Low volume, high intensity",
    levels: {
      beginner: { sets: ["1-3", r(1, 3)], reps: ["8 or fewer", r(null, 8)], load: ["70% or more", r(70, null)] },
      intermediate: { sets: ["3 or more", r(3, null)], reps: ["8 or fewer", r(null, 8)], load: ["80% or more", r(80, null)] },
      advanced: { sets: ["3 or more", r(3, null)], reps: ["8 or fewer", r(null, 8)], load: ["85% or more", r(85, null)] },
    },
  },
  power: {
    duration: "2-4 weeks",
    rest: ["2-5 min", r(120, 300)],
    relationship: "Low volume, high intensity",
    levels: {
      intermediate: { sets: ["1-3", r(1, 3)], reps: ["3-6", r(3, 6)], load: ["30-60%", r(30, 60)] },
      advanced: { sets: ["3-6", r(3, 6)], reps: ["1-6", r(1, 6)], load: ["30-70%", r(30, 70)] },
    },
  },
};

/** "Hypertrophy", "hypetrophy (Week 1)", "Muscular endurance/Neurological Adaptation" → the table's key */
const phaseKey = (phase: string | null | undefined) => (phase ?? "").split("/")[0].replace(/\(.*?\)/g, "").trim().toLowerCase().replace(/\s+/g, " ");

export function toolsFor(phase: string | null | undefined, level: Level | null): Tools | null {
  const p = TABLE[phaseKey(phase)];
  const col = p && level ? p.levels[level] : null;
  if (!p || !col || !level) return null;
  return {
    phase: phaseKey(phase),
    level,
    duration: p.duration,
    sets: col.sets[0],
    reps: col.reps[0],
    rest: p.rest[0],
    load: col.load[0],
    relationship: p.relationship,
    check: { sets: col.sets[1], reps: col.reps[1], restSec: p.rest[1], pct: col.load[1] },
  };
}

/** "8-12", "10 to 12", "8" → the range; timed or open-ended work ("40s", "AMRAP") → null */
export function parseReps(text: string | null | undefined): { lo: number; hi: number } | null {
  const t = (text ?? "").trim();
  if (!t || /\d\s*(s|sec|secs|seconds|min|mins|minutes)\b/i.test(t) || /amrap|max/i.test(t)) return null;
  const m = /^(\d+)(?:\s*(?:-|–|to)\s*(\d+))?/.exec(t);
  if (!m) return null;
  const a = Number(m[1]), b = Number(m[2] ?? m[1]);
  return { lo: Math.min(a, b), hi: Math.max(a, b) };
}

/** "90s", "60 sec", "1.5 min", "2-3 min", "1:30" → seconds, low and high */
export function parseRest(text: string | null | undefined): { lo: number; hi: number } | null {
  const t = (text ?? "").trim().toLowerCase();
  if (!t) return null;
  const clock = /^(\d+):(\d{2})$/.exec(t);
  if (clock) {
    const s = Number(clock[1]) * 60 + Number(clock[2]);
    return { lo: s, hi: s };
  }
  const m = /(\d+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*(\d+(?:\.\d+)?))?\s*(s|sec|secs|seconds?|m|min|mins|minutes?)?\b/.exec(t);
  if (!m) return null;
  const a = Number(m[1]), b = Number(m[2] ?? m[1]);
  // No unit: small numbers are minutes ("2-3"), the rest are seconds ("90")
  const mins = m[3] ? /^m/.test(m[3]) : Math.max(a, b) <= 10;
  const k = mins ? 60 : 1;
  return { lo: Math.min(a, b) * k, hi: Math.max(a, b) * k };
}

const out = (lo: number, hi: number, range: Range) => (range.min != null && lo < range.min) || (range.max != null && hi > range.max);

/** Which parts of a week's cell fall outside the Programming Tools range. */
export function outside(tools: Tools | null, cell: { sets: number | null; reps: string; pct: number | null; rest: string }) {
  if (!tools) return { sets: false, reps: false, pct: false, rest: false };
  const reps = parseReps(cell.reps);
  const rest = parseRest(cell.rest);
  return {
    sets: cell.sets != null && out(cell.sets, cell.sets, tools.check.sets),
    reps: !!reps && out(reps.lo, reps.hi, tools.check.reps),
    pct: cell.pct != null && out(cell.pct, cell.pct, tools.check.pct),
    rest: !!rest && out(rest.lo, rest.hi, tools.check.restSec),
  };
}

/** A load % pulled back inside the range for the phase and level. */
export function clampPct(pct: number, tools: Tools | null) {
  if (!tools) return pct;
  const { min, max } = tools.check.pct;
  return Math.min(max ?? pct, Math.max(min ?? pct, pct));
}
