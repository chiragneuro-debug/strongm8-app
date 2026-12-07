import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { batchOutcome, cancelBatch } from "./claude";
import { draftCallPrep, draftProfileReview, draftWeeklyNote, finishDraft, notifyCoach, reviewWeek, type DraftKind, type Pending } from "./tasks";

// Automatic drafts queued at half price (Anthropic's batch queue) are collected
// here: every 15 minutes for the ones that have finished, and hourly a queued
// draft still waiting after 2 hours is cancelled and run straight away, so
// nothing waits on the queue for long.

const TOO_SLOW = 2 * 3600000;

type Row = { id: string; client_id: string; kind: DraftKind; week_id: string | null; booking_id: string | null; created_at: string; pending: Pending | null };

export async function collectBatches(admin: Admin, opts: { rerunSlow?: boolean } = {}) {
  const { data, error } = await admin
    .from("ai_drafts")
    .select("id, client_id, kind, week_id, booking_id, created_at, pending:payload->_pending")
    .eq("status", "running")
    .not("payload->_pending", "is", null)
    .order("created_at")
    .limit(40);
  if (error) throw new Error(error.message);
  const done: string[] = [];
  for (const r of (data ?? []) as unknown as Row[]) {
    const p = r.pending;
    if (!p?.batch_id) continue;
    try {
      const out = await batchOutcome(p.batch_id);
      if (out.state === "done") {
        await finishDraft(admin, r, { ...out.result, usage: { ...out.result.usage, batch: true } }, p.extra, p.notify);
        done.push(`${r.kind} ready`);
      } else if (out.state === "failed") {
        await admin.from("ai_drafts").update({ status: "failed", error: out.error.slice(0, 500) }).eq("id", r.id);
        if (p.notify) await notifyCoach(admin, p.notify, true);
        done.push(`${r.kind} failed`);
      } else if (opts.rerunSlow && Date.now() - Date.parse(r.created_at) > TOO_SLOW) {
        await cancelBatch(p.batch_id);
        await admin.from("ai_drafts").update({ status: "failed", error: "The half-price queue was slow, so it ran straight away instead." }).eq("id", r.id);
        await runNow(admin, r, p);
        done.push(`${r.kind} ran directly`);
      }
    } catch (e) {
      done.push(`error: ${String(e).slice(0, 200)}`);
    }
  }
  return done;
}

/** The same draft, run now (fresh data), with the same note to Chirag. */
async function runNow(admin: Admin, r: Row, p: Pending) {
  const mode = { notify: p.notify };
  try {
    if (r.kind === "week_plan" && r.week_id) await reviewWeek(admin, r.week_id, mode);
    else if (r.kind === "weekly_summary" && r.week_id) await draftWeeklyNote(admin, r.client_id, r.week_id, mode);
    else if (r.kind === "call_prep" && r.booking_id) await draftCallPrep(admin, r.booking_id, mode);
    else if (r.kind === "profile") await draftProfileReview(admin, r.client_id, mode);
  } catch {
    if (p.notify) await notifyCoach(admin, p.notify, true);
  }
}
