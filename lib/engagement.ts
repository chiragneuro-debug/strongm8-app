// Coach-only engagement and business read for one client (the profile's
// "Engagement" card): tenure, renewal, calls, check-ins, replies, and whether
// it's a good moment to ask for a testimonial or referral.

import { daysFrom, niceDate, relDay } from "@/lib/dates";

const DAY = 86400000;
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};
const hoursText = (h: number) => (h < 1 ? "under an hour" : h < 24 ? `${Math.round(h)} h` : `${Math.round(h / 24)} day${Math.round(h / 24) === 1 ? "" : "s"}`);

export function engagement(x: {
  today: string;
  startDate: string | null;
  paidTill: string | null;
  weeks: { id: string; week_number: number; start_date: string | null }[];
  feedbackWeekIds: string[];
  bookings: { status: string; starts_at: string }[];
  messages: { sender: string; created_at: string }[];
  workoutsPct: number | null;
  wins: string[];
  pushSignals: string[];
}) {
  const rows: { label: string; value: string; warn?: boolean }[] = [];

  // Tenure
  if (x.startDate) {
    const days = -daysFrom(x.startDate, x.today);
    const months = Math.floor(days / 30.4);
    rows.push({ label: "Client for", value: days < 0 ? `Starts ${niceDate(x.startDate)}` : months >= 1 ? `${months} month${months === 1 ? "" : "s"} (since ${niceDate(x.startDate)})` : `${Math.max(1, Math.round(days / 7))} week${Math.round(days / 7) === 1 ? "" : "s"}` });
  }

  // Renewal
  if (x.paidTill) {
    const overdue = x.paidTill < x.today;
    rows.push({ label: "Renewal", value: overdue ? `Overdue since ${niceDate(x.paidTill)}` : `Paid till ${niceDate(x.paidTill)} (${relDay(x.paidTill, x.today)})`, warn: overdue });
  }

  // Calls, last 8 weeks
  const now = Date.parse(x.today + "T23:59:59Z");
  const past = x.bookings.filter((b) => Date.parse(b.starts_at) < now && Date.parse(b.starts_at) > now - 56 * DAY);
  const held = past.filter((b) => b.status === "completed" || b.status === "booked").length;
  const missed = past.filter((b) => b.status === "no_show").length;
  const cancelled = past.filter((b) => b.status === "cancelled").length;
  rows.push({ label: "Calls in the app (8 weeks)", value: [`${held} held`, missed ? `${missed} missed` : null, cancelled ? `${cancelled} cancelled` : null].filter(Boolean).join(", "), warn: missed > 0 });

  // Check-ins over the last 8 finished weeks
  const finished = x.weeks.filter((w) => w.start_date && daysFrom(w.start_date, x.today) <= -7).slice(-8);
  if (finished.length) {
    const sent = finished.filter((w) => x.feedbackWeekIds.includes(w.id)).length;
    rows.push({ label: "Check-ins sent", value: `${sent} of the last ${finished.length} weeks`, warn: sent < finished.length * 0.6 });
  }

  // Replies: how long they take to answer Chirag, and anything unanswered
  const msgs = [...x.messages].sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  const gaps: number[] = [];
  for (let i = 0; i < msgs.length; i++) {
    if (msgs[i].sender === "client" || (i > 0 && msgs[i - 1].sender !== "client")) continue; // first coach message of a run
    const reply = msgs.slice(i + 1).find((m) => m.sender === "client");
    if (reply) gaps.push((Date.parse(reply.created_at) - Date.parse(msgs[i].created_at)) / 3600000);
  }
  const m = median(gaps.slice(-10));
  const last = msgs[msgs.length - 1];
  const waiting = last && last.sender !== "client" ? (now - Date.parse(last.created_at)) / DAY : 0;
  if (m != null || waiting >= 2)
    rows.push({
      label: "Replies",
      value: [m != null ? `usually within ${hoursText(m)}` : null, waiting >= 2 ? `your last message unanswered for ${Math.floor(waiting)} days` : null].filter(Boolean).join("; "),
      warn: waiting >= 2,
    });

  // Testimonial / referral readiness
  const weeksIn = x.weeks.length;
  const have: string[] = [];
  const missing: string[] = [];
  (weeksIn >= 12 ? have : missing).push(weeksIn >= 12 ? `${weeksIn} weeks in` : `only ${weeksIn} weeks in (12+ is better)`);
  if (x.workoutsPct != null) (x.workoutsPct >= 80 ? have : missing).push(`${x.workoutsPct}% of workouts done lately`);
  if (x.wins.length) have.push(x.wins.slice(0, 2).join("; "));
  else missing.push("no clear win on record yet");
  if (x.pushSignals.length) missing.push("currently needs a push");
  if (x.paidTill && x.paidTill < x.today) missing.push("payment overdue");
  const ready = missing.length === 0;

  return { rows, testimonial: { ready, have, missing } };
}
