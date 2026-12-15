import "server-only";
import { priceDateFor } from "@/lib/billing";
import type { Admin } from "@/lib/supabase/admin";
import { coachUserIds, notifyUser } from "@/lib/notify";
import { suggestLevel } from "@/lib/registration";

// Onboarding (Phase 9): where a new client is, what they've done, and the
// onboarding fee in their currency.

export type Onboarding = {
  client_id: string;
  fee_paid_at: string | null; fee_amount_minor: number | null; fee_currency: string | null; fee_payment_id: string | null;
  registration: Record<string, string> | null; registration_at: string | null;
  onboarding_call_done_at: string | null; intake: Record<string, string> | null;
  parq: Record<string, unknown> | null; parq_at: string | null; parq_flagged: boolean; parq_cleared_at: string | null;
  tests_at: string | null; labs_at: string | null; labs: Record<string, unknown> | null;
  food_log: FoodDay[] | null; food_log_at: string | null;
  workout_logs: Record<string, unknown> | null; workout_logs_at: string | null;
  assessments_done_at: string | null; assessment_call_done_at: string | null; plan_ready_at: string | null;
  assessment_deadline: string | null; released_at: string | null;
  /** 'v2' = the new way in (ONBOARDING-PLAN.md): no onboarding call, level confirmed by Chirag, one Start call */
  pathway: "v1" | "v2"; suggested_level: string | null; suggested_level_why: string | null; level_confirmed_at: string | null; labs_required: boolean;
};
export const isV2 = (o: { pathway?: string | null }) => o.pathway !== "v1";
/** v2: days from Chirag confirming the level to the Start call (v1: 14 from the onboarding call). */
export const V2_DEADLINE_DAYS = 7;
/** One day of the onboarding food log: totals (typed or read from a screenshot), with meals as optional notes. Older logs have meals. */
export type FoodDay = {
  date: string; calories: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null;
  notes?: string | null; files?: string[]; meals?: { breakfast: string; lunch: string; dinner: string; snacks: string };
};

/** Average daily totals over the food log, e.g. "2,150 kcal · P 95 g · C 260 g · F 70 g". */
export function foodAverages(days: FoodDay[]) {
  const avg = (k: "calories" | "protein" | "carbs" | "fat" | "fiber") => {
    const v = days.map((d) => d[k]).filter((x): x is number => typeof x === "number" && x > 0);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  };
  const a = { calories: avg("calories"), protein: avg("protein"), carbs: avg("carbs"), fat: avg("fat"), fiber: avg("fiber") };
  const parts = [a.calories && `${a.calories.toLocaleString("en-IN")} kcal`, a.protein && `P ${a.protein} g`, a.carbs && `C ${a.carbs} g`, a.fat && `F ${a.fat} g`, a.fiber && `Fibre ${a.fiber} g`].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}
export function foodAverageNumbers(days: FoodDay[]) {
  const avg = (k: "calories" | "protein") => {
    const v = days.map((d) => d[k]).filter((x): x is number => typeof x === "number" && x > 0);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  };
  return { calories: avg("calories"), protein: avg("protein") };
}

/** Labs, food and workouts open as soon as they've registered; the fitness tests wait for the onboarding call (where the level is set). */
export const ASSESSMENTS_OPEN = ["onboarded", "pre_assessment"];
/** Once they're all in (In-Assessment), clients can still go back and update them until the call moves them on. */
export const ASSESSMENTS_EDITABLE = [...ASSESSMENTS_OPEN, "in_assessment"];

/** Bloods and DEXA: open with the other assessments, and on the new steps until they're sent (they're due by Week 4). */
export function labsOpen(status: string, o: Pick<Onboarding, "pathway" | "labs_at">) {
  if (ASSESSMENTS_EDITABLE.includes(status)) return true;
  return isV2(o) && !o.labs_at && ["in_assessment", "post_assessment", "active"].includes(status);
}

/** After onboarding: clients can send a new blood test or DEXA report whenever they get one (/progress/labs). */
export const LATER_LABS_STATUSES = ["in_assessment", "post_assessment", "active", "paused"];

export async function getOnboarding(admin: Admin, clientId: string): Promise<Onboarding> {
  const { data } = await admin.from("onboarding").select("*").eq("client_id", clientId).maybeSingle();
  if (data) return data as Onboarding;
  const { data: made } = await admin.from("onboarding").upsert({ client_id: clientId }, { onConflict: "client_id" }).select("*").single();
  return made as Onboarding;
}

/**
 * The assessment tasks, and whether each is done. The health questions are
 * part of "About you" now, so they only show here for anyone registered
 * before that. Tests wait for the onboarding call, and for a "yes" on the
 * health questions to be cleared.
 */
export function assessmentTasks(o: Onboarding, status: string) {
  const v2 = isV2(o);
  const lockedWhy =
    v2 && !o.level_confirmed_at && !o.tests_at ? "After Chirag checks your level (usually within a day)"
    : !v2 && status !== "pre_assessment" && !o.tests_at ? "After your onboarding call"
    : !o.parq_at ? "After the health questionnaire"
    : o.parq_flagged && !o.parq_cleared_at ? "After Chirag reviews your health answers"
    : null;
  const labsOptional = v2 && !o.labs_required;
  return [
    ...(o.parq_at ? [] : [{ key: "health", label: "Health questionnaire", href: "/start/health", done: false, locked: false, lockedWhy: null as string | null, optional: false }]),
    { key: "tests", label: "Fitness tests", href: "/start/tests", done: !!o.tests_at, locked: !!lockedWhy, lockedWhy, optional: false },
    { key: "food", label: "3-day food log", href: "/start/food", done: !!o.food_log_at, locked: false, lockedWhy: null, optional: false },
    { key: "workouts", label: "Your recent workouts", href: "/start/workouts", done: !!o.workout_logs_at, locked: false, lockedWhy: null, optional: false },
    { key: "labs", label: labsOptional ? "Blood tests and body scan (DEXA): by Week 4" : "Blood tests and body scan (DEXA)", href: "/start/labs", done: !!o.labs_at, locked: false, lockedWhy: null, optional: labsOptional },
  ];
}

async function notifyCoach(admin: Admin, once: string, title: string, body: string, url: string) {
  for (const uid of await coachUserIds(admin)) {
    await notifyUser(admin, uid, "messages", { title, body, url, tag: once }, { once, emailNow: { subject: title, lines: [body], button: "Open" } }).catch(() => {});
  }
}

/**
 * Moves the client along when a step completes:
 *   waitlisted -> onboarded       fee paid + registration done
 *   pre_assessment -> in_assessment   every assessment submitted (they're told to book the assessment / Start call)
 * v2: on reaching onboarded, the suggested level is saved for Chirag to confirm (that opens the tests).
 * The other steps are Chirag's (onboarding call done, assessment call done, plan ready) or the subscription.
 */
export async function advance(admin: Admin, clientId: string) {
  const [{ data: c }, o] = await Promise.all([admin.from("clients").select("id, name, status, auth_user_id").eq("id", clientId).single(), getOnboarding(admin, clientId)]);
  if (!c) return;
  const first = (c.name as string).trim().split(/\s+/)[0];
  // Also when the status was set to Onboarded by hand before About you came in: they still need a suggested level
  const late = c.status === "onboarded" && isV2(o) && !o.suggested_level && !o.level_confirmed_at;
  if ((c.status === "waitlisted" || late) && o.fee_paid_at && o.registration_at) {
    if (c.status === "waitlisted") await admin.from("clients").update({ status: "onboarded" }).eq("id", clientId);
    if (isV2(o)) {
      const s = suggestLevel((o.registration ?? {}) as Record<string, string>);
      await admin.from("onboarding").update({ suggested_level: s.level, suggested_level_why: s.why, updated_at: new Date().toISOString() }).eq("client_id", clientId);
      await notifyCoach(
        admin, `onb-onboarded:${clientId}`, `${c.name}: confirm their level`,
        `Fee paid and About you done. Suggested level: ${s.level}. Confirm it to open their fitness tests${o.parq_flagged ? " (they also have health answers to review)" : ""}.`,
        `/coach/clients/${clientId}?tab=onboarding`
      );
    } else {
      await notifyCoach(admin, `onb-onboarded:${clientId}`, `${c.name} is onboarded`, "Fee paid and registration done. They'll book the onboarding call next.", `/coach/clients/${clientId}?tab=onboarding`);
    }
  }
  if (c.status === "pre_assessment" && assessmentTasks(o, "pre_assessment").every((t) => t.done || t.optional)) {
    const now = new Date().toISOString();
    await admin.from("onboarding").update({ assessments_done_at: now, updated_at: now }).eq("client_id", clientId);
    await admin.from("clients").update({ status: "in_assessment" }).eq("id", clientId);
    const callName = isV2(o) ? "Start call" : "assessment call";
    await notifyCoach(admin, `onb-assessed:${clientId}`, `${c.name} finished their assessments`, `They've been asked to book the ${callName}.`, `/coach/clients/${clientId}?tab=onboarding`);
    if (c.auth_user_id)
      await notifyUser(admin, c.auth_user_id as string, "reminders", { title: "Assessments done ✓", body: `Thanks ${first}! Now book your ${callName} with Chirag, if you haven't already.`, url: "/book", tag: "book-assessment" }, { once: `onb-book-assessment:${clientId}` }).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// The onboarding fee: set in rupees by date, other currencies at the day's rate
// (European Central Bank, via frankfurter.dev), rounded up to a whole unit.
// ---------------------------------------------------------------------------
export async function feeQuote(admin: Admin, currency: string, today: string) {
  // Only new clients pay it, so it's always at the new-client price (lib/billing NEW_PRICES_FROM)
  const { data } = await admin.from("onboarding_fees").select("effective_from, amount_inr_minor").lte("effective_from", priceDateFor(today, true)).order("effective_from", { ascending: false }).limit(1);
  const inrMinor = (data?.[0]?.amount_inr_minor as number | undefined) ?? 200000;
  if (currency === "INR") return { amountMinor: inrMinor, currency: "INR", inrMinor, rate: 1 };
  const rate = await inrRate(currency);
  const whole = Math.ceil((inrMinor / 100) * rate);
  return { amountMinor: whole * 100, currency, inrMinor, rate };
}

async function inrRate(currency: string): Promise<number> {
  const res = await fetch(`https://api.frankfurter.dev/v1/latest?base=INR&symbols=${encodeURIComponent(currency)}`, { next: { revalidate: 21600 } });
  if (!res.ok) throw new Error("Couldn't get today's exchange rate. Please try again in a minute.");
  const json = (await res.json()) as { rates?: Record<string, number> };
  const r = json.rates?.[currency];
  if (!r) throw new Error(`No exchange rate for ${currency}.`);
  return r;
}
