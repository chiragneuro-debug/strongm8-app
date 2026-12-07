"use client";

// Offline-first save queue. Every write from the client app goes through here:
// it's stored on the phone first, then sent to Supabase as soon as there's a
// connection. Writes are upserts/deletes keyed so that retrying is harmless.

import { createClient } from "@/lib/supabase/client";

type Upsert = {
  kind: "upsert";
  table: string;
  row: Record<string, unknown>;
  onConflict: string;
};
type Delete = {
  kind: "delete";
  table: string;
  match: Record<string, string | number>;
};
export type Op = (Upsert | Delete) & { key: string; queuedAt: number };

const STORAGE_KEY = "sm8-outbox-v1";
type Status = { pending: number; syncing: boolean; lastError: string | null; synced: number };
// synced counts finished sync runs that sent something, so screens can reload
let status: Status = { pending: 0, syncing: false, lastError: null, synced: 0 };
const listeners = new Set<(s: Status) => void>();

function read(): Op[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function write(ops: Op[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ops));
  } catch {
    // Storage full or blocked: the op stays in memory for this page only.
  }
  setStatus({ pending: ops.length });
}

function setStatus(patch: Partial<Status>) {
  status = { ...status, ...patch };
  listeners.forEach((l) => l(status));
}

export function subscribe(listener: (s: Status) => void) {
  listeners.add(listener);
  listener({ ...status, pending: read().length });
  return () => {
    listeners.delete(listener);
  };
}

// Queue a write. A newer write with the same key replaces an older unsent one
// (e.g. editing the same set twice offline sends only the final values).
const LAST_WRITE = "sm8-last-write";
const LAST_SYNC = "sm8-last-sync";
/** When a change from this phone last reached the server (ms), or 0. */
export function lastSyncedAt() {
  try {
    return Number(localStorage.getItem(LAST_SYNC) ?? 0);
  } catch {
    return 0;
  }
}
/** Changes saved on the phone but not yet sent. */
export function pendingCount() {
  return read().length;
}
/** When this phone last logged or changed something (ms), or 0. */
export function lastWriteAt() {
  try {
    return Number(localStorage.getItem(LAST_WRITE) ?? 0);
  } catch {
    return 0;
  }
}

function enqueue(op: Upsert | Delete, key: string) {
  const full = { ...op, key, queuedAt: Date.now() } as Op;
  try {
    localStorage.setItem(LAST_WRITE, String(full.queuedAt));
  } catch {
    /* ignore */
  }
  const ops = read().filter((o) => o.key !== key);
  ops.push(full);
  write(ops);
  void flush();
}

export function saveRow(table: string, row: Record<string, unknown>, onConflict: string, key: string) {
  enqueue({ kind: "upsert", table, row, onConflict }, key);
}

export function deleteRow(table: string, match: Record<string, string | number>, key: string) {
  enqueue({ kind: "delete", table, match }, key);
}

let flushing: Promise<void> | null = null;

export function flush(): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    const supabase = createClient();
    setStatus({ syncing: true });
    let sent = 0;
    try {
      for (;;) {
        const ops = read();
        if (ops.length === 0) break;
        const op = ops[0];
        const res =
          op.kind === "upsert"
            ? await supabase.from(op.table).upsert(op.row, { onConflict: op.onConflict })
            : await supabase.from(op.table).delete().match(op.match);

        if (res.error) {
          // Network trouble: stop and retry later. A rejected write (bad data
          // or not allowed) is dropped so it can't block everything behind it.
          const isNetwork = !res.status || res.status >= 500 || /fetch|network/i.test(res.error.message);
          if (isNetwork) {
            setStatus({ lastError: "Offline — saved on your phone" });
            return;
          }
          console.error("StrongM8: dropped a write that the server rejected", op, res.error);
          setStatus({ lastError: "One change couldn't be saved. Please re-enter it." });
        } else {
          sent++;
          remember(op);
          try {
            localStorage.setItem(LAST_SYNC, String(Date.now()));
          } catch {
            /* ignore */
          }
          setStatus({ lastError: null });
        }
        // Remove exactly this op (a newer one with the same key may have arrived meanwhile)
        write(read().filter((o) => !(o.key === op.key && o.queuedAt === op.queuedAt)));
      }
    } catch {
      setStatus({ lastError: "Offline — saved on your phone" });
    } finally {
      setStatus({ syncing: false, ...(sent ? { synced: status.synced + 1 } : {}) });
    }
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

// What this phone sent recently, by key, kept for a few hours. Going Back on
// the phone shows the copy of a page the browser kept from before (Anish,
// 5 Dec: Stretching, then the phone's Back button, and his last set looked
// unsaved). Screens merge these in so what was just logged still shows.
const RECENT_KEY = "sm8-outbox-recent-v1";
const RECENT_MS = 6 * 60 * 60 * 1000;
type Recent = Record<string, { row: Record<string, unknown> | null; at: number }>;
function readRecent(): Recent {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "{}");
  } catch {
    return {};
  }
}
function remember(op: Op) {
  const now = Date.now();
  const all = readRecent();
  for (const k of Object.keys(all)) if (now - all[k].at > RECENT_MS) delete all[k];
  all[op.key] = { row: op.kind === "upsert" ? op.row : null, at: now };
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(all));
  } catch {
    /* storage full: Back may show the older copy */
  }
}

/** Unsent values for a key, else what this phone sent for it in the last few hours (null: deleted). */
export function localRow(key: string): Record<string, unknown> | null | undefined {
  const pending = pendingRow(key);
  if (pending !== undefined) return pending;
  const r = readRecent()[key];
  return r && Date.now() - r.at <= RECENT_MS ? r.row : undefined;
}

// Unsent values for a key, so screens can show what's been logged offline.
export function pendingRow(key: string): Record<string, unknown> | null | undefined {
  const op = read().find((o) => o.key === key);
  if (!op) return undefined;
  return op.kind === "upsert" ? op.row : null;
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => void flush());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void flush();
  });
}

// Today's date (YYYY-MM-DD) in a timezone, client-side.
export function localDate(timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
}
