// Human dates for the coach screens: "Mon 7 Dec", "in 3 days", "2 days ago".

const DAY = 86400000;
const toDate = (d: string) => new Date(d.length === 10 ? d + "T12:00:00" : d);

/** "Mon 7 Dec" (adds the year when it isn't this year) */
export function niceDate(d: string | null | undefined, opts: { weekday?: boolean } = {}) {
  if (!d) return "–";
  const x = toDate(d);
  const sameYear = x.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat("en-GB", {
    ...(opts.weekday === false ? {} : { weekday: "short" }),
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(x).replace(",", "");
}

/** Whole days from today to d (negative = past), by calendar day */
export function daysFrom(d: string, today = new Date().toISOString().slice(0, 10)) {
  return Math.round((Date.parse(d.slice(0, 10) + "T12:00:00Z") - Date.parse(today + "T12:00:00Z")) / DAY);
}

/** "today", "tomorrow", "in 3 days", "yesterday", "5 days ago" */
export function relDay(d: string | null | undefined, today?: string) {
  if (!d) return "–";
  const n = daysFrom(d, today);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  if (n > 1 && n < 14) return `in ${n} days`;
  if (n < -1 && n > -14) return `${-n} days ago`;
  return niceDate(d);
}

/** "today", "tomorrow", or "Thu 3 Dec, in 2 days" */
export function dayLabel(d: string | null | undefined, today?: string) {
  if (!d) return "–";
  const n = daysFrom(d, today);
  if (Math.abs(n) <= 1) return relDay(d, today);
  const rel = relDay(d, today);
  return rel === niceDate(d) ? rel : `${niceDate(d)}, ${rel}`;
}

/** "8:10 am" in the coach's time zone */
export function niceTime(iso: string, timeZone = "Asia/Kolkata") {
  return new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone }).format(new Date(iso)).replace(/\s?([ap])m/i, " $1m");
}
