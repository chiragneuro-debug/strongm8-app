"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { coachUserIds, notifyUser, preview } from "@/lib/notify";

const VS = ["much_worse", "worse", "same", "better", "much_better", "never_used"];

export async function submitAppFeedback(f: { ease: number | null; vs_sheets: string | null; liked: string; problems: string; wishes: string }) {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "client") throw new Error("Please sign in again.");
  const row = {
    client_id: viewer.client.id,
    ease: f.ease && f.ease >= 1 && f.ease <= 5 ? f.ease : null,
    vs_sheets: f.vs_sheets && VS.includes(f.vs_sheets) ? f.vs_sheets : null,
    liked: f.liked.trim() || null,
    problems: f.problems.trim() || null,
    wishes: f.wishes.trim() || null,
  };
  if (!row.ease && !row.vs_sheets && !row.liked && !row.problems && !row.wishes) throw new Error("Answer at least one question.");
  const { error } = await createClient().from("app_feedback").insert(row);
  if (error) throw new Error(error.message);

  const admin = createAdminClient();
  if (admin) {
    const first = viewer.client.name.trim().split(/\s+/)[0];
    const gist = row.problems ?? row.liked ?? row.wishes ?? (row.ease ? `Ease of use ${row.ease}/5` : "");
    for (const uid of await coachUserIds(admin)) {
      await notifyUser(admin, uid, "messages", { title: `${first} sent app feedback`, body: preview(gist, 110), url: "/coach/app-feedback", tag: "app-feedback" }).catch(() => {});
    }
  }
  revalidatePath("/today");
  return { ok: true };
}
