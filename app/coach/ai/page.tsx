import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui";
import AiChat from "@/components/coach/ai-chat";
import { niceDate } from "@/lib/dates";
import type { DisplayEntry } from "@/lib/ai/coach-chat";
import { aiSpend } from "@/lib/ai/spend";
import { AiSpendCard } from "@/components/coach/ai-spend";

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

