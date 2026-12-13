// Chirag doesn't work on StrongM8 on Sundays (India time): no notifications
// reach him that day, and a client who messages gets an automatic reply.

import type { Admin } from "@/lib/supabase/admin";

const COACH_TZ = "Asia/Kolkata";

/** True on Sunday in the coach's time zone. */
export function isCoachDayOff(now = new Date()) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: COACH_TZ }).format(now) === "Sun";
}

/** Start of today (midnight) in the coach's time zone, as an ISO time. */
export function coachDayStart(now = new Date()) {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: COACH_TZ }).format(now); // 2026-12-13
  return new Date(`${ymd}T00:00:00+05:30`).toISOString();
}

export const DAY_OFF_REPLY =
  "Hi! I'm not available on Sundays. I've got your message and I'll reply on Monday. – Chirag (automatic reply)";

/**
 * Sunday: a client who writes gets an automatic reply, once per Sunday, saying
 * Chirag will answer on Monday. Sent as a coach message so it shows in the chat.
 */
export async function dayOffReply(admin: Admin, clientId: string) {
  if (!isCoachDayOff()) return;
  const { data: sent } = await admin
    .from("messages")
    .select("id")
    .eq("client_id", clientId)
    .eq("sender", "coach")
    .eq("body", DAY_OFF_REPLY)
    .gte("created_at", coachDayStart())
    .limit(1);
  if (sent?.length) return;
  await admin.from("messages").insert({ client_id: clientId, sender: "coach", body: DAY_OFF_REPLY });
}
