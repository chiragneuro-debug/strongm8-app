"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { submitRegistration } from "@/app/actions/onboarding";

import { QUESTIONS } from "@/lib/registration";

const input = "mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-base font-normal outline-none focus:border-navy";

export default function RegistrationForm({ initial }: { initial: Record<string, string> }) {
  const router = useRouter();
  const [a, setA] = useState<Record<string, string>>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: string, v: string) => setA((x) => ({ ...x, [k]: v }));

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await submitRegistration(a);
          router.refresh();
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      {QUESTIONS.map((q, i) => (
        <div key={q.key} className="rounded-2xl border border-line bg-white p-4">
          <label className="block text-[15px] font-medium text-ink" htmlFor={`q-${q.key}`}>
            {i + 1}. {q.label}
            {q.required && <span className="text-[#9A5419]"> *</span>}
          </label>
          {q.kind === "text" && (
            <input
              id={`q-${q.key}`}
              className={input}
              type={q.type ?? "text"}
              inputMode={q.type === "number" ? "numeric" : undefined}
              required={q.required}
              value={a[q.key] ?? ""}
              onChange={(e) => set(q.key, e.target.value)}
            />
          )}
          {q.kind === "area" && <textarea id={`q-${q.key}`} className={input} rows={3} required={q.required} value={a[q.key] ?? ""} onChange={(e) => set(q.key, e.target.value)} />}
          {q.kind === "choice" && (
            <div className="mt-2 flex flex-col gap-1.5" role="radiogroup">
              {[...(q.options ?? []), ...(q.other ? ["Other"] : [])].map((o) => {
                const isOther = o === "Other";
                const chosen = isOther ? !!a[q.key] && !(q.options ?? []).includes(a[q.key]) : a[q.key] === o;
                return (
                  <label key={o} className={`flex items-center gap-2 rounded-xl px-3 py-2 text-[15px] ${chosen ? "bg-navy-tint ring-1 ring-navy/40" : "bg-paper"}`}>
                    <input type="radio" name={q.key} checked={chosen} onChange={() => set(q.key, isOther ? "Other: " : o)} />
                    {o}
                  </label>
                );
              })}
              {q.other && a[q.key]?.startsWith("Other") && (
                <input className={input} placeholder="Please describe" value={a[q.key].replace(/^Other:?\s?/, "")} onChange={(e) => set(q.key, `Other: ${e.target.value}`)} />
              )}
            </div>
          )}
        </div>
      ))}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button disabled={busy} className="rounded-xl bg-navy py-3 text-base font-semibold text-white disabled:opacity-60">{busy ? "Sending…" : "Submit registration"}</button>
    </form>
  );
}
