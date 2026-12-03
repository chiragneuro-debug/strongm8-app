"use server";

// Tells the coach when a client sends their weekly check-in (which marks the
// week complete). The 15-minute cron sends the same notification for any
// check-in that reached the server another way (e.g. sent offline), and the
// "once" key makes sure the coach only ever gets one per check-in.

import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyCheckin } from "@/lib/checkin-notify";

export async function checkinSent(weekId: string) {
  const viewer = await getViewer();
  if (viewer?.role !== "client") return;
  const admin = createAdminClient();
  if (!admin) return;
  const { data } = await admin
    .from("weekly_feedback")
    .select("id, client_id, week_id, resistance_done, cardio_done, mobility_done, exercise_problems")
    .eq("client_id", viewer.client.id)
    .eq("week_id", weekId)
    .maybeSingle();
  if (data) await notifyCheckin(admin, data).catch((e) => console.error("checkin notify", (e as Error).message));
}
