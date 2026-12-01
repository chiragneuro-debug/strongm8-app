import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DOCS_SCOPE, googleConfigured } from "@/lib/google";
import { CALL_TYPE_COLS, loadConfig, slotsFor, type CallType } from "@/lib/booking";
import { Card, PageHeader, Pill, SectionTitle } from "@/components/ui";
import { BookingSettingsForm, CoachCancelButton, DisconnectButton } from "@/components/coach/calendar-forms";

export const dynamic = "force-dynamic";

const NOTICES: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: "Google Calendar connected." },
  denied: { ok: false, text: "Google access wasn't allowed, so nothing changed." },
  expired: { ok: false, text: "That took too long. Please try connecting again." },
  no_calendar: { ok: false, text: "Calendar access wasn't ticked on Google's screen. Connect again and tick it." },
  no_refresh: { ok: false, text: "Google didn't give a lasting connection. Remove StrongM8 at myaccount.google.com/permissions, then connect again." },
  failed: { ok: false, text: "Connecting failed. Please try again." },
  server: { ok: false, text: "The server key is missing on Vercel." },
  not_configured: { ok: false, text: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET aren't set on Vercel yet." },
};

const IST = "Asia/Kolkata";
const when = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: IST, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));

export default async function CalendarPage({ searchParams }: { searchParams: { google?: string } }) {
  await requireCoach();
  const sb = createClient();
  const admin = createAdminClient();
  const notice = searchParams.google ? NOTICES[searchParams.google] : null;

  const [{ data: conn }, { data: types }, { data: settings }, { data: bookings }] = await Promise.all([
    admin ? admin.from("google_connections").select("email, connected_at, calendar_timezone, scope").maybeSingle() : Promise.resolve({ data: null }),
    sb.from("call_types").select(CALL_TYPE_COLS).order("sort_order"),
    sb.from("booking_settings").select("available_title, slot_step_minutes, max_days_ahead").maybeSingle(),
    sb
      .from("bookings")
      .select("id, client_id, call_type, starts_at, meet_link, clients ( name )")
      .eq("status", "booked")
      .gt("ends_at", new Date().toISOString())
      .order("starts_at")
      .limit(100),
  ]);

  // Health check: can we read the calendar, and are there Available blocks?
  let check: { ok: boolean; text: string } | null = null;
  if (admin && conn) {
    try {
      const cfg = await loadConfig(admin);
      const weekly = cfg.types.find((t) => t.code === "weekly_follow_up") ?? cfg.types[0];
      const { slots, availableBlocks } = await slotsFor(admin, weekly, cfg.settings, { coach: true });
      check = availableBlocks
        ? { ok: true, text: `${availableBlocks} “${cfg.settings.available_title}” block${availableBlocks === 1 ? "" : "s"} in the next ${cfg.settings.max_days_ahead} days, with ${slots.length} free ${weekly.duration_minutes}-minute slot${slots.length === 1 ? "" : "s"}.` }
        : { ok: false, text: `No “${cfg.settings.available_title}” events in the next ${cfg.settings.max_days_ahead} days, so clients can't book anything. Add some on Google Calendar.` };
    } catch (e) {
      check = { ok: false, text: (e as Error).message };
    }
  }

  type B = { id: string; client_id: string; call_type: string; starts_at: string; meet_link: string | null; clients: { name: string } | null };
  const label = (code: string) => (types as CallType[] | null)?.find((t) => t.code === code)?.label ?? code;

  return (
    <>
      <PageHeader title="Calendar" />
      <div className="flex flex-col gap-4">
        {notice && <p className={`rounded-xl px-4 py-3 text-sm ${notice.ok ? "bg-navy-tint text-navy" : "bg-amber-tint text-[#9A5419]"}`}>{notice.text}</p>}


        <Card>
          <SectionTitle aside={<Pill tone="muted">{bookings?.length ?? 0}</Pill>}>Upcoming calls</SectionTitle>
          {bookings?.length ? (
            <ul className="divide-y divide-line">
              {(bookings as unknown as B[]).map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <a href={`/coach/clients/${b.client_id}#call-prep`} className="font-semibold text-navy hover:underline">{b.clients?.name}</a>
                    <p className="text-sm text-muted">
                      {label(b.call_type)} · {when(b.starts_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-sm">
                    {b.meet_link && (
                      <a href={b.meet_link} target="_blank" rel="noreferrer" className="font-medium text-navy">
                        Meet
                      </a>
                    )}
                    <CoachCancelButton id={b.id} label={`${b.clients?.name}'s ${label(b.call_type).toLowerCase()} on ${when(b.starts_at)}`} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No calls booked in the app yet. Calls you put on the calendar yourself don&apos;t show here.</p>
          )}
        </Card>
        <Card>
          <SectionTitle>Google Calendar</SectionTitle>
          {!googleConfigured() ? (
            <p className="text-sm text-muted">Not set up yet: add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET on Vercel (SETUP.md, Phase 5).</p>
          ) : conn ? (
            <div className="flex flex-col gap-2 text-sm">
              <p className="text-ink">
                ✓ Connected as <span className="font-semibold">{conn.email}</span>
                {conn.calendar_timezone ? ` · calendar time zone ${conn.calendar_timezone}` : ""}
              </p>
              {check && <p className={check.ok ? "text-muted" : "font-medium text-[#9A5419]"}>{check.text}</p>}
              {(conn as { scope?: string | null }).scope?.includes(DOCS_SCOPE) ? (
                <p className="text-muted">✓ Meet call notes: the AI reads the &ldquo;Notes by Gemini&rdquo; on your call events before reviewing a draft or preparing a call.</p>
              ) : (
                <p className="font-medium text-[#9A5419]">Meet call notes are off. Tap Reconnect and allow &ldquo;See your Google Docs&rdquo;, so the AI can read the Gemini notes from your calls.</p>
              )}
              <div className="flex gap-4">
                <a href="/api/google/connect" className="font-medium text-navy">
                  Reconnect
                </a>
                <DisconnectButton />
              </div>
            </div>
          ) : (
            <div className="text-sm">
              <p className="text-ink">Connect chirag@strongm8.com so clients can book inside your “Available” events.</p>
              <a href="/api/google/connect" className="mt-2 inline-block rounded-lg bg-navy px-4 py-2 font-medium text-white">
                Connect Google Calendar
              </a>
            </div>
          )}
        </Card>

        {types && settings && <BookingSettingsForm types={types as CallType[]} settings={settings} />}
      </div>
    </>
  );
}
