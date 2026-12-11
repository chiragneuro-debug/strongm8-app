"use client";

import { useEffect, useRef, useState } from "react";
import { clearDraft, readDraft, writeDraft } from "@/lib/draft-store";
import { useRouter } from "next/navigation";
import { flush, pendingRow, saveRow } from "@/lib/outbox";
import { checkinSent } from "@/app/actions/checkin";
import { answered as personalAnswered, mobilityTri, type CheckinAnswer, type CheckinAnswers, type CheckinQuestion } from "@/lib/checkin";
import AutoTextarea from "@/components/auto-textarea";

export type FeedbackValues = {
  resistance_done: Tri | null;
  resistance_comment: string | null;
  cardio_done: Tri | null;
  cardio_comment: string | null;
  mobility_done: Tri | null;
  /** days mobility was done, 0 to 7: asked in place of mobility_done once the column exists (migration 0054) */
  mobility_days: number | null;
  mobility_comment: string | null;
  exercise_problems: boolean | null;
  exercise_problems_comment: string | null;
  weight_goal_progress: boolean | null;
  weight_goal_comment: string | null;
  performance: number | null;
  performance_comment: string | null;
  sleep: number | null;
  sleep_comment: string | null;
  energy: number | null;
  energy_comment: string | null;
  anything_else: string | null;
};
type Tri = "yes" | "partly" | "no";
// Supplements (Chirag, 2026-12-08): asked of everyone; "none" = nothing prescribed
type Supp = Tri | "none";
export type SupplementValues = { supplements_taken: Supp | null; supplements_comment: string | null };

const EMPTY: FeedbackValues = {
  resistance_done: null, resistance_comment: null, cardio_done: null, cardio_comment: null,
  mobility_done: null, mobility_days: null, mobility_comment: null, exercise_problems: null, exercise_problems_comment: null,
  weight_goal_progress: null, weight_goal_comment: null, performance: null, performance_comment: null,
  sleep: null, sleep_comment: null, energy: null, energy_comment: null, anything_else: null,
};

// The 9 questions from the WEEKLY FEEDBACK table, in the same order.
type Q =
  | { kind: "tri"; field: "resistance_done" | "cardio_done" | "mobility_done"; comment: keyof FeedbackValues; text: string }
  | { kind: "days"; field: "mobility_days"; comment: keyof FeedbackValues; text: string }
  | { kind: "bool"; field: "exercise_problems" | "weight_goal_progress"; comment: keyof FeedbackValues; text: string; askWhenYes?: boolean }
  | { kind: "rating"; field: "performance" | "sleep" | "energy"; comment: keyof FeedbackValues; text: string };

const QUESTIONS: Q[] = [
  { kind: "tri", field: "resistance_done", comment: "resistance_comment", text: "Did you complete all resistance training sessions?" },
  { kind: "tri", field: "cardio_done", comment: "cardio_comment", text: "Did you complete all cardio sessions?" },
  { kind: "tri", field: "mobility_done", comment: "mobility_comment", text: "Did you do mobility training this week?" },
  { kind: "bool", field: "exercise_problems", comment: "exercise_problems_comment", text: "Did you face any problems with any of the exercises?", askWhenYes: true },
  { kind: "bool", field: "weight_goal_progress", comment: "weight_goal_comment", text: "Did you make any progress towards your weight goal this week?" },
  { kind: "rating", field: "performance", comment: "performance_comment", text: "How would you rate your performance this week?" },
  { kind: "rating", field: "sleep", comment: "sleep_comment", text: "How would you rate your sleep this week?" },
  { kind: "rating", field: "energy", comment: "energy_comment", text: "How would you rate your energy levels this week?" },
];
// Question 3 as a number of days (Chirag, 2026-12-11)
const MOBILITY_DAYS: Q = { kind: "days", field: "mobility_days", comment: "mobility_comment", text: "On how many days did you do your mobility routine this week?" };

function Choice<T extends string | boolean | number>({
  options,
  value,
  onChange,
}: {
  options: { label: string; value: T }[];
  value: T | null;
  onChange: (v: T) => void;
}) {
  return (
    <div className="mt-2 flex gap-2">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`flex-1 rounded-xl py-2.5 text-sm font-medium ${
            value === o.value ? "bg-navy text-white" : "border border-line bg-white text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function FeedbackForm({
  clientId,
  weekId,
  initial,
  suggested,
  personal = [],
  personalInitial = {},
  exercises = [],
  supplements,
  mobilityDays,
}: {
  clientId: string;
  weekId: string;
  initial: FeedbackValues | null;
  suggested: Partial<FeedbackValues>;
  personal?: CheckinQuestion[];
  personalInitial?: CheckinAnswers;
  exercises?: string[];
  /** Missing until the supplements columns exist on the server (migration 0039) */
  supplements?: SupplementValues | null;
  /** Missing until mobility_days exists on the server (migration 0054): the yes / partly / no question is asked instead */
  mobilityDays?: { planned: number };
}) {
  const router = useRouter();
  const key = `feedback:${weekId}`;
  // A first check-in starts with questions 1–3 filled in from the logs
  const askDays = mobilityDays !== undefined;
  const questions = askDays ? QUESTIONS.map((q) => (q.field === "mobility_done" ? MOBILITY_DAYS : q)) : QUESTIONS;
  const prefill: Partial<FeedbackValues> = initial ? {} : Object.fromEntries(Object.entries(suggested).filter(([, x]) => x != null));
  // A check-in sent before the days question existed starts it from the days ticked
  if (askDays && initial && initial.mobility_days == null && suggested.mobility_days != null) prefill.mobility_days = suggested.mobility_days;
  const [v, setV] = useState<FeedbackValues>(() => {
    const start = { ...EMPTY, ...prefill, ...(initial ?? {}) };
    if (start.mobility_days == null && prefill.mobility_days != null) start.mobility_days = prefill.mobility_days;
    return start;
  });
  const prefilled = new Set(Object.keys(prefill));
  const [openComments, setOpenComments] = useState<Set<string>>(
    () => new Set(QUESTIONS.filter((q) => initial?.[q.comment]).map((q) => q.comment as string))
  );
  const [sent, setSent] = useState(false);
  const [pa, setPa] = useState<CheckinAnswers>(personalInitial);
  const askSupps = supplements !== undefined;
  const [sv, setSv] = useState<SupplementValues>(supplements ?? { supplements_taken: null, supplements_comment: null });
  const [suppComment, setSuppComment] = useState(!!supplements?.supplements_comment);
  const setAnswer = (id: string, patch: Partial<CheckinAnswer>) => setPa((cur) => ({ ...cur, [id]: { ...(cur[id] ?? { value: null }), ...patch } }));

  useEffect(() => {
    const p = pendingRow(key);
    if (p) {
      const { checkin_answers, supplements_taken, supplements_comment, ...rest } = p as Partial<FeedbackValues> & Partial<SupplementValues> & { checkin_answers?: CheckinAnswers };
      setV((cur) => ({ ...cur, ...rest }));
      if (supplements_taken !== undefined) setSv({ supplements_taken: supplements_taken ?? null, supplements_comment: supplements_comment ?? null });
      if (checkin_answers) setPa(checkin_answers);
    }
  }, [key]);

  // Half-filled answers survive leaving the screen (the workout, another tab)
  const draftKey = `checkin:${weekId}`;
  const restored = useRef(false);
  useEffect(() => {
    const d = readDraft<{ v: FeedbackValues; pa: CheckinAnswers; open: string[]; sv?: SupplementValues }>(draftKey);
    if (d) {
      // Merged, so a draft saved before a question existed keeps that question's starting answer
      setV((cur) => ({ ...cur, ...d.v, mobility_days: d.v.mobility_days ?? cur.mobility_days }));
      setPa(d.pa);
      if (d.sv) setSv(d.sv);
      setOpenComments(new Set(d.open));
    }
    restored.current = true;
  }, [draftKey]);
  useEffect(() => {
    if (!restored.current || sent) return;
    writeDraft(draftKey, { v, pa, open: Array.from(openComments), sv });
  }, [draftKey, v, pa, openComments, sent, sv]);

  const set = <K extends keyof FeedbackValues>(k: K, val: FeedbackValues[K]) => setV((cur) => ({ ...cur, [k]: val }));
  const total = questions.length + (askSupps ? 1 : 0);
  const answered = questions.filter((q) => v[q.field] != null).length + (askSupps && sv.supplements_taken ? 1 : 0);
  const personalLeft = personal.filter((q) => !personalAnswered(q, pa[q.id])).length;
  const ready = answered === total && personalLeft === 0;
  // Numbering: 8 standard, supplements, then "anything else", then personal ones
  const elseNo = questions.length + (askSupps ? 2 : 1);

  function submit() {
    const row: Record<string, unknown> = { client_id: clientId, week_id: weekId, submitted_at: new Date().toISOString() };
    for (const [k, val] of Object.entries(v)) row[k] = typeof val === "string" ? val.trim() || null : val;
    // The yes / partly / no answer is still saved, worked out from the days, for everything that reads it
    if (askDays) row.mobility_done = v.mobility_days == null ? null : mobilityTri(v.mobility_days, mobilityDays.planned);
    else delete row.mobility_days;
    if (askSupps) {
      row.supplements_taken = sv.supplements_taken;
      row.supplements_comment = sv.supplements_comment?.trim() || null;
    }
    if (personal.length) {
      const clean: CheckinAnswers = {};
      for (const q of personal) {
        const a = pa[q.id];
        if (!a) continue;
        clean[q.id] = {
          value: typeof a.value === "string" ? a.value.trim() || null : a.value,
          ...(a.exercise?.trim() ? { exercise: a.exercise.trim() } : {}),
          ...(a.comment?.trim() ? { comment: a.comment.trim() } : {}),
        };
      }
      row.checkin_answers = clean;
    }
    saveRow("weekly_feedback", row, "client_id,week_id", key);
    clearDraft(draftKey);
    // Tell Chirag once it's on the server (offline: the 15-minute job does it later)
    flush()
      .then(() => (pendingRow(key) === undefined ? checkinSent(weekId) : undefined))
      .catch(() => {});
    setSent(true);
    window.scrollTo({ top: 0 });
  }

  if (sent) {
    return (
      <div className="rounded-2xl border border-line bg-white p-6 text-center">
        <p className="text-lg font-bold text-ink">Thanks! Check-in sent.</p>
        <p className="mt-1 text-sm text-muted">Chirag will go through it before your weekly call.</p>
        <div className="mt-5 flex justify-center gap-4">
          <button onClick={() => setSent(false)} className="text-sm font-medium text-navy">
            Edit answers
          </button>
          <button onClick={() => router.push("/today")} className="rounded-xl bg-navy px-4 py-2 text-sm font-medium text-white">
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 pb-6">
      {questions.map((q, i) => {
        const showComment =
          openComments.has(q.comment as string) || (q.kind === "bool" && q.askWhenYes && v[q.field] === true);
        return (
          <section key={q.field} className="rounded-2xl border border-line bg-white p-4">
            <p className="text-sm font-semibold text-ink">
              <span className="mr-1.5 text-muted">{i + 1}.</span>
              {q.text}
            </p>

            {(q.kind === "tri" || q.kind === "days") && prefilled.has(q.field) && v[q.field] === prefill[q.field] && (
              <p className="mt-1 text-xs text-muted">Filled in from what you {q.kind === "days" ? "ticked" : "logged"}. Change it if that&apos;s not right.</p>
            )}
            {q.kind === "days" && (
              <>
                {mobilityDays && mobilityDays.planned > 0 && (
                  <p className="mt-1 text-xs text-muted">Your plan has it on {mobilityDays.planned === 7 ? "every day" : `${mobilityDays.planned} day${mobilityDays.planned === 1 ? "" : "s"}`} this week.</p>
                )}
                <div className="mt-2 grid grid-cols-4 gap-1.5" role="radiogroup" aria-label={q.text}>
                  {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => {
                    const on = v.mobility_days === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => set("mobility_days", n)}
                        className={`rounded-xl border py-2.5 text-base font-semibold ${on ? "border-navy bg-navy text-white" : "border-line bg-white text-ink"}`}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            {q.kind === "tri" && (
              <Choice
                options={[
                  { label: "Yes", value: "yes" as Tri },
                  { label: "Partly", value: "partly" as Tri },
                  { label: "No", value: "no" as Tri },
                ]}
                value={v[q.field]}
                onChange={(val) => set(q.field, val)}
              />
            )}
            {q.kind === "bool" && (
              <Choice
                options={[
                  { label: "Yes", value: true },
                  { label: "No", value: false },
                ]}
                value={v[q.field]}
                onChange={(val) => set(q.field, val)}
              />
            )}
            {q.kind === "rating" && (
              <div className="mt-2">
                <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={q.text}>
                  {[1, 2, 3, 4, 5].map((n) => {
                    const cur = v[q.field] as number | null;
                    const on = cur != null && Math.round(cur) === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => set(q.field, n as never)}
                        className={`rounded-xl border py-2.5 text-base font-semibold ${on ? "border-navy bg-navy text-white" : "border-line bg-white text-ink"}`}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-1 flex justify-between text-[11px] text-muted">
                  <span>Poor</span>
                  <span>Great</span>
                </div>
              </div>
            )}

            {showComment ? (
              <AutoTextarea
                value={(v[q.comment] as string) ?? ""}
                onChange={(e) => set(q.comment, e.target.value as never)}
                rows={2}
                placeholder={q.kind === "bool" && q.askWhenYes ? "Which exercise, and what happened?" : "Comment (optional)"}
                className="mt-3 w-full rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-navy"
              />
            ) : (
              <button
                type="button"
                onClick={() => setOpenComments(new Set(openComments).add(q.comment as string))}
                className="mt-2 text-xs text-muted"
              >
                + comment
              </button>
            )}
          </section>
        );
      })}

      {askSupps && (
        <section className="rounded-2xl border border-line bg-white p-4">
          <p className="text-sm font-semibold text-ink">
            <span className="mr-1.5 text-muted">{questions.length + 1}.</span>
            Did you take your prescribed supplements this week?
          </p>
          <Choice
            options={[
              { label: "Yes", value: "yes" as Supp },
              { label: "Partly", value: "partly" as Supp },
              { label: "No", value: "no" as Supp },
            ]}
            value={sv.supplements_taken === "none" ? null : sv.supplements_taken}
            onChange={(val) => setSv((cur) => ({ ...cur, supplements_taken: val }))}
          />
          <button
            type="button"
            onClick={() => setSv((cur) => ({ ...cur, supplements_taken: "none" }))}
            aria-pressed={sv.supplements_taken === "none"}
            className={`mt-2 w-full rounded-xl py-2 text-sm font-medium ${sv.supplements_taken === "none" ? "bg-navy text-white" : "border border-line bg-white text-muted"}`}
          >
            I haven&apos;t been prescribed any
          </button>
          {suppComment || sv.supplements_taken === "partly" || sv.supplements_taken === "no" ? (
            <AutoTextarea
              value={sv.supplements_comment ?? ""}
              onChange={(e) => setSv((cur) => ({ ...cur, supplements_comment: e.target.value }))}
              rows={2}
              placeholder={sv.supplements_taken === "partly" || sv.supplements_taken === "no" ? "Which ones did you miss, and why? (optional)" : "Comment (optional)"}
              className="mt-3 w-full rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-navy"
            />
          ) : (
            <button type="button" onClick={() => setSuppComment(true)} className="mt-2 text-xs text-muted">
              + comment
            </button>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-line bg-white p-4">
        <p className="text-sm font-semibold text-ink">
          <span className="mr-1.5 text-muted">{elseNo}.</span>Anything else you would like me to know about?
        </p>
        <AutoTextarea
          value={v.anything_else ?? ""}
          onChange={(e) => set("anything_else", e.target.value)}
          rows={3}
          className="mt-2 w-full rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-navy"
        />
      </section>

      {personal.length > 0 && (
        <>
          <h2 className="mt-3 text-xs font-semibold uppercase tracking-wider text-muted">Your check-in this week</h2>
          {personal.map((q, i) => {
            const a = pa[q.id];
            return (
              <section key={q.id} className="rounded-2xl border border-navy/30 bg-white p-4">
                <p className="text-sm font-semibold text-ink">
                  <span className="mr-1.5 text-muted">{elseNo + 1 + i}.</span>
                  {q.text}
                </p>
                {q.kind === "pain" && (
                  <>
                    <div className="mt-2 grid grid-cols-6 gap-1.5" role="radiogroup" aria-label={q.text}>
                      {Array.from({ length: 11 }, (_, n) => (
                        <button
                          key={n}
                          type="button"
                          role="radio"
                          aria-checked={a?.value === n}
                          onClick={() => setAnswer(q.id, { value: n })}
                          className={`rounded-xl border py-2 text-base font-semibold ${a?.value === n ? "border-navy bg-navy text-white" : "border-line bg-white text-ink"}`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                    <div className="mt-1 flex justify-between text-[11px] text-muted">
                      <span>0 = no pain</span>
                      <span>10 = worst</span>
                    </div>
                    {typeof a?.value === "number" && a.value > 0 && (
                      <label className="mt-3 block text-xs font-medium text-muted">
                        Which exercise was it on?
                        <input
                          list={`ex-${q.id}`}
                          value={a.exercise ?? ""}
                          onChange={(e) => setAnswer(q.id, { exercise: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-line px-3 py-2 text-sm text-ink outline-none focus:border-navy"
                        />
                        <datalist id={`ex-${q.id}`}>
                          {exercises.map((x) => <option key={x} value={x} />)}
                        </datalist>
                      </label>
                    )}
                  </>
                )}
                {q.kind === "yesno" && (
                  <Choice
                    options={[
                      { label: "Yes", value: true },
                      { label: "No", value: false },
                    ]}
                    value={typeof a?.value === "boolean" ? a.value : null}
                    onChange={(val) => setAnswer(q.id, { value: val })}
                  />
                )}
                {q.kind === "text" ? (
                  <AutoTextarea
                    value={typeof a?.value === "string" ? a.value : ""}
                    onChange={(e) => setAnswer(q.id, { value: e.target.value })}
                    rows={2}
                    className="mt-2 w-full rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-navy"
                  />
                ) : (
                  <AutoTextarea
                    value={a?.comment ?? ""}
                    onChange={(e) => setAnswer(q.id, { comment: e.target.value })}
                    rows={1}
                    placeholder="Comment (optional)"
                    className="mt-3 w-full rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-navy"
                  />
                )}
              </section>
            );
          })}
        </>
      )}

      <button
        onClick={submit}
        disabled={!ready}
        className="rounded-xl bg-navy py-3 text-base font-medium text-white disabled:opacity-50"
      >
        {answered < total
          ? `Answer questions 1-${total} to send (${answered}/${total})`
          : personalLeft > 0
            ? `Answer your ${personalLeft === 1 ? "last question" : `${personalLeft} questions`} below ${elseNo} to send`
            : "Send check-in"}
      </button>
    </div>
  );
}
