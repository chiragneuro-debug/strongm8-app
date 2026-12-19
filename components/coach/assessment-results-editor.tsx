"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { askRedo, cancelRedo } from "@/app/actions/test-redos";
import type { OpenRedo } from "@/lib/test-redos";
import { Card, SectionTitle } from "@/components/ui";
import { input, label, SaveRow, useSave } from "@/components/coach/client-forms";
import { niceDate } from "@/lib/dates";
import { LAB_TESTS, TESTS } from "@/lib/tests-catalog";
import type { AssessmentRow } from "@/lib/progress-data";

type Row = AssessmentRow["assessment_results"][number];
type Draft = { value: string; tested_on: string; notes: string; removed: boolean };
/** The client's photos and videos for a test, by test name */
export type TestVideos = Record<string, { href: string; label: string }[]>;

const num = (v: string) => {
  const m = v.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};
const today = () => new Date().toISOString().slice(0, 10);
const draftOf = (r: Row): Draft => ({ value: r.value ?? "", tested_on: r.tested_on ?? "", notes: r.notes ?? "", removed: false });

// The tests that can be added: the ones offered now, then bloods and scan values
const CATALOG = [...TESTS.filter((t) => t.levels.length).map((t) => ({ section: t.section, name: t.name, unit: t.unit ?? null })), ...LAB_TESTS.map((t) => ({ section: t.section, name: t.name, unit: t.unit ?? null }))];
const SECTIONS = Array.from(new Set([...TESTS.map((t) => t.section), "Bloods"]));
const OTHER = "__other";
// Vitals alone, bloods or a scan aren't a fitness retest (as in submitRetest)
const isFitness = (section: string) => !["Bloods", "Body composition", "Vitals"].includes(section);

function Videos({ list }: { list?: { href: string; label: string }[] }) {
  if (!list?.length) return null;
  return (
    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
      {list.map((v, i) => (
        <a key={i} href={v.href} target="_blank" rel="noreferrer" className="font-medium text-navy hover:underline">
          ▶ {v.label}
        </a>
      ))}
    </p>
  );
}

/** Coach only: correct, enter or add test results, and add an assessment that's missing. */
export default function AssessmentResultsEditor({
  clientId,
  assessments,
  videos = {},
  redos = [],
  title = "Edit test results",
  intro = "Fix a typo, a date or a note, enter your verdict on a video, or add a test that's missing. The profile, goals and retest checks use what's saved here.",
  openFirst = false,
  allowNew = true,
  addTest,
}: {
  clientId: string;
  assessments: AssessmentRow[];
  videos?: TestVideos;
  /** tests the client has been asked to redo (migration 0057) */
  redos?: OpenRedo[];
  title?: string;
  intro?: string;
  /** open the newest assessment straight away */
  openFirst?: boolean;
  /** offer "Add an assessment" */
  allowNew?: boolean;
  /** open the newest assessment with this test ready to add (Fix links on the Assessment page) */
  addTest?: string;
}) {
  const list = [...assessments].sort((a, b) => b.number - a.number);
  const [adding, setAdding] = useState(false);
  const nextNumber = (assessments.length ? Math.max(...assessments.map((a) => a.number)) : 0) + 1;
  return (
    <Card>
      <SectionTitle aside={allowNew && !adding && <button onClick={() => setAdding(true)} className="text-xs font-semibold text-navy">Add an assessment</button>}>{title}</SectionTitle>
      <p className="-mt-1 mb-2 text-xs text-muted">{intro}</p>
      {adding && <NewAssessment clientId={clientId} number={nextNumber} onDone={() => setAdding(false)} />}
      {!list.length && !adding && <p className="text-sm text-muted">No assessments yet.</p>}
      <ul className="flex flex-col divide-y divide-line">
        {list.map((a, i) => (
          // keyed by contents so a save (or another device's) starts the drafts afresh
          <AssessmentBlock key={`${a.id}-${a.assessment_results.length}-${i === 0 ? addTest ?? "" : ""}`} a={a} videos={a.number === 1 ? videos : {}} redos={redos.filter((r) => r.assessment_id === a.id)} open={(openFirst || !!addTest) && i === 0} addTest={i === 0 ? addTest : undefined} />
        ))}
      </ul>
    </Card>
  );
}

function AssessmentBlock({ a, videos, redos, open, addTest }: { a: AssessmentRow; videos: TestVideos; redos: OpenRedo[]; open: boolean; addTest?: string }) {
  const rows = [...a.assessment_results].sort((x, y) => (x.section === y.section ? x.order_index - y.order_index : SECTIONS.indexOf(x.section) - SECTIONS.indexOf(y.section)));
  const [date, setDate] = useState(a.data_entry_date ?? "");
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => Object.fromEntries(rows.map((r) => [r.id, draftOf(r)])));
  // A test already in this assessment is edited above, not added again
  const [addFor, setAddFor] = useState<string | null>(addTest && !a.assessment_results.some((r) => r.test_name === addTest) ? addTest : null);
  // Asking the client to redo some tests: the ticked results, and why
  const [redo, setRedo] = useState<{ ids: string[]; reason: string } | null>(null);
  const { busy, error, saved, run } = useSave();
  const set = (id: string, patch: Partial<Draft>) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
  const changed = rows.filter((r) => {
    const d = drafts[r.id], o = draftOf(r);
    return d && (d.removed || d.value.trim() !== o.value || d.tested_on !== o.tested_on || d.notes.trim() !== o.notes);
  });
  const dateChanged = (date || null) !== (a.data_entry_date ?? null);
  const kind = a.is_full_fitness ? "Fitness tests" : "Bloods / scan";
  const sections = Array.from(new Set(rows.map((r) => r.section)));
  const have = new Set(rows.map((r) => r.test_name));
  // Videos sent for a test that has no result in this assessment
  const orphans = Object.keys(videos).filter((n) => !have.has(n));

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
      <details open={open}>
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
                    const d = drafts[r.id] ?? draftOf(r);
                    const awaiting = /^video sent$/i.test(d.value.trim());
                    return (
                      <li key={r.id} className={`rounded-xl p-2.5 ${awaiting ? "bg-amber-tint" : "bg-paper"} ${d.removed ? "opacity-50" : ""}`}>
                        <div className="mb-1.5 flex items-start justify-between gap-2">
                          {redo && (
                            <input
                              type="checkbox"
                              aria-label={`Ask to redo ${r.test_name}`}
                              className="mt-1 h-4 w-4 shrink-0 accent-navy"
                              checked={redo.ids.includes(r.id)}
                              onChange={(e) => setRedo({ ...redo, ids: e.target.checked ? [...redo.ids, r.id] : redo.ids.filter((x) => x !== r.id) })}
                            />
                          )}
                          <span className={`min-w-0 flex-1 text-sm font-medium text-ink ${d.removed ? "line-through" : ""}`}>
                            {r.test_name}
                            {r.unit ? <span className="font-normal text-muted"> ({r.unit})</span> : null}
                            {awaiting && <span className="block text-xs font-normal text-[#9A5419]">Waiting for your verdict: replace &quot;Video sent&quot; with it</span>}
                            <Videos list={videos[r.test_name]} />
                            {redos
                              .filter((x) => x.result_id === r.id)
                              .map((x) => (
                                <RedoLine key={x.id} x={x} />
                              ))}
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

        {redo ? (
          <RedoForm assessmentId={a.id} redo={redo} setRedo={setRedo} names={rows.filter((r) => redo.ids.includes(r.id)).map((r) => r.test_name)} />
        ) : (
          rows.length > 0 && (
            <button type="button" onClick={() => setRedo({ ids: [], reason: "" })} className="mt-3 block text-sm font-semibold text-navy">
              Ask them to redo some tests
            </button>
          )
        )}

        {orphans.length > 0 && addFor === null && (
          <div className="mt-3 rounded-xl bg-amber-tint p-2.5 text-sm">
            <p className="text-xs font-semibold text-[#9A5419]">Sent a video, no result yet</p>
            <ul className="mt-1 flex flex-col gap-1.5">
              {orphans.map((n) => (
                <li key={n} className="flex items-start justify-between gap-2">
                  <span className="min-w-0 text-ink">
                    {n}
                    <Videos list={videos[n]} />
                  </span>
                  <button type="button" onClick={() => setAddFor(n)} className="shrink-0 text-xs font-semibold text-navy">
                    Enter result
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {addFor === null ? (
          <button type="button" onClick={() => setAddFor("")} className="mt-3 text-sm font-semibold text-navy">
            + Add a test to #{a.number}
          </button>
        ) : (
          <AddTest a={a} have={have} preset={addFor} videos={videos} onDone={() => setAddFor(null)} />
        )}
      </details>
    </li>
  );
}

/** One test added to an assessment: from the catalogue, or any name under a section. */
function AddTest({ a, have, preset, videos, onDone }: { a: AssessmentRow; have: Set<string>; preset: string; videos: TestVideos; onDone: () => void }) {
  const options = CATALOG.filter((t) => !have.has(t.name));
  const [pick, setPick] = useState(preset && options.some((t) => t.name === preset) ? preset : preset ? OTHER : "");
  const [other, setOther] = useState({ name: preset && !options.some((t) => t.name === preset) ? preset : "", section: SECTIONS[0], unit: "" });
  const [v, setV] = useState({ value: "", tested_on: a.data_entry_date ?? today(), notes: "" });
  const { busy, error, saved, run } = useSave();
  const chosen = pick === OTHER ? { name: other.name.trim(), section: other.section, unit: other.unit.trim() || null } : options.find((t) => t.name === pick);
  return (
    <form
      className="mt-3 flex flex-col gap-3 rounded-xl border border-line p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!chosen?.name) return;
        const ok = await run(async (sb) => {
          if (have.has(chosen.name)) return { error: { message: `${chosen.name} is already in #${a.number}: edit it above.` } };
          if (!v.value.trim() && !v.notes.trim()) return { error: { message: "Enter a result, or a note saying why there isn't one." } };
          const order = Math.max(-1, ...a.assessment_results.map((r) => r.order_index)) + 1;
          const { error } = await sb.from("assessment_results").insert({
            assessment_id: a.id, section: chosen.section, test_name: chosen.name.slice(0, 120), value: v.value.trim().slice(0, 200) || null, value_numeric: v.value.trim() ? num(v.value) : null,
            unit: chosen.unit, tested_on: v.tested_on || a.data_entry_date, notes: v.notes.trim() || null, order_index: order,
          });
          if (error) return { error };
          // A fitness test added to a bloods-only round makes it a fitness round
          if (!a.is_full_fitness && isFitness(chosen.section) && v.value.trim()) {
            const r = await sb.from("assessments").update({ is_full_fitness: true }).eq("id", a.id);
            if (r.error) return { error: r.error };
          }
          return { error: null };
        });
        if (ok) onDone();
      }}
    >
      <label className={label}>
        Test
        <select className={input} required value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="" disabled>
            Pick a test
          </option>
          {SECTIONS.map((s) => {
            const xs = options.filter((t) => t.section === s);
            return xs.length ? (
              <optgroup key={s} label={s}>
                {xs.map((t) => (
                  <option key={t.name} value={t.name}>
                    {t.name}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
          <option value={OTHER}>Another test (type its name)</option>
        </select>
      </label>
      {pick === OTHER && (
        <div className="grid grid-cols-2 gap-2">
          <label className={`${label} col-span-2`}>
            Test name
            <input className={input} required maxLength={120} value={other.name} onChange={(e) => setOther({ ...other, name: e.target.value })} />
          </label>
          <label className={label}>
            Section
            <select className={input} value={other.section} onChange={(e) => setOther({ ...other, section: e.target.value })}>
              {SECTIONS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className={label}>
            Unit
            <input className={input} maxLength={20} value={other.unit} onChange={(e) => setOther({ ...other, unit: e.target.value })} placeholder="reps, cm…" />
          </label>
        </div>
      )}
      {chosen?.name && <Videos list={videos[chosen.name]} />}
      <div className="grid grid-cols-2 gap-2">
        <label className={label}>
          Result{chosen?.unit ? ` (${chosen.unit})` : ""}
          <input className={input} maxLength={200} value={v.value} onChange={(e) => setV({ ...v, value: e.target.value })} />
        </label>
        <label className={label}>
          Tested on
          <input className={input} type="date" required value={v.tested_on} onChange={(e) => setV({ ...v, tested_on: e.target.value })} />
        </label>
        <label className={`${label} col-span-2`}>
          Note
          <input className={input} maxLength={500} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} />
        </label>
      </div>
      <SaveRow busy={busy} error={error} saved={saved} label="Add it" onCancel={onDone} />
    </form>
  );
}

/** A whole assessment that never made it into the app: its date, then any results. */
function NewAssessment({ clientId, number, onDone }: { clientId: string; number: number; onDone: () => void }) {
  const [date, setDate] = useState(today());
  const [vals, setVals] = useState<Record<string, string>>({});
  const { busy, error, run } = useSave();
  const sections = Array.from(new Set(CATALOG.map((t) => t.section)));
  const filled = CATALOG.filter((t) => (vals[t.name] ?? "").trim());
  return (
    <form
      className="mb-3 flex flex-col gap-3 rounded-xl bg-paper p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const ok = await run(async (sb) => {
          if (!filled.length) return { error: { message: "Enter at least one result. You can add more tests to it afterwards." } };
          const { data: a, error } = await sb
            .from("assessments")
            .insert({ client_id: clientId, number, data_entry_date: date, is_full_fitness: filled.some((t) => isFitness(t.section)), submitted_by: "coach", notes: "Added by the coach" })
            .select("id")
            .single();
          if (error) return { error };
          const { error: e2 } = await sb.from("assessment_results").insert(
            filled.map((t, i) => ({ assessment_id: a.id, section: t.section, test_name: t.name, value: vals[t.name].trim().slice(0, 200), value_numeric: num(vals[t.name]), unit: t.unit, tested_on: date, order_index: i }))
          );
          if (e2) {
            await sb.from("assessments").delete().eq("id", a.id);
            return { error: e2 };
          }
          return { error: null };
        });
        if (ok) onDone();
      }}
    >
      <p className="text-sm font-semibold text-ink">New: Assessment #{number}</p>
      <label className={label}>
        Date of the tests
        <input className={input} type="date" required max={today()} value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <p className="text-xs text-muted">Fill in what was done; leave the rest blank. Notes, other tests and different dates per test can be added afterwards.</p>
      {sections.map((s) => {
        const n = CATALOG.filter((t) => t.section === s && (vals[t.name] ?? "").trim()).length;
        return (
          <details key={s} className="rounded-lg bg-white px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium text-ink">
              {s}
              {n ? <span className="text-navy"> · {n} filled</span> : null}
            </summary>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {CATALOG.filter((t) => t.section === s).map((t) => (
                <label key={t.name} className={label}>
                  {t.name}
                  {t.unit ? ` (${t.unit})` : ""}
                  <input className={input} maxLength={200} value={vals[t.name] ?? ""} onChange={(e) => setVals({ ...vals, [t.name]: e.target.value })} />
                </label>
              ))}
            </div>
          </details>
        );
      })}
      <SaveRow busy={busy} error={error} label={`Save #${number}${filled.length ? ` (${filled.length} result${filled.length === 1 ? "" : "s"})` : ""}`} onCancel={onDone} />
    </form>
  );
}

/** An open ask to redo a test, under the test, with a way to take it back. */
function RedoLine({ x }: { x: OpenRedo }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <span className="mt-1 block rounded-lg bg-amber-tint px-2 py-1 text-xs font-normal text-[#9A5419]">
      Asked to redo {niceDate(x.asked_at.slice(0, 10))}
      {x.reason ? `: ${x.reason}` : ""}{" "}
      <button
        type="button"
        disabled={busy}
        className="font-semibold text-navy"
        onClick={async () => {
          if (!confirm("Take back this ask? It goes off their screen.")) return;
          setBusy(true);
          const r = await cancelRedo(x.id);
          setBusy(false);
          if (!r.ok) alert(r.error);
          else router.refresh();
        }}
      >
        Take back
      </button>
    </span>
  );
}

/** Tick tests above, say why, send: the client gets a push and a tile. */
function RedoForm({ assessmentId, redo, setRedo, names }: { assessmentId: string; redo: { ids: string[]; reason: string }; setRedo: (r: { ids: string[]; reason: string } | null) => void; names: string[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-3 flex flex-col gap-2 rounded-xl border border-navy/30 p-3">
      <p className="text-sm text-ink">
        {names.length ? (
          <>
            <b>Redo:</b> {names.join(", ")}
          </>
        ) : (
          "Tick the tests above that they should redo."
        )}
      </p>
      <label className={label}>
        Why (they read this)
        <textarea
          className={`${input} min-h-[4rem]`}
          maxLength={500}
          value={redo.reason}
          onChange={(e) => setRedo({ ...redo, reason: e.target.value })}
          placeholder="The pull-ups weren't from a full dead hang. Film from the side and straighten your arms fully at the bottom of each rep."
        />
      </label>
      <p className="text-xs text-muted">Their new result replaces the old one in this assessment; the old value is kept in the note.</p>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex items-center justify-end gap-3">
        <button type="button" onClick={() => setRedo(null)} className="text-sm text-muted">
          Cancel
        </button>
        <button
          type="button"
          disabled={busy || !names.length || !redo.reason.trim()}
          onClick={async () => {
            setBusy(true);
            setError(null);
            const r = await askRedo({ assessmentId, resultIds: redo.ids, reason: redo.reason });
            setBusy(false);
            if (!r.ok) return setError(r.error);
            setRedo(null);
            router.refresh();
          }}
          className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {busy ? "Sending…" : `Ask to redo${names.length ? ` (${names.length})` : ""}`}
        </button>
      </div>
    </div>
  );
}
