import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { aiConfigured } from "@/lib/ai/claude";
import { chatTurn } from "@/lib/ai/coach-chat";

// Coach-only: one turn of "Ask AI". A route (not a server action) so a turn
// with several lookups can take a minute or two.

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;

export async function POST(req: Request) {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") return NextResponse.json({ error: "Coach only." }, { status: 403 });
  if (!aiConfigured()) return NextResponse.json({ error: "The AI isn't set up: add ANTHROPIC_API_KEY on Vercel." }, { status: 500 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY missing." }, { status: 500 });
  const b = (await req.json()) as { chatId?: string | null; clientId?: string | null; weekId?: string | null; text?: string };
  const text = (b.text ?? "").trim();
  if (!text) return NextResponse.json({ error: "Type a question first." }, { status: 400 });
  if (text.length > 4000) return NextResponse.json({ error: "That's too long: keep it under 4,000 characters." }, { status: 400 });
  try {
    return NextResponse.json(await chatTurn(admin, { chatId: b.chatId ?? null, clientId: b.clientId ?? null, weekId: b.weekId ?? null, text }));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
