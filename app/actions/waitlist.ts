"use server";

// The public waitlist sign-up (app.strongm8.com/join) and the coach's
// Approve / Decline. Approving creates the client record (Waitlisted) so the
// person can sign in with that email; Chirag then sends the WhatsApp invite.

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { coachUserIds, notifyUser, sendEmail } from "@/lib/notify";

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
  const { data: existing } = await admin.from("waitlist_leads").select("id, status").ilike("email", email).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (existing && existing.status === "new") {
    await admin.from("waitlist_leads").update(row).eq("id", existing.id); // updated details, same place in the queue
    return { ok: true, again: true };
  }
  const { error } = await admin.from("waitlist_leads").insert(row);
  if (error) throw new Error("Something went wrong. Please try again.");
  for (const uid of await coachUserIds(admin)) {
    await notifyUser(admin, uid, "messages", { title: `${name} joined the waitlist`, body: [row.profession, row.city, age ? `${age}` : null].filter(Boolean).join(" · "), url: "/coach/waitlist", tag: "waitlist" }).catch(() => {});
  }
  return { ok: true };
}

async function coach() {
  const v = await getViewer();
  if (v?.role !== "coach") throw new Error("Coach only.");
  const admin = createAdminClient();
  if (!admin) throw new Error("SUPABASE_SERVICE_ROLE_KEY missing.");
  return admin;
}

/** Approve: create (or reuse) the client record as Waitlisted. Returns the WhatsApp invite link. */
export async function approveLead(leadId: string) {
  const admin = await coach();
  const { data: lead } = await admin.from("waitlist_leads").select("*").eq("id", leadId).single();
  if (!lead) throw new Error("Lead not found.");
  const email = (lead.email as string).toLowerCase();
  let { data: client } = await admin.from("clients").select("id, status").ilike("email", email).maybeSingle();
  if (!client) {
    const { data, error } = await admin
      .from("clients")
      .insert({ name: lead.name, email, phone: lead.phone, profession: lead.profession, location: lead.city, status: "waitlisted", currency: "INR", timezone: "Asia/Kolkata" })
      .select("id, status")
      .single();
    if (error) throw new Error(error.message);
    client = data;
  }
  await admin.from("onboarding").upsert({ client_id: client!.id }, { onConflict: "client_id", ignoreDuplicates: true });
  await admin.from("waitlist_leads").update({ status: "approved", client_id: client!.id, decided_at: new Date().toISOString() }).eq("id", leadId);
  // The invite by email too (once email is set up), so it doesn't depend on WhatsApp
  const first = (lead.name as string).trim().split(/\s+/)[0];
  await sendEmail(
    email,
    "Your spot at StrongM8",
    [
      `Hi ${first},`,
      "Good news: I have a spot for you!",
      `Open the StrongM8 app and sign in with this email (${email}). It walks you through everything: how training with me works, the onboarding fee, a short About you form, your fitness tests and booking your Start call with me. Most people start training within about a week.`,
      "Install guide (no App Store needed): https://app.strongm8.com/install-guide.pdf",
      "Chirag",
    ],
    "/login",
    "Open StrongM8"
  ).catch(() => false);
  revalidatePath("/coach/waitlist");
  revalidatePath("/coach");
  return { whatsapp: inviteLink(lead.name as string, email, lead.phone as string | null) };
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
    "The app is new and in beta, so tell me if anything's unclear. Looking forward to working with you!",
  ].join("\n");
  const digits = (phone ?? "").replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
