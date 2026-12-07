"use server";

// Booking calls. All writes go through the server with the secret key, after
// checking who is asking: clients can only book, move or cancel their own
// calls, within the coach's rules; the database refuses overlapping bookings.

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createAdminClient, type Admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { createEvent, deleteEvent, moveEvent, NotConnected } from "@/lib/google";
import { fmtWhen, loadConfig, pathwayAllows, slotsFor, titleFor, type CallType } from "@/lib/booking";
import { coachUserIds, notifyUser } from "@/lib/notify";

type Who = { admin: Admin; role: "client" | "coach"; clientId: string };

async function who(clientIdForCoach?: string): Promise<Who> {
  const viewer = await getViewer();
  if (!viewer || viewer.role === "none") throw new Error("Please sign in again.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Booking isn't set up on the server yet.");
  if (viewer.role === "client") return { admin, role: "client", clientId: viewer.client.id };
  if (!clientIdForCoach) throw new Error("Which client?");
  return { admin, role: "coach", clientId: clientIdForCoach };
}

function friendly(e: unknown): never {
  if (e instanceof NotConnected) throw new Error("Booking is paused for a moment. Please message Chirag in Chat.");
  throw e instanceof Error ? e : new Error(String(e));
}

async function clientInfo(admin: Admin, clientId: string) {
  const [{ data }, { data: o }] = await Promise.all([
    admin.from("clients").select("id, name, email, status, timezone, auth_user_id").eq("id", clientId).single(),
    admin.from("onboarding").select("pathway").eq("client_id", clientId).maybeSingle(),
  ]);
  return { ...(data as { id: string; name: string; email: string | null; status: string; timezone: string; auth_user_id: string | null }), pathway: (o?.pathway as string | undefined) ?? "v2" };
}

function allowed(t: CallType, client: { status: string; pathway: string }, role: "client" | "coach", rescheduling = false) {
  return role === "coach" || (t.client_statuses.includes(client.status) && pathwayAllows(t.code, client.status, client.pathway, { rescheduling }));
}

async function notifyCoach(admin: Admin, title: string, body: string, url = "/coach/calendar") {
  for (const uid of await coachUserIds(admin)) await notifyUser(admin, uid, "messages", { title, body, url, tag: "booking" }).catch(() => {});
}
async function notifyClient(admin: Admin, userId: string | null, title: string, body: string) {
  if (userId) await notifyUser(admin, userId, "messages", { title, body, url: "/book", tag: "booking" }).catch(() => {});
}

/** Free slots (as timestamps) for a call type, for the signed-in client or a client the coach picks. */
export async function getSlots(callType: string, opts: { clientId?: string; rescheduleId?: string } = {}) {
  const { admin, role, clientId } = await who(opts.clientId);
  const client = await clientInfo(admin, clientId);
  const { types, settings } = await loadConfig(admin);
  const t = types.find((x) => x.code === callType);
  if (!t || !allowed(t, client, role, !!opts.rescheduleId)) throw new Error("That call type isn't available to book.");
  try {
    const { slots } = await slotsFor(admin, t, settings, { ignoreBookingId: opts.rescheduleId, coach: role === "coach" });
    return slots.map((s) => s.start);
  } catch (e) {
    friendly(e);
  }
}

export async function bookCall(callType: string, start: number, opts: { clientId?: string; rescheduleId?: string } = {}) {
  const { admin, role, clientId } = await who(opts.clientId);
  const client = await clientInfo(admin, clientId);
  const { types, settings } = await loadConfig(admin);
  const t = types.find((x) => x.code === callType);
  if (!t || !allowed(t, client, role, !!opts.rescheduleId)) throw new Error("That call type isn't available to book.");

  let existing: { id: string; google_event_id: string | null; starts_at: string; call_type: string } | null = null;
  if (opts.rescheduleId) {
    const { data } = await admin.from("bookings").select("id, google_event_id, starts_at, call_type, client_id, status").eq("id", opts.rescheduleId).single();
    if (!data || data.client_id !== clientId || data.status !== "booked" || data.call_type !== callType) throw new Error("That booking can't be changed.");
    if (role === "client" && Date.parse(data.starts_at) - Date.now() < t.cancel_notice_hours * 3600000)
      throw new Error(`Calls can only be moved more than ${t.cancel_notice_hours} hours ahead. Message Chirag in Chat instead.`);
    existing = data;
  } else if (role === "client") {
    const { count } = await admin
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("client_id", clientId)
      .eq("call_type", callType)
      .eq("status", "booked")
      .gt("starts_at", new Date().toISOString());
    if (count) throw new Error(`You already have a ${t.label.toLowerCase()} booked. Move that one instead.`);
  }

  // Check the slot is still free right now
  try {
    const { slots } = await slotsFor(admin, t, settings, { ignoreBookingId: existing?.id, coach: role === "coach" });
    if (!slots.some((s) => s.start === start)) throw new Error("Sorry, that time was just taken. Please pick another.");
  } catch (e) {
    friendly(e);
  }
  const startsAt = new Date(start);
  const endsAt = new Date(start + t.duration_minutes * 60000);
  const title = titleFor(t, client.name);

  if (existing) {
    const { error } = await admin
      .from("bookings")
      .update({ starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), updated_at: new Date().toISOString() })
      .eq("id", existing.id);
    if (error) throw new Error(error.code === "23P01" ? "Sorry, that time was just taken. Please pick another." : error.message);
    try {
      if (existing.google_event_id) {
        const { meetLink } = await moveEvent(admin, existing.google_event_id, startsAt, endsAt);
        if (meetLink) await admin.from("bookings").update({ meet_link: meetLink }).eq("id", existing.id);
      }
    } catch (e) {
      // Put it back so the app and the calendar agree
      await admin.from("bookings").update({ starts_at: existing.starts_at, ends_at: new Date(Date.parse(existing.starts_at) + t.duration_minutes * 60000).toISOString() }).eq("id", existing.id);
      friendly(e);
    }
    const when = fmtWhen(startsAt.getTime(), "Asia/Kolkata");
    if (role === "client") await notifyCoach(admin, `${client.name} moved their call`, `${t.label}: now ${when} (from ${fmtWhen(existing.starts_at, "Asia/Kolkata")})`);
    else await notifyClient(admin, client.auth_user_id, "Your call was moved", `${t.label}: now ${fmtWhen(startsAt.getTime(), client.timezone)}`);
    revalidatePath("/book");
    revalidatePath("/coach/calendar");
    return { id: existing.id };
  }

  const { data: row, error } = await admin
    .from("bookings")
    .insert({ client_id: clientId, call_type: callType, starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), title })
    .select("id")
    .single();
  if (error) throw new Error(error.code === "23P01" ? "Sorry, that time was just taken. Please pick another." : error.message);
  try {
    const ev = await createEvent(admin, {
      summary: title,
      start: startsAt,
      end: endsAt,
      attendeeEmail: client.email,
      description: `${t.label}, booked in the StrongM8 app.\nTo move or cancel: app.strongm8.com/book`,
      requestId: row.id,
    });
    await admin.from("bookings").update({ google_event_id: ev.id, meet_link: ev.meetLink }).eq("id", row.id);
  } catch (e) {
    await admin.from("bookings").delete().eq("id", row.id);
    friendly(e);
  }
  if (role === "client") await notifyCoach(admin, `${client.name} booked a call`, `${t.label}: ${fmtWhen(startsAt.getTime(), "Asia/Kolkata")}`);
  else await notifyClient(admin, client.auth_user_id, "Call booked", `${t.label}: ${fmtWhen(startsAt.getTime(), client.timezone)}`);
  revalidatePath("/book");
  revalidatePath("/coach/calendar");
  return { id: row.id as string };
}

export async function cancelCall(bookingId: string) {
  const viewer = await getViewer();
  if (!viewer || viewer.role === "none") throw new Error("Please sign in again.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Booking isn't set up on the server yet.");
  const { data: b } = await admin.from("bookings").select("id, client_id, call_type, starts_at, status, google_event_id").eq("id", bookingId).single();
  if (!b || b.status !== "booked") throw new Error("That booking can't be cancelled.");
  const role = viewer.role;
  if (role === "client" && b.client_id !== viewer.client.id) throw new Error("That booking can't be cancelled.");
  const { types } = await loadConfig(admin);
  const t = types.find((x) => x.code === b.call_type)!;
  if (role === "client" && Date.parse(b.starts_at) - Date.now() < t.cancel_notice_hours * 3600000)
    throw new Error(`Calls can only be cancelled more than ${t.cancel_notice_hours} hours ahead. Message Chirag in Chat instead.`);
  try {
    if (b.google_event_id) await deleteEvent(admin, b.google_event_id);
  } catch (e) {
    friendly(e);
  }
  await admin.from("bookings").update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancelled_by: role, updated_at: new Date().toISOString() }).eq("id", b.id);
  const client = await clientInfo(admin, b.client_id);
  if (role === "client") await notifyCoach(admin, `${client.name} cancelled a call`, `${t.label} on ${fmtWhen(b.starts_at, "Asia/Kolkata")}`);
  else await notifyClient(admin, client.auth_user_id, "Call cancelled", `${t.label} on ${fmtWhen(b.starts_at, client.timezone)} was cancelled. Book a new time in the app.`);
  revalidatePath("/book");
  revalidatePath("/coach/calendar");
}

// ---------------------------------------------------------------------------
// Coach settings
// ---------------------------------------------------------------------------
export async function saveBookingSettings(input: {
  settings: { available_title: string; slot_step_minutes: number; max_days_ahead: number };
  types: { code: string; duration_minutes: number; buffer_minutes: number; min_notice_hours: number; cancel_notice_hours: number }[];
}) {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Coach only.");
  const sb = createClient();
  const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)));
  const { error } = await sb
    .from("booking_settings")
    .update({
      available_title: input.settings.available_title.trim() || "Available",
      slot_step_minutes: clamp(input.settings.slot_step_minutes, 5, 60),
      max_days_ahead: clamp(input.settings.max_days_ahead, 1, 60),
      updated_at: new Date().toISOString(),
    })
    .eq("id", true);
  if (error) throw new Error(error.message);
  for (const t of input.types) {
    const { error: e } = await sb
      .from("call_types")
      .update({
        duration_minutes: clamp(t.duration_minutes, 5, 180),
        buffer_minutes: clamp(t.buffer_minutes, 0, 60),
        min_notice_hours: clamp(t.min_notice_hours, 0, 168),
        cancel_notice_hours: clamp(t.cancel_notice_hours, 0, 168),
      })
      .eq("code", t.code);
    if (e) throw new Error(e.message);
  }
  revalidatePath("/coach/calendar");
}

export async function disconnectGoogle() {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Coach only.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Server key missing.");
  await admin.from("google_connections").delete().eq("id", true);
  revalidatePath("/coach/calendar");
}

/** Pulls calls booked straight on Google Calendar (next 4 weeks) into the app. */
export async function importGoogleCalls() {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Coach only.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Server key missing.");
  const { importCalendarCalls } = await import("@/lib/calendar-import");
  const r = await importCalendarCalls(admin as Admin);
  revalidatePath("/coach", "layout");
  revalidatePath("/book");
  return r;
}
