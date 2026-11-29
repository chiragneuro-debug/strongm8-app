"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { MediaRow } from "@/lib/chat";
import { deleteMedia, notifyPhotosAdded, registerUpload } from "@/app/actions/chat";
import { shrinkPhoto, uploadFile } from "@/lib/upload";
import { Card, SectionTitle } from "@/components/ui";

const POSES = [
  { key: "front", label: "Front" },
  { key: "side", label: "Side" },
  { key: "back", label: "Back" },
] as const;

export default function PhotoUploader({ clientId, today }: { clientId: string; today: string }) {
  const router = useRouter();
  const [date, setDate] = useState(today);
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  function pick(pose: string, f: File | undefined) {
    if (!f) return;
    setFiles((p) => ({ ...p, [pose]: f }));
    setPreviews((p) => ({ ...p, [pose]: URL.createObjectURL(f) }));
    setMsg(null);
  }

  const chosen = Object.entries(files).filter(([, f]) => f) as [string, File][];

  async function upload() {
    setMsg(null);
    setProgress(0);
    try {
      let i = 0;
      for (const [pose, raw] of chosen) {
        const f = await shrinkPhoto(raw);
        const { path, contentType } = await uploadFile(clientId, f, (p) => setProgress((i + p) / chosen.length));
        await registerUpload({ path, kind: "physique_photo", mime: contentType, size: f.size, pose, takenOn: date });
        i++;
      }
      await notifyPhotosAdded(chosen.length);
      setFiles({});
      setPreviews({});
      setMsg(`Uploaded ${chosen.length} photo${chosen.length === 1 ? "" : "s"}.`);
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setProgress(null);
    }
  }

  return (
    <Card>
      <SectionTitle>Add photos</SectionTitle>
      <label className="mb-3 flex items-center justify-between gap-3 text-sm">
        <span className="font-medium text-ink">Taken on</span>
        <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className="rounded-lg border border-line px-2 py-1.5" />
      </label>
      <div className="grid grid-cols-3 gap-2">
        {POSES.map((p) => (
          <label key={p.key} className="flex aspect-[3/4] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-navy-light bg-paper text-sm text-navy">
            {previews[p.key] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previews[p.key]} alt={p.label} className="h-full w-full object-cover" />
            ) : (
              <>
                <span className="text-2xl">+</span>
                {p.label}
              </>
            )}
            <input type="file" accept="image/*" className="hidden" onChange={(e) => pick(p.key, e.target.files?.[0])} />
          </label>
        ))}
      </div>
      {progress !== null && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
          <div className="h-full bg-navy transition-[width]" style={{ width: `${progress * 100}%` }} />
        </div>
      )}
      {msg && <p className="mt-2 text-sm text-muted">{msg}</p>}
      <button
        disabled={!chosen.length || progress !== null}
        onClick={upload}
        className="mt-3 w-full rounded-xl bg-navy py-2.5 text-sm font-semibold text-white disabled:opacity-40"
      >
        {progress !== null ? `Uploading… ${Math.round(progress * 100)}%` : chosen.length ? `Upload ${chosen.length} photo${chosen.length === 1 ? "" : "s"}` : "Choose photos above"}
      </button>
    </Card>
  );
}

export function PhotoHistory({ photos, urls, canDelete = true }: { photos: MediaRow[]; urls: Record<string, string>; canDelete?: boolean }) {
  const router = useRouter();
  const byDate = new Map<string, MediaRow[]>();
  for (const p of photos) {
    const k = p.taken_on ?? p.created_at.slice(0, 10);
    byDate.set(k, [...(byDate.get(k) ?? []), p]);
  }
  const order = ["front", "side", "back", "other"];
  return (
    <Card>
      <SectionTitle>Your photos</SectionTitle>
      <div className="flex flex-col gap-4">
        {Array.from(byDate.entries()).map(([d, ps]) => (
          <div key={d}>
            <p className="mb-1.5 text-sm font-semibold text-ink">
              {new Date(d + "T12:00:00").toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {[...ps]
                .sort((a, b) => order.indexOf(a.pose ?? "other") - order.indexOf(b.pose ?? "other"))
                .map((p) => (
                  <figure key={p.id} className="relative">
                    <a href={urls[p.storage_path]} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={urls[p.storage_path]} alt={p.pose ?? "photo"} className="aspect-[3/4] w-full rounded-lg bg-paper object-cover" />
                    </a>
                    <figcaption className="mt-0.5 flex justify-between text-xs capitalize text-muted">
                      {p.pose ?? "photo"}
                      {canDelete && (
                        <button
                          className="normal-case text-muted underline"
                          onClick={async () => {
                            if (!confirm("Delete this photo? This can't be undone.")) return;
                            await deleteMedia(p.id);
                            router.refresh();
                          }}
                        >
                          Delete
                        </button>
                      )}
                    </figcaption>
                  </figure>
                ))}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
