"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { submitTests } from "@/app/actions/assessments";
import { unwrap } from "@/lib/action-result";
import { missingTests, type TestDef } from "@/lib/tests-catalog";
import UploadButton from "./upload-button";

type Row = { value: string; notes: string; files: string[]; sentBefore?: number; keep?: string };
const DRAFT = "sm8-onb-tests";
const EMPTY: Row = { value: "", notes: "", files: [] };

/** Assessment #1: the tests for their level, with how-to, a value and optional photo/video each. */
/** A saved result back into a row: the "N photo/video sent" part of the notes becomes a count of files already sent. */
function fromSaved(t: TestDef, s: { value: string; notes: string }): Row {
  const m = s.notes.match(/(\d+) (?:videos? sent, for Chirag to judge|photo\/video sent)/);
  const notes = s.notes.replace(/\s*·?\s*\d+ photo\/video sent/, "").replace(/\d+ videos? sent, for Chirag to judge/, "").trim();
  // A video-only test keeps its saved value (Chirag's judgement, say) unless a new video replaces it
  return { value: t.videoOnly ? "" : s.value, notes, files: [], sentBefore: m ? Number(m[1]) : 0, keep: t.videoOnly ? s.value : undefined };
}

export default function TestsForm({
  clientId, tests, today, level, saved = {}, updating = false,
}: { clientId: string; tests: TestDef[]; today: string; level: string; saved?: Record<string, { value: string; notes: string }>; updating?: boolean }) {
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
      else setRows(Object.fromEntries(tests.filter((t) => saved[t.name]).map((t) => [t.name, fromSaved(t, saved[t.name])])));
      if (d?.date) setDate(d.date);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    localStorage.setItem(DRAFT, JSON.stringify({ rows, date }));
  }, [rows, date]);

  const set = (name: string, patch: Partial<Row>) => setRows((r) => ({ ...r, [name]: { ...EMPTY, ...(r[name] as Partial<Row> | undefined), ...patch } }));
  // A video-only test (overhead squat) is done once a video is sent; Chirag judges it
  const sent = (t: TestDef) => (rows[t.name]?.files?.length ?? 0) + (rows[t.name]?.sentBefore ?? 0);
  const done = (t: TestDef) => (t.videoOnly ? sent(t) > 0 || !!rows[t.name]?.keep : !!rows[t.name]?.value?.trim());
  const filled = tests.filter(done).length;
  // What gets sent for each test (also what the "still to do" check reads)
  const answer = (t: TestDef) => {
    const r = rows[t.name];
    const n = sent(t);
    if (t.videoOnly && !r?.files?.length && !r?.sentBefore && r?.keep) return { value: r.keep, notes: r.notes?.trim() || null };
    return t.videoOnly
      ? { value: n ? "Video sent" : "", notes: n ? `${n} video${n > 1 ? "s" : ""} sent, for Chirag to judge` : null }
      : { value: r?.value ?? "", notes: [r?.notes?.trim(), n ? `${n} photo/video sent` : null].filter(Boolean).join(" · ") || null };
  };
  const missing = missingTests(tests, (name) => {
    const t = tests.find((x) => x.name === name);
    return t ? answer(t) : undefined;
  });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink/85">
        {updating ? <>Your results are in. Change anything you need to and submit again: it replaces what you sent before. </> : null}
        These are the tests for your level (<b>{level}</b>). Open each one for how to do it. Do them over a few days if you like: what you type is kept on this
        phone until you submit. Every test needs a result: if you can&apos;t do one, say why in its notes instead.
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
                <div key={t.name} className={`rounded-2xl border bg-white p-3 ${done(t) ? "border-done/40" : "border-line"}`}>
                  <details>
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{done(t) && <span className="mr-1 text-done">✓</span>}{t.name}</span>
                      <span className="text-xs text-navy">How to ›</span>
                    </summary>
                    <div className="mt-2 space-y-1 rounded-xl bg-paper p-3 text-[13px] leading-snug text-ink/85">
                      <p><b>You need:</b> {t.equipment}. <b>Help:</b> {t.people}.</p>
                      <p>{t.how}</p>
                      {t.camera && !t.videoOnly && <p className="text-[#9A5419]">Please record a photo or video of this one.</p>}
                    </div>
                  </details>
                  {t.guided ? (
                    <p className="mt-1 text-xs text-muted">Only with Chirag&apos;s guidance: leave blank unless he&apos;s asked you.</p>
                  ) : null}
                  {t.videoOnly ? (
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                      <span className="text-muted">Just send the video{sent(t) ? "" : "s"}: front and side.</span>
                      {sent(t) > 0 && <span className="text-done">{sent(t)} video{sent(t) > 1 ? "s" : ""} sent ✓</span>}
                      <UploadButton clientId={clientId} caption={`Assessment: ${t.name}`} accept="video/*" label={sent(t) ? "Add another" : "Add video"} onUploaded={(m) => set(t.name, { files: [...r.files, m.id] })} />
                    </div>
                  ) : (
                    <>
                      <div className="mt-2 grid grid-cols-[1fr_auto] items-center gap-2">
                        <input
                          className="w-full rounded-xl border border-line px-3 py-2 text-base outline-none focus:border-navy"
                          placeholder={t.placeholder ?? (t.unit ? `Result in ${t.unit}` : "Result")}
                          value={r.value}
                          onChange={(e) => set(t.name, { value: e.target.value })}
                        />
                        {t.unit && <span className="text-sm text-muted">{t.unit}</span>}
                      </div>
                      <input className="mt-1.5 w-full rounded-xl border border-line px-3 py-1.5 text-sm outline-none focus:border-navy" placeholder="Notes, or why you couldn&apos;t do it" value={r.notes} onChange={(e) => set(t.name, { notes: e.target.value })} />
                      {t.camera && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-muted">
                          {sent(t) > 0 && <span className="text-done">{sent(t)} file{sent(t) > 1 ? "s" : ""} sent ✓</span>}
                          <UploadButton clientId={clientId} caption={`Assessment: ${t.name}`} accept="image/*,video/*" label={sent(t) ? "Add another" : "Add photo or video"} onUploaded={(m) => set(t.name, { files: [...r.files, m.id] })} />
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {missing.length > 0 && (
        <p className="rounded-xl bg-amber-tint px-3 py-2 text-sm text-[#9A5419]">
          Still to do ({missing.length}): {missing.slice(0, 4).join(", ")}{missing.length > 4 ? ` and ${missing.length - 4} more` : ""}. Add a result, or say in the notes why you couldn&apos;t do it
          {missing.includes("Overhead squat") ? " (the overhead squat just needs its video)" : ""}.
        </p>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button
        disabled={busy || missing.length > 0}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await unwrap(submitTests({
              testedOn: date,
              results: tests.map((t) => ({
                section: t.section, name: t.name, unit: t.unit ?? null,
                ...answer(t),
              })),
            }));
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
