import Link from "next/link";
import { Card, SectionTitle } from "@/components/ui";
import { ZOOMS, ZOOM_LABEL, phaseTable, type Period, type Zoom } from "@/lib/phase-table";
import PhaseRows from "@/components/coach/phase-rows";
import { MACHINE_FROM, isBodyLabel } from "@/lib/logged-weight";
import type { ProgressData } from "@/lib/progress-calc";

const day = (d: string | null) => (d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");

/** One period's exercises: first logged week against the last. */
export function PeriodRows({ p, unit }: { p: Period; unit: string }) {
  const labels = p.rows.flatMap((r) => [r.machine, ...(r.parts ?? []).map((x) => x.machine)]).filter(Boolean) as string[];
  const machines = labels.some((x) => !isBodyLabel(x));
  const body = labels.some(isBodyLabel);
  return (
    <>
    <div className="overflow-x-auto">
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
        <PhaseRows rows={p.rows} grouped={p.grouped} weeks={p.weeks} />
      </table>
    </div>
    {machines && (
      <p className="border-t border-line px-3 py-2 text-xs text-muted">
        An exercise whose usual weight is {MACHINE_FROM} times apart or more between sessions is taken as logged on different machines. Each machine has its own row and is compared only with itself.
      </p>
    )}
    {body && (
      <p className="border-t border-line px-3 py-2 text-xs text-muted">
        Pull-ups and chin-ups count the client&apos;s body weight that week: plus the weight added, less the support of an assisted machine. Est. 1RM and volume are of that whole load. The best set shows what was added or taken off (BW + 5 {unit}, BW − 35 {unit}).
      </p>
    )}
    </>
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
        <div className="border-t border-line">
          <PeriodRows p={p} unit={unit} />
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
        First logged week against the last in each period, newest period first. {periods[0].grouped ? "Grouped by movement: volume is everything logged for that movement in the week, and the 1RM is its strongest lift. Tap a movement to see its exercises." : "Volume is reps × weight for the week."}
      </p>
      <div className="flex flex-col gap-2">
        {periods.map((p, n) => <PeriodBlock key={`${p.from}-${p.to}`} p={p} unit={data.unit} open={n === 0} />)}
      </div>
    </Card>
  );
}
