import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { listEvents, type GEvent } from "@/lib/google";

// Calls clients (or Chirag) put straight on Google Calendar, like
// "Weekly Follow Up (Anish)", become app bookings, so they show in the app,
// get the 1-hour reminder, and follow moves and cancellations on the calendar
// (cron section 3). Matched by the client's email on the invite, else by the
// name in brackets (full name, or a first name only one client has); the call
// type by the rest of the title against each call type's calendar title.

export type ImportResult = { added: number; skipped: { title: string; when: string; why: string }[] };

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ").replace(/[-‐–]/g, " ");

export async function importCalendarCalls(admin: Admin, days = 28): Promise<ImportResult> {
  const now = Date.now();
  const [{ events }, { data: types }, { data: clients }, { data: linked }] = await Promise.all([
    listEvents(admin, new Date(now), new Date(now + days * 86400000)),
    admin.from("call_types").select("code, calendar_title"),
    admin.from("clients").select("id, name, email").not("status", "in", "(completed,cancelled)"),
    admin.from("bookings").select("google_event_id").not("google_event_id", "is", null).gte("ends_at", new Date(now - 86400000).toISOString()),
  ]);
  const have = new Set((linked ?? []).map((b) => b.google_event_id as string));
  const cs = (clients ?? []) as { id: string; name: string; email: string | null }[];
  const byEmail = new Map(cs.filter((c) => c.email).map((c) => [c.email!.trim().toLowerCase(), c]));
  const byName = new Map(cs.map((c) => [norm(c.name), c]));
  const firsts = new Map<string, typeof cs>();
  for (const c of cs) {
    const f = norm(c.name).split(" ")[0];
    firsts.set(f, [...(firsts.get(f) ?? []), c]);
  }
  const typeFor = (label: string) =>
    ((types ?? []) as { code: string; calendar_title: string }[]).find((t) => norm(t.calendar_title.replace(/\(?\{name\}\)?/, "")) === norm(label))?.code ?? null;

  const out: ImportResult = { added: 0, skipped: [] };
  for (const e of events as GEvent[]) {
    if (e.status === "cancelled" || have.has(e.id) || !e.start.dateTime || !e.end.dateTime) continue;
    const m = e.summary?.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
    if (!m) continue;
    const code = typeFor(m[1]);
    if (!code) continue; // not one of the app's call types
    const when = e.start.dateTime;
    const guest = (e.attendees ?? []).map((a) => (!a.self && a.email ? byEmail.get(a.email.toLowerCase()) : undefined)).find(Boolean);
    const sameFirst = firsts.get(norm(m[2])) ?? [];
    const c = guest ?? byName.get(norm(m[2])) ?? (sameFirst.length === 1 ? sameFirst[0] : undefined);
    if (!c) {
      out.skipped.push({ title: e.summary!, when, why: sameFirst.length > 1 ? "more than one client has that first name" : "no client with that name or email" });
      continue;
    }
    const { error } = await admin.from("bookings").insert({
      client_id: c.id, call_type: code, starts_at: new Date(when).toISOString(), ends_at: new Date(e.end.dateTime).toISOString(),
      google_event_id: e.id, meet_link: e.hangoutLink ?? null, title: e.summary, status: "booked",
    });
    if (error) {
      out.skipped.push({ title: e.summary!, when, why: error.message.includes("no_overlap") ? "overlaps another call already in the app" : error.message });
      continue;
    }
    have.add(e.id);
    out.added++;
  }
  return out;
}
