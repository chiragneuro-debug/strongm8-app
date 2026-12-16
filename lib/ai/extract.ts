import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { arr, nullableStr, obj, readFileJson, str } from "./claude";
import { LAB_TESTS } from "@/lib/tests-catalog";

// Reading a client's uploaded reports and screenshots. The client always
// checks (and can correct) what was read before anything is saved.

const SYSTEM = "You read health and fitness documents for StrongM8, a coaching service. Copy values exactly as printed; never guess or invent a value. If something isn't in the document, leave it out.";

async function fileFor(admin: Admin, clientId: string, mediaId: string) {
  const { data: m } = await admin.from("media_uploads").select("storage_path, mime_type, client_id").eq("id", mediaId).single();
  if (!m || m.client_id !== clientId) throw new Error("File not found.");
  const { data, error } = await admin.storage.from("client-media").download(m.storage_path as string);
  if (error || !data) throw new Error("Couldn't open that file.");
  const buf = Buffer.from(await data.arrayBuffer());
  if (buf.length > 20 * 1024 * 1024) throw new Error("That file is too big to read. Please type the values in.");
  return { mime: (m.mime_type as string) || "image/jpeg", base64: buf.toString("base64") };
}

export type LabReading = { results: { name: string; value: string; unit: string | null; tested_on: string | null }[]; notes: string | null };

/** Blood test / DEXA report → the values Chirag tracks. */
export async function readLabReport(admin: Admin, clientId: string, mediaId: string) {
  const names = LAB_TESTS.map((t) => t.name);
  return readFileJson<LabReading>({
    system: SYSTEM,
    file: await fileFor(admin, clientId, mediaId),
    log: { admin, what: "lab report" },
    task: `Find these values in the report: ${names.join("; ")}. For DEXA scans: % Body fat (total), Bone mineral density (the total T-score), Bone mineral density Z-score (the total Z-score), Lean body mass (total, kg) and Visceral adipose tissue (VAT mass in g, or VAT area in cm² if only the area is given: unit "g" or "cm²"). Use exactly these names. Give the value as printed with its unit separately, and the test or report date as YYYY-MM-DD if shown. Put anything else important (e.g. a flagged abnormal result not in the list) in notes, briefly.`,
    schema: obj({
      results: arr(obj({ name: { type: "string", enum: names }, value: str(), unit: nullableStr(), tested_on: nullableStr("YYYY-MM-DD") })),
      notes: nullableStr(),
    }),
  });
}

export type WorkoutReading = { sessions: { date: string | null; title: string | null; exercises: { name: string; sets: string; notes: string | null }[] }[]; notes: string | null };

/** Screenshots or photos of workout logs → a simple table. */
export async function readWorkoutLog(admin: Admin, clientId: string, mediaId: string) {
  return readFileJson<WorkoutReading>({
    system: SYSTEM,
    file: await fileFor(admin, clientId, mediaId),
    log: { admin, what: "workout log" },
    task: "This is a photo or screenshot of someone's workout log (an app, a notebook or a spreadsheet). List each session with its date (YYYY-MM-DD if shown) and title, and each exercise with its sets written compactly, e.g. '3 × 10 @ 40 kg' or '12, 10, 8 reps @ 20/22.5/25 kg', or '30 min, 5 km' for cardio.",
    schema: obj({
      sessions: arr(obj({ date: nullableStr(), title: nullableStr(), exercises: arr(obj({ name: str(), sets: str(), notes: nullableStr() })) })),
      notes: nullableStr(),
    }),
  });
}

export type FoodReading = { date: string | null; calories: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null; notes: string | null };

/** A screenshot of a calorie-tracking app's day → the day's totals. */
export async function readFoodLog(admin: Admin, clientId: string, mediaId: string) {
  const n = (description: string) => ({ type: ["number", "null"], description });
  return readFileJson<FoodReading>({
    system: SYSTEM,
    file: await fileFor(admin, clientId, mediaId),
    log: { admin, what: "food log" },
    task: "This is a screenshot of one day in a calorie-tracking app (or a photo of a written food diary). Give the day's TOTALS eaten (not the goals or what's remaining): calories in kcal, protein, carbs, fat and fibre in grams. Give the date as YYYY-MM-DD if shown. In notes, list the foods briefly, e.g. 'Breakfast: 2 eggs, toast; Lunch: dal, rice'. Leave out anything not shown.",
    schema: obj({ date: nullableStr("YYYY-MM-DD"), calories: n("kcal"), protein: n("g"), carbs: n("g"), fat: n("g"), fiber: n("g"), notes: nullableStr() }),
  });
}

export type CardioReading = { date: string | null; activity: string | null; duration_minutes: number | null; distance_km: number | null; avg_heart_rate: number | null; notes: string | null };

/** A fitness tracker's workout screenshot (Garmin, Apple Watch, Strava, a treadmill…) → the cardio log's numbers. Not stored. */
export async function readCardioScreenshot(admin: Admin, file: { mime: string; base64: string }) {
  const n = (description: string) => ({ type: ["number", "null"], description });
  return readFileJson<CardioReading>({
    system: SYSTEM,
    file,
    log: { admin, what: "cardio screenshot" },
    task: "This is a screenshot or photo of one cardio workout from a fitness tracker, watch, app or gym machine. Give the workout's total duration in minutes (e.g. 45:30 is 45.5), distance in km (convert miles: × 1.609), average heart rate in bpm, the activity (e.g. Run, Cycling, Walk), and the date as YYYY-MM-DD if shown. In notes, briefly list other useful numbers shown, e.g. 'Avg pace 6:10/km · cadence 162 · max HR 171 · 420 kcal · elevation 35 m'. Leave out anything not shown.",
    schema: obj({ date: nullableStr("YYYY-MM-DD"), activity: nullableStr(), duration_minutes: n("minutes"), distance_km: n("km"), avg_heart_rate: n("bpm"), notes: nullableStr() }),
  });
}
