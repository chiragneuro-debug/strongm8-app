"use client";

import { useEffect, useState } from "react";
import { deleteRow, localDate, pendingRow, saveRow } from "@/lib/outbox";
import { num } from "@/lib/logging";
import { cardioNote } from "@/lib/cardio-text";
import { shrinkPhoto } from "@/lib/upload";
import { clearDraft, readDraft, writeDraft } from "@/lib/draft-store";
import AutoTextarea from "@/components/auto-textarea";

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
  date,
}: {
  clientId: string;
  timezone: string;
  prescriptionId: string;
  mode: string;
  existing: CardioLog | null;
  /** the day it's logged for (default today) */
  date?: string;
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
        notes: cardioNote(p.notes as string) ?? "",
      });
    }
  }, [key]);

  // Half-typed numbers survive leaving the screen
  const draftKey = `cardio-form:${prescriptionId}`;
  useEffect(() => {
    const d = readDraft<typeof v>(draftKey);
    if (d) {
      setV(d);
      setOpen(true);
    }
  }, [draftKey]);
  useEffect(() => {
    if (open) writeDraft(draftKey, v);
  }, [draftKey, open, v]);

  // A fitness tracker screenshot fills in the boxes; the client checks them and saves
  const [reading, setReading] = useState(false);
  const [readMsg, setReadMsg] = useState<string | null>(null);
  async function readShot(file: File | undefined) {
    if (!file) return;
    setReading(true);
    setReadMsg(null);
    try {
      const small = await shrinkPhoto(file, 1600);
      const fd = new FormData();
      fd.append("file", small);
      const res = await fetch("/api/cardio-read", { method: "POST", body: fd });
      const r = await res.json();
      if (!res.ok) throw new Error(r.error ?? "Couldn't read it.");
      const got = r.duration_minutes != null || r.distance_km != null || r.avg_heart_rate != null;
      setV((cur) => ({
        duration: r.duration_minutes != null ? String(r.duration_minutes) : cur.duration,
        distance: r.distance_km != null ? String(r.distance_km) : cur.distance,
        hr: r.avg_heart_rate != null ? String(Math.round(r.avg_heart_rate)) : cur.hr,
        notes: [cur.notes.trim(), r.notes?.trim()].filter(Boolean).join(" · "),
      }));
      setReadMsg(got ? "Filled in from your screenshot. Check the numbers, then Save." : "Couldn't find the numbers in that picture. Please type them in.");
    } catch (e) {
      setReadMsg(navigator.onLine ? (e as Error).message : "You're offline. Please type the numbers in.");
    } finally {
      setReading(false);
    }
  }

  function save() {
    const rowId = id ?? crypto.randomUUID();
    setId(rowId);
    saveRow(
      "cardio_logs",
      {
        id: rowId,
        client_id: clientId,
        cardio_prescription_id: prescriptionId,
        log_date: date ?? localDate(timezone),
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
    clearDraft(draftKey);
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
      <label className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-navy/40 px-3 py-2.5 text-sm font-medium text-navy ${reading ? "opacity-60" : ""}`}>
        {reading ? "Reading your screenshot… (about 10 seconds)" : "📷 Fill in from a tracker screenshot"}
        <input type="file" accept="image/*" className="hidden" disabled={reading} onChange={(e) => { readShot(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {readMsg && <p className="-mt-1 rounded-lg bg-amber-tint px-3 py-2 text-sm text-ink">{readMsg}</p>}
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
        <AutoTextarea className={inputCls} placeholder="Speed, cadence, how it felt" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} />
      </Field>
      <div className="flex justify-end gap-3">
        <button onClick={() => { setOpen(false); clearDraft(draftKey); }} className="text-sm text-muted">
          Cancel
        </button>
        <button onClick={save} disabled={!valid} className="rounded-xl bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
          Save
        </button>
      </div>
    </div>
  );
}

// Cardio by day, laid out like the daily check-in: pick a day from the last
// week, see what was logged that day, add more or fix it. Today's planned
// cardio is logged on its own card; everything else (another session from
// this week's plan, something not in the plan, or a day they missed) is here.
export type ExtraCardioLog = CardioLog & { cardio_prescription_id: string | null; mode: string | null; log_date: string };
type ExtraDraft = { id: string; pid: string; date: string; mode: string; duration: string; distance: string; hr: string; notes: string };
const OTHER = "other";

export function ExtraCardio({
  clientId,
  today,
  options,
  existing,
  loggedToday,
}: {
  clientId: string;
  /** today's date in the client's timezone; cardio can be logged for it or the 6 days before */
  today: string;
  /** this week's planned cardio, to pick from (date: the day it was planned for) */
  options: { id: string; label: string; date?: string | null }[];
  existing: ExtraCardioLog[];
  /** today's planned cardio is already logged (for the dot on Today) */
  loggedToday?: boolean;
}) {
  const toDraft = (l: ExtraCardioLog): ExtraDraft => ({
    id: l.id, pid: l.cardio_prescription_id ?? OTHER, date: l.log_date, mode: l.mode ?? "",
    duration: l.duration_minutes?.toString() ?? "", distance: l.distance_km?.toString() ?? "", hr: l.avg_heart_rate?.toString() ?? "", notes: cardioNote(l.notes) ?? "",
  });
  const dates = Array.from({ length: 7 }, (_, i) => addDaysTo(today, i - 6));
  const [logs, setLogs] = useState<ExtraDraft[]>(existing.map(toDraft));
  const [date, setDate] = useState(today);
  const [edit, setEdit] = useState<ExtraDraft | null>(null);
  const dayLogs = logs.filter((l) => l.date === date);
  // a new log starts on the session planned for that day, if there is one
  const blank = (): ExtraDraft => ({
    id: crypto.randomUUID(), pid: options.find((o) => o.date === date)?.id ?? options[0]?.id ?? OTHER, date, mode: "",
    duration: "", distance: "", hr: "", notes: "",
  });
  const modeOf = (d: ExtraDraft) => (d.pid === OTHER ? d.mode.trim() : options.find((o) => o.id === d.pid)?.label.replace(/^Day \d+ · /, "") ?? "");

  function pick(d: string) {
    setDate(d);
    setEdit(null);
  }
  function save(d: ExtraDraft) {
    saveRow(
      "cardio_logs",
      {
        id: d.id,
        client_id: clientId,
        cardio_prescription_id: d.pid === OTHER ? null : d.pid,
        log_date: d.date,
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
    <div>
      <DayRow dates={dates} today={today} selected={date} onPick={pick} marked={(d) => logs.some((l) => l.date === d) || (d === today && !!loggedToday)} />
      <div className="flex flex-col gap-2">
        {dayLogs.map((l) =>
          edit?.id === l.id ? null : (
            <div key={l.id} className="flex items-center justify-between gap-3">
              <p className="text-sm text-ink">
                {modeOf(l) || "Cardio"}
                {l.pid === OTHER && <span className="text-muted"> (not in plan)</span>}
                {" · "}
                {[l.duration && `${l.duration} min`, l.distance && `${l.distance} km`, l.hr && `${l.hr} bpm`].filter(Boolean).join(" · ")}
              </p>
              <button onClick={() => setEdit(l)} className="text-sm font-medium text-navy">Edit</button>
            </div>
          )
        )}
        {edit ? (
          <div className={`flex flex-col gap-3 ${dayLogs.length ? "border-t border-line pt-3" : ""}`}>
            {date !== today && <p className="text-xs text-muted">Logging for {longDay(date, today)}.</p>}
            <div className="grid grid-cols-1 gap-2">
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
            </div>
            <div className="grid grid-cols-3 items-start gap-2">
              <Field label="Minutes"><input inputMode="decimal" className={inputCls} value={edit.duration} onChange={(e) => setEdit({ ...edit, duration: e.target.value })} /></Field>
              <Field label="Km"><input inputMode="decimal" className={inputCls} value={edit.distance} onChange={(e) => setEdit({ ...edit, distance: e.target.value })} /></Field>
              <Field label="Avg HR"><input inputMode="numeric" className={inputCls} value={edit.hr} onChange={(e) => setEdit({ ...edit, hr: e.target.value })} /></Field>
            </div>
            <Field label="Notes">
              <AutoTextarea className={inputCls} placeholder="Speed, intensity, how it felt" value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />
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
          <div className="flex items-center justify-between gap-3">
            {dayLogs.length ? <span /> : <p className="text-sm text-muted">Nothing logged for {longDay(date, today)}</p>}
            <button onClick={() => setEdit(blank())} className="text-sm font-medium text-navy">
              {dayLogs.length ? "+ Add more" : "Add"}
            </button>
          </div>
        )}
      </div>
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

/**
 * The days this week a mobility set is planned, up to today, each one tickable:
 * for a day that was done but not ticked on the day itself.
 */
export function MobilityDays({
  clientId,
  weekId,
  setLabel,
  days,
}: {
  clientId: string;
  weekId: string;
  setLabel: "A" | "B";
  days: { day: number; date: string; label: string; done: boolean }[];
}) {
  const [done, setDone] = useState<Record<string, boolean>>(() => Object.fromEntries(days.map((d) => [d.date, d.done])));
  const key = (date: string) => `mobility:${date}:${setLabel}`;

  useEffect(() => {
    const next: Record<string, boolean> = {};
    for (const d of days) {
      const p = pendingRow(key(d.date));
      if (p !== undefined) next[d.date] = p !== null;
    }
    if (Object.keys(next).length) setDone((x) => ({ ...x, ...next }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggle(date: string) {
    if (done[date]) deleteRow("mobility_logs", { client_id: clientId, log_date: date, set_label: setLabel }, key(date));
    else
      saveRow(
        "mobility_logs",
        { client_id: clientId, week_id: weekId, log_date: date, set_label: setLabel, completed: true },
        "client_id,log_date,set_label",
        key(date)
      );
    setDone((x) => ({ ...x, [date]: !x[date] }));
  }

  if (!days.length) return null;
  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="text-xs font-medium text-muted">Tick the days you did Set {setLabel}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {days.map((d) => (
          <button
            key={d.date}
            onClick={() => toggle(d.date)}
            aria-pressed={!!done[d.date]}
            className={`rounded-xl px-3 py-2 text-sm font-medium ${done[d.date] ? "bg-progressed text-ink" : "border-2 border-navy text-navy"}`}
          >
            Day {d.day} · {d.label}
            {done[d.date] ? " ✓" : ""}
          </button>
        ))}
      </div>
    </div>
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
  protein_max?: number | null;
  carbs_max?: number | null;
  fiber_max?: number | null;
  fat_min: number | null;
  fat_max: number | null;
  fiber_g: number | null;
  carbs_g: number | null;
} | null;

function range(min: number | null, max: number | null, unit: string) {
  if (min == null && max == null) return undefined;
  if (min != null && max != null && min !== max) return `${min}-${max}${unit}`;
  return `${min ?? max}${unit}`;
}

export type DayValues = { weight: string; calories: string; protein: string; carbs: string; fat: string; fiber: string };
const EMPTY: DayValues = { weight: "", calories: "", protein: "", carbs: "", fat: "", fiber: "" };

function addDaysTo(date: string, n: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** A row of the last 7 days, today last; a dot marks days with something logged. */
function DayRow({ dates, today, selected, onPick, marked }: { dates: string[]; today: string; selected: string; onPick: (d: string) => void; marked: (d: string) => boolean }) {
  return (
    <div className="-mx-1 mb-3 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {dates.map((d) => {
        const dt = new Date(d + "T12:00:00Z");
        const on = d === selected;
        return (
          <button
            key={d}
            onClick={() => onPick(d)}
            aria-pressed={on}
            aria-label={d === today ? "Today" : new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(dt)}
            className={`flex min-w-[2.6rem] flex-1 flex-col items-center rounded-lg py-1.5 text-xs ${on ? "bg-navy text-white" : "text-ink"}`}
          >
            <span className={on ? "text-white/80" : "text-muted"}>{d === today ? "Today" : new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(dt)}</span>
            <span className="font-semibold">{dt.getUTCDate()}</span>
            <span className={`mt-0.5 h-1 w-1 rounded-full ${marked(d) ? (on ? "bg-white" : "bg-navy") : "bg-transparent"}`} />
          </button>
        );
      })}
    </div>
  );
}

function longDay(d: string, today: string) {
  return d === today ? "today" : new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(d + "T12:00:00Z"));
}

/** Today's values with whatever is still waiting to sync for that day laid over them. */
function withPending(date: string, base: DayValues): DayValues {
  const w = pendingRow(`weight:${date}`);
  const n = pendingRow(`nutrition:${date}`);
  if (!w && !n) return base;
  return {
    weight: w?.weight != null ? String(w.weight) : base.weight,
    calories: n?.calories != null ? String(n.calories) : base.calories,
    protein: n?.protein != null ? String(n.protein) : base.protein,
    carbs: n?.carbs != null ? String(n.carbs) : base.carbs,
    fat: n?.fat != null ? String(n.fat) : base.fat,
    fiber: n?.fiber != null ? String(n.fiber) : base.fiber,
  };
}

/**
 * Weight and food for today, or for any of the last 6 days: tap a day to
 * fill in or fix what you missed.
 */
export function DailyCheckIn({
  clientId,
  timezone,
  unit,
  targets,
  today,
  days: initialDays,
}: {
  clientId: string;
  timezone: string;
  unit: "kg" | "lb";
  targets: Targets;
  /** today's date in the client's timezone */
  today: string;
  /** what's already logged, by date (today and the 6 days before) */
  days: Record<string, DayValues>;
}) {
  const dates = Array.from({ length: 7 }, (_, i) => addDaysTo(today, i - 6));
  const [days, setDays] = useState<Record<string, DayValues>>(initialDays);
  const [date, setDate] = useState(today);
  const logged = (d: string) => Object.values(days[d] ?? EMPTY).some(Boolean);
  const [v, setV] = useState<DayValues>(days[today] ?? EMPTY);
  const [saved, setSaved] = useState(false);
  const [open, setOpen] = useState(!logged(today));
  const isToday = date === today;

  useEffect(() => {
    // values saved offline that haven't reached the server yet
    setDays((cur) => Object.fromEntries(dates.map((d) => [d, withPending(d, cur[d] ?? EMPTY)])));
    setV((cur) => withPending(today, cur));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today]);

  function pick(d: string) {
    setDate(d);
    setV(days[d] ?? EMPTY);
    setOpen(!logged(d));
    setSaved(false);
  }

  function save() {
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
    setDays({ ...days, [date]: v });
    setSaved(true);
    setOpen(false);
    setTimeout(() => setSaved(false), 2500);
  }

  const dayPicker = <DayRow dates={dates} today={today} selected={date} onPick={pick} marked={logged} />;
  const dayName = longDay(date, today);

  const set = (k: keyof DayValues) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });

  if (!open) {
    const summary = [
      v.weight && `${v.weight} ${unit}`,
      v.calories && `${v.calories} kcal`,
      v.protein && `${v.protein}g protein`,
    ].filter(Boolean);
    return (
      <div>
      {dayPicker}
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-ink">{summary.length ? summary.join(" · ") : <span className="text-muted">Nothing logged for {dayName}</span>}</p>
        <div className="flex items-center gap-3">
          <SavedNote show={saved} />
          <button onClick={() => setOpen(true)} className="text-sm font-medium text-navy">
            {summary.length ? "Edit" : "Add"}
          </button>
        </div>
      </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {dayPicker}
      <p className="-mt-3 text-xs text-muted">{isToday ? "Weigh yourself in the morning, before food." : `Logging for ${dayName}.`}</p>
      <div className="grid grid-cols-2 items-start gap-2">
        <Field label={`Weight (${unit})`}>
          <input inputMode="decimal" className={inputCls} value={v.weight} onChange={set("weight")} />
        </Field>
        <Field label="Calories" hint={range(targets?.calories_min ?? null, targets?.calories_max ?? null, "")}>
          <input inputMode="numeric" className={inputCls} value={v.calories} onChange={set("calories")} />
        </Field>
      </div>
      <div className="grid grid-cols-4 items-start gap-2">
        <Field label="Protein" hint={range(targets?.protein_g ?? null, targets?.protein_max ?? null, "g")}>
          <input inputMode="decimal" className={inputCls} value={v.protein} onChange={set("protein")} />
        </Field>
        <Field label="Carbs" hint={range(targets?.carbs_g ?? null, targets?.carbs_max ?? null, "g")}>
          <input inputMode="decimal" className={inputCls} value={v.carbs} onChange={set("carbs")} />
        </Field>
        <Field label="Fat" hint={range(targets?.fat_min ?? null, targets?.fat_max ?? null, "g")}>
          <input inputMode="decimal" className={inputCls} value={v.fat} onChange={set("fat")} />
        </Field>
        <Field label="Fiber" hint={range(targets?.fiber_g ?? null, targets?.fiber_max ?? null, "g")}>
          <input inputMode="decimal" className={inputCls} value={v.fiber} onChange={set("fiber")} />
        </Field>
      </div>
      <div className="flex justify-end gap-3">
        {logged(date) && (
          <button onClick={() => { setV(days[date] ?? EMPTY); setOpen(false); }} className="text-sm text-muted">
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
