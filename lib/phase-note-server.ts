import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { goalsOf, type PhaseGoal } from "@/lib/phase-card";
import type { PlanSession } from "@/lib/phase-plan";

// The phase note and the client's copy of the lifts the plan is progressing (migration 0055; lib/phase-card.ts).
// Works with the coach's own client or the admin one.

type Db = Pick<Admin, "from">;

/** True when the error is the phase_notes table not being there yet (0055 not run). */
export const noPhaseNotes = (e: { message: string; code?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /phase_notes/.test(e.message));

/** The lifts (in Rehab, the goals in words) of the active plan's block that starts at this week; null when no plan covers it. */
export async function planGoals(sb: Db, clientId: string, fromWeek: number): Promise<PhaseGoal[] | null> {
  const { data, error } = await sb.from("phase_plans").select("plan_phases ( phase_type, from_week, sessions )").eq("client_id", clientId).eq("status", "active");
  if (error) return null;
  for (const p of (data ?? []) as unknown as { plan_phases: { phase_type: string; from_week: number; sessions: PlanSession[] }[] }[]) {
    const b = p.plan_phases.find((x) => x.from_week === fromWeek);
    if (b) return goalsOf(b.phase_type, b.sessions ?? []);
  }
  return null;
}

/** Copies the plan's goals for a phase to where the client can read them. Quietly does nothing before 0055. */
export async function syncPhaseGoals(sb: Db, clientId: string, fromWeek: number) {
  const goals = await planGoals(sb, clientId, fromWeek);
  if (goals == null) return;
  const { error } = await sb.from("phase_notes").upsert({ client_id: clientId, from_week: fromWeek, goals, updated_at: new Date().toISOString() }, { onConflict: "client_id,from_week" });
  if (error && !noPhaseNotes(error)) throw new Error(error.message);
}
