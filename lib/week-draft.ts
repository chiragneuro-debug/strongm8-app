// Building next week's draft from the current week. Shared by the coach's
// browser ("Draft next week") and the server (the automatic weekly cycle),
// so it takes whichever Supabase client the caller has. Every new week starts
// as a DRAFT: clients only see a week once the coach approves it.

import { formStatuses, isProblem, mentions, problemSentences, videoRequest } from "@/lib/form-checks";
import { videoKey } from "@/lib/video";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  clientReps, defaultSessionDays, progressedFields, templateSlot, twoForTwo, topOfRange,
  type TemplateStructure,
} from "@/lib/progression";
import { cardioFromPlan, draftFromPlan, loadPlanPhase, planLabel, weekOfPhase, type CardioRow } from "@/lib/plan-week";
import { exerciseKey, toUnit, type Unit } from "@/lib/units";
import { pairAsWritten, unitIn } from "@/lib/logged-weight";
import { parseReps } from "@/lib/programming-tools";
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
  "id, session_id, pattern, exercise_name, prescribed_sets, prescribed_reps, prescribed_weight, prescribed_rest, video_link, instructions, coach_suggestion, record_video, video_reason, progressed_fields, order_index, template_slot, exercise_library_id, added_by_client, set_plan, warmup_sets, superset, rep_test";

export type Ex = {
  id: string; session_id: string; pattern: string | null; exercise_name: string; prescribed_sets: number | null;
  prescribed_reps: string | null; prescribed_weight: string | null; prescribed_rest: string | null; video_link: string | null;
  instructions: string | null; coach_suggestion: string | null; record_video: boolean; video_reason?: string | null; progressed_fields: string[];
  order_index: number; template_slot: string | null; exercise_library_id: string | null; added_by_client?: boolean;
  set_plan: SetTarget[] | null; warmup_sets: SetTarget[]; superset: string | null;
  /** Last set as many good reps as possible (1-2 short of failure), for a 1RM estimate */
  rep_test?: boolean;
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


// The date Chirag moved this week to (week_start_moves, migration 0049), or null
async function movedStartFor(sb: SB, programId: string, weekNumber: number): Promise<string | null> {
  const { data: p } = await sb.from("programs").select("client_id").eq("id", programId).maybeSingle();
  if (!p?.client_id) return null;
  const { data, error } = await sb.from("week_start_moves").select("starts_on").eq("client_id", p.client_id).eq("week_number", weekNumber).maybeSingle();
  return error ? null : ((data?.starts_on as string | undefined) ?? null);
}

/** The note on a draft that is only a copy while the phase review is due (lib/cycle.ts). Saving the plan rebuilds such a draft. */
export const WAITING_SOURCE = "Phase review";

type DraftedRow = {
  /** last week's exercise it carries on; null is an exercise new in the phase plan */
  e: Ex | null;
  exercise_name: string; pattern: string | null;
  prescribed_sets: number | null; prescribed_reps: string | null; prescribed_weight: string | null; prescribed_rest: string | null;
  keepSetPlan: boolean; suggestion: string | null;
  /** from the phase plan: the last set is a rep test (lib/plan-week.ts) */
  rep_test?: boolean;
};

/**
 * Next week's draft from a week. When a saved phase plan covers the new week,
 * its sets, reps and rest come from the plan, and its loads from the plan or,
 * where the plan's loads follow the logs, from last week's logs (lib/plan-week.ts);
 * otherwise from the template progression and the 2-for-2 check, as before.
 * `into` rebuilds a draft that already exists from the plan instead of adding
 * a week: its sessions and exercises are replaced, the rest of it stays.
 */
export async function draftNextWeek(sb: SB, weekId: string, opts: { into?: { id: string; week_number: number } } = {}) {
  const src = await loadWeek(sb, weekId);
  const into = opts.into ?? null;
  const number = into?.week_number ?? (await nextWeekNumber(sb, src.week.program_id));
  const { client_id: clientId } = must(await sb.from("programs").select("client_id").eq("id", src.week.program_id).single()) as { client_id: string };

  // The phase plan, when one covers the new week. None before migration 0053 is run.
  const phase = await loadPlanPhase(sb, clientId, number);
  if (into && !phase) throw new Error(`No saved phase plan covers Week ${number}.`);
  const planStarts = !!phase && number === phase.fromWeek;
  // A client on plans whose plan has run out: the draft is a copy until the next plan is saved
  const planEnded = !phase && !!(await loadPlanPhase(sb, clientId, src.week.week_number));

  // With a plan the template's own progression is off: the plan has the four weeks
  const tpl = !phase && src.week.template_id
    ? (must(await sb.from("templates").select("structure, phase").eq("id", src.week.template_id).maybeSingle()) as { structure: TemplateStructure; phase: string } | null)
    : null;
  const nextTw = !phase && src.week.template_week && src.week.template_week < 4 ? src.week.template_week + 1 : null;
  const notes: string[] = [];
  if (tpl && src.week.template_week === 4) notes.push("The 4-week template block ended last week: this week is a copy with no template progression. Start a new block when ready.");

  // Logged sets for this week (last set per exercise) and, for 2-for-2, the
  // previous time the same exercise name was done.
  const exIds = src.sessions.flatMap((s) => s.exercise_prescriptions.map((e) => e.id));
  const logged = exIds.length
    ? (must(await sb.from("logged_sets").select("exercise_prescription_id, set_number, reps_logged, weight_logged, weight_unit, session_date").in("exercise_prescription_id", exIds)) as { exercise_prescription_id: string; set_number: number; reps_logged: number | null; weight_logged: number | null; weight_unit: Unit | null }[])
    : [];
  const lastSet = (exId: string) => logged.filter((l) => l.exercise_prescription_id === exId).sort((a, b) => b.set_number - a.set_number)[0];
  const repsBy = new Map<string, (number | null)[]>();
  // The weight of each set as its prescription is written (one dumbbell of a pair) and in that text's unit: where the plan's loads follow the logs (lib/plan-week.ts)
  const textOf = new Map(src.sessions.flatMap((s) => s.exercise_prescriptions.map((e) => [e.id, e.prescribed_weight] as const)));
  const loadsBy = new Map<string, (number | null)[]>();
  for (const l of [...logged].sort((a, b) => a.set_number - b.set_number)) {
    repsBy.set(l.exercise_prescription_id, [...(repsBy.get(l.exercise_prescription_id) ?? []), l.reps_logged]);
    const text = textOf.get(l.exercise_prescription_id) ?? null;
    const unit: Unit = l.weight_unit === "lb" ? "lb" : "kg";
    const load = l.weight_logged == null || !(Number(l.weight_logged) > 0) ? null : toUnit(pairAsWritten({ weight_logged: Number(l.weight_logged), weight_unit: unit }, text), unit, unitIn(text) ?? unit);
    loadsBy.set(l.exercise_prescription_id, [...(loadsBy.get(l.exercise_prescription_id) ?? []), load]);
  }

  const prevWeekRow = must(await sb.from("weeks").select("id").eq("program_id", src.week.program_id).lt("week_number", src.week.week_number).order("week_number", { ascending: false }).limit(1)) as { id: string }[];
  const prevLastByName: Record<string, number | null> = {};
  // the week before, a set of the exercise fell under the bottom of its rep range
  const prevUnder: Record<string, boolean> = {};
  if (prevWeekRow[0]) {
    const prev = await loadWeek(sb, prevWeekRow[0].id);
    const pIds = prev.sessions.flatMap((s) => s.exercise_prescriptions.map((e) => e.id));
    const pLogged = pIds.length
      ? (must(await sb.from("logged_sets").select("exercise_prescription_id, set_number, reps_logged").in("exercise_prescription_id", pIds)) as { exercise_prescription_id: string; set_number: number; reps_logged: number | null }[])
      : [];
    for (const s of prev.sessions) for (const e of s.exercise_prescriptions) {
      const ls = pLogged.filter((l) => l.exercise_prescription_id === e.id).sort((a, b) => b.set_number - a.set_number)[0];
      if (ls) prevLastByName[e.exercise_name.trim().toLowerCase()] = ls.reps_logged;
      const low = parseReps(e.prescribed_reps)?.lo;
      if (low != null && pLogged.some((l) => l.exercise_prescription_id === e.id && l.reps_logged != null && l.reps_logged < low)) prevUnder[e.exercise_name.trim().toLowerCase()] = true;
    }
  }

  // Skipped-session reorder: a session with nothing logged (while others were) moves first
  const anyLogged = logged.length > 0;
  const skipped = anyLogged ? src.sessions.filter((s) => s.exercise_prescriptions.length && s.exercise_prescriptions.every((e) => !lastSet(e.id))) : [];
  const order = [...skipped, ...src.sessions.filter((s) => !skipped.includes(s))];
  if (skipped.length)
    notes.push(planStarts
      ? `Skipped last week: ${skipped.map((s) => s.label).join(", ")}. A new phase starts here, so the sessions are in the plan's order and the plan starts as written for them.`
      : `Skipped last week: ${skipped.map((s) => s.label).join(", ")}. Moved to the start of this week.${phase ? " The plan moves on for their exercises anyway: hold them if you'd rather." : ""}`);
  // A week with nothing logged gets no AI review, so the draft itself says the plan moved on
  if (phase && !anyLogged)
    notes.push(`Nothing was logged in Week ${src.week.week_number}. This draft takes week ${weekOfPhase(phase, number)} of the plan anyway: hold it, or repeat last week, if you'd rather.`);

  // Personal check-in questions carry forward; a pain question that scored 0
  // two check-ins running is dropped (the concern looks resolved). A rebuilt
  // draft keeps the questions it has.
  let checkin = asQuestions(src.week.checkin_questions);
  if (!into && checkin.some((q) => q.kind === "pain")) {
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

  // Form checks: which exercises need a video this week (lib/form-checks)
  const asOf = src.week.start_date ? addDays(src.week.start_date, 7) : new Date().toISOString().slice(0, 10);
  const video = await formCheckInputs(sb, src.week.program_id, src.week.id, src.week.start_date, exIds);
  if (video.unmatchedProblem) notes.push(`They flagged a problem with an exercise in their check-in but it doesn't name one this week ("${video.unmatchedProblem}"). Tick "Ask for a video" on it.`);

  // Every session and exercise of the new week: from the plan, or last week moved on by the template and 2-for-2
  const plan = phase ? draftFromPlan(phase, number, order, { anyLogged, logged: repsBy, before: prevLastByName, skipped: new Set(skipped.flatMap((s) => s.exercise_prescriptions.map((e) => e.id))), loads: loadsBy, under: prevUnder }) : null;
  if (plan) notes.push(...plan.notes);
  const exById = new Map(src.sessions.flatMap((s) => s.exercise_prescriptions.map((e) => [e.id, e] as const)));
  const sessById = new Map(src.sessions.map((s) => [s.id, s] as const));
  const copied = (e: Ex): DraftedRow => {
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
      e, exercise_name: e.exercise_name, pattern: e.pattern, ...next, prescribed_rest: slot?.rest ?? e.prescribed_rest,
      // Set-by-set targets carry over unless the template changes the sets or reps
      keepSetPlan: next.prescribed_sets === e.prescribed_sets && next.prescribed_reps === e.prescribed_reps,
      suggestion,
    };
  };
  const built: { from: Sess | null; rows: DraftedRow[] }[] = plan
    ? plan.sessions.map((s) => ({ from: s.from ? sessById.get(s.from) ?? null : null, rows: s.rows.map((r) => ({ ...r, e: r.from ? exById.get(r.from) ?? null : null })) }))
    : order.map((s) => ({ from: s, rows: s.exercise_prescriptions.map(copied) }));

  // Exercises new in the plan take their pattern and video from the library
  const lib = built.some((s) => s.rows.some((r) => !r.e))
    ? (must(await sb.from("exercise_library").select("id, name, pattern, video_url")) as { id: string; name: string; pattern: string | null; video_url: string | null }[])
    : [];
  const libOf = (name: string) => lib.find((l) => exerciseKey(l.name) === exerciseKey(name)) ?? null;

  // The days: last week's, or the draft's own when it is being rebuilt
  const kept = into ? (must(await sb.from("schedule_days").select("day_number, mobility_set, session_id").eq("week_id", into.id)) as typeof src.schedule) : [];
  const days = kept.length ? kept : src.schedule;
  const dayOfSession = new Map<string, number>();
  for (const d of [...days].sort((a, b) => a.day_number - b.day_number)) if (d.session_id && !dayOfSession.has(d.session_id)) dayOfSession.set(d.session_id, d.day_number);
  let sessionDays = kept.length
    ? Array.from(dayOfSession.values()).sort((a, b) => a - b)
    : (src.sessions.map((s) => src.schedule.find((d) => d.session_id === s.id)?.day_number).filter(Boolean).sort((a, b) => a! - b!) as number[]);
  if (sessionDays.length !== built.length && plan?.fromPlan) {
    if (sessionDays.length) notes.push(`The phase plan has ${built.length} session${built.length === 1 ? "" : "s"} a week; the week before had ${sessionDays.length}. The days were set again: check them.`);
    sessionDays = defaultSessionDays(built.length);
  }

  const newWeekId = into?.id ?? uuid();
  const phaseLabel = phase ? planLabel(phase, number, (src.week.phase_label as string | null) ?? null) : src.week.phase_label;
  if (into) {
    // The week itself stays (start day, check-in, concerns, mobility); its sessions are replaced
    must(await sb.from("weeks").update({ phase_label: phaseLabel, template_id: null, template_week: null }).eq("id", into.id));
    must(await sb.from("schedule_days").delete().eq("week_id", into.id));
    must(await sb.from("sessions").delete().eq("week_id", into.id));
    // Notes of the draft it replaces would only repeat
    must(await sb.from("coach_notes").update({ resolved_at: new Date().toISOString() }).eq("week_id", into.id).eq("kind", "suggestion").is("resolved_at", null).in("source", [`Week ${number} draft`, WAITING_SOURCE]));
  } else {
    must(await sb.from("weeks").insert({
      id: newWeekId, program_id: src.week.program_id, week_number: number, phase_label: phaseLabel, status: "draft",
      start_date: (await movedStartFor(sb, src.week.program_id, number)) ?? (src.week.start_date ? addDays(src.week.start_date, 7) : null),
      concerns: src.week.concerns, warmup_notes: src.week.warmup_notes, important_instructions: src.week.important_instructions ?? [],
      checkin_questions: checkin,
      template_id: nextTw ? src.week.template_id : null, template_week: nextTw,
    }));
  }

  const newIds: string[] = [];
  for (const [i, s] of built.entries()) {
    const sid = uuid();
    newIds.push(sid);
    // A session new in the plan takes the warm-up and cool-down of the one in its place last week
    const like = s.from ?? src.sessions[i] ?? null;
    must(await sb.from("sessions").insert({ id: sid, week_id: newWeekId, label: `Session ${i + 1}`, order_index: i, warmup: like?.warmup ?? null, cooldown: like?.cooldown ?? null }));
    const rows = s.rows.map((r, xi) => {
      const e = r.e;
      const l = e ? null : libOf(r.exercise_name);
      const next = { prescribed_sets: r.prescribed_sets, prescribed_reps: r.prescribed_reps, prescribed_weight: r.prescribed_weight };
      const k = videoKey(r.exercise_name);
      const reason = videoRequest({
        isNew: !video.seen.has(k),
        flagged: (!!e && video.flaggedIds.has(e.id)) || video.texts.some((t) => mentions(t, r.exercise_name)),
        status: video.statuses[k],
        asOf,
      });
      return {
        id: uuid(), session_id: sid, pattern: r.pattern ?? l?.pattern ?? null, exercise_name: r.exercise_name, exercise_library_id: e?.exercise_library_id ?? l?.id ?? null,
        video_link: e ? e.video_link : l?.video_url ?? null, instructions: e?.instructions ?? null, record_video: !!reason, video_reason: reason,
        // the plan's own order on its Week 1; otherwise the place it had
        order_index: plan?.fromPlan || !e ? xi : e.order_index,
        template_slot: phase ? null : e?.template_slot ?? null, prescribed_rest: r.prescribed_rest, ...next,
        // Set-by-set targets carry over unless the sets, reps or (with a plan) the load change
        set_plan: e?.set_plan && r.keepSetPlan ? e.set_plan : null,
        warmup_sets: e?.warmup_sets ?? [], superset: e?.superset ?? null,
        // never carried from last week: the plan ticks it on a block's last week only
        rep_test: !!r.rep_test,
        coach_suggestion: r.suggestion,
        progressed_fields: progressedFields(e ?? undefined, next),
      };
    });
    if (rows.length) must(await sb.from("exercise_prescriptions").insert(rows));
  }

  // Schedule: same days; the promoted session takes the first session day
  must(await sb.from("schedule_days").insert(
    Array.from({ length: 7 }, (_, i) => {
      const day = i + 1;
      const pos = sessionDays.indexOf(day);
      const prev = days.find((d) => d.day_number === day);
      return { week_id: newWeekId, day_number: day, mobility_set: prev?.mobility_set ?? null, session_id: pos >= 0 && newIds[pos] ? newIds[pos] : null };
    })
  ));

  // Cardio: last week's sessions, each with the plan's line for this week when the plan has one
  if (into) {
    const mine = must(await sb.from("cardio_prescriptions").select("id, mode, duration, intensity, order_index").eq("week_id", into.id)) as { id: string; mode: string | null; duration: string | null; intensity: string | null; order_index: number | null }[];
    const lines = cardioFromPlan(phase!, number, mine);
    for (const [i, line] of Array.from(lines.entries())) must(await sb.from("cardio_prescriptions").update({ duration: line.duration, intensity: line.intensity }).eq("id", mine[i].id));
  } else {
    const lines = phase ? cardioFromPlan(phase, number, src.cardio as unknown as CardioRow[]) : new Map<number, { duration: string | null; intensity: string | null }>();
    await copyExtras(sb, newWeekId, src.cardio.map((c, i) => (lines.has(i) ? { ...c, duration: lines.get(i)!.duration, intensity: lines.get(i)!.intensity } : c)), src.mobility);
  }

  // Mobility: progress every 4 weeks (Chirag's rule), unless the phase plan says keep it
  if (phase) {
    if (planStarts && phase.mobility.aim === "progress") notes.push(`Mobility: the phase plan says progress it this phase${phase.mobility.note.trim() ? ` (${phase.mobility.note.trim()})` : ""}. The routine here is still last week's.`);
  } else {
    const mobilityWeeksUnchanged = await weeksMobilityUnchanged(sb, src.week.program_id, src.week.week_number, src.mobility);
    if (mobilityWeeksUnchanged >= 4) notes.push(`Mobility routine unchanged for ${mobilityWeeksUnchanged} weeks: due a progression (sets, reps, hold time or a harder variant).`);
  }

  const rows = notes.map((body) => ({ client_id: clientId, week_id: newWeekId, kind: "suggestion", body, source: `Week ${number} draft` }));
  if (planEnded)
    rows.unshift({
      client_id: clientId, week_id: newWeekId, kind: "suggestion", source: WAITING_SOURCE,
      body: `The phase plan ended with Week ${src.week.week_number}, so this draft is a copy of that week. Save the next-phase plan in the phase review and this draft is rebuilt from it.`,
    });
  if (rows.length) must(await sb.from("coach_notes").insert(rows));
  return newWeekId;
}

/** A draft that is only a copy of the week before, waiting for the next-phase plan (and not dismissed as such). */
export async function waitsForPlan(sb: SB, weekId: string) {
  const { data } = await sb.from("coach_notes").select("id").eq("week_id", weekId).eq("kind", "suggestion").eq("source", WAITING_SOURCE).is("resolved_at", null).limit(1);
  return !!data?.length;
}

/**
 * Rebuilds a draft that already exists from the phase plan: its sessions and
 * exercises are replaced by the plan's column for that week (cardio lines
 * too). The week's start day, check-in questions, concerns and mobility stay.
 */
export async function redraftFromPlan(sb: SB, draftWeekId: string) {
  const w = must(await sb.from("weeks").select("id, program_id, week_number, status").eq("id", draftWeekId).single()) as { id: string; program_id: string; week_number: number; status: string };
  if (w.status === "live") throw new Error("This week is live. Only a draft can be rebuilt from the plan.");
  const prev = must(await sb.from("weeks").select("id").eq("program_id", w.program_id).lt("week_number", w.week_number).order("week_number", { ascending: false }).limit(1)) as { id: string }[];
  if (!prev[0]) throw new Error("There is no earlier week to build from.");
  return draftNextWeek(sb, prev[0].id, { into: { id: w.id, week_number: w.week_number } });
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


/**
 * What the form-check rules need: each exercise's latest verdict, the
 * exercises done in earlier weeks, and what the client flagged as a problem
 * in the week just finished (set notes, the check-in comment, call notes).
 */
export async function formCheckInputs(sb: SB, programId: string, weekId: string, weekStart: string | null, exIds: string[]) {
  const { client_id: clientId } = must(await sb.from("programs").select("client_id").eq("id", programId).single()) as { client_id: string };
  const since = weekStart ? addDays(weekStart, -1) : new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
  const [statuses, seenRows, notesRows, fbRows, callRows] = await Promise.all([
    formStatuses(sb, clientId),
    sb.from("sessions").select("exercise_prescriptions ( exercise_name ), weeks!inner ( program_id )").eq("weeks.program_id", programId),
    exIds.length ? sb.from("logged_sets").select("exercise_prescription_id, notes").in("exercise_prescription_id", exIds).not("notes", "is", null) : Promise.resolve({ data: [] }),
    sb.from("weekly_feedback").select("exercise_problems, exercise_problems_comment").eq("week_id", weekId),
    sb.from("call_notes").select("body").eq("client_id", clientId).gte("call_at", since),
  ]);
  const seen = new Set<string>();
  const names: string[] = [];
  for (const s of (seenRows.data ?? []) as { exercise_prescriptions: { exercise_name: string }[] }[])
    for (const e of s.exercise_prescriptions ?? []) {
      const k = videoKey(e.exercise_name);
      if (!seen.has(k)) names.push(e.exercise_name);
      seen.add(k);
    }
  const flaggedIds = new Set(((notesRows.data ?? []) as { exercise_prescription_id: string; notes: string | null }[]).filter((n) => isProblem(n.notes)).map((n) => n.exercise_prescription_id));
  const fb = ((fbRows.data ?? []) as { exercise_problems: boolean | null; exercise_problems_comment: string | null }[])[0];
  // The check-in's "problems with exercises" comment counts whole; call notes only where a sentence describes a problem
  const texts = [fb?.exercise_problems ? fb.exercise_problems_comment ?? "" : "", ...((callRows.data ?? []) as { body: string }[]).flatMap((c) => problemSentences(c.body))].filter(Boolean);
  const unmatchedProblem = fb?.exercise_problems && fb.exercise_problems_comment && !names.some((k) => mentions(fb.exercise_problems_comment!, k)) ? fb.exercise_problems_comment.slice(0, 160) : null;
  return { statuses, seen, flaggedIds, texts, unmatchedProblem };
}
