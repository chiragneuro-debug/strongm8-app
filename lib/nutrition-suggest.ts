// Suggested nutrition targets from body composition and the nutrition phase
// (Chirag's method, 2026-12-16). A starting point: he edits before saving.
//   Energy: Katch-McArdle BMR from DEXA lean mass (Mifflin-St Jeor without it)
//           × activity factor (training days, nudged up for an active job)
//           Deficit −20% / Maintenance / Surplus +10%, as a ±5% range
//   Protein 1.6–2.2 g/kg of target weight (current weight when there's no target)
//   Fat 25–35% of kcal, never under 0.6 g/kg
//   Fibre 14 g per 1000 kcal (min) to 20 g per 1000 kcal (max)
//   Carbs: what's left after mid-range protein and fat

export type NutritionPhase = "Calorie Deficit" | "Maintenance" | "Calorie Surplus";
export const NUTRITION_PHASES: NutritionPhase[] = ["Calorie Deficit", "Maintenance", "Calorie Surplus"];
const PHASE_FACTOR: Record<NutritionPhase, number> = { "Calorie Deficit": 0.8, Maintenance: 1, "Calorie Surplus": 1.1 };

export type NutritionInput = {
  sex: "male" | "female" | null;
  age: number | null;
  heightCm: number | null;
  weightKg: number | null;
  leanKg: number | null;
  targetKg: number | null;
  trainingDays: number | null;
  activeJob: boolean;
  phase: NutritionPhase;
  /** Coach override of the activity factor */
  factor?: number | null;
};

export type Range = { min: number; max: number };
export type NutritionSuggestion = {
  bmr: number;
  bmrMethod: string;
  factor: number;
  factorWhy: string;
  tdee: number;
  calories: Range;
  protein: Range;
  fat: Range;
  carbs: Range;
  fiber: Range;
  proteinBasis: string;
};

/** Activity factor from training days a week, +0.1 for a job on their feet. */
export function activityFactor(days: number | null, activeJob: boolean) {
  const d = days ?? 3;
  const base = d <= 1 ? 1.2 : d <= 3 ? 1.375 : d <= 5 ? 1.55 : 1.725;
  return { factor: Math.round((base + (activeJob ? 0.1 : 0)) * 1000) / 1000, why: `${days ?? "3 (assumed)"} training days a week${activeJob ? ", active job" : ""}` };
}

/** Does their work description sound like a job on their feet? */
export const soundsActive = (work: string | null | undefined) => /\b(standing|on my feet|on (my|the) feet|walk(ing)? a lot|field|site|labour|labor|manual|construction|farm|delivery|nurse|waiter|retail|warehouse|trainer|coach|teacher|police|army|surgeon)\b/i.test(work ?? "");

const r5 = (n: number) => Math.round(n / 5) * 5;
const r50 = (n: number) => Math.round(n / 50) * 50;

export function suggestNutrition(i: NutritionInput): NutritionSuggestion | null {
  const w = i.weightKg;
  if (!w) return null;
  let bmr: number, bmrMethod: string;
  if (i.leanKg) {
    bmr = 370 + 21.6 * i.leanKg;
    bmrMethod = `Katch-McArdle from lean mass ${i.leanKg} kg`;
  } else if (i.heightCm && i.age !== null && i.sex) {
    bmr = 10 * w + 6.25 * i.heightCm - 5 * i.age + (i.sex === "male" ? 5 : -161);
    bmrMethod = "Mifflin-St Jeor (no DEXA lean mass)";
  } else return null;
  const auto = activityFactor(i.trainingDays, i.activeJob);
  const factor = i.factor ?? auto.factor;
  const tdee = bmr * factor;
  const kcal = tdee * PHASE_FACTOR[i.phase];
  const calories = { min: r50(kcal * 0.95), max: r50(kcal * 1.05) };
  const pKg = i.targetKg ?? w;
  const protein = { min: r5(1.6 * pKg), max: r5(2.2 * pKg) };
  const fatFloor = 0.6 * w;
  const fat = { min: r5(Math.max((0.25 * calories.min) / 9, fatFloor)), max: r5(Math.max((0.35 * calories.max) / 9, fatFloor)) };
  // Carbs: the energy left after mid-range protein and fat, at each end of the energy range
  const pMid = (protein.min + protein.max) / 2, fMid = (fat.min + fat.max) / 2;
  const carbs = { min: Math.max(0, r5((calories.min - pMid * 4 - fMid * 9) / 4)), max: Math.max(0, r5((calories.max - pMid * 4 - fMid * 9) / 4)) };
  const fiber = { min: r5((14 * calories.min) / 1000), max: r5((20 * calories.max) / 1000) };
  return {
    bmr: Math.round(bmr), bmrMethod, factor, factorWhy: i.factor ? "set by you" : auto.why, tdee: Math.round(tdee),
    calories, protein, fat, carbs, fiber,
    proteinBasis: i.targetKg ? `target weight ${i.targetKg} kg` : `current weight ${w} kg (no target weight set)`,
  };
}

/** How an average intake sits against a range. */
export function gap(avg: number | null, r: Range): { text: string; tone: "good" | "ok" | "low" } | null {
  if (avg === null) return null;
  if (avg < r.min) return { text: `${Math.round(r.min - avg)} under`, tone: avg < r.min * 0.85 ? "low" : "ok" };
  if (avg > r.max) return { text: `${Math.round(avg - r.max)} over`, tone: avg > r.max * 1.15 ? "low" : "ok" };
  return { text: "in range", tone: "good" };
}

/**
 * Calories implied by the macro targets (4 kcal/g protein and carbs, 9 kcal/g
 * fat), checked against the calorie target. Compares midpoints (a missing max
 * counts as the min) and allows 5% for rounding. Returns null when the
 * targets can't be compared (calories, protein, carbs or fat left blank),
 * otherwise the macro calories and, if they're too far off, a message.
 */
export type MaybeRange = { min: number | null; max: number | null };
export function macroCalorieCheck(t: { calories: MaybeRange; protein: MaybeRange; carbs: MaybeRange; fat: MaybeRange }) {
  const mid = (r: MaybeRange) => {
    const lo = r.min ?? r.max, hi = r.max ?? r.min;
    return lo == null || hi == null ? null : (lo + hi) / 2;
  };
  const end = (r: MaybeRange, which: "min" | "max") => r[which] ?? r[which === "min" ? "max" : "min"];
  const kcal = mid(t.calories), p = mid(t.protein), c = mid(t.carbs), f = mid(t.fat);
  if (kcal == null || p == null || c == null || f == null) return null;
  const fromMacros = (w: "min" | "max") => Math.round(4 * end(t.protein, w)! + 4 * end(t.carbs, w)! + 9 * end(t.fat, w)!);
  const macroMin = fromMacros("min"), macroMax = fromMacros("max");
  const diff = 4 * p + 4 * c + 9 * f - kcal;
  const ok = Math.abs(diff) <= 0.05 * kcal;
  const shown = macroMin === macroMax ? `${macroMin}` : `${macroMin}–${macroMax}`;
  return {
    macroMin, macroMax, ok,
    message: ok ? null : `Protein, carbs and fat add up to ${shown} kcal, ${Math.abs(Math.round(diff))} kcal ${diff > 0 ? "over" : "under"} the calorie target. Change the macros or the calories so they match.`,
  };
}
