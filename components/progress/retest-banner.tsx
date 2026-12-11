import Link from "next/link";
import { retestState, type Retest } from "@/lib/retest";

/**
 * The fitness retest reminder (lib/retest.ts): from the week before the retest
 * week until new results are in. `today` is the phase clock's day (clockDay).
 */
export default function RetestBanner({ retest, today, className = "mb-4" }: { retest: Retest | null; today: string; className?: string }) {
  if (!retest) return null;
  const state = retestState(retest, today);
  if (state === "later") return null;
  return (
    <Link href="/progress/retest" className={`${className} block rounded-2xl border-l-4 border-amber bg-amber-tint px-4 py-3`}>
      <p className="text-sm font-semibold text-ink">{state === "overdue" ? "Time to redo your fitness tests" : state === "this_week" ? "This is your fitness test week" : "Fitness tests next week"}</p>
      <p className="text-sm text-ink">About every 12 weeks, in the last week of a phase, we repeat them to see how far you&apos;ve come. Tap to see how to do each test and enter your results.</p>
      <p className="mt-1 text-sm font-medium text-navy">{state === "next_week" ? "See the tests →" : "Redo my tests →"}</p>
    </Link>
  );
}
