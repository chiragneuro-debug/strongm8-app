import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getClientLoggedSets, getCoachClient, getFullWeek, getProgram, getProgramExercises, getTargets, getWeekLogs } from "@/lib/coach";
import { Card, PageHeader, Pill } from "@/components/ui";
import WeekReview from "@/components/coach/week-review";
import Analysis from "@/components/coach/analysis";
import ProgramActions from "@/components/coach/program-actions";
import { ClientDetailsForm, CoachNotes, HealthRegister, TargetsForm, type Note, type Restriction } from "@/components/coach/client-forms";

const TABS = [
  ["week", "This week"],
  ["program", "Program"],
  ["analysis", "Analysis"],
  ["profile", "Notes & details"],
] as const;

const STATUS: Record<string, string> = {
  in_progress: "In progress", at_risk: "At risk", on_hold: "On hold", to_do: "To do", waitlist: "Waitlist", completed: "Completed",
};
const WEEK_STATUS: Record<string, { label: string; tone: "navy" | "amber" | "muted" }> = {
  live: { label: "Live", tone: "navy" },
  draft: { label: "Draft", tone: "amber" },
  pending_approval: { label: "Awaiting approval", tone: "amber" },
};

export default async function CoachClientPage({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string; week?: string } }) {
  const client = await getCoachClient(params.id);
  if (!client) notFound();
  const tab = TABS.some(([k]) => k === searchParams.tab) ? searchParams.tab! : "week";
  const { program, weeks } = await getProgram(client.id);
  const liveWeeks = weeks.filter((w) => w.status === "live");
  const drafts = weeks.filter((w) => w.status !== "live");

  return (
    <>
      <Link href="/coach" className="text-sm font-medium text-navy">← Clients</Link>
      <PageHeader
        title={client.name}
        eyebrow={[client.email ?? "no email", !client.auth_user_id ? "not signed in yet" : null].filter(Boolean).join(" · ")}
        aside={<Pill tone={client.status === "at_risk" ? "amber" : "navy"}>{STATUS[client.status] ?? client.status}</Pill>}
      />
      <div className="-mt-2 mb-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        <span>Week <b className="text-ink">{client.current_week ?? "–"}</b></span>
        <span>Phase <b className="text-ink">{client.phase ?? "–"}</b></span>
        <span>{client.training_status ?? "Level –"}</span>
        <span>Nutrition <b className="text-ink">{client.nutrition_phase ?? "–"}</b></span>
        <span>Paid till <b className="text-ink">{client.paid_till ?? "–"}</b></span>
        {drafts.length > 0 && (
          <Link href={`/coach/clients/${client.id}/weeks/${drafts[drafts.length - 1].id}`} className="font-semibold text-[#9A5419]">
            Draft Week {drafts[drafts.length - 1].week_number} waiting →
          </Link>
        )}
      </div>

      <nav className="mb-5 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map(([k, label]) => (
          <Link
            key={k}
            href={`/coach/clients/${client.id}?tab=${k}`}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${tab === k ? "border-navy text-navy" : "border-transparent text-muted hover:text-ink"}`}
          >
            {label}
          </Link>
        ))}
      </nav>

      {tab === "week" && <WeekTab clientId={client.id} liveWeeks={liveWeeks} selected={searchParams.week} />}
      {tab === "program" && (
        <ProgramTab clientId={client.id} program={program} weeks={weeks} level={client.training_status} />
      )}
      {tab === "analysis" && <AnalysisTab clientId={client.id} weeks={weeks} />}
      {tab === "profile" && <ProfileTab client={client} />}
    </>
  );
}

async function WeekTab({ clientId, liveWeeks, selected }: { clientId: string; liveWeeks: { id: string; week_number: number }[]; selected?: string }) {
  if (!liveWeeks.length) return <Card className="text-sm text-muted">No live weeks yet. Build and approve one in the Program tab.</Card>;
  const current = liveWeeks.find((w) => w.id === selected) ?? liveWeeks[liveWeeks.length - 1];
  const week = await getFullWeek(current.id);
  if (!week) return null;
  const [logs, targets] = await Promise.all([getWeekLogs(clientId, week), getTargets(clientId)]);
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        {liveWeeks.slice(-8).map((w) => (
          <Link
            key={w.id}
            href={`/coach/clients/${clientId}?tab=week&week=${w.id}`}
            className={`rounded-full px-3 py-1 ${w.id === current.id ? "bg-navy text-white" : "bg-white text-muted ring-1 ring-line"}`}
          >
            Week {w.week_number}
          </Link>
        ))}
        <span className="ml-auto text-muted">
          {week.start_date ? `Started ${week.start_date}` : "No start date"} · {week.phase_label}
        </span>
      </div>
      <WeekReview week={week} logs={logs} targets={targets} />
    </>
  );
}

async function ProgramTab({
  clientId,
  program,
  weeks,
  level,
}: {
  clientId: string;
  program: { id: string; current_phase: string | null; days_per_week: number | null } | null;
  weeks: { id: string; week_number: number; status: string; phase_label: string | null; start_date: string | null; template_week: number | null }[];
  level: string | null;
}) {
  const supabase = createClient();
  const { data: templates } = await supabase.from("templates").select("id, name, level, phase, days_per_week").order("level").order("phase");
  const latest = weeks[weeks.length - 1];
  return (
    <div className="flex flex-col gap-4">
      <ProgramActions
        clientId={clientId}
        latestWeek={latest ? { id: latest.id, week_number: latest.week_number, template_week: latest.template_week } : null}
        templates={templates ?? []}
        suggestedLevel={level?.toLowerCase() ?? null}
      />
      <Card className="overflow-hidden p-0">
        <table className="w-full text-left text-sm">
          <thead className="bg-paper text-xs uppercase tracking-wider text-muted">
            <tr>
              <th className="px-4 py-2 font-semibold">Week</th>
              <th className="px-4 py-2 font-semibold">Phase</th>
              <th className="px-4 py-2 font-semibold">Block week</th>
              <th className="px-4 py-2 font-semibold">Starts</th>
              <th className="px-4 py-2 font-semibold">Status</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {[...weeks].reverse().map((w) => {
              const s = WEEK_STATUS[w.status] ?? WEEK_STATUS.draft;
              return (
                <tr key={w.id}>
                  <td className="px-4 py-2.5 font-semibold text-ink">Week {w.week_number}</td>
                  <td className="px-4 py-2.5 text-ink">{w.phase_label ?? "–"}</td>
                  <td className="px-4 py-2.5 text-muted">{w.template_week ? `${w.template_week} of 4` : "–"}</td>
                  <td className="px-4 py-2.5 text-muted">{w.start_date ?? "–"}</td>
                  <td className="px-4 py-2.5"><Pill tone={s.tone}>{s.label}</Pill></td>
                  <td className="px-4 py-2.5 text-right">
                    <Link href={`/coach/clients/${clientId}/weeks/${w.id}`} className="font-medium text-navy">
                      {w.status === "live" ? "View / edit" : "Edit & approve"}
                    </Link>
                  </td>
                </tr>
              );
            })}
            {weeks.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-4 text-muted">
                  {program ? "No weeks yet." : "No program yet."} Start a block from a template above.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

async function AnalysisTab({ clientId, weeks }: { clientId: string; weeks: { id: string; week_number: number; status: string }[] }) {
  const [sessions, sets] = await Promise.all([getProgramExercises(weeks.map((w) => w.id)), getClientLoggedSets(clientId)]);
  if (!weeks.length) return <Card className="text-sm text-muted">No program weeks yet.</Card>;
  return <Analysis weeks={weeks} sessions={sessions} sets={sets} />;
}

async function ProfileTab({ client }: { client: NonNullable<Awaited<ReturnType<typeof getCoachClient>>> }) {
  const supabase = createClient();
  const [{ data: restrictions }, { data: notes }, targets] = await Promise.all([
    supabase.from("health_restrictions").select("id, condition, status, programming_notes, last_confirmed, client_label, client_explanation, show_to_client").eq("client_id", client.id).order("created_at"),
    supabase.from("coach_notes").select("id, kind, body, note_date, source, resolved_at").eq("client_id", client.id).order("note_date", { ascending: false }).order("created_at", { ascending: false }).limit(200),
    getTargets(client.id),
  ]);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="flex flex-col gap-4">
        <HealthRegister clientId={client.id} items={(restrictions ?? []) as Restriction[]} />
        <CoachNotes clientId={client.id} notes={(notes ?? []) as Note[]} />
      </div>
      <div className="flex flex-col gap-4">
        <TargetsForm clientId={client.id} current={targets} />
        <ClientDetailsForm
          client={{
            id: client.id, name: client.name, email: client.email, status: client.status, phase: client.phase,
            training_status: client.training_status, nutrition_phase: client.nutrition_phase, paid_till: client.paid_till,
            currency: client.currency, timezone: client.timezone, weight_unit: client.weight_unit,
          }}
        />
      </div>
    </div>
  );
}
