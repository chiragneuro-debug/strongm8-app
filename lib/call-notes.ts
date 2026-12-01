import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { docsAllowed, getDocText, googleConfigured, listEvents, NotConnected, type GEvent } from "@/lib/google";

// Google Meet call notes ("Notes by Gemini"). Gemini attaches a Doc to the
// call's Calendar event; we find those events, match each to a client and keep
// the text in call_notes (coach-only). The AI reads them before reviewing a
// draft, preparing a call or writing a progress note.

const MAX_CHARS = 12000; // per call; the summary and action items come first

type Client = { id: string; name: string; email: string | null };

/** "Weekly Follow Up (Atharva Chandhere)" → "atharva chandhere" */
const titleName = (t: string | undefined) => t?.match(/\(([^)]+)\)\s*$/)?.[1]?.trim().toLowerCase() ?? null;
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

function geminiDocs(e: GEvent) {
  return (e.attachments ?? []).filter(
    (a) => a.fileId && (a.mimeType === "application/vnd.google-apps.document" || /docs\.google\.com\/document/.test(a.fileUrl ?? "")) && /gemini|notes/i.test(a.title ?? "")
  );
}

function matchClient(e: GEvent, clients: Client[], byEvent: Map<string, string>) {
  const booked = byEvent.get(e.id);
  if (booked) return booked;
  const emails = new Set((e.attendees ?? []).filter((a) => !a.self && a.email).map((a) => a.email!.toLowerCase()));
  const byEmail = clients.filter((c) => c.email && emails.has(c.email.toLowerCase()));
  if (byEmail.length === 1) return byEmail[0].id;
  const n = titleName(e.summary);
  if (n) {
    const exact = clients.filter((c) => norm(c.name) === n);
    if (exact.length === 1) return exact[0].id;
    // "Atharva" in the title, "Atharva Chandhere" in the app
    const first = clients.filter((c) => norm(c.name).startsWith(n) || n.startsWith(norm(c.name)));
    if (first.length === 1) return first[0].id;
  }
  return null;
}

/** Older Gemini Docs keep the transcript in the same tab, under a "Transcript" heading. */
const dropTranscript = (t: string) => t.split(/\n[^\n]{0,4}Transcript\s*\n/i)[0].trim();

export type SyncResult = { status: "ok" | "not_configured" | "not_connected" | "no_docs_access"; saved: number; errors: string[] };

/**
 * Reads call events from the last `days` days that have Gemini notes and saves
 * any not saved yet. Pass clientId to sync just one client (before an AI task).
 */
export async function syncCallNotes(admin: Admin, opts: { days?: number; clientId?: string } = {}): Promise<SyncResult> {
  if (!googleConfigured()) return { status: "not_configured", saved: 0, errors: [] };
  try {
    if (!(await docsAllowed(admin))) return { status: "no_docs_access", saved: 0, errors: [] };
  } catch {
    return { status: "not_connected", saved: 0, errors: [] };
  }
  const days = opts.days ?? 3;
  const from = new Date(Date.now() - days * 86400000);
  let events: GEvent[];
  try {
    ({ events } = await listEvents(admin, from, new Date()));
  } catch (e) {
    if (e instanceof NotConnected) return { status: "not_connected", saved: 0, errors: [] };
    throw e;
  }
  const withNotes = events.filter((e) => e.status !== "cancelled" && geminiDocs(e).length);
  if (!withNotes.length) return { status: "ok", saved: 0, errors: [] };

  const [{ data: clients }, { data: bookings }, { data: have }] = await Promise.all([
    admin.from("clients").select("id, name, email"),
    admin.from("bookings").select("client_id, google_event_id").in("google_event_id", withNotes.map((e) => e.id)),
    admin.from("call_notes").select("event_id, doc_id").in("event_id", withNotes.map((e) => e.id)),
  ]);
  const byEvent = new Map(((bookings ?? []) as { client_id: string; google_event_id: string }[]).map((b) => [b.google_event_id, b.client_id]));
  const saved = new Set(((have ?? []) as { event_id: string; doc_id: string }[]).map((h) => `${h.event_id}:${h.doc_id}`));

  let n = 0;
  const errors: string[] = [];
  for (const e of withNotes) {
    const clientId = matchClient(e, (clients ?? []) as Client[], byEvent);
    if (!clientId || (opts.clientId && clientId !== opts.clientId)) continue;
    for (const d of geminiDocs(e)) {
      if (saved.has(`${e.id}:${d.fileId}`)) continue;
      try {
        const doc = await getDocText(admin, d.fileId!);
        const body = dropTranscript(doc.text).slice(0, MAX_CHARS);
        if (!body) continue;
        const { error } = await admin.from("call_notes").upsert(
          { client_id: clientId, event_id: e.id, doc_id: d.fileId!, call_title: e.summary ?? doc.title, call_at: e.start.dateTime ?? `${e.start.date}T00:00:00Z`, body },
          { onConflict: "event_id,doc_id" }
        );
        if (error) throw new Error(error.message);
        n++;
      } catch (err) {
        // Gemini writes the Doc a few minutes after the call; try again next hour
        errors.push(`${e.summary ?? e.id}: ${(err as Error).message}`.slice(0, 200));
      }
    }
  }
  return { status: "ok", saved: n, errors };
}
