import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { aiConfigured } from "@/lib/ai/claude";
import { draftCallPrep } from "@/lib/ai/tasks";

// Hourly (vercel.json): call prep for booked calls starting in the next
// 1-14 hours that don't have one yet, so it's ready the evening before a
// morning call. A few at a time; anything missed is picked up next hour.

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!aiConfigured()) return NextResponse.json({ skipped: "ANTHROPIC_API_KEY missing" });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY missing" }, { status: 500 });

  const from = new Date(Date.now() + 3600000).toISOString();
  const to = new Date(Date.now() + 14 * 3600000).toISOString();
  const { data: bookings } = await admin.from("bookings").select("id").eq("status", "booked").gte("starts_at", from).lte("starts_at", to).order("starts_at");
  const ids = (bookings ?? []).map((b) => b.id as string);
  if (!ids.length) return NextResponse.json({ prepared: 0 });
  const { data: done } = await admin.from("ai_drafts").select("booking_id, status, created_at").eq("kind", "call_prep").in("booking_id", ids);
  // Skip calls already prepared, being prepared, or that failed in the last 3 hours
  const skip = new Set(
    (done ?? []).filter((d) => d.status !== "failed" || Date.now() - Date.parse(d.created_at) < 3 * 3600000).map((d) => d.booking_id as string)
  );
  const todo = ids.filter((id) => !skip.has(id)).slice(0, 4);
  const results = await Promise.allSettled(todo.map((id) => draftCallPrep(admin, id)));
  return NextResponse.json({
    prepared: results.filter((r) => r.status === "fulfilled").length,
    errors: results.flatMap((r) => (r.status === "rejected" ? [String(r.reason).slice(0, 200)] : [])),
  });
}
