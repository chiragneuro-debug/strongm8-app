import Link from "next/link";
import FreshData from "@/components/fresh-data";
import { firstName, requireClient } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dayOfWeek, getCurrentWeek, getWeekProgress, sessionDone, sessionPartial, todayIn } from "@/lib/program";
import { Callout, Card, PageHeader, SectionTitle } from "@/components/ui";
import { CardioItem, MobilityList } from "@/components/program-blocks";
import { CardioLogger, DailyCheckIn, ExtraCardio, MobilityDone, type CardioLog, type ExtraCardioLog, type Targets } from "@/components/loggers";
import WarmCache from "@/components/warm-cache";
import PushSetup from "@/components/push-setup";
import NextCall from "@/components/next-call";
import { BillingBanner } from "@/components/billing/client-billing";

export default async function TodayPage() {
  const { client } = await requireClient();
  const supabase = createClient();
  const today = todayIn(client.timezone);
  const greeting = `Hey ${firstName(client.name)}`;

  const [week, weightRes, nutritionRes, targetsRes] = await Promise.all([
    getCurrentWeek(client.id),
    supabase.from("weight_logs").select("weight").eq("client_id", client.id).eq("log_date", today).maybeSingle(),
    supabase
      .from("nutrition_logs")
      .select("calories, protein, carbs, fat, fiber")
      .eq("client_id", client.id)
      .eq("log_date", today)
      .maybeSingle(),
    supabase
      .from("nutrition_targets")
      .select("goal, calories_min, calories_max, protein_g, fat_min, fat_max, fiber_g, carbs_g")
      .eq("client_id", client.id)
      .lte("effective_from", today)
      .order("effective_from", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const s = (x: unknown) => (x == null ? "" : String(x));
  const checkIn = (
    <Card>
      <SectionTitle aside={targetsRes.data?.goal ? <span className="text-xs text-muted">Goal: {targetsRes.data.goal}</span> : undefined}>
        Today&apos;s check-in
      </SectionTitle>
      <DailyCheckIn
        clientId={client.id}
        timezone={client.timezone}
        unit={client.weight_unit}
        targets={targetsRes.data as Targets}
        initial={{
          weight: s(weightRes.data?.weight),
          calories: s(nutritionRes.data?.calories),
          protein: s(nutritionRes.data?.protein),
          carbs: s(nutritionRes.data?.carbs),
          fat: s(nutritionRes.data?.fat),
          fiber: s(nutritionRes.data?.fiber),
        }}
      />
    </Card>
  );

  if (!week) {
    return (
      <>
        <PageHeader eyebrow={greeting} title="Today" />
        <PushSetup compact />
        <div className="flex flex-col gap-4">
          <BillingBanner clientId={client.id} today={today} />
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
  const scheduled = inWeek ? week.schedule.find((d) => d.day_number === day) : undefined;
  const session = scheduled?.session_id ? week.sessions.find((x) => x.id === scheduled.session_id) : undefined;
  const mobility = scheduled?.mobility_set ? week.mobility.filter((m) => m.set_label === scheduled.mobility_set) : [];
  const cardio = inWeek ? week.cardio.filter((c) => c.day_number === day) : [];
  const restDay = scheduled && !session && cardio.length === 0;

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
      .select("id, cardio_prescription_id, mode, duration_minutes, distance_km, avg_heart_rate, notes, created_at")
      .eq("client_id", client.id)
      .eq("log_date", today)
      .order("created_at"),
  ]);
  // Cardio logged today that isn't today's planned cardio
  const todayCardioIds = new Set(cardio.map((c) => c.id));
  const extraLogs = ((extraRes.data ?? []) as ExtraCardioLog[]).filter((l) => !l.cardio_prescription_id || !todayCardioIds.has(l.cardio_prescription_id));
  const cardioOptions = week.cardio
    .filter((c) => !todayCardioIds.has(c.id))
    .map((c) => ({ id: c.id, label: `${c.day_number ? `Day ${c.day_number} · ` : ""}${c.mode}${c.duration ? ` (${c.duration})` : ""}` }));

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
    <ExtraCardio clientId={client.id} timezone={client.timezone} options={cardioOptions} existing={extraLogs} primary={cardio.length === 0} />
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
      <PushSetup compact />

      <div className="flex flex-col gap-4">
        {week.client_note && day === 1 && <Callout title="New this week">{week.client_note}</Callout>}

        <BillingBanner clientId={client.id} today={today} />

        <NextCall clientId={client.id} timeZone={client.timezone} showBookLink={false} />

        {feedbackDue && (
          <Link href="/feedback" className="block rounded-2xl bg-navy px-4 py-3 text-white">
            <p className="font-semibold">Weekly check-in due</p>
            <p className="text-sm text-white/80">9 quick questions about your week. Takes 2 minutes.</p>
          </Link>
        )}

        {partialSessions.length > 0 && (
          <div className="rounded-2xl border border-amber/60 bg-amber-tint p-4">
            <p className="font-semibold text-ink">{partialSessions.length === 1 ? "A session is only partly logged" : `${partialSessions.length} sessions are only partly logged`}</p>
            <p className="mt-0.5 text-sm text-ink/80">What you logged is saved. Log the remaining sets, or mark {partialSessions.length === 1 ? "it" : "them"} complete if you skipped some on purpose.</p>
            <ul className="mt-3 flex flex-col gap-2">
              {partialSessions.map((x) => {
                const p = sessionProgress(x);
                return (
                  <li key={x.id}>
                    <Link href={`/session/${x.id}`} className="flex items-center justify-between gap-3 rounded-xl bg-white px-3 py-2.5">
                      <span>
                        <span className="font-semibold text-ink">{x.label}</span>
                        <span className="block text-xs text-muted">{p.logged} of {p.total} sets logged</span>
                      </span>
                      <span className="rounded-lg bg-amber px-3 py-1.5 text-sm font-medium text-white">Complete logging</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {!inWeek && (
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

        {!session && sessionsList}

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

        {cardio.map((c, i) => (
          <Card key={c.id}>
            <SectionTitle>Cardio</SectionTitle>
            <CardioItem c={c} />
            <CardioLogger clientId={client.id} timezone={client.timezone} prescriptionId={c.id} mode={c.mode} existing={cardioLog(c.id)} />
            {i === cardio.length - 1 && (
              <div className="mt-3 border-t border-line pt-3">
                <p className="mb-2 text-xs text-muted">Did a different session, or something extra?</p>
                {extraCardio}
              </div>
            )}
          </Card>
        ))}

        {cardio.length === 0 && (
          <Card>
            <SectionTitle>Cardio</SectionTitle>
            {extraLogs.length === 0 && <p className="mb-3 text-sm text-muted">No cardio planned today. Did some anyway? Log it here.</p>}
            {extraCardio}
          </Card>
        )}

        {mobility.length > 0 && scheduled?.mobility_set && (
          <Card>
            <SectionTitle>Mobility · Set {scheduled.mobility_set}</SectionTitle>
            <MobilityList items={mobility} />
            <MobilityDone
              clientId={client.id}
              weekId={week.id}
              timezone={client.timezone}
              setLabel={scheduled.mobility_set}
              initiallyDone={mobilityDone.has(scheduled.mobility_set)}
            />
          </Card>
        )}

        {restDay && (
          <Card>
            <p className="font-medium text-ink">No session or cardio today.</p>
            <p className="mt-1 text-sm text-muted">Recover well, and do your mobility if it&apos;s on the plan.</p>
          </Card>
        )}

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
