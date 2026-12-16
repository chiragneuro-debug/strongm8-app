import "server-only";
import type { createClient } from "@/lib/supabase/server";

export type OpenRedo = { id: string; result_id: string | null; assessment_id: string; test_name: string; reason: string | null; asked_at: string };

/** Tests the client has been asked to redo and hasn't sent yet (empty until migration 0057 is run). */
export async function openRedos(sb: ReturnType<typeof createClient>, clientId: string): Promise<OpenRedo[]> {
  const { data, error } = await sb
    .from("test_redos")
    .select("id, result_id, assessment_id, test_name, reason, asked_at")
    .eq("client_id", clientId)
    .is("done_at", null)
    .is("cancelled_at", null)
    .order("asked_at");
  return error ? [] : ((data ?? []) as OpenRedo[]);
}
