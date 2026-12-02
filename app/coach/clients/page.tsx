import Link from "next/link";
import { STATUS_LABEL, isOnboarding } from "@/lib/status";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Pill } from "@/components/ui";
import { niceDate } from "@/lib/dates";
import { CAPACITY } from "@/lib/capacity";
import { TERMS_VERSION } from "@/lib/terms";
import { needsGuardian } from "@/lib/guardian";

export const dynamic = "force-dynamic";


type Row = {
  app_access: boolean;
  terms_version: string | null;
  date_of_birth: string | null;
  guardian_consent_version: string | null;
  id: string;
  name: string;
  status: string;
  phase: string | null;
  nutrition_phase: string | null;
  current_week: number | null;
  paid_till: string | null;
  auth_user_id: string | null;
  email: string | null;
};

const GROUPS: { key: string; title: string; test: (s: string) => boolean }[] = [
  { key: "active", title: "Active", test: (s) => s === "active" },
  { key: "joining", title: "Onboarding", test: (s) => isOnboarding(s) && s !== "waitlisted" },
  { key: "invited", title: "Invited", test: (s) => s === "waitlisted" },
  { key: "paused", title: "Paused", test: (s) => s === "paused" },
  { key: "past", title: "Past clients", test: (s) => s === "completed" || s === "cancelled" },
];

// Every client as a card: who, where they are, and whether they've paid.
export default async function ClientsPage() {
  const sb = createClient();
  const { data } = await sb
    .from("clients")
    .select("id, name, email, status, phase, nutrition_phase, current_week, paid_till, auth_user_id, app_access, terms_version, date_of_birth, guardian_consent_version")
    .order("name");
  const clients = (data ?? []) as Row[];
  const today = new Date().toISOString().slice(0, 10);
  const active = clients.filter((c) => c.status === "active").length;

  return (
    <>
      <PageHeader
        title="Clients"
        eyebrow={`${active} of ${CAPACITY} active`}
        aside={
          <Link href="/coach/clients/new" className="rounded-lg bg-navy px-3 py-2 text-sm font-medium text-white">
            Add client
          </Link>
        }
      />
      {clients.length === 0 && <p className="text-sm text-muted">No clients yet.</p>}
      <div className="flex flex-col gap-5">
        {GROUPS.map((g) => {
          const list = clients.filter((c) => g.test(c.status));
          if (!list.length) return null;
          const past = g.key === "past";
          const body = (
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((c) => {
                const overdue = c.paid_till !== null && c.paid_till < today && c.status === "active";
                return (
                  <li key={c.id}>
                    <Link href={`/coach/clients/${c.id}`} className="flex h-full flex-col gap-1 rounded-2xl border border-line bg-white px-4 py-3 active:bg-paper">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-ink">{c.name}</p>
                        {c.status !== "active" && <Pill tone={isOnboarding(c.status) ? "amber" : "muted"}>{STATUS_LABEL[c.status] ?? c.status}</Pill>}
                      </div>
                      <p className="text-sm text-muted">
                        {[c.current_week && c.status === "active" ? `Week ${c.current_week}` : null, c.phase, c.nutrition_phase].filter(Boolean).join(" · ") || "–"}
                      </p>
                      <p className="flex flex-wrap gap-x-3 text-xs">
                        {c.paid_till && (
                          <span className={overdue ? "font-semibold text-[#9A5419]" : "text-muted"}>
                            {overdue ? "Overdue since" : "Paid till"} {niceDate(c.paid_till, { weekday: false })}
                          </span>
                        )}
                        {c.app_access === false ? <span>Not on the app</span> : !c.auth_user_id ? c.email && <span className="text-[#9A5419]">Not signed in yet</span> : c.terms_version !== TERMS_VERSION ? <span className="text-[#9A5419]">Terms not accepted yet</span> : needsGuardian(c) && <span className="text-[#9A5419]">Guardian consent needed</span>}
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          );
          return past ? (
            <details key={g.key}>
              <summary className="mb-2 cursor-pointer text-xs font-semibold uppercase tracking-wider text-muted">
                {g.title} ({list.length})
              </summary>
              {body}
            </details>
          ) : (
            <section key={g.key}>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
                {g.title} ({list.length})
              </h2>
              {body}
            </section>
          );
        })}
      </div>
    </>
  );
}
