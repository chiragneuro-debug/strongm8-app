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
};

export type Viewer =
  | { role: "coach"; userId: string; email: string | undefined; coach: { id: string; name: string } }
  | { role: "client"; userId: string; email: string | undefined; client: ClientRecord }
  | { role: "none"; userId: string; email: string | undefined };

// Who is signed in, and as what. Cached per request.
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const base = { userId: user.id, email: user.email };

  const { data: coach } = await supabase
    .from("coaches")
    .select("id, name")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  if (coach) return { role: "coach", ...base, coach };

  const { data: client } = await supabase
    .from("clients")
    .select("id, name, status, phase, nutrition_phase, current_week, timezone, weight_unit")
    .eq("auth_user_id", user.id)
    .maybeSingle();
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
