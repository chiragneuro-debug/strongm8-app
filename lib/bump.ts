// +/− buttons on prescriptions and logged sets. Prescriptions are free text
// ("8-10", "40 kg", "20/22.5/25 kg", "60-90s", "2 min"), so every number in
// the text moves by the step and the rest of the text stays as it is.

const fmt = (n: number) => String(Math.round(n * 100) / 100);

/** Every number in the text plus delta (never below 0). Text without a number comes back unchanged. */
export function bumpNumbers(text: string, delta: number) {
  return text.replace(/\d+(?:[.,]\d+)?/g, (m) => fmt(Math.max(0, Number(m.replace(",", ".")) + delta)));
}

export const hasNumber = (text: string | null | undefined) => /\d/.test(text ?? "");

/** Weight: 2.5 kg, or 5 lb when the text says lb. */
export function bumpWeight(text: string, dir: 1 | -1) {
  return bumpNumbers(text, dir * (/\blbs?\b/i.test(text) ? 5 : 2.5));
}

/** Reps: 1 (seconds holds like "30s": 5). */
export function bumpReps(text: string, dir: 1 | -1) {
  return bumpNumbers(text, dir * (/\d\s*(s|sec|secs|seconds)\b/i.test(text) ? 5 : 1));
}

/** Rest: 15 s ("90s", "60-90 sec", "1:30"), or half a minute ("2 min"). Empty starts at 60s. */
export function bumpRest(text: string, dir: 1 | -1) {
  if (!hasNumber(text)) return dir > 0 ? "60s" : text;
  if (/\d+:\d{2}/.test(text)) {
    return text.replace(/(\d+):(\d{2})/g, (_, m, s) => {
      const t = Math.max(0, Number(m) * 60 + Number(s) + dir * 15);
      return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
    });
  }
  if (/min/i.test(text)) return bumpNumbers(text, dir * 0.5);
  return bumpNumbers(text, dir * 15);
}
