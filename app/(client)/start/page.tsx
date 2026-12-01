import Link from "next/link";
import { redirect } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/program";
import { assessmentTasks, feeQuote, getOnboarding } from "@/lib/onboarding";
import { billingState } from "@/lib/billing";
import { fmtMoney } from "@/lib/money";
import { isOnboarding } from "@/lib/status";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import NextCall from "@/components/next-call";
import OnboardingGuide from "@/components/onboarding-guide";
import PayFee from "@/components/onboarding/pay-fee";
import RegistrationForm from "@/components/onboarding/registration-form";
import CheckoutButton from "@/components/billing/checkout-button";

export const dynamic = "force-dynamic";

// The journey, for the progress strip at the top
const STAGES = [
  { key: "waitlisted", label: "Join" },
  { key: "onboarded", label: "Onboarding call" },
  { key: "pre_assessment", label: "Assessments" },
  { key: "in_assessment", label: "Assessment call" },
  { key: "post_assessment", label: "Your plan" },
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
  const [o, { data: c }] = await Promise.all([getOnboarding(admin, client.id), admin.from("clients").select("email, phone, currency").eq("id", client.id).single()]);
  const first = client.name.trim().split(/\s+/)[0];
  const stageIx = STAGES.findIndex((s) => s.key === client.status);
  const currency = (c?.currency as string) || "INR";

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
      <ol className="mb-5 grid grid-cols-5 gap-1" aria-label="Your progress">
        {STAGES.map((s, i) => (
          <li key={s.key} className="flex flex-col gap-1">
            <span className={`h-1.5 rounded-full ${i < stageIx ? "bg-done" : i === stageIx ? "bg-navy" : "bg-line"}`} />
            <span className={`text-[10px] leading-tight ${i === stageIx ? "font-semibold text-navy" : "text-muted"}`}>{s.label}</span>
          </li>
        ))}
      </ol>

      <div className="flex flex-col gap-4">
        {/* 1. Waitlisted: read the guide, pay, register */}
        {client.status === "waitlisted" && !o.fee_paid_at && (
          <>
            <p className="text-[15px] leading-relaxed text-ink/85">
              Before you commit, here&apos;s how training with me works: what to expect, the usual timeline and the fees. Take your time.
            </p>
            <OnboardingGuide open />
            <Card className="border-navy/30">
              <SectionTitle>Ready to start?</SectionTitle>
              <p className="mb-3 text-sm text-ink/85">
                The one-time onboarding fee covers your onboarding and assessment calls and my review of your assessments.
                {fee && currency !== "INR" ? ` (${fee.inr}, converted at today's rate.)` : ""}
              </p>
              {fee ? <PayFee amountLabel={fee.label} currency={currency} /> : <p className="text-sm text-red-700">Couldn&apos;t get today&apos;s price. Refresh in a minute.</p>}
            </Card>
          </>
        )}
        {client.status === "waitlisted" && o.fee_paid_at && !o.registration_at && (
          <>
            <Done>Onboarding fee paid. Thank you!</Done>
            <Card>
              <SectionTitle>Registration</SectionTitle>
              <p className="text-sm text-muted">A few details so I can prepare for your onboarding call. It takes about 5 minutes.</p>
            </Card>
            <RegistrationForm initial={{ name: client.name, email: (c?.email as string) ?? "", phone: (c?.phone as string) ?? "" }} />
          </>
        )}

        {/* 2. Onboarded: book the onboarding call */}
        {client.status === "onboarded" && (
          <>
            <Done>Onboarding fee paid</Done>
            <Done>Registration done</Done>
            <Card className="border-navy/30">
              <SectionTitle>Book your onboarding call</SectionTitle>
              <p className="mb-3 text-sm text-ink/85">30 minutes with me on Google Meet: your history, health, goals and routine. Once we&apos;ve spoken, your assessments unlock here.</p>
              <NextCall clientId={client.id} timeZone={client.timezone} />
            </Card>
          </>
        )}

        {/* 3. Pre-assessment: the assessments */}
        {client.status === "pre_assessment" && (
          <>
            <Card className="border-navy/30">
              <SectionTitle>Your assessments</SectionTitle>
              <p className="mb-3 text-sm text-ink/85">
                Do these at your own pace (most people take 1–2 weeks). When they&apos;re all done, you&apos;ll be asked to book your assessment call.
              </p>
              <ul className="divide-y divide-line">
                {assessmentTasks(o).map((t) => (
                  <li key={t.key}>
                    {t.locked ? (
                      <div className="flex items-center justify-between py-3 text-muted">
                        <span>{t.label}</span>
                        <span className="text-xs">{t.key === "tests" && o.parq_flagged ? "After Chirag reviews your health answers" : "After the health questionnaire"}</span>
                      </div>
                    ) : (
                      <Link href={t.href} className="flex items-center justify-between py-3">
                        <span className={t.done ? "text-muted" : "font-medium text-ink"}>
                          {t.done && <span className="mr-1.5 font-bold text-done">✓</span>}
                          {t.label}
                        </span>
                        <span className="text-sm text-navy">{t.done ? "Review" : "Start"} →</span>
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
            {o.parq_flagged && !o.parq_cleared_at && (
              <Card className="border-amber/60 bg-amber-tint text-sm text-ink">
                You answered yes to one or more health questions. Chirag will review them (and may ask you a few questions in Chat) before you do the fitness tests.
              </Card>
            )}
          </>
        )}

        {/* 4. In-assessment: book the assessment call */}
        {client.status === "in_assessment" && (
          <Card className="border-navy/30">
            <SectionTitle>Assessments done ✓ Book your assessment call</SectionTitle>
            <p className="mb-3 text-sm text-ink/85">30 minutes with me: we go through your results, set your goals and agree your plan.</p>
            <NextCall clientId={client.id} timeZone={client.timezone} />
          </Card>
        )}

        {/* 5. Post-assessment: plan in progress, then subscribe */}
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
        <p className="text-sm text-ink/85">Thanks for the call. I&apos;ll let you know here and by notification as soon as your plan is ready.</p>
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
