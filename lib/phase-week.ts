// Where a week sits in its training phase (Chirag, 2026-12-07). Phases run in
// 4-week blocks: Week 1-4. A phase that runs past 4 weeks is split into
// numbered blocks (Hypertrophy I, II, III, IV, ...), each Week 1-4.
// Worked out from the run of consecutive weeks with the same phase (by
// program order, so a skipped week number doesn't restart it). The stored
// label stays as Chirag typed it.

export type PhaseWeek = { name: string; block: number | null; week: number; title: string };
type W = { id: string; week_number: number; phase_label: string | null };

/** The label as shown: typos and "(Week 1)"-style notes tidied. */
export const phaseName = (label: string | null | undefined) =>
  (label ?? "")
    .replace(/\(\s*week\s*\d+\s*\)/i, "")
    .replace(/\bhypetrophy\b/i, "Hypertrophy")
    .trim();

/** Same phase, ignoring case, typos and the part after "/" ("Muscular endurance/Neurological Adaptation"). */
const phaseKey = (label: string | null | undefined) => phaseName(label).split("/")[0].trim().toLowerCase().replace(/\s+/g, " ");

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const roman = (n: number) => ROMAN[n - 1] ?? String(n);

/** Each week's place in its phase, by week id. Weeks with no phase are left out. */
export function phaseWeeks(weeks: W[]): Map<string, PhaseWeek> {
  const sorted = [...weeks].sort((a, b) => a.week_number - b.week_number);
  const out = new Map<string, PhaseWeek>();
  let i = 0;
  while (i < sorted.length) {
    const key = phaseKey(sorted[i].phase_label);
    let j = i;
    while (j < sorted.length && phaseKey(sorted[j].phase_label) === key) j++;
    if (key) {
      const run = sorted.slice(i, j);
      const split = run.length > 4;
      run.forEach((w, n) => {
        const name = phaseName(w.phase_label);
        const block = split ? Math.floor(n / 4) + 1 : null;
        const week = (n % 4) + 1;
        out.set(w.id, { name, block, week, title: `${name}${block ? ` ${roman(block)}` : ""} · Week ${week}` });
      });
    }
    i = j;
  }
  return out;
}
