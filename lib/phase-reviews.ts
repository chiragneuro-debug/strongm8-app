import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { clockDay, phaseClock, reviewDue, type ClockWeek, type Phase, type PhaseClock } from "@/lib/phase-clock";
import { retestWhen, type Retest } from "@/lib/retest";

// Where each client stands on the phase clock (lib/phase-clock.ts): which week
// of which phase they are in, and whether a phase has closed with its review
// still to do. Read from the weeks and saved targets; nothing is stored.
// Works with the coach's own client or the admin one.

type Db = Pick<Admin, "from">;
export type PhaseStatus = { clientId: string; name: string; clock: PhaseClock; due: Phase | null };

const WEEK_COLS = "id, week_number, phase_label, status, start_date, client_completed_at";

/** One client's clock, from their active program's weeks and saved targets. */
export async function clientPhase(sb: Db, clientId: string, tz?: string | null): Promise<{ clock: PhaseClock; due: Phase | null }> {
  const [weeks, targets] = await Promise.all([
    sb.from("weeks").select(`${WEEK_COLS}, programs!inner ( client_id, is_active )`).eq("programs.client_id", clientId).eq("programs.is_active", true).order("week_number"),
    // Newest first, so the latest block is always inside the row limit
    sb.from("block_targets").select("from_week").eq("client_id", clientId).order("from_week", { ascending: false }).limit(50),
  ]);
  if (weeks.error) throw new Error(weeks.error.message);
  if (targets.error) throw new Error(targets.error.message);
  const clock = phaseClock((weeks.data ?? []) as unknown as ClockWeek[], clockDay(tz));
  return { clock, due: reviewDue(clock, (targets.data ?? []).map((t) => t.from_week as number)) };
}

/** Every row of a query, 1,000 at a time (Supabase returns at most 1,000 per request). */
async function everyRow<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

/** Every active client's clock. The phase a week is in depends on the whole run of weeks, so all of them are read. */
export async function allPhases(sb: Db, only?: { clientId: string }): Promise<PhaseStatus[]> {
  let q = sb.from("clients").select("id, name, timezone").eq("status", "active").order("name");
  if (only) q = q.eq("id", only.clientId);
  const { data: clients, error } = await q;
  if (error) throw new Error(error.message);
  const list = (clients ?? []) as { id: string; name: string; timezone: string | null }[];
  if (!list.length) return [];
  const ids = list.map((c) => c.id);

  type W = ClockWeek & { programs: { client_id: string } };
  const [weeks, targets] = await Promise.all([
    everyRow<W>((from, to) =>
      sb.from("weeks").select(`${WEEK_COLS}, programs!inner ( client_id, is_active )`).eq("programs.is_active", true).in("programs.client_id", ids).order("id").range(from, to)
    ),
    everyRow<{ client_id: string; from_week: number }>((from, to) => sb.from("block_targets").select("client_id, from_week").in("client_id", ids).order("id").range(from, to)),
  ]);
  const byClient = new Map<string, W[]>();
  for (const w of weeks) byClient.set(w.programs.client_id, [...(byClient.get(w.programs.client_id) ?? []), w]);
  const targetWeeks = new Map<string, number[]>();
  for (const t of targets) targetWeeks.set(t.client_id, [...(targetWeeks.get(t.client_id) ?? []), t.from_week]);

  return list.map((c) => {
    const clock = phaseClock(byClient.get(c.id) ?? [], clockDay(c.timezone));
    return { clientId: c.id, name: c.name, clock, due: reviewDue(clock, targetWeeks.get(c.id) ?? []) };
  });
}

/** "Weeks 21 to 24", or "Week 7" for a one-week phase. */
export const phaseSpan = (p: { fromWeek: number; toWeek: number }) => (p.fromWeek === p.toWeek ? `Week ${p.fromWeek}` : `Weeks ${p.fromWeek} to ${p.toWeek}`);

/**
 * When this client's fitness retest falls (lib/retest.ts), and the clock's day it was
 * worked out for. With the client's own access only their live weeks are seen, which is enough.
 */
export async function clientRetest(sb: Db, clientId: string, tz?: string | null): Promise<{ retest: Retest | null; day: string }> {
  const day = clockDay(tz);
  const [weeks, last] = await Promise.all([
    sb.from("weeks").select(`${WEEK_COLS}, programs!inner ( client_id, is_active )`).eq("programs.client_id", clientId).eq("programs.is_active", true).order("week_number"),
    sb.from("assessment_retest_due").select("last_fitness_test").eq("client_id", clientId).maybeSingle(),
  ]);
  const tested = (last.data as { last_fitness_test: string | null } | null)?.last_fitness_test ?? null;
  if (weeks.error || !tested) return { retest: null, day };
  return { retest: retestWhen(phaseClock((weeks.data ?? []) as unknown as ClockWeek[], day), tested, day), day };
}
