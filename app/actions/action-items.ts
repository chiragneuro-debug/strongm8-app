"use server";

// Chirag's action items from call notes (lib/call-actions.ts): ticked off in bulk on Today.

import { revalidatePath } from "next/cache";
import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { sendMessage } from "@/app/actions/chat";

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

// A task with a drafted chat message (source 'schedule'): send the (possibly edited)
// message to the client in chat, then mark the task done.
export async function sendTaskMessage(id: string, body: string) {
  await requireCoach();
  if (!isId(id)) throw new Error("Unknown task.");
  const text = body.trim();
  if (!text) throw new Error("The message is empty.");
  const sb = createClient();
  const { data: item, error } = await sb.from("coach_action_items").select("client_id, status").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!item) throw new Error("Task not found.");
  if (item.status === "done") return { sent: false };
  await sendMessage({ clientId: item.client_id as string, body: text });
  await sb.from("coach_action_items").update({ status: "done", done_at: new Date().toISOString(), message: text }).eq("id", id);
  revalidatePath("/coach");
  return { sent: true };
}
