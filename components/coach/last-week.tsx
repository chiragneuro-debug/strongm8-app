"use client";

// Last week's logs beside the week editor. Wide screens (iPad landscape, Mac)
// show them next to each exercise and cardio row; smaller screens open the same
// details from the chart icon. The "Last week" card (weight chart, food,
// cardio) sits near the top of the editor at every size.

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Fold from "@/components/fold";
import { LineChart } from "@/components/charts";
import type { HistPoint } from "@/lib/exercise-history";
import type { FoodDay, LastCardio, LastExercise, LastWeek } from "@/lib/last-week";

const AMBER = "text-[#9A5419]";

export function day(d: string) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }).format(new Date(d + "T12:00:00"));
}
const short = (d: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric" }).format(new Date(d + "T12:00:00"));

export function ChartIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 16h14M5 13l3.5-4 3 2.5L16 6" />
    </svg>
  );
}

/** A bottom sheet on phones, a centred card on wider screens. */
export function Sheet({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", esc);
      document.body.style.overflow = "";
    };
  }, [onClose]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 md:items-center" onClick={onClose}>
      <div role="dialog" aria-label={title} className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-4 pb-6 md:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-semibold text-ink">{title}</p>
            {sub && <p className="text-xs text-muted">{sub}</p>}
          </div>
          <button onClick={onClose} className="text-sm text-muted" aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

function Label({ children }: { children: ReactNode }) {
  return <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">{children}</p>;
}

// ---------------------------------------------------------------- exercises

/** Last week's sets for one exercise (one block per session it was in). */
export function LastExerciseSets({ entries, compact = false }: { entries: LastExercise[] | undefined; compact?: boolean }) {
  if (!entries?.length) return <p className="text-xs text-muted">Not in last week&apos;s plan.</p>;
  return (
    <div className="flex flex-col gap-2">
      {entries.map((x, i) => (
        <div key={i}>
          {entries.length > 1 && <p className="text-xs font-semibold text-ink">{x.session}</p>}
          <p className={`text-xs text-muted ${compact ? "line-clamp-2" : ""}`} title={`Plan: ${x.plan}`}>
            {x.date ? short(x.date) : "Not logged"} · Plan: {x.plan}
          </p>
          {x.warmups.length > 0 && <p className={`text-xs ${AMBER}`}>Warm-up {x.warmups.join(" · ")}</p>}
          {x.sets.length > 0 ? (
            <ol className={`mt-0.5 grid gap-x-2 gap-y-0.5 grid-cols-[auto_1fr] text-sm`}>
              {x.sets.map((s, j) => (
                <li key={j} className="contents">
                  <span className="text-xs leading-5 text-muted">{j + 1}</span>
                  <span className="font-semibold leading-5 text-ink">{s}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className={`text-sm ${x.skipped ? AMBER : "text-muted"}`}>{x.skipped ? "Skipped (session marked complete)" : "No sets logged"}</p>
          )}
          {x.notes.length > 0 && <p className={`mt-0.5 text-xs ${AMBER}`}>{x.notes.join(" · ")}</p>}
        </div>
      ))}
    </div>
  );
}

/** A tiny line of one value over the last few weeks. */
function Spark({ vals }: { vals: (number | null)[] }) {
  const ys = vals.filter((v): v is number => v != null);
  const lo = Math.min(...ys), hi = Math.max(...ys);
  const W = 200, H = 36, P = 4;
  const sx = (i: number) => P + (i / (vals.length - 1)) * (W - 2 * P);
  const sy = (v: number) => (hi === lo ? H / 2 : P + (1 - (v - lo) / (hi - lo)) * (H - 2 * P));
  const pts = vals.map((v, i) => (v == null ? null : `${sx(i)},${sy(v)}`)).filter(Boolean).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 h-9 w-full" preserveAspectRatio="none" aria-hidden>
      <polyline points={pts} fill="none" stroke="#2B4C7E" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      {vals.map((v, i) => (v == null ? null : <circle key={i} cx={sx(i)} cy={sy(v)} r="2.5" fill="#2B4C7E" />))}
    </svg>
  );
}

const pct = (a: number, b: number) => (a > 0 ? Math.round(((b - a) / a) * 100) : null);

/** Tiny trends over the last few weeks: top set and volume (reps × weight), or total reps/time without weight. */
export function Trend({ points: every, unit }: { points: HistPoint[] | undefined; unit: string }) {
  // a week on another machine is not compared with the rest
  const points = every?.filter((p) => !p.other);
  if (!points || points.length < 2) return null;
  const weighted = points.some((p) => p.topWeight != null);
  const first = points[0], last = points[points.length - 1];
  const secs = !weighted && last.volumeKind === "seconds";
  const tops = points.map((p) => p.topWeight);
  const vols = points.map((p) => (p.sets ? p.volume : null));
  const showTop = weighted && tops.filter((v) => v != null).length >= 2;
  const showVol = vols.filter((v) => v != null).length >= 2;
  if (!showTop && !showVol) return null;
  const n = (v: number) => Math.round(v).toLocaleString("en-IN");
  const fmtVol = (p: HistPoint) => (weighted ? `${n(p.volume)} ${unit}` : secs ? `${n(p.volume)}s` : n(p.volume));
  const change = pct(first.volume, last.volume);
  return (
    <div className="mt-2 border-t border-line pt-2">
      {showTop && (
        <>
          <Label>Top set, weeks {first.week}–{last.week}</Label>
          <Spark vals={tops} />
          <p className="text-xs text-ink">
            W{first.week} {first.top ?? "–"} → W{last.week} <b>{last.top ?? "–"}</b>
            {last.e1rm != null ? <span className="text-muted"> · e1RM {last.e1rm} {unit}</span> : null}
          </p>
        </>
      )}
      {showVol && (
        <div className={showTop ? "mt-2" : ""}>
          <Label>{weighted ? "Volume (reps × weight)" : secs ? "Total time" : "Total reps"}, weeks {first.week}–{last.week}</Label>
          <Spark vals={vols} />
          <p className="text-xs text-ink">
            W{first.week} {fmtVol(first)} → W{last.week} <b>{fmtVol(last)}</b>
            {change != null && change !== 0 ? <span className={change > 0 ? "text-done" : "text-[#9A5419]"}> · {change > 0 ? "+" : ""}{change}%</span> : null}
            <span className="text-muted"> · {last.sets} set{last.sets === 1 ? "" : "s"}</span>
          </p>
        </div>
      )}
    </div>
  );
}

/** The column beside an exercise on wide screens. */
export function ExerciseAside({ entries, points, unit }: { entries: LastExercise[] | undefined; points: HistPoint[] | undefined; unit: string }) {
  return (
    <aside className="hidden self-start rounded-xl bg-paper p-2.5 lg:block">
      <Label>Last week</Label>
      <div className="mt-1">
        <LastExerciseSets entries={entries} compact />
      </div>
      <Trend points={points} unit={unit} />
    </aside>
  );
}

// ---------------------------------------------------------------- cardio

function CardioDone({ entries, unplanned }: { entries: LastCardio[] | undefined; unplanned: LastWeek["unplannedCardio"] }) {
  if (!entries?.length && !unplanned.length) return <p className="text-xs text-muted">Not in last week&apos;s plan.</p>;
  return (
    <div className="flex flex-col gap-1.5">
      {entries?.map((c, i) => (
        <div key={i}>
          <p className="text-xs text-muted">
            {c.day ? `Day ${c.day} · ` : ""}Plan: {c.plan || c.mode}
          </p>
          {c.done.length ? (
            c.done.map((d, j) => (
              <p key={j} className="text-sm text-ink">
                <span className="text-xs text-muted">{short(d.date)}</span> <b className="font-semibold">{d.text}</b>
              </p>
            ))
          ) : (
            <p className={`text-sm ${AMBER}`}>Not logged</p>
          )}
        </div>
      ))}
      {unplanned.map((u, i) => (
        <p key={`u${i}`} className="text-sm text-ink">
          <span className="text-xs text-muted">{short(u.date)} · outside the plan</span> <b className="font-semibold">{u.text}</b>
        </p>
      ))}
    </div>
  );
}

export function CardioAside(props: { entries: LastCardio[] | undefined; unplanned: LastWeek["unplannedCardio"] }) {
  return (
    <aside className="hidden self-start rounded-xl bg-paper p-2.5 lg:block">
      <Label>Last week</Label>
      <div className="mt-1">
        <CardioDone {...props} />
      </div>
    </aside>
  );
}

/** Chart icon on a cardio row (smaller screens): last week's sessions of this mode. */
export function CardioButton({ mode, entries, unplanned, weekNumber }: { mode: string; entries: LastCardio[] | undefined; unplanned: LastWeek["unplannedCardio"]; weekNumber: number }) {
  const [open, setOpen] = useState(false);
  if (!entries?.length && !unplanned.length) return null;
  return (
    <>
      <button onClick={() => setOpen(true)} className="px-1.5 py-0.5 text-navy lg:hidden" aria-label={`Last week: ${mode || "cardio"}`} title="Last week">
        <ChartIcon />
      </button>
      {open && (
        <Sheet title={mode || "Cardio"} sub={`Last week (Week ${weekNumber})`} onClose={() => setOpen(false)}>
          <CardioDone entries={entries} unplanned={unplanned} />
        </Sheet>
      )}
    </>
  );
}

// ---------------------------------------------------------------- the card

const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
};

function FoodTable({ food, targets, unit }: { food: FoodDay[]; targets: LastWeek["targets"]; unit: string }) {
  const t = targets;
  const kcalOff = (k: number | null) => k != null && t?.calories_min != null && t?.calories_max != null && (k < t.calories_min * 0.9 || k > t.calories_max * 1.1);
  const protLow = (p: number | null) => p != null && t?.protein_g != null && p < t.protein_g * 0.9;
  const a = { calories: avg(food.map((f) => f.calories)), protein: avg(food.map((f) => f.protein)), carbs: avg(food.map((f) => f.carbs)), fat: avg(food.map((f) => f.fat)), fiber: avg(food.map((f) => f.fiber)) };
  const logged = food.filter((f) => f.calories != null).length;
  const range = (lo: number | null | undefined, hi: number | null | undefined) => (lo != null && hi != null && lo !== hi ? `${lo}–${hi}` : lo ?? hi ?? "–");
  const cell = "py-1 text-right tabular-nums";
  return (
    <table className="w-full text-sm">
      <thead className="text-[11px] text-muted">
        <tr>
          <th className="pb-1 text-left font-semibold">Day</th>
          <th className="pb-1 text-right font-semibold">{unit}</th>
          <th className="pb-1 text-right font-semibold">kcal</th>
          <th className="pb-1 text-right font-semibold">P</th>
          <th className="pb-1 text-right font-semibold">C</th>
          <th className="pb-1 text-right font-semibold">F</th>
          <th className="pb-1 text-right font-semibold">Fib</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {food.map((f) => (
          <tr key={f.date}>
            <td className="py-1 text-muted">{short(f.date)}</td>
            <td className={`${cell} text-ink`}>{f.weight ?? "–"}</td>
            <td className={`${cell} ${kcalOff(f.calories) ? `font-semibold ${AMBER}` : "text-ink"}`}>{f.calories ?? "–"}</td>
            <td className={`${cell} ${protLow(f.protein) ? `font-semibold ${AMBER}` : "text-ink"}`}>{f.protein ?? "–"}</td>
            <td className={`${cell} text-ink`}>{f.carbs ?? "–"}</td>
            <td className={`${cell} text-ink`}>{f.fat ?? "–"}</td>
            <td className={`${cell} text-ink`}>{f.fiber ?? "–"}</td>
          </tr>
        ))}
      </tbody>
      <tfoot className="border-t-2 border-line">
        <tr className="font-bold text-ink">
          <td className="py-1">Average</td>
          <td className={cell}>{(() => { const w = food.map((f) => f.weight).filter((x): x is number => x != null); return w.length ? (w.reduce((p, q) => p + q, 0) / w.length).toFixed(1) : "–"; })()}</td>
          <td className={`${cell} ${kcalOff(a.calories) ? AMBER : ""}`}>{a.calories ?? "–"}</td>
          <td className={`${cell} ${protLow(a.protein) ? AMBER : ""}`}>{a.protein ?? "–"}</td>
          <td className={cell}>{a.carbs ?? "–"}</td>
          <td className={cell}>{a.fat ?? "–"}</td>
          <td className={cell}>{a.fiber ?? "–"}</td>
        </tr>
        {t && (
          <tr className="whitespace-nowrap text-xs text-muted">
            <td className="py-0.5">Target</td>
            <td />
            <td className={cell}>{range(t.calories_min, t.calories_max)}</td>
            <td className={cell}>{range(t.protein_g, t.protein_max)}</td>
            <td className={cell}>{range(t.carbs_g, t.carbs_max)}</td>
            <td className={cell}>{range(t.fat_min, t.fat_max)}</td>
            <td className={cell}>{range(t.fiber_g, t.fiber_max)}</td>
          </tr>
        )}
        <tr>
          <td colSpan={7} className="pt-1 text-[11px] text-muted">
            Food logged {logged}/7 days. Average is over logged days.{t ? " Amber: calories more than 10% off target, or protein under 90%." : ""}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}

export function LastWeekCard({ lw }: { lw: LastWeek }) {
  const started = lw.sessions.filter((s) => s.logged > 0 || s.complete).length;
  const cardioDone = lw.cardioList.filter((c) => c.done.length).length;
  const weighIns = lw.food.filter((f) => f.weight != null).length;
  const foodDays = lw.food.filter((f) => f.calories != null).length;
  const chart = lw.weightWeeks.filter((w) => w.avg != null);
  const last = chart[chart.length - 1], prev = chart[chart.length - 2];
  const change = last && prev ? Math.round((last.avg! - prev.avg!) * 10) / 10 : null;

  return (
    <Fold
      desktopOpen
      title={`Last week · Week ${lw.weekNumber}`}
      summary={[`${started}/${lw.sessions.length} sessions`, lw.cardioList.length ? `${cardioDone}/${lw.cardioList.length} cardio` : null, `${weighIns}/7 weigh-ins`, `food ${foodDays}/7 days`].filter(Boolean).join(" · ")}
    >
      <div className="flex flex-col gap-4">
        {/* Sessions at a glance */}
        <div className="flex flex-wrap gap-2">
          {lw.sessions.map((s) => (
            <span key={s.label} className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${s.logged === 0 ? `bg-amber-tint ${AMBER}` : "bg-navy-tint text-ink"}`}>
              {s.label}: {s.logged}/{s.total} sets{s.complete && s.logged < s.total ? " · marked complete" : ""}
            </span>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <Label>Weight, weekly average</Label>
              {last && (
                <p className="text-xs text-muted">
                  W{last.week} <b className="text-ink">{last.avg} {lw.unit}</b>
                  {change != null && <span className={change > 0 ? AMBER : "text-[#2F7D4F]"}> {change > 0 ? "+" : ""}{change} vs W{prev.week}</span>}
                </p>
              )}
            </div>
            {chart.length >= 2 ? (
              <LineChart series={[{ name: "Weight", points: chart.map((w) => ({ x: w.week, y: w.avg })) }]} height={170} showValues fitRefLines={false} />
            ) : (
              <p className="py-6 text-sm text-muted">{chart.length ? "Only one week of weigh-ins so far." : "No weigh-ins in the last weeks."}</p>
            )}
          </div>
          <div className="min-w-0 overflow-x-auto">
            <Label>Weight, calories and macros</Label>
            {lw.food.length ? <FoodTable food={lw.food} targets={lw.targets} unit={lw.unit} /> : <p className="py-6 text-sm text-muted">Last week has no start date, so there are no daily logs to show.</p>}
          </div>
        </div>

        {(lw.cardioList.length > 0 || lw.unplannedCardio.length > 0) && (
          <div>
            <Label>Cardio</Label>
            <ul className="mt-1 grid gap-x-6 gap-y-1.5 text-sm md:grid-cols-2">
              {lw.cardioList.map((c, i) => (
                <li key={i}>
                  <span className="font-semibold text-ink">{c.day ? `Day ${c.day} · ` : ""}{c.mode}</span>{" "}
                  <span className="text-xs text-muted">({c.plan || "no details"})</span>
                  {c.done.length ? (
                    c.done.map((d, j) => <p key={j} className="text-ink">{short(d.date)} · {d.text}</p>)
                  ) : (
                    <p className={AMBER}>Not logged</p>
                  )}
                </li>
              ))}
              {lw.unplannedCardio.map((u, i) => (
                <li key={`u${i}`}>
                  <span className="font-semibold text-ink">{u.mode}</span> <span className="text-xs text-muted">(outside the plan)</span>
                  <p className="text-ink">{short(u.date)} · {u.text}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Fold>
  );
}
