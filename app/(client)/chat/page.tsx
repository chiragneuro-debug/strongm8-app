import { requireClient } from "@/lib/auth";
import { COACH_NAME, loadThread } from "@/lib/chat-server";
import { PageHeader } from "@/components/ui";
import ChatThread from "@/components/chat/thread";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const { client } = await requireClient();
  const { messages, media, hasMore } = await loadThread(client.id);
  return (
    <>
      <PageHeader title={COACH_NAME} eyebrow="Your coach" />
      <ChatThread clientId={client.id} me="client" otherName={COACH_NAME} initialMessages={messages} initialMedia={media} hasMore={hasMore} />
    </>
  );
}
