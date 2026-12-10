import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { cancelSubscription, pauseSubscription, razorpayConfigured, resumeSubscription } from "@/lib/razorpay";
import { billingState, mainSubscription, saveSubscription, SUB_COLS, type SubRow } from "@/lib/billing";
import { deleteEvent } from "@/lib/google";
import { coachUserIds, notifyUser } from "@/lib/notify";
import { fmtWhen, loadConfig } from "@/lib/booking";
import { cycleState, localNow, restartWeeks, reviewAndNotify } from "@/lib/cycle";
import { addDays, allowance, blocker, lastDayFor, PAUSE_COLS, REMIND_DAYS, type PauseRow } from "@/lib/pause";
import { niceDate } from "@/lib/dates";

// Server side of breaks from training (rules in lib/pause.ts). Used by the
// client's Take a break card, the coach's Pause/Resume, and the cron.

export async function pausesOf(admin: Admin, clientId: string) {
  // Throws if the table can't be read (e.g. migration 0038 not run yet), so
  // the Take a break card stays hidden and nothing touches Razorpay
  const { data, error } = await admin.from("pauses").select(PAUSE_COLS).eq("client_id", clientId).order("started_on", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as PauseRow[];
}

export async function logEvent(admin: Admin, event: string, payload: Record<string, unknown>) {
  await admin.from("billing_events").insert({ id: `${event}:${payload.client_id}:${Date.now()}`, event, payload }).then(() => {}, () => {});
}

export async function tellCoach(admin: Admin, once: string, title: string, body: string, url: string) {
  for (const uid of await coachUserIds(admin)) {
    await notifyUser(admin, uid, "messages", { title, body, url, tag: once }, { once, emailNow: { subject: title, lines: [body], button: "Open" } }).catch(() => {});
  }
}

function razorpayError(e: unknown, action: "pause" | "resume" | "cancel") {
  const m = (e as Error).message ?? String(e);
  if (/not enabled|feature/i.test(m)) return new Error(`Razorpay hasn't switched on ${action === "pause" ? "pausing" : action === "resume" ? "resuming" : "cancelling"} subscriptions for this account. (${m})`);
  return new Error(`Razorpay wouldn't ${action} the subscription: ${m}`);
}

/**
 * Stops the money: pauses the live Razorpay subscription and cancels any
 * new-price subscription waiting to start (it would charge when it starts,
 * and a waiting one can't be paused). Manual UPI clients have nothing to stop.
 */
export async function pausePayments(admin: Admin, clientId: string) {
  const [{ data: c }, { data: subs }] = await Promise.all([
    admin.from("clients").select("billing_mode").eq("id", clientId).single(),
    admin.from("subscriptions").select(SUB_COLS).eq("client_id", clientId),
  ]);
  if (c?.billing_mode === "manual") return { razorpay: "manual" as const, main: null as SubRow | null, cancelled: [] as string[] };
  const rows = (subs ?? []) as SubRow[];
  const live = rows.filter((s) => s.status === "active" && s.razorpay_subscription_id).sort((a, b) => (b.start_at ?? b.created_at).localeCompare(a.start_at ?? a.created_at))[0];
  const main = live ?? mainSubscription(rows);
  let razorpay: "paused" | "none" | "left" = main ? "left" : "none";
  if (live) {
    if (!razorpayConfigured()) throw new Error("Payments aren't set up on the server yet. Please message Chirag in Chat.");
    try {
      await saveSubscription(admin, await pauseSubscription(live.razorpay_subscription_id!), clientId);
    } catch (e) {
      throw razorpayError(e, "pause");
    }
    razorpay = "paused";
  }
  const cancelled: string[] = [];
  for (const s of rows.filter((s) => s.status === "authenticated" && s.razorpay_subscription_id && s.id !== live?.id)) {
    try {
      await saveSubscription(admin, await cancelSubscription(s.razorpay_subscription_id!, false), clientId);
      cancelled.push(s.razorpay_subscription_id!);
    } catch {
      /* left for Chirag: said in the coach notice */
    }
  }
  return { razorpay, main, cancelled };
}

/** Starts the paused Razorpay subscription again, if there is one. */
export async function resumePayments(admin: Admin, clientId: string) {
  const { data: subs } = await admin.from("subscriptions").select(SUB_COLS).eq("client_id", clientId);
  const paused = ((subs ?? []) as SubRow[])
    .filter((s) => s.status === "paused" && s.razorpay_subscription_id)
    .sort((a, b) => (b.start_at ?? b.created_at).localeCompare(a.start_at ?? a.created_at))[0];
  if (!paused) return { razorpay: "none" as const, method: null as string | null };
  try {
    await saveSubscription(admin, await resumeSubscription(paused.razorpay_subscription_id!), clientId);
  } catch (e) {
    const err = razorpayError(e, "resume");
    if (paused.payment_method === "upi") err.message += " If it was paused from a UPI app, it can only be resumed there.";
    throw err;
  }
  return { razorpay: "resumed" as const, method: paused.payment_method };
}

/** Cancels every booked call from now until `until` (inclusive), removing the calendar events. */
export async function cancelCallsUntil(admin: Admin, clientId: string, until: string) {
  const { data: rows } = await admin
    .from("bookings")
    .select("id, call_type, starts_at, google_event_id")
    .eq("client_id", clientId)
    .eq("status", "booked")
    .gte("starts_at", new Date().toISOString())
    .lt("starts_at", new Date(addDays(until, 1) + "T00:00:00+05:30").toISOString());
  const list = (rows ?? []) as { id: string; call_type: string; starts_at: string; google_event_id: string | null }[];
  if (!list.length) return [] as string[];
  const { types } = await loadConfig(admin);
  const out: string[] = [];
  for (const b of list) {
    if (b.google_event_id) await deleteEvent(admin, b.google_event_id).catch(() => {});
    await admin.from("bookings").update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancelled_by: "client", updated_at: new Date().toISOString() }).eq("id", b.id);
    out.push(`${types.find((t) => t.code === b.call_type)?.label ?? "Call"} on ${fmtWhen(b.starts_at, "Asia/Kolkata")}`);
  }
  return out;
}

/**
 * Coming back: payments start again, the next week moves to `restartOn`
 * (drafted now if there isn't one, with the AI review and Chirag told),
 * the client is active and the open pause is closed.
 */
export async function endPause(admin: Admin, clientId: string, name: string, restartOn: string, today: string, outcome: "resumed" | "coach_resumed" | "reactivated") {
  const pay = outcome === "reactivated" ? { razorpay: "none" as const, method: null } : await resumePayments(admin, clientId);
  const weeks = await restartWeeks(admin, clientId, restartOn);
  const { error } = await admin.from("clients").update({ status: "active" }).eq("id", clientId);
  if (error) throw new Error(error.message);
  if (outcome !== "reactivated") {
    await admin.from("pauses").update({ ended_on: today, outcome, restart_on: restartOn }).eq("client_id", clientId).is("ended_on", null);
  } else {
    const [last] = await pausesOf(admin, clientId);
    if (last) await admin.from("pauses").update({ outcome: "reactivated", restart_on: restartOn }).eq("id", last.id);
  }
  const review = weeks.draft ? reviewAndNotify(admin, clientId, name, weeks.draft.id, weeks.draft.number).catch(() => {}) : null;
  return { ...pay, moved: weeks.moved, draft: weeks.draft, review };
}

/**
 * The cron, every 15 minutes: reminders 7, 3 and 1 days before the last day of
 * a self-pause, and coaching ended for anyone still paused after it.
 */
export async function runPauses(admin: Admin) {
  const out = { reminded: 0, ended: 0, errors: [] as string[] };
  const { data } = await admin
    .from("pauses")
    .select("id, client_id, started_on, last_day, clients!inner ( name, status, timezone, auth_user_id )")
    .eq("by_client", true)
    .is("ended_on", null);
  type Row = { id: string; client_id: string; started_on: string; last_day: string; clients: { name: string; status: string; timezone: string | null; auth_user_id: string | null } };
  for (const p of (data ?? []) as unknown as Row[]) {
    const c = p.clients;
    const first = c.name.trim().split(/\s+/)[0];
    try {
      // Someone made them active another way (e.g. the coach): just close it
      if (c.status !== "paused") {
        await admin.from("pauses").update({ ended_on: localNow(c.timezone || "Asia/Kolkata").date, outcome: "coach_resumed" }).eq("id", p.id);
        continue;
      }
      const now = localNow(c.timezone || "Asia/Kolkata");
      const left = Math.round((Date.parse(p.last_day + "T12:00:00Z") - Date.parse(now.date + "T12:00:00Z")) / 86400000);
      const lastDay = niceDate(p.last_day, { weekday: true });

      if (left < 0) {
        await endCoaching(admin, p.client_id, p.id, addDays(p.last_day, 1));
        out.ended++;
        if (c.auth_user_id)
          await notifyUser(
            admin, c.auth_user_id, "messages",
            { title: "Your coaching has ended", body: `Your break ended on ${lastDay} without a restart, so your coaching and weekly payments have stopped. Message Chirag within 4 weeks to pick up where you left off.`, url: "/me", tag: "pause-ended" },
            { once: `pause-ended:${p.id}`, emailNow: { subject: "Your StrongM8 coaching has ended", lines: [`Hi ${first},`, `Your break ended on ${lastDay} and training didn't restart, so your coaching has been marked complete and your weekly subscription cancelled. You won't be charged again.`, "If you'd like to carry on, message Chirag in the app within 4 weeks and he can restart you where you left off. After that you'd go through onboarding again."], button: "Open the app" } }
          ).catch(() => {});
        await tellCoach(admin, `pause-ended:${p.id}`, `${first}'s coaching has ended`, `${first} didn't come back from their break by ${lastDay}. Marked Completed and the subscription cancelled. You can reactivate them until ${niceDate(addDays(p.last_day, 29))}.`, `/coach/clients/${p.client_id}`);
        continue;
      }

      if (REMIND_DAYS.includes(left) && now.hour >= 9 && c.auth_user_id) {
        const when = left === 1 ? "tomorrow" : `in ${left} days`;
        const r = await notifyUser(
          admin, c.auth_user_id, "messages",
          { title: left === 1 ? "Last day of your break tomorrow" : `Your break ends ${when}`, body: `Restart training by ${lastDay} or your coaching will end and your subscription will be cancelled. Tap to restart.`, url: "/me#break", tag: "pause-left" },
          { once: `pause-left:${p.id}:${left}`, emailNow: { subject: `Your StrongM8 break ends ${when}`, lines: [`Hi ${first},`, `Your break from training ends on ${lastDay}. Open the app and tap "Restart training" by then.`, "If you don't, your coaching will be marked complete and your weekly subscription cancelled."], button: "Restart training" } }
        ).catch(() => null);
        if (r && (r.push || r.email)) out.reminded++;
        if (left === 1) await tellCoach(admin, `pause-left:${p.id}:1`, `${first}'s break ends tomorrow`, `${first} hasn't restarted yet. Their coaching ends automatically after ${lastDay}.`, `/coach/clients/${p.client_id}`);
      }
    } catch (e) {
      out.errors.push(`${c.name}: ${(e as Error).message}`);
    }
  }
  return out;
}

/** Ends coaching (a lapsed break, or the coach's End coaching button): subscription cancelled, client Completed, any open pause closed. */
export async function endCoaching(admin: Admin, clientId: string, pauseId: string | null, endedOn: string) {
  const { data: subs } = await admin.from("subscriptions").select(SUB_COLS).eq("client_id", clientId);
  const stopped: string[] = [];
  const failed: string[] = [];
  for (const s of ((subs ?? []) as SubRow[]).filter((s) => ["paused", "active", "authenticated", "pending", "halted"].includes(s.status) && s.razorpay_subscription_id)) {
    try {
      await saveSubscription(admin, await cancelSubscription(s.razorpay_subscription_id!, false), clientId);
      stopped.push(s.razorpay_subscription_id!);
    } catch (e) {
      failed.push(`${s.razorpay_subscription_id}: ${(e as Error).message}`);
    }
  }
  await admin.from("clients").update({ status: "completed" }).eq("id", clientId);
  if (pauseId) await admin.from("pauses").update({ ended_on: endedOn, outcome: "completed" }).eq("id", pauseId);
  await logEvent(admin, "pause.ended", { client_id: clientId, pause_id: pauseId, cancelled: stopped, failed });
  if (failed.length) await tellCoach(admin, `pause-cancel-failed:${pauseId ?? clientId}:${endedOn}`, "Cancel a subscription in Razorpay", `Couldn't cancel when coaching ended: ${failed.join("; ")}. Please cancel it in the Razorpay Dashboard.`, `/coach/clients/${clientId}`);
  return { stopped, failed };
}

/** Everything the Take a break card needs, and the check before pausing. */
export async function pauseStatus(admin: Admin, clientId: string) {
  const { data: c } = await admin.from("clients").select("id, name, status, timezone, currency").eq("id", clientId).single();
  if (!c) throw new Error("Client not found.");
  const tz = c.timezone || "Asia/Kolkata";
  const today = localNow(tz).date;
  const [pauses, bill, cyc, { count: liveWeeks }] = await Promise.all([
    pausesOf(admin, clientId),
    billingState(admin, clientId, c.currency ?? "INR", today).catch(() => null),
    c.status === "active" ? cycleState(admin, clientId, tz).catch(() => null) : Promise.resolve(null),
    admin.from("weeks").select("id, programs!inner ( client_id )", { count: "exact", head: true }).eq("programs.client_id", clientId).eq("status", "live"),
  ]);
  const open = pauses.find((p) => !p.ended_on) ?? null;
  const a = allowance(pauses, today);
  const why = blocker({ status: c.status, open: !!open, owed: !!bill && (bill.overdue || bill.lapsed), hold: !!cyc?.blocked, liveWeeks: liveWeeks ?? 0, allowance: a });
  return { client: c as { id: string; name: string; status: string; timezone: string | null; currency: string | null }, today, pauses, open, allowance: a, blocker: why, lastDay: lastDayFor(today, a), manual: !!bill?.manual };
}
