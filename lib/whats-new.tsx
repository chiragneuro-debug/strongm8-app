import type { ReactNode } from "react";
import { fmtDuration, MAX_VIDEO_SECONDS } from "@/lib/video-limits";

// What's new in the app, for the clients testing it. Bump WHATS_NEW_VERSION
// when adding a batch: the Today card shows again until they've opened it,
// and the coach's "Tell clients" button sends one notification per version.

export const WHATS_NEW_VERSION = "2026-12-03";
export const WHATS_NEW_SEEN_KEY = "sm8-whats-new-seen";

export type NewThing = { icon: string; title: string; body: ReactNode; where: string };

export const WHATS_NEW_TITLE = "New since the beta started";

export function whatsNew(): NewThing[] {
  return [
    {
      icon: "🎯",
      title: "Your targets, front and centre",
      where: "Plan → open a session",
      body: (
        <>
          Sets, reps and load sit in big tiles at the top of every exercise. The boxes come filled in with your plan, so if you hit it, just tap ✓.{" "}
          <b>Same as last time</b> still fills in last week&apos;s numbers. Only the exercise you&apos;re on is open; the next one opens when you finish.
        </>
      ),
    },
    {
      icon: "🎥",
      title: "Send all your videos at once",
      where: "Send videos, at the top of a session",
      body: (
        <>
          Pick several clips from Photos in one go and choose the exercise and set for each. <b>Sound is removed</b> before they upload (you can switch that off).
          They upload in the background while you keep logging, and carry on next time you open the app if you close it. Videos can now be up to{" "}
          {fmtDuration(MAX_VIDEO_SECONDS)} long.
        </>
      ),
    },
    {
      icon: "🔔",
      title: "A bell when your rest is up",
      where: "Rest timer, after each set",
      body: (
        <>
          When your rest ends you&apos;ll hear a bell and see <b>Rest&apos;s over</b>. With your phone locked, it comes as a notification instead, so turn
          notifications on under Me. Tap 🔔 on the timer to switch the sound off.
        </>
      ),
    },
    {
      icon: "📅",
      title: "Missed a day? Fill it in later",
      where: "Today",
      body: <>Tap any of the last 7 days to add or fix your weight, calories, macros or cardio. No more lost days.</>,
    },
    {
      icon: "🗓️",
      title: "A clearer week",
      where: "Plan",
      body: (
        <>
          A colour schedule shows the whole week at a glance, with your sessions and cardio numbered. Open a cardio to see what to do, then log it. Chirag&apos;s
          &ldquo;New this week&rdquo; note shows once, then folds away.
        </>
      ),
    },
    {
      icon: "🔥",
      title: "Warm-ups, set-by-set targets and supersets",
      where: "Plan → open a session",
      body: (
        <>
          Log your warm-up sets (they don&apos;t count toward your training volume). When Chirag sets a different target for each set, you&apos;ll see it per
          set. In a superset, the rest timer starts after the last exercise of the pair. You can change the rest time too, or add or remove 15 seconds.
        </>
      ),
    },
    {
      icon: "📈",
      title: "Your lifts, week by week",
      where: "Progress → this week's report",
      body: <>Every exercise compared with the last 4 weeks: volume, estimated 1-rep max and best set, with a badge showing how it moved since last week.</>,
    },
    {
      icon: "➕",
      title: "Add an exercise you did",
      where: "Bottom of a session",
      body: <>Pick it from the exercise library, or type a new one and Chirag will add it. Tap <b>Exercise demo</b> on any exercise to see how it&apos;s done.</>,
    },
    {
      icon: "🧪",
      title: "How to do each retest",
      where: "Progress, when your retest is due",
      body: <>A short how-to guide sits under every fitness test, so you know exactly how to do it and what to write down.</>,
    },
    {
      icon: "⚡",
      title: "Faster",
      where: "Everywhere",
      body: <>Screens load noticeably quicker, especially Progress.</>,
    },
  ];
}

/** The list itself, shared by the client page and the coach preview. */
export function WhatsNewList() {
  return (
    <ul className="flex flex-col gap-3">
      {whatsNew().map((t) => (
        <li key={t.title} className="flex gap-3 rounded-2xl border border-line bg-white p-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-navy-tint text-xl" aria-hidden>
            {t.icon}
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-ink">{t.title}</p>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t.where}</p>
            <p className="mt-1 text-sm leading-relaxed text-ink/85">{t.body}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
