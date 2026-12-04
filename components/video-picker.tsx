"use client";

// After picking one or more videos: which exercise and set each one is, an
// optional note, and "Remove sound" (on unless they switch it off). Send puts
// them in the upload queue; the pill at the top shows progress.

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { enqueueVideos } from "@/lib/upload-queue";
import { tooBig, tooLong } from "@/lib/upload";

export type SetInfo = { amount: string; weight: string; saved: boolean };
export type PickerExercise = {
  id: string; name: string; sets: SetInfo[]; unit: string; timed: boolean;
  /** Form approved and no rule asks for a video (lib/form-checks): the client is asked if they still want to send it */
  approved?: { week: number | null } | null;
};

type Clip = { file: File; url: string; exerciseId: string; setNo: number; note: string; problem: string | null; keep?: boolean };

const MUTE_KEY = "sm8:video-mute";

export function caption(ex: PickerExercise | undefined, setNo: number, note: string) {
  if (!ex) return note.trim() || "Form video";
  const s = ex.sets[setNo - 1];
  const detail = s?.saved && s.amount ? ` (${s.weight ? `${s.weight} ${ex.unit} × ` : ""}${s.amount}${ex.timed ? "s" : ""})` : "";
  return `${ex.name} · Set ${setNo}${detail}${note.trim() ? ` · ${note.trim()}` : ""}`;
}

const lastSaved = (ex: PickerExercise) => ex.sets.map((s, i) => (s.saved ? i + 1 : 0)).filter(Boolean).pop() || 1;

export default function VideoPicker({
  clientId,
  files,
  exercises,
  exerciseId,
  onClose,
}: {
  clientId: string;
  files: File[];
  exercises: PickerExercise[];
  /** Picked from one exercise's button: every clip starts on that exercise */
  exerciseId?: string;
  onClose: () => void;
}) {
  const [clips, setClips] = useState<Clip[]>(() =>
    files.map((file, k) => {
      const ex = exerciseId ? exercises.find((e) => e.id === exerciseId) : exercises[Math.min(k, exercises.length - 1)];
      const setNo = !ex ? 1 : exerciseId && files.length > 1 ? Math.min(k + 1, Math.max(ex.sets.length, 1)) : lastSaved(ex);
      return { file, url: URL.createObjectURL(file), exerciseId: ex?.id ?? "", setNo, note: "", problem: null };
    })
  );
  const [mute, setMute] = useState(() => (typeof localStorage === "undefined" ? true : localStorage.getItem(MUTE_KEY) !== "off"));
  const byId = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);
  const [watching, setWatching] = useState<number | null>(null);

  // Too big or too long: said on the clip, and it isn't sent
  useEffect(() => {
    let live = true;
    clips.forEach(async (c, k) => {
      const p = tooBig(c.file) ?? (await tooLong(c.file));
      if (live && p) setClips((cs) => cs.map((x, j) => (j === k ? { ...x, problem: p } : x)));
    });
    return () => {
      live = false;
    };
    // checked once, when the clips arrive
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const urls = useRef(clips.map((c) => c.url));
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  const ok = clips.filter((c) => !c.problem);
  // Every clip removed: nothing left to send
  useEffect(() => {
    if (!clips.length) onClose();
  }, [clips.length, onClose]);
  const edit = (k: number, patch: Partial<Clip>) => setClips((cs) => cs.map((c, j) => (j === k ? { ...c, ...patch } : c)));

  async function send() {
    localStorage.setItem(MUTE_KEY, mute ? "on" : "off");
    await enqueueVideos(
      clientId,
      ok.map((c) => ({ file: c.file, exerciseId: c.exerciseId || null, setNumber: c.exerciseId ? c.setNo : null, caption: caption(byId.get(c.exerciseId), c.setNo, c.note) })),
      mute
    );
    onClose();
  }

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40" onClick={onClose}>
      <div role="dialog" aria-label="Send videos" className="flex max-h-[90vh] w-full max-w-md flex-col rounded-t-3xl bg-white" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-4">
          <p className="font-semibold text-ink">
            {clips.length === 1 ? "Send this video" : `Send ${clips.length} videos`}
          </p>
          <button onClick={onClose} className="text-sm text-muted" aria-label="Close">
            ✕
          </button>
        </div>

        <p role="note" className="mx-4 mb-1 rounded-xl border-l-4 border-amber bg-amber-tint px-3 py-2 text-sm text-ink">
          <b>Check the exercise{exercises.length > 1 || clips.length > 1 ? " and set" : ""} on {clips.length === 1 ? "this video" : "each video"}</b> before sending, so Chirag
          reviews the right one. Tap a video to watch it.
        </p>
        <ul className="flex-1 divide-y divide-line overflow-y-auto px-4">
          {clips.map((c, k) => {
            const ex = byId.get(c.exerciseId);
            return (
              <li key={k} className="flex flex-wrap gap-3 py-3">
                {watching === k && (
                  <video src={c.url} controls autoPlay muted playsInline className="max-h-[50vh] w-full rounded-xl bg-ink" />
                )}
                {/* #t=0.1 makes iPhones show the first frame; tap to watch it bigger */}
                <button type="button" onClick={() => setWatching(watching === k ? null : k)} aria-label="Watch this video" className="relative h-20 w-14 shrink-0">
                  <video src={`${c.url}#t=0.1`} muted playsInline preload="metadata" className="h-20 w-14 rounded-lg bg-ink object-cover" />
                  <span className="absolute inset-0 flex items-center justify-center text-lg text-white drop-shadow" aria-hidden>▶</span>
                </button>
                <div className="min-w-0 flex-1">
                  {c.problem ? (
                    <p className="text-sm text-[#9A5419]">{c.problem}</p>
                  ) : (
                    <>
                      <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wider text-muted">Exercise in this video</span>
                      <select
                        aria-label="Exercise in this video"
                        value={c.exerciseId}
                        onChange={(e) => {
                          const next = byId.get(e.target.value);
                          edit(k, { exerciseId: e.target.value, setNo: next ? lastSaved(next) : 1 });
                        }}
                        className="w-full rounded-lg border border-line bg-white px-2 py-1.5 text-sm font-medium text-ink"
                      >
                        {exercises.map((e, i) => (
                          <option key={e.id} value={e.id}>
                            {i + 1}. {e.name}
                          </option>
                        ))}
                      </select>
                      {ex?.approved && !c.keep && (
                        <div className="mt-1.5 rounded-lg border border-done/30 bg-done-tint px-2.5 py-2 text-sm text-ink">
                          Chirag has approved your form{ex.approved.week ? ` (Week ${ex.approved.week})` : ""} and currently doesn&apos;t need to see a video for this exercise. Do you
                          still want to send it for review?
                          <span className="mt-1.5 flex gap-3">
                            <button onClick={() => edit(k, { keep: true })} className="rounded-md bg-navy px-2.5 py-1 text-xs font-semibold text-white">
                              Yes, send it
                            </button>
                            <button onClick={() => setClips((cs) => cs.filter((_, j) => j !== k))} className="text-xs font-medium text-muted">
                              No, remove it
                            </button>
                          </span>
                        </div>
                      )}
                      {ex && ex.sets.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1">
                          <span className="mr-0.5 text-xs text-muted">Set</span>
                          {ex.sets.map((_, i) => (
                            <button
                              key={i}
                              onClick={() => edit(k, { setNo: i + 1 })}
                              aria-pressed={c.setNo === i + 1}
                              className={`h-7 min-w-7 rounded-md px-2 text-sm ${c.setNo === i + 1 ? "bg-navy text-white" : "border border-line bg-white text-ink"}`}
                            >
                              {i + 1}
                            </button>
                          ))}
                        </div>
                      )}
                      <input
                        value={c.note}
                        onChange={(e) => edit(k, { note: e.target.value })}
                        placeholder="Anything to check? (optional)"
                        className="mt-1.5 w-full rounded-lg border border-line bg-white px-2 py-1.5 text-base outline-none focus:border-navy"
                      />
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        <div className="border-t border-line px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <div className="flex items-center justify-between gap-3 text-sm text-ink">
            <span>
              <span className="font-medium">Remove sound</span>
              <span className="block text-xs text-muted">Chirag sees the video without any audio</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={mute}
              onClick={() => setMute((m) => !m)}
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${mute ? "bg-navy" : "bg-line"}`}
            >
              <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${mute ? "left-[1.375rem]" : "left-0.5"}`} />
            </button>
          </div>
          <button
            onClick={send}
            disabled={!ok.length}
            className="mt-3 w-full rounded-xl bg-navy py-3 text-sm font-semibold text-white disabled:opacity-40"
          >
            {ok.length === 1 ? "Send video" : `Send ${ok.length} videos`} ({Math.max(1, Math.round(ok.reduce((n, c) => n + c.file.size, 0) / 1024 / 1024))} MB)
          </button>
          <p className="mt-1.5 text-center text-xs text-muted">They upload in the background. You can carry on logging.</p>
        </div>
      </div>
    </div>,
    document.body
  );
}
