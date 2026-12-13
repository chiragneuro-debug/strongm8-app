"use server";

// Breaks from training: the client's Take a break / Restart training buttons
// on the Me page, asking Chirag for a break, and the coach's Reactivate.
// Rules in lib/pause.ts; the work in lib/pause-server.ts.

import { revalidatePath } from "next/cache";
import { waitUntil } from "@vercel/functions";
import { getViewer } from "@/lib/auth";
import { createAdminClient, type Admin } from "@/lib/supabase/admin";
import { cancelCallsUntil, endCoaching, endPause, logEvent, pausePayments, pausesOf, pauseStatus, tellCoach } from "@/lib/pause-server";
import { addDays, BLOCKER_TEXT, canReactivate, selfPauseOn } from "@/lib/pause";
import { localNow } from "@/lib/cycle";
import { niceDate } from "@/lib/dates";
import { coachUserIds, notifyUser, preview } from "@/lib/notify";
import { dayOffReply } from "@/lib/day-off";

function admin(): Admin {
  const a = createAdminClient();
  if (!a) throw new Error("This isn't set up on the server yet. Please message Chirag in Chat.");
  return a;
}

async function client() {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "client") throw new Error("Please sign in again.");
  if (!selfPauseOn(viewer.client.name)) throw new Error("Breaks aren't open yet. Please message Chirag in Chat.");
  return viewer;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The client pauses their training now, after agreeing to the rules on screen. */
export async function startBreak(input: { agreed: boolean; reason?: string }) {
  const viewer = await client();
  if (!input.agreed) throw new Error("Please tick that you understand how breaks work.");
  const db = admin();
  const st = await pauseStatus(db, viewer.client.id);
  if (st.blocker) throw new Error(BLOCKER_TEXT[st.blocker]);
  const lastDay = st.lastDay;
  const reason = input.reason?.trim().slice(0, 500) || null;

  // Money first: if Razorpay refuses, nothing else changes
  const pay = await pausePayments(db, viewer.client.id);
  const { data: row, error } = await db
    .from("pauses")
    .insert({ client_id: viewer.client.id, by_client: true, started_on: st.today, last_day: lastDay, reason, agreed_at: new Date().toISOString(), razorpay: pay.razorpay, cancelled_subscriptions: pay.cancelled })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const { error: e2 } = await db.from("clients").update({ status: "paused" }).eq("id", viewer.client.id);
  if (e2) throw new Error(e2.message);
  const calls = await cancelCallsUntil(db, viewer.client.id, lastDay).catch(() => [] as string[]);
  if (calls.length) await db.from("pauses").update({ cancelled_calls: calls.length }).eq("id", row.id);
  await logEvent(db, "client.paused", { client_id: viewer.client.id, pause_id: row.id, last_day: lastDay, razorpay: pay.razorpay, cancelled: pay.cancelled, calls });

  const first = viewer.client.name.trim().split(/\s+/)[0];
  const bits = [
    `Back by ${niceDate(lastDay, { weekday: true })} or coaching ends.`,
    pay.razorpay === "paused" ? "Razorpay paused." : pay.razorpay === "manual" ? "Pays by manual UPI: nothing to pause." : pay.razorpay === "left" ? `Subscription was ${pay.main?.status}, left as it is.` : "No subscription linked.",
    pay.cancelled.length ? `New-price subscription cancelled (${pay.cancelled.join(", ")}): they'll approve the new price again when back.` : "",
    calls.length ? `Cancelled: ${calls.join("; ")}.` : "",
    reason ? `Reason: ${preview(reason, 140)}` : "",
  ].filter(Boolean);
  waitUntil(tellCoach(db, `client-paused:${row.id}`, `${first} is taking a break`, bits.join(" "), `/coach/clients/${viewer.client.id}`));
  revalidatePath("/", "layout");
  return { lastDay, razorpay: pay.razorpay, calls };
}

/** The client comes back: their next week starts on `restartOn`. */
export async function restartTraining(restartOn: string) {
  const viewer = await client();
  if (!DATE.test(restartOn)) throw new Error("Pick the day you'd like to start again.");
  const db = admin();
  const pauses = await pausesOf(db, viewer.client.id);
  const open = pauses.find((p) => !p.ended_on);
  const today = localNow(viewer.client.timezone || "Asia/Kolkata").date;
  if (!open || viewer.client.status !== "paused") throw new Error("You're not on a break.");
  if (!open.by_client) throw new Error("Chirag paused your coaching, so he'll restart it. Message him in Chat.");
  const latest = open.last_day && open.last_day > today ? open.last_day : addDays(today, 1);
  if (restartOn < today || restartOn > latest) throw new Error(`Pick a day between today and ${niceDate(latest)}.`);
  const r = await endPause(db, viewer.client.id, viewer.client.name, restartOn, today, "resumed");
  if (r.review) waitUntil(r.review);
  await logEvent(db, "client.resumed", { client_id: viewer.client.id, pause_id: open.id, restart_on: restartOn, razorpay: r.razorpay });
  const first = viewer.client.name.trim().split(/\s+/)[0];
  waitUntil(
    tellCoach(
      db, `client-resumed:${open.id}`, `${first} is back from their break`,
      `Next week starts ${niceDate(restartOn, { weekday: true })}.${r.draft ? " It's drafted now: review and publish it." : r.moved ? " Their next week was moved to that day." : ""}${r.razorpay === "resumed" ? " Razorpay is charging again." : ""}`,
      `/coach/clients/${viewer.client.id}`
    )
  );
  revalidatePath("/", "layout");
  return { restartOn, drafted: !!r.draft };
}

/** Breaks used up (or not allowed now): the request goes to Chirag as a chat message. */
export async function askForBreak(input: { from: string; to: string; reason: string }) {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "client") throw new Error("Please sign in again.");
  if (!DATE.test(input.from) || !DATE.test(input.to) || input.to < input.from) throw new Error("Pick the dates you'd like off.");
  const reason = input.reason.trim().slice(0, 800);
  if (!reason) throw new Error("Tell Chirag a little about why.");
  const db = admin();
  const body = `Break request: I'd like to pause my training from ${niceDate(input.from, { weekday: true })} to ${niceDate(input.to, { weekday: true })}.\n\n${reason}`;
  const { error } = await db.from("messages").insert({ client_id: viewer.client.id, sender: "client", sender_user_id: viewer.userId, body });
  if (error) throw new Error(error.message);
  const first = viewer.client.name.trim().split(/\s+/)[0];
  for (const uid of await coachUserIds(db)) await notifyUser(db, uid, "messages", { title: `${first} is asking for a break`, body: preview(body), url: `/coach/inbox/${viewer.client.id}`, tag: "chat" }).catch(() => {});
  await dayOffReply(db, viewer.client.id).catch(() => {});
  revalidatePath("/chat");
}

/** Coach: restart a client whose coaching ended after a break, within 4 weeks of that. */
export async function reactivateClient(clientId: string, restartOn: string) {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "coach") throw new Error("Coach only.");
  if (!DATE.test(restartOn)) throw new Error("Pick the day their next week starts.");
  const db = admin();
  const { data: c } = await db.from("clients").select("id, name, status, timezone").eq("id", clientId).single();
  if (!c) throw new Error("Client not found.");
  const today = localNow(c.timezone || "Asia/Kolkata").date;
  const can = canReactivate(await pausesOf(db, clientId), c.status, today);
  if (!can) throw new Error("Only clients whose coaching ended after a break can be reactivated here.");
  if (!can.open) throw new Error(`It's more than 4 weeks since their coaching ended (${niceDate(can.until)} was the last day), so they need to go through onboarding again.`);
  const r = await endPause(db, clientId, c.name, restartOn, today, "reactivated");
  if (r.review) waitUntil(r.review);
  await logEvent(db, "coach.reactivated", { client_id: clientId, by: viewer.userId, restart_on: restartOn });
  const { data: u } = await db.from("clients").select("auth_user_id").eq("id", clientId).single();
  if (u?.auth_user_id)
    waitUntil(
      notifyUser(db, u.auth_user_id, "messages", { title: "Welcome back", body: `Chirag has restarted your coaching. Your next week starts ${niceDate(restartOn, { weekday: true })}. Subscribe again in the app to keep it going.`, url: "/today", tag: "reactivated" }).then(() => {}, () => {})
    );
  revalidatePath("/coach", "layout");
  return { drafted: !!r.draft, moved: r.moved };
}

/** Coach: end a client's coaching for good (or until they return): Razorpay subscription cancelled, upcoming calls cancelled, client moved to Past clients (Completed). */
export async function endClientCoaching(clientId: string) {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "coach") throw new Error("Coach only.");
  const db = admin();
  const { data: c } = await db.from("clients").select("id, name, status, timezone").eq("id", clientId).single();
  if (!c) throw new Error("Client not found.");
  if (c.status !== "active" && c.status !== "paused") throw new Error("Only active or paused clients can be ended here.");
  const today = localNow(c.timezone || "Asia/Kolkata").date;
  const open = (await pausesOf(db, clientId)).find((p) => !p.ended_on) ?? null;
  const r = await endCoaching(db, clientId, open?.id ?? null, today);
  const calls = await cancelCallsUntil(db, clientId, addDays(today, 365)).catch(() => [] as string[]);
  await logEvent(db, "coach.ended", { client_id: clientId, by: viewer.userId, cancelled: r.stopped, failed: r.failed, calls });
  revalidatePath("/coach", "layout");
  return { cancelled: r.stopped.length, failed: r.failed, calls };
}
