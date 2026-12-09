import { createClient } from "@/lib/supabase/server";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { COUNTS_FOR_CAPACITY } from "@/lib/status";
import { CAPACITY, capacityCheck } from "@/lib/capacity";
import CapacityCard from "@/components/coach/capacity-card";
import { LeadActions, WaitlistSettings } from "@/components/coach/waitlist-actions";
import { createAdminClient } from "@/lib/supabase/admin";
import { INVITE_HOURS, waitlistSettings } from "@/lib/waitlist-queue";

export const dynamic = "force-dynamic";

type Lead = { id: string; name: string; email: string; phone: string | null; age: number | null; profession: string | null; city: string | null; goals: string | null; source: string | null; status: string; created_at: string; decided_at: string | null; client_id: string | null; invited_at: string | null; invite_expires_at: string | null; signed_up_at: string | null };

const ago = (iso: string) => {
  const d = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
  return d === 0 ? "today" : d === 1 ? "yesterday" : d < 60 ? `${d} days ago` : `${Math.round(d / 30)} months ago`;
};

export default async function WaitlistPage() {
  const sb = createClient();
  const [{ data: leads }, { data: clients }, capacity] = await Promise.all([
    sb.from("waitlist_leads").select("*").order("created_at").limit(500),
    sb.from("clients").select("id, status"),
    capacityCheck(),
  ]);
  const all = (leads ?? []) as Lead[];
  const waiting = all.filter((l) => l.status === "new");
  const nowMs = Date.now();
  // Approved, not signed in, and the window hasn't ended (or hasn't started yet)
  const openInv = all.filter((l) => l.status === "approved" && !l.signed_up_at && (!l.invite_expires_at || Date.parse(l.invite_expires_at) > nowMs));
  const admin = createAdminClient();
  const settings = admin ? await waitlistSettings(admin) : { max_open_invites: 1, days_per_spot: null };
  const blocked = openInv.length >= settings.max_open_invites
    ? `${openInv.map((l) => l.name).join(" and ")} ${openInv.length === 1 ? "has" : "have"} an open invite. You can approve the next person once ${openInv.length === 1 ? "they sign" : "they've signed"} up or the window closes.`
    : null;
  const left = (iso: string) => {
    const h = Math.max(0, (Date.parse(iso) - nowMs) / 3600000);
    return h >= 1 ? `${Math.floor(h)}h ${Math.round((h % 1) * 60)}m left` : `${Math.max(1, Math.round(h * 60))} min left`;
  };
  const approved = all.filter((l) => ["approved", "expired"].includes(l.status) && !openInv.includes(l)).sort((a, b) => (b.decided_at ?? "").localeCompare(a.decided_at ?? "")).slice(0, 15);
  const statusOf = new Map(((clients ?? []) as { id: string; status: string }[]).map((c) => [c.id, c.status]));
  const active = (clients ?? []).filter((c) => c.status === "active").length;
  const joining = (clients ?? []).filter((c) => COUNTS_FOR_CAPACITY.includes(c.status) && c.status !== "active").length;
  const invited = (clients ?? []).filter((c) => c.status === "waitlisted").length;
  const free = Math.max(0, CAPACITY - active - joining);

  return (
    <>
      <PageHeader title="Waitlist" eyebrow="Oldest first" />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {([["Active", active], ["Onboarding", joining], ["Invited, not paid", invited], [`Free spots (of ${CAPACITY})`, free]] as [string, number][]).map(([k, v]) => (
          <Card key={k}>
            <p className="text-xs text-muted">{k}</p>
            <p className="text-2xl font-bold text-ink">{v}</p>
          </Card>
        ))}
      </div>
      <div className="mb-4">
        <CapacityCard c={capacity} />
      </div>
      <p className="mb-4 text-sm text-muted">
        Sign-up page: <a className="font-medium text-navy" href="/join" target="_blank">app.strongm8.com/join</a> (link your website&apos;s waitlist button here).
        Approving lets them sign in with that email and opens WhatsApp with the invite for you to send. Once you tap “I&apos;ve sent it”, they have {INVITE_HOURS} hours to sign in. You&apos;ll be
        notified when they do, or when the window closes, and can approve the next person.
      </p>
      <Card className="mb-4">
        <SectionTitle>Invites</SectionTitle>
        <WaitlistSettings maxOpen={settings.max_open_invites} daysPerSpot={settings.days_per_spot} />
      </Card>

      {openInv.length > 0 && (
        <Card className="mb-4">
          <SectionTitle aside={<span className="text-xs text-muted">{openInv.length} of {settings.max_open_invites} open</span>}>Open invites</SectionTitle>
          <ul className="divide-y divide-line">
            {openInv.map((l) => (
              <li key={l.id} className="flex flex-col gap-2 py-3 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{l.name}</p>
                  <p className="text-sm text-muted">
                    {l.invited_at && l.invite_expires_at
                      ? `Invited ${ago(l.invited_at)} · ${left(l.invite_expires_at)} to sign in`
                      : "Approved: send the WhatsApp, then tap “I've sent it” to start their 48 hours"}
                  </p>
                </div>
                <LeadActions id={l.id} mode="approved" sent={!!l.invited_at} running={!!l.invite_expires_at} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="mb-4">
        <SectionTitle aside={<span className="text-xs text-muted">{waiting.length} waiting</span>}>Waiting</SectionTitle>
        {waiting.length === 0 ? (
          <p className="text-sm text-muted">Nobody waiting.</p>
        ) : (
          <ol className="divide-y divide-line">
            {waiting.map((l, i) => (
              <li key={l.id} className="flex flex-col gap-2 py-3 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">
                    <span className="mr-2 text-muted">#{i + 1}</span>
                    {l.name}
                    <span className="ml-2 text-xs font-normal text-muted">{ago(l.created_at)}</span>
                  </p>
                  <p className="text-sm text-muted">{[l.age ? `${l.age}` : null, l.profession, l.city].filter(Boolean).join(" · ")}</p>
                  <p className="text-sm text-muted">{l.email}{l.phone ? ` · ${l.phone}` : ""}</p>
                  {l.goals && <p className="mt-1 text-sm text-ink">“{l.goals}”</p>}
                </div>
                <LeadActions id={l.id} mode="new" blocked={blocked} skipped={i} free={free} />
              </li>
            ))}
          </ol>
        )}
      </Card>

      {approved.length > 0 && (
        <Card>
          <SectionTitle>Recently approved</SectionTitle>
          <ul className="divide-y divide-line">
            {approved.map((l) => {
              const st = l.client_id ? statusOf.get(l.client_id) : null;
              const what = l.status === "expired" ? "window closed without signing in" : l.signed_up_at && st === "waitlisted" ? "signed in, hasn't paid yet" : st ?? "–";
              return (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                  <span>
                    <b className="text-ink">{l.name}</b> <span className="text-muted">· approved {l.decided_at ? ago(l.decided_at) : ""} · {what}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
