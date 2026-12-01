import Logo from "@/components/brand/logo";
import LoginForm from "./login-form";

const ERRORS: Record<string, string> = {
  auth: "That sign-in link didn't work. It may have expired, or been opened in a different browser from the one you asked for it in. Ask for a new one below and type the code from the email into this screen.",
};

export default function LoginPage({
  searchParams,
}: {
  searchParams: { error?: string };
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-2 text-center">
          <Logo size="lg" />
          <p className="text-sm text-muted">
            Your training and check-ins in one place, with your coach a message away.
          </p>
        </div>
        <LoginForm initialError={searchParams.error ? ERRORS[searchParams.error] ?? ERRORS.auth : undefined} />
      </div>
    </main>
  );
}
