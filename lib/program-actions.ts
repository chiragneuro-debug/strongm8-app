"use client";

// Coach-side program building. Runs in the coach's browser with the coach's
// login; RLS gives the coach full access. Every new week starts as a DRAFT —
// clients only ever see a week once the coach approves it.

import { createClient } from "@/lib/supabase/client";
import type { CheckinQuestion } from "@/lib/checkin";
import {
  clientReps, defaultSessionDays, progressedFields, progressedSimple, templateSlot,
  type TemplateStructure,
} from "@/lib/progression";
import { mentions, videoRequest } from "@/lib/form-checks";
import { videoKey } from "@/lib/video";
import { addDays, copyExtras, draftNextWeek, formCheckInputs, loadWeek, must, nextWeekNumber, uuid, type Ex, type SB } from "@/lib/week-draft";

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

  // Form checks for exercises carried over (blank slots get them when Chirag picks the exercise)
  const video = prev ? await formCheckInputs(sb, program.id, prev.week.id, prev.week.start_date as string | null, prev.sessions.flatMap((s) => s.exercise_prescriptions.map((e) => e.id))) : null;
  const asOf = startDate ?? new Date().toISOString().slice(0, 10);
  const reasonFor = (name: string) => {
    if (!name) return null;
    const k = videoKey(name);
    return videoRequest({ isNew: !video?.seen.has(k), flagged: !!video?.texts.some((t) => mentions(t, name)), status: video?.statuses[k], asOf });
  };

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
        ...(() => {
          const flaggedSet = !!carry && !!video?.flaggedIds.has(carry.id);
          const r = flaggedSet ? "flagged" : reasonFor(carry?.exercise_name ?? "");
          return { record_video: carry ? !!r : true, video_reason: carry ? r : null };
        })(),
        progressed_fields: [],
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
  return draftNextWeek(createClient(), weekId);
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
  checkin_questions: CheckinQuestion[];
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
    checkin_questions: w.checkin_questions.filter((q) => q.text.trim()).map((q) => ({ ...q, text: q.text.trim() })),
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

// The client's current week is their latest live week (what the Today and Plan
// screens show). Set from the weeks themselves, so unpublishing a week or
// approving an older one never leaves the label pointing at the wrong week.
async function syncCurrentWeek(sb: SB, clientId: string) {
  const { data } = await sb
    .from("weeks")
    .select("week_number, programs!inner ( client_id, is_active )")
    .eq("programs.client_id", clientId)
    .eq("programs.is_active", true)
    .eq("status", "live")
    .order("week_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  must(await sb.from("clients").update({ current_week: (data?.week_number as number | undefined) ?? null }).eq("id", clientId));
}

export async function approveWeek(weekId: string, clientId: string, weekNumber: number) {
  const sb = createClient();
  must(await sb.from("weeks").update({ status: "live", published_at: new Date().toISOString() }).eq("id", weekId));
  await syncCurrentWeek(sb, clientId);
  // Remember the nutrition phase this week ran in, for the phase history (no-op until migration 0050 is run)
  const { data: c } = await sb.from("clients").select("nutrition_phase").eq("id", clientId).maybeSingle();
  if (c?.nutrition_phase) await sb.from("weeks").update({ nutrition_phase: c.nutrition_phase }).eq("id", weekId);
  must(await sb.from("coach_notes").insert({ client_id: clientId, week_id: weekId, kind: "timeline", body: `Week ${weekNumber} approved and live.` }));
}

export async function unpublishWeek(weekId: string) {
  const sb = createClient();
  const { data: w } = await sb.from("weeks").select("week_number, programs!inner ( client_id )").eq("id", weekId).single();
  must(await sb.from("weeks").update({ status: "draft" }).eq("id", weekId));
  const clientId = (w?.programs as unknown as { client_id: string } | null)?.client_id;
  if (clientId) {
    await syncCurrentWeek(sb, clientId);
    must(await sb.from("coach_notes").insert({ client_id: clientId, week_id: weekId, kind: "timeline", body: `Week ${w!.week_number} unpublished (back to a draft).` }));
  }
}

/** The "ask them to book a call" tick on a draft (sent when it's published) */
export async function setAskToBook(weekId: string, on: boolean) {
  const sb = createClient();
  must(await sb.from("weeks").update({ ask_to_book: on }).eq("id", weekId));
}

export async function deleteDraft(weekId: string) {
  const sb = createClient();
  must(await sb.from("weeks").delete().eq("id", weekId).neq("status", "live"));
}
