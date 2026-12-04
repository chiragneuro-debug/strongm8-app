import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// The service worker calls this when the push service replaces a phone's
// subscription (Chrome on Android does this on its own from time to time).
// Without it the old one expires (410), the server deletes it, and the
// person gets nothing until they next open the app.
//
// GET: the public VAPID key, so the service worker can subscribe again.
// POST { old, sub, ua }: saves the new subscription. Signed in: saved for
// that user. Signed out (an expired session cookie): the new one takes over
// the old row, found by its endpoint, which only that phone knows.

export function GET() {
  return NextResponse.json({ key: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null }, { headers: { "Cache-Control": "no-store" } });
}

type Body = { old?: string | null; sub?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } }; ua?: string };

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Body;
  const endpoint = b.sub?.endpoint;
  const p256dh = b.sub?.keys?.p256dh;
  const auth = b.sub?.keys?.auth;
  if (!endpoint?.startsWith("https://") || !p256dh || !auth) return NextResponse.json({ error: "bad subscription" }, { status: 400 });
  const ua = (b.ua ?? "").slice(0, 300);
  const old = b.old && b.old !== endpoint ? b.old : null;

  const sb = createClient();
  const { data } = await sb.auth.getClaims();
  if (data?.claims?.sub) {
    const { error } = await sb.rpc("save_push_subscription", { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth, p_user_agent: ua });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (old) await sb.from("push_subscriptions").delete().eq("endpoint", old);
    return NextResponse.json({ ok: true });
  }

  const admin = createAdminClient();
  if (!old || !admin) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const { data: row } = await admin.from("push_subscriptions").select("id, user_id").eq("endpoint", old).maybeSingle();
  if (!row) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  await admin.from("push_subscriptions").delete().eq("endpoint", endpoint).neq("id", row.id);
  const { error } = await admin.from("push_subscriptions").update({ endpoint, p256dh, auth, user_agent: ua }).eq("id", row.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
