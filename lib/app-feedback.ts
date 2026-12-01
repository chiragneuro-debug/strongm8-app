import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { coachUserIds, notifyUser } from "@/lib/notify";
import { localNow } from "@/lib/cycle";

// Beta feedback on the app itself, asked about a week after a client first uses it.

export const ASK_AFTER_DAYS = 7;

/** Records the first time a client opens the app (no-op afterwards). True the first time. */
export async function markFirstSeen(admin: Admin, clientId: string) {
  const { data } = await admin
    .from("clients")
    .update({ app_first_seen_at: new Date().toISOString() })
    .eq("id", clientId)
    .is("app_first_seen_at", null)
    .select("id, name");
  return (data ?? [])[0] as { id: string; name: string } | undefined;
}

/** Tells Chirag a client has just opened the app for the first time. */
export async function announceFirstSignIn(admin: Admin, client: { id: string; name: string }) {
  for (const uid of await coachUserIds(admin)) {
    await notifyUser(
      admin, uid, "messages",
      { title: `${client.name} is in the app`, body: "They just signed in for the first time.", url: `/coach/clients/${client.id}`, tag: `first-signin-${client.id}` },
      { once: `first-signin:${client.id}`, emailNow: { subject: `${client.name} signed in to the app`, lines: [`${client.name} just signed in to the StrongM8 app for the first time.`], button: "Open their page" } }
    ).catch(() => {});
  }
}

/** True once they've used the app for a week and haven't sent feedback yet. */
export async function feedbackDue(admin: Admin, clientId: string) {
  const [{ data: c }, { count }] = await Promise.all([
    admin.from("clients").select("app_first_seen_at").eq("id", clientId).single(),
    admin.from("app_feedback").select("id", { count: "exact", head: true }).eq("client_id", clientId),
  ]);
  const first = c?.app_first_seen_at as string | null;
  return !!first && Date.now() - Date.parse(first) >= ASK_AFTER_DAYS * 86400000 && (count ?? 0) === 0;
}

/** Hourly: one notification per client, between 10:00 and 20:00 their time. */
export async function askForFeedback(admin: Admin) {
  const cutoff = new Date(Date.now() - ASK_AFTER_DAYS * 86400000).toISOString();
  const { data: clients } = await admin
    .from("clients")
    .select("id, name, timezone, auth_user_id")
    .eq("status", "active")
    .not("auth_user_id", "is", null)
    .eq("app_access", true)
    .lte("app_first_seen_at", cutoff);
  let asked = 0;
  for (const c of clients ?? []) {
    const hour = localNow((c.timezone as string) || "Asia/Kolkata").hour;
    if (hour < 10 || hour >= 20) continue;
    const { count } = await admin.from("app_feedback").select("id", { count: "exact", head: true }).eq("client_id", c.id);
    if ((count ?? 0) > 0) continue;
    const r = await notifyUser(
      admin, c.auth_user_id as string, "reminders",
      { title: "How's the app working for you?", body: "You've been using it a week. Tell Chirag what works and what doesn't: it takes a minute.", url: "/app-feedback", tag: "app-feedback" },
      { once: `app-feedback:${c.id}` }
    ).catch(() => null);
    if (r?.push) asked++;
  }
  return { asked };
}
