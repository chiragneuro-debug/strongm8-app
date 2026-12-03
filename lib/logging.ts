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

/** A warm-up set the client logged (kept out of volume and progress) */
export type LoggedWarmup = {
  exercise_prescription_id: string;
  set_number: number;
  reps_logged: number | null;
  duration_seconds: number | null;
  weight_logged: number | null;
  weight_unit: "kg" | "lb";
};

/** One planned set: reps (or "30s") and weight as the coach wrote them */
export type SetTarget = { reps: string | null; weight: string | null };

/** The working sets' targets: per set when the coach planned them set by set */
export function setTargets(ex: { prescribed_sets: number | null; prescribed_reps: string | null; prescribed_weight: string | null; set_plan?: SetTarget[] | null }): SetTarget[] {
  const n = ex.prescribed_sets ?? 1;
  return Array.from({ length: n }, (_, i) => {
    const p = ex.set_plan?.[i];
    return { reps: p?.reps || ex.prescribed_reps, weight: p?.weight || ex.prescribed_weight };
  });
}

/** True when the coach gave different targets for different sets */
export function variesBySet(ex: Parameters<typeof setTargets>[0]) {
  const t = setTargets(ex);
  return !!ex.set_plan?.length && t.some((x) => x.reps !== t[0].reps || x.weight !== t[0].weight);
}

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

// How a rep target reads: "10-12" → "10-12 reps", "35s" stays "35s",
// "10 each side" / "AMRAP" stay as written.
export function fmtReps(reps: string | null) {
  if (!reps) return "";
  const r = reps.trim();
  if (isTimed(r)) return r.replace(/\s*reps?$/i, "");
  return /^[\d\s\-–to]+$/i.test(r) ? `${r} reps` : r;
}

/** "1", "2"… or "A1", "A2" for exercises in a superset (same letter = back to back) */
export function exerciseLabels(exs: { superset?: string | null }[]) {
  let n = 0;
  const seen: Record<string, number> = {};
  return exs.map((e) => {
    if (!e.superset) return String(++n);
    seen[e.superset] = (seen[e.superset] ?? 0) + 1;
    if (seen[e.superset] === 1) n++;
    return `${e.superset}${seen[e.superset]}`;
  });
}

/** "10 × 20 kg" for one planned set */
export function fmtTarget(t: SetTarget) {
  const r = t.reps ? fmtReps(t.reps).replace(/ reps$/, "") : "–";
  return t.weight ? `${r} × ${t.weight}` : fmtReps(t.reps) || "–";
}
