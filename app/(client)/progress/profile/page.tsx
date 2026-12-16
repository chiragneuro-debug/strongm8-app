import Link from "next/link";
import { requireClient } from "@/lib/auth";
import { LATER_LABS_STATUSES } from "@/lib/onboarding";
import { loadProgress, retestDue } from "@/lib/progress-data";
import { clockDay } from "@/lib/phase-clock";
import { PageHeader } from "@/components/ui";
import ProfileView from "@/components/progress/profile";
import ProgressTabs from "@/components/progress/progress-tabs";
import RetestBanner from "@/components/progress/retest-banner";
import SharedAssessmentLinks from "@/components/assessment/shared-links";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const { client } = await requireClient();
  const p = await loadProgress(client.id);
  return (
    <>
      <PageHeader title={client.name} eyebrow="Your profile" />
      <ProgressTabs active="profile" />
      <RetestBanner retest={retestDue(p.assessments, p.data.weeks, client.timezone)} today={clockDay(client.timezone)} />
      <SharedAssessmentLinks clientId={client.id} className="mb-4" />
      <ProfileView client={p.client} data={p.data} assessments={p.assessments} goals={p.goals} blockTargets={p.blockTargets.filter((t) => t.status)} phaseNotes={p.phaseNotes} pins={p.pins} />
      {LATER_LABS_STATUSES.includes(client.status) && (
        <Link href="/progress/labs" className="mt-4 block rounded-2xl border border-line bg-white px-4 py-3">
          <p className="text-sm font-semibold text-ink">Had a blood test or DEXA scan?</p>
          <p className="text-sm text-muted">Upload the report any time: the app reads the values and I get a message.</p>
          <p className="mt-1 text-sm font-medium text-navy">Add a report →</p>
        </Link>
      )}
    </>
  );
}
