"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Exercise } from "@/lib/program";
import { fmtSet, isTimed, num, restSeconds, type LoggedSet } from "@/lib/logging";
import { deleteRow, localDate, pendingRow, saveRow } from "@/lib/outbox";
import FormVideoButton from "@/components/form-video-button";
import { Cooldown } from "@/components/program-blocks";

type Unit = "kg" | "lb";
type Draft = { amount: string; weight: string; rir: string; notes: string; saved: boolean; showNotes: boolean };

const setKey = (exId: string, n: number) => `set:${exId}:${n}`;

export default function SessionLogger({
  clientId,
  clientTimezone,
  defaultUnit,
  session,
  exercises,
  library,
  logged,
  lastTime,
  lastDate,
  markedComplete,
}: {
  clientId: string;
  clientTimezone: string;
  defaultUnit: Unit;
  session: { id: string; label: string; warmup: string | null; cooldown: string | null };
  exercises: Exercise[];
  library: LibraryItem[];
  logged: LoggedSet[];
  lastTime: Record<string, LoggedSet[]>;
  lastDate: Record<string, string>;
  markedComplete: boolean;
}) {
  const [marked, setMarked] = useState(markedComplete);
  const [unit, setUnit] = useState<Unit>(defaultUnit);
  const [rest, setRest] = useState<{ until: number; total: number } | null>(null);

  const doneCount = useRef<Record<string, number>>({});
  const [progress, setProgress] = useState({ done: 0, total: 0 });

  const planned = exercises.filter((e) => !e.added_by_client);
  const [added, setAdded] = useState<Exercise[]>(() => exercises.filter((e) => e.added_by_client));
  // Progress counts the planned sets only
  const totalSets = planned.reduce((n, e) => n + (e.prescribed_sets ?? 1), 0);
  const plannedIds = new Set(planned.map((e) => e.id));
  const report = (exId: string, done: number) => {
    if (!plannedIds.has(exId)) return;
    const ex = planned.find((e) => e.id === exId);
    doneCount.current[exId] = Math.min(done, ex?.prescribed_sets ?? 1);
    setProgress({ done: Object.values(doneCount.current).reduce((a, b) => a + b, 0), total: totalSets });
  };
  const logger = (ex: Exercise, i: number, onRemove?: () => void) => (
    <ExerciseLogger
      key={ex.id}
      ex={ex}
      clientId={clientId}
      index={i}
      unit={unit}
      timezone={clientTimezone}
      logged={logged.filter((l) => l.exercise_prescription_id === ex.id)}
      lastTime={lastTime[ex.exercise_name] ?? []}
      lastDate={lastDate[ex.exercise_name]}
      onSaved={() => {
        const s = restSeconds(ex.prescribed_rest);
        if (s) setRest({ until: Date.now() + s * 1000, total: s });
      }}
      onProgress={(n) => report(ex.id, n)}
      onRemove={onRemove}
    />
  );

  return (
    <div className="pb-16">
      <header className="mb-4 mt-2 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{session.label}</h1>
          <p className="mt-0.5 text-sm text-muted">
            {progress.done} of {progress.total || totalSets} sets logged
          </p>
        </div>
        <div className="flex rounded-lg border border-line bg-white p-0.5 text-sm" role="group" aria-label="Weight unit">
          {(["kg", "lb"] as const).map((u) => (
            <button
              key={u}
              onClick={() => setUnit(u)}
              aria-pressed={unit === u}
              className={`rounded-md px-3 py-1 font-medium ${unit === u ? "bg-navy text-white" : "text-muted"}`}
            >
              {u}
            </button>
          ))}
        </div>
      </header>

      {session.warmup && (
        <p className="mb-4 rounded-xl bg-white px-4 py-3 text-sm text-ink">
          <span className="font-semibold">Warm up:</span> {session.warmup}
        </p>
      )}

      <ol className="flex flex-col gap-4">{planned.map((ex, i) => logger(ex, i))}</ol>

      {added.length > 0 && (
        <>
          <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-[#9A5419]">Added by you (not in Chirag&apos;s plan)</p>
          <ol className="flex flex-col gap-4">
            {added.map((ex, i) =>
              logger(ex, planned.length + i, () => {
                deleteRow("exercise_prescriptions", { id: ex.id }, `ex:${ex.id}`);
                setAdded((a) => a.filter((x) => x.id !== ex.id));
              })
            )}
          </ol>
        </>
      )}

      <AddExercise
        sessionId={session.id}
        library={library}
        count={added.length}
        onAdd={(ex) => setAdded((a) => [...a, ex])}
      />

      <CompleteSession
        done={progress.done}
        total={progress.total || totalSets}
        marked={marked}
        onMark={(on) => {
          const key = `done:${session.id}`;
          if (on) saveRow("session_completions", { client_id: clientId, session_id: session.id, completed_at: new Date().toISOString() }, "client_id,session_id", key);
          else deleteRow("session_completions", { client_id: clientId, session_id: session.id }, key);
          setMarked(on);
        }}
      />

      {session.cooldown && <Cooldown text={session.cooldown} className="mt-4 rounded-xl bg-white px-4 py-3" />}

      {rest && <RestTimer until={rest.until} total={rest.total} onDone={() => setRest(null)} />}
    </div>
  );
}

function ExerciseLogger({
  ex,
  clientId,
  index,
  unit,
  timezone,
  logged,
  lastTime,
  lastDate,
  onSaved,
  onProgress,
  onRemove,
}: {
  ex: Exercise;
  clientId: string;
  index: number;
  unit: Unit;
  timezone: string;
  logged: LoggedSet[];
  lastTime: LoggedSet[];
  lastDate?: string;
  onSaved: () => void;
  onProgress: (done: number) => void;
  onRemove?: () => void;
}) {
  const timed = isTimed(ex.prescribed_reps);
  const prescribed = ex.prescribed_sets ?? 1;
  const p = new Set(ex.progressed_fields);

  const initial = useMemo(() => {
    const maxLogged = logged.reduce((m, l) => Math.max(m, l.set_number), 0);
    const count = Math.max(prescribed, maxLogged);
    const rows: Draft[] = [];
    for (let n = 1; n <= count; n++) {
      const l = logged.find((x) => x.set_number === n);
      rows.push(
        l
          ? {
              amount: String((timed ? l.duration_seconds : l.reps_logged) ?? ""),
              weight: l.weight_logged != null ? String(l.weight_logged) : "",
              rir: l.rir_logged != null ? String(l.rir_logged) : "",
              notes: l.notes ?? "",
              saved: true,
              showNotes: !!l.notes,
            }
          : { amount: "", weight: "", rir: "", notes: "", saved: false, showNotes: false }
      );
    }
    return rows;
  }, [logged, prescribed, timed]);

  const [rows, setRows] = useState<Draft[]>(initial);

  // Merge anything logged offline on this phone that hasn't synced yet.
  useEffect(() => {
    setRows((current) =>
      current.map((r, i) => {
        const pending = pendingRow(setKey(ex.id, i + 1));
        if (pending === undefined) return r;
        if (pending === null) return { ...r, saved: false };
        const amt = timed ? pending.duration_seconds : pending.reps_logged;
        return {
          ...r,
          amount: amt != null ? String(amt) : "",
          weight: pending.weight_logged != null ? String(pending.weight_logged) : "",
          rir: pending.rir_logged != null ? String(pending.rir_logged) : "",
          notes: (pending.notes as string) ?? "",
          saved: true,
        };
      })
    );
  }, [ex.id, timed]);

  useEffect(() => {
    onProgress(rows.filter((r) => r.saved).length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  // Editing a value un-ticks the set until it's saved again.
  const update = (i: number, patch: Partial<Draft>) =>
    setRows((rs) =>
      rs.map((r, j) => {
        if (j !== i) return r;
        const edited = (["amount", "weight", "rir", "notes"] as const).some((k) => k in patch);
        return { ...r, ...patch, saved: patch.saved ?? (edited ? false : r.saved) };
      })
    );

  // Suggested weight for a set: earlier set today, else same set last time.
  const suggestedWeight = (i: number) => {
    for (let j = i - 1; j >= 0; j--) if (rows[j].weight) return rows[j].weight;
    const prev = lastTime.find((l) => l.set_number === i + 1) ?? lastTime[lastTime.length - 1];
    return prev?.weight_logged != null ? String(prev.weight_logged) : "";
  };

  function save(i: number) {
    const r = rows[i];
    const amount = num(r.amount);
    if (amount == null) return;
    // An untouched weight box means "the suggested weight" shown in it.
    const weight = r.weight.trim() === "" ? suggestedWeight(i) : r.weight;
    saveRow(
      "logged_sets",
      {
        exercise_prescription_id: ex.id,
        set_number: i + 1,
        reps_logged: timed ? null : Math.round(amount),
        duration_seconds: timed ? Math.round(amount) : null,
        weight_logged: num(weight),
        weight_unit: unit,
        rir_logged: num(r.rir),
        notes: r.notes.trim() || null,
        session_date: localDate(timezone),
      },
      "exercise_prescription_id,set_number",
      setKey(ex.id, i + 1)
    );
    update(i, { weight, saved: true });
    onSaved();
  }

  function undo(i: number) {
    deleteRow("logged_sets", { exercise_prescription_id: ex.id, set_number: i + 1 }, setKey(ex.id, i + 1));
    update(i, { saved: false });
  }

  return (
    <li className="rounded-2xl border border-line bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold text-ink">
          <span className="mr-2 text-muted">{index + 1}</span>
          {ex.exercise_name}
        </p>
        {ex.pattern && <span className="shrink-0 text-xs text-muted">{ex.pattern}</span>}
      </div>

      {ex.added_by_client ? (
        <p className="mt-1 text-xs text-[#9A5419]">
          Not in your plan.{" "}
          {onRemove && (
            <button
              onClick={() => {
                if (!rows.some((r) => r.saved) || confirm(`Remove ${ex.exercise_name} and the sets you logged for it?`)) onRemove();
              }}
              className="font-medium underline underline-offset-2"
            >
              Remove
            </button>
          )}
        </p>
      ) : (
      <p className="mt-1 text-sm text-ink/80">
        <span className={p.has("sets") ? "rounded bg-progressed px-1" : ""}>{prescribed} sets</span>
        {" · "}
        <span className={p.has("reps") ? "rounded bg-progressed px-1" : ""}>{ex.prescribed_reps}</span>
        {ex.prescribed_weight && (
          <>
            {" · "}
            <span className={p.has("weight") ? "rounded bg-progressed px-1" : ""}>{ex.prescribed_weight}</span>
          </>
        )}
        {ex.prescribed_rest && ` · ${ex.prescribed_rest} rest`}
      </p>
      )}
      {ex.instructions && <p className="mt-1 text-sm text-muted">{ex.instructions}</p>}
      <div className="mt-1 flex flex-wrap gap-3 text-sm">
        {ex.video_link && (
          <a href={ex.video_link} target="_blank" rel="noreferrer" className="font-medium text-navy underline underline-offset-2">
            How to
          </a>
        )}
        <FormVideoButton
          clientId={clientId}
          exerciseId={ex.id}
          exerciseName={ex.exercise_name}
          sets={rows}
          unit={unit}
          timed={timed}
          highlight={ex.record_video}
        />
      </div>

      {lastTime.length > 0 && (
        <p className="mt-2 rounded-lg bg-navy-tint px-3 py-1.5 text-xs text-navy">
          <span className="font-semibold">Last time{lastDate ? ` (${fmtDay(lastDate)})` : ""}:</span>{" "}
          {lastTime.map((l) => fmtSet(l)).join(", ")}
        </p>
      )}

      <div className="mt-3">
        <div className="grid grid-cols-[2rem_1fr_1fr_3.5rem_2.75rem] gap-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
          <span>Set</span>
          <span>{timed ? "Secs" : "Reps"}</span>
          <span>{unit}</span>
          <span>RIR</span>
          <span />
        </div>
        <ul className="mt-1 flex flex-col gap-1.5">
          {rows.map((r, i) => (
            <li key={i}>
              <div
                className={`grid grid-cols-[2rem_1fr_1fr_3.5rem_2.75rem] items-center gap-2 rounded-xl px-1 py-1 ${
                  r.saved ? "bg-progressed/60" : ""
                }`}
              >
                <span className="text-center text-sm font-semibold text-muted">{i + 1}</span>
                <input
                  aria-label={`Set ${i + 1} ${timed ? "seconds" : "reps"}`}
                  inputMode="numeric"
                  value={r.amount}
                  placeholder={placeholderAmount(ex.prescribed_reps)}
                  onChange={(e) => update(i, { amount: e.target.value })}
                  className="w-full rounded-lg border border-line bg-white px-2 py-2 text-center text-base outline-none focus:border-navy"
                />
                <input
                  aria-label={`Set ${i + 1} weight in ${unit}`}
                  inputMode="decimal"
                  value={r.weight}
                  placeholder={suggestedWeight(i) || "–"}
                  onFocus={() => {
                    if (!r.weight && suggestedWeight(i)) update(i, { weight: suggestedWeight(i) });
                  }}
                  onChange={(e) => update(i, { weight: e.target.value })}
                  className="w-full rounded-lg border border-line bg-white px-2 py-2 text-center text-base outline-none focus:border-navy"
                />
                <input
                  aria-label={`Set ${i + 1} reps in reserve`}
                  inputMode="numeric"
                  value={r.rir}
                  placeholder="–"
                  onChange={(e) => update(i, { rir: e.target.value })}
                  className="w-full rounded-lg border border-line bg-white px-1 py-2 text-center text-base outline-none focus:border-navy"
                />
                {r.saved ? (
                  <button
                    onClick={() => undo(i)}
                    aria-label={`Undo set ${i + 1}`}
                    className="flex h-10 w-10 items-center justify-center rounded-lg bg-navy text-white"
                  >
                    ✓
                  </button>
                ) : (
                  <button
                    onClick={() => save(i)}
                    disabled={num(r.amount) == null}
                    aria-label={`Save set ${i + 1}`}
                    className="flex h-10 w-10 items-center justify-center rounded-lg border-2 border-navy text-navy disabled:border-line disabled:text-line"
                  >
                    ✓
                  </button>
                )}
              </div>
              {r.showNotes ? (
                <input
                  aria-label={`Set ${i + 1} notes`}
                  value={r.notes}
                  placeholder="Note for Chirag (optional)"
                  onChange={(e) => update(i, { notes: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-navy"
                />
              ) : (
                <button onClick={() => update(i, { showNotes: true })} className="ml-11 mt-0.5 text-xs text-muted">
                  + note
                </button>
              )}
            </li>
          ))}
        </ul>
        <button
          onClick={() => setRows((rs) => [...rs, { amount: "", weight: "", rir: "", notes: "", saved: false, showNotes: false }])}
          className="mt-2 text-sm font-medium text-navy"
        >
          + Add a set
        </button>
      </div>
    </li>
  );
}

// Completion: automatic once every planned set is logged; otherwise the
// client can mark it complete with sets skipped (and undo that).
function CompleteSession({ done, total, marked, onMark }: { done: number; total: number; marked: boolean; onMark: (on: boolean) => void }) {
  const all = total > 0 && done >= total;
  if (all) {
    return <p className="mt-4 rounded-xl bg-done px-4 py-3 text-center text-sm font-semibold text-white">Session complete ✓ All sets logged.</p>;
  }
  if (marked) {
    return (
      <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-done px-4 py-3 text-sm text-white">
        <span>
          <span className="font-semibold">Marked complete ✓</span>
          <span className="block text-white/80">{done} of {total} sets logged</span>
        </span>
        <button onClick={() => onMark(false)} className="rounded-lg bg-white/15 px-3 py-1.5 font-medium">
          Undo
        </button>
      </div>
    );
  }
  return (
    <button
      onClick={() => {
        const skipped = total - done;
        if (confirm(`You've logged ${done} of ${total} sets. Mark this session complete with ${skipped} set${skipped === 1 ? "" : "s"} skipped? Chirag will see which sets weren't logged.`)) onMark(true);
      }}
      className="mt-4 w-full rounded-xl border-2 border-done py-3 text-sm font-semibold text-done"
    >
      {done === 0 ? "Mark session complete (skipped)" : "Mark session complete"}
    </button>
  );
}

type LibraryItem = { id: string; name: string; pattern: string | null; video_url: string | null };

// Add an exercise that isn't in the plan, with a clear warning first.
function AddExercise({ sessionId, library, count, onAdd }: { sessionId: string; library: LibraryItem[]; count: number; onAdd: (ex: Exercise) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [sets, setSets] = useState("3");
  const match = library.find((l) => l.name.trim().toLowerCase() === name.trim().toLowerCase());

  function add() {
    const n = Math.max(1, Math.min(10, parseInt(sets, 10) || 1));
    const ex: Exercise = {
      id: crypto.randomUUID(),
      pattern: match?.pattern ?? null,
      exercise_name: match?.name ?? name.trim(),
      prescribed_sets: n,
      prescribed_reps: null,
      prescribed_weight: null,
      prescribed_rest: null,
      video_link: match?.video_url ?? null,
      instructions: null,
      coach_suggestion: null,
      record_video: false,
      progressed_fields: [],
      order_index: 1000 + count,
      added_by_client: true,
    };
    saveRow(
      "exercise_prescriptions",
      {
        id: ex.id, session_id: sessionId, exercise_name: ex.exercise_name, pattern: ex.pattern, video_link: ex.video_link,
        exercise_library_id: match?.id ?? null, prescribed_sets: n, order_index: ex.order_index, added_by_client: true,
      },
      "id",
      `ex:${ex.id}`
    );
    onAdd(ex);
    setName("");
    setSets("3");
    setOpen(false);
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="mt-4 w-full rounded-xl border border-dashed border-muted/50 py-3 text-sm font-medium text-muted">
        + Add an exercise
      </button>
    );
  }
  return (
    <div className="mt-4 rounded-2xl border border-amber bg-amber-tint p-4">
      <p className="text-sm font-semibold text-ink">This exercise isn&apos;t in Chirag&apos;s plan</p>
      <p className="mt-1 text-sm text-ink/80">
        Chirag didn&apos;t recommend it for this session. Only add it if you actually did it. Extra exercises can make your weekly volume harder to
        compare, so they&apos;re left out of that comparison.
      </p>
      <div className="mt-3 grid grid-cols-[1fr_4.5rem] gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-muted">Exercise</span>
          <input
            list="exercise-library"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Start typing…"
            className="w-full rounded-lg border border-line bg-white px-3 py-2 text-base outline-none focus:border-navy"
          />
          <datalist id="exercise-library">
            {library.map((l) => <option key={l.id} value={l.name} />)}
          </datalist>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-muted">Sets</span>
          <input
            inputMode="numeric"
            value={sets}
            onChange={(e) => setSets(e.target.value)}
            className="w-full rounded-lg border border-line bg-white px-3 py-2 text-center text-base outline-none focus:border-navy"
          />
        </label>
      </div>
      <div className="mt-3 flex justify-end gap-3">
        <button onClick={() => setOpen(false)} className="text-sm text-muted">Cancel</button>
        <button onClick={add} disabled={!name.trim()} className="rounded-xl bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
          Add anyway
        </button>
      </div>
    </div>
  );
}

function placeholderAmount(reps: string | null) {
  const m = reps?.match(/\d+/);
  return m ? m[0] : "–";
}

function fmtDay(d: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(d + "T12:00:00"));
}

function RestTimer({ until, total, onDone }: { until: number; total: number; onDone: () => void }) {
  const [left, setLeft] = useState(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
  useEffect(() => {
    const t = setInterval(() => {
      const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        clearInterval(t);
        if ("vibrate" in navigator) navigator.vibrate?.([200, 100, 200]);
        setTimeout(onDone, 2500);
      }
    }, 250);
    return () => clearInterval(t);
  }, [until, onDone]);

  const pct = total ? (left / total) * 100 : 0;
  return (
    <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20 flex justify-center px-4">
      <div className="flex w-full max-w-md items-center gap-3 overflow-hidden rounded-2xl bg-ink px-4 py-3 text-white shadow-lg">
        <div className="flex-1">
          <p className="text-xs uppercase tracking-wider text-white/60">{left === 0 ? "Rest done" : "Rest"}</p>
          <p className="text-xl font-bold tabular-nums">
            {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
          </p>
          <div className="mt-1 h-1 rounded-full bg-white/20">
            <div className="h-1 rounded-full bg-amber transition-[width]" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <button onClick={onDone} className="rounded-lg bg-white/15 px-3 py-2 text-sm font-medium">
          {left === 0 ? "Close" : "Skip"}
        </button>
      </div>
    </div>
  );
}
