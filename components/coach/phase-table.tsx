import Link from "next/link";
import { Card, SectionTitle } from "@/components/ui";
import { ZOOMS, ZOOM_LABEL, phaseTable, type Period, type Stat, type Zoom } from "@/lib/phase-table";
import type { ProgressData } from "@/lib/progress-calc";

const day = (d: string | null) => (d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");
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

function PeriodBlock({ p, unit, open }: { p: Period; unit: string; open: boolean }) {
  const w = p.weight;
  const dw = w && w.firstWeek !== w.lastWeek ? Math.round((w.last - w.first) * 10) / 10 : null;
  return (
    <details open={open} className="group rounded-xl border border-line">
      <summary className="flex cursor-pointer list-none flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
        <span className="font-semibold text-ink">{p.title}</span>
        <span className="text-muted">
          {p.title.startsWith("Week") ? "" : p.from === p.to ? `Week ${p.from} · ` : `Weeks ${p.from}–${p.to} · `}
          {day(p.startDate)} to {day(p.endDate)}
          {p.shortOf ? ` · ${p.weeks} of ${p.shortOf} weeks so far` : ""}
        </span>
        <span className="ml-auto flex flex-wrap items-baseline gap-x-3 text-ink">
          {p.nutrition.length > 0 && <span>{p.nutrition.join(" → ")}</span>}
          {w && (
            <span className="whitespace-nowrap">
              {dw == null ? `${w.first} ${unit}` : `${w.first} → ${w.last} ${unit}`}
              {dw != null && <span className="ml-1.5 text-xs text-muted">{dw > 0 ? "+" : ""}{dw}</span>}
            </span>
          )}
        </span>
      </summary>
      {p.rows.length === 0 ? (
        <p className="border-t border-line px-3 py-2.5 text-sm text-muted">No sets logged.</p>
      ) : (
        <div className="overflow-x-auto border-t border-line">
          <table className="w-full min-w-[36rem] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="px-3 py-2 font-medium">{p.grouped ? "Movement" : "Exercise"}</th>
                <th className="px-3 py-2 font-medium">Est. 1RM ({unit})</th>
                <th className="px-3 py-2 font-medium">Volume</th>
                <th className="px-3 py-2 font-medium">Best set</th>
                <th className="px-3 py-2 text-right font-medium">Weeks</th>
              </tr>
            </thead>
            <tbody>
              {p.rows.map((r) => (
                <tr key={r.name} className="border-t border-line align-top">
                  <td className="px-3 py-2 text-ink">
                    {r.name}
                    {p.grouped && r.exercises != null && <span className="ml-1.5 text-xs text-muted">{r.exercises} exercise{r.exercises === 1 ? "" : "s"}</span>}
                  </td>
                  <td className="px-3 py-2">
                    <Pair first={r.first} last={r.last} pick={(s) => s.e1rm} show={(s) => String(s.e1rm)} />
                    {p.grouped && (r.last ?? r.first).e1rmFrom && <div className="text-xs text-muted">{r.last && r.first.e1rmFrom !== r.last.e1rmFrom ? `${r.first.e1rmFrom} → ${r.last.e1rmFrom}` : (r.last ?? r.first).e1rmFrom}</div>}
                  </td>
                  <td className="px-3 py-2"><Pair first={r.first} last={r.last} pick={(s) => s.volume} show={(s) => num(s.volume)} /></td>
                  <td className="px-3 py-2">{r.last ? <>{r.first.best} <span className="text-muted">→</span> {r.last.best}</> : r.first.best}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right text-muted">
                    {r.last ? `${r.first.week} → ${r.last.week}` : r.first.week}
                    {p.weeks > 2 && <span className="ml-1 text-xs">({r.weeksLogged})</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}

/** Coach-only: each period's nutrition phase, weight change and every exercise's first logged week against its last. */
export default function PhaseTable({ data, zoom, href }: { data: ProgressData; zoom: Zoom; href: (z: Zoom) => string }) {
  const periods = phaseTable(data, zoom, new Date().toISOString().slice(0, 10)).reverse();
  if (!periods.length) return null;
  const i = ZOOMS.indexOf(zoom);
  const step = (to: number, label: string, sign: string) =>
    to >= 0 && to < ZOOMS.length ? (
      <Link href={href(ZOOMS[to])} scroll={false} aria-label={label} className="flex h-7 w-7 items-center justify-center rounded-full border border-line text-base text-navy">{sign}</Link>
    ) : (
      <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-full border border-line text-base text-line">{sign}</span>
    );
  return (
    <Card>
      <div id="phases" className="scroll-mt-24" />
      <SectionTitle
        aside={
          <span className="flex items-center gap-2 text-sm text-ink">
            {step(i - 1, "Zoom in: shorter periods", "+")}
            <span className="min-w-[6.5rem] text-center">{ZOOM_LABEL[zoom]}</span>
            {step(i + 1, "Zoom out: longer periods", "−")}
          </span>
        }
      >
        Phase table (only you see this)
      </SectionTitle>
      <p className="mb-3 text-xs text-muted">
        First logged week against the last in each period, newest period first. {periods[0].grouped ? "Grouped by movement: volume is everything logged for that movement in the week, and the 1RM is its strongest lift." : "Volume is reps × weight for the week."}
      </p>
      <div className="flex flex-col gap-2">
        {periods.map((p, n) => <PeriodBlock key={`${p.from}-${p.to}`} p={p} unit={data.unit} open={n === 0} />)}
      </div>
    </Card>
  );
}
