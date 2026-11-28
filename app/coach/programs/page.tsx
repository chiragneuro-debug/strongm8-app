import { ComingSoon, PageHeader } from "@/components/ui";

export default function ProgramsPage() {
  return (
    <>
      <PageHeader title="Programs" />
      <ComingSoon title="Program builder" phase="Phase 2">
        Start a block from your beginner / intermediate / advanced templates, fill
        slots from the exercise library, duplicate last week with progressions
        highlighted green, and approve to make it live.
      </ComingSoon>
    </>
  );
}
