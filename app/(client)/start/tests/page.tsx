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
  if (client.status !== "pre_assessment") redirect("/start");
  const admin = createAdminClient()!;
  const [o, { data: c }] = await Promise.all([getOnboarding(admin, client.id), admin.from("clients").select("training_status").eq("id", client.id).single()]);
  const locked = !o.parq_at || (o.parq_flagged && !o.parq_cleared_at);
  const level = (c?.training_status as string) || "Beginner";
  return (
    <>
      <Link href="/start" className="text-sm font-medium text-navy">← Getting started</Link>
      <PageHeader eyebrow="Assessment" title="Fitness tests" />
      {locked ? (
        <Card className="text-sm text-muted">These open once your health questionnaire is done{o.parq_flagged ? " and Chirag has reviewed it" : ""}.</Card>
      ) : (
        <TestsForm clientId={client.id} tests={testsFor(level)} today={todayIn(client.timezone)} level={level} />
      )}
    </>
  );
}
