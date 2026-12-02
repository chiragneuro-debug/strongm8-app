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

export type Tab = { label: string; sub?: string; state?: "done" | "partial" | null };

/**
 * One card, a tab per item (session or cardio). Nothing is open until a tab
 * is tapped; tapping the open tab again folds it.
 */
export function TabbedCard({ title, tabs, panels, initial = null }: { title: string; tabs: Tab[]; panels: ReactNode[]; initial?: number | null }) {
  const [open, setOpen] = useState<number | null>(initial);
  return (
    <section className="rounded-2xl border border-line bg-white p-4">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">{title}</h2>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist">
        {tabs.map((t, i) => {
          const on = open === i;
          return (
            <button
              key={i}
              role="tab"
              aria-selected={on}
              onClick={() => setOpen(on ? null : i)}
              className={`flex shrink-0 flex-col items-start rounded-xl border px-3 py-1.5 text-left ${
                on ? "border-navy bg-navy text-white" : t.state === "done" ? "border-line bg-done-tint text-ink" : t.state === "partial" ? "border-amber/60 bg-white text-ink" : "border-line bg-white text-ink"
              }`}
            >
              <span className="text-sm font-semibold">
                {t.state === "done" && <span className={on ? "mr-1" : "mr-1 text-done"}>✓</span>}
                {t.label}
              </span>
              {t.sub && <span className={`text-[11px] ${on ? "text-white/80" : t.state === "partial" ? "text-[#9A5419]" : "text-muted"}`}>{t.sub}</span>}
            </button>
          );
        })}
      </div>
      {open == null ? (
        <p className="mt-2 text-xs text-muted">Tap one to see it in full.</p>
      ) : (
        <div className="mt-3 border-t border-line pt-3">{panels[open]}</div>
      )}
    </section>
  );
}
