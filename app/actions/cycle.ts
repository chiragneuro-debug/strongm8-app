"use server";

// The client's "I'm done with this week": marks their week complete and makes
// next week's draft straight away (the AI review and Chirag's notification
// carry on after the response).

import { revalidatePath } from "next/cache";
import { waitUntil } from "@vercel/functions";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { cycleState, makeDraft } from "@/lib/cycle";

export async function finishWeek() {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "client") throw new Error("Please sign in again.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Something's not set up on the server. Please message Chirag.");
  const { data: c } = await admin.from("clients").select("id, name, timezone").eq("id", viewer.client.id).single();
  const st = await cycleState(admin, c!.id, c!.timezone || "Asia/Kolkata");
  if (!st) throw new Error("There's no week to finish.");
  if (st.nextExists || st.completedAt) return { ok: true };
  if (!st.feedbackDone) throw new Error("Please do your weekly check-in first.");
  if (!st.canFinish) throw new Error("Please log the rest of this week first.");
  await admin.from("weeks").update({ client_completed_at: new Date().toISOString() }).eq("id", st.weekId);
  if (!st.blocked) waitUntil(makeDraft(admin, c!.id, c!.name, st.weekId, st.weekNumber).catch(() => {}));
  revalidatePath("/today");
  revalidatePath("/plan");
  return { ok: true };
}
