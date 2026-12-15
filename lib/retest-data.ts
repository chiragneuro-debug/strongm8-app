// The assessments the retest needs (lib/retest.ts retestRound), for one client
// or many. Works with the coach's client, the client's own or the admin one.

import type { Admin } from "@/lib/supabase/admin";
import type { Tested } from "@/lib/retest";

type Db = Pick<Admin, "from">;
const COLS = "client_id, number, is_full_fitness, data_entry_date, assessment_results ( section, test_name, value, notes, tested_on )";

export async function retestAssessments(sb: Db, clientIds: string[]): Promise<Map<string, Tested[]>> {
  const out = new Map<string, Tested[]>(clientIds.map((id) => [id, []]));
  if (!clientIds.length) return out;
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await sb.from("assessments").select(COLS).in("client_id", clientIds).order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const a of (data ?? []) as unknown as (Tested & { client_id: string })[]) out.get(a.client_id)?.push(a);
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

export async function clientRetestAssessments(sb: Db, clientId: string): Promise<Tested[]> {
  return (await retestAssessments(sb, [clientId])).get(clientId) ?? [];
}
