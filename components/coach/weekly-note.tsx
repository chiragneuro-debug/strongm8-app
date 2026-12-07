"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, SectionTitle } from "@/components/ui";
import { AiButton, Bullets, isQueued, isStuck, QUEUED_NOTE, when, type AiDraft } from "@/components/coach/ai";
import { decideDraft, publishWeeklyNote, unpublishWeeklyNote } from "@/app/actions/ai";
import type { WeeklyNote } from "@/lib/ai/tasks";
import AutoTextarea from "@/components/auto-textarea";

/** Coach side of the weekly progress note: draft with AI, edit, publish. */
export default function WeeklyNotePanel({
  clientId,
  clientFirst,
  weekId,
  weekNumber,
  published,
  draft,
}: {
  clientId: string;
  clientFirst: string;
  weekId: string;
  weekNumber: number;
  published: { body: string; published_at: string } | null;
  draft: AiDraft<WeeklyNote> | null;
}) {
  const router = useRouter();
  const proposed = draft?.status === "proposed" ? draft : null;
  const [text, setText] = useState(proposed?.payload.note ?? published?.body ?? "");
  const [editing, setEditing] = useState(!published);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seenDraft, setSeenDraft] = useState(proposed?.id ?? null);

  // A new AI draft arrived (after "Draft with AI"): load it into the box
  if (proposed && proposed.id !== seenDraft) {
    setSeenDraft(proposed.id);
    setText(proposed.payload.note);
    setEditing(true);
  }

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const running = draft?.status === "running" && !isStuck(draft);

  return (
    <Card className="mb-4">
      <SectionTitle aside={published ? <span className="text-xs text-done">Published {when(published.published_at)}</span> : <span className="text-xs text-muted">Not published</span>}>
        Week {weekNumber} progress note
      </SectionTitle>

      {published && !editing ? (
        <>
          <p className="whitespace-pre-line text-sm text-ink">{published.body}</p>
          <div className="mt-3 flex gap-4">
            <button onClick={() => { setText(published.body); setEditing(true); }} className="text-sm font-medium text-navy">Edit</button>
            <button
              onClick={() => confirm(`Take this note off ${clientFirst}'s Progress screen?`) && act(() => unpublishWeeklyNote(clientId, weekId))}
              disabled={busy}
              className="text-sm text-muted"
            >
              Unpublish
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-3">
          {proposed && (
            <div className="rounded-lg bg-paper px-3 py-2 text-sm">
              <p className="text-xs font-semibold text-muted">AI draft · {when(proposed.created_at)} · for you only</p>
              <p className="whitespace-pre-line text-ink">{proposed.payload.for_chirag}</p>
              {proposed.payload.flags.length > 0 && <div className="mt-1"><Bullets items={proposed.payload.flags} /></div>}
            </div>
          )}
          {draft?.status === "failed" && <p className="text-sm text-red-700">The last AI draft failed: {draft.error}</p>}
          {running && <p className="text-sm text-muted">{isQueued(draft!) ? `${QUEUED_NOTE} You\u2019ll get a notification.` : "Claude is drafting this note. Refresh in a minute."}</p>}
          <AutoTextarea
            className="min-h-[10rem] w-full rounded-md border border-line bg-white px-3 py-2 text-base outline-none focus:border-navy md:text-sm"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Write ${clientFirst}'s note for Week ${weekNumber}, or draft it with AI.`}
          />
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() =>
                confirm(`Publish this note to ${clientFirst}'s Progress screen? They'll get a notification.`) &&
                act(async () => {
                  await publishWeeklyNote(clientId, weekId, text, proposed?.id ?? null);
                  setEditing(false);
                })
              }
              disabled={busy || !text.trim()}
              className="rounded-lg bg-navy px-3 py-2 text-sm font-medium text-white disabled:opacity-40"
            >
              {busy ? "Publishing…" : published ? "Update note" : "Publish to client"}
            </button>
            {!running && <AiButton body={{ kind: "weekly_summary", clientId, weekId }} label={proposed || published ? "Redraft with AI" : "Draft with AI"} variant="link" />}
            {proposed && (
              <button onClick={() => act(async () => { await decideDraft(proposed.id, "rejected"); setText(published?.body ?? ""); })} disabled={busy} className="text-sm text-muted">
                Discard AI draft
              </button>
            )}
            {published && <button onClick={() => setEditing(false)} className="text-sm text-muted">Cancel</button>}
          </div>
          {error && <p className="text-sm text-red-700">{error}</p>}
        </div>
      )}
    </Card>
  );
}
