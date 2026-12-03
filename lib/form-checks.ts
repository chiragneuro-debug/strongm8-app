// Form checks: when to ask a client for an exercise video (Chirag, 2026-12-03).
//  1. A new exercise (not in any earlier week of their program)
//  2. One they said was a problem: a set note, the weekly check-in, or the call
//  3. One whose form was last checked more than 4 weeks ago (or never)
//  + one whose last review said "needs improvement", until it's approved
// Each reviewed video has a verdict (approved / needs_work); an exercise's
// status is its latest verdict. Works with any Supabase client.

import { videoKey } from "@/lib/video";

export type FormVerdict = "approved" | "needs_work";
export type FormStatus = { verdict: FormVerdict; week: number | null; note: string | null; at: string };
export type VideoReason = "new" | "flagged" | "needs_work" | "due";

export const RECHECK_DAYS = 28;
const DAY = 86400000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySB = { from: (t: string) => any };

/** Each exercise's latest verdict, keyed by its loose name (videoKey). */
export async function formStatuses(sb: AnySB, clientId: string): Promise<Record<string, FormStatus>> {
  const { data } = await sb
    .from("media_uploads")
    .select("form_exercise, form_verdict, form_note, form_week, reviewed_at")
    .eq("client_id", clientId)
    .not("form_verdict", "is", null)
    .order("reviewed_at", { ascending: false })
    .limit(500);
  const out: Record<string, FormStatus> = {};
  for (const r of (data ?? []) as { form_exercise: string | null; form_verdict: FormVerdict; form_note: string | null; form_week: number | null; reviewed_at: string }[]) {
    if (!r.form_exercise) continue;
    const k = videoKey(r.form_exercise);
    if (!out[k]) out[k] = { verdict: r.form_verdict, week: r.form_week, note: r.form_note, at: r.reviewed_at };
  }
  return out;
}

// Words that mark a note as a problem with the exercise
const PROBLEM = /\b(pain\w*|hurt\w*|ache\w*|aching|sore|discomfort|tweak\w*|strain\w*|pinch\w*|click\w*|pop\w*|struggl\w*|difficult\w*|hard to|awkward|unstable|wobbl\w*|form|technique|wrong|not sure|unsure|felt (it )?in my|niggle\w*|injur\w*|uncomfortable)\b/i;
const EQUIPMENT = /^(dumbbell|db|barbell|bb|cable|machine|kettlebell|kb|smith|band|banded|ez bar|trap bar)\s+/;

export const isProblem = (text: string | null | undefined) => !!text && PROBLEM.test(text);

/** Does the text mention this exercise? ("bench press" counts for "Dumbbell Bench Press") */
export function mentions(text: string, name: string) {
  const t = ` ${videoKey(text)} `;
  const k = videoKey(name);
  const short = k.replace(EQUIPMENT, "");
  return (k.length > 2 && t.includes(` ${k} `)) || (short.length > 4 && short.includes(" ") && t.includes(` ${short} `));
}

/** Sentences from free text that describe a problem (for matching exercise names). */
export function problemSentences(text: string | null | undefined) {
  if (!text) return [];
  return text.split(/(?<=[.!?\n])\s+|\n+/).filter((s) => isProblem(s));
}

/** Rules 1–3 (+ needs work): why to ask for a video this week, or null. */
export function videoRequest(o: { isNew: boolean; flagged: boolean; status: FormStatus | undefined; asOf: string }): VideoReason | null {
  if (o.status?.verdict === "needs_work") return "needs_work";
  if (o.flagged) return "flagged";
  if (o.isNew && !o.status) return "new";
  if (!o.status || Date.parse(o.asOf) - Date.parse(o.status.at) > RECHECK_DAYS * DAY) return "due";
  return null;
}

/**
 * What the client sees on an exercise. A review since the week was drafted
 * wins: an approval clears a "needs work" request, and a fresh approval
 * (this past week) answers this week's request.
 */
const clean = (note: string | null | undefined) => note?.trim().replace(/[.!\s]+$/, "") || null;

export function formLine(ex: { exercise_name: string; record_video: boolean; video_reason?: string | null }, status: FormStatus | undefined, now = Date.now()) {
  const fresh = status?.verdict === "approved" && now - Date.parse(status.at) < 7 * DAY;
  const approvedNow = status?.verdict === "approved" && (ex.video_reason === "needs_work" || fresh);
  if (ex.record_video && !approvedNow) {
    const reason = status?.verdict === "needs_work" ? "needs_work" : ex.video_reason;
    const text =
      reason === "new" ? "New exercise: film one set so Chirag can check your form."
      : reason === "flagged" ? "You mentioned a problem with this one: film one set so Chirag can take a look."
      : reason === "needs_work" ? `Form needs improvement${clean(status?.note) ? `: ${clean(status?.note)}` : ""}. Film one set so Chirag can see how it's going.`
      : reason === "due" ? `Time for a form check${status?.week ? ` (last approved in Week ${status.week})` : ""}: film one set.`
      : "Chirag has asked you to record this exercise.";
    return { kind: "ask" as const, text };
  }
  if (status?.verdict === "needs_work") return { kind: "needs_work" as const, text: `Form needs improvement${status.note ? `: ${status.note}` : ""}` };
  if (status?.verdict === "approved") return { kind: "approved" as const, text: `✓ Form approved${status.week ? ` in Week ${status.week}` : ""}` };
  return null;
}

/** Approved, and no rule asks for a video: the client is asked before sending one anyway. */
export function approvedNoVideoNeeded(ex: { exercise_name: string; record_video: boolean; video_reason?: string | null }, status: FormStatus | undefined) {
  return formLine(ex, status)?.kind === "approved" ? { week: status!.week } : null;
}

export const REASON_LABEL: Record<VideoReason, string> = { new: "new exercise", flagged: "they flagged a problem", needs_work: "form needs improvement", due: "form check due (4+ weeks)" };
