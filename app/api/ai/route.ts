import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { aiConfigured } from "@/lib/ai/claude";
import { draftCallPrep, draftProfileReview, draftWeeklyNote, reviewWeek } from "@/lib/ai/tasks";
import { afterWeekPublished } from "@/lib/ai/auto";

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
  | { kind: "after_publish"; weekId: string };

export async function POST(req: Request) {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") return NextResponse.json({ error: "Coach only." }, { status: 403 });
  if (!aiConfigured()) return NextResponse.json({ error: "The AI assistant isn't set up yet: add ANTHROPIC_API_KEY in Vercel." }, { status: 503 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY missing." }, { status: 500 });
  const b = (await req.json()) as Body;
  try {
    if (b.kind === "after_publish") return NextResponse.json({ done: await afterWeekPublished(admin, b.weekId) });
    const r =
      b.kind === "week_plan" ? await reviewWeek(admin, b.weekId)
      : b.kind === "weekly_summary" ? await draftWeeklyNote(admin, b.clientId, b.weekId)
      : b.kind === "call_prep" ? await draftCallPrep(admin, b.bookingId)
      : b.kind === "profile" ? await draftProfileReview(admin, b.clientId)
      : null;
    if (!r) return NextResponse.json({ error: "Unknown draft type." }, { status: 400 });
    return NextResponse.json({ id: r.id });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
