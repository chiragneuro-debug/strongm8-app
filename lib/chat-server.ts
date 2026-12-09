import "server-only";
import { createClient } from "@/lib/supabase/server";
import { MEDIA_COLS, MSG_COLS, type MediaRow, type MessageRow } from "@/lib/chat";

export const COACH_NAME = process.env.NEXT_PUBLIC_COACH_NAME ?? "Chirag";
// Enough to fill a couple of screens; older ones load on "Show earlier messages"
const PAGE = 40;

/** The newest messages of one thread, oldest first, plus the media they show. */
export async function loadThread(clientId: string, focusMediaId?: string) {
  const sb = createClient();
  const { data } = await sb.from("messages").select(MSG_COLS).eq("client_id", clientId).order("created_at", { ascending: false }).limit(PAGE);
  let messages = ((data ?? []) as MessageRow[]).reverse();
  // Opening a video from the review list: make sure its message is loaded.
  if (focusMediaId && !messages.some((m) => m.media_upload_id === focusMediaId)) {
    const { data: target } = await sb.from("messages").select("created_at").eq("client_id", clientId).eq("media_upload_id", focusMediaId).limit(1).maybeSingle();
    if (target) {
      const { data: more } = await sb.from("messages").select(MSG_COLS).eq("client_id", clientId).gte("created_at", target.created_at).order("created_at").limit(1000);
      messages = (more ?? []) as MessageRow[];
    }
  }
  const ids = Array.from(new Set(messages.flatMap((m) => [m.media_upload_id, m.reply_to_media_id]).filter(Boolean) as string[]));
  const { data: media } = ids.length ? await sb.from("media_uploads").select(MEDIA_COLS).in("id", ids) : { data: [] };
  return { messages, media: (media ?? []) as MediaRow[], hasMore: (data ?? []).length === PAGE };
}
