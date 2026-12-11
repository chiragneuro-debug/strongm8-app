import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { draftProfileReview, draftWeeklyNote, lastWeekEmpty, notifyCoach, reviewWeek, weekBasis, type Notify, type WeekReview } from "./tasks";
import { aiConfigured } from "./claude";
import { allPhases, phaseSpan } from "@/lib/phase-reviews";
import { notifyUser } from "@/lib/notify";

// What happens automatically once a new week is published:
//  - the weekly progress note for the week that just ended is drafted, unless
//    the new week starts a phase with a phase note: then the client is told
//    about that note instead
// And when a phase's last week closes (lib/phase-clock.ts):
//  - the phase review is drafted
// Chirag gets a notification for each draft to review. Nothing reaches the
// client until he publishes it. Safe to call twice: it skips work already done.
// These drafts are queued at half price (lib/ai/batch.ts); the notification
// goes out when one is ready.

const RECENT = 10 * 60000; // a 'running' draft younger than this is still in progress
const MAX_FAILS = 2; // automatic retries after a failed draft

function must<T>(r: { data: T; error: { message: string } | null }, what: string): T {
  // Fail closed: if we can't tell whether a draft exists, don't make another one
  if (r.error) throw new Error(`Couldn't check ${what}: ${r.error.message}`);
  return r.data;
}

type DraftRow = { status: string; created_at: string; pending?: unknown };
const DRAFT_COLS = "status, created_at, pending:payload->_pending";
/** True when no automatic draft should be made: one exists (any decision), is running or queued, or failed too often. */
function alreadyHandled(drafts: DraftRow[]) {
  const fails = drafts.filter((d) => d.status === "failed").length;
  const live = drafts.some((d) => d.status !== "failed" && !(d.status === "running" && !d.pending && Date.now() - Date.parse(d.created_at) >= RECENT));
  return live || fails >= MAX_FAILS;
}

export async function afterWeekPublished(admin: Admin, weekId: string, opts: { phaseReview?: boolean } = {}) {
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

  const liveWeeks = must(
    await admin.from("weeks").select("id, week_number").eq("program_id", week.program_id).eq("status", "live").order("week_number"),
    "the program's weeks"
  ) as { id: string; week_number: number }[];
  const prev = [...liveWeeks].reverse().find((x) => x.week_number < week.week_number);

  const tasks: Promise<void>[] = [];


  // A phase note saved for the phase this week starts (migration 0055; none before it). The client is told
  // once, and it stands in for the weekly note of the week before: Week 4's news is in the phase note.
  const { data: pn } = await admin.from("phase_notes").select("note").eq("client_id", clientId).eq("from_week", week.week_number).maybeSingle();
  const phaseNote = ((pn as { note: string | null } | null)?.note ?? "").trim();
  if (phaseNote) {
    const { data: c } = await admin.from("clients").select("auth_user_id, app_access").eq("id", clientId).maybeSingle();
    const who = c as { auth_user_id: string | null; app_access: boolean | null } | null;
    if (who?.auth_user_id && who.app_access !== false)
      tasks.push(
        notifyUser(admin, who.auth_user_id, "messages", { title: "Your new phase", body: "Chirag's note and your targets for the next 4 weeks are on your profile.", url: "/progress/profile", tag: `phase-note-${week.id}` }, { once: `phase-note:${week.id}` })
          .then(() => {
            done.push(`phase note W${week.week_number}: client told`);
          })
          .catch(() => {})
      );
  }

  // 1. Weekly note for the week that just ended
  if (prev && !phaseNote) {
    const [noteRes, draftsRes] = await Promise.all([
      admin.from("weekly_notes").select("id").eq("client_id", clientId).eq("week_id", prev.id).maybeSingle(),
      admin.from("ai_drafts").select(DRAFT_COLS).eq("client_id", clientId).eq("week_id", prev.id).eq("kind", "weekly_summary"),
    ]);
    const note = must(noteRes, "the published note");
    const drafts = must(draftsRes, "earlier drafts") as DraftRow[];
    if (!note && !alreadyHandled(drafts)) {
      tasks.push(
        draftWeeklyNote(admin, clientId, prev.id, {
          batch: true,
          notify: { key: `ai-note:${prev.id}`, title: `${first}'s Week ${prev.week_number} note is ready`, body: "Review it and publish when you're happy.", url: `/coach/clients/${clientId}?tab=progress&week=${prev.week_number}` },
        }).then(() => {
          done.push(`weekly note W${prev.week_number} queued`);
        })
      );
    }
  }

  // 2. The phase review, if this client's phase has closed and it hasn't been
  // drafted yet (normally it was, the moment the phase's last week closed)
  if (opts.phaseReview !== false)
    tasks.push(
      draftDuePhaseReviews(admin, { clientId }).then((r) => {
        done.push(...r);
      })
    );

  const results = await Promise.allSettled(tasks);
  const errors = results.flatMap((r) => (r.status === "rejected" ? [String(r.reason)] : []));
  if (errors.length && !done.length) throw new Error(errors.join("; "));
  return done;
}

/**
 * The phase review for every client whose phase has closed and isn't reviewed
 * yet: the AI draft (once per phase) and a note to Chirag. Called when a week
 * closes, when one is published, and hourly. With no AI key the note still goes.
 */
export async function draftDuePhaseReviews(admin: Admin, only?: { clientId: string }) {
  const done: string[] = [];
  const due = (await allPhases(admin, only)).filter((p) => p.due);
  await Promise.all(
    due.map(async (p) => {
      const phase = p.due!;
      const first = p.name.trim().split(/\s+/)[0];
      const finished = `${phase.title} (${phaseSpan(phase)}) has finished.`;
      const n: Notify = {
        key: `phase-review:${p.clientId}:${phase.lastWeekId}`,
        title: `${first}'s phase review is due`,
        body: `${finished} The AI draft is ready: check it, then set the targets for the next phase.`,
        bodyIfFailed: `${finished} Review it and set the targets for the next phase.`,
        url: `/coach/clients/${p.clientId}?tab=profile&view=review`,
      };
      try {
        // One automatic draft per phase: any review made for this phase, or made by hand since it closed, counts
        const since = new Date(Date.parse(phase.closedOn + "T00:00:00Z") - 86400000).toISOString();
        const drafts = must(
          await admin.from("ai_drafts").select(`${DRAFT_COLS}, week_id`).eq("client_id", p.clientId).eq("kind", "profile").order("created_at", { ascending: false }).limit(20),
          "earlier reviews"
        ) as unknown as (DraftRow & { week_id: string | null })[];
        if (alreadyHandled(drafts.filter((d) => d.week_id === phase.lastWeekId || d.created_at >= since))) return;
        if (!aiConfigured()) {
          await notifyCoach(admin, n, true);
          return;
        }
        await draftProfileReview(admin, p.clientId, { batch: true, notify: n, phase });
        done.push(`phase review queued: ${first}, ${phase.title}`);
      } catch (e) {
        // The review is still due on Today; the draft is tried again next hour (twice at most)
        await notifyCoach(admin, n, true).catch(() => {});
        done.push(`error: ${first}: ${(e instanceof Error ? e.message : String(e)).slice(0, 160)}`);
      }
    })
  );
  return done;
}

/**
 * Hourly safety net: weeks Chirag published in the app in the last 2 days
 * (approving a week writes a "Week N approved and live." timeline note;
 * imported weeks don't), newest week per client only. All in parallel.
 */
export async function catchUpPublished(admin: Admin) {
  const notes = must(
    await admin
      .from("coach_notes")
      .select("client_id, week_id, created_at")
      .eq("kind", "timeline")
      .like("body", "Week % approved and live.")
      .not("week_id", "is", null)
      .gte("created_at", new Date(Date.now() - 48 * 3600000).toISOString())
      .order("created_at", { ascending: false }),
    "recently published weeks"
  ) as { client_id: string; week_id: string }[];
  const newest = new Map<string, string>();
  for (const n of notes) if (!newest.has(n.client_id)) newest.set(n.client_id, n.week_id);
  // Phase reviews are left to the hourly pass over every client (draftDuePhaseReviews), so none is drafted twice
  const results = await Promise.allSettled(Array.from(newest.values()).map((id) => afterWeekPublished(admin, id, { phaseReview: false })));
  return results.flatMap((r) => (r.status === "fulfilled" ? r.value : [`error: ${String(r.reason).slice(0, 200)}`]));
}


/**
 * Hourly: a draft reviewed before last week was complete (week not over, or no
 * check-in yet) is reviewed again once it is, and so is a draft whose client
 * has new Google Meet call notes since its review. At most 2 automatic re-runs per
 * draft and 3 per hour, and none when last week had nothing logged at all.
 * Chirag's edits are untouched: the review only suggests.
 */
export async function rereviewWhenComplete(admin: Admin) {
  const done: string[] = [];
  const { data: drafts, error } = await admin
    .from("weeks")
    .select("id, week_number, programs!inner ( client_id, is_active )")
    .eq("status", "draft")
    .eq("programs.is_active", true);
  if (error) throw new Error(error.message);
  for (const w of (drafts ?? []) as unknown as { id: string; week_number: number; programs: { client_id: string } }[]) {
    if (done.length >= 3) break;
    const { data: reviews } = await admin.from("ai_drafts").select("status, payload, created_at").eq("week_id", w.id).eq("kind", "week_plan").order("created_at", { ascending: false }).limit(5);
    const list = (reviews ?? []) as { status: string; payload: WeekReview; created_at: string }[];
    const latest = list[0];
    if (!latest || latest.status !== "proposed" || !latest.payload?.basis) continue;
    if (list.length >= 3) continue; // the first review + 2 automatic re-runs
    // New Meet call notes since the review? Then it's worth another look.
    const { count: newNotes } = await admin.from("call_notes").select("id", { count: "exact", head: true }).eq("client_id", w.programs.client_id).gt("fetched_at", latest.created_at);
    if (!newNotes) {
      if (latest.payload.basis.complete) continue;
      const now = await weekBasis(admin, w.programs.client_id, latest.payload.basis.lastWeekId);
      if (!now.complete) continue;
    }
    // Nothing logged last week: no automatic re-run either
    if (await lastWeekEmpty(admin, w.id).catch(() => false)) continue;
    try {
      await reviewWeek(admin, w.id, { batch: true });
      done.push(`re-review queued W${w.week_number}`);
    } catch {
      // try again next hour (the failed row counts toward the limit)
    }
  }
  return done;
}
