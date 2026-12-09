import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { extractChatActions } from "@/lib/chat-actions";

// Daily (vercel.json), 23:00 IST: after the WhatsApp review (about 21:30) has
// added its coach notes. Reads each client's new chats for Chirag's action items.

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY missing" }, { status: 500 });
  return NextResponse.json(await extractChatActions(admin));
}
