"use client";

import { useRef, useState } from "react";
import { registerUpload } from "@/app/actions/chat";
import { isVideo, shrinkPhoto, tooBig, tooLong, uploadFile, videoDuration } from "@/lib/upload";

/** Uploads a photo, video or PDF for the assessments (kept out of Chat). */
export default function UploadButton({
  clientId, caption, accept = "image/*,video/*,application/pdf", label = "Add photo or video", onUploaded,
}: {
  clientId: string;
  caption: string;
  accept?: string;
  label?: string;
  onUploaded: (m: { id: string; name: string; mime: string }) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function choose(file: File | undefined) {
    if (!file) return;
    setError(null);
    const bad = tooBig(file) ?? (await tooLong(file));
    if (bad) return setError(bad);
    const f = file.type.startsWith("image/") ? await shrinkPhoto(file) : file;
    setProgress(0);
    try {
      const duration = isVideo(f) ? await videoDuration(f) : null;
      const { path, contentType } = await uploadFile(clientId, f, setProgress);
      const { media } = await registerUpload({ path, kind: "assessment", mime: contentType, size: f.size, duration, caption });
      onUploaded({ id: media.id, name: file.name, mime: contentType });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setProgress(null);
    }
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" onClick={() => input.current?.click()} disabled={progress !== null} className="text-sm font-medium text-navy disabled:opacity-60">
        {progress !== null ? `Uploading… ${Math.round(progress * 100)}%` : label}
      </button>
      <input ref={input} type="file" accept={accept} className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
      {error && <span className="text-xs text-red-700">{error}</span>}
    </span>
  );
}
