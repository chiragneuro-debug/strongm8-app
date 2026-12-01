"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { coachStep, saveIntake, type CoachStep } from "@/app/actions/onboarding-coach";
import { Card, SectionTitle } from "@/components/ui";

export function CoachStepButton({ clientId, step, label, needsLevel }: { clientId: string; step: CoachStep; label: string; needsLevel?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <button
        disabled={busy || needsLevel}
        onClick={async () => {
          if (!confirm(`${label}?`)) return;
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
        className="w-full rounded-lg bg-navy px-3 py-2 text-sm font-medium text-white disabled:opacity-40"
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

export function IntakeForm({ clientId, initial, level }: { clientId: string; initial: Record<string, string>; level: string | null }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [lvl, setLvl] = useState(level ?? "");
  const [state, setState] = useState<string | null>(null);
  return (
    <Card>
      <SectionTitle aside={state ? <span className="text-xs text-muted">{state}</span> : undefined}>Onboarding call notes</SectionTitle>
      <label className="mb-3 flex items-center justify-between gap-2 text-sm font-medium text-ink">
        Level (decides their fitness tests)
        <select className="rounded-lg border border-line px-2 py-1.5 text-sm" value={lvl} onChange={(e) => setLvl(e.target.value)}>
          <option value="">–</option>
          {["Beginner", "Intermediate", "Advanced"].map((x) => <option key={x}>{x}</option>)}
        </select>
      </label>
      <div className="flex flex-col gap-2">
        {FIELDS.map(([k, label]) => (
          <label key={k} className="text-xs font-semibold text-muted">
            {label}
            <textarea rows={k === "suggestions" || k === "recommendations" || k === "training_age" ? 3 : 1} className="mt-0.5 w-full rounded-lg border border-line px-2 py-1.5 text-sm font-normal text-ink"
              value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
          </label>
        ))}
      </div>
      <button
        onClick={async () => {
          setState("Saving…");
          try {
            await saveIntake(clientId, v, lvl || null);
            setState("Saved ✓");
            router.refresh();
          } catch (e) {
            setState((e as Error).message);
          }
        }}
        className="mt-3 rounded-lg border-2 border-navy px-3 py-1.5 text-sm font-medium text-navy"
      >
        Save notes
      </button>
    </Card>
  );
}
