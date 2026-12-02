"use client";

import { useEffect, useState, type ReactNode } from "react";

/**
 * "New this week": open the first time the client sees this week's plan on
 * this device, then folded to one line they can tap open again.
 */
export function NewThisWeek({ weekId, children }: { weekId: string; children: ReactNode }) {
  const key = `strongm8:note-seen:${weekId}`;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      if (!localStorage.getItem(key)) {
        setOpen(true);
        localStorage.setItem(key, "1");
      }
    } catch {
      setOpen(true);
    }
  }, [key]);
  return (
    <div className="rounded-r-xl border-l-4 border-amber bg-amber-tint px-4 py-3">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between gap-2 text-left" aria-expanded={open}>
        <span className="text-xs font-bold uppercase tracking-wider text-[#9A5419]">New this week</span>
        <span className="text-sm font-medium text-[#9A5419]">{open ? "Hide" : "Show"}</span>
      </button>
      {open && <div className="mt-1 text-sm text-ink">{children}</div>}
    </div>
  );
}

export type Tab = { label: string; state?: "done" | "partial" | null };

const FILL = { res: "bg-navy text-white", cardio: "bg-[#2F8F83] text-white" } as const;

/**
 * One card with a numbered square per item (session or cardio), in the same
 * colour as the schedule grid. Nothing is open until one is tapped; tapping
 * the open one again folds it.
 */
export function TabbedCard({ title, tone, tabs, panels }: { title: string; tone: keyof typeof FILL; tabs: Tab[]; panels: ReactNode[] }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section className="rounded-2xl border border-line bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">{title}</h2>
        {open == null && <span className="text-xs text-muted">Tap a number to open</span>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2.5" role="tablist">
        {tabs.map((t, i) => {
          const on = open === i;
          return (
            <button
              key={i}
              role="tab"
              aria-selected={on}
              aria-label={`${title} ${t.label}${t.state === "done" ? ", done" : t.state === "partial" ? ", partly logged" : ""}`}
              onClick={() => setOpen(on ? null : i)}
              className={`relative flex h-10 w-12 items-center justify-center rounded-lg text-base font-bold ${FILL[tone]} ${
                on ? "ring-2 ring-ink ring-offset-2" : open != null ? "opacity-50" : ""
              }`}
            >
              {t.label}
              {t.state === "done" && (
                <span className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-done text-[10px] text-white">✓</span>
              )}
              {t.state === "partial" && <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-white bg-amber" />}
            </button>
          );
        })}
      </div>
      {open != null && <div className="mt-4 border-t border-line pt-3">{panels[open]}</div>}
    </section>
  );
}
