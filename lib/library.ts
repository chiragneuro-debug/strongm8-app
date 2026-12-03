// Exercise library: the fixed lists and helpers shared by the coach's
// Library tab and its server actions (safe on server and client).

// Chirag's patterns (the program template's slots), with accessories split
// into upper and lower body, plus technique videos (not programmed).
export const MOVEMENTS = [
  "Squat", "Hinge", "Lunge", "Horizontal Pull", "Vertical Pull", "Push", "Press",
  "Upper Body Accessory", "Lower Body Accessory", "Anterior Core", "Lateral Core", "Posterior Core",
  "Rotation", "Mobility", "Plyometrics", "Rehab", "Technique",
] as const;

export const EQUIPMENT = [
  "Bodyweight", "Band", "Dumbbell", "Kettlebell", "Barbell", "Machine", "Cable", "Smith Machine", "Landmine",
  "Box/Bench", "Medicine Ball", "Suspension (TRX)", "Foam Roller", "Ab Wheel", "Other",
] as const;

export type LibraryRow = {
  id: string;
  name: string;
  movement: string | null;
  equipment: string[];
  measure: "reps" | "duration";
  video_url: string | null;
  notes: string | null;
  pattern: string | null;
  library_tab: string | null;
};

/** Capitalise the first letter of every word; the rest stays as typed (RDL, SA, DB/KB). */
export function titleCase(name: string) {
  return name
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[A-Za-z][^\s\-/(+]*/g, (w) => w[0].toUpperCase() + w.slice(1))
    .replace(/ W\//g, " w/");
}

/** The program-slot pattern the week editor groups by, for a library pattern */
export function slotFor(movement: string | null) {
  if (!movement || movement === "Technique") return null;
  return movement.endsWith("Accessory") ? "Accessory" : movement;
}

/** "Accessory" finds both upper and lower body accessories */
export function movementMatches(row: string | null, filter: string) {
  if (!row) return false;
  if (filter === "Accessory") return row.endsWith(filter);
  return row === filter;
}
