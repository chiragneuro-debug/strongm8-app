// "How training with me works": shown to new clients before they pay the
// onboarding fee, and any time after from Getting started. DRAFT written from
// how Chirag works; items marked [Chirag: confirm] need his wording.

import type { ReactNode } from "react";

export const GUIDE_DRAFT = true; // the "[Chirag: confirm]" markers still need answers

const Confirm = ({ children }: { children: ReactNode }) => (
  <mark className="rounded bg-amber-tint px-1 text-[#9A5419]">[Chirag: confirm] {children}</mark>
);

export const GUIDE: { title: string; body: ReactNode }[] = [
  {
    title: "How it works",
    body: (
      <>
        <p>
          I coach a small number of people, one to one and online. You train where you like, at a gym or at home, and everything we do together lives in this
          app: your plan, your logs, your check-ins, our chat and our calls.
        </p>
        <p>
          Every plan is built for you from my own programming templates and adjusted every week to what you actually did, how it felt and any niggles or
          schedule changes. You&apos;re never on a generic program.
        </p>
      </>
    ),
  },
  {
    title: "Getting started: the usual timeline",
    body: (
      <ol className="list-decimal space-y-1.5 pl-5">
        <li><b>Onboarding fee and an &ldquo;About you&rdquo; form</b> (today, about 10 minutes): your goals, routine, training and health, in one go.</li>
        <li>
          <b>I check your level</b> (usually within a day), and your <b>fitness tests</b> open: about 45 minutes, plus a 3-day food log and your recent
          workouts. The app explains every step. Want to talk first? There&apos;s an optional 10-minute hello call.
        </li>
        <li>
          <b>Start call, 40 minutes, within a week of your tests opening.</b> We go through your results, set your goals and agree the plan. If it
          isn&apos;t done by then, your place may go to someone on the waitlist.
        </li>
        <li>
          <b>Week 1</b>, usually a day or two after the call. You subscribe weekly, your first plan appears in the app, and we&apos;re off. Blood tests and a
          body scan (DEXA) follow by Week 4.
        </li>
      </ol>
    ),
  },
  {
    title: "Every week",
    body: (
      <ul className="list-disc space-y-1.5 pl-5">
        <li>A new plan every week: resistance sessions, cardio and mobility, with your sets, reps, weights and rest.</li>
        <li>You log each session in the app, weigh yourself in the morning and log your food.</li>
        <li>A short check-in at the end of the week, then a 10-minute call with me to review it.</li>
        <li>
          Your next week&apos;s plan arrives on your plan day <b>however much of this week you finished</b>, so log what you actually did. The app reminds you the
          day before.
        </li>
        <li>Fitness retests every 3 months, so we can see real progress.</li>
      </ul>
    ),
  },
  {
    title: "What I expect from you",
    body: (
      <ul className="list-disc space-y-1.5 pl-5">
        <li>Log honestly, including the sessions that didn&apos;t go well. Your next week is built on it.</li>
        <li>Weigh in at least 3 mornings a week and log your food most days.</li>
        <li>Do the weekly check-in and turn up to your calls (or move them in the app).</li>
        <li>Send form videos when I ask, and tell me straight away about pain, injuries or a change in your schedule.</li>
        <li>Be patient: meaningful change usually takes 8–12 weeks of consistent work.</li>
      </ul>
    ),
  },
  {
    title: "What you can expect from me",
    body: (
      <ul className="list-disc space-y-1.5 pl-5">
        <li>A plan written for you, progressed carefully, and changed around injuries, travel and busy weeks.</li>
        <li>A weekly 10-minute call and a short written note on your progress.</li>
        <li>
          Replies in Chat <Confirm>usually within a day</Confirm>.
        </li>
        <li>
          Calorie and protein targets for your goal, and guidance on your food log <Confirm>(not a fixed meal plan)</Confirm>.
        </li>
      </ul>
    ),
  },
  {
    title: "Fees",
    body: (
      <ul className="list-disc space-y-1.5 pl-5">
        <li>
          <b>Onboarding fee:</b> ₹2,000 once (₹4,000 from 1 January 2027), or the same in your currency. It covers your assessment, my review of it and your
          Start call.
        </li>
        <li>
          <b>Weekly coaching:</b> ₹1,000 a week (₹1,500 from 1 January 2027), or the same in your currency, charged automatically each week by UPI Autopay or card
          once your plan starts.
        </li>
        <li>
          Pausing or stopping: message me <Confirm>with at least a week&apos;s notice</Confirm>. <Confirm>Refunds: say what applies.</Confirm>
        </li>
      </ul>
    ),
  },
  {
    title: "Questions people ask",
    body: (
      <dl className="space-y-2.5">
        <div><dt className="font-semibold">Do I need a gym?</dt><dd>No. Plans fit the equipment you have, at a gym or at home.</dd></div>
        <div><dt className="font-semibold">How much time does it take?</dt><dd>Usually 3–5 days a week, about an hour a day including cardio and mobility. We set this together on your Start call.</dd></div>
        <div><dt className="font-semibold">What if I travel or have a busy week?</dt><dd>Tell me and I&apos;ll adjust the week. If you need longer off, we can pause.</dd></div>
        <div><dt className="font-semibold">I have an injury or a medical condition.</dt><dd>Tell me on the registration form and the health questionnaire. Everything is planned around it, and I may ask for your doctor&apos;s go-ahead first.</dd></div>
        <div><dt className="font-semibold">Is the app finished?</dt><dd>It&apos;s new and in beta. If something doesn&apos;t work or feels clunky, tell me in Chat.</dd></div>
      </dl>
    ),
  },
];

export default function OnboardingGuide({ open = false }: { open?: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      {GUIDE.map((s, i) => (
        <details key={s.title} open={open && i === 0} className="group rounded-2xl border border-line bg-white px-4 py-3">
          <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-ink">
            {s.title}
            <span className="text-navy transition group-open:rotate-90">›</span>
          </summary>
          <div className="mt-2 space-y-2 text-[15px] leading-relaxed text-ink/85">{s.body}</div>
        </details>
      ))}
    </div>
  );
}
