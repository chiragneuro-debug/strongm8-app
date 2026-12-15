import Link from "next/link";
import { redirect } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { getOnboarding, labsOpen, LATER_LABS_STATUSES } from "@/lib/onboarding";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/ui";
import LabsForm from "@/components/onboarding/labs-form";

export const dynamic = "force-dynamic";
export const maxDuration = 120; // reading a report takes a few seconds

/** A new blood test or DEXA report, any time after onboarding. */
export default async function LaterLabsPage() {
  const { client } = await requireClient();
  const admin = createAdminClient();
  const o = admin ? await getOnboarding(admin, client.id) : null;
  // Still owe the onboarding reports: those go into Assessment #1 and clear the Week 4 reminder
  if (o && labsOpen(client.status, o)) redirect("/start/labs");
  if (!LATER_LABS_STATUSES.includes(client.status)) redirect("/progress/profile");
  return (
    <>
      <Link href="/progress/profile" className="text-sm font-medium text-navy">← Profile</Link>
      <PageHeader eyebrow="New report" title="Blood test or DEXA scan" />
      <LabsForm clientId={client.id} later />
    </>
  );
}
