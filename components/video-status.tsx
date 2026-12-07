"use client";

// Which form videos for an exercise have gone through, set by set (Anish,
// 5 Dec: after sending several at once, some failed and he couldn't tell
// which). Sent ones come from the server, plus anything the queue sent since
// the page loaded; waiting, uploading and failed ones come from the queue.

import { useSyncExternalStore } from "react";
import { removeUpload, retryUpload, uploads } from "@/lib/upload-queue";
import { READ_ERROR } from "@/lib/upload";

/** A form video already on the server for this exercise */
export type SentVideo = { set: number | null; reviewed: boolean; at: string };

export type Chip = { key: string; set: number | null; tone: "done" | "busy" | "bad"; text: string; id?: string; repick?: boolean };

const setName = (n: number | null) => (n ? `Set ${n}` : "Video");

function useChips(exerciseId: string, sent: SentVideo[]): Chip[] {
  const s = useSyncExternalStore(uploads.subscribe, uploads.get, uploads.get);
  const chips: Chip[] = [];
  sent.forEach((v, k) => chips.push({ key: `s${k}`, set: v.set, tone: "done", text: v.reviewed ? "✓ reviewed" : "✓ sent" }));
  // Sent from this page, unless the server copy (after a refresh) already shows it
  s.done
    .filter((d) => d.exerciseId === exerciseId && !sent.some((v) => v.set === d.setNumber && Date.parse(v.at) >= d.at - 5 * 60_000))
    .forEach((d) => chips.push({ key: `d${d.at}`, set: d.setNumber, tone: "done", text: "✓ sent" }));
  for (const i of s.items.filter((x) => x.exerciseId === exerciseId)) {
    const base = { key: i.id, set: i.setNumber, id: i.id };
    if (i.status === "failed") chips.push({ ...base, tone: "bad", text: "didn't send", repick: i.error === READ_ERROR });
    else if (i.status === "uploading") chips.push({ ...base, tone: "busy", text: `sending ${Math.round(i.progress * 100)}%` });
    else if (i.status === "preparing") chips.push({ ...base, tone: "busy", text: "removing sound" });
    else chips.push({ ...base, tone: "busy", text: "waiting to send" });
  }
  return chips.sort((a, b) => (a.set ?? 99) - (b.set ?? 99));
}

/** One line for a folded exercise: "🎥 2 sent", or that one didn't send */
export function VideoSummary({ exerciseId, sent }: { exerciseId: string; sent: SentVideo[] }) {
  const chips = useChips(exerciseId, sent);
  if (!chips.length) return null;
  const bad = chips.filter((c) => c.tone === "bad").length;
  const busy = chips.filter((c) => c.tone === "busy").length;
  const done = chips.length - bad - busy;
  if (bad) return <span className="font-semibold text-[#9A5419]"> · 🎥 {bad} didn&apos;t send</span>;
  if (busy) return <span> · 🎥 sending</span>;
  return <span className="text-done"> · 🎥 {done} sent</span>;
}

/** The exercise's videos, one chip per video, with Retry on any that didn't send */
export default function VideoStatus({ exerciseId, sent }: { exerciseId: string; sent: SentVideo[] }) {
  return <VideoChips chips={useChips(exerciseId, sent)} />;
}

export function VideoChips({ chips }: { chips: Chip[] }) {
  if (!chips.length) return null;
  const tone = { done: "border-done/30 bg-done-tint text-ink", busy: "border-line bg-paper text-ink", bad: "border-amber/40 bg-amber-tint text-[#9A5419]" };
  return (
    <ul aria-label="Your videos for this exercise" className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
      {chips.map((c) => (
        <li key={c.key} className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${tone[c.tone]}`}>
          <span>
            🎥 <b className="font-semibold">{setName(c.set)}</b> {c.text}
          </span>
          {c.tone === "bad" && c.id &&
            (c.repick ? (
              <button onClick={() => removeUpload(c.id!)} className="font-semibold underline underline-offset-2">
                Remove, then pick it again
              </button>
            ) : (
              <button onClick={() => retryUpload(c.id)} className="font-semibold underline underline-offset-2">
                Retry
              </button>
            ))}
        </li>
      ))}
    </ul>
  );
}
