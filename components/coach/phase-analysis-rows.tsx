"use client";

import { Fragment, useState } from "react";
import { volumeText, volumeUnit, type ExerciseResult, type WeekCell } from "@/lib/phase-analysis";
import { MARK_TEXT, VERDICT_TEXT, type Verdict } from "@/lib/phase-marks";
import { MARK_SIGN, MARK_STYLE } from "@/components/coach/phase-mark-styles";

// The rows of the phase review's exercise table. A table on a wide screen; on
// a phone each exercise folds onto three short lines, with no sideways scroll.
// A row opens to show what each week asked for and what was logged.

const AMBER = "text-[#9A5419]";
const VERDICT_STYLE: Record<Verdict, string> = {
  up: "bg-done-tint text-done",
  held: "bg-paper text-ink",
  down: `bg-amber-tint ${AMBER}`,
  new: "bg-paper text-muted",
  done: "bg-done-tint text-done",
  partly: "bg-paper text-ink",
  short: `bg-amber-tint ${AMBER}`,
  little: `bg-amber-tint ${AMBER}`,
};

/** What a week's mark says; a week still running that already has logs is marked on those, and says so. */
const markText = (c: WeekCell) => `${MARK_TEXT[c.mark]}${c.open && c.mark !== "open" && c.mark !== "none" ? " so far (week still running)" : ""}`;
const Dot = ({ c }: { c: WeekCell }) => (
  <span title={`Week ${c.week}: ${markText(c)}`} aria-label={`Week ${c.week}: ${markText(c)}`} className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] font-semibold leading-none ${MARK_STYLE[c.mark]} ${c.open && c.mark !== "open" ? "opacity-60" : ""}`}>
    {MARK_SIGN[c.mark]}
  </span>
);

const signed = (n: number) => `${n > 0 ? "+" : ""}${n}%`;

function Strength({ r, unit }: { r: ExerciseResult; unit: string }) {
  if (r.e1rm == null) return <span className="text-muted">No est. 1RM</span>;
  const tone = r.verdict === "up" ? "text-[#2F6B3A]" : r.verdict === "down" ? AMBER : "text-muted";
  return (
    <span className="whitespace-nowrap">
      <span className="text-muted sm:hidden">Est. 1RM </span>
      {r.before && <>{r.before.e1rm}{r.before.weak && <span className="text-muted">*</span>} <span className="text-muted">→</span> </>}
      {r.e1rm} {unit}
      {r.change != null && <span className={`ml-1.5 text-xs ${tone}`}>{signed(r.change)}</span>}
    </span>
  );
}

/** What was lifted over the whole phase, against the phase before. Shown as it is: more volume is not a verdict. */
function Volume({ r, unit }: { r: ExerciseResult; unit: string }) {
  const v = r.volume;
  if (!v) return <span className="text-muted">–</span>;
  return (
    <span className="whitespace-nowrap">
      <span className="text-muted sm:hidden">Phase volume </span>
      {v.before ? <>{Math.round(v.before.amount).toLocaleString("en-GB")} <span className="text-muted">→</span> </> : null}
      {Math.round(v.amount).toLocaleString("en-GB")} {volumeUnit(v, unit)}
      {v.change != null ? <span className="ml-1.5 text-xs text-muted">{signed(v.change)}</span>
        // the two sums cover different numbers of weeks: no % to read
        : v.before && v.before.weeks !== v.weeks ? <span className="ml-1.5 text-xs text-muted">{v.weeks} wk vs {v.before.weeks}</span> : null}
    </span>
  );
}

function Detail({ r, unit, strengthMax }: { r: ExerciseResult; unit: string; strengthMax: number }) {
  return (
    <div className="flex flex-col gap-2 text-[13px] text-ink">
      <ul className="flex flex-col gap-1.5">
        {r.cells.filter((c) => c.mark !== "none" || c.logged).map((c) => (
          <li key={c.week} className="flex gap-2">
            <Dot c={c} />
            <span className="min-w-0 break-words">
              <span className="font-medium">Week {c.week} · {c.mark === "none" ? "Added by the client" : markText(c)}</span>
              {c.repTest && <span className="ml-1.5 rounded bg-navy-tint px-1 text-[11px] font-medium text-navy">Rep test</span>}
              {c.planned && <span className="block text-muted">Planned {c.planned}</span>}
              {c.logged && <span className="block">Logged {c.logged}</span>}
              {c.why && <span className={`block ${c.mark === "behind" ? AMBER : "text-muted"}`}>{c.why[0].toUpperCase() + c.why.slice(1)}</span>}
            </span>
          </li>
        ))}
      </ul>
      {r.e1rm != null && (
        <p className="text-muted">
          Est. 1RM {r.e1rm} {unit}, from {r.e1rmSet}
          {r.e1rmLoose ? ` (no set of ${strengthMax} reps or fewer, so a looser estimate)` : ""}
          {r.before ? `. Against ${r.before.e1rm} ${unit} in ${r.before.from}${r.before.weak ? ": this phase's own first week, an easy one, so the change reads high" : ""}.` : ". No earlier phase of this kind to compare with."}
        </p>
      )}
      {r.volume && (
        <p className="text-muted">
          Volume over the phase {volumeText({ ...r.volume, before: null }, unit)}, from {r.volume.sets} set{r.volume.sets === 1 ? "" : "s"} in {r.volume.weeks} week{r.volume.weeks === 1 ? "" : "s"}
          {r.volume.before
            ? `. Against ${volumeText({ ...r.volume.before, unit: r.volume.unit, before: null, change: null }, unit)}, from ${r.volume.before.sets} set${r.volume.before.sets === 1 ? "" : "s"} in ${r.volume.before.weeks} week${r.volume.before.weeks === 1 ? "" : "s"}, in ${r.volume.before.from}.`
            : ". Not lifted in the phase before."}
        </p>
      )}
      {r.verdict === "little" && <p className={AMBER}>Under half the planned sets were logged: too little to judge the exercise on.</p>}
    </div>
  );
}

export default function PhaseAnalysisRows({ rows, weeks, unit, strengthMax }: { rows: ExerciseResult[]; weeks: number[]; unit: string; strengthMax: number }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const cell = "sm:table-cell sm:px-3 sm:py-2 sm:align-top";
  return (
    <table className="block w-full text-sm sm:table">
      <thead className="hidden sm:table-header-group">
        <tr className="text-left text-xs text-muted">
          <th className="px-3 py-2 align-bottom font-medium">Exercise</th>
          <th className="px-3 py-2 align-bottom font-medium">
            Week
            <span className="mt-0.5 flex gap-1 font-normal">{weeks.map((w) => <span key={w} className="w-5 text-center text-[10px]">{w}</span>)}</span>
          </th>
          <th className="whitespace-nowrap px-3 py-2 align-bottom font-medium">Sets · of plan</th>
          <th className="whitespace-nowrap px-3 py-2 align-bottom font-medium">Volume, last phase → this</th>
          <th className="px-3 py-2 align-bottom font-medium">Est. 1RM</th>
          <th className="px-3 py-2 text-right align-bottom font-medium">Result</th>
        </tr>
      </thead>
      <tbody className="block sm:table-row-group">
        {rows.map((r, i) => {
          const key = `${r.name}|${r.machine ?? ""}|${i}`;
          const shown = !!open[key];
          return (
            <Fragment key={key}>
              <tr onClick={() => setOpen({ ...open, [key]: !shown })} className={`grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2 sm:table-row sm:px-0 sm:py-0 ${i > 0 ? "border-t border-line" : "sm:border-t sm:border-line"}`}>
                <td className={`order-1 min-w-0 text-ink ${cell}`}>
                  <button type="button" aria-expanded={shown} onClick={(ev) => { ev.stopPropagation(); setOpen({ ...open, [key]: !shown }); }} className="flex w-full gap-1 text-left">
                    <span className="w-3 shrink-0 text-xs leading-5 text-navy">{shown ? "▾" : "▸"}</span>
                    <span className="min-w-0 break-words">
                      {r.name}
                      {r.machine && <span className="block text-xs text-muted">{r.machine}</span>}
                    </span>
                  </button>
                </td>
                <td className={`order-3 pl-4 sm:pl-3 ${cell}`}><span className="flex gap-1">{r.cells.map((c) => <Dot key={c.week} c={c} />)}</span></td>
                <td className={`order-4 justify-self-end whitespace-nowrap text-xs text-ink sm:text-sm ${cell}`}>
                  <span className={r.sets.of && r.sets.done / r.sets.of < 0.85 ? AMBER : ""}>{r.sets.done}/{r.sets.of}</span>
                  <span className="sm:hidden"> sets</span>
                  {r.volumePct != null && <span className="text-muted"> · {r.volumePct}%<span className="sm:hidden"> of plan</span></span>}
                </td>
                <td className={`order-6 col-span-2 pl-4 text-xs text-ink sm:pl-3 sm:text-sm ${cell}`}><Volume r={r} unit={unit} /></td>
                <td className={`order-5 col-span-2 pl-4 text-xs text-ink sm:pl-3 sm:text-sm ${cell}`}><Strength r={r} unit={unit} /></td>
                <td className={`order-2 justify-self-end sm:text-right ${cell}`}>
                  <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${VERDICT_STYLE[r.verdict]}`}>{VERDICT_TEXT[r.verdict]}</span>
                </td>
              </tr>
              {shown && (
                <tr className="block sm:table-row">
                  <td colSpan={6} className="block border-t border-line bg-paper px-3 py-2.5 sm:table-cell">
                    <Detail r={r} unit={unit} strengthMax={strengthMax} />
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
