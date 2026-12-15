// Video limits, safe to use on the server and in the browser (lib/upload is
// browser-only). Set in Vercel: NEXT_PUBLIC_MAX_UPLOAD_MB, NEXT_PUBLIC_MAX_VIDEO_SECONDS
// (Supabase Pro since 2026-12-03). Keep the upload limit under the
// client-media bucket's own file size limit (200 MB).

export const MAX_UPLOAD_MB = Number(process.env.NEXT_PUBLIC_MAX_UPLOAD_MB ?? 50);
export const MAX_VIDEO_SECONDS = Number(process.env.NEXT_PUBLIC_MAX_VIDEO_SECONDS ?? 30);

/** 30 → "30 seconds", 60 → "1 minute", 90 → "90 seconds", 120 → "2 minutes" */
export function fmtDuration(secs: number) {
  if (secs >= 60 && secs % 60 === 0) return secs === 60 ? "1 minute" : `${secs / 60} minutes`;
  return `${secs} seconds`;
}

/** 90 → "90s", 120 → "2 min": short form for tight spaces */
export function fmtDurationShort(secs: number) {
  return secs >= 60 && secs % 60 === 0 ? `${secs / 60} min` : `${secs}s`;
}

export const VIDEO_LIMIT_TEXT = `Videos can be up to ${fmtDuration(MAX_VIDEO_SECONDS)} long.`;
