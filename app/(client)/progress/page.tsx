import { ComingSoon, PageHeader } from "@/components/ui";

export default function ProgressPage() {
  return (
    <>
      <PageHeader title="Progress" />
      <ComingSoon title="Your week-to-week progress" phase="Phase 6">
        Weight, consistency, how you felt, training volume and cardio, compared
        with last week, plus your profile and test results.
      </ComingSoon>
    </>
  );
}
