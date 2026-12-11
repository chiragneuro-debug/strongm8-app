// Personal check-in questions (Chirag, 2026-11-30): "YOUR CHECK-IN THIS WEEK",
// 2-4 questions per client under the 9 standard ones, drawn from their
// concerns. Pain questions ask for a 0-10 score and the exercise it happened on.
// They live on the week; a draft copies them from the week before.

export type CheckinKind = "pain" | "yesno" | "text";
export type CheckinQuestion = { id: string; text: string; kind: CheckinKind };
export type CheckinAnswer = { value: number | boolean | string | null; exercise?: string | null; comment?: string | null };
export type CheckinAnswers = Record<string, CheckinAnswer>;

export const CHECKIN_SOFT_MAX = 4;

/**
 * Question 3 of the standard check-in asks for the days mobility was done
 * (Chirag, 2026-12-11; migration 0054). The older yes / partly / no answer is
 * still saved beside it, worked out here: every planned day = yes, some = partly.
 */
export function mobilityTri(days: number, planned: number): "yes" | "partly" | "no" {
  if (days <= 0) return "no";
  return planned > 0 && days < planned ? "partly" : "yes";
}
/** "5 of 7 days", or "3 days" when the plan sets no mobility days. */
export const mobilityDaysText = (days: number, planned: number) => (planned > 0 ? `${Math.min(days, planned)} of ${planned} days` : `${days} day${days === 1 ? "" : "s"}`);

export const KIND_LABEL: Record<CheckinKind, string> = { pain: "Pain 0-10", yesno: "Yes / no", text: "Short answer" };

export const newQuestionId = () => `q_${Math.random().toString(36).slice(2, 9)}`;

export function asQuestions(x: unknown): CheckinQuestion[] {
  if (!Array.isArray(x)) return [];
  return x
    .filter((q): q is CheckinQuestion => !!q && typeof q === "object" && typeof (q as CheckinQuestion).id === "string" && typeof (q as CheckinQuestion).text === "string")
    .map((q) => ({ id: q.id, text: q.text, kind: (["pain", "yesno", "text"] as const).includes(q.kind) ? q.kind : "text" }));
}

export function asAnswers(x: unknown): CheckinAnswers {
  return x && typeof x === "object" && !Array.isArray(x) ? (x as CheckinAnswers) : {};
}

/** True when the client has answered it (a short answer may be left empty). */
export function answered(q: CheckinQuestion, a: CheckinAnswer | undefined) {
  if (q.kind === "text") return true;
  return a != null && a.value != null && a.value !== "";
}

/** "3/10 on Goblet squat", "Yes", "…" */
export function answerText(q: CheckinQuestion, a: CheckinAnswer | undefined) {
  if (!a || a.value == null || a.value === "") return "Not answered";
  const v = q.kind === "pain" ? `${a.value}/10${a.exercise ? ` on ${a.exercise}` : ""}` : q.kind === "yesno" ? (a.value ? "Yes" : "No") : String(a.value);
  return a.comment ? `${v} (${a.comment})` : v;
}

/**
 * Pain questions that scored 0 in each of the last two check-ins that answered
 * them: the concern looks resolved, so the next draft drops them.
 * `history` is newest first.
 */
export function painFreeTwoWeeks(questions: CheckinQuestion[], history: CheckinAnswers[]) {
  return questions.filter((q) => {
    if (q.kind !== "pain") return false;
    const scores = history.map((h) => h[q.id]?.value).filter((v) => v != null && v !== "").slice(0, 2);
    return scores.length === 2 && scores.every((v) => Number(v) === 0);
  });
}
