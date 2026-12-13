import "server-only";
import * as webpush from "web-push";
import { createHash } from "crypto";
import type { Admin } from "@/lib/supabase/admin";
import { isCoachDayOff } from "@/lib/day-off";

// Push notifications (Web Push) with an email fallback (Resend).
//
// Push needs NEXT_PUBLIC_VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY.
// Email needs RESEND_API_KEY (and EMAIL_FROM, a sender on a domain verified in Resend).
// Either can be missing: that channel is then skipped.

export type Kind = "messages" | "new_week" | "reminders";
export type Payload = { title: string; body: string; url: string; tag?: string };

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.strongm8.com";

let vapidReady: boolean | null = null;
function vapid() {
  if (vapidReady !== null) return vapidReady;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  vapidReady = !!(pub && priv);
  if (vapidReady) webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:chirag@strongm8.com", pub!.trim(), priv!.trim());
  return vapidReady;
}

type Settings = { messages: boolean; new_week: boolean; reminders: boolean; email: boolean; reminder_hour: number };
const DEFAULTS: Settings = { messages: true, new_week: true, reminders: true, email: true, reminder_hour: 19 };

export async function settingsFor(admin: Admin, userIds: string[]) {
  const out = new Map<string, Settings>(userIds.map((id) => [id, { ...DEFAULTS }]));
  if (!userIds.length) return out;
  const { data } = await admin.from("notification_settings").select("*").in("user_id", userIds);
  for (const row of data ?? []) out.set(row.user_id, { ...DEFAULTS, ...row });
  return out;
}

export async function hasPush(admin: Admin, userId: string) {
  const { count } = await admin.from("push_subscriptions").select("id", { count: "exact", head: true }).eq("user_id", userId);
  return (count ?? 0) > 0;
}

/** Sends to every phone/browser the user turned notifications on for. Returns how many got it. */
export async function sendPush(admin: Admin, userId: string, payload: Payload) {
  return (await sendPushDetailed(admin, userId, payload)).delivered;
}

// The push "topic" lets a newer notification with the same tag replace one
// still waiting to be delivered. Apple reads it as base64url, at most 32
// characters, and rejected "whats-new" (9 characters can't be base64:
// BadWebPushTopic, 2026-12-03). A hash of the tag is always valid.
function topicFor(tag: string | undefined) {
  return tag ? createHash("sha256").update(tag).digest("base64url").slice(0, 32) : undefined;
}

export type PushReport = { configured: boolean; devices: number; delivered: number; errors: { status?: number; message: string; host: string }[] };

export async function sendPushDetailed(
  admin: Admin,
  userId: string,
  payload: Payload,
  opts: { ttl?: number; urgency?: "normal" | "high" } = {}
): Promise<PushReport> {
  const report: PushReport = { configured: vapid(), devices: 0, delivered: 0, errors: [] };
  if (!report.configured) return report;
  const { data: subs, error } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", userId);
  if (error) report.errors.push({ message: error.message, host: "database" });
  report.devices = subs?.length ?? 0;
  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(payload),
          { TTL: opts.ttl ?? 60 * 60 * 24, urgency: opts.urgency ?? "normal", topic: topicFor(payload.tag) }
        );
        report.delivered++;
        await admin.from("push_subscriptions").update({ last_success_at: new Date().toISOString() }).eq("id", s.id);
      } catch (e) {
        const err = e as { statusCode?: number; body?: string; message?: string };
        const host = new URL(s.endpoint).hostname;
        report.errors.push({ status: err.statusCode, message: (err.body || err.message || "").slice(0, 200), host });
        // Gone: the user turned notifications off or removed the app.
        if (err.statusCode === 404 || err.statusCode === 410) await admin.from("push_subscriptions").delete().eq("id", s.id);
        else console.error("push failed", host, err.statusCode, err.body || err.message);
      }
    })
  );
  return report;
}

export function emailConfigured() {
  return !!process.env.RESEND_API_KEY;
}

const NOTIFY_FOOTER = "You're getting this email because notifications aren't turned on in the StrongM8 app. Turn them on under Me → Notifications, or switch these emails off there.";

export async function sendEmail(to: string, subject: string, lines: string[], url: string, button: string, footer = NOTIFY_FOOTER) {
  if (!emailConfigured()) return false;
  const link = url.startsWith("http") ? url : APP_URL + url;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1C2630;max-width:480px">
${lines.map((l) => `<p style="margin:0 0 12px">${esc(l)}</p>`).join("\n")}
<p style="margin:20px 0"><a href="${link}" style="background:#2B4C7E;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">${esc(button)}</a></p>
<p style="color:#6B7585;font-size:12px">${esc(footer)}</p>
</div>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM ?? "StrongM8 <notifications@strongm8.com>",
      to: [to],
      subject,
      text: [...lines, "", `${button}: ${link}`, "", footer].join("\n"),
      html,
    }),
  });
  if (!res.ok) console.error("email failed", res.status, await res.text());
  return res.ok;
}

export async function emailOf(admin: Admin, userId: string) {
  const { data } = await admin.auth.admin.getUserById(userId);
  return data.user?.email ?? null;
}

/** Records that a notification was sent; false if it already was (so it's sent once). */
export async function claimOnce(admin: Admin, userId: string, kind: string, ref: string, channel: "push" | "email") {
  const { data, error } = await admin
    .from("notification_log")
    .upsert({ user_id: userId, kind, ref, channel }, { onConflict: "user_id,kind,ref,channel", ignoreDuplicates: true })
    .select("id");
  if (error) {
    console.error("notification_log", error.message);
    return false;
  }
  return (data ?? []).length > 0;
}

export type Outcome = "push" | "email" | "no_device" | "failed" | "off";

/** Writes one row to the notifications log. Never throws: logging must not stop a send. */
export async function logNotification(
  admin: Admin,
  e: { userId: string; kind: string; title: string; body?: string | null; url?: string | null; devices?: number; delivered?: number; emailed?: boolean; outcome: Outcome; error?: string | null }
) {
  try {
    const { data: c } = await admin.from("clients").select("id").eq("auth_user_id", e.userId).maybeSingle();
    await admin.from("notifications_sent").insert({
      user_id: e.userId, client_id: c?.id ?? null, kind: e.kind, title: e.title.slice(0, 200), body: e.body?.slice(0, 500) ?? null, url: e.url ?? null,
      devices: e.devices ?? 0, delivered: e.delivered ?? 0, emailed: !!e.emailed, outcome: e.outcome, error: e.error?.slice(0, 300) ?? null,
    });
  } catch (err) {
    console.error("notifications_sent", (err as Error).message);
  }
}

/**
 * Notifies one person, respecting their settings. With `emailNow`, sends an
 * email straight away if no phone got the push (used for a new week going live).
 */
export async function notifyUser(
  admin: Admin,
  userId: string,
  kind: Kind,
  payload: Payload,
  opts: { once?: string; emailNow?: { subject: string; lines: string[]; button: string } } = {}
) {
  const settings = (await settingsFor(admin, [userId])).get(userId)!;
  const log = { userId, kind, title: payload.title, body: payload.body, url: payload.url };
  if (!settings[kind]) {
    await logNotification(admin, { ...log, outcome: "off" });
    return { push: 0, email: false };
  }
  // Sunday is Chirag's day off: nothing reaches a coach (the inbox still shows it on Monday)
  if (isCoachDayOff() && (await coachUserIds(admin)).includes(userId)) {
    await logNotification(admin, { ...log, outcome: "off", error: "Sunday: no coach notifications" });
    return { push: 0, email: false };
  }
  if (opts.once && !(await claimOnce(admin, userId, kind, opts.once, "push"))) return { push: 0, email: false };
  const report = await sendPushDetailed(admin, userId, payload);
  const push = report.delivered;
  let email = false;
  if (push === 0 && opts.emailNow && settings.email && emailConfigured()) {
    const to = await emailOf(admin, userId);
    if (to && (!opts.once || (await claimOnce(admin, userId, kind, opts.once, "email")))) {
      email = await sendEmail(to, opts.emailNow.subject, opts.emailNow.lines, payload.url, opts.emailNow.button);
    }
  }
  const failed = report.errors.map((e) => `${e.host}${e.status ? ` ${e.status}` : ""}: ${e.message}`).join("; ") || null;
  await logNotification(admin, {
    ...log,
    devices: report.devices,
    delivered: push,
    emailed: email,
    outcome: push > 0 ? "push" : email ? "email" : report.devices > 0 ? "failed" : "no_device",
    error:
      push > 0
        ? null
        : failed ??
          (!report.configured
            ? "Push isn't set up on the server (VAPID keys missing)"
            : opts.emailNow && settings.email && !emailConfigured()
              ? "No phone set up, and email isn't set up on the server (RESEND_API_KEY), so no email went out"
              : null),
  });
  return { push, email };
}

export async function coachUserIds(admin: Admin) {
  const { data } = await admin.from("coaches").select("auth_user_id").not("auth_user_id", "is", null);
  return (data ?? []).map((c) => c.auth_user_id as string);
}

export function preview(text: string | null | undefined, max = 120) {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}
