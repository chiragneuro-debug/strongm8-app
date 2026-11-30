import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { arr, nullableInt, nullableStr, obj, oneOf, runJson, str, type JsonSchema } from "./claude";
import { buildContext, type ContextOpts } from "./context";
import { SYSTEM } from "./rules";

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
  exercises: { id: string; verdict: "Progress" | "Hold" | "Deload" | "Changed"; reasoning: string; sets: number | null; reps: string | null; weight: string | null; rest: string | null; swap_to: string | null }[];
  cardio: { id: string; verdict: "Progress" | "Hold" | "Reduce" | "Changed"; reasoning: string; duration: string | null; intensity: string | null }[];
  mobility: { id: string; verdict: "Hold" | "Progress" | "Change"; reasoning: string; sets: number | null; reps: string | null; swap_to: string | null }[];
};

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
});

export type WeeklyNote = { note: string; for_chirag: string; flags: string[] };
const NOTE_SCHEMA: JsonSchema = obj({
  note: str("The client-facing weekly progress note in Chirag's voice. 60-150 words. Plain text, short paragraphs or short lines, no headings, no markdown."),
  for_chirag: str("2-4 short lines for Chirag only: what the note is based on and anything he should check before approving."),
  flags: arr(str(), "Concerns for Chirag (not for the client). Empty if none."),
});

export type CallPrep = { headline: string; since_last_call: string[]; wins: string[]; concerns: string[]; ask: string[]; decide: string[] };
const CALL_SCHEMA: JsonSchema = obj({
  headline: str("One line: how this client is doing right now."),
  since_last_call: arr(str(), "What happened since the last call: training, cardio, weight, food, check-in. 3-6 bullets."),
  wins: arr(str(), "Things to praise. 0-3."),
  concerns: arr(str(), "Pain, skipped work, falling scores, restriction issues, payments, retests. 0-5."),
  ask: arr(str(), "Questions Chirag should ask on the call. 2-5."),
  decide: arr(str(), "Decisions to make on the call (e.g. progress a lift, change cardio, nutrition phase). 0-4."),
});

export type ProfileReview = { summary: string; block_review: { target: string; verdict: "met" | "partly" | "not_met"; evidence: string }[]; next_targets: string[]; flags: string[] };
const PROFILE_SCHEMA: JsonSchema = obj({
  summary: str("4-8 short lines for Chirag: the last 4 weeks of training, cardio, body weight, nutrition and adherence, and where the client stands against their goals."),
  block_review: arr(
    obj({ target: str("The block target, as written."), verdict: oneOf(["met", "partly", "not_met"]), evidence: str("The data behind the verdict.") }),
    "One entry per current 4-week block target. Empty if there are none."
  ),
  next_targets: arr(str(), "3-5 specific, measurable targets for the next 4 weeks, written for the client to read."),
  flags: arr(str(), "Anything Chirag should look at: retest due, restriction changes, adherence, phase change. Empty if none."),
});

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------
async function runDraft<T>(
  admin: Admin,
  row: { client_id: string; kind: DraftKind; week_id?: string | null; booking_id?: string | null },
  ctxOpts: ContextOpts,
  task: string,
  schema: JsonSchema,
  effort: "medium" | "high" = "high"
) {
  const { data: draft, error } = await admin.from("ai_drafts").insert({ ...row, status: "running", payload: {} }).select("id").single();
  if (error) throw new Error(error.message);
  try {
    const ctx = await buildContext(admin, row.client_id, ctxOpts);
    const { data, usage, model } = await runJson<T>({ system: SYSTEM, context: ctx.text, task, schema, effort });
    await admin.from("ai_drafts").update({ status: "proposed", payload: data as object, usage, model }).eq("id", draft.id);
    return { id: draft.id as string, data };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await admin.from("ai_drafts").update({ status: "failed", error: message.slice(0, 500) }).eq("id", draft.id);
    throw e;
  }
}

/** Reviews a draft week: Progress/Hold/Deload/Changed for every item, with reasons. */
export async function reviewWeek(admin: Admin, weekId: string) {
  const { data: w } = await admin.from("weeks").select("id, week_number, program_id, programs!inner ( client_id )").eq("id", weekId).single();
  if (!w) throw new Error("Week not found.");
  const clientId = (w.programs as unknown as { client_id: string }).client_id;
  const { data: prev } = await admin.from("weeks").select("id").eq("program_id", w.program_id).eq("status", "live").lt("week_number", w.week_number).order("week_number", { ascending: false }).limit(1).maybeSingle();
  return runDraft<WeekReview>(
    admin,
    { client_id: clientId, kind: "week_plan", week_id: weekId },
    { focusWeekId: prev?.id, weeksBack: 4, draftWeekId: weekId, library: true },
    `Review DRAFT Week ${w.week_number} for Chirag. Compare it with what the client actually did over the live weeks shown (last week matters most). For every draft exercise, cardio session and mobility drill, give a verdict and a short reason, and only fill in new values where you'd change the draft. Check every item against the health register. If last week's data is thin (little logged, no check-in), prefer Hold and say so.`,
    WEEK_SCHEMA
  );
}

/** Drafts the client-facing weekly progress note for one live week. */
export async function draftWeeklyNote(admin: Admin, clientId: string, weekId: string) {
  const { data: w } = await admin.from("weeks").select("week_number").eq("id", weekId).single();
  return runDraft<WeeklyNote>(
    admin,
    { client_id: clientId, kind: "weekly_summary", week_id: weekId },
    { focusWeekId: weekId, weeksBack: 4 },
    `Write the client's weekly progress note for Week ${w?.week_number}. Cover how the week went (sessions, cardio, consistency), body weight trend against their goal, one or two specific wins from their logs, and what to focus on next week. Only mention plan changes that are already decided in the data (e.g. a published next week or Chirag's notes); never invent new prescriptions. Never mention coach notes, the health register wording or anything private Chirag wrote.`,
    NOTE_SCHEMA,
    "medium"
  );
}

/** Prepares Chirag for a booked call. */
export async function draftCallPrep(admin: Admin, bookingId: string) {
  const { data: b } = await admin.from("bookings").select("id, client_id, call_type, starts_at").eq("id", bookingId).single();
  if (!b) throw new Error("Booking not found.");
  return runDraft<CallPrep>(
    admin,
    { client_id: b.client_id, kind: "call_prep", booking_id: b.id },
    { weeksBack: 3 },
    `Prepare Chirag for his ${b.call_type.replace(/_/g, " ")} call with this client at ${b.starts_at} (UTC). Focus on what's changed since their last call and what needs deciding.`,
    CALL_SCHEMA,
    "medium"
  );
}

/** The 4-weekly profile refresh: score the block, propose the next block's targets. */
export async function draftProfileReview(admin: Admin, clientId: string) {
  return runDraft<ProfileReview>(
    admin,
    { client_id: clientId, kind: "profile" },
    { weeksBack: 4 },
    `It's time for this client's 4-weekly profile refresh. Score each current block target against the data, summarise the block for Chirag, and propose the next 4-week block's targets.`,
    PROFILE_SCHEMA
  );
}
