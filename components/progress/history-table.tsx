"use client";

import { useLayoutEffect, useRef } from "react";
import type { HCell, HRow } from "@/lib/history";

// Exercises down the side (pinned), weeks across, oldest to newest. Opens
// scrolled to the newest weeks; swipe right for older ones. Each week column
// is half the space beside the names, so this week and last week fill the
// screen exactly on any phone.
export default function HistoryTable({ weeks, rows }: { weeks: { number: number; current: boolean }[]; rows: HRow[] }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (box.current) box.current.scrollLeft = box.current.scrollWidth;
  }, []);
  return (
    <div ref={box} className="mt-2 overflow-x-auto overscroll-x-contain [container-type:inline-size]">
      <table className="w-max min-w-full border-separate border-spacing-0 text-[13px] leading-snug">
        <thead>
          <tr>
            <th className="sticky left-0 z-10 w-24 min-w-24 max-w-24 border-b border-line bg-white pl-4 pr-2 py-1.5 text-left text-xs font-semibold text-muted">Exercise</th>
            {weeks.map((w) => (
              <th key={w.number} className={`w-[calc((100cqw-6rem)/2)] min-w-[calc((100cqw-6rem)/2)] max-w-[calc((100cqw-6rem)/2)] border-b border-line px-2 py-1.5 text-left text-xs font-semibold ${w.current ? "text-navy" : "text-muted"}`}>
                Week {w.number}
                {w.current && <span className="block text-[10px] font-medium uppercase tracking-wide">This week</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="align-top">
              <th scope="row" className="sticky left-0 z-10 w-24 min-w-24 max-w-24 border-b border-line bg-white pl-4 pr-2 py-2 text-left font-medium text-ink [overflow-wrap:anywhere]">
                {r.name}
              </th>
              {r.cells.map((c, i) => (
                <td key={i} className={`w-[calc((100cqw-6rem)/2)] min-w-[calc((100cqw-6rem)/2)] max-w-[calc((100cqw-6rem)/2)] border-b border-line px-2 py-2 ${weeks[i].current ? "bg-navy-tint/40" : ""}`}>
                  <Cell c={c} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cell({ c }: { c: HCell }) {
  if (!c) return <span className="text-xs text-muted/60">Not planned</span>;
  return (
    <>
      {c.plan && <p className="line-clamp-2 text-[11px] text-muted" title={c.plan}>{c.plan}</p>}
      {c.sets.length ? (
        <ul className="mt-0.5 tabular-nums text-ink">
          {c.sets.map((s, i) => (
            <li key={i} className="whitespace-nowrap">
              {s}
              {c.up === i && <span className="ml-1 text-[10px] font-bold text-done" aria-label="heavier than the week before">▲</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-0.5 text-muted">—</p>
      )}
    </>
  );
}

// "Past weeks of this session" on the Plan page links to #session-N. The
// browser looks for it while the loading screen shows, so look again here.
export function ScrollToHash() {
  useLayoutEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, []);
  return null;
}
