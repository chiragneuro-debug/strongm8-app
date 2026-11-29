"use client";

import { useEffect, useState } from "react";
import { deleteRow, localDate, pendingRow, saveRow } from "@/lib/outbox";
import { num } from "@/lib/logging";

const inputCls =
  "w-full rounded-lg border border-line bg-white px-3 py-2 text-base outline-none focus:border-navy";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="truncate text-xs font-semibold text-muted">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-muted">Target {hint}</span>}
    </label>
  );
}

function SavedNote({ show }: { show: boolean }) {
  return show ? <span className="text-sm font-medium text-navy">Saved ✓</span> : null;
}

// ---------------------------------------------------------------------------
// Cardio
// ---------------------------------------------------------------------------
export type CardioLog = {
  id: string;
  duration_minutes: number | null;
  distance_km: number | null;
  avg_heart_rate: number | null;
  notes: string | null;
};

export function CardioLogger({
  clientId,
  timezone,
  prescriptionId,
  mode,
  existing,
}: {
  clientId: string;
  timezone: string;
  prescriptionId: string;
  mode: string;
  existing: CardioLog | null;
}) {
  // One log per prescribed cardio session; the id is created on first save.
  const [id, setId] = useState<string | null>(existing?.id ?? null);
  const key = `cardio:${prescriptionId}`;
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(!!existing);
  const [v, setV] = useState({
    duration: existing?.duration_minutes?.toString() ?? "",
    distance: existing?.distance_km?.toString() ?? "",
    hr: existing?.avg_heart_rate?.toString() ?? "",
    notes: existing?.notes ?? "",
  });

  useEffect(() => {
    const p = pendingRow(key);
    if (p) {
      setId(p.id as string);
      setSaved(true);
      setV({
        duration: p.duration_minutes != null ? String(p.duration_minutes) : "",
        distance: p.distance_km != null ? String(p.distance_km) : "",
        hr: p.avg_heart_rate != null ? String(p.avg_heart_rate) : "",
        notes: (p.notes as string) ?? "",
      });
    }
  }, [key]);

  function save() {
    const rowId = id ?? crypto.randomUUID();
    setId(rowId);
    saveRow(
      "cardio_logs",
      {
        id: rowId,
        client_id: clientId,
        cardio_prescription_id: prescriptionId,
        log_date: localDate(timezone),
        mode,
        duration_minutes: num(v.duration),
        distance_km: num(v.distance),
        avg_heart_rate: num(v.hr) != null ? Math.round(num(v.hr)!) : null,
        notes: v.notes.trim() || null,
      },
      "id",
      key
    );
    setSaved(true);
    setOpen(false);
  }

  if (!open) {
    return (
      <div className="mt-3 flex items-center justify-between gap-3">
        {saved ? (
          <p className="text-sm text-ink">
            <span className="font-semibold text-navy">Done ✓</span>{" "}
            {[v.duration && `${v.duration} min`, v.distance && `${v.distance} km`, v.hr && `${v.hr} bpm`].filter(Boolean).join(" · ")}
          </p>
        ) : (
          <span />
        )}
        <button
          onClick={() => setOpen(true)}
          className={saved ? "text-sm font-medium text-navy" : "rounded-xl bg-navy px-4 py-2 text-sm font-medium text-white"}
        >
          {saved ? "Edit" : "Log cardio"}
        </button>
      </div>
    );
  }

  const valid = num(v.duration) != null || num(v.distance) != null;
  return (
    <div className="mt-3 flex flex-col gap-3 border-t border-line pt-3">
      <div className="grid grid-cols-3 gap-2">
        <Field label="Minutes">
          <input inputMode="decimal" className={inputCls} value={v.duration} onChange={(e) => setV({ ...v, duration: e.target.value })} />
        </Field>
        <Field label="Km">
          <input inputMode="decimal" className={inputCls} value={v.distance} onChange={(e) => setV({ ...v, distance: e.target.value })} />
        </Field>
        <Field label="Avg HR">
          <input inputMode="numeric" className={inputCls} value={v.hr} onChange={(e) => setV({ ...v, hr: e.target.value })} />
        </Field>
      </div>
      <Field label="Notes">
        <input className={inputCls} placeholder="Speed, cadence, how it felt" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} />
      </Field>
      <div className="flex justify-end gap-3">
        <button onClick={() => setOpen(false)} className="text-sm text-muted">
          Cancel
        </button>
        <button onClick={save} disabled={!valid} className="rounded-xl bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
          Save
        </button>
      </div>
    </div>
  );
}

// Cardio that isn't today's planned session: another session from this
// week's plan done on a different day, or something not in the plan at all.
export type ExtraCardioLog = CardioLog & { cardio_prescription_id: string | null; mode: string | null };
type ExtraDraft = { id: string; pid: string; mode: string; duration: string; distance: string; hr: string; notes: string };
const OTHER = "other";

export function ExtraCardio({
  clientId,
  timezone,
  options,
  existing,
  primary,
}: {
  clientId: string;
  timezone: string;
  /** this week's planned cardio, to pick from */
  options: { id: string; label: string }[];
  existing: ExtraCardioLog[];
  /** no cardio planned today: show as the main button */
  primary: boolean;
}) {
  const toDraft = (l: ExtraCardioLog): ExtraDraft => ({
    id: l.id, pid: l.cardio_prescription_id ?? OTHER, mode: l.mode ?? "",
    duration: l.duration_minutes?.toString() ?? "", distance: l.distance_km?.toString() ?? "", hr: l.avg_heart_rate?.toString() ?? "", notes: l.notes ?? "",
  });
  const [logs, setLogs] = useState<ExtraDraft[]>(existing.map(toDraft));
  const [edit, setEdit] = useState<ExtraDraft | null>(null);
  const blank = (): ExtraDraft => ({ id: crypto.randomUUID(), pid: options[0]?.id ?? OTHER, mode: "", duration: "", distance: "", hr: "", notes: "" });
  const modeOf = (d: ExtraDraft) => (d.pid === OTHER ? d.mode.trim() : options.find((o) => o.id === d.pid)?.label.replace(/^Day \d+ · /, "") ?? "");

  function save(d: ExtraDraft) {
    saveRow(
      "cardio_logs",
      {
        id: d.id,
        client_id: clientId,
        cardio_prescription_id: d.pid === OTHER ? null : d.pid,
        log_date: localDate(timezone),
        mode: modeOf(d) || null,
        duration_minutes: num(d.duration),
        distance_km: num(d.distance),
        avg_heart_rate: num(d.hr) != null ? Math.round(num(d.hr)!) : null,
        notes: d.notes.trim() || null,
      },
      "id",
      `cardio:log:${d.id}`
    );
    setLogs((ls) => (ls.some((l) => l.id === d.id) ? ls.map((l) => (l.id === d.id ? d : l)) : [...ls, d]));
    setEdit(null);
  }
  function remove(d: ExtraDraft) {
    deleteRow("cardio_logs", { id: d.id }, `cardio:log:${d.id}`);
    setLogs((ls) => ls.filter((l) => l.id !== d.id));
    setEdit(null);
  }

  const valid = edit && (num(edit.duration) != null || num(edit.distance) != null) && (edit.pid !== OTHER || edit.mode.trim());
  return (
    <div className="flex flex-col gap-2">
      {logs.map((l) =>
        edit?.id === l.id ? null : (
          <div key={l.id} className="flex items-center justify-between gap-3 text-sm">
            <p className="text-ink">
              <span className="font-semibold text-navy">✓ {modeOf(l) || "Cardio"}</span>
              {l.pid === OTHER && <span className="text-muted"> (not in plan)</span>}{" "}
              {[l.duration && `${l.duration} min`, l.distance && `${l.distance} km`, l.hr && `${l.hr} bpm`].filter(Boolean).join(" · ")}
            </p>
            <button onClick={() => setEdit(l)} className="text-sm font-medium text-navy">Edit</button>
          </div>
        )
      )}
      {edit ? (
        <div className="flex flex-col gap-3 border-t border-line pt-3 first:border-0 first:pt-0">
          <Field label="What did you do?">
            <select className={inputCls} value={edit.pid} onChange={(e) => setEdit({ ...edit, pid: e.target.value })}>
              {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              <option value={OTHER}>Something not in my plan</option>
            </select>
          </Field>
          {edit.pid === OTHER && (
            <Field label="Type of cardio">
              <input className={inputCls} placeholder="e.g. Football, swimming, hike" value={edit.mode} onChange={(e) => setEdit({ ...edit, mode: e.target.value })} />
            </Field>
          )}
          <div className="grid grid-cols-3 gap-2">
            <Field label="Minutes"><input inputMode="decimal" className={inputCls} value={edit.duration} onChange={(e) => setEdit({ ...edit, duration: e.target.value })} /></Field>
            <Field label="Km"><input inputMode="decimal" className={inputCls} value={edit.distance} onChange={(e) => setEdit({ ...edit, distance: e.target.value })} /></Field>
            <Field label="Avg HR"><input inputMode="numeric" className={inputCls} value={edit.hr} onChange={(e) => setEdit({ ...edit, hr: e.target.value })} /></Field>
          </div>
          <Field label="Notes">
            <input className={inputCls} placeholder="Speed, intensity, how it felt" value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />
          </Field>
          <div className="flex items-center justify-between gap-3">
            {logs.some((l) => l.id === edit.id) ? <button onClick={() => remove(edit)} className="text-sm text-[#9A5419]">Delete</button> : <span />}
            <div className="flex gap-3">
              <button onClick={() => setEdit(null)} className="text-sm text-muted">Cancel</button>
              <button onClick={() => save(edit)} disabled={!valid} className="rounded-xl bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Save</button>
            </div>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setEdit(blank())}
          className={primary && logs.length === 0 ? "rounded-xl bg-navy px-4 py-2 text-sm font-medium text-white" : "self-start text-sm font-medium text-navy"}
        >
          {logs.length ? "+ Log more cardio" : primary ? "Log cardio" : "+ Log other cardio"}
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Mobility
// ---------------------------------------------------------------------------
export function MobilityDone({
  clientId,
  weekId,
  timezone,
  setLabel,
  initiallyDone,
}: {
  clientId: string;
  weekId: string;
  timezone: string;
  setLabel: "A" | "B";
  initiallyDone: boolean;
}) {
  const [done, setDone] = useState(initiallyDone);
  const date = () => localDate(timezone);
  const key = () => `mobility:${date()}:${setLabel}`;

  useEffect(() => {
    const p = pendingRow(key());
    if (p !== undefined) setDone(p !== null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggle() {
    if (done) {
      deleteRow("mobility_logs", { client_id: clientId, log_date: date(), set_label: setLabel }, key());
    } else {
      saveRow(
        "mobility_logs",
        { client_id: clientId, week_id: weekId, log_date: date(), set_label: setLabel, completed: true },
        "client_id,log_date,set_label",
        key()
      );
    }
    setDone(!done);
  }

  return (
    <button
      onClick={toggle}
      aria-pressed={done}
      className={`mt-3 w-full rounded-xl px-4 py-2.5 text-sm font-medium ${
        done ? "bg-progressed text-ink" : "border-2 border-navy text-navy"
      }`}
    >
      {done ? `Mobility Set ${setLabel} done ✓` : `Mark Set ${setLabel} done`}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Daily check-in: weight + nutrition
// ---------------------------------------------------------------------------
export type Targets = {
  goal: string | null;
  calories_min: number | null;
  calories_max: number | null;
  protein_g: number | null;
  fat_min: number | null;
  fat_max: number | null;
  fiber_g: number | null;
  carbs_g: number | null;
} | null;

type DayValues = { weight: string; calories: string; protein: string; carbs: string; fat: string; fiber: string };

function range(min: number | null, max: number | null, unit: string) {
  if (min == null && max == null) return undefined;
  if (min != null && max != null && min !== max) return `${min}-${max}${unit}`;
  return `${min ?? max}${unit}`;
}

export function DailyCheckIn({
  clientId,
  timezone,
  unit,
  targets,
  initial,
}: {
  clientId: string;
  timezone: string;
  unit: "kg" | "lb";
  targets: Targets;
  initial: DayValues;
}) {
  const [v, setV] = useState<DayValues>(initial);
  const [saved, setSaved] = useState(false);
  const hasAny = Object.values(initial).some(Boolean);
  const [open, setOpen] = useState(!hasAny);

  useEffect(() => {
    const date = localDate(timezone);
    const w = pendingRow(`weight:${date}`);
    const n = pendingRow(`nutrition:${date}`);
    if (w || n) {
      setV((cur) => ({
        weight: w?.weight != null ? String(w.weight) : cur.weight,
        calories: n?.calories != null ? String(n.calories) : cur.calories,
        protein: n?.protein != null ? String(n.protein) : cur.protein,
        carbs: n?.carbs != null ? String(n.carbs) : cur.carbs,
        fat: n?.fat != null ? String(n.fat) : cur.fat,
        fiber: n?.fiber != null ? String(n.fiber) : cur.fiber,
      }));
    }
  }, [timezone]);

  function save() {
    const date = localDate(timezone);
    const weight = num(v.weight);
    if (weight != null) {
      saveRow("weight_logs", { client_id: clientId, log_date: date, weight, unit }, "client_id,log_date", `weight:${date}`);
    }
    const nutrition = {
      calories: num(v.calories) != null ? Math.round(num(v.calories)!) : null,
      protein: num(v.protein),
      carbs: num(v.carbs),
      fat: num(v.fat),
      fiber: num(v.fiber),
    };
    if (Object.values(nutrition).some((x) => x != null)) {
      saveRow("nutrition_logs", { client_id: clientId, log_date: date, ...nutrition }, "client_id,log_date", `nutrition:${date}`);
    }
    setSaved(true);
    setOpen(false);
    setTimeout(() => setSaved(false), 2500);
  }

  const set = (k: keyof DayValues) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });

  if (!open) {
    const summary = [
      v.weight && `${v.weight} ${unit}`,
      v.calories && `${v.calories} kcal`,
      v.protein && `${v.protein}g protein`,
    ].filter(Boolean);
    return (
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-ink">{summary.length ? summary.join(" · ") : <span className="text-muted">Nothing logged yet today</span>}</p>
        <div className="flex items-center gap-3">
          <SavedNote show={saved} />
          <button onClick={() => setOpen(true)} className="text-sm font-medium text-navy">
            Edit
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted">Weigh yourself in the morning, before food.</p>
      <div className="grid grid-cols-2 items-start gap-2">
        <Field label={`Weight (${unit})`}>
          <input inputMode="decimal" className={inputCls} value={v.weight} onChange={set("weight")} />
        </Field>
        <Field label="Calories" hint={range(targets?.calories_min ?? null, targets?.calories_max ?? null, "")}>
          <input inputMode="numeric" className={inputCls} value={v.calories} onChange={set("calories")} />
        </Field>
      </div>
      <div className="grid grid-cols-4 items-start gap-2">
        <Field label="Protein" hint={range(targets?.protein_g ?? null, null, "g")}>
          <input inputMode="decimal" className={inputCls} value={v.protein} onChange={set("protein")} />
        </Field>
        <Field label="Carbs" hint={range(targets?.carbs_g ?? null, null, "g")}>
          <input inputMode="decimal" className={inputCls} value={v.carbs} onChange={set("carbs")} />
        </Field>
        <Field label="Fat" hint={range(targets?.fat_min ?? null, targets?.fat_max ?? null, "g")}>
          <input inputMode="decimal" className={inputCls} value={v.fat} onChange={set("fat")} />
        </Field>
        <Field label="Fiber" hint={range(targets?.fiber_g ?? null, null, "g")}>
          <input inputMode="decimal" className={inputCls} value={v.fiber} onChange={set("fiber")} />
        </Field>
      </div>
      <div className="flex justify-end gap-3">
        {hasAny && (
          <button onClick={() => setOpen(false)} className="text-sm text-muted">
            Cancel
          </button>
        )}
        <button
          onClick={save}
          disabled={!Object.values(v).some((x) => num(x) != null)}
          className="rounded-xl bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Save
        </button>
      </div>
    </div>
  );
}
