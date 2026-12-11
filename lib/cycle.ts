import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { draftNextWeek, waitsForPlan } from "@/lib/week-draft";
import { clientPhase } from "@/lib/phase-reviews";
import { coachUserIds, notifyUser, settingsFor } from "@/lib/notify";
import { aiConfigured } from "@/lib/ai/claude";
import { lastWeekEmpty, notifyCoach as notifyCoachTask, reviewWeek } from "@/lib/ai/tasks";
import { draftDuePhaseReviews } from "@/lib/ai/auto";

// The weekly cycle (Chirag, 2026-12-01). Every client's plan moves on strictly
// once a week. The plan day is the day their next week begins (current
// week's start date + 7).
//  - Day before, at the client's reminder hour: anyone who hasn't logged the
//    whole week or done the check-in is told the plan is due tomorrow.
//  - Until 12:00 on the plan day (client's time zone) they can finish logging
//    and tap "I'm done with this week", which makes the draft straight away.
//  - At 12:00 the draft is made anyway.
//  - Any time: logging every set + check-in + "I'm done" makes it at once.
//  - Unpaid for 2+ weeks (paid till 14+ days before the plan day, with a
//    Razorpay subscription on file): no draft until they pay.
// The draft comes with the AI review (none if nothing at all was logged the
// week before), and Chirag is told it's ready. Only
// clients who have signed in to the app take part.
// When the week that closed was the last of its phase (lib/phase-clock.ts),
// the phase review is drafted too and Chirag is told it's due.
// A draft is built from the saved phase plan when one covers the week
// (lib/plan-week.ts). When a client's plan has run out and the review is due,
// the draft is a copy with no AI review and no "draft is ready": saving the
// next-phase plan rebuilds it, reviews it and sends that note.

export const CUTOFF_HOUR = 12;

/** The date Chirag moved a client's week to (week_start_moves, migration 0049), or null. */
export async function movedStart(sb: Pick<Admin, "from">, clientId: string, weekNumber: number): Promise<string | null> {
  const { data, error } = await sb.from("week_start_moves").select("starts_on").eq("client_id", clientId).eq("week_number", weekNumber).maybeSingle();
  return error ? null : ((data?.starts_on as string | undefined) ?? null);
}

export function addDays(date: string, n: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function localNow(tz: string, at = new Date()) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

export type CycleState = {
  clientId: string;
  weekId: string;
  weekNumber: number;
  planDay: string;
  allLogged: boolean;
  feedbackDone: boolean;
  completedAt: string | null;
  nextExists: boolean;
  blocked: boolean;
  paidTill: string | null;
  /** From the start of the day before the plan day until the cut-off */
  windowOpen: boolean;
  /** The automatic draft is due now */
  due: boolean;
  /** The client may tap "I'm done with this week" */
  canFinish: boolean;
};

/** Pure decision, given the facts. Exported for tests. */
export function decide(f: {
  planDay: string; now: { date: string; hour: number }; allLogged: boolean; feedbackDone: boolean;
  completedAt: string | null; nextExists: boolean; hasSubscription: boolean; paidTill: string | null;
}) {
  const blocked = f.hasSubscription && !!f.paidTill && f.paidTill <= addDays(f.planDay, -14);
  const pastCutoff = f.now.date > f.planDay || (f.now.date === f.planDay && f.now.hour >= CUTOFF_HOUR);
  const windowOpen = !pastCutoff && f.now.date >= addDays(f.planDay, -1);
  const due = !f.nextExists && !blocked && (!!f.completedAt || pastCutoff);
  const canFinish = !f.nextExists && !f.completedAt && f.feedbackDone && (f.allLogged || windowOpen);
  return { blocked, windowOpen, due, canFinish };
}

/** Where a client is in the cycle, from their latest live week. Null when there's nothing to cycle. */
export async function cycleState(admin: Admin, clientId: string, tz: string): Promise<CycleState | null> {
  // The active program's weeks, in one round trip
  const { data: weeks, error } = await admin
    .from("weeks")
    .select("id, week_number, status, start_date, client_completed_at, programs!inner ( client_id, is_active )")
    .eq("programs.client_id", clientId)
    .eq("programs.is_active", true)
    .order("week_number");
  if (error) throw new Error(error.message);
  const live = (weeks ?? []).filter((w) => w.status === "live");
  const L = live[live.length - 1];
  if (!L?.start_date) return null;
  const nextExists = (weeks ?? []).some((w) => w.week_number > L.week_number);

  const [{ data: sessions }, { data: fb }, { data: client }, { count: subs }, moved] = await Promise.all([
    admin.from("sessions").select("id, exercise_prescriptions ( id, prescribed_sets, added_by_client )").eq("week_id", L.id),
    admin.from("weekly_feedback").select("id").eq("client_id", clientId).eq("week_id", L.id).maybeSingle(),
    admin.from("clients").select("paid_till, billing_mode").eq("id", clientId).single(),
    admin.from("subscriptions").select("id", { count: "exact", head: true }).eq("client_id", clientId),
    movedStart(admin, clientId, L.week_number + 1),
  ]);
  type S = { id: string; exercise_prescriptions: { id: string; prescribed_sets: number | null; added_by_client: boolean }[] };
  const ss = (sessions ?? []) as S[];
  const exIds = ss.flatMap((s) => s.exercise_prescriptions.filter((e) => !e.added_by_client).map((e) => e.id));
  const [{ data: sets }, { data: marked }] = await Promise.all([
    exIds.length ? admin.from("logged_sets").select("exercise_prescription_id").in("exercise_prescription_id", exIds) : Promise.resolve({ data: [] as { exercise_prescription_id: string }[] }),
    ss.length ? admin.from("session_completions").select("session_id").eq("client_id", clientId).in("session_id", ss.map((s) => s.id)) : Promise.resolve({ data: [] as { session_id: string }[] }),
  ]);
  const count = new Map<string, number>();
  for (const r of sets ?? []) count.set(r.exercise_prescription_id, (count.get(r.exercise_prescription_id) ?? 0) + 1);
  const markedIds = new Set((marked ?? []).map((m) => m.session_id));
  // Same rule as the client's screens: every planned set logged, or marked complete
  const allLogged =
    ss.length > 0 &&
    ss.every((s) => {
      const ex = s.exercise_prescriptions.filter((e) => !e.added_by_client);
      const total = ex.reduce((n, e) => n + (e.prescribed_sets ?? 1), 0);
      const logged = ex.reduce((n, e) => n + Math.min(count.get(e.id) ?? 0, e.prescribed_sets ?? 1), 0);
      return markedIds.has(s.id) || (total > 0 && logged >= total);
    });

  // The day the next week begins: 7 days on, unless Chirag moved its start day
  const planDay = moved ?? addDays(L.start_date, 7);
  const facts = {
    planDay, now: localNow(tz), allLogged, feedbackDone: !!fb, completedAt: L.client_completed_at as string | null,
    nextExists, hasSubscription: (subs ?? 0) > 0 || client?.billing_mode === "manual", paidTill: (client?.paid_till as string | null) ?? null,
  };
  return { clientId, weekId: L.id, weekNumber: L.week_number, planDay, allLogged, feedbackDone: !!fb, completedAt: facts.completedAt, nextExists, paidTill: facts.paidTill, ...decide(facts) };
}

async function notifyCoach(admin: Admin, once: string, title: string, body: string, url: string) {
  for (const uid of await coachUserIds(admin)) {
    await notifyUser(admin, uid, "messages", { title, body, url, tag: once }, { once, emailNow: { subject: title, lines: [body], button: "Open" } }).catch(() => {});
  }
}

/** Makes next week's draft (once), then the AI review, then tells Chirag. */
export async function makeDraft(admin: Admin, clientId: string, name: string, weekId: string, weekNumber: number) {
  // Never two drafts: if a later week exists already, do nothing
  const { data: w } = await admin.from("weeks").select("program_id").eq("id", weekId).single();
  const { count } = await admin.from("weeks").select("id", { count: "exact", head: true }).eq("program_id", w!.program_id).gt("week_number", weekNumber);
  if ((count ?? 0) > 0) return null;
  const newId = await draftNextWeek(admin, weekId);
  // A client on phase plans whose plan ran out with this week: the draft is a copy that the
  // next-phase plan rebuilds (lib/plan-week.ts). It gets its AI review and "draft is ready"
  // then; until then the phase review's own note is the one Chirag gets.
  if (!(await holdsForReview(admin, clientId, newId))) await reviewAndNotify(admin, clientId, name, newId, weekNumber + 1);
  // If the week that just closed was the last of its phase, its review is due now
  await draftDuePhaseReviews(admin, { clientId }).catch(() => []);
  return newId;
}

/** The draft waits for the next-phase plan, and the phase review that makes it is due. */
async function holdsForReview(admin: Admin, clientId: string, draftId: string) {
  try {
    if (!(await waitsForPlan(admin, draftId))) return false;
    const { data: c } = await admin.from("clients").select("timezone").eq("id", clientId).maybeSingle();
    return !!(await clientPhase(admin, clientId, (c?.timezone as string | null) ?? null)).due;
  } catch {
    return false;
  }
}

/**
 * The AI review of a new draft (when set up), then a note to Chirag. The
 * review is queued at half price; the note goes out when it's done (or with
 * "Review it and publish." if it fails).
 */
export async function reviewAndNotify(admin: Admin, clientId: string, name: string, draftId: string, draftNumber: number) {
  const first = name.trim().split(/\s+/)[0];
  const n = {
    key: `cycle-draft:${draftId}`,
    title: `${first}'s Week ${draftNumber} draft is ready`,
    body: "The AI review is done. Check it and publish.",
    bodyIfFailed: "Review it and publish.",
    url: `/coach/clients/${clientId}/weeks/${draftId}`,
  };
  // Nothing logged last week: no automatic review; Chirag can run it himself
  if (aiConfigured() && (await lastWeekEmpty(admin, draftId).catch(() => false))) {
    await notifyCoachTask(admin, { ...n, body: "Nothing was logged last week, so there's no AI review. Run it yourself if you want one." });
    return;
  }
  if (aiConfigured()) {
    try {
      await reviewWeek(admin, draftId, { batch: true, notify: n });
      return;
    } catch {
      // the draft is still there; Chirag can ask for the review again
    }
  }
  await notifyCoachTask(admin, n, true);
}

/**
 * Coaching resumes after a pause on `restartOn` (YYYY-MM-DD). If the next week
 * would otherwise start before then, the weeks after the last live one move to
 * start on that date (one draft per week after it); with no draft yet, one is
 * made now, so the weekly cycle doesn't draft a week dated in the past.
 * Returns the draft to review in the background, if one was made.
 */
export async function restartWeeks(admin: Admin, clientId: string, restartOn: string) {
  const { data: weeks, error } = await admin
    .from("weeks")
    .select("id, week_number, status, start_date, programs!inner ( client_id, is_active )")
    .eq("programs.client_id", clientId)
    .eq("programs.is_active", true)
    .order("week_number");
  if (error) throw new Error(error.message);
  const all = (weeks ?? []) as { id: string; week_number: number; status: string; start_date: string | null }[];
  const live = all.filter((w) => w.status === "live");
  const L = live[live.length - 1];
  if (!L?.start_date || addDays(L.start_date, 7) >= restartOn) return { moved: 0, draft: null as null | { id: string; number: number } };
  const later = all.filter((w) => w.week_number > L.week_number);
  if (later.length) {
    for (const [i, w] of later.entries()) {
      const { error: e } = await admin.from("weeks").update({ start_date: addDays(restartOn, 7 * i) }).eq("id", w.id);
      if (e) throw new Error(e.message);
    }
    return { moved: later.length, draft: null };
  }
  const id = await draftNextWeek(admin, L.id);
  const { error: e } = await admin.from("weeks").update({ start_date: restartOn }).eq("id", id);
  if (e) throw new Error(e.message);
  return { moved: 1, draft: { id, number: L.week_number + 1 } };
}

/** The hourly job: reminders, payment holds and drafts for every client on the app. */
export async function runWeeklyCycle(admin: Admin) {
  const out = { reminded: 0, onHold: 0, drafted: 0, errors: [] as string[] };
  const { data: clients } = await admin
    .from("clients")
    .select("id, name, timezone, auth_user_id")
    .eq("status", "active")
    .not("auth_user_id", "is", null)
    .eq("app_access", true);
  const list = (clients ?? []) as { id: string; name: string; timezone: string | null; auth_user_id: string }[];
  const settings = await settingsFor(admin, list.map((c) => c.auth_user_id));
  const drafts: Promise<unknown>[] = [];

  for (const c of list) {
    try {
      const tz = c.timezone || "Asia/Kolkata";
      const st = await cycleState(admin, c.id, tz);
      if (!st || st.nextExists) continue;
      const now = localNow(tz);
      const first = c.name.trim().split(/\s+/)[0];

      if (st.blocked) {
        out.onHold++;
        await notifyUser(
          admin, c.auth_user_id, "reminders",
          { title: "Your next week is on hold", body: "Your payments haven't gone through for 2 weeks. Pay to continue your plan.", url: "/today", tag: "plan-hold" },
          { once: `plan-hold:${st.weekId}`, emailNow: { subject: "Your next week is on hold", lines: [`Hi ${first},`, "Your weekly payments haven't gone through for 2 weeks, so your next week's plan is on hold. Pay in the app and it continues straight away."], button: "Pay now" } }
        ).catch(() => {});
        if (now.date >= st.planDay)
          await notifyCoach(admin, `cycle-hold:${st.weekId}`, `${first}'s next week is on hold`, `Unpaid for 2+ weeks (paid till ${st.paidTill}). No draft until they pay.`, `/coach/payments`);
        continue;
      }

      // Reminder: the day before, at their reminder hour, if the week isn't fully logged
      const reminderHour = settings.get(c.auth_user_id)?.reminder_hour ?? 19;
      if (!st.completedAt && now.date === addDays(st.planDay, -1) && now.hour >= reminderHour && !(st.allLogged && st.feedbackDone)) {
        const missing = [!st.allLogged && "log the rest of this week's sessions", !st.feedbackDone && "do your weekly check-in"].filter(Boolean).join(" and ");
        const r = await notifyUser(
          admin, c.auth_user_id, "reminders",
          { title: "Your next week's plan is due tomorrow", body: `Please ${missing} before 12:00 tomorrow, then tap "I'm done with this week".`, url: "/today", tag: "plan-due" },
          { once: `plan-due:${st.weekId}` }
        ).catch(() => null);
        if (r && (r.push || r.email)) out.reminded++;
      }

      if (st.due) {
        drafts.push(
          makeDraft(admin, c.id, c.name, st.weekId, st.weekNumber)
            .then((id) => { if (id) out.drafted++; })
            .catch((e) => out.errors.push(`${c.name}: ${e instanceof Error ? e.message : String(e)}`))
        );
      }
    } catch (e) {
      out.errors.push(`${c.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  await Promise.all(drafts);
  return out;
}
