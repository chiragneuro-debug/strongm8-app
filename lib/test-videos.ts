import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { TESTS } from "@/lib/tests-catalog";
import type { TestVideos } from "@/components/coach/assessment-results-editor";

/**
 * The photos and videos a client sent with their fitness tests (onboarding),
 * by test name, with links good for an hour. Captions are "Assessment: <test>".
 */
export async function testVideos(sb: ReturnType<typeof createClient>, clientId: string): Promise<TestVideos> {
  const { data } = await sb.from("media_uploads").select("storage_path, mime_type, caption, created_at").eq("client_id", clientId).eq("kind", "assessment").like("caption", "Assessment: %").order("created_at");
  // Food logs, workout logs and lab reports share the kind: keep the fitness tests only
  const names = new Set(TESTS.map((t) => t.name));
  const files = ((data ?? []) as { storage_path: string; mime_type: string | null; caption: string; created_at: string }[]).filter((f) => names.has(f.caption.replace(/^Assessment: /, "")));
  if (!files.length) return {};
  const { data: signed } = await sb.storage.from("client-media").createSignedUrls(files.map((f) => f.storage_path), 3600);
  const url = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const out: TestVideos = {};
  for (const f of files) {
    const href = url.get(f.storage_path);
    if (!href) continue;
    const name = f.caption.replace(/^Assessment: /, "");
    const list = (out[name] ??= []);
    const day = new Date(f.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
    list.push({ href, label: `${f.mime_type?.startsWith("image") ? "Photo" : "Video"} ${day}` });
  }
  return out;
}
