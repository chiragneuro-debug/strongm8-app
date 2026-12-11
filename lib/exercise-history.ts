// Per-exercise history for the week editor's "History" pop-up: for each of the
// last few live weeks, the best estimated 1RM, the total volume and the top set.
// Pure (no Supabase): the page loads the rows, this does the sums.
// The sets are counted as on every other screen (lib/logged-weight.ts): a
// logged pair halved, body weight on weighted pull-ups, and a week on another
// machine marked so it is not compared with the rest.

import { fillBlankWeights, type Unit } from "@/lib/blank-weight";
import { bodyLabel, countedSets, loadText, machineLabel, machines, type BodyCounted } from "@/lib/logged-weight";
import type { PWeight } from "@/lib/progress-calc";
import { videoKey } from "@/lib/video";

export type HistPoint = {
  week: number;
  /** Best estimated 1RM (Epley) from sets of 12 reps or fewer, in the client's unit */
  e1rm: number | null;
  /** Reps × weight summed over the week's sets; reps (or seconds) when there's no weight */
  volume: number;
  volumeKind: "load" | "reps" | "seconds";
  /** Heaviest set, e.g. "40 kg × 8" (most reps when there's no weight) */
  top: string | null;
  topWeight: number | null;
  sets: number;
  /** on another machine than the latest week ("Machine around 65 kg"): shown, not compared */
  other?: string;
};

type Ex = { id: string; exercise_name: string; prescribed_weight: string | null };
type Set = { exercise_prescription_id: string; reps_logged: number | null; weight_logged: number | null; weight_unit: Unit; duration_seconds: number | null; session_date?: string | null };

const r1 = (n: number) => Math.round(n * 10) / 10;
const conv = (w: number, from: Unit, to: Unit) => (from === to ? w : from === "kg" ? w * 2.20462 : w / 2.20462);

export function exerciseHistory(
  weeks: { week_number: number; exercises: Ex[] }[],
  rawSets: Set[],
  unit: Unit,
  /** the client's weigh-ins, and the pull-ups that count body weight (bodyWeightCounted of the whole program) */
  body?: { weights: PWeight[]; counted: BodyCounted },
) {
  const prescribed = new Map(weeks.flatMap((w) => w.exercises.map((e) => [e.id, e.prescribed_weight] as const)));
  const asWeeks = weeks.map((w) => ({ week_number: w.week_number, sessions: [{ order_index: 0, exercise_prescriptions: w.exercises.map((e, i) => ({ ...e, order_index: i })) }] }));
  const sets = countedSets(fillBlankWeights(rawSets, prescribed, unit), asWeeks, body?.weights ?? [], body?.counted);
  const mach = machines({ weeks: asWeeks, sets });
  const machineOf = new Map<string, { n: number; label: string }>();
  const byEx = new Map<string, typeof sets>();
  for (const s of sets) byEx.set(s.exercise_prescription_id, [...(byEx.get(s.exercise_prescription_id) ?? []), s]);

  const out: Record<string, HistPoint[]> = {};
  for (const w of [...weeks].sort((a, b) => a.week_number - b.week_number)) {
    // Same exercise twice in a week (two sessions): one point with everything
    const groups = new Map<string, typeof sets>();
    for (const e of w.exercises) {
      const ss = byEx.get(e.id) ?? [];
      if (!ss.length) continue;
      groups.set(videoKey(e.exercise_name), [...(groups.get(videoKey(e.exercise_name)) ?? []), ...ss]);
      const level = mach.level.get(e.id);
      if (level != null)
        machineOf.set(`${videoKey(e.exercise_name)} ${w.week_number}`, {
          n: mach.at.get(e.id) ?? 0,
          label: bodyLabel(ss) ?? machineLabel({ name: e.exercise_name, text: e.prescribed_weight, level: conv(level, "kg", unit), unit }),
        });
    }
    for (const [key, ss] of Array.from(groups.entries())) {
      const weighted = ss.filter((s) => s.weight_logged && s.weight_logged > 0 && (s.reps_logged ?? 0) > 0);
      const timed = ss.every((s) => s.duration_seconds != null && s.reps_logged == null);
      let e1rm: number | null = null;
      let top: string | null = null;
      let topWeight: number | null = null;
      let topReps = 0;
      let volume = 0;
      let volumeKind: HistPoint["volumeKind"] = "load";
      if (weighted.length) {
        for (const s of weighted) {
          const wt = conv(Number(s.weight_logged), s.weight_unit, unit);
          volume += wt * s.reps_logged!;
          if (s.reps_logged! <= 12) {
            const est = s.reps_logged === 1 ? wt : wt * (1 + s.reps_logged! / 30);
            if (e1rm == null || est > e1rm) e1rm = est;
          }
          if (topWeight == null || wt > topWeight || (wt === topWeight && s.reps_logged! > topReps)) {
            topWeight = wt;
            topReps = s.reps_logged!;
            top = `${loadText(s, unit)} × ${s.reps_logged}`;
          }
        }
      } else if (timed) {
        volumeKind = "seconds";
        volume = ss.reduce((a, s) => a + (s.duration_seconds ?? 0), 0);
        const best = Math.max(...ss.map((s) => s.duration_seconds ?? 0));
        top = best ? `${best} s` : null;
      } else {
        volumeKind = "reps";
        volume = ss.reduce((a, s) => a + (s.reps_logged ?? 0), 0);
        const best = Math.max(...ss.map((s) => s.reps_logged ?? 0));
        top = best ? `${best} reps` : null;
      }
      (out[key] ??= []).push({ week: w.week_number, e1rm: e1rm != null ? r1(e1rm) : null, volume: Math.round(volume), volumeKind, top, topWeight: topWeight != null ? r1(topWeight) : null, sets: ss.length });
    }
  }
  // A week on another machine than the latest one is kept, and marked
  for (const [key, points] of Object.entries(out)) {
    const m = (p: HistPoint) => machineOf.get(`${key} ${p.week}`);
    const latest = [...points].reverse().map(m).find(Boolean);
    if (!latest) continue;
    for (const p of points) {
      const mine = m(p);
      if (mine && mine.n !== latest.n) p.other = mine.label;
    }
  }
  return out;
}
