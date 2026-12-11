"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LineChart } from "@/components/charts";
import type { HistPoint } from "@/lib/exercise-history";
import type { LastExercise } from "@/lib/last-week";
import { LastExerciseSets } from "@/components/coach/last-week";

/** "History" button on an exercise in the week editor, opening a swipeable sheet of its last 4 weeks. */
export default function ExerciseHistory({ name, points: every, weeks, unit, last, lastWeekNumber }: { name: string; points: HistPoint[]; weeks: number[]; unit: string; last?: LastExercise[]; lastWeekNumber?: number }) {
  // The charts leave out a week on another machine; the list below them still has it
  const points = every.filter((p) => !p.other);
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const strip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", esc);
      document.body.style.overflow = "";
    };
  }, [open]);

  // The newest week decides: imported weeks stored timed holds as reps
  const kind = points[points.length - 1]?.volumeKind ?? "load";
  const weighted = points.some((p) => p.topWeight != null);
  const pages = [
    ...(weighted
      ? [{ title: "Estimated 1RM", note: `Best set of 12 reps or fewer, ${unit} (Epley)`, data: points.map((p) => ({ x: p.week, y: p.e1rm })) }]
      : []),
    {
      title: kind === "load" ? "Volume" : kind === "seconds" ? "Total time" : "Total reps",
      note: kind === "load" ? `Reps × weight over all sets, ${unit}` : kind === "seconds" ? "Seconds over all sets" : "Reps over all sets (no weight logged)",
      data: points.map((p) => ({ x: p.week, y: p.volume })),
    },
    {
      title: "Top set",
      note: weighted ? `Heaviest set each week, ${unit}` : kind === "seconds" ? "Longest hold" : "Most reps in a set",
      data: points.map((p) => ({ x: p.week, y: weighted ? p.topWeight : Number((p.top ?? "0").split(" ")[0]), label: p.top ?? undefined })),
    },
  ];

  const go = (i: number) => {
    const el = strip.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  };

  return (
    <>
      <button onClick={() => { setPage(0); setOpen(true); }} className="px-1.5 py-1 text-navy md:px-2" aria-label={`History of ${name}`} title="Last 4 weeks">
        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3 16h14M5 13l3.5-4 3 2.5L16 6" />
        </svg>
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 md:items-center" onClick={() => setOpen(false)}>
          <div role="dialog" aria-label={`${name}: last 4 weeks`} className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-4 pb-6 md:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-ink">{name}</p>
                <p className="text-xs text-muted">
                  {every.length ? `Weeks ${every[0].week}–${every[every.length - 1].week} · swipe for more` : "No earlier weeks logged"}
                </p>
              </div>
              <button onClick={() => setOpen(false)} className="text-sm text-muted" aria-label="Close">✕</button>
            </div>

            {last && (
              <div className="mb-3 rounded-xl bg-paper p-3">
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">Last week{lastWeekNumber ? ` (Week ${lastWeekNumber})` : ""}</p>
                <LastExerciseSets entries={last} />
              </div>
            )}

            {every.length > 0 && (<>
            <div
              ref={strip}
              onScroll={(e) => setPage(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
              className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto"
            >
              {pages.map((p) => (
                <section key={p.title} className="w-full shrink-0 snap-center px-1">
                  <p className="text-sm font-semibold text-ink">{p.title}</p>
                  <p className="mb-1 text-xs text-muted">{p.note}</p>
                  {p.data.filter((d) => d.y != null).length ? (
                    <LineChart series={[{ name: p.title, points: p.data }]} height={170} showValues fitRefLines={false} />
                  ) : (
                    <p className="py-10 text-center text-sm text-muted">Nothing logged for this yet.</p>
                  )}
                </section>
              ))}
            </div>

            <div className="mt-2 flex items-center justify-center gap-2">
              {pages.map((p, i) => (
                <button key={p.title} onClick={() => go(i)} aria-label={p.title} className={`h-2 rounded-full transition-all ${i === page ? "w-5 bg-navy" : "w-2 bg-line"}`} />
              ))}
            </div>

            <ul className="mt-3 divide-y divide-line rounded-xl bg-paper text-sm">
              {every.map((p) => (
                <li key={p.week} className="flex justify-between gap-3 px-3 py-1.5">
                  <span className="text-muted">Week {p.week}</span>
                  <span className="text-right text-ink">
                    {p.top ?? "–"} · {p.sets} set{p.sets === 1 ? "" : "s"}
                    {p.e1rm != null ? ` · e1RM ${p.e1rm}` : ""}
                    {p.other && <span className="block text-xs text-muted">{p.other}: not in the charts</span>}
                  </span>
                </li>
              ))}
            </ul>
            </>)}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
