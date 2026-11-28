import Link from "next/link";
import { firstName, requireClient } from "@/lib/auth";
import { dayOfWeek, getCurrentWeek, todayIn } from "@/lib/program";
import { Callout, Card, PageHeader, SectionTitle } from "@/components/ui";
import { CardioItem, MobilityList, SessionBlock } from "@/components/program-blocks";

export default async function TodayPage() {
  const viewer = await requireClient();
  const { client } = viewer;
  const week = await getCurrentWeek(client.id);
  const greeting = `Hey ${firstName(client.name)}`;

  if (!week) {
    return (
      <>
        <PageHeader eyebrow={greeting} title="Today" />
        <Card className="text-center">
          <p className="font-medium text-ink">Your plan isn&apos;t live yet</p>
          <p className="mt-1 text-sm text-muted">Chirag will publish it soon — you&apos;ll see it here.</p>
        </Card>
      </>
    );
  }

  const today = todayIn(client.timezone);
  const day = dayOfWeek(week.start_date, today);
  const weekOver = day !== null && day > 7;
  const notStarted = day !== null && day < 1;
  const scheduled = day && day >= 1 && day <= 7 ? week.schedule.find((d) => d.day_number === day) : undefined;
  const session = scheduled?.session_id ? week.sessions.find((s) => s.id === scheduled.session_id) : undefined;
  const mobility = scheduled?.mobility_set ? week.mobility.filter((m) => m.set_label === scheduled.mobility_set) : [];
  const cardio = day ? week.cardio.filter((c) => c.day_number === day) : [];
  const restDay = scheduled && !session && cardio.length === 0;

  const dateLabel = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: client.timezone }).format(new Date());

  return (
    <>
      <PageHeader
        eyebrow={greeting}
        title={day && day >= 1 && day <= 7 ? `Day ${day} of Week ${week.week_number}` : `Week ${week.week_number}`}
        aside={<p className="pt-1 text-right text-sm text-muted">{dateLabel}</p>}
      />

      <div className="flex flex-col gap-4">
        {week.client_note && day === 1 && <Callout title="New this week">{week.client_note}</Callout>}

        {(weekOver || notStarted || day === null) && (
          <Card>
            <p className="font-medium text-ink">
              {weekOver
                ? "This week's plan is done. Your next week will appear here once Chirag publishes it."
                : notStarted
                  ? "Your week hasn't started yet."
                  : "Pick a session from your plan for today."}
            </p>
            <Link href="/plan" className="mt-2 inline-block text-sm font-medium text-navy underline underline-offset-2">
              See the full week
            </Link>
          </Card>
        )}

        {restDay && (
          <Card>
            <p className="font-medium text-ink">No session or cardio today.</p>
            <p className="mt-1 text-sm text-muted">Recover well — mobility below if it&apos;s on the plan.</p>
          </Card>
        )}

        {mobility.length > 0 && (
          <Card>
            <SectionTitle>Mobility · Set {scheduled?.mobility_set}</SectionTitle>
            <MobilityList items={mobility} />
          </Card>
        )}

        {session && (
          <Card>
            <SessionBlock session={session} />
            <p className="mt-4 rounded-xl bg-paper px-3 py-2 text-center text-sm text-muted">
              Logging your sets arrives with the next update.
            </p>
          </Card>
        )}

        {cardio.map((c) => (
          <Card key={c.id}>
            <SectionTitle>Cardio</SectionTitle>
            <CardioItem c={c} />
          </Card>
        ))}
      </div>
    </>
  );
}
