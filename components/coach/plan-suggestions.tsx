"use client";

// What the AI's review suggests for the next phase's plan, as a table at the
// top of the plan step (Chirag, 2026-12-19): the phase, what to maintain, what
// to hold, and everything else on Progress. Each line has its own Apply, and
// Apply all sets the lot. Nothing is saved until the plan is saved, and a line
// reads "In plan" from the grid itself, so a row changed by hand afterwards
// shows as not applied again.

import type { AdviceLine, Call, PlanAdvice } from "@/lib/phase-plan";

const AMBER = "text-[#9A5419]";
const CHIP: Record<Call | "phase", string> = {
  phase: "bg-paper text-ink",
  maintain: `bg-amber-tint ${AMBER}`,
  hold: "bg-navy-tint text-navy",
  progress: "bg-done-tint text-done",
};
const NAME: Record<Call | "phase", string> = { phase: "Phase", maintain: "Maintain", hold: "Hold", progress: "Progress" };
const GRID = "grid grid-cols-[4.75rem_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 px-3 py-2.5 sm:grid-cols-[4.75rem_minmax(0,13rem)_minmax(0,8rem)_minmax(0,1fr)_5.5rem] sm:items-baseline";

function Line({ kind, name, load, why, state, onApply }: { kind: Call | "phase"; name: string; load: string; why: string; state: "apply" | "applied" | "none"; onApply: () => void }) {
  return (
    <li className={GRID}>
      <span className={`justify-self-start rounded-full px-2 py-0.5 text-xs font-medium sm:order-1 ${CHIP[kind]}`}>{NAME[kind]}</span>
      <p className="min-w-0 text-sm font-medium text-ink sm:order-2">{name}</p>
      <div className="justify-self-end text-right sm:order-5">
        {state === "applied" ? (
          <span className="whitespace-nowrap text-xs font-medium text-done">✓ In plan</span>
        ) : state === "apply" ? (
          <button type="button" onClick={onApply} className="rounded-full border border-navy px-3 py-0.5 text-xs font-medium text-navy">
            Apply
          </button>
        ) : (
          <span className="whitespace-nowrap text-xs text-muted">Not in plan</span>
        )}
      </div>
      <p className="hidden text-sm text-ink sm:order-3 sm:block">{load}</p>
      <p className="col-span-2 col-start-2 min-w-0 text-xs text-muted sm:order-4 sm:col-span-1 sm:col-start-auto">
        {load && <span className="text-ink sm:hidden">{load}{why ? " · " : ""}</span>}
        {why}
      </p>
    </li>
  );
}

export default function PlanSuggestions({
  advice, phase, phaseApplied, lines, onPhase, onLine, onAll,
}: {
  advice: PlanAdvice;
  /** the suggested phase as the plan names it; null when it is not one of the plan's phases */
  phase: string | null;
  phaseApplied: boolean;
  lines: AdviceLine[];
  onPhase: () => void;
  onLine: (line: AdviceLine) => void;
  onAll: () => void;
}) {
  const open = lines.filter((l) => l.found && !l.applied).length + (phase && !phaseApplied ? 1 : 0);
  const count = (c: Call) => lines.filter((l) => l.call === c && l.found).reduce((n, l) => n + (c === "progress" ? l.exercises.length : 1), 0);
  return (
    <section aria-label="AI suggestions for the plan" className="overflow-hidden rounded-xl border border-line">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 bg-paper px-3 py-2">
        <p className="text-xs font-semibold text-ink">AI suggestions</p>
        <p className="text-xs text-muted">
          {count("maintain")} to maintain · {count("hold")} to hold · {count("progress")} to progress
        </p>
      </header>
      <div className={`${GRID} hidden border-t border-line !py-1.5 text-[11px] font-medium text-muted sm:grid`}>
        <span className="order-1">Call</span>
        <span className="order-2">Exercise</span>
        <span className="order-3">Load</span>
        <span className="order-4">Why</span>
        <span className="order-5" />
      </div>
      <ul className="divide-y divide-line border-t border-line">
        <Line
          kind="phase"
          name={`${advice.choice === "switch" ? "Switch to" : "Continue"} ${phase ?? advice.phase}`}
          load=""
          why={advice.reason}
          state={!phase ? "none" : phaseApplied ? "applied" : "apply"}
          onApply={onPhase}
        />
        {lines.map((l) => (
          <Line
            key={l.key}
            kind={l.call}
            name={l.call === "progress" ? (l.exercises.length === 1 ? l.exercises[0] : `The other ${l.exercises.length} exercises`) : l.exercises[0]}
            load={l.call === "progress" ? "" : l.loadText}
            why={l.call === "progress" ? (l.exercises.length === 1 ? "" : l.exercises.join(", ")) : l.reason}
            state={!l.found ? "none" : l.applied ? "applied" : "apply"}
            onApply={() => onLine(l)}
          />
        ))}
      </ul>
      <footer className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line bg-paper px-3 py-2">
        <p className="min-w-0 flex-1 basis-56 text-xs text-muted">
          Maintain keeps sets, reps and load the same all phase. Hold starts Week 1 at the load shown, then the load follows the logs. Nothing is saved until you save the plan.
        </p>
        {open > 0 ? (
          <button type="button" onClick={onAll} className="shrink-0 rounded-full bg-navy px-4 py-1.5 text-xs font-semibold text-white">
            Apply all to the plan
          </button>
        ) : (
          <span className="shrink-0 text-xs font-medium text-done">✓ All in the plan</span>
        )}
      </footer>
    </section>
  );
}
