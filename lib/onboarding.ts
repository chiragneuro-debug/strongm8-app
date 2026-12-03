import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { coachUserIds, notifyUser } from "@/lib/notify";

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
};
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
  const lockedWhy =
    status !== "pre_assessment" && !o.tests_at ? "After your onboarding call"
    : !o.parq_at ? "After the health questionnaire"
    : o.parq_flagged && !o.parq_cleared_at ? "After Chirag reviews your health answers"
    : null;
  return [
    ...(o.parq_at ? [] : [{ key: "health", label: "Health questionnaire", href: "/start/health", done: false, locked: false, lockedWhy: null as string | null }]),
    { key: "tests", label: "Fitness tests", href: "/start/tests", done: !!o.tests_at, locked: !!lockedWhy, lockedWhy },
    { key: "labs", label: "Blood tests and body scan (DEXA)", href: "/start/labs", done: !!o.labs_at, locked: false, lockedWhy: null },
    { key: "food", label: "3-day food log", href: "/start/food", done: !!o.food_log_at, locked: false, lockedWhy: null },
    { key: "workouts", label: "Your recent workouts", href: "/start/workouts", done: !!o.workout_logs_at, locked: false, lockedWhy: null },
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
 *   pre_assessment -> in_assessment   every assessment submitted (they're told to book the assessment call)
 * The other steps are Chirag's (onboarding call done, assessment call done, plan ready) or the subscription.
 */
export async function advance(admin: Admin, clientId: string) {
  const [{ data: c }, o] = await Promise.all([admin.from("clients").select("id, name, status, auth_user_id").eq("id", clientId).single(), getOnboarding(admin, clientId)]);
  if (!c) return;
  const first = (c.name as string).trim().split(/\s+/)[0];
  if (c.status === "waitlisted" && o.fee_paid_at && o.registration_at) {
    await admin.from("clients").update({ status: "onboarded" }).eq("id", clientId);
    await notifyCoach(admin, `onb-onboarded:${clientId}`, `${c.name} is onboarded`, "Fee paid and registration done. They'll book the onboarding call next.", `/coach/clients/${clientId}?tab=onboarding`);
  }
  if (c.status === "pre_assessment" && assessmentTasks(o, "pre_assessment").every((t) => t.done)) {
    const now = new Date().toISOString();
    await admin.from("onboarding").update({ assessments_done_at: now, updated_at: now }).eq("client_id", clientId);
    await admin.from("clients").update({ status: "in_assessment" }).eq("id", clientId);
    await notifyCoach(admin, `onb-assessed:${clientId}`, `${c.name} finished their assessments`, "They've been asked to book the assessment call.", `/coach/clients/${clientId}?tab=onboarding`);
    if (c.auth_user_id)
      await notifyUser(admin, c.auth_user_id as string, "reminders", { title: "Assessments done ✓", body: `Thanks ${first}! Now book your assessment call with Chirag.`, url: "/book", tag: "book-assessment" }, { once: `onb-book-assessment:${clientId}` }).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// The onboarding fee: set in rupees by date, other currencies at the day's rate
// (European Central Bank, via frankfurter.dev), rounded up to a whole unit.
// ---------------------------------------------------------------------------
export async function feeQuote(admin: Admin, currency: string, today: string) {
  const { data } = await admin.from("onboarding_fees").select("effective_from, amount_inr_minor").lte("effective_from", today).order("effective_from", { ascending: false }).limit(1);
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
