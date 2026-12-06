import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { STATUS_LABEL } from "@/lib/status";
import { niceDate } from "@/lib/dates";
import { waLink, waNumber } from "@/lib/wa";
import { GUIDE_URL, moveMessage } from "@/lib/move-invite";
import InviteButton from "./invite-button";

export const dynamic = "force-dynamic";

type Row = {
  id: string; name: string; email: string | null; phone: string | null; status: string; current_week: number | null;
  auth_user_id: string | null; app_invite_sent_at: string | null; onboarding: { assessment_deadline: string | null; labs_at: string | null } | null;
};

// Moving everyone from Google Sheets to the app (Chirag, 6 Dec 2026): one
// WhatsApp message per client with the install guide and their sign-in email.
export default async function InvitePage() {
  const sb = createClient();
  const { data, error } = await sb
    .from("clients")
    .select("id, name, email, phone, status, current_week, auth_user_id, app_invite_sent_at, onboarding ( assessment_deadline, labs_at )")
    .eq("app_access", true)
    .not("status", "in", "(waitlisted,completed,cancelled)")
    .order("name");
  if (error) {
    return (
      <>
        <PageHeader title="Invite to the app" eyebrow="Clients" />
        <Card><p className="text-sm text-ink">This page needs a small database update first: run <b>supabase/migrations/0033_app_invite.sql</b> in Supabase.</p></Card>
      </>
    );
  }
  const rows = (data ?? []) as unknown as Row[];
  const out = rows.filter((c) => !c.auth_user_id);
  const toSend = out.filter((c) => !c.app_invite_sent_at);
  const sent = out.filter((c) => c.app_invite_sent_at);
  const signedIn = rows.length - out.length;

  const item = (c: Row) => {
    const digits = waNumber(c.phone);
    const text = moveMessage({ name: c.name, email: c.email, status: c.status, current_week: c.current_week, deadline: c.onboarding?.assessment_deadline, labsDone: !!c.onboarding?.labs_at });
    return (
      <li key={c.id} className="flex flex-col gap-2 px-4 py-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <Link href={`/coach/clients/${c.id}`} className="font-semibold text-ink">{c.name}</Link>
          <span className="text-sm text-muted">
            {STATUS_LABEL[c.status] ?? c.status}
            {c.status === "active" && c.current_week ? ` · Week ${c.current_week}` : ""}
            {c.app_invite_sent_at ? ` · sent ${niceDate(c.app_invite_sent_at.slice(0, 10), { weekday: false })}` : ""}
          </span>
        </div>
        <p className="break-all text-sm text-muted">{c.email ?? "No email"}{c.phone ? ` · ${c.phone}` : ""}</p>
        {digits && c.email ? (
          <InviteButton clientId={c.id} href={waLink(digits, text)} sent={!!c.app_invite_sent_at} />
        ) : (
          <p className="text-sm text-[#9A5419]">
            {c.email ? "No phone number." : "No email to sign in with."} Add it on their <Link href={`/coach/clients/${c.id}?tab=profile&view=details`} className="font-semibold text-navy">profile</Link> first.
          </p>
        )}
        <details className="text-sm">
          <summary className="cursor-pointer text-navy">See the message</summary>
          <p className="mt-2 whitespace-pre-wrap rounded-xl bg-paper p-3 text-[13px] leading-snug text-ink/85">{text}</p>
        </details>
      </li>
    );
  };

  return (
    <>
      <Link href="/coach/clients" className="text-sm text-navy">← Clients</Link>
      <PageHeader title="Invite to the app" eyebrow={`${toSend.length} to send · ${sent.length} sent · ${signedIn} signed in`} />
      <div className="flex flex-col gap-5">
        <p className="text-sm text-ink/85">
          Each button opens WhatsApp with the message filled in: their sign-in email, what&apos;s already in the app for them, and a link to the{" "}
          <a href={GUIDE_URL} target="_blank" rel="noreferrer" className="font-semibold text-navy">install guide (PDF)</a>. WhatsApp links can&apos;t attach a file, so
          the guide goes as a link. Press send in WhatsApp, and they&apos;re ticked off here.
        </p>
        {toSend.length > 0 && (
          <section>
            <SectionTitle>To send ({toSend.length})</SectionTitle>
            <Card className="p-0"><ul className="divide-y divide-line">{toSend.map(item)}</ul></Card>
          </section>
        )}
        {sent.length > 0 && (
          <section>
            <SectionTitle>Sent, not signed in yet ({sent.length})</SectionTitle>
            <Card className="p-0"><ul className="divide-y divide-line">{sent.map(item)}</ul></Card>
          </section>
        )}
        {!out.length && <Card><p className="text-sm text-ink">Everyone on the app has signed in. 🎉</p></Card>}
      </div>
    </>
  );
}
