// The timeline (Chirag, 2026-12-10): everything that happened, in date order,
// for coach and client. Pure function over the data the profile already loads.
//
// On it: phase changes, retest results (body fat, lean mass, bone density,
// visceral fat), blood tests that have two or more values, milestones (goals
// met, goal weight reached, best-ever on the five main lifts, fitness retests)
// and, for the coach only, life events. Each month carries its average weight.

import { phaseName } from "@/lib/phase-week";
import { addDays, phaseJourney, toUnit, weeklyWeights, type Panel, type ProgressData } from "@/lib/progress-calc";
import type { AssessmentRow } from "@/lib/progress-data";
import { liveWeightGoal, type Goal } from "@/lib/goals";
import { KIND_NAME, type LifeEvent } from "@/lib/life-events";

export type TimelineKind = "phase" | "scan" | "bloods" | "retest" | "milestone" | "event";
export type TimelineItem = { date: string; kind: TimelineKind; title: string; detail?: string; week?: number };
/** A milestone the coach pinned by hand */
export type Pin = { id: string; title: string; detail: string | null; happened_on: string };
export type TimelineMonth = { month: string; weight: number | null; weightChange: number | null; items: TimelineItem[] };

const round1 = (n: number) => Math.round(n * 10) / 10;
const BODY: [RegExp, string, string][] = [
  [/body fat/i, "Body fat", "%"],
  [/lean (body )?mass/i, "Lean mass", "kg"],
  [/bone mineral density z/i, "Bone density Z-score", ""],
  [/bone mineral|bone density/i, "Bone density", ""],
  [/visceral/i, "Visceral fat", ""],
];

type Reading = { date: string; value: number; text: string; unit: string | null };

export function timeline(input: { data: ProgressData; assessments: AssessmentRow[]; goals: Goal[]; panels: Panel[]; events?: LifeEvent[]; pins?: Pin[]; today: string }): TimelineMonth[] {
  const { data: d, assessments, goals, panels, events = [], pins = [], today } = input;
  const items: TimelineItem[] = [];
  const weeks = [...d.weeks].filter((w) => w.start_date).sort((a, b) => a.week_number - b.week_number);
  const startOf = new Map(weeks.map((w) => [w.week_number, w.start_date!]));

  // Phases: the first week of each run
  for (const p of phaseJourney(weeks)) {
    const date = startOf.get(p.from);
    if (date && p.phase !== "—") items.push({ date, kind: "phase", week: p.from, title: `${phaseName(p.phase).split("/")[0].trim()} phase began`, detail: p.from === p.to ? `Week ${p.from}` : `Weeks ${p.from}–${p.to}` });
  }

  // Tests: every reading of a test, oldest first
  const series = new Map<string, { section: string; readings: Reading[] }>();
  for (const a of [...assessments].sort((x, y) => x.number - y.number))
    for (const r of a.assessment_results) {
      const date = r.tested_on ?? a.data_entry_date;
      if (r.value_numeric == null || !date) continue;
      const s = series.get(r.test_name) ?? { section: r.section, readings: [] };
      s.readings.push({ date, value: Number(r.value_numeric), text: (r.value ?? "").trim() || String(r.value_numeric), unit: r.unit });
      series.set(r.test_name, s);
    }
  for (const [test, s] of Array.from(series.entries())) {
    const body = BODY.find(([re]) => re.test(test));
    const rs = [...s.readings].sort((a, b) => (a.date < b.date ? -1 : 1));
    if (body) {
      // every scan reading, with the change from the one before
      rs.forEach((r, i) => {
        const prev = rs[i - 1];
        const diff = prev ? round1(r.value - prev.value) : null;
        items.push({ date: r.date, kind: "scan", title: `${body[1]}: ${round1(r.value)}${unitOf(body, r.unit)}`, detail: prev ? `${diff! > 0 ? "+" : ""}${diff} since ${monthDay(prev.date)} (${round1(prev.value)})` : "First reading" });
      });
    } else if (/blood/i.test(s.section) && rs.length >= 2) {
      // bloods only once there is something to compare
      rs.slice(1).forEach((r, i) => items.push({ date: r.date, kind: "bloods", title: `${test}: ${round1(rs[i].value)} → ${round1(r.value)}`, detail: `Previous reading ${monthDay(rs[i].date)}` }));
    }
  }
  for (const a of assessments.filter((x) => x.is_full_fitness && x.data_entry_date)) items.push({ date: a.data_entry_date!, kind: "retest", title: a.number === 1 ? "Starting fitness tests" : "Fitness retest" });

  // Milestones
  for (const g of goals) if (g.outcome === "met" && g.closed_on) items.push({ date: g.closed_on, kind: "milestone", title: `Goal met: ${g.description}`, detail: g.evidence ?? undefined });
  const weekly = weeklyWeights(d);
  const wg = liveWeightGoal(goals);
  if (wg && wg.start_value != null && wg.target_num != null) {
    const hit = weekly.find((x) => (!wg.start_date || (startOf.get(x.week) ?? "") >= wg.start_date) && (wg.start_value! > wg.target_num! ? x.avg <= wg.target_num! : x.avg >= wg.target_num!));
    if (hit && startOf.get(hit.week)) items.push({ date: startOf.get(hit.week)!, kind: "milestone", week: hit.week, title: "Goal weight reached", detail: `${hit.avg} ${d.unit} in Week ${hit.week}` });
  }
  for (const p of panels) {
    if (p.points.length < 2) continue;
    const best = p.points.reduce((a, b) => (b.e1rm > a.e1rm ? b : a));
    const date = startOf.get(best.week);
    if (date && best.week !== p.points[0].week) items.push({ date, kind: "milestone", week: best.week, title: `Best ever ${p.label.toLowerCase()}: ${best.best}`, detail: `${best.exercise}, Week ${best.week}` });
  }

  for (const p of pins) items.push({ date: p.happened_on, kind: "milestone", title: p.title, detail: p.detail ?? undefined });

  // Life events: coach only (the caller passes none for the client)
  for (const e of events.filter((x) => x.status === "confirmed"))
    items.push({ date: e.starts_on, kind: "event", title: e.label, detail: `${KIND_NAME[e.kind] ?? e.kind}${e.ends_on && e.ends_on !== e.starts_on ? ` · to ${monthDay(e.ends_on)}` : ""}` });

  // Group by month, newest first, each with its average weight
  const order: TimelineKind[] = ["milestone", "scan", "bloods", "retest", "phase", "event"];
  const shown = items.filter((i) => i.date <= addDays(today, 365)).sort((a, b) => (a.date === b.date ? order.indexOf(a.kind) - order.indexOf(b.kind) : a.date < b.date ? 1 : -1));
  const monthWeight = new Map<string, number[]>();
  for (const w of d.weights) monthWeight.set(w.log_date.slice(0, 7), [...(monthWeight.get(w.log_date.slice(0, 7)) ?? []), toUnit(Number(w.weight), w.unit, d.unit)]);
  const avg = (m: string) => {
    const x = monthWeight.get(m);
    return x?.length ? round1(x.reduce((a, b) => a + b, 0) / x.length) : null;
  };
  const weighed = Array.from(monthWeight.keys()).sort();
  const months = Array.from(new Set([...shown.map((i) => i.date.slice(0, 7)), ...weighed])).sort().reverse();
  return months
    .map((m) => {
      const prev = weighed.filter((x) => x < m).pop();
      const now = avg(m);
      return { month: m, weight: now, weightChange: now != null && prev ? round1(now - avg(prev)!) : null, items: shown.filter((i) => i.date.slice(0, 7) === m) };
    })
    .filter((m) => m.items.length || m.weight != null);
}

/** Lean mass follows the unit it was stored in when that is pounds; visceral fat shows its own unit (g or cm2), which differs between scanners. */
function unitOf(body: [RegExp, string, string], unit: string | null) {
  if (body[2] === "%") return "%";
  if (body[1] === "Lean mass") return /lb|pound/i.test(unit ?? "") ? " lb" : " kg";
  if (body[1] === "Visceral fat" && unit && unit.trim().length <= 4) return ` ${unit.trim()}`;
  return "";
}

function monthDay(d: string) {
  return new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
