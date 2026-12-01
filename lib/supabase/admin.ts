import "server-only";
import { createClient } from "@supabase/supabase-js";

// Service-role client: bypasses RLS. Server only: notifications, payments,
// cron jobs and the AI assistant.
// Returns null when the key isn't configured, so the app still works without it.
export function createAdminClient() {
  // Trim: a pasted key often carries a trailing space or line break.
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim().replace(/^["']|["']$/g, "");
  if (!key) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    // Never let Next.js cache these reads: a cron job asking the same question
    // every hour was getting the first hour's answer back (2026-12-01 bug:
    // the weekly note was redrafted hourly because "is there a draft?" was cached).
    global: { fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: "no-store" }) },
  });
}

export type Admin = NonNullable<ReturnType<typeof createAdminClient>>;
