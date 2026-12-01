import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { PCardioLog, PFeedback, PMobilityLog, PNutrition, PSet, PTarget, PWeek, PWeight, ProgressData, Unit } from "@/lib/progress-calc";
import { fillBlankWeights } from "@/lib/blank-weight";

// Loads everything the progress and profile screens need for one client,
// with the signed-in person's own access (a client only gets their own live
// weeks; the coach gets everything). Long tables are read in pages of 1,000.

async function paged<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown[] | null }>) {
  const out: T[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data } = await build(from, from + 999);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export type ClientMeta = {
  id: string;
  name: string;
  status: string;
  phase: string | null;
  nutrition_phase: string | null;
  current_week: number | null;
  weight_unit: Unit;
  timezone: string;
  date_of_birth: string | null;
  sex: string | null;
  target_weight: number | null;
  main_goal: string | null;
  start_date: string | null;
  paid_till: string | null;
  profession: string | null;
  location: string | null;
};

export type AssessmentRow = {
  id: string;
  number: number;
  data_entry_date: string | null;
  is_full_fitness: boolean;
  submitted_by: string | null;
  assessment_results: { section: string; test_name: string; value: string | null; value_numeric: number | null; unit: string | null; tested_on: string | null; notes: string | null; order_index: number }[];
};

export const loadProgress = cache(async (clientId: string) => {
  const sb = createClient();
  const [{ data: client }, { data: weeks }] = await Promise.all([
    sb
      .from("clients")
      .select("id, name, status, phase, nutrition_phase, current_week, weight_unit, timezone, date_of_birth, sex, target_weight, main_goal, start_date, paid_till, profession, location")
      .eq("id", clientId)
      .single(),
    sb
      .from("weeks")
      .select(
        "id, week_number, phase_label, start_date, client_note, status, programs!inner ( client_id, is_active ), sessions ( id, label, order_index, exercise_prescriptions ( id, pattern, exercise_name, order_index, prescribed_weight, added_by_client ) ), cardio_prescriptions ( id, mode, duration, order_index ), schedule_days ( day_number, mobility_set, session_id )"
      )
      .eq("programs.client_id", clientId)
      .eq("programs.is_active", true)
      .eq("status", "live")
      .order("week_number"),
  ]);

  const [sets, weights, nutrition, cardioLogs, feedback, mobilityLogs, targets, assessments, goals, blockTargets] = await Promise.all([
    paged<PSet>((a, b) =>
      sb.from("logged_sets").select("exercise_prescription_id, reps_logged, weight_logged, weight_unit, duration_seconds, session_date").eq("client_id", clientId).order("id").range(a, b)
    ),
    paged<PWeight>((a, b) => sb.from("weight_logs").select("log_date, weight, unit").eq("client_id", clientId).order("log_date").range(a, b)),
    paged<PNutrition>((a, b) => sb.from("nutrition_logs").select("log_date, calories, protein").eq("client_id", clientId).order("log_date").range(a, b)),
    paged<PCardioLog>((a, b) => sb.from("cardio_logs").select("cardio_prescription_id, log_date, duration_minutes, distance_km").eq("client_id", clientId).order("log_date").range(a, b)),
    paged<PFeedback>((a, b) =>
      sb.from("weekly_feedback").select("week_id, resistance_done, cardio_done, mobility_done, performance, sleep, energy").eq("client_id", clientId).range(a, b)
    ),
    paged<PMobilityLog>((a, b) => sb.from("mobility_logs").select("week_id, log_date, completed").eq("client_id", clientId).range(a, b)),
    sb.from("nutrition_targets").select("effective_from, calories_min, calories_max, protein_g").eq("client_id", clientId).order("effective_from"),
    sb
      .from("assessments")
      .select("id, number, data_entry_date, is_full_fitness, submitted_by, assessment_results ( section, test_name, value, value_numeric, unit, tested_on, notes, order_index )")
      .eq("client_id", clientId)
      .order("number"),
    sb.from("goal_entries").select("id, description, target_value, status, horizon, category, evidence, order_index").eq("client_id", clientId).order("order_index"),
    sb.from("block_targets").select("id, from_week, description, status, order_index").eq("client_id", clientId).order("from_week", { ascending: false }).order("order_index"),
  ]);

  const meta = client as ClientMeta;
  const liveWeeks = ((weeks ?? []) as unknown as PWeek[]);
  const prescribed = new Map(liveWeeks.flatMap((w) => w.sessions.flatMap((s) => s.exercise_prescriptions.map((e) => [e.id, e.prescribed_weight ?? null] as const))));
  const data: ProgressData = {
    unit: meta?.weight_unit ?? "kg",
    targetWeight: meta?.target_weight != null ? Number(meta.target_weight) : null,
    weeks: ((weeks ?? []) as unknown as PWeek[]).map((w) => ({ ...w, cardio_prescriptions: w.cardio_prescriptions ?? [], schedule_days: w.schedule_days ?? [] })),
    // A blank weight with reps logged = the prescribed weight
    sets: fillBlankWeights(sets, prescribed, meta?.weight_unit ?? "kg"),
    weights,
    nutrition,
    targets: (targets.data ?? []) as PTarget[],
    feedback,
    cardioLogs,
    mobilityLogs,
  };
  return {
    client: meta,
    data,
    assessments: (assessments.data ?? []) as AssessmentRow[],
    goals: (goals.data ?? []) as { id: string; description: string; target_value: string | null; status: string; horizon: string | null; category: string | null; evidence: string | null }[],
    blockTargets: (blockTargets.data ?? []) as { id: string; from_week: number; description: string; status: string; order_index: number }[],
  };
});

/** When the 3-monthly fitness retest is due: 3 months after the latest fitness test date. */
export function retestDue(assessments: AssessmentRow[]) {
  const dates = assessments
    .filter((a) => a.is_full_fitness)
    .flatMap((a) => a.assessment_results.filter((r) => !["Bloods", "Body composition"].includes(r.section)).map((r) => r.tested_on ?? a.data_entry_date))
    .filter(Boolean) as string[];
  if (!dates.length) return null;
  const last = dates.sort().pop()!;
  const due = new Date(last + "T12:00:00Z");
  due.setUTCMonth(due.getUTCMonth() + 3);
  return { last, due: due.toISOString().slice(0, 10) };
}
