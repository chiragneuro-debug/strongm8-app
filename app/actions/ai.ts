"use server";

// Coach decisions on AI drafts, and publishing an approved weekly note.

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyUser } from "@/lib/notify";

async function coach() {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Coach only.");
  return createClient();
}

/** Approve or reject a draft (optionally recording what the coach changed). */
export async function decideDraft(id: string, status: "approved" | "rejected", coachEdits?: unknown) {
  const sb = await coach();
  const { error } = await sb.from("ai_drafts").update({ status, decided_at: new Date().toISOString(), coach_edits: coachEdits ?? null }).eq("id", id);
  if (error) throw new Error(error.message);
}

/** Publishes the weekly note to the client's Progress screen and tells them. */
export async function publishWeeklyNote(clientId: string, weekId: string, body: string, draftId: string | null) {
  const sb = await coach();
  const text = body.trim();
  if (!text) throw new Error("The note is empty.");
  const { error } = await sb
    .from("weekly_notes")
    .upsert({ client_id: clientId, week_id: weekId, body: text, ai_draft_id: draftId, updated_at: new Date().toISOString() }, { onConflict: "client_id,week_id" });
  if (error) throw new Error(error.message);
  if (draftId) {
    const { data: d } = await sb.from("ai_drafts").select("payload").eq("id", draftId).maybeSingle();
    const original = (d?.payload as { note?: string } | null)?.note?.trim();
    await sb.from("ai_drafts").update({ status: "approved", decided_at: new Date().toISOString(), coach_edits: original && original !== text ? { note: text } : null }).eq("id", draftId);
  }

  // Tell the client (once per week's note)
  const admin = createAdminClient();
  if (admin) {
    try {
      const { data: c } = await admin.from("clients").select("name, auth_user_id").eq("id", clientId).single();
      const { data: w } = await admin.from("weeks").select("week_number, status").eq("id", weekId).single();
      if (c?.auth_user_id && w?.status === "live") {
        await notifyUser(
          admin,
          c.auth_user_id,
          "new_week",
          { title: `Your Week ${w.week_number} progress note`, body: "Chirag has written your weekly progress note. Have a read.", url: `/progress?week=${w.week_number}`, tag: "weekly-note" },
          {
            once: `note:${weekId}`,
            emailNow: {
              subject: `Your Week ${w.week_number} progress note`,
              lines: [`Hi ${c.name.trim().split(/\s+/)[0]},`, `Your Week ${w.week_number} progress note is up in the StrongM8 app.`],
              button: "Read my note",
            },
          }
        );
      }
    } catch {
      // the note is published; a failed notification shouldn't undo that
    }
  }
  revalidatePath(`/coach/clients/${clientId}`);
  revalidatePath("/progress");
}

/** Takes a published weekly note down again. */
export async function unpublishWeeklyNote(clientId: string, weekId: string) {
  const sb = await coach();
  const { error } = await sb.from("weekly_notes").delete().eq("client_id", clientId).eq("week_id", weekId);
  if (error) throw new Error(error.message);
  revalidatePath(`/coach/clients/${clientId}`);
}
