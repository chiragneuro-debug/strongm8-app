import LoginForm from "./login-form";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6">
      <div className="w-full max-w-sm">
        <h1 className="mb-1 text-center text-2xl font-semibold text-ink">
          StrongM8
        </h1>
        <p className="mb-8 text-center text-sm text-ink/60">
          Sign in to see this week&apos;s plan.
        </p>
        <LoginForm />
      </div>
    </main>
  );
}
