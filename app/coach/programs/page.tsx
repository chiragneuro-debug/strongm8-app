import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Card, PageHeader, Pill } from "@/components/ui";

// Drafts waiting for approval, and in-progress clients whose next week isn't built yet.
export default async function ProgramsPage() {
  const supabase = createClient();
  // Only drafts and recent live weeks matter here. Fetching every week of every
  // client would pass Supabase's 1,000-row limit once histories are imported.
  const recent = new Date(Date.now() - 21 * 86400000).toISOString().slice(0, 10);
  const [{ data: clients }, { data: weeks }] = await Promise.all([
    supabase.from("clients").select("id, name, status, current_week").in("status", ["in_progress", "at_risk"]).order("name"),
    supabase
      .from("weeks")
      .select("id, week_number, status, start_date, programs!inner ( client_id, is_active )")
      .eq("programs.is_active", true)
      .or(`status.neq.live,start_date.gte.${recent},start_date.is.null`),
  ]);
  type W = { id: string; week_number: number; status: string; start_date: string | null; programs: { client_id: string } };
  const byClient = new Map<string, W[]>();
  for (const w of (weeks ?? []) as unknown as W[]) byClient.set(w.programs.client_id, [...(byClient.get(w.programs.client_id) ?? []), w]);
  const today = new Date().toISOString().slice(0, 10);

  const rows = (clients ?? []).map((c) => {
    const ws = (byClient.get(c.id) ?? []).sort((a, b) => a.week_number - b.week_number);
    const draft = ws.filter((w) => w.status !== "live").pop();
    const live = ws.filter((w) => w.status === "live").pop();
    const liveEnds = live?.start_date ? new Date(new Date(live.start_date + "T12:00:00Z").getTime() + 6 * 86400000).toISOString().slice(0, 10) : null;
    const needsNext = !draft && (!live || (liveEnds !== null && liveEnds <= today));
    return { c, draft, live, liveEnds, needsNext };
  });
  const drafts = rows.filter((r) => r.draft);
  const needs = rows.filter((r) => r.needsNext);
  const rest = rows.filter((r) => !r.draft && !r.needsNext);

  const Row = ({ r, action }: { r: (typeof rows)[number]; action: React.ReactNode }) => (
    <li className="flex flex-wrap items-center justify-between gap-3 py-2.5">
      <div>
        <Link href={`/coach/clients/${r.c.id}?tab=program`} className="font-semibold text-navy hover:underline">{r.c.name}</Link>
        <p className="text-xs text-muted">
          {r.live ? `Live: Week ${r.live.week_number}${r.liveEnds ? `, ends ${r.liveEnds}` : ""}` : "No live week"}
        </p>
      </div>
      {action}
    </li>
  );

  return (
    <>
      <PageHeader title="Programs" />
      <div className="flex flex-col gap-4">
        <Card>
          <h2 className="mb-1 font-bold text-ink">Drafts waiting for approval <Pill tone="amber">{drafts.length}</Pill></h2>
          <ul className="divide-y divide-line">
            {drafts.map((r) => (
              <Row key={r.c.id} r={r} action={<Link href={`/coach/clients/${r.c.id}/weeks/${r.draft!.id}`} className="rounded-lg bg-navy px-3 py-1.5 text-sm font-medium text-white">Review Week {r.draft!.week_number}</Link>} />
            ))}
            {drafts.length === 0 && <li className="py-2 text-sm text-muted">None.</li>}
          </ul>
        </Card>
        <Card>
          <h2 className="mb-1 font-bold text-ink">Next week not built yet <Pill tone="muted">{needs.length}</Pill></h2>
          <ul className="divide-y divide-line">
            {needs.map((r) => (
              <Row key={r.c.id} r={r} action={<Link href={`/coach/clients/${r.c.id}?tab=program`} className="text-sm font-medium text-navy">Build →</Link>} />
            ))}
            {needs.length === 0 && <li className="py-2 text-sm text-muted">Everyone is covered.</li>}
          </ul>
        </Card>
        {rest.length > 0 && (
          <Card>
            <h2 className="mb-1 font-bold text-ink">Up to date</h2>
            <ul className="divide-y divide-line">
              {rest.map((r) => <Row key={r.c.id} r={r} action={null} />)}
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
