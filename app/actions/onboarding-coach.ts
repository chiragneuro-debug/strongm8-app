"use server";

// Chirag's side of onboarding: his notes from the onboarding call, the client's
// level, and the steps only he can take (calls done, health answers cleared,
// plan ready). Each step tells the client what's next.

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createAdminClient, type Admin } from "@/lib/supabase/admin";
import { getOnboarding } from "@/lib/onboarding";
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

export type CoachStep = "onboarding_call_done" | "clear_parq" | "assessment_call_done" | "plan_ready" | "extend_deadline" | "release";

export async function coachStep(clientId: string, step: CoachStep) {
  const admin = await coach();
  const [{ data: c }, o] = await Promise.all([admin.from("clients").select("status, training_status, timezone").eq("id", clientId).single(), getOnboarding(admin, clientId)]);
  if (!c) throw new Error("Client not found.");
  const t = now();

  if (step === "onboarding_call_done") {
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
    await tellClient(admin, clientId, `onb-parq-cleared:${clientId}`, "You're cleared for the fitness tests", "I've reviewed your health answers. Your fitness tests are open in the app.");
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
    await tellClient(admin, clientId, `onb-extended-${next}:${clientId}`, "One more week", `I've moved your assessment call deadline to ${fmtDay(next)}. Book it in the app when you're ready.`, "/book");
  }

  if (step === "release") {
    if (!["onboarded", "pre_assessment", "in_assessment"].includes(c.status as string)) throw new Error("Only for someone still in onboarding.");
    await admin.from("onboarding").update({ released_at: t, updated_at: t }).eq("client_id", clientId);
    await admin.from("clients").update({ status: "cancelled" }).eq("id", clientId);
    await tellClient(
      admin, clientId, `onb-released:${clientId}`, "Your place has been passed on",
      `As we didn't have your assessment call within the time we agreed, I've passed your place to someone on the waitlist. Under the refund policy the onboarding fee isn't refundable after the onboarding call (${REFUND_URL}). If you'd like to start again later, message me and I'll add you back to the waitlist.`,
      "/chat"
    );
  }
  done(clientId);
}
