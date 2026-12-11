// When the fitness retest falls (Chirag, 2026-12-11): in Week 4 of every third
// phase, about every 12 weeks, so the results are in for that phase's review.
// It used to be a flat "3 months after the last tests".
//
//  - Tests done before the switch keep their 3-month date: the retest is in the
//    last week of the first phase that ends on or after it.
//  - Tests done since count 10 weeks on. Done in a Week 4 (or up to two weeks
//    late), that lands on Week 4 of the third phase after.
//  - Once that phase has closed with no new results, the retest is overdue.
// Read from the phase clock and the test dates: nothing is saved. Pure.

import { PHASE_CLOCK_FROM, PHASE_LENGTH, type PhaseClock } from "@/lib/phase-clock";

export type Retest = {
  /** the latest fitness test (bloods and scans alone don't count) */
  last: string;
  /** the first day of the retest week: the last week of its phase */
  weekStart: string;
  /** the day that phase closes: the results should be in by then */
  by: string;
  /** the retest week's number, when it is still to come */
  week: number | null;
  /** that phase has closed with no new results */
  overdue: boolean;
};

const addDays = (date: string, n: number) => {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const addMonths = (date: string, n: number) => {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};

type Tested = { is_full_fitness: boolean; data_entry_date: string | null; assessment_results: { section: string; tested_on: string | null }[] };

/** The date of the latest fitness test. */
export function lastFitnessTest(assessments: Tested[]): string | null {
  const dates = assessments
    .filter((a) => a.is_full_fitness)
    .flatMap((a) => a.assessment_results.filter((r) => !["Bloods", "Body composition"].includes(r.section)).map((r) => r.tested_on ?? a.data_entry_date))
    .filter(Boolean) as string[];
  return dates.sort().pop() ?? null;
}

/** `today` is the clock's day (clockDay in lib/phase-clock.ts), the same one the clock was read with. */
export function retestWhen(clock: PhaseClock, last: string | null, today: string): Retest | null {
  if (!last) return null;
  const from = last < PHASE_CLOCK_FROM ? addMonths(last, 3) : addDays(last, 70);
  // A phase has already closed on or after that day: the retest belonged in its last week
  const passed = clock.closes.find((c) => c >= from);
  if (passed) return { last, weekStart: addDays(passed, -7), by: passed, week: null, overdue: true };
  const now = clock.now;
  // No live weeks to count phases from: fall back to the date itself
  if (!now?.reviewOn) return { last, weekStart: addDays(from, -7), by: from, week: null, overdue: from <= today };
  // Otherwise the first phase end still to come, on or after that day (phases run 4 weeks from here)
  let by = now.reviewOn;
  let ahead = 0;
  while ((by <= today || by < from) && ahead < 60) {
    by = addDays(by, 7 * PHASE_LENGTH);
    ahead++;
  }
  return { last, weekStart: addDays(by, -7), by, week: now.nextFromWeek - 1 + PHASE_LENGTH * ahead, overdue: false };
}

/** Where the retest stands for the client's banner and the coach's lines. */
export function retestState(r: Retest, today: string): "overdue" | "this_week" | "next_week" | "later" {
  if (r.overdue) return "overdue";
  if (today >= r.weekStart) return "this_week";
  if (today >= addDays(r.weekStart, -7)) return "next_week";
  return "later";
}
