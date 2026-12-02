import { redirect } from "next/navigation";
import Logo from "@/components/brand/logo";
import SignOutButton from "@/components/sign-out-button";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { TERMS_VERSION, safeNext } from "@/lib/terms";
import { needsGuardian } from "@/lib/guardian";
import { niceDate } from "@/lib/dates";
import GuardianRequestForm from "./request-form";

export const dynamic = "force-dynamic";

/** Under 18: the client names a parent or guardian, who agrees from a link. */
export default async function GuardianWaitPage({ searchParams }: { searchParams: { next?: string } }) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  if (viewer.role === "coach") redirect("/coach");
  if (viewer.role === "none") redirect("/welcome");
  const next = safeNext(searchParams.next);
  if (viewer.client.terms_version !== TERMS_VERSION) redirect(`/terms?next=${encodeURIComponent(next)}`);
  if (!needsGuardian(viewer.client)) redirect(next);

  const admin = createAdminClient();
  const { data: pending } = admin
    ? await admin
        .from("guardian_requests")
        .select("guardian_name, guardian_email, relationship, created_at, expires_at")
        .eq("client_id", viewer.client.id)
        .is("used_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
    : { data: null };
  const renewal = !!viewer.client.guardian_consent_version;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-4 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <Logo />
      <h1 className="mt-6 text-2xl font-bold tracking-tight text-ink">One more step</h1>
      <p className="mt-2 text-[15px] text-ink">
        {renewal
          ? "Our terms have changed, so your parent or guardian needs to agree to them again."
          : "Because you're under 18, a parent or legal guardian needs to agree to StrongM8's terms for you, and say it's OK for us to keep your training and health details."}{" "}
        We&apos;ll send them a link. It takes them a couple of minutes, and the app opens for you as soon as they agree.
      </p>

      {pending && (
        <section className="mt-5 rounded-2xl bg-navy-tint p-4 text-sm text-ink">
          <p className="font-semibold">Waiting for {pending.guardian_name}</p>
          <p className="mt-1 text-muted">
            Link made {niceDate(pending.created_at.slice(0, 10))}
            {pending.guardian_email ? `, sent to ${pending.guardian_email}` : ""}. It works until {niceDate(pending.expires_at.slice(0, 10))}.
          </p>
          <p className="mt-2 text-muted">Once they&apos;ve agreed, pull down or reopen the app.</p>
        </section>
      )}

      <GuardianRequestForm
        again={!!pending}
        initial={pending ? { name: pending.guardian_name, relationship: pending.relationship, email: pending.guardian_email ?? "" } : undefined}
        next={next}
      />

      <p className="mt-6 text-sm text-muted">Easier on a call? Chirag can talk to your parent or guardian and record it for you. Just ask him.</p>

      <div className="mt-8 text-center text-sm text-muted">
        <SignOutButton />
      </div>
    </main>
  );
}
