import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui";
import type { LibraryRow } from "@/lib/library";
import { videoKey } from "@/lib/video";
import LibraryList, { type Unlisted } from "./library-list";

export const dynamic = "force-dynamic";

// Coach only: every exercise in the library, by pattern and equipment, plus the
// exercise names in clients' weeks that aren't in it yet (client suggestions,
// imported names) for Chirag to add, link or ignore.
export default async function LibraryPage({ searchParams }: { searchParams: { review?: string } }) {
  await requireCoach();
  const sb = createClient();
  const [{ data, error }, { data: used }, { data: loose }, { data: ignored }] = await Promise.all([
    sb.from("exercise_library").select("id, name, movement, equipment, measure, video_url, notes, pattern, library_tab").order("name"),
    sb.from("exercise_prescriptions").select("exercise_library_id").not("exercise_library_id", "is", null).limit(20000),
    sb
      .from("exercise_prescriptions")
      .select("exercise_name, added_by_client, pattern, sessions!inner ( weeks!inner ( week_number, status, programs!inner ( clients!inner ( name ) ) ) )")
      .is("exercise_library_id", null)
      .neq("exercise_name", "")
      .limit(5000),
    sb.from("exercise_name_reviews").select("key"),
  ]);
  const uses: Record<string, number> = {};
  for (const u of used ?? []) uses[u.exercise_library_id as string] = (uses[u.exercise_library_id as string] ?? 0) + 1;

  // Group the unlisted names loosely ("Seated Rows" = "seated row")
  const skip = new Set((ignored ?? []).map((r) => r.key as string));
  const groups = new Map<string, Unlisted>();
  type Row = { exercise_name: string; added_by_client: boolean; pattern: string | null; sessions: { weeks: { week_number: number; status: string; programs: { clients: { name: string } } } } };
  for (const r of (loose ?? []) as unknown as Row[]) {
    const key = videoKey(r.exercise_name);
    if (!key || skip.has(key)) continue;
    const g = groups.get(key) ?? { key, name: r.exercise_name.trim(), times: 0, clients: [], suggested: false, pattern: r.pattern };
    g.times++;
    const who = r.sessions.weeks.programs.clients.name;
    if (!g.clients.includes(who)) g.clients.push(who);
    if (r.added_by_client) g.suggested = true;
    groups.set(key, g);
  }
  const unlisted = Array.from(groups.values()).sort((a, b) => Number(b.suggested) - Number(a.suggested) || b.times - a.times);

  return (
    <>
      <PageHeader title="Exercise library" eyebrow="Only you see this" />
      {error ? (
        <p className="rounded-xl bg-amber-tint px-4 py-3 text-sm text-[#9A5419]">
          The library couldn&apos;t load ({error.message}). If it mentions &ldquo;movement&rdquo; or &ldquo;measure&rdquo;, run migration 0023 in Supabase first.
        </p>
      ) : (
        <LibraryList rows={(data ?? []) as LibraryRow[]} uses={uses} unlisted={unlisted} openReview={!!searchParams.review} />
      )}
    </>
  );
}
