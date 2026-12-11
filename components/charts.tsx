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
  fitRefLines = true,
  markers = [],
}: {
  series: Series[];
  /** Life events: a shaded band (or a line for one day) with a short tag at the top */
  markers?: { from: number; to?: number; tag: string }[];
  refLines?: { y: number; label: string; color?: string }[];
  height?: number;
  xLabel?: (x: number) => string;
  showValues?: boolean;
  yFormat?: (n: number) => string;
  /** false: scale to the data only; reference lines outside it become labels at the edge */
  fitRefLines?: boolean;
}) {
  const W = 340, H = height, L = 34, R = 10, T = 14, B = 22;
  const xs = series.flatMap((s) => s.points.map((p) => p.x));
  const dataYs = series.flatMap((s) => s.points.map((p) => p.y).filter((y): y is number => y != null));
  const ys = fitRefLines ? [...dataYs, ...refLines.map((r) => r.y)] : dataYs;
  if (!xs.length || !ys.length) return <p className="text-sm text-muted">No data yet.</p>;
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  let [y0, y1] = niceRange(ys, fitRefLines ? 0.08 : 0.25);
  if (!fitRefLines && y1 - y0 < 2) {
    const mid = (y0 + y1) / 2;
    [y0, y1] = [mid - 1, mid + 1];
  }
  // Reference lines that fall inside the range; the rest are noted at the edge
  const inside = refLines.filter((r) => r.y >= y0 && r.y <= y1);
  const above = refLines.filter((r) => r.y > y1);
  const below = refLines.filter((r) => r.y < y0);
  const P = 12; // keep end points clear of the axis labels
  const sx = (x: number) => (x1 === x0 ? L + (W - L - R) / 2 : L + P + ((x - x0) / (x1 - x0)) * (W - L - R - 2 * P));
  const sy = (y: number) => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  const ticks = [y0 + (y1 - y0) * 0.1, (y0 + y1) / 2, y1 - (y1 - y0) * 0.1];
  const xticks = Array.from(new Set(xs)).sort((a, b) => a - b);
  const every = Math.max(1, Math.ceil(xticks.length / 8));
  // Every nth label, plus the last; drop a label that would crowd the last one
  const shown = xticks.filter((_, i) => (i % every === 0 && i <= xticks.length - 1 - Math.ceil(every / 2)) || i === xticks.length - 1);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img">
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} stroke={LINE} />
          <text x={L - 4} y={sy(t) + 3} fontSize="9" textAnchor="end" fill={MUTED}>{yFormat(Math.round(t * 10) / 10)}</text>
        </g>
      ))}
      {shown.map((x) => (
        <text key={x} x={sx(x)} y={H - 6} fontSize="9" textAnchor="middle" fill={MUTED}>{xLabel(x)}</text>
      ))}
      {above.length > 0 && (
        <text x={W - R} y={T - 3} fontSize="9" textAnchor="end" fill={MUTED}>
          {above.map((r) => `${r.label} ↑`).join(" · ")}
        </text>
      )}
      {below.length > 0 && (
        <text x={W - R} y={H - B - 3} fontSize="9" textAnchor="end" fill={MUTED}>
          {below.map((r) => `${r.label} ↓`).join(" · ")}
        </text>
      )}
      {markers
        .filter((m) => (m.to ?? m.from) >= x0 && m.from <= x1)
        .map((m, i) => {
          const a = sx(Math.max(m.from, x0)), b = sx(Math.min(m.to ?? m.from, x1));
          return (
            <g key={`m${i}`}>
              {b - a > 1 ? <rect x={a} y={T} width={b - a} height={H - T - B} fill={AMBER} opacity="0.12" /> : <line x1={a} x2={a} y1={T} y2={H - B} stroke={AMBER} strokeDasharray="2 2" opacity="0.7" />}
              <text x={(a + b) / 2} y={T - 3} fontSize="9" fontWeight="600" textAnchor="middle" fill={AMBER}>{m.tag}</text>
            </g>
          );
        })}
      {inside.map((r, i) => (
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
                {showValues && (
                  // Labels near an edge line up inside the chart instead of being cut off
                  <text x={sx(p.x)} y={sy(p.y!) - 6} fontSize="10" fontWeight="600" textAnchor={sx(p.x) > W - R - 40 ? "end" : sx(p.x) < L + 40 ? "start" : "middle"} fill={INK}>
                    {p.label ?? yFormat(p.y!)}
                  </text>
                )}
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
        {rows.map((r, i) => (
          <li key={`${r.label}-${i}`}>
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

/** One row per question, one square per weekly check-in (most recent on the
 * right). Scores 1–5 are shaded light → dark navy, 2 or below in amber; done
 * answers show as filled (yes), half (partly) or empty (no) squares. */
export function ScoreStrips({
  weeks,
  scores,
  done,
}: {
  weeks: number[];
  scores: { label: string; values: (number | null)[] }[];
  done: { label: string; values: (string | null)[] }[];
}) {
  const shade = (v: number) => (v <= 2 ? AMBER : v < 3 ? "#C9D6E6" : v < 4 ? LIGHT : v < 4.5 ? "#5677A6" : NAVY);
  const avg = (xs: (number | null)[]) => {
    const n = xs.filter((x): x is number => x != null);
    return n.length ? Math.round((n.reduce((a, b) => a + b, 0) / n.length) * 10) / 10 : null;
  };
  const cols = `5.5rem repeat(${weeks.length}, minmax(0, 1fr)) 3rem`;
  return (
    <div className="text-xs">
      <div className="grid items-end gap-1 pb-1 text-[10px] text-muted" style={{ gridTemplateColumns: cols }}>
        <span>Week</span>
        {weeks.map((w) => <span key={w} className="text-center">{w}</span>)}
        <span className="text-right">Latest</span>
      </div>
      {scores.map((r) => {
        const last = [...r.values].reverse().find((v) => v != null) ?? null;
        const recent = avg(r.values.slice(-4)), before = avg(r.values.slice(0, -4));
        return (
          <div key={r.label} className="grid items-center gap-1 py-1" style={{ gridTemplateColumns: cols }}>
            <span className="font-medium text-ink">
              {r.label}
              {recent != null && before != null && Math.abs(recent - before) >= 0.3 && (
                <span className="block text-[10px] font-normal" style={{ color: recent > before ? NAVY : AMBER }}>
                  {recent > before ? "▲ up" : "▼ down"} lately
                </span>
              )}
            </span>
            {r.values.map((v, i) => (
              <span
                key={i}
                title={v != null ? `Week ${weeks[i]}: ${v}/5` : `Week ${weeks[i]}: not answered`}
                className="flex aspect-square items-center justify-center rounded text-[10px] font-semibold"
                style={v != null ? { background: shade(v), color: v >= 4 ? "#fff" : INK } : { border: `1px dashed ${LINE}` }}
              >
                {v != null && weeks.length <= 8 ? f1(v) : ""}
              </span>
            ))}
            <span className="text-right text-sm font-bold text-ink">{last != null ? `${f1(last)}/5` : "–"}</span>
          </div>
        );
      })}
      {done.length > 0 && <p className="mb-0.5 mt-2 text-[10px] font-semibold uppercase tracking-wider text-muted">Did the plan</p>}
      {done.map((r) => (
        <div key={r.label} className="grid items-center gap-1 py-1" style={{ gridTemplateColumns: cols }}>
          <span className="font-medium text-ink">{r.label}</span>
          {r.values.map((v, i) => (
            <span
              key={i}
              title={`Week ${weeks[i]}: ${v ?? "not answered"}`}
              className="aspect-square rounded"
              style={
                v === "yes" ? { background: NAVY }
                : v === "partly" ? { background: `linear-gradient(135deg, ${NAVY} 50%, #fff 50%)`, border: `1px solid ${NAVY}` }
                : v === "no" ? { border: `1.5px solid ${AMBER}` }
                : { border: `1px dashed ${LINE}` }
              }
            />
          ))}
          <span className="text-right text-muted">{r.values.filter((v) => v === "yes").length}/{r.values.filter(Boolean).length}</span>
        </div>
      ))}
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-muted">
        <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: NAVY }} />5 or yes</span>
        <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: LIGHT }} />3–4</span>
        <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: AMBER }} />2 or less</span>
        {done.length > 0 && <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: `linear-gradient(135deg, ${NAVY} 50%, #fff 50%)`, border: `1px solid ${NAVY}` }} />partly</span>}
        {done.length > 0 && <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ border: `1.5px solid ${AMBER}` }} />no</span>}
      </div>
    </div>
  );
}

/** Stacked bars, one per day (oldest left). For money per day: AI spending on Finances. */
export function DailyBars({
  days,
  parts,
  format = (n: number) => f1(n),
  height = 150,
}: {
  days: { date: string; values: number[] }[];
  parts: { name: string; color: string }[];
  format?: (n: number) => string;
  height?: number;
}) {
  if (!days.length) return <p className="text-sm text-muted">No data yet.</p>;
  const W = 340, H = height, L = 38, R = 6, T = 10, B = 20;
  const totals = days.map((d) => d.values.reduce((a, b) => a + b, 0));
  const top = Math.max(...totals) || 1;
  const step = (W - L - R) / days.length;
  const bw = Math.max(step - 2, 1);
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const label = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {parts.map((p) => (
          <span key={p.name} className="flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
            {p.name}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Spending per day">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={L} x2={W - R} y1={y(top * f)} y2={y(top * f)} stroke={LINE} />
            <text x={L - 4} y={y(top * f) + 3} textAnchor="end" fontSize="9" fill={MUTED}>{format(top * f)}</text>
          </g>
        ))}
        {days.map((d, i) => {
          let base = 0;
          return (
            <g key={d.date}>
              <title>{`${label(d.date)}: ${format(totals[i])}${parts.length > 1 ? ` (${parts.map((p, k) => `${p.name} ${format(d.values[k] ?? 0)}`).join(", ")})` : ""}`}</title>
              {d.values.map((v, k) => {
                if (!v) return null;
                const y1 = y(base + v), y0 = y(base);
                base += v;
                return <rect key={k} x={L + i * step + 1} y={y1} width={bw} height={Math.max(y0 - y1, 0.5)} fill={parts[k]?.color ?? NAVY} />;
              })}
            </g>
          );
        })}
        {days.map((d, i) =>
          i % 7 === 0 || i === days.length - 1 ? (
            <text key={d.date} x={L + i * step + step / 2} y={H - 6} textAnchor="middle" fontSize="9" fill={MUTED}>{label(d.date)}</text>
          ) : null
        )}
      </svg>
    </div>
  );
}
