import OnboardingGuide from "@/components/onboarding-guide";
import { PageHeader } from "@/components/ui";

// Coach-only preview of "How training with me works" (the coach layout restricts this route).
export default function GuidePreview() {
  return (
    <div className="mx-auto max-w-md">
      <PageHeader eyebrow="Preview: what approved clients read before paying" title="How training with me works" />
      <p className="mb-3 text-sm text-muted">Highlighted items marked [Chirag: confirm] need your wording. Send me changes and I&apos;ll update it.</p>
      <OnboardingGuide open />
    </div>
  );
}
