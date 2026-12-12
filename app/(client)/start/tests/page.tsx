import Link from "next/link";
import { redirect } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getOnboarding } from "@/lib/onboarding";
import { todayIn } from "@/lib/program";
import { testsFor } from "@/lib/tests-catalog";
import { Card, PageHeader } from "@/components/ui";
import TestsForm from "@/components/onboarding/tests-form";

export const dynamic = "force-dynamic";

export default async function TestsPage() {
  const { client } = await requireClient();
  if (client.status !== "pre_assessment" && client.status !== "in_assessment") redirect("/start");
  const admin = createAdminClient()!;
  const [o, { data: c }] = await Promise.all([getOnboarding(admin, client.id), admin.from("clients").select("training_status").eq("id", client.id).single()]);
  const locked = !o.parq_at || (o.parq_flagged && !o.parq_cleared_at);
  const level = (c?.training_status as string) || "Beginner";
  const tests = testsFor(level);
  // What's already saved in Assessment #1, so the form opens filled in for updating
  const { data: a } = await admin.from("assessments").select("id").eq("client_id", client.id).eq("number", 1).maybeSingle();
  const { data: rs } = a
    ? await admin.from("assessment_results").select("test_name, value, notes").eq("assessment_id", a.id).in("test_name", tests.map((t) => t.name))
    : { data: [] };
  const saved = Object.fromEntries((rs ?? []).map((r) => [r.test_name as string, { value: (r.value as string) ?? "", notes: (r.notes as string) ?? "" }]));
  return (
    <>
      <Link href="/start" className="text-sm font-medium text-navy">← Getting started</Link>
      <PageHeader eyebrow="Assessment" title="Fitness tests" />
      {locked ? (
        <Card className="text-sm text-muted">These open once your health questionnaire is done{o.parq_flagged ? " and Chirag has reviewed it" : ""}.</Card>
      ) : (
        <TestsForm clientId={client.id} tests={tests} today={todayIn(client.timezone)} level={level} saved={saved} updating={client.status === "in_assessment"} />
      )}
    </>
  );
}
