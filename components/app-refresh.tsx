"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

const BUILD = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";
const PULL = 70; // px to pull before letting go refreshes

// The app saved to the Home Screen has no reload button and can stay open for
// days, so:
// - pull down at the top of any screen to refresh it,
// - coming back to the app refreshes the screen,
// - if a newer release is live, the app reloads itself onto it.
export default function AppRefresh() {
  const router = useRouter();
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
    async function refresh() {
      if (!navigator.onLine) return;
      if (await newRelease()) window.location.reload();
      else router.refresh();
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    void newRelease().then((stale) => stale && window.location.reload());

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
      await refresh();
      setTimeout(() => setBusy(false), 700);
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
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
