import { redirect } from "next/navigation";
import Logo from "@/components/brand/logo";
import SignOutButton from "@/components/sign-out-button";
import { getViewer } from "@/lib/auth";
import { TERMS_LINKS, TERMS_UPDATED, TERMS_VERSION } from "@/lib/terms";
import AcceptTerms from "./accept-terms";

export const dynamic = "force-dynamic";

// Only a path inside the app, so the link can't send anyone elsewhere
const safeNext = (n: string | undefined) => (n && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/terms") ? n : "/");

/** Clients agree to the terms before using the app: first sign-in, and whenever they change. */
export default async function TermsPage({ searchParams }: { searchParams: { next?: string } }) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  if (viewer.role === "coach") redirect("/coach");
  if (viewer.role === "none") redirect("/welcome");
  const next = safeNext(searchParams.next);
  if (viewer.client.terms_version === TERMS_VERSION) redirect(next);
  const first = viewer.client.name.trim().split(/\s+/)[0];
  const updated = !!viewer.client.terms_version;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-4 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <Logo />
      <h1 className="mt-6 text-2xl font-bold tracking-tight text-ink">{updated ? "Our terms have changed" : `Welcome, ${first}`}</h1>
      <p className="mt-2 text-[15px] text-ink">
        {updated
          ? "Please read the updated terms and agree to them to keep using StrongM8."
          : "Before you start, please read and agree to StrongM8's terms. It takes a minute, and you only do it once."}
      </p>

      <section className="mt-5 rounded-2xl border border-line bg-white p-4 text-sm text-ink">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">The short version</p>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-4">
          <li>StrongM8 is fitness and wellness coaching. It isn&apos;t medical advice, diagnosis or treatment, so see a doctor for medical concerns and never use the app in an emergency.</li>
          <li>Tell Chirag about any health condition, injury or pain, and stop an exercise if it hurts.</li>
          <li>You&apos;re 18 or over (or a parent or guardian has agreed for you), and the details you give are true.</li>
          <li>Keep your sign-in to yourself. Your plans and videos are for your own use.</li>
          <li>Your data is handled as the Privacy Policy describes, and payments and refunds follow the Refund Policy.</li>
        </ul>
        <p className="mt-3 text-xs text-muted">This summary is for convenience: the full documents below are what you agree to. Last updated {TERMS_UPDATED}.</p>
      </section>

      <ul className="mt-4 flex flex-col divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white text-sm">
        {TERMS_LINKS.map((l) => (
          <li key={l.href}>
            <a href={l.href} target="_blank" rel="noreferrer" className="flex items-center justify-between px-4 py-3 font-medium text-navy">
              {l.label} <span aria-hidden>↗</span>
            </a>
          </li>
        ))}
      </ul>

      <AcceptTerms next={next} />

      <div className="mt-8 text-center text-sm text-muted">
        <p className="mb-2">Not ready? You can sign out and come back later.</p>
        <SignOutButton />
      </div>
    </main>
  );
}
