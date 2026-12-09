"use server";

// "Needs a push": the coach says they've dealt with it. Hides the client for 7 days
// (see app/coach/page.tsx), unless more signals show up.

import { revalidatePath } from "next/cache";
import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function markFlagHandled(clientId: string, signalCount: number) {
  await requireCoach();
  if (!/^[0-9a-f-]{36}$/.test(clientId)) throw new Error("Bad client");
  const { error } = await createClient()
    .from("flag_handled")
    .upsert({ client_id: clientId, handled_at: new Date().toISOString(), signal_count: Math.max(0, Math.min(50, Math.floor(signalCount))) });
  if (error) throw new Error(error.message);
  revalidatePath("/coach");
}
