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

//
// A retest is done only once every part is in (Chirag, 2026-12-15), added up
// over however many days and entries it takes (retestRound):
//  - every fitness test from last time (vitals and waist-to-hip included), or
//    a note saying why it couldn't be done. Retired, optional, guided and
//    video-only tests aren't asked for, nor height and weight.
//  - bloods and a DEXA scan every other retest: asked for when the last report
//    is 20 weeks old or more on the day the round starts, so about every 24 weeks. A report sent between
//    retests (/progress/labs) counts.
// Before this, any one fitness result (even resting BP) closed the retest.

import { PHASE_CLOCK_FROM, PHASE_LENGTH, type PhaseClock } from "@/lib/phase-clock";
import { TESTS } from "@/lib/tests-catalog";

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
  /** From retestRound: what this round still needs ("Blood tests", "DEXA scan", or a test name) */
  missing?: string[];
  /** some of this round's results are in */
  started?: boolean;
  /** this round asks for bloods and DEXA */
  labsDue?: boolean;
  /** test names already in for this round (a result or a note) */
  done?: string[];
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

export type Tested = {
  number?: number;
  is_full_fitness: boolean;
  data_entry_date: string | null;
  assessment_results: { section: string; test_name?: string; value?: string | null; notes?: string | null; tested_on: string | null }[];
};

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

// ---------------------------------------------------------------------------
// Rounds: a retest is done once every part is in
// ---------------------------------------------------------------------------

/** Rounds finished before the app took over (imported from Sheets) count however complete they were. */
export const STRICT_FROM = "2026-12-06";
/** Results from this many days before the retest week count towards it. */
const EARLY_DAYS = 14;
/** Bloods and DEXA are asked for once the last report is this old: every other retest. */
const LABS_EVERY_DAYS = 140;

export const DEXA_NAMES = ["% Body fat", "Bone mineral density", "Bone mineral density Z-score", "Lean body mass", "Visceral adipose tissue"];
const isDexa = (name: string) => DEXA_NAMES.includes(name) || /visceral/i.test(name);
const norm = (x: string) => x.trim().toLowerCase();
/** Retired tests (YMCA bench, Star Excursion): no longer offered */
export const isRetired = (name: string) => TESTS.some((x) => norm(x.name) === norm(name) && !x.levels.length);
/** Fitness tests a retest doesn't ask for */
const notAsked = (section: string, name: string) => {
  if (section === "Bloods" || isDexa(name) || ["height", "weight"].includes(norm(name))) return true;
  const t = TESTS.find((x) => norm(x.name) === norm(name));
  return !!t && (!t.levels.length || !!t.optional || !!t.guided || !!t.videoOnly);
};

type Row = { section: string; name: string; on: string; value: boolean; note: boolean; full: boolean };

function rowsOf(assessments: Tested[]): { rows: Row[]; baseline: Row[] } {
  const sorted = [...assessments].sort((a, b) => (a.number ?? 0) - (b.number ?? 0) || (a.data_entry_date ?? "").localeCompare(b.data_entry_date ?? ""));
  const rowsFor = (a: Tested) =>
    a.assessment_results
      .map((r) => ({ section: r.section, name: r.test_name ?? "", on: (r.tested_on ?? a.data_entry_date) as string, value: !!r.value?.trim(), note: !!r.notes?.trim(), full: a.is_full_fitness }))
      .filter((r) => r.on && r.name && (r.value || r.note));
  // The first assessment with fitness tests in it
  const first = sorted.find((a) => a.is_full_fitness && rowsFor(a).some((r) => !["Bloods", "Body composition"].includes(r.section)));
  return { rows: sorted.flatMap(rowsFor), baseline: first ? rowsFor(first) : [] };
}

/**
 * Where the client's retest stands: when it falls (retestWhen) and what it
 * still needs. Rounds are worked through from the first assessment: each is
 * done once every part is in, and the next counts from the day it finished.
 */
export function retestRound(clock: PhaseClock, assessments: Tested[], today: string): Retest | null {
  const { rows, baseline } = rowsOf(assessments);
  const fitness = (r: Row) => !["Bloods", "Body composition"].includes(r.section);
  const startDates = baseline.filter(fitness).map((r) => r.on).sort();
  let last = startDates.pop();
  if (!last) return null;
  // The tests to repeat: last round's, or the first assessment's
  let asked = baseline.filter((r) => !notAsked(r.section, r.name));
  for (let i = 0; i < 40; i++) {
    const r = retestWhen(clock, last, today)!;
    const from = addDays(r.weekStart, -EARLY_DAYS);
    const round = rows.filter((x) => x.on > last! && x.on >= from);
    const before = rows.filter((x) => x.on < from);
    const lastOf = (match: (x: Row) => boolean) => before.filter((x) => x.value && match(x)).map((x) => x.on).sort().pop();
    // Judged on the day the round started (or today, before anything is in), so a late round still asks for them
    const started = round.map((x) => x.on).sort()[0] ?? today;
    const ref = started > from ? started : from;
    const labsOld = (match: (x: Row) => boolean) => {
      const on = lastOf(match);
      return !on || addDays(on, LABS_EVERY_DAYS) <= ref;
    };
    const needBloods = labsOld((x) => x.section === "Bloods");
    const needDexa = labsOld((x) => isDexa(x.name));
    const has = (match: (x: Row) => boolean) => round.some((x) => (x.value || x.note) && match(x));
    const missing = [
      ...(needBloods && !has((x) => x.section === "Bloods") ? ["Blood tests"] : []),
      ...(needDexa && !has((x) => isDexa(x.name)) ? ["DEXA scan"] : []),
      ...Array.from(new Set(asked.map((a) => a.name))).filter((name) => !has((x) => norm(x.name) === norm(name))),
    ];
    const finished = round.map((x) => x.on).sort().pop();
    // The old rule for imported rounds: any fitness result in a full assessment, dated by the latest one
    const oldRule = round.filter((x) => x.full && fitness(x) && x.on < STRICT_FROM).map((x) => x.on).sort().pop();
    if (oldRule || (finished && !missing.length)) {
      last = oldRule ?? finished!;
      const next = round.filter((x) => !notAsked(x.section, x.name));
      if (next.length) asked = next;
      continue;
    }
    return { ...r, missing, started: round.length > 0, labsDue: needBloods || needDexa, done: Array.from(new Set(round.map((x) => x.name))) };
  }
  return null;
}

/** "DEXA scan, blood tests and 9 fitness tests" */
export function missingText(missing: string[]) {
  const labs = missing.filter((m) => m === "DEXA scan" || m === "Blood tests").map((m, i) => (i && m === "Blood tests" ? "blood tests" : m));
  const tests = missing.length - labs.length;
  const parts = [...labs, ...(tests ? [tests === 1 ? missing.find((m) => m !== "DEXA scan" && m !== "Blood tests")! : `${tests} fitness tests`] : [])];
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0] ?? "";
}
