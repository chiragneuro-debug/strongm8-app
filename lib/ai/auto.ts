import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { coachUserIds, notifyUser } from "@/lib/notify";
import { draftProfileReview, draftWeeklyNote } from "./tasks";

// What happens automatically once a new week is published:
//  - the weekly progress note for the week that just ended is drafted
//  - if the client has finished a 4-week block, the 4-week review is drafted
// Chirag gets a notification for each draft to review. Nothing reaches the
// client until he publishes it. Safe to call twice: it skips work already done.

const RECENT = 10 * 60000; // a 'running' draft younger than this is still in progress

async function notifyCoach(admin: Admin, draftId: string, title: string, body: string, url: string) {
  for (const uid of await coachUserIds(admin)) {
    await notifyUser(
      admin,
      uid,
      "messages",
      { title, body, url, tag: `ai-${draftId}` },
      { once: `ai:${draftId}`, emailNow: { subject: title, lines: [body], button: "Review the draft" } }
    ).catch(() => {});
  }
}

export async function afterWeekPublished(admin: Admin, weekId: string) {
  const done: string[] = [];
  const { data: w } = await admin
    .from("weeks")
    .select("id, week_number, status, program_id, programs!inner ( client_id, clients!inner ( name ) )")
    .eq("id", weekId)
    .maybeSingle();
  const week = w as unknown as { id: string; week_number: number; status: string; program_id: string; programs: { client_id: string; clients: { name: string } } } | null;
  if (!week || week.status !== "live") return done;
  const clientId = week.programs.client_id;
  const name = week.programs.clients.name;
  const first = name.trim().split(/\s+/)[0];

  const live = await admin.from("weeks").select("id, week_number").eq("program_id", week.program_id).eq("status", "live").order("week_number");
  const liveWeeks = (live.data ?? []) as { id: string; week_number: number }[];
  const prev = [...liveWeeks].reverse().find((x) => x.week_number < week.week_number);

  const tasks: Promise<void>[] = [];

  // 1. Weekly note for the week that just ended
  if (prev) {
    const [{ data: note }, { data: drafts }] = await Promise.all([
      admin.from("weekly_notes").select("id").eq("client_id", clientId).eq("week_id", prev.id).maybeSingle(),
      admin.from("ai_drafts").select("status, created_at").eq("client_id", clientId).eq("week_id", prev.id).eq("kind", "weekly_summary"),
    ]);
    const started = (drafts ?? []).some((d) => d.status === "proposed" || d.status === "approved" || (d.status === "running" && Date.now() - Date.parse(d.created_at) < RECENT));
    if (!note && !started) {
      tasks.push(
        draftWeeklyNote(admin, clientId, prev.id).then(async (r) => {
          done.push(`weekly note W${prev.week_number}`);
          await notifyCoach(admin, r.id, `${first}'s Week ${prev.week_number} note is ready`, "Review it and publish when you're happy.", `/coach/clients/${clientId}?tab=progress&week=${prev.week_number}`);
        })
      );
    }
  }

  // 2. 4-week review, when a block has finished
  const [{ data: blocks }, { data: reviews }] = await Promise.all([
    admin.from("block_targets").select("from_week").eq("client_id", clientId).order("from_week", { ascending: false }).limit(1),
    admin.from("ai_drafts").select("status, created_at").eq("client_id", clientId).eq("kind", "profile").gte("created_at", new Date(Date.now() - 21 * 86400000).toISOString()),
  ]);
  const latestBlock = (blocks ?? [])[0]?.from_week as number | undefined;
  const blockDone = latestBlock != null ? week.week_number >= latestBlock + 4 : liveWeeks.length > 4;
  const recentReview = (reviews ?? []).some((d) => d.status !== "failed" && !(d.status === "running" && Date.now() - Date.parse(d.created_at) >= RECENT));
  if (blockDone && !recentReview) {
    tasks.push(
      draftProfileReview(admin, clientId).then(async (r) => {
        done.push("4-week review");
        await notifyCoach(admin, r.id, `${first}'s 4-week review is ready`, "Check the block scores and next targets before saving.", `/coach/clients/${clientId}?tab=athlete`);
      })
    );
  }

  const results = await Promise.allSettled(tasks);
  const errors = results.flatMap((r) => (r.status === "rejected" ? [String(r.reason)] : []));
  if (errors.length && !done.length) throw new Error(errors.join("; "));
  return done;
}

/** Hourly safety net: weeks published in the last 2 days whose drafts didn't get made. All in parallel. */
export async function catchUpPublished(admin: Admin) {
  const { data } = await admin
    .from("weeks")
    .select("id")
    .eq("status", "live")
    .gte("published_at", new Date(Date.now() - 48 * 3600000).toISOString())
    .limit(20);
  const results = await Promise.allSettled((data ?? []).map((w) => afterWeekPublished(admin, w.id as string)));
  return results.flatMap((r) => (r.status === "fulfilled" ? r.value : [`error: ${String(r.reason).slice(0, 200)}`]));
}
