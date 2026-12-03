"use client";

import type { SetTarget } from "@/lib/logging";

// The week editor's extras for one exercise: warm-up sets, and different
// reps/weight for each working set ("set by set").

type Ex = {
  prescribed_sets: number | null;
  prescribed_reps: string | null;
  prescribed_weight: string | null;
  set_plan: SetTarget[] | null;
  warmup_sets: SetTarget[];
};

const cell = "w-full min-w-0 rounded-md border border-line bg-white px-2 py-1 text-base outline-none focus:border-navy md:text-sm";

/** Resize a per-set plan when the number of sets changes (new sets copy the last) */
export function resizePlan(plan: SetTarget[] | null, sets: number | null): SetTarget[] | null {
  if (!plan) return null;
  const n = Math.max(1, sets ?? 1);
  const out = plan.slice(0, n);
  while (out.length < n) out.push({ ...(out[out.length - 1] ?? { reps: null, weight: null }) });
  return out;
}

export default function SetPlan({ ex, onChange }: { ex: Ex; onChange: (patch: Partial<Ex>) => void }) {
  const perSet = !!ex.set_plan;
  const n = Math.max(1, ex.prescribed_sets ?? 1);
  const plan = resizePlan(ex.set_plan, n) ?? [];
  const warm = ex.warmup_sets ?? [];

  const setPlanAt = (i: number, patch: Partial<SetTarget>) => onChange({ set_plan: plan.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const setWarmAt = (i: number, patch: Partial<SetTarget>) => onChange({ warmup_sets: warm.map((p, j) => (j === i ? { ...p, ...patch } : p)) });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2 text-xs">
        <button
          type="button"
          onClick={() => onChange({ warmup_sets: [...warm, { reps: warm[warm.length - 1]?.reps ?? "10", weight: null }] })}
          className="rounded-full border border-line bg-white px-2.5 py-1 font-medium text-navy"
        >
          + Warm-up set
        </button>
        <button
          type="button"
          aria-pressed={perSet}
          onClick={() =>
            onChange({
              set_plan: perSet ? null : Array.from({ length: n }, () => ({ reps: ex.prescribed_reps, weight: ex.prescribed_weight })),
            })
          }
          className={`rounded-full border px-2.5 py-1 font-medium ${perSet ? "border-navy bg-navy text-white" : "border-line bg-white text-navy"}`}
        >
          {perSet ? "✓ Set by set" : "Set by set"}
        </button>
      </div>

      {warm.length > 0 && (
        <div className="rounded-lg bg-amber-tint/60 p-2">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#9A5419]">Warm-up sets (not counted)</p>
          <div className="flex flex-col gap-1">
            {warm.map((w, i) => (
              <div key={i} className="grid grid-cols-[2rem_1fr_1fr_1.75rem] items-center gap-1.5">
                <span className="text-center text-xs font-semibold text-[#9A5419]">W{i + 1}</span>
                <input aria-label={`Warm-up ${i + 1} reps`} className={cell} value={w.reps ?? ""} placeholder="Reps" onChange={(e) => setWarmAt(i, { reps: e.target.value || null })} />
                <input aria-label={`Warm-up ${i + 1} weight`} className={cell} value={w.weight ?? ""} placeholder="Weight (optional)" onChange={(e) => setWarmAt(i, { weight: e.target.value || null })} />
                <button type="button" aria-label={`Remove warm-up ${i + 1}`} onClick={() => onChange({ warmup_sets: warm.filter((_, j) => j !== i) })} className="text-sm text-muted">
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {perSet && (
        <div className="rounded-lg bg-navy-tint/60 p-2">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-navy">Each working set (change the number under Sets)</p>
          <div className="flex flex-col gap-1">
            {plan.map((p, i) => (
              <div key={i} className="grid grid-cols-[2rem_1fr_1fr_1.75rem] items-center gap-1.5">
                <span className="text-center text-xs font-semibold text-navy">{i + 1}</span>
                <input aria-label={`Set ${i + 1} reps`} className={cell} value={p.reps ?? ""} placeholder={ex.prescribed_reps ?? "Reps"} onChange={(e) => setPlanAt(i, { reps: e.target.value || null })} />
                <input aria-label={`Set ${i + 1} weight`} className={cell} value={p.weight ?? ""} placeholder={ex.prescribed_weight ?? "Weight"} onChange={(e) => setPlanAt(i, { weight: e.target.value || null })} />
                <span />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Superset letters from "linked to the next exercise" flags: each run of two
 * or more linked exercises gets the next letter (A, B, C…), singles get none.
 */
export function relabel<T extends { superset: string | null }>(exs: T[], linked: boolean[]): T[] {
  let letter = 0;
  const out = exs.map((e) => ({ ...e, superset: null as string | null }));
  for (let i = 0; i < out.length; ) {
    let j = i;
    while (j < out.length - 1 && linked[j]) j++;
    if (j > i) {
      const l = String.fromCharCode(65 + (letter++ % 26));
      for (let k = i; k <= j; k++) out[k].superset = l;
    }
    i = j + 1;
  }
  return out;
}

export const linkedFlags = (exs: { superset: string | null }[]) => exs.map((e, i) => !!e.superset && e.superset === exs[i + 1]?.superset);
