import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { coachUserIds, emailConfigured, emailOf, hasPush, notifyUser, preview, sendEmail, settingsFor } from "@/lib/notify";

// Runs every 15 minutes (vercel.json). Two jobs:
//  1. Email fallback: a message still unread after 10 minutes, to someone with
//     no phone set up for notifications, gets one email per conversation.
//  2. Reminders, at each client's chosen hour in their own time zone:
//     "log today's weight / food" and "weekly feedback is due".
// Vercel sends CRON_SECRET as a Bearer token; anything else is refused.

export const dynamic = "force-dynamic";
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

  const out = { emails: 0, reminders: 0, errors: [] as string[] };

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
      const recipients = first.sender === "coach" ? [first.clients.auth_user_id].filter(Boolean) as string[] : coaches;
      const settings = await settingsFor(admin, recipients);
      for (const uid of recipients) {
        const s = settings.get(uid)!;
        if (!s.messages || !s.email || !emailConfigured() || (await hasPush(admin, uid))) continue;
        const to = await emailOf(admin, uid);
        if (!to) continue;
        const fromName = first.sender === "coach" ? (process.env.NEXT_PUBLIC_COACH_NAME ?? "Chirag") : first.clients.name;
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
      .in("status", ["in_progress", "at_risk"])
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

  // Keep the log small: 60 days is plenty to stop duplicates.
  await admin.from("notification_log").delete().lt("sent_at", new Date(Date.now() - 60 * 86400000).toISOString());
  return NextResponse.json(out);
}
