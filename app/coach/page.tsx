import Link from "next/link";
import type { ReactNode } from "react";
import { createClient } from "@/lib/supabase/server";
import { unreadMessages } from "@/lib/inbox";
import { isOnboarding } from "@/lib/status";
import { needsAPush } from "@/lib/flags";
import { planStatus } from "@/lib/plan-status";
import { dayLabel, niceDate, niceTime, relDay } from "@/lib/dates";
import { Pill } from "@/components/ui";
import WorkProgress, { type WorkPart } from "@/components/coach/work-progress";
import { CAPACITY } from "@/lib/capacity";
import { addDays, daysBetween, deadlineFor, fmtDay } from "@/lib/onboarding-deadline";
import PushRow, { type NudgeInfo } from "@/components/coach/push-row";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasPush, settingsFor } from "@/lib/notify";
import { waNumber } from "@/lib/wa";
import ActionItems, { type ActionItem } from "@/components/coach/action-items";
import ScheduleTasks, { type ScheduleTask } from "@/components/coach/schedule-tasks";
import { allPhases, phaseSpan, type PhaseStatus } from "@/lib/phase-reviews";

export const dynamic = "force-dynamic";

const IST = "Asia/Kolkata";
const istDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(new Date(iso));

// One line in a Today section: who, what, and a tap target
function Item({ href, name, text, right, tone }: { href: string; name: string; text: ReactNode; right?: ReactNode; tone?: "amber" }) {
  return (
    <li>
      <Link href={href} className="flex items-center justify-between gap-3 px-4 py-3 active:bg-paper">
        <div className="min-w-0">
          <p className="font-semibold text-ink">{name}</p>
          <p className={`text-sm ${tone === "amber" ? "text-[#9A5419]" : "text-muted"}`}>{text}</p>
        </div>
        <span className="flex shrink-0 items-center gap-2 text-sm text-muted">
          {right}
          <span aria-hidden>›</span>
        </span>
      </Link>
    </li>
  );
}

function Section({ title, count, children, more }: { title: string; count?: number; children: ReactNode; more?: { href: string; label: string } }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-white">
      <div className="flex items-baseline justify-between gap-2 px-4 pb-1 pt-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
          {title}
          {count ? <span className="ml-1.5 rounded-full bg-amber px-1.5 text-[11px] font-bold text-white">{count}</span> : null}
        </h2>
        {more && <Link href={more.href} className="text-xs font-medium text-navy">{more.label}</Link>}
      </div>
      <ul className="divide-y divide-line">{children}</ul>
    </section>
  );
}

/** Today: only what needs Chirag now. Everything else lives one tap away. */
export default async function TodayPage() {
  const sb = createClient();
  const today = istDay(new Date().toISOString());
  const nowIso = new Date().toISOString();
  // Fetch calls up to 3 hours past their booked end (feeds the progress count)
  const sinceIso = new Date(Date.now() - 3 * 3600000).toISOString();

  const [plans, push, { data: notes }, { data: bookings }, { data: joining }, { data: leads }, { data: threads }, { count: videos }, { data: counts }, actionsRes, handledRes, scheduleRes, phases] = await Promise.all([
    planStatus(today),
    needsAPush(today),
    sb
      .from("ai_drafts")
      .select("id, kind, client_id, created_at, clients ( name ), weeks ( week_number )")
      .eq("status", "proposed")
      .in("kind", ["weekly_summary", "profile"])
      .order("created_at")
      .limit(30),
    sb
      .from("bookings")
      .select("id, client_id, call_type, starts_at, ends_at, meet_link, clients ( name )")
      .eq("status", "booked")
      .gt("ends_at", sinceIso)
      .order("starts_at")
      .limit(20),
    sb
      .from("clients")
      .select("id, name, status, timezone, onboarding ( pathway, suggested_level, level_confirmed_at, labs_required, parq_flagged, parq_cleared_at, plan_ready_at, registration_at, onboarding_call_done_at, assessment_call_done_at, assessment_deadline, assessments_done_at, tests_at, labs_at, food_log_at, workout_logs_at )")
      .in("status", ["onboarded", "pre_assessment", "in_assessment", "post_assessment"])
      .order("name"),
    sb.from("waitlist_leads").select("id, name, created_at").eq("status", "new").order("created_at").limit(50),
    sb.from("coach_threads").select("client_id, name, last_body, last_has_media, last_at, unread").gt("unread", 0).order("last_at", { ascending: false }),
    sb.from("media_uploads").select("id", { count: "exact", head: true }).eq("kind", "form_video").is("reviewed_at", null),
    sb.from("clients").select("status"),
    // From call notes (lib/call-actions.ts) and chats (lib/chat-actions.ts); fails quietly until migrations 0039 / 0047 are run
    sb
      .from("coach_action_items")
      .select("id, client_id, text, why, status, source, created_at, ai_chat_id, ask_kind, ask_text, answered_at, answer, clients ( name ), call_notes ( call_at )")
      .neq("status", "done")
      .order("created_at")
      .limit(100),
    // Needs-a-push rows marked handled; fails quietly until migration 0041 is run
    sb.from("flag_handled").select("client_id, handled_at, signal_count"),
    // Moving plan start days (schedule tasks, with drafted messages); fails quietly until migration 0048 is run
    sb
      .from("coach_action_items")
      .select("id, client_id, text, why, message, due_on, clients ( name )")
      .eq("source", "schedule")
      .neq("status", "done")
      .order("due_on")
      .order("created_at")
      .limit(100),
    // Phases whose last week has closed with the review still to do (lib/phase-clock.ts)
    allPhases(sb).catch(() => [] as PhaseStatus[]),
  ]);
  type AI = { id: string; client_id: string; text: string; why: string | null; status: "open" | "with_ai"; source: "call" | "chat"; created_at: string; ai_chat_id: string | null; ask_kind: "reply" | "upload" | null; ask_text: string | null; answered_at: string | null; answer: string | null; clients: { name: string } | null; call_notes: { call_at: string } | null };
  const actionItems: ActionItem[] = ((actionsRes.error ? [] : actionsRes.data ?? []) as unknown as AI[]).filter((a) => (a.source as string) !== "schedule").map((a) => ({
    id: a.id,
    clientId: a.client_id,
    name: a.clients?.name ?? "",
    text: a.text,
    why: a.why,
    callDay: a.call_notes ? relDay(istDay(a.call_notes.call_at), today) : a.source === "chat" ? relDay(istDay(a.created_at), today) : null,
    source: a.source ?? "call",
    status: a.status,
    chatId: a.ai_chat_id,
    askKind: a.ask_kind ?? null,
    askText: a.ask_text ?? null,
    answered: a.answered_at ? (a.answer ?? "Answered") : null,
  }));

  type ST = { id: string; client_id: string; text: string; why: string | null; message: string | null; due_on: string | null; clients: { name: string } | null };
  const scheduleTasks: ScheduleTask[] = ((scheduleRes.error ? [] : scheduleRes.data ?? []) as unknown as ST[]).map((t) => ({
    id: t.id,
    clientId: t.client_id,
    name: t.clients?.name ?? "",
    text: t.text,
    why: t.why,
    due: t.due_on ? dayLabel(t.due_on, today) : null,
    overdue: !!t.due_on && t.due_on < today,
    message: t.message,
  }));

  // Calls: today's, or the next one if today is free
  type B = { id: string; client_id: string; call_type: string; starts_at: string; ends_at: string; meet_link: string | null; clients: { name: string } | null };
  const calls = (bookings ?? []) as unknown as B[];
  const todays = calls.filter((b) => istDay(b.starts_at) === today);
  // Finished calls drop off Today (their prep stays on the client page for 3 hours)
  const upcoming = todays.filter((b) => b.ends_at > nowIso);
  const next = upcoming.length ? null : calls.find((b) => b.ends_at > nowIso) ?? null;
  const CALL: Record<string, string> = { weekly_follow_up: "Weekly follow-up", onboarding: "Onboarding call", assessment: "Assessment call", start: "Start call", hello: "Hello call" };

  // Plans: drafts to approve (soonest plan day first), then weeks nobody has
  // built. Only what needs doing now (Chirag, 7 Dec): overdue, due today, or
  // due later when the client has already marked their week finished.
  // Drafts already AI-reviewed and due tomorrow show too, so they can be
  // approved a day early (Chirag, 7 Dec).
  const actionable = (p: (typeof plans)[number]) => (p.due !== null && p.due <= today) || !!p.live?.completedAt;
  const tomorrow = addDays(today, 1);
  const toApprove = plans.filter((p) => p.state === "draft" && (actionable(p) || (p.due === tomorrow && !!p.draft?.aiReviewed))).sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9"));
  const toBuild = plans.filter((p) => p.state === "build" && actionable(p));

  type N = { id: string; kind: string; client_id: string; clients: { name: string } | null; weeks: { week_number: number } | null };
  // Phase reviews due: the phase's last week has closed and the next phase's targets aren't saved.
  // Their AI drafts show here, not under "Notes to send".
  const phaseDue = phases.filter((p) => p.due).sort((a, b) => a.due!.closedOn.localeCompare(b.due!.closedOn));
  const phaseDueIds = new Set(phaseDue.map((p) => p.clientId));
  const allNotes = (notes ?? []) as unknown as N[];
  const reviewDrafted = new Set(allNotes.filter((d) => d.kind === "profile").map((d) => d.client_id));
  const noteList = allNotes.filter((d) => !(d.kind === "profile" && phaseDueIds.has(d.client_id)));

  // Onboarding: the steps waiting on Chirag
  type J = { id: string; name: string; status: string; timezone: string; onboarding: Record<string, unknown> | Record<string, unknown>[] | null };
  const onbCalls = new Map(calls.filter((b) => ["onboarding", "assessment", "start", "hello"].includes(b.call_type)).map((b) => [`${b.client_id}:${b.call_type}`, b]));
  const ago = (ts: unknown) => (typeof ts === "string" ? Math.max(0, daysBetween(istDay(ts), today)) : null);
  const inStage = (n: number | null) => (n === null ? "" : n === 0 ? " · today" : ` · ${n} day${n === 1 ? "" : "s"}`);
  const yourMove = ((joining ?? []) as unknown as J[]).flatMap((c) => {
    const o = (Array.isArray(c.onboarding) ? c.onboarding[0] : c.onboarding) ?? {};
    const booked = (t: string) => onbCalls.get(`${c.id}:${t}`);
    const due = (b: B | undefined) => !!b && istDay(b.starts_at) <= today;
    const v2 = o.pathway !== "v1";
    if (c.status === "onboarded" && v2) {
      if (o.parq_flagged && !o.parq_cleared_at) return [{ c, text: `Health answers have a YES: review, then confirm their level${o.suggested_level ? ` (suggested ${o.suggested_level})` : ""}`, you: true, late: false }];
      return [{ c, text: `Confirm their level to open the tests${o.suggested_level ? ` (suggested ${o.suggested_level})` : ""}${inStage(ago(o.registration_at))}`, you: true, late: false }];
    }
    if (c.status === "onboarded") {
      const b = booked("onboarding");
      return [{ c, text: b ? `Onboarding call ${relDay(istDay(b.starts_at), today)}, then mark it done` : `Waiting for them to book the onboarding call${inStage(ago(o.registration_at))}`, you: due(b), late: false }];
    }
    if (c.status === "pre_assessment" || c.status === "in_assessment") {
      const dl = deadlineFor(o as { assessment_deadline: string | null; onboarding_call_done_at: string | null }, c.timezone || "Asia/Kolkata");
      const left = dl ? daysBetween(today, dl) : null;
      const b = booked(v2 ? "start" : "assessment");
      const callName = v2 ? "Start call" : "Assessment call";
      const onTime = !!b && !!dl && istDay(b.starts_at) <= dl;
      const by = dl ? ` · due ${fmtDay(dl)}` : "";
      if (left !== null && left < 0 && !onTime)
        return [{ c, text: `Missed the ${callName.toLowerCase()} deadline (${fmtDay(dl!)}): one more week, or pass their place on`, you: true, late: true }];
      if (o.parq_flagged && !o.parq_cleared_at) return [{ c, text: "Health answers have a YES: review and clear", you: true, late: false }];
      if (b) return [{ c, text: `${callName} ${relDay(istDay(b.starts_at), today)}, then mark it done`, you: due(b), late: false }];
      if (c.status === "in_assessment") return [{ c, text: `Assessments done: waiting for them to book the call${by}`, you: false, late: false }];
      const keys = v2 && !o.labs_required ? ["tests_at", "food_log_at", "workout_logs_at"] : ["tests_at", "labs_at", "food_log_at", "workout_logs_at"];
      const done = keys.filter((k) => o[k]).length;
      return [{ c, text: `Assessments ${done} of ${keys.length} done${by}${left !== null && left <= 3 ? ` (${left === 0 ? "today" : `${left} days left`})` : ""}`, you: false, late: left !== null && left <= 3 }];
    }
    if (c.status === "post_assessment" && !o.plan_ready_at) return [{ c, text: `Build and publish their Week 1${inStage(ago(o.assessment_call_done_at))}`, you: true, late: false }];
    if (c.status === "post_assessment") return [{ c, text: "Plan ready: waiting for them to subscribe", you: false, late: false }];
    return [];
  });

  // Hide "handled" clients for 7 days, unless they've picked up more signals since
  const handledMap = new Map(((handledRes.data ?? []) as { client_id: string; handled_at: string; signal_count: number }[]).map((h) => [h.client_id, h]));
  const urgent = push.filter((f) => {
    const h = handledMap.get(f.clientId);
    if (!h) return f.signals.length > 0;
    const fresh = Date.now() - Date.parse(h.handled_at) < 7 * 86400000;
    return f.signals.length > 0 && !(fresh && f.signals.length <= h.signal_count);
  });
  // Quiet clients: can Chirag message them in the app (notifications on), or only on WhatsApp?
  const nudges = new Map<string, NudgeInfo>();
  const quiet = urgent.filter((f) => f.quiet);
  if (quiet.length) {
    const admin = createAdminClient();
    const { data: qc } = await sb.from("clients").select("id, phone, auth_user_id").in("id", quiet.map((f) => f.clientId));
    const rows = (qc ?? []) as { id: string; phone: string | null; auth_user_id: string | null }[];
    const uids = rows.map((r) => r.auth_user_id).filter((u): u is string => !!u);
    const settings = admin && uids.length ? await settingsFor(admin, uids) : null;
    for (const r of rows) {
      const f = quiet.find((q) => q.clientId === r.id)!;
      const inApp = !!(admin && r.auth_user_id && settings?.get(r.auth_user_id)?.messages && (await hasPush(admin, r.auth_user_id)));
      const first = f.name.trim().split(/\s+/)[0];
      const days = f.quiet!.days;
      const draft = days == null
        ? `Hey ${first}, I noticed you haven't logged anything in the app yet. Is everything okay?`
        : `Hey ${first}, I noticed that you haven't logged anything in the app for ${days} days. Is everything okay?`;
      nudges.set(r.id, { draft, inApp, wa: waNumber(r.phone) });
    }
  }
  const status = (counts ?? []) as { status: string }[];
  const active = status.filter((c) => c.status === "active").length;
  const onboardingCount = status.filter((c) => isOnboarding(c.status) && c.status !== "waitlisted").length;
  // Form videos waiting for review count once, under videos, not again as unread messages
  const realUnread = await unreadMessages(sb);
  const unread = ((threads ?? []) as { client_id: string; name: string; last_body: string | null; last_has_media: boolean; unread: number }[])
    .map((t) => ({ ...t, unread: realUnread.byClient.get(t.client_id) ?? 0 }))
    .filter((t) => t.unread > 0);
  const newLeads = (leads ?? []) as { id: string; name: string; created_at: string }[];
  // Done today (India time), for the progress bar
  const dayStart = new Date(`${today}T00:00:00+05:30`).toISOString();
  const [{ count: published }, { count: notesSent }, { count: reviewed }, { data: replied }, { count: actionsDone }, { data: targetsToday }] = await Promise.all([
    sb.from("weeks").select("id", { count: "exact", head: true }).eq("status", "live").gte("published_at", dayStart),
    sb.from("ai_drafts").select("id", { count: "exact", head: true }).in("kind", ["weekly_summary", "profile"]).eq("status", "approved").gte("decided_at", dayStart),
    sb.from("media_uploads").select("id", { count: "exact", head: true }).eq("kind", "form_video").gte("reviewed_at", dayStart),
    sb.from("messages").select("client_id").eq("sender", "coach").gte("created_at", dayStart).limit(1000),
    sb.from("coach_action_items").select("id", { count: "exact", head: true }).eq("status", "done").gte("done_at", dayStart),
    // A phase review is finished by saving the next phase's targets
    sb.from("block_targets").select("client_id").gte("created_at", dayStart).limit(1000),
  ]);
  const reviewsDone = new Set(((targetsToday ?? []) as { client_id: string }[]).map((t) => t.client_id).filter((id) => !phaseDueIds.has(id))).size;
  const unreadIds = new Set(unread.map((t) => t.client_id));
  const repliedTo = new Set(((replied ?? []) as { client_id: string }[]).map((m) => m.client_id).filter((id) => !unreadIds.has(id)));
  const work: WorkPart[] = [
    { label: "Phase reviews", done: reviewsDone, left: phaseDue.length },
    { label: "Plans", done: published ?? 0, left: toApprove.length + toBuild.length },
    { label: "Calls", done: todays.filter((b) => b.ends_at <= nowIso).length, left: todays.filter((b) => b.ends_at > nowIso).length },
    { label: "Progress notes", done: notesSent ?? 0, left: noteList.length },
    { label: "Videos", done: reviewed ?? 0, left: videos ?? 0 },
    { label: "Chats", done: repliedTo.size, left: unread.length },
    { label: "Onboarding", done: 0, left: yourMove.filter((y) => y.you).length },
    { label: "Call & chat actions", done: actionsDone ?? 0, left: actionItems.length },
  ];

  const nothing = !upcoming.length && !phaseDue.length && !toApprove.length && !toBuild.length && !noteList.length && !yourMove.some((y) => y.you) && !unread.length && !videos && !urgent.length && !actionItems.length && !scheduleTasks.length;

  return (
    <>
      <header className="mb-5 flex items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{niceDate(today)}</p>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Today</h1>
        </div>
        <Link href="/coach/clients" className="text-right text-sm text-muted">
          <span className="text-lg font-bold text-ink">{active}</span> / {CAPACITY} active
          {onboardingCount > 0 && <span className="block text-xs">+ {onboardingCount} onboarding</span>}
        </Link>
      </header>

      <WorkProgress parts={work} />

      <div className="flex flex-col gap-4">
        {nothing && <p className="rounded-2xl bg-navy-tint px-4 py-3 text-sm text-navy">You&apos;re all caught up.</p>}

        {(upcoming.length > 0 || next) && (
          <Section title={upcoming.length ? "Calls today" : "Next call"} more={{ href: "/coach/calendar", label: "Calendar" }}>
            {(upcoming.length ? upcoming : [next!]).map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <Link href={`/coach/clients/${b.client_id}#call-prep`} className="min-w-0">
                  <p className="font-semibold text-ink">{b.clients?.name}</p>
                  <p className="text-sm text-muted">
                    {upcoming.length ? "" : `${relDay(istDay(b.starts_at), today)}, `}
                    {niceTime(b.starts_at)} · {CALL[b.call_type] ?? b.call_type}
                  </p>
                </Link>
                {b.meet_link && upcoming.length > 0 && (
                  <a href={b.meet_link} target="_blank" rel="noreferrer" className="shrink-0 rounded-lg bg-navy px-3 py-1.5 text-sm font-medium text-white">
                    Join
                  </a>
                )}
              </li>
            ))}
          </Section>
        )}

        {phaseDue.length > 0 && (
          <Section title="Phase reviews due" count={phaseDue.length}>
            {phaseDue.map((p) => (
              <Item
                key={p.clientId}
                href={`/coach/clients/${p.clientId}?tab=profile&view=review`}
                name={p.name}
                tone="amber"
                text={<>{p.due!.title} · {phaseSpan(p.due!)} · finished {relDay(p.due!.closedOn, today)}{reviewDrafted.has(p.clientId) ? " · AI draft ready" : ""}</>}
              />
            ))}
          </Section>
        )}

        {(toApprove.length > 0 || toBuild.length > 0) && (
          <Section title="Plans to approve" count={toApprove.length + toBuild.length} more={{ href: "/coach/programs", label: "All plans" }}>
            {toApprove.map((p) => {
              const late = p.due !== null && p.due <= today;
              return (
                <Item
                  key={p.client.id}
                  href={`/coach/clients/${p.client.id}/weeks/${p.draft!.id}`}
                  name={p.client.name}
                  tone={late ? "amber" : undefined}
                  text={<>Week {p.draft!.week_number} · {p.due ? <>starts {dayLabel(p.due, today)}</> : "no start date"}{p.due && p.due > today && p.live?.completedAt ? " · week finished" : ""}{p.draft!.aiReviewed ? "" : " · not AI-reviewed"}</>}
                />
              );
            })}
            {toBuild.map((p) => (
              <Item
                key={p.client.id}
                href={`/coach/clients/${p.client.id}?tab=program`}
                name={p.client.name}
                tone="amber"
                text={`Week ${(p.live?.week_number ?? p.client.current_week ?? 0) + 1} to build${p.due ? ` · due ${relDay(p.due, today)}` : ""}${p.client.signedIn ? "" : " · no AI draft (not signed in)"}`}
              />
            ))}
          </Section>
        )}

        {scheduleTasks.length > 0 && (
          <Section title="Moving plan days" count={scheduleTasks.length}>
            <li className="list-none">
              <ScheduleTasks tasks={scheduleTasks} />
            </li>
          </Section>
        )}

        {(["call", "chat"] as const).map((src) => {
          const list = actionItems.filter((a) => a.source === src);
          return (
            list.length > 0 && (
              <Section key={src} title={src === "call" ? "From your calls" : "From your chats"} count={list.filter((a) => a.status === "open").length}>
                <li className="list-none">
                  <ActionItems items={list} />
                </li>
              </Section>
            )
          );
        })}

        {noteList.length > 0 && (
          <Section title="Notes to send" count={noteList.length}>
            {noteList.map((d) => (
              <Item
                key={d.id}
                href={d.kind === "weekly_summary" ? `/coach/clients/${d.client_id}?tab=progress&week=${d.weeks?.week_number ?? ""}` : `/coach/clients/${d.client_id}?tab=profile&view=review`}
                name={d.clients?.name ?? ""}
                text={d.kind === "weekly_summary" ? `Week ${d.weeks?.week_number} progress note, drafted by AI` : "Phase review, drafted by AI"}
              />
            ))}
          </Section>
        )}

        {(unread.length > 0 || !!videos) && (
          <Section title="Messages" count={unread.reduce((n, t) => n + t.unread, 0) + (videos ?? 0)} more={{ href: "/coach/inbox", label: "Inbox" }}>
            {!!videos && <Item href="/coach/inbox" name={`${videos} form video${videos === 1 ? "" : "s"} to review`} text="Tap to watch and reply" />}
            {unread.map((t) => (
              <Item key={t.client_id} href={`/coach/inbox/${t.client_id}`} name={t.name} text={<span className="line-clamp-1">{t.last_body ?? (t.last_has_media ? "Photo or video" : "")}</span>} right={<Pill tone="amber">{t.unread}</Pill>} />
            ))}
          </Section>
        )}

        {yourMove.length > 0 && (
          <Section title="Onboarding" count={yourMove.filter((y) => y.you).length}>
            {[...yourMove].sort((a, b) => Number(b.late) - Number(a.late) || Number(b.you) - Number(a.you)).map(({ c, text, you, late }) => (
              <Item key={c.id} href={`/coach/clients/${c.id}?tab=onboarding`} name={c.name} text={text} tone={you || late ? "amber" : undefined}
                right={late ? <Pill tone="amber">Deadline</Pill> : you ? <Pill tone="amber">Your move</Pill> : undefined} />
            ))}
          </Section>
        )}

        {urgent.length > 0 && (
          <Section title="Needs a push" count={urgent.length}>
            {urgent.map((f) => (
              <PushRow key={f.clientId} clientId={f.clientId} name={f.name} signals={f.signals} nudge={nudges.get(f.clientId)} />
            ))}
          </Section>
        )}

        {newLeads.length > 0 && (
          <Section title="Waitlist">
            <Item
              href="/coach/waitlist"
              name={`${newLeads.length} waiting`}
              text={`Oldest: ${newLeads[0].name}, signed up ${relDay(istDay(newLeads[0].created_at), today)}`}
            />
          </Section>
        )}
      </div>
    </>
  );
}
