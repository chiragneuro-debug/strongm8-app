"use client";

// "About you" (2026-12-03): the registration form and the health
// questionnaire in one, each thing asked once. Saves on this phone as they go.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { submitAboutYou } from "@/app/actions/onboarding";
import type { ParqAnswers } from "@/app/actions/assessments";
import { ABOUT_QUESTIONS, HEALTH_OTHER, type Q } from "@/lib/registration";
import { ParqFields } from "./parq-form";
import { MAIN } from "@/lib/parq-questions";
import AutoTextarea from "@/components/auto-textarea";

const input = "mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-base font-normal outline-none focus:border-navy";
const DRAFT = "sm8-onb-about";

function Question({ q, n, value, set }: { q: Q; n: number; value: string; set: (v: string) => void }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <label className="block text-[15px] font-medium text-ink" htmlFor={`q-${q.key}`}>
        {n}. {q.label}
        {q.required && <span className="text-[#9A5419]"> *</span>}
      </label>
      {q.kind === "text" && (
        <input id={`q-${q.key}`} className={input} type={q.type ?? "text"} inputMode={q.type === "number" ? "numeric" : undefined} required={q.required} value={value} onChange={(e) => set(e.target.value)} />
      )}
      {q.kind === "area" && <AutoTextarea id={`q-${q.key}`} className={input} rows={3} required={q.required} value={value} onChange={(e) => set(e.target.value)} />}
      {q.kind === "choice" && (
        <div className="mt-2 flex flex-col gap-1.5" role="radiogroup">
          {[...(q.options ?? []), ...(q.other ? ["Other"] : [])].map((o) => {
            const isOther = o === "Other";
            const chosen = isOther ? !!value && !(q.options ?? []).includes(value) : value === o;
            return (
              <label key={o} className={`flex items-center gap-2 rounded-xl px-3 py-2 text-[15px] ${chosen ? "bg-navy-tint ring-1 ring-navy/40" : "bg-paper"}`}>
                <input type="radio" name={q.key} checked={chosen} onChange={() => set(isOther ? "Other: " : o)} />
                {o}
              </label>
            );
          })}
          {q.other && value?.startsWith("Other") && (
            <input className={input} placeholder="Please describe" value={value.replace(/^Other:?\s?/, "")} onChange={(e) => set(`Other: ${e.target.value}`)} />
          )}
        </div>
      )}
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="mt-2">
        <h2 className="text-lg font-bold text-ink">{title}</h2>
        {hint && <p className="text-sm text-muted">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export default function AboutYouForm({ initial }: { initial: { name: string; email: string; phone: string; goals?: string } }) {
  const router = useRouter();
  const [a, setA] = useState<Record<string, string>>(initial);
  const [main, setMain] = useState<ParqAnswers["main"]>({});
  const [fu, setFu] = useState<Record<string, boolean>>({});
  const [decl, setDecl] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: string) => (v: string) => setA((x) => ({ ...x, [k]: v }));

  // A half-filled form survives closing the app
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT) ?? "null");
      if (d?.a) setA({ ...initial, ...d.a });
      if (d?.main) setMain(d.main);
      if (d?.fu) setFu(d.fu);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT, JSON.stringify({ a, main, fu }));
    } catch {}
  }, [a, main, fu]);

  const healthAnswered = MAIN.every((m) => main[m.key] !== undefined);
  let n = 0;

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!healthAnswered) return setError("Please answer every health question (yes or no).");
        if (!decl) return setError("Please tick the declaration at the end.");
        setBusy(true);
        setError(null);
        try {
          await submitAboutYou({ answers: a, parq: { main, followups: fu, declaration: decl } });
          localStorage.removeItem(DRAFT);
          router.refresh();
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
          setBusy(false);
        }
      }}
    >
      <Section title="Your details" hint="Check these are right.">
        <div className="grid gap-3 rounded-2xl border border-line bg-white p-4">
          {([["name", "Full name", "text"], ["email", "Email", "email"], ["phone", "Phone (with country code)", "tel"]] as const).map(([k, l, t]) => (
            <label key={k} className="text-sm font-medium text-ink">
              {l} <span className="text-[#9A5419]">*</span>
              <input className={input} type={t} required value={a[k] ?? ""} onChange={(e) => set(k)(e.target.value)} />
            </label>
          ))}
        </div>
      </Section>

      <Section title="Your day, your goals and your training">
        {ABOUT_QUESTIONS.map((q) => (
          <Question key={q.key} q={q} n={++n} value={a[q.key] ?? ""} set={set(q.key)} />
        ))}
      </Section>

      <Section title="Your health" hint="Answer honestly. A “yes” doesn’t stop you training: it means I’ll check a few things with you first.">
        <ParqFields main={main} setMain={setMain} fu={fu} setFu={setFu} />
        <Question q={HEALTH_OTHER} n={MAIN.length + 1} value={a.health_other ?? ""} set={set("health_other")} />
      </Section>

      <label className="mt-2 flex items-start gap-2 rounded-2xl bg-paper p-4 text-sm text-ink">
        <input type="checkbox" className="mt-0.5" checked={decl} onChange={(e) => setDecl(e.target.checked)} />
        I&apos;ve answered every question honestly, and I&apos;ll tell Chirag if my health changes.
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button disabled={busy} className="rounded-xl bg-navy py-3 text-base font-semibold text-white disabled:opacity-60">
        {busy ? "Sending…" : "Send"}
      </button>
      <p className="text-center text-xs text-muted">It saves on this phone as you go, so you can finish later.</p>
    </form>
  );
}
