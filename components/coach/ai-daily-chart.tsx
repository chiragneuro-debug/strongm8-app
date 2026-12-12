"use client";

import { useState } from "react";
import { COLORS } from "@/components/charts";
import type { DaySpend } from "@/lib/ai/spend";

// AI spending per day on Finances: stacked bars with a readout above them.
// Tap (or hover) a day to see what it cost and on what; with nothing picked
// the readout shows the last day. Leading days with no spend are dropped
// (down to two weeks) so the bars aren't squeezed by empty days.

const PARTS = [
  { key: "askAi", name: "Ask AI", color: COLORS.NAVY },
  { key: "drafts", name: "Drafts and call prep", color: COLORS.LIGHT },
  { key: "other", name: "Files and call notes", color: COLORS.AMBER },
] as const;

const LINE = "#E3E7ED";
const MIN_DAYS = 14;

const money = (n: number) => (n === 0 ? "$0" : n < 0.01 ? "<$0.01" : `$${n.toFixed(2)}`);
const tickMoney = (n: number) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2).replace(/0$/, "")}`);
const dayLabel = (iso: string, long = false) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", {
    ...(long ? { weekday: "short" } : {}),
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
const total = (d: DaySpend) => d.askAi + d.drafts + d.other;

/** A round step so the axis reads $0, $2, $4… rather than $0, $3.16, $6.31. */
function niceStep(max: number) {
  const raw = max / 3;
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
}

export function AiDailyChart({ days: all }: { days: DaySpend[] }) {
  const firstSpend = all.findIndex((d) => total(d) > 0);
  const days = firstSpend < 0 ? all.slice(-MIN_DAYS) : all.slice(Math.min(firstSpend, Math.max(all.length - MIN_DAYS, 0)));
  const [picked, setPicked] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  if (!days.length || firstSpend < 0) return <p className="text-sm text-muted">No AI spending in the last 30 days.</p>;

  const totals = days.map(total);
  const sum = totals.reduce((a, b) => a + b, 0);
  const avg = sum / days.length;
  const step = niceStep(Math.max(...totals));
  const top = Math.ceil(Math.max(...totals) / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const shown = PARTS.filter((p) => days.some((d) => d[p.key] > 0));

  const W = 340, H = 150, L = 34, R = 4, T = 8, B = 20;
  const slot = (W - L - R) / days.length;
  const bw = Math.max(Math.min(slot * 0.72, 18), 2);
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const cx = (i: number) => L + i * slot + slot / 2;

  const active = hover ?? picked;
  const sel = active ?? days.length - 1;
  const d = days[sel];
  const isLast = sel === days.length - 1;

  return (
    <div>
      <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">
        Per day since {dayLabel(days[0].date)}
      </p>

      {/* Readout: the picked day, else the last one */}
      <div className="mb-2 rounded-xl bg-paper px-3 py-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-medium text-ink">
            {isLast && active == null ? "Today" : dayLabel(d.date, true)}
          </span>
          <span className="text-lg font-bold tabular-nums text-ink">{money(totals[sel])}</span>
        </div>
        {totals[sel] > 0 ? (
          <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted">
            {shown.map((p) =>
              d[p.key] > 0 ? (
                <span key={p.key} className="flex items-center gap-1">
                  <i className="inline-block h-2 w-2 rounded-sm" style={{ background: p.color }} />
                  {p.name} <span className="tabular-nums text-ink">{money(d[p.key])}</span>
                </span>
              ) : null
            )}
          </div>
        ) : (
          <p className="mt-0.5 text-xs text-muted">Nothing spent</p>
        )}
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-manipulation select-none"
        role="img"
        aria-label={`AI spending per day: ${money(sum)} over ${days.length} days, about ${money(avg)} a day`}
        onMouseLeave={() => setHover(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={LINE} />
            <text x={L - 5} y={y(t) + 3.5} textAnchor="end" fontSize="10" fill={COLORS.MUTED}>{tickMoney(t)}</text>
          </g>
        ))}

        {days.map((day, i) => {
          const dim = active != null && active !== i;
          let base = 0;
          return (
            <g key={day.date} opacity={dim ? 0.45 : 1}>
              {totals[i] === 0 ? (
                <circle cx={cx(i)} cy={y(0) - 2} r={1.3} fill={COLORS.MUTED} opacity={0.5} />
              ) : (
                PARTS.map((p) => {
                  const v = day[p.key];
                  if (!v) return null;
                  const y1 = y(base + v), y0 = y(base);
                  base += v;
                  return <rect key={p.key} x={cx(i) - bw / 2} y={y1} width={bw} height={Math.max(y0 - y1, 1)} fill={p.color} />;
                })
              )}
              {active === i && <rect x={cx(i) - bw / 2 - 1.5} y={T} width={bw + 3} height={H - T - B} fill="none" stroke={COLORS.INK} strokeOpacity={0.25} rx={2} />}
            </g>
          );
        })}

        {avg > 0 && (
          <g>
            <line x1={L} x2={W - R} y1={y(avg)} y2={y(avg)} stroke={COLORS.INK} strokeOpacity={0.5} strokeDasharray="3 3" />
            <text x={L + 3} y={y(avg) - 3} textAnchor="start" fontSize="9" fill={COLORS.INK} fillOpacity={0.7}>
              avg {money(avg)}/day
            </text>
          </g>
        )}

        {/* Whole-column hit areas, so a tap anywhere above a day picks it */}
        {days.map((day, i) => (
          <rect
            key={`hit-${day.date}`}
            x={L + i * slot}
            y={0}
            width={slot}
            height={H}
            fill="transparent"
            className="cursor-pointer"
            onMouseEnter={() => setHover(i)}
            onClick={() => setPicked((p) => (p === i ? null : i))}
          />
        ))}

        {days.map((day, i) => {
          const last = i === days.length - 1;
          const weekday = new Date(day.date + "T12:00:00Z").getUTCDay();
          // Mondays and the last day (skipping a Monday that would crowd it); the
          // first day too when the first Monday is a few days in
          const firstMonday = days.findIndex((x) => new Date(x.date + "T12:00:00Z").getUTCDay() === 1);
          const show = last || (weekday === 1 && days.length - 1 - i >= 3) || (i === 0 && (firstMonday < 0 || firstMonday >= 3));
          if (!show) return null;
          return (
            <text key={`x-${day.date}`} x={cx(i)} y={H - 5} textAnchor={last ? "end" : "middle"} fontSize="10" fill={COLORS.MUTED} dx={last ? slot / 2 : 0}>
              {last ? "Today" : dayLabel(day.date)}
            </text>
          );
        })}
      </svg>
      <p className="mt-1 text-[11px] text-muted">Tap a day to see what it cost.</p>
    </div>
  );
}
