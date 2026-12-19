import { Fragment } from "react";
import { HELD_WITHIN, phaseSummary, volumeSummary, type PhaseAnalysis, type PhaseKind } from "@/lib/phase-analysis";
import { MARK_TEXT, type Mark } from "@/lib/phase-marks";
import { MARK_SIGN, MARK_STYLE } from "@/components/coach/phase-mark-styles";
import { STRENGTH_MAX_REPS } from "@/lib/progress-calc";
import PhaseAnalysisRows from "@/components/coach/phase-analysis-rows";

// The phase review's exercise table (lib/phase-analysis.ts): each week against
// its own prescription, the est. 1RM against the last phase of the same kind,
// and the work done against the plan. Never Week 1 against Week 4.

const AMBER = "text-[#9A5419]";
const KIND: Record<PhaseKind, string> = { strength: "Strength", hypertrophy: "Hypertrophy", endurance: "Muscular endurance", other: "" };

export default function PhaseAnalysisTable({ a, unit }: { a: PhaseAnalysis; unit: string }) {
  const kind = KIND[a.kind];
  const weak = a.rows.some((r) => r.before?.weak);
  const volume = volumeSummary(a, unit);
  const marks = (["ahead", "hit", "near", "behind", "missed", "open"] as Mark[]).filter((m) => m !== "open" || a.weeks.some((w) => w.open));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1 text-sm text-ink">
        {phaseSummary(a).map((l) => <p key={l}>{l}</p>)}
        {volume && <p>{volume}</p>}
      </div>
      {a.kind === "hypertrophy" && a.movements.length > 0 && (
        <p className="text-sm text-ink">
          <span className="text-muted">Sets done of planned, by movement: </span>
          {a.movements.map((m, i) => (
            <Fragment key={m.pattern}>
              {i > 0 && <span className="text-muted"> · </span>}
              <span className="whitespace-nowrap">
                {m.pattern} <span className={m.of && m.done / m.of < 0.85 ? AMBER : ""}>{m.done}/{m.of}</span>
              </span>
            </Fragment>
          ))}
        </p>
      )}
      <div className="overflow-hidden rounded-xl border border-line">
        <PhaseAnalysisRows rows={a.rows} weeks={a.weeks.map((w) => w.week)} unit={unit} strengthMax={STRENGTH_MAX_REPS} />
      </div>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
        {marks.map((m) => (
          <span key={m} className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className={`inline-flex h-4 w-4 items-center justify-center rounded text-[10px] font-semibold leading-none ${MARK_STYLE[m]}`}>{MARK_SIGN[m]}</span>
            {MARK_TEXT[m]}
          </span>
        ))}
      </p>
      <p className="text-xs text-muted">
        Each week is marked against what that week prescribed, not against Week 1: the reps come down and the load goes up through a phase on purpose. Just short is every set done at the written load with a set or more under the rep range; behind is a set missing, a lighter load, or no set in the range.
        {" "}The % beside the sets is what was lifted against the plan done in full: every planned set at the top of its rep range, at the written load.
        {a.rows.some((r) => r.volume) && " Volume is load × reps on every set logged in the whole phase (the reps or seconds where the load isn't a plain figure), against the whole of the phase before it on the same machine. It carries no verdict: at the same effort 6 to 10 lifts about 15% less than 8 to 12, and a set more or less moves it too: tap an exercise for its sets and weeks. Where an exercise was logged in a different number of weeks in the two phases, the two sums are shown with the weeks and no % change."}
        {a.kind === "endurance"
          ? " Est. 1RM isn't read in a Muscular endurance phase: the result is the reps done at the written load."
          : ` Est. 1RM is the phase's best against the best of the last ${kind ? `${kind} phase` : "phase of the same kind"}; within ${HELD_WITHIN}% counts as held, since one rep either way moves it that much.`}
        {weak && " * No earlier phase of this kind: the figure is this phase's own first week, an easy one, so the change reads high."}
        {a.weeks.some((w) => w.open) && " A week still running is marked on what is logged so far (shown faded) and left out of the totals."}
        {" "}Tap an exercise for its weeks.
      </p>
    </div>
  );
}
