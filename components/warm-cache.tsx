"use client";

import { useEffect } from "react";

// Asks the service worker to save these pages, so they open with no signal.
export default function WarmCache({ urls }: { urls: string[] }) {
  const list = urls.join("|");
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !navigator.onLine) return;
    const send = () =>
      navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage({ type: "warm", urls: ["/today", ...list.split("|")] }));
    // Let the page finish loading first
    const t = setTimeout(send, 2000);
    return () => clearTimeout(t);
  }, [list]);
  return null;
}
