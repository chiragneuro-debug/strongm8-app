import type { PhaseNote } from "@/lib/phase-card";
import type { Pin } from "@/lib/timeline";
import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { PCardioLog, PFeedback, PMobilityLog, PNutrition, PSet, PTarget, PWeek, PWeight, ProgressData, Unit } from "@/lib/progress-calc";
import { fillBlankWeights } from "@/lib/blank-weight";
import { countedSets } from "@/lib/logged-weight";
import type { Goal } from "@/lib/goals";
import { clockDay, phaseClock } from "@/lib/phase-clock";
import { retestRound } from "@/lib/retest";

// Loads everything the progress and profile screens need for one client,
// with the signed-in person's own access (a client only gets their own live
// weeks; the coach gets everything). Long tables are read in pages of 1,000.

// Pages are asked for three at a time: a long-standing client has ~3,000 sets,
// and one page after another made every Progress screen slow.
async function paged<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown[] | null }>) {
  const out: T[] = [];
  for (let from = 0; from < 50000; from += 3000) {
    const pages = await Promise.all([0, 1000, 2000].map((o) => build(from + o, from + o + 999)));
    for (const { data } of pages) {
      out.push(...((data ?? []) as T[]));
      if (!data || data.length < 1000) return out;
    }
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
  assessment_results: { id: string; section: string; test_name: string; value: string | null; value_numeric: number | null; unit: string | null; tested_on: string | null; notes: string | null; order_index: number }[];
};

const GOAL_OLD = "id, description, target_value, status, horizon, category, evidence, order_index";
const GOAL_NEW = `${GOAL_OLD}, metric, metric_ref, start_value, target_num, unit, start_date, due_date, reviewed_on, closed_on, outcome`;
const num = (x: unknown) => (x == null ? null : Number(x));

/** A client's goals. Until migration 0050 is run the measure columns don't exist: fall back to the old ones. */
async function loadGoals(sb: ReturnType<typeof createClient>, clientId: string): Promise<Goal[]> {
  const blank = { metric: null, metric_ref: null, start_value: null, target_num: null, unit: null, start_date: null, due_date: null, reviewed_on: null, closed_on: null, outcome: null };
  const q = await sb.from("goal_entries").select(GOAL_NEW).eq("client_id", clientId).order("order_index");
  if (!q.error) return ((q.data ?? []) as unknown as Goal[]).map((g) => ({ ...g, start_value: num(g.start_value), target_num: num(g.target_num) }));
  const old = await sb.from("goal_entries").select(GOAL_OLD).eq("client_id", clientId).order("order_index");
  return ((old.data ?? []) as unknown as Goal[]).map((g) => ({ ...g, ...blank }));
}

export const loadProgress = cache(async (clientId: string) => {
  const sb = createClient();
  // Both groups of reads go out together
  const head = Promise.all([
    sb
      .from("clients")
      .select("id, name, status, phase, nutrition_phase, current_week, weight_unit, timezone, date_of_birth, sex, target_weight, main_goal, start_date, paid_till, profession, location")
      .eq("id", clientId)
      .single(),
    sb
      .from("weeks")
      .select(
        "id, week_number, phase_label, nutrition_phase, start_date, client_completed_at, client_note, status, programs!inner ( client_id, is_active ), sessions ( id, label, order_index, exercise_prescriptions ( id, pattern, exercise_name, order_index, prescribed_weight, added_by_client, prescribed_sets, prescribed_reps, rep_test, set_plan ) ), cardio_prescriptions ( id, mode, duration, intensity, order_index ), schedule_days ( day_number, mobility_set, session_id )"
      )
      .eq("programs.client_id", clientId)
      .eq("programs.is_active", true)
      .eq("status", "live")
      .order("week_number"),
  ]);

  const rest = Promise.all([
    paged<PSet>((a, b) =>
      sb.from("logged_sets").select("exercise_prescription_id, set_number, reps_logged, weight_logged, weight_unit, duration_seconds, session_date").eq("client_id", clientId).order("id").range(a, b)
    ),
    paged<PWeight>((a, b) => sb.from("weight_logs").select("log_date, weight, unit").eq("client_id", clientId).order("log_date").range(a, b)),
    paged<PNutrition>((a, b) => sb.from("nutrition_logs").select("log_date, calories, protein").eq("client_id", clientId).order("log_date").range(a, b)),
    paged<PCardioLog>((a, b) => sb.from("cardio_logs").select("cardio_prescription_id, log_date, duration_minutes, distance_km, avg_heart_rate").eq("client_id", clientId).order("log_date").range(a, b)),
    paged<PFeedback>((a, b) =>
      sb.from("weekly_feedback").select("week_id, resistance_done, cardio_done, mobility_done, performance, sleep, energy").eq("client_id", clientId).range(a, b)
    ),
    // Days of mobility from the check-in (0054), read on its own: an error here means the column isn't there yet
    paged<{ week_id: string; mobility_days: number | null }>((a, b) => sb.from("weekly_feedback").select("week_id, mobility_days").eq("client_id", clientId).range(a, b)),
    paged<PMobilityLog>((a, b) => sb.from("mobility_logs").select("week_id, log_date, completed").eq("client_id", clientId).range(a, b)),
    sb.from("nutrition_targets").select("effective_from, calories_min, calories_max, protein_g").eq("client_id", clientId).order("effective_from"),
    sb
      .from("assessments")
      .select("id, number, data_entry_date, is_full_fitness, submitted_by, assessment_results ( id, section, test_name, value, value_numeric, unit, tested_on, notes, order_index )")
      .eq("client_id", clientId)
      .order("number"),
    loadGoals(sb, clientId),
    sb.from("block_targets").select("id, from_week, description, status, order_index").eq("client_id", clientId).order("from_week", { ascending: false }).order("order_index"),
    // Hand-pinned milestones (0051): an error here means the table isn't there yet
    sb.from("pinned_milestones").select("id, title, detail, happened_on").eq("client_id", clientId).order("happened_on"),
    // The phase note and the plan's goals for the client's "This phase" card (migration 0055; empty before it)
    sb.from("phase_notes").select("from_week, note, goals").eq("client_id", clientId).order("from_week", { ascending: false }).limit(12),
  ]);
  const [[{ data: client }, { data: weeks }], [sets, weights, nutrition, cardioLogs, feedbackRows, mobilityDays, mobilityLogs, targets, assessments, goals, blockTargets, pins, phaseNotes]] = await Promise.all([head, rest]);

  const meta = client as ClientMeta;
  const daysByWeek = new Map(mobilityDays.map((r) => [r.week_id, r.mobility_days]));
  const feedback = feedbackRows.map((f) => ({ ...f, mobility_days: daysByWeek.get(f.week_id) ?? null }));
  const liveWeeks = ((weeks ?? []) as unknown as PWeek[]);
  const prescribed = new Map(liveWeeks.flatMap((w) => w.sessions.flatMap((s) => s.exercise_prescriptions.map((e) => [e.id, e.prescribed_weight ?? null] as const))));
  const data: ProgressData = {
    unit: meta?.weight_unit ?? "kg",
    targetWeight: meta?.target_weight != null ? Number(meta.target_weight) : null,
    weeks: ((weeks ?? []) as unknown as PWeek[]).map((w) => ({ ...w, cardio_prescriptions: w.cardio_prescriptions ?? [], schedule_days: w.schedule_days ?? [] })),
    // A blank weight with reps logged = the prescribed weight. Then each set as it counts:
    // a logged pair halved, body weight added on weighted pull-ups (lib/logged-weight.ts)
    sets: countedSets(fillBlankWeights(sets, prescribed, meta?.weight_unit ?? "kg"), liveWeeks, weights),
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
    goals,
    blockTargets: (blockTargets.data ?? []) as { id: string; from_week: number; description: string; status: string; order_index: number }[],
    pins: (pins.error ? [] : pins.data ?? []) as Pin[],
    pinsReady: !pins.error,
    phaseNotes: (phaseNotes.error ? [] : phaseNotes.data ?? []) as PhaseNote[],
  };
});

/** When the fitness retest falls: Week 4 of every third phase (lib/retest.ts), from the live weeks and the test dates. */
export function retestDue(assessments: AssessmentRow[], weeks: PWeek[], tz: string | null | undefined) {
  const today = clockDay(tz);
  return retestRound(phaseClock(weeks.map((w) => ({ ...w, status: "live" })), today), assessments, today);
}
