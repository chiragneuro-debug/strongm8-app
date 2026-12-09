"use client";

import { useCallback, useRef, useState } from "react";
import Turnstile, { TURNSTILE_KEY, type TurnstileHandle } from "@/components/turnstile";
import { createClient } from "@/lib/supabase/client";

// Sign in with Apple: on once it's set up in Apple Developer and Supabase
// (NATIVE-APPS.md). The App Store requires it alongside Google sign-in.
const APPLE = process.env.NEXT_PUBLIC_APPLE_SIGNIN === "on";

function AppleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 384 512" aria-hidden="true" fill="currentColor">
      <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z" />
    </svg>
  );
}

export default function LoginForm({ initialError }: { initialError?: string }) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">(
    initialError ? "error" : "idle"
  );
  const [error, setError] = useState<string | null>(initialError ?? null);
  // Password sign-in: only for accounts given a password (e.g. the payment
  // provider's review account). Everyone else uses Google or an email link.
  const [withPassword, setWithPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);

  const [captcha, setCaptcha] = useState<string | null>(null);
  const captchaRef = useRef<TurnstileHandle>(null);
  const onCaptcha = useCallback((t: string | null) => setCaptcha(t), []);
  const needCaptcha = !!TURNSTILE_KEY && !captcha;

  const redirectTo = () => `${window.location.origin}/auth/callback`;

  async function handleGoogle() {
    return oauth("google");
  }

  async function oauth(provider: "google" | "apple") {
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: redirectTo() },
    });
    if (error) {
      setStatus("error");
      setError(error.message);
    }
  }

  async function handleEmail(e: React.FormEvent) {
    e.preventDefault();
    setStatus("sending");
    setError(null);

    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: redirectTo(), shouldCreateUser: true, captchaToken: captcha ?? undefined },
    });

    captchaRef.current?.reset();
    if (error) {
      setStatus("error");
      setError(error.message);
      return;
    }
    setStatus("sent");
  }

  async function handlePassword(e: React.FormEvent) {
    e.preventDefault();
    setStatus("sending");
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken: captcha ?? undefined } });
    captchaRef.current?.reset();
    if (error) {
      setStatus("error");
      setError("That email and password don't match.");
      return;
    }
    await supabase.rpc("link_account");
    window.location.href = "/";
  }

  // The 6-digit code in the email: works even when the link opens in another
  // browser (e.g. Mail opens Safari, not the app on the Home Screen).
  async function handleCode(e: React.FormEvent) {
    e.preventDefault();
    setChecking(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.verifyOtp({ email, token: code.trim(), type: "email" });
    if (error) {
      setChecking(false);
      setError("That code didn't work. Check it, or ask for a new email.");
      return;
    }
    await supabase.rpc("link_account");
    window.location.href = "/";
  }

  if (status === "sent") {
    return (
      <div className="rounded-2xl border border-line bg-white p-5 text-center">
        <p className="font-medium text-ink">Check your email</p>
        <p className="mt-1 text-sm text-muted">
          We sent a sign-in link to <span className="text-ink">{email}</span>.
          Type the code from the email here, or open the link on this device.
        </p>
        <form onSubmit={handleCode} className="mt-4 flex flex-col gap-2">
          <label htmlFor="code" className="sr-only">Code from the email</label>
          <input
            id="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6,10}"
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            placeholder="Code from the email"
            className="rounded-xl border border-line bg-white px-4 py-3 text-center text-lg tracking-[0.3em] outline-none focus:border-navy"
          />
          <button type="submit" disabled={checking || code.length < 6} className="rounded-xl bg-navy px-4 py-3 text-base font-medium text-white disabled:opacity-60">
            {checking ? "Checking…" : "Sign in"}
          </button>
        </form>
        {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        <button
          onClick={() => { setStatus("idle"); setCode(""); setError(null); }}
          className="mt-4 text-sm text-navy underline underline-offset-2"
        >
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <button
        type="button"
        onClick={handleGoogle}
        className="flex items-center justify-center gap-3 rounded-xl border border-line bg-white px-4 py-3 text-base font-medium text-ink active:bg-paper"
      >
        <GoogleMark />
        Continue with Google
      </button>
      {APPLE && (
        <button
          onClick={() => oauth("apple")}
          className="flex items-center justify-center gap-3 rounded-xl bg-black px-4 py-3 text-base font-medium text-white active:bg-black/80"
        >
          <AppleMark />
          Sign in with Apple
        </button>
      )}
      {APPLE && <p className="-mt-1 text-center text-xs text-muted">With Apple, choose “Share My Email” so we can find your account.</p>}

      <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-muted">
        <span className="h-px flex-1 bg-line" />
        or
        <span className="h-px flex-1 bg-line" />
      </div>

      <form onSubmit={handleEmail} className="flex flex-col gap-3">
        <label className="text-sm font-medium text-ink" htmlFor="email">
          Email
        </label>
        <input
          id="email"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="rounded-xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-navy"
        />
        <Turnstile ref={captchaRef} onToken={onCaptcha} />
        <button
          type="submit"
          disabled={status === "sending" || needCaptcha}
          className="rounded-xl bg-navy px-4 py-3 text-base font-medium text-white disabled:opacity-60"
        >
          {status === "sending" ? "Sending…" : "Email me a sign-in link"}
        </button>
      </form>

      {withPassword ? (
        <form onSubmit={handlePassword} className="flex flex-col gap-3 border-t border-line pt-4">
          <label className="text-sm font-medium text-ink" htmlFor="password">
            Password
          </label>
          <input
            id="password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rounded-xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-navy"
          />
          <button
            type="submit"
            disabled={status === "sending" || !email}
            className="rounded-xl border border-navy px-4 py-3 text-base font-medium text-navy disabled:opacity-60"
          >
            {status === "sending" ? "Signing in…" : "Sign in with password"}
          </button>
        </form>
      ) : (
        <button type="button" onClick={() => setWithPassword(true)} className="text-center text-xs text-muted underline underline-offset-2">
          Have a password? Sign in with it
        </button>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
