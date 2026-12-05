// The registration form: the same questions as the old Google Form (2026-12-01).
// Shared by the client's form and the coach's Onboarding tab.
export const TRAINING_YEARS = ["I've never trained regularly", "Less than 6 months", "6 months to 2 years", "More than 2 years"];
export type Q = { key: string; label: string; kind: "text" | "area" | "choice"; options?: string[]; other?: boolean; required?: boolean; type?: string };
export const QUESTIONS: Q[] = [
  { key: "name", label: "Please enter your full name", kind: "text", required: true },
  { key: "age", label: "Please enter your age", kind: "text", required: true, type: "number" },
  { key: "work", label: "Please describe your current work status: profession/education and number of hours of work/study in a day", kind: "area", required: true },
  { key: "medical", label: "Please mention any medical illnesses or concerns that you may have", kind: "area" },
  { key: "injuries", label: "Please mention any injuries you may have sustained", kind: "area" },
  { key: "smoke_drink", label: "Do you smoke or drink alcohol on a regular basis?", kind: "choice", options: ["Yes, to both", "Yes, I smoke", "Yes, I drink alcohol more than occasionally", "No"] },
  { key: "diet", label: "Please indicate your dietary preference", kind: "choice", options: ["Vegan", "Vegetarian", "Non-vegetarian"], other: true },
  { key: "experience", label: "Do you have any training experience? If so, please describe in detail", kind: "area" },
  { key: "supplements", label: "Are you currently taking any supplements? If yes, please list them out", kind: "area" },
  {
    key: "exercise", label: "Are you currently performing any exercise?", kind: "choice", other: true,
    options: ["Yes, regular resistance training", "Yes, regular cardio", "Yes, regular mobility training such as Yoga/Pilates/others", "Yes, a combination of the above", "No"],
  },
  { key: "sleep", label: "Please indicate how many hours of sleep you get on a daily basis", kind: "text", required: true },
  // Added 2026-12-05 (new onboarding): what the onboarding call used to ask
  { key: "goals", label: "What would you like to achieve in the next 3 to 6 months?", kind: "area", required: true },
  { key: "training_years", label: "How long have you been training regularly?", kind: "choice", required: true, options: TRAINING_YEARS },
  { key: "days", label: "Which days and times can you train, and for how long each time?", kind: "area", required: true },
  { key: "train_where", label: "Where will you train?", kind: "choice", required: true, options: ["A gym", "At home", "Both"], other: true },
  { key: "equipment", label: "What equipment do you have there? (At home: dumbbells, bands, a bench, a pull-up bar…)", kind: "area" },
  { key: "email", label: "Please enter your email address", kind: "text", required: true, type: "email" },
  { key: "phone", label: "Please enter a valid phone number (with country code)", kind: "text", required: true, type: "tel" },
];

/**
 * The "About you" form (2026-12-03): registration and the health questionnaire
 * in one, each thing asked once. Name, email and phone are confirmed at the
 * top; medical conditions and injuries come from the health questions (plus
 * one box for anything else), so they aren't asked twice.
 */
export const ABOUT_KEYS = ["age", "work", "sleep", "smoke_drink", "diet", "goals", "training_years", "experience", "exercise", "days", "train_where", "equipment", "supplements"];
export const ABOUT_QUESTIONS: Q[] = ABOUT_KEYS.map((k) => QUESTIONS.find((q) => q.key === k)!);
export const HEALTH_OTHER: Q = { key: "health_other", label: "Past injuries or surgeries, or anything else about your health I should know (optional)", kind: "area" };

/**
 * A suggested level from About you (Chirag confirms it): it decides which
 * fitness tests they get and the template for Week 1.
 */
export function suggestLevel(a: Record<string, string>): { level: "Beginner" | "Intermediate" | "Advanced"; why: string } {
  const years = a.training_years ?? "";
  const lifting = /resistance|combination/i.test(a.exercise ?? "");
  const age = Number(a.age) || null;
  let level: "Beginner" | "Intermediate" | "Advanced" =
    years === TRAINING_YEARS[3] ? (lifting ? "Advanced" : "Intermediate")
    : years === TRAINING_YEARS[2] ? (lifting ? "Intermediate" : "Beginner")
    : "Beginner";
  const why = [`Training: ${years ? years.toLowerCase() : "not answered"}`, lifting ? "lifts weights now" : "not lifting weights now"];
  if (age && age >= 60 && level === "Advanced") {
    level = "Intermediate";
    why.push("60+, so Intermediate tests (no jumps) to start");
  }
  return { level, why: why.join("; ") };
}

/** Training days a week from their "days and times" answer: counts weekdays named, or "3 days", "4x". Null when it can't tell. */
export function daysPerWeek(text: string | null | undefined): number | null {
  const t = (text ?? "").toLowerCase();
  if (!t.trim()) return null;
  const named = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"].filter((d) => new RegExp(`\\b${d}`).test(t)).length;
  const range = /\b(mon)\w*\s*(?:-|–|to)\s*(fri)\w*/.test(t) ? 5 : 0;
  const n = t.match(/\b([2-7])\s*(?:days|x|times|sessions)\b/);
  const v = n ? Number(n[1]) : range || named || null;
  return v && v >= 2 && v <= 7 ? v : null;
}
