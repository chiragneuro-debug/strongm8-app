import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getEvent, listEvents, NotConnected } from "@/lib/google";
import { importCalendarCalls } from "@/lib/calendar-import";
import { razorpayConfigured } from "@/lib/razorpay";
import { notifyCheckin, type CheckinRow } from "@/lib/checkin-notify";
import { billingState, tidyClient } from "@/lib/billing";
import { onboardingReminders } from "@/lib/onboarding-deadline";
import { inviteWindows } from "@/lib/invite-window";
import { syncCallNotes } from "@/lib/call-notes";
import { extractCallActions } from "@/lib/call-actions";
import { aiConfigured } from "@/lib/ai/claude";
import { collectBatches } from "@/lib/ai/batch";
import { runPauses } from "@/lib/pause-server";
import { allPhases } from "@/lib/phase-reviews";
import { clockDay } from "@/lib/phase-clock";
import { missingText, retestRound, retestState } from "@/lib/retest";
import { retestAssessments } from "@/lib/retest-data";
import { isCoachDayOff } from "@/lib/day-off";
import { coachUserIds, emailConfigured, emailOf, hasPush, notifyUser, preview, sendEmail, settingsFor, logNotification } from "@/lib/notify";

// Runs every 15 minutes (vercel.json). Two jobs:
//  1. Email fallback: a message still unread after 10 minutes, to someone with
//     no phone set up for notifications, gets one email per conversation.
//  2. Reminders, at each client's chosen hour in their own time zone:
//     "log today's weight / food" and "weekly feedback is due".
// Vercel sends CRON_SECRET as a Bearer token; anything else is refused.

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 60;

function localParts(tz: string, at = new Date()) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}
function addDays(date: string, n: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY missing" }, { status: 500 });

  const out = { emails: 0, reminders: 0, billing: [] as string[], errors: [] as string[] };

  // -------------------------------------------------------------------------
  // 1. Email fallback for unread messages
  // -------------------------------------------------------------------------
  try {
    const now = Date.now();
    const { data: unread } = await admin
      .from("messages")
      .select("id, client_id, sender, body, media_upload_id, created_at, clients!inner ( name, auth_user_id )")
      .is("read_at", null)
      .is("emailed_at", null)
      .lt("created_at", new Date(now - 10 * 60000).toISOString())
      .gt("created_at", new Date(now - 3 * 86400000).toISOString())
      .order("created_at")
      .limit(500);
    type U = { id: string; client_id: string; sender: "client" | "coach"; body: string | null; media_upload_id: string | null; clients: { name: string; auth_user_id: string | null } };
    const groups = new Map<string, U[]>();
    for (const m of (unread ?? []) as unknown as U[]) groups.set(`${m.client_id}:${m.sender}`, [...(groups.get(`${m.client_id}:${m.sender}`) ?? []), m]);
    const coaches = await coachUserIds(admin);

    for (const msgs of Array.from(groups.values())) {
      const first = msgs[0];
      // Sunday: no emails to the coach. Left unmarked, so Monday's run emails them if still unread.
      if (first.sender === "client" && isCoachDayOff()) continue;
      const recipients = first.sender === "coach" ? [first.clients.auth_user_id].filter(Boolean) as string[] : coaches;
      const settings = await settingsFor(admin, recipients);
      for (const uid of recipients) {
        const s = settings.get(uid)!;
        if (!s.messages || !s.email || (await hasPush(admin, uid))) continue;
        const fromName = first.sender === "coach" ? (process.env.NEXT_PUBLIC_COACH_NAME ?? "Chirag") : first.clients.name;
        if (!emailConfigured()) {
          // Say why in the log, instead of skipping without a trace
          await logNotification(admin, {
            userId: uid, kind: "messages", title: `New message from ${fromName}`, body: preview(msgs[msgs.length - 1].body, 200),
            url: first.sender === "coach" ? "/chat" : `/coach/inbox/${first.client_id}`, outcome: "no_device",
            error: "No phone set up, and email isn't set up on the server (RESEND_API_KEY), so no email went out",
          });
          continue;
        }
        const to = await emailOf(admin, uid);
        if (!to) continue;
        const lines = [
          `${fromName} sent you ${msgs.length === 1 ? "a message" : `${msgs.length} messages`} in StrongM8:`,
          ...msgs.slice(-3).map((m) => `“${preview(m.body, 200) || "a photo or video"}”`),
        ];
        const ok = await sendEmail(
          to,
          `New message from ${fromName}`,
          lines,
          first.sender === "coach" ? "/chat" : `/coach/inbox/${first.client_id}`,
          "Open the chat"
        );
        if (ok) out.emails++;
        await logNotification(admin, {
          userId: uid, kind: "messages", title: `New message from ${fromName}`, body: lines.slice(1).join(" "),
          url: first.sender === "coach" ? "/chat" : `/coach/inbox/${first.client_id}`, emailed: ok, outcome: ok ? "email" : "failed",
          error: ok ? null : "The email didn't send",
        });
      }
      // Checked once, whatever happened: no repeat emails for the same messages.
      await admin.from("messages").update({ emailed_at: new Date().toISOString() }).in("id", msgs.map((m) => m.id));
    }
  } catch (e) {
    out.errors.push(`email: ${(e as Error).message}`);
  }

  // -------------------------------------------------------------------------
  // 2. Reminders
  // -------------------------------------------------------------------------
  try {
    const { data: clients } = await admin
      .from("clients")
      .select("id, name, timezone, auth_user_id")
      .eq("status", "active")
      .not("auth_user_id", "is", null);
    const list = (clients ?? []) as { id: string; name: string; timezone: string; auth_user_id: string }[];
    const settings = await settingsFor(admin, list.map((c) => c.auth_user_id));

    for (const c of list) {
      const s = settings.get(c.auth_user_id)!;
      if (!s.reminders) continue;
      const { date, hour } = localParts(c.timezone || "Asia/Kolkata");
      if (hour !== s.reminder_hour) continue;

      const [{ data: weight }, { data: food }, { data: weeks }] = await Promise.all([
        admin.from("weight_logs").select("id").eq("client_id", c.id).eq("log_date", date).maybeSingle(),
        admin.from("nutrition_logs").select("id").eq("client_id", c.id).eq("log_date", date).maybeSingle(),
        admin
          .from("weeks")
          .select("id, week_number, start_date, programs!inner ( client_id, is_active )")
          .eq("programs.client_id", c.id)
          .eq("programs.is_active", true)
          .eq("status", "live")
          .lte("start_date", date)
          .gte("start_date", addDays(date, -6)),
      ]);
      const missing: string[] = [];
      if (!weight) missing.push("weight");
      if (!food) missing.push("calories");

      // Feedback is due on the last day of the week (and the day before, as a heads-up).
      const week = (weeks ?? []).sort((a, b) => (a.start_date! < b.start_date! ? 1 : -1))[0] as { id: string; week_number: number; start_date: string } | undefined;
      let feedbackDue = false;
      if (week && date >= addDays(week.start_date, 5)) {
        const { data: fb } = await admin.from("weekly_feedback").select("id").eq("client_id", c.id).eq("week_id", week.id).maybeSingle();
        feedbackDue = !fb;
      }
      // Day 5 of the week onwards, with no call booked in the next 7 days: one
      // push a week to book their follow-up (at their reminder hour)
      if (week && date >= addDays(week.start_date, 4)) {
        const { data: next } = await admin
          .from("bookings")
          .select("id")
          .eq("client_id", c.id)
          .eq("status", "booked")
          .gt("ends_at", new Date().toISOString())
          .lt("starts_at", new Date(Date.now() + 7 * 86400000).toISOString())
          .limit(1);
        if (!next?.length) {
          const b = await notifyUser(
            admin,
            c.auth_user_id,
            "reminders",
            { title: "Book your call with Chirag", body: "You haven't booked a follow-up call yet. Pick a time that suits you.", url: "/book", tag: "book-call" },
            { once: `book-call:${week.id}` }
          );
          if (b.push) out.reminders++;
        }
      }

      if (!missing.length && !feedbackDue) continue;

      const parts = [
        missing.length ? `Log today's ${missing.join(" and ")}` : null,
        feedbackDue ? `Week ${week!.week_number} feedback is due${date === addDays(week!.start_date, 6) ? " today" : " tomorrow"}` : null,
      ].filter(Boolean);
      const r = await notifyUser(
        admin,
        c.auth_user_id,
        "reminders",
        { title: "Quick check-in", body: parts.join(". ") + ".", url: missing.length ? "/today" : "/feedback", tag: "reminder" },
        { once: `reminder:${date}` }
      );
      if (r.push) out.reminders++;
    }
  } catch (e) {
    out.errors.push(`reminders: ${(e as Error).message}`);
  }

  // -------------------------------------------------------------------------
  // 3. Calls: follow changes made on Google Calendar, and remind clients
  // -------------------------------------------------------------------------
  try {
    const { data: conn } = await admin.from("google_connections").select("id").maybeSingle();
    // Calls booked straight on Google Calendar become app bookings first
    if (conn) await importCalendarCalls(admin).catch((e) => out.errors.push(`calendar import: ${(e as Error).message}`));
    const { data: upcoming } = await admin
      .from("bookings")
      .select("id, call_type, starts_at, ends_at, google_event_id, meet_link, clients!inner ( name, timezone, auth_user_id )")
      .eq("status", "booked")
      .gt("ends_at", new Date().toISOString())
      .lt("starts_at", new Date(Date.now() + 62 * 86400000).toISOString());
    type Bk = { id: string; call_type: string; starts_at: string; ends_at: string; google_event_id: string | null; meet_link: string | null; clients: { name: string; timezone: string; auth_user_id: string | null } };
    const list = (upcoming ?? []) as unknown as Bk[];
    const fmt = (iso: string, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));

    if (conn && list.length) {
      const until = new Date(Math.max(...list.map((b) => Date.parse(b.ends_at))) + 86400000);
      const { events } = await listEvents(admin, new Date(Date.now() - 3600000), until);
      const byId = new Map(events.map((e) => [e.id, e]));
      for (const b of list) {
        if (!b.google_event_id) continue;
        // Not in the window: it was deleted, or moved further out. Ask Google directly.
        const ev = byId.get(b.google_event_id) ?? (await getEvent(admin, b.google_event_id));
        const userId = b.clients.auth_user_id;
        if (!ev || ev.status === "cancelled") {
          // Deleted on the calendar
          const { data: still } = await admin.from("bookings").select("status").eq("id", b.id).single();
          if (still?.status !== "booked") continue;
          await admin.from("bookings").update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancelled_by: "calendar" }).eq("id", b.id);
          if (userId) await notifyUser(admin, userId, "messages", { title: "Call cancelled", body: `Your call on ${fmt(b.starts_at, b.clients.timezone)} was cancelled. Book a new time in the app.`, url: "/book", tag: "booking" });
          continue;
        }
        const s = ev.start.dateTime, e = ev.end.dateTime;
        if (s && e && (Date.parse(s) !== Date.parse(b.starts_at) || Date.parse(e) !== Date.parse(b.ends_at))) {
          const { error } = await admin.from("bookings").update({ starts_at: new Date(s).toISOString(), ends_at: new Date(e).toISOString(), updated_at: new Date().toISOString() }).eq("id", b.id);
          if (!error && userId) await notifyUser(admin, userId, "messages", { title: "Call moved", body: `Your call is now ${fmt(s, b.clients.timezone)}.`, url: "/book", tag: "booking" });
          b.starts_at = new Date(s).toISOString();
        }
        if (ev.hangoutLink && ev.hangoutLink !== b.meet_link) await admin.from("bookings").update({ meet_link: ev.hangoutLink }).eq("id", b.id);
      }
    }

    // One hour before: a reminder with the Meet link (sent once per booking)
    for (const b of list) {
      const mins = (Date.parse(b.starts_at) - Date.now()) / 60000;
      if (mins <= 0 || mins > 60 || !b.clients.auth_user_id) continue;
      const time = new Intl.DateTimeFormat("en-GB", { timeZone: b.clients.timezone, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(b.starts_at));
      await notifyUser(
        admin,
        b.clients.auth_user_id,
        "reminders",
        { title: "Call with Chirag soon", body: `Your call starts at ${time}. Tap to open the Meet link.`, url: "/book", tag: "call-reminder" },
        { once: `call:${b.id}:${b.starts_at}` }
      );
    }
  } catch (e) {
    if (!(e instanceof NotConnected)) out.errors.push(`calls: ${(e as Error).message}`);
  }

  // -------------------------------------------------------------------------
  // 4. Fitness retest (Week 4 of every third phase, lib/retest.ts): one push per round of tests,
  //    in the morning once the retest week has started
  // -------------------------------------------------------------------------
  try {
    const { data: people } = await admin.from("clients").select("id, timezone, auth_user_id").eq("status", "active").not("auth_user_id", "is", null);
    const morning = ((people ?? []) as { id: string; timezone: string | null; auth_user_id: string }[]).filter((c) => localParts(c.timezone || "Asia/Kolkata").hour === 9);
    // The phase clocks and tests are only read in the hour someone could be due a push
    const clocks = morning.length ? new Map((await allPhases(admin)).map((p) => [p.clientId, p.clock])) : null;
    const tested = morning.length ? await retestAssessments(admin, morning.map((c) => c.id)) : null;
    for (const c of morning) {
      const clock = clocks!.get(c.id);
      if (!clock) continue;
      const day = clockDay(c.timezone);
      const retest = retestRound(clock, tested!.get(c.id) ?? [], day);
      const state = retest ? retestState(retest, day) : "later";
      if (!retest || (state !== "overdue" && state !== "this_week")) continue;
      const part = retest.started && retest.missing?.length;
      await notifyUser(
        admin,
        c.auth_user_id,
        "reminders",
        {
          title: part ? "Finish your retest" : state === "this_week" ? "This is your fitness test week" : "Time to redo your fitness tests",
          body: part ? `Thanks for the first results. Still to do: ${missingText(retest.missing!)}.` : "Repeat your fitness tests and enter the results to see how far you've come.",
          url: "/progress/retest",
          tag: "retest",
        },
        // Once per round, and once more after part of it is in
        { once: `retest:${retest.by}${part ? ":part" : ""}` }
      );
    }
  } catch (e) {
    out.errors.push(`retest: ${(e as Error).message}`);
  }

  // -------------------------------------------------------------------------
  // 5. Payments: book card price changes, retire old UPI subscriptions once the
  //    approved new one takes over, and remind clients who need to act.
  // -------------------------------------------------------------------------
  if (razorpayConfigured()) {
    try {
      const { data: subs } = await admin
        .from("subscriptions")
        .select("client_id, clients!inner ( currency, timezone, auth_user_id, status )")
        .in("status", ["authenticated", "active", "pending", "halted"]);
      const seen = new Set<string>();
      for (const r of (subs ?? []) as unknown as { client_id: string; clients: { currency: string; timezone: string; auth_user_id: string | null; status: string } }[]) {
        if (seen.has(r.client_id)) continue;
        seen.add(r.client_id);
        const c = r.clients;
        try {
          const did = await tidyClient(admin, r.client_id, c.currency);
          out.billing.push(...did.map((d) => `${r.client_id}: ${d}`));
          if (!c.auth_user_id) continue;
          const local = localParts(c.timezone || "Asia/Kolkata");
          if (local.hour !== 10) continue; // reminders at 10 am their time
          const st = await billingState(admin, r.client_id, c.currency, local.date);
          if (st.overdue && st.main) {
            await notifyUser(admin, c.auth_user_id, "reminders",
              { title: "Your weekly payment didn't go through", body: "Tap to pay now. It takes a minute.", url: "/today", tag: "payment" },
              { once: `overdue:${st.main.id}:${local.date}` });
          } else if (st.approval && !st.approval.done) {
            const days = Math.round((Date.parse(st.approval.startDate) - Date.parse(local.date)) / 86400000);
            if ([21, 14, 7, 3, 1].includes(days)) {
              await notifyUser(admin, c.auth_user_id, "reminders",
                { title: "Please approve your new weekly amount", body: `From ${st.approval.startDate}, UPI Autopay needs your OK for the new price. Tap to approve.`, url: "/today", tag: "price" },
                { once: `approve:${st.approval.price.id}:${days}` });
            }
          } else if (st.scheduled) {
            await notifyUser(admin, c.auth_user_id, "reminders",
              { title: "Your weekly price is changing", body: `From your renewal on ${st.scheduled.on}, coaching is the new weekly price. Your card is updated automatically.`, url: "/me", tag: "price" },
              { once: `scheduled:${st.scheduled.price.id}` });
          }
        } catch (e) {
          out.errors.push(`billing ${r.client_id}: ${(e as Error).message}`);
        }
      }
    } catch (e) {
      out.errors.push(`billing: ${(e as Error).message}`);
    }
  }

  // -------------------------------------------------------------------------
  // 6. Weekly check-ins sent in the last 2 days: the coach hears about each one
  //    (the app already sends this the moment it's sent; this catches check-ins
  //    that were sent offline). Once per check-in.
  // -------------------------------------------------------------------------
  try {
    const { data: recent } = await admin
      .from("weekly_feedback")
      .select("id, client_id, week_id, resistance_done, cardio_done, mobility_done, exercise_problems")
      .gte("submitted_at", new Date(Date.now() - 2 * 86400000).toISOString());
    for (const f of (recent ?? []) as CheckinRow[]) await notifyCheckin(admin, f);
  } catch (e) {
    out.errors.push(`checkins: ${(e as Error).message}`);
  }

  // -------------------------------------------------------------------------
  // 7. Onboarding: reminders for a step that's been sitting, and the 2-week
  //    deadline from the onboarding call to the assessment call
  // -------------------------------------------------------------------------
  try {
    out.reminders += await onboardingReminders(admin);
  } catch (e) {
    out.errors.push(`onboarding: ${(e as Error).message}`);
  }

  // 7b. The 48-hour sign-up window for approved waitlist leads
  try {
    out.reminders += await inviteWindows(admin);
  } catch (e) {
    out.errors.push(`invite windows: ${(e as Error).message}`);
  }

  // -------------------------------------------------------------------------
  // 8. Gemini call notes from today's calls (the hourly AI cron also looks
  //    back 3 days); new notes show on the client page within 15 minutes
  // -------------------------------------------------------------------------
  try {
    const r = await syncCallNotes(admin, { days: 1 });
    if (r.errors.length) out.errors.push(...r.errors.map((e) => `call notes: ${e}`));
  } catch (e) {
    out.errors.push(`call notes: ${(e as Error).message}`);
  }
  // ...then Chirag's action items from them, for his Today page (a few per run)
  try {
    const a = await extractCallActions(admin, { limit: 3 });
    if (a.errors.length) out.errors.push(...a.errors.map((e) => `call actions: ${e}`));
  } catch (e) {
    out.errors.push(`call actions: ${(e as Error).message}`);
  }

  // -------------------------------------------------------------------------
  // 9. AI drafts queued at half price: save the finished ones (the hourly AI
  //    cron runs any that wait too long)
  // -------------------------------------------------------------------------
  if (aiConfigured()) {
    try {
      const done = await collectBatches(admin);
      out.errors.push(...done.filter((d) => d.startsWith("error")).map((d) => `ai batch: ${d}`));
    } catch (e) {
      out.errors.push(`ai batch: ${(e as Error).message}`);
    }
  }

  // -------------------------------------------------------------------------
  // 10. Breaks: reminders 7, 3 and 1 days before the last day to restart, and
  //     coaching ended (subscription cancelled) for anyone still away after it
  // -------------------------------------------------------------------------
  try {
    const r = await runPauses(admin);
    out.reminders += r.reminded;
    if (r.ended) out.billing.push(`breaks ended: ${r.ended}`);
    out.errors.push(...r.errors.map((e) => `breaks: ${e}`));
  } catch (e) {
    out.errors.push(`breaks: ${(e as Error).message}`);
  }

  // Keep the log small: 60 days is plenty to stop duplicates.
  await admin.from("notification_log").delete().lt("sent_at", new Date(Date.now() - 60 * 86400000).toISOString());
  return NextResponse.json(out);
}
