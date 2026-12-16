"use client";

import { useEffect } from "react";

// Tapping a number box selects what's in it, so typing replaces the value
// instead of having to delete it first (Chetan, 15 Dec). Number boxes are
// the inputs with a numeric or decimal keyboard, anywhere in the app.
export default function SelectOnTap() {
  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement)) return;
      const mode = el.inputMode;
      if (mode !== "numeric" && mode !== "decimal" && el.type !== "number") return;
      // After the tap has placed the cursor (and any value filled in on focus)
      setTimeout(() => {
        if (document.activeElement !== el || !el.value) return;
        try {
          el.setSelectionRange(0, el.value.length);
        } catch {
          el.select(); // type="number" has no selection range
        }
      }, 0);
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, []);
  return null;
}
