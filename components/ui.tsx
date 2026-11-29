import type { ReactNode } from "react";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-line bg-white p-4 ${className}`}>{children}</section>;
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-2">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">{children}</h2>
      {aside}
    </div>
  );
}

export function Pill({ children, tone = "navy" }: { children: ReactNode; tone?: "navy" | "amber" | "muted" }) {
  const tones = {
    navy: "bg-navy-tint text-navy",
    amber: "bg-amber-tint text-[#9A5419]",
    muted: "bg-paper text-muted",
  };
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function Callout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-r-xl border-l-4 border-amber bg-amber-tint px-4 py-3">
      <p className="text-xs font-bold uppercase tracking-wider text-[#9A5419]">{title}</p>
      <div className="mt-1 text-sm text-ink">{children}</div>
    </div>
  );
}

// Placeholder for screens that arrive in a later build phase.
export function ComingSoon({ title, phase, children }: { title: string; phase: string; children: ReactNode }) {
  return (
    <Card className="text-center">
      <p className="font-semibold text-ink">{title}</p>
      <div className="mt-2 text-sm text-muted">{children}</div>
      <p className="mt-4 text-xs font-medium uppercase tracking-wider text-navy-light">Coming in {phase}</p>
    </Card>
  );
}

export function PageHeader({ eyebrow, title, aside }: { eyebrow?: string; title: string; aside?: ReactNode }) {
  return (
    <header className="mb-5 flex items-start justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <p className="break-words text-sm text-muted">{eyebrow}</p>}
        <h1 className="text-2xl font-bold tracking-tight text-ink">{title}</h1>
      </div>
      {aside && <div className="shrink-0">{aside}</div>}
    </header>
  );
}
