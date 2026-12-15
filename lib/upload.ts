"use client";

// Uploads to the private client-media bucket.
//
// Videos use Supabase's resumable (TUS) upload: 6 MB chunks, retried on a bad
// connection. If the app is closed mid-upload, picking the same video again
// carries on from where it stopped instead of starting over.
// Photos are shrunk to 2000 px JPEG first, which keeps them under ~1 MB.

import * as tus from "tus-js-client";
import { createClient } from "@/lib/supabase/client";

const BUCKET = "client-media";
import { MAX_UPLOAD_MB, MAX_VIDEO_SECONDS, VIDEO_LIMIT_TEXT, fmtDuration, fmtDurationShort } from "@/lib/video-limits";
export { MAX_UPLOAD_MB, MAX_VIDEO_SECONDS, VIDEO_LIMIT_TEXT, fmtDuration, fmtDurationShort };

/** A clear message when a video runs longer than the limit, else null. */
export async function tooLong(file: File): Promise<string | null> {
  if (!isVideo(file)) return null;
  const secs = await videoDuration(file);
  if (secs == null || secs <= MAX_VIDEO_SECONDS + 0.5) return null;
  return `This video is ${Math.round(secs)} seconds long. ${VIDEO_LIMIT_TEXT} Trim it in your phone's Photos app (Edit) and send it again.`;
}

export class UploadError extends Error {}

function resumableEndpoint() {
  const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
  // Supabase recommends the direct storage host for large uploads.
  if (url.hostname.endsWith(".supabase.co")) {
    const ref = url.hostname.split(".")[0];
    return `https://${ref}.storage.supabase.co/storage/v1/upload/resumable`;
  }
  return `${url.origin}/storage/v1/upload/resumable`;
}

function extOf(file: File) {
  const fromName = file.name.split(".").pop()?.toLowerCase();
  if (fromName && fromName.length <= 5 && fromName !== file.name.toLowerCase()) return fromName;
  const fromType = file.type.split("/")[1]?.replace("quicktime", "mov").replace("jpeg", "jpg");
  return fromType || "bin";
}

/** Same file → same name, so a re-picked file resumes instead of duplicating. */
async function fileKey(file: File) {
  const raw = `${file.name}|${file.size}|${file.lastModified}|${file.type}`;
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(hash).slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function isVideo(file: File | { type: string }) {
  return file.type.startsWith("video/");
}

export async function videoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(file);
    const done = (d: number | null) => {
      URL.revokeObjectURL(url);
      resolve(d);
    };
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? Math.round(v.duration * 10) / 10 : null);
    v.onerror = () => done(null);
    setTimeout(() => done(null), 4000);
    v.src = url;
  });
}

export async function shrinkPhoto(file: File, max = 2000): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file; // e.g. a format this browser can't decode: upload as is
  }
}

export function tooBig(file: File) {
  const mb = file.size / 1024 / 1024;
  if (mb <= MAX_UPLOAD_MB) return null;
  return `This ${isVideo(file) ? "video" : "file"} is ${Math.round(mb)} MB and the limit is ${MAX_UPLOAD_MB} MB. ${
    isVideo(file) ? "Trim it to just the set (in Photos: Edit, then drag the ends), then try again." : ""
  }`.trim();
}

/**
 * Hands tus each 6 MB piece as bytes already in memory, instead of a slice of
 * the picked file. On iPhones, sending a slice straight from a video picked in
 * Photos (or from the sound-removed copy, which is stitched from many slices of
 * it) can stall after the first piece with no error. Reading the piece first
 * means only plain memory goes over the network, and if the phone can't read
 * the file we get a clear error instead of a stuck upload. 6 MB at a time keeps
 * memory low however big the video is.
 */
export const READ_ERROR = "Your phone couldn't read this video any more. Pick it again from Photos and resend it.";
const memoryReader = {
  async openFile(input: Blob) {
    return {
      size: input.size,
      async slice(start: number, end: number) {
        const stop = Math.min(end, input.size);
        let buf: ArrayBuffer;
        try {
          buf = await input.slice(start, stop).arrayBuffer();
        } catch {
          throw new UploadError(READ_ERROR);
        }
        return { value: new Blob([buf]), done: stop >= input.size };
      },
      close() {},
    };
  },
};

/**
 * The app's own copy of a picked video, read in 6 MB pieces straight away.
 * On Android, the browser can lose access to a picked file a few minutes later
 * (while it waits in the queue behind other videos, or after the app was in the
 * background), and then every read fails until it's picked again. Copying it
 * the moment it's picked means the queue never needs the original again.
 * Same name, size, type and date, so a re-picked video still resumes.
 */
export async function ownCopy(file: File): Promise<File> {
  const STEP = 6 * 1024 * 1024;
  const parts: Blob[] = [];
  for (let at = 0; at < file.size; at += STEP) {
    try {
      parts.push(new Blob([await file.slice(at, Math.min(at + STEP, file.size)).arrayBuffer()]));
    } catch {
      throw new UploadError(READ_ERROR);
    }
  }
  return new File(parts, file.name, { type: file.type, lastModified: file.lastModified });
}

/** No progress for this long while sending = the connection is stuck: drop it and pick up again. */
const STALL_MS = 40_000;
/** Fresh starts after a stall before giving up (the queue retries again later). */
const MAX_STALLS = 4;

/**
 * Uploads `file` into the client's folder. Resolves with the storage path.
 * `onProgress` gets 0–1. Abort with `signal`. `onNote` gets a short line when
 * the connection drops ("Connection dropped, trying again…"), null once it moves again.
 *
 * A request can hang without ever failing (a phone switching between Wi-Fi and
 * mobile data, or the screen locking mid-send). tus only retries on an error,
 * so a hung request would sit at the same percentage for ever. A watchdog
 * restarts it when nothing has moved for STALL_MS; tus then resumes from the
 * last 6 MB piece the server has.
 */
export async function uploadFile(
  clientId: string,
  file: File,
  onProgress: (p: number) => void,
  signal?: AbortSignal,
  onNote?: (note: string | null) => void,
  /** Told each time the watchdog restarts a stuck upload (for the failure log) */
  onStall?: (info: { sent: number; total: number; restart: number }) => void
) {
  const big = tooBig(file);
  if (big) throw new UploadError(big);
  if (signal?.aborted) throw new UploadError("Cancelled.");
  const sb = createClient();
  const path = `${clientId}/${await fileKey(file)}.${extOf(file)}`;
  const contentType = file.type || "application/octet-stream";

  for (let stalls = 0; ; stalls++) {
    // A fresh token each time: a long upload can outlast the old one
    const {
      data: { session },
    } = await sb.auth.getSession();
    if (!session) throw new UploadError("You've been signed out. Sign in again and retry.");
    const outcome = await attempt(session.access_token, stalls);
    if (outcome === "done") break;
    if (stalls + 1 >= MAX_STALLS) throw new UploadError("The upload stopped moving. Check your connection, then tap Retry.");
    onNote?.("Connection stuck, picking up where it stopped…");
  }
  onNote?.(null);
  onProgress(1);
  return { path, contentType };

  function attempt(token: string, stalls: number) {
    return new Promise<"done" | "stalled">((resolve, reject) => {
      let finished = false;
      let sentBytes = 0;
      let watchdog: ReturnType<typeof setTimeout> | undefined;
      const finish = (fn: () => void) => {
        if (finished) return;
        finished = true;
        clearTimeout(watchdog);
        signal?.removeEventListener("abort", onAbort);
        fn();
      };
      const arm = () => {
        clearTimeout(watchdog);
        watchdog = setTimeout(() => {
          // abort(false) keeps the upload on the server so the next try resumes it
          upload.abort(false).catch(() => {});
          onStall?.({ sent: sentBytes, total: file.size, restart: stalls + 1 });
          finish(() => resolve("stalled"));
        }, STALL_MS);
      };
      const upload = new tus.Upload(file, {
        endpoint: resumableEndpoint(),
        retryDelays: [0, 2000, 5000, 10000, 20000],
        headers: { authorization: `Bearer ${token}`, "x-upsert": "false" },
        uploadDataDuringCreation: true,
        removeFingerprintOnSuccess: true,
        metadata: { bucketName: BUCKET, objectName: path, contentType, cacheControl: "3600" },
        chunkSize: 6 * 1024 * 1024, // Supabase requires exactly 6 MB
        fileReader: memoryReader,
        onProgress: (sent, total) => {
          sentBytes = sent;
          arm();
          onNote?.(null);
          onProgress(total ? sent / total : 0);
        },
        onShouldRetry: (err) => {
          const status = (err as tus.DetailedError).originalResponse?.getStatus?.() ?? 0;
          // 4xx other than 409/423/429 won't fix themselves
          if (status >= 400 && status < 500 && ![409, 423, 429].includes(status)) return false;
          arm(); // a retry is under way: give it the full window
          onNote?.(navigator.onLine ? "Connection dropped, trying again…" : "You're offline. It will carry on when you have signal.");
          return true;
        },
        onSuccess: () => finish(() => resolve("done")),
        onError: (err) => {
          const msg = String((err as Error).message ?? err);
          if (msg.includes(READ_ERROR)) return finish(() => reject(new UploadError(READ_ERROR)));
          // Already uploaded earlier (same file picked again): that's fine.
          if (/already exists|409/.test(msg)) return finish(() => resolve("done"));
          if (/413|too large|maximum allowed size/i.test(msg))
            return finish(() => reject(new UploadError(`That file is larger than the upload limit (${MAX_UPLOAD_MB} MB).`)));
          finish(() => reject(new UploadError(navigator.onLine ? "Upload failed. Check your connection and try again." : "You're offline. Try again when you have signal.")));
        },
      });
      function onAbort() {
        upload.abort(false).catch(() => {});
        finish(() => reject(new UploadError("Cancelled.")));
      }
      signal?.addEventListener("abort", onAbort);
      arm();
      upload
        .findPreviousUploads()
        .then((previous) => {
          if (finished) return;
          if (previous.length) upload.resumeFromPreviousUpload(previous[0]);
          upload.start();
        })
        .catch(() => {
          if (!finished) upload.start();
        });
    });
  }
}

/** Signed links (1 hour) for showing private media. */
// Signed links are kept on the device and reused, so photos and videos come
// from the browser's cache instead of downloading again on every visit (a new
// link is a new address to the browser). Links last a day and are reused
// while at least two hours remain.
const LINK_SECONDS = 24 * 3600;
const LINK_REUSE_MS = 2 * 3600 * 1000;
const LINK_STORE = "signed-links:v1";
type LinkStore = Record<string, { url: string; exp: number }>;
function readLinks(): LinkStore {
  try {
    return JSON.parse(localStorage.getItem(LINK_STORE) ?? "{}") as LinkStore;
  } catch {
    return {};
  }
}
function writeLinks(store: LinkStore) {
  const now = Date.now();
  const kept = Object.fromEntries(Object.entries(store).filter(([, v]) => v.exp - now > LINK_REUSE_MS));
  try {
    localStorage.setItem(LINK_STORE, JSON.stringify(kept));
  } catch {
    // Storage full or blocked: links still work, just aren't reused
  }
}

/** Links already on the device for these paths (no network). */
export function cachedSignedUrls(paths: string[]) {
  const store = readLinks();
  const now = Date.now();
  const out: Record<string, string> = {};
  for (const p of paths) {
    const hit = store[p];
    if (hit && hit.exp - now > LINK_REUSE_MS) out[p] = hit.url;
  }
  return out;
}

export async function signedUrls(paths: string[]) {
  const unique = Array.from(new Set(paths.filter(Boolean)));
  const out: Record<string, string> = cachedSignedUrls(unique);
  const need = unique.filter((p) => !(p in out));
  if (!need.length) return out;
  const sb = createClient();
  const { data } = await sb.storage.from(BUCKET).createSignedUrls(need, LINK_SECONDS);
  const store = readLinks();
  const exp = Date.now() + LINK_SECONDS * 1000;
  for (const d of data ?? [])
    if (d.signedUrl && d.path) {
      out[d.path] = d.signedUrl;
      store[d.path] = { url: d.signedUrl, exp };
    }
  writeLinks(store);
  // "" = couldn't be fetched (deleted or never finished uploading): shown as such, not retried
  for (const p of need) if (!(p in out)) out[p] = "";
  return out;
}
