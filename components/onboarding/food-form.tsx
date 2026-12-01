"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { submitFood } from "@/app/actions/assessments";
import type { FoodDay } from "@/lib/onboarding";

const DRAFT = "sm8-onb-food";
const MEALS: [keyof FoodDay["meals"], string][] = [["breakfast", "Breakfast"], ["lunch", "Lunch"], ["dinner", "Dinner"], ["snacks", "Snacks and drinks"]];
const blank = (date: string): FoodDay => ({ date, meals: { breakfast: "", lunch: "", dinner: "", snacks: "" }, calories: null, protein: null, carbs: null, fat: null, fiber: null });
const addDays = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);

/** 4 days of everything eaten, meal by meal, plus the day's totals from their tracking app. */
export default function FoodForm({ today }: { today: string }) {
  const router = useRouter();
  const [days, setDays] = useState<FoodDay[]>([3, 2, 1, 0].map((k) => blank(addDays(today, -k))));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT) ?? "null");
      if (Array.isArray(d) && d.length === 4) setDays(d);
    } catch {}
  }, []);
  useEffect(() => localStorage.setItem(DRAFT, JSON.stringify(days)), [days]);
  const upd = (i: number, patch: Partial<FoodDay>) => setDays((ds) => ds.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const n = (v: string) => (v.trim() === "" ? null : Number(v.replace(/[^\d.]/g, "")) || null);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink/85">
        Write down everything you eat and drink for 4 days, as normally as you can: don&apos;t change your diet for it. Include amounts where you can (e.g. &ldquo;2
        rotis, 1 bowl dal, 150 g chicken&rdquo;). If you use a tracking app, add the day&apos;s totals too. It saves on this phone as you go.
      </p>
      {days.map((d, i) => (
        <div key={i} className="rounded-2xl border border-line bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-ink">Day {i + 1}</p>
            <input type="date" max={today} className="rounded-lg border border-line px-2 py-1 text-sm" value={d.date} onChange={(e) => upd(i, { date: e.target.value })} />
          </div>
          {MEALS.map(([k, label]) => (
            <label key={k} className="mt-2 block text-xs font-semibold text-muted">
              {label}
              <textarea rows={2} className="mt-1 w-full rounded-xl border border-line px-3 py-2 text-base font-normal text-ink outline-none focus:border-navy" value={d.meals[k]}
                onChange={(e) => upd(i, { meals: { ...d.meals, [k]: e.target.value } })} />
            </label>
          ))}
          <p className="mt-3 text-xs font-semibold text-muted">Day totals (optional, from your tracking app)</p>
          <div className="mt-1 grid grid-cols-5 gap-1.5">
            {([["calories", "kcal"], ["protein", "Protein g"], ["carbs", "Carbs g"], ["fat", "Fat g"], ["fiber", "Fibre g"]] as [keyof FoodDay, string][]).map(([k, l]) => (
              <label key={k} className="text-[10px] text-muted">
                {l}
                <input inputMode="decimal" className="mt-0.5 w-full rounded-lg border border-line px-1.5 py-1.5 text-sm text-ink" value={(d[k] as number | null) ?? ""} onChange={(e) => upd(i, { [k]: n(e.target.value) } as Partial<FoodDay>)} />
              </label>
            ))}
          </div>
        </div>
      ))}
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await submitFood(days);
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
