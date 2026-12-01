import "server-only";
import { createClient } from "@/lib/supabase/server";
import { COUNTS_FOR_CAPACITY } from "@/lib/status";
import { needsAPush } from "@/lib/flags";
import { planStatus } from "@/lib/plan-status";

// Is 40 still the right number? (assistant-coach skill: capacity checks.)
// Advisory only: Chirag decides. Signals to hold off: plans going out late,
// many clients needing a push, overloaded call days, progress notes piling up.
// Signals for more: everything on time with free spots and a waitlist, or full
// and still on time.

export const CAPACITY = 40;

const IST = "Asia/Kolkata";
const istDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(new Date(iso));

export type Capacity = {
  active: number;
  joining: number;
  free: number;
  waitlist: number;
  verdict: "hold" | "room" | "raise" | "ok";
  headline: string;
  signals: { text: string; bad: boolean }[];
};

export async function capacityCheck(today = new Date().toISOString().slice(0, 10)): Promise<Capacity> {
  const sb = createClient();
  const in14 = new Date(Date.now() + 14 * 86400000).toISOString();
  const threeDaysAgo = new Date(Date.now() - 3 * 86400000).toISOString();
  const [{ data: clients }, { count: waitlist }, plans, push, { data: calls }, { count: notes }] = await Promise.all([
    sb.from("clients").select("status"),
    sb.from("waitlist_leads").select("id", { count: "exact", head: true }).eq("status", "new"),
    planStatus(today),
    needsAPush(today),
    sb.from("bookings").select("starts_at").eq("status", "booked").gte("starts_at", new Date().toISOString()).lte("starts_at", in14),
    sb.from("ai_drafts").select("id", { count: "exact", head: true }).eq("kind", "weekly_summary").eq("status", "proposed").lt("created_at", threeDaysAgo),
  ]);
  const st = (clients ?? []) as { status: string }[];
  const active = st.filter((c) => c.status === "active").length;
  const joining = st.filter((c) => COUNTS_FOR_CAPACITY.includes(c.status) && c.status !== "active").length;
  const free = Math.max(0, CAPACITY - active - joining);

  const late = plans.filter((p) => p.state !== "ok" && p.due != null && p.due < today).length;
  // Clients not on the app yet log nothing here, so "nothing logged" says nothing about them
  const onApp = new Set(plans.filter((p) => p.client.signedIn).map((p) => p.client.id));
  const atRisk = push.filter((f) => f.signals.length && onApp.has(f.clientId)).length;
  const perDay = new Map<string, number>();
  for (const c of (calls ?? []) as { starts_at: string }[]) perDay.set(istDay(c.starts_at), (perDay.get(istDay(c.starts_at)) ?? 0) + 1);
  const busiest = Math.max(0, ...Array.from(perDay.values()));
  const share = onApp.size ? atRisk / onApp.size : 0;

  const signals = [
    { text: late ? `${late} plan${late === 1 ? "" : "s"} past the day they should have started` : "Every plan out on time", bad: late >= 2 },
    { text: `${atRisk} of ${onApp.size} clients on the app need a push`, bad: share >= 0.25 },
    { text: busiest ? `Busiest day in the next 2 weeks: ${busiest} call${busiest === 1 ? "" : "s"}` : "No calls booked in the next 2 weeks", bad: busiest >= 6 },
    ...((notes ?? 0) > 0 ? [{ text: `${notes} progress note${notes === 1 ? "" : "s"} waiting 3+ days`, bad: (notes ?? 0) >= 3 }] : []),
  ];
  const strained = signals.some((s) => s.bad);

  let verdict: Capacity["verdict"];
  let headline: string;
  if (strained) {
    verdict = "hold";
    headline = "Hold off on new clients until the amber items are back on track.";
  } else if (free > 0 && (waitlist ?? 0) > 0) {
    verdict = "room";
    headline = `Room for ${free} more and everything's on time: a good moment to invite the next lead.`;
  } else if (free === 0 && atRisk <= 1 && late === 0) {
    verdict = "raise";
    headline = `Full and still on time. If it stays this way for a few weeks, you could try ${CAPACITY + 5}.`;
  } else {
    verdict = "ok";
    headline = `${CAPACITY} looks right for now.`;
  }
  return { active, joining, free, waitlist: waitlist ?? 0, verdict, headline, signals };
}
