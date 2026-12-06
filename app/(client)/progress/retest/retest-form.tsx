"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { submitRetest } from "@/app/actions/progress";
import { Card, SectionTitle } from "@/components/ui";

export type Guide = { equipment?: string; people?: string; how: string; camera?: boolean; guided?: boolean; videoOnly?: boolean };
type Test = { section: string; test_name: string; unit: string | null; last: string | null; lastDate: string | null; guide: Guide };

export default function RetestForm({ tests, today }: { tests: Test[]; today: string }) {
  const router = useRouter();
  const [date, setDate] = useState(today);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const sections = Array.from(new Set(tests.map((t) => t.section)));
  const filled = Object.values(values).filter((v) => v.trim()).length;

  async function submit() {
    setBusy(true);
    setMsg(null);
    try {
      await submitRetest({ testedOn: date, results: tests.map((t) => ({ section: t.section, test_name: t.test_name, unit: t.unit, value: values[`${t.section}|${t.test_name}`] ?? "" })) });
      router.push("/progress/profile");
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <p className="text-sm text-ink">Redo the same tests as last time and fill in your results. Tap <b>How to</b> on any test for what you need and how to do it. Leave the ones you didn&apos;t redo blank. Your last result and its date are shown under each test.</p>
        <label className="mt-3 flex items-center justify-between gap-3 text-sm">
          <span className="font-medium text-ink">Date of testing</span>
          <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className="rounded-lg border border-line px-2 py-1.5" />
        </label>
      </Card>
      {sections.map((s) => (
        <Card key={s}>
          <SectionTitle>{s}</SectionTitle>
          <ul className="flex flex-col gap-2.5">
            {tests
              .filter((t) => t.section === s)
              .map((t) => {
                const k = `${t.section}|${t.test_name}`;
                return (
                  <li key={k}>
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor={k} className="min-w-0 text-sm text-ink">
                      {t.test_name}
                      {t.unit ? <span className="text-muted"> ({t.unit})</span> : null}
                      {t.last && (
                        <span className="block text-xs text-muted">
                          Last: <span className="font-medium text-ink/80">{t.last}</span>
                          {t.lastDate ? ` · ${fmtDate(t.lastDate)}` : ""}
                        </span>
                      )}
                    </label>
                    {t.guide.videoOnly ? (
                      <a href="/chat" className="shrink-0 text-sm font-medium text-navy">Send video in Chat</a>
                    ) : (
                    <input
                      id={k}
                      value={values[k] ?? ""}
                      placeholder={t.last ?? ""}
                      onChange={(e) => setValues({ ...values, [k]: e.target.value })}
                      className="w-28 shrink-0 rounded-lg border border-line px-2 py-1.5 text-right text-base outline-none placeholder:text-muted/60 focus:border-navy"
                    />
                    )}
                  </div>
                  <details className="mt-1">
                    <summary className="cursor-pointer list-none text-xs font-medium text-navy [&::-webkit-details-marker]:hidden">How to ›</summary>
                    <div className="mt-1.5 space-y-1 rounded-xl bg-paper p-3 text-[13px] leading-snug text-ink/85">
                      {(t.guide.equipment || t.guide.people) && (
                        <p>
                          {t.guide.equipment && <><b>You need:</b> {t.guide.equipment}. </>}
                          {t.guide.people && <><b>Help:</b> {t.guide.people}.</>}
                        </p>
                      )}
                      <p>{t.guide.how}</p>
                      {t.guide.camera && <p className="text-[#9A5419]">Film it if you can and send the video to Chirag in Chat.</p>}
                    </div>
                  </details>
                  </li>
                );
              })}
          </ul>
        </Card>
      ))}
      {msg && <p className="text-sm text-red-700">{msg}</p>}
      <button disabled={!filled || busy} onClick={submit} className="w-full rounded-xl bg-navy py-3 text-sm font-semibold text-white disabled:opacity-40">
        {busy ? "Saving…" : filled ? `Save ${filled} result${filled === 1 ? "" : "s"}` : "Enter at least one result"}
      </button>
    </div>
  );
}

function fmtDate(d: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(d + "T12:00:00Z"));
}
