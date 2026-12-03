import { formLine } from "@/lib/form-checks";
import Link from "next/link";
import { exerciseLabels, fmtReps, fmtTarget, setTargets, variesBySet } from "@/lib/logging";
import type { Cardio, Exercise, Mobility, Session } from "@/lib/program";

// A prescription value; light green when it was progressed this week,
// matching the green highlight in the program sheets.
function Value({ label, value, progressed }: { label: string; value: string | null; progressed: boolean }) {
  if (!value) return null;
  return (
    <span
      className={`rounded-md px-1.5 py-0.5 text-sm ${progressed ? "bg-progressed text-ink" : "text-ink/80"}`}
      title={progressed ? `${label}: progressed this week` : label}
    >
      {value}
    </span>
  );
}

export function ExerciseItem({ ex, index, label, logged }: { ex: Exercise; index: number; label?: string; logged?: number }) {
  const p = new Set(ex.progressed_fields);
  const sets = ex.prescribed_sets ?? 1;
  const bySet = variesBySet(ex);
  const warm = ex.warmup_sets ?? [];
  return (
    <li className={`border-t border-line pt-3 first:border-0 first:pt-0 ${logged ? "-mx-2 rounded-xl border-0 bg-progressed/60 px-2 pb-2" : ""} ${ex.superset ? "border-l-4 border-l-[#2F8F83] pl-2" : ""}`}>
      {logged ? (
        <p className="mb-0.5 text-xs font-semibold text-done">{logged >= sets ? "✓ Logged" : `✓ ${logged} of ${sets} sets logged`}</p>
      ) : null}
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold text-ink">
          <span className={`mr-2 ${ex.superset ? "font-bold text-[#2F8F83]" : "text-muted"}`}>{label ?? index + 1}</span>
          {ex.exercise_name}
        </p>
        {ex.pattern && <span className="shrink-0 text-xs text-muted">{ex.pattern}</span>}
      </div>
      {warm.length > 0 && (
        <p className="mt-1 text-sm text-[#9A5419]">
          <span className="font-medium">Warm-up:</span> {warm.map(fmtTarget).join(" · ")}
        </p>
      )}
      <div className="-mx-1.5 mt-1 flex flex-wrap items-center gap-x-1 gap-y-1">
        <Value label="Sets" value={ex.prescribed_sets ? `${ex.prescribed_sets} sets` : null} progressed={p.has("sets")} />
        {!bySet && <Value label="Reps" value={ex.prescribed_reps ? fmtReps(ex.prescribed_reps) : null} progressed={p.has("reps")} />}
        {!bySet && <Value label="Weight" value={ex.prescribed_weight} progressed={p.has("weight")} />}
        <Value label="Rest" value={ex.prescribed_rest ? `${ex.prescribed_rest} rest` : null} progressed={p.has("rest")} />
      </div>
      {bySet && (
        <ol className="mt-1 flex flex-wrap gap-1.5 text-sm text-ink/80">
          {setTargets(ex).map((t, i) => (
            <li key={i} className="rounded-md bg-paper px-1.5 py-0.5">
              <span className="text-xs text-muted">{i + 1}:</span> {fmtTarget(t)}
            </li>
          ))}
        </ol>
      )}
      {ex.instructions && <p className="mt-1 text-sm text-muted">{ex.instructions}</p>}
      <FormLine ex={ex} />
      <div className="mt-1.5 flex flex-wrap gap-3 text-sm">
        {ex.video_link && (
          <a href={ex.video_link} target="_blank" rel="noreferrer" className="font-medium text-navy underline underline-offset-2">
            Exercise demo
          </a>
        )}
      </div>
    </li>
  );
}

/** The exercise's form check: a video request (and why), "needs improvement", or "approved in Week N". */
export function FormLine({ ex, compact = true }: { ex: Exercise; compact?: boolean }) {
  const line = formLine(ex, ex.form);
  if (!line) return null;
  if (line.kind === "approved") return <p className="mt-1.5 text-xs font-semibold text-done">{line.text}</p>;
  return (
    <p className={`mt-1.5 rounded-lg border-l-4 border-amber bg-amber-tint px-3 ${compact ? "py-1.5" : "py-2"} text-sm font-medium text-[#9A5419]`}>
      {line.kind === "ask" ? "🎥 " : "⚠️ "}
      {line.text}
    </p>
  );
}

export function SessionBlock({ session, logged, hideTitle = false }: { session: Session; logged?: Record<string, number>; hideTitle?: boolean }) {
  const labels = exerciseLabels(session.exercise_prescriptions);
  const hasSuperset = session.exercise_prescriptions.some((e) => e.superset);
  return (
    <div>
      {!hideTitle && <h3 className="text-lg font-bold text-ink">{session.label}</h3>}
      {session.warmup && <p className="mt-1 text-sm text-muted">Warm up: {session.warmup}</p>}
      {hasSuperset && <p className="mt-1 text-xs text-[#2F8F83]">Same letter (A1, A2) = a superset: do one set of each back to back, then rest.</p>}
      <ol className="mt-3 flex flex-col gap-3">
        {session.exercise_prescriptions.map((ex, i) => (
          <ExerciseItem key={ex.id} ex={ex} index={i} label={labels[i]} logged={logged?.[ex.id]} />
        ))}
      </ol>
      {session.cooldown && <Cooldown text={session.cooldown} className="mt-3 border-t border-line pt-3" />}
    </div>
  );
}

export function MobilityList({ items }: { items: Mobility[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      {items[0].set_note && <p className="mb-2 text-sm text-muted">{items[0].set_note}</p>}
      <ul className="flex flex-col gap-2">
        {items.map((m) => {
          const p = new Set(m.progressed_fields);
          return (
            <li key={m.id} className="flex items-center justify-between gap-3 text-sm">
              {m.video_link ? (
                <a href={m.video_link} target="_blank" rel="noreferrer" className="font-medium text-ink underline decoration-line underline-offset-2">
                  {m.exercise_name}
                </a>
              ) : (
                <span className="font-medium text-ink">{m.exercise_name}</span>
              )}
              <span className="shrink-0 text-ink/80">
                <span className={p.has("sets") ? "rounded bg-progressed px-1" : ""}>{m.sets ?? 1}</span>
                {" × "}
                <span className={p.has("reps") ? "rounded bg-progressed px-1" : ""}>{m.reps}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function CardioItem({ c }: { c: Cardio }) {
  const p = new Set(c.progressed_fields);
  return (
    <div>
      <p className="font-semibold text-ink">{c.mode}</p>
      <div className="-mx-1.5 mt-0.5 flex flex-wrap gap-1">
        <Value label="Duration" value={c.duration} progressed={p.has("duration")} />
        <Value label="Intensity" value={c.intensity} progressed={p.has("intensity")} />
        <Value label="Work:rest" value={c.work_rest} progressed={p.has("work_rest")} />
      </div>
      {c.instructions && <p className="mt-1 text-sm text-muted">{c.instructions}</p>}
    </div>
  );
}

export function ProgressedLegend() {
  return (
    <p className="flex items-center gap-2 text-xs text-muted">
      <span className="inline-block h-3 w-3 rounded-sm bg-progressed" /> Progressed this week
    </p>
  );
}

// Cool-down line. The sheets said "Click here for guidance", which pointed at
// the sheet's stretching tab: here it links to the in-app stretching guide.
export function Cooldown({ text, className = "" }: { text: string; className?: string }) {
  const clean = text.replace(/\s*click here for guidance\.?/i, "").trim();
  const stretching = /stretch/i.test(text);
  return (
    <p className={`text-sm text-muted ${className}`}>
      {clean}
      {stretching && (
        <>
          {" "}
          <Link href="/stretching" className="font-medium text-navy underline underline-offset-2">
            Stretching guide
          </Link>
        </>
      )}
    </p>
  );
}
