"use server";

// The phase note Chirag writes at the phase review: the client reads it with
// Week 1 of the phase. Coach only. The table comes with migration 0055.

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { noPhaseNotes, planGoals } from "@/lib/phase-note-server";

export async function savePhaseNote(clientId: string, fromWeek: number, note: string) {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Coach only.");
  if (!Number.isInteger(fromWeek) || fromWeek < 1) throw new Error("Check the week the phase starts.");
  const sb = createClient();
  const goals = await planGoals(sb, clientId, fromWeek);
  const { error } = await sb
    .from("phase_notes")
    .upsert({ client_id: clientId, from_week: fromWeek, note: note.trim() || null, ...(goals ? { goals } : {}), updated_at: new Date().toISOString() }, { onConflict: "client_id,from_week" });
  if (error) throw new Error(noPhaseNotes(error) ? "Saving the note needs database update 0055. Run it in Supabase first." : error.message);
  revalidatePath(`/coach/clients/${clientId}`, "layout");
}
