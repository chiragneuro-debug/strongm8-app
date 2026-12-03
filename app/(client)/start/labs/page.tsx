import Link from "next/link";
import { redirect } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { ASSESSMENTS_OPEN } from "@/lib/onboarding";
import { PageHeader } from "@/components/ui";
import LabsForm from "@/components/onboarding/labs-form";

export const dynamic = "force-dynamic";
export const maxDuration = 120; // reading a report takes a few seconds

export default async function LabsPage() {
  const { client } = await requireClient();
  if (!ASSESSMENTS_OPEN.includes(client.status)) redirect("/start");
  return (
    <>
      <Link href="/start" className="text-sm font-medium text-navy">← Getting started</Link>
      <PageHeader eyebrow="Assessment" title="Blood tests and body scan" />
      <LabsForm clientId={client.id} />
    </>
  );
}
