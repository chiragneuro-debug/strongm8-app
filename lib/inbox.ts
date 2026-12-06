import type { SupabaseClient } from "@supabase/supabase-js";

// Unread client messages, leaving out the ones that are just a form video still
// waiting for review: those are already counted under "Form videos to review",
// so counting the message too would show every video twice.
export async function unreadMessages(sb: SupabaseClient) {
  const [{ data: msgs }, { data: vids }] = await Promise.all([
    sb.from("messages").select("client_id, media_upload_id").eq("sender", "client").is("read_at", null),
    sb.from("media_uploads").select("id").eq("kind", "form_video").is("reviewed_at", null),
  ]);
  const toReview = new Set(((vids ?? []) as { id: string }[]).map((v) => v.id));
  const byClient = new Map<string, number>();
  for (const m of (msgs ?? []) as { client_id: string; media_upload_id: string | null }[]) {
    if (m.media_upload_id && toReview.has(m.media_upload_id)) continue;
    byClient.set(m.client_id, (byClient.get(m.client_id) ?? 0) + 1);
  }
  return { total: Array.from(byClient.values()).reduce((a, n) => a + n, 0), byClient };
}
