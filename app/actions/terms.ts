"use server";

import { headers } from "next/headers";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { TERMS_VERSION } from "@/lib/terms";

/** The signed-in client agrees to the current terms. */
export async function acceptTerms() {
  const viewer = await getViewer();
  if (viewer?.role !== "client") throw new Error("Please sign in again.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Server not set up (SUPABASE_SERVICE_ROLE_KEY missing).");
  const now = new Date().toISOString();
  const { error: e1 } = await admin.from("terms_acceptances").insert({
    client_id: viewer.client.id, user_id: viewer.userId, version: TERMS_VERSION, accepted_at: now,
    user_agent: headers().get("user-agent")?.slice(0, 300) ?? null,
  });
  if (e1) throw new Error(e1.message);
  const { error: e2 } = await admin.from("clients").update({ terms_version: TERMS_VERSION, terms_accepted_at: now }).eq("id", viewer.client.id);
  if (e2) throw new Error(e2.message);
}
