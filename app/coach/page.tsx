import Link from "next/link";
import { STATUS_LABEL, isOnboarding } from "@/lib/status";
import { createClient } from "@/lib/supabase/server";
import { Card, PageHeader, Pill, SectionTitle } from "@/components/ui";
import { needsAPush } from "@/lib/flags";

const STATUS: Record<string, { label: string; tone: "navy" | "amber" | "muted" }> = Object.fromEntries(
  Object.entries(STATUS_LABEL).map(([k, label]) => [k, { label, tone: k === "active" ? "navy" : isOnboarding(k) ? "amber" : "muted" }])
);
const ORDER = ["active", "post_assessment", "in_assessment", "pre_assessment", "onboarded", "waitlisted", "paused", "completed", "cancelled"];
const CAPACITY = 40;

type Row = {
  id: string;
  name: string;
  email: string | null;
  status: string;
  phase: string | null;
  nutrition_phase: string | null;
  current_week: number | null;
  paid_till: string | null;
  auth_user_id: string | null;
};

function fmtDate(d: string | null) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(d));
}

export default async function CoachClientsPage() {
  const supabase = createClient();
  const { data } = await supabase
    .from("clients")
    .select("id, name, email, status, phase, nutrition_phase, current_week, paid_till, auth_user_id")
    .order("name");
  const clients = ((data ?? []) as Row[]).sort(
    (a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.name.localeCompare(b.name)
  );
  const active = clients.filter((c) => c.status === "active").length;
  const joining = clients.filter((c) => isOnboarding(c.status) && c.status !== "waitlisted").length;
  const today = new Date().toISOString().slice(0, 10);
  const [push, { data: drafts }, { count: appFeedback }] = await Promise.all([
    needsAPush(today),
    supabase
      .from("ai_drafts")
      .select("id, kind, client_id, week_id, created_at, clients ( name ), weeks ( week_number, status )")
      .eq("status", "proposed")
      .in("kind", ["weekly_summary", "profile", "week_plan"])
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("app_feedback").select("id", { count: "exact", head: true }),
  ]);
  type DraftRow = { id: string; kind: string; client_id: string; week_id: string | null; created_at: string; clients: { name: string } | null; weeks: { week_number: number; status: string } | null };
  // Week plans only while the week is still an unpublished draft
  const toReview = ((drafts ?? []) as unknown as DraftRow[]).filter((d) => d.kind !== "week_plan" || (d.weeks && d.weeks.status !== "live"));

  return (
    <>
      <PageHeader
        title="Clients"
        aside={
          <div className="flex items-center gap-4 pt-1">
            <p className="text-right text-sm text-muted">
              <span className="text-lg font-bold text-ink">{active}</span> / {CAPACITY} active
              {joining > 0 && <span className="block text-xs">+ {joining} onboarding</span>}
            </p>
            <Link href="/coach/clients/new" className="rounded-lg bg-navy px-3 py-2 text-sm font-medium text-white">
              Add client
            </Link>
          </div>
        }
      />

      <Link href="/coach/app-feedback" className="mb-4 flex items-center justify-between rounded-2xl border border-amber/50 bg-amber-tint px-4 py-3 text-sm">
        <span><b className="text-ink">App feedback (beta)</b> <span className="text-ink/80">· {appFeedback ?? 0} response{appFeedback === 1 ? "" : "s"}</span></span>
        <span className="font-medium text-navy">Open →</span>
      </Link>

      {toReview.length > 0 && (
        <Card className="mb-4">
          <SectionTitle aside={<span className="text-xs text-muted">Drafted by AI, not yet published</span>}>Drafts to review</SectionTitle>
          <ul className="divide-y divide-line">
            {toReview.map((d) => (
              <li key={d.id} className="py-2">
                <Link
                  href={
                    d.kind === "weekly_summary" ? `/coach/clients/${d.client_id}?tab=progress&week=${d.weeks?.week_number ?? ""}`
                    : d.kind === "week_plan" ? `/coach/clients/${d.client_id}/weeks/${d.week_id}`
                    : `/coach/clients/${d.client_id}?tab=athlete`
                  }
                  className="font-semibold text-navy hover:underline"
                >
                  {d.clients?.name}
                </Link>
                <span className="text-sm text-ink"> · {d.kind === "weekly_summary" ? `Week ${d.weeks?.week_number} progress note` : d.kind === "week_plan" ? `Week ${d.weeks?.week_number} plan (AI-reviewed draft)` : "4-week review"}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {push.length > 0 && (
        <Card className="mb-4">
          <SectionTitle aside={<span className="text-xs text-muted">Worked out from their logs, check-ins and calls</span>}>Needs a push</SectionTitle>
          <ul className="divide-y divide-line">
            {push.map((f) => (
              <li key={f.clientId} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:gap-4">
                <Link href={`/coach/clients/${f.clientId}`} className="w-44 shrink-0 font-semibold text-navy hover:underline">{f.name}</Link>
                <span className="text-sm text-ink">{f.signals.join(" · ")}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {clients.length === 0 ? (
        <Card className="text-center text-sm text-muted">No clients yet. They&apos;re imported in Phase 3.</Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-line bg-paper text-xs uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-4 py-2 font-semibold">Client</th>
                  <th className="px-4 py-2 font-semibold">Status</th>
                  <th className="px-4 py-2 font-semibold">Week</th>
                  <th className="px-4 py-2 font-semibold">Phase</th>
                  <th className="px-4 py-2 font-semibold">Nutrition</th>
                  <th className="px-4 py-2 font-semibold">Paid till</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {clients.map((c) => {
                  const s = STATUS[c.status] ?? { label: c.status, tone: "muted" as const };
                  const overdue = c.paid_till !== null && c.paid_till < today;
                  return (
                    <tr key={c.id}>
                      <td className="px-4 py-3">
                        <Link href={`/coach/clients/${c.id}`} className="font-semibold text-navy hover:underline">
                          {c.name}
                        </Link>
                        <p className="text-xs text-muted">
                          {c.email ?? "no email"}
                          {!c.auth_user_id && c.email ? " · not signed in yet" : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3"><Pill tone={s.tone}>{s.label}</Pill></td>
                      <td className="px-4 py-3 text-ink">{c.current_week ?? "—"}</td>
                      <td className="px-4 py-3 text-ink">{c.phase ?? "—"}</td>
                      <td className="px-4 py-3 text-ink">{c.nutrition_phase ?? "—"}</td>
                      <td className={`px-4 py-3 ${overdue ? "font-semibold text-[#9A5419]" : "text-ink"}`}>
                        {fmtDate(c.paid_till)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

    </>
  );
}
