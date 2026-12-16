// The client's assessment results, once Chirag shares them (migration 0058):
// his note, the plan, nutrition targets, body composition and every test with
// its rating in plain words. Blood results show values only (a label like
// "diabetes range" needs a conversation, not a badge). Coach sources and
// video-verdict notes stay with him.

import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { isOnboarding } from "@/lib/status";
import { createClient } from "@/lib/supabase/server";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { readRound } from "@/lib/assessment-read";
import { BodyCard, ResultSections } from "@/components/assessment/read-view";
import type { AssessmentRow } from "@/lib/progress-data";

export const dynamic = "force-dynamic";

const RESULT_COLS = "id, section, test_name, value, value_numeric, unit, tested_on, notes, order_index";
const fmt = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const rng = (a: number | null, b: number | null, u: string) => (a == null && b == null ? null : a != null && b != null && a !== b ? `${a}–${b} ${u}` : `${a ?? b} ${u}`);

export default async function SharedAssessmentPage({ params }: { params: { n: string } }) {
  const viewer = await requireClient();
  const sb = createClient();
  const id = viewer.client.id;
  const [{ data: c }, aq, { data: prog }, { data: t }] = await Promise.all([
    sb.from("clients").select("date_of_birth, sex, phase, nutrition_phase, training_status, main_goal, target_weight, weight_unit").eq("id", id).single(),
    sb.from("assessments").select(`id, number, data_entry_date, is_full_fitness, submitted_by, client_note, shared_at, assessment_results ( ${RESULT_COLS} )`).eq("client_id", id).order("number"),
    sb.from("programs").select("days_per_week").eq("client_id", id).eq("is_active", true).maybeSingle(),
    sb.from("nutrition_targets").select("goal, calories_min, calories_max, protein_g, protein_max, carbs_g, carbs_max, fat_min, fat_max, fiber_g, fiber_max").eq("client_id", id).order("effective_from", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!c || aq.error) notFound();
  const all = (aq.data ?? []) as (AssessmentRow & { client_note: string | null; shared_at: string | null })[];
  const read = readRound(all, Number(params.n), c);
  if (!read || read.round.number !== Number(params.n)) notFound();
  const main = read.round.main as AssessmentRow & { client_note: string | null; shared_at: string | null };
  const preview = !main.shared_at;
  if (preview && !viewer.viewingAs) notFound();

  const plan: [string, string | null][] = [
    ["Goal", c.main_goal],
    ["Training", [c.phase, c.training_status, prog?.days_per_week ? `${prog.days_per_week} days a week` : null].filter(Boolean).join(" · ") || null],
    ["Nutrition", c.nutrition_phase],
    ["Target weight", c.target_weight ? `${c.target_weight} ${c.weight_unit ?? "kg"}` : null],
  ];
  const targets: [string, string | null][] = t
    ? [
        ["Calories", rng(t.calories_min, t.calories_max, "kcal")],
        ["Protein", rng(t.protein_g, t.protein_max, "g")],
        ["Carbs", rng(t.carbs_g, t.carbs_max, "g")],
        ["Fat", rng(t.fat_min, t.fat_max, "g")],
        ["Fibre", rng(t.fiber_g, t.fiber_max, "g")],
      ]
    : [];
  const first = read.isFirst;

  return (
    <>
      <Link href={isOnboarding(viewer.client.status) ? "/start" : "/progress/profile"} className="text-sm font-medium text-navy">← Back</Link>
      <PageHeader eyebrow={main.data_entry_date ? fmt(main.data_entry_date + "T12:00:00Z") : undefined} title={first ? "Your starting point" : "Your retest results"} />
      {preview && <p className="mb-3 rounded-xl bg-amber-tint px-4 py-2 text-sm text-ink">Preview: not shared with the client yet.</p>}
      <div className="flex flex-col gap-4">
        {main.client_note && (
          <Card>
            <SectionTitle>From Chirag</SectionTitle>
            <p className="whitespace-pre-line text-sm text-ink">{main.client_note}</p>
          </Card>
        )}
        <Card>
          <SectionTitle>Your plan</SectionTitle>
          <dl className="grid gap-2 text-sm">
            {plan.filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="text-right font-medium text-ink">{v}</dd></div>
            ))}
          </dl>
          {targets.some(([, v]) => v) && (
            <>
              <p className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wider text-muted">Daily nutrition targets</p>
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {targets.filter(([, v]) => v).map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-paper px-3 py-2"><dt className="text-xs text-muted">{k}</dt><dd className="text-sm font-semibold text-ink">{v}</dd></div>
                ))}
              </dl>
            </>
          )}
        </Card>
        <BodyCard body={read.body} rows={read.rows} coach={false} />
        <Card>
          <SectionTitle>Fitness tests</SectionTitle>
          <p className="mb-2 text-xs text-muted">Rated against standard norms for your age and sex{first ? "" : ", with your last result beside each"}.</p>
          <ResultSections rows={read.rows.filter((r) => r.section !== "Body composition" && r.section !== "Bloods").map((r) => ({ ...r, notes: null }))} coach={false} empty="No fitness tests in this round." />
        </Card>
        {read.rows.some((r) => r.section === "Bloods") && (
          <Card>
            <SectionTitle>Blood tests</SectionTitle>
            <ResultSections rows={read.rows.filter((r) => r.section === "Bloods").map((r) => ({ ...r, rating: null, notes: null }))} coach={false} />
          </Card>
        )}
      </div>
    </>
  );
}
