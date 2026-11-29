// Working sets per muscle group, using Chirag's fractional-set ratios.
// Planned sets from each week's prescription (a dosage metric, not logged
// performance), split across the muscles each exercise trains.

export const MUSCLES = [
  "Chest", "Anterior Deltoids", "Middle Deltoids", "Rear Deltoids", "Upper Back", "Lats", "Biceps", "Triceps",
  "Quads", "Glutes", "Hamstrings", "Calves", "Anterior Core", "Lateral Core", "Posterior Core",
] as const;
export type Muscle = (typeof MUSCLES)[number];
type Split = Partial<Record<Muscle, number>>;

// Isolation exercises: 100% to one muscle, matched by name
const ISOLATION: [RegExp, Muscle][] = [
  [/leg curl|hamstring curl|nordic/i, "Hamstrings"], // before plain "curl"
  [/curl/i, "Biceps"],
  [/tricep|pushdown|skull|dip/i, "Triceps"],
  [/lateral raise|side raise|upright row/i, "Middle Deltoids"],
  [/reverse fly|rear delt|face pull/i, "Rear Deltoids"],
  [/front raise/i, "Anterior Deltoids"],
  [/calf|calves/i, "Calves"],
  [/leg extension/i, "Quads"],
  [/abduct|kickback|glute/i, "Glutes"],
  [/adduct/i, "Quads"],
  [/pec deck|fly|crossover/i, "Chest"],
  [/shrug/i, "Upper Back"],
];

const BY_PATTERN: Record<string, Split> = {
  Squat: { Quads: 0.6, Glutes: 0.4 },
  Lunge: { Quads: 0.6, Glutes: 0.4 },
  Hinge: { Glutes: 0.6, Hamstrings: 0.4 },
  Push: { Chest: 0.6, "Anterior Deltoids": 0.25, Triceps: 0.15 },
  Press: { "Anterior Deltoids": 0.5, "Middle Deltoids": 0.25, Triceps: 0.25 },
  "Vertical Pull": { Lats: 0.6, Biceps: 0.25, "Upper Back": 0.15 },
  "Horizontal Pull": { "Upper Back": 0.5, Lats: 0.25, "Rear Deltoids": 0.15, Biceps: 0.1 },
  "Anterior Core": { "Anterior Core": 1 },
  "Lateral Core": { "Lateral Core": 1 },
  Rotation: { "Lateral Core": 1 },
  "Posterior Core": { "Posterior Core": 1 },
};

// How an exercise's sets are split. Returns null for things not counted (mobility).
export function muscleSplit(pattern: string | null, name: string): Split | null {
  const p = (pattern ?? "").trim();
  if (/mobility|cardio|plyometric|rehab/i.test(p)) return null;
  // Name-based isolation wins for accessories and unknown patterns
  if (!BY_PATTERN[p] || p === "Accessory") {
    for (const [rx, m] of ISOLATION) if (rx.test(name)) return { [m]: 1 };
  }
  if (BY_PATTERN[p]) return BY_PATTERN[p];
  // Unknown pattern: guess from the name
  if (/squat|leg press|lunge|step up/i.test(name)) return BY_PATTERN.Squat;
  if (/deadlift|rdl|hip thrust|bridge|good morning/i.test(name)) return BY_PATTERN.Hinge;
  if (/bench|chest press|push.?up/i.test(name)) return BY_PATTERN.Push;
  if (/press/i.test(name)) return BY_PATTERN.Press;
  if (/pulldown|chin|pull.?up/i.test(name)) return BY_PATTERN["Vertical Pull"];
  if (/row/i.test(name)) return BY_PATTERN["Horizontal Pull"];
  return null;
}

export type WeekSets = { week_number: number; exercises: { pattern: string | null; exercise_name: string; prescribed_sets: number | null }[] };

export function workingSetsTable(weeks: WeekSets[]) {
  const rows: Record<string, Record<number, number>> = {};
  const uncounted: Record<number, string[]> = {};
  for (const m of MUSCLES) rows[m] = {};
  rows.TOTAL = {};
  for (const w of weeks) {
    for (const ex of w.exercises) {
      const sets = ex.prescribed_sets ?? 0;
      const split = muscleSplit(ex.pattern, ex.exercise_name);
      if (!split) {
        if (sets && !/mobility/i.test(ex.pattern ?? "")) (uncounted[w.week_number] ??= []).push(ex.exercise_name);
        continue;
      }
      for (const [m, share] of Object.entries(split)) rows[m][w.week_number] = (rows[m][w.week_number] ?? 0) + sets * (share ?? 0);
      rows.TOTAL[w.week_number] = (rows.TOTAL[w.week_number] ?? 0) + sets;
    }
  }
  return { rows, uncounted };
}
