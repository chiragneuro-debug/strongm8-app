// What the client did in the last live week, shaped for the week editor:
// sets per exercise, cardio per mode, daily weight and food, and the weekly
// weight averages for the chart. Pure (no Supabase); the page loads the rows.

import type { FullWeek, WeekLogs } from "@/lib/coach";
import { fmtSet, fmtTarget, setTargets, variesBySet } from "@/lib/logging";
import { prescriptionLine } from "@/lib/program";
import { videoKey } from "@/lib/video";

export type LastExercise = {
  session: string;
  date: string | null;
  plan: string;
  /** "12 × 40kg @2", one per logged set */
  sets: string[];
  warmups: string[];
  notes: string[];
  /** The client ticked the session complete without logging these sets */
  skipped: boolean;
};

export type LastCardio = {
  day: number | null;
  mode: string;
  plan: string;
  done: { date: string; text: string }[];
};

export type FoodDay = {
  date: string;
  weight: number | null;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber: number | null;
};

export type LastWeek = {
  weekNumber: number;
  dates: string[];
  sessions: { label: string; logged: number; total: number; complete: boolean }[];
  /** keyed by videoKey(exercise name) */
  exercises: Record<string, LastExercise[]>;
  /** keyed by videoKey(mode) */
  cardio: Record<string, LastCardio[]>;
  cardioList: LastCardio[];
  unplannedCardio: { date: string; mode: string; text: string }[];
  food: FoodDay[];
  targets: { calories_min: number | null; calories_max: number | null; protein_g: number | null; carbs_g: number | null; fat_min: number | null; fat_max: number | null; fiber_g: number | null } | null;
  /** Average weight per live week, oldest first */
  weightWeeks: { week: number; avg: number | null; n: number }[];
  unit: string;
};

const cardioText = (l: WeekLogs["cardio"][number]) =>
  [l.duration_minutes != null && `${l.duration_minutes} min`, l.distance_km != null && `${l.distance_km} km`, l.avg_heart_rate != null && `${l.avg_heart_rate} bpm`, l.notes]
    .filter(Boolean)
    .join(" · ") || "Logged";

export function buildLastWeek(
  week: FullWeek,
  logs: WeekLogs,
  targets: LastWeek["targets"],
  weightWeeks: LastWeek["weightWeeks"],
  unit: string
): LastWeek {
  const exercises: Record<string, LastExercise[]> = {};
  const sessions: LastWeek["sessions"] = [];
  for (const s of week.sessions) {
    const complete = logs.markedComplete.includes(s.id);
    let logged = 0, total = 0;
    for (const e of s.exercise_prescriptions) {
      const sets = logs.sets.filter((x) => x.exercise_prescription_id === e.id).sort((a, b) => a.set_number - b.set_number);
      const warm = (logs.warmups ?? []).filter((x) => x.exercise_prescription_id === e.id).sort((a, b) => a.set_number - b.set_number);
      if (!e.added_by_client) {
        logged += sets.length;
        total += e.prescribed_sets ?? 1;
      }
      if (!e.exercise_name) continue;
      (exercises[videoKey(e.exercise_name)] ??= []).push({
        session: s.label,
        date: sets[0]?.session_date ?? null,
        plan: variesBySet(e) ? `Set by set: ${setTargets(e).map(fmtTarget).join(" · ")}` : prescriptionLine(e),
        sets: sets.map((x) => `${fmtSet(x)}${x.rir_logged != null ? ` @${x.rir_logged}` : ""}`),
        warmups: warm.map((x) => fmtSet(x)),
        notes: sets.filter((x) => x.notes).map((x) => `Set ${x.set_number}: ${x.notes}`),
        skipped: complete && sets.length === 0,
      });
    }
    sessions.push({ label: s.label, logged, total, complete });
  }

  const cardio: Record<string, LastCardio[]> = {};
  const cardioList = week.cardio.map((c) => {
    const item: LastCardio = {
      day: c.day_number,
      mode: c.mode,
      plan: [c.duration, c.intensity, c.work_rest && `work:rest ${c.work_rest}`].filter(Boolean).join(", "),
      done: logs.cardio.filter((l) => l.cardio_prescription_id === c.id).sort((a, b) => a.log_date.localeCompare(b.log_date)).map((l) => ({ date: l.log_date, text: cardioText(l) })),
    };
    if (c.mode) (cardio[videoKey(c.mode)] ??= []).push(item);
    return item;
  });

  const food = logs.dates.map((d) => {
    const w = logs.weights.find((x) => x.log_date === d);
    const n = logs.nutrition.find((x) => x.log_date === d);
    return { date: d, weight: w ? Number(w.weight) : null, calories: n?.calories ?? null, protein: n?.protein ?? null, carbs: n?.carbs ?? null, fat: n?.fat ?? null, fiber: n?.fiber ?? null };
  });

  return {
    weekNumber: week.week_number,
    dates: logs.dates,
    sessions,
    exercises,
    cardio,
    cardioList,
    unplannedCardio: logs.unplannedCardio.map((l) => ({ date: l.log_date, mode: l.mode ?? "Cardio", text: cardioText(l) })),
    food,
    targets,
    weightWeeks,
    unit,
  };
}

/** Average weight in each week's 7 days (weeks need a start date). */
export function weeklyWeights(weeks: { week_number: number; start_date: string | null }[], rows: { log_date: string; weight: number }[]) {
  return weeks
    .filter((w) => w.start_date)
    .map((w) => {
      const end = new Date(Date.parse(w.start_date + "T12:00:00Z") + 6 * 86400000).toISOString().slice(0, 10);
      const ws = rows.filter((r) => r.log_date >= w.start_date! && r.log_date <= end).map((r) => Number(r.weight));
      return { week: w.week_number, avg: ws.length ? Math.round((ws.reduce((a, b) => a + b, 0) / ws.length) * 10) / 10 : null, n: ws.length };
    });
}
