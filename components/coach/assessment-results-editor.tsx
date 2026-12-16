"use client";

import { useState } from "react";
import { Card, SectionTitle } from "@/components/ui";
import { input, label, SaveRow, useSave } from "@/components/coach/client-forms";
import { niceDate } from "@/lib/dates";
import type { AssessmentRow } from "@/lib/progress-data";

type Row = AssessmentRow["assessment_results"][number];
type Draft = { value: string; tested_on: string; notes: string; removed: boolean };

const num = (v: string) => {
  const m = v.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};
const draftOf = (r: Row): Draft => ({ value: r.value ?? "", tested_on: r.tested_on ?? "", notes: r.notes ?? "", removed: false });

/** Coach only: correct a test result, its date or note, or take a wrong one out. */
export default function AssessmentResultsEditor({ assessments }: { assessments: AssessmentRow[] }) {
  const list = [...assessments].sort((a, b) => b.number - a.number);
  if (!list.length) return null;
  return (
    <Card>
      <SectionTitle>Edit test results</SectionTitle>
      <p className="-mt-1 mb-2 text-xs text-muted">Fix a typo, a date or a note. The client&apos;s profile, goals and retest checks use the corrected values.</p>
      <ul className="flex flex-col divide-y divide-line">
        {list.map((a) => (
          <AssessmentBlock key={a.id} a={a} />
        ))}
      </ul>
    </Card>
  );
}

function AssessmentBlock({ a }: { a: AssessmentRow }) {
  const rows = [...a.assessment_results].sort((x, y) => (x.section === y.section ? x.order_index - y.order_index : x.section < y.section ? -1 : 1));
  const [date, setDate] = useState(a.data_entry_date ?? "");
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => Object.fromEntries(rows.map((r) => [r.id, draftOf(r)])));
  const { busy, error, saved, run } = useSave();
  const set = (id: string, patch: Partial<Draft>) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
  const changed = rows.filter((r) => {
    const d = drafts[r.id], o = draftOf(r);
    return d && (d.removed || d.value.trim() !== o.value || d.tested_on !== o.tested_on || d.notes.trim() !== o.notes);
  });
  const dateChanged = (date || null) !== (a.data_entry_date ?? null);
  const kind = a.is_full_fitness ? "Fitness tests" : "Bloods / scan";
  const sections = Array.from(new Set(rows.map((r) => r.section)));

  async function save() {
    await run(async (sb) => {
      if (dateChanged) {
        if (!date) return { error: { message: "The assessment needs a date." } };
        const { error } = await sb.from("assessments").update({ data_entry_date: date }).eq("id", a.id);
        if (error) return { error };
      }
      for (const r of changed) {
        const d = drafts[r.id];
        // A blank value with no note is the same as removing it
        const res = d.removed || (!d.value.trim() && !d.notes.trim())
          ? await sb.from("assessment_results").delete().eq("id", r.id)
          : await sb
              .from("assessment_results")
              .update({ value: d.value.trim().slice(0, 200) || null, value_numeric: d.value.trim() ? num(d.value) : null, tested_on: d.tested_on || null, notes: d.notes.trim() || null })
              .eq("id", r.id);
        if (res.error) return { error: res.error };
      }
      return { error: null };
    });
  }

  return (
    <li className="py-2">
      <details>
        <summary className="cursor-pointer text-sm">
          <span className="font-semibold text-ink">Assessment #{a.number}</span>
          <span className="text-muted">
            {" "}
            · {a.data_entry_date ? niceDate(a.data_entry_date) : "no date"} · {kind} · {rows.length} result{rows.length === 1 ? "" : "s"}
          </span>
        </summary>
        <form
          className="mt-3 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <label className={label}>
            Assessment date
            <input className={input} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          {sections.map((section) => (
            <div key={section}>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">{section}</p>
              <ul className="flex flex-col gap-2">
                {rows
                  .filter((r) => r.section === section)
                  .map((r) => {
                    const d = drafts[r.id];
                    return (
                      <li key={r.id} className={`rounded-xl bg-paper p-2.5 ${d.removed ? "opacity-50" : ""}`}>
                        <div className="mb-1.5 flex items-start justify-between gap-2">
                          <span className={`min-w-0 text-sm font-medium text-ink ${d.removed ? "line-through" : ""}`}>
                            {r.test_name}
                            {r.unit ? <span className="font-normal text-muted"> ({r.unit})</span> : null}
                          </span>
                          <button type="button" onClick={() => set(r.id, { removed: !d.removed })} className="shrink-0 text-xs font-medium text-muted">
                            {d.removed ? "Keep" : "Remove"}
                          </button>
                        </div>
                        {!d.removed && (
                          <div className="grid grid-cols-2 gap-2">
                            <label className={label}>
                              Result
                              <input className={input} value={d.value} maxLength={200} onChange={(e) => set(r.id, { value: e.target.value })} />
                            </label>
                            <label className={label}>
                              Tested on
                              <input className={input} type="date" value={d.tested_on} onChange={(e) => set(r.id, { tested_on: e.target.value })} />
                            </label>
                            <label className={`${label} col-span-2`}>
                              Note
                              <input className={input} value={d.notes} maxLength={500} onChange={(e) => set(r.id, { notes: e.target.value })} />
                            </label>
                          </div>
                        )}
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
          {(changed.length > 0 || dateChanged || saved || error) && (
            <SaveRow busy={busy} error={error} saved={saved} label={`Save${changed.length ? ` ${changed.length} change${changed.length === 1 ? "" : "s"}` : ""}`} />
          )}
        </form>
      </details>
    </li>
  );
}
