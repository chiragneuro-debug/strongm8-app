"use client";

// The session a client is logging, and its rest timer, for the whole app
// rather than the session screen (client feedback 2026-12-03: the timer
// disappeared on going to Chat and back). Kept on the phone (localStorage),
// so it survives switching tabs and reopening the app. The dock above the tab
// bar (components/session-dock) shows it on every other screen.

export type Rest = { until: number; total: number };
export type ActiveSession = {
  id: string;
  label: string;
  done: number;
  total: number;
  /** last time a set was saved or the session screen was open */
  lastActive: number;
  rest: Rest | null;
};

const KEY = "sm8:active-session";
/** No sets for this long: the session is treated as over */
export const IDLE_MS = 3 * 60 * 60 * 1000;

let state: ActiveSession | null = null;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof localStorage === "undefined") return;
  loaded = true;
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as ActiveSession | null;
    state = s && Date.now() - s.lastActive < IDLE_MS ? s : null;
  } catch {
    state = null;
  }
}

function set(next: ActiveSession | null) {
  state = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode: still works until the app closes */
  }
  listeners.forEach((l) => l());
}

export const activeSession = {
  subscribe(l: () => void) {
    load();
    listeners.add(l);
    // another tab/window of the app
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY) return;
      loaded = false;
      load();
      l();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(l);
      window.removeEventListener("storage", onStorage);
    };
  },
  get() {
    load();
    return state;
  },
  server: () => null,
};

/** The session screen is open or a set was saved: this is the running session. */
export function touchSession(s: { id: string; label: string; done: number; total: number }) {
  load();
  const same = state?.id === s.id;
  set({ ...s, lastActive: Date.now(), rest: same ? state!.rest : null });
}

export function startRest(sessionId: string, secs: number) {
  load();
  if (!state || state.id !== sessionId) return;
  set({ ...state, lastActive: Date.now(), rest: { until: Date.now() + secs * 1000, total: secs } });
}

export function adjustRest(deltaSecs: number) {
  if (!state?.rest) return;
  const r = state.rest;
  set({ ...state, rest: { until: Math.max(Date.now(), r.until + deltaSecs * 1000), total: Math.max(1, r.total + deltaSecs) } });
}

export function clearRest() {
  if (state?.rest) set({ ...state, rest: null });
}

/** Marked complete, or closed from the dock. */
export function endSession(id?: string) {
  load();
  if (!state || (id && state.id !== id)) return;
  set(null);
}
