import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Card, PageHeader } from "@/components/ui";
import { niceDate, niceTime } from "@/lib/dates";

export const dynamic = "force-dynamic";

type Row = {
  id: number;
  client_id: string | null;
  kind: string;
  title: string;
  body: string | null;
  devices: number;
  delivered: number;
  emailed: boolean;
  outcome: "push" | "email" | "no_device" | "failed" | "off";
  error: string | null;
  created_at: string;
  clients: { name: string } | null;
};

const OUTCOME: Record<Row["outcome"], { label: string; tone: string }> = {
  push: { label: "Reached their phone", tone: "bg-navy-tint text-navy" },
  email: { label: "Emailed (no phone)", tone: "bg-paper text-ink" },
  no_device: { label: "Not delivered: notifications not set up", tone: "bg-amber-tint text-[#9A5419]" },
  failed: { label: "Failed", tone: "bg-amber-tint text-[#9A5419]" },
  off: { label: "Not sent: switched off in their settings", tone: "bg-paper text-muted" },
};
const KIND: Record<string, string> = { messages: "Message", new_week: "New week", reminders: "Reminder" };
const IST = "Asia/Kolkata";
const istDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(new Date(iso));

/** Every notification the app sent clients (or the coach), and whether it got through. */
export default async function NotificationsPage({ searchParams }: { searchParams: { client?: string; who?: string; outcome?: string } }) {
  const sb = createClient();
  const emailOn = !!process.env.RESEND_API_KEY;
  const who = searchParams.who === "coach" ? "coach" : searchParams.who === "all" ? "all" : "clients";
  let q = sb.from("notifications_sent").select("id, client_id, kind, title, body, devices, delivered, emailed, outcome, error, created_at, clients ( name )").order("created_at", { ascending: false }).limit(300);
  if (searchParams.client) q = q.eq("client_id", searchParams.client);
  else if (who === "clients") q = q.not("client_id", "is", null);
  else if (who === "coach") q = q.is("client_id", null);
  if (searchParams.outcome && searchParams.outcome in OUTCOME) q = q.eq("outcome", searchParams.outcome);
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const [{ data }, { data: week }, { data: clients }] = await Promise.all([
    q,
    sb.from("notifications_sent").select("outcome, client_id, clients ( name )").not("client_id", "is", null).gte("created_at", since).order("created_at", { ascending: false }),
    sb.from("clients").select("id, name").order("name"),
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const recent = (week ?? []) as unknown as { outcome: Row["outcome"]; client_id: string; clients: { name: string } | null }[];
  const count = (o: Row["outcome"]) => recent.filter((r) => r.outcome === o).length;
  // Named only if their latest notification still had no phone: someone who has since set it up drops off.
  const latest = new Map<string, (typeof recent)[number]>();
  for (const r of recent) if (!latest.has(r.client_id) && r.outcome !== "off") latest.set(r.client_id, r);
  const unreachable = Array.from(latest.values()).filter((r) => r.outcome === "no_device").map((r) => r.clients?.name).filter(Boolean);
  const link = (p: Record<string, string | undefined>) => {
    const s = new URLSearchParams(Object.entries({ who, client: searchParams.client, outcome: searchParams.outcome, ...p }).filter(([, v]) => v) as [string, string][]);
    return `/coach/notifications?${s}`;
  };
  const days = Array.from(new Set(rows.map((r) => istDay(r.created_at))));
  const today = istDay(new Date().toISOString());

  return (
    <>
      <PageHeader title="Notifications" eyebrow="What the app sent, and whether it got through" />

      <Card className="mb-4 text-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Clients, last 7 days</p>
        <p className="mt-1 text-ink">
          <b>{count("push")}</b> reached a phone · <b>{count("email")}</b> emailed · <b>{count("no_device") + count("failed")}</b> didn&apos;t get through · <b>{count("off")}</b> switched off
        </p>
        {unreachable.length > 0 && (
          <p className="mt-1 text-[#9A5419]">
            No phone notifications set up: {unreachable.join(", ")}.{" "}
            {emailOn ? "They only get emails (when email is on), so a nudge to turn notifications on helps." : "They get nothing at all, so a nudge to turn notifications on helps."}
          </p>
        )}
        {!emailOn && (
          <p className="mt-2 rounded-lg bg-amber-tint px-3 py-2 text-[#9A5419]">
            Email backup is off: RESEND_API_KEY isn&apos;t set on Vercel, so clients without phone notifications aren&apos;t emailed about messages or a new week.
            Setup steps are in SETUP.md, step 4.
          </p>
        )}
      </Card>

      <form className="mb-4 flex flex-wrap items-center gap-2 text-sm" action="/coach/notifications">
        <select name="client" defaultValue={searchParams.client ?? ""} className="rounded-lg border border-line bg-white px-2 py-1.5">
          <option value="">All clients</option>
          {((clients ?? []) as { id: string; name: string }[]).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select name="outcome" defaultValue={searchParams.outcome ?? ""} className="rounded-lg border border-line bg-white px-2 py-1.5">
          <option value="">Any result</option>
          {(Object.keys(OUTCOME) as Row["outcome"][]).map((o) => <option key={o} value={o}>{OUTCOME[o].label}</option>)}
        </select>
        <input type="hidden" name="who" value={who} />
        <button className="rounded-lg bg-navy px-3 py-1.5 font-medium text-white">Show</button>
        <span className="ml-auto flex gap-3 text-xs">
          {(["clients", "coach", "all"] as const).map((w) => (
            <Link key={w} href={link({ who: w, client: undefined })} className={w === who && !searchParams.client ? "font-semibold text-navy" : "text-muted"}>
              {w === "clients" ? "To clients" : w === "coach" ? "To you" : "Everything"}
            </Link>
          ))}
        </span>
      </form>

      {rows.length === 0 ? (
        <Card className="text-sm text-muted">Nothing yet. Notifications are logged from 2 Dec 2026 onwards.</Card>
      ) : (
        <div className="flex flex-col gap-4">
          {days.map((d) => (
            <section key={d}>
              <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted">{d === today ? "Today" : niceDate(d)}</h2>
              <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
                {rows.filter((r) => istDay(r.created_at) === d).map((r) => (
                  <li key={r.id} className="px-4 py-3 text-sm">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <p className="font-semibold text-ink">
                        {r.client_id ? <Link href={`/coach/clients/${r.client_id}`} className="hover:underline">{r.clients?.name ?? "Client"}</Link> : "You"}
                        <span className="font-normal text-muted"> · {KIND[r.kind] ?? r.kind} · {niceTime(r.created_at)}</span>
                      </p>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${OUTCOME[r.outcome].tone}`}>
                        {OUTCOME[r.outcome].label}
                        {r.outcome === "push" && r.devices > 1 ? ` (${r.delivered}/${r.devices})` : ""}
                      </span>
                    </div>
                    <p className="mt-0.5 text-ink">{r.title}</p>
                    {r.body && <p className="line-clamp-2 text-muted">{r.body}</p>}
                    {r.error && r.outcome !== "push" && <p className="mt-0.5 text-xs text-[#9A5419]">{r.error}</p>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {rows.length === 300 && <p className="text-center text-xs text-muted">Showing the latest 300. Pick a client to see further back.</p>}
        </div>
      )}
    </>
  );
}
