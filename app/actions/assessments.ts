"use server";

// The client's pre-assessment steps: health questionnaire, fitness tests,
// blood tests / body scan, 3-day food log, recent workouts. Each saves, then
// advance() moves them to In-Assessment once everything is in.

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createAdminClient, type Admin } from "@/lib/supabase/admin";
import { advance, ASSESSMENTS_EDITABLE, ASSESSMENTS_OPEN, getOnboarding, isV2, LATER_LABS_STATUSES, labsOpen, type FoodDay } from "@/lib/onboarding";
import { coachUserIds, notifyUser } from "@/lib/notify";
import { readFoodLog, readLabReport, readWorkoutLog, type FoodReading, type LabReading, type WorkoutReading } from "@/lib/ai/extract";
import { aiConfigured } from "@/lib/ai/claude";
import { parqProblem } from "@/lib/parq-check";
import { LAB_TESTS, missingTests, testsFor } from "@/lib/tests-catalog";
import { attempt } from "@/lib/action-result";

const ASSESSMENT_STAGES_PAST = ["post_assessment", "active"];

async function me(opts: { labs?: boolean; later?: boolean } = {}) {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "client") throw new Error("Please sign in again.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Something isn't set up on the server. Please message Chirag.");
  const { data: c } = await admin.from("clients").select("id, name, status").eq("id", viewer.client.id).single();
  const open =
    ASSESSMENTS_EDITABLE.includes(c?.status as string) ||
    (opts.later && LATER_LABS_STATUSES.includes(c?.status as string)) ||
    (opts.labs && labsOpen(c?.status as string, await getOnboarding(admin as Admin, viewer.client.id)));
  if (!open)
    throw new Error(
      ASSESSMENT_STAGES_PAST.includes(c?.status as string)
        ? "Chirag has already moved you on from this step, so it can't be sent from here. What you typed is kept on this phone: message Chirag if you'd like it added."
        : "Your assessments aren't open right now."
    );
  return { admin: admin as Admin, client: c as { id: string; name: string; status: string } };
}

async function tellCoach(admin: Admin, clientId: string, title: string, body: string) {
  for (const uid of await coachUserIds(admin)) {
    await notifyUser(admin, uid, "messages", { title, body, url: `/coach/clients/${clientId}?tab=onboarding`, tag: `onb-${clientId}` }).catch(() => {});
  }
}

/** In-Assessment clients can still update a step: let Chirag know when they do. */
async function tellIfUpdated(admin: Admin, client: { id: string; name: string; status: string }, what: string) {
  if (client.status === "in_assessment") await tellCoach(admin, client.id, `${client.name} updated their ${what}`, "Their new answers replace the old ones: see the Onboarding and Profile tabs.");
}

const now = () => new Date().toISOString();
const num = (v: string) => {
  const m = v.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};

// ---------------------------------------------------------------------------
// Health questionnaire (PAR-Q)
// ---------------------------------------------------------------------------
export type ParqAnswers = { main: Record<string, { yes: boolean; note: string }>; followups: Record<string, boolean>; declaration: boolean };

async function submitParqRun(a: ParqAnswers) {
  const { admin, client } = await me();
  const problem = parqProblem(a);
  if (problem) throw new Error(problem);
  const flagged = Object.values(a.main).some((x) => x.yes);
  await admin.from("onboarding").update({ parq: a, parq_at: now(), parq_flagged: flagged, parq_cleared_at: null, updated_at: now() }).eq("client_id", client.id);
  if (flagged) await tellCoach(admin, client.id, `${client.name}: health questionnaire needs a look`, "They answered yes to one or more questions. Fitness tests unlock when you clear it.");
  await tellIfUpdated(admin, client, "health questionnaire");
  await advance(admin, client.id);
  revalidatePath("/start");
}

// ---------------------------------------------------------------------------
// Fitness tests and lab values go into Assessment #1
// ---------------------------------------------------------------------------
type Result = { section: string; name: string; value: string; unit: string | null; notes?: string | null; tested_on?: string | null };

async function firstAssessmentId(admin: Admin, clientId: string, date: string) {
  const { data: a } = await admin.from("assessments").select("id").eq("client_id", clientId).eq("number", 1).maybeSingle();
  if (a) return a.id as string;
  const { data, error } = await admin
    .from("assessments")
    .insert({ client_id: clientId, number: 1, data_entry_date: date, is_full_fitness: true, submitted_by: "client", notes: "Entered by the client during onboarding" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

async function saveResults(admin: Admin, clientId: string, date: string, results: Result[], sections: string[], onlyNames?: string[]) {
  const id = await firstAssessmentId(admin, clientId, date);
  // Re-submitting replaces this step's results only
  const del = admin.from("assessment_results").delete().eq("assessment_id", id).in("section", sections);
  await (onlyNames ? del.in("test_name", onlyNames) : del);
  const rows = results
    .filter((r) => r.value.trim())
    .map((r, i) => ({
      assessment_id: id, section: r.section, test_name: r.name, value: r.value.trim().slice(0, 200), value_numeric: num(r.value), unit: r.unit,
      tested_on: r.tested_on && /^\d{4}-\d{2}-\d{2}$/.test(r.tested_on) ? r.tested_on : date, notes: r.notes?.trim() || null, order_index: i,
    }));
  if (rows.length) {
    const { error } = await admin.from("assessment_results").insert(rows);
    if (error) throw new Error(error.message);
  }
}

const TEST_SECTIONS = ["Vitals", "Muscular strength", "Power", "Muscular endurance", "Balance", "Flexibility", "Aerobic"];

async function submitTestsRun(input: { testedOn: string; results: Result[] }) {
  const { admin, client } = await me();
  const o = await getOnboarding(admin, client.id);
  if (client.status !== "pre_assessment" && client.status !== "in_assessment") throw new Error(isV2(o) ? "The fitness tests open once Chirag has checked your level." : "The fitness tests open after your onboarding call.");
  if (!o.parq_at || (o.parq_flagged && !o.parq_cleared_at)) throw new Error("The fitness tests open after your health questionnaire is reviewed.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.testedOn)) throw new Error("Pick the date you did the tests.");
  if (input.results.filter((r) => r.value.trim()).length < 3) throw new Error("Please enter your results (at least 3 tests).");
  // Every test for their level: a result, or a note saying why it was skipped
  const { data: lv } = await admin.from("clients").select("training_status").eq("id", client.id).single();
  const levelTests = testsFor((lv?.training_status as string) || "Beginner");
  const missing = missingTests(levelTests, (name) => input.results.find((r) => r.name === name));
  if (missing.length) throw new Error(`Still to do: ${missing.join(", ")}. Add a result, or say in the notes why you couldn't do it.`);
  // Height, weight and waist-to-hip sit under Body composition; the scan values come from the labs step
  const bodyNames = ["Height", "Weight", "Waist-to-hip ratio"];
  const { data: id } = await admin.from("assessments").select("id").eq("client_id", client.id).eq("number", 1).maybeSingle();
  if (id) await admin.from("assessment_results").delete().eq("assessment_id", id.id).eq("section", "Body composition").in("test_name", bodyNames);
  // Only this level's tests are replaced: anything else Chirag added (other tests, an import) stays
  await saveResults(admin, client.id, input.testedOn, input.results.filter((r) => levelTests.some((t) => t.name === r.name)), TEST_SECTIONS, levelTests.map((t) => t.name));
  await admin.from("onboarding").update({ tests_at: now(), updated_at: now() }).eq("client_id", client.id);
  await tellIfUpdated(admin, client, "fitness test results");
  await advance(admin, client.id);
  revalidatePath("/start");
}

async function readLabFileRun(mediaId: string): Promise<LabReading> {
  const { admin, client } = await me({ labs: true, later: true });
  if (!aiConfigured()) throw new Error("Reading files isn't switched on. Please type the values in.");
  return readLabReport(admin, client.id, mediaId);
}

async function submitLabsRun(input: { results: Result[]; files: string[]; skipped: boolean; note: string }) {
  const { admin, client } = await me({ labs: true });
  if (input.skipped && isV2(await getOnboarding(admin, client.id))) throw new Error("No need to skip: send them whenever you have them.");
  if (!input.skipped && !input.files.length && !input.results.some((r) => r.value.trim()))
    throw new Error("Upload a report or type in at least one value first.");
  const date = new Date().toISOString().slice(0, 10);
  const labNames = ["% Body fat", "Bone mineral density", "Lean body mass", "Visceral adipose tissue"];
  if (!input.skipped) {
    const { data: a } = await admin.from("assessments").select("id").eq("client_id", client.id).eq("number", 1).maybeSingle();
    if (a) await admin.from("assessment_results").delete().eq("assessment_id", a.id).eq("section", "Body composition").in("test_name", labNames);
    await saveResults(admin, client.id, date, input.results.filter((r) => r.section === "Bloods" || labNames.includes(r.name)), ["Bloods"]);
  }
  await admin.from("onboarding").update({ labs: { files: input.files, skipped: input.skipped, note: input.note.trim() || null }, labs_at: now(), updated_at: now() }).eq("client_id", client.id);
  // Sent after they've started (new steps: due by Week 4)
  if (!ASSESSMENTS_OPEN.includes(client.status)) await tellCoach(admin, client.id, `${client.name} sent their bloods and DEXA`, "Saved with Assessment #1: see the Profile tab.");
  await advance(admin, client.id);
  revalidatePath("/start");
}

/**
 * A blood test or DEXA report sent any time after onboarding: saved as its own
 * assessment dated by the report, so the profile compares it with the first.
 * Bloods and scans alone don't count as a fitness retest (is_full_fitness false).
 */
async function submitLaterLabsRun(input: { testedOn: string; results: Result[]; files: string[]; note: string }) {
  const { admin, client } = await me({ later: true });
  // A day's slack: the server runs on UTC, clients are often ahead (IST)
  const today = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.testedOn) || input.testedOn > today) throw new Error("Pick the date on the report.");
  const labNames = new Set(LAB_TESTS.map((t) => t.name));
  const results = input.results.filter((r) => labNames.has(r.name) && r.value.trim());
  const note = input.note.trim().slice(0, 2000);
  if (!results.length && !input.files.length) throw new Error("Upload a report or type in at least one value first.");

  let number: number | null = null;
  if (results.length) {
    const { data: last } = await admin.from("assessments").select("number").eq("client_id", client.id).order("number", { ascending: false }).limit(1).maybeSingle();
    number = ((last?.number as number | undefined) ?? 0) + 1;
    const { data: a, error } = await admin
      .from("assessments")
      .insert({ client_id: client.id, number, data_entry_date: input.testedOn, is_full_fitness: false, submitted_by: "client", notes: ["Blood test / DEXA report sent by the client", note].filter(Boolean).join(". ") })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const rows = results.map((r, i) => ({
      assessment_id: a.id, section: r.section, test_name: r.name, value: r.value.trim().slice(0, 200), value_numeric: num(r.value), unit: r.unit,
      tested_on: r.tested_on && /^\d{4}-\d{2}-\d{2}$/.test(r.tested_on) && r.tested_on <= today ? r.tested_on : input.testedOn, order_index: i,
    }));
    const { error: e2 } = await admin.from("assessment_results").insert(rows);
    if (e2) {
      await admin.from("assessments").delete().eq("id", a.id);
      throw new Error(e2.message);
    }
  }
  const what = [results.length && `${results.length} value${results.length === 1 ? "" : "s"} (Assessment #${number})`, input.files.length && `${input.files.length} file${input.files.length === 1 ? "" : "s"}`].filter(Boolean).join(", ");
  for (const uid of await coachUserIds(admin)) {
    await notifyUser(admin, uid, "messages", {
      title: `${client.name} sent a blood test / DEXA report`,
      body: `${what}. Report files: Profile → Onboarding.${note ? ` Note: ${note.slice(0, 200)}` : ""}`,
      url: `/coach/clients/${client.id}?tab=profile&view=onboarding`,
      tag: `labs-${client.id}`,
    }).catch(() => {});
  }
  revalidatePath("/progress/profile");
  return { number };
}

// ---------------------------------------------------------------------------
// 3-day food log: each day's totals, typed or read from a screenshot of their
// tracking app, with meals as optional notes. Totals also go into the daily
// nutrition log.
// ---------------------------------------------------------------------------
const isWeekend = (d: string) => [0, 6].includes(new Date(d + "T12:00:00Z").getUTCDay());

async function readFoodFileRun(mediaId: string): Promise<FoodReading> {
  const { admin, client } = await me();
  if (!aiConfigured()) throw new Error("Reading screenshots isn't switched on. Please type the totals in.");
  return readFoodLog(admin, client.id, mediaId);
}

async function submitFoodRun(days: FoodDay[]) {
  const { admin, client } = await me();
  const good = days
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date) && (d.calories ?? 0) > 0)
    .map((d) => ({ ...d, notes: d.notes?.trim().slice(0, 2000) || null, files: (d.files ?? []).slice(0, 10) }));
  if (good.length < 3) throw new Error("Please add 3 days, each with its calories (typed, or read from a screenshot).");
  if (new Set(good.map((d) => d.date)).size < good.length) throw new Error("Each day needs a different date.");
  if (!good.some((d) => isWeekend(d.date))) throw new Error("Please make one of the 3 days a Saturday or Sunday: weekends often look different.");
  for (const d of good) {
    await admin.from("nutrition_logs").upsert(
      { client_id: client.id, log_date: d.date, calories: d.calories, protein: d.protein, carbs: d.carbs, fat: d.fat, fiber: d.fiber, notes: "Onboarding food log" },
      { onConflict: "client_id,log_date" }
    );
  }
  await admin.from("onboarding").update({ food_log: good, food_log_at: now(), updated_at: now() }).eq("client_id", client.id);
  await tellIfUpdated(admin, client, "3-day food log");
  await advance(admin, client.id);
  revalidatePath("/start");
}

// ---------------------------------------------------------------------------
// Recent workouts (typed, or read from screenshots)
// ---------------------------------------------------------------------------
async function readWorkoutFileRun(mediaId: string): Promise<WorkoutReading> {
  const { admin, client } = await me();
  if (!aiConfigured()) throw new Error("Reading files isn't switched on. Please type your workouts in.");
  return readWorkoutLog(admin, client.id, mediaId);
}

async function submitWorkoutsRun(input: { sessions: WorkoutReading["sessions"]; files: string[]; notes: string; none: boolean }) {
  const { admin, client } = await me();
  if (!input.none && !input.sessions.length && !input.notes.trim()) throw new Error("Add your recent workouts, or tick that you haven't been training.");
  await admin
    .from("onboarding")
    .update({ workout_logs: { sessions: input.sessions, files: input.files, notes: input.notes.trim() || null, none: input.none }, workout_logs_at: now(), updated_at: now() })
    .eq("client_id", client.id);
  await tellIfUpdated(admin, client, "recent workouts");
  await advance(admin, client.id);
  revalidatePath("/start");
}

// ---------------------------------------------------------------------------
// What the forms call: errors come back as { error } (see lib/action-result)
// ---------------------------------------------------------------------------
export async function submitParq(...a: Parameters<typeof submitParqRun>) {
  return attempt(() => submitParqRun(...a));
}
export async function submitTests(...a: Parameters<typeof submitTestsRun>) {
  return attempt(() => submitTestsRun(...a));
}
export async function readLabFile(...a: Parameters<typeof readLabFileRun>) {
  return attempt(() => readLabFileRun(...a));
}
export async function submitLabs(...a: Parameters<typeof submitLabsRun>) {
  return attempt(() => submitLabsRun(...a));
}
export async function submitLaterLabs(...a: Parameters<typeof submitLaterLabsRun>) {
  return attempt(() => submitLaterLabsRun(...a));
}
export async function readFoodFile(...a: Parameters<typeof readFoodFileRun>) {
  return attempt(() => readFoodFileRun(...a));
}
export async function submitFood(...a: Parameters<typeof submitFoodRun>) {
  return attempt(() => submitFoodRun(...a));
}
export async function readWorkoutFile(...a: Parameters<typeof readWorkoutFileRun>) {
  return attempt(() => readWorkoutFileRun(...a));
}
export async function submitWorkouts(...a: Parameters<typeof submitWorkoutsRun>) {
  return attempt(() => submitWorkoutsRun(...a));
}
