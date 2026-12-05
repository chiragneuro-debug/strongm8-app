"use server";

// Chirag's side of onboarding: his notes from the onboarding call, the client's
// level, and the steps only he can take (calls done, health answers cleared,
// plan ready). Each step tells the client what's next.

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createAdminClient, type Admin } from "@/lib/supabase/admin";
import { getOnboarding, isV2, V2_DEADLINE_DAYS } from "@/lib/onboarding";
import { markPlanReady, tellClient } from "@/lib/onboarding-steps";
import { addDays, DEADLINE_DAYS, deadlineFor, fmtDay, localDate, REFUND_URL } from "@/lib/onboarding-deadline";

async function coach() {
  const v = await getViewer();
  if (v?.role !== "coach") throw new Error("Coach only.");
  const admin = createAdminClient();
  if (!admin) throw new Error("SUPABASE_SERVICE_ROLE_KEY missing.");
  return admin as Admin;
}

const now = () => new Date().toISOString();
const done = (clientId: string) => {
  revalidatePath(`/coach/clients/${clientId}`);
  revalidatePath("/coach");
};

export async function saveIntake(clientId: string, intake: Record<string, string>, level: string | null) {
  const admin = await coach();
  await getOnboarding(admin, clientId);
  await admin.from("onboarding").update({ intake, updated_at: now() }).eq("client_id", clientId);
  if (level) await admin.from("clients").update({ training_status: level }).eq("id", clientId);
  done(clientId);
}

/**
 * v2: Chirag confirms (or changes) the suggested level. That opens the fitness
 * tests (once any health "yes" is cleared) and starts the 7-day window to the
 * Start call.
 */
export async function confirmLevel(clientId: string, level: string) {
  const admin = await coach();
  if (!["Beginner", "Intermediate", "Advanced"].includes(level)) throw new Error("Pick a level.");
  const [{ data: c }, o] = await Promise.all([admin.from("clients").select("status, timezone").eq("id", clientId).single(), getOnboarding(admin, clientId)]);
  if (!c) throw new Error("Client not found.");
  const t = now();
  await admin.from("clients").update({ training_status: level }).eq("id", clientId);
  if (c.status !== "onboarded" || !isV2(o)) {
    // Already past this step: just the level changes
    done(clientId);
    return;
  }
  const deadline = addDays(localDate(t, (c.timezone as string) || "Asia/Kolkata"), V2_DEADLINE_DAYS);
  await admin.from("onboarding").update({ level_confirmed_at: t, assessment_deadline: deadline, updated_at: t }).eq("client_id", clientId);
  await admin.from("clients").update({ status: "pre_assessment" }).eq("id", clientId);
  const testsWait = o.parq_flagged && !o.parq_cleared_at;
  await tellClient(
    admin, clientId, `onb-assess-open:${clientId}`, testsWait ? "Your level is set" : "Your fitness tests are open",
    `${testsWait ? "Your fitness tests open as soon as I've been through your health answers." : "Your fitness tests for your level are now in the app: they take about 45 minutes."} Please finish them and have your Start call with me by ${fmtDay(deadline)}. Book the call now for a day after you'll have done the tests.`
  );
  done(clientId);
}

/** v2: bloods and DEXA before Week 1 for this client (default: by Week 4). */
export async function setLabsRequired(clientId: string, required: boolean) {
  const admin = await coach();
  await getOnboarding(admin, clientId);
  await admin.from("onboarding").update({ labs_required: required, updated_at: now() }).eq("client_id", clientId);
  if (required)
    await tellClient(admin, clientId, `onb-labs-required:${clientId}`, "Blood tests and body scan, please", "Before your Week 1, I'd like to see your blood tests and a body scan (DEXA). The app explains what to get.", "/start/labs");
  done(clientId);
}

export type CoachStep = "onboarding_call_done" | "clear_parq" | "assessment_call_done" | "plan_ready" | "extend_deadline" | "release";

export async function coachStep(clientId: string, step: CoachStep) {
  const admin = await coach();
  const [{ data: c }, o] = await Promise.all([admin.from("clients").select("status, training_status, timezone").eq("id", clientId).single(), getOnboarding(admin, clientId)]);
  if (!c) throw new Error("Client not found.");
  const t = now();
  const v2 = isV2(o);
  const callName = v2 ? "Start call" : "assessment call";

  if (step === "onboarding_call_done") {
    if (v2) throw new Error("They're on the new steps: confirm their level instead.");
    if (c.status !== "onboarded") throw new Error("They need to have paid and registered first.");
    if (!c.training_status) throw new Error("Set their level first (it decides which fitness tests they get).");
    const deadline = addDays(localDate(t, (c.timezone as string) || "Asia/Kolkata"), DEADLINE_DAYS);
    await admin.from("onboarding").update({ onboarding_call_done_at: t, assessment_deadline: deadline, updated_at: t }).eq("client_id", clientId);
    await admin.from("clients").update({ status: "pre_assessment" }).eq("id", clientId);
    const testsWait = o.parq_flagged && !o.parq_cleared_at;
    await tellClient(
      admin, clientId, `onb-assess-open:${clientId}`, "Your fitness tests are open",
      `Thanks for the call! ${testsWait ? "Your fitness tests open once I've reviewed your health answers." : "Your fitness tests are now in the app."} Please finish your assessments and have your assessment call by ${fmtDay(deadline)}: book it now so we keep your place.`
    );
  }

  if (step === "clear_parq") {
    if (!o.parq_flagged) throw new Error("Nothing to clear.");
    await admin.from("onboarding").update({ parq_cleared_at: t, updated_at: t }).eq("client_id", clientId);
    const waitsForLevel = v2 && !o.level_confirmed_at;
    await tellClient(admin, clientId, `onb-parq-cleared:${clientId}`, "You're cleared for the fitness tests",
      waitsForLevel ? "I've reviewed your health answers. Your fitness tests open as soon as I've confirmed your level." : "I've reviewed your health answers. Your fitness tests are open in the app.");
  }

  if (step === "assessment_call_done") {
    if (c.status !== "in_assessment" && c.status !== "pre_assessment") throw new Error("They need to be in their assessments first.");
    await admin.from("onboarding").update({ assessment_call_done_at: t, assessments_done_at: o.assessments_done_at ?? t, updated_at: t }).eq("client_id", clientId);
    await admin.from("clients").update({ status: "post_assessment" }).eq("id", clientId);
    await tellClient(admin, clientId, `onb-building:${clientId}`, "I'm building your plan", "Thanks for the call! I'll let you know as soon as your plan is ready, usually within a few days.");
  }

  if (step === "plan_ready") {
    if (c.status !== "post_assessment") throw new Error("Mark the assessment call done first.");
    await markPlanReady(admin, clientId);
  }

  if (step === "extend_deadline") {
    const tz = (c.timezone as string) || "Asia/Kolkata";
    const today = localDate(t, tz);
    const cur = deadlineFor(o, tz) ?? today;
    const next = addDays(cur < today ? today : cur, 7);
    await admin.from("onboarding").update({ assessment_deadline: next, updated_at: t }).eq("client_id", clientId);
    await tellClient(admin, clientId, `onb-extended-${next}:${clientId}`, "One more week", `I've moved your ${callName} deadline to ${fmtDay(next)}. Book it in the app when you're ready.`, "/book");
  }

  if (step === "release") {
    if (!["onboarded", "pre_assessment", "in_assessment"].includes(c.status as string)) throw new Error("Only for someone still in onboarding.");
    await admin.from("onboarding").update({ released_at: t, updated_at: t }).eq("client_id", clientId);
    await admin.from("clients").update({ status: "cancelled" }).eq("id", clientId);
    await tellClient(
      admin, clientId, `onb-released:${clientId}`, "Your place has been passed on",
      v2
        ? `As we didn't have your Start call within the time we agreed, I've passed your place to someone on the waitlist. The refund policy is here: ${REFUND_URL}. If you'd like to start again later, message me and I'll add you back to the waitlist.`
        : `As we didn't have your assessment call within the time we agreed, I've passed your place to someone on the waitlist. Under the refund policy the onboarding fee isn't refundable after the onboarding call (${REFUND_URL}). If you'd like to start again later, message me and I'll add you back to the waitlist.`,
      "/chat"
    );
  }
  done(clientId);
}
