"use client";

// The next-phase plan grid on the phase review (PHASE-REVIEW-PLAN.md, stage 3;
// changed 19 December 2026). One row per exercise: maintain or progress, its
// sets, reps and rest, and the load Week 1 starts at. After Week 1 a
// progressed row's load follows the client's logs (lib/plan-week.ts), so the
// grid has no load to set for Weeks 2 to 4 and no % goal. Rules in
// lib/phase-plan.ts; the Programming Tools ranges in lib/programming-tools.ts.
// Nothing here reaches the client: the weekly drafts read the saved plan.

import { useMemo, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import PlanSuggestions from "@/components/coach/plan-suggestions";
import { rebuildDraftFromPlan, removePlanTemplate, renamePlanTemplate, savePhasePlan, savePlanTemplate } from "@/app/actions/phase-plan";
import { exerciseKey, type Unit } from "@/lib/progress-calc";
import { LEVELS, asLevel, toolsFor, type Level, type Tools } from "@/lib/programming-tools";
import { clientReps } from "@/lib/progression";
import {
  PHASE_TYPES, WEEKS, baseOf, blankRow, followsLogs, fromTemplate, goalInWords, figuresFor, jump, ladderKnown, mainRepsOf, newId, nextMainReps, otherReps, outsideRange, pctFromWeight, refill, reload, repChoices, reworded, slotsFor,
  adviceLines, applyCall, callsByRow, phaseKey, type AdviceLine, type PlanAdvice,
  swapped, templateFor, toTemplate, weekParts, weekRuns, weightFromPct, withAim, withFollow, withStart,
  type Aim, type CardioWeek, type FigMachine, type Figures, type LoadBase, type PlanBlock, type PlanCardio, type PlanMobility, type PlanRow, type PlanSession, type PlanWeek, type Tpl,
} from "@/lib/phase-plan";

/** The first draft week the saved plan covers: weekly drafts take their column from the plan (lib/plan-week.ts). */
export type PlanDraft = { id: string; number: number; /** 1 to 4 */ weekOfPhase: number; /** exercises that are not as the plan has them */ differs: number };

export type SavedPlan = { id: string; fromWeek: number; lengthWeeks: number; loadBase: LoadBase; level: string | null; templateId: string | null; position: number; blocks: PlanBlock[]; savedOn: string | null };

type Props = {
  clientId: string;
  unit: Unit;
  /** the tables of migration 0053 exist */
  ready: boolean;
  /** the first week of the phase being planned */
  fromWeek: number;
  /** the phase the "last phase" figures come from, and whether it is still running */
  refTitle: string | null;
  running: boolean;
  level: string | null;
  phaseType: string;
  current: PlanSession[];
  cardio: PlanCardio[];
  mobility: PlanMobility;
  hasMobility: boolean;
  figures: Record<string, Figures>;
  templates: Tpl[];
  saved: SavedPlan | null;
  /** a line on the retest when it is due in or before this phase */
  retest: string | null;
  /** a draft week the saved plan covers, if there is one */
  draft?: PlanDraft | null;
  /** what the AI's review suggests for this plan; nothing is set until a line is applied */
  advice?: PlanAdvice | null;
};

const AMBER = "text-[#9A5419]";
const field = "rounded-md border border-line bg-white px-2 py-1 text-sm text-ink outline-none focus:border-navy disabled:bg-paper disabled:text-muted";
const link = "text-sm font-medium text-navy";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const num = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const span = (from: number) => `Weeks ${from} to ${from + 3}`;
const rows0 = (b: PlanBlock) => b.sessions.flatMap((s) => s.rows);

function Seg<T extends string>({ value, options, onChange, label }: { value: T | null; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex shrink-0 overflow-hidden rounded-full border border-line text-xs">
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={`px-2.5 py-1 font-medium ${value === v ? "bg-navy text-white" : "bg-white text-ink"}`}>
          {text}
        </button>
      ))}
    </div>
  );
}

const Label = ({ children }: { children: ReactNode }) => <p className="text-xs font-semibold uppercase tracking-wide text-muted">{children}</p>;

function ToolsStrip({ tools, level, phaseType }: { tools: Tools | null; level: Level | null; phaseType: string }) {
  if (!tools)
    return (
      <p className="rounded-lg bg-paper px-3 py-2 text-xs text-muted">
        {!level ? "Set the level to see the Programming Tools for this phase." : `The Programming Tools sheet has no column for ${cap(level)} · ${phaseType}, so nothing is range-checked here.`}
      </p>
    );
  const items: [string, string][] = [["Sets", tools.sets], ["Reps", tools.reps], ["Rest", tools.rest], ["Load", tools.load], ["Duration", tools.duration], ["Volume / intensity", tools.relationship.replace(" volume, ", " / ").replace(" intensity", "")]];
  return (
    <div className="z-10 rounded-lg border border-line bg-paper px-3 py-2 sm:sticky sm:top-0">
      <p className="text-xs font-semibold text-ink">
        Programming Tools · {cap(tools.level)} · {phaseType}
      </p>
      <dl className="mt-1 grid grid-cols-3 gap-x-3 gap-y-1 text-xs sm:grid-cols-6">
        {items.map(([k, v]) => (
          <div key={k}>
            <dt className="text-muted">{k}</dt>
            <dd className="font-medium text-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

// ---------------------------------------------------------------------------
// One exercise
// ---------------------------------------------------------------------------

function Row({
  row, tools, loadBase, words, names, check, machine, onChange, onAim, onRemove,
}: {
  row: PlanRow; tools: Tools | null; loadBase: LoadBase; names: string;
  /** a Rehab block: a progressed row has a goal in words */
  words: boolean;
  /** set when the exercise was logged on more than one machine; the note shows when another was used in the phase under review */
  machine: FigMachine | null;
  /** block 1 only: later blocks are checked at their own review */
  check: boolean;
  onChange: (next: PlanRow, renamed?: boolean) => void;
  onAim: (aim: Aim) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(!row.exercise);
  const unit = row.unit;
  const base = baseOf(row, loadBase);
  const picked: LoadBase | null = base == null ? null : (row.pick ?? loadBase) === "best" && row.best != null ? "best" : row.last != null ? "last" : "best";
  // After Week 1 the load follows the logs: the row has one load, where it starts
  const follow = followsLogs(row);
  const runs = weekRuns(row);
  const w1 = row.weeks[0];
  const figure = row.wording.includes("{n}");
  const [before, after] = figure ? row.wording.split("{n}").map((x) => x.trim()) : ["", ""];
  const lighter = follow && runs.length === 2 && runs[0].label === "Week 1" && w1.reps === row.weeks[1].reps && w1.rest === row.weeks[1].rest && w1.sets != null;
  const lighterOut = lighter && outsideRange(row, w1, tools).sets;
  const choice = row.last != null && row.best != null && row.best !== row.last;
  const far = check ? jump(row, machine) : null;
  // Loads worked out from a %, with fewer than two logged weights to land on
  const noSteps = row.aim === "progress" && !ladderKnown(row) && row.weeks.some((w) => w.pct != null && w.weight != null);

  const setWeek = (wi: number, patch: Partial<PlanWeek>) => onChange({ ...row, weeks: row.weeks.map((w, i) => (i === wi ? { ...w, ...patch } : w)) });
  const setLoad = (wi: number, patch: Pick<PlanWeek, "pct" | "weight">) => (follow ? onChange(withStart(row, patch)) : setWeek(wi, patch));
  const setPct = (wi: number, v: string) => {
    const pct = num(v);
    setLoad(wi, { pct, weight: pct != null && base ? weightFromPct(pct, base, row) : row.weeks[wi].weight });
  };
  const setWeight = (wi: number, v: string) => {
    const weight = num(v);
    setLoad(wi, { weight, pct: weight != null && base ? pctFromWeight(weight, base, row) : null });
  };

  const cell = (w: PlanWeek) => {
    const out = outsideRange(row, w, tools);
    const p = weekParts(row, w);
    const load = follow ? "" : p.load;
    return (
      <>
        <span className={out.sets || out.reps ? `font-medium ${AMBER}` : ""}>{p.volume}</span>
        {load && <span className={out.pct ? `font-medium ${AMBER}` : ""}> {load}</span>}
        {p.rest && <span className={out.rest ? `font-medium ${AMBER}` : "text-muted"}>, {p.rest}</span>}
      </>
    );
  };

  return (
    <li className="rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-48">
          <p className="break-words text-sm font-semibold text-ink">{row.exercise || <span className={AMBER}>Pick an exercise</span>}</p>
          <p className="text-xs text-muted">{row.pattern ?? "No movement set"}</p>
        </div>
        <div className="flex items-center gap-2">
          <Seg label="Aim" value={row.aim} options={[["maintain", "Maintain"], ["progress", "Progress"]]} onChange={onAim} />
          <button type="button" onClick={() => setOpen(!open)} className={link} aria-expanded={open}>
            {open ? "Done" : "Edit"}
          </button>
        </div>
      </div>

      {runs.length === 1 ? (
        <p className="mt-2 text-sm text-ink">
          <span className="text-xs font-semibold text-muted">{runs[0].label} </span>
          {cell(runs[0].week)}
        </p>
      ) : lighter ? (
        // the usual shape of a phase: a set fewer in Week 1, everything else the same
        <p className="mt-2 text-sm text-ink">
          <span className={lighterOut ? `font-medium ${AMBER}` : ""}>{w1.sets} sets in Week 1, then </span>
          {cell(row.weeks[1])}
        </p>
      ) : (
        <ol className="mt-2 grid gap-x-3 gap-y-1 text-sm text-ink sm:grid-cols-2 lg:grid-cols-4">
          {runs.map((r) => (
            <li key={r.label} className="min-w-0 break-words">
              <span className="text-xs font-semibold text-muted">{r.label} </span>
              {cell(r.week)}
            </li>
          ))}
        </ol>
      )}

      {follow && figure && (
        <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-ink">
          <span className="text-xs font-semibold text-muted">Starts at</span>
          {before && <span>{before}</span>}
          <input type="number" inputMode="decimal" min={0} step="any" className={`${field} w-[4.5rem]`} value={w1.weight ?? ""} onChange={(e) => setWeight(0, e.target.value)} aria-label={`Week 1 load for ${row.exercise}`} />
          <span>{after || unit}</span>
          {w1.pct != null && w1.weight != null && base != null && <span className="text-xs text-muted">{w1.pct}% of est. 1RM{choice ? "" : ` ${base} ${unit}`}</span>}
        </p>
      )}

      {row.aim === "progress" && (!follow || choice || base == null || words || row.body != null || !!machine?.others.length) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
          {follow && !choice && base != null ? null : row.last != null || row.best != null ? (
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted">Est. 1RM</span>
              {(["last", "best"] as const).map((k) =>
                row[k] == null || (k === "best" && row.best === row.last) ? null : (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={picked === k}
                    onClick={() => onChange(reload({ ...row, pick: k === loadBase ? null : k }, loadBase))}
                    className={`rounded-full border px-2 py-0.5 ${picked === k ? "border-navy bg-navy text-white" : "border-line text-ink"}`}
                  >
                    {row[k]} {unit} {k === "best" ? "best ever" : row.best === row.last ? "last phase, and the best ever" : "last phase"}
                  </button>
                )
              )}
            </span>
          ) : (
            <span className="text-muted">No est. 1RM (bodyweight, timed, band-assisted, or never logged at 12 reps or fewer): sets and rest follow the template, the reps stay as they are.</span>
          )}
          {words && (
            <label className="flex min-w-0 flex-1 basis-56 items-center gap-1.5 text-muted">
              Goal:
              <input className={`${field} min-w-0 flex-1 px-1.5 py-0.5 text-xs`} value={row.goalNote} placeholder="Pain-free to 90 degrees" onChange={(e) => onChange({ ...row, goalNote: e.target.value })} />
            </label>
          )}
          {row.body != null && (row.last != null || row.best != null) && (
            <span className="basis-full text-muted">
              {row.support
                ? `Est. 1RM counts body weight (${row.body} ${unit} now) less the support. Each % is of that whole load; the weight written is the support to set.`
                : `Est. 1RM counts body weight (${row.body} ${unit} now) plus the weight added. Each % is of that whole load; the weight written is what to add.`}
            </span>
          )}
          {machine && machine.others.length > 0 && row.body == null && (row.last != null || row.best != null) && (
            <span className="basis-full text-muted">
              {machine.free
                ? `Logged at very different weights: around ${machine.level} ${unit} lately, around ${machine.others.join(" and ")} ${unit} before. These figures are from the latest.`
                : `Logged on ${machine.others.length + 1} machines. These figures are from the one used last, around ${machine.level} ${unit}, not the one around ${machine.others.join(" or ")} ${unit}.`}
            </span>
          )}
        </div>
      )}
      {far && <p className={`mt-1.5 text-xs ${AMBER}`}>{far}</p>}
      {noSteps && <p className={`mt-1.5 text-xs ${AMBER}`}>Step not known: fewer than two weights are logged for this exercise, so its load moves in steps of {row.step} {unit}. Check that against the equipment.</p>}

      {open && (
        <div className="mt-3 flex flex-col gap-2 border-t border-line pt-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
              Exercise
              <input className={field} list={names} value={row.exercise} onChange={(e) => onChange({ ...row, exercise: e.target.value }, true)} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
              Weight written as ({"{n}"} is the figure)
              <input className={field} value={row.wording} onChange={(e) => onChange({ ...row, wording: e.target.value })} />
            </label>
          </div>
          {row.aim === "progress" && (
            <label className="flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={!!row.follow} onChange={(e) => onChange(withFollow(row, e.target.checked))} />
              The load follows the logs after Week 1
              <span className="text-xs text-muted">{row.follow ? "(untick to set every week's load here)" : "(every week's load is set here)"}</span>
            </label>
          )}
          {row.weeks.map((w, wi) => (
            <div key={wi} className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm text-muted">
              <span className="flex items-center gap-1.5">
                <span className="w-7 text-xs font-semibold">W{wi + 1}</span>
                <input type="number" inputMode="numeric" min={0} className={`${field} w-12`} value={w.sets ?? ""} onChange={(e) => setWeek(wi, { sets: num(e.target.value) })} aria-label={`Week ${wi + 1} sets`} />
                ×
                <input className={`${field} w-24`} value={w.reps} onChange={(e) => setWeek(wi, { reps: e.target.value })} aria-label={`Week ${wi + 1} reps`} />
              </span>
              {(!follow || wi === 0) && (
                <span className="flex items-center gap-1.5">
                  @
                  <input type="number" inputMode="decimal" min={0} className={`${field} w-14`} value={w.pct ?? ""} disabled={!base} onChange={(e) => setPct(wi, e.target.value)} aria-label={`Week ${wi + 1} percent of est. 1RM`} />
                  %
                  <input type="number" inputMode="decimal" min={0} step="any" className={`${field} w-[4.5rem]`} value={w.weight ?? ""} onChange={(e) => setWeight(wi, e.target.value)} aria-label={`Week ${wi + 1} weight`} />
                  {unit}
                </span>
              )}
              <span className="flex items-center gap-1.5">
                rest
                <input className={`${field} w-24`} value={w.rest} onChange={(e) => setWeek(wi, { rest: e.target.value })} aria-label={`Week ${wi + 1} rest`} />
              </span>
            </div>
          ))}
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <button type="button" className={link} onClick={() => onChange({ ...row, weeks: WEEKS.map(() => ({ ...row.weeks[0] })) })}>
              Copy week 1 to all
            </button>
            <button type="button" className={`text-sm font-medium ${AMBER}`} onClick={onRemove}>
              Remove exercise
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// The plan
// ---------------------------------------------------------------------------

type Draft = {
  planId: string | null; position: number; endPlanId: string | null; loadBase: LoadBase; level: Level | null; start: string; blocks: PlanBlock[];
  /** the rep range of each block's main lifts, where the phase has a choice (Hypertrophy past beginner): 6 to 10 or 8 to 12, turn about */
  reps: (string | null)[];
};

export default function PhasePlan(p: Props) {
  const router = useRouter();
  const { unit, templates, figures } = p;
  const [busy, startSave] = useTransition();
  const [status, setStatus] = useState<{ text: string; bad: boolean } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [tplList, setTplList] = useState(templates);
  const [tplForm, setTplForm] = useState<{ name: string; days: number } | null>(null);
  const [showTpls, setShowTpls] = useState(false);

  // The template a block is filled from: the one picked while it fits the block's phase, else the workbook's for the level, phase and days
  const tplOf = (start: string, level: Level | null, phaseType: string, days: number) => {
    const chosen = tplList.find((t) => t.id === start);
    return chosen && chosen.phase.trim().toLowerCase() === phaseType.trim().toLowerCase() ? chosen : templateFor(tplList, level, phaseType, days);
  };
  const firstWeekOf = (t: Tpl | null, bi: number) => (t?.structure.weeks.some((w) => w.week === bi * 4 + 1) ? bi * 4 + 1 : 1);
  const fill = (sessions: PlanSession[], phaseType: string, bi: number, start: string, level: Level | null, loadBase: LoadBase, mainReps: string | null) => {
    const t = tplOf(start, level, phaseType, sessions.length);
    return refill(sessions, phaseType, t?.structure ?? null, firstWeekOf(t, bi), loadBase, repChoices(phaseType, level).length ? mainReps : null);
  };
  // The range the main lifts take when nothing is picked yet: the other one than the phase (or the block) before
  const repsAfter = (before: string | null | undefined) => (before ? otherReps(before) : nextMainReps(p.current));
  const freshBlock = (phaseType: string, sessions: PlanSession[], bi: number, start: string, level: Level | null, loadBase: LoadBase, mainReps: string | null): PlanBlock => ({
    phaseType,
    sessions: fill(sessions, phaseType, bi, start, level, loadBase, mainReps),
    cardio: bi === 0 ? p.cardio : [],
    mobility: bi === 0 ? p.mobility : { aim: "keep", note: "" },
    retest: null,
  });

  const [d, setD] = useState<Draft>(() => {
    const level = asLevel(p.saved?.level ?? p.level);
    if (p.saved) return { planId: p.saved.id, position: p.saved.position, endPlanId: null, loadBase: p.saved.loadBase, level, start: p.saved.templateId ?? "current",
      // what each block's main lifts are on; a block on neither range is filled with the next in turn if it is filled again
      reps: p.saved.blocks.map((b, bi, all) => mainRepsOf(b.sessions) ?? repsAfter(bi > 0 ? mainRepsOf(all[bi - 1].sessions) : null)),
      // A plan saved before loads followed the logged weights: its rows take their ladders now. No load moves until a row is changed.
      blocks: p.saved.blocks.map((b) => ({ ...b, sessions: b.sessions.map((s) => ({ ...s, rows: s.rows.map((r) => (r.ladder ? r : { ...r, ladder: figuresFor(p.figures[exerciseKey(r.exercise)], r.wording, r.unit).ladder ?? [] })) })) })),
    };
    return { planId: null, position: 1, endPlanId: null, loadBase: "last", level, start: "current", reps: [repsAfter(null)], blocks: [freshBlock(p.phaseType, p.current, 0, "current", level, "last", repsAfter(null))] };
  });
  const change = (next: Draft) => {
    setD(next);
    setDirty(true);
    setStatus(null);
  };
  const setBlock = (bi: number, fn: (b: PlanBlock) => PlanBlock) => change({ ...d, blocks: d.blocks.map((b, i) => (i === bi ? fn(b) : b)) });
  const setRows = (bi: number, si: number, fn: (rows: PlanRow[]) => PlanRow[]) => setBlock(bi, (b) => ({ ...b, sessions: b.sessions.map((s, i) => (i === si ? { ...s, rows: fn(s.rows) } : s)) }));

  const planFrom = p.saved && d.planId ? p.saved.fromWeek : p.fromWeek;
  const blockFrom = (bi: number) => planFrom + (d.position - 1 + bi) * 4;
  const length = (d.position - 1 + d.blocks.length) * 4;
  const maxBlocks = 3 - (d.position - 1);

  // -- whole-plan changes ---------------------------------------------------
  function startFrom(start: string) {
    const t = tplList.find((x) => x.id === start);
    if (!t) return change({ ...d, start: "current", blocks: d.blocks.map((b, bi) => ({ ...b, sessions: fill(p.current, b.phaseType, bi, "current", d.level, d.loadBase, d.reps[bi]) })) });
    // A template brings its own level and phase; the client's exercises carry over by movement
    const level = asLevel(t.level) ?? d.level;
    const sessions = fromTemplate(t.structure, p.current, unit);
    change({ ...d, start, level, blocks: d.blocks.map((b, bi) => (bi === 0 ? { ...b, phaseType: t.phase, sessions: fill(sessions, t.phase, 0, start, level, d.loadBase, d.reps[0]) } : { ...b, sessions: fill(sessions, b.phaseType, bi, start, level, d.loadBase, d.reps[bi]) })) });
  }
  const setLevel = (level: Level | null) => change({ ...d, level, blocks: d.blocks.map((b, bi) => ({ ...b, sessions: fill(b.sessions, b.phaseType, bi, d.start, level, d.loadBase, d.reps[bi]) })) });
  const setMainReps = (bi: number, mainReps: string) =>
    change({ ...d, reps: d.reps.map((r, i) => (i === bi ? mainReps : r)), blocks: d.blocks.map((b, i) => (i === bi ? { ...b, sessions: fill(b.sessions, b.phaseType, bi, d.start, d.level, d.loadBase, mainReps) } : b)) });
  const setLoadBase = (loadBase: LoadBase) => change({ ...d, loadBase, blocks: d.blocks.map((b) => ({ ...b, sessions: b.sessions.map((s) => ({ ...s, rows: s.rows.map((r) => reload(r, loadBase)) })) })) });
  function setLength(weeks: number) {
    const want = weeks / 4 - (d.position - 1);
    if (want < 1 || want > maxBlocks) return;
    const blocks = d.blocks.slice(0, want);
    const reps = d.reps.slice(0, want);
    // A new block is the phase before it again, its main lifts on the other rep range
    while (blocks.length < want) {
      reps.push(repsAfter(reps[reps.length - 1]));
      blocks.push(freshBlock(blocks[blocks.length - 1].phaseType, blocks[blocks.length - 1].sessions, blocks.length, d.start, d.level, d.loadBase, reps[reps.length - 1]));
    }
    change({ ...d, blocks, reps });
  }
  const setPhase = (bi: number, phaseType: string) => setBlock(bi, (b) => ({ ...b, phaseType, sessions: fill(b.sessions, phaseType, bi, d.start, d.level, d.loadBase, d.reps[bi]) }));

  // -- rows -----------------------------------------------------------------
  function rowChanged(bi: number, si: number, ri: number, next: PlanRow, renamed?: boolean) {
    // A swapped exercise brings its own est. 1RM and ladder, when the client has logged it before
    if (renamed) next = swapped(next, figures[exerciseKey(next.exercise)], d.loadBase);
    // A weight now written per hand (or no longer) takes the figures of the weeks written that way
    const was = d.blocks[bi].sessions[si].rows[ri];
    if (!renamed && was && was.wording !== next.wording) next = reworded({ ...next, wording: was.wording }, next.wording, figures[exerciseKey(next.exercise)], d.loadBase);
    setRows(bi, si, (rows) => rows.map((r, i) => (i === ri ? next : r)));
  }
  function aimChanged(bi: number, si: number, ri: number, aim: Aim) {
    const b = d.blocks[bi];
    const rows = b.sessions[si].rows;
    const k = (rows[ri].pattern ?? "").trim().toLowerCase();
    const nth = rows.slice(0, ri).filter((r) => (r.pattern ?? "").trim().toLowerCase() === k).length;
    const t = tplOf(d.start, d.level, b.phaseType, b.sessions.length);
    const slots = slotsFor(t?.structure ?? null, firstWeekOf(t, bi), si, rows[ri].pattern, nth);
    setRows(bi, si, (rs) => rs.map((r, i) => (i === ri ? withAim(r, aim, slots, d.loadBase, repChoices(b.phaseType, d.level).length ? d.reps[bi] : null) : r)));
  }

  // -- the AI's suggestions ---------------------------------------------------
  // They are read against the first block: the phase being planned now.
  const advice = p.advice ?? null;
  const advised = advice ? PHASE_TYPES.find((t) => phaseKey(t) === phaseKey(advice.phase)) ?? null : null;
  const phaseApplied = !!advised && phaseKey(d.blocks[0].phaseType) === phaseKey(advised);
  const lines = advice ? adviceLines(d.blocks[0].sessions, advice.calls) : [];
  /** A block with the suggestions applied to its rows: one line's, or every line's. */
  function withCalls(b: PlanBlock, only: AdviceLine | null): PlanBlock {
    const byRow = callsByRow(b.sessions, advice?.calls ?? []);
    const t = tplOf(d.start, d.level, b.phaseType, b.sessions.length);
    const mainReps = repChoices(b.phaseType, d.level).length ? d.reps[0] : null;
    const wanted = only ? adviceLines(b.sessions, advice?.calls ?? []).find((l) => l.key === only.key) ?? null : null;
    return {
      ...b,
      sessions: b.sessions.map((s, si) => {
        const seen = new Map<string, number>();
        return {
          ...s,
          rows: s.rows.map((r) => {
            const k = (r.pattern ?? "").trim().toLowerCase();
            const nth = seen.get(k) ?? 0;
            seen.set(k, nth + 1);
            const c = byRow.get(r.id) ?? null;
            const call = c?.call ?? "progress";
            if (only && (!wanted || wanted.call !== call || (call !== "progress" && !wanted.exercises.includes(r.exercise)))) return r;
            return applyCall(r, call, c?.load ?? null, slotsFor(t?.structure ?? null, firstWeekOf(t, 0), si, r.pattern, nth), d.loadBase, mainReps);
          }),
        };
      }),
    };
  }
  const applyLine = (line: AdviceLine) => setBlock(0, (b) => withCalls(b, line));
  const applyPhase = () => advised && setPhase(0, advised);
  // The phase goes first: changing it fills every row again
  const applyAll = () =>
    setBlock(0, (b) => withCalls(advised && !phaseApplied ? { ...b, phaseType: advised, sessions: fill(b.sessions, advised, 0, d.start, d.level, d.loadBase, d.reps[0]) } : b, null));

  // Rows whose est. 1RM has moved since the plan was saved (a longer plan, at its next review)
  const stale = useMemo(() => {
    if (!p.saved || !d.planId) return 0;
    return d.blocks.flatMap((b) => b.sessions.flatMap((s) => s.rows)).filter((r) => {
      const f = figures[exerciseKey(r.exercise)];
      if (!f || (r.last == null && r.best == null)) return false;
      const now = figuresFor(f, r.wording, r.unit);
      return now.last !== r.last || now.best !== r.best;
    }).length;
  }, [d.blocks, d.planId, figures, p.saved]);
  function useNewFigures() {
    change({
      ...d,
      blocks: d.blocks.map((b) => ({
        ...b,
        sessions: b.sessions.map((s) => ({
          ...s,
          rows: s.rows.map((r) => {
            const f = figures[exerciseKey(r.exercise)];
            if (!f || (r.last == null && r.best == null)) return r;
            const fig = figuresFor(f, r.wording, r.unit);
            return reload({ ...r, last: fig.last, best: fig.best, ladder: fig.ladder ?? [] }, d.loadBase);
          }),
        })),
      })),
    });
  }

  // -- saving ---------------------------------------------------------------
  const blanks = d.blocks.flatMap((b) => b.sessions.flatMap((s) => s.rows)).filter((r) => !r.exercise.trim()).length;
  function save() {
    startSave(async () => {
      try {
        const res = await savePhasePlan({ clientId: p.clientId, planId: d.planId, position: d.position, fromWeek: p.fromWeek, loadBase: d.loadBase, level: d.level, templateId: tplList.some((t) => t.id === d.start) ? d.start : null, blocks: d.blocks, endPlanId: d.endPlanId });
        setD((x) => ({ ...x, planId: res.planId, endPlanId: null }));
        setDirty(false);
        setStatus(
          res.draft?.error
            ? { text: `Plan saved, but Week ${res.draft.number}'s draft could not be rebuilt from it: ${res.draft.error}`, bad: true }
            : { text: res.draft?.rebuilt ? `Plan saved. Week ${res.draft.number}'s draft was rebuilt from it; the AI review of it is on its way.` : "Plan saved.", bad: false }
        );
        router.refresh();
      } catch (e) {
        setStatus({ text: `Not saved: ${(e as Error).message}`, bad: true });
      }
    });
  }
  function rebuild() {
    if (!p.draft) return;
    const { id, number } = p.draft;
    if (!window.confirm(`Rebuild Week ${number}'s draft from the plan? Its sessions and exercises are replaced by the plan's. The week's days, check-in questions and mobility stay.`)) return;
    startSave(async () => {
      try {
        await rebuildDraftFromPlan(p.clientId, id);
        setStatus({ text: `Week ${number}'s draft was rebuilt from the plan.`, bad: false });
        router.refresh();
      } catch (e) {
        setStatus({ text: `Not rebuilt: ${(e as Error).message}`, bad: true });
      }
    });
  }
  function saveTemplate() {
    if (!tplForm) return;
    const b = d.blocks[0];
    startSave(async () => {
      try {
        const level = d.level ?? "intermediate";
        const res = await savePlanTemplate({ name: tplForm.name, level, phase: b.phaseType, days: tplForm.days, blocks: d.blocks });
        setTplList((l) => [...l, { id: res.id, name: tplForm.name.trim(), level, phase: b.phaseType, days: tplForm.days, saved: true, structure: toTemplate(d.blocks) }]);
        setTplForm(null);
        setShowTpls(true);
        setStatus({ text: `Template "${tplForm.name.trim()}" saved. It is in the "Start from" list for every client.`, bad: false });
      } catch (e) {
        setStatus({ text: `Template not saved: ${(e as Error).message}`, bad: true });
      }
    });
  }
  function renameTpl(t: Tpl) {
    const name = window.prompt("Template name", t.name)?.trim();
    if (!name || name === t.name) return;
    startSave(async () => {
      try {
        await renamePlanTemplate(t.id, name);
        setTplList((l) => l.map((x) => (x.id === t.id ? { ...x, name } : x)));
      } catch (e) {
        setStatus({ text: `Not renamed: ${(e as Error).message}`, bad: true });
      }
    });
  }
  function removeTpl(t: Tpl) {
    if (!window.confirm(`Remove the template "${t.name}"? Plans already made from it stay as they are.`)) return;
    startSave(async () => {
      try {
        await removePlanTemplate(t.id);
        setTplList((l) => l.filter((x) => x.id !== t.id));
        if (d.start === t.id) setD((x) => ({ ...x, start: "current" }));
      } catch (e) {
        setStatus({ text: `Not removed: ${(e as Error).message}`, bad: true });
      }
    });
  }

  const names = `plan-names-${p.clientId}`;
  const savedTpls = tplList.filter((t) => t.saved);
  const carried = !!d.planId && d.position > 1;

  return (
    <div className="flex flex-col gap-4">
      <datalist id={names}>
        {Object.values(figures).map((f) => (
          <option key={f.name} value={f.name} />
        ))}
      </datalist>

      {advice && <PlanSuggestions advice={advice} phase={advised} phaseApplied={phaseApplied} lines={lines} onPhase={applyPhase} onLine={applyLine} onAll={applyAll} />}
      {!p.ready && <p className={`rounded-lg bg-amber-tint px-3 py-2 text-sm ${AMBER}`}>The grid works, but saving it needs database update 0053 (supabase/migrations/0053_phase_plans.sql), which has not been run yet.</p>}
      {carried && (
        <p className="rounded-lg bg-paper px-3 py-2 text-sm text-ink">
          This is block {d.position} of the plan that started in week {planFrom}, filled in when that plan was made. Confirm it, change any row, or{" "}
          <button
            type="button"
            className="font-medium text-navy underline"
            onClick={() => change({ planId: null, position: 1, endPlanId: d.planId, loadBase: d.loadBase, level: d.level, start: "current", reps: [repsAfter(null)], blocks: [freshBlock(p.phaseType, p.current, 0, "current", d.level, d.loadBase, repsAfter(null))] })}
          >
            end that plan here and start a new one
          </button>
          .
        </p>
      )}
      {d.endPlanId && <p className="rounded-lg bg-paper px-3 py-2 text-sm text-ink">A new plan from week {p.fromWeek}. The earlier plan ends when this one is saved.</p>}
      {stale > 0 && (
        <p className="rounded-lg bg-paper px-3 py-2 text-sm text-ink">
          {stale} exercise{stale === 1 ? " has" : "s have"} a new est. 1RM since this plan was saved. The loads below still use the old figures.{" "}
          <button type="button" className="font-medium text-navy underline" onClick={useNewFigures}>
            Use the new figures
          </button>{" "}
          (each % stays, the weights follow).
        </p>
      )}
      {p.running && !p.saved && <p className="text-xs text-muted">{p.refTitle ?? "This phase"} is still running, so its figures are the phase so far. They are final once its last week closes.</p>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0 [&_select]:min-w-0">
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Start from
          <select className={field} value={tplList.some((t) => t.id === d.start) ? d.start : "current"} onChange={(e) => startFrom(e.target.value)}>
            <option value="current">The current structure ({p.current.length} session{p.current.length === 1 ? "" : "s"})</option>
            {savedTpls.length > 0 && (
              <optgroup label="Saved by you">
                {savedTpls.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </optgroup>
            )}
            {LEVELS.map((l) => (
              <optgroup key={l} label={cap(l)}>
                {tplList.filter((t) => !t.saved && t.level === l).map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Level (for the Programming Tools and the pre-fill)
          <select className={field} value={d.level ?? ""} onChange={(e) => setLevel(asLevel(e.target.value))}>
            {!d.level && <option value="">Not set</option>}
            {LEVELS.map((l) => (
              <option key={l} value={l}>{cap(l)}</option>
            ))}
          </select>
        </label>
        <div className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Plan length
          <div>
            <Seg label="Plan length" value={String(length)} options={[4, 8, 12].filter((w) => w / 4 >= d.position).map((w) => [String(w), `${w} weeks`] as [string, string])} onChange={(v) => setLength(Number(v))} />
          </div>
        </div>
        <div className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Week 1 loads worked from the est. 1RM of
          <div>
            <Seg label="Load base" value={d.loadBase} options={[["last", "Last phase"], ["best", "Best ever"]]} onChange={setLoadBase} />
          </div>
        </div>
      </div>

      {d.blocks.map((b, bi) => {
        const tools = toolsFor(b.phaseType, d.level);
        const choices = repChoices(b.phaseType, d.level);
        const byHand = rows0(b).filter((r) => r.aim === "progress" && !r.follow).length;
        const used = tplOf(d.start, d.level, b.phaseType, b.sessions.length);
        const rows = rows0(b);
        const amber = rows.reduce((n, r) => n + r.weeks.filter((w) => Object.values(outsideRange(r, w, tools)).some(Boolean)).length, 0);
        const body = (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                Training phase, {span(blockFrom(bi)).toLowerCase()}
                <select className={field} value={PHASE_TYPES.includes(b.phaseType) ? b.phaseType : "other"} onChange={(e) => e.target.value !== "other" && setPhase(bi, e.target.value)}>
                  {PHASE_TYPES.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                  {!PHASE_TYPES.includes(b.phaseType) && <option value="other">{b.phaseType}</option>}
                </select>
              </label>
              {choices.length > 0 && (
                <div className="flex flex-col gap-1 text-xs font-semibold text-muted">
                  Main lifts, reps
                  <div>
                    <Seg label="Rep range of the main lifts" value={mainRepsOf(b.sessions)} options={choices.map((c) => [c, clientReps(c)] as [string, string])} onChange={(v) => setMainReps(bi, v)} />
                  </div>
                </div>
              )}
              <p className="text-xs text-muted">
                {rows.filter((r) => r.aim === "progress").length} to progress, {rows.filter((r) => r.aim === "maintain").length} to maintain
                {amber > 0 && <span className={AMBER}> · {amber} week{amber === 1 ? "" : "s"} outside the range</span>}
              </p>
            </div>
            <ToolsStrip tools={tools} level={d.level} phaseType={b.phaseType} />
            <p className="text-xs text-muted">
              {used ? `Sets, reps and rest of progressed rows follow ${used.name}, matched by movement.` : `No template for ${d.level ? cap(d.level) : "this level"} · ${b.phaseType}, so progressed rows keep their current sets, reps and rest.`}
              {" "}A progressed lift holds its rep range. Week 1 starts from the est. 1RM; from Week 2 the load follows the logs: up a step when every set reaches the top of the range, down a step when a set falls under it two weeks running.
              {bi > 0 ? " Starting loads here are a guide: they follow the est. 1RM at that review." : ""}
            </p>
            {byHand > 0 && (
              <p className="text-xs text-muted">
                {byHand} progressed row{byHand === 1 ? " has" : "s have"} a load set for every week, as plans did before 19 December. {byHand === 1 ? "It runs" : "They run"} as planned. To hand one to the logs, tick &quot;The load follows the logs&quot; under Edit.
              </p>
            )}
            {b.sessions.map((s, si) => (
              <div key={s.id} className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <input className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-ink outline-none focus:underline" value={s.label} aria-label="Session name" onChange={(e) => setBlock(bi, (x) => ({ ...x, sessions: x.sessions.map((y, i) => (i === si ? { ...y, label: e.target.value } : y)) }))} />
                  <button type="button" className="shrink-0 text-xs text-muted underline" onClick={() => window.confirm(`Remove ${s.label} and its ${s.rows.length} exercises from this block?`) && setBlock(bi, (x) => ({ ...x, sessions: x.sessions.filter((_, i) => i !== si) }))}>
                    Remove session
                  </button>
                </div>
                <ul className="flex flex-col gap-2">
                  {s.rows.map((r, ri) => (
                    <Row
                      key={r.id}
                      row={r}
                      tools={tools}
                      loadBase={d.loadBase}
                      words={goalInWords(b.phaseType)}
                      names={names}
                      check={bi === 0}
                      machine={figuresFor(figures[exerciseKey(r.exercise)], r.wording, r.unit).machine ?? null}
                      onChange={(next, renamed) => rowChanged(bi, si, ri, next, renamed)}
                      onAim={(aim) => aimChanged(bi, si, ri, aim)}
                      onRemove={() => setRows(bi, si, (rs) => rs.filter((_, i) => i !== ri))}
                    />
                  ))}
                </ul>
                <button type="button" className={`${link} self-start`} onClick={() => setRows(bi, si, (rs) => [...rs, blankRow(unit)])}>
                  + Add an exercise
                </button>
              </div>
            ))}
            <button type="button" className={`${link} self-start`} onClick={() => setBlock(bi, (x) => ({ ...x, sessions: [...x.sessions, { id: newId(), label: `Session ${x.sessions.length + 1}`, rows: [blankRow(unit)] }] }))}>
              + Add a session
            </button>

            {bi === 0 && b.cardio.length > 0 && (
              <div className="flex flex-col gap-2 border-t border-line pt-3">
                <Label>Cardio</Label>
                {b.cardio.map((c, ci) => {
                  const setC = (fn: (c: PlanCardio) => PlanCardio) => setBlock(bi, (x) => ({ ...x, cardio: x.cardio.map((y, i) => (i === ci ? fn(y) : y)) }));
                  const line = (w: CardioWeek) => [w.duration, w.intensity].filter(Boolean).join(" · ") || "Nothing set";
                  return (
                    <div key={c.id} className="rounded-lg border border-line p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="min-w-0 break-words text-sm font-semibold text-ink">{c.mode}</p>
                        <Seg label={`Aim for ${c.mode}`} value={c.aim} options={[["maintain", "Maintain"], ["progress", "Progress"]]} onChange={(aim) => setC((y) => ({ ...y, aim, weeks: aim === "maintain" ? WEEKS.map(() => ({ ...y.current })) : y.weeks }))} />
                      </div>
                      {c.aim === "maintain" ? (
                        <p className="mt-2 break-words text-sm text-ink">
                          <span className="text-xs font-semibold text-muted">All four weeks </span>
                          {line(c.current)}
                        </p>
                      ) : (
                        <div className="mt-2 flex flex-col gap-1.5">
                          {c.weeks.map((w, wi) => (
                            <div key={wi} className="flex flex-wrap items-start gap-1.5">
                              <span className="w-7 shrink-0 pt-1.5 text-xs font-semibold text-muted">W{wi + 1}</span>
                              <input className={`${field} w-28 shrink-0`} value={w.duration} placeholder="30 minutes" aria-label={`${c.mode} week ${wi + 1} amount`} onChange={(e) => setC((y) => ({ ...y, weeks: y.weeks.map((z, i) => (i === wi ? { ...z, duration: e.target.value } : z)) }))} />
                              {/* Interval prescriptions run long: a line of their own on a phone, and room to read them */}
                              <textarea rows={w.intensity.length > 100 ? 3 : w.intensity.length > 45 ? 2 : 1} className={`${field} min-w-0 basis-full resize-none sm:flex-1 sm:basis-0`} value={w.intensity} placeholder="Zone 2" aria-label={`${c.mode} week ${wi + 1} intensity`} onChange={(e) => setC((y) => ({ ...y, weeks: y.weeks.map((z, i) => (i === wi ? { ...z, intensity: e.target.value } : z)) }))} />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {bi === 0 && p.hasMobility && (
              <div className="flex flex-col gap-2 border-t border-line pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label>Mobility</Label>
                  <Seg label="Mobility" value={b.mobility.aim} options={[["keep", "Keep the routine"], ["progress", "Progress"]]} onChange={(aim) => setBlock(bi, (x) => ({ ...x, mobility: { ...x.mobility, aim } }))} />
                </div>
                {b.mobility.aim === "progress" && <input className={field} value={b.mobility.note} placeholder="What changes from Week 1: new drills, longer holds, more sets" aria-label="What changes in the mobility routine" onChange={(e) => setBlock(bi, (x) => ({ ...x, mobility: { ...x.mobility, note: e.target.value } }))} />}
              </div>
            )}

            {bi === 0 && p.retest && (
              <div className="flex flex-col gap-2 border-t border-line pt-3">
                <Label>Fitness retest</Label>
                <p className="text-sm text-ink">{p.retest}</p>
                <div>
                  <Seg label="Retest" value={b.retest} options={[["ask", "Ask for it this phase"], ["move", "Move it to the next"]]} onChange={(retest) => setBlock(bi, (x) => ({ ...x, retest }))} />
                </div>
              </div>
            )}
          </div>
        );
        return bi === 0 ? (
          <div key={bi} className="border-t border-line pt-4">{body}</div>
        ) : (
          <details key={bi} className="border-t border-line pt-4">
            <summary className="cursor-pointer text-sm font-semibold text-ink">
              {span(blockFrom(bi))} · {b.phaseType} <span className="font-normal text-muted">(reviewed and confirmed when week {blockFrom(bi) - 1} closes)</span>
            </summary>
            <div className="mt-3">{body}</div>
          </details>
        );
      })}

      <div className="flex flex-col gap-2 border-t border-line pt-4">
        {blanks > 0 && <p className={`text-xs ${AMBER}`}>{blanks} row{blanks === 1 ? " has" : "s have"} no exercise yet.</p>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" disabled={busy || !p.ready} onClick={save} className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {busy ? "Saving…" : `Save the plan (weeks ${blockFrom(0)} to ${planFrom + length - 1})`}
          </button>
          <button type="button" className={link} onClick={() => setTplForm(tplForm ? null : { name: "", days: d.blocks[0].sessions.length })}>
            Save as a template
          </button>
          <button type="button" className={link} onClick={() => setShowTpls(!showTpls)} aria-expanded={showTpls}>
            Templates you saved ({savedTpls.length})
          </button>
        </div>
        {status ? <p className={`text-sm ${status.bad ? AMBER : "text-done"}`}>{status.text}</p> : p.saved && !dirty ? <p className="text-xs text-muted">Saved{p.saved.savedOn ? ` ${p.saved.savedOn}` : ""}. Each new week&apos;s draft takes its sets, reps and rest from this plan. A progressed lift&apos;s load is the plan&apos;s in Week 1 and follows the logs after that{d.blocks.some((b) => rows0(b).some((r) => r.aim === "progress" && !r.follow)) ? ", except on rows with a load set for every week" : ""}. You still approve every week.</p> : dirty ? <p className="text-xs text-muted">Changes not saved yet.</p> : null}
        {p.saved && p.draft && (
          <p className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-sm ${p.draft.differs && !dirty ? "bg-amber-tint text-ink" : "bg-paper text-muted"}`}>
            <span>
              {dirty
                ? `Week ${p.draft.number} has a draft. Save the plan first, then check the draft against it.`
                : p.draft.differs
                  ? `Week ${p.draft.number}'s draft is not as this plan has it (${p.draft.differs === 1 ? "1 exercise differs" : `${p.draft.differs} exercises differ`} from Week ${p.draft.weekOfPhase} of the plan).`
                  : `Week ${p.draft.number}'s draft follows this plan (Week ${p.draft.weekOfPhase} of 4).`}
            </span>
            {!dirty && p.draft.differs > 0 && (
              <button type="button" disabled={busy} onClick={rebuild} className="font-semibold text-navy disabled:opacity-50">
                Rebuild it from the plan
              </button>
            )}
            <Link href={`/coach/clients/${p.clientId}/weeks/${p.draft.id}`} className="font-medium text-navy">
              Open the draft →
            </Link>
          </p>
        )}

        {tplForm && (
          <div className="flex flex-col gap-2 rounded-lg border border-line p-3">
            <p className="text-sm text-ink">
              Saves this grid ({length} weeks, {d.blocks[0].sessions.length} sessions) as a template for any client: the movements, sets, reps, rest, the % each row starts at and maintain or progress. Exercises and weights stay with the client.
            </p>
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex min-w-0 flex-1 basis-56 flex-col gap-1 text-xs font-semibold text-muted">
                Name
                <input className={field} value={tplForm.name} placeholder={`${d.level ? cap(d.level) : "Intermediate"} · ${d.blocks[0].phaseType} · ${tplForm.days}-day`} onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                Days a week
                <input type="number" min={1} max={7} className={`${field} w-20`} value={tplForm.days} onChange={(e) => setTplForm({ ...tplForm, days: Number(e.target.value) || tplForm.days })} />
              </label>
              <button type="button" disabled={busy || !tplForm.name.trim()} onClick={saveTemplate} className="rounded-lg border border-navy px-3 py-1.5 text-sm font-semibold text-navy disabled:opacity-50">
                Save template
              </button>
            </div>
            <p className="text-xs text-muted">
              Level {d.level ? cap(d.level) : "Intermediate"} and phase {d.blocks[0].phaseType}, as set above.
            </p>
          </div>
        )}
        {showTpls && (
          <ul className="flex flex-col divide-y divide-line rounded-lg border border-line text-sm">
            {savedTpls.length === 0 && <li className="px-3 py-2 text-muted">None yet. The 17 templates from your workbooks are in the &quot;Start from&quot; list and can&apos;t be changed here.</li>}
            {savedTpls.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0 break-words text-ink">
                  {t.name} <span className="text-xs text-muted">({cap(t.level)} · {t.phase} · {t.days}-day · {t.structure.weeks.length} weeks)</span>
                </span>
                <span className="flex gap-3">
                  <button type="button" className={link} onClick={() => renameTpl(t)}>Rename</button>
                  <button type="button" className={`text-sm font-medium ${AMBER}`} onClick={() => removeTpl(t)}>Remove</button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted">
          Amber is outside the Programming Tools range for the phase and level; it is never blocked. Only progressed main movements are checked. Week 1 starts at the load the est. 1RM gives for the middle of the rep range with two reps in hand; a lift whose rep range stays as it is keeps the load it is on. Est. 1RM is in the terms the weight is written in (one dumbbell, one side of the bar) and comes from the weeks written that way; a client's log of the pair is halved. An exercise logged on different machines (its usual weight 2.5 times apart or more) takes its figures from the machine used last. Loads land on weights the client has logged (on two sets or more); past the heaviest or lightest they carry on by the gap at that end. Pull-ups and chin-ups count the client&apos;s body weight: plus the weight added, less the support.
        </p>
      </div>
    </div>
  );
}
