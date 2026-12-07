import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { listEvents } from "@/lib/google";
import { findSlots, type SlotRules } from "@/lib/slots";

export type CallType = {
  code: string;
  label: string;
  duration_minutes: number;
  calendar_title: string;
  buffer_minutes: number;
  min_notice_hours: number;
  cancel_notice_hours: number;
  client_statuses: string[];
  sort_order: number;
};
export type BookingSettings = { available_title: string; slot_step_minutes: number; max_days_ahead: number };

export const CALL_TYPE_COLS = "code, label, duration_minutes, calendar_title, buffer_minutes, min_notice_hours, cancel_notice_hours, client_statuses, sort_order";

export async function loadConfig(admin: Admin) {
  const [{ data: types }, { data: settings }] = await Promise.all([
    admin.from("call_types").select(CALL_TYPE_COLS).order("sort_order"),
    admin.from("booking_settings").select("available_title, slot_step_minutes, max_days_ahead").maybeSingle(),
  ]);
  return {
    types: (types ?? []) as CallType[],
    settings: (settings ?? { available_title: "Available", slot_step_minutes: 10, max_days_ahead: 14 }) as BookingSettings,
  };
}

export function rulesFor(t: CallType, s: BookingSettings, coach = false): SlotRules {
  return {
    durationMinutes: t.duration_minutes,
    bufferMinutes: t.buffer_minutes,
    minNoticeHours: coach ? 0 : t.min_notice_hours,
    stepMinutes: s.slot_step_minutes,
    maxDaysAhead: s.max_days_ahead,
    availableTitle: s.available_title,
  };
}

/** Free slots for one call type, straight from the calendar and the bookings table. */
export async function slotsFor(admin: Admin, t: CallType, s: BookingSettings, opts: { ignoreBookingId?: string; coach?: boolean } = {}) {
  const now = Date.now();
  const until = new Date(now + (s.max_days_ahead + 1) * 86400000);
  const [{ events, timeZone }, { data: booked }] = await Promise.all([
    listEvents(admin, new Date(now), until),
    admin.from("bookings").select("id, starts_at, ends_at, google_event_id").eq("status", "booked").gte("ends_at", new Date(now).toISOString()),
  ]);
  const ignore = (booked ?? []).find((b) => b.id === opts.ignoreBookingId);
  const extraBusy = (booked ?? [])
    .filter((b) => b.id !== opts.ignoreBookingId)
    .map((b) => ({ start: Date.parse(b.starts_at), end: Date.parse(b.ends_at) }));
  const slots = findSlots(events, timeZone, rulesFor(t, s, opts.coach), { now, extraBusy, ignoreEventId: ignore?.google_event_id ?? undefined });
  const availableBlocks = events.filter((e) => (e.summary ?? "").trim().toLowerCase() === s.available_title.trim().toLowerCase()).length;
  return { slots, calendarTimeZone: timeZone, availableBlocks };
}

export function titleFor(t: CallType, clientName: string) {
  return t.calendar_title.replace("{name}", clientName);
}

export function fmtWhen(iso: string | number, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));
}

/**
 * Onboarding calls differ by pathway (ONBOARDING-PLAN.md): clients on the old
 * steps book the onboarding and assessment calls; clients on the new ones book
 * the Start call (and an optional hello call).
 */
const V1_ONLY = ["onboarding", "assessment"];
const V2_ONLY = ["start", "hello"];
const AFTER_ASSESSMENTS = ["assessment", "start"];
const ONBOARDING_STATUSES = ["waitlisted", "onboarded", "pre_assessment", "in_assessment", "post_assessment"];
export function pathwayAllows(code: string, status: string, pathway: string | null | undefined, opts: { rescheduling?: boolean } = {}) {
  // The assessment / Start call opens once every assessment is in (Chirag, 7 Dec):
  // booking it in Pre-Assessment let clients book before doing any tests. A call
  // booked before this rule can still be moved.
  if (status === "pre_assessment" && AFTER_ASSESSMENTS.includes(code) && !opts.rescheduling) return false;
  if (!ONBOARDING_STATUSES.includes(status)) return !V2_ONLY.includes(code);
  return pathway === "v1" ? !V2_ONLY.includes(code) : !V1_ONLY.includes(code);
}
