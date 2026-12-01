"use server";

// Chirag's side of onboarding: his notes from the onboarding call, the client's
// level, and the steps only he can take (calls done, health answers cleared,
// plan ready). Each step tells the client what's next.

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createAdminClient, type Admin } from "@/lib/supabase/admin";
import { notifyUser } from "@/lib/notify";
import { getOnboarding } from "@/lib/onboarding";

async function coach() {
  const v = await getViewer();
  if (v?.role !== "coach") throw new Error("Coach only.");
  const admin = createAdminClient();
  if (!admin) throw new Error("SUPABASE_SERVICE_ROLE_KEY missing.");
  return admin as Admin;
}

async function tellClient(admin: Admin, clientId: string, once: string, title: string, body: string, url = "/start") {
  const { data: c } = await admin.from("clients").select("name, auth_user_id").eq("id", clientId).single();
  if (!c?.auth_user_id) return;
  const first = (c.name as string).trim().split(/\s+/)[0];
  await notifyUser(admin, c.auth_user_id as string, "reminders", { title, body, url, tag: once }, {
    once,
    emailNow: { subject: title, lines: [`Hi ${first},`, body], button: "Open the app" },
  }).catch(() => {});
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

export type CoachStep = "onboarding_call_done" | "clear_parq" | "assessment_call_done" | "plan_ready";

export async function coachStep(clientId: string, step: CoachStep) {
  const admin = await coach();
  const [{ data: c }, o] = await Promise.all([admin.from("clients").select("status, training_status").eq("id", clientId).single(), getOnboarding(admin, clientId)]);
  if (!c) throw new Error("Client not found.");
  const t = now();

  if (step === "onboarding_call_done") {
    if (c.status !== "onboarded") throw new Error("They need to have paid and registered first.");
    if (!c.training_status) throw new Error("Set their level first (it decides which fitness tests they get).");
    await admin.from("onboarding").update({ onboarding_call_done_at: t, updated_at: t }).eq("client_id", clientId);
    await admin.from("clients").update({ status: "pre_assessment" }).eq("id", clientId);
    await tellClient(admin, clientId, `onb-assess-open:${clientId}`, "Your assessments are open", "Thanks for the call! Your assessments are now in the app: start with the health questionnaire.");
  }

  if (step === "clear_parq") {
    if (!o.parq_flagged) throw new Error("Nothing to clear.");
    await admin.from("onboarding").update({ parq_cleared_at: t, updated_at: t }).eq("client_id", clientId);
    await tellClient(admin, clientId, `onb-parq-cleared:${clientId}`, "You're cleared for the fitness tests", "I've reviewed your health answers. Your fitness tests are open in the app.");
  }

  if (step === "assessment_call_done") {
    if (c.status !== "in_assessment") throw new Error("Their assessments need to be complete first.");
    await admin.from("onboarding").update({ assessment_call_done_at: t, updated_at: t }).eq("client_id", clientId);
    await admin.from("clients").update({ status: "post_assessment" }).eq("id", clientId);
  }

  if (step === "plan_ready") {
    if (c.status !== "post_assessment") throw new Error("Mark the assessment call done first.");
    await admin.from("onboarding").update({ plan_ready_at: t, updated_at: t }).eq("client_id", clientId);
    await tellClient(admin, clientId, `onb-plan-ready:${clientId}`, "Your plan is ready", "Subscribe in the app to start, and your Week 1 opens straight away.");
  }
  done(clientId);
}
