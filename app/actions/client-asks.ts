"use server";

// "Ask the client": an action item turned into a tile on the client's home page
// (migration 0052). The coach sends the ask; the client replies or uploads; the
// answer lands in chat and the item on Chirag's Today shows "Client answered".

import { revalidatePath } from "next/cache";
import { getViewer, requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyUser } from "@/lib/notify";
import { sendMessage } from "@/app/actions/chat";

const isId = (s: string) => /^[0-9a-f-]{36}$/.test(s);

export async function askClient(id: string, kind: "reply" | "upload", text: string) {
  await requireCoach();
  if (!isId(id)) throw new Error("Unknown item.");
  if (kind !== "reply" && kind !== "upload") throw new Error("Choose reply or upload.");
  const ask = text.trim().slice(0, 400);
  if (!ask) throw new Error("Write what to ask them.");
  const sb = createClient();
  const { data: item, error } = await sb.from("coach_action_items").select("client_id, status").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!item || item.status === "done") throw new Error("This item is already done.");
  const { error: upErr } = await sb
    .from("coach_action_items")
    .update({ ask_kind: kind, ask_text: ask, asked_at: new Date().toISOString(), answered_at: null, answer: null })
    .eq("id", id);
  if (upErr) throw new Error(upErr.message);
  // Tell the client (fire-and-forget; a failed push must not undo the ask)
  try {
    const admin = createAdminClient();
    const { data: c } = await admin?.from("clients").select("auth_user_id").eq("id", item.client_id).maybeSingle() ?? { data: null };
    if (admin && c?.auth_user_id) await notifyUser(admin, c.auth_user_id as string, "messages", { title: "Chirag", body: ask, url: "/today", tag: `ask-${id}` });
  } catch (e) {
    console.error("ask notify", (e as Error).message);
  }
  revalidatePath("/coach");
}

export async function cancelAsk(id: string) {
  await requireCoach();
  if (!isId(id)) throw new Error("Unknown item.");
  const { error } = await createClient().from("coach_action_items").update({ ask_kind: null, ask_text: null, asked_at: null }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/coach");
}

/**
 * The client answers a tile. For a reply, `body` is what they typed. For an
 * upload, the file is already in storage and registered as a chat attachment
 * (`mediaId`); `body` is an optional note.
 */
export async function answerAsk(input: { id: string; body?: string; mediaId?: string; fileName?: string }) {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "client") throw new Error("Please sign in again.");
  if (!isId(input.id)) throw new Error("Unknown question.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Not available right now.");
  const { data: item } = await admin
    .from("coach_action_items")
    .select("id, client_id, ask_kind, ask_text, answered_at, status")
    .eq("id", input.id)
    .maybeSingle();
  if (!item || item.client_id !== viewer.client.id || !item.ask_kind || item.status === "done") throw new Error("This question is no longer open.");
  if (item.answered_at) return { ok: true };
  const body = input.body?.trim() ?? "";
  if (item.ask_kind === "reply" && !body) throw new Error("Type your answer first.");
  if (item.ask_kind === "upload" && !input.mediaId) throw new Error("Pick a file first.");
  // Into chat, so Chirag sees it in his inbox with the question above it
  const chat = `Re: ${item.ask_text}${body ? `\n${body}` : ""}`;
  await sendMessage({ body: chat, mediaId: input.mediaId });
  await admin
    .from("coach_action_items")
    .update({ answered_at: new Date().toISOString(), answer: body || input.fileName || "File uploaded" })
    .eq("id", input.id);
  revalidatePath("/today");
  revalidatePath("/coach");
  return { ok: true };
}
