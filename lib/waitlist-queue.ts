import "server-only";
import type { Admin } from "@/lib/supabase/admin";

// The waitlist queue: places, the wait estimate and the 48-hour sign-up window
// (Chirag, 2026-12-09). The window starts when he marks the WhatsApp invite as
// sent; if they haven't signed in by then, the place goes and they rejoin at the back.

export const INVITE_HOURS = 48;
export const REMIND_HOURS_LEFT = 24;
export const EXTEND_HOURS = 24;
const DAY = 86400000;

export type Settings = { max_open_invites: number; days_per_spot: number | null };

export async function waitlistSettings(admin: Admin): Promise<Settings> {
  const { data } = await admin.from("waitlist_settings").select("max_open_invites, days_per_spot").eq("id", true).maybeSingle();
  return { max_open_invites: data?.max_open_invites ?? 1, days_per_spot: data?.days_per_spot != null ? Number(data.days_per_spot) : null };
}

/** Approved, onboarding fee not paid yet, and the window hasn't ended (or hasn't started: the invite isn't marked sent). */
export async function openInvites(admin: Admin) {
  const { data } = await admin
    .from("waitlist_leads")
    .select("id, name, invited_at, invite_expires_at")
    .eq("status", "approved")
    .is("signed_up_at", null)
    .order("decided_at");
  const now = Date.now();
  return ((data ?? []) as { id: string; name: string; invited_at: string | null; invite_expires_at: string | null }[]).filter(
    (l) => !l.invite_expires_at || Date.parse(l.invite_expires_at) > now
  );
}

/** Their place: the people still waiting who joined before them, plus one. */
export async function positionOf(admin: Admin, createdAt: string) {
  const { count } = await admin.from("waitlist_leads").select("id", { count: "exact", head: true }).eq("status", "new").lt("created_at", createdAt);
  return (count ?? 0) + 1;
}

/**
 * A rough wait, from how often places have actually been taken up (people who
 * paid the onboarding fee) in the last 60 days. With fewer than 3 of those, Chirag's own
 * "days per spot" number if he's set one; otherwise no estimate at all.
 */
export async function waitEstimate(admin: Admin, position: number, days_per_spot: number | null): Promise<{ text: string; basis: "history" | "set" } | null> {
  const since = new Date(Date.now() - 60 * DAY).toISOString();
  const { count } = await admin.from("waitlist_leads").select("id", { count: "exact", head: true }).eq("status", "approved").not("signed_up_at", "is", null).gte("signed_up_at", since).not("invited_at", "is", null);
  let perSpot: number | null = null;
  let basis: "history" | "set" = "history";
  if ((count ?? 0) >= 3) perSpot = 60 / (count as number);
  else if (days_per_spot) {
    perSpot = days_per_spot;
    basis = "set";
  }
  if (!perSpot) return null;
  const days = position * perSpot;
  if (days <= 10) return { text: "about a week or two", basis };
  const lo = Math.max(2, Math.round((days * 0.7) / 7));
  const hi = Math.max(lo + 1, Math.round((days * 1.4) / 7));
  return { text: lo >= 9 ? `about ${Math.round(lo / 4.3)} to ${Math.max(Math.round(lo / 4.3) + 1, Math.round(hi / 4.3))} months` : `about ${lo} to ${hi} weeks`, basis };
}

export const hoursLeft = (expires: string) => Math.max(0, Math.round((Date.parse(expires) - Date.now()) / 3600000));
