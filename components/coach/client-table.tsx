import Link from "next/link";
import type { ReactNode } from "react";
import { Pill } from "@/components/ui";
import { STATUS_LABEL, isOnboarding } from "@/lib/status";
import { niceDate, relDay, daysFrom } from "@/lib/dates";
import type { PlanRow } from "@/lib/plan-status";
import { termsCurrent } from "@/lib/terms";
import { needsGuardian } from "@/lib/guardian";

export type Row = {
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
  training_status: string | null;
  subscription_status: string | null;
};

export type Sort = "name" | "week" | "due" | "paid";
export const SORTS: [Sort, string][] = [["name", "Name"], ["week", "Week"], ["due", "Plan due"], ["paid", "Paid till"]];
// The direction each sort starts in: A–Z, highest week first, soonest plan first, soonest renewal first
export const FIRST_DIR: Record<Sort, "asc" | "desc"> = { name: "asc", week: "desc", due: "asc", paid: "asc" };

// Tag colours copied from the ClickUp Subscribers list, so the table reads the same
const TAG: Record<string, string> = {
  "Muscular Endurance": "#30a46c", Hypertrophy: "#ffc53d", Strength: "#f76808", Rehab: "#b6b6ff", Maintenance: "#aec0f5",
  "Calorie Deficit": "#e5484d", "Calorie Surplus": "#30a46c",
  Beginner: "#30a46c", Intermediate: "#ffc53d", Advanced: "#f76808",
  Active: "#12a594", Paused: "#ffc53d", Cancelled: "#e5484d", Halted: "#b6b6ff", "Manual UPI": "#5f55ee",
};
const LIGHT = new Set(["#ffc53d", "#b6b6ff", "#aec0f5"]);

// Laptop and iPad: one row per client, like the ClickUp list view. Phones get the cards.
export default function ClientTable({ list, plans, today, sort, dir }: { list: Row[]; plans: Map<string, PlanRow>; today: string; sort: Sort; dir: "asc" | "desc" }) {
  const head = (label: string, k?: Sort) => {
    if (!k) return <th className="whitespace-nowrap px-2.5 py-2 text-left font-medium">{label}</th>;
    const on = k === sort;
    const next = on ? (dir === "asc" ? "desc" : "asc") : FIRST_DIR[k];
    return (
      <th className="whitespace-nowrap px-2.5 py-2 text-left font-medium" aria-sort={on ? (dir === "asc" ? "ascending" : "descending") : undefined}>
        <Link href={`/coach/clients?sort=${k}&dir=${next}`} replace scroll={false} className={on ? "text-ink" : "hover:text-ink"}>
          {label}
          <span className={`ml-1 ${on ? "" : "opacity-0"}`}>{on && dir === "desc" ? "↓" : "↑"}</span>
        </Link>
      </th>
    );
  };
  return (
    <div data-wide className="hidden overflow-x-auto rounded-2xl border border-line bg-white md:block">
      <table className="w-full min-w-[860px] border-collapse text-sm">
        <thead className="border-b border-line text-xs text-muted">
          <tr>
            <th className="sticky left-0 z-10 border-r border-line bg-white px-3 py-2 text-left font-medium">
              <Link href={`/coach/clients?sort=name&dir=${sort === "name" && dir === "asc" ? "desc" : "asc"}`} replace scroll={false} className={sort === "name" ? "text-ink" : "hover:text-ink"}>
                Name<span className={`ml-1 ${sort === "name" ? "" : "opacity-0"}`}>{sort === "name" && dir === "desc" ? "↓" : "↑"}</span>
              </Link>
            </th>
            {head("Week", "week")}
            {head("Plan due", "due")}
            {head("Phase")}
            {head("Nutrition")}
            {head("Level")}
            {head("Subscription")}
            {head("Paid till", "paid")}
          </tr>
        </thead>
        <tbody>
          {list.map((c) => {
            const href = `/coach/clients/${c.id}`;
            const active = c.status === "active";
            const overdue = c.paid_till !== null && c.paid_till < today && active;
            const cell = (children: ReactNode, cls = "") => (
              <td className={`border-b border-line p-0 group-last:border-0 ${cls}`}>
                <Link href={href} tabIndex={-1} className="block whitespace-nowrap px-2.5 py-2.5">
                  {children}
                </Link>
              </td>
            );
            return (
              <tr key={c.id} className="group hover:bg-paper">
                <td className="sticky left-0 z-10 border-b border-r border-line bg-white p-0 group-last:border-b-0 group-hover:bg-paper">
                  <Link href={href} className="block w-[200px] max-w-[220px] px-3 py-2">
                    <span className="block truncate font-semibold text-ink">{c.name}</span>
                    <span className="block truncate text-xs">
                      <AppState c={c} />
                    </span>
                  </Link>
                </td>
                {cell(active && c.current_week ? <><span className="tabular-nums text-ink">{c.current_week}</span><WeekDone p={plans.get(c.id)} /></> : <Dash />)}
                {cell(active ? <PlanCell p={plans.get(c.id)} today={today} /> : !active && c.status !== "paused" ? <Pill tone={isOnboarding(c.status) ? "amber" : "muted"}>{STATUS_LABEL[c.status] ?? c.status}</Pill> : <Dash />)}
                {cell(<Tag v={c.phase} />)}
                {cell(<Tag v={c.nutrition_phase} />)}
                {cell(<Tag v={c.training_status} />)}
                {cell(<Tag v={c.subscription_status} />)}
                {cell(
                  c.paid_till ? (
                    <span className={overdue ? "font-semibold text-[#9A5419]" : "text-ink"}>
                      {niceDate(c.paid_till, { weekday: false })}
                      {overdue && <span className="block text-[11px] font-medium">Overdue</span>}
                    </span>
                  ) : (
                    <Dash />
                  )
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const Dash = () => <span className="text-muted">–</span>;

/** The client marked their current week finished ("I'm done with this week") */
export function WeekDone({ p }: { p: PlanRow | undefined }) {
  const day = (at: string) => new Date(at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  if (p?.live?.completedAt) return <span className="block text-[11px] font-semibold text-done" title={`Week ${p.live.week_number} marked finished ${day(p.live.completedAt)}`}>✓ Finished {day(p.live.completedAt)}</span>;
  if (p?.prev?.completedAt) return <span className="block text-[11px] text-done" title={`Week ${p.prev.week_number} marked finished ${day(p.prev.completedAt)}`}>✓ W{p.prev.week_number} finished</span>;
  return null;
}

// A ClickUp-style dropdown tag; unknown values show as plain grey
function Tag({ v }: { v: string | null }) {
  if (!v) return <Dash />;
  const bg = TAG[v];
  return (
    <span
      className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${bg ? (LIGHT.has(bg) ? "text-ink" : "text-white") : "bg-paper text-ink"}`}
      style={bg ? { background: bg } : undefined}
    >
      {v}
    </span>
  );
}

// Whether they can use the app yet (shown under the name)
function AppState({ c }: { c: Row }) {
  if (c.app_access === false) return <span className="text-muted">Not on the app</span>;
  if (!c.auth_user_id) return c.email ? <span className="text-[#9A5419]">Not signed in yet</span> : null;
  if (!termsCurrent(c.terms_version)) return <span className="text-[#9A5419]">Terms not accepted yet</span>;
  if (needsGuardian(c)) return <span className="text-[#9A5419]">Guardian consent needed</span>;
  return <span className="text-muted">On the app</span>;
}

// Plan due, compact: the day, then what still needs doing
function PlanCell({ p, today }: { p: PlanRow | undefined; today: string }) {
  if (!p) return <span className="text-xs text-muted">In sheets</span>;
  if (!p.due) return <span className="text-xs font-semibold text-[#9A5419]">No plan yet</span>;
  const n = daysFrom(p.due, today);
  const day = Math.abs(n) <= 1 ? relDay(p.due, today) : niceDate(p.due);
  const late = p.state === "build" || (p.state === "draft" && n <= 1);
  const what = p.state === "draft" ? "Draft to approve" : p.state === "build" ? "To build" : null;
  return (
    <span className={late ? "font-semibold text-[#9A5419]" : "text-ink"}>
      {n < 0 ? "Was due " : ""}
      {day}
      {what && <span className={`block text-[11px] ${late ? "font-medium" : "text-muted"}`}>{what}</span>}
    </span>
  );
}

