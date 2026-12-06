import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { calendarMonth, istDay, addDays, type CalDay } from "@/lib/coach-calendar";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DOCS_SCOPE, googleConfigured } from "@/lib/google";
import { CALL_TYPE_COLS, loadConfig, slotsFor, type CallType } from "@/lib/booking";
import { Card, PageHeader, Pill, SectionTitle } from "@/components/ui";
import { BookingSettingsForm, CoachCancelButton, DisconnectButton, ImportCallsButton } from "@/components/coach/calendar-forms";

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

export default async function CalendarPage({ searchParams }: { searchParams: { google?: string; m?: string; d?: string } }) {
  await requireCoach();
  const sb = createClient();
  const admin = createAdminClient();
  const notice = searchParams.google ? NOTICES[searchParams.google] : null;

  const [{ data: conn }, { data: types }, { data: settings }] = await Promise.all([
    admin ? admin.from("google_connections").select("email, connected_at, calendar_timezone, scope").maybeSingle() : Promise.resolve({ data: null }),
    sb.from("call_types").select(CALL_TYPE_COLS).order("sort_order"),
    sb.from("booking_settings").select("available_title, slot_step_minutes, max_days_ahead").maybeSingle(),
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

  const label = (code: string) => (types as CallType[] | null)?.find((t) => t.code === code)?.label ?? code;

  // The month on show (?m=2026-12) and the day picked (?d=2026-12-07)
  const today = istDay(new Date());
  const month = /^\d{4}-\d{2}$/.test(searchParams.m ?? "") ? searchParams.m! : today.slice(0, 7);
  const first = `${month}-01`;
  const last = addDays(addDays(first, 32).slice(0, 7) + "-01", -1);
  const picked = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.d ?? "") && searchParams.d!.startsWith(month) ? searchParams.d! : today.startsWith(month) ? today : first;
  const lead = (new Date(first + "T12:00:00Z").getUTCDay() + 6) % 7; // Monday first
  const gridStart = addDays(first, -lead);
  const cells = Array.from({ length: Math.ceil((lead + Number(last.slice(8))) / 7) * 7 }, (_, i) => addDays(gridStart, i));
  const { days, googleError } = await calendarMonth(gridStart, cells[cells.length - 1], today, label);
  const prevM = addDays(first, -1).slice(0, 7);
  const nextM = addDays(last, 1).slice(0, 7);
  const monthName = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(first + "T12:00:00Z"));
  const sel: CalDay = days.get(picked) ?? { plans: [], calls: [] };
  const selName = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(picked + "T12:00:00Z"));
  const time = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: IST, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)).replace(/\s?([ap])m/i, " $1m");
  const PLAN_TEXT = { live: "plan sent", draft: "draft to approve", build: "to build", expected: "due" } as const;

  return (
    <>
      <PageHeader title="Calendar" />
      <div className="flex flex-col gap-4">
        {notice && <p className={`rounded-xl px-4 py-3 text-sm ${notice.ok ? "bg-navy-tint text-navy" : "bg-amber-tint text-[#9A5419]"}`}>{notice.text}</p>}


        <Card>
          <div className="mb-3 flex items-center justify-between gap-2">
            <Link href={`/coach/calendar?m=${prevM}`} aria-label="Previous month" className="rounded-lg px-3 py-1.5 text-lg text-navy active:bg-paper">‹</Link>
            <div className="text-center">
              <p className="font-semibold text-ink">{monthName}</p>
              {!today.startsWith(month) && <Link href="/coach/calendar" className="text-xs font-medium text-navy">Back to today</Link>}
            </div>
            <Link href={`/coach/calendar?m=${nextM}`} aria-label="Next month" className="rounded-lg px-3 py-1.5 text-lg text-navy active:bg-paper">›</Link>
          </div>
          <div className="grid grid-cols-7 text-center text-[11px] font-semibold uppercase tracking-wider text-muted">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="pb-1">{d.slice(0, 1)}<span className="hidden sm:inline">{d.slice(1)}</span></div>)}
          </div>
          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-line bg-line">
            {cells.map((d) => {
              const x = days.get(d);
              const out = !d.startsWith(month);
              const isToday = d === today;
              const isPicked = d === picked;
              const items = [
                ...(x?.calls ?? []).map((c) => ({ k: c.key, t: `${time(c.startsAt).replace(" ", "")} ${c.name.split(" ")[0]}`, cls: "bg-navy text-white" })),
                ...(x?.plans ?? []).map((p) => ({
                  k: p.clientId + p.state,
                  t: p.name.split(" ")[0],
                  cls: p.state === "build" || (p.state === "draft" && d <= addDays(today, 1)) ? "bg-amber-tint text-[#9A5419]" : p.state === "expected" ? "border border-dashed border-line text-muted" : "bg-navy-tint text-navy",
                })),
              ];
              return (
                <Link
                  key={d}
                  href={`/coach/calendar?m=${d.slice(0, 7)}&d=${d}`}
                  scroll={false}
                  className={`flex min-h-[56px] flex-col gap-0.5 p-1 sm:min-h-[96px] ${isPicked ? "bg-navy-tint" : "bg-white"} ${out ? "opacity-40" : ""}`}
                >
                  <span className={`self-start rounded-full px-1.5 text-xs ${isToday ? "bg-navy font-bold text-white" : "font-medium text-ink"}`}>{Number(d.slice(8))}</span>
                  {/* Phone: counts. Wider: names. */}
                  <span className="flex flex-wrap gap-0.5 sm:hidden">
                    {x?.calls.length ? <span className="rounded bg-navy px-1 text-[10px] font-semibold text-white">{x.calls.length}</span> : null}
                    {x?.plans.length ? (
                      <span className={`rounded px-1 text-[10px] font-semibold ${x.plans.some((p) => p.state === "build" || (p.state === "draft" && d <= addDays(today, 1))) ? "bg-amber-tint text-[#9A5419]" : "bg-navy-tint text-navy"}`}>{x.plans.length}</span>
                    ) : null}
                  </span>
                  <span className="hidden flex-col gap-0.5 sm:flex">
                    {items.slice(0, 4).map((i) => <span key={i.k} className={`truncate rounded px-1 text-[11px] leading-4 ${i.cls}`}>{i.t}</span>)}
                    {items.length > 4 && <span className="px-1 text-[11px] text-muted">+{items.length - 4} more</span>}
                  </span>
                </Link>
              );
            })}
          </div>
          <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">
            <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-navy" />Calls</span>
            <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-navy-tint" />Plans</span>
            <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-amber-tint" />Plan needs you</span>
            <span><span className="mr-1 inline-block h-2 w-2 rounded-sm border border-dashed border-muted" />Expected (weekly)</span>
          </p>
          {googleError && <p className="mt-2 text-xs text-[#9A5419]">Couldn&apos;t read Google Calendar, so only calls booked in the app show: {googleError}</p>}
        </Card>

        <Card>
          <SectionTitle>{picked === today ? `Today, ${selName}` : selName}</SectionTitle>
          {!sel.calls.length && !sel.plans.length && <p className="text-sm text-muted">Nothing on this day.</p>}
          {sel.calls.length > 0 && (
            <ul className="divide-y divide-line">
              {sel.calls.map((c) => (
                <li key={c.key} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    {c.clientId ? <Link href={`/coach/clients/${c.clientId}#call-prep`} className="font-semibold text-navy hover:underline">{c.name}</Link> : <p className="font-semibold text-ink">{c.name}</p>}
                    <p className="text-sm text-muted">{time(c.startsAt)} · {c.label}{c.bookingId ? "" : " · on Google Calendar"}</p>
                  </div>
                  <div className="flex items-center gap-3 text-sm">
                    {c.meetLink && <a href={c.meetLink} target="_blank" rel="noreferrer" className="font-medium text-navy">Meet</a>}
                    {c.bookingId && c.startsAt > new Date().toISOString() && <CoachCancelButton id={c.bookingId} label={`${c.name}'s ${c.label.toLowerCase()} on ${when(c.startsAt)}`} />}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {sel.plans.length > 0 && (
            <>
              <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-muted">Plans</p>
              <ul className="divide-y divide-line">
                {sel.plans.map((p) => (
                  <li key={p.clientId + p.state} className="flex items-center justify-between gap-2 py-2.5">
                    <Link href={`/coach/clients/${p.clientId}`} className="min-w-0 font-semibold text-navy hover:underline">{p.name}</Link>
                    <span className={`shrink-0 text-sm ${p.state === "build" || (p.state === "draft" && picked <= addDays(today, 1)) ? "font-semibold text-[#9A5419]" : "text-muted"}`}>
                      {p.week ? `Week ${p.week} ` : ""}{PLAN_TEXT[p.state]}
                    </span>
                  </li>
                ))}
              </ul>
            </>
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
              <ImportCallsButton />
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
