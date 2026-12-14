// The phase clock (Chirag, 2026-12-11). A phase is the 4-week block the client
// already sees in their week title ("Hypertrophy II · Week 3"), and its review
// falls due when its last week closes. Everything here is read from those
// titles (lib/phase-week.ts): nothing is saved, and nothing changes for clients.
//
//  - A phase's last week is its Week 4, or the week before a new phase starts
//    (the label changed), however many weeks it ran.
//  - That week is closed once the client marks it finished (or sends their
//    check-in, migration 0056), or at the 12:00
//    cut-off on the day the next week starts (see clockDay).
//  - Only phases that close on or after PHASE_CLOCK_FROM count. Earlier ones
//    belonged to the old 4-week review, so nobody is overdue on day one.
//  - The review is done once targets are saved for the next phase.
// Pure: no database access.

import { phaseWeeks, type PhaseWeek } from "@/lib/phase-week";

/** The day reviews moved onto the phase clock. */
export const PHASE_CLOCK_FROM = "2026-12-11";
export const PHASE_LENGTH = 4;
/** A week closes at this hour on the day the next one starts (the weekly cycle's cut-off, lib/cycle.ts). */
const CUTOFF_HOUR = 12;

export type ClockWeek = {
  id: string;
  week_number: number;
  phase_label: string | null;
  status: string;
  start_date: string | null;
  client_completed_at?: string | null;
};

/** A phase whose last week has closed. */
export type Phase = {
  /** "Hypertrophy VI", or "Hypertrophy" for a first, unnumbered phase */
  title: string;
  fromWeek: number;
  toWeek: number;
  /** its last week */
  lastWeekId: string;
  /** the day it closed: the day the client finished it, or the next week's start day */
  closedOn: string;
  /** the week number the next phase starts on */
  nextFromWeek: number;
};

export type PhaseClock = {
  /** Where the latest live week sits */
  now: {
    title: string;
    fromWeek: number;
    /** the latest live week, and which week of the phase it is */
    liveWeek: number;
    week: number;
    /** this is the phase's last week: the review comes when it closes */
    isLastWeek: boolean;
    /** the day the review falls due if the phase runs its 4 weeks (null without start dates) */
    reviewOn: string | null;
    /** the week number the next phase would start on */
    nextFromWeek: number;
  } | null;
  /** The latest phase whose last week has closed since the switch, reviewed or not */
  ended: Phase | null;
  /** Every day a phase's last week has closed so far, oldest first (any date, not only since the switch) */
  closes: string[];
};

function addDays(date: string, n: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * "Today" for the clock, in the client's time zone: the date changes at the
 * 12:00 cut-off, not at midnight, so a week isn't closed while the client can
 * still log it.
 */
export function clockDay(tz: string | null | undefined, at = new Date()) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz || "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
  return f.format(new Date(at.getTime() - CUTOFF_HOUR * 3600000));
}

const phaseTitle = (p: PhaseWeek) => p.title.replace(/ · Week \d+$/, "");
// Two weeks in a row are in the same phase when the second is the next week of it.
// (A new phase, or a new 4-week block of the same one, always starts again at Week 1.)
const follows = (a: PhaseWeek | undefined, b: PhaseWeek | undefined) => !!a && !!b && b.week === a.week + 1;

export function phaseClock(weeks: ClockWeek[], today: string): PhaseClock {
  const all = [...weeks].sort((a, b) => a.week_number - b.week_number);
  const at = phaseWeeks(all);
  const idx = new Map(all.map((w, i) => [w.id, i]));

  // The first week of the phase this week belongs to
  const firstOf = (w: ClockWeek) => {
    let a = idx.get(w.id)!;
    while (a > 0 && follows(at.get(all[a - 1].id), at.get(all[a].id))) a--;
    return all[a];
  };
  const nextOf = (w: ClockWeek): ClockWeek | undefined => all[idx.get(w.id)! + 1];
  // The last week of its phase: Week 4, or the week before a different phase begins
  const isLast = (w: ClockWeek) => {
    const p = at.get(w.id);
    if (!p) return false;
    const next = nextOf(w);
    return next ? !follows(p, at.get(next.id)) : p.week >= PHASE_LENGTH;
  };
  // The day a week is over: the next week's start day, or 7 days after its own
  const closesOn = (w: ClockWeek) => nextOf(w)?.start_date ?? (w.start_date ? addDays(w.start_date, 7) : null);

  const live = all.filter((w) => w.status === "live");
  const L = live[live.length - 1];
  const pL = L ? at.get(L.id) : undefined;
  let now: PhaseClock["now"] = null;
  if (L && pL) {
    const last = isLast(L);
    const left = last ? 0 : Math.max(0, PHASE_LENGTH - pL.week);
    const closes = closesOn(L);
    now = {
      title: phaseTitle(pL),
      fromWeek: firstOf(L).week_number,
      liveWeek: L.week_number,
      week: pL.week,
      isLastWeek: last,
      reviewOn: closes ? addDays(closes, 7 * left) : null,
      nextFromWeek: last ? nextOf(L)?.week_number ?? L.week_number + 1 : L.week_number + left + 1,
    };
  }

  let ended: Phase | null = null;
  for (let i = live.length - 1; i >= 0; i--) {
    const w = live[i];
    if (!isLast(w)) continue;
    const closes = closesOn(w);
    const done = w.client_completed_at ? w.client_completed_at.slice(0, 10) : null;
    if (!done && !(closes && today >= closes)) continue; // still running: look at the phase before it
    // Finished early by the client, or on its closing day
    const closedOn = done && (!closes || done < closes) ? done : closes!;
    // Only phases closing since the switch count (a week finished early still counts by its closing day)
    if (closedOn >= PHASE_CLOCK_FROM || (!!closes && closes >= PHASE_CLOCK_FROM)) {
      ended = {
        title: phaseTitle(at.get(w.id)!),
        fromWeek: firstOf(w).week_number,
        toWeek: w.week_number,
        lastWeekId: w.id,
        closedOn,
        nextFromWeek: nextOf(w)?.week_number ?? w.week_number + 1,
      };
    }
    break;
  }
  // By the calendar only: a week finished early still closes on its closing day here
  const closes = live.filter(isLast).map(closesOn).filter((c): c is string => !!c && today >= c);
  return { now, ended, closes };
}

/** The review of an ended phase is done once targets are saved for the next one. */
export const reviewDone = (ended: Phase, targetFromWeeks: number[]) => targetFromWeeks.some((fw) => fw >= ended.nextFromWeek);

/** The phase whose review is waiting, if any. */
export function reviewDue(clock: PhaseClock, targetFromWeeks: number[]): Phase | null {
  return clock.ended && !reviewDone(clock.ended, targetFromWeeks) ? clock.ended : null;
}
