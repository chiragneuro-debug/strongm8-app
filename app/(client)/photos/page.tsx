import Link from "next/link";
import { requireClient } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIn } from "@/lib/program";
import { MEDIA_COLS, type MediaRow } from "@/lib/chat";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import PhotoUploader, { PhotoHistory } from "./photo-uploader";

export const dynamic = "force-dynamic";

export default async function PhotosPage() {
  const { client } = await requireClient();
  const sb = createClient();
  const { data } = await sb
    .from("media_uploads")
    .select(MEDIA_COLS)
    .eq("client_id", client.id)
    .eq("kind", "physique_photo")
    .order("taken_on", { ascending: false })
    .limit(120);
  const photos = (data ?? []) as MediaRow[];
  const { data: signed } = photos.length
    ? await sb.storage.from("client-media").createSignedUrls(photos.map((p) => p.storage_path), 3600)
    : { data: [] };
  const urls = Object.fromEntries((signed ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));

  return (
    <>
      <Link href="/me" className="text-sm font-medium text-navy">
        ← Me
      </Link>
      <PageHeader title="Physique photos" />
      <div className="flex flex-col gap-4">
        <Card>
          <SectionTitle>Before you take them</SectionTitle>
          <p className="text-sm text-ink">
            Photos are a good way to see progress the scale doesn&apos;t show. They&apos;re completely optional: if you&apos;d rather not, skip this,
            or take them just for yourself and don&apos;t upload them.
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink">
            <li>Not straight after the gym, so the &ldquo;pump&rdquo; doesn&apos;t skew them.</li>
            <li>Same camera, similar light and the same spot each time.</li>
            <li>Clothing that lets you see your shape clearly.</li>
            <li>Front, side and back. Stand relaxed, or use a pose you like.</li>
          </ul>
          <p className="mt-2 text-xs text-muted">Only you and Chirag can see these.</p>
        </Card>

        <PhotoUploader clientId={client.id} today={todayIn(client.timezone)} />

        {photos.length > 0 && <PhotoHistory photos={photos} urls={urls} />}
      </div>
    </>
  );
}
