"use server";

// The coach Assessment page (2026-12-16): set up the plan and nutrition at the
// end of the call, and share the results with the client (migration 0058).

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyUser } from "@/lib/notify";
import { attempt } from "@/lib/action-result";
import { NUTRITION_PHASES, macroCalorieCheck } from "@/lib/nutrition-suggest";

const isId = (s: string) => /^[0-9a-f-]{36}$/.test(s);
const LEVELS = ["Beginner", "Intermediate", "Advanced"];

async function coachOnly() {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Coach only.");
  return createClient();
}
const refresh = (clientId: string) => {
  revalidatePath(`/coach/clients/${clientId}`);
  revalidatePath(`/coach/clients/${clientId}/assessment`);
};

export type SetupInput = {
  clientId: string;
  level: string | null;
  phase: string | null;
  nutritionPhase: string | null;
  mainGoal: string | null;
  targetWeight: number | null;
  daysPerWeek: number | null;
};

async function saveSetupRun(i: SetupInput) {
  const sb = await coachOnly();
  if (!isId(i.clientId)) throw new Error("Unknown client.");
  if (i.level && !LEVELS.includes(i.level)) throw new Error("Pick a level.");
  if (i.nutritionPhase && !NUTRITION_PHASES.includes(i.nutritionPhase as never)) throw new Error("Pick a nutrition phase.");
  if (i.targetWeight !== null && !(i.targetWeight > 20 && i.targetWeight < 700)) throw new Error("Target weight looks wrong.");
  if (i.daysPerWeek !== null && !(i.daysPerWeek >= 2 && i.daysPerWeek <= 7)) throw new Error("Days a week: 2 to 7.");
  const { error } = await sb
    .from("clients")
    .update({
      training_status: i.level,
      phase: i.phase?.trim() || null,
      nutrition_phase: i.nutritionPhase,
      main_goal: i.mainGoal?.trim().slice(0, 300) || null,
      target_weight: i.targetWeight,
    })
    .eq("id", i.clientId);
  if (error) throw new Error(error.message);
  if (i.daysPerWeek) await sb.from("programs").update({ days_per_week: i.daysPerWeek }).eq("client_id", i.clientId).eq("is_active", true);
  refresh(i.clientId);
  return { ok: true };
}
export async function saveAssessmentSetup(i: SetupInput) {
  return attempt(() => saveSetupRun(i));
}

export type TargetsInput = {
  clientId: string;
  phase: string;
  calories: [number, number];
  protein: [number, number];
  carbs: [number, number];
  fat: [number, number];
  fiber: [number, number];
};
const GOAL: Record<string, string> = { "Calorie Deficit": "FAT LOSS", Maintenance: "MAINTENANCE", "Calorie Surplus": "MUSCLE GAIN" };

async function saveTargetsRun(i: TargetsInput) {
  const sb = await coachOnly();
  if (!isId(i.clientId)) throw new Error("Unknown client.");
  if (!NUTRITION_PHASES.includes(i.phase as never)) throw new Error("Pick a nutrition phase.");
  const ok = (r: [number, number]) => r.every((x) => Number.isFinite(x) && x >= 0) && r[0] <= r[1];
  if (![i.calories, i.protein, i.carbs, i.fat, i.fiber].every(ok)) throw new Error("Each range needs a min no higher than its max.");
  const r = (x: [number, number]) => ({ min: x[0], max: x[1] });
  const kcalCheck = macroCalorieCheck({ calories: r(i.calories), protein: r(i.protein), carbs: r(i.carbs), fat: r(i.fat) });
  if (kcalCheck && !kcalCheck.ok) throw new Error(kcalCheck.message!);
  const today = new Date().toISOString().slice(0, 10);
  const { error } = await sb.from("nutrition_targets").upsert(
    {
      client_id: i.clientId, effective_from: today, goal: GOAL[i.phase],
      calories_min: i.calories[0], calories_max: i.calories[1],
      protein_g: i.protein[0], protein_max: i.protein[1],
      carbs_g: i.carbs[0], carbs_max: i.carbs[1],
      fat_min: i.fat[0], fat_max: i.fat[1],
      fiber_g: i.fiber[0], fiber_max: i.fiber[1],
    },
    { onConflict: "client_id,effective_from" }
  );
  if (error) throw new Error(error.message);
  await sb.from("clients").update({ nutrition_phase: i.phase }).eq("id", i.clientId);
  refresh(i.clientId);
  return { ok: true };
}
export async function saveAssessmentTargets(i: TargetsInput) {
  return attempt(() => saveTargetsRun(i));
}

async function noteRun(input: { assessmentId: string; note: string; share: boolean }) {
  const sb = await coachOnly();
  if (!isId(input.assessmentId)) throw new Error("Unknown assessment.");
  const note = input.note.trim().slice(0, 3000);
  const { data: a } = await sb.from("assessments").select("id, client_id, number, shared_at").eq("id", input.assessmentId).maybeSingle();
  if (!a) throw new Error("That assessment isn't there any more.");
  const patch: Record<string, unknown> = { client_note: note || null };
  if (input.share) patch.shared_at = new Date().toISOString();
  const { error } = await sb.from("assessments").update(patch).eq("id", a.id);
  if (error) throw new Error(/client_note|shared_at/.test(error.message) ? "Run migration 0058 in the SQL editor first." : error.message);
  if (input.share) {
    try {
      const admin = createAdminClient();
      const { data: c } = (await admin?.from("clients").select("auth_user_id").eq("id", a.client_id).maybeSingle()) ?? { data: null };
      if (admin && c?.auth_user_id)
        await notifyUser(admin, c.auth_user_id as string, "messages", {
          title: "Chirag",
          body: a.number === 1 ? "Your assessment results and starting plan are ready." : "Your retest results are ready.",
          url: `/progress/assessment/${a.number}`,
          tag: `assessment-${a.id}`,
        });
    } catch (e) {
      console.error("assessment share notify", (e as Error).message);
    }
  }
  refresh(a.client_id as string);
  revalidatePath(`/progress/assessment/${a.number}`);
  return { sharedAt: (patch.shared_at as string | undefined) ?? (a.shared_at as string | null) ?? null };
}
export async function saveAssessmentNote(input: { assessmentId: string; note: string; share: boolean }) {
  return attempt(() => noteRun(input));
}

/** Claude drafts the share note (lib/ai/assessment-note.ts); Chirag edits it before saving. */
async function aiNoteRun(input: { clientId: string; number: number }) {
  await coachOnly();
  if (!isId(input.clientId) || !Number.isInteger(input.number)) throw new Error("Unknown assessment.");
  const admin = createAdminClient();
  if (!admin) throw new Error("SUPABASE_SERVICE_ROLE_KEY missing.");
  const { draftAssessmentNote } = await import("@/lib/ai/assessment-note");
  return { note: await draftAssessmentNote(admin, input.clientId, input.number) };
}
export async function draftAssessmentNoteAI(input: { clientId: string; number: number }) {
  return attempt(() => aiNoteRun(input));
}
