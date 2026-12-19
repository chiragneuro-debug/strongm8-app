import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { AI_MODEL_LIGHT, arr, nullableInt, nullableNum, nullableStr, obj, oneOf, runJson, str, submitBatchJson, type JsonSchema } from "./claude";
import { coachUserIds, notifyUser } from "@/lib/notify";
import { buildContext, istWhen, type ContextOpts } from "./context";
import { phaseFiguresText } from "./phase-figures";
import { SYSTEM } from "./rules";
import { syncCallNotes } from "@/lib/call-notes";
import { asQuestions, newQuestionId, type CheckinQuestion } from "@/lib/checkin";

// The five kinds of draft. Each saves an ai_drafts row: 'running' while
// Claude works, then 'proposed' (or 'failed' with the reason).

export type DraftKind = "week_plan" | "weekly_summary" | "call_prep" | "profile";

// ---------------------------------------------------------------------------
// Output shapes
// ---------------------------------------------------------------------------
export type WeekReview = {
  overall: string;
  flags: string[];
  client_note: string | null;
  exercises: { id: string; verdict: "Progress" | "Hold" | "Deload" | "Changed"; reasoning: string; sets: number | null; reps: string | null; weight: string | null; rest: string | null; swap_to: string | null; set_plan?: { reps: string | null; weight: string | null }[] | null }[];
  cardio: { id: string; verdict: "Progress" | "Hold" | "Reduce" | "Changed"; reasoning: string; duration: string | null; intensity: string | null }[];
  mobility: { id: string; verdict: "Hold" | "Progress" | "Change"; reasoning: string; sets: number | null; reps: string | null; swap_to: string | null }[];
  /** Personal check-in questions: keep, drop or add */
  checkin?: { action: "keep" | "drop" | "add"; id: string | null; text: string; kind: "pain" | "yesno" | "text"; reason: string }[];
  life_events?: LifeEventSuggestion[];
  /** Set by the app, not the model: was last week complete when this ran? */
  basis?: { complete: boolean; note: string; lastWeekId: string | null };
  /**
   * Set by the app: the check-in changes it wrote straight into the draft
   * (Chirag approves them with the week). Absent when Chirag had already
   * edited the questions himself, so they stayed suggestions.
   */
  checkin_applied?: {
    added: { id: string; text: string; reason: string }[];
    dropped: { id: string; text: string; kind: CheckinQuestion["kind"]; reason: string }[];
    result: CheckinQuestion[];
  };
};

export type LifeEventSuggestion = { kind: string; label: string; starts_on: string; ends_on: string | null; source: string };
const LIFE_EVENTS = arr(
  obj({
    kind: oneOf(["travel", "illness", "injury", "festival", "procedure", "work", "moved", "other"]),
    label: str("Short, e.g. 'Trip to Goa', 'Fever', 'Diwali'."),
    starts_on: str("YYYY-MM-DD"),
    ends_on: nullableStr("YYYY-MM-DD, or null for one day / unknown."),
    source: str("Where you saw it, e.g. 'chat 28 Nov', 'check-in W22'."),
  }),
  "Life events (travel, illness, injury, festivals, procedures, work stress, moving) mentioned in chat, check-ins or notes that are NOT already in the life events list. Only real, dated events. Empty if none."
);

const WEEK_SCHEMA: JsonSchema = obj({
  overall: str("3-6 short lines for Chirag: how last week went and the main changes you propose."),
  flags: arr(str(), "Anything Chirag must look at: pain, restriction conflicts, missing data, needs a push, retest due. Empty if none."),
  client_note: nullableStr("Optional 'New this week' message for the client in Chirag's voice (1-3 short sentences), or null."),
  exercises: arr(
    obj({
      id: str("The draft exercise id, exactly as given."),
      verdict: oneOf(["Progress", "Hold", "Deload", "Changed"]),
      reasoning: str("One or two sentences citing the client's data and the rule used."),
      sets: nullableInt("New sets, or null to keep the draft value."),
      reps: nullableStr("New reps in the client style, e.g. '8 to 10', or null to keep."),
      weight: nullableStr("New short weight value, e.g. '16 kg dumbbells', or null to keep."),
      rest: nullableStr("New rest, e.g. '90s', or null to keep."),
      swap_to: nullableStr("Exact exercise-library name to swap to, or null."),
      set_plan: {
        type: ["array", "null"],
        items: obj({ reps: nullableStr("Reps for this set, e.g. '8'."), weight: nullableStr("Weight for this set, e.g. '22.5 kg'.") }),
        description:
          "Per-set targets, one entry per working set, when the sets should differ (e.g. ramping up, a top set and back-off sets). If the draft exercise is already SET BY SET and you change its reps or weight, send the full new set_plan rather than reps/weight. Null to keep the draft's set structure.",
      },
    }),
    "One entry for every draft exercise."
  ),
  cardio: arr(
    obj({
      id: str(),
      verdict: oneOf(["Progress", "Hold", "Reduce", "Changed"]),
      reasoning: str(),
      duration: nullableStr("New duration, or null to keep."),
      intensity: nullableStr("New intensity, or null to keep."),
    }),
    "One entry for every draft cardio session."
  ),
  mobility: arr(
    obj({
      id: str(),
      verdict: oneOf(["Hold", "Progress", "Change"]),
      reasoning: str(),
      sets: nullableInt(),
      reps: nullableStr(),
      swap_to: nullableStr("Exact library name for a replacement drill, or null."),
    }),
    "One entry for every draft mobility drill."
  ),
  checkin: arr(
    obj({
      action: oneOf(["keep", "drop", "add"]),
      id: nullableStr("The existing question id for keep/drop, or null for add."),
      text: str("The question as the client will read it (for keep/drop, copy the existing text)."),
      kind: oneOf(["pain", "yesno", "text"]),
      reason: str("One short reason."),
    }),
    "The draft's personal check-in questions (YOUR CHECK-IN THIS WEEK): one entry per existing question (keep or drop), plus adds for new concerns. Usually 2-4 in total, never more than 4."
  ),
  life_events: LIFE_EVENTS,
});

export type WeeklyNote = { note: string; for_chirag: string; flags: string[] };
const NOTE_SCHEMA: JsonSchema = obj({
  note: str("The client-facing weekly progress note in Chirag's voice. 60-150 words. Plain text, short paragraphs or short lines, no headings, no markdown."),
  for_chirag: str("2-4 short lines for Chirag only: what the note is based on and anything he should check before approving."),
  flags: arr(str(), "Concerns for Chirag (not for the client). Empty if none."),
});

export type CallPrep = { headline: string; since_last_call: string[]; wins: string[]; concerns: string[]; ask: string[]; decide: string[]; life_events?: LifeEventSuggestion[] };
const CALL_SCHEMA: JsonSchema = obj({
  headline: str("One line: how this client is doing right now."),
  since_last_call: arr(str(), "What happened since the last call: training, cardio, weight, food, check-in. 3-6 bullets."),
  wins: arr(str(), "Things to praise. 0-3."),
  concerns: arr(str(), "Pain, skipped work, falling scores, restriction issues, payments, retests. 0-5."),
  ask: arr(str(), "Questions Chirag should ask on the call. 2-5."),
  decide: arr(str(), "Decisions to make on the call (e.g. progress a lift, change cardio, nutrition phase). 0-4."),
  life_events: LIFE_EVENTS,
});

/** What the AI suggests for one step of the phase review page. */
export type StepNote = { step: "training" | "weight_nutrition" | "cardio" | "mobility" | "tests" | "health"; note: string };
export type ProfileReview = {
  summary: string;
  block_review: { target: string; verdict: "met" | "partly" | "not_met"; evidence: string }[];
  next_targets: string[];
  flags: string[];
  // Since stage 5 of the phase review; drafts made before it don't have these
  steps?: StepNote[];
  next_phase?: { choice: "continue" | "switch"; phase: string; reason: string };
  /** drafts made before 19 December 2026: what to hold on Maintain, in words */
  maintain?: { exercise: string; reason: string }[];
  /** since 19 December 2026: what to maintain and what to hold, exercise by exercise; every other exercise is progressed */
  calls?: { exercise: string; call: "maintain" | "hold"; load: number | null; reason: string }[];
  phase_note?: string;
};
const PROFILE_SCHEMA: JsonSchema = obj({
  summary: str("4-8 short lines for Chirag: the phase's training, cardio, body weight, nutrition and adherence, and where the client stands against their goals."),
  block_review: arr(
    obj({ target: str("The block target, as written."), verdict: oneOf(["met", "partly", "not_met"]), evidence: str("The data behind the verdict.") }),
    "One entry per current block target. Empty if there are none."
  ),
  steps: arr(
    obj({
      step: oneOf(["training", "weight_nutrition", "cardio", "mobility", "tests", "health"]),
      note: str("1-2 short lines for Chirag: what the data of this phase says for this step and what you would decide (for cardio and mobility: maintain or progress, and how). Name the data."),
    }),
    "One entry for each of the six steps of the review, in this order. Say 'Nothing to go on' when the data is missing."
  ),
  next_phase: obj({
    choice: oneOf(["continue", "switch"]),
    phase: str("The training phase for the next 4 weeks: Muscular Endurance, Hypertrophy, Strength, Power, Rehab or Maintenance."),
    reason: str("1-2 lines: why continue this phase type or switch, from the client's goals, level, the phase's results and how long they have been in this phase type."),
  }),
  calls: arr(
    obj({
      exercise: str("The exercise name, exactly as written in the latest week."),
      call: oneOf(["maintain", "hold"], "maintain: frozen for the whole phase, same sets, reps, load and rest every week (pain, a health entry, an exercise being brought back, a deliberate focus elsewhere). hold: still progressed, but Week 1 starts at the load named instead of the load the app works out from the est. 1RM, and from Week 2 the load follows the logs as usual (technique to fix first, RIR 0 on the last sets, a stall, missed weeks)."),
      load: nullableNum("The load to maintain or to start at, as a bare number in the unit and the terms the exercise's weight is written in (one dumbbell, one side of the bar, the support on an assisted machine). null to keep the load it is on now, and for body weight, bands and timed work."),
      reason: str("One short line, 12 words at most, naming the data: 'Left kneecap discomfort after this lift in W25', 'RIR 0 on every set at 12.5 kg', 'Missed 3 of 4 weeks'. No instruction about the load: the load field says it."),
    }),
    "The exercises of the next phase's plan you would NOT simply progress: each one once, as maintain or hold. Every exercise not listed is progressed. Empty if none. Chirag reads this as a table and applies each line with a tap, so keep it to the exercises with a real reason."
  ),
  next_targets: arr(str(), "3-5 specific, measurable targets for the next 4 weeks, written for the client to read."),
  phase_note: str(
    "The phase note the client reads with Week 1 of the next phase, in Chirag's voice, first person: 4-6 short sentences. What went well in the phase just finished (one or two concrete results from their logs), what the next phase is for, and the one or two things to focus on. No targets list (they are shown beside it), no percentages of 1RM, no 'maintain' or 'progress' labels."
  ),
  flags: arr(str(), "Anything Chirag should look at: retest due, restriction changes, adherence, phase change. Empty if none."),
});

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------
/** A note to Chirag once a draft is ready (sent once per key). */
export type Notify = { key: string; title: string; body: string; url: string; /** sent instead if the draft fails */ bodyIfFailed?: string };

export async function notifyCoach(admin: Admin, n: Notify, failed = false) {
  const body = failed ? n.bodyIfFailed : n.body;
  if (!body) return;
  for (const uid of await coachUserIds(admin)) {
    await notifyUser(admin, uid, "messages", { title: n.title, body, url: n.url, tag: n.key }, { once: n.key, emailNow: { subject: n.title, lines: [body], button: "Open" } }).catch(() => {});
  }
}

/**
 * How a draft runs. Button presses run now; automatic drafts nobody is waiting
 * on (batch: true) are queued at half price and finished by lib/ai/batch.ts.
 */
export type RunMode = { batch?: boolean; notify?: Notify };

/** Saved with a queued draft (in payload._pending) so it can be finished later. */
export type Pending = { batch_id: string; extra?: Record<string, unknown>; notify?: Notify };

type DraftRow = { client_id: string; kind: DraftKind; week_id?: string | null; booking_id?: string | null };

async function runDraft<T>(
  admin: Admin,
  row: DraftRow,
  ctxOpts: ContextOpts,
  task: string,
  schema: JsonSchema,
  o: { effort?: "medium" | "high"; model?: string; extra?: Record<string, unknown> } & RunMode = {}
) {
  const { data: draft, error } = await admin.from("ai_drafts").insert({ ...row, status: "running", payload: {} }).select("id").single();
  if (error) throw new Error(error.message);
  try {
    const ctx = await buildContext(admin, row.client_id, ctxOpts);
    const req = { system: SYSTEM, context: ctx.text, task, schema, effort: o.effort ?? "high", model: o.model };
    if (o.batch) {
      const pending: Pending = { batch_id: await submitBatchJson(draft.id, req), extra: o.extra, notify: o.notify };
      await admin.from("ai_drafts").update({ payload: { _pending: pending } }).eq("id", draft.id);
      return { id: draft.id as string, data: null, queued: true as const };
    }
    const out = await runJson<T>(req);
    const data = await finishDraft<T>(admin, { id: draft.id, ...row }, out, o.extra, o.notify);
    return { id: draft.id as string, data, queued: false as const };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await admin.from("ai_drafts").update({ status: "failed", error: message.slice(0, 500) }).eq("id", draft.id);
    throw e;
  }
}

/**
 * Saves a finished draft and does what follows it: life events the AI found,
 * the week review's check-in changes, and the note to Chirag.
 */
export async function finishDraft<T>(
  admin: Admin,
  row: DraftRow & { id: string },
  out: { data: T; usage: Record<string, unknown>; model: string },
  extra?: Record<string, unknown>,
  notify?: Notify
) {
  const data = { ...(out.data as object), ...(extra ?? {}) } as T;
  await admin.from("ai_drafts").update({ status: "proposed", payload: data as object, usage: out.usage, model: out.model }).eq("id", row.id);
  if (row.kind === "week_plan" || row.kind === "call_prep") await saveSuggestedEvents(admin, row.client_id, (data as { life_events?: LifeEventSuggestion[] }).life_events);
  if (row.kind === "week_plan" && row.week_id) await applyCheckin(admin, row.week_id, row.id, data as WeekReview);
  if (notify) {
    // A weekly note published in the meantime needs no review
    const published = row.kind === "weekly_summary" && row.week_id
      ? (await admin.from("weekly_notes").select("id").eq("client_id", row.client_id).eq("week_id", row.week_id).maybeSingle()).data
      : null;
    if (!published) await notifyCoach(admin, notify);
  }
  return data;
}

/** Reviews a draft week: Progress/Hold/Deload/Changed for every item, with reasons. */
export async function reviewWeek(admin: Admin, weekId: string, mode: RunMode = {}) {
  const { data: w } = await admin.from("weeks").select("id, week_number, program_id, programs!inner ( client_id )").eq("id", weekId).single();
  if (!w) throw new Error("Week not found.");
  const clientId = (w.programs as unknown as { client_id: string }).client_id;
  const { data: prev } = await admin.from("weeks").select("id").eq("program_id", w.program_id).eq("status", "live").lt("week_number", w.week_number).order("week_number", { ascending: false }).limit(1).maybeSingle();
  const basis = await weekBasis(admin, clientId, prev?.id ?? null);
  await syncCallNotes(admin, { clientId, days: 14 }).catch(() => null); // latest Meet notes first
  const res = await runDraft<WeekReview>(
    admin,
    { client_id: clientId, kind: "week_plan", week_id: weekId },
    { focusWeekId: prev?.id, weeksBack: 4, draftWeekId: weekId, library: true },
    `Review DRAFT Week ${w.week_number} for Chirag. Read the Google Meet call notes first: decisions Chirag made on a call override your own suggestions. Compare the draft with what the client actually did over the live weeks shown (last week matters most). For every draft exercise, cardio session and mobility drill, give a verdict and a short reason, and only fill in new values where you'd change the draft. For Progress or Deload, choose from the progression and deload options in your rules to suit the client's level and phase (load, reps, sets or rest), and name the option in the reason. If the draft says PHASE PLAN, its numbers are Chirag's plan for this week: check each planned step against the logs as your phase-plan rule says, keep maintained exercises as they are, and suggest leaving the plan only for a reason. Check every item against the health register. If last week's data is thin (little logged, no check-in), prefer Hold and say so. Exercises marked SET BY SET have per-set targets: compare each logged set with its own target, and when you change one, send the whole set_plan. Review the personal check-in questions too: keep those for concerns still open, drop resolved ones (confirmed on a call, or pain-free for 2 weeks), add questions for new concerns (pain questions ask for 0-10 and the exercise; medical follow-ups like BP, GP/physio visits, blood results are fine; no diagnoses). You only suggest: nothing you write changes the draft (Chirag applies your suggestions himself), except the check-in questions. So write flags and reasons as suggestions ("Suggest swapping X for Y", "Consider…"), never as if done ("I swapped", "I've reduced").`,
    WEEK_SCHEMA,
    // medium (7 Dec): about a third cheaper than high; still Opus, the plan matters most
    { effort: "medium", extra: { basis }, ...mode }
  );
  return res;
}

/**
 * Writes the review's check-in changes straight into the draft: drops and adds.
 * The draft is hidden from the client, so Chirag still approves them with the
 * week. Skipped when he has changed the questions since the AI last set them,
 * so a re-review never undoes his edits (the changes then stay suggestions).
 */
async function applyCheckin(admin: Admin, weekId: string, draftId: string, review: WeekReview) {
  const changes = (review.checkin ?? []).filter((c) => c.action !== "keep");
  if (!changes.length) return;
  const [{ data: wk }, { data: earlier }] = await Promise.all([
    admin.from("weeks").select("status, checkin_questions").eq("id", weekId).single(),
    admin.from("ai_drafts").select("payload").eq("week_id", weekId).eq("kind", "week_plan").neq("id", draftId).order("created_at", { ascending: false }),
  ]);
  if (!wk || wk.status !== "draft") return;
  const current = asQuestions(wk.checkin_questions);
  const lastApplied = ((earlier ?? []) as { payload: WeekReview | null }[]).find((d) => d.payload?.checkin_applied)?.payload?.checkin_applied;
  const same = (a: CheckinQuestion[], b: CheckinQuestion[]) => JSON.stringify(a.map((q) => [q.id, q.text.trim(), q.kind])) === JSON.stringify(b.map((q) => [q.id, q.text.trim(), q.kind]));
  if (lastApplied && !same(current, lastApplied.result)) return; // Chirag has edited them since

  const dropIds = new Set(changes.filter((c) => c.action === "drop" && c.id).map((c) => c.id!));
  const dropped = current.filter((q) => dropIds.has(q.id)).map((q) => ({ id: q.id, text: q.text, kind: q.kind, reason: changes.find((c) => c.id === q.id)?.reason ?? "" }));
  const kept = current.filter((q) => !dropIds.has(q.id));
  const norm = (t: string) => t.trim().toLowerCase();
  const added: { id: string; text: string; reason: string }[] = [];
  const result = [...kept];
  for (const c of changes.filter((x) => x.action === "add" && x.text.trim())) {
    if (result.length >= 5 || result.some((q) => norm(q.text) === norm(c.text))) continue;
    const q = { id: newQuestionId(), text: c.text.trim(), kind: c.kind };
    result.push(q);
    added.push({ id: q.id, text: q.text, reason: c.reason });
  }
  if (!added.length && !dropped.length) return;
  await admin.from("weeks").update({ checkin_questions: result }).eq("id", weekId).eq("status", "draft");
  await admin.from("ai_drafts").update({ payload: { ...review, checkin_applied: { added, dropped, result } } }).eq("id", draftId);
}

/** Is last week complete (week over, or client finished it, and check-in in)? */
export async function weekBasis(admin: Admin, clientId: string, weekId: string | null): Promise<NonNullable<WeekReview["basis"]>> {
  if (!weekId) return { complete: true, note: "no earlier week", lastWeekId: null };
  const [{ data: wk }, { data: fb }] = await Promise.all([
    admin.from("weeks").select("start_date, client_completed_at").eq("id", weekId).maybeSingle(),
    admin.from("weekly_feedback").select("id").eq("client_id", clientId).eq("week_id", weekId).maybeSingle(),
  ]);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const end = wk?.start_date ? new Date(Date.parse(wk.start_date + "T12:00:00Z") + 6 * 86400000).toISOString().slice(0, 10) : null;
  const over = !!wk?.client_completed_at || (end != null && end < today);
  const missing = [!over ? "week not over" : null, !fb ? "no check-in" : null].filter(Boolean);
  return { complete: missing.length === 0, note: missing.join(", ") || "complete", lastWeekId: weekId };
}

/**
 * True when the client logged nothing at all in the live week before this
 * draft: no sets, no sessions marked done, no cardio, no mobility, no check-in.
 * Automatic reviews skip such drafts (Chirag, 7 Dec): there's nothing to
 * review against. False when there's no earlier week, or if a check fails.
 */
export async function lastWeekEmpty(admin: Admin, draftWeekId: string) {
  const { data: w } = await admin.from("weeks").select("week_number, program_id, programs!inner ( client_id )").eq("id", draftWeekId).maybeSingle();
  if (!w) return false;
  const clientId = (w.programs as unknown as { client_id: string }).client_id;
  const { data: prev } = await admin
    .from("weeks")
    .select("id, start_date")
    .eq("program_id", w.program_id)
    .eq("status", "live")
    .lt("week_number", w.week_number)
    .order("week_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!prev) return false;
  const { data: sessions, error } = await admin.from("sessions").select("id, exercise_prescriptions ( id )").eq("week_id", prev.id);
  if (error) return false;
  const ss = (sessions ?? []) as { id: string; exercise_prescriptions: { id: string }[] }[];
  const exIds = ss.flatMap((s) => s.exercise_prescriptions.map((e) => e.id));
  const end = prev.start_date ? new Date(Date.parse(prev.start_date + "T12:00:00Z") + 6 * 86400000).toISOString().slice(0, 10) : null;
  const none = Promise.resolve({ count: 0, error: null });
  const head = { count: "exact" as const, head: true };
  const checks = await Promise.all([
    exIds.length ? admin.from("logged_sets").select("id", head).in("exercise_prescription_id", exIds) : none,
    ss.length ? admin.from("session_completions").select("session_id", head).eq("client_id", clientId).in("session_id", ss.map((s) => s.id)) : none,
    admin.from("weekly_feedback").select("id", head).eq("client_id", clientId).eq("week_id", prev.id),
    admin.from("mobility_logs").select("id", head).eq("client_id", clientId).eq("week_id", prev.id),
    prev.start_date && end ? admin.from("mobility_logs").select("id", head).eq("client_id", clientId).gte("log_date", prev.start_date).lte("log_date", end) : none,
    prev.start_date && end ? admin.from("cardio_logs").select("id", head).eq("client_id", clientId).gte("log_date", prev.start_date).lte("log_date", end) : none,
  ]);
  // Fail open: if any check errors, treat the week as not empty and review as usual
  if (checks.some((c) => c.error)) return false;
  return checks.every((c) => !c.count);
}

/** AI-found life events go in as 'suggested' for Chirag to confirm; never duplicates. */
export async function saveSuggestedEvents(admin: Admin, clientId: string, events: LifeEventSuggestion[] | undefined) {
  const valid = (events ?? []).filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.starts_on) && (!e.ends_on || /^\d{4}-\d{2}-\d{2}$/.test(e.ends_on)));
  if (!valid.length) return;
  const { data: have } = await admin.from("life_events").select("kind, starts_on, label").eq("client_id", clientId);
  const seen = new Set((have ?? []).map((h) => `${h.kind}:${h.starts_on}`));
  const rows = valid
    .filter((e) => !seen.has(`${e.kind}:${e.starts_on}`))
    .map((e) => ({ client_id: clientId, kind: e.kind, label: e.label.slice(0, 80), starts_on: e.starts_on, ends_on: e.ends_on && e.ends_on >= e.starts_on ? e.ends_on : null, status: "suggested", source: `AI: ${e.source}`.slice(0, 120) }));
  if (rows.length) await admin.from("life_events").insert(rows);
}

/** Drafts the client-facing weekly progress note for one live week. */
export async function draftWeeklyNote(admin: Admin, clientId: string, weekId: string, mode: RunMode = {}) {
  const { data: w } = await admin.from("weeks").select("week_number").eq("id", weekId).single();
  await syncCallNotes(admin, { clientId, days: 14 }).catch(() => null);
  return runDraft<WeeklyNote>(
    admin,
    { client_id: clientId, kind: "weekly_summary", week_id: weekId },
    { focusWeekId: weekId, weeksBack: 4 },
    `Write the client's weekly progress note for Week ${w?.week_number}. Cover how the week went (sessions, cardio, consistency), body weight trend against their goal, one or two specific wins from their logs, and what to focus on next week. Only mention plan changes that are already decided in the data (e.g. a published next week or Chirag's notes); never invent new prescriptions. Never mention coach notes, call notes, the health register wording or anything private Chirag wrote; you may reflect decisions he told the client on a call.`,
    NOTE_SCHEMA,
    { effort: "medium", model: AI_MODEL_LIGHT, ...mode }
  );
}

/** Prepares Chirag for a booked call. */
export async function draftCallPrep(admin: Admin, bookingId: string, mode: RunMode = {}) {
  const { data: b } = await admin.from("bookings").select("id, client_id, call_type, starts_at").eq("id", bookingId).single();
  if (!b) throw new Error("Booking not found.");
  await syncCallNotes(admin, { clientId: b.client_id, days: 21 }).catch(() => null);
  const res = await runDraft<CallPrep>(
    admin,
    { client_id: b.client_id, kind: "call_prep", booking_id: b.id },
    { weeksBack: 3 },
    ["start", "assessment"].includes(b.call_type)
      ? `Prepare Chirag for his ${b.call_type === "start" ? "Start" : "assessment"} call with this new client at ${istWhen(b.starts_at)}: the call where he goes through their assessment and agrees their first plan. Use the Onboarding section: summarise who they are and their goals, their test results against the norms (strengths and weak spots), anything in their health answers, injuries or results that should shape the plan or needs a question, gaps in what they've sent, and a suggested starting point for Week 1 (level, days a week from their availability, main focus, what to be careful with). Bloods and DEXA may come later (by Week 4); don't treat them as missing unless marked required.`
      : b.call_type === "hello"
        ? `Prepare Chirag for a 10-minute hello call with this person at ${istWhen(b.starts_at)}, before their fitness tests. Keep it short: who they are, their goals, anything in their health answers worth a question.`
        : `Prepare Chirag for his ${b.call_type.replace(/_/g, " ")} call with this client at ${istWhen(b.starts_at)}. Focus on what's changed since their last call and what needs deciding.`,
    CALL_SCHEMA,
    { effort: "medium", model: AI_MODEL_LIGHT, ...mode }
  );
  return res;
}

/**
 * The phase review: score the targets, propose the next phase's.
 * `phase` is the phase that has just finished (lib/phase-clock.ts); without it
 * Chirag has asked for a review of the last 4 weeks as they stand.
 */
export async function draftProfileReview(
  admin: Admin,
  clientId: string,
  mode: RunMode & { phase?: { title: string; fromWeek: number; toWeek: number; lastWeekId: string } | null } = {}
) {
  const { phase, ...run } = mode;
  await syncCallNotes(admin, { clientId, days: 35 }).catch(() => null);
  const what = phase
    ? `It's time for this client's phase review: ${phase.title} (${phase.fromWeek === phase.toWeek ? `week ${phase.toWeek}` : `weeks ${phase.fromWeek} to ${phase.toWeek}`}) has just finished.`
    : `Chirag has asked for a review of this client's last 4 weeks. Their current phase may not be finished yet.`;
  // The review page's own Training figures, so the draft reads the phase the same way
  const figures = phase ? await phaseFiguresText(admin, clientId, phase) : null;
  return runDraft<ProfileReview>(
    admin,
    // The phase's last week is saved with the draft, so each phase gets one automatic review
    { client_id: clientId, kind: "profile", week_id: phase?.lastWeekId ?? null },
    { weeksBack: 4, focusWeekId: phase?.lastWeekId },
    `${what} Chirag does this review on his own, step by step: consistency, training, weight and nutrition, goals, challenges, cardio, mobility, tests, health, then the plan for the next phase, then the targets and a short note for the client. Score each current block target against the data, summarise the phase for Chirag, give your suggestion for each step, say whether to continue this phase type or switch and which exercises you would maintain or hold in the next phase's plan (every other one is progressed), propose the targets for the next 4 weeks, and draft the phase note. You only suggest: Chirag sets the plan himself.${figures ? `\n\n${figures}` : ""}`,
    PROFILE_SCHEMA,
    { model: AI_MODEL_LIGHT, ...run }
  );
}
