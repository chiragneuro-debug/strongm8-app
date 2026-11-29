import Link from "next/link";
import { requireClient } from "@/lib/auth";
import { loadProgress } from "@/lib/progress-data";
import { todayIn } from "@/lib/program";
import { Card, PageHeader } from "@/components/ui";
import RetestForm from "./retest-form";

export const dynamic = "force-dynamic";

export default async function RetestPage() {
  const { client } = await requireClient();
  const { assessments } = await loadProgress(client.id);
  const base = assessments[0];
  // Every test the client has done before, in the baseline's order
  const seen = new Set<string>();
  const tests = assessments
    .flatMap((a) => [...a.assessment_results].sort((x, y) => x.order_index - y.order_index))
    .filter((r) => {
      const k = `${r.section}|${r.test_name}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((r) => {
      const lastA = [...assessments].reverse().find((a) => a.assessment_results.some((x) => x.test_name === r.test_name && (x.value ?? "").trim()));
      const last = lastA?.assessment_results.find((x) => x.test_name === r.test_name && (x.value ?? "").trim());
      return { section: r.section, test_name: r.test_name, unit: r.unit, last: last?.value ?? null, lastDate: last?.tested_on ?? lastA?.data_entry_date ?? null };
    });

  return (
    <>
      <Link href="/progress/profile" className="text-sm font-medium text-navy">
        ← Profile
      </Link>
      <PageHeader title="Enter retest results" />
      {base ? (
        <RetestForm tests={tests} today={todayIn(client.timezone)} />
      ) : (
        <Card className="text-sm text-muted">Your first assessment isn&apos;t in the app yet. Chirag will add it.</Card>
      )}
    </>
  );
}
