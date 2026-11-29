"use client";

// Coach-side program building. Runs in the coach's browser with the coach's
// login; RLS gives the coach full access. Every new week starts as a DRAFT —
// clients only ever see a week once the coach approves it.

import { createClient } from "@/lib/supabase/client";
import {
  clientReps, defaultSessionDays, progressedFields, progressedSimple, templateSlot, twoForTwo, topOfRange,
  type TemplateStructure,
} from "@/lib/progression";

type SB = ReturnType<typeof createClient>;
const uuid = () => crypto.randomUUID();

function addDays(date: string, n: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

const EX_COLS =
  "id, session_id, pattern, exercise_name, prescribed_sets, prescribed_reps, prescribed_weight, prescribed_rest, video_link, instructions, coach_suggestion, record_video, progressed_fields, order_index, template_slot, exercise_library_id, added_by_client";

type Ex = {
  id: string; session_id: string; pattern: string | null; exercise_name: string; prescribed_sets: number | null;
  prescribed_reps: string | null; prescribed_weight: string | null; prescribed_rest: string | null; video_link: string | null;
  instructions: string | null; coach_suggestion: string | null; record_video: boolean; progressed_fields: string[];
  order_index: number; template_slot: string | null; exercise_library_id: string | null; added_by_client?: boolean;
};
type Sess = { id: string; label: string; order_index: number; warmup: string | null; cooldown: string | null; exercise_prescriptions: Ex[] };

async function loadWeek(sb: SB, weekId: string) {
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

async function nextWeekNumber(sb: SB, programId: string) {
  const rows = must(await sb.from("weeks").select("week_number").eq("program_id", programId).order("week_number", { ascending: false }).limit(1)) as { week_number: number }[];
  return (rows[0]?.week_number ?? 0) + 1;
}

// Insert cardio/mobility copies for a new week (progression highlights reset)
async function copyExtras(sb: SB, newWeekId: string, cardio: Record<string, unknown>[], mobility: Record<string, unknown>[]) {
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

// ---------------------------------------------------------------------------
// New 4-week block from a template
// ---------------------------------------------------------------------------
export async function createBlockFromTemplate(clientId: string, templateId: string, startDate: string | null) {
  const sb = createClient();
  const tpl = must(await sb.from("templates").select("id, level, phase, days_per_week, structure").eq("id", templateId).single()) as {
    id: string; level: string; phase: string; days_per_week: number; structure: TemplateStructure;
  };
  const wk1 = tpl.structure.weeks.find((w) => w.week === 1);
  if (!wk1) throw new Error("Template has no week 1");

  // Active program: reuse or create
  let program = must(await sb.from("programs").select("id").eq("client_id", clientId).eq("is_active", true).maybeSingle()) as { id: string } | null;
  if (!program) {
    program = must(await sb.from("programs").insert({
      client_id: clientId, template_base: tpl.level, current_phase: tpl.phase, days_per_week: tpl.days_per_week,
      template_id: tpl.id, start_date: startDate, is_active: true,
    }).select("id").single()) as { id: string };
  } else {
    must(await sb.from("programs").update({ template_base: tpl.level, current_phase: tpl.phase, days_per_week: tpl.days_per_week, template_id: tpl.id }).eq("id", program.id));
  }

  const number = await nextWeekNumber(sb, program.id);
  // Carry over from the latest week: exercise choices per pattern, mobility, cardio, notes
  const prevRow = must(await sb.from("weeks").select("id").eq("program_id", program.id).lt("week_number", number).order("week_number", { ascending: false }).limit(1)) as { id: string }[];
  const prev = prevRow[0] ? await loadWeek(sb, prevRow[0].id) : null;

  const weekId = uuid();
  must(await sb.from("weeks").insert({
    id: weekId, program_id: program.id, week_number: number, phase_label: tpl.phase, status: "draft",
    start_date: startDate ?? (prev?.week.start_date ? addDays(prev.week.start_date, 7) : null),
    concerns: (prev?.week.concerns as string) ?? null,
    important_instructions: (prev?.week.important_instructions as string[]) ?? [],
    template_id: tpl.id, template_week: 1,
  }));

  const sessionIds: string[] = [];
  for (const [si, ts] of wk1.sessions.entries()) {
    const sid = uuid();
    sessionIds.push(sid);
    const prevSession = prev?.sessions[si];
    must(await sb.from("sessions").insert({
      id: sid, week_id: weekId, label: `Session ${si + 1}`, order_index: si,
      warmup: prevSession?.warmup ?? "5 minutes of jogging/cycling/brisk walking/rope skipping",
      cooldown: prevSession?.cooldown ?? "Perform static stretching relevant to the muscle groups trained.",
    }));
    // Reuse the previous week's exercise for the same pattern (nth occurrence) in this session
    const used: Record<string, number> = {};
    const rows = ts.slots.map((slot, xi) => {
      const nth = (used[slot.pattern] = (used[slot.pattern] ?? 0) + 1);
      const candidates = prevSession?.exercise_prescriptions.filter((e) => (e.pattern ?? "").toLowerCase() === slot.pattern.toLowerCase()) ?? [];
      const carry = candidates[nth - 1];
      return {
        id: uuid(), session_id: sid, order_index: xi, template_slot: `${si}:${xi}`,
        pattern: slot.pattern, exercise_name: carry?.exercise_name ?? "",
        exercise_library_id: carry?.exercise_library_id ?? null, video_link: carry?.video_link ?? null,
        instructions: carry?.instructions ?? null, prescribed_weight: carry?.prescribed_weight ?? null,
        prescribed_sets: parseInt(slot.sets, 10) || null, prescribed_reps: clientReps(slot.reps), prescribed_rest: slot.rest,
        record_video: true, progressed_fields: [],
      };
    });
    must(await sb.from("exercise_prescriptions").insert(rows));
  }

  // Schedule: keep the previous layout if the session count matches, else defaults
  const days = defaultSessionDays(sessionIds.length);
  const prevByDay = new Map(prev?.schedule.map((d) => [d.day_number, d]) ?? []);
  const prevSessionDays = prev ? prev.sessions.map((s) => prev.schedule.find((d) => d.session_id === s.id)?.day_number) : [];
  const sameShape = prev && prev.sessions.length === sessionIds.length && prevSessionDays.every((d) => d);
  const sessionDay = sameShape ? (prevSessionDays as number[]) : days;
  must(await sb.from("schedule_days").insert(
    Array.from({ length: 7 }, (_, i) => {
      const day = i + 1;
      const idx = sessionDay.indexOf(day);
      return {
        week_id: weekId, day_number: day,
        session_id: idx >= 0 ? sessionIds[idx] : null,
        mobility_set: prevByDay.get(day)?.mobility_set ?? (idx >= 0 ? "A" : "B"),
      };
    })
  ));

  if (prev) await copyExtras(sb, weekId, prev.cardio, prev.mobility);
  return weekId;
}

// ---------------------------------------------------------------------------
// Duplicate a week as next week's draft, applying the template progression,
// the 2-for-2 check and the skipped-session reorder.
// ---------------------------------------------------------------------------
export async function duplicateWeekWithProgression(weekId: string) {
  const sb = createClient();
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

  const newWeekId = uuid();
  must(await sb.from("weeks").insert({
    id: newWeekId, program_id: src.week.program_id, week_number: number, phase_label: src.week.phase_label, status: "draft",
    start_date: src.week.start_date ? addDays(src.week.start_date, 7) : null,
    concerns: src.week.concerns, warmup_notes: src.week.warmup_notes, important_instructions: src.week.important_instructions ?? [],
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

// ---------------------------------------------------------------------------
// Save an edited week (upsert everything; delete what was removed)
// ---------------------------------------------------------------------------
export type EditableWeek = {
  id: string;
  week_number: number;
  phase_label: string | null;
  start_date: string | null;
  concerns: string | null;
  warmup_notes: string | null;
  important_instructions: string[];
  client_note: string | null;
  sessions: { id: string; label: string; order_index: number; warmup: string | null; cooldown: string | null; exercises: Omit<Ex, "session_id">[] }[];
  schedule: { day_number: number; mobility_set: "A" | "B" | null; session_id: string | null }[];
  cardio: { id: string; day_number: number | null; mode: string; type: string | null; duration: string | null; work_rest: string | null; intensity: string | null; instructions: string | null; order_index: number; progressed_fields: string[] }[];
  mobility: { id: string; set_label: "A" | "B"; set_note: string | null; exercise_name: string; sets: number | null; reps: string | null; video_link: string | null; order_index: number; progressed_fields: string[] }[];
};

export type PrevWeekForCompare = {
  exercises: { session_index: number; template_slot: string | null; exercise_name: string; prescribed_sets: number | null; prescribed_reps: string | null; prescribed_weight: string | null }[];
  cardio: { day_number: number | null; mode: string; duration: string | null }[];
  mobility: { set_label: string; exercise_name: string; sets: number | null; reps: string | null }[];
} | null;

// Green highlights: compare each value with the same item last week
export function applyProgressions(w: EditableWeek, prev: PrevWeekForCompare): EditableWeek {
  if (!prev) return w;
  return {
    ...w,
    sessions: w.sessions.map((s, si) => ({
      ...s,
      exercises: s.exercises.map((e) => {
        const match =
          prev.exercises.find((p) => e.template_slot && p.template_slot === e.template_slot && p.exercise_name.trim().toLowerCase() === e.exercise_name.trim().toLowerCase()) ??
          prev.exercises.find((p) => p.session_index === si && p.exercise_name.trim().toLowerCase() === e.exercise_name.trim().toLowerCase()) ??
          prev.exercises.find((p) => p.exercise_name.trim().toLowerCase() === e.exercise_name.trim().toLowerCase());
        return { ...e, progressed_fields: progressedFields(match, e) };
      }),
    })),
    cardio: w.cardio.map((c) => {
      const match = prev.cardio.find((p) => p.day_number === c.day_number && p.mode === c.mode) ?? prev.cardio.find((p) => p.mode === c.mode);
      return { ...c, progressed_fields: progressedSimple(match, c, ["duration"]) };
    }),
    mobility: w.mobility.map((m) => {
      const match = prev.mobility.find((p) => p.set_label === m.set_label && p.exercise_name === m.exercise_name);
      return { ...m, progressed_fields: progressedSimple(match, m, ["sets", "reps"]) };
    }),
  };
}

export async function saveWeek(w: EditableWeek, original: { sessionIds: string[]; exerciseIds: string[]; cardioIds: string[]; mobilityIds: string[] }) {
  const sb = createClient();
  must(await sb.from("weeks").update({
    phase_label: w.phase_label, start_date: w.start_date, concerns: w.concerns, warmup_notes: w.warmup_notes,
    important_instructions: w.important_instructions.filter((x) => x.trim()), client_note: w.client_note,
  }).eq("id", w.id));

  const keepS = new Set(w.sessions.map((s) => s.id));
  const keepE = new Set(w.sessions.flatMap((s) => s.exercises.map((e) => e.id)));
  const keepC = new Set(w.cardio.map((c) => c.id));
  const keepM = new Set(w.mobility.map((m) => m.id));

  // Removals first (exercises before sessions)
  const delE = original.exerciseIds.filter((id) => !keepE.has(id));
  if (delE.length) must(await sb.from("exercise_prescriptions").delete().in("id", delE));
  const delC = original.cardioIds.filter((id) => !keepC.has(id));
  if (delC.length) must(await sb.from("cardio_prescriptions").delete().in("id", delC));
  const delM = original.mobilityIds.filter((id) => !keepM.has(id));
  if (delM.length) must(await sb.from("mobility_prescriptions").delete().in("id", delM));
  // Clear schedule links before removing sessions
  must(await sb.from("schedule_days").upsert(w.schedule.map((d) => ({ week_id: w.id, ...d, session_id: d.session_id && keepS.has(d.session_id) ? d.session_id : null })), { onConflict: "week_id,day_number" }));
  const delS = original.sessionIds.filter((id) => !keepS.has(id));
  if (delS.length) must(await sb.from("sessions").delete().in("id", delS));

  if (w.sessions.length) {
    must(await sb.from("sessions").upsert(w.sessions.map((s, i) => ({ id: s.id, week_id: w.id, label: s.label, order_index: i, warmup: s.warmup, cooldown: s.cooldown }))));
  }
  const exRows = w.sessions.flatMap((s) => s.exercises.map((e, i) => ({ ...e, session_id: s.id, order_index: i })));
  if (exRows.length) must(await sb.from("exercise_prescriptions").upsert(exRows));
  // Schedule again now that new sessions exist
  must(await sb.from("schedule_days").upsert(w.schedule.map((d) => ({ week_id: w.id, ...d })), { onConflict: "week_id,day_number" }));
  if (w.cardio.length) must(await sb.from("cardio_prescriptions").upsert(w.cardio.map((c, i) => ({ ...c, week_id: w.id, order_index: i }))));
  if (w.mobility.length) must(await sb.from("mobility_prescriptions").upsert(w.mobility.map((m, i) => ({ ...m, week_id: w.id, order_index: i }))));
}

export async function approveWeek(weekId: string, clientId: string, weekNumber: number) {
  const sb = createClient();
  must(await sb.from("weeks").update({ status: "live", published_at: new Date().toISOString() }).eq("id", weekId));
  must(await sb.from("clients").update({ current_week: weekNumber }).eq("id", clientId));
  must(await sb.from("coach_notes").insert({ client_id: clientId, week_id: weekId, kind: "timeline", body: `Week ${weekNumber} approved and live.` }));
}

export async function unpublishWeek(weekId: string) {
  const sb = createClient();
  must(await sb.from("weeks").update({ status: "draft" }).eq("id", weekId));
}

export async function deleteDraft(weekId: string) {
  const sb = createClient();
  must(await sb.from("weeks").delete().eq("id", weekId).neq("status", "live"));
}
