import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { notifyUser } from "@/lib/notify";

// Messages to the client as Chirag moves them along, shared by his buttons
// and by publishing Week 1.

export async function tellClient(admin: Admin, clientId: string, once: string, title: string, body: string, url = "/start") {
  const { data: c } = await admin.from("clients").select("name, auth_user_id").eq("id", clientId).single();
  if (!c?.auth_user_id) return;
  const first = (c.name as string).trim().split(/\s+/)[0];
  await notifyUser(admin, c.auth_user_id as string, "reminders", { title, body, url, tag: once }, {
    once,
    emailNow: { subject: title, lines: [`Hi ${first},`, body], button: "Open the app" },
  }).catch(() => {});
}

/** The plan is ready: they're asked to subscribe, and Week 1 opens once they have. */
export async function markPlanReady(admin: Admin, clientId: string) {
  const t = new Date().toISOString();
  await admin.from("onboarding").update({ plan_ready_at: t, updated_at: t }).eq("client_id", clientId).is("plan_ready_at", null);
  await tellClient(admin, clientId, `onb-plan-ready:${clientId}`, "Your plan is ready", "Subscribe in the app to start, and your Week 1 opens straight away.");
}
