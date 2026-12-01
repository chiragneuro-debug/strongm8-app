import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Card, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

const VS: Record<string, string> = {
  much_worse: "Much worse than Sheets", worse: "Worse than Sheets", same: "About the same as Sheets",
  better: "Better than Sheets", much_better: "Much better than Sheets", never_used: "Didn't use the Sheets",
};

type Row = { id: string; client_id: string; ease: number | null; vs_sheets: string | null; liked: string | null; problems: string | null; wishes: string | null; created_at: string; clients: { name: string } | null };

export default async function AppFeedbackPage() {
  const sb = createClient();
  const [{ data }, { data: seen }] = await Promise.all([
    sb.from("app_feedback").select("id, client_id, ease, vs_sheets, liked, problems, wishes, created_at, clients ( name )").order("created_at", { ascending: false }).limit(200),
    sb.from("clients").select("id, name, app_first_seen_at").not("app_first_seen_at", "is", null),
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const eases = rows.map((r) => r.ease).filter((x): x is number => x != null);
  const avg = eases.length ? (eases.reduce((a, b) => a + b, 0) / eases.length).toFixed(1) : null;
  const answered = new Set(rows.map((r) => r.client_id));
  const waiting = ((seen ?? []) as { id: string; name: string; app_first_seen_at: string }[])
    .filter((c) => !answered.has(c.id))
    .map((c) => ({ ...c, days: Math.floor((Date.now() - Date.parse(c.app_first_seen_at)) / 86400000) }))
    .sort((a, b) => b.days - a.days);

  return (
    <>
      <PageHeader eyebrow="Beta" title="App feedback" aside={avg ? <p className="pt-1 text-sm text-muted">Ease of use <b className="text-lg text-ink">{avg}</b> / 5</p> : undefined} />
      <p className="-mt-2 mb-4 text-sm text-muted">Clients are asked a week after they first use the app (a card on Today and one notification). They can also send it any time from Me.</p>

      {waiting.length > 0 && (
        <Card className="mb-4">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Using the app, no feedback yet</p>
          <p className="text-sm text-ink">{waiting.map((w) => `${w.name} (${w.days === 0 ? "today" : `${w.days} day${w.days === 1 ? "" : "s"}`})`).join(" · ")}</p>
        </Card>
      )}

      {rows.length === 0 ? (
        <Card className="text-sm text-muted">No feedback yet.</Card>
      ) : (
        <div className="flex flex-col gap-3">
          {rows.map((r) => (
            <Card key={r.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <Link href={`/coach/clients/${r.client_id}`} className="font-semibold text-navy hover:underline">{r.clients?.name}</Link>
                <span className="text-xs text-muted">{new Date(r.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
              </div>
              <p className="mt-0.5 text-sm text-muted">
                {[r.ease ? `Ease of use ${r.ease}/5` : null, r.vs_sheets ? VS[r.vs_sheets] : null].filter(Boolean).join(" · ") || "No ratings"}
              </p>
              <dl className="mt-2 flex flex-col gap-2 text-sm">
                {([["Likes", r.liked], ["Confusing / not working", r.problems], ["Would add or change", r.wishes]] as [string, string | null][])
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs font-semibold text-muted">{k}</dt>
                      <dd className="whitespace-pre-line text-ink">{v}</dd>
                    </div>
                  ))}
              </dl>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
