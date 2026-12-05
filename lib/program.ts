import { formStatuses, type FormStatus } from "@/lib/form-checks";
import { createClient } from "@/lib/supabase/server";
import { fmtReps, type SetTarget } from "@/lib/logging";
import { libraryVideos, videoKey, withVideo } from "@/lib/video";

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
  rep_test?: boolean;
  /** Why a video is asked for: new / flagged / needs_work / due (lib/form-checks) */
  video_reason?: string | null;
  /** The exercise's latest form review (filled in when loaded for the client) */
  form?: FormStatus;
  progressed_fields: string[];
  order_index: number;
  added_by_client?: boolean;
  /** Per-set targets when the sets differ (null: all the same) */
  set_plan?: SetTarget[] | null;
  warmup_sets?: SetTarget[];
  /** Same letter = done back to back */
  superset?: string | null;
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

  // The active program's latest live week, in one round trip
  const { data: week } = await supabase
    .from("weeks")
    .select("id, week_number, phase_label, start_date, concerns, warmup_notes, important_instructions, client_note, programs!inner ( client_id, is_active )")
    .eq("programs.client_id", clientId)
    .eq("programs.is_active", true)
    .eq("status", "live")
    .order("week_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!week) return null;
  delete (week as { programs?: unknown }).programs;

  const [sessions, schedule, cardio, mobility, library, forms] = await Promise.all([
    supabase
      .from("sessions")
      .select(
        "id, label, order_index, warmup, cooldown, exercise_prescriptions ( id, pattern, exercise_name, prescribed_sets, prescribed_reps, prescribed_weight, prescribed_rest, video_link, instructions, coach_suggestion, record_video, video_reason, progressed_fields, order_index, added_by_client, set_plan, warmup_sets, superset, rep_test )"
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
    supabase.from("exercise_library").select("name, video_url").not("video_url", "is", null),
    formStatuses(supabase, clientId),
  ]);
  // An exercise with no link of its own gets the library's video
  const videos = libraryVideos((library.data ?? []) as { name: string; video_url: string | null }[]);

  const sessionRows = ((sessions.data ?? []) as unknown as Session[])
    // The plan is the coach's: exercises a client added while logging only show on the session screen
    .map((s) => ({ ...s, exercise_prescriptions: s.exercise_prescriptions.filter((e) => !e.added_by_client).map((e) => ({ ...withVideo(e, videos), form: forms[videoKey(e.exercise_name)] })).sort(byOrder) }))
    .sort(byOrder);

  return {
    ...week,
    important_instructions: week.important_instructions ?? [],
    sessions: sessionRows,
    schedule: ((schedule.data ?? []) as ScheduleDay[]).sort((a, b) => a.day_number - b.day_number),
    cardio: ((cardio.data ?? []) as Cardio[]).sort(byOrder),
    mobility: ((mobility.data ?? []) as Mobility[]).map((m) => withVideo(m, videos)).sort(byOrder),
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
    fmtReps(ex.prescribed_reps),
    ex.prescribed_weight,
    ex.prescribed_rest ? `${ex.prescribed_rest} rest` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export type WeekProgress = {
  /** sets logged / prescribed, by session id */
  sessions: Record<string, { logged: number; total: number; marked?: boolean }>;
  /** sets logged (capped at the prescribed number), by exercise id */
  exercises: Record<string, number>;
  /** cardio prescription ids with a log */
  cardioDone: Set<string>;
  /** "day:set" keys for mobility marked done (day 0 = date unknown) */
  mobilityDone: Set<string>;
};

// A session counts as completed once every prescribed set of every planned
// exercise is logged (extra sets on one exercise don't make up for another),
// or when the client marks it complete with sets skipped.
type SP = { logged: number; total: number; marked?: boolean };
export const sessionDone = (p?: SP) => !!p && (!!p.marked || (p.total > 0 && p.logged >= p.total));
export const sessionPartial = (p?: SP) => !!p && !sessionDone(p) && p.logged > 0;

// What the client has already completed this week, for the plan and schedule.
export async function getWeekProgress(clientId: string, week: LiveWeek): Promise<WeekProgress> {
  const supabase = createClient();
  const exIds = week.sessions.flatMap((s) => s.exercise_prescriptions.map((e) => e.id));
  const [sets, cardio, mobility, marked] = await Promise.all([
    exIds.length
      ? supabase.from("logged_sets").select("exercise_prescription_id").in("exercise_prescription_id", exIds)
      : Promise.resolve({ data: [] as { exercise_prescription_id: string }[] }),
    week.cardio.length
      ? supabase.from("cardio_logs").select("cardio_prescription_id").in("cardio_prescription_id", week.cardio.map((c) => c.id))
      : Promise.resolve({ data: [] as { cardio_prescription_id: string }[] }),
    supabase.from("mobility_logs").select("log_date, set_label").eq("client_id", clientId).eq("week_id", week.id),
    week.sessions.length
      ? supabase.from("session_completions").select("session_id").eq("client_id", clientId).in("session_id", week.sessions.map((s) => s.id))
      : Promise.resolve({ data: [] as { session_id: string }[] }),
  ]);
  const markedIds = new Set((marked.data ?? []).map((r) => r.session_id));

  const counts = new Map<string, number>();
  for (const r of sets.data ?? []) counts.set(r.exercise_prescription_id, (counts.get(r.exercise_prescription_id) ?? 0) + 1);
  const sessions: WeekProgress["sessions"] = {};
  const exercises: WeekProgress["exercises"] = {};
  for (const s of week.sessions) {
    for (const e of s.exercise_prescriptions) exercises[e.id] = Math.min(counts.get(e.id) ?? 0, e.prescribed_sets ?? 1);
    sessions[s.id] = {
      // count each exercise up to its prescribed sets, so extra sets don't hide a skipped exercise
      logged: s.exercise_prescriptions.reduce((n, e) => n + Math.min(counts.get(e.id) ?? 0, e.prescribed_sets ?? 1), 0),
      total: s.exercise_prescriptions.reduce((n, e) => n + (e.prescribed_sets ?? 1), 0),
      marked: markedIds.has(s.id),
    };
  }

  const mobilityDone = new Set<string>();
  for (const m of mobility.data ?? []) {
    const day = dayOfWeek(week.start_date, m.log_date);
    mobilityDone.add(`${day ?? 0}:${m.set_label}`);
    mobilityDone.add(`any:${m.set_label}`);
  }

  return {
    sessions,
    exercises,
    cardioDone: new Set((cardio.data ?? []).map((r) => r.cardio_prescription_id)),
    mobilityDone,
  };
}
