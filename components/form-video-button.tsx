"use client";

import { useRef, useState } from "react";
import { fmtDuration, MAX_VIDEO_SECONDS } from "@/lib/upload";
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
  const [files, setFiles] = useState<File[] | null>(null);
  const ex: PickerExercise = { id: exerciseId, name: exerciseName, sets, unit, timed };

  return (
    <>
      <button onClick={() => input.current?.click()} className={`font-medium ${highlight ? "text-amber" : "text-navy"}`}>
        {highlight ? "● Record a video" : "Send a video"}
      </button>
      <span className="text-[11px] text-muted">Up to {fmtDuration(MAX_VIDEO_SECONDS)}</span>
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
