"use server";

// Coach: correct a client's logged sets and warm-ups for one exercise (typos,
// wrong unit, a set logged twice). Rows are keyed by exercise + set number.

import { revalidatePath } from "next/cache";
import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { attempt } from "@/lib/action-result";

export type SetEdit = {
  set_number: number;
  reps_logged: number | null;
  duration_seconds: number | null;
  weight_logged: number | null;
  weight_unit: "kg" | "lb";
  rir_logged?: number | null;
  /** remove this set */
  remove?: boolean;
};

const UUID = /^[0-9a-f-]{36}$/i;

function clean(n: number | null | undefined, max: number) {
  if (n == null || !Number.isFinite(n)) return null;
  if (n < 0 || n > max) throw new Error(`A number is out of range (${n}).`);
  return n;
}

export async function saveExerciseLogs(clientId: string, exerciseId: string, sets: SetEdit[], warmups: SetEdit[]) {
  return attempt(async () => {
    await requireCoach();
    if (!UUID.test(clientId) || !UUID.test(exerciseId)) throw new Error("Bad exercise");
    const sb = createClient();

    for (const [table, rows] of [
      ["logged_sets", sets],
      ["logged_warmups", warmups],
    ] as const) {
      for (const r of rows) {
        const n = Math.floor(r.set_number);
        if (!(n >= 1 && n <= 50)) throw new Error("Bad set number");
        const match = { exercise_prescription_id: exerciseId, set_number: n };
        if (r.remove) {
          const { error } = await sb.from(table).delete().match(match);
          if (error) throw new Error(error.message);
          continue;
        }
        const reps = clean(r.reps_logged, 1000);
        const secs = clean(r.duration_seconds, 36000);
        if (reps == null && secs == null) throw new Error(`Set ${n} needs reps or seconds (or remove it).`);
        const patch: Record<string, unknown> = {
          reps_logged: reps,
          duration_seconds: secs,
          weight_logged: clean(r.weight_logged, 2000),
          weight_unit: r.weight_unit === "lb" ? "lb" : "kg",
        };
        if (table === "logged_sets") patch.rir_logged = clean(r.rir_logged, 10);
        // Only rows that exist: the coach corrects, the client logs
        const { data, error } = await sb.from(table).update(patch).match(match).eq("client_id", clientId).select("set_number");
        if (error) throw new Error(error.message);
        if (!data?.length) throw new Error(`Set ${n} wasn't found. Reload and try again.`);
      }
    }
    revalidatePath(`/coach/clients/${clientId}`);
    return true;
  });
}
