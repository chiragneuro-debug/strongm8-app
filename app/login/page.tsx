import Logo from "@/components/brand/logo";
import LoginForm from "./login-form";

const ERRORS: Record<string, string> = {
  auth: "That sign-in link didn't work. It may have expired, or been opened in a different browser from the one you asked for it in. Ask for a new one below and type the code from the email into this screen.",
};

export default function LoginPage({
  searchParams,
}: {
  searchParams: { error?: string; deleted?: string };
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-2 text-center">
          <div className="flex items-center gap-2">
            <Logo size="lg" />
            <span className="rounded-full bg-amber-tint px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#9A5419]">Beta</span>
          </div>
          <p className="text-sm text-muted">
            Your plan, logs and check-ins with your coach, all in one place.
          </p>
        </div>
        {searchParams.deleted && (
          <p role="status" className="mb-4 rounded-xl border border-line bg-white px-4 py-3 text-sm text-ink">
            Your account has been deleted. Thanks for training with StrongM8.
          </p>
        )}
        <LoginForm initialError={searchParams.error ? ERRORS[searchParams.error] ?? ERRORS.auth : undefined} />
      </div>
    </main>
  );
}
