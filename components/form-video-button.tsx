"use client";

import { useRef, useState } from "react";
import { registerUpload } from "@/app/actions/chat";
import { fmtDuration, MAX_VIDEO_SECONDS, tooBig, tooLong, uploadFile, videoDuration } from "@/lib/upload";

type SetInfo = { amount: string; weight: string; saved: boolean };

// "Send a video" on an exercise: record or pick a clip, choose the set, and it
// goes to the coach's inbox and into chat, attached to that exercise and set.
export default function FormVideoButton({
  clientId,
  exerciseId,
  exerciseName,
  sets,
  unit,
  timed,
  highlight,
}: {
  clientId: string;
  exerciseId: string;
  exerciseName: string;
  sets: SetInfo[];
  unit: string;
  timed: boolean;
  highlight: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [setNo, setSetNo] = useState(1);
  const [note, setNote] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function choose(f: File | undefined) {
    if (!f) return;
    const big = tooBig(f) ?? (await tooLong(f));
    setMsg(big ? { ok: false, text: big } : null);
    if (big) return;
    setFile(f);
    const lastSaved = sets.map((s, i) => (s.saved ? i + 1 : 0)).filter(Boolean).pop();
    setSetNo(lastSaved || 1);
  }

  function caption() {
    const s = sets[setNo - 1];
    const detail = s?.saved && s.amount ? ` (${s.weight ? `${s.weight} ${unit} × ` : ""}${s.amount}${timed ? "s" : ""})` : "";
    return `${exerciseName} · Set ${setNo}${detail}${note.trim() ? ` · ${note.trim()}` : ""}`;
  }

  async function send() {
    if (!file) return;
    abort.current = new AbortController();
    setProgress(0);
    setMsg(null);
    try {
      const duration = await videoDuration(file);
      const { path, contentType } = await uploadFile(clientId, file, setProgress, abort.current.signal);
      await registerUpload({ path, kind: "form_video", mime: contentType, size: file.size, duration, caption: caption(), exerciseId, setNumber: setNo });
      setMsg({ ok: true, text: "Sent to Chirag. His reply will show in Chat." });
      setFile(null);
      setNote("");
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setProgress(null);
      abort.current = null;
    }
  }

  return (
    <>
      <button onClick={() => input.current?.click()} className={`font-medium ${highlight ? "text-amber" : "text-navy"}`}>
        {highlight ? "● Record a video" : "Send a video"}
      </button>
      <span className="text-[11px] text-muted">Up to {fmtDuration(MAX_VIDEO_SECONDS)}</span>
      <input ref={input} type="file" accept="video/*" className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
      {(file || msg) && (
        <div className="basis-full rounded-xl bg-paper p-3">
          {file && (
            <>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">Which set?</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {sets.map((s, i) => (
                  <button
                    key={i}
                    onClick={() => setSetNo(i + 1)}
                    aria-pressed={setNo === i + 1}
                    className={`rounded-lg px-3 py-1 text-sm ${setNo === i + 1 ? "bg-navy text-white" : "border border-line bg-white text-ink"}`}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Anything to check? (optional)"
                className="mt-2 w-full rounded-lg border border-line bg-white px-3 py-2 text-base outline-none focus:border-navy"
              />
              {progress !== null ? (
                <div className="mt-2 flex items-center gap-2 text-xs text-muted">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                    <div className="h-full bg-navy transition-[width]" style={{ width: `${progress * 100}%` }} />
                  </div>
                  <span>{Math.round(progress * 100)}%</span>
                  <button onClick={() => abort.current?.abort()} className="font-medium text-navy">
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="mt-2 flex gap-2">
                  <button onClick={send} className="flex-1 rounded-lg bg-navy py-2 text-sm font-semibold text-white">
                    Send video ({Math.round(file.size / 1024 / 1024)} MB)
                  </button>
                  <button onClick={() => setFile(null)} className="rounded-lg border border-line bg-white px-3 text-sm text-muted">
                    Cancel
                  </button>
                </div>
              )}
              {progress !== null && <p className="mt-1 text-xs text-muted">Keep the app open until it finishes.</p>}
            </>
          )}
          {msg && <p className={`mt-1 text-sm ${msg.ok ? "text-navy" : "text-red-700"}`}>{msg.text}</p>}
        </div>
      )}
    </>
  );
}
