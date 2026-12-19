// The Assessment page (2026-12-16): everything for an assessment call in call
// order. What's missing → who they are → body composition → tests against
// norms → nutrition → set up the plan → share with the client. Used for the
// Start call (Assessment #1) and every retest round (with the last values).

import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCoachClient, getProgram } from "@/lib/coach";
import { Card, SectionTitle } from "@/components/ui";
import { readRound } from "@/lib/assessment-read";
import { assessmentFlags, type Flag } from "@/lib/assessment-flags";
import { STRICT_FROM } from "@/lib/retest";
import { BodyCard, ResultSections } from "@/components/assessment/read-view";
import AssessmentNutrition from "@/components/coach/assessment-nutrition";
import { AssessmentSetup, AssessmentShare } from "@/components/coach/assessment-setup";
import AssessmentResultsEditor from "@/components/coach/assessment-results-editor";
import { testVideos } from "@/lib/test-videos";
import { openRedos } from "@/lib/test-redos";
import { daysPerWeek } from "@/lib/registration";
import { soundsActive, soundsEndurance } from "@/lib/nutrition-suggest";
import { STATUS_LABEL } from "@/lib/status";
import ParqAnswers from "@/components/coach/parq-answers";
import type { AssessmentRow } from "@/lib/progress-data";
import type { FoodDay } from "@/lib/onboarding";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
// The share box's "Draft with AI" runs as a server action on this page
export const maxDuration = 120;

const RESULT_COLS = "id, section, test_name, value, value_numeric, unit, tested_on, notes, order_index";
type Row = AssessmentRow & { client_note?: string | null; shared_at?: string | null };
const fmt = (d: string | null) => (d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
const flagStyle: Record<Flag["level"], string> = { stop: "bg-red-50 text-red-800", gap: "bg-amber-tint text-ink", info: "bg-paper text-muted" };
const flagMark: Record<Flag["level"], string> = { stop: "!", gap: "•", info: "·" };

export default async function AssessmentPage({ params, searchParams }: { params: { id: string }; searchParams: { n?: string; add?: string } }) {
  const sb = createClient();
  const admin = createAdminClient();
  const client = await getCoachClient(params.id);
  if (!client) notFound();

  const since = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  const [aq, onb, videos, redos, { data: tgt }, { data: logs }, { program, weeks }, { data: goals }] = await Promise.all([
    sb.from("assessments").select(`id, number, data_entry_date, is_full_fitness, submitted_by, client_note, shared_at, assessment_results ( ${RESULT_COLS} )`).eq("client_id", client.id).order("number"),
    admin ? admin.from("onboarding").select("*").eq("client_id", client.id).maybeSingle() : Promise.resolve({ data: null }),
    testVideos(sb, client.id).catch(() => ({})),
    openRedos(sb, client.id).catch(() => []),
    sb.from("nutrition_targets").select("effective_from, calories_min, calories_max, protein_g, protein_max, carbs_g, carbs_max, fat_min, fat_max, fiber_g, fiber_max").eq("client_id", client.id).order("effective_from", { ascending: false }).limit(1).maybeSingle(),
    sb.from("nutrition_logs").select("log_date, calories, protein, carbs, fat, fiber").eq("client_id", client.id).gte("log_date", since),
    getProgram(client.id),
    sb.from("goal_entries").select("id, closed_on").eq("client_id", client.id),
  ]);
  // Until migration 0058 runs there's no client_note / shared_at
  const assessments = (aq.error
    ? (await sb.from("assessments").select(`id, number, data_entry_date, is_full_fitness, submitted_by, assessment_results ( ${RESULT_COLS} )`).eq("client_id", client.id).order("number")).data ?? []
    : aq.data ?? []) as Row[];
  const needsMigration = !!aq.error;
  const o = (onb.data ?? null) as {
    registration: Record<string, string> | null; parq: { main: Record<string, { yes: boolean; note: string }>; followups: Record<string, boolean> } | null;
    parq_flagged: boolean; parq_cleared_at: string | null; level_confirmed_at: string | null; labs_required: boolean; workout_logs_at: string | null;
    food_log: FoodDay[] | null; workout_logs: { sessions: { date: string | null; title: string | null; exercises: { name: string; sets: string }[] }[]; notes: string | null; none: boolean } | null;
  } | null;

  const wanted = Number(searchParams.n) || null;
  const read = assessments.length ? readRound(assessments, wanted ?? assessments[assessments.length - 1].number, client) : null;
  // Default: the latest round (bloods-only entries belong to the round before them)
  const round = read?.round ?? null;
  const main = round?.main as Row | undefined;
  const first = !read || read.isFirst;
  const reg = o?.registration ?? {};
  const food = o?.food_log ?? [];

  // What they eat: the onboarding food log for the first round, the last 2 weeks of logs for a retest
  const logged = (logs ?? []) as { calories: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null }[];
  const avgOf = (xs: Record<string, number | null | undefined>[], k: string) => {
    const v = xs.map((x) => x[k]).filter((x): x is number => typeof x === "number" && x > 0);
    return v.length ? Math.round(v.reduce((a, b) => a + Number(b), 0) / v.length) : null;
  };
  const src = first && food.length ? (food as unknown as Record<string, number | null>[]) : (logged as unknown as Record<string, number | null>[]);
  const intake = src.length
    ? { calories: avgOf(src, "calories"), protein: avgOf(src, "protein"), carbs: avgOf(src, "carbs"), fat: avgOf(src, "fat"), fiber: avgOf(src, "fiber"), days: src.length, source: first && food.length ? "onboarding food log" : "app logs, last 14 days" }
    : null;

  const lb = client.weight_unit === "lb";
  const targetKg = client.target_weight ? (lb ? Math.round(client.target_weight * 0.4536 * 10) / 10 : client.target_weight) : null;
  const days = program?.days_per_week ?? daysPerWeek(reg.days);
  const flags = read
    ? assessmentFlags({
        clientId: client.id, first, client, age: read.age, body: read.body, rows: read.rows,
        onboarding: o, food, loggedFoodDays: logged.length, openRedos: redos.length, prevTests: read.prevTests,
        beforeApp: !!read.round.date && read.round.date < STRICT_FROM,
        addHref: (test) => `/coach/clients/${client.id}/assessment?n=${read.round.number}&add=${encodeURIComponent(test)}#add`,
      })
    : [{ level: "gap", text: "No results yet." } as Flag];
  if (needsMigration) flags.unshift({ level: "info", text: "Run migration 0058 in the SQL editor to save a note and share with the client." });

  const base = `/coach/clients/${client.id}`;
  const week1 = weeks.find((w) => w.week_number === 1);
  const parqYes = o?.parq ? Object.entries(o.parq.main).filter(([, x]) => x.yes) : [];
  const nav: [string, string][] = [["flags", "Missing"], ["client", "Client"], ["body", "Body"], ["tests", "Tests"], ["nutrition", "Nutrition"], ["plan", "Plan"], ["share", "Share"]];
  const testRows = read?.rows.filter((r) => r.section !== "Body composition" && r.section !== "Bloods") ?? [];
  const bloods = read?.rows.filter((r) => r.section === "Bloods") ?? [];

  const facts: [string, string | null | undefined][] = [
    ["Goals (their words)", reg.goals],
    ["Main goal (yours)", client.main_goal],
    ["Training", [reg.training_years, reg.exercise].filter(Boolean).join(". ")],
    ["Experience", reg.experience],
    ["Days and time", reg.days],
    ["Where / equipment", [reg.train_where, reg.equipment].filter(Boolean).join(": ")],
    ["Work", reg.work],
    ["Sleep", reg.sleep],
    ["Diet", reg.diet],
    ["Smoke / drink", reg.smoke_drink],
    ["Supplements", reg.supplements],
  ];
  const health: [string, string | null | undefined][] = [
    ["Medical", reg.medical],
    ["Injuries", reg.injuries],
    ["Other health", reg.health_other],
  ];

  return (
    <>
      <Link href={`${base}?tab=${["onboarded", "pre_assessment", "in_assessment", "post_assessment"].includes(client.status) ? "onboarding" : "profile"}`} className="text-sm font-medium text-navy">← {client.name}</Link>
      <header className="mb-2 mt-2">
        <h1 className="text-2xl font-bold tracking-tight text-ink">{round ? (round.number === 1 ? "Assessment #1" : `Retest · Assessment #${round.number}`) : "Assessment"}</h1>
        <p className="text-sm text-muted">
          {[client.name, STATUS_LABEL[client.status] ?? client.status, read?.age != null ? `${read.age} y` : null, client.sex, client.training_status, round?.date ? fmt(round.date) : null].filter(Boolean).join(" · ")}
        </p>
      </header>
      {read && read.rounds.length > 1 && (
        <div className="-mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1 no-scrollbar">
          {read.rounds.map((r) => (
            <Link key={r.number} href={`${base}/assessment?n=${r.number}`} className={`shrink-0 rounded-full px-3 py-1 text-sm ${r.number === round?.number ? "bg-navy-tint font-semibold text-navy" : "text-muted"}`}>
              #{r.number}{r.date ? ` · ${new Date(r.date + "T12:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "2-digit" })}` : ""}
            </Link>
          ))}
        </div>
      )}
      <nav className="sticky top-0 z-10 -mx-4 mb-3 flex gap-1 overflow-x-auto border-b border-line bg-paper/95 px-4 py-2 backdrop-blur no-scrollbar md:-mx-8 md:px-8">
        {nav.map(([k, l]) => <a key={k} href={`#${k}`} className="shrink-0 rounded-full px-3 py-1 text-sm font-medium text-navy hover:bg-navy-tint">{l}</a>)}
      </nav>

      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        {/* 1. What's missing */}
        <Card>
          <span id="flags" className="block scroll-mt-24" />
          <SectionTitle aside={<span className="text-xs text-muted">{flags.filter((f) => f.level !== "info").length} to sort</span>}>Before the call</SectionTitle>
          {flags.length ? (
            <ul className="flex flex-col gap-1.5">
              {flags.map((f, i) => (
                <li key={i} className={`flex gap-2 rounded-lg px-2.5 py-1.5 text-sm ${flagStyle[f.level]}`}>
                  <span className="w-2 shrink-0 font-bold">{flagMark[f.level]}</span>
                  <span className="min-w-0">{f.text}{f.href && <> <Link href={f.href} className="font-medium text-navy">Fix ›</Link></>}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-done">Everything is in.</p>
          )}
        </Card>

        {/* 2. Who they are */}
        <Card>
          <span id="client" className="block scroll-mt-24" />
          <SectionTitle>{first ? "About them" : "Where they are"}</SectionTitle>
          {!first && (
            <p className="mb-3 text-sm text-ink">
              Week {client.current_week ?? "–"} · {client.phase ?? "no phase"} · {client.nutrition_phase ?? "no nutrition phase"}
              {client.main_goal ? <span className="block text-muted">Goal: {client.main_goal}</span> : null}
            </p>
          )}
          {first && o?.registration ? (
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              {facts.filter(([, v]) => (v ?? "").trim()).map(([k, v]) => (
                <div key={k} className={k.startsWith("Goals") || k === "Experience" ? "sm:col-span-2" : ""}>
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd className="whitespace-pre-line text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          ) : o?.registration ? (
            <details>
              <summary className="cursor-pointer text-sm font-medium text-navy">About them, from when they joined</summary>
              <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                {facts.filter(([, v]) => (v ?? "").trim()).map(([k, v]) => (
                  <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="whitespace-pre-line text-ink">{v}</dd></div>
                ))}
              </dl>
            </details>
          ) : first ? (
            <p className="text-sm text-muted">No About you answers (joined before the app).</p>
          ) : null}
          {(parqYes.length > 0 || health.some(([, v]) => (v ?? "").trim())) && (
            <div className={`mt-3 rounded-xl px-3 py-2 text-sm ${o?.parq_flagged && !o.parq_cleared_at ? "bg-red-50" : "bg-paper"}`}>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">Health</p>
              {parqYes.length > 0 && <ParqAnswers parq={o?.parq} />}
              {health.filter(([, v]) => (v ?? "").trim()).map(([k, v]) => <p key={k} className="whitespace-pre-line text-ink"><span className="text-muted">{k}:</span> {v}</p>)}
              {o?.parq_cleared_at && <p className="text-xs text-muted">Health answers cleared {fmt(o.parq_cleared_at.slice(0, 10))}.</p>}
            </div>
          )}
          {o?.parq && !parqYes.length && <p className="mt-2 text-xs text-muted">Health questionnaire: no to everything.</p>}
        </Card>

        {/* 3. Body composition */}
        {read && <BodyCard id="body" body={read.body} rows={read.rows} coach />}

        {/* 4. Tests */}
        <Card>
          <span id="tests" className="block scroll-mt-24" />
          <SectionTitle>Fitness tests</SectionTitle>
          {(read?.age == null || !read?.sex) && <p className="mb-2 text-xs text-[#9A5419]">Add date of birth and sex to see the norms.</p>}
          <ResultSections rows={testRows} coach empty="No fitness results in this round." />
          {bloods.length > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <ResultSections rows={bloods} coach />
            </div>
          )}
          {main && (
            <details id="add" open={!!searchParams.add} className="mt-4 scroll-mt-24 border-t border-line pt-3">
              <summary className="cursor-pointer text-sm font-medium text-navy">Edit results, enter video verdicts, ask for a redo</summary>
              <div className="mt-3">
                <AssessmentResultsEditor clientId={client.id} assessments={round!.parts} videos={videos} redos={redos} title="Results" openFirst allowNew={false} addTest={searchParams.add} />
              </div>
            </details>
          )}
        </Card>

        {/* 5. Nutrition */}
        <AssessmentNutrition
          id="nutrition"
          clientId={client.id}
          base={{
            sex: read?.sex ?? null, age: read?.age ?? null, heightCm: read?.body.heightCm ?? null, weightKg: read?.body.weightKg ?? null,
            leanKg: read?.body.leanKg ?? null, bodyFat: read?.body.bodyFat ?? null, targetKg, trainingDays: days, activeJob: soundsActive(reg.work),
            endurance: soundsEndurance([reg.exercise, reg.training_years, reg.experience, reg.goals].filter(Boolean).join(". ")),
          }}
          phase={client.nutrition_phase}
          intake={intake}
          current={tgt ? {
            since: fmt(tgt.effective_from as string),
            calories: tgt.calories_min != null ? { min: tgt.calories_min, max: tgt.calories_max ?? tgt.calories_min } : null,
            protein: tgt.protein_g != null ? { min: tgt.protein_g, max: tgt.protein_max ?? tgt.protein_g } : null,
            carbs: null, fat: null, fiber: null,
          } : null}
        />
        {first && food.length > 0 && (
          <details className="-mt-2 rounded-2xl border border-line bg-white p-4">
            <summary className="cursor-pointer text-sm font-medium text-navy">Food log, day by day ({food.length} days)</summary>
            <div className="mt-3 flex flex-col gap-3 text-sm">
              {food.map((d) => (
                <div key={d.date}>
                  <p className="font-semibold text-ink">
                    {fmt(d.date)}{d.calories ? ` · ${d.calories} kcal` : ""}{d.protein ? ` · P ${d.protein}` : ""}{d.carbs ? ` · C ${d.carbs}` : ""}{d.fat ? ` · F ${d.fat}` : ""}{d.fiber ? ` · Fibre ${d.fiber}` : ""}
                  </p>
                  {d.notes && <p className="whitespace-pre-line text-ink/85">{d.notes}</p>}
                  {d.meals && (["breakfast", "lunch", "dinner", "snacks"] as const).map((m) => (d.meals?.[m] ? <p key={m} className="text-ink/85"><span className="text-muted">{m}:</span> {d.meals[m]}</p> : null))}
                </div>
              ))}
            </div>
          </details>
        )}
        {first && o?.workout_logs && (
          <details className="-mt-2 rounded-2xl border border-line bg-white p-4">
            <summary className="cursor-pointer text-sm font-medium text-navy">Recent workouts they sent</summary>
            <div className="mt-3 text-sm">
              {o.workout_logs.none && <p className="text-ink">Hasn&apos;t been training recently.</p>}
              {o.workout_logs.notes && <p className="mb-2 whitespace-pre-line text-ink">{o.workout_logs.notes}</p>}
              {o.workout_logs.sessions.map((s, i) => (
                <div key={i} className="mb-2">
                  <p className="font-semibold text-ink">{[s.date, s.title].filter(Boolean).join(" · ") || `Session ${i + 1}`}</p>
                  {s.exercises.map((e, j) => <p key={j} className="text-ink/85">{e.name}: {e.sets}</p>)}
                </div>
              ))}
            </div>
          </details>
        )}

        {/* 6. Set up */}
        <AssessmentSetup
          id="plan"
          clientId={client.id}
          initial={{ level: client.training_status, phase: client.phase, nutritionPhase: client.nutrition_phase, mainGoal: client.main_goal, targetWeight: client.target_weight, daysPerWeek: program?.days_per_week ?? null }}
          unit={client.weight_unit ?? "kg"}
          daysHint={reg.days ?? null}
          programHref={`${base}?tab=program`}
          goalsHref={`${base}?tab=profile&view=overview`}
          openGoals={(goals ?? []).filter((g) => !g.closed_on).length}
          weekOne={week1 ? `Week 1 (${week1.status === "live" ? "live" : "draft"})` : null}
        />

        {/* 7. Share */}
        {main && (
          <AssessmentShare
            id="share"
            assessmentId={main.id}
            clientId={client.id}
            number={round!.number}
            note={main.client_note ?? null}
            sharedAt={main.shared_at ?? null}
            clientHref={`/view-as/${client.id}?to=/progress/assessment/${main.number}`}
          />
        )}
      </div>
    </>
  );
}
