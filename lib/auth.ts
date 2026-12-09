import { cache } from "react";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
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
  | { role: "client"; userId: string; email: string | undefined; client: ClientRecord; viewingAs?: boolean }
  | { role: "none"; userId: string; email: string | undefined };

export const VIEW_AS_COOKIE = "sm8_view_as";

// Who is really signed in (ignores "view as client"). Cached per request.
export const getRealViewer = cache(async (): Promise<Viewer | null> => {
  const supabase = createClient();
  // Verified locally against the project's signing keys (see middleware.ts)
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;

  const base = { userId: claims.sub, email: (claims.email as string | undefined) ?? undefined };

  // Coach or client: ask both at once
  const [{ data: mainCoach }, { data: extraLogin }, { data: client }] = await Promise.all([
    supabase.from("coaches").select("id, name").eq("auth_user_id", claims.sub).maybeSingle(),
    // A second email that also signs in as the coach (coach_logins)
    supabase.from("coach_logins").select("coaches ( id, name )").eq("auth_user_id", claims.sub).maybeSingle(),
    supabase
      .from("clients")
      .select("id, name, status, phase, nutrition_phase, current_week, timezone, weight_unit, terms_version, date_of_birth, guardian_consent_version, app_first_seen_at")
      .eq("auth_user_id", claims.sub)
      .eq("app_access", true) // switched off the app: treated as no account
      .maybeSingle(),
  ]);
  const coach = mainCoach ?? ((extraLogin?.coaches as unknown as { id: string; name: string } | null) ?? null);
  if (coach) return { role: "coach", ...base, coach };
  if (client) return { role: "client", ...base, client: client as ClientRecord };

  return { role: "none", ...base };
});

// Who is signed in, as the pages should treat them. A coach in "view as client"
// mode is treated as that client, for page renders only: server actions and
// background fetches still see the coach, so nothing can be written as the client.
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const real = await getRealViewer();
  if (real?.role !== "coach") return real;
  const clientId = cookies().get(VIEW_AS_COOKIE)?.value;
  if (!clientId || !/^[0-9a-f-]{36}$/i.test(clientId)) return real;
  const h = headers();
  // Only the client screens are viewed as the client: coach pages, API routes and
  // the view-as routes always see the coach, so there is no redirect loop and
  // background requests can't write as the client.
  const path = h.get("x-pathname") ?? "";
  if (h.get("next-action") || path.startsWith("/coach") || path.startsWith("/api") || path.startsWith("/view-as")) return real;
  const { data: client } = await createClient()
    .from("clients")
    .select("id, name, status, phase, nutrition_phase, current_week, timezone, weight_unit, terms_version, date_of_birth, guardian_consent_version, app_first_seen_at")
    .eq("id", clientId)
    .maybeSingle();
  if (!client) return real;
  return { role: "client", userId: real.userId, email: real.email, client: client as ClientRecord, viewingAs: true };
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
