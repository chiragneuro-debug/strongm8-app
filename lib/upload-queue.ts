"use client";

// Form videos go through one queue for the whole app, not one screen:
//   - each picked video is saved on the phone first (IndexedDB), so closing the
//     app or the phone locking doesn't lose it; the queue carries on when the
//     app opens again, and tus resumes from where the upload stopped;
//   - sound is removed on the phone first when asked (lib/mute-video);
//   - one at a time, retried by itself when the connection comes back;
//   - failures are logged for Chirag (upload_failures) with what went wrong.

import { registerUpload } from "@/app/actions/chat";
import { logUploadFailure } from "@/app/actions/upload-log";
import { muteVideo } from "@/lib/mute-video";
import { UploadError, uploadFile, videoDuration } from "@/lib/upload";

export type QueueItem = {
  id: string;
  clientId: string;
  file: File;
  /** remove the sound before uploading */
  mute: boolean;
  /** muted already (the stored file is the muted one) */
  prepared: boolean;
  soundNote: string | null;
  exerciseId: string | null;
  setNumber: number | null;
  caption: string;
  addedAt: number;
  status: "waiting" | "preparing" | "uploading" | "failed";
  progress: number;
  error: string | null;
  tries: number;
  /** the phone wouldn't let us save it: lost if the app closes */
  memoryOnly?: boolean;
  /** a live line while sending, e.g. "Connection dropped, trying again…" */
  note?: string | null;
};

type State = { items: QueueItem[]; sent: number; lastSentAt: number | null };

let state: State = { items: [], sent: 0, lastSentAt: null };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  emit();
};
const update = (id: string, patch: Partial<QueueItem>) => set({ items: state.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });

export const uploads = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: () => state,
};

// ------------------------------------------------------------- storage

const DB = "strongm8-uploads";
const STORE = "videos";

function db(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const d = await db();
  if (!d) return null;
  return new Promise((resolve) => {
    try {
      const t = d.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      t.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

const stored = (i: QueueItem) => ({ ...i, status: i.status === "failed" ? "failed" : "waiting", progress: 0, note: null });
const save = (i: QueueItem) => tx("readwrite", (s) => s.put(stored(i)));
const drop = (id: string) => tx("readwrite", (s) => s.delete(id));

// ------------------------------------------------------------- running

let running = false;
let started: string | null = null;
/** The video being sent now, so Cancel can stop it mid-way */
let current: { id: string; controller: AbortController } | null = null;
const gone = (id: string) => !state.items.some((i) => i.id === id);
let wake: { release: () => Promise<void> } | null = null;

async function keepAwake(on: boolean) {
  try {
    if (on && !wake && "wakeLock" in navigator) wake = await (navigator as unknown as { wakeLock: { request: (t: string) => Promise<typeof wake> } }).wakeLock.request("screen");
    if (!on && wake) {
      await wake.release();
      wake = null;
    }
  } catch {
    wake = null;
  }
}

const friendly = (e: unknown) =>
  e instanceof UploadError ? e.message : navigator.onLine ? "Upload failed. It will try again." : "You're offline. It will send when you have signal.";

async function process() {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const next = state.items.find((i) => i.status === "waiting");
      if (!next) break;
      await keepAwake(true);
      let item = next;
      const controller = new AbortController();
      current = { id: item.id, controller };
      try {
        if (item.mute && !item.prepared) {
          update(item.id, { status: "preparing" });
          const r = await muteVideo(item.file);
          if (gone(item.id)) continue; // cancelled while the sound was being removed
          item = {
            ...item,
            file: r.file,
            prepared: true,
            soundNote: r.status === "unsupported" ? "Sound couldn't be removed from this video, so it was sent with sound." : null,
          };
          update(item.id, { file: item.file, prepared: true, soundNote: item.soundNote });
          if (!item.memoryOnly) await save(item);
        }
        update(item.id, { status: "uploading", progress: 0 });
        const duration = await videoDuration(item.file);
        const { path, contentType } = await uploadFile(
          item.clientId,
          item.file,
          (p) => update(item.id, { progress: p }),
          controller.signal,
          (note) => update(item.id, { note }),
          // Log each stuck upload, so we can see where and on which phone it happens
          ({ sent, total, restart }) =>
            logUploadFailure({
              message: `Stuck at ${Math.round((sent / total) * 100)}% (${(sent / 1048576).toFixed(1)} of ${(total / 1048576).toFixed(1)} MB) with no progress for 40 s; restarting (${restart}). ${item.mute ? (item.soundNote ? "Sound kept." : "Sound removed.") : "With sound."}`,
              stage: "upload",
              fileType: item.file.type,
              fileSize: item.file.size,
              tries: item.tries + 1,
              online: navigator.onLine,
              userAgent: navigator.userAgent.slice(0, 300),
            }).catch(() => undefined)
        );
        if (gone(item.id)) continue;
        const rest = state.items.filter((i) => i.id !== item.id && i.status !== "failed").length;
        await registerUpload({
          path,
          kind: "form_video",
          mime: contentType,
          size: item.file.size,
          duration,
          caption: item.caption,
          exerciseId: item.exerciseId,
          setNumber: item.setNumber,
          // One notification for a batch: on the last video, with the count
          notify: rest === 0,
          batchCount: state.sent + 1,
        });
        await drop(item.id);
        set({ items: state.items.filter((i) => i.id !== item.id), sent: state.sent + 1, lastSentAt: Date.now() });
      } catch (e) {
        if (controller.signal.aborted || gone(item.id)) continue; // cancelled: nothing to report
        const message = friendly(e);
        const tries = item.tries + 1;
        update(item.id, { status: "failed", error: message, tries, progress: 0, note: null });
        await save({ ...item, status: "failed", error: message, tries });
        logUploadFailure({
          message: String((e as Error)?.message ?? e).slice(0, 500),
          stage: item.prepared || !item.mute ? "upload" : "mute",
          fileType: item.file.type,
          fileSize: item.file.size,
          tries,
          online: navigator.onLine,
          userAgent: navigator.userAgent.slice(0, 300),
        }).catch(() => undefined);
      } finally {
        current = null;
      }
    }
  } finally {
    running = false;
    await keepAwake(false);
  }
}

/** Failed uploads go again by themselves when the connection or the app comes back (a few times). */
function retryFailed(auto = true) {
  let any = false;
  set({
    items: state.items.map((i) => {
      if (i.status !== "failed" || (auto && i.tries >= 5)) return i;
      any = true;
      return { ...i, status: "waiting", error: null };
    }),
  });
  if (any) void process();
}

/** Called once by the client layout: loads videos saved on this phone and carries on. */
export async function startUploads(clientId: string) {
  if (started === clientId) return;
  started = clientId;
  const saved = ((await tx("readonly", (s) => s.getAll())) ?? []) as QueueItem[];
  const mine = saved.filter((i) => i.clientId === clientId && !state.items.some((x) => x.id === i.id));
  if (mine.length) set({ items: [...state.items, ...mine.map((i) => ({ ...i, status: i.status === "failed" ? ("failed" as const) : ("waiting" as const), progress: 0 }))].sort((a, b) => a.addedAt - b.addedAt) });
  window.addEventListener("online", () => retryFailed());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      retryFailed();
      if (state.items.some((i) => i.status === "waiting")) void process();
    }
  });
  retryFailed();
  void process();
}

export async function enqueueVideos(
  clientId: string,
  videos: { file: File; exerciseId: string | null; setNumber: number | null; caption: string }[],
  mute: boolean
) {
  const now = Date.now();
  const items: QueueItem[] = videos.map((v, k) => ({
    id: crypto.randomUUID(),
    clientId,
    file: v.file,
    mute,
    prepared: false,
    soundNote: null,
    exerciseId: v.exerciseId,
    setNumber: v.setNumber,
    caption: v.caption,
    addedAt: now + k,
    status: "waiting",
    progress: 0,
    error: null,
    tries: 0,
  }));
  for (const i of items) if ((await save(i)) === null) i.memoryOnly = true;
  set({ items: [...state.items, ...items], sent: state.items.length ? state.sent : 0 });
  void process();
}

export function retryUpload(id?: string) {
  if (!id) return retryFailed(false);
  update(id, { status: "waiting", error: null });
  void process();
}

/** Cancel a video: stops it if it's being sent now, and takes it off the list (and off the phone). */
export async function removeUpload(id: string) {
  set({ items: state.items.filter((i) => i.id !== id) });
  if (current?.id === id) current.controller.abort();
  await drop(id);
}

export function clearSent() {
  set({ sent: 0, lastSentAt: null });
}
