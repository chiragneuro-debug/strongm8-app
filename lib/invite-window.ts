import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { coachUserIds, notifyUser, sendEmail } from "@/lib/notify";
import { INVITE_HOURS, REMIND_HOURS_LEFT } from "@/lib/waitlist-queue";

type Lead = {
  id: string; name: string; email: string; client_id: string | null; status: string;
  invited_at: string | null; invite_expires_at: string | null; signed_up_at: string | null;
  invite_reminded_at: string | null; outcome_notified_at: string | null;
};

/**
 * From the 15-minute cron: the 48-hour sign-up window.
 *  - 24 hours left: one email to the person.
 *  - Window over with no sign-in: the place is released (lead 'expired', the
 *    client record switched off), the person is emailed that they can rejoin,
 *    and Chirag is told he can approve the next person.
 *  - Signed in: Chirag is told he can approve the next person straight away.
 */
export async function inviteWindows(admin: Admin) {
  const { data } = await admin
    .from("waitlist_leads")
    .select("id, name, email, client_id, status, invited_at, invite_expires_at, signed_up_at, invite_reminded_at, outcome_notified_at")
    .in("status", ["approved", "expired"])
    .not("invited_at", "is", null)
    .is("outcome_notified_at", null);
  const leads = (data ?? []) as Lead[];
  if (!leads.length) return 0;
  const { count: waiting } = await admin.from("waitlist_leads").select("id", { count: "exact", head: true }).eq("status", "new");
  const next = (waiting ?? 0) > 0 ? "You can approve the next person on the waitlist." : "Nobody is waiting on the waitlist right now.";
  const coaches = await coachUserIds(admin);
  const tellCoach = async (title: string, body: string, id: string) => {
    for (const uid of coaches) await notifyUser(admin, uid, "messages", { title, body, url: "/coach/waitlist", tag: `invite-${id}` }).catch(() => {});
  };
  const now = Date.now();
  let n = 0;
  for (const l of leads) {
    const first = l.name.trim().split(/\s+/)[0];
    if (l.signed_up_at) {
      await tellCoach(`${l.name} signed up`, next, l.id);
      await admin.from("waitlist_leads").update({ outcome_notified_at: new Date().toISOString() }).eq("id", l.id);
      n++;
      continue;
    }
    if (!l.invite_expires_at) continue;
    const msLeft = Date.parse(l.invite_expires_at) - now;
    if (msLeft <= 0) {
      // Release the place. Only a record that never signed in is switched off.
      await admin.from("waitlist_leads").update({ status: "expired", expired_at: new Date().toISOString(), outcome_notified_at: new Date().toISOString() }).eq("id", l.id).is("signed_up_at", null);
      if (l.client_id) await admin.from("clients").update({ status: "cancelled", app_access: false }).eq("id", l.client_id).is("auth_user_id", null).eq("status", "waitlisted");
      await sendEmail(
        l.email,
        "Your StrongM8 sign-up window has closed",
        [`Hi ${first},`, `Your ${INVITE_HOURS} hours to sign in have passed, so the place has gone to the next person on the waitlist. You're welcome to join the waitlist again.`, "Chirag"],
        "/join",
        "Join the waitlist again"
      ).catch(() => false);
      await tellCoach(`${l.name}'s sign-up window closed`, `They didn't sign in within ${INVITE_HOURS} hours. ${next}`, l.id);
      n++;
    } else if (msLeft <= REMIND_HOURS_LEFT * 3600000 && !l.invite_reminded_at) {
      const ok = await sendEmail(
        l.email,
        "Your StrongM8 place: about a day left",
        [`Hi ${first},`, "Your place at StrongM8 is waiting. Please sign in to the app with this email within the next day to keep it. After that it goes to the next person on the waitlist.", "Chirag"],
        "/login",
        "Open StrongM8"
      ).catch(() => false);
      await admin.from("waitlist_leads").update({ invite_reminded_at: new Date().toISOString() }).eq("id", l.id);
      if (ok) n++;
    }
  }
  return n;
}
