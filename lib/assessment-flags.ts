// What's missing or needs a look before (or during) an assessment call.
// "stop": the page can't interpret something, or a safety step is open.
// "gap": something to ask for on the call. "info": worth knowing.

import { missingTests, testsFor, TESTS } from "@/lib/tests-catalog";
import { DEXA_NAMES, isRetired } from "@/lib/retest";
import type { ReadRow, BodyRead } from "@/lib/assessment-read";
import type { FoodDay } from "@/lib/onboarding";

export type Flag = { level: "stop" | "gap" | "info"; text: string; href?: string };

export function assessmentFlags(input: {
  clientId: string;
  first: boolean;
  client: { date_of_birth: string | null; sex: string | null; target_weight: number | null; training_status: string | null };
  age: number | null;
  body: BodyRead;
  rows: ReadRow[];
  onboarding: {
    registration: Record<string, string> | null;
    parq_flagged: boolean;
    parq_cleared_at: string | null;
    level_confirmed_at: string | null;
    labs_required: boolean;
    workout_logs_at: string | null;
  } | null;
  food: FoodDay[];
  /** "section|test" answered in the round before (retests) */
  prevTests?: string[];
  /** Days of in-app nutrition logs in the last 14 days (retests) */
  loggedFoodDays: number;
  openRedos: number;
  /** The round was done before clients joined through the app (no About you form then) */
  beforeApp?: boolean;
  /** Link that opens the results editor with this test ready to add */
  addHref?: (test: string) => string;
}): Flag[] {
  const f: Flag[] = [];
  const details = `/coach/clients/${input.clientId}?tab=profile&view=details`;
  const { client, onboarding: o, rows, body } = input;
  if (!client.date_of_birth) f.push({ level: "stop", text: "No date of birth: tests can't be compared with age norms.", href: details });
  if (!client.sex) f.push({ level: "stop", text: "Sex not set: most norms and the nutrition maths need it.", href: details });
  if (o?.parq_flagged && !o.parq_cleared_at) f.push({ level: "stop", text: "Health questionnaire has YES answers you haven't cleared." });

  // Fitness tests
  const answer = (name: string) => {
    const r = rows.find((x) => x.test.trim().toLowerCase() === name.trim().toLowerCase());
    return r ? { value: r.value, notes: r.notes } : undefined;
  };
  // First round: the catalogue for their level. Retest: what they did last round (retest rule, 2026-12-15),
  // less bloods, DEXA, height/weight and retired, optional, guided or video-only tests.
  const norm = (x: string) => x.trim().toLowerCase();
  const missing = input.first
    ? missingTests(testsFor(client.training_status), answer)
    : (input.prevTests ?? [])
        .map((k) => k.split("|") as [string, string])
        .filter(([section, name]) => {
          if (section === "Bloods" || DEXA_NAMES.includes(name) || /visceral/i.test(name) || ["height", "weight"].includes(norm(name)) || isRetired(name)) return false;
          const t = TESTS.find((x) => norm(x.name) === norm(name));
          return !(t?.optional || t?.guided || t?.videoOnly);
        })
        .map(([, name]) => name)
        .filter((name) => !answer(name)?.value?.trim() && !answer(name)?.notes?.trim());
  // "6-minute walk or 3-minute step test" is a choice: the Fix link starts on the first of the pair
  const firstOf = (name: string) => TESTS.find((t) => t.oneOf === name)?.name ?? name;
  const add = (test: string) => input.addHref?.(test);
  if (missing.length) f.push({ level: "gap", text: `Tests not in: ${missing.join(", ")}.`, href: add(firstOf(missing[0])) });
  const awaiting = rows.filter((r) => r.awaitingVerdict).map((r) => r.test);
  if (awaiting.length) f.push({ level: "gap", text: `Video sent, waiting for your verdict: ${awaiting.join(", ")}.` });
  if (input.openRedos) f.push({ level: "info", text: `${input.openRedos} redo${input.openRedos === 1 ? "" : "s"} asked for and not sent yet.` });
  const skipped = rows.filter((r) => !r.value && r.notes).map((r) => r.test);
  if (skipped.length) f.push({ level: "info", text: `Couldn't do (note only): ${skipped.join(", ")}.` });

  // Body composition
  if (!body.heightCm || !body.weightKg) f.push({ level: "gap", text: "Height or weight missing: no BMI, and no nutrition suggestion." });
  const dexa = rows.some((r) => /lean (body )?mass|body fat/i.test(r.test) && r.value);
  const bmdT = rows.find((r) => /^bone mineral density$/i.test(r.test) && r.value);
  const bmdZ = rows.find((r) => /bone mineral density z/i.test(r.test) && r.value);
  if (!dexa) {
    if (input.first) f.push({ level: o?.labs_required ? "stop" : "info", text: o?.labs_required ? "DEXA not in, and you marked it needed before Week 1." : "No DEXA yet (due by Week 4): energy uses Mifflin-St Jeor, not lean mass." });
  } else {
    if (bmdT && !bmdZ && (input.age === null || input.age < 50)) f.push({ level: "gap", text: "BMD Z-score missing: under 50 the Z-score is the one to read. Add it from the report.", href: add("Bone mineral density Z-score") });
    if (!rows.some((r) => /visceral/i.test(r.test) && r.value)) f.push({ level: "gap", text: "Visceral fat not entered from the DEXA report.", href: add("Visceral adipose tissue") });
  }
  if (input.first && !rows.some((r) => r.section === "Bloods" && r.value))
    f.push({ level: o?.labs_required ? "stop" : "info", text: o?.labs_required ? "Bloods not in, and you marked them needed before Week 1." : "No blood tests yet (due by Week 4)." });

  // Nutrition
  if (input.first) {
    if (!input.food.length) f.push({ level: "gap", text: "No food log: nothing to compare the targets with." });
    else {
      if (input.food.length < 3) f.push({ level: "gap", text: `Food log has ${input.food.length} day${input.food.length === 1 ? "" : "s"}, not 3.` });
      const noProtein = input.food.filter((d) => !d.protein).length;
      if (noProtein) f.push({ level: "gap", text: `Food log: ${noProtein} day${noProtein === 1 ? "" : "s"} without protein grams (meal notes only?).` });
    }
  } else if (input.loggedFoodDays < 5) f.push({ level: "gap", text: `Only ${input.loggedFoodDays} day${input.loggedFoodDays === 1 ? "" : "s"} of food logged in the last 2 weeks.` });
  if (!client.target_weight) f.push({ level: "info", text: "No target weight: protein is worked out on current weight.", href: details });

  // About you (first round; clients from before the app never had the form)
  if (input.first && o && !input.beforeApp) {
    const reg = o.registration ?? {};
    const blank = [["goals", "goals"], ["days", "days and times"], ["equipment", "equipment"], ["sleep", "sleep"], ["work", "work"]].filter(([k]) => !(reg[k] ?? "").trim()).map(([, l]) => l);
    if (!o.registration) f.push({ level: "gap", text: "About you not filled in." });
    else if (blank.length) f.push({ level: "gap", text: `About you left blank: ${blank.join(", ")}.` });
    if (!o.workout_logs_at) f.push({ level: "gap", text: "Recent workouts not sent." });
    if (!o.level_confirmed_at && !client.training_status) f.push({ level: "gap", text: "Level not confirmed." });
  }
  const order = { stop: 0, gap: 1, info: 2 };
  return f.sort((a, b) => order[a.level] - order[b.level]);
}
