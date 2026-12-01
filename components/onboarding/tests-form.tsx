"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { submitTests } from "@/app/actions/assessments";
import type { TestDef } from "@/lib/tests-catalog";
import UploadButton from "./upload-button";

type Row = { value: string; notes: string; files: string[] };
const DRAFT = "sm8-onb-tests";
const EMPTY: Row = { value: "", notes: "", files: [] };

/** Assessment #1: the tests for their level, with how-to, a value and optional photo/video each. */
export default function TestsForm({ clientId, tests, today, level }: { clientId: string; tests: TestDef[]; today: string; level: string }) {
  const router = useRouter();
  const [date, setDate] = useState(today);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sections = Array.from(new Set(tests.map((t) => t.section)));

  // Keep a draft on the phone: tests are usually done over a few days
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT) ?? "null");
      if (d?.rows) setRows(d.rows);
      if (d?.date) setDate(d.date);
    } catch {}
  }, []);
  useEffect(() => {
    localStorage.setItem(DRAFT, JSON.stringify({ rows, date }));
  }, [rows, date]);

  const set = (name: string, patch: Partial<Row>) => setRows((r) => ({ ...r, [name]: { ...EMPTY, ...(r[name] as Partial<Row> | undefined), ...patch } }));
  const filled = tests.filter((t) => rows[t.name]?.value?.trim()).length;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink/85">
        These are the tests for your level (<b>{level}</b>). Open each one for how to do it. Do them over a few days if you like: what you type is kept on this
        phone until you submit. Skip any you can&apos;t do and say why in the notes.
      </p>
      <label className="flex items-center gap-2 text-sm text-ink">
        Date you did most of them
        <input type="date" max={today} className="rounded-lg border border-line px-2 py-1.5 text-base" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>

      {sections.map((sec) => (
        <div key={sec}>
          <p className="mb-2 mt-2 text-xs font-semibold uppercase tracking-wide text-muted">{sec}</p>
          <div className="flex flex-col gap-2">
            {tests.filter((t) => t.section === sec).map((t) => {
              const r = rows[t.name] ?? { value: "", notes: "", files: [] };
              return (
                <div key={t.name} className={`rounded-2xl border bg-white p-3 ${r.value.trim() ? "border-done/40" : "border-line"}`}>
                  <details>
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{r.value.trim() && <span className="mr-1 text-done">✓</span>}{t.name}</span>
                      <span className="text-xs text-navy">How to ›</span>
                    </summary>
                    <div className="mt-2 space-y-1 rounded-xl bg-paper p-3 text-[13px] leading-snug text-ink/85">
                      <p><b>You need:</b> {t.equipment}. <b>Help:</b> {t.people}.</p>
                      <p>{t.how}</p>
                      {t.camera && <p className="text-[#9A5419]">Please record a photo or video of this one.</p>}
                    </div>
                  </details>
                  {t.guided ? (
                    <p className="mt-1 text-xs text-muted">Only with Chirag&apos;s guidance: leave blank unless he&apos;s asked you.</p>
                  ) : null}
                  <div className="mt-2 grid grid-cols-[1fr_auto] items-center gap-2">
                    <input
                      className="w-full rounded-xl border border-line px-3 py-2 text-base outline-none focus:border-navy"
                      placeholder={t.placeholder ?? (t.unit ? `Result in ${t.unit}` : "Result")}
                      value={r.value}
                      onChange={(e) => set(t.name, { value: e.target.value })}
                    />
                    {t.unit && <span className="text-sm text-muted">{t.unit}</span>}
                  </div>
                  <input className="mt-1.5 w-full rounded-xl border border-line px-3 py-1.5 text-sm outline-none focus:border-navy" placeholder="Notes (optional)" value={r.notes} onChange={(e) => set(t.name, { notes: e.target.value })} />
                  {t.camera && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-muted">
                      {r.files.length > 0 && <span className="text-done">{r.files.length} file{r.files.length > 1 ? "s" : ""} sent ✓</span>}
                      <UploadButton clientId={clientId} caption={`Assessment: ${t.name}`} accept="image/*,video/*" label={r.files.length ? "Add another" : "Add photo or video"} onUploaded={(m) => set(t.name, { files: [...r.files, m.id] })} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {error && <p className="text-sm text-red-700">{error}</p>}
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await submitTests({
              testedOn: date,
              results: tests.map((t) => ({
                section: t.section, name: t.name, unit: t.unit ?? null,
                value: rows[t.name]?.value ?? "",
                notes: [rows[t.name]?.notes, rows[t.name]?.files?.length ? `${rows[t.name].files.length} photo/video sent` : null].filter(Boolean).join(" · ") || null,
              })),
            });
            localStorage.removeItem(DRAFT);
            router.push("/start");
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
        className="rounded-xl bg-navy py-3 text-base font-semibold text-white disabled:opacity-60"
      >
        {busy ? "Sending…" : `Submit ${filled} result${filled === 1 ? "" : "s"}`}
      </button>
    </div>
  );
}
