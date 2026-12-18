"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { applyProgressions, approveWeek, deleteDraft, saveWeek, setAskToBook, unpublishWeek, type EditableWeek, type PrevWeekForCompare } from "@/lib/program-actions";
import { notifyWeekLive } from "@/app/actions/chat";
import { createClient } from "@/lib/supabase/client";
import { Card, Pill, SectionTitle } from "@/components/ui";
import Fold from "@/components/fold";
import AutoTextarea from "@/components/auto-textarea";
import StepInput from "@/components/step-input";
import { bumpReps, bumpRest, bumpWeight } from "@/lib/bump";
import { niceDate } from "@/lib/dates";
import { AiButton, AiSuggestion, isQueued, isStuck, QUEUED_NOTE, when, type AiDraft } from "@/components/coach/ai";
import { decideDraft } from "@/app/actions/ai";
import type { WeekReview } from "@/lib/ai/tasks";
import CheckinEditor from "@/components/coach/checkin-editor";
import ExerciseHistory from "@/components/coach/exercise-history";
import type { HistPoint } from "@/lib/exercise-history";
import type { LastWeek } from "@/lib/last-week";
import { CardioAside, CardioButton, ExerciseAside, LastWeekCard } from "@/components/coach/last-week";
import { videoKey } from "@/lib/video";
import { phaseWeeks } from "@/lib/phase-week";
import { REASON_LABEL, openComments, videoRequest, type FormComment, type FormStatus, type VideoReason } from "@/lib/form-checks";
import SetPlan, { linkedFlags, relabel, resizePlan } from "@/components/coach/set-plan";
import AiChat from "@/components/coach/ai-chat";
import type { DisplayEntry } from "@/lib/ai/coach-chat";
import Link from "next/link";
import { followsPlan, planGap, plannedText, type PlanView } from "@/lib/plan-week";
import { rebuildDraftFromPlan } from "@/app/actions/phase-plan";

type LibItem = { id: string; name: string; pattern: string | null; movement?: string | null; video_url: string | null; library_tab: string | null };
type Exercise = EditableWeek["sessions"][number]["exercises"][number];

const PATTERNS = ["Squat", "Hinge", "Lunge", "Push", "Press", "Vertical Pull", "Horizontal Pull", "Accessory", "Anterior Core", "Lateral Core", "Posterior Core", "Rotation", "Plyometrics", "Rehab"];
// 16px text on phones stops iOS zooming in when a field is tapped
const base = "w-full min-w-0 rounded-md border border-line px-2 py-1.5 text-base outline-none focus:border-navy md:text-sm";
const inp = `${base} bg-white`;
// Same input, light green when the value was progressed vs last week
const inpG = (progressed: boolean) => `${base} ${progressed ? "bg-progressed" : "bg-white"}`;
const uuid = () => crypto.randomUUID();

/** The coach's view of an exercise's form check: why a video is asked for, and its latest review. */
function FormStatusLine({ status, reason, comments }: { status: FormStatus | undefined; reason: VideoReason | null | undefined; comments?: FormComment[] }) {
  const open = openComments(comments, status).slice(0, 2);
  if (!status && !reason && !open.length) return null;
  return (
    <>
    <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
      {reason && <span className="font-medium text-[#9A5419]">🎥 Video asked: {REASON_LABEL[reason]}</span>}
      {status?.verdict === "approved" && <span className="font-medium text-done">✓ Form approved{status.week ? ` in Week ${status.week}` : ""}</span>}
      {status?.verdict === "needs_work" && <span className="font-medium text-[#9A5419]">⚠️ Form needs improvement{status.note ? `: ${status.note}` : ""}{status.week ? ` (Week ${status.week})` : ""}</span>}
    </p>
    {open.map((c) => (
      <p key={c.at} className="text-xs text-ink">💬 <b>Your reply to their video, {niceDate(c.at.slice(0, 10))}:</b> {c.text}</p>
    ))}
    </>
  );
}

function blankExercise(order: number, pattern = "Accessory"): Exercise {
  return {
    id: uuid(), pattern, exercise_name: "", prescribed_sets: 3, prescribed_reps: "10 to 12", prescribed_weight: null,
    prescribed_rest: "60s", video_link: null, instructions: null, coach_suggestion: null, record_video: true,
    progressed_fields: [], order_index: order, template_slot: null, exercise_library_id: null,
    set_plan: null, warmup_sets: [], superset: null,
  };
}

export default function WeekEditor({
  clientId,
  clientName,
  status,
  templateName,
  templateWeek,
  initial,
  prev,
  prevWeekNumber,
  library,
  draftNotes,
  loggedExerciseIds,
  aiReview,
  history = {},
  historyWeeks = [],
  unit = "kg",
  lastWeek = null,
  forms = {},
  formNotes = {},
  phaseWeeksList = [],
  doneBefore = [],
  reviewChat = null,
  askToBook = false,
  callsThisWeek = null,
  plan = null,
}: {
  /** The saved phase plan's column for this week, set against its exercises (lib/plan-week.ts) */
  plan?: PlanView | null;
  /** Ticked: publishing also asks the client to book a follow-up call */
  askToBook?: boolean;
  /** Calls the client had or has booked this week (times in IST); null on a live week */
  callsThisWeek?: { had: string[]; booked: string[] } | null;
  /** The "Discuss with AI" conversation about this draft, if there is one */
  reviewChat?: { id: string; display: DisplayEntry[] } | null;
  clientId: string;
  clientName: string;
  status: "draft" | "pending_approval" | "live";
  /** Each exercise's latest form review, by loose name (lib/form-checks) */
  forms?: Record<string, FormStatus>;
  /** Chirag's chat replies under form videos, by loose name (lib/form-checks) */
  formNotes?: Record<string, FormComment[]>;
  /** The program's other weeks (id, number, phase), to say which week of its phase this one is */
  phaseWeeksList?: { id: string; week_number: number; phase_label: string | null }[];
  /** Loose names of exercises in earlier weeks: anything else is new and asks for a video */
  doneBefore?: string[];
  templateName: string | null;
  templateWeek: number | null;
  initial: EditableWeek;
  prev: PrevWeekForCompare;
  prevWeekNumber: number | null;
  library: LibItem[];
  draftNotes: { id: string; body: string }[];
  loggedExerciseIds: string[];
  aiReview: AiDraft<WeekReview> | null;
  /** Each exercise's last 4 live weeks, keyed by its loose name (lib/video videoKey) */
  history?: Record<string, HistPoint[]>;
  historyWeeks?: number[];
  unit?: string;
  /** What the client did in the last live week (panels beside each exercise and cardio row) */
  lastWeek?: LastWeek | null;
}) {
  const router = useRouter();
  const [w, setW] = useState<EditableWeek>(initial);
  const phaseNow = phaseWeeks([...phaseWeeksList.filter((x) => x.id !== w.id), { id: w.id, week_number: w.week_number, phase_label: w.phase_label }]).get(w.id) ?? null;
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState(draftNotes);
  // AI suggestions the coach has applied or dismissed (by item id)
  const [aiDone, setAiDone] = useState<Record<string, "applied" | "dismissed">>({});
  const review = aiReview?.status === "proposed" || aiReview?.status === "approved" ? aiReview.payload : null;
  const aiFor = <T extends { id: string }>(list: T[] | undefined, id: string) => (aiDone[id] === "dismissed" ? undefined : list?.find((x) => x.id === id));
  const mark = (id: string, v: "applied" | "dismissed") => setAiDone((m) => ({ ...m, [id]: v }));
  // Ids as last saved: saveWeek deletes whatever was saved but is gone now
  const idsOf = (x: EditableWeek) => ({
    sessionIds: x.sessions.map((s) => s.id),
    exerciseIds: x.sessions.flatMap((s) => s.exercises.map((e) => e.id)),
    cardioIds: x.cardio.map((c) => c.id),
    mobilityIds: x.mobility.map((m) => m.id),
  });
  const savedIds = useRef(idsOf(initial));
  // "Discuss with AI": which item was picked to talk about
  const [seed, setSeed] = useState<{ text: string; n: number; send?: boolean } | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [discuss, setDiscuss] = useState(!!reviewChat?.display.length);
  const [askBook, setAskBook] = useState(askToBook);
  // Already had or booked a call this week: say so instead of offering the ask
  const callAlready = callsThisWeek && (callsThisWeek.had.length || callsThisWeek.booked.length)
    ? [
        callsThisWeek.had.length ? `Had a call this week (${callsThisWeek.had.join(", ")})` : null,
        callsThisWeek.booked.length ? `Call booked: ${callsThisWeek.booked.join(", ")}` : null,
      ].filter(Boolean).join(". ")
    : null;
  const logged = useMemo(() => new Set(loggedExerciseIds), [loggedExerciseIds]);
  const libByName = useMemo(() => new Map(library.map((l) => [l.name.trim().toLowerCase(), l])), [library]);
  const libById = useMemo(() => new Map(library.map((l) => [l.id, l])), [library]);
  // Library exercises for a pattern ("Accessory" covers upper and lower body)
  const forPattern = (p: string | null) => library.filter((l) => !!p && l.pattern === p);
  const live = status === "live";

  // Live preview of green highlights vs last week
  const preview = useMemo(() => applyProgressions(w, prev), [w, prev]);

  const edit = (fn: (draft: EditableWeek) => EditableWeek) => {
    setW((cur) => fn(cur));
    version.current++;
    setDirty(true);
  };

  // --- Saving. Drafts save themselves a moment after each change, and again
  // when Chirag leaves the page or switches app, so nothing is lost. Live
  // weeks still need Save (it changes what the client sees straight away).
  const wRef = useRef(w);
  wRef.current = w;
  const prevRef = useRef(prev);
  prevRef.current = prev;
  const version = useRef(0); // bumps on every edit
  const savedVersion = useRef(0);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const [autoState, setAutoState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [retry, setRetry] = useState(0);
  const unsaved = () => version.current !== savedVersion.current;

  /** Save the latest edits; saves run one after another, never at the same time */
  function persist(force = false): Promise<void> {
    const p = chain.current.then(async () => {
      if (!force && !unsaved()) return;
      const v = version.current;
      const snap = wRef.current;
      await saveWeek(applyProgressions(snap, prevRef.current), savedIds.current);
      savedIds.current = idsOf(snap);
      savedVersion.current = v;
      if (version.current === v) setDirty(false);
    });
    chain.current = p.catch(() => {});
    return p;
  }

  useEffect(() => {
    if (live || !dirty) return;
    const t = setTimeout(() => {
      setAutoState("saving");
      persist()
        .then(() => setAutoState("saved"))
        .catch((e) => {
          setAutoState("error");
          setError(`Couldn't save (${e instanceof Error ? e.message : String(e)}). Trying again…`);
          setTimeout(() => setRetry((n) => n + 1), 5000);
        });
    }, 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, dirty, live, retry]);
  useEffect(() => {
    if (autoState === "saved" && error?.startsWith("Couldn't save")) setError(null);
  }, [autoState, error]);

  // Fresh data from the server (e.g. the AI changed the draft): take it, unless
  // there are edits here still waiting to save
  useEffect(() => {
    if (live || unsaved()) return;
    setW(initial);
    savedIds.current = idsOf(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  useEffect(() => {
    // Leaving: drafts save right away; live weeks with unsaved edits ask first
    const flush = () => {
      if (!live && unsaved()) persist().catch(() => {});
    };
    const onHide = () => document.visibilityState === "hidden" && flush();
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!unsaved()) return;
      flush();
      e.preventDefault();
      e.returnValue = "";
    };
    const onLinkClick = (e: MouseEvent) => {
      if (!live || !unsaved()) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]");
      if (a && !a.getAttribute("target") && !confirm("You have unsaved changes to this live week. Leave without saving?")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onLinkClick, true);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onLinkClick, true);
      flush(); // leaving the editor inside the app
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);
  const editSession = (si: number, patch: Partial<EditableWeek["sessions"][number]>) =>
    edit((d) => ({ ...d, sessions: d.sessions.map((s, i) => (i === si ? { ...s, ...patch } : s)) }));
  const editExercise = (si: number, xi: number, patch: Partial<Exercise>) =>
    edit((d) => ({
      ...d,
      sessions: d.sessions.map((s, i) => (i === si ? { ...s, exercises: s.exercises.map((e, j) => (j === xi ? { ...e, ...patch } : e)) } : s)),
    }));
  const moveExercise = (si: number, xi: number, dir: -1 | 1) =>
    edit((d) => ({
      ...d,
      sessions: d.sessions.map((s, i) => {
        if (i !== si) return s;
        const ex = [...s.exercises];
        const j = xi + dir;
        if (j < 0 || j >= ex.length) return s;
        [ex[xi], ex[j]] = [ex[j], ex[xi]];
        // Superset letters follow what's next to what after the move
        return { ...s, exercises: relabel(ex, linkedFlags(ex)) };
      }),
    }));

  // Link an exercise to the next one as a superset, or undo that link
  const setLink = (si: number, xi: number, on: boolean) =>
    edit((d) => ({
      ...d,
      sessions: d.sessions.map((s, i) => {
        if (i !== si) return s;
        const linked = linkedFlags(s.exercises);
        linked[xi] = on;
        return { ...s, exercises: relabel(s.exercises, linked) };
      }),
    }));

  // Exercises come from the library: its name, link and video
  function pickLib(si: number, xi: number, lib: LibItem) {
    // Rule 1 (and the rest): a new exercise asks for a video; an approved one doesn't
    const k = videoKey(lib.name);
    const reason = videoRequest({ isNew: !doneBefore.includes(k), flagged: false, status: forms[k], asOf: w.start_date ?? new Date().toISOString().slice(0, 10) });
    editExercise(si, xi, { exercise_name: lib.name, exercise_library_id: lib.id, video_link: lib.video_url ?? null, record_video: !!reason, video_reason: reason });
  }
  function pickName(si: number, xi: number, name: string) {
    const lib = libByName.get(name.trim().toLowerCase());
    if (lib) pickLib(si, xi, lib);
  }
  function changePattern(si: number, xi: number, pattern: string) {
    const cur = w.sessions[si].exercises[xi];
    const lib = cur.exercise_library_id ? libById.get(cur.exercise_library_id) : undefined;
    // Keep the exercise if it fits the new pattern; otherwise choose again
    const keep = !cur.exercise_name || (lib && lib.pattern === pattern);
    editExercise(si, xi, keep ? { pattern } : { pattern, exercise_name: "", exercise_library_id: null, video_link: null });
  }

  // Problems that block approval
  const problems: string[] = [];
  if (!w.start_date) problems.push("Set the week's start date.");
  w.sessions.forEach((s) => s.exercises.forEach((e, i) => !e.exercise_name.trim() && problems.push(`${s.label}: exercise ${i + 1} (${e.pattern}) has no exercise chosen.`)));
  w.sessions.forEach((s) =>
    s.exercises.forEach((e, i) => {
      if (e.exercise_name.trim() && !(e.exercise_library_id && libById.has(e.exercise_library_id)))
        problems.push(`${s.label}: exercise ${i + 1} "${e.exercise_name}" isn't from the library. Pick it from the list (or add it to the library first).`);
    })
  );
  if (!w.schedule.some((d) => d.session_id)) problems.push("No sessions are scheduled on any day.");
  // Sessions in the plan that aren't on any day: the client's schedule won't show them
  const unscheduled = w.sessions.filter((x) => !w.schedule.some((d) => d.session_id === x.id)).map((x) => x.label);
  const unscheduledNote = unscheduled.length ? `${unscheduled.join(", ")} ${unscheduled.length > 1 ? "aren't" : "isn't"} on any day, so the client's schedule won't show ${unscheduled.length > 1 ? "them" : "it"}.` : null;
  const noVideo = w.sessions.flatMap((s) => s.exercises.filter((e) => e.exercise_name && !e.video_link).map((e) => e.exercise_name));

  async function run(kind: string, fn: () => Promise<void>, after?: () => void) {
    setBusy(kind);
    setError(null);
    try {
      await fn();
      setDirty(false);
      after ? after() : router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }
  const save = () => persist(true);

  function removeExercise(si: number, xi: number) {
    const e = w.sessions[si].exercises[xi];
    if (logged.has(e.id) && !confirm(`${clientName} has already logged sets for ${e.exercise_name}. Removing it deletes those logs. Remove anyway?`)) return;
    edit((d) => ({ ...d, sessions: d.sessions.map((s, i) => (i === si ? { ...s, exercises: relabel(s.exercises.filter((_, j) => j !== xi), linkedFlags(s.exercises.filter((_, j) => j !== xi))) } : s)) }));
  }

  // One-line summaries for the folded cards
  const aiCount = (list: { id: string }[] | undefined, ids: string[]) => {
    if (live || !list) return null;
    const n = list.filter((x) => ids.includes(x.id) && !aiDone[x.id]).length;
    return n ? `${n} AI suggestion${n === 1 ? "" : "s"}` : null;
  };
  const sessionSummary = (si: number) => {
    const ex = w.sessions[si].exercises;
    const missing = ex.filter((e) => !e.exercise_name.trim()).length;
    const progressed = (preview.sessions[si]?.exercises ?? []).filter((e) => e.progressed_fields?.length).length;
    return (
      <>
        {ex.length} exercise{ex.length === 1 ? "" : "s"}
        {progressed > 0 && <span className="text-done"> · {progressed} progressed</span>}
        {(() => { const a = aiCount(review?.exercises, ex.map((e) => e.id)); return a ? <span className="font-semibold text-navy"> · {a}</span> : null; })()}
        {missing > 0 && <span className="font-semibold text-[#9A5419]"> · {missing} not chosen</span>}
      </>
    );
  };

  return (
    <div className="pb-48 md:pb-24">
      <header className="mb-4 mt-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Week {w.week_number} <span className="text-base font-normal text-muted">· {clientName}</span>
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            <Pill tone={live ? "navy" : "amber"}>{live ? "Live: the client sees this" : "Draft: hidden from the client"}</Pill>
            {templateName && <span>{templateName}{templateWeek ? ` · block week ${templateWeek} of 4` : ""}</span>}
            {prevWeekNumber && <span>Green = progressed vs Week {prevWeekNumber}</span>}
          </p>
        </div>
      </header>

      {plan && (() => {
        const gap = planGap(plan, w.sessions.map((x) => ({ id: x.id, exercise_prescriptions: x.exercises.filter((e) => e.exercise_name.trim()) })));
        const off = gap.changed + gap.outside + gap.swapped + gap.missing;
        const parts = [
          gap.changed > 0 && `${gap.changed} changed from the plan`,
          gap.swapped > 0 && `${gap.swapped} in another exercise's place`,
          gap.outside > 0 && `${gap.outside} not in the plan`,
          gap.missing > 0 && `${gap.missing} in the plan but not here (${plan.missing.join(", ")})`,
        ].filter(Boolean);
        return (
          <div className={`mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-r-xl border-l-4 px-4 py-2 text-sm text-ink ${off ? "border-amber bg-amber-tint" : "border-navy bg-white"}`}>
            <span>
              <b>Phase plan: {plan.phaseType}, Week {plan.week} of 4</b> (weeks {plan.fromWeek} to {plan.toWeek}{plan.blocks > 1 ? `, block ${plan.position} of ${plan.blocks}` : ""}).{" "}
              {off ? `${gap.total - gap.changed - gap.outside - gap.swapped} of ${gap.total} exercises are as planned: ${parts.join(", ")}.` : live ? "Every exercise is as the plan had it." : "Sets, reps, rest and loads are the plan's. Change any of them here; the plan stays as it is."}
            </span>
            {!live && off > 0 && (
              <button
                disabled={!!busy}
                onClick={async () => {
                  if (!window.confirm(`Rebuild Week ${w.week_number} from the plan? Its sessions and exercises are replaced by the plan's, and any change made here is lost. The week's days, check-in questions and mobility stay.`)) return;
                  setBusy("rebuild");
                  setError(null);
                  try {
                    // Let a save that is under way finish, and drop edits still waiting: the rebuild replaces them
                    await chain.current;
                    savedVersion.current = version.current;
                    setDirty(false);
                    await rebuildDraftFromPlan(clientId, w.id);
                    window.location.reload();
                  } catch (e) {
                    setError((e as Error).message);
                    setBusy(null);
                  }
                }}
                className="font-semibold text-navy disabled:opacity-50"
              >
                {busy === "rebuild" ? "Rebuilding…" : "Rebuild from the plan"}
              </button>
            )}
            <Link href={`/coach/clients/${clientId}?tab=profile&view=review#step-10`} className="font-medium text-navy">
              Open the plan →
            </Link>
          </div>
        );
      })()}

      {notes.length > 0 && (
        <div className="mb-4 flex flex-col gap-2">
          {notes.map((n) => (
            <div key={n.id} className="flex items-start justify-between gap-3 rounded-r-xl border-l-4 border-amber bg-amber-tint px-4 py-2 text-sm text-ink">
              {n.body}
              <button
                onClick={async () => {
                  await createClient().from("coach_notes").update({ resolved_at: new Date().toISOString() }).eq("id", n.id);
                  setNotes(notes.filter((x) => x.id !== n.id));
                }}
                className="shrink-0 text-xs font-medium text-[#9A5419]"
              >
                Dismiss
              </button>
            </div>
          ))}
        </div>
      )}

      {!live && (
        <Card className="mb-4">
          <SectionTitle aside={aiReview && !isStuck(aiReview) && aiReview.status !== "running" ? <span className="text-xs text-muted">{when(aiReview.created_at)}</span> : undefined}>AI review</SectionTitle>
          {!aiReview || isStuck(aiReview) || aiReview.status === "failed" || aiReview.status === "rejected" ? (
            <div className="flex flex-col gap-2">
              {aiReview?.status === "failed" && <p className="text-sm text-red-700">Last try failed: {aiReview.error}</p>}
              {aiReview && isStuck(aiReview) && <p className="text-sm text-red-700">The last review didn&apos;t finish.</p>}
              <p className="text-sm text-muted">Claude compares this draft with what {clientName.split(/\s+/)[0]} logged, their check-ins, chat and health register, then suggests Progress, Hold, Deload or a change for every exercise, cardio session and mobility drill. Nothing changes until you press Apply.</p>
              <AiButton body={{ kind: "week_plan", weekId: w.id }} label="Ask AI to review this draft" disabled={dirty} disabledReason={dirty ? "Save your changes first, so the review sees them." : undefined} />
            </div>
          ) : aiReview.status === "running" ? (
            <p className="text-sm text-muted">{isQueued(aiReview) ? QUEUED_NOTE : "Claude is reviewing this draft. Refresh the page in a minute or two."}</p>
          ) : review ? (
            <div className="flex flex-col gap-3">
              {review.basis && (
                <p className={`text-xs font-medium ${review.basis.complete ? "text-done" : "text-[#9A5419]"}`}>
                  {review.basis.complete ? "✓ Reviewed with the full week" : `Reviewed before the week was complete (${review.basis.note}). It runs again by itself once it is.`}
                </p>
              )}
              <ReadMore text={review.overall} />
              {review.flags.length > 0 && (
                <details className="group rounded-r-xl border-l-4 border-amber bg-amber-tint px-3 py-2">
                  <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-wide text-[#9A5419] [&::-webkit-details-marker]:hidden">
                    Check these ({review.flags.length}) <span className="font-normal normal-case group-open:hidden">· tap to open</span>
                  </summary>
                  <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted">Tick the ones you want, then update or discuss just those.</span>
                    <button
                      type="button"
                      onClick={() => setPicked(picked.size === review.flags.length ? new Set() : new Set(review.flags.map((_, i) => i)))}
                      className="shrink-0 font-semibold text-[#9A5419]"
                    >
                      {picked.size === review.flags.length ? "Clear" : "Select all"}
                    </button>
                  </div>
                  <ul className="mt-1 flex flex-col gap-1.5 text-sm text-ink">
                    {review.flags.map((f, i) => (
                      <li key={i} className="flex items-start justify-between gap-3">
                        <label className="flex min-w-0 items-start gap-2">
                          <input
                            type="checkbox"
                            className="mt-1 h-4 w-4 shrink-0 accent-[#9A5419]"
                            checked={picked.has(i)}
                            onChange={(e) => {
                              const next = new Set(picked);
                              if (e.target.checked) next.add(i);
                              else next.delete(i);
                              setPicked(next);
                            }}
                          />
                          <span className="min-w-0">{f}</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setDiscuss(true);
                            setSeed((s) => ({ text: `About "${f}": `, n: (s?.n ?? 0) + 1 }));
                          }}
                          className="shrink-0 rounded-md border border-[#9A5419]/30 bg-white px-2 py-0.5 text-xs font-semibold text-[#9A5419]"
                        >
                          Discuss
                        </button>
                      </li>
                    ))}
                  </ul>
                  {picked.size > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2 border-t border-[#9A5419]/20 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          const items = review.flags.filter((_, i) => picked.has(i));
                          setDiscuss(true);
                          setSeed((s) => ({
                            text: `Make these changes in the draft:\n${items.map((f, k) => `${k + 1}. ${f}`).join("\n")}\n\nLeave everything else in the review as it is.`,
                            n: (s?.n ?? 0) + 1,
                            send: true,
                          }));
                          setPicked(new Set());
                        }}
                        className="rounded-lg bg-[#9A5419] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Update selected ({picked.size})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const items = review.flags.filter((_, i) => picked.has(i));
                          setDiscuss(true);
                          setSeed((s) => ({ text: `About these:\n${items.map((f, k) => `${k + 1}. ${f}`).join("\n")}\n\n`, n: (s?.n ?? 0) + 1 }));
                        }}
                        className="rounded-lg border border-[#9A5419]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#9A5419]"
                      >
                        Discuss selected
                      </button>
                    </div>
                  )}
                </details>
              )}
              <div className="rounded-xl border border-line px-3 py-2">
                <button type="button" onClick={() => setDiscuss((d) => !d)} className="flex w-full items-center justify-between text-left text-sm font-semibold text-navy">
                  <span>💬 Discuss with AI{reviewChat?.display.length ? ` (${Math.ceil(reviewChat.display.length / 2)})` : ""}</span>
                  <span className="text-xs font-normal text-muted">{discuss ? "Hide" : "Ask it to change or explain anything"}</span>
                </button>
                {discuss && (
                  <div className="mt-2">
                    <p className="mb-2 text-xs text-muted">
                      Talk through the review: ask why, push back, or tell it what to change (exercises, cardio, mobility, instructions, check-in, the note). Changes land in this draft straight away, and the page reloads them; you still approve the week.
                    </p>
                    <AiChat
                      chatId={reviewChat?.id ?? null}
                      clientId={clientId}
                      clientName={clientName}
                      initial={reviewChat?.display ?? []}
                      weekId={w.id}
                      seed={seed}
                      onSeedUsed={() => setSeed(null)}
                      beforeSend={async () => {
                        if (unsaved()) await persist();
                      }}
                      onChanged={() => router.refresh()}
                    />
                  </div>
                )}
              </div>
              {review.client_note && (
                <div className="rounded-lg bg-paper px-3 py-2 text-sm">
                  <p className="text-xs font-semibold text-muted">Suggested &ldquo;New this week&rdquo; note</p>
                  <p className="text-ink">{review.client_note}</p>
                  <button onClick={() => edit((d) => ({ ...d, client_note: review.client_note }))} className="mt-1 text-xs font-semibold text-navy">Use this note</button>
                </div>
              )}
              <p className="text-xs text-muted">Suggestions sit under each item below. Apply fills in the values; you still save and approve as usual.</p>
              <AiButton body={{ kind: "week_plan", weekId: w.id }} label="Review again" variant="link" disabled={dirty} disabledReason={dirty ? "Save first." : undefined} />
            </div>
          ) : null}
        </Card>
      )}

      <div className="flex flex-col gap-4">
        {lastWeek && <LastWeekCard lw={lastWeek} />}

        {/* Week details */}
        <Fold
          desktopOpen
          title="Week details"
          summary={[phaseNow?.title ?? w.phase_label, w.start_date ? `starts ${niceDate(w.start_date)}` : "no start date", w.client_note ? "has a “New this week” note" : null, `${w.important_instructions.length} instruction${w.important_instructions.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
        >
          <div className="grid gap-3 md:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
              Training phase (shown to client)
              <input className={inp} value={w.phase_label ?? ""} onChange={(e) => edit((d) => ({ ...d, phase_label: e.target.value }))} />
              {phaseNow && <span className="font-medium text-ink">{phaseNow.title} of 4</span>}
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
              Week starts (Day 1)
              <input type="date" className={`${inp} block h-[2.375rem] appearance-none text-left`} value={w.start_date ?? ""} onChange={(e) => edit((d) => ({ ...d, start_date: e.target.value || null }))} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
              Concerns (shown to client)
              <AutoTextarea className={inp} value={w.concerns ?? ""} onChange={(e) => edit((d) => ({ ...d, concerns: e.target.value }))} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted md:col-span-3">
              &ldquo;New this week&rdquo; note (amber box on the client&apos;s plan)
              <AutoTextarea className={inp} rows={2} value={w.client_note ?? ""} onChange={(e) => edit((d) => ({ ...d, client_note: e.target.value || null }))} />
            </label>
          </div>
          <p className="mt-3 text-xs font-semibold text-muted">Important instructions</p>
          <ol className="mt-1 flex flex-col gap-2">
            {w.important_instructions.map((line, i) => (
              <li key={i} className="flex gap-2">
                <span className="pt-1.5 text-sm text-muted">{i + 1}.</span>
                <AutoTextarea
                  className={inp}
                  value={line}
                  onChange={(e) => edit((d) => ({ ...d, important_instructions: d.important_instructions.map((l, j) => (j === i ? e.target.value : l)) }))}
                />
                <button onClick={() => edit((d) => ({ ...d, important_instructions: d.important_instructions.filter((_, j) => j !== i) }))} className="text-sm text-muted" aria-label="Remove instruction">
                  ✕
                </button>
              </li>
            ))}
          </ol>
          <button onClick={() => edit((d) => ({ ...d, important_instructions: [...d.important_instructions, ""] }))} className="mt-2 text-sm font-medium text-navy">
            + Add instruction
          </button>
        </Fold>

        {/* Personal check-in questions */}
        <Fold
          desktopOpen
          title="Your check-in this week"
          summary={(() => {
            const n = w.checkin_questions.filter((q) => q.text.trim()).length;
            const ai = !live && review?.checkin && !review.checkin_applied ? review.checkin.filter((c) => c.action !== "keep").length : 0;
            const added = !live ? review?.checkin_applied?.added.filter((a) => w.checkin_questions.some((q) => q.id === a.id)).length ?? 0 : 0;
            return (
              <>
                {n ? `${n} personal question${n === 1 ? "" : "s"}` : "No personal questions"}
                {added > 0 && <span className="font-semibold text-navy"> · {added} added by AI</span>}
                {ai > 0 && <span className="font-semibold text-navy"> · {ai} AI suggestion{ai === 1 ? "" : "s"}</span>}
              </>
            );
          })()}
        >
          <CheckinEditor questions={w.checkin_questions} onChange={(q) => edit((d) => ({ ...d, checkin_questions: q }))} suggestions={live ? undefined : review?.checkin} applied={live ? undefined : review?.checkin_applied} />
        </Fold>

        {/* Schedule */}
        <Fold
          desktopOpen
          title="Schedule"
          summary={
            <>
              {w.schedule.map((d) => `D${d.day_number} ${[w.sessions.find((s) => s.id === d.session_id)?.label.replace(/^Session\s*/i, "S"), d.mobility_set ? `M${d.mobility_set}` : null, ...w.cardio.flatMap((c, ci) => (c.day_number === d.day_number ? [`C${ci + 1}`] : []))].filter(Boolean).join("+") || "rest"}`).join(" · ")}
              {unscheduledNote && <span className="block font-medium text-[#9A5419]">⚠ {unscheduledNote}</span>}
            </>
          }
        >
          {unscheduledNote && <p className="mb-2 rounded-lg bg-amber-tint px-3 py-2 text-sm text-ink">⚠ {unscheduledNote} Pick a day for {unscheduled.length > 1 ? "them" : "it"} below.</p>}
          {w.cardio.length > 0 && (
            <p className="mb-2 text-xs text-muted">
              Cardio: {w.cardio.map((c, ci) => `C${ci + 1} ${c.mode || "(no type yet)"}${c.day_number ? "" : " (any day)"}`).join(" · ")}. Tap C1, C2… on a day to put it there; tap it again to make it any day.
            </p>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-7">
            {w.schedule.map((d, i) => (
              <div key={d.day_number} className="grid grid-cols-[3.25rem_1fr_1fr] items-center gap-2 rounded-lg bg-paper p-2 sm:block">
                <p className="text-xs font-bold text-ink sm:mb-1">Day {d.day_number}</p>
                <select
                  aria-label={`Day ${d.day_number} session`}
                  className={inp}
                  value={d.session_id ?? ""}
                  onChange={(e) => edit((x) => ({ ...x, schedule: x.schedule.map((s, j) => (j === i ? { ...s, session_id: e.target.value || null } : s)) }))}
                >
                  <option value="">No session</option>
                  {w.sessions.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
                <select
                  aria-label={`Day ${d.day_number} mobility`}
                  className={`${inp} sm:mt-1`}
                  value={d.mobility_set ?? ""}
                  onChange={(e) => edit((x) => ({ ...x, schedule: x.schedule.map((s, j) => (j === i ? { ...s, mobility_set: (e.target.value || null) as "A" | "B" | null } : s)) }))}
                >
                  <option value="">No mobility</option>
                  <option value="A">Mobility A</option>
                  <option value="B">Mobility B</option>
                </select>
                {w.cardio.length > 0 && (
                  <div className="col-span-3 flex flex-wrap items-center gap-1 sm:mt-1.5">
                    <span className="mr-0.5 text-[11px] text-muted sm:hidden">Cardio</span>
                    {w.cardio.map((c, ci) => {
                      const on = c.day_number === d.day_number;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          aria-pressed={on}
                          title={`${c.mode || `Cardio ${ci + 1}`}${on ? "" : c.day_number ? ` (now on Day ${c.day_number}; tap to move here)` : " (any day; tap to put it here)"}`}
                          aria-label={`Cardio ${ci + 1}${c.mode ? ` ${c.mode}` : ""} on Day ${d.day_number}`}
                          onClick={() => edit((x) => ({ ...x, cardio: x.cardio.map((y, j) => (j === ci ? { ...y, day_number: on ? null : d.day_number } : y)) }))}
                          className={`rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${on ? "border-[#2F8F83] bg-[#2F8F83] text-white" : "border-line bg-white text-muted"}`}
                        >
                          C{ci + 1}
                        </button>
                      );
                    })}
                  </div>
                )}
                <p className="col-span-3 text-[11px] text-[#2F8F83] empty:hidden sm:mt-1">{w.cardio.filter((c) => c.day_number === d.day_number).map((c) => c.mode).filter(Boolean).join(", ")}</p>
              </div>
            ))}
          </div>
        </Fold>

        {/* Sessions */}
        {w.sessions.map((s, si) => (
          <Fold
            key={s.id}
            flush
            desktopOpen
            closeLabel={`Collapse ${s.label || `Session ${si + 1}`}`}
            title={s.label || `Session ${si + 1}`}
            summary={sessionSummary(si)}
          >
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
              <div className="w-40">
                <input className={`${inp} font-bold`} value={s.label} onChange={(e) => editSession(si, { label: e.target.value })} aria-label="Session name" />
              </div>
              <div className="order-last basis-full md:order-none md:basis-0 md:flex-1">
                <AutoTextarea className={inp} value={s.warmup ?? ""} onChange={(e) => editSession(si, { warmup: e.target.value })} placeholder="Warm up" aria-label="Warm up" />
              </div>
              <button
                onClick={() => {
                  const hasLogs = s.exercises.some((e) => logged.has(e.id));
                  if (!confirm(hasLogs ? `${s.label} has logged sets that will be deleted. Remove the session?` : `Remove ${s.label}?`)) return;
                  edit((d) => ({ ...d, sessions: d.sessions.filter((_, i) => i !== si), schedule: d.schedule.map((x) => (x.session_id === s.id ? { ...x, session_id: null } : x)) }));
                }}
                className="ml-auto text-sm text-muted"
              >
                Remove session
              </button>
            </div>
            <ol className="divide-y divide-line">
              {s.exercises.map((e, xi) => {
                const p = new Set(preview.sessions[si]?.exercises[xi]?.progressed_fields ?? []);
                const g = (f: string) => inpG(p.has(f));
                return (
                  <li key={e.id} className={`px-4 py-3 ${lastWeek ? "lg:grid lg:grid-cols-[minmax(0,1fr)_14rem] lg:gap-4" : ""} ${e.superset ? "border-l-4 border-l-[#2F8F83]" : ""}`}>
                  <div className="flex min-w-0 flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-center text-xs font-bold ${e.superset ? "w-7 rounded bg-[#E6F2F0] py-0.5 text-[#2F8F83]" : "w-5 text-muted"}`} title={e.superset ? `Superset ${e.superset}` : undefined}>
                        {e.superset ? `${e.superset}${s.exercises.slice(0, xi + 1).filter((x) => x.superset === e.superset).length}` : xi + 1}
                      </span>
                      <div className="w-32 md:w-40">
                        <select aria-label="Pattern" className={inp} value={e.pattern ?? ""} onChange={(ev) => changePattern(si, xi, ev.target.value)}>
                          {!e.pattern && <option value="">Pattern</option>}
                          {[e.pattern, ...PATTERNS].filter((x, i, a) => x && a.indexOf(x) === i).map((x) => <option key={x!}>{x}</option>)}
                        </select>
                      </div>
                      <div className="order-last basis-full md:order-none md:basis-0 md:flex-1">
                        {(() => {
                          const opts = forPattern(e.pattern);
                          const cur = e.exercise_library_id ? libById.get(e.exercise_library_id) : undefined;
                          const value = cur ? cur.id : e.exercise_name ? "__unlisted" : "";
                          // Accessories: upper and lower body in their own groups
                          const groups = e.pattern === "Accessory"
                            ? (["Upper Body Accessory", "Lower Body Accessory"] as const).map((g) => [g.replace(" Accessory", ""), opts.filter((l) => l.movement === g)] as const)
                                .concat([["Other", opts.filter((l) => !l.movement?.endsWith("Accessory"))] as const])
                            : [["", opts] as const];
                          return (
                            <select
                              aria-label="Exercise"
                              className={`${inp} ${!cur ? "border-amber" : ""}`}
                              value={value}
                              onChange={(ev) => {
                                const lib = libById.get(ev.target.value);
                                if (lib) pickLib(si, xi, lib);
                              }}
                            >
                              <option value="" disabled>{e.pattern ? `Choose ${/^[AEIOU]/i.test(e.pattern) ? "an" : "a"} ${e.pattern} exercise (${opts.length})` : "Pick a pattern first"}</option>
                              {value === "__unlisted" && <option value="__unlisted">{e.exercise_name} (not in the library)</option>}
                              {cur && !opts.includes(cur) && <option value={cur.id}>{cur.name}</option>}
                              {groups.map(([label, list]) =>
                                !list.length ? null : label ? (
                                  <optgroup key={label} label={label}>
                                    {list.map((l) => <option key={l.id} value={l.id}>{l.name}{l.video_url ? "" : " (no video)"}</option>)}
                                  </optgroup>
                                ) : (
                                  list.map((l) => <option key={l.id} value={l.id}>{l.name}{l.video_url ? "" : " (no video)"}</option>)
                                )
                              )}
                            </select>
                          );
                        })()}
                      </div>
                      <div className="ml-auto flex shrink-0 items-center text-muted">
                        {e.exercise_name && (history[videoKey(e.exercise_name)]?.length || lastWeek?.exercises[videoKey(e.exercise_name)]) ? (
                          <ExerciseHistory name={e.exercise_name} points={history[videoKey(e.exercise_name)] ?? []} weeks={historyWeeks} unit={unit} last={lastWeek?.exercises[videoKey(e.exercise_name)]} lastWeekNumber={lastWeek?.weekNumber} />
                        ) : null}
                        {e.video_link ? (
                          <a href={e.video_link} target="_blank" rel="noreferrer" className="px-1.5 py-1 md:px-2 text-navy" title={e.video_link} aria-label="Open video">▶</a>
                        ) : (
                          <span className="px-1.5 py-1 md:px-2 text-line" title="No video link">–</span>
                        )}
                        <button onClick={() => moveExercise(si, xi, -1)} className="px-1.5 py-1 md:px-2" aria-label="Move up">↑</button>
                        <button onClick={() => moveExercise(si, xi, 1)} className="px-1.5 py-1 md:px-2" aria-label="Move down">↓</button>
                        <button onClick={() => removeExercise(si, xi)} className="px-1.5 py-1 md:px-2" aria-label="Remove exercise">✕</button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 md:grid-cols-[7.5rem_9.5rem_8.5rem_1fr]">
                      <Field label="Sets"><StepInput label="sets" className={g("sets")} inputMode="numeric" value={e.prescribed_sets != null ? String(e.prescribed_sets) : ""} bump={(v, dir) => String(Math.max(1, (parseInt(v, 10) || 0) + dir))} onValue={(v) => {
                        const n = v ? parseInt(v, 10) || null : null;
                        editExercise(si, xi, { prescribed_sets: n, set_plan: resizePlan(e.set_plan, n) });
                      }} /></Field>
                      <Field label="Reps"><StepInput label="reps" className={g("reps")} value={e.prescribed_reps ?? ""} bump={bumpReps} onValue={(v) => editExercise(si, xi, { prescribed_reps: v })} /></Field>
                      <Field label="Rest"><StepInput label="rest" className={inp} value={e.prescribed_rest ?? ""} bump={bumpRest} onValue={(v) => editExercise(si, xi, { prescribed_rest: v || null })} /></Field>
                      <Field label="Weight"><StepInput label="weight" className={g("weight")} value={e.prescribed_weight ?? ""} placeholder="12 kg dumbbell" bump={bumpWeight} onValue={(v) => editExercise(si, xi, { prescribed_weight: v || null })} /></Field>
                    </div>
                    {plan && e.exercise_name.trim() && (() => {
                      const l = plan.lines[e.id];
                      if (!l) return live ? null : <p className="text-xs text-muted">Not in the phase plan.</p>;
                      // In another exercise's place: the plan's sets, reps and rest apply, its load does not
                      const p = l.planExercise ? { ...l.planned, weight: null, pct: null } : l.planned;
                      const same = followsPlan(e, p);
                      return (
                        <p className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs ${same ? "text-muted" : "text-[#9A5419]"}`}>
                          <span>
                            <b>Plan, week {plan.week}:</b> {l.planExercise ? `${l.planExercise} here · ` : ""}{plannedText(p)} · {l.aim === "maintain" ? "Maintain" : "Progress"}
                            {same ? "" : " · changed here"}{e.set_plan?.length ? " · set by set here" : ""}
                          </span>
                          {!live && !same && (
                            <button
                              onClick={() => editExercise(si, xi, {
                                prescribed_sets: p.sets ?? e.prescribed_sets, prescribed_reps: p.reps ?? e.prescribed_reps, prescribed_rest: p.rest ?? e.prescribed_rest,
                                prescribed_weight: p.weight ?? e.prescribed_weight, set_plan: null,
                              })}
                              className="font-semibold text-navy"
                            >
                              Use the plan
                            </button>
                          )}
                        </p>
                      );
                    })()}
                    <SetPlan ex={e} onChange={(patch) => editExercise(si, xi, patch)} />
                    <div className="grid gap-2 md:grid-cols-[1fr_1fr_auto_auto] md:items-center">
                      <AutoTextarea aria-label="Instructions" className={inp} value={e.instructions ?? ""} placeholder="Instructions for the client (optional)" onChange={(ev) => editExercise(si, xi, { instructions: ev.target.value || null })} />
                      <input aria-label="Video link" className={inp} value={e.video_link ?? ""} placeholder="Video link" onChange={(ev) => editExercise(si, xi, { video_link: ev.target.value || null })} />
                      <label className="flex items-center gap-1.5 text-xs text-muted">
                        <input type="checkbox" checked={e.record_video} onChange={(ev) => editExercise(si, xi, { record_video: ev.target.checked, video_reason: ev.target.checked ? e.video_reason ?? null : null })} />
                        Ask for a video
                      </label>
                      <label className="flex items-center gap-1.5 text-xs text-muted" title="Last set: as many good reps as possible, 1-2 short of failure. The app estimates their 1-rep max from it.">
                        <input type="checkbox" checked={!!e.rep_test} onChange={(ev) => editExercise(si, xi, { rep_test: ev.target.checked })} />
                        Rep test (last set)
                      </label>
                    </div>
                    <FormStatusLine status={e.exercise_name ? forms[videoKey(e.exercise_name)] : undefined} comments={e.exercise_name ? formNotes[videoKey(e.exercise_name)] : undefined} reason={e.record_video ? (e.video_reason as VideoReason | null | undefined) : null} />
                    {e.coach_suggestion && (
                      <p className="flex items-start justify-between gap-3 rounded-md bg-amber-tint px-2 py-1 text-xs text-ink">
                        <span><b>Suggestion:</b> {e.coach_suggestion}</span>
                        <button onClick={() => editExercise(si, xi, { coach_suggestion: null })} className="shrink-0 text-[#9A5419]">Dismiss</button>
                      </p>
                    )}
                    {(() => {
                      const a = live ? undefined : aiFor(review?.exercises, e.id);
                      if (!a) return null;
                      const changes = [
                        a.swap_to && `swap to ${a.swap_to}`,
                        a.sets != null && a.sets !== e.prescribed_sets && `${a.sets} sets`,
                        a.reps && a.reps !== e.prescribed_reps && `${a.reps} reps`,
                        a.weight && a.weight !== e.prescribed_weight && a.weight,
                        a.rest && a.rest !== e.prescribed_rest && `rest ${a.rest}`,
                        a.set_plan?.length && `set by set: ${a.set_plan.map((t) => `${t.reps ?? e.prescribed_reps ?? "?"}${t.weight ? ` @ ${t.weight}` : ""}`).join(", ")}`,
                      ].filter(Boolean) as string[];
                      return (
                        <AiSuggestion
                          verdict={a.verdict}
                          reasoning={a.reasoning}
                          changes={changes}
                          applied={aiDone[e.id] === "applied"}
                          onApply={() => {
                            if (a.swap_to) pickName(si, xi, a.swap_to);
                            // A per-set plan from the AI replaces the sets; a plain reps/weight
                            // change on a set-by-set exercise makes every set the same again.
                            const sets = a.set_plan?.length ? a.set_plan.length : a.sets ?? e.prescribed_sets;
                            const plan = a.set_plan?.length ? a.set_plan : a.reps || a.weight ? null : resizePlan(e.set_plan, sets);
                            editExercise(si, xi, {
                              ...(sets != null ? { prescribed_sets: sets } : {}),
                              ...(a.reps ? { prescribed_reps: a.reps } : {}),
                              ...(a.weight ? { prescribed_weight: a.weight } : {}),
                              ...(a.rest ? { prescribed_rest: a.rest } : {}),
                              set_plan: plan,
                            });
                            mark(e.id, "applied");
                          }}
                          onDismiss={() => mark(e.id, "dismissed")}
                        />
                      );
                    })()}
                    {xi < s.exercises.length - 1 && (
                      <button
                        onClick={() => setLink(si, xi, !(e.superset && e.superset === s.exercises[xi + 1].superset))}
                        className="self-start text-xs font-medium text-[#2F8F83]"
                      >
                        {e.superset && e.superset === s.exercises[xi + 1].superset ? `Superset ${e.superset} with the next · Unlink` : "⇅ Superset with the next exercise"}
                      </button>
                    )}
                  </div>
                  {lastWeek && <ExerciseAside entries={e.exercise_name ? lastWeek.exercises[videoKey(e.exercise_name)] : undefined} points={e.exercise_name ? history[videoKey(e.exercise_name)] : undefined} unit={unit} />}
                  </li>
                );
              })}
            </ol>
            <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-2">
              <button onClick={() => editSession(si, { exercises: [...s.exercises, blankExercise(s.exercises.length)] })} className="text-sm font-medium text-navy">
                + Add exercise
              </button>
              <div className="w-full md:ml-auto md:max-w-md">
                <AutoTextarea className={inp} value={s.cooldown ?? ""} onChange={(e) => editSession(si, { cooldown: e.target.value })} placeholder="Cool down" aria-label="Cool down" />
              </div>
            </div>
          </Fold>
        ))}
        <button
          onClick={() =>
            edit((d) => ({
              ...d,
              sessions: [...d.sessions, { id: uuid(), label: `Session ${d.sessions.length + 1}`, order_index: d.sessions.length, warmup: "5 minutes of jogging/cycling/brisk walking/rope skipping", cooldown: "Perform static stretching relevant to the muscle groups trained.", exercises: [blankExercise(0)] }],
            }))
          }
          className="self-start text-sm font-medium text-navy"
        >
          + Add a session
        </button>

        {/* Cardio */}
        <Fold
          desktopOpen
          title="Cardio"
          summary={[w.cardio.length ? w.cardio.map((c) => [c.day_number ? `D${c.day_number}` : null, c.mode].filter(Boolean).join(" ")).join(" · ") : "None", aiCount(review?.cardio, w.cardio.map((c) => c.id))].filter(Boolean).join(" · ")}
        >
          <div className="flex flex-col gap-2">
            {w.cardio.map((c, i) => {
              const p = new Set(preview.cardio[i]?.progressed_fields ?? []);
              const set = (patch: Partial<typeof c>) => edit((d) => ({ ...d, cardio: d.cardio.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
              const a = live ? undefined : aiFor(review?.cardio, c.id);
              const cChanges = a ? ([a.duration && a.duration !== c.duration && a.duration, a.intensity && a.intensity !== c.intensity && a.intensity].filter(Boolean) as string[]) : [];
              return (
                <div key={c.id} className={lastWeek ? "lg:grid lg:grid-cols-[minmax(0,1fr)_14rem] lg:gap-4" : ""}>
                <div className="flex min-w-0 flex-col gap-1">
                <div className="flex items-center gap-1">
                  <p className="text-xs font-bold text-[#2F8F83]">C{i + 1}</p>
                  {lastWeek && <CardioButton mode={c.mode} entries={c.mode ? lastWeek.cardio[videoKey(c.mode)] : undefined} unplanned={lastWeek.unplannedCardio.filter((u) => c.mode && videoKey(u.mode) === videoKey(c.mode))} weekNumber={lastWeek.weekNumber} />}
                </div>
                <div className={`grid grid-cols-2 gap-2 rounded-lg bg-paper p-2 md:grid-cols-[5rem_1fr_8rem_1fr_6rem_2fr_auto] ${lastWeek ? "lg:grid-cols-[5rem_1.6fr_7rem_1fr_5rem_auto]" : ""}`}>
                  <select className={inp} value={c.day_number ?? ""} onChange={(e) => set({ day_number: e.target.value ? Number(e.target.value) : null })} aria-label="Day">
                    <option value="">Any day</option>
                    {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>Day {n}</option>)}
                  </select>
                  <input className={inp} value={c.mode} onChange={(e) => set({ mode: e.target.value })} placeholder="Mode (Cycling)" aria-label="Mode" />
                  <input className={inpG(p.has("duration"))} value={c.duration ?? ""} onChange={(e) => set({ duration: e.target.value || null })} placeholder="30 minutes" aria-label="Duration" />
                  <input className={inp} value={c.intensity ?? ""} onChange={(e) => set({ intensity: e.target.value || null })} placeholder="Zone 2" aria-label="Intensity" />
                  <input className={inp} value={c.work_rest ?? ""} onChange={(e) => set({ work_rest: e.target.value || null })} placeholder="Work:rest" aria-label="Work to rest" />
                  <AutoTextarea className={`${inp} ${lastWeek ? "lg:order-last lg:col-span-full" : ""}`} value={c.instructions ?? ""} onChange={(e) => set({ instructions: e.target.value || null })} placeholder="Instructions" aria-label="Instructions" />
                  <button onClick={() => edit((d) => ({ ...d, cardio: d.cardio.filter((_, j) => j !== i) }))} className="col-span-2 justify-self-end px-2 text-sm text-muted md:col-span-1" aria-label="Remove cardio">✕</button>
                </div>
                {a && (
                  <AiSuggestion
                    verdict={a.verdict}
                    reasoning={a.reasoning}
                    changes={cChanges}
                    applied={aiDone[c.id] === "applied"}
                    onApply={() => {
                      set({ ...(a.duration ? { duration: a.duration } : {}), ...(a.intensity ? { intensity: a.intensity } : {}) });
                      mark(c.id, "applied");
                    }}
                    onDismiss={() => mark(c.id, "dismissed")}
                  />
                )}
                </div>
                {lastWeek && <CardioAside entries={c.mode ? lastWeek.cardio[videoKey(c.mode)] : undefined} unplanned={lastWeek.unplannedCardio.filter((u) => c.mode && videoKey(u.mode) === videoKey(c.mode))} />}
                </div>
              );
            })}
          </div>
          <button
            onClick={() => edit((d) => ({ ...d, cardio: [...d.cardio, { id: uuid(), day_number: null, mode: "", type: null, duration: null, work_rest: null, intensity: "Zone 2", instructions: "Mention the average heart rate, duration, speed, cadence", order_index: d.cardio.length, progressed_fields: [] }] }))}
            className="mt-2 text-sm font-medium text-navy"
          >
            + Add cardio
          </button>
        </Fold>

        {/* Mobility */}
        <div className="grid gap-4 md:grid-cols-2">
          {(["A", "B"] as const).map((set) => (
            <Fold
              key={set}
              desktopOpen
              title={`Mobility · Set ${set}`}
              summary={[`${w.mobility.filter((m) => m.set_label === set).length} drills`, aiCount(review?.mobility, w.mobility.filter((m) => m.set_label === set).map((m) => m.id))].filter(Boolean).join(" · ")}
            >
              <div className="flex flex-col gap-1.5">
                {w.mobility.map((m, i) => {
                  if (m.set_label !== set) return null;
                  const p = new Set(preview.mobility[i]?.progressed_fields ?? []);
                  const upd = (patch: Partial<typeof m>) => edit((d) => ({ ...d, mobility: d.mobility.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
                  const a = live ? undefined : aiFor(review?.mobility, m.id);
                  const mChanges = a ? ([a.swap_to && `swap to ${a.swap_to}`, a.sets != null && a.sets !== m.sets && `${a.sets} sets`, a.reps && a.reps !== m.reps && a.reps].filter(Boolean) as string[]) : [];
                  return (
                    <div key={m.id} className="flex flex-col gap-1">
                    <div className="grid grid-cols-[1fr_3rem_5rem_auto] gap-1.5">
                      <input
                        className={inp}
                        list="lib-Mobility"
                        value={m.exercise_name}
                        onChange={(e) => {
                          const lib = libByName.get(e.target.value.trim().toLowerCase());
                          upd({ exercise_name: e.target.value, video_link: lib?.video_url ?? m.video_link });
                        }}
                        aria-label="Mobility drill"
                      />
                      <input className={inpG(p.has("sets"))} value={m.sets ?? ""} onChange={(e) => upd({ sets: e.target.value ? parseInt(e.target.value, 10) || null : null })} aria-label="Sets" />
                      <input className={inpG(p.has("reps"))} value={m.reps ?? ""} onChange={(e) => upd({ reps: e.target.value || null })} aria-label="Reps or hold" />
                      <button onClick={() => edit((d) => ({ ...d, mobility: d.mobility.filter((_, j) => j !== i) }))} className="text-sm text-muted" aria-label="Remove drill">✕</button>
                    </div>
                    {a && (
                      <AiSuggestion
                        verdict={a.verdict}
                        reasoning={a.reasoning}
                        changes={mChanges}
                        applied={aiDone[m.id] === "applied"}
                        onApply={() => {
                          const lib = a.swap_to ? libByName.get(a.swap_to.trim().toLowerCase()) : undefined;
                          upd({
                            ...(a.swap_to ? { exercise_name: a.swap_to, video_link: lib?.video_url ?? null } : {}),
                            ...(a.sets != null ? { sets: a.sets } : {}),
                            ...(a.reps ? { reps: a.reps } : {}),
                          });
                          mark(m.id, "applied");
                        }}
                        onDismiss={() => mark(m.id, "dismissed")}
                      />
                    )}
                    </div>
                  );
                })}
              </div>
              <button
                onClick={() => edit((d) => ({ ...d, mobility: [...d.mobility, { id: uuid(), set_label: set, set_note: d.mobility.find((x) => x.set_label === set)?.set_note ?? (set === "A" ? "Perform at the gym" : "Can perform at gym or at home"), exercise_name: "", sets: 1, reps: "10", video_link: null, order_index: d.mobility.length, progressed_fields: [] }] }))}
                className="mt-2 text-sm font-medium text-navy"
              >
                + Add drill
              </button>
            </Fold>
          ))}
        </div>

        {/* Mobility drill suggestions */}
        <datalist id="lib-Mobility">
          {library.filter((l) => l.pattern === "Mobility" || l.pattern === "Rehab").map((l) => (
            <option key={l.id} value={l.name}>{l.video_url ? "▶ " : ""}{l.pattern}</option>
          ))}
        </datalist>

        {noVideo.length > 0 && (
          <p className="text-xs text-muted">No video link yet: {Array.from(new Set(noVideo)).join(", ")}.</p>
        )}
      </div>

      {/* Sticky action bar */}
      <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-30 border-t border-line bg-white/95 backdrop-blur md:bottom-0 md:left-56">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 md:px-8 md:py-3">
          <div className="mr-auto min-w-0 basis-full text-sm md:basis-auto md:flex-1">
            {error ? (
              <p className="text-red-700">{error}</p>
            ) : problems.length ? (
              <p className="truncate text-[#9A5419]" title={problems.join("\n")}>
                {!live && <span className="text-muted">{dirty || autoState === "saving" ? "Saving draft…" : "Draft saved"} · </span>}
                {problems.length} thing{problems.length > 1 ? "s" : ""} to fix before approving: {problems[0]}
              </p>
            ) : live && dirty ? (
              <p className="text-muted">Unsaved changes. Saving updates what the client sees right away.</p>
            ) : live ? (
              <p className="text-muted">Live. The client sees this week.</p>
            ) : dirty || autoState === "saving" ? (
              <p className="text-muted">Saving draft…</p>
            ) : (
              <p className="text-muted">{autoState === "saved" ? "All changes saved as a draft." : "Saved as a draft. Changes save automatically."}</p>
            )}
          </div>
          {!live && callAlready && !askBook && (
            <p className="text-sm text-muted" title="The ask to book a call is hidden because they've already had or booked one this week">
              {callAlready}
            </p>
          )}
          {!live && (!callAlready || askBook) && (
            <label className="flex cursor-pointer items-center gap-1.5 text-sm text-ink" title="When you publish, they get a push (or email) asking them to book a call, and their Today screen shows it">
              <input
                type="checkbox"
                checked={askBook}
                disabled={!!busy}
                onChange={async (e) => {
                  const on = e.target.checked;
                  setAskBook(on);
                  try {
                    await setAskToBook(w.id, on);
                  } catch (err) {
                    setAskBook(!on);
                    setError(`Couldn't save that tick (${err instanceof Error ? err.message : String(err)}).`);
                  }
                }}
              />
              Ask {clientName.split(/\s+/)[0]} to book a call
            </label>
          )}
          {!live && (
            <button
              onClick={() => confirm("Delete this draft week?") && run("delete", async () => {
                // Nothing left to save once it's deleted; let any save in flight finish first
                savedVersion.current = version.current;
                await chain.current;
                await deleteDraft(w.id);
              }, () => {
                // replace + refresh: otherwise the Program tab shows a cached copy with the deleted draft still in it
                router.replace(`/coach/clients/${clientId}?tab=program`);
                router.refresh();
              })}
              disabled={!!busy}
              className="text-sm text-muted"
            >
              Delete draft
            </button>
          )}
          {live && (
            <button onClick={() => confirm("Hide this week from the client and turn it back into a draft?") && run("unpub", () => unpublishWeek(w.id))} disabled={!!busy} className="text-sm text-muted">
              Unpublish
            </button>
          )}
          {live && <button
            onClick={() => run("save", save)}
            disabled={!!busy || !dirty}
            className="rounded-lg border-2 border-navy px-4 py-2 text-sm font-medium text-navy disabled:opacity-40"
          >
            {busy === "save" ? "Saving…" : "Save"}
          </button>}
          {!live && (
            <button
              onClick={() =>
                confirm(`${unscheduledNote ? `Heads up: ${unscheduledNote}\n\n` : ""}Publish Week ${w.week_number} to ${clientName}? They'll see it straight away.`) &&
                run("approve", async () => {
                  await save();
                  await approveWeek(w.id, clientId, w.week_number);
                  if (aiReview?.status === "proposed") await decideDraft(aiReview.id, "approved", aiDone).catch(() => {});
                  // Start the weekly note (and the phase review if one is due) in the background; Chirag is notified when ready
                  fetch("/api/ai", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "after_publish", weekId: w.id }) }).catch(() => {});
                  // Push (or email) the client that their week is ready
                  await notifyWeekLive(w.id).catch(() => {});
                })
              }
              disabled={!!busy || problems.length > 0}
              className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
            >
              {busy === "approve" ? "Publishing…" : "Approve & publish"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`flex min-w-0 flex-col gap-0.5 ${className}`}>
      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">{label}</span>
      {children}
    </label>
  );
}

// Long AI text: the first three lines, tap for the rest
function ReadMore({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 220;
  return (
    <div>
      <p className={`whitespace-pre-line text-sm text-ink ${open || !long ? "" : "line-clamp-3"}`}>{text}</p>
      {long && (
        <button onClick={() => setOpen(!open)} className="mt-0.5 text-xs font-semibold text-navy">
          {open ? "Show less" : "Read more"}
        </button>
      )}
    </div>
  );
}
