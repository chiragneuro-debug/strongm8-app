import { Card, SectionTitle } from "@/components/ui";
import type { TimelineKind, TimelineMonth } from "@/lib/timeline";

const DOT: Record<TimelineKind, string> = {
  milestone: "bg-amber",
  scan: "bg-navy",
  bloods: "bg-navy",
  retest: "bg-navy",
  phase: "bg-line",
  event: "bg-[#9A5419]",
};
const TAG: Record<TimelineKind, string> = { milestone: "Milestone", scan: "Scan", bloods: "Bloods", retest: "Tests", phase: "Phase", event: "Life" };

const monthName = (m: string) => new Date(m + "-15T12:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric" });
const dayOf = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** Everything that happened, newest month first. Older months fold away. */
export default function Timeline({ months, unit, coach = false, note }: { months: TimelineMonth[]; unit: string; coach?: boolean; note?: string }) {
  if (!months.length) return null;
  const OPEN = 4;
  const month = (m: TimelineMonth) => (
    <li key={m.month}>
      <div className="flex items-baseline justify-between gap-3 border-b border-line pb-1">
        <p className="text-sm font-semibold text-ink">{monthName(m.month)}</p>
        {m.weight != null && (
          <p className="whitespace-nowrap text-sm text-ink">
            {m.weight} {unit}
            {m.weightChange != null && m.weightChange !== 0 && <span className="ml-1.5 text-xs text-muted">{m.weightChange > 0 ? "+" : ""}{m.weightChange}</span>}
          </p>
        )}
      </div>
      {m.items.length > 0 && (
        <ul className="mt-2 flex flex-col gap-2">
          {m.items.map((i, n) => (
            <li key={n} className="flex gap-2.5 text-sm">
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[i.kind]}`} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className={i.kind === "milestone" ? "font-semibold text-ink" : "text-ink"}>{i.title}</span>
                <span className="block text-xs text-muted">
                  {dayOf(i.date)} · {TAG[i.kind]}
                  {i.detail ? ` · ${i.detail}` : ""}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
  return (
    <Card>
      <SectionTitle aside={<span className="text-xs text-muted">monthly average weight on the right</span>}>Timeline</SectionTitle>
      {note && <p className="-mt-1 mb-3 text-sm text-ink">{note}</p>}
      <ol className="flex flex-col gap-4">{months.slice(0, OPEN).map(month)}</ol>
      {months.length > OPEN && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-medium text-navy">Earlier ({months.length - OPEN} more month{months.length - OPEN === 1 ? "" : "s"})</summary>
          <ol className="mt-4 flex flex-col gap-4">{months.slice(OPEN).map(month)}</ol>
        </details>
      )}
      {coach && <p className="mt-3 text-xs text-muted">Life events show for you only. Everything else here is on the client&apos;s profile too.</p>}
    </Card>
  );
}
