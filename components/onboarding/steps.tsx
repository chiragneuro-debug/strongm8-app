import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { assessmentTasks, isV2, type Onboarding } from "@/lib/onboarding";
import { daysBetween, deadlineFor, fmtDay } from "@/lib/onboarding-deadline";
import { Card, SectionTitle } from "@/components/ui";
import NextCall from "@/components/next-call";

type Call = { call_type: string; starts_at: string } | null;

function Row({ done, now, title, sub, href, action }: { done?: boolean; now?: boolean; title: string; sub?: React.ReactNode; href?: string; action?: string }) {
  const body = (
    <>
      <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${done ? "bg-done text-white" : now ? "bg-navy text-white" : "border border-line text-transparent"}`}>
        {done ? "✓" : now ? "•" : ""}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block ${done ? "text-muted" : now ? "font-semibold text-ink" : "text-ink/70"}`}>{title}</span>
        {sub && <span className="block text-xs text-muted">{sub}</span>}
      </span>
      {href && action && <span className="shrink-0 text-sm font-medium text-navy">{action} →</span>}
    </>
  );
  return <li>{href ? <Link href={href} className="flex items-start gap-3 py-2.5">{body}</Link> : <div className="flex items-start gap-3 py-2.5">{body}</div>}</li>;
}

/** Getting started: everything from registration to the assessment call on one list, with the next step and the 2-week deadline. */
export default async function Steps(props: { clientId: string; status: string; o: Onboarding; today: string; timeZone: string }) {
  return isV2(props.o) ? <StepsV2 {...props} /> : <StepsV1 {...props} />;
}

/** The new way in: About you → level check → tests (+ food, workouts) → Start call → plan. Bloods and DEXA by Week 4. */
async function StepsV2({ clientId, status, o, today, timeZone }: { clientId: string; status: string; o: Onboarding; today: string; timeZone: string }) {
  const admin = createAdminClient();
  const { data: rows } = !admin
    ? { data: null }
    : await admin.from("bookings").select("call_type, starts_at, status, ends_at").eq("client_id", clientId).in("call_type", ["start", "hello"]).neq("status", "cancelled").order("starts_at");
  const all = (rows ?? []) as { call_type: string; starts_at: string; status: string; ends_at: string }[];
  const upcoming = (type: string) => all.find((b) => b.call_type === type && b.status === "booked" && Date.parse(b.ends_at) > Date.now()) ?? null;
  const startBooked = upcoming("start");
  const helloBooked = upcoming("hello");
  const hadHello = all.some((b) => b.call_type === "hello");
  const when = (ts: string) => new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(ts));
  const tasks = assessmentTasks(o, status);
  const tests = tasks.find((t) => t.key === "tests")!;
  const leftRequired = tasks.filter((t) => !t.done && !t.optional).length;
  const levelDone = !!o.level_confirmed_at || status !== "onboarded";
  const deadline = status === "onboarded" ? null : deadlineFor(o, timeZone);
  const daysLeft = deadline ? daysBetween(today, deadline) : null;

  let next: { title: string; body: string; href: string; cta: string } | null = null;
  if (status === "onboarded") {
    const food = tasks.find((t) => t.key === "food")!;
    if (!food.done) next = { title: "While I check your level", body: "Start your 3-day food log and send your recent workouts. Your fitness tests open as soon as I've checked your level, usually within a day.", href: "/start/food", cta: "Start the food log" };
  } else if (!tests.done && !tests.locked) {
    next = { title: "Do your fitness tests", body: `About 45 minutes, in one go if you can. ${startBooked ? "" : "Once your assessments are all in, you can book your Start call."}`.trim(), href: "/start/tests", cta: "Open the tests" };
  } else if (status === "pre_assessment" && !startBooked) {
    const todo = tasks.find((t) => !t.done && !t.locked && !t.optional);
    if (todo) next = { title: "Finish your assessments", body: `Next up: ${todo.label}. Once they're all in, you can book your Start call.`, href: todo.href, cta: "Continue" };
  } else if (!startBooked) {
    next = {
      title: "Book your Start call",
      body: `${leftRequired === 0 ? "Your assessments are done. " : ""}40 minutes on Google Meet: we go through your results and agree your plan, and your Week 1 follows soon after.`,
      href: "/book",
      cta: "Pick a time",
    };
  }

  return (
    <>
      {deadline && daysLeft !== null && !startBooked && (
        <div className={`rounded-2xl px-4 py-3 text-sm ${daysLeft <= 2 ? "bg-amber-tint text-ink ring-1 ring-amber/50" : "bg-navy-tint text-ink"}`}>
          <p className="font-semibold">
            Start call by {fmtDay(deadline)} · {daysLeft > 1 ? `${daysLeft} days left` : daysLeft === 1 ? "1 day left" : daysLeft === 0 ? "today" : "deadline passed"}
          </p>
          <p className="mt-0.5 text-ink/80">
            {daysLeft < 0 ? "Please message me today. Your place may be passed to someone on the waitlist." : "That's a week from when your tests opened. After it, your place may be passed to someone on the waitlist."}{" "}
            <a href="https://strongm8.com/refund_returns" target="_blank" rel="noreferrer" className="underline">Refund policy</a>
          </p>
        </div>
      )}

      {next && (
        <Card className="border-navy/30">
          <SectionTitle>{next.title}</SectionTitle>
          <p className="mb-3 text-sm text-ink/85">{next.body}</p>
          <Link href={next.href} className="inline-block rounded-xl bg-navy px-5 py-2.5 text-sm font-semibold text-white">{next.cta}</Link>
        </Card>
      )}
      {(startBooked || helloBooked) && <NextCall clientId={clientId} timeZone={timeZone} />}

      <Card>
        <SectionTitle>Your steps</SectionTitle>
        <ol className="divide-y divide-line">
          <Row done={!!o.fee_paid_at && !!o.registration_at} title="Onboarding fee and About you" />
          <Row done={levelDone} now={!levelDone} title="Chirag checks your level" sub={levelDone ? undefined : "Usually within a day. It decides which fitness tests you get."} />
          {tasks.map((t) => (
            <Row
              key={t.key}
              done={t.done}
              now={!t.done && !t.locked && !t.optional}
              title={t.label}
              sub={t.locked ? t.lockedWhy ?? undefined : t.optional && !t.done ? "Doesn't hold anything up: send them when you have them" : undefined}
              href={t.locked ? undefined : t.href}
              action={t.locked ? undefined : t.done ? "Review" : "Start"}
            />
          ))}
          <Row
            now={levelDone && leftRequired === 0 && !startBooked}
            title="Start call (40 minutes)"
            sub={startBooked ? `Booked: ${when(startBooked.starts_at)}` : deadline ? `By ${fmtDay(deadline)}` : "Within a week of your tests opening"}
            href={levelDone && (startBooked || status !== "pre_assessment") ? "/book" : undefined}
            action={levelDone && (startBooked || status !== "pre_assessment") ? (startBooked ? "Change" : "Book") : undefined}
          />
          <Row title="Your plan" sub="Usually ready within a day or two of the call" />
        </ol>
      </Card>
      {o.parq_flagged && !o.parq_cleared_at && (
        <Card className="border-amber/60 bg-amber-tint text-sm text-ink">
          You answered yes to one or more health questions. I&apos;ll go through them with you (maybe a few questions in Chat) before you do the fitness tests.
        </Card>
      )}
      {!hadHello && !startBooked && ["onboarded", "pre_assessment"].includes(status) && (
        <p className="px-1 text-sm text-muted">
          Want to say hello first? <Link href="/book" className="font-medium text-navy">Book a 10-minute hello call</Link> (optional).
        </p>
      )}
    </>
  );
}

async function StepsV1({ clientId, status, o, today, timeZone }: { clientId: string; status: string; o: Onboarding; today: string; timeZone: string }) {
  const admin = createAdminClient();
  const { data: b } = !admin ? { data: null } : await admin.from("bookings").select("call_type, starts_at").eq("client_id", clientId).eq("status", "booked").gt("ends_at", new Date().toISOString()).order("starts_at").limit(1).maybeSingle();
  const call = b as Call;
  const when = (ts: string) => new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(ts));
  const onbBooked = call?.call_type === "onboarding" ? call : null;
  const assessBooked = call?.call_type === "assessment" ? call : null;
  const tasks = assessmentTasks(o, status);
  const left = tasks.filter((t) => !t.done && !t.locked).length;
  const deadline = status === "onboarded" ? null : deadlineFor(o, timeZone);
  const daysLeft = deadline ? daysBetween(today, deadline) : null;

  // The one thing to do now
  let next: { title: string; body: string; href: string; cta: string } | null = null;
  if (status === "onboarded" && !onbBooked)
    next = { title: "Book your onboarding call", body: "30 minutes with me on Google Meet: your history, health, goals and routine. Your fitness tests open after it.", href: "/book", cta: "Pick a time" };
  else if (status === "pre_assessment" && !assessBooked) {
    const todo = tasks.find((t) => !t.done && !t.locked);
    if (todo) next = { title: "Finish your assessments", body: `${tasks.filter((t) => !t.done && !t.optional).length} to go. Once they're all in, you can book your assessment call: we go through your results and agree your plan.`, href: todo.href, cta: "Continue" };
  } else if (status !== "onboarded" && !assessBooked)
    next = {
      title: "Book your assessment call",
      body: `${status === "in_assessment" ? "Your assessments are done. " : ""}We go through your results and agree your plan.`,
      href: "/book",
      cta: "Pick a time",
    };

  return (
    <>
      {deadline && daysLeft !== null && !assessBooked && (
        <div className={`rounded-2xl px-4 py-3 text-sm ${daysLeft <= 3 ? "bg-amber-tint text-ink ring-1 ring-amber/50" : "bg-navy-tint text-ink"}`}>
          <p className="font-semibold">
            Assessment call by {fmtDay(deadline)} · {daysLeft > 1 ? `${daysLeft} days left` : daysLeft === 1 ? "1 day left" : daysLeft === 0 ? "today" : "deadline passed"}
          </p>
          <p className="mt-0.5 text-ink/80">
            {daysLeft < 0
              ? "Please message me today. Your place may be passed to someone on the waitlist."
              : "That's 2 weeks from your onboarding call. After it, your place may be passed to someone on the waitlist."}{" "}
            <a href="https://strongm8.com/refund_returns" target="_blank" rel="noreferrer" className="underline">Refund policy</a>
          </p>
        </div>
      )}

      {next && (
        <Card className="border-navy/30">
          <SectionTitle>{next.title}</SectionTitle>
          <p className="mb-3 text-sm text-ink/85">{next.body}</p>
          <Link href={next.href} className="inline-block rounded-xl bg-navy px-5 py-2.5 text-sm font-semibold text-white">{next.cta}</Link>
        </Card>
      )}
      {(onbBooked || assessBooked) && <NextCall clientId={clientId} timeZone={timeZone} />}

      <Card>
        <SectionTitle>Your steps</SectionTitle>
        <ol className="divide-y divide-line">
          <Row done={!!o.fee_paid_at && !!o.registration_at} title="Onboarding fee and About you" />
          <Row
            done={status !== "onboarded"}
            now={status === "onboarded"}
            title="Onboarding call"
            sub={status !== "onboarded" ? undefined : onbBooked ? `Booked: ${when(onbBooked.starts_at)}` : "30 minutes on Google Meet"}
            href={status === "onboarded" ? "/book" : undefined}
            action={status === "onboarded" ? (onbBooked ? "Change" : "Book") : undefined}
          />
          {tasks.map((t) => (
            <Row
              key={t.key}
              done={t.done}
              now={!t.done && !t.locked}
              title={t.label}
              sub={t.locked ? t.lockedWhy ?? undefined : t.key === "labs" && !t.done ? "Skip for now if you can't get them yet" : undefined}
              href={t.locked ? undefined : t.href}
              action={t.locked ? undefined : t.done ? "Review" : "Start"}
            />
          ))}
          <Row
            done={false}
            now={status !== "onboarded" && left === 0}
            title="Assessment call"
            sub={assessBooked ? `Booked: ${when(assessBooked.starts_at)}` : deadline ? `By ${fmtDay(deadline)}` : "Within 2 weeks of the onboarding call"}
            href={status !== "onboarded" && (assessBooked || status !== "pre_assessment") ? "/book" : undefined}
            action={status !== "onboarded" && (assessBooked || status !== "pre_assessment") ? (assessBooked ? "Change" : "Book") : undefined}
          />
          <Row title="Your plan" sub="Usually ready a few days after the assessment call" />
        </ol>
      </Card>
      {o.parq_flagged && !o.parq_cleared_at && (
        <Card className="border-amber/60 bg-amber-tint text-sm text-ink">
          You answered yes to one or more health questions. I&apos;ll go through them with you (maybe a few questions in Chat) before you do the fitness tests.
        </Card>
      )}
    </>
  );
}

