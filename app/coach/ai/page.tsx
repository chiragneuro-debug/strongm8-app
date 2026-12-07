import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui";
import AiChat from "@/components/coach/ai-chat";
import { niceDate } from "@/lib/dates";
import type { DisplayEntry } from "@/lib/ai/coach-chat";
import { aiSpend, type Spend } from "@/lib/ai/spend";

export const dynamic = "force-dynamic";

const CAP = Number(process.env.COACH_AI_MONTHLY_USD ?? 50) || 50;

/** Ask AI: chat with the app's AI about any client. */
export default async function AskAiPage({ searchParams }: { searchParams: { chat?: string; client?: string; new?: string } }) {
  const sb = createClient();
  const [{ data: chats }, spend, current, focus] = await Promise.all([
    sb.from("coach_ai_chats").select("id, title, updated_at, client_id").order("updated_at", { ascending: false }).limit(20),
    aiSpend(sb),
    searchParams.chat ? sb.from("coach_ai_chats").select("id, display, client_id").eq("id", searchParams.chat).maybeSingle() : Promise.resolve({ data: null }),
    searchParams.client ? sb.from("clients").select("id, name").eq("id", searchParams.client).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const chat = current.data as { id: string; display: DisplayEntry[]; client_id: string | null } | null;
  const client = focus.data as { id: string; name: string } | null;
  const list = (chats ?? []) as { id: string; title: string; updated_at: string }[];

  return (
    <>
      <PageHeader
        title="Ask AI"
        eyebrow={`AI this month: $${spend.total.toFixed(2)} · Ask AI $${spend.askAi.toFixed(2)} of $${CAP}`}
        aside={
          chat || client ? (
            <Link href="/coach/ai?new=1" className="rounded-lg border-2 border-navy px-3 py-1.5 text-sm font-medium text-navy">
              New chat
            </Link>
          ) : undefined
        }
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="min-w-0">
          <AiChat
            key={chat?.id ?? client?.id ?? "new"}
            chatId={chat?.id ?? null}
            clientId={client?.id ?? chat?.client_id ?? null}
            clientName={client?.name ?? null}
            initial={chat?.display ?? []}
          />
        </div>
        <div className="flex flex-col gap-4 lg:self-start">
        <AiSpendCard spend={spend} cap={CAP} />
        {list.length > 0 && (
          <details className="rounded-2xl border border-line bg-white p-3 text-sm lg:self-start" open={!chat && !client}>
            <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-muted">Earlier chats</summary>
            <ul className="mt-2 flex flex-col gap-1">
              {list.map((c) => (
                <li key={c.id}>
                  <Link href={`/coach/ai?chat=${c.id}`} className={`block rounded-lg px-2 py-1.5 ${c.id === chat?.id ? "bg-navy-tint text-navy" : "text-ink"}`}>
                    <span className="line-clamp-1">{c.title}</span>
                    <span className="text-xs text-muted">{niceDate(c.updated_at.slice(0, 10))}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        )}
        </div>
      </div>
    </>
  );
}

const usd = (n: number) => `$${n.toFixed(2)}`;

/** Everything the AI cost this month, by feature. */
function AiSpendCard({ spend, cap }: { spend: Spend; cap: number }) {
  const rows: [string, number, string?][] = [
    ["Ask AI chats", spend.askAi, `limit $${cap}`],
    ...spend.drafts.map((d) => [d.label, d.usd, `${d.runs} run${d.runs === 1 ? "" : "s"}`] as [string, number, string]),
    ...(spend.files > 0 ? [["Reading photos and PDFs", spend.files] as [string, number]] : []),
  ];
  return (
    <details className="rounded-2xl border border-line bg-white p-3 text-sm">
      <summary className="flex cursor-pointer list-none items-baseline justify-between gap-2 [&::-webkit-details-marker]:hidden">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted">AI spending</span>
        <span className="font-semibold text-ink">{usd(spend.total)} <span className="text-xs font-normal text-muted">this month</span></span>
      </summary>
      <ul className="mt-2 flex flex-col gap-1.5">
        {rows.map(([label, n, sub]) => (
          <li key={label} className="flex items-baseline justify-between gap-2">
            <span className="text-ink">{label}{sub && <span className="ml-1 text-xs text-muted">· {sub}</span>}</span>
            <span className="tabular-nums text-ink">{usd(n)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 border-t border-line pt-2 text-xs text-muted">
        Last month: {usd(spend.lastMonth)}. Worked out from the app&apos;s own records, so it can differ a little from Anthropic&apos;s bill (console.anthropic.com). Queued drafts count at half price.
      </p>
    </details>
  );
}
