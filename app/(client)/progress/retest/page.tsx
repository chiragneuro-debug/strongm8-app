import Link from "next/link";
import { requireClient } from "@/lib/auth";
import { loadProgress, retestDue } from "@/lib/progress-data";
import { isRetired, missingText } from "@/lib/retest";
import { todayIn } from "@/lib/program";
import { Card, PageHeader } from "@/components/ui";
import RetestForm, { type Guide } from "./retest-form";
import { LAB_TESTS, TESTS } from "@/lib/tests-catalog";

const norm = (x: string) => x.trim().toLowerCase();
const LAB_NOTE: Record<string, string> = {
  Bloods: "From your latest blood test report. Book the same tests as last time and copy the number from the report.",
  "Body composition": "From your latest DEXA or body-composition scan report. Copy the number from the report.",
};

/** How to do a test, from the same guide new clients get. */
function guideFor(section: string, name: string): Guide {
  const t = TESTS.find((x) => norm(x.name) === norm(name));
  if (t) return { equipment: t.equipment, people: t.people, how: t.how, camera: !!t.camera, guided: !!t.guided, videoOnly: !!t.videoOnly };
  const lab = LAB_TESTS.find((x) => norm(x.name) === norm(name)) || /visceral/i.test(name);
  if (lab || section === "Bloods") return { how: LAB_NOTE[section] ?? LAB_NOTE["Body composition"] };
  return { how: "Ask Chirag in Chat how to do this one before you test it." };
}

export const dynamic = "force-dynamic";

export default async function RetestPage() {
  const { client } = await requireClient();
  const { assessments, data } = await loadProgress(client.id);
  const round = retestDue(assessments, data.weeks, client.timezone);
  const missing = new Set(round?.missing ?? []);
  const done = new Set(round?.done ?? []);
  const base = assessments[0];
  // Every test the client has done before, in the baseline's order
  const seen = new Set<string>();
  const tests = assessments
    .flatMap((a) => [...a.assessment_results].sort((x, y) => x.order_index - y.order_index))
    .filter((r) => {
      const k = `${r.section}|${r.test_name}`;
      if (seen.has(k) || isRetired(r.test_name)) return false;
      seen.add(k);
      return true;
    })
    .map((r) => {
      const lastA = [...assessments].reverse().find((a) => a.assessment_results.some((x) => x.test_name === r.test_name && (x.value ?? "").trim()));
      const last = lastA?.assessment_results.find((x) => x.test_name === r.test_name && (x.value ?? "").trim());
      return {
        section: r.section, test_name: r.test_name, unit: r.unit, last: last?.value ?? null, lastDate: last?.tested_on ?? lastA?.data_entry_date ?? null, guide: guideFor(r.section, r.test_name),
        needed: missing.has(r.test_name), sent: done.has(r.test_name),
      };
    });

  return (
    <>
      <Link href="/progress/profile" className="text-sm font-medium text-navy">
        ← Profile
      </Link>
      <PageHeader title="Enter retest results" />
      {base ? (
        <RetestForm
          tests={tests}
          today={todayIn(client.timezone)}
          todo={round?.started && round.missing?.length ? missingText(round.missing) : null}
          labs={round?.missing?.filter((m) => m === "Blood tests" || m === "DEXA scan") ?? []}
        />
      ) : (
        <Card className="text-sm text-muted">Your first assessment isn&apos;t in the app yet. Chirag will add it.</Card>
      )}
    </>
  );
}
