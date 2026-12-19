// One assessment round read against norms, with the previous value of each test
// (coach Assessment page and the client's shared results page).
//
// A round is a full-fitness assessment plus any bloods/DEXA-only entries sent
// after it and before the next full round (reports often arrive a few days
// later). Assessment #1 always starts a round.

import type { AssessmentRow } from "@/lib/progress-data";
import { ageOn, rateBmi, rateResult, type Rating, type Sex } from "@/lib/norms";

type Result = AssessmentRow["assessment_results"][number];
export type Round = { number: number; date: string | null; ids: string[]; main: AssessmentRow; parts: AssessmentRow[] };

export function rounds(assessments: AssessmentRow[]): Round[] {
  const out: Round[] = [];
  for (const a of [...assessments].sort((x, y) => x.number - y.number)) {
    const cur = out[out.length - 1];
    if (!cur || a.is_full_fitness || a.number === 1) out.push({ number: a.number, date: a.data_entry_date, ids: [a.id], main: a, parts: [a] });
    else {
      cur.ids.push(a.id);
      cur.parts.push(a);
    }
  }
  return out;
}

export const sexOf = (s: string | null | undefined): Sex => {
  const x = (s ?? "").toLowerCase();
  return x.startsWith("m") ? "male" : x.startsWith("f") ? "female" : null;
};

export const numOf = (v: string | null | undefined) => {
  const m = (v ?? "").replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};

const HIGHER_BETTER = /push|curl|pull|jump|reach|scratch|lean|bone|vo2|plank|12.?minute|cooper|walk|dead hang|one-leg|bench press|squat|chin/i;
const LOWER_BETTER = /body fat|visceral|waist|resting heart|step test|triglycerides|ldl|hba1c/i;
export function direction(test: string, before: number | null, after: number | null): "better" | "worse" | "changed" | "same" | null {
  if (before === null || after === null) return null;
  if (before === after) return "same";
  const dir = LOWER_BETTER.test(test) ? -1 : HIGHER_BETTER.test(test) ? 1 : 0;
  if (!dir) return "changed";
  return (after - before) * dir > 0 ? "better" : "worse";
}

export type ReadRow = {
  id: string;
  section: string;
  test: string;
  value: string;
  unit: string | null;
  notes: string | null;
  testedOn: string | null;
  rating: Rating | null;
  /** Numeric, but no norm is used for this test */
  noNorm: boolean;
  prev: { value: string; on: string | null } | null;
  change: ReturnType<typeof direction>;
  /** The client sent a video and Chirag hasn't entered his verdict */
  awaitingVerdict: boolean;
};

export type BodyRead = {
  heightCm: number | null;
  weightKg: number | null;
  leanKg: number | null;
  bodyFat: number | null;
  bmi: { value: number; rating: Rating } | null;
  ffmi: number | null;
};

export const SECTION_ORDER = ["Vitals", "Body composition", "Muscular endurance", "Muscular strength", "Power", "Balance", "Flexibility", "Aerobic", "Bloods"];
const sectionRank = (s: string) => {
  const i = SECTION_ORDER.indexOf(s);
  return i === -1 ? SECTION_ORDER.length : i;
};

/** Tests with a norm in lib/norms.ts somewhere (rated when age/sex allow). Others numeric → "No standard norm". */
const HAS_NORM = /blood pressure|hba1c|vitamin d|b12|ldl|triglycerides|tsh|one-leg stand|single-leg|body fat|waist-to-hip|push-up|push ups|sit-and-reach|sit and reach|curl-up|curl up|12 minute|12-minute|cooper|bone mineral|bmd|visceral|resting heart|step test|6-minute walk|6 minute walk/i;

export function readRound(all: AssessmentRow[], number: number, client: { date_of_birth: string | null; sex: string | null }) {
  const rs = rounds(all);
  const idx = rs.findIndex((r) => r.number === number);
  const round = rs[idx === -1 ? rs.length - 1 : idx];
  if (!round) return null;
  const before = rs.slice(0, rs.indexOf(round));
  const sex = sexOf(client.sex);
  const today = new Date().toISOString().slice(0, 10);

  // Latest answer for each test in this round (a later part replaces an earlier one)
  const latest = new Map<string, { a: AssessmentRow; r: Result }>();
  for (const a of round.parts)
    for (const r of [...a.assessment_results].sort((x, y) => x.order_index - y.order_index))
      if ((r.value ?? "").trim() || (r.notes ?? "").trim()) latest.set(r.test_name, { a, r });

  const val = (name: RegExp) => {
    const hit = Array.from(latest.values()).find((x) => name.test(x.r.test_name) && (x.r.value ?? "").trim());
    return hit ? hit.r.value_numeric ?? numOf(hit.r.value) : null;
  };
  let heightCm = val(/^height$/i);
  if (heightCm !== null && heightCm < 3) heightCm = heightCm * 100; // metres
  // Weights may be stored in lb (unit "lb"/"lbs" or "201 lbs" in the value): everything here is kg
  const kgOf = (name: RegExp) => {
    const hit = Array.from(latest.values()).find((x) => name.test(x.r.test_name) && (x.r.value ?? "").trim());
    const v = val(name);
    if (v === null || !hit) return v;
    return /\b(lbs?|pounds?)\b/i.test(`${hit.r.unit ?? ""} ${hit.r.value ?? ""}`) ? Math.round((v / 2.20462) * 10) / 10 : v;
  };
  const weightKg = kgOf(/^weight$/i);
  const leanKg = kgOf(/lean (body )?mass/i);
  const bodyFat = val(/body fat/i);
  const bmiV = heightCm && weightKg ? Math.round((weightKg / (heightCm / 100) ** 2) * 10) / 10 : null;
  const body: BodyRead = {
    heightCm, weightKg, leanKg, bodyFat,
    bmi: bmiV ? { value: bmiV, rating: rateBmi(bmiV) } : null,
    ffmi: leanKg && heightCm ? Math.round((leanKg / (heightCm / 100) ** 2) * 10) / 10 : null,
  };

  const prevOf = (test: string) => {
    for (const r of [...before].reverse())
      for (const a of [...r.parts].reverse()) {
        const hit = a.assessment_results.find((x) => x.test_name === test && (x.value ?? "").trim());
        if (hit) return { value: hit.value!.trim(), on: hit.tested_on ?? a.data_entry_date, numeric: hit.value_numeric ?? numOf(hit.value) };
      }
    return null;
  };

  const rows: ReadRow[] = Array.from(latest.values())
    .map(({ a, r }) => {
      const on = r.tested_on ?? a.data_entry_date ?? today;
      const value = (r.value ?? "").trim();
      const rating = value ? rateResult(r.test_name, value, r.value_numeric, r.unit, ageOn(client.date_of_birth, on), sex, { heightCm, weightKg }) : null;
      const n = r.value_numeric ?? numOf(value);
      const p = prevOf(r.test_name);
      return {
        id: r.id,
        section: r.section,
        test: r.test_name,
        value,
        unit: r.unit,
        notes: r.notes,
        testedOn: r.tested_on ?? a.data_entry_date,
        rating,
        noNorm: !rating && n !== null && !HAS_NORM.test(r.test_name) && !/^(height|weight)$/i.test(r.test_name),
        prev: p ? { value: p.value, on: p.on } : null,
        change: p ? direction(r.test_name, p.numeric, n) : null,
        awaitingVerdict: /^video sent$/i.test(value),
        _order: sectionRank(r.section) * 1000 + r.order_index,
      };
    })
    .sort((x, y) => x._order - y._order)
    .map(({ _order, ...x }) => x);

  // Fitness tests answered in the round before (a retest asks for these again)
  const prevRound = before[before.length - 1];
  const prevTests = prevRound ? Array.from(new Set(prevRound.parts.flatMap((a) => a.assessment_results.filter((r) => (r.value ?? "").trim() || (r.notes ?? "").trim()).map((r) => `${r.section}|${r.test_name}`)))) : [];

  return { round, rounds: rs, prevTests, isFirst: rs.indexOf(round) === 0, body, rows, age: ageOn(client.date_of_birth, round.date ?? today), sex };
}

/** Rows grouped by section, in the call order. */
export function bySection(rows: ReadRow[]) {
  const out: [string, ReadRow[]][] = [];
  for (const r of rows) {
    const g = out.find(([s]) => s === r.section);
    if (g) g[1].push(r);
    else out.push([r.section, [r]]);
  }
  return out;
}
