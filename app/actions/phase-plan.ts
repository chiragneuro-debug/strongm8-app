"use server";

// The next-phase plan set at a phase review, and the templates saved from it.
// Coach only. The tables come with migration 0053.

import { revalidatePath } from "next/cache";
import { waitUntil } from "@vercel/functions";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { toTemplate, type PlanBlock } from "@/lib/phase-plan";
import { redraftFromPlan, waitsForPlan } from "@/lib/week-draft";
import { reviewAndNotify } from "@/lib/cycle";
import { syncPhaseGoals } from "@/lib/phase-note-server";

/** A draft week the saved plan covers, and what saving did with it. */
export type PlanDraftState = {
  id: string;
  number: number;
  /** rebuilt from the plan just now (it was only a copy, waiting for the plan) */
  rebuilt: boolean;
  /** the rebuild was tried and failed; the plan itself is saved */
  error?: string;
};

const LEVELS = ["beginner", "intermediate", "advanced"];

async function coach() {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Coach only.");
  return createClient();
}

/** A missing table reads as the database update not having been run yet. */
function fail(e: { message: string; code?: string }): never {
  if (e.code === "42P01" || e.code === "PGRST205" || /phase_plans|plan_phases/.test(e.message) && /does not exist|could not find/i.test(e.message))
    throw new Error("Saving plans needs database update 0053. Run it in Supabase first.");
  throw new Error(e.message);
}

export async function savePhasePlan(input: {
  clientId: string;
  /** the plan being carried on, and which of its blocks the grid starts at; null starts a new plan */
  planId: string | null;
  position: number;
  fromWeek: number;
  loadBase: "last" | "best";
  level: string | null;
  templateId: string | null;
  blocks: PlanBlock[];
  /** a longer plan ended here, to start this new one */
  endPlanId: string | null;
}): Promise<{ planId: string; draft: PlanDraftState | null }> {
  const sb = await coach();
  const { clientId, blocks } = input;
  const position = input.planId ? input.position : 1;
  if (!blocks.length || position < 1 || position - 1 + blocks.length > 3) throw new Error("A plan runs 4, 8 or 12 weeks.");
  if (blocks.some((b) => !b.phaseType.trim())) throw new Error("Pick a training phase for every block.");
  const length = (position - 1 + blocks.length) * 4;
  const head = { length_weeks: length, load_base: input.loadBase, level: LEVELS.includes(input.level ?? "") ? input.level : null, template_id: input.templateId, status: "active", updated_at: new Date().toISOString() };

  let planId = input.planId;
  let planFrom = input.fromWeek;
  if (planId) {
    const { data: plan, error } = await sb.from("phase_plans").select("id, from_week").eq("id", planId).eq("client_id", clientId).maybeSingle();
    if (error) fail(error);
    if (!plan) throw new Error("That plan is gone. Reload the page.");
    planFrom = plan.from_week as number;
    const { error: e2 } = await sb.from("phase_plans").update(head).eq("id", planId);
    if (e2) fail(e2);
  } else {
    if (input.endPlanId) {
      const { error } = await sb.from("phase_plans").update({ status: "ended", updated_at: head.updated_at }).eq("id", input.endPlanId).eq("client_id", clientId);
      if (error) fail(error);
    }
    const { data: plan, error } = await sb.from("phase_plans").upsert({ client_id: clientId, from_week: input.fromWeek, ...head }, { onConflict: "client_id,from_week" }).select("id").single();
    if (error) fail(error);
    planId = plan.id as string;
  }

  const rows = blocks.map((b, i) => {
    const from = planFrom + (position - 1 + i) * 4;
    return { plan_id: planId, position: position + i, phase_type: b.phaseType.trim(), from_week: from, to_week: from + 3, sessions: b.sessions, cardio: b.cardio, mobility: b.mobility, retest: b.retest };
  });
  const { error: e3 } = await sb.from("plan_phases").upsert(rows, { onConflict: "plan_id,position" });
  if (e3) fail(e3);
  // Blocks past the plan's new length are dropped; earlier blocks of a longer plan stay as they were
  const { error: e4 } = await sb.from("plan_phases").delete().eq("plan_id", planId).gt("position", position - 1 + blocks.length);
  if (e4) fail(e4);

  // The client's "This phase" card reads the goals from its own table (0055): keep its copy in step
  for (const r of rows) await syncPhaseGoals(sb, clientId, r.from_week).catch(() => {});

  // The plan writes the weeks (lib/plan-week.ts). A draft it covers that was only a copy,
  // waiting for this plan, is rebuilt from it now, then reviewed by the AI and announced.
  // Any other draft is left alone: the grid offers to rebuild it.
  let draft: PlanDraftState | null = null;
  const d = await coveredDraft(sb, clientId, rows[0].from_week, rows[rows.length - 1].to_week);
  if (d) {
    draft = { id: d.id, number: d.week_number, rebuilt: false };
    try {
      if (await waitsForPlan(sb, d.id)) {
        await redraftFromPlan(sb, d.id);
        draft.rebuilt = true;
        afterRebuild(clientId, d.id, d.week_number, true);
      }
    } catch (e) {
      draft.error = e instanceof Error ? e.message : String(e);
    }
  }
  revalidatePath(`/coach/clients/${clientId}`, "layout");
  return { planId: planId!, draft };
}

/** The first week not yet live that a plan's weeks cover, in the client's active program. */
async function coveredDraft(sb: ReturnType<typeof createClient>, clientId: string, from: number, to: number) {
  const { data } = await sb
    .from("weeks")
    .select("id, week_number, status, programs!inner ( client_id, is_active )")
    .eq("programs.client_id", clientId)
    .eq("programs.is_active", true)
    .neq("status", "live")
    .gte("week_number", from)
    .lte("week_number", to)
    .order("week_number")
    .limit(1);
  return ((data ?? [])[0] as { id: string; week_number: number } | undefined) ?? null;
}

/**
 * A rebuilt draft has new exercises, so the AI review of the old one no longer
 * fits: it is retired. `announce` then runs the review again and tells Chirag
 * the draft is ready, as the weekly cycle does for a new draft.
 */
function afterRebuild(clientId: string, weekId: string, number: number, announce: boolean) {
  const admin = createAdminClient();
  if (!admin) return;
  waitUntil(
    (async () => {
      await admin.from("ai_drafts").update({ status: "rejected" }).eq("week_id", weekId).eq("kind", "week_plan").eq("status", "proposed");
      if (!announce) return;
      const { data: c } = await admin.from("clients").select("name").eq("id", clientId).maybeSingle();
      await reviewAndNotify(admin, clientId, (c?.name as string | undefined) ?? "Client", weekId, number);
    })().catch(() => {})
  );
}

/**
 * Rebuilds a draft week from the saved plan, on Chirag's say-so: its sessions
 * and exercises become the plan's column for that week. For a draft made
 * before the plan was saved, or after the plan changed.
 */
export async function rebuildDraftFromPlan(clientId: string, weekId: string): Promise<{ weekId: string }> {
  const sb = await coach();
  const { data: w } = await sb.from("weeks").select("id, week_number, programs!inner ( client_id )").eq("id", weekId).eq("programs.client_id", clientId).maybeSingle();
  if (!w) throw new Error("That week is gone. Reload the page.");
  await redraftFromPlan(sb, weekId);
  afterRebuild(clientId, weekId, w.week_number as number, false);
  revalidatePath(`/coach/clients/${clientId}`, "layout");
  return { weekId };
}

export async function savePlanTemplate(input: { name: string; level: string; phase: string; days: number; blocks: PlanBlock[] }): Promise<{ id: string }> {
  const sb = await coach();
  const name = input.name.trim();
  if (!name) throw new Error("Give the template a name.");
  if (!LEVELS.includes(input.level)) throw new Error("Pick a level.");
  if (!input.blocks.length || !input.blocks[0].sessions.length) throw new Error("There is nothing in the grid to save.");
  const { data, error } = await sb
    .from("templates")
    .insert({ name, level: input.level, phase: input.phase.trim(), days_per_week: input.days, structure: toTemplate(input.blocks), source_file: null })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  revalidatePath("/coach", "layout");
  return { id: data.id as string };
}

// Only templates saved from the grid can be renamed or removed: the workbook's own stay as imported.
export async function renamePlanTemplate(id: string, name: string) {
  const sb = await coach();
  if (!name.trim()) throw new Error("Give the template a name.");
  const { error } = await sb.from("templates").update({ name: name.trim() }).eq("id", id).is("source_file", null);
  if (error) throw new Error(error.message);
  revalidatePath("/coach", "layout");
}

export async function removePlanTemplate(id: string) {
  const sb = await coach();
  const { error } = await sb.from("templates").delete().eq("id", id).is("source_file", null);
  if (error) throw new Error(error.message);
  revalidatePath("/coach", "layout");
}
