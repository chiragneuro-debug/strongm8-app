import { createClient } from "@/lib/supabase/server";

export type Exercise = {
  id: string;
  pattern: string | null;
  exercise_name: string;
  prescribed_sets: number | null;
  prescribed_reps: string | null;
  prescribed_weight: string | null;
  prescribed_rest: string | null;
  video_link: string | null;
  instructions: string | null;
  coach_suggestion: string | null;
  record_video: boolean;
  progressed_fields: string[];
  order_index: number;
};

export type Session = {
  id: string;
  label: string;
  order_index: number;
  warmup: string | null;
  cooldown: string | null;
  exercise_prescriptions: Exercise[];
};

export type ScheduleDay = { day_number: number; mobility_set: "A" | "B" | null; session_id: string | null };

export type Cardio = {
  id: string;
  day_number: number | null;
  mode: string;
  type: string | null;
  duration: string | null;
  work_rest: string | null;
  intensity: string | null;
  instructions: string | null;
  progressed_fields: string[];
  order_index: number;
};

export type Mobility = {
  id: string;
  set_label: "A" | "B";
  set_note: string | null;
  exercise_name: string;
  sets: number | null;
  reps: string | null;
  video_link: string | null;
  progressed_fields: string[];
  order_index: number;
};

export type LiveWeek = {
  id: string;
  week_number: number;
  phase_label: string | null;
  start_date: string | null;
  concerns: string | null;
  warmup_notes: string | null;
  important_instructions: string[];
  client_note: string | null;
  sessions: Session[];
  schedule: ScheduleDay[];
  cardio: Cardio[];
  mobility: Mobility[];
};

const byOrder = (a: { order_index: number }, b: { order_index: number }) => a.order_index - b.order_index;

// The client's current live week, with everything on it. RLS guarantees a
// client only ever receives their own LIVE weeks.
export async function getCurrentWeek(clientId: string): Promise<LiveWeek | null> {
  const supabase = createClient();

  const { data: program } = await supabase
    .from("programs")
    .select("id")
    .eq("client_id", clientId)
    .eq("is_active", true)
    .maybeSingle();
  if (!program) return null;

  const { data: week } = await supabase
    .from("weeks")
    .select("id, week_number, phase_label, start_date, concerns, warmup_notes, important_instructions, client_note")
    .eq("program_id", program.id)
    .eq("status", "live")
    .order("week_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!week) return null;

  const [sessions, schedule, cardio, mobility] = await Promise.all([
    supabase
      .from("sessions")
      .select(
        "id, label, order_index, warmup, cooldown, exercise_prescriptions ( id, pattern, exercise_name, prescribed_sets, prescribed_reps, prescribed_weight, prescribed_rest, video_link, instructions, coach_suggestion, record_video, progressed_fields, order_index )"
      )
      .eq("week_id", week.id),
    supabase.from("schedule_days").select("day_number, mobility_set, session_id").eq("week_id", week.id),
    supabase
      .from("cardio_prescriptions")
      .select("id, day_number, mode, type, duration, work_rest, intensity, instructions, progressed_fields, order_index")
      .eq("week_id", week.id),
    supabase
      .from("mobility_prescriptions")
      .select("id, set_label, set_note, exercise_name, sets, reps, video_link, progressed_fields, order_index")
      .eq("week_id", week.id),
  ]);

  const sessionRows = ((sessions.data ?? []) as unknown as Session[])
    .map((s) => ({ ...s, exercise_prescriptions: [...s.exercise_prescriptions].sort(byOrder) }))
    .sort(byOrder);

  return {
    ...week,
    important_instructions: week.important_instructions ?? [],
    sessions: sessionRows,
    schedule: ((schedule.data ?? []) as ScheduleDay[]).sort((a, b) => a.day_number - b.day_number),
    cardio: ((cardio.data ?? []) as Cardio[]).sort(byOrder),
    mobility: ((mobility.data ?? []) as Mobility[]).sort(byOrder),
  };
}

// Today's date (YYYY-MM-DD) in the client's own timezone.
export function todayIn(timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
}

// Which day of the week (1-7) today is, counted from the week's start date.
export function dayOfWeek(startDate: string | null, today: string): number | null {
  if (!startDate) return null;
  const diff = Math.round((Date.parse(today) - Date.parse(startDate)) / 86_400_000);
  return diff + 1;
}

export function prescriptionLine(ex: Exercise) {
  return [
    ex.prescribed_sets ? `${ex.prescribed_sets} sets` : null,
    ex.prescribed_reps,
    ex.prescribed_weight,
    ex.prescribed_rest ? `${ex.prescribed_rest} rest` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
