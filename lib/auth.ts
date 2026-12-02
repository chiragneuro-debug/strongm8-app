import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type ClientRecord = {
  id: string;
  name: string;
  status: string;
  phase: string | null;
  nutrition_phase: string | null;
  current_week: number | null;
  timezone: string;
  weight_unit: "kg" | "lb";
  terms_version: string | null;
  date_of_birth: string | null;
  guardian_consent_version: string | null;
  app_first_seen_at: string | null;
};

export type Viewer =
  | { role: "coach"; userId: string; email: string | undefined; coach: { id: string; name: string } }
  | { role: "client"; userId: string; email: string | undefined; client: ClientRecord }
  | { role: "none"; userId: string; email: string | undefined };

// Who is signed in, and as what. Cached per request.
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const supabase = createClient();
  // Verified locally against the project's signing keys (see middleware.ts)
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;

  const base = { userId: claims.sub, email: (claims.email as string | undefined) ?? undefined };

  // Coach or client: ask both at once
  const [{ data: coach }, { data: client }] = await Promise.all([
    supabase.from("coaches").select("id, name").eq("auth_user_id", claims.sub).maybeSingle(),
    supabase
      .from("clients")
      .select("id, name, status, phase, nutrition_phase, current_week, timezone, weight_unit, terms_version, date_of_birth, guardian_consent_version, app_first_seen_at")
      .eq("auth_user_id", claims.sub)
      .eq("app_access", true) // switched off the app: treated as no account
      .maybeSingle(),
  ]);
  if (coach) return { role: "coach", ...base, coach };
  if (client) return { role: "client", ...base, client: client as ClientRecord };

  return { role: "none", ...base };
});

export async function requireClient() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  if (viewer.role === "coach") redirect("/coach");
  if (viewer.role === "none") redirect("/welcome");
  return viewer;
}

export async function requireCoach() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  if (viewer.role !== "coach") redirect("/");
  return viewer;
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0];
}
