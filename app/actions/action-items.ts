"use server";

// Chirag's action items from call notes (lib/call-actions.ts): ticked off in bulk on Today.

import { revalidatePath } from "next/cache";
import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const isId = (s: string) => /^[0-9a-f-]{36}$/.test(s);

export async function markActionItemsDone(ids: string[]) {
  await requireCoach();
  const clean = ids.filter(isId).slice(0, 200);
  if (!clean.length) return { done: 0 };
  const { data, error } = await createClient()
    .from("coach_action_items")
    .update({ status: "done", done_at: new Date().toISOString() })
    .in("id", clean)
    .neq("status", "done")
    .select("id");
  if (error) throw new Error(error.message);
  revalidatePath("/coach");
  return { done: data?.length ?? 0 };
}
