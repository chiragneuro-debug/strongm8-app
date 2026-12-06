import Link from "next/link";
import type { CycleState } from "@/lib/cycle";
import { localNow } from "@/lib/cycle";
import { Card } from "@/components/ui";
import CheckoutButton from "@/components/billing/checkout-button";
import FinishWeekButton from "./finish-week-button";

const dayName = (date: string, today: string) =>
  date === today ? "today" : new Date(date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" });

/** Today: where the client is in the weekly cycle (finish the week, plan on hold, next week coming). */
export default function CycleCard({ st, tz, payPurpose }: { st: CycleState | null; tz: string; payPurpose: "pay_now" | "subscribe" | "manual" }) {
  if (!st) return null;
  const today = localNow(tz).date;

  if (st.blocked && !st.nextExists) {
    return (
      <div className="rounded-2xl border border-amber/60 bg-amber-tint p-4">
        <p className="font-semibold text-ink">Your next week is on hold</p>
        {payPurpose === "manual" ? (
          <p className="mt-0.5 text-sm text-ink/80">
            Chirag hasn&apos;t had your weekly UPI payment for 2 weeks, so your Week {st.weekNumber + 1} plan is paused. Send it to Chirag by UPI and message him: it
            carries on as soon as he marks it paid.
          </p>
        ) : (
          <>
            <p className="mt-0.5 text-sm text-ink/80">
              Your weekly payments haven&apos;t gone through for 2 weeks, so your Week {st.weekNumber + 1} plan is paused. Pay now and it carries on straight away.
            </p>
            <div className="mt-3">
              <CheckoutButton purpose={payPurpose} label={payPurpose === "pay_now" ? "Pay now" : "Subscribe again"} className="rounded-xl bg-amber px-4 py-2.5 text-sm font-semibold text-white" />
            </div>
          </>
        )}
      </div>
    );
  }

  if (st.completedAt || (st.nextExists && today >= st.planDay)) {
    return (
      <Card className="bg-done-tint">
        <p className="font-semibold text-ink">Week {st.weekNumber} done ✓</p>
        <p className="mt-0.5 text-sm text-ink/80">Chirag is preparing your Week {st.weekNumber + 1} plan. You&apos;ll get a notification when it&apos;s ready.</p>
      </Card>
    );
  }
  if (st.nextExists) return null;

  const when = `12:00 ${dayName(st.planDay, today)}`;
  if (st.canFinish) {
    return (
      <Card className="border-navy/30 bg-navy-tint">
        <p className="font-semibold text-ink">Ready for Week {st.weekNumber + 1}?</p>
        <p className="mt-0.5 text-sm text-ink/80">
          {st.allLogged ? "You've logged every session and done your check-in." : `Your next plan is made at ${when}.`} Tap below when you&apos;re finished with this week and
          Chirag gets your next plan ready.
        </p>
        <div className="mt-3">
          <FinishWeekButton />
        </div>
      </Card>
    );
  }
  if (st.windowOpen) {
    const todo = [!st.allLogged && "log the rest of this week", !st.feedbackDone && "do your weekly check-in"].filter(Boolean).join(" and ");
    return (
      <Card className="border-amber/60 bg-amber-tint">
        <p className="font-semibold text-ink">Your next week&apos;s plan is made at {when}</p>
        <p className="mt-0.5 text-sm text-ink/80">Please {todo} before then, so it&apos;s based on everything you did.</p>
        {!st.feedbackDone && (
          <Link href="/feedback" className="mt-3 inline-block rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white">
            Do my check-in
          </Link>
        )}
      </Card>
    );
  }
  return null;
}
