import "server-only";
import { clockDay, phaseClock } from "@/lib/phase-clock";
import { missingText, retestRound } from "@/lib/retest";
import { clientRetestAssessments } from "@/lib/retest-data";
import { answerText, asAnswers, asQuestions } from "@/lib/checkin";
import type { Admin } from "@/lib/supabase/admin";
import { formComments, videoExercise } from "@/lib/form-checks";
import { phaseWeeks } from "@/lib/phase-week";
import { cardioFromPlan, followsPlan, inOrder, loadPlanPhase, plannedText, planView } from "@/lib/plan-week";

// Gathers one client's data into plain text for Claude: who they are, their
// restrictions and goals, the last few weeks of plan vs what they logged,
// check-ins, weight and food, recent chat and coach notes. Coach-only data
// (notes, health register) goes to Claude but never to the client.

type Ex = { id: string; pattern: string | null; exercise_name: string; prescribed_sets: number | null; prescribed_reps: string | null; prescribed_weight: string | null; prescribed_rest: string | null; order_index: number; added_by_client?: boolean; coach_suggestion?: string | null; template_slot?: string | null;
  set_plan?: { reps: string | null; weight: string | null }[] | null; warmup_sets?: { reps: string | null; weight: string | null }[] | null; superset?: string | null; rep_test?: boolean; record_video?: boolean; video_reason?: string | null };
type Sess = { id: string; label: string; order_index: number; exercise_prescriptions: Ex[] };
type Cardio = { id: string; day_number: number | null; mode: string; type: string | null; duration: string | null; work_rest: string | null; intensity: string | null; order_index: number };
type Mob = { id: string; set_label: string; exercise_name: string; sets: number | null; reps: string | null; order_index: number };
export type WeekFull = {
  id: string; week_number: number; phase_label: string | null; status: string; start_date: string | null; concerns: string | null;
  client_note: string | null; template_week: number | null; template_id: string | null; checkin_questions: unknown;
  sessions: Sess[]; cardio_prescriptions: Cardio[]; mobility_prescriptions: Mob[]; schedule_days: { day_number: number; session_id: string | null; mobility_set: string | null }[];
};

const WEEK_SELECT =
  "id, week_number, phase_label, status, start_date, concerns, client_note, template_week, template_id, checkin_questions, sessions ( id, label, order_index, exercise_prescriptions ( id, pattern, exercise_name, prescribed_sets, prescribed_reps, prescribed_weight, prescribed_rest, order_index, added_by_client, coach_suggestion, template_slot, set_plan, warmup_sets, superset, rep_test, record_video, video_reason ) ), cardio_prescriptions ( id, day_number, mode, type, duration, work_rest, intensity, order_index ), mobility_prescriptions ( id, set_label, exercise_name, sets, reps, order_index ), schedule_days ( day_number, session_id, mobility_set )";

const byOrder = <T extends { order_index: number }>(a: T, b: T) => a.order_index - b.order_index;
const d = (iso: string) => iso.slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString();

// Times and dates the AI sees are in Chirag's time zone (IST), so whatever it
// writes ("ask on Thursday's 6:30 pm call") matches his calendar.
const COACH_TZ = "Asia/Kolkata";
export const istWhen = (iso: string | number | Date) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: COACH_TZ, weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)) + " IST";
const istDate = (iso: string | number | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: COACH_TZ }).format(new Date(iso));
export const istToday = () => istDate(new Date());
const age = (dob: string | null) => (dob ? Math.floor((Date.now() - Date.parse(dob)) / (365.25 * 86400000)) : null);
const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
type Target = { reps: string | null; weight: string | null };
const fmtTargets = (xs: Target[], e: Ex) => xs.map((t, i) => `S${i + 1} ${t.reps ?? e.prescribed_reps ?? "?"}${(t.weight ?? e.prescribed_weight) ? ` @ ${t.weight ?? e.prescribed_weight}` : ""}`).join("; ");
/** Set-by-set targets, warm-ups and superset, when the exercise has them */
const extras = (e: Ex) =>
  [
    e.set_plan?.length ? `SET BY SET: ${fmtTargets(e.set_plan, e)}` : null,
    e.warmup_sets?.length ? `warm-up: ${e.warmup_sets.map((w) => `${w.reps ?? "?"}${w.weight ? ` @ ${w.weight}` : ""}`).join("; ")}` : null,
    e.superset ? `superset ${e.superset}` : null,
  ].filter(Boolean).join(" | ");

export async function loadWeeks(admin: Admin, clientId: string) {
  const { data: prog } = await admin.from("programs").select("id").eq("client_id", clientId).eq("is_active", true).maybeSingle();
  if (!prog) return [] as WeekFull[];
  const { data, error } = await admin.from("weeks").select(WEEK_SELECT).eq("program_id", prog.id).order("week_number");
  if (error) throw new Error(`Couldn't load the program weeks: ${error.message}`);
  const weeks = (data ?? []) as unknown as WeekFull[];
  for (const w of weeks) {
    w.sessions.sort(byOrder);
    for (const s of w.sessions) s.exercise_prescriptions.sort(byOrder);
    w.cardio_prescriptions.sort(byOrder);
    w.mobility_prescriptions.sort(byOrder);
    w.schedule_days.sort((a, b) => a.day_number - b.day_number);
  }
  return weeks;
}

export type ContextOpts = {
  /** The live week the draft is about (default: the latest live week). */
  focusWeekId?: string;
  /** How many live weeks of plan-vs-log detail to include, ending at the focus week. */
  weeksBack?: number;
  /** A draft week to show with its item ids (for the week review). */
  draftWeekId?: string;
  /** Include the exercise library names (for swaps). */
  library?: boolean;
};

export async function buildContext(admin: Admin, clientId: string, opts: ContextOpts = {}) {
  const { data: c, error: cErr } = await admin
    .from("clients")
    .select("id, name, status, phase, training_status, nutrition_phase, current_week, weight_unit, timezone, date_of_birth, sex, target_weight, main_goal, start_date, profession, location")
    .eq("id", clientId)
    .single();
  if (cErr) throw new Error(`Couldn't load the client: ${cErr.message}`);
  if (!c) throw new Error("Client not found.");

  const weeks = await loadWeeks(admin, clientId);
  const live = weeks.filter((w) => w.status === "live");
  const focus = live.find((w) => w.id === opts.focusWeekId) ?? live[live.length - 1] ?? null;
  const shown = focus ? live.filter((w) => w.week_number <= focus.week_number).slice(-(opts.weeksBack ?? 4)) : [];
  const draft = opts.draftWeekId ? weeks.find((w) => w.id === opts.draftWeekId) ?? null : null;

  const exIds = shown.flatMap((w) => w.sessions.flatMap((s) => s.exercise_prescriptions.map((e) => e.id)));
  const weekIds = shown.map((w) => w.id);
  const since = shown[0]?.start_date ?? d(daysAgo(35));

  const [restr, goals, blocks, targets, sets, completions, cardioLogs, mobLogs, feedback, weights, food, msgs, notes, retest, bookings, lib, tpl, events, callNotes, verdicts, replies, breaks] = await Promise.all([
    admin.from("health_restrictions").select("id, condition, status, programming_notes, last_confirmed").eq("client_id", clientId).neq("status", "Resolved"),
    admin.from("goal_entries").select("id, description, evidence, target_value, status, horizon, category, created_at, metric, metric_ref, start_value, target_num, unit, start_date, due_date, closed_on, outcome").eq("client_id", clientId).is("closed_on", null).is("outcome", null).order("created_at", { ascending: false }).limit(20),
    admin.from("block_targets").select("id, from_week, description, status").eq("client_id", clientId).order("from_week", { ascending: false }).limit(16),
    admin.from("nutrition_targets").select("effective_from, goal, calories_min, calories_max, protein_g, protein_max, fat_min, fat_max, fiber_g, fiber_max, carbs_g, carbs_max, notes").eq("client_id", clientId).order("effective_from", { ascending: false }).limit(1),
    exIds.length
      ? admin.from("logged_sets").select("exercise_prescription_id, set_number, reps_logged, weight_logged, weight_unit, rir_logged, duration_seconds, notes, session_date").in("exercise_prescription_id", exIds)
      : Promise.resolve({ data: [] }),
    admin.from("session_completions").select("session_id").eq("client_id", clientId),
    admin.from("cardio_logs").select("cardio_prescription_id, log_date, mode, duration_minutes, distance_km, avg_heart_rate, speed_kmh, notes").eq("client_id", clientId).gte("log_date", since).order("log_date"),
    admin.from("mobility_logs").select("week_id, log_date, set_label, completed, notes").eq("client_id", clientId).gte("log_date", since),
    weekIds.length ? admin.from("weekly_feedback").select("*").eq("client_id", clientId).in("week_id", weekIds) : Promise.resolve({ data: [] }),
    admin.from("weight_logs").select("log_date, weight, unit").eq("client_id", clientId).gte("log_date", d(daysAgo(42))).order("log_date"),
    admin.from("nutrition_logs").select("log_date, calories, protein, carbs, fat, fiber").eq("client_id", clientId).gte("log_date", d(daysAgo(14))).order("log_date"),
    admin.from("messages").select("sender, body, created_at, media_upload_id, reply_to_media_id, about:media_uploads!reply_to_media_id ( caption, form_exercise )").eq("client_id", clientId).not("body", "is", null).gte("created_at", daysAgo(14)).order("created_at").limit(120),
    admin.from("coach_notes").select("id, kind, body, note_date, source, resolved_at").eq("client_id", clientId).order("note_date", { ascending: false }).limit(40),
    clientRetestAssessments(admin, clientId),
    admin.from("bookings").select("call_type, starts_at, status").eq("client_id", clientId).gte("starts_at", daysAgo(35)).order("starts_at"),
    opts.library ? admin.from("exercise_library").select("name, pattern, movement, library_tab").order("name") : Promise.resolve({ data: null }),
    draft?.template_id ? admin.from("templates").select("name, level, phase, days_per_week").eq("id", draft.template_id).maybeSingle() : Promise.resolve({ data: null }),
    admin.from("life_events").select("id, kind, label, starts_on, ends_on, status").eq("client_id", clientId).neq("status", "dismissed").gte("starts_on", d(daysAgo(180))).order("starts_on"),
    admin.from("call_notes").select("call_title, call_at, body").eq("client_id", clientId).gte("call_at", daysAgo(35)).order("call_at", { ascending: false }).limit(3),
    admin.from("media_uploads").select("caption, form_exercise, form_verdict, form_note, reviewed_at").eq("client_id", clientId).eq("kind", "form_video").not("form_verdict", "is", null).gte("reviewed_at", daysAgo(60)).order("reviewed_at").limit(60),
    formComments(admin, clientId, 60),
    admin.from("pauses").select("by_client, started_on, last_day, ended_on, outcome, restart_on, reason").eq("client_id", clientId).gte("started_on", d(daysAgo(365))).order("started_on"),
  ]);

  const names = ["health register", "goals", "block targets", "nutrition targets", "logged sets", "session completions", "cardio logs", "mobility logs", "check-ins", "weigh-ins", "food logs", "chat", "coach notes", "retest", "calls", "exercise library", "template", "life events", "call notes", "form reviews"];
  [restr, goals, blocks, targets, sets, completions, cardioLogs, mobLogs, feedback, weights, food, msgs, notes, retest, bookings, lib, tpl, events, callNotes, verdicts].forEach((r, i) => {
    const err = (r as { error?: { message: string } | null }).error;
    if (err) throw new Error(`Couldn't load ${names[i]}: ${err.message}`);
  });

  const phases = phaseWeeks(weeks);
  const L: string[] = [];
  const push = (s = "") => L.push(s);

  // --- Who
  push("## Client");
  push(`Name: ${c.name}${age(c.date_of_birth) != null ? `, age ${age(c.date_of_birth)}` : ""}${c.sex ? `, ${c.sex}` : ""}`);
  push(`Status: ${c.status}. Training level: ${c.training_status ?? "not set"}. Phase: ${c.phase ?? "not set"}. Nutrition phase: ${c.nutrition_phase ?? "not set"}.`);
  push(`Main goal: ${c.main_goal ?? "not set"}. Target weight: ${c.target_weight != null ? `${c.target_weight} ${c.weight_unit}` : "not set"}. Usual weight unit: ${c.weight_unit}.`);
  if (c.profession || c.location) push(`Profession: ${c.profession ?? "–"}. Location: ${c.location ?? "–"}.`);
  push(`Today: ${istToday()} (IST). Client's current week: ${c.current_week ?? "–"}.`);

  push("\n## Health register (never program around these; respect every one)");
  const rs = (restr.data ?? []) as { id: string; condition: string; status: string; programming_notes: string | null; last_confirmed: string | null }[];
  if (rs.length) for (const r of rs) push(`- ${r.condition} [${r.status}${r.last_confirmed ? `, confirmed ${r.last_confirmed}` : ""}; item id ${r.id}]${r.programming_notes ? `: ${clean(r.programming_notes)}` : ""}`);
  else push("- None recorded.");

  push("\n## Goals");
  type G = { id: string; description: string; target_value: string | null; status: string; horizon: string | null; category: string | null; evidence: string | null; metric: string | null; metric_ref: string | null; start_value: number | null; target_num: number | null; unit: string | null; start_date: string | null; due_date: string | null };
  // Closed goals (met, dropped, replaced) are left out. Once a client has measured goals, the old unmeasured ones are too.
  const liveGoals = (goals.data ?? []) as G[];
  const gs = liveGoals.some((g) => g.metric) ? liveGoals.filter((g) => g.metric) : liveGoals;
  for (const g of gs) {
    const measure = g.metric && g.metric !== "manual" ? `; measured by ${g.metric_ref ?? g.metric.replace("_", " ")}${g.start_value != null ? `, from ${g.start_value}` : ""}${g.target_num != null ? ` to ${g.target_num}` : ""}${g.unit ? ` ${g.unit}` : ""}${g.start_date ? `, set ${g.start_date}` : ""}${g.due_date ? `, due ${g.due_date}` : ""}` : g.due_date ? `; due ${g.due_date}` : "";
    push(`- [${g.status}${g.horizon ? `, ${g.horizon}-term` : ""}${measure}; goal id ${g.id}] ${clean(g.description)}${g.target_value ? ` (target ${g.target_value})` : ""}${g.evidence ? `. Evidence: ${clean(g.evidence)}` : ""}`);
  }
  if (!gs.length) push("- None recorded.");
  const bt = (blocks.data ?? []) as { id: string; from_week: number; description: string; status: string }[];
  if (bt.length) {
    const latest = bt[0].from_week;
    push(`4-week block targets from week ${latest}:`);
    for (const t of bt.filter((x) => x.from_week === latest)) push(`- [${t.status}; target id ${t.id}] ${clean(t.description)}`);
    const prevBlock = bt.find((x) => x.from_week < latest)?.from_week;
    if (prevBlock != null) {
      push(`Previous block (from week ${prevBlock}):`);
      for (const t of bt.filter((x) => x.from_week === prevBlock)) push(`- [${t.status}] ${clean(t.description)}`);
    }
  }

  const nt = (targets.data ?? [])[0] as Record<string, unknown> | undefined;
  push("\n## Nutrition target");
  push(nt ? `From ${nt.effective_from}: ${nt.goal ?? ""} calories ${nt.calories_min ?? "?"}–${nt.calories_max ?? "?"}, protein ${nt.protein_g ?? "?"}–${nt.protein_max ?? "?"} g, carbs ${nt.carbs_g ?? "?"}–${nt.carbs_max ?? "?"} g, fat ${nt.fat_min ?? "?"}–${nt.fat_max ?? "?"} g, fibre ${nt.fiber_g ?? "?"}–${nt.fiber_max ?? "?"} g${nt.notes ? `. ${clean(nt.notes as string)}` : ""}` : "None set.");

  // --- How they joined (onboarding and their first month): About you, health answers, Assessment #1 against norms, food log, recent workouts
  if (live.length <= 4) push(await onboardingSection(admin, clientId, { age: age(c.date_of_birth), sex: (c.sex as "male" | "female" | null) ?? null }));

  // --- Weeks: plan vs what was logged
  type SetRow = { exercise_prescription_id: string; set_number: number; reps_logged: number | null; weight_logged: number | null; weight_unit: string; rir_logged: number | null; duration_seconds: number | null; notes: string | null; session_date: string };
  const setsBy = new Map<string, SetRow[]>();
  for (const s of (sets.data ?? []) as SetRow[]) setsBy.set(s.exercise_prescription_id, [...(setsBy.get(s.exercise_prescription_id) ?? []), s]);
  const marked = new Set(((completions.data ?? []) as { session_id: string }[]).map((x) => x.session_id));
  type CardioLog = { cardio_prescription_id: string | null; log_date: string; mode: string | null; duration_minutes: number | null; distance_km: number | null; avg_heart_rate: number | null; speed_kmh: number | null; notes: string | null };
  const cl = (cardioLogs.data ?? []) as CardioLog[];
  const ml = (mobLogs.data ?? []) as { week_id: string | null; log_date: string; set_label: string | null; completed: boolean; notes: string | null }[];
  const fb = (feedback.data ?? []) as Record<string, unknown>[];

  const fmtSet = (s: SetRow, prescribedWeight?: string | null) =>
    `${s.duration_seconds ? `${s.duration_seconds}s` : `${s.reps_logged ?? "?"} reps`}${s.weight_logged != null ? ` × ${s.weight_logged} ${s.weight_unit}` : s.reps_logged != null && prescribedWeight && /\d/.test(prescribedWeight) ? ` × ${prescribedWeight} (weight left blank = the prescribed weight)` : ""}${s.rir_logged != null ? ` RIR ${s.rir_logged}` : ""}${s.notes ? ` ("${clean(s.notes)}")` : ""}`;

  for (const w of shown) {
    push(`\n## Week ${w.week_number} (live${w.start_date ? `, started ${w.start_date}` : ""}${phases.get(w.id) ? `, ${phases.get(w.id)!.title} of the phase` : w.phase_label ? `, ${w.phase_label}` : ""}${w.template_week ? `, template week ${w.template_week} of 4` : ""})`);
    if (w.concerns) push(`Concerns noted on the plan: ${clean(w.concerns)}`);
    const sched = w.schedule_days.map((s) => `D${s.day_number}: ${w.sessions.find((x) => x.id === s.session_id)?.label ?? "rest"}${s.mobility_set ? ` + mobility ${s.mobility_set}` : ""}`).join("; ");
    if (sched) push(`Schedule: ${sched}`);
    for (const s of w.sessions) {
      const total = s.exercise_prescriptions.filter((e) => !e.added_by_client).reduce((a, e) => a + (e.prescribed_sets ?? 0), 0);
      const logged = s.exercise_prescriptions.reduce((a, e) => a + (setsBy.get(e.id)?.length ?? 0), 0);
      push(`### ${s.label}: ${logged}/${total} sets logged${marked.has(s.id) ? ", marked complete by client" : ""}`);
      for (const e of s.exercise_prescriptions) {
        const ls = (setsBy.get(e.id) ?? []).sort((a, b) => a.set_number - b.set_number);
        const plan = e.added_by_client ? "ADDED BY CLIENT (not in plan)" : `${e.prescribed_sets ?? "?"} × ${e.prescribed_reps ?? "?"}${e.prescribed_weight ? ` @ ${e.prescribed_weight}` : ""}${e.prescribed_rest ? `, rest ${e.prescribed_rest}` : ""}`;
        const x = e.added_by_client ? "" : extras(e);
        push(`- ${e.pattern ? `[${e.pattern}] ` : ""}${e.exercise_name}: ${plan}${x ? ` | ${x}` : ""}`);
        push(ls.length ? `  logged ${ls[0].session_date}: ${ls.map((x) => `S${x.set_number} ${fmtSet(x, e.prescribed_weight)}`).join("; ")}` : "  not logged");
        if (e.rep_test) {
          // Reps-at-this-weight set: Epley 1RM from the last set, counting reps left in reserve
          const last = ls[ls.length - 1];
          const est = last?.weight_logged && last.reps_logged ? Math.round(last.weight_logged * (1 + (last.reps_logged + (last.rir_logged ?? 0)) / 30) * 10) / 10 : null;
          push(`  REP TEST (last set: as many good reps as possible, 1–2 short of failure)${est ? `: estimated 1RM ${est} ${last!.weight_unit} (Epley, reps + RIR)` : ": no usable last set yet"}`);
        }
      }
    }
    if (w.cardio_prescriptions.length) {
      push("### Cardio");
      for (const cp of w.cardio_prescriptions) {
        const logs = cl.filter((x) => x.cardio_prescription_id === cp.id);
        push(`- ${cp.day_number ? `Day ${cp.day_number} ` : ""}${cp.mode}: ${[cp.type, cp.duration, cp.work_rest, cp.intensity].filter(Boolean).join(", ")}`);
        push(logs.length ? logs.map((x) => `  logged ${x.log_date}: ${[x.duration_minutes != null ? `${x.duration_minutes} min` : null, x.distance_km != null ? `${x.distance_km} km` : null, x.avg_heart_rate ? `avg HR ${x.avg_heart_rate}` : null, x.speed_kmh ? `${x.speed_kmh} km/h` : null, x.notes ? `"${clean(x.notes)}"` : null].filter(Boolean).join(", ")}`).join("\n") : "  not logged");
      }
    }
    if (w.start_date) {
      const end = new Date(Date.parse(w.start_date) + 6 * 86400000).toISOString().slice(0, 10);
      const extra = cl.filter((x) => !x.cardio_prescription_id && x.log_date >= w.start_date! && x.log_date <= end);
      for (const x of extra) push(`- Unplanned cardio ${x.log_date}: ${x.mode ?? "?"} ${x.duration_minutes ?? "?"} min${x.avg_heart_rate ? `, avg HR ${x.avg_heart_rate}` : ""}`);
    }
    if (w.mobility_prescriptions.length) {
      push("### Mobility");
      for (const set of ["A", "B"]) {
        const items = w.mobility_prescriptions.filter((m) => m.set_label === set);
        if (!items.length) continue;
        const done = ml.filter((m) => m.week_id === w.id && m.set_label === set && m.completed).map((m) => m.log_date);
        push(`- Set ${set}: ${items.map((m) => `${m.exercise_name} ${m.sets ?? "?"}×${m.reps ?? "?"}`).join("; ")}. Done: ${done.length ? done.join(", ") : "not logged"}`);
      }
    }
    const f = fb.find((x) => x.week_id === w.id);
    if (f) {
      push("### Weekly check-in");
      const pairs: [string, string, string][] = [
        ["Resistance done", "resistance_done", "resistance_comment"],
        ["Cardio done", "cardio_done", "cardio_comment"],
        // Since 0054 the check-in gives the days mobility was done; older ones said yes, partly or no
        f.mobility_days != null ? ["Mobility: days done this week (0-7)", "mobility_days", "mobility_comment"] : ["Mobility done", "mobility_done", "mobility_comment"],
        ["Problems with exercises", "exercise_problems", "exercise_problems_comment"],
        ["Weight goal progress", "weight_goal_progress", "weight_goal_comment"],
        ["Performance (1-5)", "performance", "performance_comment"],
        ["Sleep (1-5)", "sleep", "sleep_comment"],
        ["Energy (1-5)", "energy", "energy_comment"],
        ...("supplements_taken" in f ? ([["Took prescribed supplements (none = none prescribed)", "supplements_taken", "supplements_comment"]] as [string, string, string][]) : []),
      ];
      for (const [label, k, ck] of pairs) push(`- ${label}: ${f[k] ?? "–"}${f[ck] ? ` ("${clean(f[ck] as string)}")` : ""}`);
      if (f.anything_else) push(`- Anything else: "${clean(f.anything_else as string)}"`);
      const ans = asAnswers(f.checkin_answers);
      for (const q of asQuestions(w.checkin_questions)) push(`- Personal question (id ${q.id}) "${clean(q.text)}": ${clean(answerText(q, ans[q.id]))}`);
    } else push("### Weekly check-in: not submitted");
  }

  // --- Draft week (the one being reviewed), with ids
  if (draft) {
    push(`\n## DRAFT Week ${draft.week_number} (not live; this is what you are reviewing)${phases.get(draft.id) ? `: ${phases.get(draft.id)!.title} of the phase (phases run in 4-week blocks; a longer phase is split into I, II, III ...)` : ""}`);
    // The phase plan's column for this week, when a saved plan covers it (lib/plan-week.ts; none before migration 0053)
    const planPhase = await loadPlanPhase(admin, clientId, draft.week_number).catch(() => null);
    const pv = planPhase ? planView(planPhase, draft.week_number, inOrder(draft.sessions)) : null;
    const planCardio = planPhase ? cardioFromPlan(planPhase, draft.week_number, draft.cardio_prescriptions) : null;
    if (pv) {
      push(`PHASE PLAN: this draft is Week ${pv.week} of 4 of the phase plan Chirag set at the phase review (${pv.phaseType}, weeks ${pv.fromWeek} to ${pv.toWeek}). Its sets, reps and rest were taken from the plan's column for this week, not copied from last week. Each exercise line ends with "plan:": the planned sets x reps, the load, the rest, and the aim (progress or maintain). A planned load with a % of est. 1RM was taken from the plan; "load from the logs" means the plan sets no load for this week and the app moved last week's load by the double-progression rule (its "rule check" says what moved and why). "plan: none" means the exercise is not in the plan and was copied from last week.`);
      if (pv.missing.length) push(`In the plan but not in this draft: ${pv.missing.join(", ")}.`);
      push(`Mobility in the plan: ${pv.mobility.aim === "progress" ? `progress it this phase${pv.mobility.note.trim() ? ` (${clean(pv.mobility.note)})` : ""}` : "keep the routine as it is this phase"}.`);
    } else if (tpl.data) {
      const t = tpl.data as { name: string; level: string; phase: string; days_per_week: number | null };
      push(`Template: ${t.name} (${t.level}, ${t.phase}${t.days_per_week ? `, ${t.days_per_week}-day` : ""}), template week ${draft.template_week ?? "–"} of 4. Sets/reps/rest already follow that template week.`);
    } else push("No template attached: sets/reps were copied from last week.");
    const planOf = (e: Ex) => {
      if (!pv) return "";
      const l = pv.lines[e.id];
      if (!l) return " | plan: none";
      // In another exercise's place the plan's load is for that other exercise
      const p = l.planExercise ? { ...l.planned, weight: null, pct: null } : l.planned;
      return ` | plan: ${l.planExercise ? `${l.planExercise} is planned in this place; ` : ""}${plannedText(p)}; ${l.aim}${followsPlan(e, p) ? "" : " (the draft differs here)"}`;
    };
    push("SET BY SET means Chirag planned each working set separately (S1, S2 ...); those per-set targets are what the client sees, and they override the plain reps/weight. Supersets (same letter) are done back to back. Warm-up sets never count as working sets.");
    push(`Schedule: ${draft.schedule_days.length ? draft.schedule_days.map((x) => `D${x.day_number}: ${draft.sessions.find((y) => y.id === x.session_id)?.label ?? "rest"}${x.mobility_set ? ` + mobility ${x.mobility_set}` : ""}`).join("; ") : "not set"}`);
    for (const s of draft.sessions) {
      push(`### ${s.label} (id ${s.id})`);
      for (const e of s.exercise_prescriptions.filter((x) => !x.added_by_client))
        push(`- id ${e.id} | ${e.pattern ?? "–"} | ${e.exercise_name} | sets ${e.prescribed_sets ?? "–"} | reps ${e.prescribed_reps ?? "–"} | weight ${e.prescribed_weight ?? "–"} | rest ${e.prescribed_rest ?? "–"}${extras(e) ? ` | ${extras(e)}` : ""}${e.rep_test ? " | rep test on last set" : ""}${e.record_video ? ` | video asked${e.video_reason ? ` (${e.video_reason})` : ""}` : ""}${e.coach_suggestion ? ` | rule check: ${e.coach_suggestion}` : ""}${planOf(e)}`);
    }
    const dq = asQuestions(draft.checkin_questions);
    push("### Personal check-in questions (YOUR CHECK-IN THIS WEEK)");
    if (dq.length) for (const q of dq) push(`- id ${q.id} | ${q.kind} | ${clean(q.text)}`);
    else push("- None yet.");
    if (draft.cardio_prescriptions.length) {
      push("### Cardio");
      draft.cardio_prescriptions.forEach((cp, i) => {
        const pl = planCardio?.get(i);
        push(`- id ${cp.id} | day ${cp.day_number ?? "–"} | ${cp.mode} | ${[cp.type, cp.duration, cp.work_rest, cp.intensity].filter(Boolean).join(", ")}${pl ? ` | plan: ${[pl.duration, pl.intensity].filter(Boolean).join(", ") || "as it is"}; ${pl.aim}` : planCardio ? " | plan: none" : ""}`);
      });
    }
    if (draft.mobility_prescriptions.length) {
      push("### Mobility");
      for (const m of draft.mobility_prescriptions) push(`- id ${m.id} | set ${m.set_label} | ${m.exercise_name} | sets ${m.sets ?? "–"} | reps ${m.reps ?? "–"}`);
    }
    // How long has the mobility routine been unchanged?
    const sig = (w: WeekFull) => w.mobility_prescriptions.map((m) => `${m.set_label}|${m.exercise_name}|${m.sets}|${m.reps}`).sort().join(";");
    let same = 0;
    for (const w of [...live].reverse()) {
      if (sig(w) !== sig(draft)) break;
      same++;
    }
    push(`Mobility routine identical for the last ${same} live week(s).`);
  }

  // --- Body weight, food
  const ws = (weights.data ?? []) as { log_date: string; weight: number; unit: string }[];
  push("\n## Weigh-ins (last 6 weeks)");
  push(ws.length ? ws.map((w) => `${w.log_date} ${w.weight}${w.unit}`).join(", ") : "None.");
  const fd = (food.data ?? []) as { log_date: string; calories: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null }[];
  push("\n## Food log (last 14 days)");
  push(fd.length ? fd.map((n) => `${n.log_date}: ${n.calories ?? "?"} kcal, P ${n.protein ?? "?"}, C ${n.carbs ?? "?"}, F ${n.fat ?? "?"}, fibre ${n.fiber ?? "?"}`).join("\n") : "None.");

  // --- Retest, calls
  push("\n## Google Meet call notes (Gemini), newest first. Decisions Chirag made on a call take priority over your own suggestions.");
  const cn = (callNotes.data ?? []) as { call_title: string | null; call_at: string; body: string }[];
  if (cn.length) for (const n of cn) push(`### ${n.call_title ?? "Call"}, ${istDate(n.call_at)}\n${clean(n.body.slice(0, 6000))}`);
  else push("- None in the last 5 weeks.");

  push("\n## Life events (last 6 months; take them into account, e.g. weight up in a festival week, missed sessions while ill)");
  const evs = (events.data ?? []) as { id: string; kind: string; label: string; starts_on: string; ends_on: string | null; status: string }[];
  if (evs.length) for (const e of evs) push(`- ${e.starts_on}${e.ends_on ? ` to ${e.ends_on}` : ""}: ${e.kind}, ${clean(e.label)}${e.status === "suggested" ? " (suggested, not yet confirmed by Chirag)" : ""} [event id ${e.id}]`);
  else push("- None recorded.");

  push("\n## Breaks from training (last 12 months; no plan, payments or logging expected during one; treat the first week back as a return week, not low engagement)");
  const br = (breaks.data ?? []) as { by_client: boolean; started_on: string; last_day: string | null; ended_on: string | null; outcome: string | null; restart_on: string | null; reason: string | null }[];
  if (br.length) for (const b of br) push(`- ${b.started_on} to ${b.ended_on ?? `now (must restart by ${b.last_day ?? "Chirag's call"})`}: ${b.by_client ? "client's own break" : "paused by Chirag"}${b.outcome ? `, ${b.outcome.replace("_", " ")}` : ""}${b.restart_on ? `, next week from ${b.restart_on}` : ""}${b.reason ? `. Reason: ${clean(b.reason)}` : ""}`);
  else push("- None.");

  push("\n## Fitness retest (Week 4 of every third phase, about every 12 weeks)");
  const clockToday = clockDay(c.timezone);
  const next = retestRound(phaseClock(weeks, clockToday), retest, clockToday);
  const todo = next?.missing?.length ? missingText(next.missing) : "";
  push(
    !next
      ? "No fitness tests recorded."
      : next.overdue
        ? `Last complete retest ${next.last}. The retest is overdue: it was due by ${next.by}. ${next.started ? `Part of it is in; still to do: ${todo}.` : "No new results are in."}`
        : `Last complete retest ${next.last}. The retest is ${next.week ? `in week ${next.week}, ` : ""}the week starting ${next.weekStart} (results due by ${next.by})${next.labsDue ? ", with bloods and DEXA" : ""}.${next.started && todo ? ` Part is in; still to do: ${todo}.` : ""}`
  );
  const bk = (bookings.data ?? []) as { call_type: string; starts_at: string; status: string }[];
  push("\n## Calls (last 5 weeks and upcoming)");
  push(bk.length ? bk.map((b) => `${istWhen(b.starts_at)} ${b.call_type} (${b.status})`).join("\n") : "None.");

  // --- Chat + notes
  // Form checks: Chirag's verdicts, and his chat replies under a form video (a reply is about the exercise that video was filmed for)
  type Check = { at: string; line: string };
  const checks: Check[] = [
    ...((verdicts.data ?? []) as { caption: string | null; form_exercise: string | null; form_verdict: string; form_note: string | null; reviewed_at: string }[]).map((v) => ({
      at: v.reviewed_at,
      line: `${videoExercise(v) ?? "Unknown exercise"}: ${v.form_verdict === "approved" ? "form approved" : `form needs improvement${v.form_note ? `: ${clean(v.form_note)}` : ""}`}`,
    })),
    ...Object.values(replies).flat().filter((r) => !r.withVerdict).map((r) => ({ at: r.at, line: `${r.exercise}: Chirag replied under the video: "${clean(r.text).slice(0, 400)}"` })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  push("\n## Form checks (Chirag's reviews of exercise videos, last 8 weeks; a reply without a verdict is still his review of that exercise)");
  push(checks.length ? checks.map((c) => `${d(c.at)} ${c.line}`).join("\n") : "None.");

  const ms = (msgs.data ?? []) as unknown as { sender: string; body: string; created_at: string; media_upload_id: string | null; reply_to_media_id: string | null; about: { caption: string | null; form_exercise: string | null } | null }[];
  push("\n## Chat, last 14 days (client and Chirag)");
  const who = (m: (typeof ms)[number]) =>
    m.sender === "coach" ? (m.reply_to_media_id ? `Chirag (reply under the client's ${videoExercise(m.about) ?? "exercise"} video)` : "Chirag") : m.media_upload_id ? "Client (sent a video)" : "Client";
  push(ms.length ? ms.map((m) => `${d(m.created_at)} ${who(m)}: ${clean(m.body).slice(0, 500)}`).join("\n") : "No messages.");
  const ns = (notes.data ?? []) as { id: string; kind: string; body: string; note_date: string; source: string | null; resolved_at: string | null }[];
  push("\n## Chirag's coach notes (newest first)");
  push(ns.length ? ns.map((n) => `${n.note_date} [${n.kind}${n.resolved_at ? ", resolved" : ""}; note id ${n.id}]${n.source ? ` (${n.source})` : ""}: ${clean(n.body).slice(0, 600)}`).join("\n") : "None.");

  if (lib.data) {
    const items = lib.data as { name: string; pattern: string | null; movement: string | null; library_tab: string | null }[];
    const groups = new Map<string, string[]>();
    for (const i of items) {
      if (i.movement === "Technique") continue;
      const g = i.movement ?? i.pattern ?? i.library_tab ?? "Other";
      groups.set(g, [...(groups.get(g) ?? []), i.name]);
    }
    push("\n## Exercise library (pick swaps from here, exact names)");
    for (const [g, names] of groups) push(`${g}: ${names.join("; ")}`);
  }

  return { text: L.join("\n"), client: c as { id: string; name: string; weight_unit: string; timezone: string; current_week: number | null }, focus, draft, weeks };
}

async function onboardingSection(admin: Admin, clientId: string, who: { age: number | null; sex: "male" | "female" | null }) {
  const [{ data: o }, { data: a1 }] = await Promise.all([
    admin.from("onboarding").select("pathway, registration, parq, parq_flagged, parq_cleared_at, intake, food_log, workout_logs, labs_at, labs_required, suggested_level, level_confirmed_at, tests_at").eq("client_id", clientId).maybeSingle(),
    admin.from("assessments").select("assessment_results ( section, test_name, value, value_numeric, unit, notes )").eq("client_id", clientId).eq("number", 1).maybeSingle(),
  ]);
  if (!o) return "";
  const L: string[] = ["\n## Onboarding (how they joined)"];
  const reg = (o.registration ?? {}) as Record<string, string>;
  const QS: [string, string][] = [
    ["goals", "Goals (3–6 months)"], ["training_years", "Training regularly for"], ["experience", "Training experience"], ["exercise", "Exercise now"],
    ["days", "Days and times available"], ["train_where", "Trains at"], ["equipment", "Equipment"], ["work", "Work"], ["sleep", "Sleep"],
    ["diet", "Diet"], ["smoke_drink", "Smoking / alcohol"], ["supplements", "Supplements"], ["medical", "Medical"], ["injuries", "Injuries"], ["age", "Age"],
  ];
  for (const [k, label] of QS) if (reg[k]?.trim()) L.push(`- ${label}: ${clean(reg[k])}`);
  const parq = o.parq as { main?: Record<string, { yes: boolean; note: string }> } | null;
  const yes = Object.entries(parq?.main ?? {}).filter(([, x]) => x.yes);
  L.push(`Health questions (PAR-Q): ${yes.length ? `YES to ${yes.map(([k, x]) => `${k.replace(/_/g, " ")}${x.note ? ` (${clean(x.note)})` : ""}`).join("; ")}${o.parq_cleared_at ? " (Chirag cleared them)" : " (NOT yet cleared by Chirag)"}` : "no to everything"}.`);
  if (o.suggested_level) L.push(`Level: app suggested ${o.suggested_level}${o.level_confirmed_at ? ", Chirag confirmed" : ", not confirmed yet"}.`);
  const intake = (o.intake ?? {}) as Record<string, string>;
  const notes = Object.entries(intake).filter(([, v]) => v?.trim());
  if (notes.length) L.push(`Chirag's call notes: ${notes.map(([k, v]) => `${k.replace(/_/g, " ")}: ${clean(v)}`).join(" | ")}`);
  const { rateResult } = await import("@/lib/norms");
  const rs = ((a1?.assessment_results ?? []) as { section: string; test_name: string; value: string | null; value_numeric: number | null; unit: string | null; notes: string | null }[]);
  if (rs.length) {
    L.push("Assessment #1 results (rating against norms where one exists):");
    for (const r of rs) {
      const rating = rateResult(r.test_name, r.value, r.value_numeric, r.unit, who.age, who.sex);
      L.push(`- ${r.section} · ${r.test_name}: ${r.value ?? "no result"}${r.value && r.unit && !r.value.includes(r.unit) ? ` ${r.unit}` : ""}${rating ? ` → ${rating.label} (${rating.source})` : ""}${r.notes ? ` ("${clean(r.notes)}")` : ""}`);
    }
  } else L.push(o.tests_at ? "Assessment #1: submitted, no values." : "Assessment #1: fitness tests not done yet.");
  const food = (o.food_log ?? []) as { date: string; calories: number | null; protein: number | null }[];
  if (food.length) {
    const avg = (k: "calories" | "protein") => {
      const v = food.map((f) => f[k]).filter((x): x is number => typeof x === "number" && x > 0);
      return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
    };
    L.push(`${food.length}-day food log: about ${avg("calories") ?? "?"} kcal and ${avg("protein") ?? "?"} g protein a day.`);
  }
  const wl = o.workout_logs as { none?: boolean; notes?: string | null; sessions?: { title: string | null; exercises: { name: string; sets: string }[] }[] } | null;
  if (wl) L.push(`Recent workouts: ${wl.none ? "hasn't been training recently" : (wl.sessions ?? []).slice(0, 4).map((s) => `${s.title ?? "session"}: ${s.exercises.map((e) => `${e.name} ${e.sets}`).join(", ")}`).join(" / ") || "sent"}${wl.notes ? `. Notes: ${clean(wl.notes)}` : ""}`);
  L.push(`Bloods and DEXA: ${o.labs_at ? "sent (see Assessment #1)" : o.labs_required ? "REQUIRED before Week 1, not sent yet" : o.pathway === "v2" ? "not sent yet (due by Week 4)" : "not sent"}.`);
  return L.join("\n");
}
