import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Card, PageHeader, Pill, SectionTitle } from "@/components/ui";
import PushSetup from "@/components/push-setup";

export const dynamic = "force-dynamic";

type Thread = {
  client_id: string;
  name: string;
  status: string;
  last_body: string | null;
  last_sender: "client" | "coach";
  last_has_media: boolean;
  last_at: string;
  unread: number;
  videos_to_review: number;
};

function when(iso: string) {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days < 1 && d.toDateString() === new Date().toDateString()) return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  if (days < 7) return d.toLocaleDateString("en-IN", { weekday: "short", timeZone: "Asia/Kolkata" });
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

export default async function InboxPage() {
  await requireCoach();
  const sb = createClient();
  const [{ data: threads }, { data: videos }, { data: clients }] = await Promise.all([
    sb.from("coach_threads").select("*").order("last_at", { ascending: false }),
    sb
      .from("media_uploads")
      .select("id, client_id, caption, created_at, duration_seconds, clients ( name )")
      .eq("kind", "form_video")
      .is("reviewed_at", null)
      .order("created_at")
      .limit(50),
    sb.from("clients").select("id, name").in("status", ["onboarded", "pre_assessment", "in_assessment", "post_assessment", "active", "paused"]).order("name"),
  ]);
  const list = (threads ?? []) as Thread[];
  const withThread = new Set(list.map((t) => t.client_id));
  const noThread = (clients ?? []).filter((c) => !withThread.has(c.id));
  type V = { id: string; client_id: string; caption: string | null; created_at: string; duration_seconds: number | null; clients: { name: string } | null };

  return (
    <>
      <PageHeader title="Inbox" />
      <div className="flex flex-col gap-4">
        <Card>
          <SectionTitle>Notifications on this device</SectionTitle>
          <PushSetup />
        </Card>


        <Card>
          <SectionTitle aside={<Pill tone={videos?.length ? "amber" : "muted"}>{videos?.length ?? 0}</Pill>}>Form videos to review</SectionTitle>
          {videos?.length ? (
            <ul className="divide-y divide-line">
              {(videos as unknown as V[]).map((v) => (
                <li key={v.id}>
                  <Link href={`/coach/inbox/${v.client_id}?video=${v.id}`} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink">{v.clients?.name}</p>
                      <p className="truncate text-sm text-muted">
                        {v.caption ?? "Form video"}
                        {v.duration_seconds ? ` · ${Math.round(v.duration_seconds)}s` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-muted">{when(v.created_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">All caught up.</p>
          )}
        </Card>

        <Card>
          <SectionTitle>Conversations</SectionTitle>
          {list.length ? (
            <ul className="divide-y divide-line">
              {list.map((t) => (
                <li key={t.client_id}>
                  <Link href={`/coach/inbox/${t.client_id}`} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className={`text-ink ${t.unread ? "font-bold" : "font-semibold"}`}>{t.name}</p>
                      <p className={`truncate text-sm ${t.unread ? "text-ink" : "text-muted"}`}>
                        {t.last_sender === "coach" ? "You: " : ""}
                        {t.last_body ?? (t.last_has_media ? "Photo or video" : "")}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="text-xs text-muted">{when(t.last_at)}</span>
                      {t.unread > 0 && <Pill tone="amber">{t.unread}</Pill>}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No messages yet.</p>
          )}
        </Card>

        {noThread.length > 0 && (
          <Card>
            <SectionTitle>Start a conversation</SectionTitle>
            <ul className="flex flex-wrap gap-2">
              {noThread.map((c) => (
                <li key={c.id}>
                  <Link href={`/coach/inbox/${c.id}`} className="inline-block rounded-full border border-line px-3 py-1 text-sm text-navy">
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
