import { createClient } from "@/lib/supabase/server";
import type { Cardio, Exercise, Mobility, ScheduleDay, Session } from "@/lib/program";
import type { LoggedSet, LoggedWarmup } from "@/lib/logging";

// Server-side loaders for the coach console. The coach's RLS policies give
// full access, including draft weeks and coach-only tables.

export type CoachClient = {
  id: string;
  name: string;
  billing_mode?: string | null;
  email: string | null;
  phone: string | null;
  status: string;
  phase: string | null;
  training_status: string | null;
  nutrition_phase: string | null;
  current_week: number | null;
  paid_till: string | null;
  timezone: string;
  weight_unit: "kg" | "lb";
  currency: string;
  auth_user_id: string | null;
  app_access: boolean;
  terms_version: string | null;
  terms_accepted_at: string | null;
  guardian_consent_version: string | null;
  guardian_consent_at: string | null;
  start_date: string | null;
  date_of_birth: string | null;
  sex: string | null;
  target_weight: number | null;
  main_goal: string | null;
};

export type WeekRow = {
  id: string;
  program_id: string;
  week_number: number;
  phase_label: string | null;
  status: "draft" | "pending_approval" | "live";
  start_date: string | null;
  concerns: string | null;
  warmup_notes: string | null;
  important_instructions: string[];
  client_note: string | null;
  checkin_questions: unknown;
  published_at: string | null;
  template_id: string | null;
  template_week: number | null;
};

export type FullExercise = Exercise & { session_id: string; template_slot: string | null; exercise_library_id: string | null };
export type FullSession = Omit<Session, "exercise_prescriptions"> & { exercise_prescriptions: FullExercise[] };
export type FullWeek = WeekRow & { sessions: FullSession[]; schedule: ScheduleDay[]; cardio: Cardio[]; mobility: Mobility[] };

const WEEK_COLS =
  "id, program_id, week_number, phase_label, status, start_date, concerns, warmup_notes, important_instructions, client_note, checkin_questions, published_at, template_id, template_week";
const EX_COLS =
  "id, session_id, pattern, exercise_name, prescribed_sets, prescribed_reps, prescribed_weight, prescribed_rest, video_link, instructions, coach_suggestion, record_video, video_reason, progressed_fields, order_index, template_slot, exercise_library_id, added_by_client, set_plan, warmup_sets, superset, rep_test";

const byOrder = (a: { order_index: number }, b: { order_index: number }) => a.order_index - b.order_index;

export async function getCoachClient(id: string) {
  const supabase = createClient();
  const { data } = await supabase
    .from("clients")
    .select("id, name, email, phone, status, phase, training_status, nutrition_phase, current_week, paid_till, timezone, weight_unit, currency, auth_user_id, app_access, terms_version, terms_accepted_at, guardian_consent_version, guardian_consent_at, start_date, date_of_birth, sex, target_weight, main_goal, billing_mode")
    .eq("id", id)
    .maybeSingle();
  return data as CoachClient | null;
}

export async function getProgram(clientId: string) {
  const supabase = createClient();
  // The program with its weeks, in one round trip
  const { data } = await supabase
    .from("programs")
    .select(`id, current_phase, template_base, days_per_week, training_goals, template_id, start_date, weeks ( ${WEEK_COLS} )`)
    .eq("client_id", clientId)
    .eq("is_active", true)
    .maybeSingle();
  if (!data) return { program: null, weeks: [] as WeekRow[] };
  const { weeks, ...program } = data as typeof data & { weeks: WeekRow[] };
  return { program, weeks: ((weeks ?? []) as WeekRow[]).sort((a, b) => a.week_number - b.week_number) };
}

export async function getFullWeek(weekId: string): Promise<FullWeek | null> {
  const supabase = createClient();
  const { data: week } = await supabase.from("weeks").select(WEEK_COLS).eq("id", weekId).maybeSingle();
  if (!week) return null;
  const [sessions, schedule, cardio, mobility] = await Promise.all([
    supabase.from("sessions").select(`id, label, order_index, warmup, cooldown, exercise_prescriptions ( ${EX_COLS} )`).eq("week_id", weekId),
    supabase.from("schedule_days").select("day_number, mobility_set, session_id").eq("week_id", weekId),
    supabase.from("cardio_prescriptions").select("id, day_number, mode, type, duration, work_rest, intensity, instructions, progressed_fields, order_index").eq("week_id", weekId),
    supabase.from("mobility_prescriptions").select("id, set_label, set_note, exercise_name, sets, reps, video_link, progressed_fields, order_index").eq("week_id", weekId),
  ]);
  return {
    ...(week as WeekRow),
    important_instructions: (week as WeekRow).important_instructions ?? [],
    sessions: ((sessions.data ?? []) as unknown as FullSession[])
      .map((s) => ({ ...s, exercise_prescriptions: [...s.exercise_prescriptions].sort(byOrder) }))
      .sort(byOrder),
    schedule: ((schedule.data ?? []) as ScheduleDay[]).sort((a, b) => a.day_number - b.day_number),
    cardio: ((cardio.data ?? []) as Cardio[]).sort(byOrder),
    mobility: ((mobility.data ?? []) as Mobility[]).sort(byOrder),
  };
}

export type WeekLogs = {
  sets: LoggedSet[];
  cardio: { id?: string; cardio_prescription_id: string | null; log_date: string; mode: string | null; duration_minutes: number | null; distance_km: number | null; avg_heart_rate: number | null; notes: string | null }[];
  mobility: { log_date: string; set_label: string | null }[];
  weights: { log_date: string; weight: number; unit: string }[];
  nutrition: { log_date: string; calories: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null }[];
  feedback: Record<string, unknown> | null;
  dates: string[];
  /** cardio logged during the week's dates that wasn't in the plan */
  unplannedCardio: WeekLogs["cardio"];
  /** sessions the client marked complete (possibly with sets skipped) */
  markedComplete: string[];
  /** warm-up sets the client logged (never counted as working sets or volume) */
  warmups: LoggedWarmup[];
};

function addDays(date: string, n: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export async function getWeekLogs(clientId: string, week: FullWeek): Promise<WeekLogs> {
  const supabase = createClient();
  const exIds = week.sessions.flatMap((s) => s.exercise_prescriptions.map((e) => e.id));
  const dates = week.start_date ? Array.from({ length: 7 }, (_, i) => addDays(week.start_date!, i)) : [];
  const [sets, cardio, mobility, weights, nutrition, feedback, unplanned, marked, warmups] = await Promise.all([
    exIds.length
      ? supabase
          .from("logged_sets")
          .select("exercise_prescription_id, set_number, reps_logged, weight_logged, weight_unit, duration_seconds, rir_logged, notes, session_date")
          .in("exercise_prescription_id", exIds)
      : Promise.resolve({ data: [] }),
    week.cardio.length
      ? supabase
          .from("cardio_logs")
          .select("id, cardio_prescription_id, log_date, mode, duration_minutes, distance_km, avg_heart_rate, notes")
          .in("cardio_prescription_id", week.cardio.map((c) => c.id))
      : Promise.resolve({ data: [] }),
    supabase.from("mobility_logs").select("log_date, set_label").eq("week_id", week.id),
    dates.length
      ? supabase.from("weight_logs").select("log_date, weight, unit").eq("client_id", clientId).gte("log_date", dates[0]).lte("log_date", dates[6])
      : Promise.resolve({ data: [] }),
    dates.length
      ? supabase
          .from("nutrition_logs")
          .select("log_date, calories, protein, carbs, fat, fiber")
          .eq("client_id", clientId)
          .gte("log_date", dates[0])
          .lte("log_date", dates[6])
      : Promise.resolve({ data: [] }),
    supabase.from("weekly_feedback").select("*").eq("client_id", clientId).eq("week_id", week.id).maybeSingle(),
    dates.length
      ? supabase
          .from("cardio_logs")
          .select("id, cardio_prescription_id, log_date, mode, duration_minutes, distance_km, avg_heart_rate, notes")
          .eq("client_id", clientId)
          .is("cardio_prescription_id", null)
          .gte("log_date", dates[0])
          .lte("log_date", dates[6])
          .order("log_date")
      : Promise.resolve({ data: [] }),
    week.sessions.length
      ? supabase.from("session_completions").select("session_id").eq("client_id", clientId).in("session_id", week.sessions.map((s) => s.id))
      : Promise.resolve({ data: [] }),
    exIds.length
      ? supabase
          .from("logged_warmups")
          .select("exercise_prescription_id, set_number, reps_logged, duration_seconds, weight_logged, weight_unit")
          .in("exercise_prescription_id", exIds)
      : Promise.resolve({ data: [] }),
  ]);
  return {
    sets: (sets.data ?? []) as LoggedSet[],
    cardio: (cardio.data ?? []) as WeekLogs["cardio"],
    mobility: (mobility.data ?? []) as WeekLogs["mobility"],
    weights: (weights.data ?? []) as WeekLogs["weights"],
    nutrition: (nutrition.data ?? []) as WeekLogs["nutrition"],
    feedback: (feedback.data as Record<string, unknown>) ?? null,
    dates,
    unplannedCardio: (unplanned.data ?? []) as WeekLogs["cardio"],
    markedComplete: ((marked.data ?? []) as { session_id: string }[]).map((r) => r.session_id),
    warmups: (warmups.data ?? []) as LoggedWarmup[],
  };
}

export async function getTargets(clientId: string) {
  const supabase = createClient();
  const { data } = await supabase
    .from("nutrition_targets")
    .select("effective_from, goal, calories_min, calories_max, protein_g, protein_max, fat_min, fat_max, fiber_g, fiber_max, carbs_g, carbs_max")
    .eq("client_id", clientId)
    .order("effective_from", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}

// Every exercise in every week of the program, for working sets / volume analysis
export async function getProgramExercises(weekIds: string[]) {
  if (!weekIds.length) return [];
  const supabase = createClient();
  const { data } = await supabase
    .from("sessions")
    .select("id, week_id, label, order_index, exercise_prescriptions ( id, pattern, exercise_name, prescribed_sets, prescribed_weight, order_index )")
    .in("week_id", weekIds);
  return (data ?? []) as unknown as {
    id: string;
    week_id: string;
    label: string;
    order_index: number;
    exercise_prescriptions: { id: string; pattern: string | null; exercise_name: string; prescribed_sets: number | null; order_index: number }[];
  }[];
}

// All of a client's logged sets, paged (Supabase returns at most 1000 rows per
// request). By client, not by a long list of ids, which would overflow the URL.
type AnalysisSet = Pick<LoggedSet, "exercise_prescription_id" | "set_number" | "reps_logged" | "weight_logged" | "weight_unit" | "duration_seconds" | "session_date">;
export async function getClientLoggedSets(clientId: string): Promise<AnalysisSet[]> {
  const supabase = createClient();
  const out: AnalysisSet[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data } = await supabase
      .from("logged_sets")
      .select("exercise_prescription_id, set_number, reps_logged, weight_logged, weight_unit, duration_seconds, session_date")
      .eq("client_id", clientId)
      .order("id")
      .range(from, from + 999);
    out.push(...((data ?? []) as AnalysisSet[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}
