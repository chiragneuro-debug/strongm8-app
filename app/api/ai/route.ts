import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { aiConfigured } from "@/lib/ai/claude";
import { draftCallPrep, draftProfileReview, draftWeeklyNote, reviewWeek } from "@/lib/ai/tasks";
import { afterWeekPublished } from "@/lib/ai/auto";
import { cycleState, makeDraft } from "@/lib/cycle";
import { allPhases } from "@/lib/phase-reviews";

// Coach-only: asks Claude for a draft. Runs as a route (not a server action)
// so it can take a few minutes. The draft is saved in ai_drafts either way.

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;

type Body =
  | { kind: "week_plan"; weekId: string }
  | { kind: "weekly_summary"; clientId: string; weekId: string }
  | { kind: "call_prep"; bookingId: string }
  | { kind: "profile"; clientId: string }
  | { kind: "after_publish"; weekId: string }
  // Coach: make next week's draft now, exactly as the weekly cycle would
  | { kind: "cycle_draft"; clientId: string };

export async function POST(req: Request) {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") return NextResponse.json({ error: "Coach only." }, { status: 403 });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY missing." }, { status: 500 });
  const b = (await req.json()) as Body;
  try {
    if (b.kind === "after_publish") return NextResponse.json({ done: await afterWeekPublished(admin, b.weekId) });
    if (b.kind === "cycle_draft") {
      const { data: c } = await admin.from("clients").select("id, name, timezone").eq("id", b.clientId).single();
      const st = c ? await cycleState(admin, c.id, c.timezone || "Asia/Kolkata") : null;
      if (!st) return NextResponse.json({ error: "No live week to build from." }, { status: 400 });
      const id = await makeDraft(admin, c!.id, c!.name, st.weekId, st.weekNumber);
      return NextResponse.json({ id, state: st });
    }
    const r =
      b.kind === "week_plan" ? await reviewWeek(admin, b.weekId)
      : b.kind === "weekly_summary" ? await draftWeeklyNote(admin, b.clientId, b.weekId)
      : b.kind === "call_prep" ? await draftCallPrep(admin, b.bookingId)
      // The phase review: tied to the phase that has just closed, if one is waiting
      : b.kind === "profile" ? await draftProfileReview(admin, b.clientId, { phase: (await allPhases(admin, { clientId: b.clientId }))[0]?.due ?? null })
      : null;
    if (!r) return NextResponse.json({ error: "Unknown draft type." }, { status: 400 });
    return NextResponse.json({ id: r.id });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
