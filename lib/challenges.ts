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

// A challenge about sleep, energy or how workouts feel is tied to that check-in
// question: the last four answers against the four before them.
type Scores = { week: number; performance: number | null; sleep: number | null; energy: number | null };
const QUESTIONS: [keyof Omit<Scores, "week">, string, RegExp][] = [
  ["sleep", "Sleep", /sleep|insomnia/i],
  ["energy", "Energy", /energy|fatigue|tired|exhaust/i],
  ["performance", "Workouts", /workout feel|performance|session quality|how (the )?workouts/i],
];

export type CheckinTrend = { question: string; before: number; after: number; trend: Challenge["trend"]; text: string };

export function checkinTrend(c: Pick<Challenge, "title" | "detail">, scores: Scores[]): CheckinTrend | null {
  const q = QUESTIONS.find(([, , re]) => re.test(c.title)) ?? QUESTIONS.find(([, , re]) => re.test(c.detail ?? ""));
  if (!q) return null;
  const vals = [...scores].sort((a, b) => a.week - b.week).map((s) => s[q[0]]).filter((v): v is number => v != null);
  const recent = vals.slice(-4), prior = vals.slice(-8, -4);
  if (recent.length < 2 || prior.length < 2) return null;
  const avg = (xs: number[]) => Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
  const before = avg(prior), after = avg(recent);
  const trend: Challenge["trend"] = after - before >= 0.5 ? "improving" : before - after >= 0.5 ? "worse" : "no_change";
  return { question: q[1], before, after, trend, text: `${q[1]} in check-ins: ${before} → ${after} out of 5 (last ${recent.length} against the ${prior.length} before)` };
}
