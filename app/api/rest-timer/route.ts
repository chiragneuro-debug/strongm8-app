import { NextResponse } from "next/server";
import { waitUntil } from "@vercel/functions";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPushDetailed } from "@/lib/notify";

// "Rest's over" on a locked phone (client feedback 2026-12-03). The phone
// says how many seconds of rest are left; this function waits them out and
// then sends a push, unless a newer rest, Skip, or the app being on screen at
// the end (the in-app bell rings then) has replaced or cancelled it.

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_WAIT_MS = 285_000; // inside maxDuration

export async function POST(req: Request) {
  const viewer = await getViewer();
  if (viewer?.role !== "client") return NextResponse.json({ error: "Clients only." }, { status: 403 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Not set up." }, { status: 500 });

  const body = (await req.json().catch(() => ({}))) as { ms?: number | null; url?: string };
  const clientId = viewer.client.id;

  if (body.ms == null || !(body.ms > 0)) {
    await admin.from("rest_timers").delete().eq("client_id", clientId);
    return NextResponse.json({ ok: true, cancelled: true });
  }
  const ms = Math.min(body.ms, MAX_WAIT_MS);
  const seq = crypto.randomUUID();
  const due = new Date(Date.now() + ms);
  await admin.from("rest_timers").upsert({ client_id: clientId, seq, due_at: due.toISOString() });
  const url = typeof body.url === "string" && body.url.startsWith("/session/") ? body.url : "/today";
  const userId = viewer.userId;

  waitUntil(
    (async () => {
      await new Promise((r) => setTimeout(r, Math.max(0, due.getTime() - Date.now())));
      // Still this rest? Then claim it (delete) so it's sent once
      const { data } = await admin.from("rest_timers").delete().eq("client_id", clientId).eq("seq", seq).select("client_id");
      if (!data?.length) return;
      await sendPushDetailed(admin, userId, { title: "Rest's over 🔔", body: "Time for your next set.", url, tag: "rest" }, { ttl: 60, urgency: "high" });
    })()
  );
  return NextResponse.json({ ok: true, due: due.toISOString() });
}
