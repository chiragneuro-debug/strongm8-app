import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { aiConfigured } from "@/lib/ai/claude";
import { draftCallPrep } from "@/lib/ai/tasks";
import { catchUpPublished, draftDuePhaseReviews, rereviewWhenComplete } from "@/lib/ai/auto";
import { collectBatches } from "@/lib/ai/batch";
import { runWeeklyCycle } from "@/lib/cycle";
import { askForFeedback } from "@/lib/app-feedback";
import { syncCallNotes } from "@/lib/call-notes";
import { extractCallActions } from "@/lib/call-actions";

// Hourly (vercel.json):
//  - call prep for booked calls starting in the next 1-14 hours that don't
//    have one yet, so it's ready the evening before a morning call
//  - catch-up for weeks published in the last 2 days: weekly note drafts
//    that didn't get made when the week was published
//  - Google Meet call notes (Gemini Docs on Calendar events) from the last 3 days
//  - drafts reviewed before last week was complete, or before new call notes,
//    get reviewed again
//  - the weekly cycle (lib/cycle.ts): "plan due tomorrow" reminders,
//    payment holds, and next week's draft at the noon cut-off
//  - phase reviews (lib/phase-clock.ts): drafted, and Chirag told, for any
//    client whose phase has closed (after the cycle, so none is made twice)
//  - drafts queued at half price (lib/ai/batch.ts): finished ones saved, and
//    any still waiting after 2 hours run straight away

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY missing" }, { status: 500 });

  // The cycle runs even without the AI key (drafts just come without the review)
  const [cycle, prep, catchUp, appFeedback, rereviewed, batches] = await Promise.all([
    runWeeklyCycle(admin).then(async (c) => ({ ...c, phaseReviews: await draftDuePhaseReviews(admin).catch((e) => [`error: ${String(e).slice(0, 200)}`]) })),
    aiConfigured() ? callPrep(admin) : Promise.resolve({ prepared: 0, errors: [] as string[] }),
    aiConfigured() ? catchUpPublished(admin) : Promise.resolve([] as string[]),
    askForFeedback(admin).catch((e) => ({ asked: 0, error: String(e) })),
    // Meet notes first, so a re-review can use them
    syncCallNotes(admin, { days: 3 })
      .catch((e) => ({ status: "error", saved: 0, errors: [String(e).slice(0, 200)] }))
      .then(async (callNotes) => ({
        callNotes,
        rereviewed: aiConfigured() ? await rereviewWhenComplete(admin).catch((e) => [String(e)]) : [],
        callActions: await extractCallActions(admin, { limit: 10 }).catch((e) => ({ error: String(e) })),
      })),
    aiConfigured() ? collectBatches(admin, { rerunSlow: true }).catch((e) => [String(e)]) : Promise.resolve([] as string[]),
  ]);
  return NextResponse.json({ cycle, ...prep, afterPublish: catchUp, appFeedback, ...rereviewed, batches });
}

async function callPrep(admin: NonNullable<ReturnType<typeof createAdminClient>>) {
  const from = new Date(Date.now() + 3600000).toISOString();
  const to = new Date(Date.now() + 14 * 3600000).toISOString();
  const { data: bookings } = await admin.from("bookings").select("id, starts_at").eq("status", "booked").gte("starts_at", from).lte("starts_at", to).order("starts_at");
  const ids = (bookings ?? []).map((b) => b.id as string);
  const startsAt = new Map((bookings ?? []).map((b) => [b.id as string, Date.parse(b.starts_at as string)]));
  if (!ids.length) return { prepared: 0, errors: [] as string[] };
  const { data: done } = await admin.from("ai_drafts").select("booking_id, status, created_at").eq("kind", "call_prep").in("booking_id", ids);
  // Skip calls already prepared, being prepared, or that failed in the last 3 hours
  const skip = new Set(
    (done ?? []).filter((d) => d.status !== "failed" || Date.now() - Date.parse(d.created_at) < 3 * 3600000).map((d) => d.booking_id as string)
  );
  const todo = ids.filter((id) => !skip.has(id)).slice(0, 4);
  // Calls 4+ hours away are queued at half price; nearer ones are prepared now
  const results = await Promise.allSettled(todo.map((id) => draftCallPrep(admin, id, { batch: (startsAt.get(id) ?? 0) - Date.now() > 4 * 3600000 })));
  return {
    prepared: results.filter((r) => r.status === "fulfilled").length,
    errors: results.flatMap((r) => (r.status === "rejected" ? [String(r.reason).slice(0, 200)] : [])),
  };
}
