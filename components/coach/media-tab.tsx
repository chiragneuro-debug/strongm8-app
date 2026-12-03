import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { MEDIA_COLS, type MediaRow } from "@/lib/chat";
import { Card, Pill, SectionTitle } from "@/components/ui";

// Coach view of a client's form videos and physique photos.
export default async function MediaTab({ clientId }: { clientId: string }) {
  const sb = createClient();
  const [{ data: v }, { data: p }] = await Promise.all([
    sb.from("media_uploads").select(MEDIA_COLS).eq("client_id", clientId).eq("kind", "form_video").order("created_at", { ascending: false }).limit(60),
    sb.from("media_uploads").select(MEDIA_COLS).eq("client_id", clientId).eq("kind", "physique_photo").order("taken_on", { ascending: false }).limit(90),
  ]);
  const videos = (v ?? []) as MediaRow[];
  const photos = (p ?? []) as MediaRow[];
  const { data: signed } = photos.length ? await sb.storage.from("client-media").createSignedUrls(photos.map((x) => x.storage_path), 3600) : { data: [] };
  const urls = Object.fromEntries((signed ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));

  const byDate = new Map<string, MediaRow[]>();
  for (const x of photos) {
    const k = x.taken_on ?? x.created_at.slice(0, 10);
    byDate.set(k, [...(byDate.get(k) ?? []), x]);
  }
  const order = ["front", "side", "back", "other"];
  const fmt = (d: string) => new Date(d.length === 10 ? d + "T12:00:00" : d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <SectionTitle>Form videos</SectionTitle>
        {videos.length ? (
          <ul className="divide-y divide-line">
            {videos.map((x) => (
              <li key={x.id}>
                <Link href={`/coach/inbox/${clientId}?video=${x.id}`} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{x.caption ?? "Form video"}</p>
                    <p className="text-xs text-muted">
                      {fmt(x.created_at)}
                      {x.duration_seconds ? ` · ${Math.round(x.duration_seconds)}s` : ""}
                    </p>
                  </div>
                  {x.form_verdict === "approved" ? <Pill tone="done">✓ Form correct</Pill> : x.form_verdict === "needs_work" ? <Pill tone="amber">Needs improvement</Pill> : x.reviewed_at ? <Pill tone="muted">Reviewed</Pill> : <Pill tone="amber">To review</Pill>}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No form videos yet.</p>
        )}
      </Card>

      <Card>
        <SectionTitle>Physique photos</SectionTitle>
        {photos.length ? (
          <div className="flex flex-col gap-4">
            {Array.from(byDate.entries()).map(([d, ps]) => (
              <div key={d}>
                <p className="mb-1.5 text-sm font-semibold text-ink">{fmt(d)}</p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {[...ps]
                    .sort((a, b) => order.indexOf(a.pose ?? "other") - order.indexOf(b.pose ?? "other"))
                    .map((x) => (
                      <a key={x.id} href={urls[x.storage_path]} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={urls[x.storage_path]} alt={x.pose ?? "photo"} className="aspect-[3/4] w-full rounded-lg bg-paper object-cover" />
                        <span className="mt-0.5 block text-xs capitalize text-muted">{x.pose ?? "photo"}</span>
                      </a>
                    ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">No photos uploaded. They&apos;re optional for clients.</p>
        )}
      </Card>
    </div>
  );
}
