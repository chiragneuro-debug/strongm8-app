import Link from "next/link";
import FreshData from "@/components/fresh-data";
import { firstName, requireClient } from "@/lib/auth";
import { hasPush } from "@/lib/notify";
import { createClient } from "@/lib/supabase/server";
import { dayOfWeek, getCurrentWeek, getWeekProgress, sessionDone, sessionPartial, todayIn } from "@/lib/program";
import { Callout, Card, PageHeader, SectionTitle } from "@/components/ui";
import { CardioItem, MobilityList } from "@/components/program-blocks";
import { CardioLogger, DailyCheckIn, ExtraCardio, MobilityDone, type CardioLog, type DayValues, type ExtraCardioLog, type Targets } from "@/components/loggers";
import WarmCache from "@/components/warm-cache";
import PushSetup from "@/components/push-setup";
import NextCall from "@/components/next-call";
import { BillingBanner } from "@/components/billing/client-billing";
import CycleCard from "@/components/cycle-card";
import AppFeedbackCard from "@/components/app-feedback-card";
import AskTiles, { type Ask } from "@/components/ask-tiles";
import { feedbackDue as appFeedbackDue } from "@/lib/app-feedback";
import { cycleState, type CycleState } from "@/lib/cycle";
import { billingState } from "@/lib/billing";
import { createAdminClient } from "@/lib/supabase/admin";
import { niceDate } from "@/lib/dates";
import { RestToday } from "@/components/rest-day";
import { clientRetest } from "@/lib/phase-reviews";
import RetestBanner from "@/components/progress/retest-banner";
import RedoTile from "@/components/redo-tile";
import { openRedos } from "@/lib/test-redos";

export default async function TodayPage() {
  const { client, viewingAs } = await requireClient();
  const supabase = createClient();
  const today = todayIn(client.timezone);
  const plusDays = (date: string, n: number) => {
    const d = new Date(date + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const weekAgo = plusDays(today, -6);
  // Where they are in the weekly cycle, and how they'd pay if their plan is on hold
  const admin = createAdminClient();
  let payPurpose: "pay_now" | "subscribe" | "manual" = "subscribe";
  const cycleNow = async (): Promise<CycleState | null> => {
    if (!admin) return null;
    try {
      const c = await cycleState(admin, client.id, client.timezone);
      if (c?.blocked) {
        const { data: row } = await admin.from("clients").select("currency").eq("id", client.id).single();
        const b = await billingState(admin, client.id, (row?.currency as string) ?? "INR", today);
        payPurpose = b.manual ? "manual" : b.overdue ? "pay_now" : "subscribe";
      }
      return c;
    } catch {
      return null;
    }
  };
  // The tile checks the phone it is open on. When the coach is viewing as a
  // client that is the coach's phone, so look at the client's own devices instead.
  let pushTile = <PushSetup flag />;
  if (viewingAs) {
    let off = false;
    if (admin) {
      const { data: row } = await admin.from("clients").select("auth_user_id").eq("id", client.id).maybeSingle();
      off = !row?.auth_user_id || !(await hasPush(admin, row.auth_user_id).catch(() => true));
    }
    pushTile = off ? (
      <div className="mb-4 rounded-2xl border border-amber/60 bg-amber/10 px-4 py-3">
        <p className="text-sm font-semibold text-ink">Notifications are off</p>
        <p className="mt-0.5 text-sm text-muted">Turn them on so you hear about replies from Chirag, your new week and reminders.</p>
      </div>
    ) : (
      <></>
    );
  }
  const greeting = `Hey ${firstName(client.name)}`;
  // Questions Chirag has asked this client (migration 0052; none until it is run)
  const asks: Ask[] = admin
    ? (((await admin
        .from("coach_action_items")
        .select("id, ask_kind, ask_text")
        .eq("client_id", client.id)
        .not("ask_kind", "is", null)
        .is("answered_at", null)
        .neq("status", "done")
        .order("asked_at")
        .limit(5)).data ?? []) as { id: string; ask_kind: "reply" | "upload"; ask_text: string }[]).map((a) => ({ id: a.id, kind: a.ask_kind, text: a.ask_text }))
    : [];

  // Everything at once, rather than one lookup after another
  const [cycle, askFeedback, week, weightRes, nutritionRes, targetsRes, retestRes, restRes, redos] = await Promise.all([
    cycleNow(),
    admin ? appFeedbackDue(admin, client.id).catch(() => false) : Promise.resolve(false),
    getCurrentWeek(client.id),
    supabase.from("weight_logs").select("log_date, weight").eq("client_id", client.id).gte("log_date", weekAgo).lte("log_date", today),
    supabase
      .from("nutrition_logs")
      .select("log_date, calories, protein, carbs, fat, fiber")
      .eq("client_id", client.id)
      .gte("log_date", weekAgo)
      .lte("log_date", today),
    supabase
      .from("nutrition_targets")
      .select("goal, calories_min, calories_max, protein_g, protein_max, fat_min, fat_max, fiber_g, fiber_max, carbs_g, carbs_max")
      .eq("client_id", client.id)
      .lte("effective_from", today)
      .order("effective_from", { ascending: false })
      .limit(1)
      .maybeSingle(),
    // Fitness retest (Week 4 of every third phase): flagged here until they've entered results
    clientRetest(supabase, client.id, client.timezone).catch(() => null),
    // Rest days they chose: a weekday every week, or just one date
    supabase.from("rest_days").select("weekday, rest_date").eq("client_id", client.id),
    // Tests Chirag asked them to redo (migration 0057; none until it is run)
    openRedos(supabase, client.id),
  ]);
  const restRows = (restRes.data ?? []) as { weekday: number | null; rest_date: string | null }[];
  const isoWeekday = new Date(today + "T12:00:00Z").getUTCDay() || 7;
  const restOnlyToday = restRows.some((r) => r.rest_date === today);
  const restToday = restOnlyToday || restRows.some((r) => r.weekday === isoWeekday);
  const retestBanner = retestRes?.retest && client.status === "active" ? <RetestBanner retest={retestRes.retest} today={retestRes.day} className="" /> : null;
  const retest = (retestBanner || redos.length > 0) && (
    <>
      {retestBanner}
      <RedoTile names={redos.map((r) => r.test_name)} />
    </>
  );
  const billing = cycle?.blocked ? null : <BillingBanner clientId={client.id} today={today} />;
  // Paused (by Chirag, or on a break they took): say so, so last week's plan isn't mistaken for this week's
  const paused = client.status === "paused" && <PausedCallout clientId={client.id} />;

  const s = (x: unknown) => (x == null ? "" : String(x));
  // Weight and food for today and the 6 days before, so missed days can be filled in
  const days: Record<string, DayValues> = {};
  const blank = (): DayValues => ({ weight: "", calories: "", protein: "", carbs: "", fat: "", fiber: "" });
  for (const w of (weightRes.data ?? []) as { log_date: string; weight: number }[]) (days[w.log_date] ??= blank()).weight = s(w.weight);
  for (const n of (nutritionRes.data ?? []) as { log_date: string; calories: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null }[]) {
    days[n.log_date] = { ...(days[n.log_date] ?? blank()), calories: s(n.calories), protein: s(n.protein), carbs: s(n.carbs), fat: s(n.fat), fiber: s(n.fiber) };
  }
  const checkIn = (
    <Card>
      <SectionTitle aside={targetsRes.data?.goal ? <span className="text-xs text-muted">Goal: {targetsRes.data.goal}</span> : undefined}>
        Daily check-in
      </SectionTitle>
      <DailyCheckIn
        clientId={client.id}
        timezone={client.timezone}
        unit={client.weight_unit}
        targets={targetsRes.data as Targets}
        today={today}
        days={days}
      />
    </Card>
  );

  if (!week) {
    return (
      <>
        <PageHeader eyebrow={greeting} title="Today" />
        {pushTile}
        <div className="flex flex-col gap-4">
          {paused}
          {billing}
          {retest}
          {checkIn}
          <Card className="text-center">
            <p className="font-medium text-ink">Your plan isn&apos;t live yet</p>
            <p className="mt-1 text-sm text-muted">Chirag will publish it soon. You&apos;ll see it here.</p>
          </Card>
        </div>
      </>
    );
  }

  const day = dayOfWeek(week.start_date, today);
  const inWeek = day !== null && day >= 1 && day <= 7;
  // Days between two weeks (Chirag moved this client's start day): say when the
  // next week starts and what to do until then, instead of a blank Today
  const gap = day !== null && !inWeek ? await gapDays(client.id, week, day, today) : null;
  const scheduled = inWeek ? week.schedule.find((d) => d.day_number === day) : undefined;
  // On a rest day they chose, the day's session, cardio and mobility step aside
  const plannedSession = scheduled?.session_id ? week.sessions.find((x) => x.id === scheduled.session_id) : undefined;
  const session = restToday ? undefined : plannedSession;
  const mobility = scheduled?.mobility_set && !restToday ? week.mobility.filter((m) => m.set_label === scheduled.mobility_set) : [];
  const cardio = inWeek && !restToday ? week.cardio.filter((c) => c.day_number === day) : [];
  const hasPlanToday = !!plannedSession || (inWeek && week.cardio.some((c) => c.day_number === day));
  // Nothing to train today (with or without a schedule entry): said first, at the top
  const restDay = inWeek && !session && cardio.length === 0;

  const [mobilityRes, cardioRes, feedbackRes, progress, extraRes] = await Promise.all([
    supabase.from("mobility_logs").select("set_label").eq("client_id", client.id).eq("log_date", today),
    cardio.length
      ? supabase
          .from("cardio_logs")
          .select("id, cardio_prescription_id, duration_minutes, distance_km, avg_heart_rate, notes, created_at")
          .in("cardio_prescription_id", cardio.map((c) => c.id))
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as never[] }),
    supabase.from("weekly_feedback").select("id").eq("client_id", client.id).eq("week_id", week.id).maybeSingle(),
    getWeekProgress(client.id, week),
    supabase
      .from("cardio_logs")
      .select("id, cardio_prescription_id, mode, log_date, duration_minutes, distance_km, avg_heart_rate, notes, created_at")
      .eq("client_id", client.id)
      .gte("log_date", weekAgo)
      .lte("log_date", today)
      .order("log_date")
      .order("created_at"),
  ]);
  // Cardio logged over the last 7 days that isn't today's planned cardio (that shows with today's card)
  const todayCardioIds = new Set(cardio.map((c) => c.id));
  const extraLogs = ((extraRes.data ?? []) as ExtraCardioLog[]).filter((l) => !l.cardio_prescription_id || !todayCardioIds.has(l.cardio_prescription_id));
  const cardioOptions = week.cardio
    .filter((c) => !todayCardioIds.has(c.id))
    .map((c) => ({
      id: c.id,
      label: `${c.day_number ? `Day ${c.day_number} · ` : ""}${c.mode}${c.duration ? ` (${c.duration})` : ""}`,
      date: c.day_number && week.start_date ? plusDays(week.start_date, c.day_number - 1) : null,
    }));

  const mobilityDone = new Set((mobilityRes.data ?? []).map((m) => m.set_label));
  const cardioLog = (id: string) =>
    ((cardioRes.data ?? []) as (CardioLog & { cardio_prescription_id: string })[]).find((l) => l.cardio_prescription_id === id) ?? null;
  // Sets logged / prescribed for every session this week (same rules as the plan screen)
  const sessionProgress = (x: (typeof week.sessions)[number]) => progress.sessions[x.id] ?? { logged: 0, total: 0 };

  const { logged: setsLogged, total: setsTotal } = session ? sessionProgress(session) : { logged: 0, total: 0 };
  const todayDone = session ? sessionDone(sessionProgress(session)) : false;
  const otherSessions = week.sessions.filter((x) => x.id !== session?.id);
  // Partly logged sessions (today's own session shows its state on its card)
  const partialSessions = otherSessions.filter((x) => sessionPartial(sessionProgress(x)));
  const feedbackDue = !feedbackRes.data && day !== null && day >= 6;

  const sessionsList = otherSessions.length > 0 && (
          <Card>
            <SectionTitle>{session ? "Other sessions this week" : "Train a session"}</SectionTitle>
            <ul className="divide-y divide-line">
              {otherSessions.map((x) => {
                const p = sessionProgress(x);
                const done = sessionDone(p);
                return (
                  <li key={x.id}>
                    <Link href={`/session/${x.id}`} className={`flex items-center justify-between gap-3 py-2.5 ${done ? "opacity-60" : ""}`}>
                      <span>
                        <span className="font-semibold text-ink">{x.label}</span>
                        <span className="block text-xs text-muted">
                          {p.logged ? `${p.logged} of ${p.total} sets logged` : `${x.exercise_prescriptions.length} exercises · ${p.total} sets`}
                        </span>
                      </span>
                      <span className={`text-sm font-medium ${done ? "text-done" : p.logged ? "text-[#9A5419]" : "text-navy"}`}>
                        {done ? "Completed ✓" : p.logged ? "Complete logging" : "Start"}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
  );

  const extraCardio = (
    <Card>
      <SectionTitle>{cardio.length ? "Other cardio" : "Cardio"}</SectionTitle>
      <p className="-mt-1 mb-3 text-xs text-muted">
        {cardio.length ? "Another session, something extra, or a day you missed." : "No cardio planned today. Log any you did today or earlier this week."}
      </p>
      <ExtraCardio clientId={client.id} today={today} options={cardioOptions} existing={extraLogs} loggedToday={cardio.some((c) => cardioLog(c.id))} />
    </Card>
  );

  const dateLabel = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: client.timezone }).format(new Date());

  return (
    <>
      <PageHeader
        eyebrow={greeting}
        title={inWeek ? `Day ${day} of Week ${week.week_number}` : `Week ${week.week_number}`}
        aside={<p className="pt-1 text-right text-sm text-muted">{dateLabel}</p>}
      />
      <FreshData renderedAt={Date.now()} />
      {pushTile}

      <div className="flex flex-col gap-4">
        {restDay && (
          <Card>
            <p className="font-medium text-ink">{restToday ? "Rest day." : "Nothing planned for today."}</p>
            <p className="mt-1 text-sm text-muted">
              {restToday
                ? "Recover well. Today's training is under Train a session below if you change your mind."
                : mobility.length ? "Rest day: recover well and do your mobility below." : "Rest day: recover well. Log any cardio you did below."}
            </p>
          </Card>
        )}
        {restToday && restOnlyToday && <RestToday clientId={client.id} today={today} resting />}
        {paused}
        {!paused && week.client_note && day === 1 && <Callout title="New this week">{week.client_note}</Callout>}

        {billing}
        {retest}
        <CycleCard st={cycle} tz={client.timezone} payPurpose={payPurpose} />
        <AskTiles clientId={client.id} asks={asks} />
        {askFeedback && <AppFeedbackCard />}

        {gap && <BonusDays gap={gap} />}
        {!inWeek && !gap && (
          <Card>
            <p className="font-medium text-ink">
              {day !== null && day > 7
                ? "This week's plan is done. Your next week will appear here once Chirag publishes it."
                : day !== null && day < 1
                  ? "Your week hasn't started yet."
                  : "Pick a session from your plan for today."}
            </p>
            <Link href="/plan" className="mt-2 inline-block text-sm font-medium text-navy underline underline-offset-2">
              See the full week
            </Link>
          </Card>
        )}


        {mobility.length > 0 && scheduled?.mobility_set && (
          <Card>
            <details className="group">
              <summary className="flex cursor-pointer list-none items-baseline justify-between gap-2 [&::-webkit-details-marker]:hidden">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Mobility · Set {scheduled.mobility_set}</h2>
                <span className="text-sm font-medium text-navy">
                  <span className="group-open:hidden">{mobility.length} exercise{mobility.length === 1 ? "" : "s"} · Show</span>
                  <span className="hidden group-open:inline">Hide</span>
                </span>
              </summary>
              <div className="mt-3">
                <MobilityList items={mobility} />
              </div>
            </details>
            <MobilityDone
              clientId={client.id}
              weekId={week.id}
              timezone={client.timezone}
              setLabel={scheduled.mobility_set}
              initiallyDone={mobilityDone.has(scheduled.mobility_set)}
            />
          </Card>
        )}
        {/* Mobility planned earlier this week and not ticked: it can be ticked off on Plan */}
        {inWeek && week.schedule.some((d) => d.mobility_set && d.day_number < day! && !progress.mobilityDone.has(`${d.day_number}:${d.mobility_set}`)) && (
          <Link href="/plan" className="-mt-1 block px-1 text-sm font-medium text-navy">
            Did mobility on an earlier day? Tick it off on Plan →
          </Link>
        )}

        {session && (
          <Link
            href={`/session/${session.id}`}
            className={`block rounded-2xl border p-4 ${
              todayDone ? "border-line bg-paper opacity-60" : setsLogged ? "border-amber/60 bg-white" : "border-line bg-white active:bg-paper"
            }`}
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Training</p>
            <div className="mt-1 flex items-center justify-between gap-3">
              <div>
                <p className="text-lg font-bold text-ink">{session.label}</p>
                <p className="text-sm text-muted">
                  {session.exercise_prescriptions.length} exercises · {setsLogged ? `${setsLogged} of ${setsTotal} sets logged` : `${setsTotal} sets`}
                  {!todayDone && setsLogged > 0 && <span className="block font-medium text-[#9A5419]">Partly logged</span>}
                </p>
              </div>
              <span
                className={`rounded-xl px-4 py-2 text-sm font-medium ${
                  todayDone ? "bg-done text-white" : setsLogged === 0 ? "bg-navy text-white" : "bg-amber text-white"
                }`}
              >
                {todayDone ? "Completed ✓" : setsLogged === 0 ? "Start" : "Complete logging"}
              </span>
            </div>
          </Link>
        )}

        {cardio.map((c) => (
          <Card key={c.id}>
            <SectionTitle>Cardio</SectionTitle>
            <CardioItem c={c} />
            <CardioLogger clientId={client.id} timezone={client.timezone} prescriptionId={c.id} mode={c.mode} existing={cardioLog(c.id)} />
          </Card>
        ))}

        {extraCardio}

        {inWeek && !restToday && hasPlanToday && !todayDone && client.status === "active" && <RestToday clientId={client.id} today={today} resting={false} />}

        {(feedbackDue || partialSessions.length > 0) && (
          <Card>
            <SectionTitle>To do</SectionTitle>
            <ul className="flex flex-col divide-y divide-line">
              {feedbackDue && (
                <li>
                  <Link href="/feedback" className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                    <span>
                      <span className="font-semibold text-ink">Weekly check-in</span>
                      <span className="block text-xs text-muted">9 quick questions · 2 minutes</span>
                    </span>
                    <span className="rounded-lg bg-navy px-3 py-1.5 text-sm font-medium text-white">Start</span>
                  </Link>
                </li>
              )}
              {partialSessions.map((x) => {
                const p = sessionProgress(x);
                return (
                  <li key={x.id}>
                    <Link href={`/session/${x.id}`} className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                      <span>
                        <span className="font-semibold text-ink">Finish logging {x.label}</span>
                        <span className="block text-xs text-muted">{p.logged} of {p.total} sets logged · or mark it complete</span>
                      </span>
                      <span className="rounded-lg bg-amber px-3 py-1.5 text-sm font-medium text-white">Open</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}

        <NextCall clientId={client.id} timeZone={client.timezone} showBookLink={false} weekId={client.status === "active" ? (week?.id ?? null) : undefined} />

        {/* Before an early-published week starts, its sessions wait for Day 1 */}
        {!session && !gap?.catchUp && sessionsList}

        {checkIn}

        {session && sessionsList}

        {!feedbackDue && (
          <Link href="/feedback" className="text-center text-sm font-medium text-navy">
            {feedbackRes.data ? "Edit this week's check-in answers" : "Fill in this week's check-in early"}
          </Link>
        )}
      </div>

      <WarmCache urls={["/plan", "/feedback", "/stretching", ...week.sessions.map((x) => `/session/${x.id}`)]} />
    </>
  );
}

async function PausedCallout({ clientId }: { clientId: string }) {
  const { data: open } = await createClient().from("pauses").select("by_client, last_day").eq("client_id", clientId).is("ended_on", null).maybeSingle();
  if (open?.by_client && open.last_day)
    return (
      <Callout title="On a break">
        No new weekly plan or weekly payment while you&apos;re away. Restart by <strong>{niceDate(open.last_day)}</strong> or your coaching ends.{" "}
        <Link href="/me#break" className="font-medium text-navy underline">Restart training</Link>
      </Callout>
    );
  return (
    <Callout title="Coaching paused">
      Your coaching is paused, so there&apos;s no new weekly plan or weekly payment for now. You can still log and look back at your weeks.
      Message Chirag in <Link href="/chat" className="font-medium text-navy underline">Chat</Link> when you&apos;re ready to start again.
    </Callout>
  );
}

type Gap = {
  nextWeek: number;
  startsOn: string;
  daysLeft: number;
  // Before an early-published week starts: last week's sessions not yet completed
  catchUp: { id: string; label: string }[] | null;
};

// The days between two weeks, when the next week's start date is known and still ahead.
// day > 7: this week has run its 7 days and the next (not yet live) week starts later.
// day < 1: the newest week is live but starts later; last week's unfinished sessions are offered.
async function gapDays(clientId: string, week: { id: string; week_number: number; start_date: string | null }, day: number, today: string): Promise<Gap | null> {
  const left = (d: string) => Math.round((Date.parse(d) - Date.parse(today)) / 86_400_000);
  if (day < 1 && week.start_date) {
    const supabase = createClient();
    const { data } = await supabase
      .from("sessions")
      .select("id, label, order_index, weeks!inner ( week_number, status, programs!inner ( client_id, is_active ) )")
      .eq("weeks.week_number", week.week_number - 1)
      .eq("weeks.status", "live")
      .eq("weeks.programs.client_id", clientId)
      .eq("weeks.programs.is_active", true)
      .order("order_index");
    const sessions = (data ?? []) as { id: string; label: string }[];
    const { data: done } = sessions.length
      ? await supabase.from("session_completions").select("session_id").eq("client_id", clientId).in("session_id", sessions.map((s) => s.id))
      : { data: [] as { session_id: string }[] };
    const doneIds = new Set((done ?? []).map((d) => d.session_id));
    return { nextWeek: week.week_number, startsOn: week.start_date, daysLeft: left(week.start_date), catchUp: sessions.filter((s) => !doneIds.has(s.id)).map(({ id, label }) => ({ id, label })) };
  }
  if (day > 7) {
    // Clients only see live weeks, so the next week's start date is read server-side
    const admin = createAdminClient();
    if (!admin) return null;
    const { data } = await admin
      .from("weeks")
      .select("week_number, start_date, programs!inner ( client_id, is_active )")
      .eq("programs.client_id", clientId)
      .eq("programs.is_active", true)
      .gt("week_number", week.week_number)
      .not("start_date", "is", null)
      .order("week_number")
      .limit(1)
      .maybeSingle();
    let next = data as { week_number: number; start_date: string } | null;
    if (!next) {
      // No dated draft yet: a start day Chirag moved (migration 0049)
      const { data: m } = await admin.from("week_start_moves").select("week_number, starts_on").eq("client_id", clientId).eq("week_number", week.week_number + 1).maybeSingle();
      if (m) next = { week_number: m.week_number as number, start_date: m.starts_on as string };
    }
    if (!next || next.start_date <= today) return null;
    return { nextWeek: next.week_number, startsOn: next.start_date, daysLeft: left(next.start_date), catchUp: null };
  }
  return null;
}

function BonusDays({ gap }: { gap: Gap }) {
  const when = gap.daysLeft === 1 ? "tomorrow" : `in ${gap.daysLeft} days`;
  return (
    <Card>
      <p className="text-xs font-semibold uppercase tracking-wider text-muted">Bonus days</p>
      <p className="mt-1 font-medium text-ink">
        Week {gap.nextWeek} starts {niceDate(gap.startsOn)} ({when}).
      </p>
      <p className="mt-1 text-sm text-muted">
        Until then: finish any session you didn&apos;t get to, do your{" "}
        <Link href="/stretching" className="font-medium text-navy underline underline-offset-2">mobility</Link>, and log cardio as usual. All done? Take it easy with
        rest or an easy walk, and come in fresh for the new week.
      </p>
      {gap.catchUp && gap.catchUp.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {gap.catchUp.map((s) => (
            <li key={s.id}>
              <Link href={`/session/${s.id}`} className="flex items-center justify-between gap-3 py-2.5">
                <span className="font-semibold text-ink">{s.label}</span>
                <span className="text-sm font-medium text-navy">Catch up</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
