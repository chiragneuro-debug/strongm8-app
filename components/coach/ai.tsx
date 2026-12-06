"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

// Shared bits for the AI assistant's drafts on the coach side.

export type AiDraft<T = unknown> = {
  id: string;
  status: "running" | "proposed" | "approved" | "rejected" | "failed";
  payload: T;
  error: string | null;
  created_at: string;
};

/** A draft still 'running' after 6 minutes died with the request: treat it as failed. */
export function isStuck(d: AiDraft) {
  return d.status === "running" && Date.now() - Date.parse(d.created_at) > 6 * 60000;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Asks Claude for a draft, shows a timer while it works, then refreshes the page. */
export function AiButton({
  body,
  label,
  disabled,
  disabledReason,
  variant = "primary",
}: {
  body: Record<string, string>;
  label: string;
  disabled?: boolean;
  disabledReason?: string;
  variant?: "primary" | "link";
}) {
  const router = useRouter();
  const [started, setStarted] = useState<number | null>(null);
  const [secs, setSecs] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (started == null) return;
    const t = setInterval(() => setSecs(Math.round((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(t);
  }, [started]);

  async function go() {
    setError(null);
    setStarted(Date.now());
    setSecs(0);
    try {
      const res = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? `Something went wrong (${res.status}).`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      router.refresh();
    } finally {
      setStarted(null);
    }
  }

  if (started != null)
    return (
      <p className="flex items-center gap-2 text-sm text-muted" role="status">
        <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-navy border-t-transparent" />
        Claude is working… {mmss(secs)} <span className="text-xs">(usually 1–3 minutes; you can leave this page)</span>
      </p>
    );
  return (
    <div className="flex flex-col items-start gap-1">
      <button
        onClick={go}
        disabled={disabled}
        title={disabled ? disabledReason : undefined}
        className={
          variant === "primary"
            ? "rounded-lg bg-navy px-3 py-2 text-sm font-medium text-white disabled:opacity-40"
            : "text-sm font-medium text-navy disabled:opacity-40"
        }
      >
        {label}
      </button>
      {disabled && disabledReason && <p className="text-xs text-muted">{disabledReason}</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

const VERDICT_TONE: Record<string, string> = {
  Progress: "bg-done-tint text-done",
  Hold: "bg-paper text-muted ring-1 ring-line",
  Deload: "bg-amber-tint text-[#9A5419]",
  Reduce: "bg-amber-tint text-[#9A5419]",
  Changed: "bg-navy-tint text-navy",
  Change: "bg-navy-tint text-navy",
};

/** One AI suggestion under a plan item: verdict, reason, the proposed values, Apply / Dismiss. */
export function AiSuggestion({
  verdict,
  reasoning,
  changes,
  applied,
  onApply,
  onDismiss,
}: {
  verdict: string;
  reasoning: string;
  changes: string[];
  applied: boolean;
  onApply?: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="rounded-md border border-navy/15 bg-navy-tint/40 px-2.5 py-1.5 text-xs text-ink">
      <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
        <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${VERDICT_TONE[verdict] ?? "bg-paper"}`}>AI · {verdict}</span>
        <span className="min-w-0 flex-1">{reasoning}</span>
        <span className="ml-auto flex shrink-0 gap-3">
          {changes.length > 0 && onApply && (
            <button onClick={onApply} disabled={applied} className="font-semibold text-navy disabled:text-done">
              {applied ? "Applied ✓" : "Apply"}
            </button>
          )}
          <button onClick={onDismiss} className="text-muted">Dismiss</button>
        </span>
      </div>
      {changes.length > 0 && <p className="mt-1 text-muted">Proposes: {changes.join(" · ")}</p>}
    </div>
  );
}

export function Bullets({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <ul className="flex list-disc flex-col gap-1 pl-4 text-sm text-ink">
      {items.map((x, i) => <li key={i}>{x}</li>)}
    </ul>
  );
}

export function when(iso: string) {
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}
