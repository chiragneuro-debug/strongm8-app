"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChatIcon, MeIcon, PlanIcon, ProgressIcon, TodayIcon } from "./icons";
import { fmtDuration, MAX_VIDEO_SECONDS } from "@/lib/upload";

// The first-sign-in tour (Chirag, 2026-12-01): every tab and feature, how the
// weekly plan and weekly payments work, that plans move on weekly no matter
// how much was finished, and that chat, form videos and physique photos all
// live in the app. Skippable; can be replayed from Me.

export const TOUR_KEY = "sm8-tour-done-v1";
// Updated 2026-12-03 with new features (clients who already saw the tour get
// the What's new card on Today instead) and 2026-12-06 for the move from Sheets.

type TabKey = "today" | "plan" | "progress" | "chat" | "me" | null;
type Step = { tab: TabKey; title: string; body: ReactNode; visual: ReactNode };

const TABS: { key: Exclude<TabKey, null>; label: string; Icon: (p: { className?: string }) => JSX.Element }[] = [
  { key: "today", label: "Today", Icon: TodayIcon },
  { key: "plan", label: "Plan", Icon: PlanIcon },
  { key: "progress", label: "Progress", Icon: ProgressIcon },
  { key: "chat", label: "Chat", Icon: ChatIcon },
  { key: "me", label: "Me", Icon: MeIcon },
];

// --- little mock-ups of the real screens -----------------------------------
function Phone({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-[17rem] rounded-2xl border border-line bg-paper p-3 shadow-sm">{children}</div>;
}
function MiniCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-line bg-white p-2.5 text-left text-[12px] leading-snug text-ink ${className}`}>{children}</div>;
}
function MiniButton({ children, tone = "navy" }: { children: ReactNode; tone?: "navy" | "amber" | "outline" }) {
  const cls = tone === "navy" ? "bg-navy text-white" : tone === "amber" ? "bg-amber text-white" : "border border-navy text-navy";
  return <span className={`mt-1.5 inline-block rounded-lg px-2.5 py-1 text-[11px] font-semibold ${cls}`}>{children}</span>;
}
function Tile() {
  return (
    <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-[22%] bg-navy text-3xl font-extrabold text-white shadow-md">
      M<span className="text-amber">8</span>
    </div>
  );
}
function Row({ icon, title, text }: { icon: ReactNode; title: string; text: ReactNode }) {
  return (
    <div className="flex gap-3 rounded-xl bg-white p-3 text-left shadow-sm ring-1 ring-line">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy-tint text-lg">{icon}</div>
      <div>
        <p className="text-sm font-semibold text-ink">{title}</p>
        <p className="text-[13px] leading-snug text-ink/80">{text}</p>
      </div>
    </div>
  );
}

function steps(first: string): Step[] {
  return [
    {
      tab: null,
      title: `Welcome to StrongM8${first ? `, ${first}` : ""}`,
      body: (
        <>
          Your plan, logs and check-ins with Chirag, all in one place. Here&apos;s a one-minute look around.
          <span className="mt-3 block rounded-xl bg-amber-tint px-3 py-2 text-[13px] text-ink">
            <b>Coming from Google Sheets?</b> Your current plan, past weeks, weigh-ins and fitness tests are already here. Log everything in the app from now on:
            your sheet is closed.
          </span>
        </>
      ),
      visual: <Tile />,
    },
    {
      tab: null,
      title: "How it works",
      body: <>Two things run every week.</>,
      visual: (
        <div className="flex flex-col gap-2">
          <Row icon="📅" title="A new plan every week" text="Chirag updates your plan once a week, on your plan day: the day your next week starts." />
          <Row icon="💳" title="Paid weekly" text="Your subscription is charged automatically each week by UPI Autopay or card. You can see it under Me → Membership." />
        </div>
      ),
    },
    {
      tab: null,
      title: "Your plan moves on every week",
      body: (
        <>
          Your next week&apos;s plan arrives on your plan day <b>however much of this week you&apos;ve finished</b>. So log what you actually did, even if it
          isn&apos;t everything: your next week is built on it.
        </>
      ),
      visual: (
        <div className="flex flex-col gap-2 text-left">
          <MiniCard>
            <b>Day before your plan day</b>
            <br />A reminder to finish logging and do your weekly check-in.
          </MiniCard>
          <MiniCard className="border-navy/40 bg-navy-tint">
            <b>Plan day, 12:00</b>
            <br />Your next week is prepared, whatever&apos;s logged.
          </MiniCard>
          <MiniCard className="border-done/40 bg-done-tint">
            <b>Finished early?</b> Do your check-in and tap
            <br />
            <MiniButton>I&apos;m done with this week</MiniButton>
          </MiniCard>
        </div>
      ),
    },
    {
      tab: "today",
      title: "Today",
      body: (
        <>
          What&apos;s on for today: your session, cardio and mobility, plus your daily weigh-in and food log. Weigh yourself in the morning, before food.{" "}
          <b>Missed a day?</b> Tap any of the last 7 days to fill it in.
        </>
      ),
      visual: (
        <Phone>
          <p className="mb-1.5 text-left text-[10px] font-semibold uppercase tracking-wide text-muted">Day 3 of Week 12</p>
          <MiniCard>
            <b>Session 2</b> · 6 exercises
            <br />
            <MiniButton>Start session</MiniButton>
          </MiniCard>
          <MiniCard className="mt-1.5">
            <b>Cardio</b> · Cycling, 30 min, Zone 2
          </MiniCard>
          <MiniCard className="mt-1.5">
            <b>Today&apos;s check-in</b>
            <div className="mt-1 grid grid-cols-3 gap-1 text-[10px] text-muted">
              <span className="rounded border border-line px-1 py-0.5">Weight</span>
              <span className="rounded border border-line px-1 py-0.5">Calories</span>
              <span className="rounded border border-line px-1 py-0.5">Protein</span>
            </div>
          </MiniCard>
          <div className="mt-1.5 flex justify-between gap-0.5 text-[9px] text-muted">
            {["Th", "Fr", "Sa", "Su", "Mo", "Tu", "We"].map((d, k) => (
              <span key={d} className={`flex-1 rounded py-0.5 ${k === 6 ? "bg-navy text-white" : k === 3 ? "border border-amber text-amber" : "border border-line"}`}>{d}</span>
            ))}
          </div>
        </Phone>
      ),
    },
    {
      tab: "plan",
      title: "Plan and logging",
      body: (
        <>
          <b>Plan</b> shows your whole week. Open a session: your targets sit at the top of each exercise and the boxes come filled in with your plan. Hit it?
          Just tap ✓. Warm-ups, supersets and adding an exercise you did are all there too. It saves as you go, even without signal.
        </>
      ),
      visual: (
        <Phone>
          <MiniCard>
            <b>Goblet Squat</b>
            <div className="mt-1 grid grid-cols-3 gap-1 text-center">
              {[["3", "sets"], ["10–12", "reps"], ["16", "kg"]].map(([v, l]) => (
                <span key={l} className="rounded-md bg-navy-tint py-0.5">
                  <b className="block text-[13px] text-navy">{v}</b>
                  <span className="text-[9px] text-muted">{l}</span>
                </span>
              ))}
            </div>
            <div className="mt-1.5 grid grid-cols-[1.4rem_1fr_1fr_1fr_1.2rem] items-center gap-1 text-[10px]">
              <span className="text-muted">Set</span><span className="text-muted">Reps</span><span className="text-muted">kg</span><span className="text-muted">RIR</span><span />
              <span>1</span><span className="rounded border border-line px-1">12</span><span className="rounded border border-line px-1">16</span><span className="rounded border border-line px-1">2</span><span className="font-bold text-done">✓</span>
              <span>2</span><span className="rounded border border-line px-1">11</span><span className="rounded border border-line px-1">16</span><span className="rounded border border-line px-1">2</span><span className="font-bold text-done">✓</span>
              <span>3</span><span className="rounded border border-line px-1 text-muted">12</span><span className="rounded border border-line px-1 text-muted">16</span><span className="rounded border border-line px-1 text-muted">2</span><span className="text-muted">✓</span>
            </div>
            <MiniButton tone="outline">Same as last time</MiniButton>
          </MiniCard>
        </Phone>
      ),
    },
    {
      tab: "plan",
      title: "Send form videos in the app",
      body: (
        <>
          Tap <b>Send videos</b> at the top of a session and pick all your clips at once, then choose the exercise and set for each. Sound is removed for you, and
          they upload in the background while you keep logging. Up to {fmtDuration(MAX_VIDEO_SECONDS)} each. No WhatsApp needed.
        </>
      ),
      visual: (
        <Phone>
          <MiniCard>
            <b>Send 3 videos</b>
            {[["Romanian Deadlift", "2"], ["Goblet Squat", "3"], ["Leg Press", "1"]].map(([n, set]) => (
              <div key={n} className="mt-1 flex items-center gap-1.5 text-[10px]">
                <span className="h-5 w-4 shrink-0 rounded bg-ink/80" />
                <span className="flex-1 truncate">{n}</span>
                <span className="text-muted">Set {set}</span>
              </div>
            ))}
            <div className="mt-1.5 flex items-center justify-between text-[10px]">
              <span>Remove sound</span>
              <span className="relative h-3.5 w-6 rounded-full bg-navy"><span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-white" /></span>
            </div>
            <MiniButton>Send 3 videos</MiniButton>
          </MiniCard>
        </Phone>
      ),
    },
    {
      tab: "chat",
      title: "Chat with Chirag here",
      body: <>Questions, how a session felt, a niggle, a change of plans: message Chirag in <b>Chat</b>. You can send photos and videos too, and you&apos;ll get a notification when Chirag replies.</>,
      visual: (
        <Phone>
          <div className="flex flex-col gap-1.5 text-[12px]">
            <span className="max-w-[80%] self-end rounded-2xl rounded-br-sm bg-navy px-2.5 py-1.5 text-left text-white">Left knee felt tight on lunges today</span>
            <span className="max-w-[80%] self-start rounded-2xl rounded-bl-sm bg-white px-2.5 py-1.5 text-left text-ink ring-1 ring-line">Thanks. Send me a video of your next set?</span>
            <span className="max-w-[80%] self-end rounded-2xl rounded-br-sm bg-navy px-2.5 py-1.5 text-left text-white">▶ Video · Reverse Lunge, set 2</span>
          </div>
        </Phone>
      ),
    },
    {
      tab: "me",
      title: "Physique photos",
      body: <>Upload progress photos under <b>Me → Physique photos</b>. It&apos;s optional, there&apos;s a short guide on taking them, and only you and Chirag can see them.</>,
      visual: (
        <Phone>
          <MiniCard>
            <b>Physique photos</b>
            <br />
            <span className="text-muted">Optional. Only you and your coach can see them.</span>
            <div className="mt-1.5 flex gap-1.5">
              {["Front", "Side", "Back"].map((x) => (
                <span key={x} className="flex h-12 w-10 items-end justify-center rounded-md bg-navy-tint pb-0.5 text-[9px] text-navy">{x}</span>
              ))}
            </div>
            <MiniButton>Add photos</MiniButton>
          </MiniCard>
        </Phone>
      ),
    },
    {
      tab: "progress",
      title: "Progress",
      body: (
        <>
          Your week at a glance: consistency, weight trend and Chirag&apos;s weekly note. <b>Your lifts</b> compares every exercise with the last 4 weeks. Your
          fitness tests, and how to do each retest, are here too.
        </>
      ),
      visual: (
        <Phone>
          <MiniCard>
            <b>Chirag&apos;s note · Week 11</b>
            <p className="mt-0.5 text-muted">Solid week. All three sessions done and squats up 2 kg…</p>
          </MiniCard>
          <MiniCard className="mt-1.5">
            <b>Consistency</b>
            {[["Sessions", 100], ["Cardio", 66], ["Weigh-ins", 85]].map(([k, v]) => (
              <div key={k as string} className="mt-1 flex items-center gap-1.5 text-[10px]">
                <span className="w-14 text-muted">{k}</span>
                <span className="h-1.5 flex-1 rounded bg-paper"><span className={`block h-1.5 rounded ${(v as number) >= 80 ? "bg-navy" : "bg-amber"}`} style={{ width: `${v}%` }} /></span>
              </div>
            ))}
          </MiniCard>
          <MiniCard className="mt-1.5">
            <b>Your lifts</b>
            <div className="mt-0.5 flex items-center justify-between text-[10px]">
              <span>Goblet Squat · best 16 kg × 12</span>
              <span className="rounded bg-done-tint px-1 font-semibold text-done">▲ up</span>
            </div>
          </MiniCard>
        </Phone>
      ),
    },
    {
      tab: "me",
      title: "Book your calls here",
      body: (
        <>
          Book, move or cancel your calls with Chirag in the app: <b>Me → Calls with Chirag</b> shows the free times, and a Google Meet link is added for you.
          Your next call shows on Today, with a <b>Join Google Meet</b> button.
        </>
      ),
      visual: (
        <Phone>
          <MiniCard>
            <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">Next call</span>
            <br />
            <b>Weekly follow-up · Tue 8 Dec, 7:30 pm</b>
            <br />
            <MiniButton>Join Google Meet</MiniButton>
          </MiniCard>
          <MiniCard className="mt-1.5">
            <b>Pick a time</b>
            <div className="mt-1.5 grid grid-cols-3 gap-1 text-center text-[10px]">
              {["Mon 6:00 pm", "Tue 7:30 pm", "Wed 8:00 am"].map((x, k) => (
                <span key={x} className={`rounded-md px-1 py-1 ${k === 1 ? "bg-navy text-white" : "border border-line text-ink"}`}>{x}</span>
              ))}
            </div>
          </MiniCard>
        </Phone>
      ),
    },
    {
      tab: "me",
      title: "Me",
      body: <>Your membership and payments, your calls, physique photos and notifications. Turn notifications on so you don&apos;t miss a new plan, a reply or a call.</>,
      visual: (
        <Phone>
          {[["Membership", "Your weekly plan · UPI Autopay or card"], ["Calls", "Book your next call"], ["Notifications", "New plan, messages, reminders"]].map(([a, b]) => (
            <MiniCard key={a} className="mb-1.5 last:mb-0">
              <b>{a}</b>
              <br />
              <span className="text-muted">{b}</span>
            </MiniCard>
          ))}
        </Phone>
      ),
    },
  ];
}

export default function WelcomeTour({ firstName = "", onClose }: { firstName?: string; onClose: () => void }) {
  const all = steps(firstName);
  const [i, setI] = useState(0);
  const touch = useRef<number | null>(null);
  const s = all[i];
  const last = i === all.length - 1;
  const next = () => (last ? onClose() : setI(i + 1));
  const back = () => setI(Math.max(0, i - 1));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setI((x) => Math.min(all.length - 1, x + 1));
      if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [all.length, onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Welcome tour"
      className="fixed inset-0 z-50 flex flex-col bg-paper"
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touch.current == null) return;
        const dx = e.changedTouches[0].clientX - touch.current;
        if (dx < -50) next();
        if (dx > 50) back();
        touch.current = null;
      }}
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted">{i + 1} of {all.length}</span>
          {!last && (
            <button onClick={onClose} className="rounded-full px-3 py-1.5 text-sm font-medium text-muted hover:text-ink">
              Skip
            </button>
          )}
        </div>

        <div key={i} className="flex flex-1 flex-col justify-center gap-5 py-4 text-center motion-safe:animate-[fadein_.25s_ease-out]">
          <div>{s.visual}</div>
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-ink">{s.title}</h2>
            <p className="mx-auto mt-2 max-w-sm text-[15px] leading-relaxed text-ink/85">{s.body}</p>
          </div>
        </div>

        {/* Where this lives: the real tab bar, with this step's tab lit up */}
        <div className={`mb-4 grid grid-cols-5 rounded-2xl bg-white py-1.5 ring-1 ring-line ${s.tab ? "" : "opacity-40"}`} aria-hidden>
          {TABS.map(({ key, label, Icon }) => (
            <span key={key} className={`flex flex-col items-center gap-0.5 text-[10px] font-medium ${s.tab === key ? "text-navy" : "text-muted"}`}>
              <span className={`rounded-full p-1 ${s.tab === key ? "bg-navy-tint ring-2 ring-navy/30" : ""}`}>
                <Icon className="h-5 w-5" />
              </span>
              {label}
            </span>
          ))}
        </div>

        <div className="mb-4 flex justify-center gap-1.5" aria-hidden>
          {all.map((_, k) => (
            <button key={k} onClick={() => setI(k)} className={`h-1.5 rounded-full transition-all ${k === i ? "w-5 bg-navy" : "w-1.5 bg-line"}`} tabIndex={-1} />
          ))}
        </div>

        <div className="flex gap-3">
          {i > 0 && (
            <button onClick={back} className="flex-1 rounded-xl border border-line bg-white py-3 text-base font-medium text-ink">
              Back
            </button>
          )}
          <button onClick={next} className="flex-[2] rounded-xl bg-navy py-3 text-base font-semibold text-white">
            {i === 0 ? "Show me around" : last ? "Let's go" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
