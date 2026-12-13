"use server";

// Chat, uploads and notifications. Every write runs with the signed-in
// person's own login, so row-level security decides what they may do. The
// service-role client is used only to look up who to notify.

import { markPlanReady } from "@/lib/onboarding-steps";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { coachUserIds, notifyUser, preview, sendPushDetailed } from "@/lib/notify";
import { dayOffReply } from "@/lib/day-off";

import { MEDIA_COLS, MSG_COLS, type MediaRow, type MessageRow, type NotificationSettings } from "@/lib/chat";

async function who(clientIdForCoach?: string) {
  const viewer = await getViewer();
  if (!viewer || viewer.role === "none") throw new Error("Please sign in again.");
  if (viewer.role === "client") return { viewer, role: "client" as const, clientId: viewer.client.id, name: viewer.client.name };
  if (!clientIdForCoach) throw new Error("Which client?");
  return { viewer, role: "coach" as const, clientId: clientIdForCoach, name: viewer.coach.name };
}

// Fire-and-forget notifications must never break sending.
async function safely(fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (e) {
    console.error("notify", (e as Error).message);
  }
}

async function notifyOtherSide(role: "client" | "coach", clientId: string, senderName: string, body: string, url: { client: string; coach: string }) {
  const admin = createAdminClient();
  if (!admin) return;
  const first = senderName.trim().split(/\s+/)[0];
  if (role === "client") {
    for (const uid of await coachUserIds(admin)) {
      await notifyUser(admin, uid, "messages", { title: senderName, body, url: url.coach, tag: `thread-${clientId}` });
    }
  } else {
    const { data } = await admin.from("clients").select("auth_user_id").eq("id", clientId).maybeSingle();
    if (data?.auth_user_id) await notifyUser(admin, data.auth_user_id, "messages", { title: first, body, url: url.client, tag: "chat" });
  }
}

export async function sendMessage(input: { clientId?: string; body?: string; mediaId?: string; replyToMediaId?: string }) {
  const { role, clientId, name } = await who(input.clientId);
  const body = input.body?.trim() || null;
  if (!body && !input.mediaId) throw new Error("Type a message first.");
  const sb = createClient();
  const { data, error } = await sb
    .from("messages")
    .insert({
      client_id: clientId,
      sender: role,
      body,
      media_upload_id: input.mediaId ?? null,
      reply_to_media_id: role === "coach" ? input.replyToMediaId ?? null : null,
    })
    .select(MSG_COLS)
    .single();
  if (error) throw new Error(error.message);
  // (Replying no longer marks a form video reviewed: Chirag gives it a verdict, see setFormReview)
  const text = body ? preview(body) : role === "coach" ? "Sent you a photo or video" : "Sent a photo or video";
  await safely(() =>
    notifyOtherSide(role, clientId, name, input.replyToMediaId ? `About your video: ${text}` : text, {
      client: "/chat",
      coach: `/coach/inbox/${clientId}`,
    })
  );
  if (role === "client") await safely(async () => { const a = createAdminClient(); if (a) await dayOffReply(a, clientId); });
  return data as MessageRow;
}

/** Called once a file is fully uploaded to storage. */
export async function registerUpload(input: {
  clientId?: string;
  path: string;
  kind: MediaRow["kind"];
  mime: string;
  size: number;
  duration?: number | null;
  caption?: string | null;
  exerciseId?: string | null;
  setNumber?: number | null;
  pose?: string | null;
  takenOn?: string | null;
  /** false while more videos of the same batch are still to come: one notification per batch */
  notify?: boolean;
  batchCount?: number;
}) {
  const { role, clientId, name } = await who(input.clientId);
  if (!input.path.startsWith(`${clientId}/`)) throw new Error("Upload went to the wrong folder.");
  if (role === "coach" && input.kind !== "chat_attachment") throw new Error("Coaches can only attach files in chat.");
  const sb = createClient();
  const row = {
    client_id: clientId,
    kind: input.kind,
    storage_path: input.path,
    mime_type: input.mime || null,
    size_bytes: input.size,
    duration_seconds: input.duration ?? null,
    caption: input.caption?.trim() || null,
    exercise_prescription_id: input.exerciseId ?? null,
    set_number: input.setNumber ?? null,
    pose: input.pose ?? null,
    taken_on: input.takenOn ?? null,
  };
  // The same file sent twice resumes into the same path: reuse that row.
  const existing = await sb.from("media_uploads").select(MEDIA_COLS).eq("storage_path", input.path).maybeSingle();
  let media = existing.data as MediaRow | null;
  if (!media) {
    const { data, error } = await sb.from("media_uploads").insert(row).select(MEDIA_COLS).single();
    if (error) throw new Error(error.message);
    media = data as MediaRow;
  }

  let message: MessageRow | null = null;
  if (input.kind === "form_video") {
    // A form video always shows in chat, so the coach can reply under it.
    const { data, error } = await sb
      .from("messages")
      .insert({ client_id: clientId, sender: "client", body: media.caption, media_upload_id: media.id })
      .select(MSG_COLS)
      .single();
    if (error) throw new Error(error.message);
    message = data as MessageRow;
    const n = input.batchCount ?? 1;
    if (input.notify !== false) await safely(() =>
      notifyOtherSide("client", clientId, name, n > 1 ? `${n} new form videos` : `New form video${media!.caption ? `: ${media!.caption}` : ""}`, {
        client: "/chat",
        coach: `/coach/inbox/${clientId}`,
      })
    );
    if (input.notify !== false) await safely(async () => { const a = createAdminClient(); if (a) await dayOffReply(a, clientId); });
  }
  return { media, message };
}

export async function notifyPhotosAdded(count: number) {
  const { role, clientId, name } = await who();
  if (role !== "client" || count < 1) return;
  await safely(async () => {
    const admin = createAdminClient();
    if (!admin) return;
    for (const uid of await coachUserIds(admin)) {
      await notifyUser(admin, uid, "messages", {
        title: name,
        body: `Added ${count} physique photo${count === 1 ? "" : "s"}`,
        url: `/coach/clients/${clientId}?tab=media`,
        tag: `photos-${clientId}`,
      });
    }
  });
}

export async function markThreadRead(clientId?: string) {
  const { role, clientId: id } = await who(clientId);
  const sb = createClient();
  await sb
    .from("messages")
    .update({ read_at: new Date().toISOString() })
    .eq("client_id", id)
    .eq("sender", role === "client" ? "coach" : "client")
    .is("read_at", null);
}

export async function setReviewed(mediaId: string, reviewed: boolean) {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Coach only.");
  const sb = createClient();
  const { error } = await sb
    .from("media_uploads")
    .update(reviewed ? { reviewed_at: new Date().toISOString() } : { reviewed_at: null, form_verdict: null, form_note: null, form_week: null })
    .eq("id", mediaId);
  if (error) throw new Error(error.message);
}

/**
 * Chirag's verdict on a form video: the form is correct, or it needs
 * improvement (with a note). The exercise's status shows on the client's plan
 * and on his drafts; a "needs improvement" note also goes to the client in
 * Chat as a reply about the video.
 */
export async function setFormReview(mediaId: string, verdict: "approved" | "needs_work", note?: string) {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Coach only.");
  const sb = createClient();
  const { data: m } = await sb.from("media_uploads").select("client_id, caption, exercise_prescription_id").eq("id", mediaId).single();
  if (!m) throw new Error("Video not found.");
  let exercise: string | null = null;
  let week: number | null = null;
  if (m.exercise_prescription_id) {
    const { data: ex } = await sb.from("exercise_prescriptions").select("exercise_name, sessions ( weeks ( week_number ) )").eq("id", m.exercise_prescription_id).maybeSingle();
    const e = ex as unknown as { exercise_name: string; sessions: { weeks: { week_number: number } | null } | null } | null;
    exercise = e?.exercise_name ?? null;
    week = e?.sessions?.weeks?.week_number ?? null;
  }
  // A video sent without an exercise: its caption starts with the exercise name ("Goblet Squat · Set 2 …")
  exercise ??= (m.caption as string | null)?.split(" · ")[0]?.trim() || null;
  if (!exercise) throw new Error("This video isn't linked to an exercise, so it can't be approved for one.");
  if (week == null) {
    const { data: c } = await sb.from("clients").select("current_week").eq("id", m.client_id).single();
    week = (c?.current_week as number | null) ?? null;
  }
  const text = note?.trim() || null;
  const { error } = await sb
    .from("media_uploads")
    .update({ reviewed_at: new Date().toISOString(), form_verdict: verdict, form_note: verdict === "needs_work" ? text : null, form_exercise: exercise, form_week: week })
    .eq("id", mediaId);
  if (error) throw new Error(error.message);
  let message: MessageRow | null = null;
  if (verdict === "needs_work" && text) message = await sendMessage({ clientId: m.client_id as string, body: `Form needs improvement: ${text}`, replyToMediaId: mediaId });
  return { exercise, week, message };
}

export type TagOption = { id: string; name: string; sets: number; week: number; session: string };

/** Exercises a video can be moved to: the client's last 2 live weeks, newest first. */
export async function videoTagOptions(clientId: string): Promise<TagOption[]> {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Coach only.");
  const sb = createClient();
  const { data: weeks } = await sb
    .from("weeks")
    .select("id, week_number, programs!inner ( client_id, is_active )")
    .eq("programs.client_id", clientId)
    .eq("programs.is_active", true)
    .eq("status", "live")
    .order("week_number", { ascending: false })
    .limit(2);
  const ws = (weeks ?? []) as { id: string; week_number: number }[];
  if (!ws.length) return [];
  const { data: sessions } = await sb
    .from("sessions")
    .select("week_id, label, order_index, exercise_prescriptions ( id, exercise_name, prescribed_sets, order_index )")
    .in("week_id", ws.map((w) => w.id));
  type S = { week_id: string; label: string; order_index: number; exercise_prescriptions: { id: string; exercise_name: string; prescribed_sets: number | null; order_index: number }[] };
  const weekNo = new Map(ws.map((w) => [w.id, w.week_number]));
  return ((sessions ?? []) as S[])
    .sort((a, b) => weekNo.get(b.week_id)! - weekNo.get(a.week_id)! || a.order_index - b.order_index)
    .flatMap((s) =>
      [...s.exercise_prescriptions]
        .sort((a, b) => a.order_index - b.order_index)
        .map((e) => ({ id: e.id, name: e.exercise_name, sets: e.prescribed_sets ?? 3, week: weekNo.get(s.week_id)!, session: s.label }))
    );
}

/**
 * Chirag moves a form video to the right exercise (and set) when the client
 * tagged it wrong. The caption, its chat message and any form verdict follow.
 */
export async function retagVideo(mediaId: string, exerciseId: string, setNumber: number | null) {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Coach only.");
  const sb = createClient();
  const { data: m } = await sb.from("media_uploads").select("client_id, caption, form_verdict").eq("id", mediaId).single();
  if (!m) throw new Error("Video not found.");
  const { data: ex } = await sb
    .from("exercise_prescriptions")
    .select("exercise_name, sessions!inner ( weeks!inner ( week_number, programs!inner ( client_id ) ) )")
    .eq("id", exerciseId)
    .maybeSingle();
  const e = ex as unknown as { exercise_name: string; sessions: { weeks: { week_number: number; programs: { client_id: string } } } } | null;
  if (!e || e.sessions.weeks.programs.client_id !== m.client_id) throw new Error("That exercise isn't in this client's plan.");

  // "Name · Set 2 (20 kg × 10) · note": the new name and set, with that set's logged numbers, keeping their note
  let detail = "";
  if (setNumber) {
    const { data: ls } = await sb.from("logged_sets").select("reps_logged, weight_logged, weight_unit, duration_seconds").eq("exercise_prescription_id", exerciseId).eq("set_number", setNumber).maybeSingle();
    const amount = ls?.reps_logged ?? (ls?.duration_seconds != null ? `${ls.duration_seconds}s` : null);
    if (amount != null) detail = ` (${ls?.weight_logged != null ? `${ls.weight_logged} ${ls.weight_unit ?? "kg"} × ` : ""}${amount})`;
  }
  const old = (m.caption as string | null) ?? "";
  const parts = old.split(" · ");
  const note = (/^Set \d+/.test(parts[1] ?? "") ? parts.slice(2) : parts.slice(1)).join(" · ");
  const caption = `${e.exercise_name}${setNumber ? ` · Set ${setNumber}${detail}` : ""}${note ? ` · ${note}` : ""}`;

  const { error } = await sb
    .from("media_uploads")
    .update({
      exercise_prescription_id: exerciseId, set_number: setNumber, caption,
      ...(m.form_verdict ? { form_exercise: e.exercise_name, form_week: e.sessions.weeks.week_number } : {}),
    })
    .eq("id", mediaId);
  if (error) throw new Error(error.message);
  // The chat message that carried the video shows the caption: keep it in step
  await sb.from("messages").update({ body: caption }).eq("media_upload_id", mediaId).eq("sender", "client").eq("body", old);
  return { caption, exerciseId, setNumber, formWeek: m.form_verdict ? e.sessions.weeks.week_number : null };
}

export async function deleteMedia(mediaId: string) {
  const viewer = await getViewer();
  if (!viewer || viewer.role === "none") throw new Error("Please sign in again.");
  const sb = createClient();
  const { data } = await sb.from("media_uploads").select("storage_path, kind").eq("id", mediaId).maybeSingle();
  if (!data) return;
  // Clients can delete their own physique photos; chat items stay for the record.
  if (viewer.role === "client" && data.kind !== "physique_photo") throw new Error("Only photos can be deleted.");
  await sb.storage.from("client-media").remove([data.storage_path]);
  const { error } = await sb.from("media_uploads").delete().eq("id", mediaId);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------
export async function saveNotificationSettings(s: NotificationSettings) {
  const viewer = await getViewer();
  if (!viewer) throw new Error("Please sign in again.");
  const sb = createClient();
  const { error } = await sb
    .from("notification_settings")
    .upsert({ user_id: viewer.userId, ...s, reminder_hour: Math.max(0, Math.min(23, Math.round(s.reminder_hour))), updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

// Says what kind of key was pasted, without revealing it.
function describeKey(k: string) {
  k = k.trim();
  if (k.startsWith("sb_publishable_")) return "it's the publishable key, which is the public one";
  if (k.startsWith("sb_secret_")) return `a secret key, ${k.length} characters`;
  if (k.startsWith("eyJ")) {
    try {
      const role = JSON.parse(Buffer.from(k.split(".")[1], "base64url").toString()).role;
      return role === "service_role" ? "a legacy service_role key that Supabase refused" : `a legacy "${role}" key, not service_role`;
    } catch {
      return "it isn't a complete key";
    }
  }
  return k ? "it doesn't look like a Supabase key" : "it's empty";
}

/** "Send a test": sends a push to the signed-in person and explains any failure in plain words. */
export async function sendTestNotification(): Promise<{ ok: boolean; message: string }> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, message: "Please sign in again." };
  const admin = createAdminClient();
  if (!admin) return { ok: false, message: "Server setup: SUPABASE_SERVICE_ROLE_KEY isn't set on Vercel (or the app wasn't redeployed after adding it)." };
  // A wrong key (e.g. the anon key pasted by mistake) can't see the coaches table.
  const res = await admin.from("coaches").select("id").limit(1);
  if (res.error || !res.data?.length) {
    const why = res.error
      ? `Supabase said ${res.status}: ${[res.error.code, res.error.message, res.error.hint].filter(Boolean).join(" · ") || "no details"}`
      : `the key works but sees no coach rows (status ${res.status})`;
    return { ok: false, message: `Server setup: SUPABASE_SERVICE_ROLE_KEY on Vercel looks wrong (${describeKey(process.env.SUPABASE_SERVICE_ROLE_KEY ?? "")}). ${why}.` };
  }
  const r = await sendPushDetailed(admin, viewer.userId, {
    title: "StrongM8",
    body: "Notifications are working.",
    url: viewer.role === "coach" ? "/coach/inbox" : "/me",
    tag: "test",
  });
  if (!r.configured) return { ok: false, message: "Server setup: NEXT_PUBLIC_VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY isn't set on Vercel." };
  if (!r.devices) return { ok: false, message: "This phone isn't registered yet. Tap \"Turn off here\", then turn notifications on again." };
  if (r.delivered) return { ok: true, message: `Sent to ${r.delivered} device${r.delivered === 1 ? "" : "s"}. It should arrive in a few seconds. If it doesn't, check Settings → Notifications → StrongM8 on the phone, and that Focus / Do Not Disturb is off.` };
  const e = r.errors[0];
  if (e.status === 403 || /vapid|jwt|BadJwtToken|credentials/i.test(e.message))
    return { ok: false, message: `The push service refused the keys (${e.status ?? "error"}: ${e.message}). The two VAPID keys on Vercel probably don't match: re-copy both from .env.local, redeploy, then turn notifications off and on here.` };
  return { ok: false, message: `Sending failed (${e.host}, ${e.status ?? "no status"}: ${e.message || "no details"}).` };
}

/** Coach approved a week: tell the client it's ready (push, else email). */
export async function notifyWeekLive(weekId: string) {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") return;
  await safely(async () => {
    const admin = createAdminClient();
    if (!admin) return;
    const { data: w } = await admin
      .from("weeks")
      .select("id, status, week_number, ask_to_book, programs!inner ( client_id, clients!inner ( name, auth_user_id, status ) )")
      .eq("id", weekId)
      .maybeSingle();
    const week = w as unknown as { status: string; week_number: number; ask_to_book: boolean | null; programs: { client_id: string; clients: { name: string; auth_user_id: string | null; status: string } } } | null;
    if (!week || week.status !== "live" || !week.programs.clients.auth_user_id) return;
    // Still onboarding: publishing their first week means the plan is ready (they subscribe to open it)
    if (week.programs.clients.status === "post_assessment") {
      await markPlanReady(admin, week.programs.client_id);
      return;
    }
    const first = week.programs.clients.name.trim().split(/\s+/)[0];
    await notifyUser(
      admin,
      week.programs.clients.auth_user_id,
      "new_week",
      { title: `Week ${week.week_number} is ready`, body: "Your new week is live. Have a look before your first session.", url: "/plan", tag: "new-week" },
      {
        once: `week:${weekId}`,
        emailNow: {
          subject: `Your Week ${week.week_number} is ready`,
          lines: [`Hi ${first},`, `Week ${week.week_number} of your program is live in the StrongM8 app.`],
          button: "Open my week",
        },
      }
    );
    // Chirag ticked "ask them to book a follow-up call" on the draft
    if (week.ask_to_book) {
      await notifyUser(
        admin,
        week.programs.clients.auth_user_id,
        "messages",
        { title: "Book a call with Chirag", body: `Chirag would like a follow-up call with you this week. Pick a time that suits you.`, url: "/book", tag: "book-call" },
        {
          once: `book-ask:${weekId}`,
          emailNow: {
            subject: "Book a follow-up call with Chirag",
            lines: [`Hi ${first},`, `Chirag would like a follow-up call with you this week (Week ${week.week_number}). Pick a time that suits you in the StrongM8 app.`],
            button: "Book a call",
          },
        }
      );
    }
  });
}
