import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { coachUserIds, notifyUser } from "@/lib/notify";

export type CheckinRow = {
  id: string;
  client_id: string;
  week_id: string;
  resistance_done: string | null;
  cardio_done: string | null;
  mobility_done: string | null;
  exercise_problems: boolean | null;
};

const word = (v: string | null) => (v === "yes" ? "done" : v === "partly" ? "partly" : v === "no" ? "missed" : "–");

/** One push to each coach per check-in ("once" by the check-in's id). */
export async function notifyCheckin(admin: Admin, f: CheckinRow) {
  const [{ data: c }, { data: w }] = await Promise.all([
    admin.from("clients").select("name").eq("id", f.client_id).maybeSingle(),
    admin.from("weeks").select("week_number").eq("id", f.week_id).maybeSingle(),
  ]);
  const name = (c?.name as string | undefined) ?? "A client";
  const body = [
    `Week ${w?.week_number ?? "?"} complete.`,
    `Sessions ${word(f.resistance_done)} · Cardio ${word(f.cardio_done)} · Mobility ${word(f.mobility_done)}`,
    f.exercise_problems ? "· Flagged a problem with an exercise" : "",
  ]
    .filter(Boolean)
    .join(" ");
  for (const uid of await coachUserIds(admin)) {
    await notifyUser(
      admin,
      uid,
      "messages",
      { title: `${name} sent their weekly check-in`, body, url: `/coach/clients/${f.client_id}?tab=week&week=${f.week_id}`, tag: `checkin-${f.client_id}` },
      { once: `checkin:${f.id}` }
    );
  }
}
