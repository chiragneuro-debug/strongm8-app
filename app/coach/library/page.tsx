import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui";
import type { LibraryRow } from "@/lib/library";
import LibraryList from "./library-list";

export const dynamic = "force-dynamic";

// Coach only: every exercise in the library, by movement pattern and equipment.
export default async function LibraryPage() {
  await requireCoach();
  const sb = createClient();
  const [{ data, error }, { data: used }] = await Promise.all([
    sb.from("exercise_library").select("id, name, movement, equipment, measure, video_url, notes, pattern, library_tab").order("name"),
    sb.from("exercise_prescriptions").select("exercise_library_id").not("exercise_library_id", "is", null).limit(20000),
  ]);
  const uses: Record<string, number> = {};
  for (const u of used ?? []) uses[u.exercise_library_id as string] = (uses[u.exercise_library_id as string] ?? 0) + 1;
  return (
    <>
      <PageHeader title="Exercise library" eyebrow="Only you see this" />
      {error ? (
        <p className="rounded-xl bg-amber-tint px-4 py-3 text-sm text-[#9A5419]">
          The library couldn&apos;t load ({error.message}). If it mentions &ldquo;movement&rdquo; or &ldquo;measure&rdquo;, run migration 0023 in Supabase first.
        </p>
      ) : (
        <LibraryList rows={(data ?? []) as LibraryRow[]} uses={uses} />
      )}
    </>
  );
}
