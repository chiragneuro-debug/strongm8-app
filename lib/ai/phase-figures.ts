import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { fillBlankWeights } from "@/lib/blank-weight";
import { countedSets } from "@/lib/logged-weight";
import { analysisLines, phaseAnalysis } from "@/lib/phase-analysis";
import type { ProgressData, PSet, PWeek, PWeight, Unit } from "@/lib/progress-calc";
import { loadWeeks } from "./context";

// The phase review's Training figures (lib/phase-analysis.ts) as text for the
// AI, so its draft reads the phase the way the review page shows it: each week
// against its own prescription, never Week 1 against Week 4.

async function paged<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) {
  const out: T[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

/** Null when there is nothing to say, or the figures couldn't be loaded: the draft goes ahead without them. */
export async function phaseFiguresText(admin: Admin, clientId: string, phase: { title: string; fromWeek: number; toWeek: number }): Promise<string | null> {
  try {
    const live = (await loadWeeks(admin, clientId)).filter((w) => w.status === "live" && w.start_date);
    if (!live.length) return null;
    const [{ data: client }, { data: marked }, sets, weights] = await Promise.all([
      admin.from("clients").select("weight_unit").eq("id", clientId).single(),
      // when the client marked a week finished: such a week counts as finished before its 7 days are up
      admin.from("weeks").select("id, client_completed_at").in("id", live.map((w) => w.id)),
      paged<PSet>((a, b) => admin.from("logged_sets").select("exercise_prescription_id, set_number, reps_logged, weight_logged, weight_unit, duration_seconds, session_date").eq("client_id", clientId).order("id").range(a, b)),
      paged<PWeight>((a, b) => admin.from("weight_logs").select("log_date, weight, unit").eq("client_id", clientId).order("log_date").range(a, b)),
    ]);
    const unit: Unit = client?.weight_unit === "lb" ? "lb" : "kg";
    const doneAt = new Map(((marked ?? []) as { id: string; client_completed_at: string | null }[]).map((w) => [w.id, w.client_completed_at]));
    const weeks = live.map((w) => ({ ...w, client_completed_at: doneAt.get(w.id) ?? null, cardio_prescriptions: [], schedule_days: [] })) as unknown as PWeek[];
    const prescribed = new Map(weeks.flatMap((w) => w.sessions.flatMap((s) => s.exercise_prescriptions.map((e) => [e.id, e.prescribed_weight ?? null] as const))));
    const data = { unit, targetWeight: null, weeks, sets: countedSets(fillBlankWeights(sets, prescribed, unit), weeks, weights), weights, nutrition: [], targets: [], feedback: [], cardioLogs: [], mobilityLogs: [] } as ProgressData;
    const a = phaseAnalysis(data, phase, new Date().toISOString().slice(0, 10));
    if (!a?.rows.length) return null;
    return [
      `PHASE ANALYSIS: the app's own reading of ${phase.title} (weeks ${phase.fromWeek} to ${phase.toWeek}), the figures Chirag sees in the Training step of the review. Use these for the training step and the summary. Marks are per week against that week's own prescription: on plan, ahead, just short (every set done at the written load, a set or more under the rep range), behind (a set missing, a lighter load, or no set in the range), not done. Volume is against the plan done in full (every planned set at the top of its range). Est. 1RM is the phase's best against the best of the last phase of the same kind; within 3% is held.`,
      ...analysisLines(a, unit),
    ].join("\n");
  } catch {
    return null;
  }
}
