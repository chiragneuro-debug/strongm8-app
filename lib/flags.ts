import "server-only";
import { createClient } from "@/lib/supabase/server";
import { niceDate } from "@/lib/dates";
import { answerText, asAnswers, asQuestions } from "@/lib/checkin";
import { clockDay } from "@/lib/phase-clock";
import { allPhases } from "@/lib/phase-reviews";
import { missingText, retestRound, retestState } from "@/lib/retest";
import { retestAssessments } from "@/lib/retest-data";

// "Needs a push": rule-based signals for active clients, worked out fresh
// each time the coach opens Today. No AI involved.
// `signals` need Chirag this week; `later` (retests) can wait and only show on
// the client's own page.

export type PushFlag = { clientId: string; name: string; signals: string[]; later: string[]; /** set when flagged for not logging: days since last log (null = never logged) */ quiet?: { days: number | null } };

const day = (iso: string) => iso.slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

export async function needsAPush(today = new Date().toISOString().slice(0, 10)): Promise<PushFlag[]> {
  const sb = createClient();
  const { data: clients } = await sb.from("clients").select("id, name, start_date, timezone").eq("status", "active").eq("app_access", true);
  const list = (clients ?? []) as { id: string; name: string; start_date: string | null; timezone: string | null }[];
  if (!list.length) return [];
  const ids = list.map((c) => c.id);
  const since60 = new Date(Date.parse(today) - 60 * 86400000).toISOString();
  const since21 = new Date(Date.parse(today) - 21 * 86400000).toISOString();

  const [feedback, bookings, retests, lastLogs, paidTill, subsRes] = await Promise.all([
    sb.from("weekly_feedback").select("client_id, submitted_at, performance, sleep, energy").in("client_id", ids).gte("submitted_at", since60).order("submitted_at"),
    sb.from("bookings").select("client_id, status, starts_at").in("client_id", ids).gte("starts_at", since21).order("starts_at"),
    // The retest (lib/retest.ts): the phase clock and every assessment
    Promise.all([allPhases(sb).catch(() => []), retestAssessments(sb, ids).catch(() => new Map())]),
    Promise.all(
      list.map(async (c) => {
        const [s, w, n] = await Promise.all([
          sb.from("logged_sets").select("session_date").eq("client_id", c.id).order("session_date", { ascending: false }).limit(1).maybeSingle(),
          sb.from("weight_logs").select("log_date").eq("client_id", c.id).order("log_date", { ascending: false }).limit(1).maybeSingle(),
          sb.from("nutrition_logs").select("log_date").eq("client_id", c.id).order("log_date", { ascending: false }).limit(1).maybeSingle(),
        ]);
        const dates = [s.data?.session_date, w.data?.log_date, n.data?.log_date].filter(Boolean) as string[];
        return [c.id, dates.sort().pop() ?? null] as const;
      })
    ),
    sb.from("clients").select("id, paid_till").in("id", ids),
    sb.from("subscriptions").select("client_id").in("client_id", ids),
  ]);
  // Personal check-in pain scores (a separate read: the flags still work without it)
  const { data: personal } = await sb
    .from("weekly_feedback")
    .select("client_id, submitted_at, checkin_answers, weeks ( checkin_questions )")
    .in("client_id", ids)
    .gte("submitted_at", new Date(Date.parse(today) - 10 * 86400000).toISOString())
    .order("submitted_at");
  const pain = new Map<string, string>();
  for (const f of (personal ?? []) as unknown as { client_id: string; checkin_answers: unknown; weeks: { checkin_questions: unknown } | null }[]) {
    const ans = asAnswers(f.checkin_answers);
    const high = asQuestions(f.weeks?.checkin_questions).filter((q) => q.kind === "pain" && Number(ans[q.id]?.value) >= 5);
    if (high.length) pain.set(f.client_id, `Pain ${high.map((q) => answerText(q, ans[q.id]).replace(/ \(.*\)$/, "")).join(", ")} in their check-in`);
    else pain.delete(f.client_id);
  }
  const subbed = new Set(((subsRes.data ?? []) as { client_id: string }[]).map((s) => s.client_id));
  const last = new Map(lastLogs);

  const out: PushFlag[] = [];
  for (const c of list) {
    const signals: string[] = [];
    let quiet: PushFlag["quiet"];
    // 1. Logging gap
    const l = last.get(c.id);
    if (!l) {
      if (c.start_date && c.start_date < today) { signals.push("Nothing logged yet"); quiet = { days: null }; }
    } else {
      const gap = daysBetween(l, today);
      if (gap >= 3) { signals.push(`Nothing logged for ${gap} days`); quiet = { days: gap }; }
    }
    if (pain.has(c.id)) signals.push(pain.get(c.id)!);
    // 2. Falling check-in scores (performance, sleep, energy) over the last 3 check-ins
    const fb = ((feedback.data ?? []) as { client_id: string; submitted_at: string; performance: number | null; sleep: number | null; energy: number | null }[]).filter((f) => f.client_id === c.id);
    const score = (f: (typeof fb)[number]) => {
      const v = [f.performance, f.sleep, f.energy].filter((x): x is number => x != null).map(Number);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    };
    const scores = fb.map(score).filter((x): x is number => x != null).slice(-3);
    if (scores.length === 3 && scores[2] < scores[1] && scores[1] < scores[0]) signals.push(`Check-in scores falling 2 weeks running (${scores.map((x) => x.toFixed(1)).join(" → ")})`);
    else if (scores.length && scores[scores.length - 1] <= 2) signals.push(`Low check-in scores last week (${scores[scores.length - 1].toFixed(1)} of 5)`);
    const lastFb = fb[fb.length - 1];
    if (fb.length && lastFb && daysBetween(day(lastFb.submitted_at), today) > 10) signals.push(`No check-in for ${daysBetween(day(lastFb.submitted_at), today)} days`);
    // 3. Missed or cancelled calls with nothing rebooked
    const bk = ((bookings.data ?? []) as { client_id: string; status: string; starts_at: string }[]).filter((b) => b.client_id === c.id);
    const missed = bk.filter((b) => (b.status === "no_show" || b.status === "cancelled") && b.starts_at < new Date().toISOString());
    const lastMissed = missed[missed.length - 1];
    if (lastMissed && !bk.some((b) => b.status === "booked" && b.starts_at > lastMissed.starts_at))
      signals.push(`${lastMissed.status === "no_show" ? "Missed" : "Cancelled"} call on ${niceDate(day(lastMissed.starts_at))}, nothing rebooked`);
    // 4. Plan on hold: unpaid for 2+ weeks
    const paid = (paidTill.data ?? []).find((p) => p.id === c.id);
    if (paid?.paid_till && paid.paid_till <= new Date(Date.parse(today) - 14 * 86400000).toISOString().slice(0, 10) && subbed.has(c.id))
      signals.push(`Unpaid since ${niceDate(paid.paid_till)}: next week's plan on hold`);
    // 5. Retest overdue
    const later: string[] = [];
    const clock = retests[0].find((p) => p.clientId === c.id)?.clock;
    const clockToday = clockDay(c.timezone);
    const rt = clock ? retestRound(clock, retests[1].get(c.id) ?? [], clockToday) : null;
    if (rt && retestState(rt, clockToday) === "overdue")
      later.push(`Fitness retest due since ${niceDate(rt.by)}${rt.started && rt.missing?.length ? `: part sent, still to do ${missingText(rt.missing)}` : ""}`);

    if (signals.length || later.length) out.push({ clientId: c.id, name: c.name, signals, later, quiet });
  }
  // Onboarding: no step forward for a week (the Dhruv Khanna case)
  const { data: joining } = await sb
    .from("clients")
    .select("id, name, status, created_at, onboarding ( updated_at )")
    .in("status", ["waitlisted", "onboarded", "pre_assessment", "in_assessment", "post_assessment"]);
  const STAGE: Record<string, string> = {
    waitlisted: "invited, hasn't paid the onboarding fee", onboarded: "hasn't had the onboarding call", pre_assessment: "assessments not finished",
    in_assessment: "assessment call not done", post_assessment: "plan not ready or not subscribed",
  };
  for (const c of (joining ?? []) as unknown as { id: string; name: string; status: string; created_at: string; onboarding: { updated_at: string } | { updated_at: string }[] | null }[]) {
    const o = Array.isArray(c.onboarding) ? c.onboarding[0] : c.onboarding;
    const since = o?.updated_at ?? c.created_at;
    const days = daysBetween(since.slice(0, 10), today);
    if (days >= 7) out.push({ clientId: c.id, name: c.name, signals: [`Onboarding stalled ${days} days: ${STAGE[c.status]}`], later: [] });
  }
  return out.sort((a, b) => b.signals.length - a.signals.length || a.name.localeCompare(b.name));
}
