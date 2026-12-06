"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/** Ticks (or unticks) "WhatsApp sent" for a client moving from Sheets to the app. */
export async function markMoveInvite(clientId: string, sent: boolean) {
  const v = await getViewer();
  if (v?.role !== "coach") throw new Error("Coach only.");
  const admin = createAdminClient();
  if (!admin) throw new Error("SUPABASE_SERVICE_ROLE_KEY missing.");
  const { error } = await admin.from("clients").update({ app_invite_sent_at: sent ? new Date().toISOString() : null }).eq("id", clientId);
  if (error) throw new Error(error.message);
  revalidatePath("/coach/clients/invite");
  revalidatePath("/coach/clients");
}
