import Link from "next/link";
import { STATUS_LABEL, isOnboarding } from "@/lib/status";
import OnboardingTab from "@/components/coach/onboarding-tab";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getClientLoggedSets, getCoachClient, getFullWeek, getProgram, getProgramExercises, getTargets, getWeekLogs } from "@/lib/coach";
import { Card, PageHeader, Pill } from "@/components/ui";
import WeekReview from "@/components/coach/week-review";
import Analysis from "@/components/coach/analysis";
import ProgramActions from "@/components/coach/program-actions";
import { daysPerWeek } from "@/lib/registration";
import WeeksList from "@/components/coach/weeks-list";
import MediaTab from "@/components/coach/media-tab";
import { CoachProgressTab, CoachProfileTab } from "@/components/coach/progress-tabs";
import PhaseReview from "@/components/coach/phase-review";
import { clockDay, phaseClock } from "@/lib/phase-clock";
import { loadPlanPhase, weekOfPhase } from "@/lib/plan-week";
import { missingText, retestRound, retestState } from "@/lib/retest";
import { clientRetestAssessments } from "@/lib/retest-data";
import CallPrepCard from "@/components/coach/call-prep";
import WeekPicker from "@/components/progress/week-picker";
import { niceDate, relDay } from "@/lib/dates";
import { ClientDetailsForm, CoachNotes, HealthRegister, TargetsForm, type Note, type Restriction } from "@/components/coach/client-forms";
import { fillBlankWeights } from "@/lib/blank-weight";
import { countedSets, machines } from "@/lib/logged-weight";
import type { PWeight } from "@/lib/progress-calc";
import CallNotesCard, { type CallNote } from "@/components/coach/call-notes";
import { termsCurrent } from "@/lib/terms";
import { isMinor } from "@/lib/guardian";
import GuardianCard, { type Consent } from "@/components/coach/guardian-card";
import PauseControl from "@/components/coach/pause-control";
import EndCoachingControl from "@/components/coach/end-coaching-control";
import BreakInfo from "@/components/coach/break-info";
import { mainSubscription, SUB_COLS, type SubRow } from "@/lib/billing";

// Four tabs, each with a few views (Onboarding first while they're joining)
const TABS = [
  ["onboarding", "Onboarding"],
  ["week", "This week"],
  ["program", "Program"],
  ["progress", "Progress"],
  ["profile", "Profile"],
] as const;
const VIEWS: Record<string, [string, string][]> = {
  progress: [["notes", "Weekly notes"], ["analysis", "Analysis"], ["media", "Videos & photos"]],
  profile: [["overview", "Overview"], ["review", "Phase review"], ["notes", "Health & notes"], ["details", "Details"], ["onboarding", "Onboarding"]],
};
// Older links (notifications already sent) still land in the right place
const OLD: Record<string, [string, string]> = {
  athlete: ["profile", "overview"], analysis: ["progress", "analysis"], media: ["progress", "media"],
};

const STATUS = STATUS_LABEL;

export default async function CoachClientPage({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string; week?: string; view?: string; zoom?: string } }) {
  const sb = createClient();
  // Client, program and the rest at once, not one after another
  const [client, { program, weeks }, { data: retest }, { data: consents }, { data: subs }] = await Promise.all([
    getCoachClient(params.id),
    getProgram(params.id),
    clientRetestAssessments(sb, params.id).then((data) => ({ data })),
    sb.from("guardian_consents").select("guardian_name, guardian_email, relationship, method, note, version, consented_at").eq("client_id", params.id).order("consented_at", { ascending: false }).limit(5),
    sb.from("subscriptions").select(SUB_COLS).eq("client_id", params.id),
  ]);
  if (!client) notFound();
  const joining = isOnboarding(client.status);
  // Old "Notes & details" tab: profile with the notes view
  const old = searchParams.tab === "profile" && !searchParams.view ? ["profile", "notes"] : OLD[searchParams.tab ?? ""];
  const asked = old?.[0] ?? searchParams.tab;
  const tab = TABS.some(([k]) => k === asked) && (asked !== "onboarding" || joining) ? asked! : joining ? "onboarding" : "week";
  const views = (VIEWS[tab] ?? []).filter(([k]) => k !== "onboarding" || !joining);
  const view = views.find(([k]) => k === (old?.[1] ?? searchParams.view))?.[0] ?? views[0]?.[0];
  const minor = isMinor(client.date_of_birth);
  // Pays by UPI by hand: an old Razorpay subscription (often halted) doesn't count
  const mainSub = client.billing_mode === "manual" ? null : mainSubscription((subs ?? []) as SubRow[]);
  const liveWeeks = weeks.filter((w) => w.status === "live");
  const drafts = weeks.filter((w) => w.status !== "live");
  const today = new Date().toISOString().slice(0, 10);
  const overdue = !!client.paid_till && client.paid_till < today;
  // Fitness retest: Week 4 of every third phase (lib/retest.ts). Flagged from its week until results are in.
  const clockToday = clockDay(client.timezone);
  const retestOn = retestRound(phaseClock(weeks, clockToday), retest ?? [], clockToday);
  const retestAt = retestOn && client.status === "active" ? retestState(retestOn, clockToday) : null;
  const retestFlag = retestAt === "overdue" || retestAt === "this_week";

  return (
    <>
      <Link href="/coach/clients" className="text-sm font-medium text-navy">← Clients</Link>
      <header className="mb-3 mt-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-ink">{client.name}</h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            <Pill tone={client.status === "active" ? "navy" : joining ? "amber" : "muted"}>{STATUS[client.status] ?? client.status}</Pill>
            {client.app_access === false ? <span className="text-muted">not on the app</span> : !client.auth_user_id ? <span className="text-[#9A5419]">not signed in yet</span> : !termsCurrent(client.terms_version) ? <span className="text-[#9A5419]">hasn&apos;t accepted the terms yet</span> : <span className="text-muted" title={`Terms version ${client.terms_version}`}>terms accepted {client.terms_accepted_at ? niceDate(client.terms_accepted_at.slice(0, 10)) : ""}</span>}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Link href={`/coach/clients/${client.id}/assessment`} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${["pre_assessment", "in_assessment", "post_assessment"].includes(client.status) ? "bg-navy text-white" : "bg-navy-tint text-navy"}`}>Assessment</Link>
          <Link href={`/coach/ai?client=${client.id}`} className="rounded-lg bg-navy-tint px-3 py-1.5 text-sm font-medium text-navy">Ask AI</Link>
          {client.app_access !== false && <a href={`/view-as/${client.id}`} className="rounded-lg bg-navy-tint px-3 py-1.5 text-sm font-medium text-navy">View as</a>}
          <Link href={`/coach/inbox/${client.id}`} className="rounded-lg border-2 border-navy px-3 py-1.5 text-sm font-medium text-navy">Chat</Link>
        </div>
      </header>
      <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        {!joining && <span>Week <b className="text-ink">{client.current_week ?? "–"}</b></span>}
        {client.phase && <span><b className="font-medium text-ink">{client.phase}</b></span>}
        {client.nutrition_phase && <span>{client.nutrition_phase}</span>}
        {client.paid_till && <span className={overdue ? "font-semibold text-[#9A5419]" : ""}>Paid till {niceDate(client.paid_till, { weekday: false })}</span>}
        {mainSub?.status === "paused" && <span className="font-medium text-ink">Subscription paused</span>}
        <PauseControl compact clientId={client.id} name={client.name} status={client.status} sub={mainSub ? { status: mainSub.status, method: mainSub.payment_method } : null} />
        <EndCoachingControl clientId={client.id} name={client.name} status={client.status} sub={mainSub ? { status: mainSub.status } : null} />
      </div>
      <BreakInfo clientId={client.id} name={client.name} status={client.status} />
      {(drafts.length > 0 || minor || retestFlag) && (
        <div className="mb-4 flex flex-col gap-2">
          {drafts.length > 0 && (
            <Link href={`/coach/clients/${client.id}/weeks/${drafts[drafts.length - 1].id}`} className="flex items-center justify-between rounded-xl bg-amber-tint px-4 py-2.5 text-sm">
              <span className="text-ink">
                <b>Draft Week {drafts[drafts.length - 1].week_number}</b> waiting
                {drafts[drafts.length - 1].start_date ? ` · starts ${relDay(drafts[drafts.length - 1].start_date)}` : ""}
              </span>
              <span className="font-semibold text-navy">Review ›</span>
            </Link>
          )}
          {minor && <GuardianCard clientId={client.id} current={termsCurrent(client.guardian_consent_version)} consents={(consents ?? []) as Consent[]} />}
          {retestFlag && (
            <p className="rounded-xl bg-paper px-4 py-2 text-sm text-muted">
              {retestAt === "overdue"
                ? `Fitness retest overdue: it was due by ${niceDate(retestOn!.by, { weekday: false })}. Ask on your next call.`
                : `Fitness retest this week: results due by ${niceDate(retestOn!.by, { weekday: false })}.`}
              {retestOn!.started && retestOn!.missing?.length ? ` Part sent; still to do: ${missingText(retestOn!.missing)}.` : ""}
            </p>
          )}
        </div>
      )}

      <CallPrepCard clientId={client.id} />

      <nav className="mb-4 flex gap-1 overflow-x-auto border-b border-line no-scrollbar">
        {TABS.filter(([k]) => k !== "onboarding" || joining).map(([k, label]) => (
          <Link
            key={k}
            href={`/coach/clients/${client.id}?tab=${k}`}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${tab === k ? "border-navy text-navy" : "border-transparent text-muted hover:text-ink"}`}
          >
            {label}
          </Link>
        ))}
      </nav>

      {views.length > 1 && (
        <div className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 no-scrollbar">
          {views.map(([k, label]) => (
            <Link
              key={k}
              href={`/coach/clients/${client.id}?tab=${tab}&view=${k}`}
              className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${view === k ? "bg-navy-tint font-semibold text-navy" : "text-muted"}`}
            >
              {label}
            </Link>
          ))}
        </div>
      )}

      {tab === "onboarding" && <OnboardingTab clientId={client.id} status={client.status} level={client.training_status} />}
      {tab === "week" && <WeekTab clientId={client.id} liveWeeks={liveWeeks} selected={searchParams.week} />}
      {tab === "program" && (
        <ProgramTab clientId={client.id} program={program} weeks={weeks} level={client.training_status} paidTill={client.paid_till} />
      )}
      {tab === "progress" && view === "notes" && <CoachProgressTab clientId={client.id} week={searchParams.week} />}
      {tab === "progress" && view === "analysis" && <AnalysisTab clientId={client.id} weeks={weeks} />}
      {tab === "progress" && view === "media" && <MediaTab clientId={client.id} />}
      {tab === "profile" && view === "overview" && <CoachProfileTab clientId={client.id} zoom={searchParams.zoom} />}
      {tab === "profile" && view === "review" && <PhaseReview clientId={client.id} />}
      {tab === "profile" && view === "notes" && <ProfileTab client={client} part="notes" />}
      {tab === "profile" && view === "details" && <ProfileTab client={client} part="details" />}
      {tab === "profile" && view === "onboarding" && <OnboardingTab clientId={client.id} status={client.status} level={client.training_status} />}
    </>
  );
}

async function WeekTab({ clientId, liveWeeks, selected }: { clientId: string; liveWeeks: { id: string; week_number: number }[]; selected?: string }) {
  if (!liveWeeks.length) return <Card className="text-sm text-muted">No live weeks yet. Build and approve one in the Program tab.</Card>;
  const current = liveWeeks.find((w) => w.id === selected) ?? liveWeeks[liveWeeks.length - 1];
  const week = await getFullWeek(current.id);
  if (!week) return null;
  const [logs, targets] = await Promise.all([getWeekLogs(clientId, week), getTargets(clientId)]);
  return (
    <>
      <WeekPicker
        weeks={liveWeeks.map((w) => w.week_number)}
        selected={current.week_number}
        href={(n) => `/coach/clients/${clientId}?tab=week&week=${liveWeeks.find((w) => w.week_number === n)?.id ?? ""}`}
      />
      <p className="-mt-2 mb-3 text-sm text-muted">
        Week {week.week_number} · {week.start_date ? `${niceDate(week.start_date)} to ${niceDate(new Date(Date.parse(week.start_date + "T12:00:00Z") + 6 * 86400000).toISOString().slice(0, 10))}` : "no start date"}
        {week.phase_label ? ` · ${week.phase_label}` : ""}
      </p>
      <WeekReview clientId={clientId} week={week} logs={logs} targets={targets} />
    </>
  );
}

async function ProgramTab({
  clientId,
  program,
  weeks,
  level,
  paidTill,
}: {
  clientId: string;
  paidTill: string | null;
  program: { id: string; current_phase: string | null; days_per_week: number | null } | null;
  weeks: { id: string; week_number: number; status: string; phase_label: string | null; start_date: string | null; template_week: number | null }[];
  level: string | null;
}) {
  const supabase = createClient();
  const latest = weeks[weeks.length - 1];
  const [{ data: templates }, { data: onb }, planNext, planNow] = await Promise.all([
    supabase.from("templates").select("id, name, level, phase, days_per_week").order("level").order("phase"),
    supabase.from("onboarding").select("registration").eq("client_id", clientId).maybeSingle(),
    // The saved phase plan, if it covers the week the next draft is for, or ended with the latest week
    latest ? loadPlanPhase(supabase, clientId, latest.week_number + 1) : null,
    latest ? loadPlanPhase(supabase, clientId, latest.week_number) : null,
  ]);
  // A brand-new client: their days from About you pick the template's days a week
  const suggestedDays = weeks.length ? null : daysPerWeek((onb?.registration as Record<string, string> | null)?.days);
  const nextPlan = !latest
    ? null
    : planNext
      ? { phaseType: planNext.phaseType, week: weekOfPhase(planNext, latest.week_number + 1), ended: false }
      : planNow
        ? { phaseType: planNow.phaseType, week: 0, ended: true }
        : null;
  // Unpaid for 2+ weeks (with a subscription on file): the automatic draft is on hold
  const { count: subs } = await supabase.from("subscriptions").select("id", { count: "exact", head: true }).eq("client_id", clientId);
  const twoWeeksAgo = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  const unpaidSince = (subs ?? 0) > 0 && paidTill && paidTill <= twoWeeksAgo ? paidTill : null;
  return (
    <div className="flex flex-col gap-4">
      <WeeksList clientId={clientId} weeks={weeks} hasProgram={!!program} />
      <ProgramActions
        clientId={clientId}
        latestWeek={latest ? { id: latest.id, week_number: latest.week_number, template_week: latest.template_week } : null}
        templates={templates ?? []}
        suggestedLevel={level?.toLowerCase() ?? null}
        suggestedDays={suggestedDays}
        unpaidSince={unpaidSince}
        plan={nextPlan}
      />
    </div>
  );
}

async function AnalysisTab({ clientId, weeks }: { clientId: string; weeks: { id: string; week_number: number; status: string }[] }) {
  const [sessions, sets] = await Promise.all([getProgramExercises(weeks.map((w) => w.id)), getClientLoggedSets(clientId)]);
  if (!weeks.length) return <Card className="text-sm text-muted">No program weeks yet.</Card>;
  // A blank weight with reps logged = the prescribed weight
  const prescribed = new Map(sessions.flatMap((s) => s.exercise_prescriptions.map((e) => [e.id, (e as { prescribed_weight?: string | null }).prescribed_weight ?? null] as const)));
  const sb = createClient();
  const [{ data: c }, { data: weighIns }] = await Promise.all([
    sb.from("clients").select("weight_unit").eq("id", clientId).maybeSingle(),
    sb.from("weight_logs").select("log_date, weight, unit").eq("client_id", clientId).order("log_date", { ascending: false }).limit(1000),
  ]);
  // Then each set as it counts, as on the profile: a logged pair halved, body weight on weighted pull-ups,
  // and each exercise's machine, so a week is only compared with one on the same machine (lib/logged-weight.ts)
  const live = weeks.filter((w) => w.status === "live").map((w) => ({ week_number: w.week_number, sessions: sessions.filter((s) => s.week_id === w.id) }));
  const counted = countedSets(fillBlankWeights(sets, prescribed, (c?.weight_unit as "kg" | "lb") ?? "kg"), live, (weighIns ?? []) as PWeight[]);
  const mach = machines({ weeks: live, sets: counted });
  return <Analysis weeks={weeks} sessions={sessions} sets={counted} machineOf={Object.fromEntries(mach.at)} />;
}

async function ProfileTab({ client, part }: { client: NonNullable<Awaited<ReturnType<typeof getCoachClient>>>; part: "notes" | "details" }) {
  const supabase = createClient();
  const [{ data: restrictions }, { data: notes }, targets, { data: recentW }, { data: firstW }, { data: onb }] = await Promise.all([
    supabase.from("health_restrictions").select("id, condition, status, programming_notes, last_confirmed, client_label, client_explanation, show_to_client").eq("client_id", client.id).order("created_at"),
    supabase.from("coach_notes").select("id, kind, body, note_date, source, resolved_at").eq("client_id", client.id).order("note_date", { ascending: false }).order("created_at", { ascending: false }).limit(200),
    getTargets(client.id),
    supabase.from("weight_logs").select("log_date, weight, unit").eq("client_id", client.id).order("log_date", { ascending: false }).limit(7),
    supabase.from("weight_logs").select("log_date, weight, unit").eq("client_id", client.id).order("log_date").limit(1).maybeSingle(),
    // Phone from their registration form, if it wasn't saved on the client
    client.phone ? Promise.resolve({ data: null }) : supabase.from("onboarding").select("registration").eq("client_id", client.id).maybeSingle(),
  ]);
  const regPhone = ((onb?.registration ?? null) as Record<string, string> | null)?.phone?.trim() || null;
  // Weights in the client's unit, for the target weight field
  const inUnit = (w: { weight: number; unit: string }) => Math.round((w.unit === client.weight_unit ? Number(w.weight) : w.unit === "kg" ? Number(w.weight) * 2.20462 : Number(w.weight) / 2.20462) * 10) / 10;
  const latest = recentW?.[0];
  const week = (recentW ?? []).filter((w) => latest && Date.parse(latest.log_date) - Date.parse(w.log_date) < 7 * 86400000);
  const weights = {
    latest: latest ? { weight: inUnit(latest), date: latest.log_date } : null,
    weekAvg: week.length > 1 ? Math.round((week.reduce((a, w) => a + inUnit(w), 0) / week.length) * 10) / 10 : null,
    start: firstW ? inUnit(firstW) : null,
  };
  if (part === "notes") {
    const [{ data: calls }, { data: recent }, challengeCheck] = await Promise.all([
      supabase.from("call_notes").select("id, call_title, call_at, body").eq("client_id", client.id).order("call_at", { ascending: false }).limit(10),
      // A call that ended in the last 6 hours
      supabase.from("bookings").select("starts_at").eq("client_id", client.id).eq("status", "booked")
        .lt("ends_at", new Date().toISOString()).gt("ends_at", new Date(Date.now() - 6 * 3600000).toISOString()).order("starts_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("challenges").select("id").eq("client_id", client.id).limit(1),
    ]);
    // ...whose notes aren't in yet: look for them on opening the page
    const waiting = recent && !(calls ?? []).some((n) => Date.parse(n.call_at as string) >= Date.parse(recent.starts_at as string) - 30 * 60000);
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <HealthRegister clientId={client.id} items={(restrictions ?? []) as Restriction[]} />
          <CallNotesCard notes={(calls ?? []) as CallNote[]} checkFor={waiting ? client.id : null} />
        </div>
        <CoachNotes clientId={client.id} notes={(notes ?? []) as Note[]} challenges={!challengeCheck.error} />
      </div>
    );
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="flex flex-col gap-4">
        <TargetsForm clientId={client.id} current={targets} />
        <ClientDetailsForm
          client={{
            id: client.id, name: client.name, email: client.email, phone: client.phone ?? regPhone, app_access: client.app_access, status: client.status, phase: client.phase,
            training_status: client.training_status, nutrition_phase: client.nutrition_phase, paid_till: client.paid_till,
            currency: client.currency, timezone: client.timezone, weight_unit: client.weight_unit,
            date_of_birth: client.date_of_birth, sex: client.sex, target_weight: client.target_weight, main_goal: client.main_goal,
          }}
          weights={weights}
          phoneSaved={!!client.phone || !regPhone}
        />
      </div>
    </div>
  );
}
