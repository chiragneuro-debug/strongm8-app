// Breaks from training (Chirag, 2026-12-08). Pure rules, shared by the server
// and the Me page. See supabase/migrations/0038_pauses.sql.
//  - Self-pauses: at most 2 in the last 12 months, each up to 14 days, 28 days
//    in all (days actually away count, not days planned).
//  - The pause starts straight away (payments stop at once).
//  - Not resumed by the last day: coaching ends (completed) and the
//    subscription is cancelled. Reminders 7, 3 and 1 days before the last day.
//  - Not while a payment is owed or the plan is on hold, nor in the first 4 weeks.
//  - Chirag can reactivate a client who was ended this way within 4 weeks;
//    after that they go through onboarding again.
//  - Coach pauses don't count and never end on their own.

// Hidden from clients until a real Razorpay pause and resume has been tried.
// Until then only clients named "Test Client…" see it.
export const SELF_PAUSE_LIVE = true;
export const selfPauseOn = (clientName: string) => SELF_PAUSE_LIVE || clientName.trim().toLowerCase().startsWith("test client");

export const MAX_PAUSES = 2;
export const MAX_DAYS_EACH = 14;
export const MAX_DAYS_YEAR = 28;
export const MIN_WEEKS = 4;
export const REACTIVATE_DAYS = 28;
export const REMIND_DAYS = [7, 3, 1];

export type PauseRow = {
  id: string;
  by_client: boolean;
  started_on: string;
  last_day: string | null;
  ended_on: string | null;
  outcome: string | null;
  restart_on: string | null;
};
export const PAUSE_COLS = "id, by_client, started_on, last_day, ended_on, outcome, restart_on";

export function addDays(date: string, n: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000);
}

/** Days a pause has used: up to the day they came back (or today), never more than the 14. */
export function daysUsed(p: PauseRow, today: string) {
  const end = p.ended_on ?? today;
  const d = Math.max(0, daysBetween(p.started_on, end));
  return p.by_client ? Math.min(d, MAX_DAYS_EACH) : d;
}

export type Allowance = { pausesUsed: number; pausesLeft: number; daysUsed: number; daysLeft: number; maxDays: number };

/** What's left of the self-pause allowance over the last 12 months. */
export function allowance(pauses: PauseRow[], today: string): Allowance {
  const since = addDays(today, -365);
  const mine = pauses.filter((p) => p.by_client && p.started_on > since);
  const used = mine.reduce((n, p) => n + daysUsed(p, today), 0);
  const pausesLeft = Math.max(0, MAX_PAUSES - mine.length);
  const daysLeft = Math.max(0, MAX_DAYS_YEAR - used);
  return { pausesUsed: mine.length, pausesLeft, daysUsed: used, daysLeft, maxDays: pausesLeft ? Math.min(MAX_DAYS_EACH, daysLeft) : 0 };
}

/** When the next self-pause frees up (the oldest one in the window turns 12 months old). */
export function nextFreeOn(pauses: PauseRow[], today: string) {
  const since = addDays(today, -365);
  const mine = pauses.filter((p) => p.by_client && p.started_on > since).sort((a, b) => a.started_on.localeCompare(b.started_on));
  return mine.length ? addDays(mine[0].started_on, 366) : null;
}

export type Blocker = "status" | "open" | "owed" | "hold" | "new" | "used";

export const BLOCKER_TEXT: Record<Blocker, string> = {
  status: "You can take a break while you're training with Chirag.",
  open: "You're already on a break.",
  owed: "Please clear your weekly payment first, then you can take a break.",
  hold: "Your plan is on hold for payment. Pay first, then you can take a break.",
  new: `Breaks open up after your first ${MIN_WEEKS} weeks of training.`,
  used: "You've used your breaks for the last 12 months.",
};

/** Why a client can't pause themselves right now, or null when they can. */
export function blocker(f: { status: string; open: boolean; owed: boolean; hold: boolean; liveWeeks: number; allowance: Allowance }): Blocker | null {
  if (f.open) return "open";
  if (f.status !== "active") return "status";
  if (f.owed) return "owed";
  if (f.hold) return "hold";
  if (f.liveWeeks < MIN_WEEKS) return "new";
  if (f.allowance.maxDays < 1) return "used";
  return null;
}

/** The latest day a pause started today can run to (the last day to resume). */
export const lastDayFor = (today: string, a: Allowance) => addDays(today, a.maxDays);

/** A client ended by a lapsed pause can be reactivated by Chirag within 4 weeks of that. */
export function canReactivate(pauses: PauseRow[], status: string, today: string) {
  if (status !== "completed") return null;
  const last = [...pauses].sort((a, b) => b.started_on.localeCompare(a.started_on))[0];
  if (!last || last.outcome !== "completed" || !last.ended_on) return null;
  const until = addDays(last.ended_on, REACTIVATE_DAYS);
  return { until, open: today <= until, pauseId: last.id };
}
