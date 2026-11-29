// Small SVG charts in the approved PDF palette. Server-rendered, no chart
// library: navy = this week / main, light navy = previous week, amber =
// start line and below-target bars.

const NAVY = "#2B4C7E";
const LIGHT = "#8FA7C7";
const AMBER = "#E08A3C";
const INK = "#1C2630";
const MUTED = "#6B7585";
const LINE = "#E3E7ED";

const f1 = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function niceRange(values: number[], pad = 0.08): [number, number] {
  let lo = Math.min(...values), hi = Math.max(...values);
  if (lo === hi) { lo -= 1; hi += 1; }
  const p = (hi - lo) * pad;
  return [lo - p, hi + p];
}

export type Series = { name: string; color?: string; points: { x: number; y: number | null; label?: string }[]; dashed?: boolean };

/** Line chart over numeric x (e.g. week numbers). Nulls break the line. */
export function LineChart({
  series,
  refLines = [],
  height = 180,
  xLabel = (x: number) => `W${x}`,
  showValues = false,
  yFormat = f1,
}: {
  series: Series[];
  refLines?: { y: number; label: string; color?: string }[];
  height?: number;
  xLabel?: (x: number) => string;
  showValues?: boolean;
  yFormat?: (n: number) => string;
}) {
  const W = 340, H = height, L = 34, R = 10, T = 14, B = 22;
  const xs = series.flatMap((s) => s.points.map((p) => p.x));
  const ys = [...series.flatMap((s) => s.points.map((p) => p.y).filter((y): y is number => y != null)), ...refLines.map((r) => r.y)];
  if (!xs.length || !ys.length) return <p className="text-sm text-muted">No data yet.</p>;
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = niceRange(ys);
  const P = 12; // keep end points clear of the axis labels
  const sx = (x: number) => (x1 === x0 ? L + (W - L - R) / 2 : L + P + ((x - x0) / (x1 - x0)) * (W - L - R - 2 * P));
  const sy = (y: number) => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  const ticks = [y0 + (y1 - y0) * 0.1, (y0 + y1) / 2, y1 - (y1 - y0) * 0.1];
  const xticks = Array.from(new Set(xs)).sort((a, b) => a - b);
  const every = Math.max(1, Math.ceil(xticks.length / 8));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img">
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} stroke={LINE} />
          <text x={L - 4} y={sy(t) + 3} fontSize="9" textAnchor="end" fill={MUTED}>{yFormat(Math.round(t * 10) / 10)}</text>
        </g>
      ))}
      {xticks.filter((_, i) => i % every === 0 || i === xticks.length - 1).map((x) => (
        <text key={x} x={sx(x)} y={H - 6} fontSize="9" textAnchor="middle" fill={MUTED}>{xLabel(x)}</text>
      ))}
      {refLines.map((r, i) => (
        <g key={i}>
          <line x1={L} x2={W - R} y1={sy(r.y)} y2={sy(r.y)} stroke={r.color ?? AMBER} strokeDasharray="4 3" strokeWidth="1.5" />
          <text x={W - R} y={sy(r.y) - 3} fontSize="9" textAnchor="end" fill={r.color ?? AMBER}>{r.label}</text>
        </g>
      ))}
      {series.map((s, si) => {
        const color = s.color ?? NAVY;
        const segs: { x: number; y: number }[][] = [];
        let cur: { x: number; y: number }[] = [];
        for (const p of [...s.points].sort((a, b) => a.x - b.x)) {
          if (p.y == null) { if (cur.length) segs.push(cur); cur = []; continue; }
          cur.push({ x: p.x, y: p.y });
        }
        if (cur.length) segs.push(cur);
        return (
          <g key={si}>
            {segs.map((seg, i) => (
              <polyline key={i} fill="none" stroke={color} strokeWidth="2" strokeDasharray={s.dashed ? "4 3" : undefined} points={seg.map((p) => `${sx(p.x)},${sy(p.y)}`).join(" ")} />
            ))}
            {s.points.filter((p) => p.y != null).map((p, i) => (
              <g key={i}>
                <circle cx={sx(p.x)} cy={sy(p.y!)} r={showValues ? 3 : 2} fill={color} />
                {showValues && <text x={sx(p.x)} y={sy(p.y!) - 6} fontSize="10" fontWeight="600" textAnchor="middle" fill={INK}>{p.label ?? yFormat(p.y!)}</text>}
              </g>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

/** Horizontal progress bars: full = navy, short of target = amber. */
export function TargetBars({ rows }: { rows: { label: string; done: number; of: number; text: string }[] }) {
  return (
    <ul className="flex flex-col gap-2.5">
      {rows.map((r) => {
        const frac = r.of ? Math.max(0, Math.min(1, r.done / r.of)) : 0;
        return (
          <li key={r.label}>
            <div className="flex justify-between text-sm">
              <span className="text-ink">{r.label}</span>
              <span className="font-semibold text-ink">{r.text}</span>
            </div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full" style={{ width: `${Math.max(frac * 100, 2)}%`, background: frac >= 1 ? NAVY : AMBER }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Grouped bars: this week (navy) vs before (light navy). */
export function CompareBars({
  rows,
  max,
  nowLabel = "This week",
  beforeLabel = "Last time",
  unit = "",
}: {
  rows: { label: string; now: number | null; before: number | null }[];
  max?: number;
  nowLabel?: string;
  beforeLabel?: string;
  unit?: string;
}) {
  const top = max ?? Math.max(1, ...rows.flatMap((r) => [r.now ?? 0, r.before ?? 0]));
  const hasBefore = rows.some((r) => r.before != null);
  return (
    <div>
      <div className="mb-2 flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: NAVY }} />{nowLabel}</span>
        {hasBefore && <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: LIGHT }} />{beforeLabel}</span>}
      </div>
      <ul className="flex flex-col gap-2.5">
        {rows.map((r) => (
          <li key={r.label}>
            <p className="text-sm text-ink">{r.label}</p>
            {([["now", NAVY], ["before", LIGHT]] as const).filter(([k]) => k === "now" || hasBefore).map(([k, c]) => {
              const v = r[k];
              return (
                <div key={k} className="mt-1 flex items-center gap-2">
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-line">
                    <div className="h-full rounded-full" style={{ width: `${v != null ? Math.max((v / top) * 100, 2) : 0}%`, background: c }} />
                  </div>
                  <span className="w-14 text-right text-xs font-medium text-ink">{v != null ? `${f1(v)}${unit}` : "–"}</span>
                </div>
              );
            })}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** % change bars around zero. */
export function ChangeBars({ rows }: { rows: { label: string; pct: number }[] }) {
  const top = Math.max(10, ...rows.map((r) => Math.abs(r.pct)));
  return (
    <ul className="flex flex-col gap-2.5">
      {rows.map((r) => {
        const w = (Math.abs(r.pct) / top) * 50;
        return (
          <li key={r.label}>
            <div className="flex justify-between text-sm">
              <span className="truncate text-ink">{r.label}</span>
              <span className="font-semibold" style={{ color: r.pct < 0 ? AMBER : NAVY }}>{r.pct > 0 ? "+" : ""}{r.pct}%</span>
            </div>
            <div className="relative mt-1 h-2.5 rounded-full bg-line">
              <div className="absolute top-0 h-full w-px bg-muted" style={{ left: "50%" }} />
              <div className="absolute top-0 h-full rounded-full" style={{ left: r.pct < 0 ? `${50 - w}%` : "50%", width: `${Math.max(w, 1)}%`, background: r.pct < 0 ? AMBER : NAVY }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export const COLORS = { NAVY, LIGHT, AMBER, INK, MUTED };
