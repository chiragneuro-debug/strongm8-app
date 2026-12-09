import Logo from "@/components/brand/logo";
import { createAdminClient } from "@/lib/supabase/admin";
import { INVITE_HOURS, hoursLeft, positionOf, waitEstimate, waitlistSettings } from "@/lib/waitlist-queue";

export const metadata = { title: "Your place on the StrongM8 waitlist" };
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Public, reached from the link in their confirmation email. The address is the
// lead's own id, which nobody else knows. It shows only their own place.
export default async function PlacePage({ params }: { params: { id: string } }) {
  const admin = UUID.test(params.id) ? createAdminClient() : null;
  const { data: lead } = admin
    ? await admin.from("waitlist_leads").select("name, status, created_at, signed_up_at, invite_expires_at").eq("id", params.id).maybeSingle()
    : { data: null };
  let body: React.ReactNode;
  if (!admin || !lead) {
    body = <p className="text-sm text-muted">We couldn&apos;t find that place. If you joined the waitlist, use the link in the email we sent you.</p>;
  } else if (lead.status === "new") {
    const position = await positionOf(admin, lead.created_at as string);
    const settings = await waitlistSettings(admin);
    const est = await waitEstimate(admin, position, settings.days_per_spot);
    body = (
      <>
        <p className="text-4xl font-bold text-ink">#{position}</p>
        <p className="text-sm text-muted">your place in the queue</p>
        {est && <p className="mt-3 text-sm text-ink/80">Rough wait: <b>{est.text}</b>. An estimate, not a promise.</p>}
        <p className="mt-3 text-sm text-ink/80">I&apos;ll message you on WhatsApp when it&apos;s your turn. You&apos;ll then have {INVITE_HOURS} hours to sign in to the app and pay the onboarding fee.</p>
      </>
    );
  } else if (lead.status === "approved" && !lead.signed_up_at && lead.invite_expires_at && Date.parse(lead.invite_expires_at as string) > Date.now()) {
    body = (
      <>
        <p className="font-semibold text-ink">It&apos;s your turn!</p>
        <p className="mt-2 text-sm text-ink/80">Open the StrongM8 app and sign in with your email and pay the onboarding fee within the next {hoursLeft(lead.invite_expires_at as string)} hours to keep your place.</p>
      </>
    );
  } else if (lead.status === "approved") {
    body = <p className="text-sm text-ink/80">You&apos;re in: your onboarding fee is paid. Open the StrongM8 app and sign in with your email.</p>;
  } else if (lead.status === "expired") {
    body = (
      <>
        <p className="font-semibold text-ink">The sign-up window has closed</p>
        <p className="mt-2 text-sm text-ink/80">Your {INVITE_HOURS} hours to pay the onboarding fee ran out, so the place went to the next person. You&apos;re welcome to join the waitlist again.</p>
        <a href="/join" className="mt-4 inline-block rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white">Join the waitlist again</a>
      </>
    );
  } else {
    body = <p className="text-sm text-muted">This place is no longer on the waitlist. Please message Chirag if you have questions.</p>;
  }
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-4 py-10">
      <div className="mb-6"><Logo size="lg" /></div>
      <h1 className="mb-4 text-2xl font-bold tracking-tight text-ink">Your place on the waitlist</h1>
      <div className="rounded-2xl border border-line bg-white p-5">{body}</div>
    </main>
  );
}
