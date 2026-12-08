import { DailyBars, COLORS } from "@/components/charts";
import type { DaySpend, Spend } from "@/lib/ai/spend";

const usd = (n: number) => `$${n.toFixed(2)}`;

/** Everything the AI cost this month, by feature (Ask AI page and Finances). */
export function AiSpendRows({ spend, cap }: { spend: Spend; cap?: number }) {
  const rows: [string, number, string?][] = [
    ["Ask AI chats", spend.askAi, cap ? `limit $${cap}` : undefined],
    ...spend.drafts.map((d) => [d.label, d.usd, `${d.runs} run${d.runs === 1 ? "" : "s"}`] as [string, number, string]),
    ...(spend.callActions > 0 ? [["Action items from call notes", spend.callActions] as [string, number]] : []),
    ...(spend.files > 0 ? [["Reading photos and PDFs", spend.files] as [string, number]] : []),
  ];
  return (
    <ul className="flex flex-col gap-1.5">
      {rows.map(([label, n, sub]) => (
        <li key={label} className="flex items-baseline justify-between gap-2">
          <span className="text-ink">
            {label}
            {sub && <span className="ml-1 text-xs text-muted">· {sub}</span>}
          </span>
          <span className="tabular-nums text-ink">{usd(n)}</span>
        </li>
      ))}
    </ul>
  );
}

export const AI_SPEND_NOTE =
  "Worked out from the app's own records, so it can differ a little from Anthropic's bill (console.anthropic.com). Queued drafts count at half price.";

/** Collapsible summary for the Ask AI page. */
export function AiSpendCard({ spend, cap }: { spend: Spend; cap: number }) {
  return (
    <details className="rounded-2xl border border-line bg-white p-3 text-sm">
      <summary className="flex cursor-pointer list-none items-baseline justify-between gap-2 [&::-webkit-details-marker]:hidden">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted">AI spending</span>
        <span className="font-semibold text-ink">
          {usd(spend.total)} <span className="text-xs font-normal text-muted">this month</span>
        </span>
      </summary>
      <div className="mt-2">
        <AiSpendRows spend={spend} cap={cap} />
      </div>
      <p className="mt-2 border-t border-line pt-2 text-xs text-muted">
        Last month: {usd(spend.lastMonth)}. {AI_SPEND_NOTE}
      </p>
    </details>
  );
}

/** Last 30 days, one bar per day. */
export function AiDailyChart({ days }: { days: DaySpend[] }) {
  return (
    <DailyBars
      days={days.map((d) => ({ date: d.date, values: [d.askAi, d.drafts, d.other] }))}
      parts={[
        { name: "Ask AI", color: COLORS.NAVY },
        { name: "Drafts and call prep", color: COLORS.LIGHT },
        { name: "Other", color: COLORS.AMBER },
      ]}
      format={(n) => (n >= 10 ? `$${Math.round(n)}` : `$${n.toFixed(2)}`)}
    />
  );
}
