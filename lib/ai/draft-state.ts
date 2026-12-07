// Draft states shared by server and client components (no "use client" here,
// so server components can call these).

type DraftState = { status: string; created_at: string; payload: unknown };

/** An automatic draft waiting in the half-price batch queue (lib/ai/batch.ts). */
export function isQueued(d: DraftState) {
  return d.status === "running" && !!(d.payload as { _pending?: unknown } | null)?._pending;
}

export const QUEUED_NOTE = "Queued at half price. Usually ready within the hour, 2 to 3 hours at most.";

/** A draft still 'running' after 6 minutes (4 hours if queued) died: treat it as failed. */
export function isStuck(d: DraftState) {
  return d.status === "running" && Date.now() - Date.parse(d.created_at) > (isQueued(d) ? 4 * 3600000 : 6 * 60000);
}

