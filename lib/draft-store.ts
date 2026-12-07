// Half-typed text kept on this phone, so leaving a screen (another tab, the
// workout, a phone call) doesn't lose it. Cleared once sent, and on sign-out.

const PREFIX = "sm8-draft:";
const MAX_AGE = 14 * 86400000;

export function readDraft<T>(key: string): T | undefined {
  if (typeof localStorage === "undefined") return undefined;
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return undefined;
    const { at, value } = JSON.parse(raw) as { at: number; value: T };
    if (Date.now() - at > MAX_AGE) {
      localStorage.removeItem(PREFIX + key);
      return undefined;
    }
    return value;
  } catch {
    return undefined;
  }
}

/** Saves the draft; `null` (nothing typed) removes it. */
export function writeDraft(key: string, value: unknown) {
  if (typeof localStorage === "undefined") return;
  try {
    if (value == null) localStorage.removeItem(PREFIX + key);
    else localStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), value }));
  } catch {
    // storage full or blocked: the draft just isn't kept
  }
}

export const clearDraft = (key: string) => writeDraft(key, null);

/** Sign-out and account deletion: forget every draft on this phone. */
export function clearAllDrafts() {
  if (typeof localStorage === "undefined") return;
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k?.startsWith(PREFIX)) localStorage.removeItem(k);
  }
}
