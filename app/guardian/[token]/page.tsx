import Logo from "@/components/brand/logo";
import { guardianRequest } from "@/app/actions/guardian";
import { TERMS_LINKS, TERMS_UPDATED } from "@/lib/terms";
import GuardianConsentForm from "./consent-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Guardian consent · StrongM8", robots: { index: false } };

/** Public page a parent or guardian opens from their one-time link. */
export default async function GuardianPage({ params }: { params: { token: string } }) {
  const req = await guardianRequest(params.token);
  const shell = (body: React.ReactNode) => (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-4 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <Logo />
      {body}
    </main>
  );
  if (!req) {
    return shell(
      <>
        <h1 className="mt-6 text-2xl font-bold tracking-tight text-ink">This link has expired</h1>
        <p className="mt-2 text-[15px] text-ink">It was already used, or it&apos;s more than two weeks old. Ask for a new one from the StrongM8 app, or email admin@strongm8.com.</p>
      </>
    );
  }
  const child = req.childName.trim().split(/\s+/)[0];
  return shell(
    <>
      <h1 className="mt-6 text-2xl font-bold tracking-tight text-ink">Your OK for {child}</h1>
      <p className="mt-2 text-[15px] text-ink">
        {req.childName} has joined StrongM8, online strength and fitness coaching run by Chirag. As {child} is under 18, a parent or legal guardian needs to agree to our terms on their behalf.
      </p>

      <section className="mt-5 rounded-2xl border border-line bg-white p-4 text-sm text-ink">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">What this means</p>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-4">
          <li>Chirag writes {child}&apos;s training plan each week, and {child} logs workouts, body weight and how they&apos;re feeling in the app.</li>
          <li>To coach safely we keep personal and health details: date of birth, injuries and pain, test results, and any medical details {child} shares. They&apos;re used only to coach {child}, never for advertising or tracking.</li>
          <li>It&apos;s fitness coaching, not medical advice. Tell Chirag about any health condition, and see a doctor for medical concerns.</li>
          <li>You can withdraw consent, or ask us to delete {child}&apos;s data, any time by emailing admin@strongm8.com. Without the details we need to coach safely, coaching stops.</li>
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

      <GuardianConsentForm token={params.token} child={child} initial={{ name: req.guardianName, relationship: req.relationship }} />
    </>
  );
}
