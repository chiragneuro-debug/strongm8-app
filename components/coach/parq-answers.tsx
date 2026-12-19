import { parqRead, type ParqStored } from "@/lib/parq-questions";

/** Coach: a client's health questionnaire answers in words: each yes with the question they were asked. */
export default function ParqAnswers({ parq }: { parq: ParqStored }) {
  const r = parqRead(parq);
  if (!r.yes.length) return <p className="text-sm text-ink">No to everything.</p>;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <ul className="flex flex-col gap-1.5">
        {r.yes.map((m) => (
          <li key={m.key} className="text-ink">
            <b>Yes:</b> {m.q}
            {m.note && <span className="block text-ink/85">Their note: {m.note}</span>}
          </li>
        ))}
      </ul>
      {r.conditions.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-semibold text-muted">Follow-up questions: they said yes to</p>
          {r.conditions.map((c) => (
            <div key={c.key}>
              <p className="font-semibold text-ink">{c.short}</p>
              <ul className="mt-1 flex flex-col gap-1 border-l-2 border-line pl-3">
                {c.subs.map((s) => (
                  <li key={s.key} className={s.answer ? "text-ink" : "text-xs text-muted"}>
                    <b>{s.answer ? "Yes" : s.answer === false ? "No" : "Not answered"}:</b> {s.q}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {r.no.length > 0 && <p className="text-xs text-muted">No to: {r.no.join("; ")}.</p>}
      {r.unanswered.length > 0 && (
        <p className="text-xs text-muted">{r.conditions.length + r.no.length ? `Not answered: ${r.unanswered.join("; ")}.` : "They didn't answer the follow-up questions."}</p>
      )}
    </div>
  );
}
