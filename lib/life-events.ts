// Life events (travel, illness, festivals, procedures...): coach-only context
// marked on the weight and strength charts and given to the AI.

export type LifeEvent = { id: string; kind: string; label: string; starts_on: string; ends_on: string | null; status: "confirmed" | "suggested" | "dismissed"; source: string | null };

export const EVENT_KINDS: [string, string][] = [
  ["travel", "Travel"],
  ["illness", "Illness"],
  ["injury", "Injury"],
  ["festival", "Festival / holiday"],
  ["procedure", "Medical procedure"],
  ["work", "Work stress"],
  ["moved", "Moved home"],
  ["other", "Other"],
];
export const KIND_NAME = Object.fromEntries(EVENT_KINDS) as Record<string, string>;

const DAY = 86400000;

/** Position of a date on a week-number axis: week 22 started Tue 24 Nov → Thu 26 Nov ≈ 22.3 */
function weekPos(date: string, weeks: { week_number: number; start_date: string | null }[]) {
  const ws = weeks.filter((w) => w.start_date).sort((a, b) => a.week_number - b.week_number);
  const t = Date.parse(date + "T12:00:00Z");
  for (const w of ws) {
    const s = Date.parse(w.start_date + "T12:00:00Z");
    if (t >= s && t < s + 7 * DAY) return w.week_number + (t - s) / (7 * DAY);
  }
  return null;
}

/** Chart markers for confirmed events, numbered to match the list under the chart. */
export function eventMarkers(events: LifeEvent[], weeks: { week_number: number; start_date: string | null }[]) {
  const out: { from: number; to?: number; tag: string; event: LifeEvent }[] = [];
  for (const e of events.filter((x) => x.status === "confirmed")) {
    const from = weekPos(e.starts_on, weeks);
    const to = e.ends_on ? weekPos(e.ends_on, weeks) : null;
    if (from == null && to == null) continue;
    out.push({ from: from ?? to!, to: to != null && to > (from ?? to) ? to : undefined, tag: String(out.length + 1), event: e });
  }
  return out;
}
