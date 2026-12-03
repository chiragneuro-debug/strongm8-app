// The registration form: the same questions as the old Google Form (2026-12-01).
// Shared by the client's form and the coach's Onboarding tab.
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
  { key: "email", label: "Please enter your email address", kind: "text", required: true, type: "email" },
  { key: "phone", label: "Please enter a valid phone number (with country code)", kind: "text", required: true, type: "tel" },
];

/**
 * The "About you" form (2026-12-03): registration and the health questionnaire
 * in one, each thing asked once. Name, email and phone are confirmed at the
 * top; medical conditions and injuries come from the health questions (plus
 * one box for anything else), so they aren't asked twice.
 */
export const ABOUT_KEYS = ["age", "work", "sleep", "smoke_drink", "diet", "experience", "exercise", "supplements"];
export const ABOUT_QUESTIONS: Q[] = ABOUT_KEYS.map((k) => QUESTIONS.find((q) => q.key === k)!);
export const HEALTH_OTHER: Q = { key: "health_other", label: "Past injuries or surgeries, or anything else about your health I should know (optional)", kind: "area" };
