// "Working through": the few live challenges per client (coach only).

export type Challenge = {
  id: string;
  title: string;
  detail: string | null;
  next_step: string | null;
  trend: "improving" | "no_change" | "worse" | "unknown";
  started_on: string;
  reviewed_on: string | null;
  resolved_on: string | null;
  resolution: string | null;
};

export const CHALLENGE_COLS = "id, title, detail, next_step, trend, started_on, reviewed_on, resolved_on, resolution";
export const TRENDS: Challenge["trend"][] = ["improving", "no_change", "worse", "unknown"];
export const TREND_LABEL: Record<Challenge["trend"], string> = { improving: "Improving", no_change: "No change", worse: "Worse", unknown: "Too early to say" };

/** How long it has been open: "4 days", "5 weeks", "4 months". */
export function openFor(from: string, to: string) {
  const d = Math.max(0, Math.round((Date.parse(to + "T12:00:00Z") - Date.parse(from + "T12:00:00Z")) / 86400000));
  if (d < 14) return `${d} day${d === 1 ? "" : "s"}`;
  if (d < 84) return `${Math.round(d / 7)} weeks`;
  return `${Math.round(d / 30.4)} months`;
}
