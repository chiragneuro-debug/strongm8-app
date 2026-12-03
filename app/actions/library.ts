"use server";

// Coach's exercise library: add, edit and delete exercises.

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { EQUIPMENT, MOVEMENTS, slotFor, titleCase, type LibraryRow } from "@/lib/library";

export type LibraryInput = {
  id?: string | null;
  name: string;
  movement: string | null;
  equipment: string[];
  measure: "reps" | "duration";
  video_url: string | null;
  notes: string | null;
  /** Adding a name from "Needs a decision": link every planned exercise with this loose name to it */
  linkKey?: string | null;
};

export async function saveLibraryExercise(input: LibraryInput): Promise<LibraryRow> {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Please sign in again.");
  const name = titleCase(input.name);
  if (!name) throw new Error("Give the exercise a name.");
  const movement = input.movement && (MOVEMENTS as readonly string[]).includes(input.movement) ? input.movement : null;
  const equipment = input.equipment.filter((e) => (EQUIPMENT as readonly string[]).includes(e));
  let video = input.video_url?.trim() || null;
  if (video && !/^https?:\/\//i.test(video)) video = "https://" + video;
  if (video && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(video)) throw new Error("That video link doesn't look right.");
  const row = {
    name,
    movement,
    pattern: slotFor(movement),
    equipment,
    measure: input.measure === "duration" ? "duration" : "reps",
    video_url: video,
    notes: input.notes?.trim() || null,
    updated_at: new Date().toISOString(),
  };
  const sb = createClient();
  const cols = "id, name, movement, equipment, measure, video_url, notes, pattern, library_tab";
  const res = input.id
    ? await sb.from("exercise_library").update(row).eq("id", input.id).select(cols).single()
    : await sb.from("exercise_library").insert(row).select(cols).single();
  if (res.error) {
    if (res.error.code === "23505") throw new Error(`"${name}" is already in the library.`);
    throw new Error(res.error.message);
  }
  if (input.linkKey) {
    const { error } = await sb.rpc("map_exercise_name", { p_key: input.linkKey, p_library_id: (res.data as LibraryRow).id });
    if (error) throw new Error(`Added, but couldn't link the planned exercises: ${error.message}`);
  }
  revalidatePath("/coach/library");
  return res.data as LibraryRow;
}

/**
 * Remove an exercise from the library. Weeks already planned keep their copy
 * of it (name, sets, video link); they just stop pointing at the library.
 */
export async function deleteLibraryExercise(id: string): Promise<void> {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Please sign in again.");
  const sb = createClient();
  const { error } = await sb.from("exercise_library").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/coach/library");
}

/** "Same as …": every planned exercise with this loose name becomes the library exercise. */
export async function mapExerciseName(key: string, libraryId: string): Promise<number> {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Please sign in again.");
  const sb = createClient();
  const { data, error } = await sb.rpc("map_exercise_name", { p_key: key, p_library_id: libraryId });
  if (error) throw new Error(error.message);
  revalidatePath("/coach/library");
  return (data as number) ?? 0;
}

/** "Ignore": keep this name out of the library and stop asking about it. */
export async function ignoreExerciseName(key: string, name: string): Promise<void> {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Please sign in again.");
  const sb = createClient();
  const { error } = await sb.from("exercise_name_reviews").upsert({ key, name, decision: "ignored", decided_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  revalidatePath("/coach/library");
}
