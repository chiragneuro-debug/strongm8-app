// The coach's phase table (Chirag, 2026-12-10). Coach-only: the client's own
// "Week n of phase" labels stay as lib/phase-week.ts makes them.
//
// A period is a stretch of the program: one week, two weeks, a phase, or a
// fixed 8, 16 or 24 weeks. For each period: the nutrition phase, the weight
// change, and every exercise's first logged week against its last.
//
// Phase split: a run of the same phase shorter than 8 weeks is one phase.
// From 8 weeks it is split into blocks of 4 (I, II, ...), and the last block
// takes whatever is left over (10 weeks = 4 + 6).
// Fixed zooms count weeks strictly from the first live week; a last period
// that is short says so. A week still in progress is not used as the "last"
// week while the period has a finished one. A week the client has marked
// finished is finished, even before its 7 days are up.
// From 8 weeks up, exercises change too often to compare one by one, so rows
// are grouped by movement.
// The sets come as they count (lib/logged-weight.ts): a weight written per
// side or per hand and logged as the pair is halved, and weighted pull-ups
// carry the client's body weight, as on every other screen.
// An exercise logged on different machines in a period (its usual weight 2.5
// times apart or more, lib/logged-weight.ts) has a row for each machine, so
// each is compared only with itself.

import { bodyLabel, loadText, machineLabel, machines } from "@/lib/logged-weight";
import { phaseName } from "@/lib/phase-week";
import { addDays, epley, exerciseKey, outlierSets, toUnit, weekOpen, type ProgressData, type PSet, type PWeek } from "@/lib/progress-calc";

export const ZOOMS = ["weekly", "biweekly", "phase", "8", "16", "24"] as const;
export type Zoom = (typeof ZOOMS)[number];
export const ZOOM_LABEL: Record<Zoom, string> = { weekly: "Weekly", biweekly: "Every 2 weeks", phase: "By phase", "8": "8 weeks", "16": "16 weeks", "24": "24 weeks" };
export const asZoom = (v: string | undefined): Zoom => ((ZOOMS as readonly string[]).includes(v ?? "") ? (v as Zoom) : "phase");

export type Stat = {
  week: number;
  /** reps × weight in the client's unit; total reps or seconds when there is no weight */
  volume: number;
  /** best Epley estimate from weighted sets of 12 reps or fewer */
  e1rm: number | null;
  /** the exercise the estimate came from (movement rows only) */
  e1rmFrom?: string;
  best: string;
};
export type Row = {
  name: string;
  pattern: string | null;
  first: Stat;
  last: Stat | null;
  weeksLogged: number;
  exercises?: number;
  /** Movement rows: the exercises inside, to open up */
  parts?: Row[];
  /** set when the exercise was logged on more than one machine in the period: "Machine around 65 kg" */
  machine?: string;
};
export type Period = {
  title: string;
  from: number;
  to: number;
  startDate: string | null;
  endDate: string | null;
  weeks: number;
  /** set when a fixed-length period is shorter than its zoom */
  shortOf: number | null;
  nutrition: string[];
  weight: { first: number; last: number; firstWeek: number; lastWeek: number } | null;
  grouped: boolean;
  rows: Row[];
};

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const round1 = (n: number) => Math.round(n * 10) / 10;
const key = (label: string | null) => phaseName(label).split("/")[0].trim().toLowerCase().replace(/\s+/g, " ");

/** Phases by the coach's rule: under 8 weeks is one phase; 8 or more is blocks of 4, the last taking the leftover. */
export function coachPhases<W extends { week_number: number; phase_label: string | null }>(weeks: W[]): { title: string; weeks: W[] }[] {
  const ws = [...weeks].sort((a, b) => a.week_number - b.week_number);
  const out: { title: string; weeks: W[] }[] = [];
  let i = 0;
  while (i < ws.length) {
    const k = key(ws[i].phase_label);
    let j = i;
    while (j < ws.length && key(ws[j].phase_label) === k) j++;
    const run = ws.slice(i, j);
    const name = phaseName(run[0].phase_label).split("/")[0].trim() || "No phase";
    if (run.length < 8) out.push({ title: name, weeks: run });
    else {
      const blocks = Math.floor(run.length / 4);
      for (let b = 0; b < blocks; b++) out.push({ title: `${name} ${ROMAN[b] ?? b + 1}`, weeks: run.slice(b * 4, b === blocks - 1 ? run.length : b * 4 + 4) });
    }
    i = j;
  }
  return out;
}

function chunks<W>(ws: W[], n: number) {
  const out: W[][] = [];
  for (let i = 0; i < ws.length; i += n) out.push(ws.slice(i, i + n));
  return out;
}

/** `only`: one period for exactly these weeks, exercise by exercise (the phase review's own phase). */
export function phaseTable(d: ProgressData, zoom: Zoom, today: string, only?: { title: string; from: number; to: number }): Period[] {
  const ws = [...d.weeks].filter((w) => w.start_date).sort((a, b) => a.week_number - b.week_number);
  if (!ws.length) return [];
  const names = new Map<string, string>();
  for (const w of ws) for (const s of w.sessions) for (const e of s.exercise_prescriptions) names.set(e.id, e.exercise_name);
  const mach = machines(d);
  // an odd set is one far above the usual weight on its own machine
  const bad = new Set(outlierSets(d, (id) => names.get(id)));
  const setsByEx = new Map<string, PSet[]>();
  for (const s of d.sets) if (!bad.has(s)) setsByEx.set(s.exercise_prescription_id, [...(setsByEx.get(s.exercise_prescription_id) ?? []), s]);

  const n = only || zoom === "phase" ? 0 : zoom === "weekly" ? 1 : zoom === "biweekly" ? 2 : Number(zoom);
  const groups: { title: string; weeks: PWeek[]; shortOf: number | null }[] = only
    ? [{ title: only.title, weeks: ws.filter((w) => w.week_number >= only.from && w.week_number <= only.to), shortOf: null }].filter((g) => g.weeks.length)
    : zoom === "phase"
      ? coachPhases(ws).map((p) => ({ ...p, shortOf: null }))
      : chunks(ws, n).map((c) => ({ title: "", weeks: c, shortOf: n > 2 && c.length < n ? n : null }));
  const grouped = n >= 8;

  const stat = (week: number, items: { name: string; sets: PSet[] }[]): Stat | null => {
    let volume = 0;
    let e1rm: number | null = null;
    let e1rmFrom: string | undefined;
    let best: { score: number; text: string } | null = null;
    let any = false;
    for (const { name, sets } of items)
      for (const s of sets) {
        any = true;
        const wt = s.weight_logged ? toUnit(Number(s.weight_logged), s.weight_unit, d.unit) : null;
        const amount = s.duration_seconds ?? s.reps_logged ?? 0;
        volume += wt ? amount * wt : amount;
        if (wt && s.reps_logged && s.reps_logged > 0 && s.reps_logged <= 12) {
          const est = epley(wt, s.reps_logged);
          if (e1rm == null || est > e1rm) {
            e1rm = est;
            e1rmFrom = name;
          }
        }
        const score = (wt ?? 0) * 1000 + amount;
        if (!best || score > best.score)
          best = { score, text: wt ? `${loadText(s, d.unit)} × ${s.reps_logged ?? `${s.duration_seconds}s`}` : s.duration_seconds ? `${s.duration_seconds}s` : `${s.reps_logged ?? 0} reps` };
      }
    return any ? { week, volume: Math.round(volume), e1rm: e1rm != null ? round1(e1rm) : null, e1rmFrom, best: best!.text } : null;
  };

  return groups.map((g) => {
    const first = g.weeks[0];
    const last = g.weeks[g.weeks.length - 1];
    // an exercise logged on more than one machine in this period is split, one row for each
    const onMachines = new Map<string, Set<number>>();
    for (const w of g.weeks)
      for (const s of w.sessions)
        for (const e of s.exercise_prescriptions)
          if (setsByEx.get(e.id)?.length) onMachines.set(exerciseKey(e.exercise_name), (onMachines.get(exerciseKey(e.exercise_name)) ?? new Set<number>()).add(mach.at.get(e.id) ?? 0));
    // rows: one per exercise (and machine), or one per movement on the long zooms
    type Bucket = { name: string; pattern: string | null; order: number; byWeek: Map<number, Map<string, PSet[]>>; /** rows of one exercise sit together */ ex: string };
    type Part = { name: string; machine?: string };
    const buckets = new Map<string, Bucket>();
    // an exercise inside a bucket, by name and machine
    const partOf = new Map<string, Part>();
    const partSets = new Map<string, PSet[]>();
    g.weeks.forEach((w, wi) => {
      for (const s of [...w.sessions].sort((a, b) => a.order_index - b.order_index))
        for (const e of [...s.exercise_prescriptions].sort((a, b) => a.order_index - b.order_index)) {
          const sets = setsByEx.get(e.id);
          if (!sets?.length) continue;
          const pattern = (e.pattern ?? "").trim() || null;
          const ex = exerciseKey(e.exercise_name);
          const m = (onMachines.get(ex)?.size ?? 0) > 1 ? mach.at.get(e.id) ?? 0 : null;
          const k = grouped ? (pattern ?? "Other").toLowerCase() : m == null ? ex : `${ex} #${m}`;
          const b = buckets.get(k) ?? { name: grouped ? pattern ?? "Other" : e.exercise_name.trim(), pattern, order: wi * 10000 + s.order_index * 100 + e.order_index, byWeek: new Map(), ex: grouped ? k : ex };
          // keep the position from the latest week it appears in
          b.order = wi * 10000 + s.order_index * 100 + e.order_index;
          const wk = b.byWeek.get(w.week_number) ?? new Map<string, PSet[]>();
          const ek = m == null ? e.exercise_name.trim() : `${e.exercise_name.trim()} #${m}`;
          const part: Part = partOf.get(ek) ?? { name: e.exercise_name.trim() };
          // the machine's usual weight in this period: its latest session here
          const level = m == null ? null : mach.level.get(e.id) ?? mach.levels.get(ex)?.[m];
          // est. 1RM and volume with the client's own weight in them: said under the name, from every week of the period
          const every = [...(partSets.get(ek) ?? []), ...sets];
          partSets.set(ek, every);
          const body = bodyLabel(every);
          if (body) part.machine = body;
          else if (level != null) part.machine = machineLabel({ name: e.exercise_name, text: e.prescribed_weight, level: toUnit(level, "kg", d.unit), unit: d.unit });
          partOf.set(ek, part);
          wk.set(ek, [...(wk.get(ek) ?? []), ...sets]);
          b.byWeek.set(w.week_number, wk);
          buckets.set(k, b);
        }
    });
    const lastWeekNo = last.week_number;
    const open = new Set(g.weeks.filter((w) => weekOpen(w, today)).map((w) => w.week_number));
    // exercises from the latest week first, in program order; dropped ones after
    const inOrder = Array.from(buckets.values()).sort((a, b) => {
      const al = a.byWeek.has(lastWeekNo) ? 0 : 1;
      const bl = b.byWeek.has(lastWeekNo) ? 0 : 1;
      return al - bl || (al ? b.order - a.order : a.order % 10000 - (b.order % 10000));
    });
    // the machines of one exercise sit together, under the one that comes first
    const lead = new Map<string, number>();
    inOrder.forEach((b, i) => lead.set(b.ex, lead.get(b.ex) ?? i));
    const rows: Row[] = inOrder
      .map((b, i) => ({ b, i }))
      .sort((x, y) => lead.get(x.b.ex)! - lead.get(y.b.ex)! || x.i - y.i)
      .map(({ b }) => {
        // a week still in progress has only part of its volume, so it's left out when a finished week is there
        const all = Array.from(b.byWeek.keys()).sort((x, y) => x - y);
        const done = all.filter((x) => !open.has(x));
        const wk = done.length ? done : all;
        const at = (w: number) => stat(w, Array.from(b.byWeek.get(w)!.entries()).map(([ek, sets]) => ({ name: partOf.get(ek)!.name, sets })))!;
        const exercises = new Set(Array.from(b.byWeek.values()).flatMap((m) => Array.from(m.keys()).map((ek) => exerciseKey(partOf.get(ek)!.name)))).size;
        // on the long zooms, each movement opens up to its exercises (latest logged first)
        const parts: Row[] | undefined = grouped
          ? Array.from(new Set(wk.flatMap((w) => Array.from(b.byWeek.get(w)!.keys()))))
              .map((ek) => {
                const { name, machine } = partOf.get(ek)!;
                const mine = wk.filter((w) => b.byWeek.get(w)!.has(ek));
                const one = (w: number) => stat(w, [{ name, sets: b.byWeek.get(w)!.get(ek)! }])!;
                return { name, pattern: b.pattern, first: one(mine[0]), last: mine.length > 1 ? one(mine[mine.length - 1]) : null, weeksLogged: mine.length, machine };
              })
              // latest logged first; the machines of one exercise stay together
              .sort((x, y) => (y.last ?? y.first).week - (x.last ?? x.first).week || y.weeksLogged - x.weeksLogged)
              .map((r, i, all) => ({ r, i, lead: all.findIndex((o) => exerciseKey(o.name) === exerciseKey(r.name)) }))
              .sort((x, y) => x.lead - y.lead || x.i - y.i)
              .map((x) => x.r)
          : undefined;
        // an exercise row split by machine has one part: itself
        const machine = grouped ? undefined : partOf.get(Array.from(b.byWeek.get(wk[wk.length - 1])!.keys())[0])?.machine;
        return { name: b.name, pattern: b.pattern, first: at(wk[0]), last: wk.length > 1 ? at(wk[wk.length - 1]) : null, weeksLogged: wk.length, exercises: grouped ? exercises : undefined, parts, machine };
      });

    const wts = g.weeks
      .map((w) => {
        const x = d.weights.filter((v) => w.start_date! <= v.log_date && v.log_date <= addDays(w.start_date!, 6)).map((v) => toUnit(Number(v.weight), v.unit, d.unit));
        return x.length ? { week: w.week_number, avg: round1(x.reduce((a, c) => a + c, 0) / x.length) } : null;
      })
      .filter(Boolean) as { week: number; avg: number }[];
    const nutrition: string[] = [];
    for (const w of g.weeks) if (w.nutrition_phase && nutrition[nutrition.length - 1] !== w.nutrition_phase) nutrition.push(w.nutrition_phase);

    return {
      title: g.title || (first.week_number === last.week_number ? `Week ${first.week_number}` : `Weeks ${first.week_number}–${last.week_number}`),
      from: first.week_number,
      to: last.week_number,
      startDate: first.start_date,
      endDate: last.start_date ? addDays(last.start_date, 6) : null,
      weeks: g.weeks.length,
      shortOf: g.shortOf,
      nutrition,
      weight: wts.length ? { first: wts[0].avg, last: wts[wts.length - 1].avg, firstWeek: wts[0].week, lastWeek: wts[wts.length - 1].week } : null,
      grouped,
      rows,
    };
  });
}
