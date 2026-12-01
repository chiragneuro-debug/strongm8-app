"use client";

import { useState } from "react";
import { CHECKIN_SOFT_MAX, KIND_LABEL, newQuestionId, type CheckinKind, type CheckinQuestion } from "@/lib/checkin";
import type { WeekReview } from "@/lib/ai/tasks";

const inp = "w-full rounded-lg border border-line px-2 py-1.5 text-sm text-ink";

/** "Your check-in this week": the client's personal questions, edited with the rest of the week. */
export default function CheckinEditor({
  questions,
  onChange,
  suggestions,
  readOnly,
}: {
  questions: CheckinQuestion[];
  onChange: (q: CheckinQuestion[]) => void;
  suggestions?: WeekReview["checkin"];
  readOnly?: boolean;
}) {
  const [done, setDone] = useState<Record<number, boolean>>({});
  const todo = (suggestions ?? [])
    .map((s, i) => ({ s, i }))
    .filter(({ s, i }) => !done[i] && s.action !== "keep" && (s.action === "add" ? !questions.some((q) => q.text.trim().toLowerCase() === s.text.trim().toLowerCase()) : questions.some((q) => q.id === s.id)));
  const set = (i: number, patch: Partial<CheckinQuestion>) => onChange(questions.map((q, j) => (j === i ? { ...q, ...patch } : q)));

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted">
        Shown to the client under the 9 standard questions. Usually 2-4, from their concerns: pain questions ask for 0-10 and the exercise. A pain question drops off by itself after two pain-free check-ins.
      </p>

      {todo.length > 0 && (
        <ul className="flex flex-col gap-2">
          {todo.map(({ s, i }) => (
            <li key={i} className="rounded-lg bg-navy-tint px-3 py-2 text-sm">
              <p className="text-xs font-semibold text-navy">AI suggests: {s.action === "add" ? "add" : "drop"}</p>
              <p className="text-ink">{s.action === "add" ? s.text : questions.find((q) => q.id === s.id)?.text}</p>
              <p className="text-xs text-muted">{s.reason}</p>
              {!readOnly && (
                <div className="mt-1 flex gap-3 text-xs font-semibold">
                  <button
                    className="text-navy"
                    onClick={() => {
                      onChange(s.action === "add" ? [...questions, { id: newQuestionId(), text: s.text, kind: s.kind }] : questions.filter((q) => q.id !== s.id));
                      setDone({ ...done, [i]: true });
                    }}
                  >
                    {s.action === "add" ? "Add it" : "Drop it"}
                  </button>
                  <button className="text-muted" onClick={() => setDone({ ...done, [i]: true })}>Ignore</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {questions.length === 0 && <p className="text-sm text-muted">No personal questions this week.</p>}
      <ol className="flex flex-col gap-2">
        {questions.map((q, i) => (
          <li key={q.id} className="flex items-start gap-2">
            <span className="pt-1.5 text-sm text-muted">{10 + i}.</span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <textarea className={inp} rows={2} value={q.text} readOnly={readOnly} placeholder="e.g. How did your left knee feel on squats?" onChange={(e) => set(i, { text: e.target.value })} />
              <select className="w-fit rounded-lg border border-line px-2 py-1 text-xs" value={q.kind} disabled={readOnly} onChange={(e) => set(i, { kind: e.target.value as CheckinKind })}>
                {(Object.keys(KIND_LABEL) as CheckinKind[]).map((k) => (
                  <option key={k} value={k}>{KIND_LABEL[k]}</option>
                ))}
              </select>
            </div>
            {!readOnly && (
              <button onClick={() => onChange(questions.filter((_, j) => j !== i))} className="pt-1.5 text-sm text-muted" aria-label="Remove question">
                ✕
              </button>
            )}
          </li>
        ))}
      </ol>
      {!readOnly && (
        <div className="flex items-center gap-3">
          <button onClick={() => onChange([...questions, { id: newQuestionId(), text: "", kind: "pain" }])} className="text-sm font-medium text-navy">
            + Add a question
          </button>
          {questions.length >= CHECKIN_SOFT_MAX && <span className="text-xs text-[#9A5419]">That&apos;s {questions.length}: try to keep it to {CHECKIN_SOFT_MAX} or fewer.</span>}
        </div>
      )}
    </div>
  );
}
