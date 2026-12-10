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
// week while the period has a finished one.
// From 8 weeks up, exercises change too often to compare one by one, so rows
// are grouped by movement.

import { phaseName } from "@/lib/phase-week";
import { addDays, epley, exerciseKey, outlierSets, toUnit, type ProgressData, type PSet, type PWeek } from "@/lib/progress-calc";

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
export type Row = { name: string; pattern: string | null; first: Stat; last: Stat | null; weeksLogged: number; exercises?: number; /** Movement rows: the exercises inside, to open up */ parts?: Row[] };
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

export function phaseTable(d: ProgressData, zoom: Zoom, today: string): Period[] {
  const ws = [...d.weeks].filter((w) => w.start_date).sort((a, b) => a.week_number - b.week_number);
  if (!ws.length) return [];
  const names = new Map<string, string>();
  for (const w of ws) for (const s of w.sessions) for (const e of s.exercise_prescriptions) names.set(e.id, e.exercise_name);
  const bad = new Set(outlierSets(d, (id) => names.get(id)));
  const setsByEx = new Map<string, PSet[]>();
  for (const s of d.sets) if (!bad.has(s)) setsByEx.set(s.exercise_prescription_id, [...(setsByEx.get(s.exercise_prescription_id) ?? []), s]);

  const n = zoom === "weekly" ? 1 : zoom === "biweekly" ? 2 : zoom === "phase" ? 0 : Number(zoom);
  const groups: { title: string; weeks: PWeek[]; shortOf: number | null }[] =
    zoom === "phase"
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
          best = { score, text: wt ? `${round1(wt)} ${d.unit} × ${s.reps_logged ?? `${s.duration_seconds}s`}` : s.duration_seconds ? `${s.duration_seconds}s` : `${s.reps_logged ?? 0} reps` };
      }
    return any ? { week, volume: Math.round(volume), e1rm: e1rm != null ? round1(e1rm) : null, e1rmFrom, best: best!.text } : null;
  };

  return groups.map((g) => {
    const first = g.weeks[0];
    const last = g.weeks[g.weeks.length - 1];
    // rows: one per exercise, or one per movement on the long zooms
    type Bucket = { name: string; pattern: string | null; order: number; byWeek: Map<number, Map<string, PSet[]>> };
    const buckets = new Map<string, Bucket>();
    g.weeks.forEach((w, wi) => {
      for (const s of [...w.sessions].sort((a, b) => a.order_index - b.order_index))
        for (const e of [...s.exercise_prescriptions].sort((a, b) => a.order_index - b.order_index)) {
          const sets = setsByEx.get(e.id);
          if (!sets?.length) continue;
          const pattern = (e.pattern ?? "").trim() || null;
          const k = grouped ? (pattern ?? "Other").toLowerCase() : exerciseKey(e.exercise_name);
          const b = buckets.get(k) ?? { name: grouped ? pattern ?? "Other" : e.exercise_name.trim(), pattern, order: wi * 10000 + s.order_index * 100 + e.order_index, byWeek: new Map() };
          // keep the position from the latest week it appears in
          b.order = wi * 10000 + s.order_index * 100 + e.order_index;
          const wk = b.byWeek.get(w.week_number) ?? new Map<string, PSet[]>();
          const ek = e.exercise_name.trim();
          wk.set(ek, [...(wk.get(ek) ?? []), ...sets]);
          b.byWeek.set(w.week_number, wk);
          buckets.set(k, b);
        }
    });
    const lastWeekNo = last.week_number;
    const open = new Set(g.weeks.filter((w) => addDays(w.start_date!, 6) >= today).map((w) => w.week_number));
    const rows: Row[] = Array.from(buckets.values())
      // exercises from the latest week first, in program order; dropped ones after
      .sort((a, b) => {
        const al = a.byWeek.has(lastWeekNo) ? 0 : 1;
        const bl = b.byWeek.has(lastWeekNo) ? 0 : 1;
        return al - bl || (al ? b.order - a.order : a.order % 10000 - (b.order % 10000));
      })
      .map((b) => {
        // a week still in progress has only part of its volume, so it's left out when a finished week is there
        const all = Array.from(b.byWeek.keys()).sort((x, y) => x - y);
        const done = all.filter((x) => !open.has(x));
        const wk = done.length ? done : all;
        const at = (w: number) => stat(w, Array.from(b.byWeek.get(w)!.entries()).map(([name, sets]) => ({ name, sets })))!;
        const exercises = new Set(Array.from(b.byWeek.values()).flatMap((m) => Array.from(m.keys()).map(exerciseKey))).size;
        // on the long zooms, each movement opens up to its exercises (latest logged first)
        const parts: Row[] | undefined = grouped
          ? Array.from(new Set(wk.flatMap((w) => Array.from(b.byWeek.get(w)!.keys()))))
              .map((name) => {
                const mine = wk.filter((w) => b.byWeek.get(w)!.has(name));
                const one = (w: number) => stat(w, [{ name, sets: b.byWeek.get(w)!.get(name)! }])!;
                return { name, pattern: b.pattern, first: one(mine[0]), last: mine.length > 1 ? one(mine[mine.length - 1]) : null, weeksLogged: mine.length };
              })
              .sort((x, y) => (y.last ?? y.first).week - (x.last ?? x.first).week || y.weeksLogged - x.weeksLogged)
          : undefined;
        return { name: b.name, pattern: b.pattern, first: at(wk[0]), last: wk.length > 1 ? at(wk[wk.length - 1]) : null, weeksLogged: wk.length, exercises: grouped ? exercises : undefined, parts };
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
