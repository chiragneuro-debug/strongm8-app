// The WhatsApp message for clients moving from Google Sheets to the app
// (Chirag, 6 Dec 2026). WhatsApp links can't carry a file, so the install
// guide goes as a link to the PDF on the app's own site.

export const GUIDE_URL = "https://app.strongm8.com/install-guide.pdf";

export type MoveClient = { name: string; email: string | null; status: string; current_week: number | null; deadline?: string | null; labsDone?: boolean };

const fmt = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function moveMessage(c: MoveClient) {
  const first = c.name.trim().split(/\s+/)[0];
  const onboarding = ["onboarded", "pre_assessment", "in_assessment", "post_assessment"].includes(c.status);
  const what = onboarding
    ? `Your next onboarding steps are in it now: the health questions, your fitness tests, a 3-day food log${c.labsDone ? " and your recent workouts" : ", your recent workouts, and your blood tests and DEXA scan"}. What we covered on your onboarding call is already there.${c.deadline ? ` Please finish them by ${fmt(c.deadline)}.` : ""}`
    : c.status === "paused"
      ? "Your plan, all your past weeks, weigh-ins and fitness tests are already in it, ready for when you restart. When you're ready, message me and your next week will be waiting in the app."
      : `Your current plan${c.current_week ? ` (Week ${c.current_week})` : ""}, all your past weeks, weigh-ins and fitness tests are already in it, so nothing is lost.`;
  const after = onboarding
    ? "You can message me in the app's Chat too."
    : c.status === "paused"
      ? "Your Google Sheet is closed now, and you can message me in the app's Chat too."
      : "From now on, please log your sessions, weight, food, weekly check-in and form videos in the app. Your Google Sheet is closed now, and you can message me in the app's Chat too.";
  return [
    `Hi ${first}, Chirag here. Big update: StrongM8 is moving to its own app, starting today.`,
    "",
    what,
    "",
    "To get started:",
    `1. Install the app (about a minute, no App Store needed). Step-by-step guide: ${GUIDE_URL}`,
    `2. Sign in with this email: ${c.email ?? "the email you gave me"}`,
    "3. A short tour shows you around.",
    "",
    after,
    "",
    "Any trouble, just reply here.",
  ].join("\n");
}
