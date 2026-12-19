import Link from "next/link";
import type { ReactNode } from "react";
import { createClient } from "@/lib/supabase/server";
import { loadProgress } from "@/lib/progress-data";
import { wellbeing } from "@/lib/progress-calc";
import { goalViews } from "@/lib/goals";
import { CHALLENGE_COLS, type Challenge } from "@/lib/challenges";
import { clientPhase, phaseSpan } from "@/lib/phase-reviews";
import { PHASE_LENGTH, clockDay } from "@/lib/phase-clock";
import { missingText, retestRound, retestState, type Retest } from "@/lib/retest";
import {
  CALL_LABEL,
  PARTLY,
  RATING_LABEL,
  cardioStep,
  checklistRows,
  consistencyStep,
  maxHeartRate,
  mobilitySaid as mobilityAnswer,
  mobilityStep,
  nutritionStep,
  painTrends,
  trainingStep,
  weightStep,
  type Call,
  type CardioCell,
  type MobilityRx,
  type Rating,
  type Span,
} from "@/lib/review-steps";
import { asAnswers, asQuestions } from "@/lib/checkin";
import { WEEKS, currentStructure, exerciseFigures, phaseTypeOf, type CardioWeek, type PlanAdvice, type PlanBlock, type PlanCardio, type SourceSession, type Tpl } from "@/lib/phase-plan";
import type { TemplateStructure } from "@/lib/progression";
import PhasePlan, { type PlanDraft, type SavedPlan } from "@/components/coach/phase-plan";
import { inOrder, phaseAt, planGap, planView, type PlanRecord } from "@/lib/plan-week";
import { niceDate } from "@/lib/dates";
import { KIND_NAME, type LifeEvent } from "@/lib/life-events";
import { Card } from "@/components/ui";
import PhaseAnalysisTable from "@/components/coach/phase-analysis";
import ReviewChecklist from "@/components/coach/review-checklist";
import ReviewHealth, { type HealthItem } from "@/components/coach/review-health";
import ProfileReviewCard from "@/components/coach/profile-review";
import BlockTargetsEditor from "@/components/coach/block-targets";
import PhaseNoteEditor from "@/components/coach/phase-note";
import { TestsCard } from "@/components/progress/profile";
import type { AiDraft } from "@/components/coach/ai";
import type { ProfileReview } from "@/lib/ai/tasks";

// The phase review (PHASE-REVIEW-PLAN.md): one page, worked through top to
// bottom. Step 1 is how closely the plan was followed, which decides how to
// read the rest. Steps 2 to 9 look back over the phase that has just finished
// (or the current one so far); the last step sets the targets for the next
// phase, which is what completes the review (lib/phase-clock.ts).

const AMBER = "text-[#9A5419]";
const day = (d: string | null) => niceDate(d, { weekday: false });
const num = (n: number) => n.toLocaleString("en-GB");
const sign = (n: number) => `${n > 0 ? "+" : ""}${n}`;
const s = (n: number) => (n === 1 ? "" : "s");
const addDays = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);

function Step({ n, title, aside, warn = false, ai = null, children }: { n: number; title: string; aside?: ReactNode; warn?: boolean; /** what the AI draft suggests for this step */ ai?: string | null; children: ReactNode }) {
  return (
    <details open id={`step-${n}`} className="group scroll-mt-24 rounded-2xl border border-line bg-white">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy text-xs font-semibold text-white">{n}</span>
        <h2 className="min-w-0 text-sm font-semibold text-ink">{title}</h2>
        {aside && <span className={`ml-auto shrink-0 text-right text-xs ${warn ? `font-semibold ${AMBER}` : "text-muted"}`}>{aside}</span>}
        <span aria-hidden className={`${aside ? "" : "ml-auto"} text-xs text-muted transition-transform group-open:rotate-180`}>▼</span>
      </summary>
      <div className="flex flex-col gap-3 border-t border-line px-4 py-3">
        {ai && (
          <p className="rounded-lg bg-paper px-3 py-2 text-sm text-ink">
            <span className="text-xs font-semibold text-muted">AI draft </span>
            {ai}
          </p>
        )}
        {children}
      </div>
    </details>
  );
}

/** A small week-by-week table: the first column is the week. */
function Weeks({ head, rows, min = "", fixed = false }: { head: string[]; rows: { key: string | number; label: ReactNode; open?: boolean; cells: ReactNode[] }[]; min?: string; /** same column widths from one table to the next */ fixed?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className={`w-full text-sm ${fixed ? "table-fixed" : ""} ${min}`}>
        <thead>
          <tr className="text-left text-xs text-muted">
            {head.map((h, i) => <th key={h} className={`py-1.5 pr-3 font-medium ${fixed && i === 0 ? "w-24" : ""}`}>{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.key} className="align-top">
              <td className="whitespace-nowrap py-1.5 pr-3 text-ink">
                {r.label}
                {r.open && <span className="block text-xs text-muted sm:ml-1.5 sm:inline">so far</span>}
              </td>
              {r.cells.map((c, i) => <td key={i} className="py-1.5 pr-3 text-ink">{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Label = ({ children }: { children: ReactNode }) => <p className="text-xs font-semibold uppercase tracking-wide text-muted">{children}</p>;
const More = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className="self-start text-sm font-medium text-navy">{children} →</Link>;

function cardioDone(c: CardioCell) {
  if (c.planned == null) return <span className="text-muted">Not in the plan</span>;
  if (!c.sessions) return c.open ? <span className="text-muted">Not yet</span> : <span className={AMBER}>Not logged</span>;
  const parts = [c.minutes != null ? `${c.minutes} min` : null, c.km != null ? `${c.km} km` : null, c.heartRate != null ? `${c.heartRate} bpm` : null].filter(Boolean);
  // Against the plan: short of the amount, well over it, or outside the heart-rate zone
  const flags = [c.ratio != null && c.ratio < 0.9 ? "short of the plan" : null, c.zone === "above" ? "above the zone" : null].filter(Boolean);
  const notes = [c.ratio != null && c.ratio > 1.15 ? "over the plan" : null, c.zone === "below" ? "below the zone" : null].filter(Boolean);
  return (
    <>
      {parts.join(" · ") || "Logged"}
      {c.sessions > 1 ? ` (${c.sessions} logs)` : ""}
      {flags.length > 0 && <span className={`block text-xs ${AMBER}`}>{flags.join(", ")}</span>}
      {notes.length > 0 && <span className="block text-xs text-muted">{notes.join(", ")}</span>}
    </>
  );
}

const CALL_STYLE: Record<Call, string> = { progress: "bg-done-tint text-done", maintain: "bg-paper text-ink", consistency: `bg-amber-tint ${AMBER}`, unknown: "bg-paper text-muted" };
const RATING_STYLE: Record<Rating, string> = { consistent: "bg-done-tint text-done", partly: "bg-paper text-ink", not: `bg-amber-tint ${AMBER}`, unknown: "bg-paper text-muted" };

/** What the figures point to. The decision itself is made in the next-phase plan. */
function Suggestion({ call, why }: { call: Call; why: string }) {
  return (
    <p className="text-sm text-ink">
      <span className={`mr-2 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${CALL_STYLE[call]}`}>Suggested: {CALL_LABEL[call]}</span>
      {why}
    </p>
  );
}


function retestLines(r: Retest | null, today: string): { aside: string; warn: boolean; text: string } {
  if (!r) return { aside: "No fitness tests yet", warn: false, text: "No fitness tests on record, so there is nothing to repeat yet." };
  const state = retestState(r, today);
  const last = `Last full retest ${day(r.last)}.`;
  const todo = r.missing?.length ? missingText(r.missing) : "";
  const sofar = r.started ? `Part of it is in; still to do: ${todo}.` : `No new results are in yet${todo ? ` (needed: ${todo})` : ""}.`;
  if (state === "overdue") return { aside: r.started ? "Retest part done" : "Retest overdue", warn: true, text: `${last} The retest was due by ${day(r.by)}. ${sofar} The client sees a reminder on Today until every part is in.` };
  if (state === "this_week") return { aside: "Retest this week", warn: true, text: `${last} This is the retest week: the results should be in by ${day(r.by)}. ${sofar} The client has a reminder on Today.` };
  return {
    aside: r.week ? `Retest in week ${r.week}` : `Retest ${day(r.weekStart)}`,
    warn: false,
    text: `${last} The next retest is ${r.week ? `in week ${r.week}, ` : ""}the week of ${day(r.weekStart)}: the last week of that phase, so the results are in for its review.${r.labsDue ? " Bloods and DEXA are due with it." : ""} The client is reminded from the week before.`,
  };
}

export default async function PhaseReview({ clientId }: { clientId: string }) {
  const p = await loadProgress(clientId);
  const { data, client, assessments } = p;
  const sb = createClient();
  const today = new Date().toISOString().slice(0, 10);
  const base = `/coach/clients/${clientId}?tab=profile`;
  // Mobility routines of the latest weeks, to count how long the routine has run unchanged
  const recentWeeks = [...data.weeks].sort((a, b) => b.week_number - a.week_number).slice(0, 20).map((w) => w.id);
  const [{ data: review }, challenges, phase, { data: restr }, { data: events }, { data: meta }, { data: mob }, plansRes, { data: tplRows }] = await Promise.all([
    sb.from("ai_drafts").select("id, status, payload, error, created_at").eq("client_id", clientId).eq("kind", "profile").in("status", ["running", "proposed", "failed"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    sb.from("challenges").select(CHALLENGE_COLS).eq("client_id", clientId).order("resolved_on", { nullsFirst: true }).order("started_on"),
    clientPhase(sb, clientId, client.timezone).catch(() => null),
    sb.from("health_restrictions").select("id, condition, status, programming_notes, last_confirmed").eq("client_id", clientId).neq("status", "Resolved").order("created_at"),
    sb.from("life_events").select("id, kind, label, starts_on, ends_on, status, source").eq("client_id", clientId).neq("status", "dismissed").order("starts_on"),
    sb.from("clients").select("training_status").eq("id", clientId).maybeSingle(),
    recentWeeks.length ? sb.from("mobility_prescriptions").select("week_id, set_label, exercise_name, sets, reps").in("week_id", recentWeeks) : Promise.resolve({ data: [] }),
    // The saved plans (migration 0053; the page works without it) and the templates the grid can start from
    sb.from("phase_plans").select("id, from_week, length_weeks, load_base, level, template_id, updated_at, plan_phases ( position, phase_type, from_week, to_week, sessions, cardio, mobility, retest )").eq("client_id", clientId).eq("status", "active").order("from_week", { ascending: false }),
    sb.from("templates").select("id, name, level, phase, days_per_week, structure, source_file").order("level").order("phase").order("days_per_week"),
  ]);

  // What the AI draft says for each step (drafts made before stage 5 have none)
  const ai = (review as AiDraft<ProfileReview> | null)?.status === "proposed" ? (review as AiDraft<ProfileReview>).payload : null;
  const aiStep = (k: NonNullable<ProfileReview["steps"]>[number]["step"]) => ai?.steps?.find((x) => x.step === k)?.note?.trim() || null;
  // What it suggests for the plan, exercise by exercise (a draft made before 19 December names only what to maintain)
  const advice: PlanAdvice | null = ai?.next_phase
    ? { ...ai.next_phase, calls: ai.calls ?? (ai.maintain ?? []).map((m) => ({ exercise: m.exercise, call: "maintain" as const, load: null, reason: m.reason })) }
    : null;
  const aiNext = ai?.next_phase
    ? `${ai.next_phase.choice === "switch" ? `Switch to ${ai.next_phase.phase}` : `Continue ${ai.next_phase.phase}`}: ${ai.next_phase.reason}${ai.maintain?.length ? ` Maintain: ${ai.maintain.map((m) => `${m.exercise} (${m.reason.replace(/\.$/, "")})`).join("; ")}.` : " Nothing to hold on Maintain."}`
    : null;

  const due = phase?.due ?? null;
  const now = phase?.clock.now ?? null;
  const ended = phase?.clock.ended ?? null;
  // The phase under review: the one waiting for its review, else the current one so far
  const span: Span | null = due ? { title: due.title, fromWeek: due.fromWeek, toWeek: due.toWeek } : now ? { title: now.title, fromWeek: now.fromWeek, toWeek: now.liveWeek } : null;
  if (!span) return <Card className="text-sm text-muted">No live weeks with a phase yet. The phase review starts once a week is live.</Card>;
  const reviewed = !due && !!ended && ended.toWeek === span.toWeek;

  // The next-phase plan. With a review due it is the plan from the next phase's first week. Otherwise it is
  // the running phase's own plan when it has one, else the next phase planned ahead from the phase so far.
  type PlanPhaseRow = { position: number; phase_type: string; from_week: number; to_week: number; sessions: unknown; cardio: unknown; mobility: unknown; retest: string | null };
  type PlanRowDb = { id: string; from_week: number; length_weeks: number; load_base: string; level: string | null; template_id: string | null; updated_at: string | null; plan_phases: PlanPhaseRow[] };
  const planReady = !plansRes.error;
  const plans = (planReady ? plansRes.data ?? [] : []) as unknown as PlanRowDb[];
  const planAt = (week: number) => plans.find((pl) => pl.plan_phases.some((ph) => ph.from_week <= week && week <= ph.to_week)) ?? null;
  const planFromWeek = due ? due.nextFromWeek : now && planAt(now.fromWeek) ? now.fromWeek : (now?.nextFromWeek ?? span.toWeek + 1);
  const liveWeeks = [...data.weeks].sort((a, b) => a.week_number - b.week_number);
  const before = liveWeeks.filter((w) => w.week_number < planFromWeek);
  // The phase the "last phase" figures come from, and the week whose sessions the grid starts as
  const planningAhead = !due && planFromWeek === now?.nextFromWeek;
  const refSpan = due
    ? { fromWeek: due.fromWeek, toWeek: due.toWeek, title: due.title }
    : planningAhead
      ? { fromWeek: now!.fromWeek, toWeek: now!.liveWeek, title: now!.title }
      : ended && ended.toWeek < planFromWeek
        ? { fromWeek: ended.fromWeek, toWeek: ended.toWeek, title: ended.title }
        : before.length
          ? { fromWeek: before[Math.max(0, before.length - PHASE_LENGTH)].week_number, toWeek: before[before.length - 1].week_number, title: "The weeks before" }
          : null;
  const sourceWeek = before[before.length - 1] ?? liveWeeks[liveWeeks.length - 1] ?? null;

  // Check-in comments and the weekly pain scores for this phase's weeks
  const spanWeeks = data.weeks.filter((w) => w.week_number >= span.fromWeek && w.week_number <= span.toWeek);
  const spanIds = spanWeeks.map((w) => w.id);
  const [{ data: said }, { data: asked }, { data: sourceRows }] = await Promise.all([
    spanIds.length ? sb.from("weekly_feedback").select("week_id, cardio_comment, mobility_comment, checkin_answers").eq("client_id", clientId).in("week_id", spanIds) : Promise.resolve({ data: [] }),
    spanIds.length ? sb.from("weeks").select("id, week_number, checkin_questions").in("id", spanIds) : Promise.resolve({ data: [] }),
    sourceWeek
      ? sb.from("sessions").select("id, label, order_index, exercise_prescriptions ( id, pattern, exercise_name, prescribed_sets, prescribed_reps, prescribed_weight, prescribed_rest, order_index, added_by_client )").eq("week_id", sourceWeek.id)
      : Promise.resolve({ data: [] }),
  ]);
  type Said = { week_id: string; cardio_comment: string | null; mobility_comment: string | null; checkin_answers: unknown };
  const saidRows = (said ?? []) as Said[];
  const weekNo = new Map(spanWeeks.map((w) => [w.id, w.week_number]));
  const lastSaid = (k: "cardio_comment" | "mobility_comment") => {
    const x = saidRows.filter((r) => (r[k] ?? "").trim()).sort((a, b) => (weekNo.get(b.week_id) ?? 0) - (weekNo.get(a.week_id) ?? 0))[0];
    return x ? { week: weekNo.get(x.week_id) ?? null, text: x[k]!.trim() } : null;
  };
  const pain = painTrends(
    ((asked ?? []) as { id: string; week_number: number; checkin_questions: unknown }[]).map((w) => ({ id: w.id, week_number: w.week_number, questions: asQuestions(w.checkin_questions) })),
    new Map(saidRows.map((r) => [r.week_id, asAnswers(r.checkin_answers)])),
  );

  const unit = data.unit;
  const co = consistencyStep(data, span, today);
  const maxHr = maxHeartRate(client.date_of_birth, today);
  const tr = trainingStep(data, span, today);
  const wt = weightStep(data, span, p.goals, today);
  const nu = nutritionStep(data, span, today);
  const ca = cardioStep(data, span, today, maxHr);
  const mo = mobilityStep(data, span, (mob ?? []) as MobilityRx[], recentWeeks, assessments, today, pain);
  const cardioSaid = lastSaid("cardio_comment");
  const mobilitySaid = lastSaid("mobility_comment");
  const clockToday = clockDay(client.timezone);
  const retest = phase ? retestRound(phase.clock, assessments, clockToday) : null;
  const rt = retestLines(retest, clockToday);

  // The grid's starting point: the structure of the phase just finished, with each exercise's figures
  const figures = exerciseFigures(data, refSpan);
  const structure = currentStructure(data, (sourceRows ?? []) as unknown as SourceSession[], refSpan, figures);
  const usedCalls = new Set<string>();
  const planCardio: PlanCardio[] = [...(sourceWeek?.cardio_prescriptions ?? [])].sort((a, b) => a.order_index - b.order_index).map((c, i) => {
    // The aim starts as the cardio step's own suggestion for that session
    const judged = ca.rows.find((r) => r.mode === c.mode && !usedCalls.has(r.key));
    if (judged) usedCalls.add(judged.key);
    const current: CardioWeek = { duration: (c.duration ?? "").trim(), intensity: (c.intensity ?? "").trim() };
    return { id: `c${i}`, mode: c.mode, aim: judged?.call === "progress" ? "progress" : "maintain", current, weeks: WEEKS.map(() => ({ ...current })) };
  });
  const templates: Tpl[] = ((tplRows ?? []) as { id: string; name: string; level: string; phase: string; days_per_week: number | null; structure: TemplateStructure | null; source_file: string | null }[])
    .filter((t) => t.structure?.weeks?.length)
    .map((t) => ({ id: t.id, name: t.name, level: t.level, phase: t.phase, days: t.days_per_week, saved: !t.source_file, structure: t.structure! }));
  const savedRow = planAt(planFromWeek);
  const savedAt = savedRow?.plan_phases.find((ph) => ph.from_week <= planFromWeek && planFromWeek <= ph.to_week) ?? null;
  const savedPlan: SavedPlan | null =
    savedRow && savedAt
      ? {
          id: savedRow.id,
          fromWeek: savedRow.from_week,
          lengthWeeks: savedRow.length_weeks,
          loadBase: savedRow.load_base === "best" ? "best" : "last",
          level: savedRow.level,
          templateId: savedRow.template_id,
          position: savedAt.position,
          savedOn: savedRow.updated_at ? day(savedRow.updated_at.slice(0, 10)) : null,
          blocks: [...savedRow.plan_phases].filter((ph) => ph.position >= savedAt.position).sort((a, b) => a.position - b.position).map((ph): PlanBlock => {
            const m = (ph.mobility ?? {}) as { aim?: string; note?: string };
            return {
              phaseType: ph.phase_type,
              sessions: Array.isArray(ph.sessions) ? (ph.sessions as PlanBlock["sessions"]) : [],
              cardio: Array.isArray(ph.cardio) ? (ph.cardio as PlanBlock["cardio"]) : [],
              mobility: { aim: m.aim === "progress" ? "progress" : "keep", note: m.note ?? "" },
              retest: ph.retest === "ask" || ph.retest === "move" ? ph.retest : null,
            };
          }),
        }
      : null;
  // The plan writes the weeks (lib/plan-week.ts): the first draft the saved plan covers, and how far it is from the plan
  let planDraft: PlanDraft | null = null;
  if (savedRow) {
    const { data: dw } = await sb
      .from("weeks")
      .select("id, week_number, programs!inner ( client_id, is_active ), sessions ( id, order_index, exercise_prescriptions ( id, exercise_name, prescribed_sets, prescribed_reps, prescribed_weight, prescribed_rest, order_index, added_by_client ) )")
      .eq("programs.client_id", clientId)
      .eq("programs.is_active", true)
      .neq("status", "live")
      .gte("week_number", savedRow.from_week)
      .lte("week_number", savedRow.from_week + savedRow.length_weeks - 1)
      .order("week_number")
      .limit(1);
    type DraftEx = { id: string; exercise_name: string; prescribed_sets: number | null; prescribed_reps: string | null; prescribed_weight: string | null; prescribed_rest: string | null; order_index: number; added_by_client: boolean | null };
    const w = ((dw ?? []) as unknown as { id: string; week_number: number; sessions: { id: string; order_index: number; exercise_prescriptions: DraftEx[] }[] }[])[0];
    const ph = w ? phaseAt(savedRow as unknown as PlanRecord, w.week_number) : null;
    if (w && ph) {
      const sessions = inOrder(w.sessions ?? []);
      const gap = planGap(planView(ph, w.week_number, sessions), sessions);
      planDraft = { id: w.id, number: w.week_number, weekOfPhase: w.week_number - ph.fromWeek + 1, differs: gap.changed + gap.outside + gap.swapped + gap.missing };
    }
  }
  const retestLine = !retest
    ? null
    : retest.overdue
      ? `The retest was due by ${day(retest.by)} and no new results are in.`
      : retest.week != null && retest.week <= planFromWeek + PHASE_LENGTH - 1
        ? `The retest falls in week ${retest.week}, the week of ${day(retest.weekStart)}.`
        : null;
  const planAside = savedPlan ? (savedPlan.position > 1 ? `Block ${savedPlan.position} of ${savedPlan.lengthWeeks / 4}` : "Saved") : structure.length ? "Not saved" : undefined;

  // Goals and challenges: the forced part (needs migration 0050)
  const ready = !challenges.error;
  const rows = checklistRows(goalViews(p.goals, data, assessments, today), ready ? ((challenges.data ?? []) as Challenge[]) : [], wellbeing(data), today);
  const goalsLeft = rows.goals.filter((g) => !g.done).length;
  const challengesLeft = rows.challenges.filter((c) => !c.done).length;

  // Targets: same wiring as before the review had its own page
  const weeks = [...data.weeks].sort((a, b) => a.week_number - b.week_number);
  const nextBlockStart = client.current_week ?? weeks[weeks.length - 1]?.week_number ?? 1;
  const latestBlock = p.blockTargets.length ? Math.max(...p.blockTargets.map((t) => t.from_week)) : null;
  const nextTargetsFrom = due?.nextFromWeek ?? now?.nextFromWeek ?? (latestBlock != null ? Math.max(latestBlock + 4, nextBlockStart) : nextBlockStart);

  // The phase note for the client (migration 0055; the page works without it)
  const noteRes = await sb.from("phase_notes").select("note").eq("client_id", clientId).eq("from_week", nextTargetsFrom).maybeSingle();
  const savedNote = (noteRes.data as { note: string | null } | null)?.note ?? null;

  // Health and profile
  const health = (restr ?? []) as HealthItem[];
  const stale = health.filter((r) => !r.last_confirmed || r.last_confirmed < addDays(today, -7)).length;
  const horizon = addDays(today, 28);
  const upcoming = ((events ?? []) as LifeEvent[]).filter((e) => e.starts_on <= horizon && (e.ends_on ?? e.starts_on) >= today);
  const lastWeek = weeks.filter((w) => w.week_number <= span.toWeek).pop();
  const level = (meta as { training_status: string | null } | null)?.training_status ?? null;

  const status = due
    ? { pill: "Due", warn: true, text: `Finished ${day(due.closedOn)}. Work through the steps. Saving the targets from week ${due.nextFromWeek} completes the review.` }
    : reviewed
      ? { pill: "Reviewed", warn: false, text: `Finished ${day(ended!.closedOn)} and reviewed: targets are saved from week ${ended!.nextFromWeek}.` }
      : {
          pill: "In progress",
          warn: false,
          text: `Week ${now!.week}${now!.isLastWeek && now!.week < PHASE_LENGTH ? " (last)" : ` of ${PHASE_LENGTH}`}. The review comes when ${now!.isLastWeek ? "this week" : `week ${PHASE_LENGTH}`} closes${now!.reviewOn && now!.reviewOn >= today ? `, around ${niceDate(now!.reviewOn)}` : ""}. Below is the phase so far.`,
        };

  const steps: [number, string, string | null][] = [
    [1, "Consistency", null],
    [2, "Training", null],
    [3, "Weight and nutrition", null],
    [4, "Goals", goalsLeft ? `${goalsLeft} to decide` : null],
    [5, "Challenges", challengesLeft ? `${challengesLeft} to decide` : null],
    [6, "Cardio", null],
    [7, "Mobility", null],
    [8, "Tests", null],
    [9, "Health and profile", stale ? `${stale} to confirm` : null],
    [10, "Next phase", null],
    [11, "Targets and note", null],
  ];

  // Weight: one line on the change, one on the goal
  const weightLine =
    wt.change != null && wt.start
      ? `${wt.start.avg} → ${wt.latest} ${unit} across the phase (${sign(wt.change)}${wt.perWeek != null ? `, ${sign(wt.perWeek)} a week` : ""}).`
      : wt.latest != null
        ? `${wt.latest} ${unit} is the only weekly average so far, so there is no change to show yet.`
        : "No weigh-ins in this phase.";
  let goalLine: string | null = null;
  let goalWarn = false;
  if (wt.goal) {
    const g = wt.goal;
    if (g.toGo === 0) goalLine = `At the target of ${g.target} ${unit}.`;
    else {
      goalLine = `Target ${g.target} ${unit}${g.due ? ` by ${day(g.due)}` : ""}: ${Math.abs(g.toGo)} ${unit} to go${g.needPerWeek != null ? `, which needs ${sign(g.needPerWeek)} ${unit} a week from here` : g.due && g.due < today ? ", and the date has passed" : ""}.`;
      if (wt.perWeek != null) {
        const towards = wt.perWeek !== 0 && Math.sign(wt.perWeek) === Math.sign(g.toGo);
        const verdict = !towards ? (wt.perWeek === 0 ? "This phase held steady." : "This phase moved away from it.") : g.needPerWeek == null ? "This phase moved towards it." : Math.abs(wt.perWeek) >= Math.abs(g.needPerWeek) * 0.8 ? "This phase was on pace." : "This phase was slower than that.";
        goalWarn = !towards || verdict.includes("slower");
        goalLine += ` ${verdict}`;
      }
    }
  }
  // Without calorie targets there is nothing to compare with, so those columns are left out
  const hasTarget = nu.weeks.some((w) => w.target && (w.target.min != null || w.target.max != null));
  const range = (t: { min: number | null; max: number | null } | null) => (!t || (t.min == null && t.max == null) ? "–" : t.min != null && t.max != null && t.min !== t.max ? `${num(t.min)} to ${num(t.max)}` : num((t.min ?? t.max)!));

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-3">
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Phase review</p>
            <h2 className="mt-0.5 text-lg font-bold text-ink">{span.title}</h2>
            <p className="text-sm text-muted">{phaseSpan(span)}</p>
          </div>
          <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${status.warn ? `bg-amber-tint ${AMBER}` : reviewed ? "bg-done-tint text-done" : "bg-paper text-muted"}`}>{status.pill}</span>
        </div>
        <p className={`mt-2 text-sm ${status.warn ? AMBER : "text-ink"}`}>{status.text}</p>
        <nav aria-label="Steps" className="mt-3 flex flex-wrap gap-1.5">
          {steps.map(([n, label, todo]) => (
            <a key={n} href={`#step-${n}`} className={`rounded-full border px-2.5 py-1 text-xs ${todo ? `border-amber bg-amber-tint font-semibold ${AMBER}` : "border-line text-ink"}`}>
              {n}. {label}
              {todo ? ` · ${todo}` : ""}
            </a>
          ))}
        </nav>
      </Card>

      <Step
        n={1}
        title="Consistency with the plan"
        aside={co.not.length ? `${co.not.length} not consistent` : co.partly.length ? `${co.partly.length} partly` : co.rows.some((r) => r.rating === "consistent") ? "Consistent" : undefined}
        warn={co.not.length > 0}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-1.5 pr-3 font-medium">Area</th>
                {co.weeks.map((w) => (
                  <th key={w.week} className="hidden py-1.5 pr-3 font-medium sm:table-cell">
                    W{w.week}
                    {w.open ? " so far" : ""}
                  </th>
                ))}
                <th className="py-1.5 pr-3 font-medium">Phase</th>
                <th className="py-1.5 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {co.rows.map((r) => (
                <tr key={r.key} className="align-top">
                  <td className="py-1.5 pr-3 text-ink">{r.label}</td>
                  {r.cells.map((c) => (
                    <td key={c.week} className={`hidden whitespace-nowrap py-1.5 pr-3 sm:table-cell ${c.low ? AMBER : c.open ? "text-muted" : "text-ink"}`}>{c.text}</td>
                  ))}
                  <td className="py-1.5 pr-3 text-ink">{r.total}</td>
                  <td className="py-1.5 text-right">
                    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${RATING_STYLE[r.rating]}`}>{r.key === "food" && r.rating === "unknown" ? "Not rated" : RATING_LABEL[r.rating]}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {co.rows.some((r) => r.note) && (
          <ul className="flex flex-col gap-0.5 text-xs text-muted">
            {co.rows.filter((r) => r.note).map((r) => (
              <li key={r.key}>
                {r.label}: {r.note}
              </li>
            ))}
          </ul>
        )}
        <p className={`text-sm ${co.not.length ? AMBER : "text-ink"}`}>
          {co.rows.every((r) => r.total === "–")
            ? "The first week of the phase is still running, so there is nothing to rate yet."
            : co.not.length
            ? `Not consistent: ${co.not.join(", ").toLowerCase()}. Where the plan wasn't followed, a lack of progress says little about the plan: hold it, and make doing it the target for the next phase.`
            : co.partly.length
              ? `Partly: ${co.partly.join(", ").toLowerCase()}. The rest of the plan was followed, so its results below can be taken at face value.`
              : "The plan was followed, so the results below can be taken at face value: what moved is working, and what stayed flat needs a change."}
        </p>
        <p className="text-xs text-muted">Consistent is 85% or more of what was planned; partly is 60% or more. A week still running is shown but not counted.</p>
      </Step>

      <Step n={2} ai={aiStep("training")} title="Training" aside={tr.of ? `${tr.done} of ${tr.of} sessions` : undefined} warn={tr.of > 0 && tr.done / tr.of < 0.75}>
        <Weeks
          head={["Week", "Sessions", "Workouts felt", "Sleep", "Energy"]}
          rows={tr.weeks.map((w) => ({
            key: w.week,
            label: `W${w.week}`,
            open: w.open,
            cells: [<span key="s" className={!w.open && w.done < w.of ? AMBER : ""}>{w.done} of {w.of}</span>, w.performance ?? "–", w.sleep ?? "–", w.energy ?? "–"],
          }))}
        />
        <p className="text-xs text-muted">Sessions with at least one set logged. The three scores are the client&apos;s check-in answers, out of 5.</p>
        <div>
          <Label>Each exercise: the phase against its own plan</Label>
          {tr.analysis?.rows.length ? (
            <div className="mt-1.5">
              <PhaseAnalysisTable a={tr.analysis} unit={unit} />
            </div>
          ) : (
            <p className="mt-1 text-sm text-muted">No exercises in this phase.</p>
          )}
        </div>
        <More href={`${base}&view=overview#phases`}>Earlier phases, week by week</More>
      </Step>

      <Step n={3} ai={aiStep("weight_nutrition")} title="Weight and nutrition" aside={wt.change != null ? `${sign(wt.change)} ${unit}` : undefined}>
        <div className="flex flex-col gap-1">
          <Label>Weight (weekly average)</Label>
          {wt.weeks.some((w) => w.avg != null) || wt.before ? (
            <Weeks
              head={["Week", `Average (${unit})`, "Weigh-ins"]}
              rows={[
                ...(wt.before ? [{ key: "before", label: <span className="text-muted">W{wt.before.week} (before)</span>, cells: [<span key="a" className="text-muted">{wt.before.avg}</span>, ""] }] : []),
                ...wt.weeks.map((w) => ({ key: w.week, label: `W${w.week}`, open: w.open, cells: [w.avg ?? <span className="text-muted">No weigh-ins</span>, w.n || ""] })),
              ]}
            />
          ) : null}
          <p className="text-sm text-ink">{weightLine}</p>
          {goalLine ? <p className={`text-sm ${goalWarn ? AMBER : "text-ink"}`}>{goalLine}</p> : <p className="text-sm text-muted">No weight goal or target weight set.</p>}
        </div>
        <div className="flex flex-col gap-1">
          <Label>Nutrition{nu.phases.length ? `: ${nu.phases.join(" → ")}` : ""}</Label>
          {nu.logged ? (
            <>
              <Weeks
                min={hasTarget ? "min-w-[30rem]" : ""}
                head={["Week", "Days logged", "Calories (average)", ...(hasTarget ? ["Target", "Days on target"] : []), "Protein (average)"]}
                rows={nu.weeks.map((w) => ({
                  key: w.week,
                  label: `W${w.week}`,
                  open: w.open,
                  cells: [
                    <span key="d" className={!w.open && w.logged < 4 ? AMBER : ""}>{w.logged} of {w.of}</span>,
                    w.calories != null ? num(w.calories) : "–",
                    ...(hasTarget ? [range(w.target), w.rangeDays ? `${w.inRange} of ${w.rangeDays}` : "–"] : []),
                    w.protein != null ? `${w.protein} g${w.target?.protein ? ` (target ${w.target.protein})` : ""}` : "–",
                  ],
                }))}
              />
              <p className="text-xs text-muted">
                Logged on {nu.logged} of {nu.of} days{nu.rangeDays ? `; ${nu.inRange} of those ${nu.rangeDays} within 10% of the calorie target` : ""}.
              </p>
            </>
          ) : (
            <p className="text-sm text-muted">No calories logged in this phase.</p>
          )}
          <p className="text-sm text-ink">
            {nu.now ? `Targets now: ${range(nu.now)} kcal${nu.now.protein ? `, protein ${nu.now.protein} g` : ""}, since ${day(nu.now.from)}.` : "No calorie or protein targets are set in the app, so the logs can't be compared with one."}
            {client.nutrition_phase ? ` Nutrition phase: ${client.nutrition_phase}.` : ""}
          </p>
        </div>
        <More href={`${base}&view=details`}>Change the targets or the nutrition phase</More>
      </Step>

      <Step n={4} title="Goals" aside={!ready || !rows.goals.length ? undefined : goalsLeft ? `${goalsLeft} to decide` : "Reviewed"} warn={goalsLeft > 0}>
        {rows.goals.length ? <ReviewChecklist goals={rows.goals} challenges={[]} part="goals" /> : <p className="text-sm text-muted">No measured goals are live, so there is nothing to decide here.</p>}
        <More href={`${base}&view=overview`}>Add or edit goals</More>
      </Step>

      <Step n={5} title="Challenges" aside={!ready || !rows.challenges.length ? undefined : challengesLeft ? `${challengesLeft} to decide` : "Reviewed"} warn={challengesLeft > 0}>
        {rows.challenges.length ? <ReviewChecklist goals={[]} challenges={rows.challenges} part="challenges" /> : <p className="text-sm text-muted">Nothing under &quot;Working through&quot; at the moment.</p>}
        <More href={`${base}&view=overview`}>Add or edit challenges</More>
      </Step>

      <Step n={6} ai={aiStep("cardio")} title="Cardio" aside={ca.of ? `${ca.done} of ${ca.of} sessions` : undefined} warn={ca.of > 0 && ca.done / ca.of < 0.6}>
        {ca.rows.length ? (
          ca.rows.map((r) => (
            <div key={r.key} className="flex flex-col gap-1.5">
              <div>
                <p className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 font-medium text-ink">{r.mode}</span>
                  <span className="shrink-0 text-xs text-muted">{r.done} of {r.of} done</span>
                </p>
                {r.intensity && <p className="line-clamp-2 text-xs text-muted" title={r.intensity}>{r.intensity}</p>}
                {r.zone && <p className="text-xs text-muted">{/^Zone/.test(r.zone.label) ? `${r.zone.label} for this client is ${r.zone.lo} to ${r.zone.hi} bpm (maximum ${ca.maxHr}).` : `Asked for: ${r.zone.label}.`}</p>}
              </div>
              <Weeks fixed head={["Week", "Planned", "Done"]} rows={r.cells.map((c) => ({ key: c.week, label: `W${c.week}`, open: c.open, cells: [c.planned ?? <span className="text-muted">–</span>, cardioDone(c)] }))} />
              {(r.amount.of > 0 || r.amount.unchecked > 0 || r.inZone.of > 0) && (
                <p className="text-xs text-muted">
                  {[
                    r.amount.of ? `The planned amount was done in ${r.amount.full} of ${r.amount.of} session${s(r.amount.of)}` : null,
                    r.amount.unchecked ? `${r.amount.unchecked} logged without the ${r.amount.kind === "km" ? "distance" : "time"}, so the amount can't be checked` : null,
                    r.inZone.of ? `heart rate was in the zone in ${r.inZone.in} of ${r.inZone.of}${r.inZone.above ? `, above it in ${r.inZone.above}` : ""}${r.inZone.below ? `, below it in ${r.inZone.below}` : ""}` : null,
                  ]
                    .filter(Boolean)
                    .join("; ")
                    .replace(/^./, (x) => x.toUpperCase())}
                  .
                </p>
              )}
              <p className={`text-sm ${r.trend.verdict === "worse" ? AMBER : r.trend.verdict === "unknown" ? "text-muted" : "text-ink"}`}>
                <span className="font-medium">{r.trend.verdict === "fitter" ? "Working: " : r.trend.verdict === "worse" ? "Going the wrong way: " : r.trend.verdict === "same" ? "Holding steady: " : ""}</span>
                {r.trend.text}
              </p>
              <Suggestion call={r.call} why={r.why} />
            </div>
          ))
        ) : (
          <p className="text-sm text-muted">No cardio in this phase&apos;s plans.</p>
        )}
        {ca.extra > 0 && <p className="text-xs text-muted">{ca.extra} more session{s(ca.extra)} logged outside the plan.</p>}
        {cardioSaid && (
          <p className="text-sm text-ink">
            <span className="text-muted">Their check-in{cardioSaid.week ? ` (W${cardioSaid.week})` : ""}: </span>
            <span className="line-clamp-3" title={cardioSaid.text}>{cardioSaid.text}</span>
          </p>
        )}
        {ca.rows.length > 0 && ca.maxHr == null && ca.rows.some((r) => /zone\s*[1-5]/i.test(r.intensity ?? "")) && <p className="text-xs text-muted">No date of birth on file, so heart rate can&apos;t be checked against the zone.</p>}
        {ca.rows.length > 0 && <p className="text-xs text-muted">The decision for each session (maintain or progress, and its four weekly lines) is made in the next-phase plan.</p>}
      </Step>

      <Step
        n={7} ai={aiStep("mobility")}
        title="Mobility"
        aside={(mo.unchanged ?? 0) >= PHASE_LENGTH ? `Unchanged ${mo.atLeast ? `${mo.unchanged}+` : mo.unchanged} weeks` : mo.rating !== "unknown" ? RATING_LABEL[mo.rating] : undefined}
        warn={(mo.unchanged ?? 0) >= PHASE_LENGTH || mo.rating === "not"}
      >
        {mo.routine.length ? (
          <p className={`text-sm ${(mo.unchanged ?? 0) >= PHASE_LENGTH ? AMBER : "text-ink"}`}>
            {mo.routine.map((r) => `${r.set} (${r.drills} drill${s(r.drills)})`).join(", ")}. {mo.atLeast ? `Unchanged for at least ${mo.unchanged} weeks` : `Unchanged for ${mo.unchanged} week${s(mo.unchanged ?? 0)}${mo.since != null ? `, since week ${mo.since}` : ""}`}
            {(mo.unchanged ?? 0) >= PHASE_LENGTH ? ": due a progression (sets, reps, hold time or a harder drill)." : "."}
          </p>
        ) : (
          <p className="text-sm text-muted">No mobility routine in the plan.</p>
        )}
        {mo.weeks.some((w) => w.planned || w.done || w.answer) && (
          <Weeks
            fixed
            head={["Week", "Check-in: days done", "Ticked in the app"]}
            rows={mo.weeks.map((w) => ({
              key: w.week,
              label: `W${w.week}`,
              open: w.open,
              cells: [
                mobilityAnswer(w) ? <span key="a" className={w.score != null && w.score < PARTLY ? AMBER : ""}>{mobilityAnswer(w)}</span> : <span key="a" className="text-muted">{w.open ? "Not yet" : "No answer"}</span>,
                <span key="t" className="text-muted">{w.planned ? `${Math.min(w.done, w.planned)} of ${w.planned} days` : w.done ? `${w.done} day${s(w.done)}` : "–"}</span>,
              ],
            }))}
          />
        )}
        {mo.weeks.some((w) => w.answer || w.days != null) && (
          <p className="text-xs text-muted">
            The check-in is what counts: most clients tick mobility in the app only now and then.
            {mo.weeks.some((w) => w.days == null && w.answer) ? " Done, Partly and Not done are from check-ins sent before it asked for the number of days." : ""}
          </p>
        )}
        {mo.pain.length > 0 && (
          <div>
            <Label>Weekly pain score (0 to 10)</Label>
            <ul className="mt-1 flex flex-col gap-1 text-sm text-ink">
              {mo.pain.map((t) => (
                <li key={t.question}>
                  <span className="line-clamp-2 text-muted" title={t.question}>{t.question}</span>
                  {t.points.map((x) => `W${x.week}: ${x.score}`).join(" → ")}
                </li>
              ))}
            </ul>
          </div>
        )}
        {mo.flexibility.length > 0 && (
          <div>
            <Label>Flexibility tests</Label>
            <ul className="mt-1 flex flex-col gap-1 text-sm">
              {mo.flexibility.map((f) => (
                <li key={f.test}>
                  <span className="text-ink">{f.test}: </span>
                  {f.last ? (
                    <>
                      <span className="text-muted">{f.first.value}</span> → <span className="font-medium text-ink">{f.last.value}</span>
                      <span className="text-xs text-muted"> ({day(f.first.on)} to {day(f.last.on)})</span>
                    </>
                  ) : (
                    <>
                      <span className="text-ink">{f.first.value}</span>
                      <span className="text-xs text-muted"> ({day(f.first.on)}, not repeated yet)</span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {mobilitySaid && (
          <p className="text-sm text-ink">
            <span className="text-muted">Their check-in{mobilitySaid.week ? ` (W${mobilitySaid.week})` : ""}: </span>
            <span className="line-clamp-3" title={mobilitySaid.text}>{mobilitySaid.text}</span>
          </p>
        )}
        {mo.routine.length > 0 && <Suggestion call={mo.call} why={mo.why} />}
      </Step>

      <Step n={8} ai={aiStep("tests")} title="Tests" aside={rt.aside} warn={rt.warn}>
        <p className={`text-sm ${rt.warn ? AMBER : "text-ink"}`}>{rt.text}</p>
        <p className="text-xs text-muted">Retests fall in Week 4 of every third phase, about every 12 weeks.</p>
        {assessments.length > 0 && <TestsCard client={client} assessments={assessments} coach skip={["Bloods"]} bare />}
        <More href={`${base}&view=overview`}>Blood tests, scans and the timeline</More>
      </Step>

      <Step n={9} ai={aiStep("health")} title="Health and profile" aside={!health.length ? undefined : stale ? `${stale} to confirm` : "Confirmed"} warn={stale > 0}>
        <div>
          <Label>Health register</Label>
          <ReviewHealth items={health} />
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted">Level</dt>
            <dd className="font-medium text-ink">{level ?? "Not set"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Sessions a week</dt>
            <dd className="font-medium text-ink">{lastWeek ? `${lastWeek.sessions.length} resistance${lastWeek.cardio_prescriptions.length ? `, ${lastWeek.cardio_prescriptions.length} cardio` : ""}` : "–"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Main goal</dt>
            <dd className="line-clamp-2 font-medium text-ink">{client.main_goal ?? "Not set"}</dd>
          </div>
        </dl>
        <div>
          <Label>Life events in the next 4 weeks</Label>
          {upcoming.length ? (
            <ul className="mt-1 flex flex-col gap-1 text-sm text-ink">
              {upcoming.map((e) => (
                <li key={e.id}>
                  {KIND_NAME[e.kind] ?? e.kind}: {e.label} <span className="text-xs text-muted">({day(e.starts_on)}{e.ends_on && e.ends_on !== e.starts_on ? ` to ${day(e.ends_on)}` : ""}{e.status === "suggested" ? ", suggested" : ""})</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-muted">None on file.</p>
          )}
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          <More href={`${base}&view=notes`}>Edit the health register</More>
          <More href={`${base}&view=details`}>Change level</More>
          <More href={`${base}&view=overview`}>Add a life event</More>
        </div>
      </Step>

      <Step n={10} ai={structure.length || savedPlan ? null : aiNext} title={`Next phase: the plan from week ${planFromWeek}`} aside={planAside}>
        {structure.length || savedPlan ? (
          <PhasePlan
            key={savedPlan ? `${savedPlan.id}-${savedPlan.position}` : `new-${planFromWeek}`}
            clientId={clientId}
            unit={unit}
            ready={planReady}
            fromWeek={planFromWeek}
            refTitle={refSpan?.title ?? null}
            running={planningAhead}
            level={level}
            phaseType={phaseTypeOf(sourceWeek?.phase_label)}
            current={structure}
            cardio={planCardio}
            mobility={{ aim: mo.call === "progress" ? "progress" : "keep", note: "" }}
            hasMobility={mo.routine.length > 0}
            figures={figures}
            templates={templates}
            saved={savedPlan}
            retest={retestLine}
            draft={planDraft}
            advice={advice}
          />
        ) : (
          <p className="text-sm text-muted">No sessions in the latest week to plan from.</p>
        )}
      </Step>

      <section id="step-11" className="scroll-mt-24">
        <div className="flex items-center gap-3 px-4 py-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy text-xs font-semibold text-white">11</span>
          <h2 className="text-sm font-semibold text-ink">Targets and note for the next phase</h2>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          <ProfileReviewCard
            clientId={clientId}
            draft={review as AiDraft<ProfileReview> | null}
            currentBlock={latestBlock != null ? { fromWeek: latestBlock, items: p.blockTargets.filter((t) => t.from_week === latestBlock).map((t) => ({ id: t.id, description: t.description, status: t.status })) } : null}
            nextFromWeek={nextTargetsFrom}
            due={!!due}
            goals={ready ? rows.goals : []}
            challenges={ready ? rows.challenges : []}
            newBlock={!!due}
            checklist={false}
            title="AI draft"
          />
          <div className="flex flex-col gap-3">
          <PhaseNoteEditor clientId={clientId} fromWeek={nextTargetsFrom} saved={savedNote} drafted={ai?.phase_note?.trim() || null} live={weeks.some((w) => w.week_number === nextTargetsFrom)} ready={!noteRes.error} />
          <BlockTargetsEditor
            clientId={clientId}
            defaultFromWeek={latestBlock ?? nextBlockStart}
            blocks={Array.from(new Set(p.blockTargets.map((t) => t.from_week))).sort((a, b) => b - a).map((fw) => ({ fromWeek: fw, items: p.blockTargets.filter((t) => t.from_week === fw) }))}
            suggestedNewBlock={due ? due.nextFromWeek : null}
            undecided={goalsLeft + challengesLeft}
          />
          </div>
        </div>
      </section>
    </div>
  );
}
