import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Card, PageHeader } from "@/components/ui";
import Fold from "@/components/fold";
import AnnounceWhatsNew from "@/components/coach/announce-whats-new";
import { createAdminClient } from "@/lib/supabase/admin";
import { whatsNewTargets } from "@/lib/whats-new-targets";
import { WHATS_NEW_TITLE, WHATS_NEW_VERSION, WhatsNewList } from "@/lib/whats-new";

export const dynamic = "force-dynamic";

const VS: Record<string, string> = {
  much_worse: "Much worse than Sheets", worse: "Worse than Sheets", same: "About the same as Sheets",
  better: "Better than Sheets", much_better: "Much better than Sheets", never_used: "Didn't use the Sheets",
};

type Fail = { id: string; created_at: string; stage: string; message: string | null; file_type: string | null; file_size: number | null; tries: number | null; online: boolean | null; user_agent: string | null; clients: { name: string } | null };

// "iPhone, iOS 18.2" from a user agent
function phone(ua: string | null) {
  if (!ua) return "unknown phone";
  const ios = ua.match(/(iPhone|iPad).*? OS (\d+)_(\d+)/);
  if (ios) return `${ios[1]}, iOS ${ios[2]}.${ios[3]}`;
  const android = ua.match(/Android (\d+(?:\.\d+)?)/);
  if (android) return `Android ${android[1]}`;
  return /Mac OS X/.test(ua) ? "Mac" : "other";
}

type Row = { id: string; client_id: string; ease: number | null; vs_sheets: string | null; liked: string | null; problems: string | null; wishes: string | null; created_at: string; clients: { name: string } | null };

export default async function AppFeedbackPage() {
  const sb = createClient();
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const admin = createAdminClient();
  const [{ data }, { data: seen }, { data: fails }, targets] = await Promise.all([
    sb.from("app_feedback").select("id, client_id, ease, vs_sheets, liked, problems, wishes, created_at, clients ( name )").order("created_at", { ascending: false }).limit(200),
    sb.from("clients").select("id, name, app_first_seen_at").not("app_first_seen_at", "is", null),
    // Missing table (migration 0025 not run yet) just shows nothing
    sb.from("upload_failures").select("id, created_at, stage, message, file_type, file_size, tries, online, user_agent, clients ( name )").gte("created_at", since).order("created_at", { ascending: false }).limit(50),
    admin ? whatsNewTargets(admin) : Promise.resolve({ all: [], todo: [], reached: [] }),
  ]);
  const failures = (fails ?? []) as unknown as Fail[];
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
      <PageHeader eyebrow="From clients" title="App feedback" aside={avg ? <p className="pt-1 text-sm text-muted">Ease of use <b className="text-lg text-ink">{avg}</b> / 5</p> : undefined} />
      <p className="-mt-2 mb-4 text-sm text-muted">Clients are asked a week after they first use the app (a card on Today and one notification). They can also send it any time from Me.</p>

      <Card className="mb-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">What&apos;s new · {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(WHATS_NEW_VERSION + "T12:00:00"))}</p>
        <p className="mt-1 text-sm text-ink">
          Clients see &ldquo;{WHATS_NEW_TITLE}&rdquo; from a card on Today (until they open it) and under Me. The button sends one notification to each client
          on the app whose phone hasn&apos;t had it yet, so pressing it again only retries the rest.
        </p>
        {targets.reached.length > 0 && (
          <p className="mt-2 text-sm text-ink">
            <b>Reached {targets.reached.length} of {targets.all.length}</b>
            {targets.todo.length > 0 && <span className="text-muted"> · Not yet: {targets.todo.map((c) => c.name).join(", ")}</span>}
          </p>
        )}
        {targets.todo.length > 0 && <AnnounceWhatsNew count={targets.todo.length} retry={targets.reached.length > 0} />}
        <Fold title="What clients see" className="mt-3">
          <WhatsNewList />
        </Fold>
      </Card>

      {failures.length > 0 && (
        <Card className="mb-4">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Videos that didn&apos;t upload · last 30 days</p>
          <p className="mb-2 text-xs text-muted">The app retries by itself; a video listed here may have gone through later.</p>
          <ul className="divide-y divide-line text-sm">
            {failures.map((f) => (
              <li key={f.id} className="py-1.5">
                <p className="text-ink">
                  <b>{f.clients?.name ?? "Client"}</b> · {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(f.created_at))}
                  {" · "}
                  {f.stage === "mute" ? "removing sound" : "uploading"}
                  {f.tries && f.tries > 1 ? ` · try ${f.tries}` : ""}
                  {f.online === false ? " · offline" : ""}
                </p>
                <p className="text-xs text-muted">
                  {f.message} · {f.file_type || "?"}, {f.file_size ? `${Math.round(f.file_size / 1024 / 1024)} MB` : "?"} · {phone(f.user_agent)}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      )}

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
