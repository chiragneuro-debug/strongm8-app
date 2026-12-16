// Plain-words ratings for assessment results, by age and sex where the norm
// depends on them. Each rating names its source so the coach can check it.
// Tests without a widely used norm table return null and are shown as values only.

export type Sex = "male" | "female" | null;
export type Rating = { label: string; tone: "good" | "ok" | "low"; source: string };

const GOOD = new Set(["Excellent", "Very good", "Good", "Optimal", "Normal", "Above average", "Sufficient", "Athlete", "Fitness", "Low risk", "Within expected for age"]);
const tone = (label: string): Rating["tone"] => (GOOD.has(label) ? "good" : /fair|average|elevated|borderline|insufficient|near|use the z/i.test(label) ? "ok" : "low");
const rate = (label: string, source: string): Rating => ({ label, tone: tone(label), source });

function band(age: number) {
  return age < 20 ? 0 : age < 30 ? 1 : age < 40 ? 2 : age < 50 ? 3 : age < 60 ? 4 : 5;
}
/** cutoffs: minimums for [Excellent, Very good, Good, Fair], below → Needs improvement */
function byCutoffs(v: number, cut: number[], labels = ["Excellent", "Very good", "Good", "Fair", "Needs improvement"]) {
  for (let i = 0; i < cut.length; i++) if (v >= cut[i]) return labels[i];
  return labels[labels.length - 1];
}

// CSEP push-up norms (men: full push-ups; women: knee push-ups), age bands 15–19 … 60–69
const PUSHUPS: Record<"male" | "female", number[][]> = {
  male: [[39, 29, 23, 18], [36, 29, 22, 17], [30, 22, 17, 12], [25, 17, 13, 10], [21, 13, 10, 7], [18, 11, 8, 5]],
  female: [[33, 25, 18, 12], [30, 21, 15, 10], [27, 20, 13, 8], [24, 15, 11, 5], [21, 11, 7, 2], [17, 12, 5, 2]],
};
// CSEP sit-and-reach (cm, box with the feet at 26 cm), age bands 15–19 … 60–69
const SIT_REACH: Record<"male" | "female", number[][]> = {
  male: [[39, 34, 29, 24], [40, 34, 30, 25], [38, 33, 28, 23], [35, 29, 24, 18], [35, 28, 24, 16], [33, 25, 20, 15]],
  female: [[43, 38, 34, 29], [41, 37, 33, 28], [41, 36, 32, 27], [38, 34, 30, 25], [39, 33, 30, 25], [35, 31, 27, 23]],
};
// CSEP partial curl-ups (max 25), age bands 15–19 … 60–69
const CURLUPS: Record<"male" | "female", number[][]> = {
  male: [[25, 23, 21, 16], [25, 21, 16, 11], [25, 18, 15, 11], [25, 18, 13, 6], [25, 17, 11, 8], [25, 16, 11, 6]],
  female: [[25, 22, 17, 12], [25, 18, 14, 5], [25, 19, 10, 6], [25, 19, 11, 4], [25, 19, 10, 6], [25, 17, 8, 3]],
};
// Cooper 12-minute run (metres), age bands <30, 30–39, 40–49, 50+
const COOPER: Record<"male" | "female", number[][]> = {
  male: [[2800, 2400, 2200, 1600], [2700, 2300, 1900, 1500], [2500, 2100, 1700, 1400], [2400, 2000, 1600, 1300]],
  female: [[2700, 2200, 1800, 1500], [2500, 2000, 1700, 1400], [2300, 1900, 1500, 1200], [2200, 1700, 1400, 1100]],
};
const COOPER_LABELS = ["Excellent", "Above average", "Average", "Below average", "Poor"];

function num(v: string | null | undefined) {
  const m = (v ?? "").replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

// YMCA 3-minute step test: 1-minute recovery heart rate, upper bound of each band
// [Excellent, Good, Above average, Average, Below average, Poor], above → Very poor.
// Age bands 18–25, 26–35, 36–45, 46–55, 56–65, 66+. YMCA Fitness Testing and Assessment Manual (as tabled by TotalWellness 2018).
const STEP: Record<"male" | "female", number[][]> = {
  male: [[77, 85, 93, 100, 108, 121], [77, 86, 94, 102, 111, 123], [77, 88, 95, 106, 114, 126], [84, 93, 101, 111, 119, 128], [81, 95, 101, 109, 117, 129], [83, 92, 102, 111, 119, 127]],
  female: [[82, 94, 102, 111, 120, 132], [82, 93, 102, 111, 120, 131], [86, 97, 105, 113, 121, 134], [92, 102, 111, 118, 124, 134], [94, 104, 111, 118, 127, 137], [93, 102, 113, 121, 126, 133]],
};
const STEP_LABELS = ["Excellent", "Good", "Above average", "Average", "Below average", "Poor", "Very poor"];

/** Other results from the same round that some norms need (6-minute walk: height and weight). */
export type RateContext = { heightCm?: number | null; weightKg?: number | null };

export function rateResult(testName: string, value: string | null, numeric: number | null, unit: string | null, age: number | null, sex: Sex, ctx: RateContext = {}): Rating | null {
  const t = testName.toLowerCase();
  const v = numeric ?? num(value);
  if (v === null) return null;
  const s = sex ?? null;
  const u = `${unit ?? ""} ${value ?? ""}`.toLowerCase();

  if (t.includes("blood pressure")) {
    const m = (value ?? "").match(/(\d{2,3})\s*(?:sys|mm\s*hg)?\s*\/\s*(\d{2,3})/i);
    if (!m) return null;
    const sys = +m[1], dia = +m[2];
    const label = sys >= 140 || dia >= 90 ? "High (stage 2)" : sys >= 130 || dia >= 80 ? "High (stage 1)" : sys >= 120 ? "Elevated" : "Normal";
    return rate(label, "American Heart Association BP categories");
  }
  if (t.includes("hba1c")) return rate(v >= 6.5 ? "Diabetes range" : v >= 5.7 ? "Prediabetes range" : "Normal", "American Diabetes Association");
  if (t.includes("vitamin d")) {
    const ng = u.includes("nmol") ? v / 2.496 : v;
    return rate(ng < 20 ? "Deficient" : ng < 30 ? "Insufficient" : "Sufficient", "Endocrine Society (ng/mL)");
  }
  if (t.includes("b12")) {
    const pg = u.includes("pmol") ? v * 1.355 : v; // pmol/L → pg/mL
    return rate(pg < 200 ? "Low" : pg < 300 ? "Borderline" : "Normal", "Common lab cut-offs (pg/mL)");
  }
  if (t.includes("ldl")) {
    const mg = u.includes("mmol") ? v * 38.67 : v;
    return rate(mg < 100 ? "Optimal" : mg < 130 ? "Near optimal" : mg < 160 ? "Borderline high" : mg < 190 ? "High" : "Very high", "NCEP ATP III (mg/dL)");
  }
  if (t.includes("triglycerides")) {
    const mg = u.includes("mmol") ? v * 88.57 : v;
    return rate(mg < 150 ? "Normal" : mg < 200 ? "Borderline high" : mg < 500 ? "High" : "Very high", "NCEP ATP III (mg/dL)");
  }
  if (t.includes("tsh")) return rate(v >= 0.4 && v <= 4.0 ? "Normal" : v < 0.4 ? "Low" : "High", "Typical lab range 0.4–4.0 mIU/L");

  if (t.includes("one-leg stand") || t.includes("single-leg stance")) {
    // Springer et al. 2007 (J Geriatr Phys Ther): mean best-of-3 times by age, 45 s cap. Not by sex.
    if (age === null || age < 18) return null;
    const closed = t.includes("closed");
    const means = closed ? [9.4, 7.3, 4.8, 2.8, 2.0, 1.3] : [43.5, 40.4, 36.0, 26.9, 15.0, 6.2];
    const m = means[age < 40 ? 0 : age < 50 ? 1 : age < 60 ? 2 : age < 70 ? 3 : age < 80 ? 4 : 5];
    const label = v >= m ? "Good" : v >= m * 0.6 ? "Fair" : "Needs improvement";
    return rate(label, `Springer et al. 2007 one-leg stand norms (age average ${m} s, eyes ${closed ? "closed" : "open"})`);
  }

  if (t.includes("bone mineral density") || t.includes("bmd")) {
    // Z-score (age-matched) under 50, T-score from 50: ISCD official positions; WHO T-score categories
    const isZ = /z/.test(t) || /z-?score/.test(u);
    if (isZ) {
      if (age !== null && age >= 50) return rate(v <= -2 ? "Below expected for age" : "Within expected for age", "ISCD: Z-score; from 50 the T-score decides");
      return rate(v <= -2 ? "Below expected for age" : "Within expected for age", "ISCD: Z-score ≤ −2.0 is below the expected range for age (used under 50)");
    }
    if (age !== null && age < 50) return rate(v <= -2.5 ? "Low (check Z-score)" : "Use the Z-score under 50", "ISCD: under 50 (and premenopausal women) the Z-score is used, not the T-score");
    return rate(v <= -2.5 ? "Osteoporosis range" : v <= -1 ? "Osteopenia range" : "Normal", "WHO T-score: ≤ −1 osteopenia, ≤ −2.5 osteoporosis");
  }
  if (t.includes("visceral")) {
    const area = /cm/.test(u);
    const vat = (high: boolean, source: string): Rating => ({ label: high ? "Elevated" : "Normal", tone: high ? "low" : "good", source });
    if (area) return vat(v > 100, "Visceral fat area > 100 cm² (DXA/CT) is elevated");
    if (/\bg\b|gram/.test(u) || v > 50) return vat(v > 1000, "Visceral fat mass > ~1000 g (approx. equivalent of 100 cm²)");
    return null; // a scanner "level" (e.g. InBody 1–20) isn't rated
  }
  if (t.includes("resting heart rate")) {
    return rate(v > 100 ? "High" : v > 80 ? "Elevated" : v >= 60 ? "Normal" : "Good", "Normal 60–100 bpm (AHA); above 80 bpm carries higher cardiovascular risk (Zhang et al., CMAJ 2016)");
  }

  if (!s) return null; // everything below depends on sex
  if (t.includes("% body fat") || t === "body fat" || t.includes("body fat %")) {
    const cuts = s === "male" ? [6, 14, 18, 25] : [14, 21, 25, 32];
    const label = v < cuts[0] ? "Essential fat" : v < cuts[1] ? "Athlete" : v < cuts[2] ? "Fitness" : v < cuts[3] ? "Average" : "High";
    return rate(label, "American Council on Exercise");
  }
  if (t.includes("waist-to-hip")) return rate(v >= (s === "male" ? 0.9 : 0.85) ? "Higher risk" : "Low risk", "World Health Organization");

  if (age === null) return null; // fitness tests below depend on age
  if (t.includes("step test")) {
    if (age < 18) return null;
    const b = age <= 25 ? 0 : age <= 35 ? 1 : age <= 45 ? 2 : age <= 55 ? 3 : age <= 65 ? 4 : 5;
    const cut = STEP[s][b];
    const i = cut.findIndex((c) => v <= c);
    return rate(STEP_LABELS[i === -1 ? 6 : i], "YMCA 3-minute step test norms (1-minute recovery HR)");
  }
  if (t.includes("6-minute walk") || t.includes("6 minute walk")) {
    // Enright & Sherrill 1998 reference equations (healthy adults 40–80); lower limit of normal = predicted − 153 m (men), − 139 m (women)
    const h = ctx.heightCm, w = ctx.weightKg;
    if (!h || !w || age < 18) return null;
    const pred = s === "male" ? 7.57 * h - 5.02 * age - 1.76 * w - 309 : 2.11 * h - 2.29 * w - 5.78 * age + 667;
    const lln = pred - (s === "male" ? 153 : 139);
    const pct = Math.round((v / pred) * 100);
    const label = v >= pred ? "Good" : v >= lln ? "Fair" : "Below normal";
    return rate(label, `Enright & Sherrill 1998: ${pct}% of predicted (${Math.round(pred)} m; lower limit ${Math.round(lln)} m)`);
  }
  if (t.startsWith("push-up") || t === "push ups" || t === "push-ups") {
    if (age < 15 || age >= 70) return null;
    return rate(byCutoffs(v, PUSHUPS[s][band(age)]), `CSEP push-up norms (${s === "male" ? "full" : "knee"} push-ups)`);
  }
  if (t.includes("sit-and-reach") || t.includes("sit and reach")) {
    // CSEP norms are for a box with the feet at 26 cm. Results in inches come from a different setup: not rated.
    if (age < 15 || age >= 70 || /inch|\bin\b|"/.test(u)) return null;
    return rate(byCutoffs(v, SIT_REACH[s][band(age)]), "CSEP sit-and-reach norms (cm)");
  }
  if (t.includes("curl-up") || t.includes("curl up")) {
    if (age < 15 || age >= 70) return null;
    return rate(byCutoffs(v, CURLUPS[s][band(age)]), "CSEP partial curl-up norms");
  }
  if (t.includes("12 minute") || t.includes("12-minute") || t.includes("cooper")) {
    const metres = v < 10 ? v * 1000 : v; // "2.4" means km
    const b = age < 30 ? 0 : age < 40 ? 1 : age < 50 ? 2 : 3;
    return rate(byCutoffs(metres, COOPER[s][b], COOPER_LABELS), "Cooper 12-minute run norms");
  }
  return null;
}

export function ageOn(dob: string | null, on: string) {
  if (!dob) return null;
  const a = new Date(dob + "T12:00:00Z"), b = new Date(on + "T12:00:00Z");
  let age = b.getUTCFullYear() - a.getUTCFullYear();
  if (b.getUTCMonth() < a.getUTCMonth() || (b.getUTCMonth() === a.getUTCMonth() && b.getUTCDate() < a.getUTCDate())) age--;
  return age;
}

/**
 * BMI with the Asian Indian cut-offs (Misra et al. 2009 consensus; WHO Asia-Pacific):
 * most StrongM8 clients are South Asian. The WHO international category is named in the source.
 */
export function rateBmi(bmi: number): Rating {
  const asian = bmi < 18.5 ? "Underweight" : bmi < 23 ? "Normal" : bmi < 25 ? "Overweight" : "Obese";
  const who = bmi < 18.5 ? "underweight" : bmi < 25 ? "normal" : bmi < 30 ? "overweight" : "obese";
  return { label: asian, tone: asian === "Normal" ? "good" : asian === "Overweight" ? "ok" : "low", source: `Asian Indian cut-offs (23 / 25); WHO international: ${who}` };
}
