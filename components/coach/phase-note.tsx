"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { savePhaseNote } from "@/app/actions/phase-note";
import { Card, SectionTitle } from "@/components/ui";
import AutoTextarea from "@/components/auto-textarea";

// The short note the client reads with Week 1 of the phase, beside the
// targets. Starts from the AI's draft; nothing is saved until Chirag saves it,
// and the client sees it only once that week is live.
export default function PhaseNoteEditor({
  clientId,
  fromWeek,
  saved,
  drafted,
  live,
  ready,
}: {
  clientId: string;
  /** the first week of the phase the note is for */
  fromWeek: number;
  saved: string | null;
  /** the AI's draft of it, when there is one */
  drafted: string | null;
  /** that week is already live: the client sees a saved note straight away */
  live: boolean;
  /** database update 0055 is run */
  ready: boolean;
}) {
  const router = useRouter();
  const [text, setText] = useState(saved ?? drafted ?? "");
  const [key, setKey] = useState(`${fromWeek}|${saved ?? ""}|${drafted ?? ""}`);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // A new AI draft, or another phase: start from it again unless a note is saved
  const now = `${fromWeek}|${saved ?? ""}|${drafted ?? ""}`;
  if (now !== key) {
    setKey(now);
    setText(saved ?? drafted ?? "");
  }
  const dirty = text.trim() !== (saved ?? "").trim();

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await savePhaseNote(clientId, fromWeek, text);
      setMsg(text.trim() ? "Note saved." : "Note removed.");
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <SectionTitle aside={<span className={`text-xs ${saved && !dirty ? "text-muted" : "font-semibold text-[#9A5419]"}`}>{saved && !dirty ? "Saved" : text.trim() ? "Not saved" : "None yet"}</span>}>Phase note for the client</SectionTitle>
      <p className="mb-2 text-sm text-muted">
        A few sentences in your voice, from week {fromWeek}. {live ? `Week ${fromWeek} is live, so the client sees it as soon as you save.` : `The client sees it with the targets once Week ${fromWeek} is live.`}
        {!saved && drafted ? " This is the AI's draft: edit it before saving." : ""}
      </p>
      <AutoTextarea rows={5} className="w-full rounded-md border border-line px-2 py-1.5 text-base md:text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder="What went well, what this phase is for, what to focus on." disabled={!ready} />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button disabled={busy || !ready || !dirty} onClick={save} className="rounded-lg bg-navy px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40">
          Save the note
        </button>
        {saved && drafted && text.trim() !== drafted.trim() && (
          <button type="button" disabled={busy} onClick={() => setText(drafted)} className="text-sm text-navy">
            Use the AI&apos;s draft
          </button>
        )}
        {msg && <span className="text-sm text-muted">{msg}</span>}
      </div>
      {!ready && <p className="mt-2 text-xs text-[#9A5419]">Saving the note needs database update 0055.</p>}
    </Card>
  );
}
