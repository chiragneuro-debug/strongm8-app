"use client";

import { useState } from "react";
import type { ExercisePoint, ExerciseRow, ExerciseTrends } from "@/lib/progress-calc";

// "Your lifts": one row per exercise. The line shows the last 4 weeks with
// logs; the badge compares this week with the last time it was done.

type Metric = "volume" | "e1rm" | "best";
const METRICS: { key: Metric; label: string }[] = [
  { key: "volume", label: "Volume" },
  { key: "e1rm", label: "Est. 1RM" },
  { key: "best", label: "Best set" },
];

const NAVY = "#2B4C7E";
const LIGHT = "#8FA7C7";
const AMBER = "#E08A3C";
const GREY = "#9AA3AF";

const fmt = (n: number) => (Math.round(n * 10) / 10).toLocaleString("en-GB");

/** The value plotted for a week (null: not done, or no number for this metric) */
function value(p: ExercisePoint, m: Metric): number | null {
  if (!p) return null;
  if (m === "volume") return p.volume;
  if (m === "e1rm") return p.e1rm;
  return p.best.weight ? p.best.weight * (1 + (p.best.reps ?? 0) / 30) : p.best.seconds ?? p.best.reps ?? null;
}

function bestText(p: NonNullable<ExercisePoint>, unit: string) {
  const b = p.best;
  const amount = b.seconds != null ? `${b.seconds}s` : `${b.reps ?? 0}`;
  // pull-ups: the load has the body weight in it, and reads as what was added to it or taken off
  if (b.added != null) return `${b.added > 0 ? `BW + ${fmt(b.added)} ${unit}` : b.added < 0 ? `BW − ${fmt(-b.added)} ${unit}` : "BW"} × ${amount}`;
  return b.weight ? `${fmt(b.weight)} ${unit} × ${amount}` : b.seconds != null ? amount : `${amount} reps`;
}

function valueText(row: ExerciseRow, p: NonNullable<ExercisePoint>, m: Metric, unit: string) {
  if (m === "best") return bestText(p, unit);
  if (m === "e1rm") return `${fmt(p.e1rm!)} ${unit}`;
  return row.kind === "load" ? `${fmt(p.volume)} ${unit}` : row.kind === "seconds" ? `${fmt(p.volume)}s` : `${fmt(p.volume)} reps`;
}

/** Change on the last time: a % for volume and 1RM; kg / reps for the best set */
function change(now: NonNullable<ExercisePoint>, before: NonNullable<ExercisePoint>, m: Metric, unit: string): { text: string; dir: number } {
  if (m === "best") {
    const a = now.best;
    const b = before.best;
    // on pull-ups the change is in the weight added or the support taken off, not in the body weight under it
    const aw = a.added != null && b.added != null ? a.added : a.weight;
    const bw = a.added != null && b.added != null ? b.added : b.weight;
    if (aw != null && bw != null && aw !== bw) {
      const dw = Math.round((aw - bw) * 10) / 10;
      return { text: `${dw > 0 ? "+" : ""}${fmt(dw)} ${unit}`, dir: Math.sign(dw) };
    }
    if (a.seconds != null && b.seconds != null && a.seconds !== b.seconds) {
      const ds = a.seconds - b.seconds;
      return { text: `${ds > 0 ? "+" : ""}${ds}s`, dir: Math.sign(ds) };
    }
    const dr = (a.reps ?? 0) - (b.reps ?? 0);
    if (dr && (aw ?? 0) === (bw ?? 0)) return { text: `${dr > 0 ? "+" : ""}${dr} rep${Math.abs(dr) === 1 ? "" : "s"}`, dir: Math.sign(dr) };
    return { text: "same", dir: 0 };
  }
  const x = value(now, m)!;
  const y = value(before, m)!;
  const pct = Math.round(((x - y) / y) * 100);
  return { text: `${pct > 0 ? "+" : ""}${pct}%`, dir: Math.sign(pct) };
}

function Spark({ values, dir }: { values: (number | null)[]; dir: number }) {
  const W = 76;
  const H = 26;
  const pts = values.map((v, i) => (v == null ? null : { x: 6 + (i * (W - 12)) / Math.max(values.length - 1, 1), v }));
  const vs = pts.filter(Boolean).map((p) => p!.v);
  if (vs.length === 0) return <span />;
  const min = Math.min(...vs);
  const range = Math.max(...vs) - min || 1;
  const xy = pts.map((p) => (p ? { x: p.x, y: H - 4 - ((p.v - min) / range) * (H - 10) } : null));
  const shown = xy.filter(Boolean) as { x: number; y: number }[];
  const last = xy[xy.length - 1];
  const prevIdx = xy.slice(0, -1).map((p, i) => (p ? i : -1)).filter((i) => i >= 0).pop();
  const prev = prevIdx != null ? xy[prevIdx] : null;
  const older = shown.filter((p) => p !== last);
  const c = dir > 0 ? NAVY : dir < 0 ? AMBER : GREY;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden className="justify-self-center">
      {older.length > 1 && <polyline points={older.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke={LIGHT} strokeWidth={1.5} />}
      {older.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={1.8} fill={LIGHT} />
      ))}
      {last && prev && <line x1={prev.x} y1={prev.y} x2={last.x} y2={last.y} stroke={c} strokeWidth={2.5} strokeLinecap="round" />}
      {last && <circle cx={last.x} cy={last.y} r={3.2} fill={last && prev ? c : NAVY} />}
    </svg>
  );
}

export default function ExerciseTrendsCard({ data, unit }: { data: ExerciseTrends; unit: string }) {
  const [metric, setMetric] = useState<Metric>("volume");
  const [si, setSi] = useState(0);
  const session = data.sessions[Math.min(si, data.sessions.length - 1)];
  if (!session) return null;
  const thisWeek = data.weeks[data.weeks.length - 1];
  const lastWeek = data.weeks[data.weeks.length - 2];

  let up = 0;
  let compared = 0;
  const rows = session.rows.map((row) => {
    const now = row.points[row.points.length - 1]!;
    const values = row.points.map((p) => value(p, metric));
    if (metric === "e1rm" && now.e1rm == null) {
      return { row, values, sub: row.kind === "load" ? "Only sets of 13+ reps" : "Bodyweight: see Volume", badge: { text: "n/a", dir: 0, na: true } };
    }
    // the last time it was done before this week
    const bi = row.points
      .slice(0, -1)
      .map((p, i) => (p && value(p, metric) != null ? i : -1))
      .filter((i) => i >= 0)
      .pop();
    if (bi == null) return { row, values, sub: valueText(row, now, metric, unit), badge: { text: "New", dir: 0, na: true } };
    const before = row.points[bi]!;
    const ch = change(now, before, metric, unit);
    compared++;
    if (ch.dir > 0) up++;
    const when = data.weeks[bi] === lastWeek ? "last week" : `Week ${data.weeks[bi]}`;
    return { row, values, sub: `${valueText(row, now, metric, unit)} · ${when} ${metric === "best" ? valueText(row, before, metric, unit) : fmt(value(before, metric)!)}`, badge: { ...ch, na: false } };
  });

  return (
    <div>
      <div className="mb-3 flex rounded-xl bg-paper p-[3px]" role="tablist">
        {METRICS.map((m) => (
          <button
            key={m.key}
            role="tab"
            aria-selected={metric === m.key}
            onClick={() => setMetric(m.key)}
            className={`flex-1 rounded-lg py-1.5 text-[13px] ${metric === m.key ? "bg-white font-semibold text-ink shadow-sm" : "text-muted"}`}
          >
            {m.label}
          </button>
        ))}
      </div>
      {data.sessions.length > 1 && (
        <div className="-mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {data.sessions.map((s, i) => (
            <button
              key={s.label + i}
              onClick={() => setSi(i)}
              aria-pressed={i === si}
              className={`shrink-0 rounded-full border px-3 py-1 text-[13px] ${i === si ? "border-navy bg-navy text-white" : "border-line text-ink"}`}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_76px_72px] gap-2 pb-1 text-[11px] text-muted">
        <span />
        <span className="text-center">{data.weeks.length === 4 ? "Last 4 weeks" : data.weeks.length > 1 ? `Wk ${data.weeks[0]}–${thisWeek}` : `Wk ${thisWeek}`}</span>
        <span className="text-right">vs last week</span>
      </div>
      <ul>
        {rows.map(({ row, values, sub, badge }) => (
          <li key={row.name} className="grid grid-cols-[minmax(0,1fr)_76px_72px] items-center gap-2 border-t border-line py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{row.name}</p>
              <p className="text-xs text-muted">{sub}</p>
              {row.note && <p className="text-xs text-muted">{row.note}: not compared.</p>}
            </div>
            <Spark values={values} dir={badge.dir} />
            <span
              className={`justify-self-end whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${
                badge.na ? "bg-paper text-muted" : badge.dir > 0 ? "bg-[#EAF3DE] text-[#27500A]" : badge.dir < 0 ? "bg-[#FAEEDA] text-[#633806]" : "bg-paper text-muted"
              }`}
            >
              {badge.text}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm italic text-muted">
        {compared ? `${up} of ${compared} exercise${compared === 1 ? "" : "s"} up on last week.` : "Nothing to compare yet: these are new this week."}
        {metric === "volume" && " Volume is weight × reps over all sets."}
        {metric === "e1rm" && " Estimated from your best set of 12 reps or fewer."}
        {session.rows.some((r) => r.points.some((p) => p?.best.added != null)) && " Pull-ups and chin-ups count your body weight: plus any weight added, less any support."}
      </p>
    </div>
  );
}
