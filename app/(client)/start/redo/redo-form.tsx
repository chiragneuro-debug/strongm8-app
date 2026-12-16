"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { submitRedos } from "@/app/actions/test-redos";
import { unwrap } from "@/lib/action-result";
import { Card } from "@/components/ui";
import UploadButton from "@/components/onboarding/upload-button";

export type RedoTest = {
  id: string; name: string; reason: string | null; unit: string | null; placeholder: string | null; last: string | null;
  how: string; equipment: string | null; camera: boolean; videoOnly: boolean;
};
type Row = { value: string; notes: string; files: string[] };

export default function RedoForm({ clientId, tests, today, back }: { clientId: string; tests: RedoTest[]; today: string; back: string }) {
  const router = useRouter();
  const [date, setDate] = useState(today);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const row = (id: string) => rows[id] ?? { value: "", notes: "", files: [] };
  const set = (id: string, patch: Partial<Row>) => setRows((r) => ({ ...r, [id]: { ...row(id), ...patch } }));
  const ready = tests.filter((t) => (t.videoOnly ? row(t.id).files.length > 0 : row(t.id).value.trim() || row(t.id).notes.trim()));

  async function submit() {
    setBusy(true);
    setMsg(null);
    try {
      await unwrap(submitRedos({ testedOn: date, items: tests.map((t) => ({ id: t.id, value: row(t.id).value, notes: row(t.id).notes, files: row(t.id).files.length })) }));
      router.push(back);
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <p className="text-sm text-ink">Chirag would like you to do these again. Read his note on each, then send the new result. It replaces the old one.</p>
        <label className="mt-3 flex items-center justify-between gap-3 text-sm">
          <span className="font-medium text-ink">Date you redid them</span>
          <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className="rounded-lg border border-line px-2 py-1.5 text-base" />
        </label>
      </Card>
      {tests.map((t) => {
        const r = row(t.id);
        return (
          <Card key={t.id}>
            <p className="font-semibold text-ink">{t.name}</p>
            {t.reason && <p className="mt-1 whitespace-pre-line rounded-xl bg-amber-tint px-3 py-2 text-sm text-ink">{t.reason}</p>}
            {t.last && <p className="mt-1 text-xs text-muted">Last time: {t.last}</p>}
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer font-medium text-navy">How to</summary>
              {t.equipment && <p className="mt-1 text-muted">You need: {t.equipment}</p>}
              <p className="mt-1 text-ink/85">{t.how}</p>
            </details>
            {t.videoOnly ? (
              <p className="mt-2 text-sm text-muted">Just send the video{r.files.length ? "" : "s"}: front and side.</p>
            ) : (
              <label className="mt-2 flex items-center gap-2 text-sm">
                <input
                  className="w-32 rounded-xl border border-line px-3 py-2 text-base outline-none focus:border-navy"
                  inputMode="decimal"
                  placeholder={t.placeholder ?? ""}
                  value={r.value}
                  onChange={(e) => set(t.id, { value: e.target.value })}
                />
                {t.unit && <span className="text-muted">{t.unit}</span>}
              </label>
            )}
            <input
              className="mt-2 w-full rounded-xl border border-line px-3 py-2 text-base outline-none focus:border-navy"
              placeholder={t.videoOnly ? "Anything to add (optional)" : "Notes, or why you couldn't do it"}
              value={r.notes}
              onChange={(e) => set(t.id, { notes: e.target.value })}
            />
            {(t.camera || t.videoOnly) && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                {r.files.length > 0 && <span className="text-done">{r.files.length} sent ✓</span>}
                <UploadButton
                  clientId={clientId}
                  caption={`Assessment: ${t.name}`}
                  accept={t.videoOnly ? "video/*" : "image/*,video/*"}
                  label={r.files.length ? "Add another" : t.videoOnly ? "Add video" : "Add photo or video"}
                  onUploaded={(m) => set(t.id, { files: [...r.files, m.id] })}
                />
              </div>
            )}
          </Card>
        );
      })}
      {msg && <p className="text-sm text-red-700">{msg}</p>}
      <button disabled={busy || !ready.length} onClick={submit} className="rounded-xl bg-navy px-4 py-3 font-medium text-white disabled:opacity-50">
        {busy ? "Sending…" : ready.length < tests.length && ready.length ? `Send ${ready.length} of ${tests.length} now` : "Send to Chirag"}
      </button>
      {ready.length > 0 && ready.length < tests.length && <p className="-mt-2 text-center text-xs text-muted">The rest stay here until you send them.</p>}
    </div>
  );
}
