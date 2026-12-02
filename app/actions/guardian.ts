"use server";

import { createHash, randomBytes } from "crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getViewer, firstName } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { TERMS_VERSION } from "@/lib/terms";
import { LINK_DAYS, RELATIONSHIPS, isMinor } from "@/lib/guardian";
import { coachUserIds, emailConfigured, notifyUser, sendEmail } from "@/lib/notify";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.strongm8.com";
const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function admin() {
  const a = createAdminClient();
  if (!a) throw new Error("Server not set up (SUPABASE_SERVICE_ROLE_KEY missing).");
  return a;
}

function clean(g: { name: string; relationship: string; email?: string }) {
  const name = g.name.trim().replace(/\s+/g, " ").slice(0, 120);
  const email = (g.email ?? "").trim().toLowerCase().slice(0, 200);
  if (name.split(" ").length < 2) throw new Error("Please give your parent's or guardian's full name.");
  if (!(RELATIONSHIPS as readonly string[]).includes(g.relationship)) throw new Error("Please choose how they're related to you.");
  if (email && !EMAIL_RE.test(email)) throw new Error("That email address doesn't look right.");
  return { name, relationship: g.relationship, email: email || null };
}

/**
 * The client (under 18) names their parent or guardian. Makes a one-time link
 * (any earlier unused link stops working), emails it when there's an address,
 * and returns it so they can also send it on WhatsApp.
 */
export async function requestGuardianConsent(g: { name: string; relationship: string; email?: string }) {
  const viewer = await getViewer();
  if (viewer?.role !== "client") throw new Error("Please sign in again.");
  const who = clean(g);
  const a = admin();
  const now = new Date();
  await a.from("guardian_requests").update({ expires_at: now.toISOString() }).eq("client_id", viewer.client.id).is("used_at", null);
  const token = randomBytes(24).toString("base64url");
  const { error } = await a.from("guardian_requests").insert({
    token_hash: hash(token), client_id: viewer.client.id,
    guardian_name: who.name, guardian_email: who.email, relationship: who.relationship,
    expires_at: new Date(now.getTime() + LINK_DAYS * 86400000).toISOString(),
  });
  if (error) throw new Error(error.message);
  const url = `${APP_URL}/guardian/${token}`;
  const child = viewer.client.name.trim();
  let emailed = false;
  if (who.email && emailConfigured()) {
    emailed = await sendEmail(
      who.email,
      `${firstName(child)} needs your OK to use StrongM8`,
      [
        `Hi ${firstName(who.name)},`,
        `${child} has joined StrongM8, an online strength and fitness coaching service run by Chirag. Because ${firstName(child)} is under 18, a parent or legal guardian needs to agree to our terms on their behalf and consent to us handling their personal and health information.`,
        `It takes a couple of minutes. The link works for ${LINK_DAYS} days.`,
      ],
      url,
      "Read and agree",
      `You're getting this because ${child} named you as their parent or guardian in the StrongM8 app. If that's wrong, ignore this email. Questions: admin@strongm8.com.`
    ).catch(() => false);
  }
  return { url, emailed, emailConfigured: emailConfigured() };
}

/** A pending link's details, for the guardian's page. Null when it's used up or expired. */
export async function guardianRequest(token: string) {
  if (!token || token.length > 100) return null;
  const { data } = await admin()
    .from("guardian_requests")
    .select("id, client_id, guardian_name, relationship, expires_at, used_at, clients ( name, date_of_birth )")
    .eq("token_hash", hash(token))
    .maybeSingle();
  if (!data || data.used_at || new Date(data.expires_at) < new Date()) return null;
  const c = data.clients as unknown as { name: string; date_of_birth: string | null } | null;
  return { guardianName: data.guardian_name as string, relationship: data.relationship as string, childName: c?.name ?? "your child" };
}

/** The guardian agrees, from their one-time link. Needs no sign-in. */
export async function giveGuardianConsent(token: string, g: { name: string; relationship: string; adult: boolean; terms: boolean; data: boolean; supervise: boolean }) {
  if (!g.adult || !g.terms || !g.data || !g.supervise) throw new Error("Please tick all four boxes to agree.");
  const who = clean({ name: g.name, relationship: g.relationship });
  const a = admin();
  const { data: req } = await a
    .from("guardian_requests")
    .select("id, client_id, guardian_email, expires_at, used_at, clients ( name, auth_user_id )")
    .eq("token_hash", hash(token))
    .maybeSingle();
  if (!req || req.used_at || new Date(req.expires_at) < new Date()) throw new Error("This link has expired or was already used. Ask for a new one from the app.");
  // Claim the link first, so a double tap records it once
  const { data: claimed } = await a.from("guardian_requests").update({ used_at: new Date().toISOString() }).eq("id", req.id).is("used_at", null).select("id");
  if (!claimed?.length) throw new Error("This link was already used.");
  const h = headers();
  const now = new Date().toISOString();
  const { error } = await a.from("guardian_consents").insert({
    client_id: req.client_id, version: TERMS_VERSION, guardian_name: who.name, guardian_email: req.guardian_email,
    relationship: who.relationship, method: "link", consented_at: now,
    ip: h.get("x-forwarded-for")?.split(",")[0].trim().slice(0, 64) ?? null,
    user_agent: h.get("user-agent")?.slice(0, 300) ?? null,
  });
  if (error) throw new Error(error.message);
  await a.from("clients").update({ guardian_consent_version: TERMS_VERSION, guardian_consent_at: now }).eq("id", req.client_id);

  const c = req.clients as unknown as { name: string; auth_user_id: string | null } | null;
  const name = c?.name ?? "A client";
  if (c?.auth_user_id) {
    await notifyUser(a, c.auth_user_id, "messages", { title: "You're all set", body: `${firstName(who.name)} agreed, so you can use StrongM8 now.`, url: "/", tag: `guardian-${req.client_id}` }).catch(() => {});
  }
  for (const uid of await coachUserIds(a)) {
    await notifyUser(
      a, uid, "messages",
      { title: `Guardian consent for ${name}`, body: `${who.name} (${who.relationship.toLowerCase()}) agreed.`, url: `/coach/clients/${req.client_id}`, tag: `guardian-coach-${req.client_id}` },
      { emailNow: { subject: `Guardian consent for ${name}`, lines: [`${who.name} (${who.relationship.toLowerCase()}) agreed to the terms for ${name}.`], button: "Open their page" } }
    ).catch(() => {});
  }
}

/** Chirag records consent he took himself (e.g. on a video call with the parent). */
export async function recordGuardianConsent(clientId: string, g: { name: string; relationship: string; email?: string; note: string }) {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Coach only.");
  const who = clean(g);
  const note = g.note.trim().slice(0, 500);
  if (!note) throw new Error("Say how you checked it, e.g. \"Video call with his mother, 2 Dec\".");
  const a = admin();
  const { data: c } = await a.from("clients").select("date_of_birth").eq("id", clientId).single();
  if (!isMinor(c?.date_of_birth)) throw new Error("This client isn't under 18 by the date of birth on file.");
  const now = new Date().toISOString();
  const { error } = await a.from("guardian_consents").insert({
    client_id: clientId, version: TERMS_VERSION, guardian_name: who.name, guardian_email: who.email,
    relationship: who.relationship, method: "coach", note, recorded_by: viewer.userId, consented_at: now,
  });
  if (error) throw new Error(error.message);
  await a.from("clients").update({ guardian_consent_version: TERMS_VERSION, guardian_consent_at: now }).eq("id", clientId);
  await a.from("guardian_requests").update({ expires_at: now }).eq("client_id", clientId).is("used_at", null);
  revalidatePath(`/coach/clients/${clientId}`);
}
