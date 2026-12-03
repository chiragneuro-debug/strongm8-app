// Building next week's draft from the current week. Shared by the coach's
// browser ("Draft next week") and the server (the automatic weekly cycle),
// so it takes whichever Supabase client the caller has. Every new week starts
// as a DRAFT: clients only see a week once the coach approves it.

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  clientReps, progressedFields, templateSlot, twoForTwo, topOfRange,
  type TemplateStructure,
} from "@/lib/progression";
import { asAnswers, asQuestions, painFreeTwoWeeks } from "@/lib/checkin";
import type { SetTarget } from "@/lib/logging";

export type SB = SupabaseClient;
export const uuid = () => crypto.randomUUID();

export function addDays(date: string, n: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export const EX_COLS =
  "id, session_id, pattern, exercise_name, prescribed_sets, prescribed_reps, prescribed_weight, prescribed_rest, video_link, instructions, coach_suggestion, record_video, progressed_fields, order_index, template_slot, exercise_library_id, added_by_client, set_plan, warmup_sets, superset";

export type Ex = {
  id: string; session_id: string; pattern: string | null; exercise_name: string; prescribed_sets: number | null;
  prescribed_reps: string | null; prescribed_weight: string | null; prescribed_rest: string | null; video_link: string | null;
  instructions: string | null; coach_suggestion: string | null; record_video: boolean; progressed_fields: string[];
  order_index: number; template_slot: string | null; exercise_library_id: string | null; added_by_client?: boolean;
  set_plan: SetTarget[] | null; warmup_sets: SetTarget[]; superset: string | null;
};
export type Sess = { id: string; label: string; order_index: number; warmup: string | null; cooldown: string | null; exercise_prescriptions: Ex[] };

export async function loadWeek(sb: SB, weekId: string) {
  const week = must(await sb.from("weeks").select("*").eq("id", weekId).single()) as Record<string, unknown> & {
    id: string; program_id: string; week_number: number; start_date: string | null; template_id: string | null; template_week: number | null; status: string;
  };
  const sessions = (must(await sb.from("sessions").select(`id, label, order_index, warmup, cooldown, exercise_prescriptions ( ${EX_COLS} )`).eq("week_id", weekId)) as unknown as Sess[])
    .sort((a, b) => a.order_index - b.order_index)
    // Exercises a client added while logging aren't part of the plan: never copied forward
    .map((s) => ({ ...s, exercise_prescriptions: s.exercise_prescriptions.filter((e) => !e.added_by_client).sort((a, b) => a.order_index - b.order_index) }));
  const schedule = must(await sb.from("schedule_days").select("day_number, mobility_set, session_id").eq("week_id", weekId)) as { day_number: number; mobility_set: string | null; session_id: string | null }[];
  const cardio = must(await sb.from("cardio_prescriptions").select("*").eq("week_id", weekId)) as Record<string, unknown>[];
  const mobility = must(await sb.from("mobility_prescriptions").select("*").eq("week_id", weekId)) as Record<string, unknown>[];
  return { week, sessions, schedule, cardio, mobility };
}

export async function nextWeekNumber(sb: SB, programId: string) {
  const rows = must(await sb.from("weeks").select("week_number").eq("program_id", programId).order("week_number", { ascending: false }).limit(1)) as { week_number: number }[];
  return (rows[0]?.week_number ?? 0) + 1;
}

// Insert cardio/mobility copies for a new week (progression highlights reset)
export async function copyExtras(sb: SB, newWeekId: string, cardio: Record<string, unknown>[], mobility: Record<string, unknown>[]) {
  if (cardio.length) {
    must(await sb.from("cardio_prescriptions").insert(
      cardio.map(({ id: _id, week_id: _w, ...c }) => ({ ...c, id: uuid(), week_id: newWeekId, progressed_fields: [] }))
    ));
  }
  if (mobility.length) {
    must(await sb.from("mobility_prescriptions").insert(
      mobility.map(({ id: _id, week_id: _w, ...m }) => ({ ...m, id: uuid(), week_id: newWeekId, progressed_fields: [] }))
    ));
  }
}


export async function draftNextWeek(sb: SB, weekId: string) {
  const src = await loadWeek(sb, weekId);
  const number = await nextWeekNumber(sb, src.week.program_id);

  const tpl = src.week.template_id
    ? (must(await sb.from("templates").select("structure, phase").eq("id", src.week.template_id).maybeSingle()) as { structure: TemplateStructure; phase: string } | null)
    : null;
  const nextTw = src.week.template_week && src.week.template_week < 4 ? src.week.template_week + 1 : null;
  const notes: string[] = [];
  if (tpl && src.week.template_week === 4) notes.push("The 4-week template block ended last week: this week is a copy with no template progression. Start a new block when ready.");

  // Logged sets for this week (last set per exercise) and, for 2-for-2, the
  // previous time the same exercise name was done.
  const exIds = src.sessions.flatMap((s) => s.exercise_prescriptions.map((e) => e.id));
  const logged = exIds.length
    ? (must(await sb.from("logged_sets").select("exercise_prescription_id, set_number, reps_logged, session_date").in("exercise_prescription_id", exIds)) as { exercise_prescription_id: string; set_number: number; reps_logged: number | null }[])
    : [];
  const lastSet = (exId: string) => logged.filter((l) => l.exercise_prescription_id === exId).sort((a, b) => b.set_number - a.set_number)[0];

  const prevWeekRow = must(await sb.from("weeks").select("id").eq("program_id", src.week.program_id).lt("week_number", src.week.week_number).order("week_number", { ascending: false }).limit(1)) as { id: string }[];
  const prevLastByName: Record<string, number | null> = {};
  if (prevWeekRow[0]) {
    const prev = await loadWeek(sb, prevWeekRow[0].id);
    const pIds = prev.sessions.flatMap((s) => s.exercise_prescriptions.map((e) => e.id));
    const pLogged = pIds.length
      ? (must(await sb.from("logged_sets").select("exercise_prescription_id, set_number, reps_logged").in("exercise_prescription_id", pIds)) as { exercise_prescription_id: string; set_number: number; reps_logged: number | null }[])
      : [];
    for (const s of prev.sessions) for (const e of s.exercise_prescriptions) {
      const ls = pLogged.filter((l) => l.exercise_prescription_id === e.id).sort((a, b) => b.set_number - a.set_number)[0];
      if (ls) prevLastByName[e.exercise_name.trim().toLowerCase()] = ls.reps_logged;
    }
  }

  // Skipped-session reorder: a session with nothing logged (while others were) moves first
  const anyLogged = logged.length > 0;
  const skipped = anyLogged ? src.sessions.filter((s) => s.exercise_prescriptions.length && s.exercise_prescriptions.every((e) => !lastSet(e.id))) : [];
  const order = [...skipped, ...src.sessions.filter((s) => !skipped.includes(s))];
  if (skipped.length) notes.push(`Skipped last week: ${skipped.map((s) => s.label).join(", ")}. Moved to the start of this week.`);

  // Personal check-in questions carry forward; a pain question that scored 0
  // two check-ins running is dropped (the concern looks resolved).
  let checkin = asQuestions(src.week.checkin_questions);
  if (checkin.some((q) => q.kind === "pain")) {
    const recent = must(
      await sb.from("weeks").select("id, weekly_feedback ( checkin_answers )").eq("program_id", src.week.program_id).lte("week_number", src.week.week_number).order("week_number", { ascending: false }).limit(4)
    ) as { id: string; weekly_feedback: { checkin_answers: unknown }[] | { checkin_answers: unknown } | null }[];
    const history = recent
      .map((w) => (Array.isArray(w.weekly_feedback) ? w.weekly_feedback[0] : w.weekly_feedback)?.checkin_answers)
      .filter((a) => a != null)
      .map(asAnswers);
    const resolved = painFreeTwoWeeks(checkin, history);
    if (resolved.length) {
      checkin = checkin.filter((q) => !resolved.includes(q));
      notes.push(`Dropped from their check-in (pain-free two weeks running): ${resolved.map((q) => `"${q.text}"`).join(", ")}. Update the Concerns line if it's resolved.`);
    }
  }

  const newWeekId = uuid();
  must(await sb.from("weeks").insert({
    id: newWeekId, program_id: src.week.program_id, week_number: number, phase_label: src.week.phase_label, status: "draft",
    start_date: src.week.start_date ? addDays(src.week.start_date, 7) : null,
    concerns: src.week.concerns, warmup_notes: src.week.warmup_notes, important_instructions: src.week.important_instructions ?? [],
    checkin_questions: checkin,
    template_id: nextTw ? src.week.template_id : null, template_week: nextTw,
  }));

  const idMap = new Map<string, string>();
  for (const [i, s] of order.entries()) {
    const sid = uuid();
    idMap.set(s.id, sid);
    must(await sb.from("sessions").insert({ id: sid, week_id: newWeekId, label: `Session ${i + 1}`, order_index: i, warmup: s.warmup, cooldown: s.cooldown }));
    const rows = s.exercise_prescriptions.map((e) => {
      const slot = tpl && nextTw ? templateSlot(tpl.structure, nextTw, e.template_slot) : null;
      const next = {
        prescribed_sets: slot ? parseInt(slot.sets, 10) || e.prescribed_sets : e.prescribed_sets,
        prescribed_reps: slot ? clientReps(slot.reps) : e.prescribed_reps,
        prescribed_weight: e.prescribed_weight,
      };
      // 2-for-2: last set this week and last time both ≥ top of range + 2
      const thisLast = lastSet(e.id)?.reps_logged ?? null;
      const before = prevLastByName[e.exercise_name.trim().toLowerCase()];
      const met = twoForTwo(e.prescribed_reps, [{ reps: thisLast }, { reps: before ?? null }]);
      const top = topOfRange(e.prescribed_reps);
      const suggestion = met
        ? `2-for-2 met (last set ${thisLast} and ${before} reps vs target ${top}): increase the load.`
        : !lastSet(e.id) && anyLogged
          ? "Not logged last week: hold."
          : null;
      return {
        id: uuid(), session_id: sid, pattern: e.pattern, exercise_name: e.exercise_name, exercise_library_id: e.exercise_library_id,
        video_link: e.video_link, instructions: e.instructions, record_video: e.record_video, order_index: e.order_index,
        template_slot: e.template_slot, prescribed_rest: slot?.rest ?? e.prescribed_rest, ...next,
        // Set-by-set targets carry over unless the template changes the sets or reps
        set_plan: e.set_plan && next.prescribed_sets === e.prescribed_sets && next.prescribed_reps === e.prescribed_reps ? e.set_plan : null,
        warmup_sets: e.warmup_sets ?? [], superset: e.superset ?? null,
        coach_suggestion: suggestion,
        progressed_fields: progressedFields(e, next),
      };
    });
    if (rows.length) must(await sb.from("exercise_prescriptions").insert(rows));
  }

  // Schedule: same days; the promoted session takes the first session day
  const sessionDays = src.sessions.map((s) => src.schedule.find((d) => d.session_id === s.id)?.day_number).filter(Boolean).sort((a, b) => a! - b!) as number[];
  must(await sb.from("schedule_days").insert(
    Array.from({ length: 7 }, (_, i) => {
      const day = i + 1;
      const pos = sessionDays.indexOf(day);
      const prev = src.schedule.find((d) => d.day_number === day);
      return { week_id: newWeekId, day_number: day, mobility_set: prev?.mobility_set ?? null, session_id: pos >= 0 && order[pos] ? idMap.get(order[pos].id) : null };
    })
  ));

  await copyExtras(sb, newWeekId, src.cardio, src.mobility);

  // Mobility: progress every 4 weeks (Chirag's rule) — note when it's due
  const mobilityWeeksUnchanged = await weeksMobilityUnchanged(sb, src.week.program_id, src.week.week_number, src.mobility);
  if (mobilityWeeksUnchanged >= 4) notes.push(`Mobility routine unchanged for ${mobilityWeeksUnchanged} weeks: due a progression (sets, reps, hold time or a harder variant).`);

  if (notes.length) {
    const client = must(await sb.from("programs").select("client_id").eq("id", src.week.program_id).single()) as { client_id: string };
    must(await sb.from("coach_notes").insert(notes.map((body) => ({ client_id: client.client_id, week_id: newWeekId, kind: "suggestion", body, source: `Week ${number} draft` }))));
  }
  return newWeekId;
}

async function weeksMobilityUnchanged(sb: SB, programId: string, uptoWeek: number, current: Record<string, unknown>[]) {
  const sig = (rows: Record<string, unknown>[]) =>
    rows.map((m) => `${m.set_label}|${m.exercise_name}|${m.sets}|${m.reps}`).sort().join(";");
  const target = sig(current);
  const weeks = must(await sb.from("weeks").select("id, week_number").eq("program_id", programId).lte("week_number", uptoWeek).order("week_number", { ascending: false }).limit(12)) as { id: string; week_number: number }[];
  let count = 0;
  for (const w of weeks) {
    const rows = must(await sb.from("mobility_prescriptions").select("set_label, exercise_name, sets, reps").eq("week_id", w.id)) as Record<string, unknown>[];
    if (sig(rows) !== target) break;
    count++;
  }
  return count;
}

