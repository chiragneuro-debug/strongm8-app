import "server-only";
import type { Admin } from "@/lib/supabase/admin";
import { AI_MODEL_LIGHT, obj, runJson, str } from "./claude";
import { SYSTEM } from "./rules";
import { costFor } from "./pricing";
import { readRound } from "@/lib/assessment-read";
import type { AssessmentRow } from "@/lib/progress-data";

// The note on the Assessment page's "Share with the client" box, drafted by
// Claude from the round's results, the plan and the nutrition targets.
// Chirag edits it before saving or sharing; nothing is sent from here.

const COLS = "id, section, test_name, value, value_numeric, unit, tested_on, notes, order_index";

export async function draftAssessmentNote(admin: Admin, clientId: string, number: number) {
  const [{ data: c }, { data: as }, { data: prog }, { data: tgt }, { data: onb }] = await Promise.all([
    admin.from("clients").select("name, date_of_birth, sex, training_status, phase, nutrition_phase, main_goal, target_weight, weight_unit").eq("id", clientId).single(),
    admin.from("assessments").select(`id, number, data_entry_date, is_full_fitness, assessment_results ( ${COLS} )`).eq("client_id", clientId).order("number"),
    admin.from("programs").select("days_per_week").eq("client_id", clientId).eq("is_active", true).maybeSingle(),
    admin.from("nutrition_targets").select("effective_from, calories_min, calories_max, protein_g, protein_max, carbs_g, carbs_max, fat_min, fat_max").eq("client_id", clientId).order("effective_from", { ascending: false }).limit(1).maybeSingle(),
    admin.from("onboarding").select("registration, food_log").eq("client_id", clientId).maybeSingle(),
  ]);
  if (!c) throw new Error("Client not found.");
  const read = readRound((as ?? []) as AssessmentRow[], number, c);
  if (!read) throw new Error("No results to write about yet.");

  const unit = c.weight_unit === "lb" ? "lb" : "kg";
  const kgTo = (kg: number | null) => (kg === null ? "–" : unit === "lb" ? `${Math.round(kg * 2.20462)} lb (${kg} kg)` : `${kg} kg`);
  const b = read.body;
  const vat = read.rows.find((r) => /visceral/i.test(r.test));
  const range = (lo: number | null, hi: number | null, u: string) => (lo == null ? "–" : hi != null && hi !== lo ? `${lo}–${hi} ${u}` : `${lo} ${u}`);
  // Bloods stay out: their ratings are Chirag's to explain, not the note's
  const tests = read.rows
    .filter((r) => r.section !== "Bloods" && r.section !== "Body composition")
    .map((r) => `- ${r.section} / ${r.test}: ${r.value || "not done"}${r.unit && r.value && !r.value.includes(r.unit) ? ` ${r.unit}` : ""}${r.rating ? ` → ${r.rating.label}` : ""}${r.prev ? ` (was ${r.prev.value})` : ""}`);
  const food = ((onb?.food_log ?? []) as { protein?: number | null; calories?: number | null }[]).filter((d) => d.protein || d.calories);
  const avg = (k: "protein" | "calories") => {
    const v = food.map((d) => d[k]).filter((x): x is number => typeof x === "number" && x > 0);
    return v.length ? Math.round(v.reduce((a, x) => a + x, 0) / v.length) : null;
  };
  const reg = (onb?.registration ?? {}) as Record<string, string>;

  const context = [
    `CLIENT: ${c.name.split(" ")[0]}, ${read.age ?? "?"} y, ${c.sex ?? "sex not set"}, ${c.training_status ?? "level not set"}. Weights in ${unit}.`,
    `GOAL: ${c.main_goal ?? reg.goals ?? "not set"}${c.target_weight ? `; target weight ${c.target_weight} ${unit}` : ""}.`,
    reg.exercise || reg.training_years ? `TRAINING HISTORY: ${[reg.training_years, reg.exercise].filter(Boolean).join(". ")}` : null,
    `ASSESSMENT #${read.round.number} (${read.isFirst ? "first assessment" : "retest"}, ${read.round.date ?? "no date"}).`,
    `BODY: weight ${kgTo(b.weightKg)}; body fat ${b.bodyFat ?? "–"}%${b.bmi ? `; BMI ${b.bmi.value}` : ""}; lean mass ${kgTo(b.leanKg)}${vat ? `; visceral fat ${vat.value}${vat.unit && !vat.value.includes(vat.unit) ? ` ${vat.unit}` : ""}${vat.rating ? ` (${vat.rating.label})` : ""}` : ""}.`,
    ...read.rows.filter((r) => r.section === "Body composition" && /bone|waist/i.test(r.test)).map((r) => `- ${r.test}: ${r.value}${r.unit && !r.value.includes(r.unit) ? ` ${r.unit}` : ""}${r.rating ? ` → ${r.rating.label}` : ""}`),
    `TESTS:\n${tests.join("\n") || "none"}`,
    `PLAN: ${c.phase ?? "no phase set"}${prog?.days_per_week ? `, ${prog.days_per_week} days a week` : ""}; nutrition phase ${c.nutrition_phase ?? "not set"}.`,
    tgt ? `NUTRITION TARGETS (from ${tgt.effective_from}): ${range(tgt.calories_min, tgt.calories_max, "kcal")}, protein ${range(tgt.protein_g, tgt.protein_max, "g")}, carbs ${range(tgt.carbs_g, tgt.carbs_max, "g")}, fat ${range(tgt.fat_min, tgt.fat_max, "g")}.` : "NUTRITION TARGETS: none saved yet.",
    avg("protein") || avg("calories") ? `EATS NOW (onboarding food log, ${food.length} days): ${avg("calories") ?? "?"} kcal, protein ${avg("protein") ?? "?"} g. Protein is raised by 10–20 g a week, not all at once.` : null,
  ].filter(Boolean).join("\n");

  const res = await runJson<{ note: string }>({
    system: SYSTEM,
    context,
    model: AI_MODEL_LIGHT,
    effort: "medium",
    maxTokens: 4000,
    task: `Draft the note Chirag shares with this client alongside their assessment results: what we found and what we're doing first. In Chirag's voice: short plain sentences, first person, no lists, no headings, no emojis, no pep-talk opener or closer. 5 to 8 sentences. Use only the 2 to 4 numbers that matter most to this client's goal. Say plainly what's good, the one or two things that matter most to fix, and what the first phase and the nutrition change are. Don't mention blood tests, norms' sources, or tests that weren't done. Use the client's first name at most once.`,
    schema: obj({ note: str("The note, as plain text.") }),
  });
  const cost = costFor(res.model, res.usage as never);
  await admin.from("coach_ai_usage").insert({ chat_id: null, usage: { ...res.usage, feature: "assessment_note", model: res.model }, cost_usd: cost }).then(() => null, () => null);
  return res.data.note.trim();
}
