import { createClient } from "@/lib/supabase/server";
import { loadProgress, retestDue } from "@/lib/progress-data";
import { addDays, adherence, defaultReportWeek, milestones, outlierSets, strengthPanels, toUnit, weekReport, wellbeing } from "@/lib/progress-calc";
import { engagement } from "@/lib/engagement";
import { needsAPush } from "@/lib/flags";
import type { LifeEvent } from "@/lib/life-events";
import LifeEventsCard from "@/components/coach/life-events";
import { Card, SectionTitle } from "@/components/ui";
import WeekReportView from "@/components/progress/week-report";
import WeekPicker from "@/components/progress/week-picker";
import ProfileView from "@/components/progress/profile";
import BlockTargetsEditor from "@/components/coach/block-targets";
import WeeklyNotePanel from "@/components/coach/weekly-note";
import type { AiDraft } from "@/components/coach/ai";
import type { ProfileReview, WeeklyNote } from "@/lib/ai/tasks";
import ProfileReviewCard from "@/components/coach/profile-review";
import GoalsEditor from "@/components/coach/goals-editor";
import ChallengesCard from "@/components/coach/challenges";
import { goalOptions, goalViews, liveWeightGoal, VERDICT_LABEL } from "@/lib/goals";
import { CHALLENGE_COLS, checkinTrend, type Challenge } from "@/lib/challenges";
import PhaseTable from "@/components/coach/phase-table";
import PinnedMilestonesCard from "@/components/coach/pinned-milestones";
import { asZoom } from "@/lib/phase-table";

const today = () => new Date().toISOString().slice(0, 10);

/** What the client sees on Progress, for any week. */
export async function CoachProgressTab({ clientId, week }: { clientId: string; week?: string }) {
  const { data, client } = await loadProgress(clientId);
  const chosen = data.weeks.find((w) => String(w.week_number) === week) ?? defaultReportWeek(data.weeks, today());
  const report = chosen ? weekReport(data, chosen.id) : null;
  if (!report) return <Card className="text-sm text-muted">No live weeks yet.</Card>;
  const sb = createClient();
  const [{ data: note }, { data: draft }] = await Promise.all([
    sb.from("weekly_notes").select("body, published_at").eq("client_id", clientId).eq("week_id", report.week.id).maybeSingle(),
    sb.from("ai_drafts").select("id, status, payload, error, created_at").eq("client_id", clientId).eq("week_id", report.week.id).eq("kind", "weekly_summary").in("status", ["running", "proposed", "failed"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const first = client.name.split(/\s+/)[0];
  return (
    <div className="mx-auto max-w-xl">
      <WeekPicker weeks={data.weeks.map((w) => w.week_number)} selected={report.week.week_number} href={(n) => `/coach/clients/${clientId}?tab=progress&week=${n}`} />
      <WeeklyNotePanel
        key={report.week.id}
        clientId={clientId}
        clientFirst={first}
        weekId={report.week.id}
        weekNumber={report.week.week_number}
        published={note}
        draft={draft as AiDraft<WeeklyNote> | null}
      />
      <p className="mb-2 text-sm text-muted">Below is exactly what {first} sees under Progress for this week{note ? ", with the note above it" : ""}.</p>
      <WeekReportView r={report} unit={data.unit} coach />
    </div>
  );
}

/** The client's profile, plus coach-only engagement and data checks. */
export async function CoachProfileTab({ clientId, zoom }: { clientId: string; zoom?: string }) {
  const p = await loadProgress(clientId);
  const sb = createClient();
  const [{ data: lastMsg }, { data: bookings }, { data: review }, { data: msgs }, { data: events }, push, challenges] = await Promise.all([
    sb.from("messages").select("created_at").eq("client_id", clientId).eq("sender", "client").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    sb.from("bookings").select("status, starts_at").eq("client_id", clientId).gte("starts_at", new Date(Date.now() - 56 * 86400000).toISOString()),
    sb.from("ai_drafts").select("id, status, payload, error, created_at").eq("client_id", clientId).eq("kind", "profile").in("status", ["running", "proposed", "failed"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    sb.from("messages").select("sender, created_at").eq("client_id", clientId).gte("created_at", new Date(Date.now() - 60 * 86400000).toISOString()).order("created_at").limit(400),
    sb.from("life_events").select("id, kind, label, starts_on, ends_on, status, source").eq("client_id", clientId).neq("status", "dismissed").order("starts_on"),
    needsAPush(today()).catch(() => []),
    sb.from("challenges").select(CHALLENGE_COLS).eq("client_id", clientId).order("resolved_on", { nullsFirst: true }).order("started_on"),
  ]);
  // Measured goals and "Working through" need migration 0050; until it's run the old read-only goals show
  const ready = !challenges.error;
  const lifeEvents = (events ?? []) as LifeEvent[];
  const { data, client, assessments } = p;
  const weeks = [...data.weeks].sort((a, b) => a.week_number - b.week_number);
  const lastLog = [...data.sets.map((s) => s.session_date), ...data.weights.map((w) => w.log_date), ...data.nutrition.map((n) => n.log_date)].sort().pop() ?? null;
  const due = retestDue(assessments);

  // Data checks
  const flags: string[] = [];
  const nums = weeks.map((w) => w.week_number);
  const missing: number[] = [];
  for (let n = nums[0]; n <= nums[nums.length - 1]; n++) if (!nums.includes(n)) missing.push(n);
  if (missing.length) flags.push(`No live week for week number${missing.length > 1 ? "s" : ""} ${missing.join(", ")}.`);
  const exWeek = new Map<string, number>();
  for (const w of weeks) for (const s of w.sessions) for (const e of s.exercise_prescriptions) exWeek.set(e.id, w.week_number);
  const logged = new Set(data.sets.map((s) => exWeek.get(s.exercise_prescription_id)));
  const silent = weeks.filter((w) => w.start_date && addDays(w.start_date, 6) < today() && !logged.has(w.week_number)).map((w) => w.week_number);
  if (silent.length) flags.push(`Past weeks with no sets logged: ${silent.slice(-8).join(", ")}${silent.length > 8 ? ` (+${silent.length - 8} earlier)` : ""}.`);
  const ws = [...data.weights].sort((a, b) => (a.log_date < b.log_date ? -1 : 1));
  const jumps = ws.filter((w, i) => i && Math.abs(toUnit(Number(w.weight), w.unit, "kg") - toUnit(Number(ws[i - 1].weight), ws[i - 1].unit, "kg")) > 3 && (Date.parse(w.log_date) - Date.parse(ws[i - 1].log_date)) / 86400000 <= 3);
  if (jumps.length) flags.push(`Weigh-ins jumping more than 3 kg within 3 days: ${jumps.slice(-4).map((j) => j.log_date).join(", ")}. Possible typos or kg/lb mix-ups.`);
  const exName = new Map<string, { name: string; week: number }>();
  for (const w of weeks) for (const s of w.sessions) for (const e of s.exercise_prescriptions) exName.set(e.id, { name: e.exercise_name, week: w.week_number });
  const odd = outlierSets(data, (id) => exName.get(id)?.name);
  if (odd.length)
    flags.push(
      `Sets far heavier than usual for that exercise (left out of strength charts): ${odd
        .slice(0, 4)
        .map((s) => `${exName.get(s.exercise_prescription_id)?.name} ${s.weight_logged} ${s.weight_unit} × ${s.reps_logged ?? "?"} (W${exName.get(s.exercise_prescription_id)?.week})`)
        .join("; ")}${odd.length > 4 ? ` and ${odd.length - 4} more` : ""}.`
    );
  const units = new Set(data.sets.filter((s) => s.weight_logged).map((s) => s.weight_unit));
  if (units.size > 1) flags.push("Sets are logged in both kg and lb. Charts convert everything to " + data.unit + ".");
  if (client.target_weight == null) flags.push("No target weight set, so the weight chart has no target line.");
  if (!client.date_of_birth || !client.sex) flags.push("Date of birth or sex missing, so fitness tests can't be compared with norms.");

  const fmt = (d: string | null) => (d ? new Date(d.length === 10 ? d + "T12:00:00Z" : d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "–");

  const myPush = push.find((f) => f.clientId === clientId);
  const wins = milestones(data, strengthPanels(data), liveWeightGoal(p.goals))
    .filter((m) => !/training days logged|Highest weekly weight/.test(m.title))
    .map((m) => m.title);
  const eng = engagement({
    today: today(),
    startDate: client.start_date ?? weeks[0]?.start_date ?? null,
    paidTill: client.paid_till,
    weeks,
    feedbackWeekIds: data.feedback.map((f) => f.week_id),
    bookings: bookings ?? [],
    messages: (msgs ?? []) as { sender: string; created_at: string }[],
    workoutsPct: adherence(data, 4).sessions.pct,
    wins,
    pushSignals: myPush?.signals ?? [],
  });

  const nextBlockStart = (client.current_week ?? weeks[weeks.length - 1]?.week_number ?? 1);
  const latestBlock = p.blockTargets.length ? Math.max(...p.blockTargets.map((t) => t.from_week)) : null;

  // The forced part of the 4-week review: each live measured goal and open challenge,
  // counted as done once it has been looked at in the last week
  const views = goalViews(p.goals, data, assessments, today());
  const recent = (on: string | null) => !!on && on >= addDays(today(), -7);
  const scores = wellbeing(data);
  const openChallenges = ((challenges.data ?? []) as Challenge[]).filter((c) => !c.resolved_on);
  const trends = new Map(openChallenges.map((c) => [c.id, checkinTrend(c, scores)]));
  const reviewGoals = views
    .filter((v) => v.goal.metric && !v.goal.closed_on && !v.goal.outcome)
    .map((v) => ({ id: v.goal.id, description: v.goal.description, verdict: VERDICT_LABEL[v.verdict], note: v.note, done: recent(v.goal.reviewed_on) }));
  const reviewChallenges = openChallenges.map((c) => ({ id: c.id, title: c.title, trend: c.trend, hint: trends.get(c.id)?.text ?? null, suggested: trends.get(c.id)?.trend ?? null, done: recent(c.reviewed_on) }));
  const hints = Object.fromEntries(openChallenges.flatMap((c) => (trends.get(c.id) ? [[c.id, trends.get(c.id)!.text]] : [])));

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <div className="min-w-0">
        <ProfileView
          client={client}
          data={data}
          assessments={assessments}
          goals={p.goals}
          blockTargets={p.blockTargets}
          coach
          events={lifeEvents}
          pins={p.pins}
          goalsSlot={
            ready ? (
              <>
                <GoalsEditor clientId={clientId} views={views} options={goalOptions(data, assessments)} />
                <ChallengesCard clientId={clientId} items={(challenges.data ?? []) as Challenge[]} hints={hints} />
              </>
            ) : undefined
          }
        />
        <div className="mt-4">
          <PhaseTable data={data} zoom={asZoom(zoom)} href={(z) => `/coach/clients/${clientId}?tab=profile&view=review&zoom=${z}#phases`} />
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <ProfileReviewCard
          clientId={clientId}
          draft={review as AiDraft<ProfileReview> | null}
          currentBlock={latestBlock != null ? { fromWeek: latestBlock, items: p.blockTargets.filter((t) => t.from_week === latestBlock).map((t) => ({ id: t.id, description: t.description, status: t.status })) } : null}
          nextFromWeek={latestBlock != null ? Math.max(latestBlock + 4, nextBlockStart) : nextBlockStart}
          due={latestBlock == null || nextBlockStart >= latestBlock + 4}
          goals={ready ? reviewGoals : []}
          challenges={ready ? reviewChallenges : []}
          newBlock={latestBlock == null || nextBlockStart >= latestBlock + 4}
        />
        <BlockTargetsEditor
          clientId={clientId}
          defaultFromWeek={latestBlock ?? nextBlockStart}
          blocks={Array.from(new Set(p.blockTargets.map((t) => t.from_week))).sort((a, b) => b - a).map((fw) => ({ fromWeek: fw, items: p.blockTargets.filter((t) => t.from_week === fw) }))}
          suggestedNewBlock={latestBlock != null && nextBlockStart >= latestBlock + 4 ? nextBlockStart : null}
          undecided={ready ? reviewGoals.filter((g) => !g.done).length + reviewChallenges.filter((c) => !c.done).length : 0}
        />
        <Card>
          <SectionTitle>Engagement</SectionTitle>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {[
              ...eng.rows.map((r) => [r.label, r.value, r.warn] as const),
              ["Last logged anything", fmt(lastLog), false] as const,
              ["Last message from them", fmt(lastMsg?.created_at ?? null), false] as const,
              ["Next fitness retest", due ? fmt(due.due) : "No fitness tests yet", false] as const,
            ].map(([k, v, warn]) => (
              <div key={k}>
                <dt className="text-xs text-muted">{k}</dt>
                <dd className={`font-medium ${warn ? "text-[#9A5419]" : "text-ink"}`}>{v}</dd>
              </div>
            ))}
          </dl>
          {myPush && (myPush.signals.length > 0 || myPush.later.length > 0) && (
            <div className="mt-3 rounded-r-lg border-l-4 border-amber bg-amber-tint px-3 py-2 text-sm text-ink">
              <p className="text-xs font-semibold text-[#9A5419]">{myPush.signals.length ? "At-risk signals" : "Flags"}</p>
              <ul className="list-disc pl-4">{[...myPush.signals, ...myPush.later].map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          )}
          <div className={`mt-3 rounded-lg px-3 py-2 text-sm ${eng.testimonial.ready ? "bg-navy-tint" : "bg-paper"}`}>
            <p className={`text-xs font-semibold ${eng.testimonial.ready ? "text-navy" : "text-muted"}`}>
              {eng.testimonial.ready ? "Good moment to ask for a testimonial or referral" : "Testimonial or referral: not yet"}
            </p>
            <p className="text-ink">{eng.testimonial.ready ? eng.testimonial.have.join(" · ") : eng.testimonial.missing.join(" · ")}</p>
          </div>
          <p className="mt-2 text-xs text-muted">Health register and notes are under Notes &amp; details.</p>
        </Card>
        {p.pinsReady && <PinnedMilestonesCard clientId={clientId} pins={p.pins} />}
        <LifeEventsCard clientId={clientId} events={lifeEvents} />
        <Card>
          <SectionTitle>Data checks</SectionTitle>
          {flags.length ? (
            <ul className="flex list-disc flex-col gap-1.5 pl-4 text-sm text-ink">
              {flags.map((f) => <li key={f}>{f}</li>)}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nothing odd spotted.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
