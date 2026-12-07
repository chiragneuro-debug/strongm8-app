import { phaseWeeks } from "@/lib/phase-week";
import Link from "next/link";
import { Card, Pill } from "@/components/ui";
import { niceDate } from "@/lib/dates";

const WEEK_STATUS: Record<string, { label: string; tone: "navy" | "amber" | "muted" }> = {
  live: { label: "Live", tone: "navy" },
  draft: { label: "Draft", tone: "amber" },
  pending_approval: { label: "Awaiting approval", tone: "amber" },
};

type WeekRow = { id: string; week_number: number; status: string; phase_label: string | null; start_date: string | null; template_week: number | null };

// Program tab: every week, newest first. A table on wide screens, two-line rows on phones.
export default function WeeksList({ clientId, weeks, hasProgram }: { clientId: string; weeks: WeekRow[]; hasProgram: boolean }) {
  const phase = phaseWeeks(weeks);
  return (
    <Card className="overflow-hidden p-0">
      <div className="hidden grid-cols-[6rem_1fr_6rem_7rem_9rem_8rem] gap-3 bg-paper px-4 py-2 text-xs font-semibold uppercase tracking-wider text-muted md:grid">
        <span>Week</span><span>Phase</span><span>Template wk</span><span>Starts</span><span>Status</span><span />
      </div>
      <ul className="divide-y divide-line text-sm">
        {[...weeks].reverse().map((w) => {
          const s = WEEK_STATUS[w.status] ?? WEEK_STATUS.draft;
          return (
            <li key={w.id}>
              <Link
                href={`/coach/clients/${clientId}/weeks/${w.id}`}
                className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3 md:grid-cols-[6rem_1fr_6rem_7rem_9rem_8rem] md:py-2.5"
              >
                <span className="font-semibold text-ink">
                  Week {w.week_number}
                  <span className="font-normal text-muted md:hidden"> · {phase.get(w.id)?.title ?? "–"}</span>
                </span>
                <span className="hidden text-ink md:block">{phase.get(w.id)?.title ?? "–"}</span>
                <span className="hidden text-muted md:block">{w.template_week ? `${w.template_week} of 4` : "–"}</span>
                <span className="hidden text-muted md:block">{niceDate(w.start_date)}</span>
                <span className="justify-self-end md:justify-self-start"><Pill tone={s.tone}>{s.label}</Pill></span>
                <span className="text-xs text-muted md:hidden">
                  {w.template_week ? `Template week ${w.template_week} of 4 · ` : ""}
                  {w.start_date ? `Starts ${niceDate(w.start_date)}` : "No start date"}
                </span>
                <span className="justify-self-end font-medium text-navy md:text-right">
                  {w.status === "live" ? "View / edit" : "Edit & approve"} →
                </span>
              </Link>
            </li>
          );
        })}
        {weeks.length === 0 && (
          <li className="px-4 py-4 text-muted">
            {hasProgram ? "No weeks yet." : "No program yet."} Start a block from a template above.
          </li>
        )}
      </ul>
    </Card>
  );
}
