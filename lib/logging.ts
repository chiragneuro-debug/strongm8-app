// Shared helpers for the logging screens (safe on server and client).

export type LoggedSet = {
  exercise_prescription_id: string;
  set_number: number;
  reps_logged: number | null;
  weight_logged: number | null;
  weight_unit: "kg" | "lb";
  duration_seconds: number | null;
  rir_logged: number | null;
  notes: string | null;
  session_date: string;
};

// "50s", "45 sec", "30s hold" → a timed exercise (log seconds, not reps)
export function isTimed(prescribedReps: string | null) {
  return !!prescribedReps && /^\s*\d+\s*(s|sec|secs|seconds)\b/i.test(prescribedReps);
}

// "30s" → 30, "90s" → 90, "2-3 min" → 120, "1.5 min" → 90
export function restSeconds(rest: string | null): number | null {
  if (!rest) return null;
  const m = rest.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  return /min/i.test(rest) ? Math.round(n * 60) : Math.round(n);
}

export function fmtSet(s: Pick<LoggedSet, "reps_logged" | "weight_logged" | "weight_unit" | "duration_seconds">) {
  const amount = s.duration_seconds != null ? `${s.duration_seconds}s` : s.reps_logged != null ? `${s.reps_logged}` : "–";
  return s.weight_logged != null ? `${amount} × ${s.weight_logged}${s.weight_unit}` : amount;
}

export function num(v: string): number | null {
  if (v.trim() === "") return null;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}
