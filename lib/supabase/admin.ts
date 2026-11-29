import "server-only";
import { createClient } from "@supabase/supabase-js";

// Service-role client: bypasses RLS. Server only, and only for sending
// notifications (it needs the other person's push subscriptions and email).
// Returns null when the key isn't configured, so the app still works without it.
export function createAdminClient() {
  // Trim: a pasted key often carries a trailing space or line break.
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim().replace(/^["']|["']$/g, "");
  if (!key) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type Admin = NonNullable<ReturnType<typeof createAdminClient>>;
