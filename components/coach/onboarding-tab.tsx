import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { assessmentTasks, foodAverageNumbers, foodAverages, getOnboarding, type FoodDay } from "@/lib/onboarding";
import { daysBetween, deadlineFor, fmtDay, localDate } from "@/lib/onboarding-deadline";
import { STATUS_LABEL } from "@/lib/status";
import { fmtMoney } from "@/lib/money";
import { Card, SectionTitle } from "@/components/ui";
import { CoachStepButton, IntakeForm } from "./onboarding-controls";
import { QUESTIONS } from "@/lib/registration";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : null);

/** Coach: everything about a client's onboarding, and the steps only Chirag takes. */
export default async function OnboardingTab({ clientId, status, level }: { clientId: string; status: string; level: string | null }) {
  const admin = createAdminClient();
  if (!admin) return <Card className="text-sm text-muted">SUPABASE_SERVICE_ROLE_KEY missing.</Card>;
  const sb = createClient();
  const [o, { data: media }, { data: bookings }] = await Promise.all([
    getOnboarding(admin, clientId),
    sb.from("media_uploads").select("id, storage_path, mime_type, caption, created_at").eq("client_id", clientId).eq("kind", "assessment").order("created_at"),
    sb.from("bookings").select("call_type, starts_at, status").eq("client_id", clientId).in("call_type", ["onboarding", "assessment"]).order("starts_at"),
  ]);
  const { data: cl } = await admin.from("clients").select("timezone").eq("id", clientId).single();
  const tz = (cl?.timezone as string) || "Asia/Kolkata";
  const deadline = ["pre_assessment", "in_assessment"].includes(status) ? deadlineFor(o, tz) : null;
  const daysLeft = deadline ? daysBetween(localDate(new Date(), tz), deadline) : null;
  // Height and weight from their fitness tests, for the call notes
  const { data: a1 } = await admin.from("assessments").select("id, assessment_results ( test_name, value, unit )").eq("client_id", clientId).eq("number", 1).maybeSingle();
  const tested = new Map(((a1?.assessment_results ?? []) as { test_name: string; value: string; unit: string | null }[]).map((r) => [r.test_name, `${r.value}${r.unit && !r.value.includes(r.unit) ? ` ${r.unit}` : ""}`]));
  const files = (media ?? []) as { id: string; storage_path: string; mime_type: string | null; caption: string | null; created_at: string }[];
  const { data: signed } = files.length ? await sb.storage.from("client-media").createSignedUrls(files.map((f) => f.storage_path), 3600) : { data: [] };
  const url = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const call = (type: string) => (bookings ?? []).filter((b) => b.call_type === type && b.status !== "cancelled").pop() as { starts_at: string; status: string } | undefined;
  const onbCall = call("onboarding");
  const assCall = call("assessment");

  const steps: [string, string | null, string?][] = [
    ["Onboarding fee paid", o.fee_paid_at, o.fee_amount_minor ? fmtMoney(o.fee_amount_minor, o.fee_currency ?? "INR") : undefined],
    ["About you (registration and health)", o.registration_at, o.parq_flagged ? (o.parq_cleared_at ? "had yes answers: cleared" : "has YES answers: review") : undefined],
    ["Onboarding call", o.onboarding_call_done_at, onbCall && !o.onboarding_call_done_at ? `booked ${when(onbCall.starts_at)}` : undefined],
    ...assessmentTasks(o, "pre_assessment").map((t) => [t.label, (t.done ? (t.key === "health" ? o.parq_at : t.key === "tests" ? o.tests_at : t.key === "labs" ? o.labs_at : t.key === "food" ? o.food_log_at : o.workout_logs_at) : null) as string | null, t.key === "health" && o.parq_flagged ? (o.parq_cleared_at ? "had yes answers: cleared" : "has YES answers: review") : t.key === "labs" && (o.labs as { skipped?: boolean } | null)?.skipped ? "skipped for now" : undefined] as [string, string | null, string?]),
    ["Assessment call", o.assessment_call_done_at, assCall && !o.assessment_call_done_at ? `booked ${when(assCall.starts_at)}` : undefined],
    ["Plan ready", o.plan_ready_at],
  ];
  const reg = (o.registration ?? {}) as Record<string, string>;
  const parq = o.parq as { main: Record<string, { yes: boolean; note: string }>; followups: Record<string, boolean> } | null;
  const food = (o.food_log ?? []) as FoodDay[];
  const foodAvg = foodAverages(food);
  const avgs = foodAverageNumbers(food);
  const suggested: Record<string, string> = {
    training_age: [reg.experience, reg.exercise].filter(Boolean).join(". "),
    comorbidities: reg.medical ?? "", injuries: reg.injuries ?? "", sleep: reg.sleep ?? "", diet: reg.diet ?? "", supplements: reg.supplements ?? "",
    schedule: reg.work ?? "",
    calories: avgs.calories ? `~${avgs.calories} kcal a day (${food.length}-day food log)` : "",
    protein: avgs.protein ? `~${avgs.protein} g a day (${food.length}-day food log)` : "",
    height: tested.get("Height") ?? "", weight: tested.get("Weight") ?? "",
  };
  const workouts = o.workout_logs as { sessions: { date: string | null; title: string | null; exercises: { name: string; sets: string }[] }[]; notes: string | null; none: boolean } | null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        <Card>
          <SectionTitle aside={<span className="text-xs font-semibold text-navy">{STATUS_LABEL[status] ?? status}</span>}>Onboarding</SectionTitle>
          <ul className="flex flex-col gap-1.5 text-sm">
            {steps.map(([label, at, extra]) => (
              <li key={label} className="flex items-start justify-between gap-2">
                <span className={at ? "text-ink" : "text-muted"}>{at ? <span className="mr-1 font-bold text-done">✓</span> : <span className="mr-1 text-line">○</span>}{label}</span>
                <span className="shrink-0 text-right text-xs text-muted">{[when(at), extra].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-col gap-2">
            {status === "onboarded" && <CoachStepButton clientId={clientId} step="onboarding_call_done" label="Onboarding call done: open their assessments" needsLevel={!level} />}
            {status === "pre_assessment" && o.parq_flagged && !o.parq_cleared_at && <CoachStepButton clientId={clientId} step="clear_parq" label="Health answers reviewed: open the fitness tests" />}
            {deadline && daysLeft !== null && (
              <p className={`rounded-lg px-2.5 py-1.5 text-xs ${daysLeft < 0 ? "bg-red-50 text-red-800" : daysLeft <= 3 ? "bg-amber-tint text-ink" : "bg-paper text-muted"}`}>
                Assessment call due by {fmtDay(deadline)} ({daysLeft > 0 ? `${daysLeft} days left` : daysLeft === 0 ? "today" : `${-daysLeft} days overdue`}). They get reminders a week before, 3 days before and on the day.
              </p>
            )}
            {(status === "in_assessment" || status === "pre_assessment") && (
              <CoachStepButton clientId={clientId} step="assessment_call_done" label={status === "pre_assessment" ? "Assessment call done (some assessments missing)" : "Assessment call done"} />
            )}
            {deadline && daysLeft !== null && daysLeft <= 3 && (
              <div className="grid grid-cols-2 gap-2">
                <CoachStepButton clientId={clientId} step="extend_deadline" label="Give one more week" variant="outline" />
                <CoachStepButton clientId={clientId} step="release" label="Pass their place on" variant="danger"
                  confirmText="Pass their place to someone on the waitlist? They'll be marked Cancelled and told the fee isn't refundable after the onboarding call." />
              </div>
            )}
            {status === "post_assessment" && !o.plan_ready_at && (
              <>
                <p className="text-xs text-muted">Build and publish their Week 1 in the Program tab: publishing tells them the plan is ready and asks them to subscribe.</p>
                <CoachStepButton clientId={clientId} step="plan_ready" label="Plan ready without publishing" variant="outline" />
              </>
            )}
            {status === "post_assessment" && o.plan_ready_at && <p className="text-sm text-muted">Waiting for them to subscribe. They become Active as soon as they do.</p>}
          </div>
        </Card>
        <IntakeForm clientId={clientId} initial={(o.intake ?? {}) as Record<string, string>} suggested={suggested} level={level} />
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        {o.registration && (
          <Card>
            <SectionTitle>Registration</SectionTitle>
            <dl className="grid gap-2 text-sm">
              {QUESTIONS.map((q) => (reg[q.key] ? (
                <div key={q.key}><dt className="text-xs text-muted">{q.label}</dt><dd className="whitespace-pre-line text-ink">{reg[q.key]}</dd></div>
              ) : null))}
            </dl>
          </Card>
        )}
        {parq && (
          <Card className={o.parq_flagged && !o.parq_cleared_at ? "border-amber/60" : ""}>
            <SectionTitle>Health questionnaire</SectionTitle>
            {Object.values(parq.main).some((x) => x.yes) ? (
              <ul className="list-disc pl-4 text-sm">
                {Object.entries(parq.main).filter(([, x]) => x.yes).map(([k, x]) => <li key={k}><b>Yes</b>: {k.replace(/_/g, " ")}{x.note ? ` (${x.note})` : ""}</li>)}
                {Object.entries(parq.followups).filter(([, v]) => v).map(([k]) => <li key={k}>Follow-up {k.replace("f", "")}: yes</li>)}
              </ul>
            ) : <p className="text-sm text-ink">No to everything.</p>}
          </Card>
        )}
        {o.tests_at && <Card><SectionTitle>Fitness tests</SectionTitle><p className="text-sm text-muted">Saved as Assessment #1: see the Profile tab.</p></Card>}
        {files.length > 0 && (
          <Card>
            <SectionTitle>Photos, videos and reports</SectionTitle>
            <ul className="flex flex-col gap-1 text-sm">
              {files.map((f) => (
                <li key={f.id}>
                  <a href={url.get(f.storage_path) ?? "#"} target="_blank" rel="noreferrer" className="text-navy hover:underline">{(f.caption ?? "File").replace(/^Assessment: /, "")}</a>
                  <span className="text-xs text-muted"> · {f.mime_type?.split("/")[0]} · {when(f.created_at)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {food.length > 0 && (
          <Card>
            <SectionTitle>{food.length}-day food log</SectionTitle>
            {foodAvg && <p className="mb-2 text-sm font-semibold text-ink">Average: {foodAvg}</p>}
            <div className="flex flex-col gap-3 text-sm">
              {food.map((d) => (
                <div key={d.date}>
                  <p className="font-semibold text-ink">
                    {new Date(d.date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}
                    {d.calories ? ` · ${d.calories} kcal` : ""}{d.protein ? ` · P ${d.protein}` : ""}{d.carbs ? ` · C ${d.carbs}` : ""}{d.fat ? ` · F ${d.fat}` : ""}{d.fiber ? ` · Fibre ${d.fiber}` : ""}
                  </p>
                  {d.notes && <p className="whitespace-pre-line text-ink/85">{d.notes}</p>}
                  {d.meals && (["breakfast", "lunch", "dinner", "snacks"] as const).map((m) => d.meals?.[m] ? <p key={m} className="text-ink/85"><span className="text-muted">{m}:</span> {d.meals[m]}</p> : null)}
                </div>
              ))}
            </div>
          </Card>
        )}
        {workouts && (
          <Card>
            <SectionTitle>Recent workouts</SectionTitle>
            {workouts.none && <p className="text-sm text-ink">Hasn&apos;t been training recently.</p>}
            {workouts.notes && <p className="mb-2 whitespace-pre-line text-sm text-ink">{workouts.notes}</p>}
            {workouts.sessions.map((s, i) => (
              <div key={i} className="mb-2 text-sm">
                <p className="font-semibold text-ink">{[s.date, s.title].filter(Boolean).join(" · ") || `Session ${i + 1}`}</p>
                {s.exercises.map((e, j) => <p key={j} className="text-ink/85">{e.name}: {e.sets}</p>)}
              </div>
            ))}
          </Card>
        )}
      </div>
    </div>
  );
}
