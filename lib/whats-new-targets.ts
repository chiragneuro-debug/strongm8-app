import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { WHATS_NEW_VERSION } from "@/lib/whats-new";

// Who the What's new notification is for, and whose phone has already had it
// (from the notifications log, so a failed send can simply be retried).

export const WHATS_NEW_PUSH_TITLE = "New in the StrongM8 app";

type Target = { id: string; name: string; auth_user_id: string };

/** Clients on the app, and which of them a phone has already received it for. */
export async function whatsNewTargets(admin: Admin) {
  const [{ data }, { data: got }] = await Promise.all([
    admin.from("clients").select("id, name, auth_user_id").eq("status", "active").eq("app_access", true).not("auth_user_id", "is", null),
    admin.from("notifications_sent").select("user_id").eq("title", WHATS_NEW_PUSH_TITLE).eq("outcome", "push").gte("created_at", `${WHATS_NEW_VERSION}T00:00:00Z`),
  ]);
  const reached = new Set((got ?? []).map((r) => r.user_id as string));
  const all = (data ?? []) as Target[];
  return { all, todo: all.filter((c) => !reached.has(c.auth_user_id)), reached: all.filter((c) => reached.has(c.auth_user_id)) };
}

