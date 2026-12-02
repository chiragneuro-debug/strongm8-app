// Clients under 18: a parent or legal guardian agrees to the terms for them
// and consents to their data being processed (strongm8.com terms B.2).
// Age comes from the client's date of birth, on today's date in India.

import { ageOn } from "@/lib/norms";
import { TERMS_VERSION } from "@/lib/terms";

export const ADULT_AGE = 18;
export const LINK_DAYS = 14;
export const RELATIONSHIPS = ["Mother", "Father", "Legal guardian"] as const;

export const todayIST = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export function isMinor(dob: string | null | undefined, today = todayIST()) {
  const age = ageOn(dob ?? null, today);
  return age != null && age < ADULT_AGE;
}

/** Under 18 and no guardian consent to the current terms yet. */
export function needsGuardian(c: { date_of_birth?: string | null; guardian_consent_version?: string | null }) {
  return isMinor(c.date_of_birth) && c.guardian_consent_version !== TERMS_VERSION;
}

/** A sensible date of birth: a real date, aged 10 to 100. */
export function validDob(dob: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(Date.parse(dob + "T12:00:00Z"))) return false;
  const age = ageOn(dob, todayIST());
  return age != null && age >= 10 && age <= 100;
}
