"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { coachStep, saveIntake, type CoachStep } from "@/app/actions/onboarding-coach";
import { Card, SectionTitle } from "@/components/ui";
import AutoTextarea from "@/components/auto-textarea";

export function CoachStepButton({ clientId, step, label, needsLevel, variant = "solid", confirmText }: { clientId: string; step: CoachStep; label: string; needsLevel?: boolean; variant?: "solid" | "outline" | "danger"; confirmText?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <button
        disabled={busy || needsLevel}
        onClick={async () => {
          if (!confirm(confirmText ?? `${label}?`)) return;
          setBusy(true);
          setError(null);
          try {
            await coachStep(clientId, step);
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
        className={`w-full rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-40 ${variant === "solid" ? "bg-navy text-white" : variant === "danger" ? "border border-red-300 text-red-800" : "border border-navy text-navy"}`}
      >
        {busy ? "Saving…" : label}
      </button>
      {needsLevel && <p className="mt-1 text-xs text-[#9A5419]">Set their level below first: it decides which fitness tests they get.</p>}
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}

// The intake sheet's "Onboarding Assessment" block, filled in on the call
const FIELDS: [string, string][] = [
  ["training_age", "Training age / history"], ["comorbidities", "Comorbidities"], ["injuries", "Injuries"], ["location", "Location of training / equipment"],
  ["goals", "Training goal(s)"], ["nutrition_goal", "Nutritional goal"], ["sleep", "Sleep"], ["diet", "Dietary preference"],
  ["calories", "Calorie intake"], ["protein", "Protein intake"], ["supplements", "Supplements"], ["height", "Height"], ["weight", "Weight"],
  ["schedule", "Days and time available"], ["suggestions", "Suggestions"], ["recommendations", "Recommendations"],
];

/**
 * Notes from the onboarding call. Empty fields start with what they already
 * told us (About you, the food log, the fitness tests), so the call confirms
 * rather than re-asks. Saves as you type.
 */
export function IntakeForm({ clientId, initial, suggested = {}, level }: { clientId: string; initial: Record<string, string>; suggested?: Record<string, string>; level: string | null }) {
  const router = useRouter();
  const start = Object.fromEntries(FIELDS.map(([k]) => [k, initial[k]?.trim() ? initial[k] : suggested[k] ?? ""]));
  const [v, setV] = useState<Record<string, string>>(start);
  const [lvl, setLvl] = useState(level ?? "");
  const [state, setState] = useState<string | null>(null);
  const dirty = useRef(false);
  const prefilled = (k: string) => !initial[k]?.trim() && !!suggested[k] && v[k] === suggested[k];

  async function save(values: Record<string, string>, level: string) {
    setState("Saving…");
    try {
      await saveIntake(clientId, values, level || null);
      setState("Saved ✓");
    } catch (e) {
      setState((e as Error).message);
    }
  }
  // Autosave a second and a half after the last change
  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(() => save(v, lvl), 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);
  const edit = (k: string, val: string) => {
    dirty.current = true;
    setV((x) => ({ ...x, [k]: val }));
  };

  return (
    <Card>
      <SectionTitle aside={state ? <span className="text-xs text-muted">{state}</span> : undefined}>Onboarding call notes</SectionTitle>
      <label className="mb-3 flex items-center justify-between gap-2 text-sm font-medium text-ink">
        Level (decides their fitness tests)
        <select
          className="rounded-lg border border-line px-2 py-1.5 text-sm"
          value={lvl}
          onChange={async (e) => {
            setLvl(e.target.value);
            await save(v, e.target.value);
            router.refresh();
          }}
        >
          <option value="">–</option>
          {["Beginner", "Intermediate", "Advanced"].map((x) => <option key={x}>{x}</option>)}
        </select>
      </label>
      {Object.keys(suggested).some((k) => prefilled(k)) && (
        <p className="mb-2 rounded-lg bg-navy-tint px-2.5 py-1.5 text-xs text-ink">Fields marked <b>from them</b> are filled in from their About you form, food log and tests. Check them on the call.</p>
      )}
      <div className="flex flex-col gap-2">
        {FIELDS.map(([k, label]) => (
          <label key={k} className="text-xs font-semibold text-muted">
            {label}
            {prefilled(k) && <span className="ml-1.5 rounded bg-navy-tint px-1 py-px text-[10px] font-semibold text-navy">from them</span>}
            <AutoTextarea rows={k === "suggestions" || k === "recommendations" ? 3 : 1} className="mt-0.5 w-full rounded-lg border border-line px-2 py-1.5 text-sm font-normal text-ink"
              value={v[k] ?? ""} onChange={(e) => edit(k, e.target.value)} />
          </label>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">Saves as you type.</p>
    </Card>
  );
}
