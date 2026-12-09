import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { aiConfigured } from "@/lib/ai/claude";
import { chatTurn } from "@/lib/ai/coach-chat";

// Coach-only: hand ticked call action items to Ask AI. One chat per client,
// all clients at once; each item is marked "with AI" and links to its chat.
// Ask AI only ever changes drafts and records (never anything a client sees
// without Approve), and says what it couldn't do. Items stay on Today until
// Chirag ticks them done.

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 300;

type Item = { id: string; client_id: string; text: string; why: string | null; status: string; source: string; clients: { name: string } | null; call_notes: { call_at: string } | null };

export async function POST(req: Request) {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") return NextResponse.json({ error: "Coach only." }, { status: 403 });
  if (!aiConfigured()) return NextResponse.json({ error: "The AI isn't set up: add ANTHROPIC_API_KEY on Vercel." }, { status: 500 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY missing." }, { status: 500 });
  const { ids } = (await req.json().catch(() => ({}))) as { ids?: string[] };
  const clean = (ids ?? []).filter((s) => /^[0-9a-f-]{36}$/.test(s)).slice(0, 30);
  if (!clean.length) return NextResponse.json({ error: "Tick at least one item." }, { status: 400 });

  const { data, error } = await admin
    .from("coach_action_items")
    .select("id, client_id, text, why, status, source, clients ( name ), call_notes ( call_at )")
    .in("id", clean)
    .neq("status", "done");
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const byClient = new Map<string, Item[]>();
  for (const i of (data ?? []) as unknown as Item[]) byClient.set(i.client_id, [...(byClient.get(i.client_id) ?? []), i]);

  const results = await Promise.all(
    Array.from(byClient, async ([clientId, items]) => {
      const name = items[0].clients?.name ?? "this client";
      const when = items[0].call_notes?.call_at
        ? new Date(items[0].call_notes.call_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })
        : null;
      const fromChat = items.every((i) => i.source === "chat");
      const text = [
        fromChat
          ? `Please do these action items for ${name}, from their recent chats (the in-app chat and the WhatsApp coach notes; the notes are in client_details):`
          : `Please do these action items for ${name}${when ? ` from my call on ${when}` : ""} (the call notes are in client_details):`,
        ...items.map((i, n) => `${n + 1}. ${i.text}${i.why ? ` (${i.why})` : ""}`),
        "",
        "Do what your tools allow without asking me first. For anything you can't do, tell me in one line what I need to do. Then list what you changed.",
      ].join("\n");
      try {
        const r = await chatTurn(admin, { clientId, text });
        if (r.answer.startsWith("Something went wrong")) return { clientId, name, chatId: r.chatId, answer: null, error: r.answer };
        await admin.from("coach_action_items").update({ status: "with_ai", ai_chat_id: r.chatId }).in("id", items.map((i) => i.id));
        return { clientId, name, chatId: r.chatId, answer: r.answer, error: null as string | null };
      } catch (e) {
        return { clientId, name, chatId: null, answer: null, error: (e as Error).message };
      }
    })
  );
  return NextResponse.json({ results });
}
