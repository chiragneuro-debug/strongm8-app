import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { listEvents } from "@/lib/google";
import { planStatus } from "@/lib/plan-status";

// What goes on each day of the coach's month calendar:
//  - plans: a client's week starting that day. Weeks already made (live or a
//    draft) come from the app; after the latest one, the next week is expected
//    every 7 days ("expected"), or flagged "build" when it's due and not made.
//  - calls: calls booked in the app, plus calls Chirag put on Google Calendar
//    himself whose title ends in "(Client Name)", like "Weekly Follow Up (Anish)".

const IST = "Asia/Kolkata";
export const istDay = (iso: string | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(new Date(iso));
export const addDays = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);

export type CalPlan = { clientId: string; name: string; week: number | null; state: "live" | "draft" | "build" | "expected" };
export type CalCall = {
  key: string;
  bookingId: string | null;
  clientId: string | null;
  name: string;
  label: string;
  startsAt: string;
  meetLink: string | null;
};
export type CalDay = { plans: CalPlan[]; calls: CalCall[] };

export async function calendarMonth(from: string, to: string, today: string, callLabel: (code: string) => string) {
  const sb = createClient();
  const admin = createAdminClient();
  const days = new Map<string, CalDay>();
  const day = (d: string) => {
    if (!days.has(d)) days.set(d, { plans: [], calls: [] });
    return days.get(d)!;
  };
  const inRange = (d: string) => d >= from && d <= to;

  const [plans, { data: weeks }, { data: bookings }, { data: clients }, movesRes] = await Promise.all([
    planStatus(today),
    sb
      .from("weeks")
      .select("week_number, status, start_date, programs!inner ( client_id, is_active )")
      .eq("programs.is_active", true)
      .gte("start_date", from)
      .lte("start_date", to),
    sb
      .from("bookings")
      .select("id, client_id, call_type, starts_at, meet_link, google_event_id, clients ( name )")
      .eq("status", "booked")
      .gte("starts_at", `${addDays(from, -1)}T18:30:00Z`)
      .lte("starts_at", `${to}T18:30:00Z`)
      .order("starts_at"),
    sb.from("clients").select("id, name").not("status", "in", "(completed,cancelled)"),
    // Moved start days (migration 0049): later weeks follow the new day
    sb.from("week_start_moves").select("client_id, week_number, starts_on").gte("starts_on", from),
  ]);
  const moves = new Map(((movesRes.error ? [] : movesRes.data ?? []) as { client_id: string; week_number: number; starts_on: string }[]).map((m) => [`${m.client_id}:${m.week_number}`, m.starts_on]));

  // Plans
  const active = new Map(plans.map((p) => [p.client.id, p]));
  type W = { week_number: number; status: string; start_date: string; programs: { client_id: string } };
  for (const w of (weeks ?? []) as unknown as W[]) {
    const p = active.get(w.programs.client_id);
    if (!p) continue; // paused, past or not on the app
    day(w.start_date).plans.push({ clientId: p.client.id, name: p.client.name, week: w.week_number, state: w.status === "live" ? "live" : "draft" });
  }
  for (const p of plans) {
    const latest = p.draft ?? p.live;
    let next: string | null;
    let week = (latest?.week_number ?? p.client.current_week ?? 0) + 1;
    if (p.draft?.start_date) next = addDays(p.draft.start_date, 7);
    else next = p.due;
    if (!next) continue;
    // A week that's due and not made shows on its day (or today, if it's late)
    if (!p.draft && p.state === "build") {
      const d = next < today ? today : next;
      if (inRange(d)) day(d).plans.push({ clientId: p.client.id, name: p.client.name, week, state: "build" });
      next = addDays(next, 7);
      week++;
    }
    for (; ; next = addDays(next, 7), week++) {
      next = moves.get(`${p.client.id}:${week}`) ?? next;
      if (next > to) break;
      if (next >= from && next > today && !day(next).plans.some((x) => x.clientId === p.client.id)) day(next).plans.push({ clientId: p.client.id, name: p.client.name, week, state: "expected" });
    }
  }

  // Calls booked in the app
  type B = { id: string; client_id: string; call_type: string; starts_at: string; meet_link: string | null; google_event_id: string | null; clients: { name: string } | null };
  const seen = new Set<string>();
  for (const b of (bookings ?? []) as unknown as B[]) {
    if (b.google_event_id) seen.add(b.google_event_id);
    day(istDay(b.starts_at)).calls.push({ key: b.id, bookingId: b.id, clientId: b.client_id, name: b.clients?.name ?? "Client", label: callLabel(b.call_type), startsAt: b.starts_at, meetLink: b.meet_link });
  }

  // Calls put on Google Calendar directly
  let googleError: string | null = null;
  if (admin) {
    try {
      const byName = new Map(((clients ?? []) as { id: string; name: string }[]).map((c) => [c.name.trim().toLowerCase(), c]));
      const { events } = await listEvents(admin, new Date(`${addDays(from, -1)}T18:30:00Z`), new Date(`${to}T18:30:00Z`));
      for (const e of events) {
        if (e.status === "cancelled" || seen.has(e.id) || !e.start.dateTime) continue;
        const m = e.summary?.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
        const c = m && byName.get(m[2].trim().toLowerCase());
        if (!m || !c) continue;
        day(istDay(e.start.dateTime)).calls.push({ key: e.id, bookingId: null, clientId: c.id, name: c.name, label: m[1] || "Call", startsAt: e.start.dateTime, meetLink: e.hangoutLink ?? null });
      }
    } catch (e) {
      googleError = (e as Error).message;
    }
  }

  for (const d of Array.from(days.values())) {
    d.calls.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    d.plans.sort((a, b) => a.name.localeCompare(b.name));
  }
  return { days, googleError };
}
