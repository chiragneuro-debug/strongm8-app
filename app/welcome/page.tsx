import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Logo from "@/components/brand/logo";
import SignOutButton from "@/components/sign-out-button";
import { createAdminClient } from "@/lib/supabase/admin";

// Signed in, but this email isn't on a client or coach record (yet).
export default async function WelcomePage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Try linking again, in case Chirag added this email since they signed in.
  const { data: role } = await supabase.rpc("link_account");
  if (role === "coach") redirect("/coach");
  if (role === "client") redirect("/today");

  // Invited, but the 48 hours ran out before they signed in
  const admin = createAdminClient();
  const { data: last } = admin && user.email
    ? await admin.from("waitlist_leads").select("status, invite_expires_at, signed_up_at").ilike("email", user.email).order("created_at", { ascending: false }).limit(1).maybeSingle()
    : { data: null };
  const closed = !!last && !last.signed_up_at && (last.status === "expired" || (last.status === "approved" && !!last.invite_expires_at && Date.parse(last.invite_expires_at as string) < Date.now()));
  if (closed)
    return (
      <main className="flex min-h-screen flex-col items-center justify-center px-4">
        <div className="w-full max-w-sm rounded-2xl border border-line bg-white p-6 text-center">
          <Logo />
          <p className="mt-4 font-medium text-ink">The sign-up window has closed</p>
          <p className="mt-2 text-sm text-muted">
            Your 48 hours to sign in and pay the onboarding fee with <span className="text-ink">{user.email}</span> ran out, so the place went to the next person. Please join the waitlist again and I&apos;ll message you when
            it&apos;s your turn.
          </p>
          <a href="/join" className="mt-4 inline-block rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white">Join the waitlist again</a>
          <div className="mt-6">
            <SignOutButton />
          </div>
        </div>
      </main>
    );

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-white p-6 text-center">
        <Logo />
        <p className="mt-4 font-medium text-ink">You&apos;re not on the list yet</p>
        <p className="mt-2 text-sm text-muted">
          You&apos;re signed in as <span className="text-ink">{user.email}</span>, but that email hasn&apos;t been approved yet. If you&apos;ve joined the
          waitlist, Chirag will message you on WhatsApp when a spot opens: sign in with the same email then.
        </p>
        <a href="/join" className="mt-4 inline-block rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white">Join the waitlist</a>
        <p className="mt-3 text-xs text-muted">Already a client? Ask Chirag to check the email on your profile, then refresh this page.</p>
        <div className="mt-6">
          <SignOutButton />
        </div>
      </div>
    </main>
  );
}
