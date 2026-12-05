import Link from "next/link";
import { redirect } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { getOnboarding, isV2, labsOpen } from "@/lib/onboarding";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/ui";
import LabsForm from "@/components/onboarding/labs-form";

export const dynamic = "force-dynamic";
export const maxDuration = 120; // reading a report takes a few seconds

export default async function LabsPage() {
  const { client } = await requireClient();
  const admin = createAdminClient();
  const o = admin ? await getOnboarding(admin, client.id) : null;
  if (!o || !labsOpen(client.status, o)) redirect("/start");
  const back = client.status === "active" ? { href: "/today", label: "Today" } : { href: "/start", label: "Getting started" };
  return (
    <>
      <Link href={back.href} className="text-sm font-medium text-navy">← {back.label}</Link>
      <PageHeader eyebrow="Assessment" title="Blood tests and body scan" />
      <LabsForm clientId={client.id} canSkip={!isV2(o)} />
    </>
  );
}
