import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { syncCallNotes } from "@/lib/call-notes";

// Coach-only: look for one client's new Gemini call notes now (opening their
// page soon after a call), instead of waiting for the 15-minute check.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") return NextResponse.json({ error: "Coach only." }, { status: 403 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Not set up." }, { status: 500 });
  const { clientId } = (await req.json().catch(() => ({}))) as { clientId?: string };
  if (!clientId || !/^[0-9a-f-]{36}$/.test(clientId)) return NextResponse.json({ error: "Which client?" }, { status: 400 });
  const r = await syncCallNotes(admin, { clientId, days: 1 }).catch((e) => ({ status: "error", saved: 0, errors: [String(e).slice(0, 200)] }));
  return NextResponse.json(r);
}
