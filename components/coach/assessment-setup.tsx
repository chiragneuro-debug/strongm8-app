"use client";

// End of the assessment: the plan's settings, then a note to the client and
// "Share with client" (their results page plus a notification).

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, SectionTitle } from "@/components/ui";
import { draftAssessmentNoteAI, saveAssessmentNote, saveAssessmentSetup } from "@/app/actions/assessment-page";
import { unwrap } from "@/lib/action-result";

const field = "w-full min-w-0 rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-navy";
const lab = "flex flex-col gap-1 text-xs font-semibold text-muted";
const PHASES = ["Muscular Endurance", "Hypertrophy", "Strength", "Power", "Rehab", "Maintenance"];

export function AssessmentSetup({
  clientId, initial, unit, daysHint, programHref, goalsHref, openGoals, weekOne, id,
}: {
  clientId: string;
  initial: { level: string | null; phase: string | null; nutritionPhase: string | null; mainGoal: string | null; targetWeight: number | null; daysPerWeek: number | null };
  unit: string;
  daysHint: string | null;
  programHref: string;
  goalsHref: string;
  openGoals: number;
  weekOne: string | null;
  id?: string;
}) {
  const router = useRouter();
  const [v, setV] = useState({
    level: initial.level ?? "", phase: initial.phase ?? "", mainGoal: initial.mainGoal ?? "",
    targetWeight: initial.targetWeight?.toString() ?? "", days: initial.daysPerWeek?.toString() ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const phaseKnown = !v.phase || PHASES.includes(v.phase);

  async function save() {
    setBusy(true); setErr(null); setMsg(null);
    try {
      await unwrap(saveAssessmentSetup({
        clientId, level: v.level || null, phase: v.phase || null, nutritionPhase: initial.nutritionPhase,
        mainGoal: v.mainGoal || null, targetWeight: v.targetWeight.trim() ? Number(v.targetWeight) : null, daysPerWeek: v.days ? Number(v.days) : null,
      }));
      setMsg("Saved.");
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <span id={id} className="block scroll-mt-24" />
      <SectionTitle>Set up the plan</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        <label className={lab}>
          Level
          <select className={field} value={v.level} onChange={(e) => setV({ ...v, level: e.target.value })}>
            <option value="">–</option>
            {["Beginner", "Intermediate", "Advanced"].map((x) => <option key={x}>{x}</option>)}
          </select>
        </label>
        <label className={lab}>
          Days a week
          <select className={field} value={v.days} onChange={(e) => setV({ ...v, days: e.target.value })}>
            <option value="">–</option>
            {[2, 3, 4, 5, 6].map((x) => <option key={x}>{x}</option>)}
          </select>
        </label>
        <label className={lab}>
          Training phase
          <select className={field} value={v.phase} onChange={(e) => setV({ ...v, phase: e.target.value })}>
            <option value="">–</option>
            {!phaseKnown && <option>{v.phase}</option>}
            {PHASES.map((x) => <option key={x}>{x}</option>)}
          </select>
        </label>
        <label className={lab}>
          Target weight ({unit})
          <input className={field} inputMode="decimal" value={v.targetWeight} onChange={(e) => setV({ ...v, targetWeight: e.target.value })} />
        </label>
        <label className={`${lab} col-span-2`}>
          Main goal (one line, the client sees it)
          <input className={field} value={v.mainGoal} onChange={(e) => setV({ ...v, mainGoal: e.target.value })} placeholder="Lose 6 kg of fat, keep strength" />
        </label>
      </div>
      {daysHint && <p className="mt-1 text-xs text-muted">They said: {daysHint}</p>}
      <div className="mt-3 flex items-center gap-2">
        <button type="button" onClick={save} disabled={busy} className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
        {msg && <span className="text-sm text-done">{msg}</span>}
        {err && <span className="text-sm text-red-700">{err}</span>}
      </div>
      <p className="mt-2 text-xs text-muted">Nutrition phase and targets are saved in the Nutrition card above.</p>
      <div className="mt-3 flex flex-col gap-1.5 border-t border-line pt-3 text-sm">
        <Link href={goalsHref} className="flex justify-between font-medium text-navy"><span>Measured goals ({openGoals} open)</span><span>›</span></Link>
        <Link href={programHref} className="flex justify-between font-medium text-navy"><span>{weekOne ?? "Build Week 1 from the template"}</span><span>›</span></Link>
      </div>
    </Card>
  );
}

export function AssessmentShare({ assessmentId, clientId, number, note: note0, sharedAt, clientHref, id }: { assessmentId: string; clientId: string; number: number; note: string | null; sharedAt: string | null; clientHref: string; id?: string }) {
  const router = useRouter();
  const [note, setNote] = useState(note0 ?? "");
  const [shared, setShared] = useState(sharedAt);
  const [busy, setBusy] = useState<"save" | "share" | "ai" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function go(share: boolean) {
    if (share && shared && !confirm("Share again? They'll get another notification.")) return;
    setBusy(share ? "share" : "save"); setErr(null); setMsg(null);
    try {
      const r = await unwrap(saveAssessmentNote({ assessmentId, note, share }));
      setShared(r.sharedAt);
      setMsg(share ? "Shared. They've been notified." : "Note saved.");
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function draft() {
    if (note.trim() && !confirm("Replace what's in the box with an AI draft?")) return;
    setBusy("ai"); setErr(null); setMsg(null);
    try {
      const r = await unwrap(draftAssessmentNoteAI({ clientId, number }));
      setNote(r.note);
      setMsg("AI draft: read it and edit before you save or share.");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <span id={id} className="block scroll-mt-24" />
      <SectionTitle aside={shared ? <span className="text-xs font-semibold text-done">Shared {new Date(shared).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span> : null}>Share with the client</SectionTitle>
      <p className="mb-2 text-xs text-muted">They see their results with the ratings, body composition, nutrition targets, the plan above and this note. Your sources, notes on video verdicts and blood-test ratings stay with you.</p>
      <textarea className={`${field} min-h-[7rem]`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What we found and what we're doing first. A few short sentences." />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => go(true)} disabled={!!busy} className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy === "share" ? "Sharing…" : shared ? "Share again" : "Share with client"}</button>
        <button type="button" onClick={() => go(false)} disabled={!!busy} className="rounded-lg border border-line px-4 py-2 text-sm font-medium text-navy disabled:opacity-50">{busy === "save" ? "Saving…" : "Save note only"}</button>
        <button type="button" onClick={draft} disabled={!!busy} className="text-sm font-medium text-navy disabled:opacity-50">{busy === "ai" ? "Drafting… (up to a minute)" : "Draft with AI"}</button>
        <a href={clientHref} className="text-sm font-medium text-navy">What they see ›</a>
      </div>
      {msg && <p className="mt-2 text-sm text-done">{msg}</p>}
      {err && <p className="mt-2 text-sm text-red-700">{err}</p>}
    </Card>
  );
}
