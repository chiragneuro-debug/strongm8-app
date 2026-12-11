"use client";

import { Fragment, useState } from "react";
import type { Row, Stat } from "@/lib/phase-table";

const pct = (a: number, b: number) => (a > 0 ? Math.round(((b - a) / a) * 100) : null);
const num = (n: number) => n.toLocaleString("en-GB");

function Change({ a, b }: { a: number | null; b: number | null }) {
  if (a == null || b == null) return null;
  const p = pct(a, b);
  if (p == null) return null;
  return <span className={`ml-1.5 whitespace-nowrap text-xs ${p > 0 ? "text-[#2F6B3A]" : p < 0 ? "text-[#9A5419]" : "text-muted"}`}>{p > 0 ? "+" : ""}{p}%</span>;
}

/** "first → last" with the change; a single value when only one week was logged. */
function Pair({ first, last, pick, show }: { first: Stat; last: Stat | null; pick: (s: Stat) => number | null; show: (s: Stat) => string }) {
  const a = pick(first);
  const b = last ? pick(last) : null;
  if (a == null && b == null) return <span className="text-muted">–</span>;
  if (!last) return <span>{show(first)}</span>;
  return (
    <span>
      {a == null ? "–" : show(first)} <span className="text-muted">→</span> {b == null ? "–" : show(last)}
      <Change a={a} b={b} />
    </span>
  );
}

function Cells({ r, grouped, weeks }: { r: Row; grouped: boolean; weeks: number }) {
  return (
    <>
      <td className="px-3 py-2">
        <Pair first={r.first} last={r.last} pick={(s) => s.e1rm} show={(s) => String(s.e1rm)} />
        {grouped && (r.last ?? r.first).e1rmFrom && <div className="text-xs text-muted">{r.last && r.first.e1rmFrom !== r.last.e1rmFrom ? `${r.first.e1rmFrom} → ${r.last.e1rmFrom}` : (r.last ?? r.first).e1rmFrom}</div>}
      </td>
      <td className="px-3 py-2"><Pair first={r.first} last={r.last} pick={(s) => s.volume} show={(s) => num(s.volume)} /></td>
      <td className="px-3 py-2">{r.last ? <>{r.first.best} <span className="text-muted">→</span> {r.last.best}</> : r.first.best}</td>
      <td className="whitespace-nowrap px-3 py-2 text-right text-muted">
        {r.last ? `${r.first.week} → ${r.last.week}` : r.first.week}
        {weeks > 2 && <span className="ml-1 text-xs">({r.weeksLogged})</span>}
      </td>
    </>
  );
}

/** Under the name when the exercise was logged on more than one machine in the period. */
const Machine = ({ r }: { r: Row }) => (r.machine ? <span className="block text-xs text-muted">{r.machine}</span> : null);

/** The table body. On the long zooms a movement row opens to show its exercises. */
export default function PhaseRows({ rows, grouped, weeks }: { rows: Row[]; grouped: boolean; weeks: number }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <tbody>
      {rows.map((r, ri) => {
        const parts = grouped ? r.parts ?? [] : [];
        const shown = !!open[r.name];
        return (
          <Fragment key={`${r.name}|${r.machine ?? ""}|${ri}`}>
            <tr className="border-t border-line align-top">
              <td className="px-3 py-2 text-ink">
                {parts.length > 0 ? (
                  <button type="button" aria-expanded={shown} onClick={() => setOpen({ ...open, [r.name]: !shown })} className="text-left">
                    <span className="mr-1 inline-block w-3 text-navy">{shown ? "▾" : "▸"}</span>
                    {r.name}
                    <span className="ml-1.5 text-xs text-muted">{parts.length} exercise{parts.length === 1 ? "" : "s"}</span>
                  </button>
                ) : (
                  <>
                    {r.name}
                    <Machine r={r} />
                  </>
                )}
              </td>
              <Cells r={r} grouped={grouped} weeks={weeks} />
            </tr>
            {shown &&
              parts.map((x, xi) => (
                <tr key={`${r.name}/${x.name}/${x.machine ?? ""}/${xi}`} className="bg-paper align-top text-[13px]">
                  <td className="py-1.5 pl-8 pr-3 text-ink">
                    {x.name}
                    <Machine r={x} />
                  </td>
                  <Cells r={x} grouped={false} weeks={weeks} />
                </tr>
              ))}
          </Fragment>
        );
      })}
    </tbody>
  );
}
