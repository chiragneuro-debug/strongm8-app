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
                <details key={s.name} className="group py-2.5 first:pt-0 last:pb-0">
                  <summary className="flex cursor-pointer list-none items-center gap-3 font-medium text-ink">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.images[0]} alt="" loading="lazy" className="h-12 w-16 shrink-0 rounded-lg bg-paper object-cover" />
                    <span className="flex-1">{s.name}</span>
                    <span className="text-muted transition group-open:rotate-90">›</span>
                  </summary>
                  <div className={`mt-3 grid gap-2 ${s.images.length > 1 ? "grid-cols-2" : ""}`}>
                    {s.images.map((src, i) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={src} src={src} alt={`${s.name}${s.images.length > 1 ? ` (${i + 1})` : ""}`} loading="lazy" className="w-full rounded-xl bg-paper object-contain" />
                    ))}
                  </div>
                  <ol className="mt-3 flex list-decimal flex-col gap-1 pl-5 text-sm text-ink/90">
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
