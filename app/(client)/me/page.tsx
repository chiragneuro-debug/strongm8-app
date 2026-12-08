import { requireClient } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { MembershipCard } from "@/components/billing/client-billing";
import { todayIn } from "@/lib/program";
import Link from "next/link";
import { tourOn } from "@/lib/tour";
import SignOutButton from "@/components/sign-out-button";
import DeleteAccount from "@/components/delete-account";
import PushSetup from "@/components/push-setup";
import NotificationSettingsForm from "@/components/notification-settings";
import NextCall from "@/components/next-call";
import type { NotificationSettings } from "@/lib/chat";
import { RestWeekdays } from "@/components/rest-day";
import TakeBreak from "@/components/take-break";
import { createAdminClient } from "@/lib/supabase/admin";
import { pauseStatus } from "@/lib/pause-server";
import { BLOCKER_TEXT, nextFreeOn, selfPauseOn } from "@/lib/pause";

async function BreakCard({ clientId }: { clientId: string }) {
  const admin = createAdminClient();
  if (!admin) return null;
  const st = await pauseStatus(admin, clientId).catch(() => null);
  if (!st || (st.blocker === "status" && !st.open)) return null;
  return (
    <TakeBreak
      today={st.today}
      open={st.open ? { byClient: st.open.by_client, startedOn: st.open.started_on, lastDay: st.open.last_day } : null}
      allowance={st.allowance}
      blocker={st.blocker === "open" ? null : st.blocker}
      blockerText={st.blocker ? BLOCKER_TEXT[st.blocker] : null}
      lastDay={st.lastDay}
      nextFree={nextFreeOn(st.pauses, st.today)}
      manual={st.manual}
    />
  );
}

export default async function MePage() {
  const viewer = await requireClient();
  const { client } = viewer;
  const supabase = createClient();
  const [{ data: restrictions }, { data: ns }, { data: billing }, { data: restRows }] = await Promise.all([
    supabase.from("my_restrictions").select("id, client_label, client_explanation"),
    supabase.from("notification_settings").select("messages, new_week, reminders, email, reminder_hour").eq("user_id", viewer.userId).maybeSingle(),
    supabase.from("clients").select("currency, paid_till").eq("id", client.id).single(),
    supabase.from("rest_days").select("weekday").eq("client_id", client.id).not("weekday", "is", null),
  ]);
  const settings: NotificationSettings = ns ?? { messages: true, new_week: true, reminders: true, email: true, reminder_hour: 19 };

  const facts = [
    ["Training phase", client.phase],
    ["Nutrition", client.nutrition_phase],
    ["Week", client.current_week?.toString()],
  ].filter(([, v]) => v) as [string, string][];

  return (
    <>
      <PageHeader title={client.name} eyebrow={viewer.email} />
      <div className="flex flex-col gap-4">
        {facts.length > 0 && (
          <Card>
            <dl className="grid grid-cols-3 gap-3">
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd className="mt-0.5 font-semibold text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
        )}

        {restrictions && restrictions.length > 0 && (
          <Card>
            <SectionTitle>What we&apos;re working around</SectionTitle>
            <ul className="flex flex-col gap-2 text-sm">
              {restrictions.map((r) => (
                <li key={r.id}>
                  <span className="font-semibold text-ink">{r.client_label}</span>
                  {r.client_explanation && <span className="text-muted"> — {r.client_explanation}</span>}
                </li>
              ))}
            </ul>
          </Card>
        )}


        <MembershipCard clientId={client.id} currency={billing?.currency ?? "INR"} today={todayIn(client.timezone)} paidTill={billing?.paid_till ?? null} status={client.status} />

        {selfPauseOn(client.name) && <BreakCard clientId={client.id} />}

        <NextCall clientId={client.id} timeZone={client.timezone} />

        {tourOn(viewer.client.name) && <Link href="/me?tour=1" className="block">
          <Card className="flex items-center justify-between">
            <span>
              <span className="block font-semibold text-ink">How the app works</span>
              <span className="block text-sm text-muted">Take the tour again</span>
            </span>
            <span className="text-navy">→</span>
          </Card>
        </Link>}

        <Link href="/whats-new" className="block">
          <Card className="flex items-center justify-between">
            <span>
              <span className="block font-semibold text-ink">What&apos;s new</span>
              <span className="block text-sm text-muted">What&apos;s changed in the app</span>
            </span>
            <span className="text-navy">→</span>
          </Card>
        </Link>

        <Link href="/photos" className="block">
          <Card className="flex items-center justify-between">
            <span>
              <span className="block font-semibold text-ink">Physique photos</span>
              <span className="block text-sm text-muted">Optional. Only you and your coach can see them.</span>
            </span>
            <span className="text-navy">→</span>
          </Card>
        </Link>



        <Card>
          <SectionTitle>Rest days</SectionTitle>
          <p className="-mt-1 text-sm text-muted">Days you never train. Today shows rest instead of that day&apos;s session.</p>
          <RestWeekdays clientId={client.id} initial={((restRows ?? []) as { weekday: number }[]).map((r) => r.weekday)} />
        </Card>

        <details className="group rounded-2xl border border-line bg-white p-4">
          <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted">
            Notifications
            <span className="text-base normal-case transition group-open:rotate-90">›</span>
          </summary>
          <div className="mt-3">
            <PushSetup />
            <NotificationSettingsForm initial={settings} />
          </div>
        </details>

        <Card className="border-amber/50 bg-amber-tint">
          <p className="font-semibold text-ink">
            How&apos;s the app working for you?
          </p>
          <p className="mt-0.5 text-sm text-ink/80">Tell Chirag what works, what doesn&apos;t and what you&apos;d change.</p>
          <Link href="/app-feedback" className="mt-2 inline-block text-sm font-semibold text-navy">
            Send feedback on the app →
          </Link>
        </Card>

        <div className="pt-2 text-center">
          <SignOutButton />
        </div>
        <div className="text-center">
          <DeleteAccount />
        </div>
      </div>
    </>
  );
}
