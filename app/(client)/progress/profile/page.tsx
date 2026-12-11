import { requireClient } from "@/lib/auth";
import { loadProgress, retestDue } from "@/lib/progress-data";
import { clockDay } from "@/lib/phase-clock";
import { PageHeader } from "@/components/ui";
import ProfileView from "@/components/progress/profile";
import ProgressTabs from "@/components/progress/progress-tabs";
import RetestBanner from "@/components/progress/retest-banner";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const { client } = await requireClient();
  const p = await loadProgress(client.id);
  return (
    <>
      <PageHeader title={client.name} eyebrow="Your profile" />
      <ProgressTabs active="profile" />
      <RetestBanner retest={retestDue(p.assessments, p.data.weeks, client.timezone)} today={clockDay(client.timezone)} />
      <ProfileView client={p.client} data={p.data} assessments={p.assessments} goals={p.goals} blockTargets={p.blockTargets.filter((t) => t.status)} phaseNotes={p.phaseNotes} pins={p.pins} />
    </>
  );
}
