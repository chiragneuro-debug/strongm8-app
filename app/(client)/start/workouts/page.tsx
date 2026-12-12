import Link from "next/link";
import { redirect } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { ASSESSMENTS_EDITABLE } from "@/lib/onboarding";
import { PageHeader } from "@/components/ui";
import WorkoutsForm from "@/components/onboarding/workouts-form";

export const dynamic = "force-dynamic";
export const maxDuration = 120; // reading screenshots takes a few seconds

export default async function WorkoutsPage() {
  const { client } = await requireClient();
  if (!ASSESSMENTS_EDITABLE.includes(client.status)) redirect("/start");
  return (
    <>
      <Link href="/start" className="text-sm font-medium text-navy">← Getting started</Link>
      <PageHeader eyebrow="Assessment" title="Your recent workouts" />
      <WorkoutsForm clientId={client.id} />
    </>
  );
}
