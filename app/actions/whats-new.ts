"use server";

// Chirag's "Tell clients" button: one notification about What's new to every
// client on the app. Skips anyone whose phone already got it, so pressing it
// again only retries the ones it didn't reach (2026-12-03: the first send
// failed on iPhones, and "once" had already marked them as told).

import { requireCoach } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyUser } from "@/lib/notify";
import { WHATS_NEW_PUSH_TITLE as TITLE, whatsNewTargets } from "@/lib/whats-new-targets";

export async function announceWhatsNew() {
  await requireCoach();
  const admin = createAdminClient();
  if (!admin) throw new Error("The server can't send notifications (service key missing).");
  const { all, todo, reached } = await whatsNewTargets(admin);
  const out = { clients: all.length, alreadyReached: reached.length, notified: 0, notReached: [] as string[] };
  for (const c of todo) {
    const r = await notifyUser(admin, c.auth_user_id, "messages", {
      title: TITLE,
      body: "Send all your videos at once, a bell when your rest is up, your targets filled in, and more.",
      url: "/whats-new",
      tag: "whats-new",
    });
    if (r.push > 0) out.notified++;
    else out.notReached.push(c.name);
  }
  return out;
}
