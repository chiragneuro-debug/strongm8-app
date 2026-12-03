"use server";

// Chirag's "Tell clients" button: one notification about What's new to every
// client on the app. Once per version per client, so a second press re-sends
// to nobody.

import { requireCoach } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyUser } from "@/lib/notify";
import { WHATS_NEW_VERSION } from "@/lib/whats-new";

export async function announceWhatsNew() {
  await requireCoach();
  const admin = createAdminClient();
  if (!admin) throw new Error("The server can't send notifications (service key missing).");
  const { data } = await admin
    .from("clients")
    .select("id, name, auth_user_id")
    .eq("status", "active")
    .eq("app_access", true)
    .not("auth_user_id", "is", null);
  const list = (data ?? []) as { id: string; name: string; auth_user_id: string }[];
  const out = { clients: list.length, notified: 0, notReached: [] as string[] };
  for (const c of list) {
    const r = await notifyUser(
      admin,
      c.auth_user_id,
      "messages",
      { title: "New in the StrongM8 app", body: "Send all your videos at once, your targets filled in, missed days you can fill in later, and more.", url: "/whats-new", tag: "whats-new" },
      { once: `whats-new-${WHATS_NEW_VERSION}` }
    );
    if (r.push > 0 || r.email) out.notified++;
    else out.notReached.push(c.name);
  }
  return out;
}
