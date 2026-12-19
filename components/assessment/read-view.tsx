// Assessment results read against norms: shared by the coach Assessment page
// and the client's shared results page. No client-side code.

import { Card, SectionTitle } from "@/components/ui";
import { bySection, type BodyRead, type ReadRow } from "@/lib/assessment-read";
import type { Rating } from "@/lib/norms";

export const toneClass: Record<Rating["tone"], string> = { good: "bg-navy-tint text-navy", ok: "bg-paper text-ink", low: "bg-amber-tint text-[#9A5419]" };

export function RatingPill({ r }: { r: Rating | null }) {
  if (!r) return null;
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${toneClass[r.tone]}`}>{r.label}</span>;
}

const fmt = (d: string | null) => (d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit" }) : "");
const changeClass = { better: "text-done", worse: "text-[#9A5419]", changed: "text-ink", same: "text-muted" } as const;
const withUnit = (v: string, unit: string | null) => (unit && !v.toLowerCase().includes(unit.toLowerCase()) && !/score/i.test(unit) ? `${v} ${unit}` : v);

function Row({ r, coach }: { r: ReadRow; coach: boolean }) {
  return (
    <li className="py-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm text-ink">{r.test}</p>
          <p className="text-sm font-semibold text-ink">
            {r.value ? withUnit(r.value, r.unit) : <span className="font-normal text-muted">not done</span>}
            {r.prev && r.value && (
              <span className={`ml-2 text-xs font-medium ${r.change ? changeClass[r.change] : "text-muted"}`}>
                was {withUnit(r.prev.value, r.unit)}
                {r.change === "better" ? " ↑" : r.change === "worse" ? " ↓" : ""}
              </span>
            )}
          </p>
        </div>
        {r.rating ? <RatingPill r={r.rating} /> : r.noNorm && coach ? <span className="shrink-0 text-xs text-muted">no standard norm</span> : null}
      </div>
      {coach && r.rating && <p className="mt-0.5 text-xs text-muted">{r.rating.source}</p>}
      {r.notes && <p className="mt-0.5 whitespace-pre-line text-xs text-ink/75">{r.notes}</p>}
      {coach && r.awaitingVerdict && <p className="mt-1 rounded-lg bg-amber-tint px-2 py-1 text-xs text-[#9A5419]">Waiting for your verdict on the video (Edit results below).</p>}
    </li>
  );
}

export function ResultSections({ rows, coach, skip = [], empty, untitled }: { rows: ReadRow[]; coach: boolean; skip?: string[]; empty?: string; untitled?: boolean }) {
  const groups = bySection(rows.filter((r) => !skip.includes(r.section)));
  if (!groups.length) return empty ? <p className="text-sm text-muted">{empty}</p> : null;
  return (
    <div className="flex flex-col gap-4">
      {groups.map(([section, xs]) => (
        <div key={section}>
          {!untitled && <p className="text-xs font-semibold uppercase tracking-wider text-muted">{section}</p>}
          <ul className="divide-y divide-line">
            {xs.map((r) => <Row key={r.id} r={r} coach={coach} />)}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Height, weight, BMI, DEXA: the numbers nutrition is worked out from. */
export function BodyCard({ body, rows, coach, id }: { body: BodyRead; rows: ReadRow[]; coach: boolean; id?: string }) {
  const bodyRows = rows.filter((r) => r.section === "Body composition");
  const fat = bodyRows.find((r) => /body fat/i.test(r.test));
  const lean = bodyRows.find((r) => /lean (body )?mass/i.test(r.test));
  const weight = bodyRows.find((r) => /^weight$/i.test(r.test));
  const was = (r: ReadRow | undefined) => (r?.prev ? `was ${r.prev.value}` : null);
  // Shown in kg; when it was entered in lb, the entered value too
  const asEntered = (r: ReadRow | undefined) => (r && /\b(lbs?|pounds?)\b/i.test(`${r.unit ?? ""} ${r.value}`) ? `entered ${r.value}${/lb|pound/i.test(r.value) ? "" : " lb"}` : null);
  const sub = (r: ReadRow | undefined) => [asEntered(r), was(r)].filter(Boolean).join(" · ") || null;
  const tiles: [string, string, Rating | null, string | null][] = [];
  if (body.weightKg) tiles.push(["Weight", `${body.weightKg} kg`, null, sub(weight)]);
  if (body.bmi) tiles.push(["BMI", String(body.bmi.value), body.bmi.rating, null]);
  if (body.bodyFat !== null) tiles.push(["Body fat", `${body.bodyFat}%`, fat?.rating ?? null, was(fat)]);
  if (body.leanKg) tiles.push(["Lean mass", `${body.leanKg} kg`, null, sub(lean)]);
  if (coach && body.ffmi) tiles.push(["FFMI", String(body.ffmi), null, null]);
  return (
    <Card>
      <span id={id} className="block scroll-mt-24" />
      <SectionTitle>Body composition</SectionTitle>
      {tiles.length > 0 && (
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {tiles.map(([l, v, r, w]) => (
            <div key={l} className="rounded-xl bg-paper px-3 py-2">
              <p className="text-xs text-muted">{l}</p>
              <p className="text-lg font-bold text-ink">{v}</p>
              {w && <p className="text-xs text-muted">{w}</p>}
              {r && <RatingPill r={r} />}
            </div>
          ))}
        </div>
      )}
      {coach && (body.bmi || fat?.rating) && (
        <p className="mb-2 text-xs text-muted">
          {[body.bmi && `BMI: ${body.bmi.rating.source}`, fat?.rating && `Body fat: ${fat.rating.source}`, body.ffmi && "FFMI = lean mass ÷ height²"].filter(Boolean).join(". ")}.
        </p>
      )}
      <ResultSections rows={bodyRows.filter((r) => !/^(height|weight)$|body fat|lean (body )?mass/i.test(r.test))} coach={coach} untitled />
      {bodyRows.some((r) => r.prev) && <p className="mt-2 text-xs text-muted">{`"Was" is the last value before this round${bodyRows.find((r) => r.prev)?.prev?.on ? ` (${fmt(bodyRows.find((r) => r.prev)!.prev!.on)})` : ""}.`}</p>}
    </Card>
  );
}
