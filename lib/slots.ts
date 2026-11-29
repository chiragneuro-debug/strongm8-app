// Finding bookable slots. Pure functions, no database or Google calls, so
// they can be tested on their own.
//
// A slot is offered when:
//   - it sits completely inside an event titled "Available" (any case)
//   - it starts on the step grid (e.g. :00, :10, :20 for a 10-minute step)
//   - it doesn't overlap any other busy event or booking, padded by the buffer
//   - it starts at least `minNoticeHours` from now and within `maxDaysAhead`
// Events marked "Free" on the calendar (e.g. most all-day events) don't block.

export type CalEvent = {
  id: string;
  status: string;
  summary?: string;
  transparency?: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
};

export type SlotRules = {
  durationMinutes: number;
  bufferMinutes: number;
  minNoticeHours: number;
  stepMinutes: number;
  maxDaysAhead: number;
  availableTitle: string;
};

type Range = { start: number; end: number };

/** Midnight of a calendar date (YYYY-MM-DD) in a time zone, as a timestamp. */
export function zonedMidnight(date: string, timeZone: string) {
  const guess = Date.parse(`${date}T00:00:00Z`);
  // Offset of the zone at that moment, from how the zone formats it.
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const p = Object.fromEntries(f.formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return guess - (asUtc - guess);
}

function range(e: CalEvent, timeZone: string): Range | null {
  if (e.start.dateTime && e.end.dateTime) return { start: Date.parse(e.start.dateTime), end: Date.parse(e.end.dateTime) };
  if (e.start.date && e.end.date) return { start: zonedMidnight(e.start.date, timeZone), end: zonedMidnight(e.end.date, timeZone) };
  return null;
}

export function isAvailableBlock(e: CalEvent, title: string) {
  return (e.summary ?? "").trim().toLowerCase() === title.trim().toLowerCase();
}

function blocks(e: CalEvent) {
  if (e.status === "cancelled") return false;
  if (e.transparency === "transparent") return false;
  if (e.attendees?.some((a) => a.self && a.responseStatus === "declined")) return false;
  return true;
}

export function findSlots(
  events: CalEvent[],
  timeZone: string,
  rules: SlotRules,
  opts: { now?: number; extraBusy?: Range[]; ignoreEventId?: string } = {}
) {
  const now = opts.now ?? Date.now();
  const earliest = now + rules.minNoticeHours * 3600_000;
  const latest = now + rules.maxDaysAhead * 86400_000;
  const dur = rules.durationMinutes * 60_000;
  const step = rules.stepMinutes * 60_000;
  const buf = rules.bufferMinutes * 60_000;

  const windows: Range[] = [];
  const busy: Range[] = [...(opts.extraBusy ?? [])];
  for (const e of events) {
    const r = range(e, timeZone);
    if (!r || e.status === "cancelled") continue;
    if (isAvailableBlock(e, rules.availableTitle)) windows.push(r);
    else if (e.id !== opts.ignoreEventId && blocks(e)) busy.push(r);
  }

  const slots: { start: number; end: number }[] = [];
  const seen = new Set<number>();
  for (const w of windows.sort((a, b) => a.start - b.start)) {
    // First grid point at or after the window start (grid counted from the hour)
    let t = Math.ceil(w.start / step) * step;
    for (; t + dur <= w.end; t += step) {
      if (t < earliest || t > latest || seen.has(t)) continue;
      const s = t - buf;
      const en = t + dur + buf;
      if (busy.some((b) => b.start < en && b.end > s)) continue;
      seen.add(t);
      slots.push({ start: t, end: t + dur });
    }
  }
  return slots.sort((a, b) => a.start - b.start);
}

/** Groups slots by day in the viewer's time zone. */
export function byDay(slots: { start: number; end: number }[], timeZone: string) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  const out = new Map<string, { start: number; end: number }[]>();
  for (const s of slots) {
    const k = day.format(new Date(s.start));
    out.set(k, [...(out.get(k) ?? []), s]);
  }
  return Array.from(out.entries()).map(([date, list]) => ({ date, slots: list }));
}
