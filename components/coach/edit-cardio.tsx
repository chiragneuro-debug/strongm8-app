"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { num } from "@/lib/logging";
import { saveCardioLog } from "@/app/actions/edit-logs";
import { unwrap } from "@/lib/action-result";

type Log = { id?: string; log_date: string; mode: string | null; duration_minutes: number | null; distance_km: number | null; avg_heart_rate: number | null };

const str = (v: number | null) => (v == null ? "" : String(v));
const box = "w-full rounded-lg border border-line bg-white px-2 py-1.5 text-base outline-none focus:border-navy";

// Coach: fix a client's cardio log (date, type, minutes, km, heart rate) or remove it.
export default function EditCardio({ clientId, log }: { clientId: string; log: Log }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ date: "", mode: "", mins: "", km: "", hr: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!log.id) return null;
  const id = log.id;

  const run = (edit: Parameters<typeof saveCardioLog>[2]) => {
    setError(null);
    start(async () => {
      try {
        await unwrap(saveCardioLog(clientId, id, edit));
        setOpen(false);
        router.refresh();
      } catch (e) {
        setError((e as Error).message);
      }
    });
  };

  if (!open)
    return (
      <button
        type="button"
        onClick={() => {
          setF({ date: log.log_date, mode: log.mode ?? "", mins: str(log.duration_minutes), km: str(log.distance_km), hr: str(log.avg_heart_rate) });
          setError(null);
          setOpen(true);
        }}
        className="ml-2 text-xs font-semibold text-navy"
      >
        Edit
      </button>
    );

  const field = (label: string, el: React.ReactNode) => (
    <label className="flex flex-col gap-0.5 text-[11px] font-semibold uppercase text-muted">
      {label}
      {el}
    </label>
  );

  return (
    <div className="mt-1.5 rounded-xl border border-line bg-paper p-2.5">
      <div className="grid grid-cols-2 gap-2">
        {field("Date", <input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className={box} />)}
        {field("Type", <input value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })} className={box} />)}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {field("Minutes", <input inputMode="decimal" value={f.mins} onChange={(e) => setF({ ...f, mins: e.target.value })} className={box} />)}
        {field("Km", <input inputMode="decimal" value={f.km} onChange={(e) => setF({ ...f, km: e.target.value })} className={box} />)}
        {field("Avg HR", <input inputMode="numeric" value={f.hr} onChange={(e) => setF({ ...f, hr: e.target.value })} className={box} />)}
      </div>
      {error && <p className="mt-2 text-xs text-[#B3261E]">{error}</p>}
      <div className="mt-2.5 flex items-center gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={() => run({ log_date: f.date, mode: f.mode, duration_minutes: num(f.mins), distance_km: num(f.km), avg_heart_rate: num(f.hr) })}
          className="rounded-full bg-navy px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={() => setOpen(false)} disabled={pending} className="text-sm text-muted">
          Cancel
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (confirm("Remove this cardio log?")) run(null);
          }}
          className="ml-auto text-sm text-[#B3261E]"
        >
          Remove
        </button>
      </div>
    </div>
  );
}
