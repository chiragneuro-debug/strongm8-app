"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { readWorkoutFile, submitWorkouts } from "@/app/actions/assessments";
import { unwrap } from "@/lib/action-result";
import type { WorkoutReading } from "@/lib/ai/extract";
import UploadButton from "./upload-button";
import AutoTextarea from "@/components/auto-textarea";

type Session = WorkoutReading["sessions"][number];

/** Recent workouts: screenshots/photos read into a table the client checks, or typed. */
export default function WorkoutsForm({ clientId }: { clientId: string }) {
  const router = useRouter();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [files, setFiles] = useState<{ id: string; name: string }[]>([]);
  const [notes, setNotes] = useState("");
  const [none, setNone] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function read(id: string, name: string) {
    setReading(name);
    setMsg(null);
    try {
      const r = await unwrap(readWorkoutFile(id));
      setSessions((s) => [...s, ...r.sessions]);
      setMsg(r.sessions.length ? `Read ${r.sessions.length} session${r.sessions.length === 1 ? "" : "s"} from ${name}. Please check them below.` : `Couldn't read workouts from ${name}. Type them in the box instead.`);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setReading(null);
    }
  }
  const updEx = (si: number, ei: number, k: "name" | "sets", v: string) =>
    setSessions((ss) => ss.map((s, i) => (i !== si ? s : { ...s, exercises: s.exercises.map((e, j) => (j === ei ? { ...e, [k]: v } : e)) })));

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink/85">
        Show me how you&apos;ve been training lately, ideally the last 2–4 weeks. Upload screenshots of your workout app or photos of your notebook: the app
        reads them into a table for you to check. Or just describe your routine below.
      </p>
      <div className="rounded-2xl border border-line bg-white p-4">
        <ul className="text-sm text-ink">{files.map((f) => <li key={f.id}>✓ {f.name}</li>)}</ul>
        <UploadButton clientId={clientId} caption="Assessment: workout log" accept="image/*,application/pdf" label={files.length ? "Add another screenshot" : "Upload screenshots or photos"}
          onUploaded={(m) => { setFiles((f) => [...f, { id: m.id, name: m.name }]); read(m.id, m.name); }} />
        {reading && <p className="mt-2 text-sm text-muted">Reading {reading}… (about 20 seconds)</p>}
        {msg && <p className="mt-2 rounded-xl bg-amber-tint px-3 py-2 text-sm text-ink">{msg}</p>}
      </div>

      {sessions.map((s, si) => (
        <div key={si} className="rounded-2xl border border-line bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-ink">{[s.date, s.title].filter(Boolean).join(" · ") || `Session ${si + 1}`}</p>
            <button onClick={() => setSessions((ss) => ss.filter((_, i) => i !== si))} className="text-xs text-muted">Remove</button>
          </div>
          {s.exercises.map((e, ei) => (
            <div key={ei} className="mt-1.5 grid grid-cols-[1fr_1fr] gap-1.5">
              <input className="rounded-lg border border-line px-2 py-1.5 text-sm" value={e.name} onChange={(x) => updEx(si, ei, "name", x.target.value)} />
              <input className="rounded-lg border border-line px-2 py-1.5 text-sm" value={e.sets} onChange={(x) => updEx(si, ei, "sets", x.target.value)} />
            </div>
          ))}
        </div>
      ))}

      <AutoTextarea className="rounded-xl border border-line px-3 py-2 text-base" rows={4} placeholder="Or describe your routine: days a week, the main exercises, sets, reps and weights, cardio…" value={notes} onChange={(e) => setNotes(e.target.value)} />
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={none} onChange={(e) => setNone(e.target.checked)} /> I haven&apos;t been training recently
      </label>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button
        disabled={busy || !!reading}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await unwrap(submitWorkouts({ sessions, files: files.map((f) => f.id), notes, none }));
            router.push("/start");
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
        className="rounded-xl bg-navy py-3 text-base font-semibold text-white disabled:opacity-60"
      >
        {busy ? "Sending…" : "Submit"}
      </button>
    </div>
  );
}
