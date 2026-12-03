import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { assessmentTasks, type Onboarding } from "@/lib/onboarding";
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
export default async function Steps({ clientId, status, o, today, timeZone }: { clientId: string; status: string; o: Onboarding; today: string; timeZone: string }) {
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
  else if (status !== "onboarded" && !assessBooked)
    next = {
      title: "Book your assessment call",
      body: `${status === "in_assessment" ? "Your assessments are done. " : "Pick a date by when you'll have finished your assessments. "}We go through your results and agree your plan.`,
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
          <Row done title="Onboarding fee and About you" />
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
            href={status !== "onboarded" ? "/book" : undefined}
            action={status !== "onboarded" ? (assessBooked ? "Change" : "Book") : undefined}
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

