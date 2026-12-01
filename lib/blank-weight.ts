// Blank weight = prescribed weight (Chirag, 2026-11-30): a set with reps logged
// but the weight left blank was done at that week's prescribed weight. Used
// for volume, estimated 1RM and the strength charts. Only a set with no reps
// (or seconds) counts as not done.

export type Unit = "kg" | "lb";

/** "16 kg dumbbells" → 16 kg; "35 lb" → 35 lb; "Bodyweight", "RPE 8", "70%" → null */
export function prescribedLoad(text: string | null | undefined, fallback: Unit): { weight: number; unit: Unit } | null {
  if (!text) return null;
  if (/%|rpe|rir|body ?weight|\bbw\b|band/i.test(text)) return null;
  const m = text.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const weight = Number(m[1]);
  if (!(weight > 0)) return null;
  const unit: Unit = /\b(lb|lbs|pound)/i.test(text) ? "lb" : /\bkg\b|kilo/i.test(text) ? "kg" : fallback;
  return { weight, unit };
}

type SetLike = { exercise_prescription_id: string; reps_logged: number | null; duration_seconds?: number | null; weight_logged: number | null; weight_unit: Unit };

/** Fills blank weights from the prescription. Sets that got one are marked weight_filled. */
export function fillBlankWeights<T extends SetLike>(sets: T[], prescribed: Map<string, string | null>, fallback: Unit): (T & { weight_filled?: boolean })[] {
  return sets.map((s) => {
    if (s.weight_logged != null || (s.reps_logged == null && s.duration_seconds == null)) return s;
    const load = prescribedLoad(prescribed.get(s.exercise_prescription_id), fallback);
    return load ? { ...s, weight_logged: load.weight, weight_unit: load.unit, weight_filled: true } : s;
  });
}
