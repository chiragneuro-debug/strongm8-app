"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { readLabFile, submitLabs, submitLaterLabs } from "@/app/actions/assessments";
import { unwrap } from "@/lib/action-result";
import { LAB_TESTS } from "@/lib/tests-catalog";
import UploadButton from "./upload-button";
import AutoTextarea from "@/components/auto-textarea";

type Val = { value: string; unit: string; tested_on: string };

/**
 * Blood tests and DEXA: upload the report, the app reads it, the client checks every value.
 * `later`: a new report any time after onboarding (/progress/labs), saved as its own dated assessment.
 */
export default function LabsForm({ clientId, canSkip = true, later = false }: { clientId: string; canSkip?: boolean; later?: boolean }) {
  const router = useRouter();
  const today = new Date().toLocaleDateString("en-CA");
  const [testedOn, setTestedOn] = useState("");
  const [vals, setVals] = useState<Record<string, Val>>({});
  const [files, setFiles] = useState<{ id: string; name: string }[]>([]);
  const [reading, setReading] = useState<string | null>(null);
  const [readNote, setReadNote] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Nothing to send yet: a report or at least one value, or it would look done when it isn't
  const empty = !files.length && !Object.values(vals).some((v) => v.value.trim());
  const set = (name: string, patch: Partial<Val>) => setVals((v) => ({ ...v, [name]: { ...{ value: "", unit: LAB_TESTS.find((t) => t.name === name)?.unit ?? "", tested_on: "" }, ...(v[name] as Partial<Val> | undefined), ...patch } }));

  async function read(id: string, name: string) {
    setReading(name);
    setReadNote(null);
    try {
      const r = await unwrap(readLabFile(id));
      let n = 0;
      for (const x of r.results) {
        if (!x.value) continue;
        set(x.name, { value: x.value, ...(x.unit ? { unit: x.unit } : {}), ...(x.tested_on ? { tested_on: x.tested_on } : {}) });
        n++;
      }
      const dated = r.results.find((x) => x.value && x.tested_on && /^\d{4}-\d{2}-\d{2}$/.test(x.tested_on) && x.tested_on <= today)?.tested_on;
      if (dated) setTestedOn((d) => d || dated);
      setReadNote(n ? `Read ${n} value${n === 1 ? "" : "s"} from ${name}. Please check each one against your report.${r.notes ? ` Also noted: ${r.notes}` : ""}` : `Couldn't find the values in ${name}. Please type them in.`);
    } catch (e) {
      setReadNote((e as Error).message);
    } finally {
      setReading(null);
    }
  }

  async function send(skipped: boolean) {
    setBusy(true);
    setError(null);
    try {
      if (later) {
        await unwrap(submitLaterLabs({
          testedOn,
          note,
          files: files.map((f) => f.id),
          results: LAB_TESTS.map((t) => ({ section: t.section, name: t.name, value: vals[t.name]?.value ?? "", unit: vals[t.name]?.unit || t.unit || null, tested_on: vals[t.name]?.tested_on || null })),
        }));
        router.push("/progress/profile");
        router.refresh();
        return;
      }
      await unwrap(submitLabs({
        skipped,
        note,
        files: files.map((f) => f.id),
        results: LAB_TESTS.map((t) => ({ section: t.section, name: t.name, value: vals[t.name]?.value ?? "", unit: vals[t.name]?.unit || t.unit || null, tested_on: vals[t.name]?.tested_on || null })),
      }));
      router.push("/start");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {later ? (
        <p className="text-sm text-ink/85">
          Had a blood test or a DEXA scan? Upload the report as a photo or PDF: the app reads the values in, and you check them. They show on your profile next to
          your first results, and I get a message.
        </p>
      ) : (
      <p className="text-sm text-ink/85">
        Recent blood tests (HbA1c, thyroid, vitamin D and B12, lipids, testosterone if applicable) and a DEXA body scan help me plan safely and see real changes
        later. Upload the reports as photos or PDFs: the app reads the values in, and you check them. No reports yet? You can skip this and add them later.
      </p>
      )}
      <div className="rounded-2xl border border-line bg-white p-4">
        <p className="font-semibold text-ink">Your reports</p>
        <ul className="mt-1 text-sm text-ink">
          {files.map((f) => (
            <li key={f.id}>✓ {f.name}</li>
          ))}
        </ul>
        <div className="mt-2">
          <UploadButton
            clientId={clientId}
            caption="Assessment: blood test / DEXA report"
            accept="image/*,application/pdf"
            label={files.length ? "Add another report" : "Upload a report (photo or PDF)"}
            onUploaded={(m) => {
              setFiles((f) => [...f, { id: m.id, name: m.name }]);
              read(m.id, m.name);
            }}
          />
        </div>
        {reading && <p className="mt-2 text-sm text-muted">Reading {reading}… (about 20 seconds)</p>}
        {readNote && <p className="mt-2 rounded-xl bg-amber-tint px-3 py-2 text-sm text-ink">{readNote}</p>}
      </div>

      {later && (
        <label className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white p-4 text-sm">
          <span className="font-semibold text-ink">Date of the report</span>
          <input type="date" max={today} className="rounded-lg border border-line px-2 py-1.5 text-base" value={testedOn} onChange={(e) => setTestedOn(e.target.value)} />
        </label>
      )}
      {(["Bloods", "Body composition"] as const).map((sec) => (
        <div key={sec} className="rounded-2xl border border-line bg-white p-4">
          <p className="mb-2 font-semibold text-ink">{sec === "Bloods" ? "Blood tests" : "Body scan (DEXA)"}</p>
          <div className="flex flex-col gap-2">
            {LAB_TESTS.filter((t) => t.section === sec).map((t) => (
              <div key={t.name} className="grid grid-cols-[1fr_6rem_4.5rem] items-center gap-2 text-sm">
                <span className="text-ink">{t.name.replace(" (if applicable)", "")}</span>
                <input className="rounded-lg border border-line px-2 py-1.5 text-base" value={vals[t.name]?.value ?? ""} onChange={(e) => set(t.name, { value: e.target.value })} />
                <input className="rounded-lg border border-line px-2 py-1.5 text-xs text-muted" value={vals[t.name]?.unit ?? t.unit ?? ""} onChange={(e) => set(t.name, { unit: e.target.value })} aria-label={`${t.name} unit`} />
              </div>
            ))}
          </div>
        </div>
      ))}
      <AutoTextarea className="rounded-xl border border-line px-3 py-2 text-base" rows={2} placeholder={later ? "Anything else from the report, or anything you'd like me to know" : "Anything else from your reports, or when you'll get them done"} value={note} onChange={(e) => setNote(e.target.value)} />
      {error && <p className="text-sm text-red-700">{error}</p>}
      {empty && <p className="text-center text-sm text-muted">Upload a report or type in at least one value to submit.</p>}
      {later && !empty && !testedOn && <p className="text-center text-sm text-muted">Add the date on the report to submit.</p>}
      <button disabled={busy || !!reading || empty || (later && !testedOn)} onClick={() => send(false)} className="rounded-xl bg-navy py-3 text-base font-semibold text-white disabled:opacity-60">
        {busy ? "Sending…" : "Submit"}
      </button>
      {later ? null : canSkip ? (
        <button disabled={busy} onClick={() => confirm("Skip for now? Chirag will see you haven't got reports yet.") && send(true)} className="text-sm text-muted">
          I don&apos;t have these yet: skip for now
        </button>
      ) : (
        <p className="text-center text-sm text-muted">No reports yet? That&apos;s fine: come back and send them when you have them.</p>
      )}
    </div>
  );
}
