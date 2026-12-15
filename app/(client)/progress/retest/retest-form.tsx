"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { submitRetest } from "@/app/actions/progress";
import { Card, SectionTitle } from "@/components/ui";

export type Guide = { equipment?: string; people?: string; how: string; camera?: boolean; guided?: boolean; videoOnly?: boolean };
type Test = { section: string; test_name: string; unit: string | null; last: string | null; lastDate: string | null; guide: Guide; needed: boolean; sent: boolean };

export default function RetestForm({ tests, today, todo, labs }: { tests: Test[]; today: string; /** part of the retest is in: what's left */ todo: string | null; /** "Blood tests" / "DEXA scan" still needed */ labs: string[] }) {
  const router = useRouter();
  const [date, setDate] = useState(today);
  const [values, setValues] = useState<Record<string, string>>({});
  // Tests they couldn't do: the reason (null = not ticked)
  const [cant, setCant] = useState<Record<string, string | null>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const sections = Array.from(new Set(tests.map((t) => t.section)));
  const filled = Object.values(values).filter((v) => v.trim()).length;
  const skipped = Object.entries(cant).filter(([k, v]) => v?.trim() && !values[k]?.trim()).length;
  const unexplained = Object.entries(cant).some(([k, v]) => v !== null && !v.trim() && !values[k]?.trim());

  async function submit() {
    setBusy(true);
    setMsg(null);
    try {
      await submitRetest({
        testedOn: date,
        results: tests.map((t) => {
          const k = `${t.section}|${t.test_name}`;
          return { section: t.section, test_name: t.test_name, unit: t.unit, value: values[k] ?? "", note: cant[k] ?? "" };
        }),
      });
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
        {todo && (
          <p className="mb-2 rounded-xl bg-amber-tint px-3 py-2 text-sm text-ink">
            Thanks, part of your retest is in. <b>Still to do:</b> {todo}.
          </p>
        )}
        <p className="text-sm text-ink">
          Redo the same tests as last time and fill in your results. You can send them over a few days: each part adds up. Tap <b>How to</b> on any test for what you
          need and how to do it. If you can&apos;t do a test, tick <b>Couldn&apos;t do it</b> and say why. Your last result and its date are shown under each test.
        </p>
        {labs.length > 0 && (
          <Link href="/progress/labs" className="mt-3 block rounded-xl border border-line px-3 py-2 text-sm">
            <span className="font-semibold text-ink">{labs.join(" and ")} due with this retest.</span>{" "}
            <span className="font-medium text-navy">Upload the report →</span>
          </Link>
        )}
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
                      {t.sent && <span className="ml-1 text-xs font-medium text-navy">✓ sent</span>}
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
                      disabled={cant[k] != null}
                      value={values[k] ?? ""}
                      placeholder={t.last ?? ""}
                      onChange={(e) => setValues({ ...values, [k]: e.target.value })}
                      className="w-28 shrink-0 rounded-lg border border-line px-2 py-1.5 text-right text-base outline-none placeholder:text-muted/60 focus:border-navy"
                    />
                    )}
                  </div>
                  {t.needed && !t.guide.videoOnly && !values[k]?.trim() && (
                    <div className="mt-1">
                      <label className="inline-flex items-center gap-1.5 text-xs text-muted">
                        <input type="checkbox" checked={cant[k] != null} onChange={(e) => setCant({ ...cant, [k]: e.target.checked ? "" : null })} />
                        Couldn&apos;t do it
                      </label>
                      {cant[k] != null && (
                        <input
                          value={cant[k] ?? ""}
                          placeholder="Why? e.g. no pull-up bar, sore knee"
                          onChange={(e) => setCant({ ...cant, [k]: e.target.value })}
                          className="mt-1 w-full rounded-lg border border-line px-2 py-1.5 text-base outline-none focus:border-navy"
                        />
                      )}
                    </div>
                  )}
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
      {unexplained && <p className="text-center text-sm text-muted">Say why for each test you couldn&apos;t do.</p>}
      <button disabled={(!filled && !skipped) || unexplained || busy} onClick={submit} className="w-full rounded-xl bg-navy py-3 text-sm font-semibold text-white disabled:opacity-40">
        {busy ? "Saving…" : filled || skipped ? `Save ${[filled && `${filled} result${filled === 1 ? "" : "s"}`, skipped && `${skipped} couldn't do`].filter(Boolean).join(", ")}` : "Enter at least one result"}
      </button>
    </div>
  );
}

function fmtDate(d: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(d + "T12:00:00Z"));
}
