// Plain-words ratings for assessment results, by age and sex where the norm
// depends on them. Each rating names its source so the coach can check it.
// Tests without a widely used norm table return null and are shown as values only.

export type Sex = "male" | "female" | null;
export type Rating = { label: string; tone: "good" | "ok" | "low"; source: string };

const GOOD = new Set(["Excellent", "Very good", "Good", "Optimal", "Normal", "Above average", "Sufficient", "Athlete", "Fitness", "Low risk"]);
const tone = (label: string): Rating["tone"] => (GOOD.has(label) ? "good" : /fair|average|elevated|borderline|insufficient|near/i.test(label) ? "ok" : "low");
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

export function rateResult(testName: string, value: string | null, numeric: number | null, unit: string | null, age: number | null, sex: Sex): Rating | null {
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

  if (!s) return null; // everything below depends on sex
  if (t.includes("% body fat") || t === "body fat" || t.includes("body fat %")) {
    const cuts = s === "male" ? [6, 14, 18, 25] : [14, 21, 25, 32];
    const label = v < cuts[0] ? "Essential fat" : v < cuts[1] ? "Athlete" : v < cuts[2] ? "Fitness" : v < cuts[3] ? "Average" : "High";
    return rate(label, "American Council on Exercise");
  }
  if (t.includes("waist-to-hip")) return rate(v >= (s === "male" ? 0.9 : 0.85) ? "Higher risk" : "Low risk", "World Health Organization");

  if (age === null) return null; // fitness tests below depend on age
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
