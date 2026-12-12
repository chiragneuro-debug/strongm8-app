"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { readFoodFile, submitFood } from "@/app/actions/assessments";
import { unwrap } from "@/lib/action-result";
import type { FoodDay } from "@/lib/onboarding";
import UploadButton from "./upload-button";
import AutoTextarea from "@/components/auto-textarea";

const DRAFT = "sm8-onb-food3";
const TOTALS: [keyof FoodDay, string][] = [["calories", "kcal *"], ["protein", "Protein g"], ["carbs", "Carbs g"], ["fat", "Fat g"], ["fiber", "Fibre g"]];
const blank = (date: string): FoodDay => ({ date, calories: null, protein: null, carbs: null, fat: null, fiber: null, notes: "", files: [] });
const addDays = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const dow = (d: string) => new Date(d + "T12:00:00Z").getUTCDay();
const isWeekend = (d: string) => [0, 6].includes(dow(d));
const dayName = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });

/** Suggested days: the two most recent weekdays and the most recent weekend day, oldest first. */
function suggested(today: string) {
  const weekdays: string[] = [];
  let weekend: string | null = null;
  for (let k = 1; k <= 8 && (weekdays.length < 2 || !weekend); k++) {
    const d = addDays(today, -k);
    if (isWeekend(d)) weekend ??= d;
    else if (weekdays.length < 2) weekdays.push(d);
  }
  return [...weekdays, weekend ?? addDays(today, -3)].sort();
}

/** 3 days (2 weekdays and 1 weekend day): each day's totals, typed or read from a screenshot; meals are optional notes. */
export default function FoodForm({ today, clientId }: { today: string; clientId: string }) {
  const router = useRouter();
  const [days, setDays] = useState<FoodDay[]>(() => suggested(today).map(blank));
  const [reading, setReading] = useState<number | null>(null);
  const [msg, setMsg] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT) ?? "null");
      if (Array.isArray(d) && d.length === 3) setDays(d);
    } catch {}
  }, []);
  useEffect(() => localStorage.setItem(DRAFT, JSON.stringify(days)), [days]);
  const upd = (i: number, patch: Partial<FoodDay>) => setDays((ds) => ds.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const n = (v: string) => (v.trim() === "" ? null : Number(v.replace(/[^\d.]/g, "")) || null);

  async function read(i: number, id: string) {
    setReading(i);
    setMsg((m) => ({ ...m, [i]: "" }));
    try {
      const r = await unwrap(readFoodFile(id));
      const got = r.calories != null;
      setDays((ds) =>
        ds.map((d, j) =>
          j !== i ? d : {
            ...d,
            date: r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date <= today ? r.date : d.date,
            calories: r.calories ?? d.calories, protein: r.protein ?? d.protein, carbs: r.carbs ?? d.carbs, fat: r.fat ?? d.fat, fiber: r.fiber ?? d.fiber,
            notes: d.notes?.trim() ? d.notes : r.notes ?? d.notes,
          }
        )
      );
      setMsg((m) => ({ ...m, [i]: got ? "Read from your screenshot. Please check the numbers." : "Couldn't find the day's totals in that picture. Please type them in." }));
    } catch (e) {
      setMsg((m) => ({ ...m, [i]: (e as Error).message }));
    } finally {
      setReading(null);
    }
  }

  const hasWeekend = days.some((d) => isWeekend(d.date));
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink/85">
        Track what you eat for <b>3 normal days: 2 weekdays and 1 weekend day</b>. Don&apos;t change your diet for it. For each day, upload a screenshot of your
        tracking app (MyFitnessPal, HealthifyMe or similar) or type the totals. It saves on this phone as you go.
      </p>
      {days.map((d, i) => (
        <div key={i} className="rounded-2xl border border-line bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold text-ink">
              Day {i + 1} <span className="font-normal text-muted">· {d.date ? dayName(d.date) : ""}</span>
            </p>
            <input type="date" max={today} aria-label={`Day ${i + 1} date`} className="rounded-lg border border-line px-2 py-1 text-sm" value={d.date} onChange={(e) => upd(i, { date: e.target.value })} />
          </div>
          <div className="mt-3">
            {(d.files ?? []).length > 0 && <p className="text-sm text-ink">✓ Screenshot added</p>}
            <UploadButton clientId={clientId} caption={`Assessment: food log ${d.date}`} accept="image/*,application/pdf" label={(d.files ?? []).length ? "Add another screenshot" : "📷 Upload a screenshot"}
              onUploaded={(m) => { upd(i, { files: [...(d.files ?? []), m.id] }); read(i, m.id); }} />
            {reading === i && <p className="mt-1 text-sm text-muted">Reading it… (about 20 seconds)</p>}
            {msg[i] && <p className="mt-2 rounded-xl bg-amber-tint px-3 py-2 text-sm text-ink">{msg[i]}</p>}
          </div>
          <div className="mt-3 grid grid-cols-5 gap-1.5">
            {TOTALS.map(([k, l]) => (
              <label key={k} className="text-[10px] text-muted">
                {l}
                <input inputMode="decimal" className="mt-0.5 w-full rounded-lg border border-line px-1.5 py-1.5 text-sm text-ink" value={(d[k] as number | null) ?? ""} onChange={(e) => upd(i, { [k]: n(e.target.value) } as Partial<FoodDay>)} />
              </label>
            ))}
          </div>
          <details className="mt-2" open={!!d.notes}>
            <summary className="cursor-pointer text-xs font-semibold text-navy">What you ate (optional)</summary>
            <AutoTextarea rows={3} placeholder="e.g. Breakfast: 2 eggs, toast. Lunch: 2 rotis, dal, sabzi…" className="mt-1 w-full rounded-xl border border-line px-3 py-2 text-base text-ink outline-none focus:border-navy"
              value={d.notes ?? ""} onChange={(e) => upd(i, { notes: e.target.value })} />
          </details>
        </div>
      ))}
      {!hasWeekend && <p className="text-sm text-[#9A5419]">Make one of the days a Saturday or Sunday.</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button
        disabled={busy || reading !== null}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await unwrap(submitFood(days));
            localStorage.removeItem(DRAFT);
            router.push("/start");
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
        className="rounded-xl bg-navy py-3 text-base font-semibold text-white disabled:opacity-60"
      >
        {busy ? "Sending…" : "Submit food log"}
      </button>
    </div>
  );
}
