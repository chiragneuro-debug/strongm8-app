"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBlockFromTemplate, duplicateWeekWithProgression } from "@/lib/program-actions";
import { Card, SectionTitle } from "@/components/ui";

type Template = { id: string; name: string; level: string; phase: string; days_per_week: number };

function nextMonday() {
  const d = new Date();
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  return d.toISOString().slice(0, 10);
}

export default function ProgramActions({
  clientId,
  latestWeek,
  templates,
  suggestedLevel,
  suggestedDays,
  unpaidSince,
  plan,
}: {
  clientId: string;
  latestWeek: { id: string; week_number: number; template_week: number | null } | null;
  templates: Template[];
  suggestedLevel: string | null;
  /** Days a week from a new client's About you answers, to pick the template */
  suggestedDays?: number | null;
  /** Paid till 14+ days ago: the automatic cycle is on hold for this client */
  unpaidSince?: string | null;
  /** The saved phase plan for the week this draft is for: its week of the block, or that it ended with the latest week */
  plan?: { phaseType: string; week: number; ended: boolean } | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showBlock, setShowBlock] = useState(!latestWeek);
  // Their level first, then their days a week (closest first)
  const score = (t: Template) => (t.level === suggestedLevel ? 100 : 0) - (suggestedDays ? Math.abs((t.days_per_week ?? 0) - suggestedDays) : 0);
  const sorted = [...templates].sort((a, b) => score(b) - score(a));
  const [templateId, setTemplateId] = useState(sorted[0]?.id ?? "");
  const [start, setStart] = useState(latestWeek ? "" : nextMonday());

  async function go(kind: string, fn: () => Promise<string>) {
    setBusy(kind);
    setError(null);
    try {
      const id = await fn();
      router.push(`/coach/clients/${clientId}/weeks/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  }

  return (
    <Card>
      <SectionTitle>Build the next week</SectionTitle>
      <div className="flex flex-col gap-3">
        {latestWeek && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-paper p-3">
            <div className="min-w-0 flex-1 basis-60 text-sm">
              <p className="font-semibold text-ink">
                {plan && !plan.ended ? `Build Week ${latestWeek.week_number + 1} from the phase plan` : `Duplicate Week ${latestWeek.week_number} as Week ${latestWeek.week_number + 1}`}
              </p>
              <p className="text-muted">
                {plan?.ended
                  ? `The phase plan ended with Week ${latestWeek.week_number}, so this is a copy that waits for the next one. Save the next-phase plan in the phase review and the draft is rebuilt from it.`
                  : plan && plan.week === 1
                    ? `Week 1 of ${plan.phaseType} in the plan: its sessions, exercises, sets, reps, rest and loads. Notes say where last week's logs don't fit.`
                    : plan
                      ? `Keeps Week ${latestWeek.week_number}'s sessions and exercises and takes week ${plan.week} of ${plan.phaseType} from the plan: sets, reps, rest and loads. Notes say where last week's logs don't fit.`
                      : latestWeek.template_week && latestWeek.template_week < 4
                  ? `Applies template week ${latestWeek.template_week + 1} of 4 sets/reps/rest, plus the 2-for-2 check and skipped-session reorder.`
                  : latestWeek.template_week === 4
                    ? "The 4-week block is finished, so this copies without template changes. Consider a new block."
                    : "Copies the week; flags 2-for-2 load increases and moves a skipped session first."}
              </p>
            </div>
            <button
              onClick={() =>
                (!unpaidSince || confirm(`Payments haven't gone through since ${unpaidSince}, so the automatic draft is on hold. Build the next week anyway?`)) &&
                go("dup", () => duplicateWeekWithProgression(latestWeek.id))
              }
              disabled={!!busy}
              className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {busy === "dup" ? "Building draft…" : "Build draft"}
            </button>
          </div>
        )}

        {!showBlock ? (
          <button onClick={() => setShowBlock(true)} className="self-start text-sm font-medium text-navy">
            + Start a new 4-week block from a template
          </button>
        ) : (
          <div className="flex flex-col gap-3 rounded-xl bg-paper p-3">
            <p className="text-sm font-semibold text-ink">New 4-week block from a template</p>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex min-w-0 basis-full flex-col gap-1 text-xs font-semibold text-muted sm:flex-1 sm:basis-auto">
                Template
                <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} className="w-full min-w-0 rounded-lg border border-line bg-white px-3 py-2 text-base text-ink sm:text-sm">
                  {sorted.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                Week starts {latestWeek && "(blank = a week after the last one)"}
                <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="rounded-lg border border-line bg-white px-3 py-2 text-base text-ink sm:text-sm" />
              </label>
              <button
                onClick={() => go("block", () => createBlockFromTemplate(clientId, templateId, start || null))}
                disabled={!!busy || !templateId}
                className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {busy === "block" ? "Building…" : "Build Week 1 of block"}
              </button>
            </div>
            <p className="text-xs text-muted">
              Sets, reps and rest come from the template. Exercises carry over from the last week where the pattern matches; empty slots are for you to fill.
              {templates.length === 0 && " No templates found: run supabase/data/library_and_templates.sql first."}
            </p>
          </div>
        )}
        {error && <p className="text-sm text-red-700">{error}</p>}
      </div>
    </Card>
  );
}
