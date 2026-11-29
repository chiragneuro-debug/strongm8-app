// Progression rules for building next week's draft. Pure functions.

// First number in a text value: "10 to 12" → 10, "25 kg on each side" → 25
export function firstNum(v: string | number | null | undefined): number | null {
  if (v == null) return null;
  const m = String(v).match(/\d+(?:\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
}

// Top of a rep range: "10 to 12" / "10-12" → 12, "12/45s" → 12, "AMRAP" → null
export function topOfRange(v: string | null): number | null {
  if (!v) return null;
  const nums = (v.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (!nums.length) return null;
  if (/\bto\b|-|–/.test(v) && nums.length >= 2) return Math.max(nums[0], nums[1]);
  return nums[0];
}

// Template rep text "10-12" → client-sheet style "10 to 12"; "12/45s" stays
export function clientReps(templateReps: string) {
  return templateReps.replace(/^(\d+)\s*-\s*(\d+)$/, "$1 to $2");
}

type Prescribed = { prescribed_sets: number | null; prescribed_reps: string | null; prescribed_weight: string | null };

// Which variables were progressed vs the previous week (only increases count,
// matching the sheet convention: holds, deloads and swaps stay uncoloured).
export function progressedFields(prev: Prescribed | undefined, next: Prescribed): string[] {
  if (!prev) return [];
  const out: string[] = [];
  if ((next.prescribed_sets ?? 0) > (prev.prescribed_sets ?? 0)) out.push("sets");
  const pr = topOfRange(prev.prescribed_reps), nr = topOfRange(next.prescribed_reps);
  if (pr != null && nr != null && nr > pr) out.push("reps");
  const pw = firstNum(prev.prescribed_weight), nw = firstNum(next.prescribed_weight);
  if (pw != null && nw != null && nw > pw) out.push("weight");
  return out;
}

export function progressedSimple(prev: { [k: string]: unknown } | undefined, next: { [k: string]: unknown }, fields: string[]) {
  if (!prev) return [];
  return fields.filter((f) => {
    const a = firstNum(prev[f] as string), b = firstNum(next[f] as string);
    return a != null && b != null && b > a;
  });
}

// 2-for-2 rule (NSCA): 2+ reps over the target on the last set, in each of the
// two most recent sessions of this exercise → increase load next session.
export function twoForTwo(
  repsTarget: string | null,
  lastSetsBySession: { reps: number | null }[] // most recent first, the last set of each session
): boolean {
  const top = topOfRange(repsTarget);
  if (top == null || lastSetsBySession.length < 2) return false;
  return lastSetsBySession.slice(0, 2).every((s) => s.reps != null && s.reps >= top + 2);
}

export type TemplateSlot = { pattern: string; sets: string; reps: string; rest: string | null };
export type TemplateStructure = { weeks: { week: number; sessions: { name: string; slots: TemplateSlot[] }[] }[] };

export function templateSlot(t: TemplateStructure, week: number, slotKey: string | null): TemplateSlot | null {
  if (!slotKey) return null;
  const [si, xi] = slotKey.split(":").map(Number);
  return t.weeks.find((w) => w.week === week)?.sessions[si]?.slots[xi] ?? null;
}

// Default days for N sessions: 3 → days 1,3,5 · 4 → 1,2,4,5 · 2 → 1,4
export function defaultSessionDays(n: number): number[] {
  if (n <= 1) return [1];
  if (n === 2) return [1, 4];
  if (n === 3) return [1, 3, 5];
  if (n === 4) return [1, 2, 4, 5];
  if (n === 5) return [1, 2, 3, 5, 6];
  return [1, 2, 3, 4, 5, 6].slice(0, n);
}
