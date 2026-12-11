// Week by week, like the old Google Sheet: for each session, its exercises
// down the side and the weeks across, with what was planned and what was
// lifted. Pure (no Supabase), so it can be tested on plain rows.
//
// Weeks are matched the same way as the weekly report: a session by its
// position in the week, an exercise by its name (from the same session if
// it's there, else anywhere that week).

import { MACHINE_FROM, helped, pairAsWritten } from "@/lib/logged-weight";
import { exerciseKey } from "@/lib/progress-calc";
import { fmtReps, type SetTarget } from "@/lib/logging";

type Unit = "kg" | "lb";

export type HEx = {
  id: string;
  exercise_name: string;
  order_index: number;
  prescribed_sets: number | null;
  prescribed_reps: string | null;
  prescribed_weight: string | null;
  set_plan?: SetTarget[] | null;
};
export type HSession = { id: string; label: string; order_index: number; exercise_prescriptions: HEx[] };
export type HWeek = { id: string; week_number: number; start_date: string | null; sessions: HSession[] };
export type HSet = {
  exercise_prescription_id: string;
  set_number: number;
  reps_logged: number | null;
  weight_logged: number | null;
  weight_unit: Unit;
  duration_seconds: number | null;
};

/** One exercise in one week. null = not in that week's plan. */
export type HCell = {
  /** What was planned, short: "3 × 10-12 · 20 kg" */
  plan: string;
  /** One line per logged set: "12 × 20", "45s", "10" */
  sets: string[];
  /** The set (index into sets) that went heavier than the previous week's heaviest, else null */
  up: number | null;
} | null;
export type HRow = { key: string; name: string; cells: HCell[] };
export type HSessionRows = { label: string; order: number; rows: HRow[] };
export type History = {
  weeks: { number: number; current: boolean }[];
  sessions: HSessionRows[];
  unit: Unit;
  /** Live weeks in all, to offer "show all" */
  totalWeeks: number;
};

const kg = (w: number, u: Unit) => (u === "lb" ? w / 2.20462 : w);
const trim = (n: number) => String(Math.round(n * 100) / 100);

export function planText(e: HEx) {
  const plan = e.set_plan?.filter((p) => p.reps || p.weight) ?? [];
  const varies = plan.length > 1 && plan.some((p) => p.reps !== plan[0].reps || p.weight !== plan[0].weight);
  const reps = fmtReps(e.prescribed_reps).replace(/ reps$/, "");
  return [e.prescribed_sets ? `${e.prescribed_sets} ×${reps ? ` ${reps}` : ""}` : reps, varies ? "varies by set" : e.prescribed_weight?.trim()].filter(Boolean).join(" · ");
}

export function setText(s: HSet, unit: Unit) {
  const amount = s.duration_seconds != null ? `${s.duration_seconds}s` : s.reps_logged != null ? String(s.reps_logged) : null;
  if (amount == null) return null;
  if (s.weight_logged == null) return amount;
  return `${amount} × ${trim(Number(s.weight_logged))}${s.weight_unit === unit ? "" : ` ${s.weight_unit}`}`;
}

/**
 * @param weeks live weeks, any order
 * @param sets logged working sets (warm-ups excluded)
 * @param today the client's today, to mark the current week
 * @param show how many of the latest weeks to show (Infinity = all)
 */
export function buildHistory(weeks: HWeek[], sets: HSet[], unit: Unit, today: string, show = 6): History {
  const all = [...weeks].sort((a, b) => a.week_number - b.week_number);
  const win = all.slice(-show);
  const byEx = new Map<string, HSet[]>();
  for (const s of sets) byEx.set(s.exercise_prescription_id, [...(byEx.get(s.exercise_prescription_id) ?? []), s]);
  // The week running today: the latest that has started
  const current = [...all].reverse().find((w) => w.start_date && w.start_date <= today)?.id;

  // Sessions by position, labelled from the latest week that has them
  const orders = Array.from(new Set(win.flatMap((w) => w.sessions.map((s) => s.order_index)))).sort((a, b) => a - b);

  const sessions: HSessionRows[] = orders.map((order) => {
    const at = (w: HWeek) => w.sessions.find((s) => s.order_index === order);
    const label = [...win].reverse().map(at).find(Boolean)!.label;

    // Rows: the latest week's exercises in its order, then ones only in older weeks
    const rows: { key: string; name: string }[] = [];
    for (const w of [...win].reverse()) {
      const s = at(w);
      if (!s) continue;
      for (const e of [...s.exercise_prescriptions].sort((a, b) => a.order_index - b.order_index)) {
        const key = exerciseKey(e.exercise_name);
        if (!rows.some((r) => r.key === key)) rows.push({ key, name: e.exercise_name.trim() });
      }
    }

    const find = (w: HWeek, key: string) => {
      const same = at(w)?.exercise_prescriptions.find((e) => exerciseKey(e.exercise_name) === key);
      if (same) return same;
      // Moved to another session that week, and not planned in this session's own slot there
      return w.sessions.filter((s) => s.order_index !== order).flatMap((s) => s.exercise_prescriptions).find((e) => exerciseKey(e.exercise_name) === key && (byEx.get(e.id)?.length ?? 0) > 0);
    };

    return {
      label,
      order,
      rows: rows.map(({ key, name }) => {
        let prevTop: number | null = null;
        const cells: HCell[] = win.map((w) => {
          const e = find(w, key);
          if (!e) return null;
          const logged = [...(byEx.get(e.id) ?? [])].sort((a, b) => a.set_number - b.set_number);
          const done = logged.map((s) => ({ s, text: setText(s, unit) })).filter((x): x is { s: HSet; text: string } => !!x.text);
          // The sets read as they were typed. "Heavier" is judged as on the other screens (lib/logged-weight.ts):
          // a weight written per side and logged as the pair is not twice as heavy, a jump of 2.5 times is another machine,
          // and on support ("35 kg support") less is heavier: there the load is counted below zero
          const help = helped(e.exercise_name, e.prescribed_weight) ? -1 : 1;
          const load = (s: HSet) => (s.weight_logged != null ? help * Math.abs(kg(pairAsWritten(s, e.prescribed_weight), s.weight_unit)) : null);
          const weights = done.map((x) => load(x.s)).filter((w): w is number => w != null);
          const top = weights.length ? Math.max(...weights) : null;
          const near = (a: number, b: number) => Math.sign(a) === Math.sign(b) && Math.max(Math.abs(a), Math.abs(b)) < Math.min(Math.abs(a), Math.abs(b)) * MACHINE_FROM;
          const up = top != null && prevTop != null && top > prevTop + 0.01 && near(top, prevTop) ? done.findIndex((x) => load(x.s) === top) : null;
          if (top != null) prevTop = top;
          return { plan: planText(e), sets: done.map((x) => x.text), up };
        });
        return { key, name, cells };
      }),
    };
  });

  return { weeks: win.map((w) => ({ number: w.week_number, current: w.id === current })), sessions, unit, totalWeeks: all.length };
}
