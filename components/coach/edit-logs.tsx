"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { LoggedSet, LoggedWarmup } from "@/lib/logging";
import { num } from "@/lib/logging";
import { saveExerciseLogs, type SetEdit } from "@/app/actions/edit-logs";
import { unwrap } from "@/lib/action-result";

type Row = { n: number; amount: string; weight: string; unit: "kg" | "lb"; rir: string; timed: boolean; remove: boolean; warm: boolean };

const str = (v: number | null | undefined) => (v == null ? "" : String(v));

function toRow(s: LoggedSet | LoggedWarmup, warm: boolean): Row {
  const timed = s.duration_seconds != null && s.reps_logged == null;
  return {
    n: s.set_number,
    amount: str(timed ? s.duration_seconds : s.reps_logged),
    weight: str(s.weight_logged),
    unit: s.weight_unit,
    rir: warm ? "" : str((s as LoggedSet).rir_logged),
    timed,
    remove: false,
    warm,
  };
}

const box = "w-full rounded-lg border border-line bg-white px-2 py-1.5 text-center text-base outline-none focus:border-navy";

// Coach: fix what a client typed for one exercise (reps or seconds, weight, unit, RIR),
// or remove a set logged by mistake. Opens in place under the logged sets.
export default function EditLogs({
  clientId,
  exerciseId,
  sets,
  warmups,
}: {
  clientId: string;
  exerciseId: string;
  sets: LoggedSet[];
  warmups: LoggedWarmup[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!sets.length && !warmups.length) return null;

  const begin = () => {
    setRows([...warmups.map((w) => toRow(w, true)), ...sets.map((s) => toRow(s, false))]);
    setError(null);
    setOpen(true);
  };
  const edit = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = () => {
    const toEdit = (r: Row): SetEdit => ({
      set_number: r.n,
      reps_logged: r.timed ? null : num(r.amount),
      duration_seconds: r.timed ? num(r.amount) : null,
      weight_logged: num(r.weight),
      weight_unit: r.unit,
      rir_logged: r.warm ? undefined : num(r.rir),
      remove: r.remove,
    });
    setError(null);
    start(async () => {
      try {
        await unwrap(saveExerciseLogs(clientId, exerciseId, rows.filter((r) => !r.warm).map(toEdit), rows.filter((r) => r.warm).map(toEdit)));
        setOpen(false);
        router.refresh();
      } catch (e) {
        setError((e as Error).message);
      }
    });
  };

  if (!open)
    return (
      <button type="button" onClick={begin} className="mt-1 text-xs font-semibold text-navy">
        Edit logged sets
      </button>
    );

  return (
    <div className="mt-2 rounded-xl border border-line bg-paper p-2.5">
      <div className="mb-1 grid grid-cols-[3.2rem_1fr_1fr_3.2rem_2.6rem_1.5rem] items-center gap-1.5 text-[11px] font-semibold uppercase text-muted">
        <span>Set</span>
        <span className="text-center">Reps/s</span>
        <span className="text-center">Weight</span>
        <span className="text-center">Unit</span>
        <span className="text-center">RIR</span>
        <span />
      </div>
      <ul className="flex flex-col gap-1.5">
        {rows.map((r, i) => (
          <li key={`${r.warm}-${r.n}`} className={`grid grid-cols-[3.2rem_1fr_1fr_3.2rem_2.6rem_1.5rem] items-center gap-1.5 ${r.remove ? "opacity-40" : ""}`}>
            <span className={`text-xs font-semibold ${r.warm ? "text-[#9A5419]" : "text-ink"}`}>
              {r.warm ? `W${r.n}` : `S${r.n}`}
              {r.timed && <span className="block font-normal text-muted">secs</span>}
            </span>
            <input inputMode="numeric" value={r.amount} disabled={r.remove} onChange={(e) => edit(i, { amount: e.target.value })} className={box} aria-label={r.timed ? "Seconds" : "Reps"} />
            <input inputMode="decimal" value={r.weight} disabled={r.remove} onChange={(e) => edit(i, { weight: e.target.value })} className={box} aria-label="Weight" />
            <button
              type="button"
              disabled={r.remove}
              onClick={() => edit(i, { unit: r.unit === "kg" ? "lb" : "kg" })}
              className="rounded-lg border border-line bg-white py-1.5 text-sm"
            >
              {r.unit}
            </button>
            {r.warm ? (
              <span />
            ) : (
              <input inputMode="numeric" value={r.rir} disabled={r.remove} onChange={(e) => edit(i, { rir: e.target.value })} className={box} aria-label="RIR" />
            )}
            <button
              type="button"
              onClick={() => edit(i, { remove: !r.remove })}
              className="text-base text-muted"
              aria-label={r.remove ? "Keep this set" : "Remove this set"}
              title={r.remove ? "Keep" : "Remove"}
            >
              {r.remove ? "↺" : "×"}
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="mt-2 text-xs text-[#B3261E]">{error}</p>}
      <div className="mt-2.5 flex items-center gap-3">
        <button type="button" onClick={save} disabled={pending} className="rounded-full bg-navy px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={() => setOpen(false)} disabled={pending} className="text-sm text-muted">
          Cancel
        </button>
      </div>
    </div>
  );
}
