import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { coachUserIds, notifyUser } from "@/lib/notify";

// The 2-week window from the onboarding call to the assessment call
// (Chirag, 2026-12-03). The client is reminded a week in, 3 days before and on
// the day; past it, Chirag decides on his Today screen: one more week, or pass
// the place to someone on the waitlist. The onboarding fee isn't refundable
// once paid (strongm8.com/refund_returns, 5 December 2026).

export const DEADLINE_DAYS = 14;
export const REFUND_URL = "https://strongm8.com/refund_returns";
const DAY = 86400000;

export const addDays = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to + "T12:00:00Z") - Date.parse(from + "T12:00:00Z")) / DAY);
export const fmtDay = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** Their local date for a timestamp. */
export function localDate(ts: string | Date, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ts));
}

export function deadlineFor(o: { assessment_deadline: string | null; onboarding_call_done_at: string | null }, tz: string) {
  if (o.assessment_deadline) return o.assessment_deadline;
  return o.onboarding_call_done_at ? addDays(localDate(o.onboarding_call_done_at, tz), DEADLINE_DAYS) : null;
}

type Row = {
  id: string; name: string; status: string; timezone: string; auth_user_id: string | null;
  onboarding: {
    fee_paid_at: string | null; registration_at: string | null; onboarding_call_done_at: string | null; assessment_deadline: string | null; assessments_done_at: string | null;
    pathway: string | null; level_confirmed_at: string | null; tests_at: string | null;
  } | null;
};

/**
 * From the 15-minute cron, at about 10 am the client's time: the deadline
 * reminders, and one nudge for a step that's been sitting for 2+ days. Each
 * message goes once (notification_log).
 */
export async function onboardingReminders(admin: Admin) {
  const { data } = await admin
    .from("clients")
    .select("id, name, status, timezone, auth_user_id, onboarding ( fee_paid_at, registration_at, onboarding_call_done_at, assessment_deadline, assessments_done_at, pathway, level_confirmed_at, tests_at )")
    .in("status", ["waitlisted", "onboarded", "pre_assessment", "in_assessment"]);
  const rows = (data ?? []) as unknown as Row[];
  const labs = await labsReminders(admin).catch(() => 0);
  if (!rows.length) return labs;
  const { data: booked } = await admin.from("bookings").select("client_id, call_type, starts_at").eq("status", "booked").gt("ends_at", new Date().toISOString()).in("client_id", rows.map((r) => r.id));
  const nextCall = new Map<string, { call_type: string; starts_at: string }>();
  for (const b of booked ?? []) if (!nextCall.has(b.client_id as string)) nextCall.set(b.client_id as string, b as { call_type: string; starts_at: string });

  let sent = labs;
  for (const c of rows) {
    const o = Array.isArray(c.onboarding) ? c.onboarding[0] : c.onboarding;
    if (!o || !c.auth_user_id) continue;
    const tz = c.timezone || "Asia/Kolkata";
    const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
    if (hour !== 10) continue;
    const today = localDate(new Date(), tz);
    const first = c.name.trim().split(/\s+/)[0];
    const call = nextCall.get(c.id);
    const tell = async (key: string, title: string, body: string, url = "/start") => {
      const r = await notifyUser(admin, c.auth_user_id!, "reminders", { title, body, url, tag: `onb-${c.id}` }, {
        once: `onb-${key}:${c.id}`,
        emailNow: { subject: title, lines: [`Hi ${first},`, body], button: "Open the app" },
      }).catch(() => null);
      if (r) sent++;
    };
    const since = (ts: string | null) => (ts ? daysBetween(localDate(ts, tz), today) : 0);

    const v2 = o.pathway !== "v1";
    const callName = v2 ? "Start call" : "assessment call";

    // A step that's been sitting
    if (c.status === "waitlisted" && o.fee_paid_at && !o.registration_at && since(o.fee_paid_at) >= 2)
      await tell("nudge-register", "Your “About you” form", v2 ? "It takes about 10 minutes. Then I check your level and your fitness tests open." : "It takes about 10 minutes, and then you can book your onboarding call.");
    if (v2 && c.status === "pre_assessment" && !o.tests_at && since(o.level_confirmed_at) >= 2)
      await tell("nudge-tests", "Your fitness tests", "About 45 minutes, in one go if you can. Once your assessments are all in, you can book your Start call.", "/start/tests");
    if (!v2 && c.status === "onboarded" && !call && since(o.registration_at) >= 2)
      await tell("nudge-book-onb", "Book your onboarding call", "Pick a time that suits you. Meanwhile you can start your food log and send your blood tests and recent workouts.", "/book");
    if (c.status === "in_assessment" && !call && since(o.assessments_done_at) >= 2)
      await tell("nudge-book-assess", `Book your ${callName}`, "Your assessments are done. Pick a time for us to go through them and agree your plan.", "/book");

    // The deadline (v1: 2 weeks from the onboarding call; v2: 1 week from the tests opening)
    if (c.status === "pre_assessment" || c.status === "in_assessment") {
      const dl = deadlineFor(o, tz);
      if (!dl) continue;
      const left = daysBetween(today, dl);
      const onTime = call?.call_type === (v2 ? "start" : "assessment") && localDate(call.starts_at, tz) <= dl;
      if (onTime) continue;
      const by = fmtDay(dl);
      // Still doing the assessments: the call can't be booked until they're in
      const pre = c.status === "pre_assessment";
      const url = pre ? "/start" : "/book";
      if (left === 7 && !v2)
        await tell(
          `dl7-${dl}`,
          "One week to your assessment call",
          pre
            ? `Your assessments and assessment call are due by ${by}. Please finish your assessments in the next few days: once they're all in, you can book the call.`
            : `Your assessment call is due by ${by}. Book it now so we keep your place.`,
          url
        );
      if (left === 3)
        await tell(
          `dl3-${dl}`,
          pre ? `3 days left for your assessments and ${callName}` : `3 days left to book your ${callName}`,
          v2
            ? `Please have your Start call by ${by}. If it isn't done by then, your place may be passed to someone on the waitlist (refund policy: ${REFUND_URL}).`
            : `Please have your assessment call by ${by}. If it isn't done by then, your place may be passed to someone on the waitlist. Under the refund policy, the onboarding fee isn't refundable after the onboarding call (${REFUND_URL}).`,
          url
        );
      if (left === 0)
        await tell(
          `dl0-${dl}`,
          `Today's the deadline for your ${callName}`,
          `${pre ? "Finish your assessments and book it today" : "Book it today"}, or message Chirag if you need more time. After today your place may be passed to someone on the waitlist (refund policy: ${REFUND_URL}).`,
          url
        );
      if (left === -1) {
        for (const uid of await coachUserIds(admin))
          await notifyUser(admin, uid, "messages", { title: `${c.name} missed the ${callName} deadline`, body: "Give one more week, or pass the place on, from your Today screen.", url: "/coach", tag: `onb-dl-${c.id}` }, { once: `onb-dl-coach-${dl}:${c.id}` }).catch(() => {});
      }
    }
  }
  return sent;
}

/**
 * New steps: bloods and DEXA are due by Week 4 (unless Chirag asked for them
 * before Week 1). A reminder to the client at 3 weeks and 4 weeks of training,
 * and a note to Chirag at 4 weeks. 10 am their time; each once.
 */
async function labsReminders(admin: Admin) {
  const { data } = await admin
    .from("clients")
    .select("id, name, timezone, auth_user_id, start_date, onboarding!inner ( pathway, labs_at, plan_ready_at )")
    .eq("status", "active")
    .eq("onboarding.pathway", "v2")
    // Only people who came in through the new steps (their level was confirmed in the app)
    .not("onboarding.level_confirmed_at", "is", null)
    .is("onboarding.labs_at", null);
  type L = { id: string; name: string; timezone: string; auth_user_id: string | null; start_date: string | null; onboarding: { plan_ready_at: string | null } | { plan_ready_at: string | null }[] };
  let sent = 0;
  for (const c of (data ?? []) as unknown as L[]) {
    if (!c.auth_user_id) continue;
    const tz = c.timezone || "Asia/Kolkata";
    const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
    if (hour !== 10) continue;
    const o = Array.isArray(c.onboarding) ? c.onboarding[0] : c.onboarding;
    const started = c.start_date ?? (o?.plan_ready_at ? localDate(o.plan_ready_at, tz) : null);
    if (!started) continue;
    const days = daysBetween(started, localDate(new Date(), tz));
    const first = c.name.trim().split(/\s+/)[0];
    const remind = async (key: string, body: string) => {
      const r = await notifyUser(admin, c.auth_user_id!, "reminders", { title: "Blood tests and body scan", body, url: "/start/labs", tag: `labs-${c.id}` }, {
        once: `labs-${key}:${c.id}`,
        emailNow: { subject: "Blood tests and body scan", lines: [`Hi ${first},`, body], button: "Open the app" },
      }).catch(() => null);
      if (r) sent++;
    };
    if (days >= 21 && days < 28) await remind("w3", "Please get your blood tests and a body scan (DEXA) done by the end of Week 4, then send the reports in the app. It helps me tune your plan and nutrition.");
    if (days >= 28) {
      await remind("w4", "Your blood tests and body scan (DEXA) are due now. Send the reports in the app when you have them, or message me if something's in the way.");
      for (const uid of await coachUserIds(admin))
        await notifyUser(admin, uid, "messages", { title: `${c.name}: bloods and DEXA not in yet`, body: "Due by Week 4. They've had two reminders.", url: `/coach/clients/${c.id}?tab=onboarding`, tag: `labs-${c.id}` }, { once: `labs-coach:${c.id}` }).catch(() => {});
    }
  }
  return sent;
}
