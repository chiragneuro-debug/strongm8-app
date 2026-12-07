import Link from "next/link";
import { cookies } from "next/headers";
import RememberSort from "@/components/coach/remember-sort";
import { STATUS_LABEL, isOnboarding } from "@/lib/status";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Pill } from "@/components/ui";
import { niceDate, relDay, daysFrom } from "@/lib/dates";
import { planStatus, type PlanRow } from "@/lib/plan-status";
import { CAPACITY } from "@/lib/capacity";
import { termsCurrent } from "@/lib/terms";
import { needsGuardian } from "@/lib/guardian";
import ClientTable, { SORTS, FIRST_DIR, WeekDone, type Row, type Sort } from "@/components/coach/client-table";

export const dynamic = "force-dynamic";



// colour: the matching ClickUp status colour, used for the group's heading on bigger screens
const GROUPS: { key: string; title: string; colour: string; test: (s: string) => boolean }[] = [
  { key: "active", title: "Active", colour: "#5f55ee", test: (s) => s === "active" },
  { key: "joining", title: "Onboarding", colour: "#87909e", test: (s) => isOnboarding(s) && s !== "waitlisted" },
  { key: "invited", title: "Invited", colour: "#87909e", test: (s) => s === "waitlisted" },
  { key: "paused", title: "Paused", colour: "#aa8d80", test: (s) => s === "paused" },
  { key: "past", title: "Past clients", colour: "#0f9d9f", test: (s) => s === "completed" || s === "cancelled" },
];


// Every client as a card: who, where they are, and whether they've paid.
export default async function ClientsPage({ searchParams }: { searchParams: { sort?: string; dir?: string } }) {
  const saved = decodeURIComponent(cookies().get("sm8-client-sort")?.value ?? "").split(":");
  const sort: Sort = (SORTS.map(([k]) => k) as string[]).includes(searchParams.sort ?? "") ? (searchParams.sort as Sort) : (SORTS.map(([k]) => k) as string[]).includes(saved[0]) ? (saved[0] as Sort) : "name";
  const dir: "asc" | "desc" = searchParams.sort ? (searchParams.dir === "desc" ? "desc" : searchParams.dir === "asc" ? "asc" : FIRST_DIR[sort]) : saved[0] === sort && (saved[1] === "asc" || saved[1] === "desc") ? saved[1] : FIRST_DIR[sort];
  const sb = createClient();
  const { data } = await sb
    .from("clients")
    .select("id, name, email, status, phase, nutrition_phase, current_week, paid_till, auth_user_id, app_access, terms_version, date_of_birth, guardian_consent_version, training_status, subscription_status")
    .order("name");
  const clients = (data ?? []) as Row[];
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const plans = new Map((await planStatus(today)).map((p) => [p.client.id, p]));
  const active = clients.filter((c) => c.status === "active").length;
  // Name breaks ties; clients without a week or plan date go last either way
  const byName = (a: Row, b: Row) => a.name.localeCompare(b.name);
  const keyOf = (c: Row): number | string | null => {
    if (sort === "week") return c.status === "active" && c.current_week ? c.current_week : null;
    if (sort === "due") {
      const p = c.status === "active" ? plans.get(c.id) : undefined;
      return p ? (p.due ?? "0000-00-00") : null; // "No plan yet" counts as most urgent
    }
    if (sort === "paid") return c.paid_till;
    return null;
  };
  const ordered = (list: Row[]) =>
    sort === "name"
      ? [...list].sort((a, b) => (dir === "asc" ? byName(a, b) : byName(b, a)))
      : [...list].sort((a, b) => {
          const x = keyOf(a), y = keyOf(b);
          if (x === null || y === null) return x === y ? byName(a, b) : x === null ? 1 : -1;
          if (x === y) return byName(a, b);
          return (x < y ? -1 : 1) * (dir === "asc" ? 1 : -1);
        });
  // Who marked their week finished: this week (so far) and last week
  const onAppList = clients.filter((c) => c.status === "active" && plans.has(c.id));
  const onApp = onAppList.length;
  const finished = onAppList.filter((c) => plans.get(c.id)?.live?.completedAt);
  const withPrev = onAppList.filter((c) => plans.get(c.id)?.prev);
  const prevDone = withPrev.filter((c) => plans.get(c.id)!.prev!.completedAt);
  const prevNot = withPrev.filter((c) => !plans.get(c.id)!.prev!.completedAt);
  const notIn = clients.filter((c) => c.app_access && !c.auth_user_id && !["waitlisted", "completed", "cancelled"].includes(c.status)).length;

  return (
    <>
      <PageHeader
        title="Clients"
        eyebrow={`${active} of ${CAPACITY} active`}
        aside={
          <div className="flex flex-wrap justify-end gap-2">
            {notIn > 0 && (
              <Link href="/coach/clients/invite" className="rounded-lg border border-[#1E7A4A] bg-white px-3 py-2 text-sm font-medium text-[#1E7A4A]">
                💬 Invite to the app ({notIn})
              </Link>
            )}
            <Link href="/coach/clients/new" className="rounded-lg bg-navy px-3 py-2 text-sm font-medium text-white">
              Add client
            </Link>
          </div>
        }
      />
      <RememberSort value={`${sort}:${dir}`} />
      {onApp > 0 && (
        <div className="mb-4 grid gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-sm md:grid-cols-2">
          <div>
            <p className="font-semibold text-ink">
              <span className="text-done">✓</span> Finished this week: {finished.length} of {onApp}
            </p>
            {finished.length > 0 ? (
              <NameList list={ordered(finished)} week={(c) => plans.get(c.id)!.live!.week_number} />
            ) : (
              <p className="mt-1 text-xs text-muted">Nobody yet. Clients press &ldquo;I&apos;m done with this week&rdquo; once they&apos;ve logged it all.</p>
            )}
          </div>
          {withPrev.length > 0 && (
            <div>
              <p className="font-semibold text-ink">
                Last week: {prevDone.length} of {withPrev.length} finished
              </p>
              {prevDone.length > 0 && <NameList list={ordered(prevDone)} week={(c) => plans.get(c.id)!.prev!.week_number} />}
              {prevNot.length > 0 && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs text-muted">Didn&apos;t mark it finished ({prevNot.length})</summary>
                  <NameList list={ordered(prevNot)} week={(c) => plans.get(c.id)!.prev!.week_number} muted />
                </details>
              )}
            </div>
          )}
        </div>
      )}
      {clients.length > 0 && (
        <div className="mb-4 flex items-center gap-2 text-sm md:hidden">
          <span className="text-xs text-muted">Sort</span>
          <div className="flex rounded-xl border border-line bg-white p-0.5">
            {SORTS.slice(0, 3).map(([k, label]) => {
              const on = k === sort;
              const next = on ? (dir === "asc" ? "desc" : "asc") : FIRST_DIR[k];
              return (
                <Link
                  key={k}
                  href={`/coach/clients?sort=${k}&dir=${next}`}
                  replace
                  scroll={false}
                  className={`rounded-lg px-3 py-1.5 ${on ? "bg-navy font-medium text-white" : "text-ink"}`}
                  aria-current={on ? "true" : undefined}
                >
                  {label}
                  {on && <span className="ml-1 text-xs">{dir === "asc" ? "↑" : "↓"}</span>}
                </Link>
              );
            })}
          </div>
        </div>
      )}
      {clients.length === 0 && <p className="text-sm text-muted">No clients yet.</p>}
      <div className="flex flex-col gap-5">
        {GROUPS.map((g) => {
          const list = ordered(clients.filter((c) => g.test(c.status)));
          if (!list.length) return null;
          const past = g.key === "past";
          const cards = (
            <ul className="grid gap-2 sm:grid-cols-2 md:hidden">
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
                      {c.status === "active" && <WeekDone p={plans.get(c.id)} />}
                      {c.status === "active" && <NextPlan p={plans.get(c.id)} today={today} />}
                      <p className="flex flex-wrap gap-x-3 text-xs">
                        {c.paid_till && (
                          <span className={overdue ? "font-semibold text-[#9A5419]" : "text-muted"}>
                            {overdue ? "Overdue since" : "Paid till"} {niceDate(c.paid_till, { weekday: false })}
                          </span>
                        )}
                        {c.app_access === false ? <span>Not on the app</span> : !c.auth_user_id ? c.email && <span className="text-[#9A5419]">Not signed in yet</span> : !termsCurrent(c.terms_version) ? <span className="text-[#9A5419]">Terms not accepted yet</span> : needsGuardian(c) && <span className="text-[#9A5419]">Guardian consent needed</span>}
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          );
          const body = (
            <>
              {cards}
              <ClientTable list={list} plans={plans} today={today} sort={sort} dir={dir} />
            </>
          );
          const heading = (
            <>
              <span className="md:hidden">{g.title} ({list.length})</span>
              <span className="hidden items-center gap-2 md:inline-flex">
                <span className="rounded px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white" style={{ background: g.colour }}>
                  {g.title}
                </span>
                <span className="font-normal normal-case tracking-normal text-muted">{list.length}</span>
              </span>
            </>
          );
          return past ? (
            <details key={g.key}>
              <summary className="mb-2 cursor-pointer text-xs font-semibold uppercase tracking-wider text-muted">{heading}</summary>
              {body}
            </details>
          ) : (
            <section key={g.key}>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{heading}</h2>
              {body}
            </section>
          );
        })}
      </div>
    </>
  );
}

// "Next plan Mon 7 Dec", with a nudge when the week still needs building or approving
function NextPlan({ p, today }: { p: PlanRow | undefined; today: string }) {
  if (!p) return null; // not on the app: planned in sheets
  if (!p.due) return <p className="text-xs font-semibold text-[#9A5419]">No plan yet</p>;
  const n = daysFrom(p.due, today);
  const day = Math.abs(n) <= 1 ? relDay(p.due, today) : niceDate(p.due);
  const late = p.state === "build" || (p.state === "draft" && n <= 1);
  const what = p.state === "draft" ? " · draft to approve" : p.state === "build" ? " · to build" : "";
  return (
    <p className={`text-xs ${late ? "font-semibold text-[#9A5419]" : "text-ink"}`}>
      {n < 0 ? "Plan was due" : "Next plan"} {day}
      {what}
    </p>
  );
}

function NameList({ list, week, muted }: { list: Row[]; week: (c: Row) => number; muted?: boolean }) {
  return (
    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
      {list.map((c) => (
        <Link key={c.id} href={`/coach/clients/${c.id}`} className={`font-medium ${muted ? "text-ink" : "text-navy"}`}>
          {c.name} <span className="text-xs font-normal text-muted">W{week(c)}</span>
        </Link>
      ))}
    </p>
  );
}
