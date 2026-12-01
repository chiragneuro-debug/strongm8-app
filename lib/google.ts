import "server-only";
import type { Admin } from "@/lib/supabase/admin";

// Google Calendar for chirag@strongm8.com, through one OAuth connection made
// by the coach (Calendar page → Connect). The refresh token is stored in
// google_connections, which only the server can read.
//
// What the app does with it:
//   reads events, to find "Available" blocks and anything that clashes
//   creates, moves and deletes only the call events it booked itself
//   reads the "Notes by Gemini" Docs attached to call events (read-only Docs
//   access, added 2026-12-01: reconnect once to grant it)

export const SCOPE = "https://www.googleapis.com/auth/calendar.events";
export const DOCS_SCOPE = "https://www.googleapis.com/auth/documents.readonly";
const API = "https://www.googleapis.com/calendar/v3/calendars/primary";

export function googleConfigured() {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function redirectUri(origin: string) {
  return `${process.env.NEXT_PUBLIC_APP_URL ?? origin}/api/google/callback`;
}

export function authUrl(origin: string, state: string) {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: `${SCOPE} ${DOCS_SCOPE} openid email`,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    login_hint: process.env.COACH_CALENDAR_EMAIL ?? "chirag@strongm8.com",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

export async function exchangeCode(origin: string, code: string) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(origin),
      grant_type: "authorization_code",
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error_description ?? json.error ?? "Google sign-in failed");
  const email = json.id_token ? JSON.parse(Buffer.from(json.id_token.split(".")[1], "base64url").toString()).email : null;
  return { refreshToken: json.refresh_token as string | undefined, accessToken: json.access_token as string, scope: json.scope as string, email: email as string | null };
}

// Access tokens last an hour; keep one per server instance.
let cached: { token: string; expires: number } | null = null;

export class NotConnected extends Error {}

export async function accessToken(admin: Admin) {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const { data } = await admin.from("google_connections").select("refresh_token").maybeSingle();
  if (!data) throw new NotConnected("Google Calendar isn't connected yet.");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      refresh_token: data.refresh_token,
      grant_type: "refresh_token",
    }),
  });
  const json = await res.json();
  if (!res.ok) {
    cached = null;
    if (json.error === "invalid_grant") throw new NotConnected("The Google Calendar connection has expired. Reconnect it on the Calendar page.");
    throw new Error(`Google: ${json.error_description ?? json.error}`);
  }
  cached = { token: json.access_token, expires: Date.now() + json.expires_in * 1000 };
  return cached.token;
}

async function gfetch(admin: Admin, path: string, init: RequestInit = {}) {
  const token = await accessToken(admin);
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    cache: "no-store",
  });
  if (res.status === 204) return null;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`Google Calendar ${res.status}: ${json.error?.message ?? "request failed"}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return json;
}

export type GEvent = {
  id: string;
  status: string;
  summary?: string;
  transparency?: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  attendees?: { self?: boolean; responseStatus?: string; email?: string }[];
  hangoutLink?: string;
  attachments?: { fileUrl?: string; title?: string; mimeType?: string; fileId?: string }[];
};

/** True when the stored connection includes read-only Docs access (for Meet notes). */
export async function docsAllowed(admin: Admin) {
  const { data } = await admin.from("google_connections").select("scope").maybeSingle();
  return !!data?.scope?.includes(DOCS_SCOPE);
}

type DocNode = { paragraph?: { elements?: { textRun?: { content?: string } }[] }; table?: { tableRows?: { tableCells?: { content?: DocNode[] }[] }[] } };
function docText(nodes: DocNode[] = []): string {
  let out = "";
  for (const n of nodes) {
    if (n.paragraph) out += (n.paragraph.elements ?? []).map((e) => e.textRun?.content ?? "").join("");
    if (n.table) for (const r of n.table.tableRows ?? []) out += (r.tableCells ?? []).map((c) => docText(c.content).trim()).join(" | ") + "\n";
  }
  return out;
}

/** The plain text of a Google Doc, leaving out any "Transcript" tab (Gemini adds one; it's long). */
export async function getDocText(admin: Admin, docId: string) {
  const token = await accessToken(admin);
  const res = await fetch(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}?includeTabsContent=true`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Google Docs ${res.status}: ${json.error?.message ?? "request failed"}`);
  type Tab = { tabProperties?: { title?: string }; documentTab?: { body?: { content?: DocNode[] } }; childTabs?: Tab[] };
  const flat = (tabs: Tab[] = []): Tab[] => tabs.flatMap((t) => [t, ...flat(t.childTabs)]);
  const tabs = flat(json.tabs).filter((t) => !/transcript/i.test(t.tabProperties?.title ?? ""));
  const text = tabs.length ? tabs.map((t) => docText(t.documentTab?.body?.content)).join("\n") : docText(json.body?.content);
  return { title: (json.title as string) ?? "", text: text.replace(/\n{3,}/g, "\n\n").trim() };
}

export async function listEvents(admin: Admin, timeMin: Date, timeMax: Date) {
  const events: GEvent[] = [];
  let pageToken: string | undefined;
  let timeZone = "Asia/Kolkata";
  do {
    const q = new URLSearchParams({
      timeMin: timeMin.toISOString(),
      timeMax: timeMax.toISOString(),
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "2500",
      ...(pageToken ? { pageToken } : {}),
    });
    const json = await gfetch(admin, `/events?${q}`);
    events.push(...(json.items ?? []));
    timeZone = json.timeZone ?? timeZone;
    pageToken = json.nextPageToken;
  } while (pageToken);
  return { events, timeZone };
}

export async function createEvent(
  admin: Admin,
  e: { summary: string; start: Date; end: Date; attendeeEmail: string | null; description: string; requestId: string }
) {
  const json = await gfetch(admin, `/events?conferenceDataVersion=1&sendUpdates=all`, {
    method: "POST",
    body: JSON.stringify({
      summary: e.summary,
      description: e.description,
      start: { dateTime: e.start.toISOString() },
      end: { dateTime: e.end.toISOString() },
      attendees: e.attendeeEmail ? [{ email: e.attendeeEmail }] : [],
      conferenceData: { createRequest: { requestId: e.requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } },
      reminders: { useDefault: true },
      extendedProperties: { private: { strongm8: "booking" } },
    }),
  });
  return { id: json.id as string, meetLink: (json.hangoutLink as string | undefined) ?? null };
}

export async function moveEvent(admin: Admin, eventId: string, start: Date, end: Date) {
  const json = await gfetch(admin, `/events/${encodeURIComponent(eventId)}?sendUpdates=all`, {
    method: "PATCH",
    body: JSON.stringify({ start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() } }),
  });
  return { meetLink: (json.hangoutLink as string | undefined) ?? null };
}

export async function deleteEvent(admin: Admin, eventId: string) {
  try {
    await gfetch(admin, `/events/${encodeURIComponent(eventId)}?sendUpdates=all`, { method: "DELETE" });
  } catch (e) {
    // Already gone from the calendar: that's what we wanted.
    if ((e as { status?: number }).status === 404 || (e as { status?: number }).status === 410) return;
    throw e;
  }
}

/** One event by id, or null if it no longer exists. */
export async function getEvent(admin: Admin, eventId: string): Promise<GEvent | null> {
  try {
    return (await gfetch(admin, `/events/${encodeURIComponent(eventId)}`)) as GEvent;
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status === 404 || status === 410) return null;
    throw e;
  }
}
