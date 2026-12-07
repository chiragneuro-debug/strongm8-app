"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

const BUILD = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";
const PULL = 70; // px to pull before letting go refreshes

// The app saved to the Home Screen has no reload button and can stay open for
// days, so:
// - pull down at the top of any screen to refresh it,
// - coming back to the app refreshes the screen,
// - if a newer release is live, the app reloads itself onto it.
// But never while something has been typed on this screen (Chirag, 7 Dec:
// coming back after a release wiped half-filled forms). Then the reload waits
// for the next move to another screen, and the screen isn't refreshed under
// the typing either.
export default function AppRefresh() {
  const router = useRouter();
  const pathname = usePathname();
  const stale = useRef(false); // a newer release is live
  const typed = useRef(false); // something typed on this screen since it opened

  // Moving to another screen: a good moment to pick up a waiting release
  useEffect(() => {
    typed.current = false;
    if (stale.current) window.location.reload();
  }, [pathname]);

  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const start = useRef<number | null>(null);
  const pullRef = useRef(0);

  useEffect(() => {
    async function newRelease() {
      if (BUILD === "dev") return false;
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        const { id } = await res.json();
        return !!id && id !== "dev" && id !== BUILD;
      } catch {
        return false;
      }
    }
    async function refresh(asked = false) {
      if (!navigator.onLine) return;
      const busy = typed.current && !asked;
      if (await newRelease()) {
        stale.current = true;
        if (!busy) window.location.reload();
      } else if (!busy) router.refresh();
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    // Any typing or picking in a field counts (inputs, text boxes, selects)
    const onInput = (e: Event) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) typed.current = true;
    };
    document.addEventListener("visibilitychange", onVisible);
    document.addEventListener("input", onInput, true);
    document.addEventListener("change", onInput, true);
    void newRelease().then((isNew) => {
      if (!isNew) return;
      stale.current = true;
      if (!typed.current) window.location.reload();
    });

    // Pull to refresh
    const atTop = () => window.scrollY <= 0;
    const onStart = (e: TouchEvent) => {
      start.current = atTop() ? e.touches[0].clientY : null;
    };
    const onMove = (e: TouchEvent) => {
      if (start.current === null) return;
      const d = e.touches[0].clientY - start.current;
      if (d <= 0 || !atTop()) {
        pullRef.current = 0;
        setPull(0);
        return;
      }
      pullRef.current = Math.min(d * 0.5, PULL * 1.4);
      setPull(pullRef.current);
    };
    const onEnd = async () => {
      const go = pullRef.current >= PULL;
      start.current = null;
      pullRef.current = 0;
      setPull(0);
      if (!go) return;
      setBusy(true);
      await refresh(true);
      setTimeout(() => setBusy(false), 700);
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("change", onInput, true);
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
    };
  }, [router]);

  if (!pull && !busy) return null;
  const ready = pull >= PULL;
  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-30 flex justify-center pt-[max(0.5rem,env(safe-area-inset-top))]"
      style={{ transform: `translateY(${busy ? 8 : pull * 0.6}px)` }}
    >
      <span className="rounded-full bg-white px-3 py-1.5 text-xs font-medium text-navy shadow">
        {busy ? "Refreshing…" : ready ? "Release to refresh" : "Pull to refresh"}
      </span>
    </div>
  );
}
