import "server-only";
import { createClient } from "@/lib/supabase/server";

// Where each active client's weekly plan stands: a draft waiting for approval,
// the next week not built yet, or up to date. Used by Today and Plans.

export type PlanRow = {
  client: { id: string; name: string; current_week: number | null; signedIn: boolean };
  /** completedAt: when the client marked the week finished ("I'm done with this week", or their check-in: migration 0056) */
  live: { id: string; week_number: number; start_date: string | null; completedAt: string | null } | null;
  /** The live week before it (last week, once a new one has started) */
  prev: { week_number: number; completedAt: string | null } | null;
  liveEnds: string | null; // last day of the live week
  draft: { id: string; week_number: number; start_date: string | null; aiReviewed: boolean } | null;
  state: "draft" | "build" | "ok";
  due: string | null; // the day the next week should start
};

const addDays = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);

export async function planStatus(today = new Date().toISOString().slice(0, 10)): Promise<PlanRow[]> {
  const sb = createClient();
  // Only drafts and recent live weeks matter (all weeks would pass the 1,000-row limit)
  const recent = addDays(today, -21);
  const [{ data: clients }, { data: weeks }, movesRes] = await Promise.all([
    // Clients not on the app are planned outside it (sheets), so they're left out
    sb.from("clients").select("id, name, current_week, auth_user_id").eq("status", "active").eq("app_access", true).order("name"),
    sb
      .from("weeks")
      .select("id, week_number, status, start_date, client_completed_at, programs!inner ( client_id, is_active )")
      .eq("programs.is_active", true)
      .or(`status.neq.live,start_date.gte.${recent},start_date.is.null`),
    // Moved start days (migration 0049); fails quietly until it's run
    sb.from("week_start_moves").select("client_id, week_number, starts_on").gte("starts_on", recent),
  ]);
  const moves = new Map(((movesRes.error ? [] : movesRes.data ?? []) as { client_id: string; week_number: number; starts_on: string }[]).map((m) => [`${m.client_id}:${m.week_number}`, m.starts_on]));
  type W = { id: string; week_number: number; status: string; start_date: string | null; client_completed_at: string | null; programs: { client_id: string } };
  const all = (weeks ?? []) as unknown as W[];
  const draftIds = all.filter((w) => w.status !== "live").map((w) => w.id);
  const { data: reviews } = draftIds.length
    ? await sb.from("ai_drafts").select("week_id").eq("kind", "week_plan").in("status", ["proposed", "approved"]).in("week_id", draftIds)
    : { data: [] as { week_id: string }[] };
  const reviewed = new Set((reviews ?? []).map((r) => r.week_id as string));
  const byClient = new Map<string, W[]>();
  for (const w of all) byClient.set(w.programs.client_id, [...(byClient.get(w.programs.client_id) ?? []), w]);

  return ((clients ?? []) as { id: string; name: string; current_week: number | null; auth_user_id: string | null }[]).map((c) => {
    const ws = (byClient.get(c.id) ?? []).sort((a, b) => a.week_number - b.week_number);
    const d = ws.filter((w) => w.status !== "live").pop() ?? null;
    const lives = ws.filter((w) => w.status === "live");
    const l = lives[lives.length - 1] ?? null;
    const pw = lives[lives.length - 2] ?? null;
    const liveEnds = l?.start_date ? addDays(l.start_date, 6) : null;
    // The next week starts 7 days after this one, unless Chirag moved its start day
    const nextStart = l ? moves.get(`${c.id}:${l.week_number + 1}`) ?? (liveEnds ? addDays(liveEnds, 1) : null) : null;
    const needsNext = !d && (!l || (nextStart !== null && nextStart <= addDays(today, 2)));
    return {
      client: { id: c.id, name: c.name, current_week: c.current_week, signedIn: !!c.auth_user_id },
      live: l ? { id: l.id, week_number: l.week_number, start_date: l.start_date, completedAt: l.client_completed_at } : null,
      prev: pw ? { week_number: pw.week_number, completedAt: pw.client_completed_at } : null,
      liveEnds,
      draft: d ? { id: d.id, week_number: d.week_number, start_date: d.start_date, aiReviewed: reviewed.has(d.id) } : null,
      state: d ? "draft" : needsNext ? "build" : "ok",
      due: d?.start_date ?? nextStart,
    };
  });
}
