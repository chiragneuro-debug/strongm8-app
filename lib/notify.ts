import "server-only";
import * as webpush from "web-push";
import type { Admin } from "@/lib/supabase/admin";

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

export type PushReport = { configured: boolean; devices: number; delivered: number; errors: { status?: number; message: string; host: string }[] };

export async function sendPushDetailed(admin: Admin, userId: string, payload: Payload): Promise<PushReport> {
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
          { TTL: 60 * 60 * 24, urgency: "normal", topic: payload.tag?.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined }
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

export async function sendEmail(to: string, subject: string, lines: string[], url: string, button: string) {
  if (!emailConfigured()) return false;
  const link = url.startsWith("http") ? url : APP_URL + url;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1C2630;max-width:480px">
${lines.map((l) => `<p style="margin:0 0 12px">${esc(l)}</p>`).join("\n")}
<p style="margin:20px 0"><a href="${link}" style="background:#2B4C7E;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">${esc(button)}</a></p>
<p style="color:#6B7585;font-size:12px">You're getting this email because notifications aren't turned on in the StrongM8 app. Turn them on under Me → Notifications, or switch these emails off there.</p>
</div>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM ?? "StrongM8 <notifications@strongm8.com>",
      to: [to],
      subject,
      text: [...lines, "", `${button}: ${link}`].join("\n"),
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
  if (!settings[kind]) return { push: 0, email: false };
  if (opts.once && !(await claimOnce(admin, userId, kind, opts.once, "push"))) return { push: 0, email: false };
  const push = await sendPush(admin, userId, payload);
  let email = false;
  if (push === 0 && opts.emailNow && settings.email && emailConfigured()) {
    const to = await emailOf(admin, userId);
    if (to && (!opts.once || (await claimOnce(admin, userId, kind, opts.once, "email")))) {
      email = await sendEmail(to, opts.emailNow.subject, opts.emailNow.lines, payload.url, opts.emailNow.button);
    }
  }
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
