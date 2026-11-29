import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadThread } from "@/lib/chat-server";
import { PageHeader } from "@/components/ui";
import ChatThread from "@/components/chat/thread";

export const dynamic = "force-dynamic";

export default async function CoachThreadPage({ params, searchParams }: { params: { clientId: string }; searchParams: { video?: string } }) {
  await requireCoach();
  const sb = createClient();
  const { data: client } = await sb.from("clients").select("id, name, current_week, phase").eq("id", params.clientId).maybeSingle();
  if (!client) notFound();
  const { messages, media, hasMore } = await loadThread(client.id, searchParams.video);
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/coach/inbox" className="text-sm font-medium text-navy">
        ← Inbox
      </Link>
      <PageHeader
        title={client.name}
        eyebrow={[client.current_week ? `Week ${client.current_week}` : null, client.phase].filter(Boolean).join(" · ") || undefined}
        aside={
          <Link href={`/coach/clients/${client.id}`} className="text-sm font-medium text-navy">
            Client page →
          </Link>
        }
      />
      <ChatThread
        clientId={client.id}
        me="coach"
        otherName={client.name.split(/\s+/)[0]}
        initialMessages={messages}
        initialMedia={media}
        hasMore={hasMore}
        focusMediaId={searchParams.video}
      />
    </div>
  );
}
