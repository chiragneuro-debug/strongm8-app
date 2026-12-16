"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { readDraft, writeDraft } from "@/lib/draft-store";
import AutoTextarea from "@/components/auto-textarea";
import type { Exercise } from "@/lib/program";
import { endSession, startRest, touchSession, activeSession } from "@/lib/active-session";
import { exerciseLabels, fmtReps, fmtSet, fmtTarget, isTimed, num, restSeconds, setTargets, variesBySet, type LoggedSet, type LoggedWarmup } from "@/lib/logging";
import { deleteRow, flush, localDate, localRow, pendingRow, saveRow } from "@/lib/outbox";
import { exerciseSuggested } from "@/app/actions/suggest";
import { checkSet, type SetCheck } from "@/lib/set-checks";
import FormVideoButton from "@/components/form-video-button";
import VideoStatus, { VideoSummary, type SentVideo } from "@/components/video-status";
import { FormLine } from "@/components/program-blocks";
import { approvedNoVideoNeeded, formLine } from "@/lib/form-checks";
import VideoPicker, { type PickerExercise } from "@/components/video-picker";
import { Cooldown } from "@/components/program-blocks";

type Unit = "kg" | "lb";
type Draft = { amount: string; weight: string; rir: string; notes: string; saved: boolean };
type WarmDraft = { amount: string; weight: string; saved: boolean };

const setKey = (exId: string, n: number) => `set:${exId}:${n}`;
const warmKey = (exId: string, n: number) => `warm:${exId}:${n}`;

export default function SessionLogger({
  clientId,
  clientTimezone,
  defaultUnit,
  session,
  exercises,
  library,
  logged,
  warmups = [],
  lastTime,
  lastDate,
  markedComplete,
  sentVideos = {},
}: {
  clientId: string;
  clientTimezone: string;
  defaultUnit: Unit;
  session: { id: string; label: string; warmup: string | null; cooldown: string | null };
  exercises: Exercise[];
  library: LibraryItem[];
  logged: LoggedSet[];
  warmups?: LoggedWarmup[];
  lastTime: Record<string, LoggedSet[]>;
  lastDate: Record<string, string>;
  markedComplete: boolean;
  sentVideos?: Record<string, SentVideo[]>;
}) {
  const [marked, setMarked] = useState(markedComplete);
  // Each exercise's sets as logged so far, for the session-wide "Send videos"
  const videoInfo = useRef<Record<string, PickerExercise>>({});
  const videoInput = useRef<HTMLInputElement>(null);
  const [videoFiles, setVideoFiles] = useState<File[] | null>(null);

  const doneCount = useRef<Record<string, number>>({});
  const [progress, setProgress] = useState({ done: 0, total: 0, exercisesDone: 0 });
  const progressRef = useRef(progress);
  progressRef.current = progress;

  const planned = exercises.filter((e) => !e.added_by_client);
  const [added, setAdded] = useState<Exercise[]>(() => exercises.filter((e) => e.added_by_client));
  // Progress counts the planned sets only
  const totalSets = planned.reduce((n, e) => n + (e.prescribed_sets ?? 1), 0);
  const plannedIds = new Set(planned.map((e) => e.id));
  // The running session's set count follows this screen
  useEffect(() => {
    if (activeSession.get()?.id === session.id) touchSession({ id: session.id, label: session.label, done: progress.done, total: progress.total || totalSets });
  }, [progress.done, progress.total, session.id, session.label, totalSets]);
  // Only one exercise open at a time to start with: the first one not finished
  // yet. When it's finished, the next one opens.
  const [openId, setOpenId] = useState<string | null>(() => {
    const firstOpen = planned.find((e) => logged.filter((l) => l.exercise_prescription_id === e.id).length < (e.prescribed_sets ?? 1));
    return firstOpen?.id ?? null;
  });
  const report = (exId: string, done: number) => {
    if (!plannedIds.has(exId)) return;
    const ex = planned.find((e) => e.id === exId);
    const before = doneCount.current[exId];
    const sets = ex?.prescribed_sets ?? 1;
    if (before !== undefined && before < sets && done >= sets) {
      const i = planned.findIndex((e) => e.id === exId);
      const next = planned.slice(i + 1).find((e) => (doneCount.current[e.id] ?? 0) < (e.prescribed_sets ?? 1));
      if (next) setOpenId(next.id);
    }
    doneCount.current[exId] = Math.min(done, ex?.prescribed_sets ?? 1);
    setProgress({
      done: Object.values(doneCount.current).reduce((a, b) => a + b, 0),
      total: totalSets,
      exercisesDone: planned.filter((e) => (doneCount.current[e.id] ?? 0) >= (e.prescribed_sets ?? 1)).length,
    });
  };
  const labels = exerciseLabels(planned);
  // In a superset, rest comes after the last exercise of the group
  const restsAfter = (ex: Exercise) => {
    if (!ex.superset) return true;
    const i = planned.findIndex((e) => e.id === ex.id);
    return planned[i + 1]?.superset !== ex.superset;
  };
  const logger = (ex: Exercise, i: number, onRemove?: () => void) => (
    <ExerciseLogger
      key={ex.id}
      ex={ex}
      clientId={clientId}
      index={i}
      label={labels[i] ?? String(i + 1)}
      warmups={warmups.filter((l) => l.exercise_prescription_id === ex.id)}
      defaultUnit={defaultUnit}
      timezone={clientTimezone}
      logged={logged.filter((l) => l.exercise_prescription_id === ex.id)}
      lastTime={lastTime[ex.exercise_name] ?? []}
      lastDate={lastDate[ex.exercise_name]}
      onSaved={(s) => {
        // This is now the running session (shown above the tab bar on other screens)
        touchSession({ id: session.id, label: session.label, done: progressRef.current.done, total: progressRef.current.total || totalSets });
        if (s && restsAfter(ex)) startRest(session.id, s);
      }}
      onProgress={(n) => report(ex.id, n)}
      onRemove={onRemove}
      onVideoInfo={(info) => (videoInfo.current[ex.id] = info)}
      sentVideos={sentVideos[ex.id] ?? []}
      startOpen={ex.added_by_client || ex.id === openId}
      openNow={ex.id === openId}
    />
  );

  return (
    <div className="pb-16">
      <header className="sticky top-0 z-10 -mx-4 mb-4 border-b border-line bg-paper/95 px-4 pb-3 pt-2 backdrop-blur">
        <h1 className="pr-32 text-2xl font-bold tracking-tight text-ink">{session.label}</h1>
        <p className="mt-0.5 text-sm text-muted">
          {Math.min(progress.exercisesDone + 1, planned.length)} of {planned.length} exercises · {progress.done} of {progress.total || totalSets} sets
        </p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-done transition-[width]" style={{ width: `${((progress.done / (progress.total || totalSets || 1)) * 100).toFixed(1)}%` }} />
        </div>
        <button
          onClick={() => videoInput.current?.click()}
          className="absolute right-4 top-2.5 flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-navy"
        >
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden>
            <rect x="2.5" y="5" width="10.5" height="10" rx="2" />
            <path d="M13 9l4.5-2.5v7L13 11z" />
          </svg>
          Send videos
        </button>
        <input
          ref={videoInput}
          type="file"
          accept="video/*"
          multiple
          className="hidden"
          onChange={(e) => {
            const list = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (list.length) setVideoFiles(list);
          }}
        />
      </header>
      {videoFiles && (
        <VideoPicker
          clientId={clientId}
          files={videoFiles}
          exercises={[...planned, ...added].map((e) => videoInfo.current[e.id] ?? { id: e.id, name: e.exercise_name, sets: [], unit: defaultUnit, timed: false })}
          onClose={() => setVideoFiles(null)}
        />
      )}

      {session.warmup && (
        <p className="mb-4 rounded-xl bg-white px-4 py-3 text-sm text-ink">
          <span className="font-semibold">Warm up:</span> {session.warmup}
        </p>
      )}

      <ol className="flex flex-col gap-4">{planned.map((ex, i) => logger(ex, i))}</ol>

      {added.length > 0 && (
        <>
          <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-[#9A5419]">Added by you (not in Chirag&apos;s plan)</p>
          <ol className="flex flex-col gap-4">
            {added.map((ex, i) =>
              logger(ex, planned.length + i, () => {
                deleteRow("exercise_prescriptions", { id: ex.id }, `ex:${ex.id}`);
                setAdded((a) => a.filter((x) => x.id !== ex.id));
              })
            )}
          </ol>
        </>
      )}

      <AddExercise
        sessionId={session.id}
        library={library}
        count={added.length}
        onAdd={(ex) => setAdded((a) => [...a, ex])}
      />

      <CompleteSession
        done={progress.done}
        total={progress.total || totalSets}
        marked={marked}
        onMark={(on) => {
          const key = `done:${session.id}`;
          if (on) saveRow("session_completions", { client_id: clientId, session_id: session.id, completed_at: new Date().toISOString() }, "client_id,session_id", key);
          else deleteRow("session_completions", { client_id: clientId, session_id: session.id }, key);
          setMarked(on);
          if (on) endSession(session.id);
        }}
      />

      {session.cooldown && <Cooldown text={session.cooldown} className="mt-4 rounded-xl bg-white px-4 py-3" />}

    </div>
  );
}

function ExerciseLogger({
  ex,
  clientId,
  index,
  label,
  warmups,
  defaultUnit,
  timezone,
  logged,
  lastTime,
  lastDate,
  onSaved,
  onProgress,
  onRemove,
  onVideoInfo,
  startOpen,
  openNow,
  sentVideos,
}: {
  ex: Exercise;
  clientId: string;
  index: number;
  label: string;
  warmups: LoggedWarmup[];
  defaultUnit: Unit;
  timezone: string;
  logged: LoggedSet[];
  lastTime: LoggedSet[];
  lastDate?: string;
  /** A working set was saved: start a rest of this many seconds (null: no timer) */
  onSaved: (restSecs: number | null) => void;
  onProgress: (done: number) => void;
  onRemove?: () => void;
  /** This exercise's sets so far, for the session-wide "Send videos" */
  onVideoInfo?: (info: PickerExercise) => void;
  /** Open when the session page opens (the first exercise not finished yet) */
  startOpen: boolean;
  /** Becomes true when the exercise before this one is finished */
  openNow: boolean;
  /** Form videos already sent for this exercise */
  sentVideos: SentVideo[];
}) {
  const timed = isTimed(ex.prescribed_reps);
  const prescribed = ex.prescribed_sets ?? 1;
  const p = new Set(ex.progressed_fields);
  const targets = setTargets(ex);
  const bySet = variesBySet(ex);
  const target = (i: number) => targets[i] ?? { reps: ex.prescribed_reps, weight: ex.prescribed_weight };

  // The client's own rest for this exercise (this phone), else Chirag's
  const restKey = `rest:${ex.id}`;
  const planRest = restSeconds(ex.prescribed_rest);
  const [myRest, setMyRest] = useState<number | null>(null);
  const [restOpen, setRestOpen] = useState(false);
  useEffect(() => {
    try {
      const v = localStorage.getItem(restKey);
      if (v != null) setMyRest(Number(v));
    } catch {}
  }, [restKey]);
  const chooseRest = (secs: number | null) => {
    setMyRest(secs);
    setRestOpen(false);
    try {
      if (secs == null) localStorage.removeItem(restKey);
      else localStorage.setItem(restKey, String(secs));
    } catch {}
  };
  const restNow = myRest ?? planRest;
  // Each exercise starts in the unit it was last logged in (or the plan's unit),
  // so "50 lb" in the plan is never saved as 50 kg.
  const [unit, setUnit] = useState<Unit>(() => startUnit(logged, lastTime, ex.prescribed_weight, defaultUnit));

  const initial = useMemo(() => {
    const maxLogged = logged.reduce((m, l) => Math.max(m, l.set_number), 0);
    const count = Math.max(prescribed, maxLogged);
    const rows: Draft[] = [];
    for (let n = 1; n <= count; n++) {
      const l = logged.find((x) => x.set_number === n);
      rows.push(
        l
          ? {
              amount: String((timed ? l.duration_seconds : l.reps_logged) ?? ""),
              weight: l.weight_logged != null ? String(l.weight_logged) : "",
              rir: l.rir_logged != null ? String(l.rir_logged) : "",
              notes: l.notes ?? "",
              saved: true,
            }
          : { amount: "", weight: "", rir: "", notes: "", saved: false }
      );
    }
    return rows;
  }, [logged, prescribed, timed]);

  const [rows, setRows] = useState<Draft[]>(initial);
  useEffect(() => {
    onVideoInfo?.({ id: ex.id, name: ex.exercise_name, sets: rows, unit, timed, approved: approvedNoVideoNeeded(ex, ex.form) });
  }, [rows, unit, timed, ex, onVideoInfo]);

  // Warm-up sets: Chirag's planned ones plus any the client adds. Not counted
  // as sets, and kept out of volume and progress.
  const planWarm = ex.warmup_sets ?? [];
  // "20 kg" → "20": the number in Chirag's planned warm-up weight
  const planWarmWeight = (k: number) => planWarm[k]?.weight?.match(/\d+(?:[.,]\d+)?/)?.[0].replace(",", ".") ?? "";
  const [warm, setWarm] = useState<WarmDraft[]>(() => {
    const count = Math.max(planWarm.length, warmups.reduce((m, l) => Math.max(m, l.set_number), 0));
    return Array.from({ length: count }, (_, k) => {
      const l = warmups.find((x) => x.set_number === k + 1);
      return l
        ? { amount: String((timed ? l.duration_seconds : l.reps_logged) ?? ""), weight: l.weight_logged != null ? String(l.weight_logged) : "", saved: true }
        : { amount: "", weight: "", saved: false };
    });
  });
  useEffect(() => {
    setWarm((cur) =>
      cur.map((r, k) => {
        const pending = localRow(warmKey(ex.id, k + 1));
        if (pending === undefined) return r;
        if (pending === null) return { ...r, saved: false };
        const amt = timed ? pending.duration_seconds : pending.reps_logged;
        return { amount: amt != null ? String(amt) : "", weight: pending.weight_logged != null ? String(pending.weight_logged) : "", saved: true };
      })
    );
  }, [ex.id, timed]);
  // As for sets: editing a logged warm-up keeps its tick, saved on leaving the box
  const warmEdited = useRef(new Set<number>());
  const editWarm = (k: number, patch: Partial<WarmDraft>) => {
    if (patch.saved === undefined) warmEdited.current.add(k);
    else warmEdited.current.delete(k);
    setWarm((ws) => ws.map((w, j) => (j === k ? { ...w, ...patch, saved: patch.saved ?? w.saved } : w)));
  };
  const finishWarm = (k: number) => {
    if (!warmEdited.current.has(k) || !warm[k]?.saved) return;
    warmEdited.current.delete(k);
    saveWarm(k);
  };
  function saveWarm(k: number) {
    const w = warm[k];
    const amount = num(w.amount);
    if (amount == null) return;
    const weight = w.weight.trim() === "" ? planWarmWeight(k) : w.weight;
    saveRow(
      "logged_warmups",
      {
        exercise_prescription_id: ex.id,
        set_number: k + 1,
        reps_logged: timed ? null : Math.round(amount),
        duration_seconds: timed ? Math.round(amount) : null,
        weight_logged: num(weight),
        weight_unit: unit,
        session_date: localDate(timezone),
      },
      "exercise_prescription_id,set_number",
      warmKey(ex.id, k + 1)
    );
    editWarm(k, { weight, saved: true });
  }
  function undoWarm(k: number) {
    deleteRow("logged_warmups", { exercise_prescription_id: ex.id, set_number: k + 1 }, warmKey(ex.id, k + 1));
    editWarm(k, { saved: false });
  }
  const savedCount = rows.filter((r) => r.saved).length;
  const finished = savedCount >= prescribed;
  // Only the exercise the client is on starts open; finished ones fold to one
  // line. Tap any of them to open it.
  const [open, setOpenState] = useState(startOpen && !finished);
  // Remember a client's own fold/unfold for this exercise on this phone
  const foldKey = `fold:${ex.id}`;
  const setOpen = (v: boolean) => {
    setOpenState(v);
    try {
      localStorage.setItem(foldKey, v ? "open" : "folded");
    } catch {}
  };
  useEffect(() => {
    try {
      const saved = localStorage.getItem(foldKey);
      if (saved) setOpenState(saved === "open");
    } catch {}
  }, [foldKey]);
  useEffect(() => {
    if (openNow && !finished) setOpenState(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNow]);
  const wasFinished = useRef(finished);
  useEffect(() => {
    if (finished && !wasFinished.current) setOpen(false);
    wasFinished.current = finished;
  }, [finished]);

  // One note per exercise (stored on the latest logged set, which Chirag sees)
  const [note, setNote] = useState(() => initial.map((r) => r.notes.trim()).filter(Boolean).join(" · "));
  const [noteOpen, setNoteOpen] = useState(!!note);
  const [noteSaved, setNoteSaved] = useState(true);

  // Merge anything logged on this phone that the page doesn't show yet: not
  // synced (offline), or sent recently but this is an older copy of the page
  // (the phone's Back button).
  useEffect(() => {
    setRows((current) => {
      // Extra sets beyond the plan that this phone logged
      const extra: Draft[] = [];
      for (let n = current.length + 1; localRow(setKey(ex.id, n)); n++) extra.push({ amount: "", weight: "", rir: "", notes: "", saved: false });
      return [...current, ...extra].map((r, i) => {
        const pending = localRow(setKey(ex.id, i + 1));
        if (pending === undefined) return r;
        if (pending === null) return { ...r, saved: false };
        const amt = timed ? pending.duration_seconds : pending.reps_logged;
        if (pending.weight_unit === "kg" || pending.weight_unit === "lb") setUnit(pending.weight_unit);
        return {
          ...r,
          amount: amt != null ? String(amt) : "",
          weight: pending.weight_logged != null ? String(pending.weight_logged) : "",
          rir: pending.rir_logged != null ? String(pending.rir_logged) : "",
          notes: (pending.notes as string) ?? "",
          saved: true,
        };
      });
    });
  }, [ex.id, timed]);

  // Typed but not ticked (and an unsent note) survive leaving the screen
  const draftKey = `sets:${ex.id}`;
  useEffect(() => {
    const d = readDraft<{ rows: ({ amount: string; weight: string; rir: string } | null)[]; note?: string }>(draftKey);
    if (!d) return;
    setRows((rs) => rs.map((r, i) => (r.saved || !d.rows[i] ? r : { ...r, ...d.rows[i] })));
    if (d.note != null) {
      setNote(d.note);
      setNoteOpen(true);
      setNoteSaved(false);
    }
  }, [draftKey]);
  useEffect(() => {
    const typed = rows.map((r) => (r.saved || !(r.amount || r.weight || r.rir) ? null : { amount: r.amount, weight: r.weight, rir: r.rir }));
    const keepNote = !noteSaved && note.trim();
    writeDraft(draftKey, typed.some(Boolean) || keepNote ? { rows: typed, ...(keepNote ? { note } : {}) } : null);
  }, [draftKey, rows, note, noteSaved]);

  // Sets saved at some point on this screen. Only a set's first save starts
  // the rest timer: correcting one (or re-entering it) doesn't restart it.
  const everSaved = useRef(new Set<number>());
  rows.forEach((r, i) => r.saved && everSaved.current.add(i));

  useEffect(() => {
    onProgress(savedCount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedCount]);

  // A sense-check question waiting under a set row (one per row), and the
  // values the client already said "keep" to, so they aren't asked twice.
  const [checks, setChecks] = useState<Record<number, SetCheck>>({});
  const kept = useRef<Record<number, string>>({});
  const clearCheck = (i: number) =>
    setChecks((c) => {
      if (!(i in c)) return c;
      const { [i]: _gone, ...rest } = c;
      return rest;
    });

  // Editing a logged set keeps its tick: the new numbers are saved when the
  // client leaves the box (Chetan, 15 Dec: a changed RIR un-ticked the set and
  // it had to be ticked again). `before` holds a logged set's numbers from
  // before the edit, to go back to if the reps are cleared.
  const before = useRef<Record<number, Draft>>({});
  const update = (i: number, patch: Partial<Draft>) => {
    const edited = (["amount", "weight", "rir"] as const).some((k) => k in patch);
    if (edited) clearCheck(i);
    if (edited && patch.saved === undefined && rows[i]?.saved && !(i in before.current)) before.current[i] = rows[i];
    if (patch.saved !== undefined) delete before.current[i];
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch, saved: patch.saved ?? r.saved } : r)));
  };

  // Leaving a box of a logged set that was changed: save the new numbers
  function finishEdit(i: number) {
    const prev = before.current[i];
    const r = rows[i];
    if (!prev || !r?.saved) return;
    if (r.amount === prev.amount && r.weight === prev.weight && r.rir === prev.rir) {
      delete before.current[i];
      return;
    }
    if (num(r.amount) == null) {
      update(i, { amount: prev.amount, weight: prev.weight, rir: prev.rir, saved: true });
      return;
    }
    save(i);
  }

  // Leaving the screen mid-edit (the box may never lose focus): save as typed
  const flushEdits = useRef(() => {});
  flushEdits.current = () => {
    for (const k of Object.keys(before.current)) {
      const i = Number(k);
      const r = rows[i];
      if (!r?.saved || num(r.amount) == null) continue;
      saveRow("logged_sets", rowFor(i, r, r.weight, r.notes.trim() || null), "exercise_prescription_id,set_number", setKey(ex.id, i + 1));
    }
  };
  useEffect(() => () => flushEdits.current(), []);

  // The set the +/− bar sits under: the one last tapped, else the next to do
  const [picked, setPicked] = useState<number | null>(null);
  const active = picked != null && rows[picked] && !rows[picked].saved ? picked : rows.findIndex((r) => !r.saved);
  const weightStep = unit === "lb" ? 5 : 2.5;
  function nudge(i: number, field: "amount" | "weight", dir: 1 | -1) {
    const r = rows[i];
    const cur = num(r[field]) ?? num(field === "amount" ? suggestedAmount(i) : suggestedWeight(i)) ?? 0;
    const step = field === "weight" ? weightStep : timed ? 5 : 1;
    const next = Math.max(0, Math.round((cur + dir * step) * 100) / 100);
    setPicked(i);
    update(i, { [field]: String(next) });
  }

  // Last time's set in this unit (converted if it was logged in the other one)
  const lastInUnit = (n: number) => {
    const prev = lastTime.find((l) => l.set_number === n) ?? lastTime[lastTime.length - 1];
    if (!prev) return null;
    const w = prev.weight_logged == null ? null : prev.weight_unit === unit ? prev.weight_logged : convert(prev.weight_logged, prev.weight_unit, unit);
    return { amount: (timed ? prev.duration_seconds : prev.reps_logged) ?? null, weight: w };
  };

  // What a set's boxes suggest: Chirag's prescription for that set (top of the
  // rep range, the prescribed load). Without a prescribed load: an earlier set
  // today, else the same set last time. "Same as last time" fills in last week's.
  const suggestedAmount = (i: number) => placeholderAmount(target(i).reps).replace("–", "");
  const suggestedWeight = (i: number) => {
    const w = target(i).weight;
    const n = w?.match(/\d+(?:[.,]\d+)?/)?.[0].replace(",", ".");
    const u = /\blbs?\b/i.test(w ?? "") ? "lb" : /\bkg\b/i.test(w ?? "") ? "kg" : unit;
    if (n && u === unit) return n;
    if (n && u !== unit) return String(convert(Number(n), u, unit));
    for (let j = i - 1; j >= 0; j--) if (rows[j].weight) return rows[j].weight;
    const lw = lastInUnit(i + 1)?.weight;
    return lw != null ? String(lw) : "";
  };
  /** An untouched reps box means the suggested reps shown in it */
  const withAmount = (i: number, r: Draft): Draft => (r.amount.trim() === "" ? { ...r, amount: suggestedAmount(i) } : r);

  function rowFor(i: number, r: Draft, weight: string, notes: string | null) {
    const amount = num(r.amount);
    return {
      exercise_prescription_id: ex.id,
      set_number: i + 1,
      reps_logged: timed ? null : amount != null ? Math.round(amount) : null,
      duration_seconds: timed && amount != null ? Math.round(amount) : null,
      weight_logged: num(weight),
      weight_unit: unit,
      rir_logged: num(r.rir),
      notes,
      session_date: localDate(timezone),
    };
  }

  // The weight to compare against: earlier set today, else same set last time
  const previousWeight = (i: number) => {
    for (let j = i - 1; j >= 0; j--) {
      const w = num(rows[j].weight);
      if (w != null) return { value: w, unit, today: true };
    }
    const w = lastInUnit(i + 1)?.weight;
    return w != null ? { value: w, unit } : null;
  };

  function save(i: number) {
    const r = withAmount(i, rows[i]);
    if (num(r.amount) == null) return;
    // An untouched weight box means "the suggested weight" shown in it.
    const weight = r.weight.trim() === "" ? suggestedWeight(i) : r.weight;
    // Sense check first (unless the client already said these numbers are right)
    if (kept.current[i] !== `${r.amount}|${weight}|${unit}`) {
      const check = checkSet({
        reps: timed ? null : num(r.amount),
        weight: num(weight),
        unit,
        prescribedReps: target(i).reps,
        prescribedWeight: target(i).weight,
        previousWeight: previousWeight(i),
      });
      if (check) {
        // A logged set with doubtful new numbers: un-ticked until answered
        if (rows[i].saved) update(i, { saved: false });
        setChecks((c) => ({ ...c, [i]: check }));
        return;
      }
    }
    commit(i, r, weight);
  }

  function commit(i: number, r: Draft, weight: string) {
    clearCheck(i);
    // The exercise note rides on the latest logged set
    const latest = Math.max(i, ...rows.map((x, j) => (x.saved ? j : -1)));
    saveRow("logged_sets", rowFor(i, r, weight, i === latest && note.trim() ? note.trim() : null), "exercise_prescription_id,set_number", setKey(ex.id, i + 1));
    if (i === latest && note.trim()) moveNoteTo(i);
    const first = !everSaved.current.has(i);
    update(i, { amount: r.amount, weight, saved: true });
    onSaved(first ? restNow : null);
  }

  // "Keep 40 reps": save exactly what was typed, and don't ask again for these numbers
  function keep(i: number) {
    const r = withAmount(i, rows[i]);
    const weight = r.weight.trim() === "" ? suggestedWeight(i) : r.weight;
    kept.current[i] = `${r.amount}|${weight}|${unit}`;
    commit(i, r, weight);
  }

  // "Yes, 12 reps at 40 kg": save the corrected numbers
  function applyFix(i: number, fix: NonNullable<SetCheck["fix"]>) {
    const r = withAmount(i, rows[i]);
    const amount = fix.reps != null ? String(fix.reps) : r.amount;
    const weight = fix.weight != null ? String(fix.weight) : r.weight.trim() === "" ? suggestedWeight(i) : r.weight;
    commit(i, { ...r, amount, weight }, weight);
  }

  function editRow(i: number, field: SetCheck["field"]) {
    clearCheck(i);
    document.getElementById(`set-${ex.id}-${i}-${field}`)?.focus();
  }

  // Keep the note on one set only: clear it from the others that have it
  function moveNoteTo(keep: number) {
    rows.forEach((x, j) => {
      if (j !== keep && x.saved && x.notes) {
        saveRow("logged_sets", rowFor(j, x, x.weight, null), "exercise_prescription_id,set_number", setKey(ex.id, j + 1));
        x.notes = "";
      }
    });
  }

  function saveNote() {
    const latest = rows.map((x, j) => (x.saved ? j : -1)).reduce((a, b) => Math.max(a, b), -1);
    if (latest < 0) return; // sent with the first set
    const r = rows[latest];
    saveRow("logged_sets", rowFor(latest, r, r.weight, note.trim() || null), "exercise_prescription_id,set_number", setKey(ex.id, latest + 1));
    moveNoteTo(latest);
    setRows((rs) => rs.map((x, j) => (j === latest ? { ...x, notes: note.trim() } : x)));
    setNoteSaved(true);
  }

  function undo(i: number) {
    deleteRow("logged_sets", { exercise_prescription_id: ex.id, set_number: i + 1 }, setKey(ex.id, i + 1));
    update(i, { saved: false });
  }

  // Fill every set not yet logged with last time's numbers (still needs a tick each)
  function copyLastTime() {
    setRows((rs) =>
      rs.map((r, i) => {
        if (r.saved) return r;
        const l = lastInUnit(i + 1);
        if (!l) return r;
        return { ...r, amount: l.amount != null ? String(l.amount) : r.amount, weight: l.weight != null ? String(l.weight) : r.weight };
      })
    );
  }

  const header = (
    <div className="flex items-start justify-between gap-2">
      <p className="font-semibold text-ink">
        <span className={`mr-2 ${ex.superset ? "font-bold text-[#2F8F83]" : "text-muted"}`}>{label}</span>
        {ex.exercise_name}
      </p>
      <span className="flex shrink-0 items-center gap-2">
        {ex.pattern && <span className="text-xs text-muted">{ex.pattern}</span>}
        <button onClick={() => setOpen(false)} aria-label={`Fold away ${ex.exercise_name}`} className="-mr-1 rounded-md px-1.5 py-0.5 text-sm text-muted">
          ⌃
        </button>
      </span>
    </div>
  );

  if (!open) {
    return (
      <li>
        <button onClick={() => setOpen(true)} className={`w-full rounded-2xl border border-line p-4 text-left ${finished ? "bg-paper" : "bg-white"}`}>
          <div className="flex items-center justify-between gap-2">
            <p className={`font-semibold ${finished ? "text-muted" : "text-ink"}`}>
              {finished ? <span className="mr-2 font-bold text-done">✓</span> : <span className="mr-2 text-muted">{label}</span>}
              {ex.exercise_name}
            </p>
            <span className="shrink-0 text-xs text-muted">{finished ? `${savedCount} sets` : `${savedCount} of ${prescribed} sets`}
              <VideoSummary exerciseId={ex.id} sent={sentVideos} /> · Show
            </span>
          </div>
        </button>
      </li>
    );
  }

  return (
    <li className="rounded-2xl border border-line bg-white p-4">
      {header}

      {ex.added_by_client ? (
        <p className="mt-1 text-xs text-[#9A5419]">
          Not in your plan.{" "}
          {onRemove && (
            <button
              onClick={() => {
                if (!rows.some((r) => r.saved) || confirm(`Remove ${ex.exercise_name} and the sets you logged for it?`)) onRemove();
              }}
              className="font-medium underline underline-offset-2"
            >
              Remove
            </button>
          )}
        </p>
      ) : (
        // Chirag's prescription, big enough not to miss. Green = changed vs last week.
        <div className="mt-2">
          {(() => {
            const reps = splitTarget(bySet ? "Per set" : ex.prescribed_reps ? fmtReps(ex.prescribed_reps).replace(/ reps$/, "") : "–");
            const load = splitTarget(bySet ? "Per set" : ex.prescribed_weight || "–");
            return (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <Target label="Sets" value={String(prescribed)} up={p.has("sets")} />
                  <Target label={timed ? "Time" : "Reps"} value={reps.head} sub={short(reps.note)} up={p.has("reps")} />
                  <Target label="Load" value={load.head} sub={short(load.note)} up={p.has("weight")} />
                </div>
                {(long(reps.note) || long(load.note)) && (
                  <div className="mt-1.5 space-y-0.5 rounded-xl bg-navy-tint/60 px-2.5 py-1.5 text-sm text-ink">
                    {long(reps.note) && <p><span className="font-semibold">{timed ? "Time" : "Reps"}:</span> {reps.note}</p>}
                    {long(load.note) && <p><span className="font-semibold">Load:</span> {load.note}</p>}
                  </div>
                )}
              </>
            );
          })()}
          {bySet && (
            <ol className="mt-1.5 flex flex-wrap gap-1.5 text-sm font-semibold text-ink">
              {targets.map((t, i) => (
                <li key={i} className="rounded-lg bg-navy-tint px-2 py-1">
                  <span className="text-xs font-medium text-muted">Set {i + 1}:</span> {fmtTarget(t)}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
      {ex.superset && (
        <p className="mt-0.5 text-xs text-[#2F8F83]">
          Superset {ex.superset}: one set of each {ex.superset} exercise back to back, then rest.
        </p>
      )}
      <RestChooser open={restOpen} setOpen={setRestOpen} mine={myRest} plan={planRest} planText={ex.prescribed_rest} onChoose={chooseRest} />
      {ex.instructions && <p className="mt-1 text-sm text-muted">{ex.instructions}</p>}
      {ex.rep_test && (
        <p className="mt-1.5 rounded-lg bg-navy-tint px-2.5 py-1.5 text-sm text-ink">
          <b>Rep test on the last set:</b> as many good reps as you can, stopping 1–2 reps before you&apos;d fail. Log the reps, and how many more you could have done.
        </p>
      )}
      <FormLine ex={ex} compact={false} />
      <div className="mt-1 flex flex-col items-start gap-1 text-sm">
        {ex.video_link && (
          <a href={ex.video_link} target="_blank" rel="noreferrer" className="font-medium text-navy underline underline-offset-2">
            Exercise demo
          </a>
        )}
        <FormVideoButton
          clientId={clientId}
          exerciseId={ex.id}
          exerciseName={ex.exercise_name}
          sets={rows}
          unit={unit}
          timed={timed}
          highlight={formLine(ex, ex.form)?.kind === "ask"}
          approvedWeek={approvedNoVideoNeeded(ex, ex.form)}
        />
      </div>
      <VideoStatus exerciseId={ex.id} sent={sentVideos} />

      {lastTime.length > 0 && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-navy-tint px-3 py-1.5 text-xs text-navy">
          <p>
            <span className="font-semibold">Last time{lastDate ? ` (${fmtDay(lastDate)})` : ""}:</span> {lastTime.map((l) => fmtSet(l)).join(", ")}
          </p>
          {rows.some((r) => !r.saved) && (
            <button onClick={copyLastTime} className="shrink-0 rounded-md bg-white px-2 py-1 font-semibold text-navy">
              Same as last time
            </button>
          )}
        </div>
      )}

      <div className="mt-3">
        <div className="grid grid-cols-[2rem_1fr_1fr_3.5rem_2.75rem] items-center gap-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
          <span>Set</span>
          <span>{timed ? "Secs" : "Reps"}</span>
          <button
            onClick={() => {
              setUnit(unit === "kg" ? "lb" : "kg");
              setChecks({});
            }}
            className="flex items-center gap-1 justify-self-start rounded-md border border-line bg-white px-1.5 py-0.5 normal-case text-ink"
            aria-label={`Weight in ${unit}. Tap to switch to ${unit === "kg" ? "lb" : "kg"}`}
          >
            {unit} <span className="text-muted">⇄</span>
          </button>
          <span>RIR</span>
          <span />
        </div>
        {warm.length > 0 && (
          <ul className="mt-1 flex flex-col gap-1.5 border-b border-dashed border-line pb-1.5">
            {warm.map((w, k) => (
              <li key={`w${k}`} className={`grid grid-cols-[2rem_1fr_1fr_3.5rem_2.75rem] items-center gap-2 rounded-xl px-1 py-1 ${w.saved ? "bg-amber-tint" : ""}`}>
                <span className="text-center text-xs font-semibold text-[#9A5419]">W{k + 1}</span>
                <input
                  aria-label={`Warm-up ${k + 1} ${timed ? "seconds" : "reps"}`}
                  inputMode="numeric"
                  value={w.amount}
                  placeholder={placeholderAmount(planWarm[k]?.reps ?? null)}
                  onChange={(e) => editWarm(k, { amount: e.target.value })}
                  onBlur={() => finishWarm(k)}
                  className="w-full rounded-lg border border-line bg-white px-2 py-2 text-center text-base outline-none placeholder:text-muted/35 focus:border-navy"
                />
                <input
                  aria-label={`Warm-up ${k + 1} weight in ${unit}`}
                  inputMode="decimal"
                  value={w.weight}
                  placeholder={planWarmWeight(k) || "–"}
                  onChange={(e) => editWarm(k, { weight: e.target.value })}
                  onBlur={() => finishWarm(k)}
                  className="w-full rounded-lg border border-line bg-white px-2 py-2 text-center text-base outline-none placeholder:text-muted/35 focus:border-navy"
                />
                {!w.saved && k >= planWarm.length ? (
                  <button onClick={() => setWarm((ws) => ws.filter((_, j) => j !== k))} aria-label={`Remove warm-up ${k + 1}`} className="text-sm text-muted">
                    ✕
                  </button>
                ) : (
                  <span className="text-center text-[11px] text-[#9A5419]">warm-up</span>
                )}
                {w.saved ? (
                  <button onClick={() => undoWarm(k)} aria-label={`Undo warm-up ${k + 1}`} className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber text-white">
                    ✓
                  </button>
                ) : (
                  <button
                    onClick={() => saveWarm(k)}
                    disabled={num(w.amount) == null}
                    aria-label={`Save warm-up ${k + 1}`}
                    className="flex h-10 w-10 items-center justify-center rounded-lg border-2 border-amber text-amber disabled:border-line disabled:text-line"
                  >
                    ✓
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <ul className="mt-1 flex flex-col gap-1.5">
          {rows.map((r, i) => (
            <li key={i}>
              <div
                className={`grid grid-cols-[2rem_1fr_1fr_3.5rem_2.75rem] items-center gap-2 rounded-xl px-1 py-1 ${r.saved ? "bg-progressed/60" : ""}`}
              >
                <span className="text-center text-sm font-semibold text-muted">{i + 1}</span>
                <input
                  id={`set-${ex.id}-${i}-reps`}
                  aria-label={`Set ${i + 1} ${timed ? "seconds" : "reps"}`}
                  inputMode="numeric"
                  value={r.amount}
                  placeholder={placeholderAmount(target(i).reps)}
                  onFocus={() => {
                    setPicked(i);
                    if (!r.amount && suggestedAmount(i)) update(i, { amount: suggestedAmount(i) });
                  }}
                  onChange={(e) => update(i, { amount: e.target.value })}
                  onBlur={() => finishEdit(i)}
                  className="w-full rounded-lg border border-line bg-white px-2 py-2 text-center text-base outline-none placeholder:text-muted/35 focus:border-navy"
                />
                <input
                  id={`set-${ex.id}-${i}-weight`}
                  aria-label={`Set ${i + 1} weight in ${unit}`}
                  inputMode="decimal"
                  value={r.weight}
                  placeholder={suggestedWeight(i) || "–"}
                  onFocus={() => {
                    setPicked(i);
                    if (!r.weight && suggestedWeight(i)) update(i, { weight: suggestedWeight(i) });
                  }}
                  onChange={(e) => update(i, { weight: e.target.value })}
                  onBlur={() => finishEdit(i)}
                  className="w-full rounded-lg border border-line bg-white px-2 py-2 text-center text-base outline-none placeholder:text-muted/35 focus:border-navy"
                />
                <input
                  aria-label={`Set ${i + 1} reps in reserve`}
                  inputMode="numeric"
                  value={r.rir}
                  placeholder="–"
                  onChange={(e) => update(i, { rir: e.target.value })}
                  onBlur={() => finishEdit(i)}
                  className="w-full rounded-lg border border-line bg-white px-1 py-2 text-center text-base outline-none placeholder:text-muted/35 focus:border-navy"
                />
                {r.saved ? (
                  <button onClick={() => undo(i)} aria-label={`Undo set ${i + 1}`} className="flex h-10 w-10 items-center justify-center rounded-lg bg-navy text-white">
                    ✓
                  </button>
                ) : (
                  <button
                    onClick={() => save(i)}
                    disabled={num(withAmount(i, r).amount) == null}
                    aria-label={`Save set ${i + 1}`}
                    className="flex h-10 w-10 items-center justify-center rounded-lg border-2 border-navy text-navy disabled:border-line disabled:text-line"
                  >
                    ✓
                  </button>
                )}
              </div>
              {i === active && !checks[i] && (
                <div className="mt-1 flex items-center justify-between gap-2 rounded-lg bg-paper px-2 py-1.5 text-xs text-muted">
                  <span className="flex items-center gap-1.5">
                    <span className="w-9 text-right">{timed ? "Secs" : "Reps"}</span>
                    <StepBtn label={`Fewer ${timed ? "seconds" : "reps"}`} onClick={() => nudge(i, "amount", -1)}>−</StepBtn>
                    <StepBtn label={`More ${timed ? "seconds" : "reps"}`} onClick={() => nudge(i, "amount", 1)}>+</StepBtn>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="text-right">{unit}</span>
                    <StepBtn label={`${weightStep} ${unit} less`} onClick={() => nudge(i, "weight", -1)}>−</StepBtn>
                    <StepBtn label={`${weightStep} ${unit} more`} onClick={() => nudge(i, "weight", 1)}>+</StepBtn>
                  </span>
                </div>
              )}
              {checks[i] && !r.saved && (
                <div role="alert" className="mt-1 rounded-lg bg-amber-tint px-2.5 py-2 text-xs text-[#9A5419]">
                  <p className="font-medium">{checks[i].message}</p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {checks[i].fix ? (
                      <>
                        <button onClick={() => applyFix(i, checks[i].fix!)} className="rounded-md bg-navy px-2.5 py-1 font-semibold text-white">
                          {checks[i].fixLabel}
                        </button>
                        <button onClick={() => keep(i)} className="rounded-md bg-white px-2.5 py-1 font-semibold text-navy">
                          {checks[i].keepLabel}
                        </button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => keep(i)} className="rounded-md bg-navy px-2.5 py-1 font-semibold text-white">
                          {checks[i].keepLabel}
                        </button>
                        <button onClick={() => editRow(i, checks[i].field)} className="rounded-md bg-white px-2.5 py-1 font-semibold text-navy">
                          Edit
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-2 flex items-center justify-between gap-3">
          <span className="flex gap-4">
            <button
              onClick={() => setRows((rs) => [...rs, { amount: "", weight: "", rir: "", notes: "", saved: false }])}
              className="text-sm font-medium text-navy"
            >
              + Add a set
            </button>
            <button onClick={() => setWarm((ws) => [...ws, { amount: "", weight: "", saved: false }])} className="text-sm font-medium text-[#9A5419]">
              + Warm-up
            </button>
          </span>
          {!noteOpen && (
            <button onClick={() => setNoteOpen(true)} className="text-sm text-muted">
              + Note for Chirag
            </button>
          )}
        </div>
        {noteOpen && (
          <div className="mt-2 flex gap-2">
            <AutoTextarea
              aria-label={`Note about ${ex.exercise_name}`}
              value={note}
              placeholder="How it felt, pain, form… (optional)"
              onChange={(e) => {
                setNote(e.target.value);
                setNoteSaved(false);
              }}
              onBlur={() => !noteSaved && saveNote()}
              className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-navy"
            />
            {!noteSaved && (
              <button onClick={saveNote} disabled={savedCount === 0} className="rounded-lg bg-navy px-3 text-sm font-medium text-white disabled:opacity-50">
                {savedCount === 0 ? "Log a set first" : "Save"}
              </button>
            )}
          </div>
        )}
        <button onClick={() => setOpen(false)} className="mt-2 block w-full text-center text-xs text-muted">
          Fold away
        </button>
      </div>
    </li>
  );
}

function StepBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="flex h-9 w-11 items-center justify-center rounded-lg border border-line bg-white text-lg font-semibold text-navy active:bg-paper">
      {children}
    </button>
  );
}

function startUnit(logged: LoggedSet[], lastTime: LoggedSet[], prescribedWeight: string | null, fallback: Unit): Unit {
  const withWeight = (xs: LoggedSet[]) => xs.find((l) => l.weight_logged != null)?.weight_unit;
  const fromPlan = /\blbs?\b/i.test(prescribedWeight ?? "") ? "lb" : /\bkg\b/i.test(prescribedWeight ?? "") ? "kg" : null;
  return withWeight(logged) ?? withWeight(lastTime) ?? fromPlan ?? fallback;
}

function convert(w: number, from: Unit, to: Unit) {
  if (from === to) return w;
  const v = from === "lb" ? w * 0.45359237 : w / 0.45359237;
  return Math.round(v * 2) / 2; // nearest 0.5
}

// Completion: automatic once every planned set is logged; otherwise the
// client can mark it complete with sets skipped (and undo that).
function CompleteSession({ done, total, marked, onMark }: { done: number; total: number; marked: boolean; onMark: (on: boolean) => void }) {
  const all = total > 0 && done >= total;
  if (all) {
    return <p className="mt-4 rounded-xl bg-done px-4 py-3 text-center text-sm font-semibold text-white">Session complete ✓ All sets logged.</p>;
  }
  if (marked) {
    return (
      <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-done px-4 py-3 text-sm text-white">
        <span>
          <span className="font-semibold">Marked complete ✓</span>
          <span className="block text-white/80">{done} of {total} sets logged</span>
        </span>
        <button onClick={() => onMark(false)} className="rounded-lg bg-white/15 px-3 py-1.5 font-medium">
          Undo
        </button>
      </div>
    );
  }
  return (
    <button
      onClick={() => {
        const skipped = total - done;
        if (confirm(`You've logged ${done} of ${total} sets. Mark this session complete with ${skipped} set${skipped === 1 ? "" : "s"} skipped? Chirag will see which sets weren't logged.`)) onMark(true);
      }}
      className="mt-4 w-full rounded-xl border-2 border-done py-3 text-sm font-semibold text-done"
    >
      {done === 0 ? "Mark session complete (skipped)" : "Mark session complete"}
    </button>
  );
}

type LibraryItem = { id: string; name: string; pattern: string | null; video_url: string | null };

// Add an exercise that isn't in the plan, with a clear warning first. Clients
// pick from Chirag's exercise library; if theirs isn't there they can suggest
// it: it's saved on this session only, and Chirag decides whether it joins the
// library.
function AddExercise({ sessionId, library, count, onAdd }: { sessionId: string; library: LibraryItem[]; count: number; onAdd: (ex: Exercise) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<LibraryItem | null>(null);
  const [suggest, setSuggest] = useState(false);
  const [sets, setSets] = useState("3");
  const choices = useMemo(() => library.filter((l) => l.pattern != null), [library]);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = words.length ? choices.filter((l) => words.every((w) => l.name.toLowerCase().includes(w))).slice(0, 8) : [];
  const exact = choices.find((l) => l.name.trim().toLowerCase() === q.trim().toLowerCase());
  const name = picked?.name ?? (suggest ? q.trim().replace(/\s+/g, " ") : "");

  function reset() {
    setQ("");
    setPicked(null);
    setSuggest(false);
    setSets("3");
    setOpen(false);
  }

  function add() {
    if (!name) return;
    const n = Math.max(1, Math.min(10, parseInt(sets, 10) || 1));
    const ex: Exercise = {
      id: crypto.randomUUID(),
      pattern: picked?.pattern ?? null,
      exercise_name: name,
      prescribed_sets: n,
      prescribed_reps: null,
      prescribed_weight: null,
      prescribed_rest: null,
      video_link: picked?.video_url ?? null,
      instructions: null,
      coach_suggestion: null,
      record_video: false,
      progressed_fields: [],
      order_index: 1000 + count,
      added_by_client: true,
    };
    const key = `ex:${ex.id}`;
    saveRow(
      "exercise_prescriptions",
      {
        id: ex.id, session_id: sessionId, exercise_name: ex.exercise_name, pattern: ex.pattern, video_link: ex.video_link,
        exercise_library_id: picked?.id ?? null, prescribed_sets: n, order_index: ex.order_index, added_by_client: true,
      },
      "id",
      key
    );
    // A suggestion: tell Chirag once it has reached the server
    if (!picked) flush().then(() => (pendingRow(key) === undefined ? exerciseSuggested(ex.id) : undefined)).catch(() => {});
    onAdd(ex);
    reset();
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="mt-4 w-full rounded-xl border border-dashed border-muted/50 py-3 text-sm font-medium text-muted">
        + Add an exercise
      </button>
    );
  }
  return (
    <div className="mt-4 rounded-2xl border border-amber bg-amber-tint p-4">
      <p className="text-sm font-semibold text-ink">This exercise isn&apos;t in Chirag&apos;s plan</p>
      <p className="mt-1 text-sm text-ink/80">
        Chirag didn&apos;t recommend it for this session. Only add it if you actually did it. Extra exercises can make your weekly volume harder to
        compare, so they&apos;re left out of that comparison.
      </p>

      {picked || suggest ? (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink">{name}</p>
            {suggest && <p className="text-xs text-[#9A5419]">Not in Chirag&apos;s library yet: he&apos;ll be asked to add it.</p>}
          </div>
          <button onClick={() => { setPicked(null); setSuggest(false); }} className="shrink-0 text-sm font-medium text-navy">Change</button>
        </div>
      ) : (
        <div className="mt-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-muted">Find the exercise</span>
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="e.g. row, squat, curl"
              className="w-full rounded-lg border border-line bg-white px-3 py-2 text-base outline-none focus:border-navy"
            />
          </label>
          {matches.length > 0 && (
            <ul className="mt-1 divide-y divide-line overflow-hidden rounded-lg border border-line bg-white">
              {matches.map((l) => (
                <li key={l.id}>
                  <button onClick={() => setPicked(l)} className="w-full px-3 py-2 text-left text-sm text-ink">
                    {l.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {q.trim().length >= 3 && !exact && (
            <button onClick={() => setSuggest(true)} className="mt-2 text-left text-sm font-medium text-navy">
              Can&apos;t find it? Add &ldquo;{q.trim()}&rdquo; as a new exercise
            </button>
          )}
        </div>
      )}

      <div className="mt-3 flex items-end justify-between gap-3">
        <label className="flex w-20 flex-col gap-1">
          <span className="text-xs font-semibold text-muted">Sets</span>
          <input
            inputMode="numeric"
            value={sets}
            onChange={(e) => setSets(e.target.value)}
            className="w-full rounded-lg border border-line bg-white px-3 py-2 text-center text-base outline-none focus:border-navy"
          />
        </label>
        <div className="flex gap-3">
          <button onClick={reset} className="text-sm text-muted">Cancel</button>
          <button onClick={add} disabled={!name} className="rounded-xl bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
            Add anyway
          </button>
        </div>
      </div>
    </div>
  );
}

// Short extras ("Each side", "Per hand") sit inside the tile; longer ones get their own line
const short = (n: string | null) => (n && n.length <= 14 ? n.toLowerCase() : null);
const long = (n: string | null) => (n && n.length > 14 ? n : null);

function Target({ label, value, sub, up }: { label: string; value: string; sub?: string | null; up: boolean }) {
  // Size by the longest word too, so "Bodyweight" shrinks to fit instead of splitting mid-word
  const word = Math.max(...value.split(/\s+/).map((w) => w.length));
  const size = word > 8 ? "text-sm" : value.length > 10 || word > 6 ? "text-base" : "text-lg";
  return (
    <div className={`min-w-0 rounded-xl px-2.5 py-2 ${up ? "bg-progressed" : "bg-navy-tint"}`}>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">{label}</p>
      <p className={`mt-0.5 font-bold leading-tight text-ink ${size} line-clamp-2 break-words`}>{value}</p>
      {sub && <p className="text-xs font-medium text-muted">{sub}</p>}
    </div>
  );
}

// A tile holds a short value only. "170 kg (or 80 kg if you use the other machine)"
// → tile "170 kg", note "Or 80 kg if you use the other machine". Short values stay whole.
function splitTarget(value: string): { head: string; note: string | null } {
  const v = value.trim();
  if (v.length <= 12) return { head: v, note: null };
  const m = v.match(/^(.+?)\s*(?:\(|,|;|\s[-–—]\s|\s(?=or\s|if\s|per\s|each\s|until\s|with\s))/i);
  const head = m?.[1]?.trim();
  if (!head || head.length > 16) return { head: v.length <= 20 ? v : "See below", note: v.length <= 20 ? null : v };
  let note = v.slice(m![0].length).trim().replace(/^[(,;\-–—\s]+/, "").replace(/\)\s*$/, "").trim();
  if (!note) return { head, note: null };
  note = note[0].toUpperCase() + note.slice(1);
  return { head, note };
}

// "10 to 12" → 12, "8-10" → 10, "30s" → 30: the top of the prescribed range
function placeholderAmount(reps: string | null) {
  const ns = (reps?.match(/\d+/g) ?? []).map(Number);
  return ns.length ? String(Math.max(...ns)) : "–";
}

function fmtDay(d: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(d + "T12:00:00"));
}

const REST_CHOICES = [30, 45, 60, 90, 120, 150, 180, 240];
const fmtRest = (s: number) => (s <= 90 ? `${s}s` : s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} min` : `${s / 60} min`);

// "Rest 90s · Change": the client can pick their own rest for this exercise
// (saved on this phone), or switch the timer off; "Chirag's" goes back.
function RestChooser({
  open,
  setOpen,
  mine,
  plan,
  planText,
  onChoose,
}: {
  open: boolean;
  setOpen: (v: boolean) => void;
  mine: number | null;
  plan: number | null;
  planText: string | null;
  onChoose: (secs: number | null) => void;
}) {
  const now = mine ?? plan;
  return (
    <div className="mt-1 text-sm">
      <button onClick={() => setOpen(!open)} className="text-ink/80" aria-expanded={open}>
        <span className="text-muted">Rest timer:</span>{" "}
        <span className="font-medium">{now ? fmtRest(now) : "off"}</span>
        {mine != null && plan != null && mine !== plan && <span className="text-muted"> (yours; Chirag&apos;s {planText ?? fmtRest(plan)})</span>}
        <span className="ml-1.5 font-medium text-navy">{open ? "Done" : "Change"}</span>
      </button>
      {open && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {REST_CHOICES.map((c) => (
            <button
              key={c}
              onClick={() => onChoose(c)}
              aria-pressed={now === c}
              className={`rounded-full border px-2.5 py-1 text-[13px] ${now === c ? "border-navy bg-navy text-white" : "border-line bg-white text-ink"}`}
            >
              {fmtRest(c)}
            </button>
          ))}
          <button
            onClick={() => onChoose(0)}
            aria-pressed={now === 0}
            className={`rounded-full border px-2.5 py-1 text-[13px] ${mine === 0 ? "border-navy bg-navy text-white" : "border-line bg-white text-ink"}`}
          >
            Off
          </button>
          {mine != null && (
            <button onClick={() => onChoose(null)} className="rounded-full px-2.5 py-1 text-[13px] font-medium text-navy">
              Back to Chirag&apos;s{planText ? ` (${planText})` : ""}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

