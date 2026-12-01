import Link from "next/link";
import { redirect } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getOnboarding } from "@/lib/onboarding";
import { PageHeader } from "@/components/ui";
import ParqForm from "@/components/onboarding/parq-form";
import type { ParqAnswers } from "@/app/actions/assessments";

export const dynamic = "force-dynamic";

export default async function HealthPage() {
  const { client } = await requireClient();
  if (client.status !== "pre_assessment") redirect("/start");
  const o = await getOnboarding(createAdminClient()!, client.id);
  return (
    <>
      <Link href="/start" className="text-sm font-medium text-navy">← Getting started</Link>
      <PageHeader eyebrow="Assessment" title="Health questionnaire" />
      <ParqForm initial={(o.parq as ParqAnswers | null) ?? null} />
    </>
  );
}
