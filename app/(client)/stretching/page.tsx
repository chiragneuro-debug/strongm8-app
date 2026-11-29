import { requireClient } from "@/lib/auth";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { STRETCHES, STRETCH_PRECAUTIONS, STRETCH_RULES } from "@/lib/stretching";

export default async function StretchingPage() {
  await requireClient();
  return (
    <>
      <PageHeader eyebrow="Guide" title="Static stretching" />
      <div className="flex flex-col gap-4">
        <Card>
          <SectionTitle>How to stretch</SectionTitle>
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm text-ink/90">
            {STRETCH_RULES.map((r) => <li key={r}>{r}</li>)}
          </ol>
        </Card>
        <Card>
          <SectionTitle>Take care</SectionTitle>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink/90">
            {STRETCH_PRECAUTIONS.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </Card>
        <p className="px-1 text-sm text-muted">Pick the stretches for the muscles you trained today. Tap one to see how.</p>
        {STRETCHES.map((a) => (
          <Card key={a.area}>
            <SectionTitle>{a.area}</SectionTitle>
            <div className="flex flex-col divide-y divide-line">
              {a.stretches.map((s) => (
                <details key={s.name} className="group py-2 first:pt-0 last:pb-0">
                  <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-ink">
                    {s.name}
                    <span className="text-muted transition group-open:rotate-90">›</span>
                  </summary>
                  <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5 text-sm text-ink/90">
                    {s.steps.map((t) => <li key={t}>{t}</li>)}
                  </ol>
                </details>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
