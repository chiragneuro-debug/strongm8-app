"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, SectionTitle } from "@/components/ui";
import { AiButton, Bullets, isQueued, isStuck, QUEUED_NOTE, when, type AiDraft } from "@/components/coach/ai";
import { decideDraft } from "@/app/actions/ai";
import { saveBlockTargets } from "@/app/actions/progress";
import type { ProfileReview } from "@/lib/ai/tasks";
import AutoTextarea from "@/components/auto-textarea";
import ReviewChecklist, { type ReviewChallenge, type ReviewGoal } from "@/components/coach/review-checklist";

type Item = { id: string; description: string; status: string };
const VERDICT: Record<string, string> = { met: "Met", partly: "Partly", not_met: "Not met" };

/** The phase review (lib/phase-clock.ts): AI scores the phase's targets and proposes the next ones. */
export default function ProfileReviewCard({
  clientId,
  draft,
  currentBlock,
  nextFromWeek,
  due,
  phaseLine = null,
  goals = [],
  challenges = [],
  newBlock = false,
  checklist: showChecklist = true,
  title = "Phase review",
}: {
  clientId: string;
  draft: AiDraft<ProfileReview> | null;
  currentBlock: { fromWeek: number; items: Item[] } | null;
  nextFromWeek: number;
  /** A phase's last week has closed and the next phase's targets aren't saved yet */
  due: boolean;
  /** Which phase has finished, or where the client is in the current one */
  phaseLine?: string | null;
  /** Live measured goals and open challenges: each must be decided before the next block is saved */
  goals?: ReviewGoal[];
  challenges?: ReviewChallenge[];
  /** The targets editor is offering a new block, so the checklist must be reachable */
  newBlock?: boolean;
  /** False on the phase review page, where goals and challenges are their own steps */
  checklist?: boolean;
  title?: string;
}) {
  const router = useRouter();
  const p = draft?.status === "proposed" ? draft.payload : null;
  const [targets, setTargets] = useState<string[]>(p?.next_targets ?? []);
  const [seen, setSeen] = useState(p ? draft!.id : null);
  const [fromWeek, setFromWeek] = useState(nextFromWeek);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (p && draft!.id !== seen) {
    setSeen(draft!.id);
    setTargets(p.next_targets);
  }

  async function act(fn: () => Promise<void>, done: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg(done);
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const undecided = goals.filter((g) => !g.done).length + challenges.filter((c) => !c.done).length;
  const checklist = showChecklist && (due || p || undecided === 0 || newBlock) && <ReviewChecklist goals={goals} challenges={challenges} />;

  // Match AI verdicts to the current block's targets by wording
  const scored = currentBlock
    ? currentBlock.items.map((it) => {
        const r = p?.block_review.find((b) => b.target.trim().toLowerCase() === it.description.trim().toLowerCase()) ?? p?.block_review[currentBlock.items.indexOf(it)];
        return { it, r };
      })
    : [];

  return (
    <Card>
      <SectionTitle aside={p ? <span className="text-xs text-muted">{when(draft!.created_at)}</span> : due ? <span className="text-xs font-semibold text-[#9A5419]">Due</span> : undefined}>
        {title}
      </SectionTitle>
      {phaseLine && <p className={`mb-2 text-sm ${due ? "text-[#9A5419]" : "text-muted"}`}>{phaseLine}</p>}
      {!p ? (
        <div className="flex flex-col gap-2">
          {checklist}
          {draft?.status === "failed" && <p className="text-sm text-red-700">Last try failed: {draft.error}</p>}
          {draft?.status === "running" && !isStuck(draft) ? (
            <p className="text-sm text-muted">{isQueued(draft) ? `${QUEUED_NOTE} You\u2019ll get a notification.` : "Claude is reviewing the phase. Refresh in a minute."}</p>
          ) : (
            <>
              <p className="text-sm text-muted">The AI scores the current targets against the logs and proposes targets for the next phase. Nothing reaches the client until you save the targets.</p>
              <AiButton body={{ kind: "profile", clientId }} label={due ? "Draft phase review" : "Draft a review now"} />
            </>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3 text-sm">
          {checklist}
          <p className="whitespace-pre-line text-ink">{p.summary}</p>
          {p.flags.length > 0 && (
            <div className="rounded-r-xl border-l-4 border-amber bg-amber-tint px-3 py-2">
              <Bullets items={p.flags} />
            </div>
          )}
          {p.next_phase && (
            <p>
              <b>Next phase: {p.next_phase.choice === "switch" ? `switch to ${p.next_phase.phase}` : `continue ${p.next_phase.phase}`}.</b> {p.next_phase.reason}
              {(p.calls ?? p.maintain ?? []).length > 0 && <span className="block text-xs text-muted">Would maintain or hold: {(p.calls ?? p.maintain ?? []).map((m) => m.exercise).join(", ")}. The table is under step 10.</span>}
            </p>
          )}
          {scored.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Targets from week {currentBlock!.fromWeek}</p>
              <ul className="flex flex-col gap-1.5">
                {scored.map(({ it, r }) => (
                  <li key={it.id}>
                    <b>{r ? VERDICT[r.verdict] : "–"}</b> · {it.description}
                    {r && <span className="block text-xs text-muted">{r.evidence}</span>}
                  </li>
                ))}
              </ul>
              <button
                disabled={busy}
                onClick={() =>
                  act(
                    () => saveBlockTargets(clientId, currentBlock!.fromWeek, scored.map(({ it, r }) => ({ id: it.id, description: it.description, status: r?.verdict ?? it.status }))),
                    "Scores saved."
                  )
                }
                className="mt-1 text-xs font-semibold text-navy"
              >
                Save these scores
              </button>
            </div>
          )}
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Proposed next targets (edit before saving)</p>
            <div className="flex flex-col gap-1.5">
              {targets.map((t, i) => (
                <div key={i} className="flex gap-1.5">
                  <AutoTextarea rows={2} className="w-full rounded-md border border-line px-2 py-1 text-base md:text-sm" value={t} onChange={(e) => setTargets(targets.map((x, j) => (j === i ? e.target.value : x)))} />
                  <button onClick={() => setTargets(targets.filter((_, j) => j !== i))} className="text-muted" aria-label="Remove target">✕</button>
                </div>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="text-xs text-muted">
                From week{" "}
                <input type="number" className="w-16 rounded-md border border-line px-1.5 py-0.5 text-sm" value={fromWeek} onChange={(e) => setFromWeek(Number(e.target.value))} />
              </label>
              <button
                disabled={busy || undecided > 0 || !targets.some((t) => t.trim())}
                onClick={() =>
                  confirm(`Save these as the targets from week ${fromWeek}? ${"The client sees them on their profile."}`) &&
                  act(async () => {
                    await saveBlockTargets(clientId, fromWeek, targets.filter((t) => t.trim()).map((description) => ({ description, status: "active" })));
                    await decideDraft(draft!.id, "approved", { next_targets: targets });
                  }, "Next phase's targets saved.")
                }
                className="rounded-lg bg-navy px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
              >
                Save as next phase&apos;s targets
              </button>
              <button disabled={busy} onClick={() => act(() => decideDraft(draft!.id, "rejected"), "Discarded.")} className="text-sm text-muted">
                Discard
              </button>
            </div>
            {due && fromWeek < nextFromWeek && <p className="mt-1 text-xs text-[#9A5419]">The next phase starts at week {nextFromWeek}. Targets saved from an earlier week won&apos;t finish this review.</p>}
            {undecided > 0 && <p className="mt-1 text-xs text-[#9A5419]">Decide the {undecided} goal{undecided === 1 ? "" : "s"} and challenge{undecided === 1 ? "" : "s"} above first.</p>}
          </div>
          {msg && <p className="text-sm text-muted">{msg}</p>}
          <AiButton body={{ kind: "profile", clientId }} label="Review again" variant="link" />
        </div>
      )}
    </Card>
  );
}
