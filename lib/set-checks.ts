// Sense checks on a set before it's saved, to catch logging typos
// (reps and weight swapped, a stray extra digit, kg typed as lb) before
// they spoil the coach's charts. Pure: no React, no Supabase.

export type Unit = "kg" | "lb";

export type SetCheckInput = {
  reps: number | null; // null for timed exercises (skips the reps checks)
  weight: number | null;
  unit: Unit;
  prescribedReps: string | null;
  prescribedWeight: string | null;
  // Earlier set today, else the same set last time, already in `unit`
  previousWeight: { value: number; unit: Unit; today?: boolean } | null;
};

export type SetCheck = {
  kind: "swapped" | "too-many-reps" | "unit-mixup" | "weight-jump";
  message: string;
  field: "reps" | "weight"; // the box to focus when the client taps Edit
  keepLabel: string;
  fix?: { reps?: number; weight?: number; unit?: Unit };
  fixLabel?: string;
};

const LB = 0.45359237;

// "10 to 12" → [10, 12], "8-10" → [8, 10], "12" → [12, 12], "10 each side" → [10, 10].
// AMRAP / "to failure" / nothing → null.
export function repRange(reps: string | null): { lo: number; hi: number; label: string } | null {
  if (!reps || /amrap|max|fail/i.test(reps)) return null;
  const m = reps.match(/(\d+)(?:\s*(?:-|–|to)\s*(\d+))?/i);
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return { lo, hi, label: lo === hi ? String(hi) : `${lo} to ${hi}` };
}

// "40 kg" → 40, "16 kg dumbbells" → 16, "Bodyweight" / "RPE 8" / "70%" → null
export function weightNumber(weight: string | null): number | null {
  if (!weight || /rpe|rir|%/i.test(weight)) return null;
  const m = weight.match(/\d+(?:[.,]\d+)?/);
  if (!m) return null;
  const n = Number(m[0].replace(",", "."));
  return n > 0 ? n : null;
}

function convert(w: number, from: Unit, to: Unit) {
  if (from === to) return w;
  const v = from === "lb" ? w * LB : w / LB;
  return Math.round(v * 2) / 2; // nearest 0.5
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const other = (u: Unit): Unit => (u === "kg" ? "lb" : "kg");

export function checkSet({ reps, weight, unit, prescribedReps, prescribedWeight, previousWeight }: SetCheckInput): SetCheck | null {
  const range = repRange(prescribedReps);
  const planned = weightNumber(prescribedWeight);

  if (reps != null && reps > 0 && range) {
    // 1. Reps and weight typed the wrong way round: 40 reps at 12 kg when the plan says 10-12 reps at 40 kg
    if (
      planned != null &&
      weight != null &&
      Number.isInteger(weight) &&
      planned >= range.hi * 1.5 &&
      Math.abs(reps - planned) <= planned * 0.15 &&
      weight >= range.lo - 2 &&
      weight <= range.hi + 2
    ) {
      return {
        kind: "swapped",
        message: `Did you mean ${fmt(weight)} reps at ${fmt(reps)} ${unit}?`,
        field: "reps",
        keepLabel: "No, keep it",
        fix: { reps: weight, weight: reps },
        fixLabel: `Yes, ${fmt(weight)} reps at ${fmt(reps)} ${unit}`,
      };
    }
    // 2. Far too many reps (an extra digit, usually)
    if (reps > Math.max(3 * range.hi, range.hi + 15)) {
      return {
        kind: "too-many-reps",
        message: `${fmt(reps)} reps is a lot more than the ${range.label} planned. Is that right?`,
        field: "reps",
        keepLabel: `Keep ${fmt(reps)} reps`,
      };
    }
  }

  // 3. A big jump from the previous weight
  const prev = previousWeight?.value;
  if (weight != null && weight > 0 && prev != null && prev > 0 && (weight > prev * 1.6 || weight < prev * 0.5)) {
    const was = `${fmt(prev)} ${unit}`;
    // Typed in the other unit? 40 (lb) when last time was 18 kg
    const asOther = convert(weight, other(unit), unit);
    if (Math.abs(asOther - prev) <= prev * 0.12) {
      return {
        kind: "unit-mixup",
        message: `Did you mean ${fmt(weight)} ${other(unit)}? ${previousWeight?.today ? "Your last set was" : "Last time you used"} ${was}.`,
        field: "weight",
        keepLabel: `No, keep ${fmt(weight)} ${unit}`,
        fix: { weight: asOther },
        fixLabel: `Yes, ${fmt(asOther)} ${unit} (${fmt(weight)} ${other(unit)})`,
      };
    }
    const heavier = weight > prev;
    return {
      kind: "weight-jump",
      message: `That's much ${heavier ? "heavier" : "lighter"} than ${previousWeight?.today ? "your last set" : "last time"} (${was}). Is ${fmt(weight)} ${unit} right?`,
      field: "weight",
      keepLabel: `Keep ${fmt(weight)} ${unit}`,
    };
  }

  return null;
}
