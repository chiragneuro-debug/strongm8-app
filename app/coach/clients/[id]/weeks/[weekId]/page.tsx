import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCoachClient, getFullWeek, getProgram, getTargets, getWeekLogs } from "@/lib/coach";
import { buildLastWeek, weeklyWeights, type LastWeek } from "@/lib/last-week";
import type { EditableWeek, PrevWeekForCompare } from "@/lib/program-actions";
import WeekEditor from "@/components/coach/week-editor";
import type { AiDraft } from "@/components/coach/ai";
import type { WeekReview } from "@/lib/ai/tasks";
import type { DisplayEntry } from "@/lib/ai/coach-chat";
import { asQuestions } from "@/lib/checkin";
import { exerciseHistory } from "@/lib/exercise-history";
import { bodyWeightCounted } from "@/lib/logged-weight";
import type { PWeight } from "@/lib/progress-calc";
import { formComments, formStatuses } from "@/lib/form-checks";
import { videoKey } from "@/lib/video";
import { clientPhase, phaseSpan } from "@/lib/phase-reviews";
import { inOrder, loadPlanPhase, planView } from "@/lib/plan-week";
import { todayIn } from "@/lib/program";
import { addDays } from "@/lib/pause";
import { fmtWhen } from "@/lib/booking";

// Midnight at the start of a date (YYYY-MM-DD) in a timezone, as a UTC timestamp
function midnightIn(date: string, timeZone: string) {
  const guess = Date.parse(`${date}T00:00:00Z`);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(guess).map((x) => [x.type, x.value]));
  const shown = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
  return guess - (shown - guess);
}

export default async function WeekEditorPage({ params }: { params: { id: string; weekId: string } }) {
  const [client, week] = await Promise.all([getCoachClient(params.id), getFullWeek(params.weekId)]);
  if (!client || !week) notFound();
  const supabase = createClient();
  const { weeks } = await getProgram(client.id);
  const prevRow = [...weeks].reverse().find((w) => w.week_number < week.week_number);
  const prevWeek = prevRow ? await getFullWeek(prevRow.id) : null;

  const [{ data: library }, { data: notes }, { data: template }, loggedRes, { data: aiReview }, { data: reviewChat }, { data: askRow }, phase, planPhase] = await Promise.all([
    supabase.from("exercise_library").select("id, name, pattern, movement, video_url, library_tab").order("name"),
    supabase.from("coach_notes").select("id, body").eq("week_id", week.id).eq("kind", "suggestion").is("resolved_at", null),
    week.template_id ? supabase.from("templates").select("name").eq("id", week.template_id).maybeSingle() : Promise.resolve({ data: null }),
    (() => {
      const ids = week.sessions.flatMap((s) => s.exercise_prescriptions.map((e) => e.id));
      return ids.length
        ? supabase.from("logged_sets").select("exercise_prescription_id").in("exercise_prescription_id", ids)
        : Promise.resolve({ data: [] as { exercise_prescription_id: string }[] });
    })(),
    supabase.from("ai_drafts").select("id, status, payload, error, created_at").eq("week_id", week.id).eq("kind", "week_plan").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    // The "Discuss with AI" chat for this draft (none until migration 0035 has run)
    supabase.from("coach_ai_chats").select("id, display").eq("week_id", week.id).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("weeks").select("ask_to_book").eq("id", week.id).maybeSingle(),
    // A phase that has closed with its review still to do (lib/phase-clock.ts)
    week.status === "live" ? Promise.resolve(null) : clientPhase(supabase, client.id, client.timezone).catch(() => null),
    // The saved phase plan's block for this week, if it has one (none before migration 0053)
    loadPlanPhase(supabase, client.id, week.week_number).catch(() => null),
  ]);
  // Calls this week, for the "ask to book a call" tick: the client's current live
  // week (from its start date), else Monday to Sunday, in their timezone
  let callsThisWeek: { had: string[]; booked: string[] } | null = null;
  if (week.status !== "live") {
    const tz = client.timezone || "Asia/Kolkata";
    const today = todayIn(tz);
    const current = [...weeks].reverse().find((x) => x.status === "live" && x.start_date && x.start_date <= today && today < addDays(x.start_date, 7));
    const from = current?.start_date ?? addDays(today, -((new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7));
    const start = new Date(midnightIn(from, tz)).toISOString();
    const end = new Date(midnightIn(addDays(from, 7), tz)).toISOString();
    const now = new Date().toISOString();
    const [{ data: bk }, { data: cn }] = await Promise.all([
      supabase.from("bookings").select("starts_at, ends_at").eq("client_id", client.id).eq("status", "booked").gte("starts_at", start).lt("starts_at", end).order("starts_at"),
      supabase.from("call_notes").select("call_at").eq("client_id", client.id).gte("call_at", start).lt("call_at", end),
    ]);
    const rows = (bk ?? []) as { starts_at: string; ends_at: string }[];
    const had = rows.filter((b) => b.starts_at <= now).map((b) => b.starts_at);
    // Calls with Gemini notes but no booking in the app (an hour either side counts as the same call)
    for (const n of (cn ?? []) as { call_at: string }[])
      if (!had.some((h) => Math.abs(Date.parse(h) - Date.parse(n.call_at)) < 3600000)) had.push(n.call_at);
    const booked = rows.filter((b) => b.starts_at > now).map((b) => b.starts_at);
    const fmt = (iso: string) => fmtWhen(iso, "Asia/Kolkata");
    callsThisWeek = { had: had.sort().map(fmt), booked: booked.map(fmt) };
  }

  // Each exercise beside the plan's column for this week (lib/plan-week.ts)
  const plan = planPhase ? planView(planPhase, week.week_number, inOrder(week.sessions)) : null;
  // This draft starts the next phase while the last one's review is waiting
  const reviewFirst = phase?.due && week.week_number >= phase.due.nextFromWeek ? phase.due : null;

  // History pop-up: each exercise over the last 4 live weeks before this one
  const histWeeks = weeks.filter((x) => x.status === "live" && x.week_number < week.week_number).slice(-4);
  const { data: histSessions } = histWeeks.length
    ? await supabase.from("sessions").select("week_id, exercise_prescriptions ( id, exercise_name, prescribed_weight, added_by_client )").in("week_id", histWeeks.map((x) => x.id))
    : { data: [] };
  const hs = (histSessions ?? []) as { week_id: string; exercise_prescriptions: { id: string; exercise_name: string; prescribed_weight: string | null; added_by_client: boolean }[] }[];
  const histIds = hs.flatMap((s) => s.exercise_prescriptions.map((e) => e.id));
  const { data: histSets } = histIds.length
    ? await supabase.from("logged_sets").select("exercise_prescription_id, reps_logged, weight_logged, weight_unit, duration_seconds, session_date").in("exercise_prescription_id", histIds)
    : { data: [] };
  // What the client did in the last live week, for the panels beside the editor
  const lastRow = histWeeks[histWeeks.length - 1];
  let lastWeek: LastWeek | null = null;
  if (lastRow) {
    const lastFull = prevWeek?.id === lastRow.id ? prevWeek : await getFullWeek(lastRow.id);
    if (lastFull) {
      const chartWeeks = weeks.filter((x) => x.status === "live" && x.week_number <= lastRow.week_number && x.start_date).slice(-8);
      const from = chartWeeks[0]?.start_date;
      const [logs, targets, { data: wRows }] = await Promise.all([
        getWeekLogs(client.id, lastFull),
        getTargets(client.id),
        from
          ? supabase.from("weight_logs").select("log_date, weight").eq("client_id", client.id).gte("log_date", from).order("log_date")
          : Promise.resolve({ data: [] as { log_date: string; weight: number }[] }),
      ]);
      lastWeek = buildLastWeek(lastFull, logs, targets as LastWeek["targets"], weeklyWeights(chartWeeks, (wRows ?? []) as { log_date: string; weight: number }[]), client.weight_unit ?? "kg");
    }
  }

  // Form checks: each exercise's latest review, and what they've done before (a new exercise asks for a video)
  const earlier = new Set(weeks.filter((x) => x.week_number < week.week_number).map((x) => x.id));
  // Every earlier week, and every live one: the live weeks say which pull-ups count body weight (lib/logged-weight.ts)
  const known = weeks.filter((x) => earlier.has(x.id) || x.status === "live");
  type KnownSession = { week_id: string; order_index: number; exercise_prescriptions: { id: string; exercise_name: string; order_index: number; prescribed_weight: string | null }[] };
  const [forms, formNotes, { data: knownEx }, { data: weighIns }] = await Promise.all([
    formStatuses(supabase, client.id),
    formComments(supabase, client.id),
    known.length
      ? supabase.from("sessions").select("week_id, order_index, exercise_prescriptions ( id, exercise_name, order_index, prescribed_weight )").in("week_id", known.map((x) => x.id))
      : Promise.resolve({ data: [] }),
    histIds.length ? supabase.from("weight_logs").select("log_date, weight, unit").eq("client_id", client.id).order("log_date", { ascending: false }).limit(1000) : Promise.resolve({ data: [] }),
  ]);
  const knownSessions = (knownEx ?? []) as unknown as KnownSession[];
  const doneBefore = Array.from(new Set(knownSessions.filter((s) => earlier.has(s.week_id)).flatMap((s) => s.exercise_prescriptions.map((e) => videoKey(e.exercise_name)))));

  const history = exerciseHistory(
    histWeeks.map((x) => ({ week_number: x.week_number, exercises: hs.filter((s) => s.week_id === x.id).flatMap((s) => s.exercise_prescriptions) })),
    (histSets ?? []) as Parameters<typeof exerciseHistory>[1],
    (client.weight_unit as "kg" | "lb") ?? "kg",
    {
      weights: (weighIns ?? []) as PWeight[],
      counted: bodyWeightCounted(known.filter((x) => x.status === "live").map((x) => ({ week_number: x.week_number, sessions: knownSessions.filter((s) => s.week_id === x.id) }))),
    }
  );

  const editable: EditableWeek = {
    id: week.id,
    week_number: week.week_number,
    phase_label: week.phase_label,
    start_date: week.start_date,
    concerns: week.concerns,
    warmup_notes: week.warmup_notes,
    important_instructions: week.important_instructions,
    client_note: week.client_note,
    checkin_questions: asQuestions(week.checkin_questions),
    sessions: week.sessions.map((s) => ({
      id: s.id, label: s.label, order_index: s.order_index, warmup: s.warmup, cooldown: s.cooldown,
      // Exercises the client added while logging stay out of the editor (shown in the week review instead)
      exercises: s.exercise_prescriptions.filter((e) => !e.added_by_client).map(({ session_id: _sid, added_by_client: _a, ...e }) => ({ ...e, set_plan: e.set_plan ?? null, warmup_sets: e.warmup_sets ?? [], superset: e.superset ?? null })),
    })),
    schedule: Array.from({ length: 7 }, (_, i) => {
      const d = week.schedule.find((x) => x.day_number === i + 1);
      return { day_number: i + 1, mobility_set: d?.mobility_set ?? null, session_id: d?.session_id ?? null };
    }),
    cardio: week.cardio.map((c) => ({ ...c })),
    mobility: week.mobility.map((m) => ({ ...m })),
  };

  const prev: PrevWeekForCompare = prevWeek
    ? {
        exercises: prevWeek.sessions.flatMap((s, si) =>
          s.exercise_prescriptions.map((e) => ({
            session_index: si, template_slot: e.template_slot, exercise_name: e.exercise_name,
            prescribed_sets: e.prescribed_sets, prescribed_reps: e.prescribed_reps, prescribed_weight: e.prescribed_weight,
          }))
        ),
        cardio: prevWeek.cardio.map((c) => ({ day_number: c.day_number, mode: c.mode, duration: c.duration })),
        mobility: prevWeek.mobility.map((m) => ({ set_label: m.set_label, exercise_name: m.exercise_name, sets: m.sets, reps: m.reps })),
      }
    : null;

  return (
    <>
      <Link href={`/coach/clients/${client.id}?tab=program`} className="text-sm font-medium text-navy">
        ← {client.name}
      </Link>
      {reviewFirst && (
        <div className="mt-3 rounded-r-xl border-l-4 border-amber bg-amber-tint px-3 py-2 text-sm text-ink">
          <b>Phase review due.</b> {reviewFirst.title} ({phaseSpan(reviewFirst)}) has finished, and this week starts the next phase. Do the review first, so this plan follows what you decide.{" "}
          <Link href={`/coach/clients/${client.id}?tab=profile&view=review`} className="font-semibold text-navy">
            Open the phase review →
          </Link>
        </div>
      )}
      <WeekEditor
        clientId={client.id}
        clientName={client.name}
        status={week.status}
        templateName={(template as { name: string } | null)?.name ?? null}
        templateWeek={week.template_week}
        initial={editable}
        prev={prev}
        prevWeekNumber={prevWeek?.week_number ?? null}
        library={library ?? []}
        draftNotes={(notes ?? []) as { id: string; body: string }[]}
        loggedExerciseIds={Array.from(new Set((loggedRes.data ?? []).map((r) => r.exercise_prescription_id)))}
        aiReview={aiReview as AiDraft<WeekReview> | null}
        history={history}
        historyWeeks={histWeeks.map((x) => x.week_number)}
        unit={client.weight_unit}
        lastWeek={lastWeek}
        forms={forms}
        formNotes={formNotes}
        phaseWeeksList={weeks.map((x) => ({ id: x.id, week_number: x.week_number, phase_label: x.phase_label }))}
        doneBefore={doneBefore}
        callsThisWeek={callsThisWeek}
        askToBook={!!(askRow as { ask_to_book?: boolean } | null)?.ask_to_book}
        reviewChat={reviewChat as { id: string; display: DisplayEntry[] } | null}
        plan={plan}
      />
    </>
  );
}
