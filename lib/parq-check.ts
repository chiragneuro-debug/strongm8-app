// Server-side check that the health questionnaire (PAR-Q+) was really
// answered: the phone forms already require it, this stops an empty one
// getting through some other way. Keys match MAIN in parq-form.tsx.
export const PARQ_KEYS = ["heart_bp", "chest_pain", "dizziness", "chronic", "medication", "bone_joint"];

export function parqProblem(a: { main?: Record<string, { yes?: unknown }>; declaration?: boolean } | null | undefined): string | null {
  if (!a?.main || PARQ_KEYS.some((k) => typeof a.main?.[k]?.yes !== "boolean")) return "Please answer every health question (yes or no).";
  if (!a.declaration) return "Please tick the declaration at the end.";
  return null;
}
