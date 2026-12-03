"use client";

import { useMemo, useState } from "react";
import { deleteLibraryExercise, ignoreExerciseName, mapExerciseName, saveLibraryExercise, type LibraryInput } from "@/app/actions/library";
import { EQUIPMENT, MOVEMENTS, movementMatches, titleCase, type LibraryRow } from "@/lib/library";

const inp = "w-full min-w-0 rounded-lg border border-line bg-white px-3 py-2 text-base outline-none focus:border-navy md:text-sm";
// Pattern chips shown on top: "Accessory" covers upper and lower body
const CHIPS = [
  "Squat", "Hinge", "Lunge", "Horizontal Pull", "Vertical Pull", "Push", "Press", "Accessory", "Upper Body Accessory", "Lower Body Accessory",
  "Anterior Core", "Lateral Core", "Posterior Core", "Rotation", "Mobility", "Plyometrics", "Rehab", "Technique",
];

/** An exercise name used in clients' weeks that isn't in the library */
export type Unlisted = { key: string; name: string; times: number; clients: string[]; suggested: boolean; pattern: string | null };

export default function LibraryList({
  rows: initial,
  uses,
  unlisted: initialUnlisted = [],
  openReview = false,
}: {
  rows: LibraryRow[];
  uses: Record<string, number>;
  unlisted?: Unlisted[];
  openReview?: boolean;
}) {
  const [rows, setRows] = useState(initial);
  const [unlisted, setUnlisted] = useState(initialUnlisted);
  const [q, setQ] = useState("");
  const [movement, setMovement] = useState<string | null>(null);
  const [equipment, setEquipment] = useState("");
  const [measure, setMeasure] = useState<"" | "reps" | "duration">("");
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter(
      (r) =>
        words.every((w) => r.name.toLowerCase().includes(w)) &&
        (!movement || (movement === "None" ? !r.movement : movementMatches(r.movement, movement))) &&
        (!equipment || r.equipment.includes(equipment)) &&
        (!measure || r.measure === measure)
    );
  }, [rows, q, movement, equipment, measure]);
  const missing = rows.filter((r) => !r.movement).length;
  const noVideo = rows.filter((r) => !r.video_url).length;

  function saved(row: LibraryRow, isNew: boolean) {
    setRows((rs) => (isNew ? [...rs, row] : rs.map((r) => (r.id === row.id ? row : r))).sort((a, b) => a.name.localeCompare(b.name)));
    setEditing(null);
    setFlash(`${isNew ? "Added" : "Saved"} ${row.name}`);
    setTimeout(() => setFlash(null), 2500);
  }

  function deleted(row: LibraryRow) {
    setRows((rs) => rs.filter((r) => r.id !== row.id));
    setEditing(null);
    setFlash(`Deleted ${row.name}`);
    setTimeout(() => setFlash(null), 2500);
  }

  return (
    <div className="flex flex-col gap-3">
      {unlisted.length > 0 && (
        <Review
          items={unlisted}
          rows={rows}
          open={openReview}
          onDone={(key, msg, added) => {
            setUnlisted((u) => u.filter((x) => x.key !== key));
            if (added) setRows((rs) => [...rs, added].sort((a, b) => a.name.localeCompare(b.name)));
            setFlash(msg);
            setTimeout(() => setFlash(null), 3000);
          }}
        />
      )}
      <div className="flex gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${rows.length} exercises`} className={inp} aria-label="Search exercises" />
        <button onClick={() => setEditing("new")} className="shrink-0 rounded-lg bg-navy px-3 text-sm font-semibold text-white">
          + Add
        </button>
      </div>

      {editing === "new" && (
        <Editor
          row={{ id: "", name: q.trim() ? titleCase(q) : "", movement: movement && movement !== "None" && movement !== "Accessory" ? movement : null, equipment: equipment ? [equipment] : [], measure: "reps", video_url: null, notes: null, pattern: null, library_tab: null }}
          onCancel={() => setEditing(null)}
          onSaved={(r) => saved(r, true)}
        />
      )}

      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0 [&::-webkit-scrollbar]:hidden">
        {[null, ...CHIPS, ...(missing ? ["None"] : [])].map((m) => (
          <button
            key={m ?? "all"}
            onClick={() => setMovement(m)}
            aria-pressed={movement === m}
            className={`shrink-0 rounded-full border px-3 py-1 text-[13px] ${movement === m ? "border-navy bg-navy text-white" : "border-line bg-white text-ink"}`}
          >
            {m === null ? "All" : m === "None" ? `No pattern (${missing})` : m}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <select value={equipment} onChange={(e) => setEquipment(e.target.value)} className={inp} aria-label="Equipment">
          <option value="">Any equipment</option>
          {EQUIPMENT.map((e) => (
            <option key={e}>{e}</option>
          ))}
        </select>
        <select value={measure} onChange={(e) => setMeasure(e.target.value as typeof measure)} className={inp} aria-label="Reps or duration">
          <option value="">Reps or duration</option>
          <option value="reps">Reps</option>
          <option value="duration">Duration</option>
        </select>
      </div>

      <p className="text-xs text-muted">
        {shown.length === rows.length ? `${rows.length} exercises` : `${shown.length} of ${rows.length}`}
        {noVideo ? ` · ${noVideo} without a video` : ""}. Tap an exercise to edit it.
      </p>
      {flash && <p className="rounded-lg bg-done-tint px-3 py-2 text-sm text-done">{flash}</p>}

      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
        {shown.map((r) =>
          editing === r.id ? (
            <li key={r.id} className="p-3">
              <Editor row={r} uses={uses[r.id] ?? 0} onCancel={() => setEditing(null)} onSaved={(x) => saved(x, false)} onDeleted={() => deleted(r)} />
            </li>
          ) : (
            <li key={r.id} className="flex items-center gap-2 px-4 py-2.5">
              <button onClick={() => setEditing(r.id)} className="min-w-0 flex-1 text-left">
                <p className="truncate text-sm font-semibold text-ink">{r.name}</p>
                <p className="mt-0.5 flex flex-wrap gap-1 text-xs">
                  <span className={`rounded-full px-2 py-0.5 ${r.movement ? "bg-navy-tint text-navy" : "bg-amber-tint text-[#9A5419]"}`}>{r.movement ?? "No pattern"}</span>
                  {r.equipment.map((e) => (
                    <span key={e} className="rounded-full bg-paper px-2 py-0.5 text-muted">
                      {e}
                    </span>
                  ))}
                  <span className={`rounded-full px-2 py-0.5 ${r.measure === "duration" ? "bg-[#E6F2F0] text-[#2F8F83]" : "bg-paper text-muted"}`}>
                    {r.measure === "duration" ? "Duration" : "Reps"}
                  </span>
                </p>
              </button>
              {r.video_url ? (
                <a href={r.video_url} target="_blank" rel="noreferrer" className="shrink-0 rounded-md px-2 py-1 text-navy" aria-label={`Video for ${r.name}`}>
                  ▶
                </a>
              ) : (
                <span className="shrink-0 px-2 py-1 text-xs text-amber" title="No video">
                  No video
                </span>
              )}
            </li>
          )
        )}
        {shown.length === 0 && (
          <li className="px-4 py-6 text-center text-sm text-muted">
            Nothing matches.{" "}
            <button onClick={() => setEditing("new")} className="font-medium text-navy">
              Add {q.trim() ? `"${titleCase(q)}"` : "an exercise"}
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

function Editor({
  row,
  uses = 0,
  linkKey = null,
  onCancel,
  onSaved,
  onDeleted,
}: {
  row: LibraryRow;
  uses?: number;
  linkKey?: string | null;
  onCancel: () => void;
  onSaved: (r: LibraryRow) => void;
  onDeleted?: () => void;
}) {
  const [f, setF] = useState<LibraryInput>({ id: row.id || null, name: row.name, movement: row.movement, equipment: row.equipment, measure: row.measure, video_url: row.video_url, notes: row.notes });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (p: Partial<LibraryInput>) => setF((x) => ({ ...x, ...p }));
  const toggle = (e: string) => set({ equipment: f.equipment.includes(e) ? f.equipment.filter((x) => x !== e) : [...f.equipment, e] });

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      onSaved(await saveLibraryExercise({ ...f, linkKey }));
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setErr(null);
    try {
      await deleteLibraryExercise(row.id);
      onDeleted?.();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-navy/30 bg-navy-tint/40 p-3">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted">{row.id ? "Edit exercise" : "New exercise"}</p>
      <label className="text-sm">
        <span className="mb-1 block font-medium text-ink">Name</span>
        <input autoFocus className={inp} value={f.name} onChange={(e) => set({ name: e.target.value })} onBlur={() => set({ name: titleCase(f.name) })} placeholder="e.g. Dumbbell Romanian Deadlift" />
        {row.id && uses > 0 && f.name.trim().toLowerCase() !== row.name.toLowerCase() && (
          <span className="mt-1 block text-xs text-[#9A5419]">Used in {uses} planned exercise{uses === 1 ? "" : "s"}: those keep the old name; new weeks get the new one.</span>
        )}
      </label>
      <div className="text-sm">
        <span className="mb-1 block font-medium text-ink">Pattern</span>
        <div className="flex flex-wrap gap-1.5">
          {MOVEMENTS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => set({ movement: f.movement === m ? null : m })}
              aria-pressed={f.movement === m}
              className={`rounded-full border px-2.5 py-1 text-[13px] ${f.movement === m ? "border-navy bg-navy text-white" : "border-line bg-white text-ink"}`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className="text-sm">
        <span className="mb-1 block font-medium text-ink">Equipment <span className="font-normal text-muted">(tap all that apply)</span></span>
        <div className="flex flex-wrap gap-1.5">
          {EQUIPMENT.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => toggle(e)}
              aria-pressed={f.equipment.includes(e)}
              className={`rounded-full border px-2.5 py-1 text-[13px] ${f.equipment.includes(e) ? "border-navy bg-navy text-white" : "border-line bg-white text-ink"}`}
            >
              {e}
            </button>
          ))}
        </div>
      </div>
      <div className="text-sm">
        <span className="mb-1 block font-medium text-ink">Done for</span>
        <div className="flex w-fit rounded-xl bg-paper p-[3px]">
          {(["reps", "duration"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => set({ measure: m })}
              aria-pressed={f.measure === m}
              className={`rounded-lg px-4 py-1.5 text-[13px] ${f.measure === m ? "bg-white font-semibold text-ink shadow-sm" : "text-muted"}`}
            >
              {m === "reps" ? "Reps" : "Duration"}
            </button>
          ))}
        </div>
      </div>
      <label className="text-sm">
        <span className="mb-1 block font-medium text-ink">Video link</span>
        <input className={inp} inputMode="url" value={f.video_url ?? ""} onChange={(e) => set({ video_url: e.target.value })} placeholder="https://youtube.com/…" />
      </label>
      <label className="text-sm">
        <span className="mb-1 block font-medium text-ink">Notes <span className="font-normal text-muted">(only you see these)</span></span>
        <input className={inp} value={f.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} placeholder="Cues, regressions…" />
      </label>
      {err && <p className="text-sm text-red-700">{err}</p>}
      <div className="flex gap-2">
        <button onClick={save} disabled={busy || !f.name.trim()} className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
          {busy ? "Saving…" : row.id ? "Save" : "Add to library"}
        </button>
        <button onClick={onCancel} className="rounded-lg px-3 py-2 text-sm text-muted">
          Cancel
        </button>
        {row.id && onDeleted && !confirmDelete && (
          <button onClick={() => setConfirmDelete(true)} disabled={busy} className="ml-auto rounded-lg px-3 py-2 text-sm text-red-700">
            Delete
          </button>
        )}
      </div>
      {confirmDelete && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-ink">
          <p>
            Delete <b>{row.name}</b> from the library? This can&apos;t be undone.
            {uses > 0 ? ` It's in ${uses} planned exercise${uses === 1 ? "" : "s"}; those keep their name and video.` : ""}
          </p>
          <div className="mt-2 flex gap-2">
            <button onClick={remove} disabled={busy} className="rounded-lg bg-red-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">
              {busy ? "Deleting…" : "Yes, delete"}
            </button>
            <button onClick={() => setConfirmDelete(false)} disabled={busy} className="rounded-lg px-3 py-1.5 text-sm text-muted">
              Keep it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Names in clients' weeks that aren't in the library: exercises clients added
// while logging, and names from imported programs. Each one: add it, say which
// library exercise it is, or ignore it.
function Review({
  items,
  rows,
  open: startOpen,
  onDone,
}: {
  items: Unlisted[];
  rows: LibraryRow[];
  open: boolean;
  onDone: (key: string, msg: string, added?: LibraryRow) => void;
}) {
  const [open, setOpen] = useState(startOpen);
  const suggested = items.filter((i) => i.suggested).length;
  return (
    <section className="rounded-2xl border border-amber bg-amber-tint/60 p-3">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between gap-2 text-left" aria-expanded={open}>
        <span className="text-sm font-semibold text-ink">
          Needs a decision: {items.length} name{items.length === 1 ? "" : "s"} not in the library
          {suggested > 0 && <span className="ml-1.5 rounded-full bg-amber px-2 py-0.5 text-xs text-white">{suggested} from clients</span>}
        </span>
        <span className="text-sm font-medium text-[#9A5419]">{open ? "Hide" : "Show"}</span>
      </button>
      {open && (
        <>
          <p className="mt-1 text-xs text-ink/70">
            These are in clients&apos; weeks but not in your library: exercises clients added themselves, and names from imported programs. Clients only see
            library exercises when they add one, so nothing here is added until you say so.
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {items.map((it) => (
              <ReviewItem key={it.key} it={it} rows={rows} onDone={onDone} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function ReviewItem({ it, rows, onDone }: { it: Unlisted; rows: LibraryRow[]; onDone: (key: string, msg: string, added?: LibraryRow) => void }) {
  const [mode, setMode] = useState<null | "add" | "same">(null);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const target = rows.find((r) => r.name.toLowerCase() === pick.trim().toLowerCase());

  async function act(fn: () => Promise<string>) {
    setBusy(true);
    setErr(null);
    try {
      onDone(it.key, await fn());
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  const guess = (MOVEMENTS as readonly string[]).includes(it.pattern ?? "") ? it.pattern : null;
  return (
    <li className="rounded-xl border border-line bg-white p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-semibold text-ink">
          {it.name}
          {it.suggested && <span className="ml-1.5 rounded-full bg-amber-tint px-2 py-0.5 text-xs font-medium text-[#9A5419]">Client suggestion</span>}
        </p>
        <p className="text-xs text-muted">
          {it.times} time{it.times === 1 ? "" : "s"} · {it.clients.slice(0, 3).join(", ")}
          {it.clients.length > 3 ? ` +${it.clients.length - 3}` : ""}
        </p>
      </div>
      {mode === null && (
        <div className="mt-2 flex flex-wrap gap-2 text-sm">
          <button onClick={() => setMode("add")} className="rounded-lg bg-navy px-3 py-1.5 font-semibold text-white">Add to library</button>
          <button onClick={() => setMode("same")} className="rounded-lg border border-navy px-3 py-1.5 font-medium text-navy">Same as…</button>
          <button
            onClick={() => act(async () => (await ignoreExerciseName(it.key, it.name), `Ignored "${it.name}"`))}
            disabled={busy}
            className="rounded-lg px-3 py-1.5 text-muted"
          >
            Ignore
          </button>
        </div>
      )}
      {mode === "same" && (
        <div className="mt-2 flex flex-col gap-2">
          <input
            autoFocus
            list="library-names"
            className={inp}
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            placeholder="Type to find the library exercise"
            aria-label="Library exercise"
          />
          <datalist id="library-names">
            {rows.map((r) => <option key={r.id} value={r.name}>{r.movement ?? ""}</option>)}
          </datalist>
          <p className="text-xs text-muted">Every &ldquo;{it.name}&rdquo; in clients&apos; weeks becomes {target ? <b>{target.name}</b> : "that exercise"}, with its video.</p>
          <div className="flex gap-2">
            <button
              onClick={() => target && act(async () => { const n = await mapExerciseName(it.key, target.id); return `${n} planned exercise${n === 1 ? "" : "s"} now use ${target.name}`; })}
              disabled={busy || !target}
              className="rounded-lg bg-navy px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40"
            >
              {busy ? "Linking…" : "Link them"}
            </button>
            <button onClick={() => setMode(null)} className="rounded-lg px-3 py-1.5 text-sm text-muted">Cancel</button>
          </div>
        </div>
      )}
      {mode === "add" && (
        <div className="mt-2">
          <Editor
            row={{ id: "", name: titleCase(it.name.replace(/\s*\(.*\)\s*$/, "")), movement: guess, equipment: [], measure: "reps", video_url: null, notes: null, pattern: null, library_tab: null }}
            linkKey={it.key}
            onCancel={() => setMode(null)}
            onSaved={(r) => onDone(it.key, `Added ${r.name} and linked it in clients' weeks`, r)}
          />
        </div>
      )}
      {err && <p className="mt-1 text-sm text-red-700">{err}</p>}
    </li>
  );
}
