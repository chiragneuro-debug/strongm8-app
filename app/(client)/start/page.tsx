import Link from "next/link";
import SharedAssessmentLinks from "@/components/assessment/shared-links";
import { redirect } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/program";
import { feeQuote, getOnboarding, isV2 } from "@/lib/onboarding";
import { billingState } from "@/lib/billing";
import { fmtMoney } from "@/lib/money";
import { isOnboarding } from "@/lib/status";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import NextCall from "@/components/next-call";
import OnboardingGuide from "@/components/onboarding-guide";
import PayFee from "@/components/onboarding/pay-fee";
import AboutYouForm from "@/components/onboarding/about-you-form";
import Steps from "@/components/onboarding/steps";
import CheckoutButton from "@/components/billing/checkout-button";
import RedoTile from "@/components/redo-tile";
import { openRedos } from "@/lib/test-redos";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// The journey, for the progress strip at the top. v2 (the new way in): no
// onboarding call; the level check and tests share a stage.
const STAGES_V2 = [
  { keys: ["waitlisted"], label: "Join" },
  { keys: ["onboarded", "pre_assessment"], label: "Fitness tests" },
  { keys: ["in_assessment"], label: "Start call" },
  { keys: ["post_assessment"], label: "Your plan" },
];
const STAGES_V1 = [
  { keys: ["waitlisted"], label: "Join" },
  { keys: ["onboarded"], label: "Onboarding call" },
  { keys: ["pre_assessment"], label: "Assessments" },
  { keys: ["in_assessment"], label: "Assessment call" },
  { keys: ["post_assessment"], label: "Your plan" },
];

function Done({ children }: { children: React.ReactNode }) {
  return <p className="flex items-center gap-2 text-sm text-ink"><span className="font-bold text-done">✓</span>{children}</p>;
}

export default async function StartPage() {
  const { client } = await requireClient();
  if (!isOnboarding(client.status)) redirect("/today");
  const admin = createAdminClient();
  if (!admin) return <Card className="text-sm text-muted">Something isn&apos;t set up on the server. Please message Chirag.</Card>;
  const today = todayIn(client.timezone);
  const [o, { data: c }, { data: lead }, redos] = await Promise.all([
    getOnboarding(admin, client.id),
    admin.from("clients").select("email, phone, currency").eq("id", client.id).single(),
    // What they wrote on the waitlist form starts the goals answer
    admin.from("waitlist_leads").select("goals").eq("client_id", client.id).not("goals", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    openRedos(createClient(), client.id),
  ]);
  // The 48 hours to pay the onboarding fee, from Chirag's invite
  const { data: win } = !o.fee_paid_at && client.status === "waitlisted"
    ? await admin.from("waitlist_leads").select("invite_expires_at").eq("client_id", client.id).eq("status", "approved").is("signed_up_at", null).not("invite_expires_at", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle()
    : { data: null };
  const msLeft = win?.invite_expires_at ? Date.parse(win.invite_expires_at as string) - Date.now() : null;
  const first = client.name.trim().split(/\s+/)[0];
  const v2 = isV2(o);
  const STAGES = v2 ? STAGES_V2 : STAGES_V1;
  const stageIx = STAGES.findIndex((s) => s.keys.includes(client.status));
  const currency = (c?.currency as string) || "INR";
  // About you shows until their answers are saved, whatever the status (a status set by hand mustn't hide it)
  const needsAboutYou = !!o.fee_paid_at && !o.registration_at && ["waitlisted", "onboarded", "pre_assessment", "in_assessment"].includes(client.status);

  let fee: { label: string; inr: string } | null = null;
  if (!o.fee_paid_at) {
    try {
      const q = await feeQuote(admin, currency, today);
      fee = { label: fmtMoney(q.amountMinor, q.currency), inr: fmtMoney(q.inrMinor, "INR") };
    } catch {
      fee = null;
    }
  }

  return (
    <>
      <PageHeader eyebrow="Getting started" title={`Welcome, ${first}`} />

      {/* Progress strip */}
      <ol className={`mb-5 grid gap-1 ${v2 ? "grid-cols-4" : "grid-cols-5"}`} aria-label="Your progress">
        {STAGES.map((s, i) => (
          <li key={s.label} className="flex flex-col gap-1">
            <span className={`h-1.5 rounded-full ${i < stageIx ? "bg-done" : i === stageIx ? "bg-navy" : "bg-line"}`} />
            <span className={`text-[10px] leading-tight ${i === stageIx ? "font-semibold text-navy" : "text-muted"}`}>{s.label}</span>
          </li>
        ))}
      </ol>

      <div className="flex flex-col gap-4">
        <RedoTile names={redos.map((r) => r.test_name)} />
        {/* 1. Waitlisted: read the guide, pay, register */}
        {client.status === "waitlisted" && !o.fee_paid_at && (
          <>
            <p className="text-[15px] leading-relaxed text-ink/85">
              Before you commit, here&apos;s how training with me works: what to expect, the usual timeline and the fees. Take your time.
            </p>
            {msLeft != null && msLeft > 0 && (
              <p role="status" className="rounded-xl border border-amber/40 bg-amber/10 px-4 py-3 text-sm text-ink">
                Your place is held for {msLeft >= 3600000 ? `${Math.floor(msLeft / 3600000)} more hour${Math.floor(msLeft / 3600000) === 1 ? "" : "s"}` : "less than an hour"}. Pay the onboarding fee below to keep it; after that it goes to the next person on the waitlist.
              </p>
            )}
            <OnboardingGuide open />
            <Card className="border-navy/30">
              <SectionTitle>Ready to start?</SectionTitle>
              <p className="mb-3 text-sm text-ink/85">
                {v2
                  ? "The one-time onboarding fee covers your assessment, my review of it and your Start call, where we agree your plan."
                  : "The one-time onboarding fee covers your onboarding and assessment calls and my review of your assessments."}
                {fee && currency !== "INR" ? ` (${fee.inr}, converted at today's rate.)` : ""}
              </p>
              {fee ? <PayFee amountLabel={fee.label} currency={currency} /> : <p className="text-sm text-red-700">Couldn&apos;t get today&apos;s price. Refresh in a minute.</p>}
            </Card>
          </>
        )}
        {needsAboutYou && (
          <>
            <Done>Onboarding fee paid. Thank you!</Done>
            <Card>
              <SectionTitle>About you</SectionTitle>
              <p className="text-sm text-muted">
                {v2
                  ? "Your goals, routine, training and health, all in one go. It takes about 10 minutes. I'll check your level (usually within a day), and then your fitness tests open."
                  : "Your routine, training and health, all in one go, so I can prepare for your onboarding call. It takes about 10 minutes. Then you can book the call and start your assessments straight away."}
              </p>
            </Card>
            <AboutYouForm initial={{ name: client.name, email: (c?.email as string) ?? "", phone: (c?.phone as string) ?? "", ...(lead?.goals ? { goals: lead.goals as string } : {}) }} />
          </>
        )}

        {/* 2–4. One checklist from registration to the assessment call */}
        {!needsAboutYou && ["onboarded", "pre_assessment", "in_assessment"].includes(client.status) && (
          <Steps clientId={client.id} status={client.status} o={o} today={today} timeZone={client.timezone} />
        )}

        {/* 5. Post-assessment: plan in progress, then subscribe */}
        {["in_assessment", "post_assessment"].includes(client.status) && <SharedAssessmentLinks clientId={client.id} />}
        {client.status === "post_assessment" && <PlanStep clientId={client.id} planReady={!!o.plan_ready_at} today={today} currency={currency} />}

        {client.status !== "waitlisted" && (
          <details className="group">
            <summary className="cursor-pointer list-none py-1 text-sm font-medium text-navy">How training with me works ›</summary>
            <div className="mt-2">
              <OnboardingGuide />
            </div>
          </details>
        )}
        <p className="text-center text-sm text-muted">Questions any time: message me in <Link href="/chat" className="text-navy">Chat</Link>.</p>
      </div>
    </>
  );
}

async function PlanStep({ clientId, planReady, today, currency }: { clientId: string; planReady: boolean; today: string; currency: string }) {
  if (!planReady)
    return (
      <Card>
        <SectionTitle>I&apos;m building your plan</SectionTitle>
        <p className="text-sm text-ink/85">Thanks for the call. I&apos;ll let you know here and by notification as soon as your plan is ready, usually within a day or two.</p>
      </Card>
    );
  const admin = createAdminClient()!;
  const s = await billingState(admin, clientId, currency, today);
  return (
    <Card className="border-navy/30">
      <SectionTitle>Your plan is ready</SectionTitle>
      <p className="mb-3 text-sm text-ink/85">
        Subscribe to start: {s.currentPrice ? <b>{fmtMoney(s.currentPrice.amount_minor, s.currentPrice.currency)} a week</b> : "weekly coaching"}, charged automatically each week by UPI Autopay
        or card. Your Week 1 plan opens as soon as you&apos;ve subscribed.
      </p>
      <CheckoutButton purpose="subscribe" label="Subscribe and start" className="rounded-xl bg-navy px-5 py-3 text-base font-semibold text-white" />
    </Card>
  );
}
