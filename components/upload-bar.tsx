"use client";

// The pill at the top while form videos upload, on every client screen:
// "Uploading 2 of 3 · 40%". Tap it for the list: Cancel on any video, Retry on a failed one.
// It also starts the queue, so videos saved on the phone carry on uploading
// whenever the app is opened.

import { useEffect, useState, useSyncExternalStore } from "react";
import { clearSent, removeUpload, retryUpload, startUploads, uploads, type QueueItem } from "@/lib/upload-queue";
import { READ_ERROR } from "@/lib/upload";

const mb = (n: number) => `${Math.max(1, Math.round(n / 1024 / 1024))} MB`;

export default function UploadBar({ clientId }: { clientId: string }) {
  const s = useSyncExternalStore(uploads.subscribe, uploads.get, uploads.get);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    void startUploads(clientId);
  }, [clientId]);

  // "Sent" shows for a few seconds after the last one goes
  useEffect(() => {
    if (!s.items.length && s.lastSentAt) {
      const t = setTimeout(clearSent, 5000);
      return () => clearTimeout(t);
    }
  }, [s.items.length, s.lastSentAt]);
  useEffect(() => {
    if (!s.items.length) setOpen(false);
  }, [s.items.length]);

  const failed = s.items.filter((i) => i.status === "failed");
  const active = s.items.find((i) => i.status === "uploading" || i.status === "preparing");
  const total = s.items.length + s.sent;
  if (!s.items.length && !s.sent) return null;

  let text: string;
  if (!s.items.length) text = `✓ ${s.sent === 1 ? "Video" : `${s.sent} videos`} sent to Chirag`;
  else if (active?.status === "preparing") text = `Removing sound · video ${s.sent + 1} of ${total}`;
  else if (active?.note) text = `Video ${s.sent + 1} of ${total} · ${Math.round(active.progress * 100)}% · reconnecting…`;
  else if (active) text = `Uploading video ${s.sent + 1} of ${total} · ${Math.round(active.progress * 100)}%`;
  else if (failed.length === s.items.length) text = `${failed.length === 1 ? "1 video" : `${failed.length} videos`} didn't send · Tap to retry`;
  else text = `${s.items.length} video${s.items.length === 1 ? "" : "s"} waiting to upload`;

  return (
    <div className="fixed inset-x-0 top-0 z-40 flex justify-center px-4 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <div className={`w-full max-w-sm overflow-hidden rounded-2xl shadow-lg ${failed.length && !active ? "bg-[#9A5419]" : "bg-ink/95"} text-white`}>
        <button
          onClick={() => (s.items.length ? setOpen((o) => !o) : clearSent())}
          className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs font-medium"
          aria-expanded={open}
        >
          <span className="flex-1">{text}</span>
          {s.items.length > 0 && <span className="text-white/70">{open ? "Hide" : "Details"}</span>}
        </button>
        {active && (
          <div className="h-1 bg-white/15">
            <div className="h-full bg-white transition-[width]" style={{ width: `${(active.status === "preparing" ? 0.05 : active.progress) * 100}%` }} />
          </div>
        )}
        {open && s.items.length > 0 && (
          <div className="border-t border-white/15 bg-white px-3.5 py-2.5 text-ink">
            <p className="mb-2 text-xs text-muted">
              Keep the app open until they&apos;re sent. If you close it, they carry on next time you open the app. Sent the wrong one? Tap Cancel next to it.
            </p>
            <ul className="flex flex-col gap-2">
              {s.items.map((i) => (
                <Row key={i.id} item={i} />
              ))}
            </ul>
            {failed.length > 1 && (
              <button onClick={() => retryUpload()} className="mt-2 w-full rounded-lg bg-navy py-2 text-sm font-semibold text-white">
                Retry all
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ item: i }: { item: QueueItem }) {
  return (
    <li className="text-sm">
      <div className="flex items-start gap-3">
        <p className="flex-1 font-medium leading-snug">{i.caption}</p>
        {i.status !== "failed" && (
          <button onClick={() => removeUpload(i.id)} className="shrink-0 py-0.5 text-xs font-medium text-muted underline underline-offset-2" aria-label={`Cancel ${i.caption}`}>
            Cancel
          </button>
        )}
      </div>
      <p className="text-xs text-muted">
        {mb(i.file.size)}
        {i.mute ? (i.prepared && !i.soundNote ? " · sound removed" : " · without sound") : " · with sound"}
        {i.status === "uploading" ? ` · ${Math.round(i.progress * 100)}%` : i.status === "preparing" ? " · removing sound" : i.status === "waiting" ? " · waiting" : ""}
      </p>
      {i.note && i.status === "uploading" && <p className="text-xs text-[#9A5419]">{i.note}</p>}
      {i.soundNote && <p className="text-xs text-[#9A5419]">{i.soundNote}</p>}
      {i.memoryOnly && <p className="text-xs text-[#9A5419]">Your phone wouldn&apos;t let the app save this one: keep the app open until it&apos;s sent.</p>}
      {i.status === "failed" && (
        <div className="mt-1 flex items-center gap-3">
          <p className="flex-1 text-xs text-[#9A5419]">{i.error}</p>
          {i.error !== READ_ERROR && (
            <button onClick={() => retryUpload(i.id)} className="text-xs font-semibold text-navy">
              Retry
            </button>
          )}
          <button onClick={() => removeUpload(i.id)} className="text-xs text-muted">
            Remove
          </button>
        </div>
      )}
    </li>
  );
}
