"use server";

// The public waitlist sign-up (app.strongm8.com/join) and the coach's
// Approve / Decline. Approving creates the client record (Waitlisted) so the
// person can sign in with that email; Chirag then sends the WhatsApp invite.

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { coachUserIds, notifyUser, sendEmail } from "@/lib/notify";
import { EXTEND_HOURS, INVITE_HOURS, openInvites, positionOf, waitEstimate, waitlistSettings } from "@/lib/waitlist-queue";

const clean = (s: unknown, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export async function joinWaitlist(form: Record<string, string>) {
  // A hidden field people never see: bots fill it in
  if (form.website) return { ok: true };
  const name = clean(form.name, 120);
  const email = clean(form.email, 200).toLowerCase();
  const phone = clean(form.phone, 40);
  const age = parseInt(form.age, 10);
  if (!name) throw new Error("Please enter your name.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Please enter a valid email address.");
  if (phone.replace(/\D/g, "").length < 8) throw new Error("Please enter your phone number with the country code.");
  if (!Number.isFinite(age) || age < 14 || age > 100) throw new Error("Please enter your age.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Sign-ups aren't open right now. Please message Chirag.");

  const row = { name, email, phone, age, profession: clean(form.profession, 200) || null, city: clean(form.city, 120) || null, goals: clean(form.goals, 1000) || null, source: "app" };
  const { data: existing } = await admin.from("waitlist_leads").select("id, status, created_at, signed_up_at, invite_expires_at").ilike("email", email).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (existing && existing.status === "new") {
    await admin.from("waitlist_leads").update(row).eq("id", existing.id); // updated details, same place in the queue
    return { ok: true, again: true, ...(await placeFor(admin, existing.id as string, existing.created_at as string)) };
  }
  // Invited already and the window is still open (or they've paid): no second place
  if (existing && existing.status === "approved" && (existing.signed_up_at || !existing.invite_expires_at || Date.parse(existing.invite_expires_at as string) > Date.now()))
    throw new Error(existing.signed_up_at ? "You're already signed up with StrongM8. Sign in with this email." : "You've already been invited. Open the StrongM8 app, sign in with this email and pay the onboarding fee to keep your place.");
  const { data: created, error } = await admin.from("waitlist_leads").insert(row).select("id, created_at").single();
  if (error || !created) throw new Error("Something went wrong. Please try again.");
  const place = await placeFor(admin, created.id as string, created.created_at as string);
  // A confirmation with their place, and a link to check it later
  await sendEmail(
    email,
    "You're on the StrongM8 waitlist",
    [
      `Hi ${name.split(/\s+/)[0]},`,
      `You're number ${place.position} on the waitlist.${place.estimate ? ` Rough wait: ${place.estimate}. It's an estimate, not a promise: places open as clients finish or move on.` : ""}`,
      `When it's your turn I'll message you on WhatsApp. You'll then have ${INVITE_HOURS} hours to sign in to the app and pay the onboarding fee; after that the place goes to the next person.`,
      "Chirag",
    ],
    `/join/place/${created.id}`,
    "Check my place"
  ).catch(() => false);
  for (const uid of await coachUserIds(admin)) {
    await notifyUser(admin, uid, "messages", { title: `${name} joined the waitlist`, body: [row.profession, row.city, age ? `${age}` : null].filter(Boolean).join(" · "), url: "/coach/waitlist", tag: "waitlist" }).catch(() => {});
  }
  return { ok: true, ...place };
}

async function placeFor(admin: NonNullable<ReturnType<typeof createAdminClient>>, id: string, createdAt: string) {
  const [position, settings] = await Promise.all([positionOf(admin, createdAt), waitlistSettings(admin)]);
  const est = await waitEstimate(admin, position, settings.days_per_spot);
  return { id, position, estimate: est?.text ?? null };
}

async function coach() {
  const v = await getViewer();
  if (v?.role !== "coach") throw new Error("Coach only.");
  const admin = createAdminClient();
  if (!admin) throw new Error("SUPABASE_SERVICE_ROLE_KEY missing.");
  return admin;
}

/**
 * Approve: create (or reuse) the client record as Waitlisted and return the
 * WhatsApp invite. The 48-hour window starts when Chirag marks the invite as
 * sent (markInviteSent). Only as many invites can be open at once as he's set.
 */
export async function approveLead(leadId: string) {
  const admin = await coach();
  const { data: lead } = await admin.from("waitlist_leads").select("*").eq("id", leadId).single();
  if (!lead) throw new Error("Lead not found.");
  if (lead.status !== "new") throw new Error("This person has already been decided.");
  const [open, settings] = await Promise.all([openInvites(admin), waitlistSettings(admin)]);
  if (open.length >= settings.max_open_invites)
    throw new Error(`${open.map((o) => o.name).join(" and ")} ${open.length === 1 ? "has" : "have"} an open invite. You can approve the next person once ${open.length === 1 ? "they sign" : "they've signed"} up or the window closes.`);
  const email = (lead.email as string).toLowerCase();
  let { data: client } = await admin.from("clients").select("id, status, auth_user_id").ilike("email", email).maybeSingle();
  if (!client) {
    const { data, error } = await admin
      .from("clients")
      .insert({ name: lead.name, email, phone: lead.phone, profession: lead.profession, location: lead.city, status: "waitlisted", currency: "INR", timezone: "Asia/Kolkata" })
      .select("id, status, auth_user_id")
      .single();
    if (error) throw new Error(error.message);
    client = data;
  } else if (client.status === "cancelled") {
    // Their last window closed before they paid: switch the record back on
    const { data: lapsed } = await admin.from("waitlist_leads").select("id").eq("client_id", client.id).eq("status", "expired").limit(1);
    if (lapsed?.length) await admin.from("clients").update({ status: "waitlisted", app_access: true }).eq("id", client.id);
  }
  await admin.from("onboarding").upsert({ client_id: client!.id }, { onConflict: "client_id", ignoreDuplicates: true });
  await admin.from("waitlist_leads").update({ status: "approved", client_id: client!.id, decided_at: new Date().toISOString() }).eq("id", leadId);
  revalidatePath("/coach/waitlist");
  revalidatePath("/coach");
  return { whatsapp: inviteLink(lead.name as string, email, lead.phone as string | null) };
}

/** Chirag has sent the WhatsApp invite: the 48 hours (to sign in and pay the onboarding fee) start now, and they get the same invite by email. */
export async function markInviteSent(leadId: string) {
  const admin = await coach();
  const { data: lead } = await admin.from("waitlist_leads").select("name, email, status, signed_up_at, invited_at").eq("id", leadId).single();
  if (!lead || lead.status !== "approved") throw new Error("This invite isn't open.");
  if (lead.invited_at) return;
  const now = Date.now();
  const expires = new Date(now + INVITE_HOURS * 3600000).toISOString();
  await admin.from("waitlist_leads").update({ invited_at: new Date(now).toISOString(), invite_expires_at: lead.signed_up_at ? null : expires }).eq("id", leadId);
  const first = (lead.name as string).trim().split(/\s+/)[0];
  if (!lead.signed_up_at)
    await sendEmail(
      lead.email as string,
      "Your spot at StrongM8",
      [
        `Hi ${first},`,
        `Good news: I have a spot for you! Please sign in and pay the onboarding fee within ${INVITE_HOURS} hours. If that isn't done by then, the place goes to the next person on the waitlist.`,
        `Open the StrongM8 app and sign in with this email (${lead.email}). It walks you through everything: how training with me works, the onboarding fee, a short About you form, your fitness tests and booking your Start call with me. Most people start training within about a week.`,
        "Install guide (no App Store needed): https://app.strongm8.com/install-guide.pdf",
        "Chirag",
      ],
      "/login",
      "Open StrongM8"
    ).catch(() => false);
  revalidatePath("/coach/waitlist");
}

/** A bit more time for someone who's asked. */
export async function extendInvite(leadId: string) {
  const admin = await coach();
  const { data: lead } = await admin.from("waitlist_leads").select("status, signed_up_at, invite_expires_at").eq("id", leadId).single();
  if (!lead || lead.status !== "approved" || lead.signed_up_at || !lead.invite_expires_at) throw new Error("This invite isn't running.");
  const base = Math.max(Date.now(), Date.parse(lead.invite_expires_at as string));
  await admin.from("waitlist_leads").update({ invite_expires_at: new Date(base + EXTEND_HOURS * 3600000).toISOString(), invite_reminded_at: null }).eq("id", leadId);
  revalidatePath("/coach/waitlist");
}

/** How many invites can be open at once, and the optional "days per spot" behind the wait estimate. */
export async function saveWaitlistSettings(maxOpen: number, daysPerSpot: number | null) {
  const admin = await coach();
  const max = Math.min(10, Math.max(1, Math.round(maxOpen) || 1));
  const days = daysPerSpot && daysPerSpot > 0 ? Math.min(365, daysPerSpot) : null;
  await admin.from("waitlist_settings").update({ max_open_invites: max, days_per_spot: days }).eq("id", true);
  revalidatePath("/coach/waitlist");
}

export async function declineLead(leadId: string) {
  const admin = await coach();
  await admin.from("waitlist_leads").update({ status: "declined", decided_at: new Date().toISOString() }).eq("id", leadId);
  revalidatePath("/coach/waitlist");
}

/** Put a lead back in the queue (undo an approve that hasn't been used, or a decline). */
export async function reopenLead(leadId: string) {
  const admin = await coach();
  await admin.from("waitlist_leads").update({ status: "new", decided_at: null }).eq("id", leadId);
  revalidatePath("/coach/waitlist");
}

export async function resendInvite(leadId: string) {
  const admin = await coach();
  const { data: lead } = await admin.from("waitlist_leads").select("name, email, phone").eq("id", leadId).single();
  if (!lead) throw new Error("Lead not found.");
  return { whatsapp: inviteLink(lead.name as string, lead.email as string, lead.phone as string | null) };
}

/** The WhatsApp invite: Chirag presses send himself. */
function inviteLink(name: string, email: string, phone: string | null) {
  const first = name.trim().split(/\s+/)[0];
  const text = [
    `Hi ${first}, Chirag here from StrongM8. Good news: I have a spot for you!`,
    "",
    "Here's how to get started:",
    "1. Install the StrongM8 app (it takes a minute, no App Store needed). Step-by-step guide: https://app.strongm8.com/install-guide.pdf",
    `2. Sign in with this email: ${email}`,
    "3. The app walks you through everything: how training with me works, the onboarding fee, a short About you form, your fitness tests and booking your Start call with me. Most people start training within about a week.",
    "",
    "Please sign in and pay the onboarding fee within 48 hours of this message. If that isn't done by then, the place goes to the next person on the waitlist.",
    "",
    "If anything's unclear, just message me. Looking forward to working with you!",
  ].join("\n");
  const digits = (phone ?? "").replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
