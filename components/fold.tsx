"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * A card that folds away: a one-line title and summary, tap to open.
 * `desktopOpen` starts it open on wide screens (there's room) and folded on phones.
 */
export default function Fold({
  title,
  summary,
  aside,
  children,
  defaultOpen = false,
  desktopOpen = false,
  flush = false,
  tone,
  className = "",
  closeLabel,
}: {
  title: ReactNode;
  summary?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  desktopOpen?: boolean;
  flush?: boolean;
  tone?: "amber";
  className?: string;
  /** A button at the foot of a long card that folds it away again. */
  closeLabel?: string;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (desktopOpen && ref.current && window.matchMedia("(min-width: 768px)").matches) ref.current.open = true;
  }, [desktopOpen]);
  return (
    <details
      ref={ref}
      open={defaultOpen || undefined}
      className={`group rounded-2xl border ${tone === "amber" ? "border-amber/60" : "border-line"} bg-white ${className}`}
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1">
          <div className="font-bold text-ink">{title}</div>
          {summary && <div className="mt-0.5 text-xs text-muted">{summary}</div>}
        </div>
        {aside}
        <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden>
          <path d="M5 7.5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className={`border-t border-line ${flush ? "" : "px-4 py-3"}`}>{children}</div>
      {closeLabel && (
        <button
          type="button"
          onClick={() => {
            const el = ref.current;
            if (!el) return;
            el.open = false;
            // Keep the folded card in view: its top may have scrolled far above
            if (el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start" });
          }}
          className="flex w-full items-center justify-center gap-1.5 border-t border-line px-4 py-2 text-xs font-semibold text-muted"
        >
          <svg viewBox="0 0 20 20" className="h-4 w-4 rotate-180" aria-hidden>
            <path d="M5 7.5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {closeLabel}
        </button>
      )}
    </details>
  );
}
