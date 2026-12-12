import Link from "next/link";
import { redirect } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { ASSESSMENTS_EDITABLE } from "@/lib/onboarding";
import { todayIn } from "@/lib/program";
import { PageHeader } from "@/components/ui";
import FoodForm from "@/components/onboarding/food-form";

export const dynamic = "force-dynamic";

export default async function FoodPage() {
  const { client } = await requireClient();
  if (!ASSESSMENTS_EDITABLE.includes(client.status)) redirect("/start");
  return (
    <>
      <Link href="/start" className="text-sm font-medium text-navy">← Getting started</Link>
      <PageHeader eyebrow="Assessment" title="3-day food log" />
      <FoodForm today={todayIn(client.timezone)} clientId={client.id} />
    </>
  );
}
