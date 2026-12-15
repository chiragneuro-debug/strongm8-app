"use client";

import { useRef, useState } from "react";
import { fmtDurationShort, MAX_VIDEO_SECONDS } from "@/lib/upload";
import VideoPicker, { type PickerExercise, type SetInfo } from "@/components/video-picker";

// "Send a video" on an exercise: pick one or more clips (record, or several
// from Photos), choose the set for each, and they go into the upload queue,
// to the coach's inbox and into chat, attached to that exercise and set.
export default function FormVideoButton({
  clientId,
  exerciseId,
  exerciseName,
  sets,
  unit,
  timed,
  highlight,
  approvedWeek,
}: {
  clientId: string;
  exerciseId: string;
  exerciseName: string;
  sets: SetInfo[];
  unit: string;
  timed: boolean;
  highlight: boolean;
  /** Form approved and no rule asks for a video: ask before they send one anyway */
  approvedWeek?: { week: number | null } | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[] | null>(null);
  const [asking, setAsking] = useState(false);
  const ex: PickerExercise = { id: exerciseId, name: exerciseName, sets, unit, timed };

  return (
    <>
      <span>
        <button onClick={() => (approvedWeek ? setAsking(true) : input.current?.click())} className={`font-medium ${highlight ? "text-amber" : "text-navy"}`}>
          {highlight ? "● Record a video" : "Send a video"}
        </button>{" "}
        <span className="text-xs text-muted">(up to {fmtDurationShort(MAX_VIDEO_SECONDS)})</span>
      </span>
      {asking && (
        <span role="alertdialog" aria-label="Form already approved" className="block w-full rounded-xl border border-done/30 bg-done-tint px-3 py-2.5 text-sm text-ink">
          Chirag has approved your form{approvedWeek?.week ? ` (Week ${approvedWeek.week})` : ""} and currently doesn&apos;t need to see a video for this exercise. Do you still
          want to send one for review?
          <span className="mt-2 flex gap-3">
            <button
              onClick={() => {
                setAsking(false);
                input.current?.click();
              }}
              className="rounded-lg bg-navy px-3 py-1.5 font-semibold text-white"
            >
              Yes, send one
            </button>
            <button onClick={() => setAsking(false)} className="px-1 font-medium text-muted">
              No, that&apos;s fine
            </button>
          </span>
        </span>
      )}
      <input
        ref={input}
        type="file"
        accept="video/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const list = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (list.length) setFiles(list);
        }}
      />
      {files && <VideoPicker clientId={clientId} files={files} exercises={[ex]} exerciseId={exerciseId} onClose={() => setFiles(null)} />}
    </>
  );
}
