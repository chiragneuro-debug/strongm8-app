"use server";

// A client added an exercise that isn't in the library (while logging). It's
// saved on their session only; Chirag gets a push and decides on the Library
// page whether it becomes a library exercise.

import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { coachUserIds, notifyUser } from "@/lib/notify";

export async function exerciseSuggested(prescriptionId: string) {
  const viewer = await getViewer();
  if (viewer?.role !== "client") return;
  const admin = createAdminClient();
  if (!admin) return;
  const { data: ex } = await admin
    .from("exercise_prescriptions")
    .select("id, exercise_name, exercise_library_id, added_by_client, sessions!inner ( weeks!inner ( programs!inner ( client_id ) ) )")
    .eq("id", prescriptionId)
    .maybeSingle();
  const row = ex as unknown as { exercise_name: string; exercise_library_id: string | null; added_by_client: boolean; sessions: { weeks: { programs: { client_id: string } } } } | null;
  if (!row || row.exercise_library_id || !row.added_by_client || row.sessions.weeks.programs.client_id !== viewer.client.id) return;
  for (const uid of await coachUserIds(admin)) {
    await notifyUser(
      admin,
      uid,
      "messages",
      { title: `${viewer.client.name} suggested an exercise`, body: `"${row.exercise_name}" isn't in your library. Add it, link it to one you have, or ignore it.`, url: "/coach/library?review=1", tag: `exsuggest-${prescriptionId}` },
      { once: `exsuggest:${prescriptionId}` }
    ).catch((e) => console.error("suggest notify", (e as Error).message));
  }
}
