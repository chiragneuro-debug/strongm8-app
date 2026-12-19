"use client";

// Suggested nutrition targets (lib/nutrition-suggest.ts) against what they
// actually eat, editable, saved as their targets from today.

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, SectionTitle } from "@/components/ui";
import { gap, macroCalorieCheck, NUTRITION_PHASES, proteinBuildUp, suggestNutrition, type NutritionInput, type NutritionPhase, type Range } from "@/lib/nutrition-suggest";
import { saveAssessmentTargets } from "@/app/actions/assessment-page";
import { unwrap } from "@/lib/action-result";

type Intake = { calories: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null; days: number; source: string } | null;
type Current = { calories: Range | null; protein: Range | null; carbs: Range | null; fat: Range | null; fiber: Range | null; since: string } | null;
const KEYS = [
  ["calories", "Energy", "kcal"],
  ["protein", "Protein", "g"],
  ["carbs", "Carbs", "g"],
  ["fat", "Fat", "g"],
  ["fiber", "Fibre", "g"],
] as const;
type Key = (typeof KEYS)[number][0];

const tone = { good: "text-done", ok: "text-ink", low: "text-[#9A5419]" };
const box = "w-full min-w-0 rounded-lg border border-line bg-white px-2 py-1.5 text-right text-sm outline-none focus:border-navy";

export default function AssessmentNutrition({
  clientId, base, phase: phase0, intake, current, id,
}: {
  clientId: string;
  base: Omit<NutritionInput, "phase" | "factor">;
  phase: string | null;
  intake: Intake;
  current: Current;
  id?: string;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<NutritionPhase>((NUTRITION_PHASES as string[]).includes(phase0 ?? "") ? (phase0 as NutritionPhase) : "Maintenance");
  const [factor, setFactor] = useState<string>("");
  const s = useMemo(() => suggestNutrition({ ...base, phase, factor: factor.trim() ? Number(factor) : null }), [base, phase, factor]);
  const fromSuggestion = () =>
    s ? (Object.fromEntries(KEYS.map(([k]) => [k, [String(s[k].min), String(s[k].max)]])) as Record<Key, [string, string]>) : null;
  const [edit, setEdit] = useState<Record<Key, [string, string]> | null>(null);
  const vals = edit ?? fromSuggestion();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const set = (k: Key, i: 0 | 1, v: string) => {
    const cur = vals ?? (Object.fromEntries(KEYS.map(([x]) => [x, ["", ""]])) as Record<Key, [string, string]>);
    setEdit({ ...cur, [k]: (i === 0 ? [v, cur[k][1]] : [cur[k][0], v]) as [string, string] });
  };
  const range = (k: Key): Range | null => {
    const v = vals?.[k];
    if (!v) return null;
    const a = Number(v[0]), b = Number(v[1]);
    return Number.isFinite(a) && Number.isFinite(b) && v[0] !== "" && v[1] !== "" ? { min: a, max: b } : null;
  };

  const kcalCheck = (() => {
    const r = (k: Key) => range(k) ?? { min: null, max: null };
    return macroCalorieCheck({ calories: r("calories"), protein: r("protein"), carbs: r("carbs"), fat: r("fat") });
  })();

  async function save() {
    setErr(null);
    setMsg(null);
    const r = Object.fromEntries(KEYS.map(([k]) => [k, range(k)])) as Record<Key, Range | null>;
    if (KEYS.some(([k]) => !r[k])) return setErr("Fill in every min and max.");
    if (kcalCheck && !kcalCheck.ok) return setErr(kcalCheck.message);
    setBusy(true);
    try {
      const pair = (x: Range) => [Math.round(x.min), Math.round(x.max)] as [number, number];
      await unwrap(saveAssessmentTargets({ clientId, phase, calories: pair(r.calories!), protein: pair(r.protein!), carbs: pair(r.carbs!), fat: pair(r.fat!), fiber: pair(r.fiber!) }));
      setMsg("Saved as their targets from today.");
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <span id={id} className="block scroll-mt-24" />
      <SectionTitle>Nutrition</SectionTitle>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Nutrition phase
          <select className={box.replace("text-right", "")} value={phase} onChange={(e) => { setPhase(e.target.value as NutritionPhase); setEdit(null); }}>
            {NUTRITION_PHASES.map((p) => <option key={p}>{p}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Activity factor
          <input className={box} inputMode="decimal" placeholder={s ? String(s.factor) : "1.5"} value={factor} onChange={(e) => { setFactor(e.target.value); setEdit(null); }} />
        </label>
      </div>
      {s ? (
        <p className="mb-3 text-xs text-muted">
          BMR {s.bmr} kcal ({s.bmrMethod}) × {s.factor} ({s.factorWhy}) = {s.tdee} kcal maintenance.
          {phase === "Calorie Deficit" ? " −20%." : phase === "Calorie Surplus" ? " +10%." : ""} Protein {s.proteinPerKg.min.toFixed(1)}–{s.proteinPerKg.max.toFixed(1)} g/kg of {s.proteinBasis}; fat 0.5–1 g/kg of current weight; fibre 14–20 g per 1000 kcal; carbs the rest.
        </p>
      ) : (
        <p className="mb-3 rounded-lg bg-amber-tint px-2 py-1.5 text-xs text-[#9A5419]">No suggestion: needs weight, and either DEXA lean mass or height, age and sex. You can still type targets in.</p>
      )}

      <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1fr)_4.5rem] items-center gap-x-2 gap-y-1.5 text-sm">
        <span />
        <span className="text-center text-xs font-semibold text-muted">min</span>
        <span className="text-center text-xs font-semibold text-muted">max</span>
        <span className="text-right text-xs font-semibold text-muted">eats</span>
        {KEYS.map(([k, l, u]) => {
          const r = range(k);
          const avg = intake?.[k] ?? null;
          const g = r ? gap(avg, r) : null;
          return (
            <div key={k} className="contents">
              <span className="text-ink">{l} <span className="text-xs text-muted">{u}</span></span>
              <input className={box} inputMode="numeric" value={vals?.[k][0] ?? ""} onChange={(e) => set(k, 0, e.target.value)} aria-label={`${l} min`} />
              <input className={box} inputMode="numeric" value={vals?.[k][1] ?? ""} onChange={(e) => set(k, 1, e.target.value)} aria-label={`${l} max`} />
              <span className="text-right">
                <span className="block font-semibold text-ink">{avg ?? "–"}</span>
                {g && <span className={`block text-xs ${tone[g.tone]}`}>{g.text}</span>}
              </span>
            </div>
          );
        })}
      </div>
      {kcalCheck && (
        <p className={`mt-2 text-xs ${kcalCheck.ok ? "text-muted" : "text-red-700"}`}>
          {kcalCheck.ok
            ? `Protein, carbs and fat add up to ${kcalCheck.macroMin}–${kcalCheck.macroMax} kcal.`
            : kcalCheck.message}
        </p>
      )}
      {(() => {
        const p = range("protein");
        const b = p ? proteinBuildUp(intake?.protein ?? null, p.min) : null;
        return b ? (
          <p className="mt-2 rounded-lg bg-amber-tint px-2 py-1.5 text-xs text-ink">
            Protein: eats {intake!.protein} g, {b.gap} g short of {p!.min} g. Build up by 10–20 g a week (about {b.fast === b.slow ? b.fast : `${b.fast}–${b.slow}`} weeks), starting around {b.firstWeek} g in Week 1.
          </p>
        ) : null;
      })()}
      <p className="mt-2 text-xs text-muted">{intake ? `"Eats": average of ${intake.days} day${intake.days === 1 ? "" : "s"} (${intake.source}).` : "No food logged to compare with."}</p>
      {current && (
        <p className="mt-1 text-xs text-muted">
          Current targets (since {current.since}): {current.calories ? `${current.calories.min}–${current.calories.max} kcal` : "–"}, protein {current.protein ? `${current.protein.min}–${current.protein.max}` : "–"} g.
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={save} disabled={busy} className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {busy ? "Saving…" : "Save as their targets"}
        </button>
        {edit && s && <button type="button" onClick={() => setEdit(null)} className="text-sm font-medium text-navy">Back to the suggestion</button>}
        {msg && <span className="text-sm text-done">{msg}</span>}
        {err && <span className="text-sm text-red-700">{err}</span>}
      </div>
    </Card>
  );
}
