import Link from "next/link";
import { redirect } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { todayIn } from "@/lib/program";
import { PageHeader } from "@/components/ui";
import FoodForm from "@/components/onboarding/food-form";

export const dynamic = "force-dynamic";

export default async function FoodPage() {
  const { client } = await requireClient();
  if (client.status !== "pre_assessment") redirect("/start");
  return (
    <>
      <Link href="/start" className="text-sm font-medium text-navy">← Getting started</Link>
      <PageHeader eyebrow="Assessment" title="4-day food log" />
      <FoodForm today={todayIn(client.timezone)} />
    </>
  );
}
