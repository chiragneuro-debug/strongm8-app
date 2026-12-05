"use server";

import { headers } from "next/headers";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { TERMS_VERSION, termsCurrent } from "@/lib/terms";
import { isMinor, validDob } from "@/lib/guardian";

/**
 * The signed-in client agrees to the current terms. `dob` is asked for when
 * their date of birth isn't on file (to know if a guardian must agree too).
 * Returns whether a parent or guardian still needs to agree.
 */
export async function acceptTerms(dob?: string): Promise<{ guardian: boolean }> {
  const viewer = await getViewer();
  if (viewer?.role !== "client") throw new Error("Please sign in again.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Server not set up (SUPABASE_SERVICE_ROLE_KEY missing).");
  let birth = viewer.client.date_of_birth;
  if (!birth) {
    if (!dob || !validDob(dob)) throw new Error("Please enter your date of birth.");
    birth = dob;
  }
  const now = new Date().toISOString();
  const { error: e1 } = await admin.from("terms_acceptances").insert({
    client_id: viewer.client.id, user_id: viewer.userId, version: TERMS_VERSION, accepted_at: now,
    user_agent: headers().get("user-agent")?.slice(0, 300) ?? null,
  });
  if (e1) throw new Error(e1.message);
  const { error: e2 } = await admin.from("clients").update({ terms_version: TERMS_VERSION, terms_accepted_at: now, ...(viewer.client.date_of_birth ? {} : { date_of_birth: birth }) }).eq("id", viewer.client.id);
  if (e2) throw new Error(e2.message);
  return { guardian: isMinor(birth) && !termsCurrent(viewer.client.guardian_consent_version) };
}
