// Client lifecycle statuses (Chirag, 2026-12-01; replaces the ClickUp ones).
// Leads who haven't been approved yet live in waitlist_leads, not here.

export const STATUSES = [
  "waitlisted", "onboarded", "pre_assessment", "in_assessment", "post_assessment", "active", "paused", "completed", "cancelled",
] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<string, string> = {
  waitlisted: "Waitlisted",
  onboarded: "Onboarded",
  pre_assessment: "Pre-Assessment",
  in_assessment: "In-Assessment",
  post_assessment: "Post-Assessment",
  active: "Active",
  paused: "Paused",
  completed: "Completed",
  cancelled: "Cancelled",
};

/** Still on the way in: the client sees the onboarding screens, not the training app. */
export const ONBOARDING: readonly string[] = ["waitlisted", "onboarded", "pre_assessment", "in_assessment", "post_assessment"];
export const isOnboarding = (s: string) => ONBOARDING.includes(s);

/** Training now (weekly plans, payments, the weekly cycle). */
export const isActive = (s: string) => s === "active";

/** Counted against the 40-client capacity: active plus everyone being onboarded after paying. */
export const COUNTS_FOR_CAPACITY: readonly string[] = ["onboarded", "pre_assessment", "in_assessment", "post_assessment", "active"];
