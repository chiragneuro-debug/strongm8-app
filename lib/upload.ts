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
export const MAX_UPLOAD_MB = Number(process.env.NEXT_PUBLIC_MAX_UPLOAD_MB ?? 50);
// Limits are set in Vercel (NEXT_PUBLIC_MAX_UPLOAD_MB, NEXT_PUBLIC_MAX_VIDEO_SECONDS;
// Supabase Pro since 2026-12-03). Every message below follows them. Keep the
// upload limit under the client-media bucket's own file size limit (200 MB).
export const MAX_VIDEO_SECONDS = Number(process.env.NEXT_PUBLIC_MAX_VIDEO_SECONDS ?? 30);
export const VIDEO_LIMIT_TEXT = `Videos can be up to ${fmtDuration(MAX_VIDEO_SECONDS)} long.`;

/** 30 → "30 seconds", 60 → "1 minute", 90 → "90 seconds", 120 → "2 minutes" */
export function fmtDuration(secs: number) {
  if (secs >= 60 && secs % 60 === 0) return secs === 60 ? "1 minute" : `${secs / 60} minutes`;
  return `${secs} seconds`;
}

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
 * Uploads `file` into the client's folder. Resolves with the storage path.
 * `onProgress` gets 0–1. Abort with `signal`.
 */
export async function uploadFile(clientId: string, file: File, onProgress: (p: number) => void, signal?: AbortSignal) {
  const big = tooBig(file);
  if (big) throw new UploadError(big);
  const sb = createClient();
  const {
    data: { session },
  } = await sb.auth.getSession();
  if (!session) throw new UploadError("You've been signed out. Sign in again and retry.");
  const path = `${clientId}/${await fileKey(file)}.${extOf(file)}`;
  const contentType = file.type || "application/octet-stream";

  await new Promise<void>((resolve, reject) => {
    const upload = new tus.Upload(file, {
      endpoint: resumableEndpoint(),
      retryDelays: [0, 2000, 5000, 10000, 20000, 30000, 60000],
      headers: { authorization: `Bearer ${session.access_token}`, "x-upsert": "false" },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      metadata: { bucketName: BUCKET, objectName: path, contentType, cacheControl: "3600" },
      chunkSize: 6 * 1024 * 1024, // Supabase requires exactly 6 MB
      onProgress: (sent, total) => onProgress(total ? sent / total : 0),
      onSuccess: () => resolve(),
      onError: (err) => {
        const msg = String((err as Error).message ?? err);
        // Already uploaded earlier (same file picked again): that's fine.
        if (/already exists|409/.test(msg)) return resolve();
        if (/413|too large|maximum allowed size/i.test(msg)) return reject(new UploadError(`That file is larger than the upload limit (${MAX_UPLOAD_MB} MB).`));
        reject(new UploadError(navigator.onLine ? "Upload failed. Check your connection and try again." : "You're offline. Try again when you have signal."));
      },
    });
    signal?.addEventListener("abort", () => {
      upload.abort().catch(() => {});
      reject(new UploadError("Cancelled."));
    });
    upload.findPreviousUploads().then((previous) => {
      if (previous.length) upload.resumeFromPreviousUpload(previous[0]);
      upload.start();
    });
  });
  onProgress(1);
  return { path, contentType };
}

/** Signed links (1 hour) for showing private media. */
export async function signedUrls(paths: string[]) {
  const out: Record<string, string> = {};
  const unique = Array.from(new Set(paths.filter(Boolean)));
  if (!unique.length) return out;
  const sb = createClient();
  const { data } = await sb.storage.from(BUCKET).createSignedUrls(unique, 3600);
  for (const d of data ?? []) if (d.signedUrl && d.path) out[d.path] = d.signedUrl;
  // "" = couldn't be fetched (deleted or never finished uploading): shown as such, not retried
  for (const p of unique) if (!(p in out)) out[p] = "";
  return out;
}
