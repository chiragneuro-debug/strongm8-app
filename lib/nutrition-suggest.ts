// Suggested nutrition targets from body composition and the nutrition phase
// (Chirag's method, 2026-12-16). A starting point: he edits before saving.
// Rules updated 2026-12-19:
//   Energy: Katch-McArdle BMR from DEXA lean mass (Mifflin-St Jeor without it)
//           × activity factor: 1.5–1.6 for most (training days), 1.7 when they
//           already do endurance training, +0.1 for a job on their feet
//           Deficit −20% / Maintenance / Surplus +10%, as a ±5% range
//   Protein, deficit: 2.3–3.1 g/kg DEXA lean mass (Helms 2014, ISSN 2017;
//           lower half, 2.3–2.7, when body fat is high: men ≥25%, women ≥32%);
//           without DEXA 2.0–2.2 g/kg of target weight (current weight when no target).
//           Maintenance and surplus: 1.6–2.2 g/kg of target/current weight.
//           Built up from what they eat now by 10–20 g a week.
//   Fat: from the larger of 0.5 g/kg and 20% of kcal to the smaller of
//        1 g/kg and 35% of kcal (AND/ACSM 2016 20–35%)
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
  /** DEXA body fat % (picks the lower half of the lean-mass protein range when high) */
  bodyFat?: number | null;
  targetKg: number | null;
  trainingDays: number | null;
  activeJob: boolean;
  /** Already doing endurance training (running, cycling, swimming...) */
  endurance?: boolean;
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
  proteinWhy: string;
  fatWhy: string;
};

/** Activity factor: 1.5 up to 3 training days, 1.6 from 4, 1.7 with endurance training; +0.1 for a job on their feet. */
export function activityFactor(days: number | null, activeJob: boolean, endurance = false) {
  const d = days ?? 3;
  const base = endurance ? 1.7 : d <= 3 ? 1.5 : 1.6;
  const why = [`${days ?? "3 (assumed)"} training days a week`, endurance && "endurance training", activeJob && "active job"].filter(Boolean).join(", ");
  return { factor: Math.round((base + (activeJob ? 0.1 : 0)) * 1000) / 1000, why };
}

/** Do their answers mention endurance training they already do? */
export const soundsEndurance = (text: string | null | undefined) => /\b(marathons?|half[- ]?marathons?|running|runner|runs?\b.{0,15}(\d|once|twice)|\d+ ?k (run|race)|jog\w*|cycling|cyclist|triathl\w*|ironman|swimming|endurance)/i.test(text ?? "");

/** High body fat for the lean-mass protein range: ACE "obese" cut-offs */
const highFat = (bf: number | null | undefined, sex: "male" | "female" | null) => bf != null && bf >= (sex === "female" ? 32 : 25);

/** Weeks to get from what they eat to the target at 10–20 g a week */
export function proteinBuildUp(eats: number | null, target: number) {
  if (eats === null || eats >= target) return null;
  const gap = target - eats;
  return { gap: Math.round(gap), fast: Math.ceil(gap / 20), slow: Math.ceil(gap / 10), firstWeek: r5(eats + 15) };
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
  const auto = activityFactor(i.trainingDays, i.activeJob, i.endurance);
  const factor = i.factor ?? auto.factor;
  const tdee = bmr * factor;
  const kcal = tdee * PHASE_FACTOR[i.phase];
  const calories = { min: r50(kcal * 0.95), max: r50(kcal * 1.05) };
  // Protein: lean mass in a deficit when there's a DEXA, else target (or current) weight
  const pKg = i.targetKg ?? w;
  const weightBasis = i.targetKg ? `target weight ${i.targetKg} kg` : `current weight ${w} kg (no target weight set)`;
  const onLean = i.phase === "Calorie Deficit" && !!i.leanKg;
  const perKg = onLean ? { min: 2.3, max: highFat(i.bodyFat, i.sex) ? 2.7 : 3.1 } : i.phase === "Calorie Deficit" ? { min: 2, max: 2.2 } : { min: 1.6, max: 2.2 };
  const basisKg = onLean ? i.leanKg! : pKg;
  // Rounded to 5 g without dropping under the g/kg minimum
  const protein = { min: Math.ceil((perKg.min * basisKg) / 5) * 5, max: r5(perKg.max * basisKg) };
  const proteinWhy = `Protein ${perKg.min.toFixed(1)}–${perKg.max.toFixed(1)} g/kg of ${onLean ? `lean mass ${i.leanKg} kg${perKg.max === 2.7 ? ` (lower half: body fat ${i.bodyFat}%)` : ""}` : weightBasis}`;
  // Fat: at least 0.5 g/kg and 20% of kcal, at most 1 g/kg and 35% of kcal
  const fatMin = Math.ceil(Math.max(0.5 * w, (0.2 * calories.min) / 9) / 5) * 5;
  const fat = { min: fatMin, max: Math.max(fatMin, r5(Math.min(1 * w, (0.35 * calories.max) / 9))) };
  const fatWhy = `fat from the larger of 0.5 g/kg and 20% of kcal to the smaller of 1 g/kg and 35% of kcal`;
  // Carbs: the energy left after mid-range protein and fat, at each end of the energy range
  const pMid = (protein.min + protein.max) / 2, fMid = (fat.min + fat.max) / 2;
  const carbs = { min: Math.max(0, r5((calories.min - pMid * 4 - fMid * 9) / 4)), max: Math.max(0, r5((calories.max - pMid * 4 - fMid * 9) / 4)) };
  const fiber = { min: r5((14 * calories.min) / 1000), max: r5((20 * calories.max) / 1000) };
  return {
    bmr: Math.round(bmr), bmrMethod, factor, factorWhy: i.factor ? "set by you" : auto.why, tdee: Math.round(tdee),
    calories, protein, fat, carbs, fiber, proteinWhy, fatWhy,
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
